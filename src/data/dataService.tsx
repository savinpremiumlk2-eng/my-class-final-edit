import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import {
  browserPopupRedirectResolver,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type {
  AppDatabase,
  AppArea,
  CashHandover,
  DashboardSection,
  Language,
  OwnerBillingOverview,
  PlatformBillingConfig,
  PlatformSection,
  PlatformSupportConfig,
  PortalSection,
  PublicPage,
  SaasPlan,
  StaffAccount,
  StaffRole,
  TeacherSection,
  ThemeId,
  ThemePreference,
  UserRole,
} from '../types';
import { evaluateInstitutionBilling, type BillingEvaluation } from '../utils/billing';
import {
  loadOwnerBillingCloud,
  loadPublicPlatformCloud,
  registerPlatformCentreCloud,
  saveOwnerPreferencesCloud,
} from '../lib/firebasePlatform';
import { getDeviceLabel, getOrCreateDeviceId } from '../lib/device';
import { createEmptyDatabase } from './initialState';
import { resolveActiveTheme, THEMES } from '../utils/themes';
import { tr as translateText } from './translations';
import {
  analyticsPromise,
  applyAuthPersistence,
  auth,
  firestore,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { canonicalInstitutionKey, enforceSlicePrimaryKeys } from '../utils/primaryKeys';
import { detectUserRoleFromCredentials, getSriLankaTime } from '../utils/logic';
import {
  appendStaffSecurityLogCloud,
  getPublicCentreStatusCloud,
  getStaffUserBinding,
  isRulesPermissionError,
  loadOwnerWorkspaceForStaffCloud,
  lookupStaffIndexCloud,
  updateStaffDeviceRecordCloud,
  type CloudStaffAccount,
} from '../lib/firebaseStaff';
import { doc as fsDoc, getDoc as fsGetDoc } from 'firebase/firestore';

const LEGACY_STORAGE_KEY = 'myclass_db_v1';
const LEGACY_DEMO_KEY = 'myclass_demo_db_v1';
const LANG_STORAGE_KEY = 'myclass_lang_v1';
const THEME_STORAGE_KEY = 'myclass_theme_v1';
const SOUND_MUTED_STORAGE_KEY = 'myclass_sound_muted_v1';
const AUTO_PRINT_STORAGE_KEY = 'myclass_auto_print_v1';
const MARK_ATT_ON_PAY_STORAGE_KEY = 'myclass_mark_att_on_pay_v1';
const KEEP_SIGNED_IN_KEY = 'myclass_keep_signed_in_v1';
const LAST_AREA_KEY = 'myclass_last_area_v1';
const LAST_DASHBOARD_SECTION_KEY = 'myclass_last_dashboard_section_v1';
const OWNER_SESSION_KEY = 'myclass_owner_session_v1';
const PENDING_SIGNUP_PREFIX = 'myclass_pending_signup_v1_';
const PLATFORM_OWNER_EMAIL = 'savin@owner.com';

const RESTORABLE_AREAS: AppArea[] = [
  'dashboard',
  'onboarding',
  'manager',
  'teacher',
  'card-marker',
  'portal',
  'platform-owner',
  'public',
];

function readKeepSignedIn(): boolean {
  try {
    return localStorage.getItem(KEEP_SIGNED_IN_KEY) !== '0';
  } catch {
    return true;
  }
}

function saveKeepSignedIn(value: boolean): void {
  try {
    localStorage.setItem(KEEP_SIGNED_IN_KEY, value ? '1' : '0');
  } catch {
    // ignore
  }
}

function readSavedLastArea(): AppArea | null {
  try {
    const raw = localStorage.getItem(LAST_AREA_KEY) as AppArea | null;
    if (raw && RESTORABLE_AREAS.includes(raw)) return raw;
  } catch {
    // ignore
  }
  return null;
}

function saveLastArea(next: AppArea): void {
  if (!RESTORABLE_AREAS.includes(next)) return;
  try {
    localStorage.setItem(LAST_AREA_KEY, next);
  } catch {
    // ignore
  }
}

function readSavedDashboardSection(): DashboardSection {
  try {
    const raw = localStorage.getItem(LAST_DASHBOARD_SECTION_KEY) as DashboardSection | null;
    if (raw) return raw;
  } catch {
    // ignore
  }
  return 'overview';
}

function saveDashboardSection(next: DashboardSection): void {
  try {
    localStorage.setItem(LAST_DASHBOARD_SECTION_KEY, next);
  } catch {
    // ignore
  }
}

function readSavedOwnerSessionToken(): string | null {
  try {
    if (!readKeepSignedIn()) return null;
    const raw = localStorage.getItem(OWNER_SESSION_KEY);
    return raw && raw.length > 20 ? raw : null;
  } catch {
    return null;
  }
}

function saveOwnerSessionToken(token: string | null, remember = true): void {
  try {
    if (token && remember) {
      localStorage.setItem(OWNER_SESSION_KEY, token);
    } else {
      localStorage.removeItem(OWNER_SESSION_KEY);
    }
  } catch {
    // ignore
  }
}

function clearSavedSessionState(): void {
  try {
    localStorage.removeItem(LAST_AREA_KEY);
    localStorage.removeItem(LAST_DASHBOARD_SECTION_KEY);
    localStorage.removeItem(OWNER_SESSION_KEY);
  } catch {
    // ignore
  }
}

export function savePendingSignupProfile(
  uid: string,
  payload: {
    settings?: Partial<AppDatabase['settings']>;
    publicSite?: Partial<AppDatabase['publicSite']>;
    centres?: AppDatabase['centres'];
  },
): void {
  try {
    localStorage.setItem(`${PENDING_SIGNUP_PREFIX}${uid}`, JSON.stringify(payload));
  } catch {
    // ignore
  }
}

function readPendingSignupProfile(uid: string): {
  settings?: Partial<AppDatabase['settings']>;
  publicSite?: Partial<AppDatabase['publicSite']>;
  centres?: AppDatabase['centres'];
} | null {
  try {
    const raw = localStorage.getItem(`${PENDING_SIGNUP_PREFIX}${uid}`);
    if (!raw) return null;
    return JSON.parse(raw) as {
      settings?: Partial<AppDatabase['settings']>;
      publicSite?: Partial<AppDatabase['publicSite']>;
      centres?: AppDatabase['centres'];
    };
  } catch {
    return null;
  }
}

function clearPendingSignupProfile(uid: string): void {
  try {
    localStorage.removeItem(`${PENDING_SIGNUP_PREFIX}${uid}`);
  } catch {
    // ignore
  }
}

export const ARRAY_SLICE_KEYS = [
  'branches',
  'halls',
  'subjects',
  'classes',
  'teachers',
  'staff',
  'students',
  'attendance',
  'sessions',
  'feePlans',
  'invoices',
  'payments',
  'expenses',
  'exams',
  'results',
  'questionBank',
  'materials',
  'assignments',
  'onlineClasses',
  'templates',
  'deliveryLogs',
  'enquiries',
  'centres',
  'saasPlans',
  'auditLogs',
  'platformAnnouncements',
  'cashHandovers',
] as const;

export type ArraySliceKey = (typeof ARRAY_SLICE_KEYS)[number];
export type CloudSyncStatus = 'local' | 'unverified' | 'syncing' | 'synced' | 'error';

export interface PublicPlatformState {
  billingConfig: PlatformBillingConfig;
  supportConfig: PlatformSupportConfig;
  saasPlans: SaasPlan[];
  platformAnnouncements: { id: string; title: string; body: string; audience: string; date: string }[];
}

export interface HoldState {
  institutionName: string;
  institutionCode: string;
  status: string;
  message: string;
  email?: string;
  dueDate?: string;
  overdueDays?: number;
  isOverdueSuspension?: boolean;
  supportConfig: PlatformSupportConfig;
}

export interface StaffInstitutionInfo {
  id: string;
  institutionCode: string;
  name: string;
  status: string;
}

export interface StaffWorkspace {
  settings: Partial<AppDatabase['settings']>;
  branches: AppDatabase['branches'];
  teachers: AppDatabase['teachers'];
  classes: AppDatabase['classes'];
  students: AppDatabase['students'];
  attendance: AppDatabase['attendance'];
  payments: AppDatabase['payments'];
  invoices: AppDatabase['invoices'];
  cashHandovers: CashHandover[];
}

export interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'info' | 'warning' | 'error';
}

export const DEFAULT_SUPPORT_CONFIG: PlatformSupportConfig = {
  phone: '+94 71 888 2359',
  whatsapp: '+94 71 888 2359',
  email: 'savin@owner.com',
  note: 'Contact the MyClass Platform Owner with your Institute Name and Reference Code to complete payment and activate your account.',
};

interface AppContextValue {
  db: AppDatabase;
  updateDb: (updater: (prev: AppDatabase) => AppDatabase) => void;
  area: AppArea;
  setArea: (area: AppArea) => void;
  publicPage: PublicPage;
  setPublicPage: (page: PublicPage) => void;
  dashboardSection: DashboardSection;
  setDashboardSection: (section: DashboardSection) => void;
  platformSection: PlatformSection;
  setPlatformSection: (section: PlatformSection) => void;
  teacherSection: TeacherSection;
  setTeacherSection: (section: TeacherSection) => void;
  portalSection: PortalSection;
  setPortalSection: (section: PortalSection) => void;
  selectedStudentId: string | null;
  openStudentProfile: (studentId: string) => void;
  language: Language;
  setLanguage: (lang: Language) => void;
  showLanguageWelcome: boolean;
  selectWelcomeLanguage: (lang: 'si' | 'en') => void;
  themePreference: ThemePreference;
  setThemePreference: (pref: ThemePreference) => void;
  activeThemeId: ThemeId;
  darkMode: boolean;
  setDarkMode: (dark: boolean) => void;
  soundMuted: boolean;
  setSoundMuted: (muted: boolean) => void;
  autoPrintReceipts: boolean;
  setAutoPrintReceipts: (enabled: boolean) => void;
  markAttendanceOnPayment: boolean;
  setMarkAttendanceOnPayment: (enabled: boolean) => void;
  tr: (text: string) => string;
  activeRole: UserRole;
  loginAsRole: (role: UserRole) => void;
  logout: () => void;
  firebaseUser: User | null;
  authReady: boolean;
  sessionRestoring: boolean;
  keepSignedIn: boolean;
  setKeepSignedIn: (value: boolean) => void;
  cloudSyncStatus: CloudSyncStatus;
  cloudSyncError: string | null;
  retryCloudSync: () => Promise<void>;
  flushCloudSyncNow: () => Promise<boolean>;
  publicPlatform: PublicPlatformState;
  refreshPublicPlatform: () => Promise<void>;
  signInWithGoogle: (remember?: boolean) => Promise<void>;
  signInWithEmail: (email: string, password: string, remember?: boolean) => Promise<void>;
  signUpWithEmail: (email: string, password: string, displayName?: string) => Promise<User | null>;
  sendResetEmail: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  signOutAccount: () => Promise<void>;
  toasts: ToastItem[];
  pushToast: (message: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;
  ownerSessionToken: string | null;
  setOwnerSessionToken: (token: string | null, remember?: boolean) => void;
  applyAccountPreferences: (prefs: { preferredTheme?: ThemePreference; preferredLanguage?: Language }) => void;
  staffSessionToken: string | null;
  staffOwnerUid: string | null;
  staffAccount: StaffAccount | null;
  staffInstitution: StaffInstitutionInfo | null;
  staffWorkspace: StaffWorkspace | null;
  setStaffWorkspace: (ws: StaffWorkspace | null) => void;
  loginStaff: (params: {
    username: string;
    password: string;
    institutionCode?: string;
    remember?: boolean;
  }) => Promise<{
    ok: boolean;
    hold?: boolean;
    disabled?: boolean;
    pendingDevice?: boolean;
    locked?: boolean;
    requestCode?: string;
    deviceLabel?: string;
    error?: string;
    role?: StaffRole;
  }>;
  refreshStaffSession: () => Promise<void>;
  logoutStaff: () => Promise<void>;
  holdState: HoldState | null;
  clearHoldState: () => void;
  checkInstitutionHold: (emailOrCode?: string) => Promise<boolean>;
  ownerBilling: OwnerBillingOverview | null;
  setOwnerBilling: (next: OwnerBillingOverview | null) => void;
  refreshOwnerBilling: () => Promise<OwnerBillingOverview | null>;
  billingEvaluation: BillingEvaluation | null;
  getInstitutionKey: () => string;
  getOwnerAuthHeaders: () => Promise<Record<string, string>>;
  syncWorkspaceToServer: (mode?: 'push' | 'pull') => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function stripUndefined<T>(value: T): T {
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : 0) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined && typeof item !== 'function' && typeof item !== 'symbol')
      .map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined && typeof v !== 'function' && typeof v !== 'symbol') {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined && typeof v !== 'function' && typeof v !== 'symbol')
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
}

function canonicalCoreJson(settings: AppDatabase['settings'], publicSite: AppDatabase['publicSite']): string {
  return stableStringify({
    settings: stripUndefined(settings),
    publicSite: stripUndefined(publicSite),
  });
}

function canonicalSliceJson(sliceKey: ArraySliceKey, items: unknown[]): string {
  return stableStringify(stripUndefined(enforceSlicePrimaryKeys(sliceKey, items)));
}

function getFirestoreErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string') {
    return (err as { code: string }).code;
  }
  return '';
}

async function withTokenRetry<T>(user: User, op: () => Promise<T>): Promise<T> {
  try {
    return await op();
  } catch (firstErr) {
    if (getFirestoreErrorCode(firstErr) === 'permission-denied') {
      await user.getIdToken(true);
      return op();
    }
    throw firstErr;
  }
}

function asArray<T>(val: unknown): T[] {
  return Array.isArray(val) ? (val as T[]) : [];
}

function normalizeDatabase(raw?: Partial<AppDatabase> | null): AppDatabase {
  const base = createEmptyDatabase();
  if (!raw || typeof raw !== 'object') return base;
  const next: AppDatabase = {
    ...base,
    ...raw,
    isDemoData: false,
    settings: { ...base.settings, ...(raw.settings && typeof raw.settings === 'object' ? raw.settings : {}) },
    publicSite: { ...base.publicSite, ...(raw.publicSite && typeof raw.publicSite === 'object' ? raw.publicSite : {}) },
  };
  for (const key of ARRAY_SLICE_KEYS) {
    (next[key] as unknown[]) = enforceSlicePrimaryKeys(key, asArray(raw[key]));
  }
  next.students = next.students.map((s) => ({
    ...s,
    enrolledClassIds: asArray<string>(s.enrolledClassIds),
    documents: asArray<string>(s.documents),
    gatePasses: asArray(s.gatePasses),
  }));
  next.teachers = next.teachers.map((t) => ({
    ...t,
    subjects: asArray<string>(t.subjects),
  }));
  next.cashHandovers = next.cashHandovers.map((h) => ({
    ...h,
    classBreakdown: asArray(h.classBreakdown),
  }));
  return next;
}

function loadInitialDb(): AppDatabase {
  // Never load or keep workspace records in browser localStorage; Firebase Firestore is the single source of truth.
  try {
    localStorage.removeItem(LEGACY_DEMO_KEY);
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // Ignore storage access failures in restricted environments
  }
  return createEmptyDatabase();
}

export function formatFirebaseAuthError(error: unknown): string {
  const code = (error as { code?: string })?.code ?? '';
  const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Use Log In instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/unauthorized-domain':
      return `This domain (${host}) is not authorized in Firebase Console (eng-lms → Authentication → Settings → Authorized domains). Add it to restore Google Sign-In and SMS OTP.`;
    case 'auth/user-disabled':
      return 'This account has been disabled in Firebase Authentication.';
    case 'auth/invalid-api-key':
      return 'The Firebase API key is invalid. Check your Firebase project configuration.';
    case 'auth/operation-not-allowed':
      return 'This sign-in provider is not enabled yet in Firebase Console (eng-lms → Authentication → Sign-in method).';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing.';
    case 'auth/popup-blocked':
      return 'Popup was blocked by the browser. Allow popups for this site and try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a moment before trying again.';
    case 'auth/network-request-failed':
      return 'Network error while contacting Firebase Authentication.';
    default:
      return error instanceof Error ? error.message : 'Authentication request failed.';
  }
}

function detectInitialArea(): AppArea {
  if (typeof window !== 'undefined') {
    const pathname = window.location.pathname.replace(/\/+$/, '');
    const hash = window.location.hash.replace('#', '');
    if (pathname === '/platform-owner' || hash === 'platform-owner') {
      return 'platform-owner';
    }
    if (pathname === '/login' || hash === 'login' || pathname === '/staff-login' || hash === 'staff-login') {
      return 'auth';
    }
  }
  return 'public';
}

function loadSavedLanguage(): Language | null {
  try {
    const raw = localStorage.getItem(LANG_STORAGE_KEY);
    if (raw === 'si' || raw === 'en' || raw === 'ta') return raw;
  } catch {
    // ignore
  }
  return null;
}

function loadSavedThemePreference(): ThemePreference {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'auto' || THEMES.some((t) => t.id === raw)) {
      return raw as ThemePreference;
    }
  } catch {
    // ignore
  }
  return 'auto';
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [db, setDb] = useState<AppDatabase>(loadInitialDb);
  const dbRef = useRef<AppDatabase>(db);
  dbRef.current = db;

  const [area, setAreaState] = useState<AppArea>(detectInitialArea);
  const [publicPage, setPublicPage] = useState<PublicPage>('home');
  const [dashboardSection, setDashboardSectionState] = useState<DashboardSection>(readSavedDashboardSection);
  const [platformSection, setPlatformSection] = useState<PlatformSection>('overview');
  const [teacherSection, setTeacherSection] = useState<TeacherSection>('overview');
  const [portalSection, setPortalSection] = useState<PortalSection>('overview');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);

  const setDashboardSection = useCallback((next: DashboardSection) => {
    setDashboardSectionState(next);
    saveDashboardSection(next);
  }, []);

  const initialStoredLang = loadSavedLanguage();
  const [language, setLanguageState] = useState<Language>(initialStoredLang ?? 'en');
  const languageRef = useRef<Language>(language);
  languageRef.current = language;
  const userLanguageTouchedRef = useRef<boolean>(false);

  const [showLanguageWelcome, setShowLanguageWelcome] = useState<boolean>(
    () => !initialStoredLang && detectInitialArea() === 'public' && !readSavedLastArea(),
  );

  const [themePreference, setThemePreferenceState] = useState<ThemePreference>(loadSavedThemePreference);
  const themePreferenceRef = useRef<ThemePreference>(themePreference);
  themePreferenceRef.current = themePreference;
  const userThemeTouchedRef = useRef<boolean>(false);

  const activeThemeId = resolveActiveTheme(themePreference, area, publicPage, dashboardSection);

  const [darkMode, setDarkModeState] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem('myclass_color_mode') === 'dark';
    } catch {
      return false;
    }
  });
  const setDarkMode = useCallback((dark: boolean) => {
    setDarkModeState(dark);
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('myclass_color_mode', dark ? 'dark' : 'light');
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const [soundMuted, setSoundMutedState] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem(SOUND_MUTED_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const soundMutedRef = useRef<boolean>(soundMuted);
  soundMutedRef.current = soundMuted;
  const userSoundTouchedRef = useRef<boolean>(false);

  const [autoPrintReceipts, setAutoPrintReceiptsState] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem(AUTO_PRINT_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const autoPrintReceiptsRef = useRef<boolean>(autoPrintReceipts);
  autoPrintReceiptsRef.current = autoPrintReceipts;
  const userAutoPrintTouchedRef = useRef<boolean>(false);

  const [markAttendanceOnPayment, setMarkAttendanceOnPaymentState] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem(MARK_ATT_ON_PAY_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const markAttendanceOnPaymentRef = useRef<boolean>(markAttendanceOnPayment);
  markAttendanceOnPaymentRef.current = markAttendanceOnPayment;
  const userMarkAttOnPayTouchedRef = useRef<boolean>(false);

  const [activeRole, setActiveRole] = useState<UserRole>('owner');
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [keepSignedIn, setKeepSignedInState] = useState<boolean>(readKeepSignedIn);
  const keepSignedInRef = useRef<boolean>(keepSignedIn);
  keepSignedInRef.current = keepSignedIn;

  const setKeepSignedIn = useCallback((value: boolean) => {
    keepSignedInRef.current = value;
    setKeepSignedInState(value);
    saveKeepSignedIn(value);
    if (!value) {
      saveOwnerSessionToken(null, false);
    }
  }, []);

  const initialSavedOwnerToken = readSavedOwnerSessionToken();
  const [ownerSessionToken, setOwnerSessionTokenState] = useState<string | null>(initialSavedOwnerToken);
  const ownerSessionTokenRef = useRef<string | null>(initialSavedOwnerToken);
  ownerSessionTokenRef.current = ownerSessionToken;

  const setOwnerSessionToken = useCallback((token: string | null, remember?: boolean) => {
    const shouldRemember = remember ?? keepSignedInRef.current;
    ownerSessionTokenRef.current = token;
    setOwnerSessionTokenState(token);
    if (token) {
      saveOwnerSessionToken(token, shouldRemember);
    } else {
      saveOwnerSessionToken(null, false);
    }
  }, []);

  const [staffSessionToken, setStaffSessionToken] = useState<string | null>(null);
  const staffSessionTokenRef = useRef<string | null>(null);
  staffSessionTokenRef.current = staffSessionToken;
  const [staffOwnerUid, setStaffOwnerUid] = useState<string | null>(null);
  const staffOwnerUidRef = useRef<string | null>(null);
  staffOwnerUidRef.current = staffOwnerUid;
  const staffLoginInProgressRef = useRef<boolean>(false);
  const explicitSignInInProgressRef = useRef<boolean>(false);
  const [staffAccount, setStaffAccount] = useState<StaffAccount | null>(null);
  const [staffInstitution, setStaffInstitution] = useState<StaffInstitutionInfo | null>(null);
  const [staffWorkspace, setStaffWorkspace] = useState<StaffWorkspace | null>(null);
  const [holdState, setHoldState] = useState<HoldState | null>(null);
  const [ownerBilling, setOwnerBilling] = useState<OwnerBillingOverview | null>(null);
  const [serverBillingEval, setServerBillingEval] = useState<BillingEvaluation | null>(null);

  const areaRef = useRef<AppArea>(area);
  areaRef.current = area;

  const [publicPlatform, setPublicPlatform] = useState<PublicPlatformState>({
    billingConfig: {
      monthlySubscriptionsEnabled: true,
      annualSubscriptionsEnabled: true,
    },
    supportConfig: DEFAULT_SUPPORT_CONFIG,
    saasPlans: [],
    platformAnnouncements: [],
  });

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [sessionRestoring, setSessionRestoring] = useState<boolean>(true);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>('local');
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);

  const cloudHydratedUidRef = useRef<string | null>(null);
  const lastSyncedMapRef = useRef<Record<string, string>>({});
  const syncTimerRef = useRef<number | null>(null);
  const syncInFlightRef = useRef<boolean>(false);
  const pendingResyncRef = useRef<boolean>(false);
  const ownerCheckDoneRef = useRef<boolean>(false);
  const authCheckDoneRef = useRef<boolean>(false);

  useEffect(() => {
    void analyticsPromise;
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = activeThemeId;
    }
  }, [activeThemeId]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.mode = darkMode ? 'dark' : 'light';
      document.documentElement.classList.toggle('dark', darkMode);
    }
  }, [darkMode]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
    }
  }, [language]);

  const applyAccountPreferences = useCallback(
    (prefs: { preferredTheme?: ThemePreference; preferredLanguage?: Language }) => {
      if (prefs.preferredTheme) {
        themePreferenceRef.current = prefs.preferredTheme;
        setThemePreferenceState(prefs.preferredTheme);
      }
      if (prefs.preferredLanguage) {
        languageRef.current = prefs.preferredLanguage;
        setLanguageState(prefs.preferredLanguage);
        setShowLanguageWelcome(false);
      }
    },
    [],
  );

  const setLanguage = useCallback((lang: Language) => {
    userLanguageTouchedRef.current = true;
    languageRef.current = lang;
    setLanguageState(lang);

    if (staffSessionTokenRef.current) {
      setStaffAccount((prev) => (prev ? { ...prev, preferredLanguage: lang } : prev));
      return;
    }

    if (areaRef.current === 'platform-owner' && ownerSessionTokenRef.current) {
      void saveOwnerPreferencesCloud({ preferredLanguage: lang });
      return;
    }

    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // ignore
    }
    setDb((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        preferredLanguage: lang,
      },
    }));
  }, []);

  const selectWelcomeLanguage = useCallback(
    (lang: 'si' | 'en') => {
      setLanguage(lang);
      setShowLanguageWelcome(false);
    },
    [setLanguage],
  );

  const setThemePreference = useCallback((pref: ThemePreference) => {
    userThemeTouchedRef.current = true;
    themePreferenceRef.current = pref;
    setThemePreferenceState(pref);

    if (staffSessionTokenRef.current) {
      setStaffAccount((prev) => (prev ? { ...prev, preferredTheme: pref } : prev));
      return;
    }

    if (areaRef.current === 'platform-owner' && ownerSessionTokenRef.current) {
      void saveOwnerPreferencesCloud({ preferredTheme: pref });
      return;
    }

    try {
      localStorage.setItem(THEME_STORAGE_KEY, pref);
    } catch {
      // ignore
    }
    setDb((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        preferredTheme: pref,
      },
    }));
  }, []);

  const setSoundMuted = useCallback((muted: boolean) => {
    userSoundTouchedRef.current = true;
    soundMutedRef.current = muted;
    setSoundMutedState(muted);
    try {
      localStorage.setItem(SOUND_MUTED_STORAGE_KEY, muted ? '1' : '0');
    } catch {
      // ignore
    }
    if (!staffSessionTokenRef.current && areaRef.current !== 'platform-owner') {
      setDb((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          scanSoundMuted: muted,
        },
      }));
    }
  }, []);

  const setAutoPrintReceipts = useCallback((enabled: boolean) => {
    userAutoPrintTouchedRef.current = true;
    autoPrintReceiptsRef.current = enabled;
    setAutoPrintReceiptsState(enabled);
    try {
      localStorage.setItem(AUTO_PRINT_STORAGE_KEY, enabled ? '1' : '0');
    } catch {
      // ignore
    }
    if (!staffSessionTokenRef.current && areaRef.current !== 'platform-owner') {
      setDb((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          autoPrintReceipts: enabled,
        },
      }));
    }
  }, []);

  const setMarkAttendanceOnPayment = useCallback((enabled: boolean) => {
    userMarkAttOnPayTouchedRef.current = true;
    markAttendanceOnPaymentRef.current = enabled;
    setMarkAttendanceOnPaymentState(enabled);
    try {
      localStorage.setItem(MARK_ATT_ON_PAY_STORAGE_KEY, enabled ? '1' : '0');
    } catch {
      // ignore
    }
    if (!staffSessionTokenRef.current && areaRef.current !== 'platform-owner') {
      setDb((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          markAttendanceOnPayment: enabled,
        },
      }));
    }
  }, []);

  const tr = useCallback(
    (text: string) => translateText(text, language),
    [language],
  );

  const refreshPublicPlatform = useCallback(async () => {
    try {
      const data = await loadPublicPlatformCloud();
      if (!data) return;
      const nextPublic: PublicPlatformState = {
        billingConfig: {
          monthlySubscriptionsEnabled: data.billingToggles.monthlySubscriptionsEnabled,
          annualSubscriptionsEnabled: data.billingToggles.annualSubscriptionsEnabled,
        },
        supportConfig: {
          phone: data.supportConfig.phone || DEFAULT_SUPPORT_CONFIG.phone,
          whatsapp: data.supportConfig.whatsapp || DEFAULT_SUPPORT_CONFIG.whatsapp,
          email: data.supportConfig.email || DEFAULT_SUPPORT_CONFIG.email,
          note: data.supportConfig.note || DEFAULT_SUPPORT_CONFIG.note,
        },
        saasPlans: Array.isArray(data.saasPlans) ? data.saasPlans : [],
        platformAnnouncements: Array.isArray(data.platformAnnouncements) ? data.platformAnnouncements : [],
      };
      setPublicPlatform(nextPublic);
    } catch {
      // Ignore transient public fetch failures
    }
  }, []);

  useEffect(() => {
    void refreshPublicPlatform();
  }, [refreshPublicPlatform]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleRouteSync = () => {
      const pathname = window.location.pathname.replace(/\/+$/, '');
      const hash = window.location.hash.replace('#', '');
      if (pathname === '/platform-owner' || hash === 'platform-owner') {
        setAreaState('platform-owner');
      } else if (pathname === '/login' || hash === 'login' || pathname === '/staff-login' || hash === 'staff-login') {
        setAreaState('auth');
      }
    };
    window.addEventListener('hashchange', handleRouteSync);
    window.addEventListener('popstate', handleRouteSync);
    return () => {
      window.removeEventListener('hashchange', handleRouteSync);
      window.removeEventListener('popstate', handleRouteSync);
    };
  }, []);

  // Workspace data is never written to browser localStorage; all updates persist directly to Firebase Firestore.

  const snapshotCore = (state: AppDatabase): string =>
    canonicalCoreJson(state.settings, state.publicSite);

  const hydrateFromFirestore = useCallback(async (user: User) => {
    if (!user.emailVerified) {
      cloudHydratedUidRef.current = null;
      setCloudSyncStatus('unverified');
      return;
    }

    setCloudSyncStatus('syncing');
    const userPath = `users/${user.uid}`;
    const slicesPath = `users/${user.uid}/slices`;

    try {
      const userDocRef = doc(firestore, 'users', user.uid);
      let userSnap;
      try {
        userSnap = await withTokenRetry(user, () => getDoc(userDocRef));
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, userPath);
      }

      if (auth.currentUser?.uid !== user.uid) return;

      if (userSnap && userSnap.exists()) {
        const data = userSnap.data() as {
          settings?: AppDatabase['settings'];
          publicSite?: AppDatabase['publicSite'];
        };
        const base = createEmptyDatabase();
        const next: AppDatabase = {
          ...base,
          settings: data.settings ? { ...base.settings, ...data.settings } : base.settings,
          publicSite: data.publicSite ? { ...base.publicSite, ...data.publicSite } : base.publicSite,
        };

        if (userLanguageTouchedRef.current) {
          next.settings.preferredLanguage = languageRef.current;
        } else if (data.settings?.preferredLanguage) {
          const accountLang = data.settings.preferredLanguage;
          languageRef.current = accountLang;
          setLanguageState(accountLang);
          setShowLanguageWelcome(false);
          try {
            localStorage.setItem(LANG_STORAGE_KEY, accountLang);
          } catch {
            // ignore
          }
        }

        if (userThemeTouchedRef.current) {
          next.settings.preferredTheme = themePreferenceRef.current;
        } else if (data.settings?.preferredTheme) {
          const accountTheme = data.settings.preferredTheme;
          themePreferenceRef.current = accountTheme;
          setThemePreferenceState(accountTheme);
          try {
            localStorage.setItem(THEME_STORAGE_KEY, accountTheme);
          } catch {
            // ignore
          }
        }

        if (userSoundTouchedRef.current) {
          next.settings.scanSoundMuted = soundMutedRef.current;
        } else if (typeof data.settings?.scanSoundMuted === 'boolean') {
          const acctMuted = data.settings.scanSoundMuted;
          soundMutedRef.current = acctMuted;
          setSoundMutedState(acctMuted);
          try {
            localStorage.setItem(SOUND_MUTED_STORAGE_KEY, acctMuted ? '1' : '0');
          } catch {
            // ignore
          }
        }

        if (userAutoPrintTouchedRef.current) {
          next.settings.autoPrintReceipts = autoPrintReceiptsRef.current;
        } else if (typeof data.settings?.autoPrintReceipts === 'boolean') {
          const acctAutoPrint = data.settings.autoPrintReceipts;
          autoPrintReceiptsRef.current = acctAutoPrint;
          setAutoPrintReceiptsState(acctAutoPrint);
          try {
            localStorage.setItem(AUTO_PRINT_STORAGE_KEY, acctAutoPrint ? '1' : '0');
          } catch {
            // ignore
          }
        }

        if (userMarkAttOnPayTouchedRef.current) {
          next.settings.markAttendanceOnPayment = markAttendanceOnPaymentRef.current;
        } else if (typeof data.settings?.markAttendanceOnPayment === 'boolean') {
          const acctMarkAtt = data.settings.markAttendanceOnPayment;
          markAttendanceOnPaymentRef.current = acctMarkAtt;
          setMarkAttendanceOnPaymentState(acctMarkAtt);
          try {
            localStorage.setItem(MARK_ATT_ON_PAY_STORAGE_KEY, acctMarkAtt ? '1' : '0');
          } catch {
            // ignore
          }
        }

        let slicesSnap;
        try {
          const slicesQuery = query(
            collection(firestore, 'users', user.uid, 'slices'),
            where('ownerUid', '==', user.uid),
            limit(30),
          );
          slicesSnap = await withTokenRetry(user, () => getDocs(slicesQuery));
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, slicesPath);
        }

        if (auth.currentUser?.uid !== user.uid) return;

        if (slicesSnap) {
          slicesSnap.forEach((docSnap) => {
            const sliceData = docSnap.data() as { sliceKey?: string; items?: unknown[] };
            const key = (sliceData.sliceKey || docSnap.id) as ArraySliceKey;
            if ((ARRAY_SLICE_KEYS as readonly string[]).includes(key) && Array.isArray(sliceData.items)) {
              (next[key] as unknown[]) = enforceSlicePrimaryKeys(key, sliceData.items);
            }
          });
        }

        const normalized = normalizeDatabase(next);
        const synced: Record<string, string> = {
          __core: snapshotCore(normalized),
        };
        for (const k of ARRAY_SLICE_KEYS) {
          synced[k] = canonicalSliceJson(k, normalized[k] as unknown[]);
        }

        lastSyncedMapRef.current = synced;
        cloudHydratedUidRef.current = user.uid;
        setDb(normalized);
        setCloudSyncError(null);
        setCloudSyncStatus('synced');
      } else {
        const pendingProfile = readPendingSignupProfile(user.uid);
        const baseCurrent = normalizeDatabase(dbRef.current);
        const current: AppDatabase = pendingProfile
          ? normalizeDatabase({
              ...baseCurrent,
              settings: { ...baseCurrent.settings, ...(pendingProfile.settings || {}) },
              publicSite: { ...baseCurrent.publicSite, ...(pendingProfile.publicSite || {}) },
              centres:
                Array.isArray(pendingProfile.centres) && pendingProfile.centres.length > 0
                  ? pendingProfile.centres
                  : baseCurrent.centres,
            })
          : baseCurrent;
        try {
          await withTokenRetry(user, () =>
            setDoc(userDocRef, {
              ownerUid: user.uid,
              email: (user.email ?? '').slice(0, 200),
              displayName: (user.displayName ?? '').slice(0, 200),
              settings: stripUndefined(current.settings),
              publicSite: stripUndefined(current.publicSite),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
          );
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, userPath);
        }

        if (auth.currentUser?.uid !== user.uid) return;

        const synced: Record<string, string> = {
          __core: snapshotCore(current),
        };

        for (const key of ARRAY_SLICE_KEYS) {
          const items = stripUndefined(enforceSlicePrimaryKeys(key, current[key] as unknown[]));
          synced[key] = canonicalSliceJson(key, items);
          if (items.length > 0) {
            const slicePath = `${slicesPath}/${key}`;
            try {
              await withTokenRetry(user, () =>
                setDoc(doc(firestore, 'users', user.uid, 'slices', key), {
                  ownerUid: user.uid,
                  sliceKey: key,
                  items,
                  updatedAt: serverTimestamp(),
                }),
              );
            } catch (err) {
              handleFirestoreError(err, OperationType.CREATE, slicePath);
            }
          }
        }

        if (pendingProfile) {
          clearPendingSignupProfile(user.uid);
          setDb(current);
        }

        lastSyncedMapRef.current = synced;
        cloudHydratedUidRef.current = user.uid;
        setCloudSyncError(null);
        setCloudSyncStatus('synced');
        if (user.email && user.email.trim().toLowerCase() !== 'savin@owner.com') {
          void registerPlatformCentreCloud({
            ownerUid: user.uid,
            email: user.email.trim().toLowerCase(),
            name: current.settings.name || user.displayName || user.email,
            ownerName: user.displayName || current.settings.name || user.email,
            phone: current.settings.phone || '',
            province: current.settings.province || 'Western',
            district: current.settings.district || '',
            institutionCode: current.settings.institutionCode || undefined,
            status: 'pending',
          });
        }
      }
    } catch (err) {
      if (auth.currentUser?.uid !== user.uid) return;
      let friendly = 'Could not connect to Cloud Firestore. Check your Firestore security rules and try again.';
      try {
        const raw = err instanceof Error ? err.message : String(err);
        const parsed = JSON.parse(raw) as { error?: string; operationType?: string; path?: string | null };
        if (parsed?.error) {
          friendly = parsed.error.toLowerCase().includes('permission')
            ? `Firestore denied access (${parsed.operationType ?? 'read'} on ${parsed.path ?? userPath}). Confirm your published rules in Firebase Console (eng-lms) match firestore.rules and your email is verified.`
            : parsed.error;
        } else if (raw) {
          friendly = raw;
        }
      } catch {
        friendly = err instanceof Error ? err.message : String(err);
      }
      cloudHydratedUidRef.current = null;
      setCloudSyncError(friendly);
      setCloudSyncStatus('error');
    }
  }, []);

  const retryCloudSync = useCallback(async () => {
    const user = auth.currentUser;
    if (!user) return;
    await hydrateFromFirestore(user);
  }, [hydrateFromFirestore]);

  const finishRestorationCheck = useCallback(() => {
    if (authCheckDoneRef.current && ownerCheckDoneRef.current) {
      setSessionRestoring(false);
    }
  }, []);

  // Verify any saved Platform Owner session token on boot
  useEffect(() => {
    const savedToken = ownerSessionTokenRef.current;
    if (!savedToken) {
      ownerCheckDoneRef.current = true;
      finishRestorationCheck();
      return;
    }
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/owner/session', {
          headers: { Authorization: `Bearer ${savedToken}` },
        });
        if (!active) return;
        if (res.ok) {
          setActiveRole('platform_admin');
          const savedArea = readSavedLastArea();
          if (savedArea === 'platform-owner' || areaRef.current === 'platform-owner') {
            setAreaState('platform-owner');
          }
        } else if (res.status === 401) {
          setOwnerSessionToken(null);
        }
      } catch {
        // Keep token on transient network outage so user isn't needlessly logged out
      } finally {
        ownerCheckDoneRef.current = true;
        if (active) finishRestorationCheck();
      }
    })();
    return () => {
      active = false;
    };
  }, [finishRestorationCheck, setOwnerSessionToken]);

  const exchangeGoogleTokenForOwnerSession = useCallback(
    async (user: User, remember = true): Promise<string | null> => {
      try {
        const idToken = await user.getIdToken();
        const sessRes = await fetch('/api/owner/google-session', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ remember }),
        });
        if (!sessRes.ok) return null;
        const sessData = (await sessRes.json()) as { sessionToken?: string };
        if (sessData.sessionToken) {
          setOwnerSessionToken(sessData.sessionToken, remember);
          return sessData.sessionToken;
        }
      } catch {
        // Transient network error
      }
      return null;
    },
    [setOwnerSessionToken],
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        cloudHydratedUidRef.current = null;
        lastSyncedMapRef.current = {};
        setCloudSyncError(null);
        setCloudSyncStatus('local');
        setStaffSessionToken(null);
        setStaffOwnerUid(null);
        setStaffAccount(null);
        setStaffInstitution(null);
        setStaffWorkspace(null);
        authCheckDoneRef.current = true;
        finishRestorationCheck();
        return;
      }
      if (staffLoginInProgressRef.current) {
        authCheckDoneRef.current = true;
        finishRestorationCheck();
        return;
      }
      void (async () => {
        const savedArea = readSavedLastArea();
        const emailLower = (user.email || '').trim().toLowerCase();
        const isPlatformOwnerEmail = emailLower === PLATFORM_OWNER_EMAIL;

        // 1. Platform Owner session active (direct Firebase Auth email match OR already signed in via owner portal credentials)
        const hasActiveOwnerSession =
          Boolean(ownerSessionTokenRef.current) &&
          (areaRef.current === 'platform-owner' || savedArea === 'platform-owner');
        if (isPlatformOwnerEmail || hasActiveOwnerSession) {
          if (isPlatformOwnerEmail && !ownerSessionTokenRef.current) {
            await exchangeGoogleTokenForOwnerSession(user, keepSignedInRef.current);
          }
          setActiveRole('platform_admin');
          if (isPlatformOwnerEmail) {
            if (areaRef.current !== 'public') {
              setAreaState('platform-owner');
              saveLastArea('platform-owner');
            }
          } else if (
            savedArea === 'platform-owner' ||
            areaRef.current === 'platform-owner' ||
            areaRef.current === 'auth'
          ) {
            setAreaState('platform-owner');
            saveLastArea('platform-owner');
          }
          setShowLanguageWelcome(false);
          authCheckDoneRef.current = true;
          finishRestorationCheck();
          return;
        }

        // 2. Check if this Firebase Auth user is a bound staff member (Teacher / Manager / Card Marker)
        const expectedStaffPortal =
          savedArea === 'card-marker' || savedArea === 'manager' || savedArea === 'teacher';
        let staffBindingLookupFailed = false;
        let binding = null;
        try {
          binding = await getStaffUserBinding(user.uid);
        } catch {
          staffBindingLookupFailed = true;
          if (expectedStaffPortal) {
            // Single quick retry on transient reconnect before giving up
            await new Promise((r) => setTimeout(r, 450));
            try {
              binding = await getStaffUserBinding(user.uid);
              staffBindingLookupFailed = false;
            } catch {
              // Still offline / transient error
            }
          }
        }

        if (binding && binding.ownerUid) {
          if (binding.status !== 'active') {
            clearSavedSessionState();
            await signOut(auth).catch(() => {});
            setStaffSessionToken(null);
            setStaffOwnerUid(null);
            setStaffAccount(null);
            setStaffWorkspace(null);
            authCheckDoneRef.current = true;
            finishRestorationCheck();
            return;
          }
          try {
            const loginSnap = await fsGetDoc(
              fsDoc(firestore, 'users', binding.ownerUid, 'staffLogins', binding.accountId),
            );
            const acc = loginSnap.exists() ? (loginSnap.data() as CloudStaffAccount) : null;
            if (!acc || acc.status !== 'active') {
              clearSavedSessionState();
              await signOut(auth).catch(() => {});
              setStaffSessionToken(null);
              setStaffOwnerUid(null);
              setStaffAccount(null);
              setStaffWorkspace(null);
              authCheckDoneRef.current = true;
              finishRestorationCheck();
              return;
            }

            // Respect owner revoking / blocking this specific device
            if (acc.deviceLockEnabled !== false) {
              const deviceId = getOrCreateDeviceId();
              const existingDev = (Array.isArray(acc.approvedDevices) ? acc.approvedDevices : []).find(
                (d) => d.deviceId === deviceId,
              );
              if (existingDev?.status === 'blocked') {
                clearSavedSessionState();
                await signOut(auth).catch(() => {});
                setStaffSessionToken(null);
                setStaffOwnerUid(null);
                setStaffAccount(null);
                setStaffWorkspace(null);
                authCheckDoneRef.current = true;
                finishRestorationCheck();
                return;
              }
            }

            const ws = await loadOwnerWorkspaceForStaffCloud(binding.ownerUid);
            const staffTargetArea: AppArea =
              acc.role === 'card_marker' ? 'card-marker' : acc.role === 'manager' ? 'manager' : 'teacher';
            setStaffSessionToken('firebase-direct');
            setStaffOwnerUid(binding.ownerUid);
            setStaffAccount(acc);
            setStaffInstitution({
              id: binding.ownerUid,
              institutionCode: acc.institutionCode || String(ws.settings.institutionCode || ''),
              name: String(ws.settings.name || 'MyClass Institute'),
              status: 'active',
            });
            setStaffWorkspace(ws);
            setActiveRole(acc.role);
            setShowLanguageWelcome(false);
            applyAccountPreferences({
              preferredTheme: acc.preferredTheme,
              preferredLanguage: acc.preferredLanguage,
            });
            if (savedArea !== 'public' || areaRef.current === 'auth' || areaRef.current === 'staff-login') {
              setAreaState(staffTargetArea);
              saveLastArea(staffTargetArea);
            }
          } catch {
            // Keep existing Firebase session alive on transient network failure; never force signOut
          }
          authCheckDoneRef.current = true;
          finishRestorationCheck();
          return;
        }

        // If a known staff session hit a transient network hiccup looking up binding, don't wrongly run owner hydration
        if (staffBindingLookupFailed && expectedStaffPortal) {
          authCheckDoneRef.current = true;
          finishRestorationCheck();
          return;
        }

        // 3. Tuition Centre Owner session restoration
        setActiveRole('owner');
        setShowLanguageWelcome(false);
        if (!explicitSignInInProgressRef.current) {
          if (savedArea === 'dashboard' || savedArea === 'onboarding' || savedArea === 'portal') {
            setAreaState(savedArea);
          } else if (areaRef.current === 'auth' || areaRef.current === 'staff-login') {
            setAreaState('dashboard');
            saveLastArea('dashboard');
          }
        }
        await hydrateFromFirestore(user);
        authCheckDoneRef.current = true;
        finishRestorationCheck();
      })();
    });
    return unsubscribe;
  }, [applyAccountPreferences, exchangeGoogleTokenForOwnerSession, finishRestorationCheck, hydrateFromFirestore]);

  const flushWorkspaceToFirestore = useCallback(async (uid: string) => {
    const user = auth.currentUser;
    if (!user || user.uid !== uid || !user.emailVerified) return;
    if (cloudHydratedUidRef.current !== uid) return;

    if (syncInFlightRef.current) {
      pendingResyncRef.current = true;
      return;
    }

    syncInFlightRef.current = true;
    try {
      do {
        pendingResyncRef.current = false;
        const activeUser = auth.currentUser;
        if (!activeUser || activeUser.uid !== uid || !activeUser.emailVerified) break;
        if (cloudHydratedUidRef.current !== uid) break;

        const currentDb = dbRef.current;
        const coreJson = canonicalCoreJson(currentDb.settings, currentDb.publicSite);
        const coreChanged = lastSyncedMapRef.current.__core !== coreJson;
        const changedSlices = ARRAY_SLICE_KEYS.filter(
          (key) => lastSyncedMapRef.current[key] !== canonicalSliceJson(key, currentDb[key] as unknown[]),
        );

        if (!coreChanged && changedSlices.length === 0) break;

        setCloudSyncStatus('syncing');

        if (coreChanged) {
          const userPath = `users/${uid}`;
          const userDocRef = doc(firestore, 'users', uid);
          const cleanSettings = stripUndefined(currentDb.settings);
          const cleanPublicSite = stripUndefined(currentDb.publicSite);
          try {
            await withTokenRetry(activeUser, async () => {
              try {
                await updateDoc(userDocRef, {
                  settings: cleanSettings,
                  publicSite: cleanPublicSite,
                  updatedAt: serverTimestamp(),
                });
              } catch (updateErr) {
                if (getFirestoreErrorCode(updateErr) === 'not-found') {
                  await setDoc(userDocRef, {
                    ownerUid: uid,
                    email: (activeUser.email ?? '').slice(0, 200),
                    displayName: (activeUser.displayName ?? '').slice(0, 200),
                    settings: cleanSettings,
                    publicSite: cleanPublicSite,
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                  });
                } else {
                  throw updateErr;
                }
              }
            });
            lastSyncedMapRef.current.__core = coreJson;
          } catch (err) {
            handleFirestoreError(err, OperationType.UPDATE, userPath);
          }
        }

        for (const key of changedSlices) {
          const slicePath = `users/${uid}/slices/${key}`;
          const rawItems = dbRef.current[key] as unknown[];
          const cleanItems = stripUndefined(enforceSlicePrimaryKeys(key, rawItems));
          const sliceJson = stableStringify(cleanItems);
          if (lastSyncedMapRef.current[key] === sliceJson) continue;
          try {
            await withTokenRetry(activeUser, () =>
              setDoc(doc(firestore, 'users', uid, 'slices', key), {
                ownerUid: uid,
                sliceKey: key,
                items: cleanItems,
                updatedAt: serverTimestamp(),
              }),
            );
            lastSyncedMapRef.current[key] = sliceJson;
          } catch (err) {
            handleFirestoreError(err, OperationType.WRITE, slicePath);
          }
        }

        setCloudSyncError(null);
        setCloudSyncStatus('synced');
      } while (pendingResyncRef.current);
    } catch (err) {
      if (auth.currentUser?.uid !== uid) return;
      let friendly = 'Could not save changes to Cloud Firestore.';
      try {
        const raw = err instanceof Error ? err.message : String(err);
        const parsed = JSON.parse(raw) as { error?: string; operationType?: string; path?: string | null };
        if (parsed?.error) {
          friendly = parsed.error.toLowerCase().includes('permission')
            ? `Firestore denied write access (${parsed.operationType ?? 'write'} on ${parsed.path ?? `users/${uid}`}). Confirm your published rules in Firebase Console (eng-lms) match firestore.rules.`
            : parsed.error;
        }
      } catch {
        friendly = err instanceof Error ? err.message : String(err);
      }
      setCloudSyncError(friendly);
      setCloudSyncStatus('error');
      return false;
    } finally {
      syncInFlightRef.current = false;
    }
    return true;
  }, []);

  const flushCloudSyncNow = useCallback(async (): Promise<boolean> => {
    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    const activeUser = auth.currentUser;
    if (!activeUser || !activeUser.emailVerified) {
      return false;
    }
    if (cloudHydratedUidRef.current !== activeUser.uid) {
      return false;
    }
    await Promise.resolve();
    const ok = await flushWorkspaceToFirestore(activeUser.uid);
    return ok !== false;
  }, [flushWorkspaceToFirestore]);

  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    if (cloudHydratedUidRef.current !== firebaseUser.uid) return;

    const uid = firebaseUser.uid;
    const coreChanged = lastSyncedMapRef.current.__core !== canonicalCoreJson(db.settings, db.publicSite);
    const hasChangedSlice = ARRAY_SLICE_KEYS.some(
      (key) => lastSyncedMapRef.current[key] !== canonicalSliceJson(key, db[key] as unknown[]),
    );

    if (!coreChanged && !hasChangedSlice) return;

    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current);
    }

    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null;
      void flushWorkspaceToFirestore(uid);
    }, 450);

    return () => {
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
    };
  }, [db, firebaseUser, flushWorkspaceToFirestore]);

  // Flush unsaved edits immediately when the tab hides/closes and retry sync when back online
  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    const uid = firebaseUser.uid;

    const flushPendingNow = () => {
      if (cloudHydratedUidRef.current !== uid) return;
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      void flushWorkspaceToFirestore(uid);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingNow();
      }
    };

    const handleOnline = () => {
      if (cloudHydratedUidRef.current !== uid) {
        void hydrateFromFirestore(firebaseUser);
      } else {
        void flushWorkspaceToFirestore(uid);
      }
    };

    window.addEventListener('pagehide', flushPendingNow);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('pagehide', flushPendingNow);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
    };
  }, [firebaseUser, flushWorkspaceToFirestore, hydrateFromFirestore]);

  // Real-time cross-device sync listener for Owner slices (skips local pending writes to prevent loops)
  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    if (staffSessionToken) return;
    const uid = firebaseUser.uid;
    const emailLower = (firebaseUser.email || '').trim().toLowerCase();
    if (emailLower === PLATFORM_OWNER_EMAIL) return;

    const slicesQuery = query(
      collection(firestore, 'users', uid, 'slices'),
      where('ownerUid', '==', uid),
      limit(30),
    );

    const unsubscribe = onSnapshot(
      slicesQuery,
      (snap) => {
        if (cloudHydratedUidRef.current !== uid) return;
        if (snap.metadata.hasPendingWrites) return;
        if (syncInFlightRef.current || syncTimerRef.current !== null) return;

        const currentDb = dbRef.current;
        const coreDirty = lastSyncedMapRef.current.__core !== canonicalCoreJson(currentDb.settings, currentDb.publicSite);
        if (coreDirty) return;

        const updates: Partial<Record<ArraySliceKey, unknown[]>> = {};
        let hasRemoteUpdate = false;

        snap.forEach((docSnap) => {
          const sliceData = docSnap.data() as { sliceKey?: string; items?: unknown[] };
          const key = (sliceData.sliceKey || docSnap.id) as ArraySliceKey;
          if (!(ARRAY_SLICE_KEYS as readonly string[]).includes(key) || !Array.isArray(sliceData.items)) return;

          const localJson = canonicalSliceJson(key, currentDb[key] as unknown[]);
          const lastSynced = lastSyncedMapRef.current[key];
          // Do not overwrite unsaved local edits on this slice
          if (lastSynced !== undefined && localJson !== lastSynced) return;

          const sanitized = enforceSlicePrimaryKeys(key, sliceData.items);
          const remoteJson = stableStringify(stripUndefined(sanitized));
          if (lastSynced !== remoteJson) {
            lastSyncedMapRef.current[key] = remoteJson;
            updates[key] = sanitized;
            hasRemoteUpdate = true;
          }
        });

        if (hasRemoteUpdate) {
          setDb((prev) => normalizeDatabase({ ...prev, ...(updates as Partial<AppDatabase>) }));
        }
      },
      () => {
        // Keep current state intact on transient listener errors; retry occurs on focus/online
      },
    );

    return () => unsubscribe();
  }, [firebaseUser, staffSessionToken]);

  const setArea = useCallback((next: AppArea) => {
    setAreaState(next);
    saveLastArea(next);
    if (typeof window !== 'undefined') {
      if (next === 'platform-owner') {
        window.history.replaceState(null, '', '/platform-owner');
      } else if (
        window.location.pathname === '/platform-owner' ||
        window.location.pathname === '/staff-login'
      ) {
        window.history.replaceState(null, '', '/');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const updateDb = useCallback((updater: (prev: AppDatabase) => AppDatabase) => {
    setDb((prev) => {
      const next = updater(prev);
      dbRef.current = next;
      return next;
    });
  }, []);

  const pushToast = useCallback((message: string, tone: ToastItem['tone'] = 'success') => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const translated = translateText(message, languageRef.current);
    setToasts((prev) => [...prev.slice(-3), { id, message: translated, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const openStudentProfile = useCallback((studentId: string) => {
    if (!auth.currentUser) {
      setAreaState('auth');
      return;
    }
    setSelectedStudentId(studentId);
    setDashboardSection('student-profile');
    setAreaState('dashboard');
    saveLastArea('dashboard');
  }, [setDashboardSection]);

  const loginAsRole = useCallback(
    (role: UserRole) => {
      if (role === 'platform_admin') {
        setArea('platform-owner');
        return;
      }
      setActiveRole(role);
      if (role === 'teacher') {
        setTeacherSection('overview');
        setAreaState('teacher');
        saveLastArea('teacher');
      } else if (role === 'parent' || role === 'student') {
        setPortalSection('overview');
        setAreaState('portal');
        saveLastArea('portal');
      } else if (role === 'attendance_operator') {
        setDashboardSection('scanner');
        setAreaState('dashboard');
        saveLastArea('dashboard');
      } else {
        setDashboardSection('overview');
        setAreaState('dashboard');
        saveLastArea('dashboard');
      }
    },
    [setArea, setDashboardSection],
  );

  const getInstitutionKey = useCallback((): string => {
    return canonicalInstitutionKey({
      email: firebaseUser?.email || dbRef.current.settings.email,
      institutionCode: dbRef.current.settings.institutionCode,
      uid: firebaseUser?.uid,
    });
  }, [firebaseUser]);

  const getOwnerAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const user = auth.currentUser || firebaseUser;
    if (!user) return {};
    try {
      const token = await user.getIdToken();
      return token ? { Authorization: `Bearer ${token}` } : {};
    } catch {
      return {};
    }
  }, [firebaseUser]);

  const clearHoldState = useCallback(() => {
    setHoldState(null);
  }, []);

  const checkInstitutionHold = useCallback(
    async (emailOrCode?: string): Promise<boolean> => {
      const targetEmail = (
        emailOrCode ||
        auth.currentUser?.email ||
        firebaseUser?.email ||
        dbRef.current.settings.email ||
        ''
      ).trim();
      const targetCode = (dbRef.current.settings.institutionCode || '').trim();
      if (!targetEmail && !targetCode) {
        setHoldState(null);
        setServerBillingEval(null);
        return false;
      }
      if (detectUserRoleFromCredentials(targetEmail) === 'platform_owner') {
        setHoldState(null);
        setServerBillingEval(null);
        return false;
      }
      try {
        const cloudRecord = await getPublicCentreStatusCloud({
          email: targetEmail,
          code: targetCode,
        });
        let record = cloudRecord
          ? {
              name: cloudRecord.name,
              institutionCode: cloudRecord.institutionCode,
              status: cloudRecord.status,
              supportConfig: publicPlatform.supportConfig || DEFAULT_SUPPORT_CONFIG,
              billingEvaluation: cloudRecord.renewalDate
                ? evaluateInstitutionBilling({
                    status: cloudRecord.status,
                    renewalDate: cloudRecord.renewalDate,
                  })
                : undefined,
            }
          : null;

        if (!record && auth.currentUser && !staffSessionToken) {
          try {
            const billing = await loadOwnerBillingCloud({
              institutionName: dbRef.current.settings.name,
              institutionCode: targetCode,
            });
            if (billing?.centre) {
              record = {
                name: billing.centre.name,
                institutionCode: billing.centre.institutionCode || targetCode || '',
                status: billing.centre.status,
                supportConfig: billing.supportConfig || publicPlatform.supportConfig || DEFAULT_SUPPORT_CONFIG,
                billingEvaluation: billing.evaluation,
              };
            }
          } catch {
            // ignore fallback read errors
          }
        }

        const localPendingCentre = !record
          ? dbRef.current.centres.find(
              (c) =>
                (targetEmail && c.email?.trim().toLowerCase() === targetEmail.toLowerCase()) ||
                (targetCode && c.institutionCode?.trim().toUpperCase() === targetCode.toUpperCase()),
            )
          : undefined;

        const effectiveRecord =
          record ||
          (localPendingCentre && localPendingCentre.status !== 'active' && localPendingCentre.status !== 'trial'
            ? {
                name: localPendingCentre.name,
                institutionCode: localPendingCentre.institutionCode || targetCode || 'PENDING',
                status: localPendingCentre.status,
                supportConfig: publicPlatform.supportConfig || DEFAULT_SUPPORT_CONFIG,
                billingEvaluation: undefined,
              }
            : null);

        if (!effectiveRecord) {
          // Signed-in non-owner institution without an approved active record stays restricted
          if (auth.currentUser && !staffSessionToken) {
            setHoldState({
              institutionName: dbRef.current.settings.name || 'MyClass Institute',
              institutionCode: targetCode || 'PENDING',
              status: 'pending',
              message: 'Your institution registration is waiting for Platform Owner approval and activation.',
              email: targetEmail,
              isOverdueSuspension: false,
              supportConfig: publicPlatform.supportConfig || DEFAULT_SUPPORT_CONFIG,
            });
            return true;
          }
          setHoldState(null);
          setServerBillingEval(null);
          return false;
        }
        const resolvedRecord = effectiveRecord;
        if (resolvedRecord.billingEvaluation) {
          setServerBillingEval(resolvedRecord.billingEvaluation);
        }
        const curSettings = dbRef.current.settings;
        const nextInstCode = resolvedRecord.institutionCode || curSettings.institutionCode;
        const derivedPrefix = nextInstCode
          ? nextInstCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 10)
          : '';
        const shouldSetCode = Boolean(resolvedRecord.institutionCode && curSettings.institutionCode !== resolvedRecord.institutionCode);
        const shouldSetPrefix = Boolean(derivedPrefix && !curSettings.studentIdPrefix);
        const shouldSetName = Boolean(
          resolvedRecord.name && (!curSettings.name || curSettings.name.trim().toLowerCase() === 'myclass institute'),
        );
        if (shouldSetCode || shouldSetPrefix || shouldSetName) {
          setDb((prev) => ({
            ...prev,
            settings: {
              ...prev.settings,
              ...(shouldSetCode ? { institutionCode: resolvedRecord.institutionCode } : {}),
              ...(shouldSetPrefix ? { studentIdPrefix: derivedPrefix } : {}),
              ...(shouldSetName ? { name: resolvedRecord.name } : {}),
            },
          }));
        }
        if (resolvedRecord.status && resolvedRecord.status !== 'active' && resolvedRecord.status !== 'trial') {
          setHoldState({
            institutionName: resolvedRecord.name || dbRef.current.settings.name || 'MyClass Institute',
            institutionCode: resolvedRecord.institutionCode || targetCode || 'PENDING',
            status: resolvedRecord.status,
            message:
              resolvedRecord.status === 'suspended'
                ? 'This institution account has been suspended by the Platform Owner.'
                : resolvedRecord.status === 'hold'
                ? 'This institution account is currently on hold.'
                : 'Your institution registration is waiting for Platform Owner activation.',
            email: targetEmail,
            dueDate: resolvedRecord.billingEvaluation?.dueDate,
            overdueDays: resolvedRecord.billingEvaluation?.daysOverdue,
            isOverdueSuspension: false,
            supportConfig: resolvedRecord.supportConfig,
          });
          return true;
        }
        if (resolvedRecord.billingEvaluation?.isSuspendedOverdue) {
          setHoldState({
            institutionName: resolvedRecord.name || dbRef.current.settings.name || 'MyClass Institute',
            institutionCode: resolvedRecord.institutionCode || targetCode || 'ACTIVE',
            status: 'suspended',
            message: resolvedRecord.billingEvaluation.summary,
            email: targetEmail,
            dueDate: resolvedRecord.billingEvaluation.dueDate,
            overdueDays: resolvedRecord.billingEvaluation.daysOverdue,
            isOverdueSuspension: true,
            supportConfig: resolvedRecord.supportConfig,
          });
          return true;
        }
        setHoldState(null);
        return false;
      } catch {
        return false;
      }
    },
    [firebaseUser, publicPlatform.supportConfig],
  );

  const refreshOwnerBilling = useCallback(async (): Promise<OwnerBillingOverview | null> => {
    const user = auth.currentUser;
    if (!user || staffSessionToken) return null;
    try {
      const data = await loadOwnerBillingCloud({
        institutionName: dbRef.current.settings.name,
        institutionCode: (dbRef.current.settings.institutionCode || '').trim(),
      });
      if (!data) return null;
      setOwnerBilling(data);
      if (data.centre && data.centre.status && data.centre.status !== 'active' && data.centre.status !== 'trial') {
        setHoldState({
          institutionName: data.centre.name || dbRef.current.settings.name || 'MyClass Institute',
          institutionCode: data.centre.institutionCode || (dbRef.current.settings.institutionCode || '').trim() || '',
          status: data.centre.status,
          message:
            data.centre.status === 'suspended'
              ? 'This institution account has been suspended by the Platform Owner.'
              : data.centre.status === 'hold'
              ? 'This institution account is currently on hold.'
              : 'Your institution registration is waiting for Platform Owner approval and activation.',
          email: data.centre.email,
          dueDate: data.evaluation?.dueDate,
          overdueDays: data.evaluation?.daysOverdue,
          isOverdueSuspension: false,
          supportConfig: data.supportConfig || publicPlatform.supportConfig || DEFAULT_SUPPORT_CONFIG,
        });
      } else if (data.evaluation) {
        setServerBillingEval(data.evaluation);
        if (data.evaluation.isSuspendedOverdue && data.centre) {
          setHoldState({
            institutionName: data.centre.name || dbRef.current.settings.name || 'MyClass Institute',
            institutionCode: data.centre.institutionCode || (dbRef.current.settings.institutionCode || '').trim() || '',
            status: 'suspended',
            message: data.evaluation.summary,
            email: data.centre.email,
            dueDate: data.evaluation.dueDate,
            overdueDays: data.evaluation.daysOverdue,
            isOverdueSuspension: true,
            supportConfig: data.supportConfig || publicPlatform.supportConfig || DEFAULT_SUPPORT_CONFIG,
          });
        }
      }
      return data;
    } catch {
      return null;
    }
  }, [publicPlatform.supportConfig, staffSessionToken]);

  const syncWorkspaceToServer = useCallback(
    async (mode: 'push' | 'pull' = 'push') => {
      const user = auth.currentUser;
      if (!user || !user.emailVerified) return;
      if (mode === 'pull') {
        await hydrateFromFirestore(user);
      } else {
        await flushWorkspaceToFirestore(user.uid);
      }
    },
    [flushWorkspaceToFirestore, hydrateFromFirestore],
  );

  // Periodically check institution activation & restriction status for all signed-in non-owner areas
  useEffect(() => {
    const isMonitoredArea =
      area === 'dashboard' || area === 'onboarding' || area === 'teacher' || area === 'portal';
    if (!isMonitoredArea || !firebaseUser || staffSessionToken) return;
    if (detectUserRoleFromCredentials(firebaseUser.email || '') === 'platform_owner') return;

    const runCheck = () => {
      void checkInstitutionHold(firebaseUser.email || undefined);
      if (area === 'dashboard') {
        void refreshOwnerBilling();
      }
    };
    runCheck();
    const timer = window.setInterval(runCheck, 45_000);
    window.addEventListener('focus', runCheck);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', runCheck);
    };
  }, [area, firebaseUser, staffSessionToken, checkInstitutionHold, refreshOwnerBilling]);

  // Also clear ownerBilling when signed out
  useEffect(() => {
    if (!firebaseUser) {
      setOwnerBilling(null);
      setServerBillingEval(null);
    }
  }, [firebaseUser]);

  // Check billing hold for staff sessions too (Day 15–25 restriction + Day 25+ suspension)
  useEffect(() => {
    if (staffSessionToken && staffInstitution) {
      void checkInstitutionHold(staffInstitution.institutionCode || undefined);
    }
  }, [staffSessionToken, staffInstitution, checkInstitutionHold]);

  const loginStaff = useCallback(
    async (params: { username: string; password: string; institutionCode?: string; remember?: boolean }) => {
      staffLoginInProgressRef.current = true;
      let signedInStaff = false;
      const remember = params.remember ?? keepSignedInRef.current;
      try {
        const cleanUser = params.username.trim().toLowerCase();
        if (!cleanUser || cleanUser.includes('@')) {
          return { ok: false, error: 'Invalid username or PIN / password.' };
        }
        const indexEntry = await lookupStaffIndexCloud(cleanUser, params.institutionCode);
        if (!indexEntry) {
          return { ok: false, error: 'Invalid username or PIN / password.' };
        }
        if (indexEntry.status !== 'active') {
          return { ok: false, disabled: true, error: 'This staff account has been disabled by the owner.' };
        }

        await applyAuthPersistence(remember);
        saveKeepSignedIn(remember);
        setKeepSignedInState(remember);
        keepSignedInRef.current = remember;

        const cred = await signInWithEmailAndPassword(auth, indexEntry.authEmail, params.password);
        if (!cred.user?.uid) {
          return { ok: false, error: 'Could not verify staff login.' };
        }
        signedInStaff = true;

        const loginSnap = await fsGetDoc(
          fsDoc(firestore, 'users', indexEntry.ownerUid, 'staffLogins', indexEntry.accountId),
        );
        if (!loginSnap.exists()) {
          await signOut(auth).catch(() => {});
          return { ok: false, error: 'Staff login record not found.' };
        }
        const acc = loginSnap.data() as CloudStaffAccount;
        if (acc.status !== 'active') {
          await signOut(auth).catch(() => {});
          return { ok: false, disabled: true, error: 'This staff account has been disabled by the owner.' };
        }

        // Shift window check using Sri Lanka time (Asia/Colombo)
        if (acc.allowedStartTime && acc.allowedEndTime) {
          const nowTime = getSriLankaTime();
          if (nowTime < acc.allowedStartTime || nowTime > acc.allowedEndTime) {
            await appendStaffSecurityLogCloud(indexEntry.ownerUid, {
              institutionKey: acc.institutionKey,
              accountId: acc.id,
              username: acc.username,
              role: acc.role,
              event: 'OUTSIDE_SHIFT',
              detail: `Attempted sign-in at ${nowTime} SL (allowed ${acc.allowedStartTime}–${acc.allowedEndTime})`,
            });
            await signOut(auth).catch(() => {});
            return {
              ok: false,
              error: `Sign-in allowed only during shift hours (${acc.allowedStartTime}–${acc.allowedEndTime} SL time).`,
            };
          }
        }

        // Trusted Device Lock check
        const deviceId = getOrCreateDeviceId();
        const deviceLabel = getDeviceLabel();
        const nowIso = new Date().toISOString();
        const devices = Array.isArray(acc.approvedDevices) ? [...acc.approvedDevices] : [];
        const existingDev = devices.find((d) => d.deviceId === deviceId);

        if (acc.deviceLockEnabled !== false) {
          if (existingDev?.status === 'blocked') {
            await signOut(auth).catch(() => {});
            return { ok: false, disabled: true, error: 'This device has been blocked by the Institution Owner.' };
          }
          if (!existingDev || existingDev.status === 'pending') {
            const requestCode =
              existingDev?.requestCode || String(Math.floor(100000 + Math.random() * 900000));
            const updatedDevices = existingDev
              ? devices.map((d) =>
                  d.deviceId === deviceId ? { ...d, lastSeenAt: nowIso, requestCode } : d,
                )
              : [
                  ...devices,
                  {
                    deviceId,
                    label: deviceLabel,
                    status: 'pending' as const,
                    requestCode,
                    firstSeenAt: nowIso,
                    lastSeenAt: nowIso,
                  },
                ];
            await updateStaffDeviceRecordCloud(indexEntry.ownerUid, acc.id, {
              approvedDevices: updatedDevices,
            });
            await appendStaffSecurityLogCloud(indexEntry.ownerUid, {
              institutionKey: acc.institutionKey,
              accountId: acc.id,
              username: acc.username,
              role: acc.role,
              event: 'DEVICE_PENDING',
              detail: `New device waiting for owner approval (code ${requestCode})`,
              deviceLabel,
            });
            await signOut(auth).catch(() => {});
            return {
              ok: false,
              pendingDevice: true,
              requestCode,
              deviceLabel,
              error: 'New device blocked until approved by the Institution Owner.',
            };
          }
        }

        const updatedDevices = existingDev
          ? devices.map((d) => (d.deviceId === deviceId ? { ...d, lastSeenAt: nowIso } : d))
          : [
              ...devices,
              {
                deviceId,
                label: deviceLabel,
                status: 'approved' as const,
                firstSeenAt: nowIso,
                lastSeenAt: nowIso,
              },
            ];

        await updateStaffDeviceRecordCloud(indexEntry.ownerUid, acc.id, {
          approvedDevices: updatedDevices,
          lastLoginAt: nowIso,
          lastLoginDevice: deviceLabel,
        });
        await appendStaffSecurityLogCloud(indexEntry.ownerUid, {
          institutionKey: acc.institutionKey,
          accountId: acc.id,
          username: acc.username,
          role: acc.role,
          event: 'LOGIN_OK',
          detail: `Signed in directly via Firebase Auth`,
          deviceLabel,
        });

        const ws = await loadOwnerWorkspaceForStaffCloud(indexEntry.ownerUid);

        setHoldState(null);
        setStaffSessionToken('firebase-direct');
        setStaffOwnerUid(indexEntry.ownerUid);
        setStaffAccount({ ...acc, approvedDevices: updatedDevices, lastLoginAt: nowIso, lastLoginDevice: deviceLabel });
        setStaffInstitution({
          id: indexEntry.ownerUid,
          institutionCode: acc.institutionCode || String(ws.settings.institutionCode || ''),
          name: String(ws.settings.name || 'MyClass Institute'),
          status: 'active',
        });
        setStaffWorkspace(ws);
        setActiveRole(acc.role);

        applyAccountPreferences({
          preferredTheme: acc.preferredTheme,
          preferredLanguage: acc.preferredLanguage,
        });

        if (acc.role === 'card_marker') {
          setArea('card-marker');
        } else if (acc.role === 'manager') {
          setArea('manager');
        } else {
          setTeacherSection('overview');
          setArea('teacher');
        }
        pushToast(`Welcome, ${acc.displayName}.`, 'success');
        return { ok: true, role: acc.role };
      } catch (err) {
        if (signedInStaff) {
          await signOut(auth).catch(() => {});
        }
        if (isRulesPermissionError(err)) {
          return {
            ok: false,
            error: 'Publish the updated firestore.rules in Firebase Console (eng-lms) to enable direct cloud staff login.',
          };
        }
        return { ok: false, error: 'Invalid username or PIN / password.' };
      } finally {
        staffLoginInProgressRef.current = false;
      }
    },
    [applyAccountPreferences, pushToast, setArea],
  );

  const refreshStaffSession = useCallback(async () => {
    const ownerUid = staffOwnerUidRef.current;
    if (!ownerUid) return;
    try {
      const ws = await loadOwnerWorkspaceForStaffCloud(ownerUid);
      setStaffWorkspace(ws);
    } catch {
      // ignore transient network errors
    }
  }, []);

  const logoutStaff = useCallback(async () => {
    clearSavedSessionState();
    await signOut(auth).catch(() => {});
    setStaffSessionToken(null);
    setStaffOwnerUid(null);
    setStaffAccount(null);
    setStaffInstitution(null);
    setStaffWorkspace(null);
    setActiveRole('owner');
    setHoldState(null);
    setArea('auth');
    pushToast('Signed out successfully.', 'info');
  }, [pushToast, setArea]);

  const logout = useCallback(() => {
    if (staffSessionTokenRef.current) {
      void logoutStaff();
      return;
    }
    clearSavedSessionState();
    void auth.signOut().catch(() => {});
    cloudHydratedUidRef.current = null;
    lastSyncedMapRef.current = {};
    setDb(createEmptyDatabase());
    setSelectedStudentId(null);
    try {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      // ignore
    }
    setActiveRole('owner');
    setOwnerSessionToken(null);
    setHoldState(null);
    setCloudSyncError(null);
    setCloudSyncStatus('local');
    setArea('public');
    setPublicPage('home');
    pushToast('Signed out successfully', 'info');
  }, [logoutStaff, pushToast, setArea, setOwnerSessionToken]);

  const signInWithGoogle = useCallback(
    async (remember?: boolean) => {
      const shouldRemember = remember ?? keepSignedInRef.current;
      explicitSignInInProgressRef.current = true;
      try {
        await applyAuthPersistence(shouldRemember);
        setKeepSignedIn(shouldRemember);
        const cred = await signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
        const email = (cred.user.email || '').trim().toLowerCase();
        if (email === PLATFORM_OWNER_EMAIL) {
          await exchangeGoogleTokenForOwnerSession(cred.user, shouldRemember);
          setActiveRole('platform_admin');
          setArea('platform-owner');
          pushToast('Welcome back, Platform Owner.', 'success');
          return;
        }

        setActiveRole('owner');
        setDashboardSection('overview');
        setArea('dashboard');
        void checkInstitutionHold(email);
        pushToast(`Signed in as ${cred.user.email ?? 'Google user'}`, 'success');
      } finally {
        explicitSignInInProgressRef.current = false;
      }
    },
    [checkInstitutionHold, exchangeGoogleTokenForOwnerSession, pushToast, setArea, setDashboardSection, setKeepSignedIn],
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string, remember?: boolean) => {
      const shouldRemember = remember ?? keepSignedInRef.current;
      explicitSignInInProgressRef.current = true;
      try {
        await applyAuthPersistence(shouldRemember);
        setKeepSignedIn(shouldRemember);
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        const emailLower = (cred.user.email || email).trim().toLowerCase();
        if (emailLower === PLATFORM_OWNER_EMAIL) {
          await exchangeGoogleTokenForOwnerSession(cred.user, shouldRemember);
          setActiveRole('platform_admin');
          setArea('platform-owner');
          pushToast('Welcome back, Platform Owner.', 'success');
          return;
        }
        setActiveRole('owner');
        setDashboardSection('overview');
        setArea('dashboard');
        void checkInstitutionHold(emailLower);
        pushToast(`Signed in as ${cred.user.email ?? email}`, 'success');
      } finally {
        explicitSignInInProgressRef.current = false;
      }
    },
    [checkInstitutionHold, exchangeGoogleTokenForOwnerSession, pushToast, setArea, setDashboardSection, setKeepSignedIn],
  );

  const signUpWithEmail = useCallback(async (email: string, password: string, displayName?: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (displayName?.trim()) {
      await updateProfile(cred.user, { displayName: displayName.trim() });
    }
    if (!cred.user.emailVerified) {
      try {
        await sendEmailVerification(cred.user);
      } catch {
        // Ignore rate limits or unavailable email verification templates
      }
    }
    return cred.user;
  }, []);

  const sendResetEmail = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) return;
    await sendEmailVerification(auth.currentUser);
    pushToast('Verification email sent. Check your inbox.', 'info');
  }, [pushToast]);

  const refreshVerificationStatus = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await reload(auth.currentUser);
    const refreshed = auth.currentUser;
    if (refreshed?.emailVerified) {
      try {
        await refreshed.getIdToken(true);
      } catch {
        // ignore transient refresh failure; hydrate will surface if needed
      }
      setFirebaseUser(refreshed);
      await hydrateFromFirestore(refreshed);
      pushToast('Email verified. Cloud sync is now active.', 'success');
      return true;
    }
    setFirebaseUser(refreshed);
    pushToast('Email is not verified yet.', 'warning');
    return false;
  }, [hydrateFromFirestore, pushToast]);

  const signOutAccount = useCallback(async () => {
    clearSavedSessionState();
    await signOut(auth);
    cloudHydratedUidRef.current = null;
    lastSyncedMapRef.current = {};
    setDb(createEmptyDatabase());
    setSelectedStudentId(null);
    try {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      // ignore
    }
    setActiveRole('owner');
    setOwnerSessionToken(null);
    setCloudSyncError(null);
    setCloudSyncStatus('local');
    setArea('public');
    pushToast('Signed out of account', 'info');
  }, [pushToast, setArea, setOwnerSessionToken]);

  return (
    <AppContext.Provider
      value={{
        db,
        updateDb,
        area,
        setArea,
        publicPage,
        setPublicPage,
        dashboardSection,
        setDashboardSection,
        platformSection,
        setPlatformSection,
        teacherSection,
        setTeacherSection,
        portalSection,
        setPortalSection,
        selectedStudentId,
        openStudentProfile,
        language,
        setLanguage,
        showLanguageWelcome,
        selectWelcomeLanguage,
        themePreference,
        setThemePreference,
        activeThemeId,
        darkMode,
        setDarkMode,
        soundMuted,
        setSoundMuted,
        autoPrintReceipts,
        setAutoPrintReceipts,
        markAttendanceOnPayment,
        setMarkAttendanceOnPayment,
        tr,
        activeRole,
        loginAsRole,
        logout,
        firebaseUser,
        authReady,
        sessionRestoring,
        keepSignedIn,
        setKeepSignedIn,
        cloudSyncStatus,
        cloudSyncError,
        retryCloudSync,
        flushCloudSyncNow,
        publicPlatform,
        refreshPublicPlatform,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendResetEmail,
        resendVerificationEmail,
        refreshVerificationStatus,
        signOutAccount,
        toasts,
        pushToast,
        dismissToast,
        ownerSessionToken,
        setOwnerSessionToken,
        applyAccountPreferences,
        staffSessionToken,
        staffOwnerUid,
        staffAccount,
        staffInstitution,
        staffWorkspace,
        setStaffWorkspace,
        loginStaff,
        refreshStaffSession,
        logoutStaff,
        holdState,
        clearHoldState,
        checkInstitutionHold,
        ownerBilling,
        setOwnerBilling,
        refreshOwnerBilling,
        billingEvaluation: ownerBilling?.evaluation ?? serverBillingEval,
        getInstitutionKey,
        getOwnerAuthHeaders,
        syncWorkspaceToServer,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
