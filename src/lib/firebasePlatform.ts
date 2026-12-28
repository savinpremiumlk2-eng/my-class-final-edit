import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, firestore } from './firebase';
import {
  listPublicCentresCloud,
  registerOrSyncPublicCentreCloud,
  type PublicCentreRecord,
} from './firebaseStaff';
import type {
  AuditLog,
  CentreTenant,
  Language,
  OwnerBillingOverview,
  OwnerReminderPreferences,
  PaymentReminder,
  PlatformBillingConfig,
  PlatformSupportConfig,
  SaasPlan,
  SubscriptionPaymentSubmission,
  ThemePreference,
} from '../types';
import {
  BILLING_RESTRICT_AFTER_DAYS,
  BILLING_SUSPEND_AFTER_DAYS,
  DEFAULT_REMINDER_DAYS_BEFORE,
  computeNextRenewalDate,
  evaluateInstitutionBilling,
  getSriLankaTodayIso,
} from '../utils/billing';
import { formatLkr } from '../utils/logic';
import { toFirestoreDocId } from '../utils/primaryKeys';

export const DEFAULT_PLATFORM_SUPPORT: PlatformSupportConfig = {
  phone: '+94 71 888 2359',
  whatsapp: '+94 71 888 2359',
  email: 'savin@owner.com',
  note: 'Contact the MyClass Platform Owner with your Institute Name and Reference Code to complete payment and activate your account.',
};

export const DEFAULT_PLATFORM_BILLING: PlatformBillingConfig = {
  monthlySubscriptionsEnabled: true,
  annualSubscriptionsEnabled: true,
  bankName: '',
  bankBranch: '',
  accountName: 'MyClass Education Systems',
  accountNumber: '',
  paymentInstructions:
    'Transfer your monthly plan fee and upload a clear photo or PDF of the bank slip with your Institute Reference Code.',
  reminderDaysBefore: DEFAULT_REMINDER_DAYS_BEFORE,
  restrictAfterDays: BILLING_RESTRICT_AFTER_DAYS,
  suspendAfterDays: BILLING_SUSPEND_AFTER_DAYS,
};

export const DEFAULT_SAAS_PLANS: SaasPlan[] = [
  {
    id: 'plan-basic',
    name: 'Basic',
    audience: 'Solo tutors & small tuition classes',
    monthlyPriceLabel: `${formatLkr(2500)} / mo`,
    yearlyPriceLabel: `${formatLkr(25000)} / yr`,
    monthlyPriceValue: 2500,
    yearlyPriceValue: 25000,
    monthlyEnabled: true,
    annualEnabled: true,
    active: true,
    trialDays: 14,
    studentLimit: 150,
    teacherLimit: 5,
    branchLimit: 1,
    storageGb: 5,
    smsAllowance: 500,
    highlighted: false,
    features: [
      'Up to 150 students',
      'Up to 5 teachers & 1 branch',
      'QR attendance & Scan-and-Pay',
      'Thermal receipts & daily handover',
    ],
  },
  {
    id: 'plan-pro',
    name: 'Pro',
    audience: 'Growing tuition institutes',
    monthlyPriceLabel: `${formatLkr(5900)} / mo`,
    yearlyPriceLabel: `${formatLkr(59000)} / yr`,
    monthlyPriceValue: 5900,
    yearlyPriceValue: 59000,
    monthlyEnabled: true,
    annualEnabled: true,
    active: true,
    trialDays: 14,
    studentLimit: 600,
    teacherLimit: 20,
    branchLimit: 3,
    storageGb: 25,
    smsAllowance: 2500,
    highlighted: true,
    features: [
      'Up to 600 students',
      'Up to 20 teachers & 3 branches',
      'Dedicated Card Marker & Teacher logins',
      'Analytics line graphs & CSV exports',
    ],
  },
  {
    id: 'plan-enterprise',
    name: 'Enterprise',
    audience: 'Multi-branch academies & large halls',
    monthlyPriceLabel: `${formatLkr(12500)} / mo`,
    yearlyPriceLabel: `${formatLkr(125000)} / yr`,
    monthlyPriceValue: 12500,
    yearlyPriceValue: 125000,
    monthlyEnabled: true,
    annualEnabled: true,
    active: true,
    trialDays: 14,
    studentLimit: 2500,
    teacherLimit: 100,
    branchLimit: 10,
    storageGb: 100,
    smsAllowance: 10000,
    highlighted: false,
    features: [
      'Up to 2,500 students',
      'Up to 100 teachers & 10 branches',
      'Unlimited Card Marker stations',
      'Priority onboarding & support',
    ],
  },
];

export interface PlatformAnnouncement {
  id: string;
  title: string;
  body: string;
  audience: string;
  date: string;
}

export interface PlatformCentreRecord extends CentreTenant {
  ownerUid?: string;
  reminderPrefs?: OwnerReminderPreferences;
}

export interface PublicPlatformConfigDoc {
  billingToggles: {
    monthlySubscriptionsEnabled: boolean;
    annualSubscriptionsEnabled: boolean;
  };
  supportConfig: PlatformSupportConfig;
  saasPlans: SaasPlan[];
  platformAnnouncements: PlatformAnnouncement[];
}

export interface AdminPlatformSnapshot {
  billingConfig: PlatformBillingConfig;
  supportConfig: PlatformSupportConfig;
  ownerPreferences?: { preferredTheme?: ThemePreference; preferredLanguage?: Language };
  centres: PlatformCentreRecord[];
  saasPlans: SaasPlan[];
  platformAnnouncements: PlatformAnnouncement[];
  auditLogs: AuditLog[];
  subscriptionSubmissions: SubscriptionPaymentSubmission[];
  paymentReminders: PaymentReminder[];
  source: 'firebase-client';
  rulesMissing?: boolean;
  authMissing?: boolean;
  currentEmail?: string;
  currentUid?: string;
  deniedCollections?: string[];
  errorMessage?: string;
}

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

function isPermDenied(err: unknown): boolean {
  const code = (err as { code?: string })?.code ?? '';
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    code === 'permission-denied' ||
    msg.toLowerCase().includes('missing or insufficient permissions') ||
    msg.toLowerCase().includes('permission-denied')
  );
}

export function centreDocKeyForEmail(email: string): string {
  return toFirestoreDocId(email.trim().toLowerCase());
}

function makeInstCode(name: string): string {
  const clean = name
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('')
    .slice(0, 4);
  const prefix = clean.length >= 2 ? clean : 'MC';
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${rand}`;
}

function normalizeBillingConfig(raw?: Partial<PlatformBillingConfig> | null): PlatformBillingConfig {
  const restrictDays =
    typeof raw?.restrictAfterDays === 'number' && Number.isFinite(raw.restrictAfterDays)
      ? Math.max(1, Math.min(60, Math.round(raw.restrictAfterDays)))
      : BILLING_RESTRICT_AFTER_DAYS;
  const suspendDays =
    typeof raw?.suspendAfterDays === 'number' && Number.isFinite(raw.suspendAfterDays)
      ? Math.max(restrictDays + 1, Math.min(120, Math.round(raw.suspendAfterDays)))
      : Math.max(restrictDays + 1, BILLING_SUSPEND_AFTER_DAYS);
  const reminderDays =
    typeof raw?.reminderDaysBefore === 'number' && Number.isFinite(raw.reminderDaysBefore)
      ? Math.max(1, Math.min(30, Math.round(raw.reminderDaysBefore)))
      : DEFAULT_REMINDER_DAYS_BEFORE;
  return {
    monthlySubscriptionsEnabled: raw?.monthlySubscriptionsEnabled ?? true,
    annualSubscriptionsEnabled: raw?.annualSubscriptionsEnabled ?? true,
    bankName: typeof raw?.bankName === 'string' ? raw.bankName : '',
    bankBranch: typeof raw?.bankBranch === 'string' ? raw.bankBranch : '',
    accountName: typeof raw?.accountName === 'string' && raw.accountName ? raw.accountName : DEFAULT_PLATFORM_BILLING.accountName,
    accountNumber: typeof raw?.accountNumber === 'string' ? raw.accountNumber : '',
    paymentInstructions:
      typeof raw?.paymentInstructions === 'string' && raw.paymentInstructions
        ? raw.paymentInstructions
        : DEFAULT_PLATFORM_BILLING.paymentInstructions,
    reminderDaysBefore: reminderDays,
    restrictAfterDays: restrictDays,
    suspendAfterDays: suspendDays,
  };
}

function normalizeSupportConfig(raw?: Partial<PlatformSupportConfig> | null): PlatformSupportConfig {
  return {
    phone: raw?.phone || DEFAULT_PLATFORM_SUPPORT.phone,
    whatsapp: raw?.whatsapp || DEFAULT_PLATFORM_SUPPORT.whatsapp,
    email: raw?.email || DEFAULT_PLATFORM_SUPPORT.email,
    note: raw?.note || DEFAULT_PLATFORM_SUPPORT.note,
  };
}

export async function loadPublicPlatformCloud(): Promise<PublicPlatformConfigDoc | null> {
  try {
    const snap = await getDoc(doc(firestore, 'platformConfig', 'public'));
    if (!snap.exists()) {
      return {
        billingToggles: {
          monthlySubscriptionsEnabled: true,
          annualSubscriptionsEnabled: true,
        },
        supportConfig: DEFAULT_PLATFORM_SUPPORT,
        saasPlans: DEFAULT_SAAS_PLANS,
        platformAnnouncements: [],
      };
    }
    const data = snap.data() as Partial<PublicPlatformConfigDoc>;
    return {
      billingToggles: {
        monthlySubscriptionsEnabled: data.billingToggles?.monthlySubscriptionsEnabled ?? true,
        annualSubscriptionsEnabled: data.billingToggles?.annualSubscriptionsEnabled ?? true,
      },
      supportConfig: normalizeSupportConfig(data.supportConfig),
      saasPlans: Array.isArray(data.saasPlans) && data.saasPlans.length > 0 ? data.saasPlans : DEFAULT_SAAS_PLANS,
      platformAnnouncements: Array.isArray(data.platformAnnouncements) ? data.platformAnnouncements : [],
    };
  } catch {
    return null;
  }
}

async function savePublicConfigDoc(docData: PublicPlatformConfigDoc): Promise<void> {
  await setDoc(
    doc(firestore, 'platformConfig', 'public'),
    stripUndefined({ ...docData, updatedAt: serverTimestamp() }),
  );
}

async function appendAuditLogCloud(entry: Omit<AuditLog, 'id' | 'timestamp'>): Promise<AuditLog> {
  const id = `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const full: AuditLog = {
    ...entry,
    id,
    timestamp: new Date().toISOString(),
  };
  await setDoc(doc(firestore, 'platformAuditLogs', id), stripUndefined(full)).catch(() => {});
  return full;
}

async function syncPublicCentreMirror(centre: PlatformCentreRecord): Promise<void> {
  const mirror: PublicCentreRecord = {
    ownerUid: centre.ownerUid || centre.id,
    email: centre.email.trim().toLowerCase(),
    name: centre.name,
    institutionCode: centre.institutionCode || '',
    ownerName: centre.ownerName,
    phone: centre.phone,
    province: centre.province,
    district: centre.district,
    planId: centre.planId,
    billingCycle: centre.billingCycle || 'monthly',
    status: centre.status,
    joinedDate: centre.joinedDate,
    renewalDate: centre.renewalDate,
  };
  await registerOrSyncPublicCentreCloud(mirror);
}

export async function registerPlatformCentreCloud(params: {
  ownerUid: string;
  email: string;
  name: string;
  ownerName: string;
  phone?: string;
  province?: string;
  district?: string;
  planId?: string;
  billingCycle?: 'monthly' | 'annual';
  institutionCode?: string;
  status?: CentreTenant['status'];
}): Promise<void> {
  const email = params.email.trim().toLowerCase();
  if (!email || !params.ownerUid) return;
  const key = centreDocKeyForEmail(email);
  const today = getSriLankaTodayIso();
  const existingSnap = await getDoc(doc(firestore, 'platformCentres', key)).catch(() => null);
  if (existingSnap?.exists()) return;

  const publicCfg = await loadPublicPlatformCloud();
  const plans = publicCfg?.saasPlans || DEFAULT_SAAS_PLANS;
  const cycle = params.billingCycle === 'annual' ? 'annual' : 'monthly';
  const plan = plans.find((p) => p.id === params.planId) || plans[0];
  const monthlyFee = plan
    ? cycle === 'annual'
      ? Math.round((plan.yearlyPriceValue || 0) / 12)
      : plan.monthlyPriceValue || 0
    : 0;
  const renewalDate = computeNextRenewalDate(today, cycle, today);

  const record: PlatformCentreRecord = {
    id: key,
    ownerUid: params.ownerUid,
    institutionCode: params.institutionCode || makeInstCode(params.name),
    name: params.name.trim(),
    ownerName: params.ownerName.trim() || email,
    email,
    phone: (params.phone || '').trim(),
    province: params.province || 'Western',
    district: (params.district || '').trim(),
    planId: plan?.id || 'plan-basic',
    billingCycle: cycle,
    status: params.status || 'pending',
    studentsCount: 0,
    teachersCount: 0,
    branchesCount: 1,
    monthlyFee,
    renewalDate,
    storageUsedGb: 0,
    smsUsed: 0,
    joinedDate: today,
  };

  await setDoc(
    doc(firestore, 'platformCentres', key),
    stripUndefined({ ...record, updatedAt: serverTimestamp() }),
  ).catch(() => {
    // Non-fatal if updated firestore.rules aren't published yet
  });
  await syncPublicCentreMirror(record).catch(() => {});
}

export async function loadAdminPlatformSnapshotCloud(retriedAfterRefresh = false): Promise<AdminPlatformSnapshot> {
  // Always wait for Firebase Auth IndexedDB persistence to finish restoring on page reload
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady().catch(() => {});
  }

  const activeUser = auth.currentUser;
  if (!activeUser) {
    return {
      billingConfig: DEFAULT_PLATFORM_BILLING,
      supportConfig: DEFAULT_PLATFORM_SUPPORT,
      centres: [],
      saasPlans: DEFAULT_SAAS_PLANS,
      platformAnnouncements: [],
      auditLogs: [],
      subscriptionSubmissions: [],
      paymentReminders: [],
      source: 'firebase-client',
      rulesMissing: true,
      authMissing: true,
      errorMessage:
        'Sign out and sign back in with savin@owner.com and your password to connect directly to Firestore (no Google popup needed).',
    };
  }

  const currentEmail = activeUser.email || '';
  const currentUid = activeUser.uid;

  const queries = [
    { name: 'platformConfig/public', run: () => getDoc(doc(firestore, 'platformConfig', 'public')) },
    { name: 'platformConfig/billing', run: () => getDoc(doc(firestore, 'platformConfig', 'billing')) },
    { name: 'platformConfig/preferences', run: () => getDoc(doc(firestore, 'platformConfig', 'preferences')) },
    { name: 'platformCentres', run: () => getDocs(query(collection(firestore, 'platformCentres'), limit(500))) },
    { name: 'subscriptionSubmissions', run: () => getDocs(query(collection(firestore, 'subscriptionSubmissions'), limit(500))) },
    { name: 'paymentReminders', run: () => getDocs(query(collection(firestore, 'paymentReminders'), limit(500))) },
    { name: 'platformAuditLogs', run: () => getDocs(query(collection(firestore, 'platformAuditLogs'), limit(300))) },
    { name: 'users', run: () => getDocs(query(collection(firestore, 'users'), limit(500))) },
  ] as const;

  const [settled, publicMirrorList] = await Promise.all([
    Promise.allSettled(queries.map((q) => q.run())),
    listPublicCentresCloud(),
  ]);

  const deniedCollections: string[] = [];
  let firstErrorMsg = '';
  for (let i = 0; i < settled.length; i += 1) {
    const res = settled[i];
    if (res.status === 'rejected') {
      if (isPermDenied(res.reason)) {
        deniedCollections.push(queries[i].name);
      } else if (!firstErrorMsg) {
        firstErrorMsg = res.reason instanceof Error ? res.reason.message : String(res.reason ?? '');
      }
    }
  }

  // If denied right after sign-in or adding /admins/{uid}, refresh the ID token once and retry cleanly
  if (deniedCollections.length > 0 && !retriedAfterRefresh) {
    try {
      await activeUser.getIdToken(true);
      return loadAdminPlatformSnapshotCloud(true);
    } catch {
      // Fall through to report exact error
    }
  }

  const pubSnap = settled[0].status === 'fulfilled' ? (settled[0].value as Awaited<ReturnType<typeof getDoc>>) : null;
  const billingSnap = settled[1].status === 'fulfilled' ? (settled[1].value as Awaited<ReturnType<typeof getDoc>>) : null;
  const prefsSnap = settled[2].status === 'fulfilled' ? (settled[2].value as Awaited<ReturnType<typeof getDoc>>) : null;
  const centresSnap = settled[3].status === 'fulfilled' ? (settled[3].value as Awaited<ReturnType<typeof getDocs>>) : null;
  const subsSnap = settled[4].status === 'fulfilled' ? (settled[4].value as Awaited<ReturnType<typeof getDocs>>) : null;
  const remSnap = settled[5].status === 'fulfilled' ? (settled[5].value as Awaited<ReturnType<typeof getDocs>>) : null;
  const auditSnap = settled[6].status === 'fulfilled' ? (settled[6].value as Awaited<ReturnType<typeof getDocs>>) : null;
  const usersSnap = settled[7].status === 'fulfilled' ? (settled[7].value as Awaited<ReturnType<typeof getDocs>>) : null;

  const pubData = pubSnap?.exists() ? (pubSnap.data() as Partial<PublicPlatformConfigDoc>) : null;
  const rawBilling = billingSnap?.exists() ? (billingSnap.data() as Partial<PlatformBillingConfig>) : null;
  const billingConfig = normalizeBillingConfig({
    ...(rawBilling || {}),
    monthlySubscriptionsEnabled:
      rawBilling?.monthlySubscriptionsEnabled ?? pubData?.billingToggles?.monthlySubscriptionsEnabled ?? true,
    annualSubscriptionsEnabled:
      rawBilling?.annualSubscriptionsEnabled ?? pubData?.billingToggles?.annualSubscriptionsEnabled ?? true,
  });
  const supportConfig = normalizeSupportConfig(pubData?.supportConfig);
  const saasPlans =
    Array.isArray(pubData?.saasPlans) && pubData.saasPlans.length > 0 ? pubData.saasPlans : DEFAULT_SAAS_PLANS;
  const platformAnnouncements = Array.isArray(pubData?.platformAnnouncements) ? pubData.platformAnnouncements : [];
  const ownerPreferences = prefsSnap?.exists()
    ? (prefsSnap.data() as { preferredTheme?: ThemePreference; preferredLanguage?: Language })
    : undefined;

  const centres: PlatformCentreRecord[] = [];
  const seenEmails = new Set<string>();
  const seenCodes = new Set<string>();
  centresSnap?.forEach((docSnap) => {
    const data = docSnap.data() as PlatformCentreRecord;
    if (!data || !data.email) return;
    const emailLower = data.email.trim().toLowerCase();
    seenEmails.add(emailLower);
    if (data.institutionCode) seenCodes.add(data.institutionCode.trim().toUpperCase());
    centres.push({ ...data, id: docSnap.id });
  });

  // Also surface any institution present only in publicCentres mirror (e.g. registered before upgrade)
  for (const cc of publicMirrorList) {
    const em = (cc.email || '').trim().toLowerCase();
    const cd = (cc.institutionCode || '').trim().toUpperCase();
    if (em && seenEmails.has(em)) continue;
    if (cd && seenCodes.has(cd)) continue;
    const today = getSriLankaTodayIso();
    centres.push({
      id: em ? centreDocKeyForEmail(em) : `cloud-${(cc.institutionCode || cc.ownerUid).replace(/[^a-zA-Z0-9_-]/g, '')}`,
      ownerUid: cc.ownerUid,
      institutionCode: cc.institutionCode,
      name: cc.name,
      ownerName: cc.ownerName || cc.email,
      email: cc.email,
      phone: cc.phone || '',
      province: cc.province || 'Western',
      district: cc.district || '',
      planId: cc.planId || 'plan-basic',
      billingCycle: cc.billingCycle || 'monthly',
      status: cc.status || 'pending',
      studentsCount: 0,
      teachersCount: 0,
      branchesCount: 1,
      monthlyFee: 0,
      renewalDate: cc.renewalDate || cc.joinedDate || today,
      storageUsedGb: 0,
      smsUsed: 0,
      joinedDate: cc.joinedDate || today,
    });
    if (em) seenEmails.add(em);
    if (cd) seenCodes.add(cd);
  }

  // Fallback scan of /users so institutions registered before platformCentres sync are still visible
  usersSnap?.forEach((docSnap) => {
    const data = docSnap.data() as {
      ownerUid?: string;
      email?: string;
      displayName?: string;
      settings?: {
        name?: string;
        email?: string;
        phone?: string;
        province?: string;
        district?: string;
        institutionCode?: string;
      };
      createdAt?: { toDate?: () => Date };
    };
    const em = String(data?.settings?.email || data?.email || '').trim().toLowerCase();
    if (!em || em === 'savin@owner.com') return;
    if (seenEmails.has(em)) return;
    const code = String(data?.settings?.institutionCode || '').trim();
    if (code && seenCodes.has(code.toUpperCase())) return;
    const today = getSriLankaTodayIso();
    const joinedDate =
      typeof data?.createdAt?.toDate === 'function'
        ? data.createdAt.toDate().toISOString().slice(0, 10)
        : today;
    seenEmails.add(em);
    if (code) seenCodes.add(code.toUpperCase());
    centres.push({
      id: centreDocKeyForEmail(em),
      ownerUid: data?.ownerUid || docSnap.id,
      institutionCode: code || makeInstCode(data?.settings?.name || em),
      name: String(data?.settings?.name || data?.displayName || em).trim(),
      ownerName: String(data?.displayName || em).trim(),
      email: em,
      phone: String(data?.settings?.phone || '').trim(),
      province: String(data?.settings?.province || 'Western'),
      district: String(data?.settings?.district || '').trim(),
      planId: 'plan-basic',
      billingCycle: 'monthly',
      status: 'pending',
      studentsCount: 0,
      teachersCount: 0,
      branchesCount: 1,
      monthlyFee: 0,
      renewalDate: joinedDate,
      storageUsedGb: 0,
      smsUsed: 0,
      joinedDate,
    });
  });

  centres.sort((a, b) => String(b.joinedDate || '').localeCompare(String(a.joinedDate || '')));

  const subscriptionSubmissions: SubscriptionPaymentSubmission[] = [];
  subsSnap?.forEach((docSnap) => {
    const data = docSnap.data() as SubscriptionPaymentSubmission;
    if (data && data.id) subscriptionSubmissions.push(data);
  });
  subscriptionSubmissions.sort((a, b) => String(b.submittedAt || '').localeCompare(String(a.submittedAt || '')));

  const paymentReminders: PaymentReminder[] = [];
  remSnap?.forEach((docSnap) => {
    const data = docSnap.data() as PaymentReminder;
    if (data && data.id) paymentReminders.push(data);
  });
  paymentReminders.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

  const auditLogs: AuditLog[] = [];
  auditSnap?.forEach((docSnap) => {
    const data = docSnap.data() as AuditLog;
    if (data && data.id) auditLogs.push(data);
  });
  auditLogs.sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));

  const rulesMissing = deniedCollections.length > 0;
  let errorMessage: string | undefined;
  if (rulesMissing) {
    const isExpectedAdmin = currentEmail.trim().toLowerCase() === DEFAULT_PLATFORM_SUPPORT.email.toLowerCase();
    if (!activeUser.emailVerified && isExpectedAdmin) {
      errorMessage = `Signed in as ${currentEmail} (UID: ${currentUid}). Add document /admins/${currentUid} in Firebase Console → Firestore and publish the updated firestore.rules on project "eng-lms" to unlock live data forever.`;
    } else if (!activeUser.emailVerified) {
      errorMessage = `Signed in as ${currentEmail || currentUid}, but this email is not verified. Add /admins/${currentUid} in Firestore or sign in as ${DEFAULT_PLATFORM_SUPPORT.email}.`;
    } else if (!isExpectedAdmin) {
      errorMessage = `Signed in as ${currentEmail} — Firestore rules denied [${deniedCollections.join(', ')}]. Sign in as ${DEFAULT_PLATFORM_SUPPORT.email} OR create doc /admins/${currentUid} in Firebase Console.`;
    } else {
      errorMessage = `Signed in as ${currentEmail}, but Firestore denied [${deniedCollections.join(', ')}]. Confirm the updated firestore.rules are published on project "eng-lms" (Database: default).`;
    }
  } else if (firstErrorMsg) {
    errorMessage = firstErrorMsg;
  }

  return {
    billingConfig,
    supportConfig,
    ownerPreferences,
    centres,
    saasPlans,
    platformAnnouncements,
    auditLogs,
    subscriptionSubmissions,
    paymentReminders,
    source: 'firebase-client',
    rulesMissing,
    currentEmail,
    currentUid,
    deniedCollections: rulesMissing ? deniedCollections : undefined,
    errorMessage,
  };
}

export async function addCentreCloud(input: {
  name: string;
  ownerName: string;
  email: string;
  phone?: string;
  province?: string;
  district?: string;
  planId?: string;
  billingCycle?: 'monthly' | 'annual';
  status?: CentreTenant['status'];
}): Promise<AdminPlatformSnapshot> {
  const email = input.email.trim().toLowerCase();
  const key = centreDocKeyForEmail(email);
  const current = await loadAdminPlatformSnapshotCloud();
  const cycle = input.billingCycle === 'annual' ? 'annual' : 'monthly';
  const plan = current.saasPlans.find((p) => p.id === input.planId) || current.saasPlans[0];
  const monthlyFee = plan
    ? cycle === 'annual'
      ? Math.round((plan.yearlyPriceValue || 0) / 12)
      : plan.monthlyPriceValue || 0
    : 0;
  const today = getSriLankaTodayIso();

  const record: PlatformCentreRecord = {
    id: key,
    institutionCode: makeInstCode(input.name),
    name: input.name.trim(),
    ownerName: input.ownerName.trim(),
    email,
    phone: (input.phone || '').trim(),
    province: input.province || 'Western',
    district: (input.district || '').trim(),
    planId: plan?.id || 'plan-basic',
    billingCycle: cycle,
    status: input.status || 'active',
    studentsCount: 0,
    teachersCount: 0,
    branchesCount: 1,
    monthlyFee,
    renewalDate: computeNextRenewalDate(today, cycle, today),
    storageUsedGb: 0,
    smsUsed: 0,
    joinedDate: today,
  };

  await setDoc(doc(firestore, 'platformCentres', key), stripUndefined({ ...record, updatedAt: serverTimestamp() }));
  await syncPublicCentreMirror(record);
  await appendAuditLogCloud({
    actor: auth.currentUser?.email || 'Platform Owner',
    role: 'platform_owner',
    action: 'Added tuition centre',
    target: `${record.name} (${record.institutionCode})`,
  });
  return loadAdminPlatformSnapshotCloud();
}

export async function updateCentreCloud(
  centreId: string,
  patch: Partial<Pick<PlatformCentreRecord, 'status' | 'planId' | 'billingCycle' | 'renewalDate' | 'monthlyFee'>>,
): Promise<AdminPlatformSnapshot> {
  const current = await loadAdminPlatformSnapshotCloud();
  const existing = current.centres.find((c) => c.id === centreId);
  if (!existing) throw new Error('Institution record not found.');

  const nextCycle = patch.billingCycle || existing.billingCycle || 'monthly';
  const nextPlanId = patch.planId || existing.planId;
  const plan = current.saasPlans.find((p) => p.id === nextPlanId);
  const computedFee =
    typeof patch.monthlyFee === 'number'
      ? patch.monthlyFee
      : patch.planId || patch.billingCycle
      ? plan
        ? nextCycle === 'annual'
          ? Math.round((plan.yearlyPriceValue || 0) / 12)
          : plan.monthlyPriceValue || 0
        : existing.monthlyFee
      : existing.monthlyFee;

  const updated: PlatformCentreRecord = {
    ...existing,
    ...patch,
    planId: nextPlanId,
    billingCycle: nextCycle,
    monthlyFee: computedFee,
  };

  await setDoc(
    doc(firestore, 'platformCentres', existing.id),
    stripUndefined({ ...updated, updatedAt: serverTimestamp() }),
    { merge: true },
  );
  await syncPublicCentreMirror(updated);
  await appendAuditLogCloud({
    actor: auth.currentUser?.email || 'Platform Owner',
    role: 'platform_owner',
    action: patch.status ? `Updated centre status to ${patch.status}` : patch.renewalDate ? `Updated due date to ${patch.renewalDate}` : 'Updated centre subscription',
    target: updated.name,
  });
  return loadAdminPlatformSnapshotCloud();
}

export async function deleteCentreCloud(centreId: string): Promise<AdminPlatformSnapshot> {
  const current = await loadAdminPlatformSnapshotCloud();
  const existing = current.centres.find((c) => c.id === centreId);
  await deleteDoc(doc(firestore, 'platformCentres', centreId)).catch(() => {});
  if (existing?.email) {
    await deleteDoc(doc(firestore, 'publicCentres', toFirestoreDocId(existing.email))).catch(() => {});
  }
  if (existing?.institutionCode) {
    await deleteDoc(doc(firestore, 'publicCentres', toFirestoreDocId(existing.institutionCode))).catch(() => {});
  }
  await appendAuditLogCloud({
    actor: auth.currentUser?.email || 'Platform Owner',
    role: 'platform_owner',
    action: 'Removed tuition centre',
    target: existing?.name || centreId,
  });
  return loadAdminPlatformSnapshotCloud();
}

export async function updateBillingConfigCloud(patch: Partial<PlatformBillingConfig>): Promise<AdminPlatformSnapshot> {
  const current = await loadAdminPlatformSnapshotCloud();
  const merged = normalizeBillingConfig({ ...current.billingConfig, ...patch });
  await setDoc(
    doc(firestore, 'platformConfig', 'billing'),
    stripUndefined({ ...merged, updatedAt: serverTimestamp() }),
  );
  await savePublicConfigDoc({
    billingToggles: {
      monthlySubscriptionsEnabled: merged.monthlySubscriptionsEnabled,
      annualSubscriptionsEnabled: merged.annualSubscriptionsEnabled,
    },
    supportConfig: current.supportConfig,
    saasPlans: current.saasPlans,
    platformAnnouncements: current.platformAnnouncements,
  });
  await appendAuditLogCloud({
    actor: auth.currentUser?.email || 'Platform Owner',
    role: 'platform_owner',
    action: 'Updated billing & grace policy',
    target: `Restrict Day ${merged.restrictAfterDays} / Suspend Day ${merged.suspendAfterDays}`,
  });
  return loadAdminPlatformSnapshotCloud();
}

export async function updateSupportConfigCloud(supportConfig: PlatformSupportConfig): Promise<AdminPlatformSnapshot> {
  const current = await loadAdminPlatformSnapshotCloud();
  const normalized = normalizeSupportConfig(supportConfig);
  await savePublicConfigDoc({
    billingToggles: {
      monthlySubscriptionsEnabled: current.billingConfig.monthlySubscriptionsEnabled,
      annualSubscriptionsEnabled: current.billingConfig.annualSubscriptionsEnabled,
    },
    supportConfig: normalized,
    saasPlans: current.saasPlans,
    platformAnnouncements: current.platformAnnouncements,
  });
  await appendAuditLogCloud({
    actor: auth.currentUser?.email || 'Platform Owner',
    role: 'platform_owner',
    action: 'Updated hold screen contact details',
    target: normalized.phone,
  });
  return loadAdminPlatformSnapshotCloud();
}

export async function saveOwnerPreferencesCloud(prefs: {
  preferredTheme?: ThemePreference;
  preferredLanguage?: Language;
}): Promise<void> {
  await setDoc(
    doc(firestore, 'platformConfig', 'preferences'),
    stripUndefined({ ...prefs, updatedAt: serverTimestamp() }),
    { merge: true },
  ).catch(() => {});
}

export async function addSaasPlanCloud(input: {
  name: string;
  audience: string;
  monthlyPriceValue: number;
  yearlyPriceValue: number;
  studentLimit: number;
  branchLimit: number;
  teacherLimit: number;
  monthlyEnabled?: boolean;
  annualEnabled?: boolean;
}): Promise<AdminPlatformSnapshot> {
  const current = await loadAdminPlatformSnapshotCloud();
  const plan: SaasPlan = {
    id: `plan-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    name: input.name.trim(),
    audience: input.audience.trim() || 'Tuition Institutes',
    monthlyPriceValue: Math.max(0, input.monthlyPriceValue),
    yearlyPriceValue: Math.max(0, input.yearlyPriceValue),
    monthlyPriceLabel: `${formatLkr(Math.max(0, input.monthlyPriceValue))} / mo`,
    yearlyPriceLabel: `${formatLkr(Math.max(0, input.yearlyPriceValue))} / yr`,
    monthlyEnabled: input.monthlyEnabled !== false,
    annualEnabled: input.annualEnabled !== false,
    active: true,
    trialDays: 14,
    studentLimit: Math.max(1, input.studentLimit),
    teacherLimit: Math.max(1, input.teacherLimit),
    branchLimit: Math.max(1, input.branchLimit),
    storageGb: 25,
    smsAllowance: 1000,
    features: [
      `Up to ${Math.max(1, input.studentLimit)} students`,
      `Up to ${Math.max(1, input.teacherLimit)} teachers & ${Math.max(1, input.branchLimit)} branch(es)`,
    ],
  };
  const nextPlans = [...current.saasPlans, plan];
  await savePublicConfigDoc({
    billingToggles: {
      monthlySubscriptionsEnabled: current.billingConfig.monthlySubscriptionsEnabled,
      annualSubscriptionsEnabled: current.billingConfig.annualSubscriptionsEnabled,
    },
    supportConfig: current.supportConfig,
    saasPlans: nextPlans,
    platformAnnouncements: current.platformAnnouncements,
  });
  await appendAuditLogCloud({
    actor: auth.currentUser?.email || 'Platform Owner',
    role: 'platform_owner',
    action: 'Created subscription plan',
    target: plan.name,
  });
  return loadAdminPlatformSnapshotCloud();
}

export async function updateSaasPlanCloud(planId: string, patch: Partial<SaasPlan>): Promise<AdminPlatformSnapshot> {
  const current = await loadAdminPlatformSnapshotCloud();
  const nextPlans = current.saasPlans.map((p) => {
    if (p.id !== planId) return p;
    const merged = { ...p, ...patch };
    return {
      ...merged,
      monthlyPriceLabel: `${formatLkr(merged.monthlyPriceValue || 0)} / mo`,
      yearlyPriceLabel: `${formatLkr(merged.yearlyPriceValue || 0)} / yr`,
    };
  });
  await savePublicConfigDoc({
    billingToggles: {
      monthlySubscriptionsEnabled: current.billingConfig.monthlySubscriptionsEnabled,
      annualSubscriptionsEnabled: current.billingConfig.annualSubscriptionsEnabled,
    },
    supportConfig: current.supportConfig,
    saasPlans: nextPlans,
    platformAnnouncements: current.platformAnnouncements,
  });
  await appendAuditLogCloud({
    actor: auth.currentUser?.email || 'Platform Owner',
    role: 'platform_owner',
    action: 'Updated subscription plan',
    target: planId,
  });
  return loadAdminPlatformSnapshotCloud();
}

export async function deleteSaasPlanCloud(planId: string): Promise<AdminPlatformSnapshot> {
  const current = await loadAdminPlatformSnapshotCloud();
  const nextPlans = current.saasPlans.filter((p) => p.id !== planId);
  await savePublicConfigDoc({
    billingToggles: {
      monthlySubscriptionsEnabled: current.billingConfig.monthlySubscriptionsEnabled,
      annualSubscriptionsEnabled: current.billingConfig.annualSubscriptionsEnabled,
    },
    supportConfig: current.supportConfig,
    saasPlans: nextPlans.length > 0 ? nextPlans : DEFAULT_SAAS_PLANS,
    platformAnnouncements: current.platformAnnouncements,
  });
  await appendAuditLogCloud({
    actor: auth.currentUser?.email || 'Platform Owner',
    role: 'platform_owner',
    action: 'Removed subscription plan',
    target: planId,
  });
  return loadAdminPlatformSnapshotCloud();
}

export async function addAnnouncementCloud(title: string, body: string): Promise<AdminPlatformSnapshot> {
  const current = await loadAdminPlatformSnapshotCloud();
  const next: PlatformAnnouncement = {
    id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    title: title.trim(),
    body: body.trim(),
    audience: 'All Institutes',
    date: getSriLankaTodayIso(),
  };
  await savePublicConfigDoc({
    billingToggles: {
      monthlySubscriptionsEnabled: current.billingConfig.monthlySubscriptionsEnabled,
      annualSubscriptionsEnabled: current.billingConfig.annualSubscriptionsEnabled,
    },
    supportConfig: current.supportConfig,
    saasPlans: current.saasPlans,
    platformAnnouncements: [next, ...current.platformAnnouncements],
  });
  return loadAdminPlatformSnapshotCloud();
}

export async function deleteAnnouncementCloud(id: string): Promise<AdminPlatformSnapshot> {
  const current = await loadAdminPlatformSnapshotCloud();
  await savePublicConfigDoc({
    billingToggles: {
      monthlySubscriptionsEnabled: current.billingConfig.monthlySubscriptionsEnabled,
      annualSubscriptionsEnabled: current.billingConfig.annualSubscriptionsEnabled,
    },
    supportConfig: current.supportConfig,
    saasPlans: current.saasPlans,
    platformAnnouncements: current.platformAnnouncements.filter((a) => a.id !== id),
  });
  return loadAdminPlatformSnapshotCloud();
}

export async function sendPlatformReminderCloud(params: {
  centreId: string;
  title: string;
  message: string;
  dueDate: string;
}): Promise<AdminPlatformSnapshot> {
  const current = await loadAdminPlatformSnapshotCloud();
  const centre = current.centres.find((c) => c.id === params.centreId);
  if (!centre) throw new Error('Institution not found.');
  const id = `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  await setDoc(
    doc(firestore, 'paymentReminders', id),
    stripUndefined({
      id,
      centreId: centre.id,
      ownerEmail: centre.email.trim().toLowerCase(),
      ownerUid: centre.ownerUid || '',
      title: params.title.trim() || 'Monthly Payment Reminder',
      message: params.message.trim(),
      dueDate: params.dueDate || centre.renewalDate,
      createdBy: 'platform',
      createdAt: new Date().toISOString(),
    }),
  );
  await appendAuditLogCloud({
    actor: auth.currentUser?.email || 'Platform Owner',
    role: 'platform_owner',
    action: 'Sent payment reminder',
    target: centre.name,
  });
  return loadAdminPlatformSnapshotCloud();
}

export async function reviewSubmissionCloud(params: {
  submissionId: string;
  action: 'approve' | 'reject';
  rejectionReason?: string;
}): Promise<AdminPlatformSnapshot> {
  const current = await loadAdminPlatformSnapshotCloud();
  const sub = current.subscriptionSubmissions.find((s) => s.id === params.submissionId);
  if (!sub) throw new Error('Payment submission not found.');

  const nowIso = new Date().toISOString();
  const reviewer = auth.currentUser?.email || 'Platform Owner';

  if (params.action === 'approve') {
    const centre = current.centres.find(
      (c) => c.id === sub.centreId || c.email.trim().toLowerCase() === sub.ownerEmail.trim().toLowerCase(),
    );
    const nextRenewal = computeNextRenewalDate(centre?.renewalDate, sub.billingCycle || 'monthly');
    await updateDoc(doc(firestore, 'subscriptionSubmissions', sub.id), {
      status: 'approved',
      reviewedAt: nowIso,
      reviewedBy: reviewer,
      approvedRenewalDate: nextRenewal,
    });
    if (centre) {
      const updatedCentre: PlatformCentreRecord = {
        ...centre,
        status: 'active',
        renewalDate: nextRenewal,
      };
      await setDoc(
        doc(firestore, 'platformCentres', centre.id),
        stripUndefined({ ...updatedCentre, updatedAt: serverTimestamp() }),
        { merge: true },
      );
      await syncPublicCentreMirror(updatedCentre);
    }
    await appendAuditLogCloud({
      actor: reviewer,
      role: 'platform_owner',
      action: 'Approved payment receipt',
      target: `${sub.institutionName} (Extended to ${nextRenewal})`,
    });
  } else {
    const reason = (params.rejectionReason || 'Receipt could not be verified.').trim();
    await updateDoc(doc(firestore, 'subscriptionSubmissions', sub.id), {
      status: 'rejected',
      reviewedAt: nowIso,
      reviewedBy: reviewer,
      rejectionReason: reason,
    });
    const remId = `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    await setDoc(
      doc(firestore, 'paymentReminders', remId),
      stripUndefined({
        id: remId,
        centreId: sub.centreId,
        ownerEmail: sub.ownerEmail.trim().toLowerCase(),
        title: `Receipt Rejected (${sub.referenceNo})`,
        message: `Your uploaded payment receipt was rejected: ${reason}. Please re-upload a clear receipt.`,
        dueDate: getSriLankaTodayIso(),
        createdBy: 'platform',
        createdAt: nowIso,
      }),
    );
    await appendAuditLogCloud({
      actor: reviewer,
      role: 'platform_owner',
      action: 'Rejected payment receipt',
      target: `${sub.institutionName} (${sub.referenceNo})`,
    });
  }

  return loadAdminPlatformSnapshotCloud();
}

export async function getReceiptBlobCloud(submissionId: string): Promise<{
  dataUrl: string;
  mimeType: string;
  fileName: string;
} | null> {
  const snap = await getDoc(doc(firestore, 'subscriptionReceiptBlobs', toFirestoreDocId(submissionId)));
  if (!snap.exists()) return null;
  const data = snap.data() as { dataUrl?: string; mimeType?: string; fileName?: string };
  if (!data.dataUrl || !data.mimeType) return null;
  return {
    dataUrl: data.dataUrl,
    mimeType: data.mimeType,
    fileName: data.fileName || 'receipt',
  };
}

// --- Institution Owner Billing Operations ---

export async function loadOwnerBillingCloud(params: {
  institutionName?: string;
  institutionCode?: string;
}): Promise<OwnerBillingOverview | null> {
  const user = auth.currentUser;
  if (!user || !user.email) return null;
  const emailLower = user.email.trim().toLowerCase();
  const key = centreDocKeyForEmail(emailLower);

  const [pubCfg, billingSnap, centreSnap, subsSnap, remSnap] = await Promise.all([
    loadPublicPlatformCloud(),
    getDoc(doc(firestore, 'platformConfig', 'billing')).catch(() => null),
    getDoc(doc(firestore, 'platformCentres', key)).catch(() => null),
    getDocs(query(collection(firestore, 'subscriptionSubmissions'), where('ownerEmail', '==', emailLower), limit(100))).catch(() => null),
    getDocs(query(collection(firestore, 'paymentReminders'), where('ownerEmail', '==', emailLower), limit(100))).catch(() => null),
  ]);

  const rawBilling = billingSnap?.exists() ? (billingSnap.data() as Partial<PlatformBillingConfig>) : null;
  const billingConfig = normalizeBillingConfig({
    ...(rawBilling || {}),
    monthlySubscriptionsEnabled:
      rawBilling?.monthlySubscriptionsEnabled ?? pubCfg?.billingToggles.monthlySubscriptionsEnabled ?? true,
    annualSubscriptionsEnabled:
      rawBilling?.annualSubscriptionsEnabled ?? pubCfg?.billingToggles.annualSubscriptionsEnabled ?? true,
  });
  const supportConfig = pubCfg?.supportConfig || DEFAULT_PLATFORM_SUPPORT;
  const plans = pubCfg?.saasPlans || DEFAULT_SAAS_PLANS;

  let centre: PlatformCentreRecord | undefined;
  if (centreSnap?.exists()) {
    centre = { ...(centreSnap.data() as PlatformCentreRecord), id: centreSnap.id };
  } else {
    // Check publicCentres fallback
    const pubCentreSnap = await getDoc(doc(firestore, 'publicCentres', key)).catch(() => null);
    if (pubCentreSnap?.exists()) {
      const pc = pubCentreSnap.data() as PublicCentreRecord;
      const today = getSriLankaTodayIso();
      centre = {
        id: key,
        ownerUid: pc.ownerUid || user.uid,
        institutionCode: pc.institutionCode || params.institutionCode || '',
        name: pc.name || params.institutionName || 'MyClass Institute',
        ownerName: pc.ownerName || user.displayName || emailLower,
        email: emailLower,
        phone: pc.phone || '',
        province: pc.province || 'Western',
        district: pc.district || '',
        planId: pc.planId || 'plan-basic',
        billingCycle: pc.billingCycle || 'monthly',
        status: pc.status || 'pending',
        studentsCount: 0,
        teachersCount: 0,
        branchesCount: 1,
        monthlyFee: plans.find((p) => p.id === pc.planId)?.monthlyPriceValue || plans[0]?.monthlyPriceValue || 0,
        renewalDate: pc.renewalDate || pc.joinedDate || today,
        storageUsedGb: 0,
        smsUsed: 0,
        joinedDate: pc.joinedDate || today,
      };
    }
  }

  const plan = centre ? plans.find((p) => p.id === centre?.planId) : plans[0];
  const expectedAmount = centre
    ? centre.billingCycle === 'annual'
      ? plan?.yearlyPriceValue || centre.monthlyFee * 12
      : centre.monthlyFee || plan?.monthlyPriceValue || 0
    : plan?.monthlyPriceValue || 0;

  const evaluation = evaluateInstitutionBilling({
    status: centre?.status || 'pending',
    renewalDate: centre?.renewalDate || getSriLankaTodayIso(),
    reminderDaysBefore: centre?.reminderPrefs?.daysBefore ?? billingConfig.reminderDaysBefore,
    restrictAfterDays: billingConfig.restrictAfterDays,
    suspendAfterDays: billingConfig.suspendAfterDays,
  });

  const submissions: SubscriptionPaymentSubmission[] = [];
  subsSnap?.forEach((d) => {
    const item = d.data() as SubscriptionPaymentSubmission;
    if (item && item.id) submissions.push(item);
  });
  submissions.sort((a, b) => String(b.submittedAt || '').localeCompare(String(a.submittedAt || '')));

  const reminders: PaymentReminder[] = [];
  remSnap?.forEach((d) => {
    const item = d.data() as PaymentReminder;
    if (item && item.id) reminders.push(item);
  });
  reminders.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

  return {
    found: Boolean(centre),
    centre,
    planName: plan?.name || 'Standard Plan',
    expectedAmount,
    evaluation,
    billingConfig,
    supportConfig,
    submissions,
    reminders,
    pendingSubmissionCount: submissions.filter((s) => s.status === 'pending').length,
  };
}

export async function submitPaymentReceiptCloud(params: {
  institutionName?: string;
  institutionCode?: string;
  amount: number;
  billingMonth: string;
  paymentDate: string;
  method: SubscriptionPaymentSubmission['method'];
  referenceNo: string;
  note?: string;
  receiptDataUrl: string;
  receiptFileName: string;
  receiptMimeType: string;
  receiptSizeBytes: number;
}): Promise<OwnerBillingOverview | null> {
  const user = auth.currentUser;
  if (!user || !user.email) throw new Error('Please sign in to upload a payment receipt.');
  const emailLower = user.email.trim().toLowerCase();
  const key = centreDocKeyForEmail(emailLower);

  // Ensure a platformCentres record exists for this owner if not already registered
  const existingCentreSnap = await getDoc(doc(firestore, 'platformCentres', key)).catch(() => null);
  let centreName = params.institutionName || 'MyClass Institute';
  let centreCode = params.institutionCode || '';
  let planId = 'plan-basic';
  let billingCycle: 'monthly' | 'annual' = 'monthly';
  if (existingCentreSnap?.exists()) {
    const c = existingCentreSnap.data() as PlatformCentreRecord;
    centreName = c.name || centreName;
    centreCode = c.institutionCode || centreCode;
    planId = c.planId || planId;
    billingCycle = c.billingCycle || billingCycle;
  } else if (user.emailVerified) {
    await registerPlatformCentreCloud({
      ownerUid: user.uid,
      email: emailLower,
      name: centreName,
      ownerName: user.displayName || emailLower,
      institutionCode: centreCode || undefined,
      planId,
      billingCycle,
      status: 'pending',
    });
  }

  const pubCfg = await loadPublicPlatformCloud();
  const planName = (pubCfg?.saasPlans || DEFAULT_SAAS_PLANS).find((p) => p.id === planId)?.name || 'Standard Plan';
  const submissionId = `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const nowIso = new Date().toISOString();

  // Save receipt blob first so the submission never references a missing file
  await setDoc(doc(firestore, 'subscriptionReceiptBlobs', submissionId), {
    submissionId,
    centreId: key,
    ownerUid: user.uid,
    ownerEmail: emailLower,
    fileName: params.receiptFileName,
    mimeType: params.receiptMimeType,
    sizeBytes: params.receiptSizeBytes,
    dataUrl: params.receiptDataUrl,
    uploadedAt: nowIso,
  });

  const submission: SubscriptionPaymentSubmission & { ownerUid: string } = {
    id: submissionId,
    centreId: key,
    ownerUid: user.uid,
    institutionCode: centreCode,
    institutionName: centreName,
    ownerEmail: emailLower,
    planId,
    planName,
    billingCycle,
    billingMonth: params.billingMonth,
    amount: params.amount,
    paymentDate: params.paymentDate,
    method: params.method,
    referenceNo: params.referenceNo.trim(),
    note: params.note?.trim() || undefined,
    receiptFileName: params.receiptFileName,
    receiptMimeType: params.receiptMimeType,
    receiptSizeBytes: params.receiptSizeBytes,
    hasReceipt: true,
    status: 'pending',
    submittedAt: nowIso,
  };

  await setDoc(doc(firestore, 'subscriptionSubmissions', submissionId), stripUndefined(submission));
  return loadOwnerBillingCloud({ institutionName: centreName, institutionCode: centreCode });
}

export async function saveOwnerReminderPrefsCloud(params: {
  enabled: boolean;
  daysBefore: number;
  institutionName?: string;
  institutionCode?: string;
}): Promise<OwnerBillingOverview | null> {
  const user = auth.currentUser;
  if (!user || !user.email) throw new Error('Sign in required.');
  const emailLower = user.email.trim().toLowerCase();
  const key = centreDocKeyForEmail(emailLower);
  const days = Math.max(1, Math.min(30, Math.round(params.daysBefore || 7)));

  await updateDoc(doc(firestore, 'platformCentres', key), {
    reminderPrefs: { enabled: params.enabled, daysBefore: days },
    updatedAt: serverTimestamp(),
  });
  return loadOwnerBillingCloud({ institutionName: params.institutionName, institutionCode: params.institutionCode });
}

export async function addOwnerReminderCloud(params: {
  title: string;
  dueDate: string;
  message?: string;
  institutionName?: string;
  institutionCode?: string;
}): Promise<OwnerBillingOverview | null> {
  const user = auth.currentUser;
  if (!user || !user.email) throw new Error('Sign in required.');
  const emailLower = user.email.trim().toLowerCase();
  const key = centreDocKeyForEmail(emailLower);
  const id = `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  await setDoc(
    doc(firestore, 'paymentReminders', id),
    stripUndefined({
      id,
      centreId: key,
      ownerUid: user.uid,
      ownerEmail: emailLower,
      title: params.title.trim(),
      message: (params.message || '').trim(),
      dueDate: params.dueDate,
      createdBy: 'owner',
      createdAt: new Date().toISOString(),
    }),
  );
  return loadOwnerBillingCloud({ institutionName: params.institutionName, institutionCode: params.institutionCode });
}

export async function acknowledgeOwnerReminderCloud(params: {
  reminderId: string;
  institutionName?: string;
  institutionCode?: string;
}): Promise<OwnerBillingOverview | null> {
  await updateDoc(doc(firestore, 'paymentReminders', toFirestoreDocId(params.reminderId)), {
    acknowledgedAt: new Date().toISOString(),
  });
  return loadOwnerBillingCloud({ institutionName: params.institutionName, institutionCode: params.institutionCode });
}
