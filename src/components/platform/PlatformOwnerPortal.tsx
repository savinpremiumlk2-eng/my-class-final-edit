import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  browserPopupRedirectResolver,
  RecaptchaVerifier,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Building2,
  CheckCircle2,
  ClipboardList,
  Eye,
  EyeOff,
  KeyRound,
  Layers,
  LayoutDashboard,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  Plus,
  Receipt,
  RefreshCw,
  Settings,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { applyAuthPersistence, auth, googleProvider } from '../../lib/firebase';
import {
  addAnnouncementCloud,
  addCentreCloud,
  addSaasPlanCloud,
  deleteAnnouncementCloud,
  deleteCentreCloud,
  deleteSaasPlanCloud,
  loadAdminPlatformSnapshotCloud,
  updateBillingConfigCloud,
  updateCentreCloud,
  updateSaasPlanCloud,
  updateSupportConfigCloud,
  type AdminPlatformSnapshot,
} from '../../lib/firebasePlatform';
import { DEFAULT_SUPPORT_CONFIG, useApp } from '../../data/dataService';
import { formatLkr } from '../../utils/logic';
import type {
  AuditLog,
  CentreTenant,
  Language,
  PaymentReminder,
  PlatformBillingConfig,
  PlatformSection,
  PlatformSupportConfig,
  SaasPlan,
  SubscriptionPaymentSubmission,
  ThemePreference,
} from '../../types';
import { BrandLogo, EmptyState, StatusLabel, SvgBarChart } from '../ui/SharedUI';
import { BottomNavBar } from '../ui/BottomNavBar';
import { SriLankaClock } from '../ui/SriLankaClock';
import { LanguageToggle, ThemePaletteGrid } from '../ui/ThemeLangControls';
import { CompanyPaymentsPanel } from './CompanyPaymentsPanel';

interface ServerPlatformData {
  billingConfig: PlatformBillingConfig;
  supportConfig?: PlatformSupportConfig;
  ownerPreferences?: { preferredTheme?: ThemePreference; preferredLanguage?: Language };
  centres: CentreTenant[];
  saasPlans: SaasPlan[];
  platformAnnouncements: { id: string; title: string; body: string; audience: string; date: string }[];
  auditLogs: AuditLog[];
  subscriptionSubmissions?: SubscriptionPaymentSubmission[];
  paymentReminders?: PaymentReminder[];
  rulesMissing?: boolean;
  authMissing?: boolean;
  serverSyncOk?: boolean;
  currentEmail?: string;
  currentUid?: string;
  deniedCollections?: string[];
  errorMessage?: string;
}

const NAV_ITEMS: Array<{
  id: PlatformSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'centres', label: 'Tuition Centres', icon: Building2 },
  { id: 'requests', label: 'Centre Approvals', icon: ClipboardList },
  { id: 'company-payments', label: 'Payment Receipts', icon: Receipt },
  { id: 'plans', label: 'Subscriptions & Plans', icon: Layers },
  { id: 'revenue', label: 'Platform Revenue', icon: BarChart3 },
  { id: 'announcements', label: 'Announcements', icon: Megaphone },
  { id: 'audit', label: 'Audit Logs', icon: Activity },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const PlatformOwnerPortal: React.FC = () => {
  const {
    setArea,
    pushToast,
    refreshPublicPlatform,
    tr,
    ownerSessionToken,
    setOwnerSessionToken,
    keepSignedIn,
    setKeepSignedIn,
    sessionRestoring,
    applyAccountPreferences,
    firebaseUser,
    authReady,
  } = useApp();

  const [checkingStatus, setCheckingStatus] = useState(true);
  const [ownerConfigured, setOwnerConfigured] = useState(false);

  // Persisted only when "Keep me signed in on this device" is enabled
  const sessionToken = ownerSessionToken;
  const setSessionToken = setOwnerSessionToken;
  const isFirebaseOwnerSignedIn = (firebaseUser?.email || '').trim().toLowerCase() === 'savin@owner.com';
  const isPortalAuthenticated = Boolean(sessionToken || isFirebaseOwnerSignedIn);
  const [ownerUsername, setOwnerUsername] = useState<string>('');
  const [authStep, setAuthStep] = useState<'credentials' | 'otp'>('credentials');

  // First-run setup form (when env vars & vault are both empty)
  const [setupUser, setSetupUser] = useState('');
  const [setupPass, setSetupPass] = useState('');
  const [setupPhone, setSetupPhone] = useState('');

  // Login step 1 & step 2 state
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otpToken, setOtpToken] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [authError, setAuthError] = useState('');
  const [authStatusMsg, setAuthStatusMsg] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [linkingGoogle, setLinkingGoogle] = useState(false);
  const [googleLinkError, setGoogleLinkError] = useState('');
  const [recaptchaMode, setRecaptchaMode] = useState<'invisible' | 'normal'>('invisible');

  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);
  const cancelOtpFlowRef = useRef<(() => void) | null>(null);
  const recaptchaContainerId = 'owner-recaptcha-container';

  // Separated Dashboard state
  const [section, setSection] = useState<PlatformSection>('overview');
  const [centreFilter, setCentreFilter] = useState<'all' | 'pending' | 'hold' | 'active' | 'suspended'>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeletePlanId, setConfirmDeletePlanId] = useState<string | null>(null);
  const [supportDraft, setSupportDraft] = useState<PlatformSupportConfig>(DEFAULT_SUPPORT_CONFIG);
  const [savingSupport, setSavingSupport] = useState(false);
  const [platformData, setPlatformData] = useState<ServerPlatformData>({
    billingConfig: { monthlySubscriptionsEnabled: true, annualSubscriptionsEnabled: true },
    supportConfig: DEFAULT_SUPPORT_CONFIG,
    centres: [],
    saasPlans: [],
    platformAnnouncements: [],
    auditLogs: [],
    subscriptionSubmissions: [],
    paymentReminders: [],
  });

  // Add centre form
  const [showAddCentre, setShowAddCentre] = useState(false);
  const [newCentre, setNewCentre] = useState({
    name: '',
    ownerName: '',
    email: '',
    phone: '',
    province: 'Western',
    district: '',
    planId: '',
    billingCycle: 'monthly' as 'monthly' | 'annual',
    status: 'active' as CentreTenant['status'],
  });

  // Add plan form
  const [newPlan, setNewPlan] = useState({
    name: '',
    audience: '',
    monthlyPrice: '',
    yearlyPrice: '',
    studentLimit: '250',
    branchLimit: '1',
    teacherLimit: '25',
    monthlyEnabled: true,
    annualEnabled: true,
  });

  // Announcement form
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementBody, setAnnouncementBody] = useState('');

  const clearRecaptcha = () => {
    if (recaptchaRef.current) {
      try {
        recaptchaRef.current.clear();
      } catch {
        // Ignore clear errors
      }
      recaptchaRef.current = null;
    }
    const el = document.getElementById(recaptchaContainerId);
    if (el) {
      el.innerHTML = '';
    }
    document.querySelectorAll('iframe[src*="recaptcha"], div[style*="2000000000"]').forEach((node) => {
      try {
        node.parentElement?.removeChild(node);
      } catch {
        // ignore
      }
    });
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/owner/status');
        if (!res.ok) throw new Error('Could not check owner configuration.');
        const data = (await res.json()) as { configured?: boolean };
        if (active) {
          setOwnerConfigured(Boolean(data.configured));
        }
      } catch {
        if (active) {
          setAuthError('Could not connect to Platform Owner server endpoint.');
        }
      } finally {
        if (active) setCheckingStatus(false);
      }
    })();
    return () => {
      active = false;
      clearRecaptcha();
    };
  }, []);

  const applySnapshot = useCallback(
    (snapshot: AdminPlatformSnapshot) => {
      setPlatformData({
        billingConfig: snapshot.billingConfig,
        supportConfig: snapshot.supportConfig,
        ownerPreferences: snapshot.ownerPreferences,
        centres: snapshot.centres,
        saasPlans: snapshot.saasPlans,
        platformAnnouncements: snapshot.platformAnnouncements,
        auditLogs: snapshot.auditLogs,
        subscriptionSubmissions: snapshot.subscriptionSubmissions,
        paymentReminders: snapshot.paymentReminders,
        rulesMissing: snapshot.rulesMissing,
        authMissing: snapshot.authMissing,
        serverSyncOk: false,
        currentEmail: snapshot.currentEmail,
        currentUid: snapshot.currentUid,
        deniedCollections: snapshot.deniedCollections,
        errorMessage: snapshot.errorMessage,
      });
      if (snapshot.supportConfig) {
        setSupportDraft({
          phone: snapshot.supportConfig.phone || DEFAULT_SUPPORT_CONFIG.phone,
          whatsapp: snapshot.supportConfig.whatsapp || DEFAULT_SUPPORT_CONFIG.whatsapp,
          email: snapshot.supportConfig.email || DEFAULT_SUPPORT_CONFIG.email,
          note: snapshot.supportConfig.note || DEFAULT_SUPPORT_CONFIG.note,
        });
      }
      if (snapshot.ownerPreferences) {
        applyAccountPreferences({
          preferredTheme: snapshot.ownerPreferences.preferredTheme,
          preferredLanguage: snapshot.ownerPreferences.preferredLanguage,
        });
      }
      void refreshPublicPlatform();
    },
    [applyAccountPreferences, refreshPublicPlatform],
  );

  const fetchPlatformData = useCallback(async () => {
    const snapshot = await loadAdminPlatformSnapshotCloud();
    // If signed in with OTP/password only (no linked Firebase Google user yet),
    // populate the portal immediately from the authenticated server session.
    if (snapshot.authMissing && sessionToken) {
      try {
        const res = await fetch('/api/owner/platform', {
          headers: { Authorization: `Bearer ${sessionToken}` },
        });
        if (res.status === 401) {
          setSessionToken(null);
          setAuthError('Your Platform Owner session expired. Sign in again with Google Admin or OTP.');
          return;
        }
        if (res.ok) {
          const srv = (await res.json()) as Partial<AdminPlatformSnapshot> & {
            ownerUsername?: string;
            firestoreStatus?: {
              ok?: boolean;
              errorMessage?: string | null;
              missingRole?: string | null;
              projectId?: string | null;
            };
          };
          if (srv.ownerUsername) {
            setOwnerUsername((prev) => prev || srv.ownerUsername || '');
          }
          const serverOk = srv.firestoreStatus?.ok === true;
          const serverErr = srv.firestoreStatus?.errorMessage || '';
          const missingRole = srv.firestoreStatus?.missingRole || '';
          const statusMessage = serverOk
            ? 'Showing live server-synced data. Link your verified Platform Owner Google account to edit institutions, plans, and receipts directly in Firestore.'
            : missingRole
              ? `Server service account cannot access Firestore yet (missing ${missingRole}). Click "Link Google Admin" below and sign in with your verified Platform Owner Google account (savin@owner.com) to load and manage all Firestore data.`
              : serverErr
                ? `Server Firestore check reported: ${serverErr}. Click "Link Google Admin" below to sync directly via your verified Google account.`
                : snapshot.errorMessage;
          setPlatformData({
            billingConfig: srv.billingConfig ?? snapshot.billingConfig,
            supportConfig: srv.supportConfig ?? snapshot.supportConfig,
            ownerPreferences: srv.ownerPreferences ?? snapshot.ownerPreferences,
            centres: Array.isArray(srv.centres) ? srv.centres : snapshot.centres,
            saasPlans: Array.isArray(srv.saasPlans) && srv.saasPlans.length > 0 ? srv.saasPlans : snapshot.saasPlans,
            platformAnnouncements: Array.isArray(srv.platformAnnouncements)
              ? srv.platformAnnouncements
              : snapshot.platformAnnouncements,
            auditLogs: Array.isArray(srv.auditLogs) ? srv.auditLogs : snapshot.auditLogs,
            subscriptionSubmissions: Array.isArray(srv.subscriptionSubmissions)
              ? srv.subscriptionSubmissions
              : snapshot.subscriptionSubmissions,
            paymentReminders: Array.isArray(srv.paymentReminders)
              ? srv.paymentReminders
              : snapshot.paymentReminders,
            rulesMissing: true,
            authMissing: true,
            serverSyncOk: serverOk,
            errorMessage: statusMessage,
          });
          if (srv.supportConfig) {
            setSupportDraft({
              phone: srv.supportConfig.phone || DEFAULT_SUPPORT_CONFIG.phone,
              whatsapp: srv.supportConfig.whatsapp || DEFAULT_SUPPORT_CONFIG.whatsapp,
              email: srv.supportConfig.email || DEFAULT_SUPPORT_CONFIG.email,
              note: srv.supportConfig.note || DEFAULT_SUPPORT_CONFIG.note,
            });
          }
          if (srv.ownerPreferences) {
            applyAccountPreferences({
              preferredTheme: srv.ownerPreferences.preferredTheme,
              preferredLanguage: srv.ownerPreferences.preferredLanguage,
            });
          }
          return;
        }
      } catch {
        // Fall through to apply the Firestore auth-missing snapshot below
      }
    }
    applySnapshot(snapshot);
    if (auth.currentUser?.email) {
      const email = auth.currentUser.email;
      setOwnerUsername((prev) => prev || email);
    }
  }, [applyAccountPreferences, applySnapshot, sessionToken, setSessionToken]);

  const handleLinkOrSignInGoogle = useCallback(
    async (isLoginScreen: boolean) => {
      setLinkingGoogle(true);
      setGoogleLinkError('');
      if (isLoginScreen) {
        setAuthError('');
        setAuthStatusMsg('');
      }
      try {
        await applyAuthPersistence(keepSignedIn);
        const cred = await signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);

        // When already signed in as Platform Owner (savin@owner.com + password),
        // linking a Google account connects Firestore access via either savin@owner.com or /admins/{uid}.
        if (!isLoginScreen && sessionToken) {
          const snapshot = await loadAdminPlatformSnapshotCloud();
          applySnapshot(snapshot);
          setOwnerUsername((prev) => prev || cred.user.email || 'Platform Owner');
          if (!snapshot.rulesMissing) {
            setGoogleLinkError('');
            pushToast(`Connected ${cred.user.email || 'Admin Google account'} — live Firestore synced.`, 'success');
          } else {
            const msg =
              snapshot.errorMessage ||
              `Connected ${cred.user.email || 'Google account'}, but Firestore denied access. Add doc /admins/${cred.user.uid} in Firebase Console and publish firestore.rules.`;
            setGoogleLinkError(msg);
            pushToast(msg, 'warning');
          }
          return;
        }

        const idToken = await cred.user.getIdToken(true);

        const verifyRes = await fetch('/api/owner/google-session', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ remember: keepSignedIn }),
        });
        const verifyData = (await verifyRes.json().catch(() => ({}))) as {
          sessionToken?: string;
          username?: string;
          error?: string;
        };
        if (!verifyRes.ok || !verifyData.sessionToken) {
          const emailLabel = cred.user.email || 'selected Google account';
          const msg =
            verifyData.error === 'Not authorized as platform owner.'
              ? `${emailLabel} is not authorized as Platform Owner. Sign in with savin@owner.com.`
              : verifyData.error ||
                `${emailLabel} is not authorized as Platform Owner. Pick your verified Platform Owner Google account (savin@owner.com).`;
          if (isLoginScreen) {
            setAuthError(msg);
          } else {
            setGoogleLinkError(msg);
            pushToast(msg, 'error');
          }
          return;
        }
        setGoogleLinkError('');
        setSessionToken(verifyData.sessionToken, keepSignedIn);
        setOwnerUsername(verifyData.username || cred.user.email || 'Platform Owner');
        pushToast(`Connected ${cred.user.email || 'Admin Google account'} — syncing Firestore.`, 'success');
        if (!isLoginScreen) {
          await fetchPlatformData();
        }
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : '';
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        let msg = 'Could not connect Google account. Please try again.';
        if (code === 'auth/popup-blocked') {
          msg = 'Browser blocked the Google sign-in popup. Allow popups for this site (or open it in a new browser tab) and click Link Google Admin again.';
        } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
          msg = 'Google sign-in popup was closed before completing.';
        } else if (code === 'auth/unauthorized-domain') {
          msg = `Domain "${host}" is not authorized in Firebase Authentication → Settings → Authorized domains.`;
        } else if (err instanceof Error && err.message) {
          msg = err.message;
        }
        if (isLoginScreen) {
          setAuthError(msg);
        } else {
          setGoogleLinkError(msg);
          pushToast(msg, 'error');
        }
      } finally {
        setLinkingGoogle(false);
      }
    },
    [applySnapshot, fetchPlatformData, keepSignedIn, pushToast, sessionToken, setSessionToken],
  );

  useEffect(() => {
    if ((sessionToken || isFirebaseOwnerSignedIn) && authReady) {
      void fetchPlatformData();
    }
  }, [sessionToken, isFirebaseOwnerSignedIn, authReady, firebaseUser?.uid, firebaseUser?.emailVerified, fetchPlatformData]);

  const runOwnerAction = async (
    action: () => Promise<AdminPlatformSnapshot>,
    successMsg?: string,
  ): Promise<AdminPlatformSnapshot | null> => {
    try {
      const updated = await action();
      applySnapshot(updated);
      if (updated.rulesMissing && updated.errorMessage) {
        pushToast(updated.errorMessage, 'error');
        return null;
      }
      if (successMsg) pushToast(successMsg, 'success');
      return updated;
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Action failed.', 'error');
      return null;
    }
  };

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      const res = await fetch('/api/owner/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: setupUser.trim(),
          password: setupPass,
          phone: setupPhone.trim(),
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setAuthError(data.error || 'Could not configure owner account.');
        return;
      }
      setOwnerConfigured(true);
      setSetupPass('');
      setSetupPhone('');
      setAuthStatusMsg('Platform Owner credentials saved securely. Sign in now to verify with Firebase SMS OTP.');
    } catch {
      setAuthError('Network error while saving owner configuration.');
    } finally {
      setAuthBusy(false);
    }
  };

  const formatFirebaseOtpError = (err: unknown): { message: string; suggestVisibleRecaptcha: boolean } => {
    const raw = err instanceof Error ? err.message : String(err || '');
    const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
    const host = typeof window !== 'undefined' ? window.location.hostname : '';

    if (raw === '__OTP_FLOW_CANCELLED__') {
      return { message: 'OTP request cancelled.', suggestVisibleRecaptcha: false };
    }
    if (code === 'auth/unauthorized-domain' || raw.includes('auth/unauthorized-domain')) {
      return {
        message: `Domain "${host}" is not authorized in Firebase Console (eng-lms → Authentication → Settings → Authorized domains). Add "${host}" there and try again.`,
        suggestVisibleRecaptcha: false,
      };
    }
    if (
      code === 'auth/captcha-check-failed' ||
      code === 'auth/invalid-app-credential' ||
      raw.includes('auth/captcha-check-failed') ||
      raw.includes('auth/invalid-app-credential')
    ) {
      return {
        message: `Firebase reCAPTCHA check failed on "${host}". Confirm "${host}" is in Firebase Authorized domains, or retry with the visible reCAPTCHA box.`,
        suggestVisibleRecaptcha: true,
      };
    }
    if (code === 'auth/network-request-failed' || raw.includes('auth/network-request-failed')) {
      return {
        message: 'Could not reach Google reCAPTCHA / Firebase servers. Check your connection or disable any browser proxy/ad-block extension for this site.',
        suggestVisibleRecaptcha: true,
      };
    }
    if (code === 'auth/too-many-requests' || raw.includes('auth/too-many-requests')) {
      return {
        message: 'Too many OTP verification attempts. Please wait a few minutes and try again.',
        suggestVisibleRecaptcha: false,
      };
    }
    if (code === 'auth/internal-error' || raw.includes('auth/internal-error')) {
      return {
        message: `Firebase reCAPTCHA could not initialize on "${host}". Try the visible reCAPTCHA box or ensure "${host}" is in Firebase Authorized domains.`,
        suggestVisibleRecaptcha: true,
      };
    }
    if (raw.includes('RECAPTCHA_TIMEOUT') || raw.includes('RECAPTCHA_WIDGET_ERROR')) {
      return {
        message: `reCAPTCHA verification timed out or was blocked on "${host}". Try the visible reCAPTCHA checkbox below and confirm "${host}" is added to Firebase Authorized domains.`,
        suggestVisibleRecaptcha: true,
      };
    }
    return {
      message: raw || 'Unable to send Firebase mobile OTP.',
      suggestVisibleRecaptcha: false,
    };
  };

  const verifyRecaptchaToken = async (mode: 'invisible' | 'normal'): Promise<string> => {
    clearRecaptcha();
    const abortController = new AbortController();

    return await new Promise<string>((resolve, reject) => {
      let settled = false;
      let timerId: number | null = null;

      const finishReject = (error: Error) => {
        if (settled) return;
        settled = true;
        if (timerId !== null) window.clearTimeout(timerId);
        cancelOtpFlowRef.current = null;
        reject(error);
      };

      const finishResolve = (token: string) => {
        if (settled) return;
        settled = true;
        if (timerId !== null) window.clearTimeout(timerId);
        cancelOtpFlowRef.current = null;
        resolve(token);
      };

      cancelOtpFlowRef.current = () => {
        abortController.abort();
        clearRecaptcha();
        finishReject(new Error('__OTP_FLOW_CANCELLED__'));
      };

      const timeoutMs = mode === 'invisible' ? 15000 : 120000;
      timerId = window.setTimeout(() => {
        finishReject(new Error('RECAPTCHA_TIMEOUT'));
      }, timeoutMs);

      let verifier: RecaptchaVerifier;
      try {
        verifier = new RecaptchaVerifier(auth, recaptchaContainerId, {
          size: mode,
          callback: (token: string) => {
            if (token) finishResolve(token);
          },
          'expired-callback': () => {
            finishReject(new Error('RECAPTCHA_TIMEOUT'));
          },
          'error-callback': () => {
            finishReject(new Error('RECAPTCHA_WIDGET_ERROR'));
          },
        });
      } catch (err) {
        finishReject(err instanceof Error ? err : new Error('RECAPTCHA_WIDGET_ERROR'));
        return;
      }

      recaptchaRef.current = verifier;

      void verifier
        .render()
        .then(() => {
          if (settled) return '';
          if (mode === 'normal') {
            setAuthStatusMsg('Tick the "I\'m not a robot" verification box below to send the SMS OTP.');
          } else {
            setAuthStatusMsg('Completing Firebase security check and sending SMS OTP...');
          }
          return verifier.verify();
        })
        .then((token) => {
          if (token) finishResolve(token);
        })
        .catch((err) => {
          finishReject(err instanceof Error ? err : new Error(String(err)));
        });
    });
  };

  const dispatchFirebaseOtp = async (step1Token: string, mode: 'invisible' | 'normal') => {
    const recaptchaToken = await verifyRecaptchaToken(mode);
    if (!recaptchaToken) {
      throw new Error('RECAPTCHA_WIDGET_ERROR');
    }

    setAuthStatusMsg('Sending 6-digit SMS OTP via Firebase...');
    const fetchController = new AbortController();
    const fetchTimer = window.setTimeout(() => fetchController.abort(), 20000);
    cancelOtpFlowRef.current = () => {
      fetchController.abort();
    };

    try {
      const otpRes = await fetch('/api/owner/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: fetchController.signal,
        body: JSON.stringify({ step1Token, recaptchaToken }),
      });
      const otpData = (await otpRes.json()) as { otpToken?: string; message?: string; error?: string };
      if (!otpRes.ok || !otpData.otpToken) {
        throw new Error(otpData.error || 'Failed to dispatch Firebase SMS OTP.');
      }
      setOtpToken(otpData.otpToken);
      setAuthStatusMsg(otpData.message || 'Verification code sent via Firebase SMS.');
      setAuthStep('otp');
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('Sending OTP timed out while contacting the server. Please try again.');
      }
      throw err;
    } finally {
      window.clearTimeout(fetchTimer);
      cancelOtpFlowRef.current = null;
    }
  };

  const submitCredentialsAndSendOtp = async () => {
    setAuthError('');
    setAuthStatusMsg('');
    const cleanUser = usernameInput.trim();
    if (!cleanUser || !passwordInput) {
      setAuthError('Enter your owner email and password.');
      return;
    }
    setAuthBusy(true);
    try {
      // Direct Firebase Email/Password sign-in (single login, persistent live Firestore access)
      if (cleanUser.includes('@')) {
        await applyAuthPersistence(keepSignedIn);
        const cred = await signInWithEmailAndPassword(auth, cleanUser, passwordInput);
        const idToken = await cred.user.getIdToken(true);
        const sessRes = await fetch('/api/owner/google-session', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ remember: keepSignedIn }),
        });
        const sessData = (await sessRes.json().catch(() => ({}))) as {
          sessionToken?: string;
          username?: string;
          error?: string;
        };
        if (!sessRes.ok || !sessData.sessionToken) {
          setAuthError(sessData.error || 'This account is not authorized as Platform Owner.');
          return;
        }
        setSessionToken(sessData.sessionToken, keepSignedIn);
        setOwnerUsername(sessData.username || cred.user.email || 'Platform Owner');
        setPasswordInput('');
        pushToast('Welcome back, Platform Owner.', 'success');
        return;
      }

      const credController = new AbortController();
      const credTimer = window.setTimeout(() => credController.abort(), 15000);
      cancelOtpFlowRef.current = () => credController.abort();

      let credRes: Response;
      try {
        credRes = await fetch('/api/owner/verify-credentials', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: credController.signal,
          body: JSON.stringify({
            username: usernameInput.trim(),
            password: passwordInput,
          }),
        });
      } finally {
        window.clearTimeout(credTimer);
      }

      const credData = (await credRes.json()) as { step1Token?: string; error?: string };
      if (!credRes.ok || !credData.step1Token) {
        setAuthError(credData.error || 'Invalid owner credentials.');
        return;
      }

      setAuthStatusMsg('Credentials verified. Initializing Firebase reCAPTCHA...');
      await dispatchFirebaseOtp(credData.step1Token, recaptchaMode);
    } catch (err) {
      const formatted = formatFirebaseOtpError(err);
      setAuthError(formatted.message);
      setAuthStatusMsg('');
      if (formatted.suggestVisibleRecaptcha && recaptchaMode === 'invisible') {
        setRecaptchaMode('normal');
      }
    } finally {
      cancelOtpFlowRef.current = null;
      clearRecaptcha();
      setAuthBusy(false);
    }
  };

  const handleVerifyCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitCredentialsAndSendOtp();
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (!/^\d{6}$/.test(otpCode.trim())) {
      setAuthError('Enter the 6-digit SMS OTP code.');
      return;
    }
    setAuthBusy(true);
    try {
      const res = await fetch('/api/owner/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          otpToken,
          code: otpCode.trim(),
          remember: keepSignedIn,
        }),
      });
      const data = (await res.json()) as {
        sessionToken?: string;
        username?: string;
        error?: string;
      };
      if (!res.ok || !data.sessionToken) {
        setAuthError(data.error || 'Invalid or expired OTP code.');
        return;
      }
      setSessionToken(data.sessionToken, keepSignedIn);
      setOwnerUsername(data.username || usernameInput.trim());
      setPasswordInput('');
      setOtpCode('');
      setOtpToken('');
      setAuthStep('credentials');
      pushToast('Platform Owner authenticated via Firebase OTP.', 'success');
    } catch {
      setAuthError('Failed to verify OTP code.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOutOwner = async () => {
    if (sessionToken) {
      try {
        await fetch('/api/owner/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${sessionToken}` },
        });
      } catch {
        // Ignore sign-out network issues
      }
    }
    await signOut(auth).catch(() => {});
    setSessionToken(null);
    setOwnerUsername('');
    setPasswordInput('');
    setOtpCode('');
    setOtpToken('');
    setAuthStep('credentials');
    setAuthError('');
    setGoogleLinkError('');
    setAuthStatusMsg('Signed out.');
  };

  if (sessionRestoring && !isPortalAuthenticated) {
    return (
      <div className="min-h-screen theme-banner text-white flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-9 h-9 rounded-full border-3 border-white/25 border-t-white animate-spin" />
          <p className="text-sm font-medium text-white/90">{tr('Restoring saved session…')}</p>
        </div>
      </div>
    );
  }

  // --- Unauthenticated / Separated Login Screen ---
  if (!isPortalAuthenticated) {
    return (
      <div className="min-h-screen theme-banner text-white flex flex-col">
        <header className="max-w-6xl w-full mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setArea('public')}
            className="inline-flex items-center gap-2 text-sm font-medium text-white/80 hover:text-white"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{tr('Back to Public Site')}</span>
          </button>
          <div className="flex items-center gap-2 sm:gap-3">
            <LanguageToggle compact inverted />
            <div className="hidden sm:block">
              <BrandLogo inverted size="sm" />
            </div>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-4 py-10">
          <div className="w-full max-w-md bg-white text-[#172033] rounded-2xl border border-slate-200 shadow-2xl p-6 sm:p-8">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-10 h-10 rounded-xl bg-[var(--theme-primary)] text-white flex items-center justify-center shrink-0">
                {authStep === 'otp' ? <Smartphone className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
              </div>
              <div>
                <h1 className="text-lg font-bold text-[var(--theme-primary)]">{tr('Platform Owner Portal')}</h1>
                <p className="text-xs text-[#64748B]">{tr('Separated SaaS Administration · Two-Step Firebase OTP')}</p>
              </div>
            </div>

            {authError && (
              <div className="mb-4 px-3.5 py-2.5 text-xs font-medium text-[#DC2626] bg-red-50 border border-red-200 rounded-lg">
                {tr(authError)}
              </div>
            )}

            {authStatusMsg && (
              <div className="mb-4 px-3.5 py-2.5 text-xs font-medium text-[var(--theme-accent)] theme-card-tint rounded-lg">
                {tr(authStatusMsg)}
              </div>
            )}

            {checkingStatus ? (
              <p className="text-sm text-[#64748B] py-8 text-center">{tr('Checking owner security status...')}</p>
            ) : !ownerConfigured ? (
              <form onSubmit={(e) => void handleBootstrap(e)} className="space-y-4">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-[#475569]">
                  {tr('First-run setup: configure your Platform Owner username, password, and mobile number for mandatory Firebase SMS OTP on every sign-in.')}
                </div>
                <label className="block">
                  <span className="text-xs font-semibold text-[#172033]">{tr('Owner Username')}</span>
                  <input
                    value={setupUser}
                    onChange={(e) => setSetupUser(e.target.value)}
                    placeholder={tr('Choose owner username')}
                    autoComplete="username"
                    className="mt-1 w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-[#172033]">{tr('Owner Password')}</span>
                  <input
                    type="password"
                    value={setupPass}
                    onChange={(e) => setSetupPass(e.target.value)}
                    placeholder={tr('Minimum 6 characters')}
                    autoComplete="new-password"
                    className="mt-1 w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-[#172033]">{tr('Mobile Number for Firebase OTP')}</span>
                  <input
                    type="tel"
                    value={setupPhone}
                    onChange={(e) => setSetupPhone(e.target.value)}
                    placeholder={tr('07XXXXXXXX or +94...')}
                    className="mt-1 w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg font-mono-num"
                  />
                </label>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-2.5 text-sm font-semibold theme-accent-btn rounded-lg disabled:opacity-60"
                >
                  {tr(authBusy ? 'Saving...' : 'Claim Owner Account')}
                </button>
              </form>
            ) : authStep === 'credentials' ? (
              <form onSubmit={(e) => void handleVerifyCredentials(e)} className="space-y-4">
                <label className="block">
                  <span className="text-xs font-semibold text-[#172033]">{tr('Owner Username')}</span>
                  <input
                    value={usernameInput}
                    onChange={(e) => setUsernameInput(e.target.value)}
                    placeholder={tr('Enter owner username')}
                    autoComplete="username"
                    className="mt-1 w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-semibold text-[#172033]">{tr('Password')}</span>
                  <div className="relative mt-1">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder={tr('Enter owner password')}
                      autoComplete="current-password"
                      className="w-full px-3.5 py-2.5 pr-10 text-sm border border-slate-300 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={tr(showPassword ? 'Hide password' : 'Show password')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#172033]"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </label>

                <div className="flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>{tr('Signs directly into Firebase Auth & live Firestore.')}</span>
                  </span>
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => {
                      clearRecaptcha();
                      setRecaptchaMode((m) => (m === 'invisible' ? 'normal' : 'invisible'));
                    }}
                    className="text-[var(--theme-accent)] hover:underline font-medium disabled:opacity-50"
                  >
                    {tr(recaptchaMode === 'invisible' ? 'Use visible reCAPTCHA' : 'Use invisible reCAPTCHA')}
                  </button>
                </div>

                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={authBusy}
                    className="flex-1 py-2.5 text-sm font-semibold theme-accent-btn rounded-lg disabled:opacity-60"
                  >
                    {tr(authBusy ? 'Signing In...' : 'Sign In to Owner Portal')}
                  </button>
                  {authBusy && (
                    <button
                      type="button"
                      onClick={() => cancelOtpFlowRef.current?.()}
                      className="px-3.5 py-2.5 text-xs font-semibold text-[#172033] border border-slate-300 hover:bg-slate-50 rounded-lg"
                    >
                      {tr('Cancel')}
                    </button>
                  )}
                </div>
              </form>
            ) : (
              <form onSubmit={(e) => void handleVerifyOtp(e)} className="space-y-4">
                <label className="block">
                  <span className="text-xs font-semibold text-[#172033]">{tr('6-Digit Firebase SMS OTP')}</span>
                  <input
                    inputMode="numeric"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="mt-1 w-full px-3.5 py-3 text-center text-lg tracking-[0.35em] font-mono-num font-bold border border-slate-300 rounded-lg"
                  />
                </label>

                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={keepSignedIn}
                    onChange={(e) => setKeepSignedIn(e.target.checked)}
                    className="rounded text-[var(--theme-accent)]"
                  />
                  <span>{tr('Keep me signed in on this device')}</span>
                </label>

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-2.5 text-sm font-semibold text-white bg-[#16A34A] hover:bg-green-700 rounded-lg disabled:opacity-60"
                >
                  {tr(authBusy ? 'Verifying Code...' : 'Verify OTP & Open Owner Dashboard')}
                </button>

                <div className="flex items-center justify-between pt-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthStep('credentials');
                      setOtpCode('');
                      setOtpToken('');
                      setAuthError('');
                      setAuthStatusMsg('');
                    }}
                    className="text-[#64748B] hover:text-[#172033] font-medium"
                  >
                    {tr('← Back to Password')}
                  </button>
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void submitCredentialsAndSendOtp()}
                    className="text-[var(--theme-accent)] hover:underline font-semibold"
                  >
                    {tr('Resend OTP')}
                  </button>
                </div>
              </form>
            )}

            <div id={recaptchaContainerId} className="mt-3 flex justify-center min-h-[2px]" />

            <div className="mt-5 pt-4 border-t border-slate-200 space-y-2.5">
              <p className="text-[11px] text-center text-[#64748B]">
                {tr('Recommended for full live Firestore sync')}
              </p>
              <button
                type="button"
                disabled={linkingGoogle || authBusy}
                onClick={() => void handleLinkOrSignInGoogle(true)}
                className="w-full min-h-[42px] px-4 py-2 text-xs sm:text-sm font-semibold bg-[#0F172A] hover:bg-slate-800 text-white rounded-lg inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>{tr(linkingGoogle ? 'Connecting Google...' : 'Sign in with Google Admin')}</span>
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // --- Authenticated Separated Platform Owner Dashboard ---
  const activeCentres = platformData.centres.filter((c) => c.status === 'active');
  const pendingCentres = platformData.centres.filter((c) => c.status === 'pending');
  const suspendedCentres = platformData.centres.filter((c) => c.status === 'suspended');
  const mrr = activeCentres.reduce((sum, c) => sum + c.monthlyFee, 0);

  const visibleCentres =
    section === 'requests'
      ? pendingCentres
      : centreFilter === 'all'
        ? platformData.centres
        : platformData.centres.filter((c) => c.status === centreFilter);

  const centreBarData = platformData.centres.map((c) => ({
    label: c.district || c.name.slice(0, 8),
    value: c.monthlyFee,
  }));

  const handleCentreStatus = async (id: string, status: CentreTenant['status']) => {
    await runOwnerAction(() => updateCentreCloud(id, { status }), `Updated centre status to ${status}.`);
  };

  const handleCentrePlanChange = async (id: string, planId: string, billingCycle: 'monthly' | 'annual') => {
    await runOwnerAction(
      () => updateCentreCloud(id, { planId, billingCycle }),
      'Updated centre subscription assignment.',
    );
  };

  const handleRemoveCentre = async (id: string) => {
    const updated = await runOwnerAction(() => deleteCentreCloud(id));
    setConfirmDeleteId(null);
    if (updated) pushToast('Tuition centre removed.', 'info');
  };

  const handleAddCentre = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCentre.name.trim() || !newCentre.ownerName.trim() || !newCentre.email.trim()) {
      pushToast('Enter institute name, owner name, and email.', 'error');
      return;
    }
    const updated = await runOwnerAction(() => addCentreCloud(newCentre), 'Added tuition centre.');
    if (updated) {
      setNewCentre({
        name: '',
        ownerName: '',
        email: '',
        phone: '',
        province: 'Western',
        district: '',
        planId: '',
        billingCycle: 'monthly',
        status: 'active',
      });
      setShowAddCentre(false);
    }
  };

  const handleToggleGlobalBilling = async (
    field: 'monthlySubscriptionsEnabled' | 'annualSubscriptionsEnabled',
    value: boolean,
  ) => {
    await runOwnerAction(
      () => updateBillingConfigCloud({ [field]: value }),
      `${field === 'monthlySubscriptionsEnabled' ? 'Monthly' : 'Annual'} subscriptions ${value ? 'enabled' : 'disabled'} globally.`,
    );
  };

  const handleAddPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlan.name.trim()) {
      pushToast('Enter a plan name.', 'error');
      return;
    }
    const monthlyVal = Math.max(0, Number(newPlan.monthlyPrice) || 0);
    const yearlyVal =
      newPlan.yearlyPrice.trim() === ''
        ? monthlyVal * 10
        : Math.max(0, Number(newPlan.yearlyPrice) || 0);
    const updated = await runOwnerAction(
      () =>
        addSaasPlanCloud({
          name: newPlan.name.trim(),
          audience: newPlan.audience.trim() || 'Tuition Institutes',
          monthlyPriceValue: monthlyVal,
          yearlyPriceValue: yearlyVal,
          studentLimit: Math.max(1, Number(newPlan.studentLimit) || 250),
          branchLimit: Math.max(1, Number(newPlan.branchLimit) || 1),
          teacherLimit: Math.max(1, Number(newPlan.teacherLimit) || 25),
          monthlyEnabled: newPlan.monthlyEnabled,
          annualEnabled: newPlan.annualEnabled,
        }),
      'Subscription plan created.',
    );
    if (updated) {
      setNewPlan({
        name: '',
        audience: '',
        monthlyPrice: '',
        yearlyPrice: '',
        studentLimit: '250',
        branchLimit: '1',
        teacherLimit: '25',
        monthlyEnabled: true,
        annualEnabled: true,
      });
    }
  };

  const handleUpdatePlan = async (planId: string, patch: Partial<SaasPlan>) => {
    await runOwnerAction(() => updateSaasPlanCloud(planId, patch), 'Subscription plan updated.');
  };

  const handleRemovePlan = async (planId: string) => {
    const updated = await runOwnerAction(() => deleteSaasPlanCloud(planId));
    setConfirmDeletePlanId(null);
    if (updated) pushToast('Subscription plan removed.', 'info');
  };

  const handleAddAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!announcementTitle.trim() || !announcementBody.trim()) return;
    const updated = await runOwnerAction(
      () => addAnnouncementCloud(announcementTitle.trim(), announcementBody.trim()),
      'Platform announcement published.',
    );
    if (updated) {
      setAnnouncementTitle('');
      setAnnouncementBody('');
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    const updated = await runOwnerAction(() => deleteAnnouncementCloud(id));
    if (updated) pushToast('Announcement deleted.', 'info');
  };

  const handleSaveSupportConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSupport(true);
    try {
      await runOwnerAction(
        () => updateSupportConfigCloud(supportDraft),
        'Hold screen contact details updated.',
      );
    } finally {
      setSavingSupport(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col theme-canvas">
      <header className="sticky top-0 z-30 h-[52px] sm:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-3 no-print">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <BrandLogo size="sm" />
          <span className="hidden sm:block h-5 w-px bg-slate-200 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#0F172A] truncate">{tr('MyClass Platform Owner Control')}</p>
            <p className="text-[11px] text-[#64748B] truncate hidden sm:block">
              {ownerUsername} · {tr('Centre approvals, subscriptions & billing')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <SriLankaClock className="hidden md:inline-flex" />
          <span className="hidden lg:inline-flex items-center gap-1.5 text-xs font-medium text-[#059669] bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg whitespace-nowrap">
            <KeyRound className="w-3.5 h-3.5" /> {tr('OTP Verified')}
          </span>
          <button
            type="button"
            onClick={() => void handleSignOutOwner()}
            className="px-2.5 sm:px-3.5 py-1.5 min-h-[34px] sm:min-h-[36px] text-xs font-semibold border border-slate-200 bg-white text-[#0F172A] hover:bg-slate-50 rounded-xl whitespace-nowrap"
          >
            {tr('Sign Out')}
          </button>
        </div>
      </header>

      {/* Always-visible System Owner Section Navigation */}
      <div className="sticky top-[52px] sm:top-16 z-20 bg-white border-b border-slate-200/90 no-print">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 flex items-center gap-1 overflow-x-auto thin-scroll">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            const count =
              item.id === 'centres'
                ? platformData.centres.length
                : item.id === 'requests'
                ? pendingCentres.length
                : item.id === 'company-payments'
                ? (platformData.subscriptionSubmissions || []).filter((s) => s.status === 'pending').length
                : item.id === 'plans'
                ? platformData.saasPlans.length
                : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2.5 text-xs whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                  active
                    ? 'border-[var(--theme-accent)] text-[var(--theme-accent-ink)] font-bold'
                    : 'border-transparent text-[#64748B] hover:text-[#0F172A] font-medium'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tr(item.label)}</span>
                {count > 0 && (
                  <span
                    className={`font-mono-num text-[10px] font-bold ${
                      item.id === 'requests' || item.id === 'company-payments'
                        ? 'text-[#DC2626]'
                        : 'text-[#64748B]'
                    }`}
                  >
                    ({count})
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 pt-3 sm:pt-6 pb-bottom-nav md:pb-10 space-y-4 sm:space-y-6 overflow-x-hidden">
          {platformData.rulesMissing && (() => {
            const isInfoState = Boolean(platformData.authMissing && platformData.serverSyncOk && !googleLinkError);
            return (
              <div
                className={`border rounded-xl p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 no-print ${
                  isInfoState
                    ? 'bg-sky-50 border-sky-200'
                    : 'bg-amber-50 border-amber-300'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  {isInfoState ? (
                    <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5 text-sky-700 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 sm:w-5 sm:h-5 text-[#B45309] shrink-0 mt-0.5" />
                  )}
                  <div className={`text-xs min-w-0 ${isInfoState ? 'text-sky-900' : 'text-[#78350F]'}`}>
                    <p className="font-bold">
                      {googleLinkError
                        ? tr('Could Not Connect Admin Google Account')
                        : isInfoState
                          ? tr('Connected via Server Session — Link Google Admin to Edit Cloud Data')
                          : platformData.authMissing
                            ? tr('Link Admin Google Account to Sync Data')
                            : platformData.currentEmail
                              ? tr('Admin Account or Firestore Rules Mismatch')
                              : tr('Connect Verified Admin Google Account')}
                    </p>
                    <p className="mt-0.5 break-words">
                      {googleLinkError ||
                        platformData.errorMessage ||
                        tr('Sign in with your verified Platform Owner Google account and publish firestore.rules in Firebase Console.')}
                    </p>
                    {platformData.currentUid && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] font-mono-num text-[#92400E]">
                        <span>UID: {platformData.currentUid}</span>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(platformData.currentUid || '').then(() => {
                              pushToast('Copied UID — add it under Firestore /admins/{uid} to grant admin access.', 'success');
                            });
                          }}
                          className="underline font-semibold hover:text-[#451A03]"
                        >
                          {tr('Copy UID')}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0 w-full sm:w-auto">
                  <button
                    type="button"
                    disabled={linkingGoogle}
                    onClick={() => void handleLinkOrSignInGoogle(false)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-bold bg-[#0F172A] text-white rounded-lg hover:bg-slate-800 whitespace-nowrap disabled:opacity-60"
                  >
                    {linkingGoogle
                      ? tr('Connecting...')
                      : platformData.authMissing
                        ? tr('Link Google Admin')
                        : tr('Switch Google')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGoogleLinkError('');
                      void fetchPlatformData();
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-bold text-white rounded-lg whitespace-nowrap ${
                      isInfoState ? 'bg-sky-700 hover:bg-sky-800' : 'bg-[#B45309] hover:bg-amber-800'
                    }`}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    {tr('Retry')}
                  </button>
                </div>
              </div>
            );
          })()}
          {section === 'overview' && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-4">
                {[
                  { label: 'Total Centres', value: String(platformData.centres.length) },
                  { label: 'Active Centres', value: String(activeCentres.length) },
                  { label: 'Pending Approvals', value: String(pendingCentres.length) },
                  { label: 'Suspended Centres', value: String(suspendedCentres.length) },
                  { label: 'Monthly MRR', value: formatLkr(mrr) },
                ].map((k) => (
                  <div key={k.label} className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 shadow-xs min-w-0">
                    <p className="text-[11px] sm:text-xs text-[#64748B] truncate">{tr(k.label)}</p>
                    <p className="text-lg sm:text-xl font-bold font-mono-num text-[var(--theme-primary)] mt-1 truncate">{k.value}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-6">
                <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-5 space-y-3 sm:space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-[var(--theme-primary)]">{tr('Global Subscription Controls')}</h2>
                    <button
                      type="button"
                      onClick={() => setSection('plans')}
                      className="text-xs font-semibold text-[var(--theme-accent)] hover:underline"
                    >
                      {tr('Manage Plans →')}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3.5 border border-slate-200 rounded-lg flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-[#172033]">{tr('Monthly Subscriptions')}</p>
                        <p className="text-[11px] text-[#64748B]">
                          {tr(platformData.billingConfig.monthlySubscriptionsEnabled ? 'Enabled' : 'Disabled')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void handleToggleGlobalBilling(
                            'monthlySubscriptionsEnabled',
                            !platformData.billingConfig.monthlySubscriptionsEnabled,
                          )
                        }
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                          platformData.billingConfig.monthlySubscriptionsEnabled
                            ? 'bg-[#16A34A] text-white'
                            : 'bg-slate-200 text-[#172033]'
                        }`}
                      >
                        {tr(platformData.billingConfig.monthlySubscriptionsEnabled ? 'Enabled' : 'Disabled')}
                      </button>
                    </div>
                    <div className="p-3.5 border border-slate-200 rounded-lg flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-[#172033]">{tr('Annual Subscriptions')}</p>
                        <p className="text-[11px] text-[#64748B]">
                          {tr(platformData.billingConfig.annualSubscriptionsEnabled ? 'Enabled' : 'Disabled')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void handleToggleGlobalBilling(
                            'annualSubscriptionsEnabled',
                            !platformData.billingConfig.annualSubscriptionsEnabled,
                          )
                        }
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                          platformData.billingConfig.annualSubscriptionsEnabled
                            ? 'bg-[#16A34A] text-white'
                            : 'bg-slate-200 text-[#172033]'
                        }`}
                      >
                        {tr(platformData.billingConfig.annualSubscriptionsEnabled ? 'Enabled' : 'Disabled')}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h2 className="text-sm font-bold text-[var(--theme-primary)] mb-3">{tr('Monthly Fee by Centre (LKR)')}</h2>
                  {centreBarData.length === 0 ? (
                    <div className="h-[150px] flex items-center justify-center border border-dashed border-slate-200 rounded-lg text-xs text-[#64748B]">
                      {tr('No registered tuition centres yet.')}
                    </div>
                  ) : (
                    <SvgBarChart data={centreBarData} formatValue={(v) => `Rs. ${Math.round(v / 1000)}k`} height={150} />
                  )}
                </div>
              </div>
            </>
          )}

          {(section === 'centres' || section === 'requests' || section === 'overview') && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-[var(--theme-primary)]">
                    {tr(section === 'requests' ? 'Pending Centre Approvals' : 'Tuition Centres & Approvals')}
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    {tr('Approve pending applications, assign subscription tiers, suspend access, or remove centres.')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  {section !== 'requests' && (
                    <div className="inline-flex p-1 bg-slate-100 rounded-lg overflow-x-auto thin-scroll max-w-full">
                      {(['all', 'pending', 'hold', 'active', 'suspended'] as const).map((tab) => (
                        <button
                          key={tab}
                          type="button"
                          onClick={() => setCentreFilter(tab)}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-md capitalize whitespace-nowrap shrink-0 ${
                            centreFilter === tab ? 'bg-white text-[var(--theme-primary)] shadow-sm' : 'text-[#64748B]'
                          }`}
                        >
                          {tr(tab)}
                        </button>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowAddCentre((v) => !v)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold theme-accent-btn rounded-lg whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" /> {tr('Add Centre')}
                  </button>
                </div>
              </div>

              {showAddCentre && (
                <form onSubmit={(e) => void handleAddCentre(e)} className="p-4 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <input
                    value={newCentre.name}
                    onChange={(e) => setNewCentre({ ...newCentre, name: e.target.value })}
                    placeholder={tr('Institute Name *')}
                    className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                  <input
                    value={newCentre.ownerName}
                    onChange={(e) => setNewCentre({ ...newCentre, ownerName: e.target.value })}
                    placeholder={tr('Owner Name *')}
                    className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                  <input
                    type="email"
                    value={newCentre.email}
                    onChange={(e) => setNewCentre({ ...newCentre, email: e.target.value })}
                    placeholder={tr('Owner Email *')}
                    className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                  <input
                    value={newCentre.phone}
                    onChange={(e) => setNewCentre({ ...newCentre, phone: e.target.value })}
                    placeholder={tr('Phone')}
                    className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                  <input
                    value={newCentre.district}
                    onChange={(e) => setNewCentre({ ...newCentre, district: e.target.value })}
                    placeholder={tr('District (e.g. Colombo)')}
                    className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                  <select
                    value={newCentre.planId}
                    onChange={(e) => setNewCentre({ ...newCentre, planId: e.target.value })}
                    className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">{tr('No plan assigned')}</option>
                    {platformData.saasPlans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={newCentre.billingCycle}
                    onChange={(e) => setNewCentre({ ...newCentre, billingCycle: e.target.value as 'monthly' | 'annual' })}
                    className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="monthly">{tr('Monthly Billing')}</option>
                    <option value="annual">{tr('Annual Billing')}</option>
                  </select>
                  <div className="flex gap-2">
                    <button type="submit" className="flex-1 px-3 py-2 text-xs font-semibold text-white bg-[#16A34A] rounded-lg">
                      {tr('Save Centre')}
                    </button>
                    <button type="button" onClick={() => setShowAddCentre(false)} className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white">
                      {tr('Cancel')}
                    </button>
                  </div>
                </form>
              )}

              {visibleCentres.length === 0 ? (
                <p className="text-xs text-[#64748B] py-6 text-center">
                  {tr(section === 'requests' ? 'No pending centre approval requests.' : 'No tuition centres match this view yet.')}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm min-w-[820px]">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs text-[#64748B]">
                        <th className="py-2.5 pr-3">{tr('Institute')}</th>
                        <th className="py-2.5 pr-3">{tr('Owner / Location')}</th>
                        <th className="py-2.5 pr-3">{tr('Subscription Plan')}</th>
                        <th className="py-2.5 pr-3 text-right">{tr('Monthly Equiv.')}</th>
                        <th className="py-2.5 pr-3">{tr('Status')}</th>
                        <th className="py-2.5 text-right">{tr('Actions')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {visibleCentres.map((c) => (
                        <tr key={c.id} className="hover:bg-slate-50">
                          <td className="py-3 pr-3">
                            <p className="text-xs font-bold text-[#172033]">{c.name}</p>
                            <p className="text-[11px] font-mono-num text-[#64748B]">
                              {c.institutionCode ? `${c.institutionCode} · ` : ''}{c.email}
                            </p>
                          </td>
                          <td className="py-3 pr-3 text-xs text-[#475569]">
                            <p>{c.ownerName}</p>
                            <p className="text-[#64748B]">
                              {[c.district, c.province ? tr(c.province) : ''].filter(Boolean).join(', ')}
                            </p>
                          </td>
                          <td className="py-3 pr-3">
                            <div className="flex items-center gap-1.5">
                              <select
                                aria-label={c.name}
                                value={c.planId}
                                onChange={(e) =>
                                  void handleCentrePlanChange(c.id, e.target.value, c.billingCycle || 'monthly')
                                }
                                className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                              >
                                <option value="unassigned">{tr('Unassigned')}</option>
                                {platformData.saasPlans.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name}
                                  </option>
                                ))}
                              </select>
                              <select
                                aria-label={c.billingCycle || 'monthly'}
                                value={c.billingCycle || 'monthly'}
                                onChange={(e) =>
                                  void handleCentrePlanChange(c.id, c.planId, e.target.value as 'monthly' | 'annual')
                                }
                                className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                              >
                                <option value="monthly">{tr('Monthly')}</option>
                                <option value="annual">{tr('Annual')}</option>
                              </select>
                            </div>
                          </td>
                          <td className="py-3 pr-3 text-xs font-mono-num text-right">
                            {c.monthlyFee === 0 ? tr('Free') : formatLkr(c.monthlyFee)}
                          </td>
                          <td className="py-3 pr-3">
                            <StatusLabel status={c.status} />
                          </td>
                          <td className="py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {c.status !== 'active' && (
                                <button
                                  type="button"
                                  onClick={() => void handleCentreStatus(c.id, 'active')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#16A34A] text-white rounded hover:bg-green-700"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  {tr(c.status === 'pending' ? 'Activate' : 'Reactivate')}
                                </button>
                              )}
                              {c.status !== 'hold' && (
                                <button
                                  type="button"
                                  onClick={() => void handleCentreStatus(c.id, 'hold')}
                                  className="px-2.5 py-1 text-[11px] font-semibold border border-amber-300 text-[#B45309] rounded hover:bg-amber-50"
                                >
                                  {tr('Hold')}
                                </button>
                              )}
                              {c.status === 'active' && (
                                <button
                                  type="button"
                                  onClick={() => void handleCentreStatus(c.id, 'suspended')}
                                  className="px-2.5 py-1 text-[11px] font-semibold border border-red-200 text-[#DC2626] rounded hover:bg-red-50"
                                >
                                  {tr('Suspend')}
                                </button>
                              )}
                              {confirmDeleteId === c.id ? (
                                <button
                                  type="button"
                                  onClick={() => void handleRemoveCentre(c.id)}
                                  className="px-2.5 py-1 text-[11px] font-semibold bg-[#DC2626] text-white rounded"
                                >
                                  {tr('Confirm Remove')}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(c.id)}
                                  aria-label={tr('Remove')}
                                  className="p-1.5 text-slate-400 hover:text-[#DC2626] rounded hover:bg-red-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {section === 'plans' && (
            <div className="space-y-6">
              {/* Global Monthly / Annual Subscription Toggles */}
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <h2 className="text-sm font-bold text-[var(--theme-primary)]">{tr('Global Subscription Billing Availability')}</h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  {tr('Enable or disable Monthly and Annual subscription billing across the entire public Pricing and Registration experience.')}
                </p>
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 border border-slate-200 rounded-xl flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-bold text-[#172033]">{tr('Monthly Subscriptions')}</p>
                      <p className="text-xs text-[#64748B]">{tr('Allow tuition centres to subscribe on a monthly cycle.')}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void handleToggleGlobalBilling(
                          'monthlySubscriptionsEnabled',
                          !platformData.billingConfig.monthlySubscriptionsEnabled,
                        )
                      }
                      className={`px-3.5 py-2 text-xs font-semibold rounded-lg shrink-0 ${
                        platformData.billingConfig.monthlySubscriptionsEnabled
                          ? 'bg-[#16A34A] text-white'
                          : 'bg-slate-200 text-[#172033]'
                      }`}
                    >
                      {tr(platformData.billingConfig.monthlySubscriptionsEnabled ? 'Enabled' : 'Disabled')}
                    </button>
                  </div>

                  <div className="p-4 border border-slate-200 rounded-xl flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-bold text-[#172033]">{tr('Annual Subscriptions')}</p>
                      <p className="text-xs text-[#64748B]">{tr('Allow tuition centres to subscribe on an annual cycle.')}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void handleToggleGlobalBilling(
                          'annualSubscriptionsEnabled',
                          !platformData.billingConfig.annualSubscriptionsEnabled,
                        )
                      }
                      className={`px-3.5 py-2 text-xs font-semibold rounded-lg shrink-0 ${
                        platformData.billingConfig.annualSubscriptionsEnabled
                          ? 'bg-[#16A34A] text-white'
                          : 'bg-slate-200 text-[#172033]'
                      }`}
                    >
                      {tr(platformData.billingConfig.annualSubscriptionsEnabled ? 'Enabled' : 'Disabled')}
                    </button>
                  </div>
                </div>
              </div>

              {/* Add Plan Form */}
              <form onSubmit={(e) => void handleAddPlan(e)} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <h2 className="text-sm font-bold text-[var(--theme-primary)]">{tr('Add Subscription Plan')}</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                  <label className="block">
                    <span className="text-xs font-semibold text-[#172033]">{tr('Plan Name *')}</span>
                    <input
                      value={newPlan.name}
                      onChange={(e) => setNewPlan({ ...newPlan, name: e.target.value })}
                      placeholder={tr('e.g. Growth')}
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-[#172033]">{tr('Audience')}</span>
                    <input
                      value={newPlan.audience}
                      onChange={(e) => setNewPlan({ ...newPlan, audience: e.target.value })}
                      placeholder={tr('e.g. Academies')}
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-[#172033]">{tr('Monthly Price (LKR)')}</span>
                    <input
                      type="number"
                      min={0}
                      value={newPlan.monthlyPrice}
                      onChange={(e) => setNewPlan({ ...newPlan, monthlyPrice: e.target.value })}
                      placeholder="4500"
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-[#172033]">{tr('Annual Price (LKR)')}</span>
                    <input
                      type="number"
                      min={0}
                      value={newPlan.yearlyPrice}
                      onChange={(e) => setNewPlan({ ...newPlan, yearlyPrice: e.target.value })}
                      placeholder={tr('Auto 10x mo')}
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-[#172033]">{tr('Student Limit')}</span>
                    <input
                      type="number"
                      min={1}
                      value={newPlan.studentLimit}
                      onChange={(e) => setNewPlan({ ...newPlan, studentLimit: e.target.value })}
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-[#172033]">{tr('Branch Limit')}</span>
                    <input
                      type="number"
                      min={1}
                      value={newPlan.branchLimit}
                      onChange={(e) => setNewPlan({ ...newPlan, branchLimit: e.target.value })}
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                  <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-[#172033]">
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={newPlan.monthlyEnabled}
                        onChange={(e) => setNewPlan({ ...newPlan, monthlyEnabled: e.target.checked })}
                      />
                      {tr('Enable Monthly Subscription')}
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={newPlan.annualEnabled}
                        onChange={(e) => setNewPlan({ ...newPlan, annualEnabled: e.target.checked })}
                      />
                      {tr('Enable Annual Subscription')}
                    </label>
                  </div>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold theme-accent-btn rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" /> {tr('Add Subscription Plan')}
                  </button>
                </div>
              </form>

              {/* Plans List */}
              {platformData.saasPlans.length === 0 ? (
                <EmptyState
                  title="No subscription plans configured"
                  description="Add a plan above to publish pricing and subscription options."
                />
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                  {platformData.saasPlans.map((p) => {
                    const monthlyOn = p.monthlyEnabled !== false;
                    const annualOn = p.annualEnabled !== false;
                    const isActive = p.active !== false;
                    return (
                      <div key={p.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 flex flex-col">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-lg font-bold text-[var(--theme-primary)]">{p.name}</h3>
                            <p className="text-xs text-[#64748B]">{p.audience}</p>
                          </div>
                          {confirmDeletePlanId === p.id ? (
                            <button
                              type="button"
                              onClick={() => void handleRemovePlan(p.id)}
                              className="px-2.5 py-1 text-[11px] font-semibold bg-[#DC2626] text-white rounded"
                            >
                              {tr('Confirm Remove')}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePlanId(p.id)}
                              aria-label={tr('Remove')}
                              className="p-1.5 text-slate-400 hover:text-[#DC2626] rounded hover:bg-red-50"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <label className="block">
                            <span className="text-[11px] font-semibold text-[#172033]">{tr('Monthly (LKR)')}</span>
                            <input
                              type="number"
                              min={0}
                              defaultValue={p.monthlyPriceValue}
                              onBlur={(e) => {
                                const val = Math.max(0, Number(e.target.value) || 0);
                                if (val !== p.monthlyPriceValue) {
                                  void handleUpdatePlan(p.id, { monthlyPriceValue: val });
                                }
                              }}
                              className="mt-1 w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-num"
                            />
                          </label>
                          <label className="block">
                            <span className="text-[11px] font-semibold text-[#172033]">{tr('Annual (LKR)')}</span>
                            <input
                              type="number"
                              min={0}
                              defaultValue={p.yearlyPriceValue}
                              onBlur={(e) => {
                                const val = Math.max(0, Number(e.target.value) || 0);
                                if (val !== p.yearlyPriceValue) {
                                  void handleUpdatePlan(p.id, { yearlyPriceValue: val });
                                }
                              }}
                              className="mt-1 w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-num"
                            />
                          </label>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <label className="block">
                            <span className="text-[11px] font-semibold text-[#172033]">{tr('Student Limit')}</span>
                            <input
                              type="number"
                              min={1}
                              defaultValue={p.studentLimit}
                              onBlur={(e) => {
                                const val = Math.max(1, Number(e.target.value) || 1);
                                if (val !== p.studentLimit) {
                                  void handleUpdatePlan(p.id, { studentLimit: val });
                                }
                              }}
                              className="mt-1 w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-num"
                            />
                          </label>
                          <label className="block">
                            <span className="text-[11px] font-semibold text-[#172033]">{tr('Branch Limit')}</span>
                            <input
                              type="number"
                              min={1}
                              defaultValue={p.branchLimit}
                              onBlur={(e) => {
                                const val = Math.max(1, Number(e.target.value) || 1);
                                if (val !== p.branchLimit) {
                                  void handleUpdatePlan(p.id, { branchLimit: val });
                                }
                              }}
                              className="mt-1 w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-num"
                            />
                          </label>
                        </div>

                        <div className="pt-2 border-t border-slate-100 space-y-2 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="text-[#475569]">{tr('Monthly Subscription')}</span>
                            <button
                              type="button"
                              onClick={() => void handleUpdatePlan(p.id, { monthlyEnabled: !monthlyOn })}
                              className={`px-2.5 py-1 font-semibold rounded ${
                                monthlyOn ? 'bg-green-50 text-[#15803D] border border-green-200' : 'bg-slate-100 text-[#64748B]'
                              }`}
                            >
                              {tr(monthlyOn ? 'Enabled' : 'Disabled')}
                            </button>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-[#475569]">{tr('Annual Subscription')}</span>
                            <button
                              type="button"
                              onClick={() => void handleUpdatePlan(p.id, { annualEnabled: !annualOn })}
                              className={`px-2.5 py-1 font-semibold rounded ${
                                annualOn ? 'bg-green-50 text-[#15803D] border border-green-200' : 'bg-slate-100 text-[#64748B]'
                              }`}
                            >
                              {tr(annualOn ? 'Enabled' : 'Disabled')}
                            </button>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-[#475569]">{tr('Plan Visibility')}</span>
                            <button
                              type="button"
                              onClick={() => void handleUpdatePlan(p.id, { active: !isActive })}
                              className={`px-2.5 py-1 font-semibold rounded ${
                                isActive ? 'theme-card-tint text-[var(--theme-accent)]' : 'bg-slate-100 text-[#64748B]'
                              }`}
                            >
                              {tr(isActive ? 'Active' : 'Hidden')}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {section === 'company-payments' && (
            <CompanyPaymentsPanel
              centres={platformData.centres}
              submissions={platformData.subscriptionSubmissions || []}
              reminders={platformData.paymentReminders || []}
              billingConfig={platformData.billingConfig}
              onSnapshot={applySnapshot}
              pushToast={pushToast}
              tr={tr}
            />
          )}

          {section === 'revenue' && (
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="text-base font-bold text-[var(--theme-primary)]">{tr(`Revenue Breakdown (ARR ${formatLkr(mrr * 12)})`)}</h2>
              <p className="text-xs text-[#64748B] mt-1 mb-4">{tr('Calculated from active registered centre subscriptions.')}</p>
              {centreBarData.length === 0 ? (
                <div className="h-[220px] flex items-center justify-center border border-dashed border-slate-200 rounded-lg text-xs text-[#64748B]">
                  {tr('No active centre subscriptions yet.')}
                </div>
              ) : (
                <SvgBarChart data={centreBarData} height={220} formatValue={(v) => formatLkr(v)} />
              )}
            </div>
          )}

          {section === 'announcements' && (
            <div className="space-y-5 max-w-3xl">
              <form onSubmit={(e) => void handleAddAnnouncement(e)} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h2 className="text-sm font-bold text-[var(--theme-primary)]">{tr('Publish Platform Announcement')}</h2>
                <input
                  value={announcementTitle}
                  onChange={(e) => setAnnouncementTitle(e.target.value)}
                  placeholder={tr('Title')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <textarea
                  rows={3}
                  value={announcementBody}
                  onChange={(e) => setAnnouncementBody(e.target.value)}
                  placeholder={tr('Announcement message for tenant owners...')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <button type="submit" className="px-4 py-2 text-xs font-semibold theme-accent-btn rounded-lg">
                  {tr('Publish Notice')}
                </button>
              </form>
              {platformData.platformAnnouncements.length === 0 ? (
                <EmptyState
                  title="No platform announcements"
                  description="Publish notices above to communicate with registered centre owners."
                />
              ) : (
                <div className="space-y-3">
                  {platformData.platformAnnouncements.map((a) => (
                    <div key={a.id} className="bg-white border border-slate-200 rounded-xl p-4 flex items-start justify-between gap-4">
                      <div>
                        <div className="flex gap-3 text-xs text-[#64748B]">
                          <span>{a.audience}</span>
                          <span className="font-mono-num">{a.date}</span>
                        </div>
                        <h3 className="text-sm font-bold text-[#172033] mt-1">{a.title}</h3>
                        <p className="text-xs text-[#475569] mt-1">{a.body}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteAnnouncement(a.id)}
                        className="p-1.5 text-slate-400 hover:text-[#DC2626] rounded"
                        aria-label={tr('Remove')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {section === 'audit' && (
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h2 className="text-sm font-bold text-[var(--theme-primary)] mb-3">{tr('Platform Audit Logs')}</h2>
              {platformData.auditLogs.length === 0 ? (
                <p className="text-xs text-[#64748B] py-6 text-center">{tr('No audit events recorded yet.')}</p>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {platformData.auditLogs.map((l) => (
                    <div key={l.id} className="py-2.5 flex flex-wrap justify-between gap-2">
                      <span>
                        <strong>{l.actor}</strong> ({l.role}) — {l.action} · {l.target}
                      </span>
                      <span className="font-mono-num text-[#64748B]">{l.timestamp}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {section === 'settings' && (
            <div className="space-y-6 max-w-3xl">
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div>
                  <h2 className="text-base font-bold text-[#10233F]">{tr('Platform Owner Appearance & Language')}</h2>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    {tr('Saved automatically to your Platform Owner account on the server.')}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-bold text-[#10233F] mb-2">{tr('Language')}</p>
                  <LanguageToggle />
                </div>
                <div>
                  <p className="text-xs font-bold text-[#10233F] mb-2">{tr('Color Theme')}</p>
                  <ThemePaletteGrid savedLabel="Theme saved to Platform Owner account." />
                </div>
              </div>

              <form onSubmit={(e) => void handleSaveSupportConfig(e)} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div>
                  <h2 className="text-base font-bold text-[#10233F]">{tr('Account On Hold — Owner Contact Details')}</h2>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    {tr('Shown on the Hold / Waiting for Activation screen for unactivated institutions and their staff.')}
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-xs font-semibold text-[#10233F]">{tr('Phone Number')}</span>
                    <input
                      value={supportDraft.phone}
                      onChange={(e) => setSupportDraft({ ...supportDraft, phone: e.target.value })}
                      placeholder="+94 71 888 2359"
                      className="mt-1 w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-[#10233F]">{tr('WhatsApp Number')}</span>
                    <input
                      value={supportDraft.whatsapp}
                      onChange={(e) => setSupportDraft({ ...supportDraft, whatsapp: e.target.value })}
                      placeholder="+94 71 888 2359"
                      className="mt-1 w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                    />
                  </label>
                </div>
                <label className="block">
                  <span className="text-xs font-semibold text-[#10233F]">{tr('Support Email')}</span>
                  <input
                    type="email"
                    value={supportDraft.email}
                    onChange={(e) => setSupportDraft({ ...supportDraft, email: e.target.value })}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-[#10233F]">{tr('Activation Instructions')}</span>
                  <textarea
                    rows={3}
                    value={supportDraft.note}
                    onChange={(e) => setSupportDraft({ ...supportDraft, note: e.target.value })}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </label>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingSupport}
                    className="theme-accent-btn px-5 py-2 text-xs font-bold rounded-lg disabled:opacity-60"
                  >
                    {savingSupport ? tr('Saving...') : tr('Save Contact Info')}
                  </button>
                </div>
              </form>
            </div>
          )}
      </main>

      <BottomNavBar
        mobileOnly
        tr={tr}
        accountTitle={tr('Platform Owner Control')}
        accountSubtitle={ownerUsername || undefined}
        leftItems={[
          {
            id: 'overview',
            label: 'Overview',
            icon: LayoutDashboard,
            active: section === 'overview',
            onClick: () => setSection('overview'),
          },
          {
            id: 'centres',
            label: 'Centres',
            icon: Building2,
            active: section === 'centres',
            onClick: () => setSection('centres'),
          },
        ]}
        centerAction={{
          id: 'requests',
          label: 'Approvals',
          icon: ClipboardList,
          active: section === 'requests',
          badge: pendingCentres.length,
          onClick: () => setSection('requests'),
        }}
        rightItem={{
          id: 'company-payments',
          label: 'Receipts',
          icon: Receipt,
          active: section === 'company-payments',
          badge: (platformData.subscriptionSubmissions || []).filter((s) => s.status === 'pending').length,
          onClick: () => setSection('company-payments'),
        }}
        groups={[
          {
            title: 'Platform Administration',
            items: NAV_ITEMS.map((item) => ({
              id: item.id,
              label: item.label,
              icon: item.icon,
              active: section === item.id,
              badge:
                item.id === 'requests'
                  ? pendingCentres.length
                  : item.id === 'company-payments'
                  ? (platformData.subscriptionSubmissions || []).filter((s) => s.status === 'pending').length
                  : undefined,
              onClick: () => setSection(item.id),
            })),
          },
        ]}
        footerActions={[
          {
            id: 'public',
            label: 'Public Site',
            icon: ArrowLeft,
            onClick: () => setArea('public'),
          },
          {
            id: 'signout',
            label: 'Sign Out',
            icon: LogOut,
            danger: true,
            onClick: () => void handleSignOutOwner(),
          },
        ]}
      />
    </div>
  );
};
