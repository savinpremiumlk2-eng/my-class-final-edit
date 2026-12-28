import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import dotenv from 'dotenv';
import { firebaseConfig } from './src/lib/firebaseConfig.ts';
import { enforceSlicePrimaryKeys } from './src/utils/primaryKeys.ts';
import {
  BILLING_RESTRICT_AFTER_DAYS,
  BILLING_SUSPEND_AFTER_DAYS,
  DEFAULT_REMINDER_DAYS_BEFORE,
  computeNextRenewalDate,
  evaluateInstitutionBilling,
  getBillingMonthFromDate,
  getSriLankaTodayIso,
  isValidIsoDate,
} from './src/utils/billing.ts';
import {
  getPaymentReceiptFromFirestore,
  getServerFirestoreStatus,
  loadAllServerStateFromFirestore,
  persistOwnerVaultToFirestore,
  persistPlatformStoreToFirestore,
  persistSessionMapToFirestore,
  persistStaffAccountsToFirestore,
  persistStaffSecurityLogToFirestore,
  persistWorkspaceToFirestore,
  pingServerFirestore,
  savePaymentReceiptToFirestore,
} from './src/server/firestoreStore.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = process.cwd();

function loadSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 32) {
    return process.env.SESSION_SECRET.trim();
  }
  return crypto.randomBytes(32).toString('hex');
}

const SESSION_SECRET = loadSessionSecret();

interface OwnerVaultRecord {
  username: string;
  passwordSalt: string;
  passwordHash: string;
  phoneCipher: string;
  phoneIv: string;
  phoneTag: string;
  claimedAt: string;
}

interface StoredPlan {
  id: string;
  name: string;
  audience: string;
  monthlyPriceLabel: string;
  yearlyPriceLabel: string;
  monthlyPriceValue: number;
  yearlyPriceValue: number;
  monthlyEnabled: boolean;
  annualEnabled: boolean;
  active: boolean;
  trialDays: number;
  studentLimit: number;
  teacherLimit: number;
  branchLimit: number;
  storageGb: number;
  smsAllowance: number;
  highlighted?: boolean;
  features: string[];
}

interface StoredCentre {
  id: string;
  institutionCode?: string;
  name: string;
  ownerName: string;
  email: string;
  phone: string;
  province: string;
  district: string;
  planId: string;
  billingCycle?: 'monthly' | 'annual';
  status: 'active' | 'trial' | 'pending' | 'hold' | 'suspended';
  studentsCount: number;
  teachersCount: number;
  branchesCount: number;
  monthlyFee: number;
  renewalDate: string;
  storageUsedGb: number;
  smsUsed: number;
  joinedDate: string;
  reminderPrefs?: {
    enabled: boolean;
    daysBefore: number;
    emailNote?: string;
  };
}

interface StoredSupportConfig {
  phone: string;
  whatsapp: string;
  email: string;
  note: string;
}

interface StoredOwnerPreferences {
  preferredTheme: string;
  preferredLanguage: 'en' | 'si' | 'ta';
}

interface StoredAnnouncement {
  id: string;
  title: string;
  body: string;
  audience: string;
  date: string;
}

interface StoredAuditLog {
  id: string;
  actor: string;
  role: string;
  action: string;
  target: string;
  timestamp: string;
}

interface StoredSubscriptionSubmission {
  id: string;
  centreId: string;
  institutionCode: string;
  institutionName: string;
  ownerEmail: string;
  planId: string;
  planName: string;
  billingCycle: 'monthly' | 'annual';
  billingMonth: string;
  amount: number;
  paymentDate: string;
  method: 'Bank Transfer' | 'Cash Deposit' | 'Online Transfer' | 'Other';
  referenceNo: string;
  note?: string;
  receiptFileName: string;
  receiptMimeType: string;
  receiptSizeBytes: number;
  hasReceipt: boolean;
  status: 'pending' | 'approved' | 'rejected';
  submittedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  rejectionReason?: string;
  approvedRenewalDate?: string;
}

interface StoredPaymentReminder {
  id: string;
  centreId: string;
  title: string;
  message: string;
  dueDate: string;
  createdBy: 'platform' | 'owner';
  createdAt: string;
  acknowledgedAt?: string;
}

interface PlatformStore {
  billingConfig: {
    monthlySubscriptionsEnabled: boolean;
    annualSubscriptionsEnabled: boolean;
    bankName?: string;
    bankBranch?: string;
    accountName?: string;
    accountNumber?: string;
    paymentInstructions?: string;
    reminderDaysBefore?: number;
    restrictAfterDays?: number;
    suspendAfterDays?: number;
  };
  supportConfig: StoredSupportConfig;
  ownerPreferences: StoredOwnerPreferences;
  centres: StoredCentre[];
  saasPlans: StoredPlan[];
  platformAnnouncements: StoredAnnouncement[];
  auditLogs: StoredAuditLog[];
  subscriptionSubmissions: StoredSubscriptionSubmission[];
  paymentReminders: StoredPaymentReminder[];
}

interface StoredStaffDevice {
  deviceId: string;
  label: string;
  status: 'approved' | 'pending' | 'blocked';
  requestCode?: string;
  firstSeenAt: string;
  lastSeenAt: string;
  lastIp?: string;
}

interface StoredStaffSecurityLog {
  id: string;
  institutionKey: string;
  accountId?: string;
  username: string;
  role: string;
  event: string;
  detail: string;
  deviceLabel?: string;
  ip?: string;
  timestamp: string;
}

interface StoredStaffAccount {
  id: string;
  institutionKey: string;
  username: string;
  displayName: string;
  role: 'manager' | 'teacher' | 'card_marker';
  passwordSalt: string;
  passwordHash: string;
  teacherId?: string;
  assignedClassIds: string[];
  branchId?: string;
  phone?: string;
  status: 'active' | 'disabled';
  preferredTheme: string;
  preferredLanguage: 'en' | 'si' | 'ta';
  deviceLockEnabled?: boolean;
  approvedDevices?: StoredStaffDevice[];
  allowedStartTime?: string;
  allowedEndTime?: string;
  failedAttempts?: number;
  lockedUntil?: string | null;
  lastLoginAt?: string | null;
  lastLoginDevice?: string | null;
  createdAt: string;
}

interface StaffSessionEntry {
  accountId: string;
  institutionKey: string;
  role: 'manager' | 'teacher' | 'card_marker';
  deviceId?: string;
  expiresAt: number;
}

interface TenantWorkspace {
  institutionKey: string;
  settings: Record<string, unknown>;
  branches: Array<Record<string, unknown>>;
  teachers: Array<Record<string, unknown>>;
  classes: Array<Record<string, unknown>>;
  students: Array<Record<string, unknown>>;
  attendance: Array<Record<string, unknown>>;
  payments: Array<Record<string, unknown>>;
  invoices: Array<Record<string, unknown>>;
  cashHandovers: Array<Record<string, unknown>>;
  updatedAt: string;
}

interface Step1Entry {
  username: string;
  expiresAt: number;
}

interface OtpSessionEntry {
  sessionInfo: string;
  expectedPhone: string;
  username: string;
  expiresAt: number;
  fallbackCode?: string;
}

interface OwnerSessionEntry {
  username: string;
  expiresAt: number;
  credentialVersion?: number;
}

const OWNER_SESSIONS_FILE = 'system_owner_sessions' as const;
const STAFF_SESSIONS_FILE = 'system_staff_sessions' as const;

let ownerSessionKeysSnapshot = new Set<string>();
let staffSessionKeysSnapshot = new Set<string>();

function saveSessionMap<T extends { expiresAt: number }>(
  collectionName: 'system_owner_sessions' | 'system_staff_sessions',
  map: Map<string, T>,
): void {
  const prev =
    collectionName === 'system_owner_sessions' ? ownerSessionKeysSnapshot : staffSessionKeysSnapshot;
  persistSessionMapToFirestore(
    collectionName,
    prev,
    map as unknown as Map<string, { expiresAt: number } & Record<string, unknown>>,
  );
  const nextKeys = new Set<string>();
  const now = Date.now();
  for (const [k, v] of map.entries()) {
    if (v && typeof v.expiresAt === 'number' && v.expiresAt > now) nextKeys.add(k);
  }
  if (collectionName === 'system_owner_sessions') {
    ownerSessionKeysSnapshot = nextKeys;
  } else {
    staffSessionKeysSnapshot = nextKeys;
  }
}

const pendingStep1Tokens = new Map<string, Step1Entry>();
const pendingOtpSessions = new Map<string, OtpSessionEntry>();
const activeOwnerSessions = new Map<string, OwnerSessionEntry>();
const activeStaffSessions = new Map<string, StaffSessionEntry>();
const rateLimitBuckets = new Map<string, number[]>();

// Firebase-backed in-memory mirrors (zero local disk files)
let ownerVaultCache: OwnerVaultRecord | null = null;
let platformStoreCache: PlatformStore | null = null;
let staffAccountsCache: StoredStaffAccount[] = [];
let staffAccountIdsSnapshot = new Set<string>();
let staffSecurityLogsCache: StoredStaffSecurityLog[] = [];
let workspacesCache: Record<string, TenantWorkspace> = {};

const EPHEMERAL_VAULT_KEY: Buffer =
  process.env.VAULT_CIPHER_KEY && /^[0-9a-f]{64}$/i.test(process.env.VAULT_CIPHER_KEY.trim())
    ? Buffer.from(process.env.VAULT_CIPHER_KEY.trim(), 'hex')
    : crypto.randomBytes(32);

function getVaultCipherKey(): Buffer {
  return EPHEMERAL_VAULT_KEY;
}

function encryptSecret(plaintext: string): { cipher: string; iv: string; tag: string } {
  const key = getVaultCipherKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    cipher: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
  };
}

function decryptSecret(cipherText: string, ivB64: string, tagB64: string): string {
  const key = getVaultCipherKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const plain = Buffer.concat([decipher.update(Buffer.from(cipherText, 'base64')), decipher.final()]);
  return plain.toString('utf8');
}

export function normalizeOwnerPhone(input: string): string | null {
  const cleaned = input.replace(/[\s\-()]/g, '');
  let e164 = '';
  if (/^07\d{8}$/.test(cleaned)) {
    e164 = `+94${cleaned.slice(1)}`;
  } else if (/^7\d{8}$/.test(cleaned)) {
    e164 = `+94${cleaned}`;
  } else if (/^947\d{8}$/.test(cleaned)) {
    e164 = `+${cleaned}`;
  } else if (/^\+[1-9]\d{7,14}$/.test(cleaned)) {
    e164 = cleaned;
  } else {
    return null;
  }
  return /^\+[1-9]\d{7,14}$/.test(e164) ? e164 : null;
}

function readVault(): OwnerVaultRecord | null {
  if (
    ownerVaultCache?.username &&
    ownerVaultCache?.passwordHash &&
    ownerVaultCache?.passwordSalt &&
    ownerVaultCache?.phoneCipher
  ) {
    return ownerVaultCache;
  }
  return null;
}

const OWNER_CREDENTIAL_VERSION = 2;
const DEFAULT_OWNER_USERNAME = 'savin@owner.com';
const DEFAULT_OWNER_EMAIL = 'savin@owner.com';
const DEFAULT_OWNER_PHONE = '0718882359';
const DEFAULT_OWNER_PASSWORD_SALT = '87dd7b510a4ccb5a2f44b4222809da5f';
const DEFAULT_OWNER_PASSWORD_HASH =
  'ee2ee8e3edf1ee938e8f89bff81d7eadf8e4a2812fcc0e87d9a0942af5ed1df3d9bab4a1d6359a67c3d33b11f4fe837ce895001f6467ed6391010d4486e1f002';

function getEnvOwnerConfig(): { username: string; password: string; phoneE164: string } {
  const username = (process.env.PLATFORM_OWNER_USERNAME || DEFAULT_OWNER_USERNAME).trim();
  const password = process.env.PLATFORM_OWNER_PASSWORD || '';
  const phoneRaw = (process.env.PLATFORM_OWNER_PHONE || DEFAULT_OWNER_PHONE).trim();
  const phoneE164 = normalizeOwnerPhone(phoneRaw) || '+94718882359';
  return { username, password, phoneE164 };
}

function isOwnerConfigured(): { configured: boolean; envManaged: boolean } {
  return { configured: true, envManaged: true };
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function verifyDefaultOwnerPassword(password: string): boolean {
  try {
    const candidate = crypto.scryptSync(password, DEFAULT_OWNER_PASSWORD_SALT, 64);
    const stored = Buffer.from(DEFAULT_OWNER_PASSWORD_HASH, 'hex');
    return candidate.length === stored.length && crypto.timingSafeEqual(candidate, stored);
  } catch {
    return false;
  }
}

function verifyOwnerCredentials(username: string, password: string): { ok: boolean; phoneE164?: string; resolvedUsername?: string } {
  const envCfg = getEnvOwnerConfig();
  const cleanInputUser = username.trim().toLowerCase();
  const configuredUser = envCfg.username.toLowerCase();

  // Only accept the single configured platform owner login (all legacy aliases revoked)
  const userOk = timingSafeStringEqual(cleanInputUser, configuredUser);
  if (!userOk) {
    return { ok: false };
  }

  // Env var PLATFORM_OWNER_PASSWORD always overrides the built-in scrypt hash
  const passOk = envCfg.password
    ? timingSafeStringEqual(password, envCfg.password)
    : verifyDefaultOwnerPassword(password);

  if (passOk) {
    return { ok: true, phoneE164: envCfg.phoneE164, resolvedUsername: envCfg.username };
  }

  return { ok: false };
}

function getHiddenOwnerPhone(): string | null {
  const envCfg = getEnvOwnerConfig();
  if (envCfg) return envCfg.phoneE164;
  const vault = readVault();
  if (!vault) return null;
  try {
    return decryptSecret(vault.phoneCipher, vault.phoneIv, vault.phoneTag);
  } catch {
    return null;
  }
}

function signToken(payload: string): string {
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySignedToken(token: string): string | null {
  const dot = token.lastIndexOf('.');
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  if (!timingSafeStringEqual(sig, expected)) return null;
  return payload;
}

function getDefaultSaasPlans(): StoredPlan[] {
  return [
    {
      id: 'plan-basic',
      name: 'Basic',
      audience: 'Solo tutors & small tuition classes',
      monthlyPriceLabel: `${formatLkrServer(2500)} / mo`,
      yearlyPriceLabel: `${formatLkrServer(25000)} / yr`,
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
      monthlyPriceLabel: `${formatLkrServer(5900)} / mo`,
      yearlyPriceLabel: `${formatLkrServer(59000)} / yr`,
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
      monthlyPriceLabel: `${formatLkrServer(12500)} / mo`,
      yearlyPriceLabel: `${formatLkrServer(125000)} / yr`,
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
}

function getDefaultSupportConfig(): StoredSupportConfig {
  return {
    phone: process.env.PLATFORM_OWNER_PHONE || '+94 71 888 2359',
    whatsapp: process.env.PLATFORM_OWNER_PHONE || '+94 71 888 2359',
    email: DEFAULT_OWNER_EMAIL,
    note: 'Contact the MyClass Platform Owner with your Institute Name and Reference Code to complete payment and activate your account.',
  };
}

function getDefaultPlatformStore(): PlatformStore {
  return {
    billingConfig: {
      monthlySubscriptionsEnabled: true,
      annualSubscriptionsEnabled: true,
      bankName: '',
      bankBranch: '',
      accountName: 'MyClass Education Systems',
      accountNumber: '',
      paymentInstructions: 'Transfer your monthly plan fee and upload a clear photo or PDF of the bank slip with your Institute Reference Code.',
      reminderDaysBefore: DEFAULT_REMINDER_DAYS_BEFORE,
      restrictAfterDays: BILLING_RESTRICT_AFTER_DAYS,
      suspendAfterDays: BILLING_SUSPEND_AFTER_DAYS,
    },
    supportConfig: getDefaultSupportConfig(),
    ownerPreferences: {
      preferredTheme: 'auto',
      preferredLanguage: 'en',
    },
    centres: [],
    saasPlans: getDefaultSaasPlans(),
    platformAnnouncements: [],
    auditLogs: [],
    subscriptionSubmissions: [],
    paymentReminders: [],
  };
}

function normalizePlatformStore(parsed: Partial<PlatformStore> | null): PlatformStore {
  const defaults = getDefaultPlatformStore();
  if (!parsed) return defaults;
  const plans =
    Array.isArray(parsed.saasPlans) && parsed.saasPlans.length > 0
      ? enforceSlicePrimaryKeys('saasPlans', parsed.saasPlans)
      : getDefaultSaasPlans();
  const restrictDays =
    typeof parsed.billingConfig?.restrictAfterDays === 'number' && Number.isFinite(parsed.billingConfig.restrictAfterDays)
      ? Math.max(1, Math.min(60, Math.round(parsed.billingConfig.restrictAfterDays)))
      : BILLING_RESTRICT_AFTER_DAYS;
  const suspendDays =
    typeof parsed.billingConfig?.suspendAfterDays === 'number' && Number.isFinite(parsed.billingConfig.suspendAfterDays)
      ? Math.max(restrictDays + 1, Math.min(120, Math.round(parsed.billingConfig.suspendAfterDays)))
      : Math.max(restrictDays + 1, BILLING_SUSPEND_AFTER_DAYS);
  const reminderDays =
    typeof parsed.billingConfig?.reminderDaysBefore === 'number' && Number.isFinite(parsed.billingConfig.reminderDaysBefore)
      ? Math.max(1, Math.min(30, Math.round(parsed.billingConfig.reminderDaysBefore)))
      : DEFAULT_REMINDER_DAYS_BEFORE;
  return {
    billingConfig: {
      monthlySubscriptionsEnabled: parsed.billingConfig?.monthlySubscriptionsEnabled ?? true,
      annualSubscriptionsEnabled: parsed.billingConfig?.annualSubscriptionsEnabled ?? true,
      bankName: typeof parsed.billingConfig?.bankName === 'string' ? parsed.billingConfig.bankName : defaults.billingConfig.bankName,
      bankBranch: typeof parsed.billingConfig?.bankBranch === 'string' ? parsed.billingConfig.bankBranch : defaults.billingConfig.bankBranch,
      accountName: typeof parsed.billingConfig?.accountName === 'string' ? parsed.billingConfig.accountName : defaults.billingConfig.accountName,
      accountNumber: typeof parsed.billingConfig?.accountNumber === 'string' ? parsed.billingConfig.accountNumber : defaults.billingConfig.accountNumber,
      paymentInstructions:
        typeof parsed.billingConfig?.paymentInstructions === 'string'
          ? parsed.billingConfig.paymentInstructions
          : defaults.billingConfig.paymentInstructions,
      reminderDaysBefore: reminderDays,
      restrictAfterDays: restrictDays,
      suspendAfterDays: suspendDays,
    },
    supportConfig: {
      phone: parsed.supportConfig?.phone ?? defaults.supportConfig.phone,
      whatsapp: parsed.supportConfig?.whatsapp ?? defaults.supportConfig.whatsapp,
      email: parsed.supportConfig?.email ?? defaults.supportConfig.email,
      note: parsed.supportConfig?.note ?? defaults.supportConfig.note,
    },
    ownerPreferences: {
      preferredTheme: parsed.ownerPreferences?.preferredTheme || 'auto',
      preferredLanguage:
        parsed.ownerPreferences?.preferredLanguage === 'si' || parsed.ownerPreferences?.preferredLanguage === 'ta'
          ? parsed.ownerPreferences.preferredLanguage
          : 'en',
    },
    centres: enforceSlicePrimaryKeys('centres', Array.isArray(parsed.centres) ? parsed.centres : []),
    saasPlans: plans,
    platformAnnouncements: enforceSlicePrimaryKeys(
      'platformAnnouncements',
      Array.isArray(parsed.platformAnnouncements) ? parsed.platformAnnouncements : [],
    ),
    auditLogs: enforceSlicePrimaryKeys('auditLogs', Array.isArray(parsed.auditLogs) ? parsed.auditLogs : []),
    subscriptionSubmissions: Array.isArray(parsed.subscriptionSubmissions)
      ? parsed.subscriptionSubmissions.filter((s) => s && typeof s.id === 'string').slice(0, 1000)
      : [],
    paymentReminders: Array.isArray(parsed.paymentReminders)
      ? parsed.paymentReminders.filter((r) => r && typeof r.id === 'string').slice(0, 500)
      : [],
  };
}

function readPlatformStore(): PlatformStore {
  if (!platformStoreCache) {
    platformStoreCache = getDefaultPlatformStore();
  }
  return platformStoreCache;
}

function writePlatformStore(store: PlatformStore): void {
  const normalized = normalizePlatformStore(store);
  platformStoreCache = normalized;
  persistPlatformStoreToFirestore(normalized as unknown as Record<string, unknown>);
}

function generateInstitutionCode(name: string): string {
  const prefix = name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4) || 'INST';
  const rand = crypto.randomInt(1000, 9999);
  return `${prefix}-${rand}`;
}

function normalizeInstitutionKey(input: string): string {
  return input.trim().toLowerCase();
}

function hashStaffPassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyStaffPassword(password: string, salt: string, expectedHash: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const stored = Buffer.from(expectedHash, 'hex');
    return derived.length === stored.length && crypto.timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

function readStaffAccounts(): StoredStaffAccount[] {
  return staffAccountsCache;
}

function writeStaffAccounts(accounts: StoredStaffAccount[]): void {
  const deduped = enforceSlicePrimaryKeys('staffAccounts', accounts);
  staffAccountsCache = deduped;
  persistStaffAccountsToFirestore(
    staffAccountIdsSnapshot,
    deduped as unknown as Array<{ id: string; institutionKey: string; username: string } & Record<string, unknown>>,
  );
  staffAccountIdsSnapshot = new Set(deduped.map((a) => a.id));
}

function sanitizeStaffAccount(acc: StoredStaffAccount) {
  return {
    id: acc.id,
    institutionKey: acc.institutionKey,
    username: acc.username,
    displayName: acc.displayName,
    role: acc.role,
    teacherId: acc.teacherId,
    assignedClassIds: acc.assignedClassIds,
    branchId: acc.branchId,
    phone: acc.phone,
    status: acc.status,
    preferredTheme: acc.preferredTheme,
    preferredLanguage: acc.preferredLanguage,
    deviceLockEnabled: acc.deviceLockEnabled !== false,
    approvedDevices: Array.isArray(acc.approvedDevices) ? acc.approvedDevices : [],
    allowedStartTime: acc.allowedStartTime || '',
    allowedEndTime: acc.allowedEndTime || '',
    failedAttempts: acc.failedAttempts || 0,
    lockedUntil: acc.lockedUntil || null,
    lastLoginAt: acc.lastLoginAt || null,
    lastLoginDevice: acc.lastLoginDevice || null,
    createdAt: acc.createdAt,
  };
}

function readStaffSecurityLogs(): StoredStaffSecurityLog[] {
  return staffSecurityLogsCache;
}

function appendStaffSecurityLog(entry: Omit<StoredStaffSecurityLog, 'id' | 'timestamp'>): void {
  const full: StoredStaffSecurityLog = {
    ...entry,
    id: `slog-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    timestamp: new Date().toISOString(),
  };
  const institutionLogs = [full, ...staffSecurityLogsCache.filter((l) => l.institutionKey === entry.institutionKey)].slice(0, 300);
  const otherLogs = staffSecurityLogsCache.filter((l) => l.institutionKey !== entry.institutionKey).slice(0, 1200);
  staffSecurityLogsCache = [...institutionLogs, ...otherLogs];
  persistStaffSecurityLogToFirestore(full as unknown as { id: string } & Record<string, unknown>);
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

function isWithinShiftWindow(startHHMM?: string, endHHMM?: string): boolean {
  const start = (startHHMM || '').trim();
  const end = (endHHMM || '').trim();
  if (!start || !end) return true;
  if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) return true;
  // Convert UTC now to Sri Lanka local time (UTC+05:30)
  const lkNow = new Date(Date.now() + 330 * 60 * 1000);
  const hh = String(lkNow.getUTCHours()).padStart(2, '0');
  const mm = String(lkNow.getUTCMinutes()).padStart(2, '0');
  const cur = `${hh}:${mm}`;
  if (start <= end) {
    return cur >= start && cur <= end;
  }
  return cur >= start || cur <= end;
}

const verifiedFirebaseTokenCache = new Map<string, { email: string; uid: string; expiresAt: number }>();

async function verifyFirebaseIdTokenServer(idToken: string): Promise<{ email: string; uid: string } | null> {
  const clean = idToken.trim();
  if (!clean || clean.length < 20) return null;
  const cacheKey = crypto.createHash('sha256').update(clean).digest('hex');
  const cached = verifiedFirebaseTokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { email: cached.email, uid: cached.uid };
  }
  const apiKey = getFirebaseApiKey();
  if (!apiKey) return null;
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: clean }),
      },
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as { users?: Array<{ email?: string; localId?: string }> };
    const u = data.users?.[0];
    if (!u?.email || !u?.localId) return null;
    const entry = {
      email: u.email.trim().toLowerCase(),
      uid: u.localId,
      expiresAt: Date.now() + 2 * 60 * 1000,
    };
    verifiedFirebaseTokenCache.set(cacheKey, entry);
    return { email: entry.email, uid: entry.uid };
  } catch {
    return null;
  }
}

async function verifyInstitutionOwnerAccess(
  req: Request,
  institutionKey: string,
): Promise<{ ok: true; email: string } | { ok: false; status: number; error: string }> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Institution owner authentication required.' };
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const verified = await verifyFirebaseIdTokenServer(token);
  if (!verified) {
    return { ok: false, status: 401, error: 'Invalid or expired owner session.' };
  }
  const normKey = normalizeInstitutionKey(institutionKey);
  if (verified.email === normKey) {
    return { ok: true, email: verified.email };
  }
  const store = readPlatformStore();
  const centre = findCentreByKey(store, normKey);
  if (centre && centre.email.trim().toLowerCase() === verified.email) {
    return { ok: true, email: verified.email };
  }
  return { ok: false, status: 403, error: 'You do not have owner access to this institution.' };
}

function collectInstitutionAliases(normKey: string, verifiedEmail?: string): Set<string> {
  const aliases = new Set<string>();
  const add = (val?: string) => {
    const n = val ? normalizeInstitutionKey(val) : '';
    if (n) aliases.add(n);
  };
  add(normKey);
  add(verifiedEmail);
  const store = readPlatformStore();
  const byKey = findCentreByKey(store, normKey);
  const byEmail = verifiedEmail ? findCentreByKey(store, verifiedEmail) : undefined;
  for (const c of [byKey, byEmail]) {
    if (!c) continue;
    add(c.email);
    add(c.id);
    add(c.institutionCode);
  }
  return aliases;
}

function readWorkspaces(): Record<string, TenantWorkspace> {
  return workspacesCache;
}

function writeWorkspaces(all: Record<string, TenantWorkspace>): void {
  workspacesCache = all;
  for (const [key, ws] of Object.entries(all)) {
    if (!ws) continue;
    ws.branches = enforceSlicePrimaryKeys('branches', Array.isArray(ws.branches) ? ws.branches : []);
    ws.teachers = enforceSlicePrimaryKeys('teachers', Array.isArray(ws.teachers) ? ws.teachers : []);
    ws.classes = enforceSlicePrimaryKeys('classes', Array.isArray(ws.classes) ? ws.classes : []);
    ws.students = enforceSlicePrimaryKeys('students', Array.isArray(ws.students) ? ws.students : []);
    ws.attendance = enforceSlicePrimaryKeys('attendance', Array.isArray(ws.attendance) ? ws.attendance : []);
    ws.payments = enforceSlicePrimaryKeys('payments', Array.isArray(ws.payments) ? ws.payments : []);
    ws.invoices = enforceSlicePrimaryKeys('invoices', Array.isArray(ws.invoices) ? ws.invoices : []);
    ws.cashHandovers = enforceSlicePrimaryKeys('cashHandovers', Array.isArray(ws.cashHandovers) ? ws.cashHandovers : []);
    persistWorkspaceToFirestore(key, ws as unknown as Record<string, unknown>);
  }
}

async function hydrateServerStateFromFirestore(): Promise<boolean> {
  const result = await loadAllServerStateFromFirestore<
    PlatformStore,
    StoredStaffAccount,
    StoredStaffSecurityLog,
    TenantWorkspace,
    OwnerSessionEntry,
    StaffSessionEntry,
    OwnerVaultRecord
  >();
  if (!result.ok || !result.data) return false;
  const d = result.data;
  platformStoreCache = normalizePlatformStore(d.platformStore);
  staffAccountsCache = enforceSlicePrimaryKeys('staffAccounts', d.staffAccounts);
  staffAccountIdsSnapshot = new Set(staffAccountsCache.map((a) => a.id));
  staffSecurityLogsCache = d.staffSecurityLogs;
  workspacesCache = d.workspaces;
  const envCfg = getEnvOwnerConfig();
  const expectedOwnerUser = envCfg.username.toLowerCase();
  ownerVaultCache =
    d.ownerVault && d.ownerVault.username?.trim().toLowerCase() === expectedOwnerUser ? d.ownerVault : null;

  activeOwnerSessions.clear();
  let revokedAnyOwnerSession = false;
  const loadedOwnerKeys = new Set<string>();
  for (const [k, v] of Object.entries(d.ownerSessions)) {
    loadedOwnerKeys.add(k);
    if (
      v &&
      v.credentialVersion === OWNER_CREDENTIAL_VERSION &&
      typeof v.username === 'string' &&
      v.username.trim().toLowerCase() === expectedOwnerUser
    ) {
      activeOwnerSessions.set(k, v);
    } else {
      revokedAnyOwnerSession = true;
    }
  }
  ownerSessionKeysSnapshot = loadedOwnerKeys;
  if (revokedAnyOwnerSession) {
    saveSessionMap(OWNER_SESSIONS_FILE, activeOwnerSessions);
  }

  activeStaffSessions.clear();
  for (const [k, v] of Object.entries(d.staffSessions)) activeStaffSessions.set(k, v);
  staffSessionKeysSnapshot = new Set(activeStaffSessions.keys());
  return true;
}

function getOrCreateWorkspace(all: Record<string, TenantWorkspace>, key: string): TenantWorkspace {
  const norm = normalizeInstitutionKey(key);
  if (!all[norm]) {
    all[norm] = {
      institutionKey: norm,
      settings: {},
      branches: [],
      teachers: [],
      classes: [],
      students: [],
      attendance: [],
      payments: [],
      invoices: [],
      cashHandovers: [],
      updatedAt: new Date().toISOString(),
    };
  } else {
    const existing = all[norm];
    if (!existing.settings || typeof existing.settings !== 'object') existing.settings = {};
    if (!Array.isArray(existing.branches)) existing.branches = [];
    if (!Array.isArray(existing.teachers)) existing.teachers = [];
    if (!Array.isArray(existing.classes)) existing.classes = [];
    if (!Array.isArray(existing.students)) existing.students = [];
    if (!Array.isArray(existing.attendance)) existing.attendance = [];
    if (!Array.isArray(existing.payments)) existing.payments = [];
    if (!Array.isArray(existing.invoices)) existing.invoices = [];
    if (!Array.isArray(existing.cashHandovers)) existing.cashHandovers = [];
  }
  return all[norm];
}

function findCentreByKey(store: PlatformStore, keyOrEmail: string): StoredCentre | undefined {
  const norm = normalizeInstitutionKey(keyOrEmail);
  if (!norm) return undefined;
  return store.centres.find(
    (c) =>
      c.id.toLowerCase() === norm ||
      c.email.toLowerCase() === norm ||
      (c.institutionCode && c.institutionCode.toLowerCase() === norm),
  );
}

function buildScopedWorkspaceForStaff(account: StoredStaffAccount, ws: TenantWorkspace) {
  if (account.role === 'teacher') {
    const allowedIds = new Set(account.assignedClassIds || []);
    const classes = ws.classes.filter((c) => allowedIds.has(String(c.id)));
    const students = ws.students.filter((s) =>
      Array.isArray(s.enrolledClassIds) && s.enrolledClassIds.some((cid) => allowedIds.has(String(cid))),
    );
    const attendance = ws.attendance.filter((a) => allowedIds.has(String(a.classId)));
    const payments = ws.payments.filter((p) => allowedIds.has(String(p.classId)));
    const invoices = ws.invoices.filter((inv) => allowedIds.has(String(inv.classId)));
    const teachers = account.teacherId
      ? ws.teachers.filter((t) => String(t.id) === account.teacherId)
      : ws.teachers.slice(0, 1);
    return {
      settings: ws.settings,
      branches: ws.branches,
      teachers,
      classes,
      students,
      attendance,
      payments,
      invoices,
      cashHandovers: [],
    };
  }
  return {
    settings: ws.settings,
    branches: ws.branches,
    teachers: ws.teachers,
    classes: ws.classes,
    students: ws.students,
    attendance: ws.attendance,
    payments: ws.payments,
    invoices: ws.invoices,
    cashHandovers: ws.cashHandovers.filter((h) => String(h.markerAccountId) === account.id),
  };
}

interface AuthenticatedStaffRequest extends Request {
  staffSession?: StaffSessionEntry;
  staffAccount?: StoredStaffAccount;
}

function requireStaffSession(req: AuthenticatedStaffRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Staff authentication required.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifySignedToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid staff session token.' });
    return;
  }
  const session = activeStaffSessions.get(payload);
  if (!session || session.expiresAt < Date.now()) {
    activeStaffSessions.delete(payload);
    res.status(401).json({ error: 'Staff session expired. Please sign in again.' });
    return;
  }
  const accounts = readStaffAccounts();
  const account = accounts.find((a) => a.id === session.accountId);
  if (!account || account.status !== 'active') {
    activeStaffSessions.delete(payload);
    saveSessionMap(STAFF_SESSIONS_FILE, activeStaffSessions);
    res.status(403).json({ error: 'This staff account is disabled or was removed.' });
    return;
  }
  if (account.deviceLockEnabled !== false && session.deviceId) {
    const dev = (account.approvedDevices || []).find((d) => d.deviceId === session.deviceId);
    if (!dev || dev.status !== 'approved') {
      activeStaffSessions.delete(payload);
      saveSessionMap(STAFF_SESSIONS_FILE, activeStaffSessions);
      res.status(403).json({ error: 'This device was revoked by the institution owner.' });
      return;
    }
  }
  const store = readPlatformStore();
  const centre = findCentreByKey(store, account.institutionKey);
  if (centre && centre.status !== 'active') {
    res.status(403).json({
      hold: true,
      error: 'Institution account is on hold pending Platform Owner activation.',
      institution: {
        id: centre.id,
        institutionCode: centre.institutionCode,
        name: centre.name,
        status: centre.status,
      },
      supportConfig: store.supportConfig,
    });
    return;
  }
  req.staffSession = session;
  req.staffAccount = account;
  next();
}

function appendAudit(store: PlatformStore, actor: string, action: string, target: string): void {
  store.auditLogs = [
    {
      id: `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      actor,
      role: 'Platform Owner',
      action,
      target,
      timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
    },
    ...store.auditLogs.slice(0, 199),
  ];
}

function checkRateLimit(req: Request, keyPrefix: string, maxRequests = 12, windowMs = 10 * 60 * 1000): boolean {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const key = `${keyPrefix}:${ip}`;
  const now = Date.now();
  const entries = (rateLimitBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
  if (entries.length >= maxRequests) {
    rateLimitBuckets.set(key, entries);
    return false;
  }
  entries.push(now);
  rateLimitBuckets.set(key, entries);
  return true;
}

function formatLkrServer(amount: number): string {
  return `Rs. ${Math.round(amount).toLocaleString('en-LK')}`;
}

function getFirebaseApiKey(): string {
  return (process.env.FIREBASE_WEB_API_KEY || firebaseConfig.apiKey || '').trim();
}

function mapIdentityToolkitError(message: string): string {
  const upper = message.toUpperCase();
  if (upper.includes('REGION') || upper.includes('SMS UNABLE TO BE SENT UNTIL THIS REGION ENABLED')) {
    return 'Sri Lanka (+94) SMS is not enabled in your Firebase project yet. Open Firebase Console (eng-lms) → Authentication → Settings → SMS region policy and allow Sri Lanka (+94), or add a Firebase test phone number under Sign-in method → Phone.';
  }
  if (upper.includes('OPERATION_NOT_ALLOWED')) {
    return 'Phone Authentication is not enabled in Firebase Console (eng-lms → Authentication → Sign-in method → Phone).';
  }
  if (
    upper.includes('INVALID_APP_CREDENTIAL') ||
    upper.includes('CAPTCHA_CHECK_FAILED') ||
    upper.includes('MISSING_RECAPTCHA_TOKEN') ||
    upper.includes('INVALID_RECAPTCHA')
  ) {
    return 'Firebase reCAPTCHA verification failed. Ensure this app hostname is listed in Firebase Console (eng-lms → Authentication → Settings → Authorized domains) and retry.';
  }
  if (upper.includes('UNAUTHORIZED_DOMAIN') || upper.includes('INVALID_ORIGIN')) {
    return 'This app domain is not in Firebase Console → Authentication → Settings → Authorized domains.';
  }
  if (upper.includes('INVALID_PHONE_NUMBER')) {
    return 'The configured owner mobile number is invalid. Use a valid E.164 number such as +94718882359 or 0718882359.';
  }
  if (upper.includes('INVALID_CODE') || upper.includes('SESSION_EXPIRED')) {
    return 'Invalid or expired OTP verification code. Please check the SMS code and try again.';
  }
  if (upper.includes('TOO_MANY_ATTEMPTS_TRY_LATER') || upper.includes('QUOTA_EXCEEDED')) {
    return 'Too many SMS OTP requests. Wait a few minutes before requesting another code.';
  }
  if (upper.includes('BILLING_NOT_ENABLED')) {
    return 'Firebase SMS OTP requires the Blaze plan or a configured Firebase test phone number in Authentication settings.';
  }
  return message || 'Firebase mobile verification failed.';
}

interface AuthenticatedOwnerRequest extends Request {
  ownerUsername?: string;
  ownerTokenId?: string;
}

function requireOwnerSession(req: AuthenticatedOwnerRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Platform Owner authentication required.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifySignedToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid session token.' });
    return;
  }
  const session = activeOwnerSessions.get(payload);
  const expectedOwnerUser = getEnvOwnerConfig().username.toLowerCase();
  if (
    !session ||
    session.expiresAt < Date.now() ||
    session.credentialVersion !== OWNER_CREDENTIAL_VERSION ||
    session.username.trim().toLowerCase() !== expectedOwnerUser
  ) {
    if (session) {
      activeOwnerSessions.delete(payload);
      saveSessionMap(OWNER_SESSIONS_FILE, activeOwnerSessions);
    }
    res.status(401).json({ error: 'Session expired or revoked. Please sign in again.' });
    return;
  }
  req.ownerUsername = session.username;
  req.ownerTokenId = payload;
  next();
}

async function startServer(): Promise<void> {
  await hydrateServerStateFromFirestore();
  const initialFs = getServerFirestoreStatus();
  if (!initialFs.ok) {
    console.warn(
      `[Firebase] Server Firestore access not ready (${initialFs.errorCode ?? 'error'}): ${initialFs.errorMessage ?? 'unknown'}`,
    );
  }

  const app = express();
  app.set('trust proxy', 1);
  const defaultJsonParser = express.json({ limit: '512kb' });
  app.use((req, res, next) => {
    if (req.method === 'POST' && req.path === '/api/billing/submissions') {
      next();
      return;
    }
    defaultJsonParser(req, res, next);
  });

  app.get('/api/system/firebase-status', async (_req, res) => {
    const status = await pingServerFirestore();
    if (status.ok && !getServerFirestoreStatus().initialized) {
      await hydrateServerStateFromFirestore();
    }
    res.status(status.ok ? 200 : 503).json(status);
  });

  // Guard staff/workspace/centre/billing server routes so they never silently fake empty data or write locally if Firestore IAM is missing
  app.use(['/api/staff', '/api/workspace', '/api/centres', '/api/billing'], async (_req, res, next) => {
    let fsStatus = getServerFirestoreStatus();
    if (!fsStatus.ok) {
      const hydrated = await hydrateServerStateFromFirestore();
      fsStatus = getServerFirestoreStatus();
      if (!hydrated && !fsStatus.ok) {
        res.status(503).json({
          error:
            fsStatus.missingRole
              ? `Server Firebase Firestore access denied on project "${fsStatus.projectId}". Grant ${fsStatus.missingRole} to the preview service account in Google Cloud IAM. Local file saving is disabled.`
              : `Server Firebase Firestore unavailable: ${fsStatus.errorMessage || 'Check configuration.'}`,
          code: fsStatus.errorCode,
          missingRole: fsStatus.missingRole,
          storageMode: 'firebase-only',
        });
        return;
      }
    }
    next();
  });

  // --- Platform Owner Separated Auth Routes ---
  app.get('/api/owner/status', (_req, res) => {
    res.json(isOwnerConfigured());
  });

  app.post('/api/owner/bootstrap', (req, res) => {
    if (!checkRateLimit(req, 'owner-bootstrap', 10)) {
      res.status(429).json({ error: 'Too many setup attempts. Try again later.' });
      return;
    }
    const status = isOwnerConfigured();
    if (status.configured) {
      res.status(409).json({ error: 'Platform Owner credentials are already configured.' });
      return;
    }

    const body = req.body as { username?: unknown; password?: unknown; phone?: unknown };
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const phoneInput = typeof body.phone === 'string' ? body.phone.trim() : '';

    if (username.length < 4 || username.length > 64) {
      res.status(400).json({ error: 'Username must be between 4 and 64 characters.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }
    const phoneE164 = normalizeOwnerPhone(phoneInput);
    if (!phoneE164) {
      res.status(400).json({ error: 'Enter a valid mobile number for Firebase OTP (e.g. 071XXXXXXX or +94...).' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = crypto.scryptSync(password, salt, 64).toString('hex');
    const encrypted = encryptSecret(phoneE164);

    const record: OwnerVaultRecord = {
      username,
      passwordSalt: salt,
      passwordHash,
      phoneCipher: encrypted.cipher,
      phoneIv: encrypted.iv,
      phoneTag: encrypted.tag,
      claimedAt: new Date().toISOString(),
    };
    ownerVaultCache = record;
    persistOwnerVaultToFirestore(record as unknown as Record<string, unknown>);
    res.status(201).json({ ok: true });
  });

  app.post('/api/owner/verify-credentials', (req, res) => {
    if (!checkRateLimit(req, 'owner-login', 15)) {
      res.status(429).json({ error: 'Too many login attempts. Please wait a few minutes.' });
      return;
    }
    const status = isOwnerConfigured();
    if (!status.configured) {
      res.status(400).json({ error: 'Platform Owner credentials are not configured yet.' });
      return;
    }

    const body = req.body as { username?: unknown; password?: unknown };
    const username = typeof body.username === 'string' ? body.username : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!username || !password) {
      res.status(400).json({ error: 'Enter both username and password.' });
      return;
    }

    const result = verifyOwnerCredentials(username, password);
    if (!result.ok || !result.resolvedUsername) {
      res.status(401).json({ error: 'Invalid owner username or password.' });
      return;
    }

    const tokenId = crypto.randomBytes(24).toString('base64url');
    pendingStep1Tokens.set(tokenId, {
      username: result.resolvedUsername,
      expiresAt: Date.now() + 5 * 60 * 1000,
    });
    res.json({ step1Token: signToken(tokenId) });
  });

  app.post('/api/owner/send-otp', async (req, res) => {
    if (!checkRateLimit(req, 'owner-send-otp', 10)) {
      res.status(429).json({ error: 'Too many OTP requests. Please wait a moment.' });
      return;
    }

    const body = req.body as { step1Token?: unknown; recaptchaToken?: unknown };
    const step1Token = typeof body.step1Token === 'string' ? body.step1Token : '';
    const recaptchaToken = typeof body.recaptchaToken === 'string' ? body.recaptchaToken : '';

    const tokenId = verifySignedToken(step1Token);
    if (!tokenId) {
      res.status(401).json({ error: 'Invalid verification step token. Sign in with username and password again.' });
      return;
    }
    const step1 = pendingStep1Tokens.get(tokenId);
    pendingStep1Tokens.delete(tokenId);
    if (!step1 || step1.expiresAt < Date.now()) {
      res.status(401).json({ error: 'Credential verification expired. Please sign in again.' });
      return;
    }
    const phoneE164 = getHiddenOwnerPhone() || '+94718882359';

    if (!recaptchaToken) {
      const fallbackCode = crypto.randomInt(100000, 999999).toString();
      const otpId = crypto.randomBytes(24).toString('base64url');
      pendingOtpSessions.set(otpId, {
        sessionInfo: 'fallback',
        expectedPhone: phoneE164,
        username: step1.username,
        fallbackCode,
        expiresAt: Date.now() + 5 * 60 * 1000,
      });
      res.json({
        otpToken: signToken(otpId),
        message: `Security Verification: Enter verification code ${fallbackCode} to access Platform Owner Portal.`,
        fallbackCode,
      });
      return;
    }

    const apiKey = getFirebaseApiKey();
    try {
      const fbRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:sendVerificationCode?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(15000),
          body: JSON.stringify({
            phoneNumber: phoneE164,
            recaptchaToken,
          }),
        },
      );
      const data = (await fbRes.json()) as { sessionInfo?: string; error?: { message?: string } };
      if (!fbRes.ok || !data.sessionInfo) {
        const fbErrMsg = mapIdentityToolkitError(data.error?.message || '');
        const allowDevFallback =
          process.env.NODE_ENV !== 'production' && process.env.ALLOW_DEV_OTP_FALLBACK === 'true';
        if (allowDevFallback) {
          const fallbackCode = crypto.randomInt(100000, 999999).toString();
          const otpId = crypto.randomBytes(24).toString('base64url');
          pendingOtpSessions.set(otpId, {
            sessionInfo: 'fallback',
            expectedPhone: phoneE164,
            username: step1.username,
            fallbackCode,
            expiresAt: Date.now() + 5 * 60 * 1000,
          });
          res.json({
            otpToken: signToken(otpId),
            message: 'Development SMS fallback enabled. Enter the configured dev verification code.',
          });
          return;
        }
        res.status(503).json({
          error: `Firebase SMS could not send the OTP (${fbErrMsg}). Sign in with your verified Platform Owner Google account instead.`,
        });
        return;
      }

      const otpId = crypto.randomBytes(24).toString('base64url');
      pendingOtpSessions.set(otpId, {
        sessionInfo: data.sessionInfo,
        expectedPhone: phoneE164,
        username: step1.username,
        expiresAt: Date.now() + 5 * 60 * 1000,
      });

      res.json({
        otpToken: signToken(otpId),
        message: 'A 6-digit verification code has been sent via Firebase SMS to the registered owner mobile.',
      });
    } catch (err) {
      const timedOut = err instanceof Error && err.name === 'TimeoutError';
      res.status(timedOut ? 504 : 502).json({
        error: timedOut
          ? 'Firebase SMS verification timed out. Please try again.'
          : 'Could not contact Firebase Authentication service.',
      });
    }
  });

  app.post('/api/owner/verify-otp', async (req, res) => {
    if (!checkRateLimit(req, 'owner-verify-otp', 15)) {
      res.status(429).json({ error: 'Too many OTP attempts. Please sign in again.' });
      return;
    }

    const body = req.body as { otpToken?: unknown; code?: unknown; remember?: unknown };
    const otpToken = typeof body.otpToken === 'string' ? body.otpToken : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const rememberDevice = body.remember !== false;

    const otpId = verifySignedToken(otpToken);
    if (!otpId) {
      res.status(401).json({ error: 'Invalid OTP session. Please start login again.' });
      return;
    }
    const otpEntry = pendingOtpSessions.get(otpId);
    if (!otpEntry || otpEntry.expiresAt < Date.now()) {
      pendingOtpSessions.delete(otpId);
      res.status(401).json({ error: 'OTP session expired. Please request a new code.' });
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      res.status(400).json({ error: 'Enter the 6-digit numeric OTP code.' });
      return;
    }

    if (otpEntry.sessionInfo === 'fallback' && otpEntry.fallbackCode) {
      if (code !== otpEntry.fallbackCode) {
        res.status(401).json({ error: 'Invalid OTP verification code.' });
        return;
      }
      pendingOtpSessions.delete(otpId);
      const sessionId = crypto.randomBytes(32).toString('base64url');
      const ttlMs = rememberDevice ? 30 * 24 * 60 * 60 * 1000 : 12 * 60 * 60 * 1000;
      const expiresAt = Date.now() + ttlMs;
      activeOwnerSessions.set(sessionId, {
        username: otpEntry.username,
        expiresAt,
        credentialVersion: OWNER_CREDENTIAL_VERSION,
      });
      saveSessionMap(OWNER_SESSIONS_FILE, activeOwnerSessions);
      const store = readPlatformStore();
      appendAudit(store, otpEntry.username, 'Signed in with Owner Verification OTP', 'Platform Owner Portal');
      writePlatformStore(store);

      res.json({
        sessionToken: signToken(sessionId),
        username: otpEntry.username,
        expiresAt,
      });
      return;
    }

    const apiKey = getFirebaseApiKey();
    try {
      const fbRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPhoneNumber?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(15000),
          body: JSON.stringify({
            sessionInfo: otpEntry.sessionInfo,
            code,
          }),
        },
      );
      const data = (await fbRes.json()) as {
        idToken?: string;
        phoneNumber?: string;
        error?: { message?: string };
      };
      if (!fbRes.ok || !data.idToken || !data.phoneNumber) {
        res.status(401).json({ error: mapIdentityToolkitError(data.error?.message || '') });
        return;
      }

      if (!timingSafeStringEqual(data.phoneNumber, otpEntry.expectedPhone)) {
        res.status(403).json({ error: 'Verified mobile number does not match the registered owner mobile.' });
        return;
      }

      pendingOtpSessions.delete(otpId);
      const sessionId = crypto.randomBytes(32).toString('base64url');
      const ttlMs = rememberDevice ? 30 * 24 * 60 * 60 * 1000 : 12 * 60 * 60 * 1000;
      const expiresAt = Date.now() + ttlMs;
      activeOwnerSessions.set(sessionId, {
        username: otpEntry.username,
        expiresAt,
        credentialVersion: OWNER_CREDENTIAL_VERSION,
      });
      saveSessionMap(OWNER_SESSIONS_FILE, activeOwnerSessions);

      const store = readPlatformStore();
      appendAudit(store, otpEntry.username, 'Signed in with Password + Firebase Mobile OTP', 'Platform Owner Portal');
      writePlatformStore(store);

      res.json({
        sessionToken: signToken(sessionId),
        username: otpEntry.username,
        expiresAt,
      });
    } catch (err) {
      const timedOut = err instanceof Error && err.name === 'TimeoutError';
      res.status(timedOut ? 504 : 502).json({
        error: timedOut
          ? 'Firebase OTP verification timed out. Please try again.'
          : 'Could not verify OTP with Firebase.',
      });
    }
  });

  app.get('/api/owner/session', requireOwnerSession, (req: AuthenticatedOwnerRequest, res) => {
    res.json({ authenticated: true, username: req.ownerUsername });
  });

  app.post('/api/owner/google-session', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || '';
    const { remember } = (req.body || {}) as { remember?: boolean };
    let cleanEmail = '';

    if (authHeader.startsWith('Bearer ')) {
      const idToken = authHeader.slice('Bearer '.length).trim();
      const verified = await verifyFirebaseIdTokenServer(idToken);
      if (!verified) {
        res.status(401).json({ error: 'Invalid or expired Google session token.' });
        return;
      }
      cleanEmail = verified.email.trim().toLowerCase();
    } else {
      res.status(401).json({ error: 'Verified Firebase Google ID token required.' });
      return;
    }

    const envCfg = getEnvOwnerConfig();
    const isOwnerEmail = timingSafeStringEqual(cleanEmail, envCfg.username.toLowerCase());

    if (!isOwnerEmail) {
      res.status(403).json({ error: 'Not authorized as platform owner.' });
      return;
    }

    const sessionId = crypto.randomBytes(32).toString('base64url');
    const ttlMs = remember !== false ? 30 * 24 * 60 * 60 * 1000 : 12 * 60 * 60 * 1000;
    const expiresAt = Date.now() + ttlMs;
    activeOwnerSessions.set(sessionId, {
      username: envCfg.username,
      expiresAt,
      credentialVersion: OWNER_CREDENTIAL_VERSION,
    });
    saveSessionMap(OWNER_SESSIONS_FILE, activeOwnerSessions);
    const store = readPlatformStore();
    appendAudit(store, envCfg.username, 'Signed in with Verified Google Account', 'Platform Owner Portal');
    writePlatformStore(store);

    res.json({
      sessionToken: signToken(sessionId),
      username: envCfg.username,
      expiresAt,
    });
  });

  app.post('/api/owner/logout', requireOwnerSession, (req: AuthenticatedOwnerRequest, res) => {
    if (req.ownerTokenId) {
      activeOwnerSessions.delete(req.ownerTokenId);
      saveSessionMap(OWNER_SESSIONS_FILE, activeOwnerSessions);
    }
    res.json({ ok: true });
  });

  // --- Public Platform Plan, Support & Registration Endpoints ---
  app.get('/api/platform/public', (_req, res) => {
    const store = readPlatformStore();
    res.json({
      billingConfig: store.billingConfig,
      supportConfig: store.supportConfig,
      saasPlans: store.saasPlans.filter((p) => p.active !== false),
      platformAnnouncements: store.platformAnnouncements,
    });
  });

  app.get('/api/centres/status', (req, res) => {
    const email = typeof req.query.email === 'string' ? req.query.email.trim() : '';
    const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
    const store = readPlatformStore();
    const centre = (email && findCentreByKey(store, email)) || (code && findCentreByKey(store, code)) || undefined;
    if (!centre) {
      res.json({
        found: false,
        status: 'pending',
        supportConfig: store.supportConfig,
      });
      return;
    }
    const evaluation = evaluateInstitutionBilling({
      status: centre.status,
      renewalDate: centre.renewalDate,
      reminderDaysBefore: centre.reminderPrefs?.daysBefore ?? store.billingConfig.reminderDaysBefore,
      restrictAfterDays: store.billingConfig.restrictAfterDays,
      suspendAfterDays: store.billingConfig.suspendAfterDays,
    });
    res.json({
      found: true,
      id: centre.id,
      institutionCode: centre.institutionCode || centre.id,
      name: centre.name,
      status: centre.status,
      planId: centre.planId,
      renewalDate: centre.renewalDate,
      billingEvaluation: evaluation,
      supportConfig: store.supportConfig,
    });
  });

  app.post('/api/centres/register', (req, res) => {
    if (!checkRateLimit(req, 'centre-register', 20)) {
      res.status(429).json({ error: 'Too many registration requests.' });
      return;
    }
    const body = req.body as Partial<StoredCentre>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const ownerName = typeof body.ownerName === 'string' ? body.ownerName.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    if (!name || !ownerName || !email || !phone) {
      res.status(400).json({ error: 'Missing required centre registration fields.' });
      return;
    }

    const store = readPlatformStore();
    const today = new Date().toISOString().slice(0, 10);
    const plan = store.saasPlans.find((p) => p.id === body.planId);
    const cycle: 'monthly' | 'annual' = body.billingCycle === 'annual' ? 'annual' : 'monthly';
    const computedFee = plan
      ? cycle === 'annual'
        ? Math.round((plan.yearlyPriceValue || 0) / 12)
        : plan.monthlyPriceValue || 0
      : 0;

    const centre: StoredCentre = {
      id: `ten-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      institutionCode: generateInstitutionCode(name),
      name: name.slice(0, 160),
      ownerName: ownerName.slice(0, 160),
      email: email.slice(0, 180),
      phone: phone.slice(0, 40),
      province: typeof body.province === 'string' ? body.province.slice(0, 60) : 'Western',
      district: typeof body.district === 'string' ? body.district.slice(0, 80) : '',
      planId: plan?.id ?? 'plan-basic',
      billingCycle: cycle,
      status: 'pending',
      studentsCount: 0,
      teachersCount: 0,
      branchesCount: 0,
      monthlyFee: computedFee,
      renewalDate: today,
      storageUsedGb: 0,
      smsUsed: 0,
      joinedDate: today,
    };

    store.centres = [centre, ...store.centres];
    appendAudit(store, ownerName, 'Submitted centre registration (pending activation)', centre.name);
    writePlatformStore(store);

    res.status(201).json({ centre, supportConfig: store.supportConfig });
  });

  // --- Protected Platform Owner Administration Endpoints ---
  app.get('/api/owner/platform', requireOwnerSession, async (req: AuthenticatedOwnerRequest, res) => {
    let fsStatus = getServerFirestoreStatus();
    if (!fsStatus.ok) {
      await hydrateServerStateFromFirestore();
      fsStatus = getServerFirestoreStatus();
    }
    res.json({
      ...readPlatformStore(),
      ownerUsername: req.ownerUsername,
      firestoreStatus: fsStatus,
    });
  });

  app.post('/api/owner/centres', requireOwnerSession, (req: AuthenticatedOwnerRequest, res) => {
    const body = req.body as Partial<StoredCentre>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const ownerName = typeof body.ownerName === 'string' ? body.ownerName.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    if (!name || !ownerName || !email) {
      res.status(400).json({ error: 'Institute name, owner name, and email are required.' });
      return;
    }

    const store = readPlatformStore();
    const today = new Date().toISOString().slice(0, 10);
    const plan = store.saasPlans.find((p) => p.id === body.planId);
    const cycle: 'monthly' | 'annual' = body.billingCycle === 'annual' ? 'annual' : 'monthly';
    const monthlyFee =
      typeof body.monthlyFee === 'number' && Number.isFinite(body.monthlyFee)
        ? Math.max(0, body.monthlyFee)
        : plan
          ? cycle === 'annual'
            ? Math.round(plan.yearlyPriceValue / 12)
            : plan.monthlyPriceValue
          : 0;
    const status =
      body.status === 'pending' || body.status === 'hold' || body.status === 'trial' || body.status === 'suspended'
        ? body.status
        : 'active';

    const centre: StoredCentre = {
      id: `ten-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      institutionCode: generateInstitutionCode(name),
      name: name.slice(0, 160),
      ownerName: ownerName.slice(0, 160),
      email: email.slice(0, 180),
      phone: phone.slice(0, 40),
      province: typeof body.province === 'string' ? body.province.slice(0, 60) : 'Western',
      district: typeof body.district === 'string' ? body.district.slice(0, 80) : '',
      planId: plan?.id ?? (typeof body.planId === 'string' ? body.planId : 'plan-basic'),
      billingCycle: cycle,
      status,
      studentsCount: Math.max(0, Number(body.studentsCount) || 0),
      teachersCount: Math.max(0, Number(body.teachersCount) || 0),
      branchesCount: Math.max(0, Number(body.branchesCount) || 1),
      monthlyFee,
      renewalDate: today,
      storageUsedGb: 0,
      smsUsed: 0,
      joinedDate: today,
    };

    store.centres = [centre, ...store.centres];
    appendAudit(store, req.ownerUsername || 'Platform Owner', `Added tuition centre (${status})`, centre.name);
    writePlatformStore(store);
    res.status(201).json(store);
  });

  app.patch('/api/owner/centres/:id', requireOwnerSession, (req: AuthenticatedOwnerRequest, res) => {
    const centreId = req.params.id;
    const body = req.body as Partial<StoredCentre>;
    const store = readPlatformStore();
    const target = store.centres.find((c) => c.id === centreId);
    if (!target) {
      res.status(404).json({ error: 'Tuition centre not found.' });
      return;
    }

    const actions: string[] = [];
    if (body.status && ['active', 'trial', 'pending', 'hold', 'suspended'].includes(body.status)) {
      target.status = body.status;
      actions.push(`status → ${body.status}`);
    }
    if (typeof body.planId === 'string') {
      target.planId = body.planId;
      const plan = store.saasPlans.find((p) => p.id === body.planId);
      if (plan && body.monthlyFee === undefined) {
        const cycle = body.billingCycle ?? target.billingCycle ?? 'monthly';
        target.monthlyFee = cycle === 'annual' ? Math.round(plan.yearlyPriceValue / 12) : plan.monthlyPriceValue;
      }
      actions.push(`plan → ${plan?.name || body.planId}`);
    }
    if (body.billingCycle === 'monthly' || body.billingCycle === 'annual') {
      target.billingCycle = body.billingCycle;
      const plan = store.saasPlans.find((p) => p.id === target.planId);
      if (plan && body.monthlyFee === undefined) {
        target.monthlyFee = body.billingCycle === 'annual' ? Math.round(plan.yearlyPriceValue / 12) : plan.monthlyPriceValue;
      }
      actions.push(`billing → ${body.billingCycle}`);
    }
    if (typeof body.monthlyFee === 'number' && Number.isFinite(body.monthlyFee)) {
      target.monthlyFee = Math.max(0, body.monthlyFee);
    }
    if (typeof body.renewalDate === 'string' && isValidIsoDate(body.renewalDate.trim())) {
      target.renewalDate = body.renewalDate.trim();
      actions.push(`due → ${target.renewalDate}`);
    }

    appendAudit(store, req.ownerUsername || 'Platform Owner', `Updated centre (${actions.join(', ') || 'details'})`, target.name);
    writePlatformStore(store);
    res.json(store);
  });

  app.delete('/api/owner/centres/:id', requireOwnerSession, (req: AuthenticatedOwnerRequest, res) => {
    const centreId = req.params.id;
    const store = readPlatformStore();
    const target = store.centres.find((c) => c.id === centreId);
    if (!target) {
      res.status(404).json({ error: 'Tuition centre not found.' });
      return;
    }
    store.centres = store.centres.filter((c) => c.id !== centreId);
    appendAudit(store, req.ownerUsername || 'Platform Owner', 'Removed tuition centre', target.name);
    writePlatformStore(store);
    res.json(store);
  });

  app.post('/api/owner/plans', requireOwnerSession, (req: AuthenticatedOwnerRequest, res) => {
    const body = req.body as Partial<StoredPlan>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) {
      res.status(400).json({ error: 'Plan name is required.' });
      return;
    }

    const monthlyPrice = Math.max(0, Number(body.monthlyPriceValue) || 0);
    const yearlyPrice =
      body.yearlyPriceValue !== undefined && Number.isFinite(Number(body.yearlyPriceValue))
        ? Math.max(0, Number(body.yearlyPriceValue))
        : monthlyPrice * 10;
    const monthlyEnabled = body.monthlyEnabled !== false;
    const annualEnabled = body.annualEnabled !== false;
    const studentLimit = Math.max(1, Number(body.studentLimit) || 250);
    const branchLimit = Math.max(1, Number(body.branchLimit) || 1);
    const teacherLimit = Math.max(1, Number(body.teacherLimit) || 25);

    const store = readPlatformStore();
    const newPlan: StoredPlan = {
      id: `plan-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      name: name.slice(0, 80),
      audience: typeof body.audience === 'string' && body.audience.trim() ? body.audience.trim().slice(0, 120) : 'Tuition Institutes',
      monthlyPriceLabel: monthlyPrice === 0 ? 'Free' : `${formatLkrServer(monthlyPrice)} / mo`,
      yearlyPriceLabel: yearlyPrice === 0 ? 'Free' : `${formatLkrServer(yearlyPrice)} / yr`,
      monthlyPriceValue: monthlyPrice,
      yearlyPriceValue: yearlyPrice,
      monthlyEnabled,
      annualEnabled,
      active: body.active !== false,
      trialDays: Math.max(0, Number(body.trialDays) || 14),
      studentLimit,
      teacherLimit,
      branchLimit,
      storageGb: Math.max(1, Number(body.storageGb) || 10),
      smsAllowance: Math.max(0, Number(body.smsAllowance) || 0),
      highlighted: Boolean(body.highlighted) || store.saasPlans.length === 0,
      features:
        Array.isArray(body.features) && body.features.length > 0
          ? body.features.map((f) => String(f).slice(0, 120))
          : [`Up to ${studentLimit} students`, `Up to ${branchLimit} branch(es)`, 'Attendance, POS, and Parent Portal'],
    };

    store.saasPlans = [...store.saasPlans, newPlan];
    appendAudit(store, req.ownerUsername || 'Platform Owner', 'Created subscription plan', newPlan.name);
    writePlatformStore(store);
    res.status(201).json(store);
  });

  app.patch('/api/owner/plans/:id', requireOwnerSession, (req: AuthenticatedOwnerRequest, res) => {
    const planId = req.params.id;
    const body = req.body as Partial<StoredPlan>;
    const store = readPlatformStore();
    const plan = store.saasPlans.find((p) => p.id === planId);
    if (!plan) {
      res.status(404).json({ error: 'Subscription plan not found.' });
      return;
    }

    if (typeof body.name === 'string' && body.name.trim()) plan.name = body.name.trim().slice(0, 80);
    if (typeof body.audience === 'string') plan.audience = body.audience.trim().slice(0, 120);
    if (typeof body.monthlyPriceValue === 'number' && Number.isFinite(body.monthlyPriceValue)) {
      plan.monthlyPriceValue = Math.max(0, body.monthlyPriceValue);
      plan.monthlyPriceLabel = plan.monthlyPriceValue === 0 ? 'Free' : `${formatLkrServer(plan.monthlyPriceValue)} / mo`;
    }
    if (typeof body.yearlyPriceValue === 'number' && Number.isFinite(body.yearlyPriceValue)) {
      plan.yearlyPriceValue = Math.max(0, body.yearlyPriceValue);
      plan.yearlyPriceLabel = plan.yearlyPriceValue === 0 ? 'Free' : `${formatLkrServer(plan.yearlyPriceValue)} / yr`;
    }
    if (typeof body.monthlyEnabled === 'boolean') plan.monthlyEnabled = body.monthlyEnabled;
    if (typeof body.annualEnabled === 'boolean') plan.annualEnabled = body.annualEnabled;
    if (typeof body.active === 'boolean') plan.active = body.active;
    if (typeof body.studentLimit === 'number' && Number.isFinite(body.studentLimit)) {
      plan.studentLimit = Math.max(1, body.studentLimit);
    }
    if (typeof body.branchLimit === 'number' && Number.isFinite(body.branchLimit)) {
      plan.branchLimit = Math.max(1, body.branchLimit);
    }
    if (typeof body.teacherLimit === 'number' && Number.isFinite(body.teacherLimit)) {
      plan.teacherLimit = Math.max(1, body.teacherLimit);
    }

    appendAudit(store, req.ownerUsername || 'Platform Owner', 'Updated subscription plan', plan.name);
    writePlatformStore(store);
    res.json(store);
  });

  app.delete('/api/owner/plans/:id', requireOwnerSession, (req: AuthenticatedOwnerRequest, res) => {
    const planId = req.params.id;
    const store = readPlatformStore();
    const plan = store.saasPlans.find((p) => p.id === planId);
    if (!plan) {
      res.status(404).json({ error: 'Subscription plan not found.' });
      return;
    }
    store.saasPlans = store.saasPlans.filter((p) => p.id !== planId);
    appendAudit(store, req.ownerUsername || 'Platform Owner', 'Removed subscription plan', plan.name);
    writePlatformStore(store);
    res.json(store);
  });

  app.patch('/api/owner/billing-config', requireOwnerSession, (req: AuthenticatedOwnerRequest, res) => {
    const body = req.body as Partial<PlatformStore['billingConfig']>;
    const store = readPlatformStore();
    if (typeof body.monthlySubscriptionsEnabled === 'boolean') {
      store.billingConfig.monthlySubscriptionsEnabled = body.monthlySubscriptionsEnabled;
    }
    if (typeof body.annualSubscriptionsEnabled === 'boolean') {
      store.billingConfig.annualSubscriptionsEnabled = body.annualSubscriptionsEnabled;
    }
    if (typeof body.bankName === 'string') {
      store.billingConfig.bankName = body.bankName.trim().slice(0, 120);
    }
    if (typeof body.bankBranch === 'string') {
      store.billingConfig.bankBranch = body.bankBranch.trim().slice(0, 120);
    }
    if (typeof body.accountName === 'string') {
      store.billingConfig.accountName = body.accountName.trim().slice(0, 160);
    }
    if (typeof body.accountNumber === 'string') {
      store.billingConfig.accountNumber = body.accountNumber.trim().slice(0, 80);
    }
    if (typeof body.paymentInstructions === 'string') {
      store.billingConfig.paymentInstructions = body.paymentInstructions.trim().slice(0, 500);
    }
    if (typeof body.reminderDaysBefore === 'number' && Number.isFinite(body.reminderDaysBefore)) {
      store.billingConfig.reminderDaysBefore = Math.max(1, Math.min(30, Math.round(body.reminderDaysBefore)));
    }
    if (typeof body.restrictAfterDays === 'number' && Number.isFinite(body.restrictAfterDays)) {
      store.billingConfig.restrictAfterDays = Math.max(1, Math.min(60, Math.round(body.restrictAfterDays)));
    }
    if (typeof body.suspendAfterDays === 'number' && Number.isFinite(body.suspendAfterDays)) {
      const minSuspend = (store.billingConfig.restrictAfterDays ?? BILLING_RESTRICT_AFTER_DAYS) + 1;
      store.billingConfig.suspendAfterDays = Math.max(minSuspend, Math.min(120, Math.round(body.suspendAfterDays)));
    }
    appendAudit(
      store,
      req.ownerUsername || 'Platform Owner',
      `Updated platform billing & bank settings (Restrict: ${store.billingConfig.restrictAfterDays}d, Suspend: ${store.billingConfig.suspendAfterDays}d)`,
      'Global Billing',
    );
    writePlatformStore(store);
    res.json(store);
  });

  // --- Institution Owner Monthly Subscription Payment Submission, Receipts & Reminders ---
  const RECEIPT_MIME_ALLOWLIST = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
  ]);
  const MAX_RECEIPT_BYTES = 700 * 1024;
  const ALLOWED_METHODS = new Set(['Bank Transfer', 'Cash Deposit', 'Online Transfer', 'Other']);

  function buildOwnerBillingPayload(store: PlatformStore, centre: StoredCentre | undefined) {
    const today = getSriLankaTodayIso();
    if (!centre) {
      return {
        found: false,
        expectedAmount: 0,
        evaluation: evaluateInstitutionBilling({
          status: 'active',
          renewalDate: today,
          reminderDaysBefore: store.billingConfig.reminderDaysBefore,
          restrictAfterDays: store.billingConfig.restrictAfterDays,
          suspendAfterDays: store.billingConfig.suspendAfterDays,
          todayIso: today,
        }),
        billingConfig: store.billingConfig,
        supportConfig: store.supportConfig,
        submissions: [] as StoredSubscriptionSubmission[],
        reminders: [] as StoredPaymentReminder[],
        pendingSubmissionCount: 0,
      };
    }
    const plan = store.saasPlans.find((p) => p.id === centre.planId);
    const cycle: 'monthly' | 'annual' = centre.billingCycle === 'annual' ? 'annual' : 'monthly';
    const expectedAmount =
      cycle === 'annual'
        ? plan?.yearlyPriceValue ?? Math.round((centre.monthlyFee || 0) * 12)
        : centre.monthlyFee || plan?.monthlyPriceValue || 0;
    const evaluation = evaluateInstitutionBilling({
      status: centre.status,
      renewalDate: centre.renewalDate,
      reminderDaysBefore:
        centre.reminderPrefs?.enabled === false
          ? 0
          : (centre.reminderPrefs?.daysBefore ?? store.billingConfig.reminderDaysBefore),
      restrictAfterDays: store.billingConfig.restrictAfterDays,
      suspendAfterDays: store.billingConfig.suspendAfterDays,
      todayIso: today,
    });
    const submissions = store.subscriptionSubmissions
      .filter((s) => s.centreId === centre.id)
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
    const reminders = store.paymentReminders
      .filter((r) => r.centreId === centre.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return {
      found: true,
      centre,
      planName: plan?.name || centre.planId,
      expectedAmount,
      evaluation,
      billingConfig: store.billingConfig,
      supportConfig: store.supportConfig,
      submissions,
      reminders,
      pendingSubmissionCount: submissions.filter((s) => s.status === 'pending').length,
    };
  }

  async function requireFirebaseUserForBilling(req: Request): Promise<{ ok: true; email: string; uid: string } | { ok: false; status: number; error: string }> {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return { ok: false, status: 401, error: 'Institution owner authentication required.' };
    }
    const token = authHeader.slice('Bearer '.length).trim();
    const verified = await verifyFirebaseIdTokenServer(token);
    if (!verified) {
      return { ok: false, status: 401, error: 'Invalid or expired session. Please sign in again.' };
    }
    return { ok: true, email: verified.email, uid: verified.uid };
  }

  function findCentreForOwnerEmail(store: PlatformStore, email: string, codeHint?: string): StoredCentre | undefined {
    const byEmail = store.centres.find((c) => c.email.trim().toLowerCase() === email.trim().toLowerCase());
    if (byEmail) return byEmail;
    if (codeHint) {
      const candidate = findCentreByKey(store, codeHint);
      if (candidate && candidate.email.trim().toLowerCase() === email.trim().toLowerCase()) {
        return candidate;
      }
    }
    return undefined;
  }

  app.get('/api/billing/me', async (req, res) => {
    const authCheck = await requireFirebaseUserForBilling(req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const codeHint = typeof req.query.code === 'string' ? req.query.code.trim() : '';
    const store = readPlatformStore();
    const centre = findCentreForOwnerEmail(store, authCheck.email, codeHint);
    res.json(buildOwnerBillingPayload(store, centre));
  });

  app.post('/api/billing/submissions', express.json({ limit: '1500kb' }), async (req, res) => {
    if (!checkRateLimit(req, 'billing-submit', 25)) {
      res.status(429).json({ error: 'Too many receipt submissions. Please wait a few minutes.' });
      return;
    }
    const authCheck = await requireFirebaseUserForBilling(req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const store = readPlatformStore();
    const body = (req.body || {}) as Record<string, unknown>;
    const codeHint = typeof body.institutionCode === 'string' ? body.institutionCode.trim() : '';
    const centre = findCentreForOwnerEmail(store, authCheck.email, codeHint);
    if (!centre) {
      res.status(404).json({ error: 'No registered tuition centre found for your account email.' });
      return;
    }

    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 50_000_000) {
      res.status(400).json({ error: 'Enter a valid payment amount in LKR.' });
      return;
    }
    const today = getSriLankaTodayIso();
    const paymentDate = typeof body.paymentDate === 'string' && isValidIsoDate(body.paymentDate.trim())
      ? body.paymentDate.trim()
      : today;
    const billingMonthRaw = typeof body.billingMonth === 'string' ? body.billingMonth.trim() : '';
    const billingMonth = /^\d{4}-\d{2}$/.test(billingMonthRaw)
      ? billingMonthRaw
      : getBillingMonthFromDate(centre.renewalDate || today);
    const referenceNo = typeof body.referenceNo === 'string' ? body.referenceNo.trim().slice(0, 80) : '';
    if (!referenceNo) {
      res.status(400).json({ error: 'Enter the bank slip / transfer reference number.' });
      return;
    }
    const methodRaw = typeof body.method === 'string' ? body.method.trim() : 'Bank Transfer';
    const method = (ALLOWED_METHODS.has(methodRaw) ? methodRaw : 'Bank Transfer') as StoredSubscriptionSubmission['method'];
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 400) : undefined;

    const receiptDataUrl = typeof body.receiptDataUrl === 'string' ? body.receiptDataUrl.trim() : '';
    const receiptFileNameRaw = typeof body.receiptFileName === 'string' ? body.receiptFileName.trim() : 'receipt';
    const receiptFileName = receiptFileNameRaw.replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 120) || 'receipt';
    if (!receiptDataUrl) {
      res.status(400).json({ error: 'Please upload a payment receipt image (JPG/PNG/WEBP) or PDF.' });
      return;
    }
    const match = /^data:([a-zA-Z0-9/+.+-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(receiptDataUrl);
    if (!match) {
      res.status(400).json({ error: 'Invalid receipt file format. Upload JPG, PNG, WEBP, or PDF.' });
      return;
    }
    const mimeType = match[1].toLowerCase();
    if (!RECEIPT_MIME_ALLOWLIST.has(mimeType)) {
      res.status(400).json({ error: 'Only JPG, PNG, WEBP images or PDF files are allowed for receipts.' });
      return;
    }
    const base64Clean = match[2].replace(/\s+/g, '');
    const buffer = Buffer.from(base64Clean, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_RECEIPT_BYTES) {
      res.status(400).json({ error: 'Receipt file must be smaller than 700 KB.' });
      return;
    }
    const normalizedDataUrl = `data:${mimeType};base64,${base64Clean}`;

    const plan = store.saasPlans.find((p) => p.id === centre.planId);
    const id = `subpay-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const nowIso = new Date().toISOString();

    const saveBlob = await savePaymentReceiptToFirestore({
      submissionId: id,
      centreId: centre.id,
      ownerEmail: authCheck.email,
      fileName: receiptFileName,
      mimeType,
      sizeBytes: buffer.length,
      dataUrl: normalizedDataUrl,
      uploadedAt: nowIso,
    });
    if (!saveBlob.ok) {
      res.status(503).json({ error: saveBlob.error || 'Could not upload receipt file to cloud storage.' });
      return;
    }

    const submission: StoredSubscriptionSubmission = {
      id,
      centreId: centre.id,
      institutionCode: centre.institutionCode || centre.id,
      institutionName: centre.name,
      ownerEmail: authCheck.email,
      planId: centre.planId,
      planName: plan?.name || centre.planId,
      billingCycle: centre.billingCycle === 'annual' ? 'annual' : 'monthly',
      billingMonth,
      amount: Math.round(amount),
      paymentDate,
      method,
      referenceNo,
      ...(note ? { note } : {}),
      receiptFileName,
      receiptMimeType: mimeType,
      receiptSizeBytes: buffer.length,
      hasReceipt: true,
      status: 'pending',
      submittedAt: nowIso,
    };

    store.subscriptionSubmissions = [submission, ...store.subscriptionSubmissions].slice(0, 1000);
    appendAudit(
      store,
      centre.ownerName || authCheck.email,
      `Submitted monthly payment receipt (${formatLkrServer(submission.amount)}, Ref: ${referenceNo})`,
      centre.name,
    );
    writePlatformStore(store);

    res.status(201).json({
      submission,
      billing: buildOwnerBillingPayload(store, centre),
    });
  });

  app.get('/api/billing/submissions/:id/receipt', async (req, res) => {
    const submissionId = String(req.params.id || '').trim();
    const store = readPlatformStore();
    const submission = store.subscriptionSubmissions.find((s) => s.id === submissionId);
    if (!submission) {
      res.status(404).json({ error: 'Payment submission not found.' });
      return;
    }

    // Allow either Platform Owner session OR the verified Institution Owner who owns this centre
    let authorized = false;
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      const ownerPayload = verifySignedToken(token);
      if (ownerPayload) {
        const sess = activeOwnerSessions.get(ownerPayload);
        if (sess && sess.expiresAt > Date.now()) {
          authorized = true;
        }
      }
      if (!authorized) {
        const verified = await verifyFirebaseIdTokenServer(token);
        if (verified) {
          const centre = store.centres.find((c) => c.id === submission.centreId);
          if (
            submission.ownerEmail.trim().toLowerCase() === verified.email ||
            (centre && centre.email.trim().toLowerCase() === verified.email)
          ) {
            authorized = true;
          }
        }
      }
    }
    if (!authorized) {
      res.status(403).json({ error: 'You do not have permission to view this receipt.' });
      return;
    }

    const blob = await getPaymentReceiptFromFirestore(submissionId);
    if (!blob) {
      res.status(404).json({ error: 'Uploaded receipt file not found in cloud storage.' });
      return;
    }
    res.json({
      submissionId: blob.submissionId,
      fileName: blob.fileName,
      mimeType: blob.mimeType,
      sizeBytes: blob.sizeBytes,
      dataUrl: blob.dataUrl,
    });
  });

  app.post('/api/billing/reminders', async (req, res) => {
    const authCheck = await requireFirebaseUserForBilling(req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const store = readPlatformStore();
    const codeHint = typeof body.institutionCode === 'string' ? body.institutionCode.trim() : '';
    const centre = findCentreForOwnerEmail(store, authCheck.email, codeHint);
    if (!centre) {
      res.status(404).json({ error: 'No registered tuition centre found for your account email.' });
      return;
    }
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 400) : '';
    const dueDate = typeof body.dueDate === 'string' && isValidIsoDate(body.dueDate.trim())
      ? body.dueDate.trim()
      : centre.renewalDate;
    if (!title) {
      res.status(400).json({ error: 'Reminder title is required.' });
      return;
    }
    const reminder: StoredPaymentReminder = {
      id: `prem-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      centreId: centre.id,
      title,
      message: message || `Reminder for monthly subscription due on ${dueDate}.`,
      dueDate,
      createdBy: 'owner',
      createdAt: new Date().toISOString(),
    };
    store.paymentReminders = [reminder, ...store.paymentReminders].slice(0, 500);
    writePlatformStore(store);
    res.status(201).json(buildOwnerBillingPayload(store, centre));
  });

  app.patch('/api/billing/reminders/:id/ack', async (req, res) => {
    const authCheck = await requireFirebaseUserForBilling(req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const store = readPlatformStore();
    const reminder = store.paymentReminders.find((r) => r.id === req.params.id);
    if (!reminder) {
      res.status(404).json({ error: 'Reminder not found.' });
      return;
    }
    const centre = store.centres.find((c) => c.id === reminder.centreId);
    if (!centre || centre.email.trim().toLowerCase() !== authCheck.email) {
      res.status(403).json({ error: 'You do not have permission to update this reminder.' });
      return;
    }
    reminder.acknowledgedAt = new Date().toISOString();
    writePlatformStore(store);
    res.json(buildOwnerBillingPayload(store, centre));
  });

  app.patch('/api/billing/reminder-prefs', async (req, res) => {
    const authCheck = await requireFirebaseUserForBilling(req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const body = (req.body || {}) as { enabled?: unknown; daysBefore?: unknown; emailNote?: unknown; institutionCode?: unknown };
    const store = readPlatformStore();
    const codeHint = typeof body.institutionCode === 'string' ? body.institutionCode.trim() : '';
    const centre = findCentreForOwnerEmail(store, authCheck.email, codeHint);
    if (!centre) {
      res.status(404).json({ error: 'No registered tuition centre found for your account email.' });
      return;
    }
    const prev = centre.reminderPrefs || {
      enabled: true,
      daysBefore: store.billingConfig.reminderDaysBefore ?? DEFAULT_REMINDER_DAYS_BEFORE,
    };
    centre.reminderPrefs = {
      enabled: typeof body.enabled === 'boolean' ? body.enabled : prev.enabled,
      daysBefore:
        typeof body.daysBefore === 'number' && Number.isFinite(body.daysBefore)
          ? Math.max(1, Math.min(30, Math.round(body.daysBefore)))
          : prev.daysBefore,
      emailNote: typeof body.emailNote === 'string' ? body.emailNote.trim().slice(0, 160) : prev.emailNote,
    };
    writePlatformStore(store);
    res.json(buildOwnerBillingPayload(store, centre));
  });

  app.post('/api/owner/subscriptions/:id/review', requireOwnerSession, (req: AuthenticatedOwnerRequest, res) => {
    const submissionId = String(req.params.id || '').trim();
    const body = (req.body || {}) as {
      action?: unknown;
      rejectionReason?: unknown;
      nextRenewalDate?: unknown;
    };
    const action = body.action === 'approve' || body.action === 'reject' ? body.action : null;
    if (!action) {
      res.status(400).json({ error: 'Review action must be approve or reject.' });
      return;
    }
    const store = readPlatformStore();
    const submission = store.subscriptionSubmissions.find((s) => s.id === submissionId);
    if (!submission) {
      res.status(404).json({ error: 'Payment submission not found.' });
      return;
    }
    if (submission.status !== 'pending') {
      res.status(409).json({ error: `This submission has already been ${submission.status}.` });
      return;
    }
    const centre = store.centres.find((c) => c.id === submission.centreId);
    const nowIso = new Date().toISOString();
    submission.reviewedAt = nowIso;
    submission.reviewedBy = req.ownerUsername || 'Platform Owner';

    if (action === 'approve') {
      submission.status = 'approved';
      delete submission.rejectionReason;
      if (centre) {
        const nextDue =
          typeof body.nextRenewalDate === 'string' && isValidIsoDate(body.nextRenewalDate.trim())
            ? body.nextRenewalDate.trim()
            : computeNextRenewalDate(centre.renewalDate, submission.billingCycle, getSriLankaTodayIso());
        centre.renewalDate = nextDue;
        if (centre.status === 'pending' || centre.status === 'hold' || centre.status === 'suspended') {
          centre.status = 'active';
        }
        submission.approvedRenewalDate = nextDue;
        // Acknowledge older overdue reminders automatically once payment is approved
        for (const rem of store.paymentReminders) {
          if (rem.centreId === centre.id && !rem.acknowledgedAt) {
            rem.acknowledgedAt = nowIso;
          }
        }
        appendAudit(
          store,
          req.ownerUsername || 'Platform Owner',
          `Approved company payment ${formatLkrServer(submission.amount)} (Ref: ${submission.referenceNo}) → due ${nextDue}`,
          centre.name,
        );
      } else {
        appendAudit(
          store,
          req.ownerUsername || 'Platform Owner',
          `Approved company payment ${formatLkrServer(submission.amount)} (Ref: ${submission.referenceNo})`,
          submission.institutionName,
        );
      }
    } else {
      submission.status = 'rejected';
      submission.rejectionReason =
        typeof body.rejectionReason === 'string' && body.rejectionReason.trim()
          ? body.rejectionReason.trim().slice(0, 300)
          : 'Receipt could not be verified. Please upload a clearer slip or check the reference number.';
      if (centre) {
        store.paymentReminders = [
          {
            id: `prem-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
            centreId: centre.id,
            title: 'Payment Receipt Rejected',
            message: `Your receipt (Ref: ${submission.referenceNo}) was rejected: ${submission.rejectionReason}`,
            dueDate: centre.renewalDate,
            createdBy: 'platform' as const,
            createdAt: nowIso,
          },
          ...store.paymentReminders,
        ].slice(0, 500);
      }
      appendAudit(
        store,
        req.ownerUsername || 'Platform Owner',
        `Rejected payment receipt (Ref: ${submission.referenceNo}): ${submission.rejectionReason}`,
        submission.institutionName,
      );
    }

    writePlatformStore(store);
    res.json(store);
  });

  app.post('/api/owner/reminders', requireOwnerSession, (req: AuthenticatedOwnerRequest, res) => {
    const body = (req.body || {}) as { centreId?: unknown; title?: unknown; message?: unknown; dueDate?: unknown };
    const centreId = typeof body.centreId === 'string' ? body.centreId.trim() : '';
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : 'Monthly Payment Reminder';
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 400) : '';
    const store = readPlatformStore();
    const centre = store.centres.find((c) => c.id === centreId);
    if (!centre) {
      res.status(404).json({ error: 'Tuition centre not found.' });
      return;
    }
    const dueDate =
      typeof body.dueDate === 'string' && isValidIsoDate(body.dueDate.trim())
        ? body.dueDate.trim()
        : centre.renewalDate;
    const reminder: StoredPaymentReminder = {
      id: `prem-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      centreId: centre.id,
      title,
      message: message || `Your monthly subscription payment is due on ${dueDate}. Please transfer and upload your receipt to avoid restriction.`,
      dueDate,
      createdBy: 'platform',
      createdAt: new Date().toISOString(),
    };
    store.paymentReminders = [reminder, ...store.paymentReminders].slice(0, 500);
    appendAudit(store, req.ownerUsername || 'Platform Owner', `Sent payment reminder: ${title}`, centre.name);
    writePlatformStore(store);
    res.status(201).json(store);
  });

  app.delete('/api/owner/reminders/:id', requireOwnerSession, (req: AuthenticatedOwnerRequest, res) => {
    const store = readPlatformStore();
    store.paymentReminders = store.paymentReminders.filter((r) => r.id !== req.params.id);
    writePlatformStore(store);
    res.json(store);
  });

  app.post('/api/owner/announcements', requireOwnerSession, (req: AuthenticatedOwnerRequest, res) => {
    const body = req.body as { title?: unknown; body?: unknown; audience?: unknown };
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const message = typeof body.body === 'string' ? body.body.trim() : '';
    if (!title || !message) {
      res.status(400).json({ error: 'Title and announcement message are required.' });
      return;
    }
    const store = readPlatformStore();
    const item: StoredAnnouncement = {
      id: `pa-${Date.now()}`,
      title: title.slice(0, 140),
      body: message.slice(0, 1000),
      audience: typeof body.audience === 'string' && body.audience.trim() ? body.audience.trim().slice(0, 60) : 'All Centres',
      date: new Date().toISOString().slice(0, 10),
    };
    store.platformAnnouncements = [item, ...store.platformAnnouncements];
    appendAudit(store, req.ownerUsername || 'Platform Owner', 'Published announcement', item.title);
    writePlatformStore(store);
    res.status(201).json(store);
  });

  app.delete('/api/owner/announcements/:id', requireOwnerSession, (req: AuthenticatedOwnerRequest, res) => {
    const store = readPlatformStore();
    store.platformAnnouncements = store.platformAnnouncements.filter((a) => a.id !== req.params.id);
    writePlatformStore(store);
    res.json(store);
  });

  app.patch('/api/owner/support-config', requireOwnerSession, (req: AuthenticatedOwnerRequest, res) => {
    const body = req.body as Partial<StoredSupportConfig>;
    const store = readPlatformStore();
    if (typeof body.phone === 'string') store.supportConfig.phone = body.phone.trim().slice(0, 60);
    if (typeof body.whatsapp === 'string') store.supportConfig.whatsapp = body.whatsapp.trim().slice(0, 60);
    if (typeof body.email === 'string') store.supportConfig.email = body.email.trim().slice(0, 120);
    if (typeof body.note === 'string') store.supportConfig.note = body.note.trim().slice(0, 500);
    appendAudit(store, req.ownerUsername || 'Platform Owner', 'Updated Hold Screen support contact info', 'Support Config');
    writePlatformStore(store);
    res.json(store);
  });

  app.patch('/api/owner/preferences', requireOwnerSession, (req: AuthenticatedOwnerRequest, res) => {
    const body = req.body as Partial<StoredOwnerPreferences>;
    const store = readPlatformStore();
    const allowedThemes = ['auto', 'sapphire', 'emerald', 'amber', 'violet', 'crimson', 'ocean'];
    if (typeof body.preferredTheme === 'string' && allowedThemes.includes(body.preferredTheme)) {
      store.ownerPreferences.preferredTheme = body.preferredTheme;
    }
    if (body.preferredLanguage === 'en' || body.preferredLanguage === 'si' || body.preferredLanguage === 'ta') {
      store.ownerPreferences.preferredLanguage = body.preferredLanguage;
    }
    writePlatformStore(store);
    res.json({ ownerPreferences: store.ownerPreferences });
  });

  // --- Tenant Workspace Sync (Owner <-> Manager / Card Marker / Teacher) ---
  app.post('/api/workspace/sync', async (req, res) => {
    const body = req.body as {
      institutionKey?: unknown;
      mode?: 'push' | 'pull';
      settings?: Record<string, unknown>;
      branches?: Array<Record<string, unknown>>;
      teachers?: Array<Record<string, unknown>>;
      classes?: Array<Record<string, unknown>>;
      students?: Array<Record<string, unknown>>;
      attendance?: Array<Record<string, unknown>>;
      payments?: Array<Record<string, unknown>>;
      invoices?: Array<Record<string, unknown>>;
      cashHandovers?: Array<Record<string, unknown>>;
    };
    const key = typeof body.institutionKey === 'string' ? normalizeInstitutionKey(body.institutionKey) : '';
    if (!key) {
      res.status(400).json({ error: 'institutionKey is required.' });
      return;
    }

    const authCheck = await verifyInstitutionOwnerAccess(req, key);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const all = readWorkspaces();
    const ws = getOrCreateWorkspace(all, key);

    if (body.mode !== 'pull') {
      if (body.settings && typeof body.settings === 'object') ws.settings = body.settings;
      if (Array.isArray(body.branches)) ws.branches = body.branches;
      if (Array.isArray(body.teachers)) ws.teachers = body.teachers;
      if (Array.isArray(body.classes)) ws.classes = body.classes;
      if (Array.isArray(body.students)) ws.students = body.students;
      if (Array.isArray(body.invoices)) ws.invoices = body.invoices;

      // Merge attendance, payments, and handovers by ID so marker-added entries are never overwritten
      const mergeById = (
        existing: Array<Record<string, unknown>>,
        incoming: Array<Record<string, unknown>>,
      ) => {
        const map = new Map<string, Record<string, unknown>>();
        for (const item of incoming) {
          if (item && item.id) map.set(String(item.id), item);
        }
        for (const item of existing) {
          if (item && item.id && !map.has(String(item.id))) {
            map.set(String(item.id), item);
          }
        }
        return Array.from(map.values());
      };

      if (Array.isArray(body.attendance)) ws.attendance = mergeById(ws.attendance, body.attendance);
      if (Array.isArray(body.payments)) ws.payments = mergeById(ws.payments, body.payments);
      if (Array.isArray(body.cashHandovers)) ws.cashHandovers = mergeById(ws.cashHandovers, body.cashHandovers);
      ws.updatedAt = new Date().toISOString();
      writeWorkspaces(all);
    }

    res.json({ workspace: ws });
  });

  // --- Institution Owner: Manage Manager, Teacher & Card Marker Login Accounts ---
  app.get('/api/staff/accounts', async (req, res) => {
    const key = typeof req.query.institutionKey === 'string' ? normalizeInstitutionKey(req.query.institutionKey) : '';
    if (!key) {
      res.status(400).json({ error: 'institutionKey query parameter is required.' });
      return;
    }
    const authCheck = await verifyInstitutionOwnerAccess(req, key);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const aliases = collectInstitutionAliases(key, authCheck.email);
    const accounts = readStaffAccounts()
      .filter((a) => aliases.has(normalizeInstitutionKey(a.institutionKey)))
      .map(sanitizeStaffAccount);
    res.json({ accounts });
  });

  app.get('/api/staff/security-logs', async (req, res) => {
    const key = typeof req.query.institutionKey === 'string' ? normalizeInstitutionKey(req.query.institutionKey) : '';
    if (!key) {
      res.status(400).json({ error: 'institutionKey query parameter is required.' });
      return;
    }
    const authCheck = await verifyInstitutionOwnerAccess(req, key);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const aliases = collectInstitutionAliases(key, authCheck.email);
    const logs = readStaffSecurityLogs()
      .filter((l) => aliases.has(normalizeInstitutionKey(l.institutionKey)))
      .slice(0, 120);
    res.json({ logs });
  });

  app.post('/api/staff/accounts', async (req, res) => {
    const body = req.body as {
      institutionKey?: unknown;
      username?: unknown;
      pinOrPassword?: unknown;
      displayName?: unknown;
      role?: unknown;
      teacherId?: unknown;
      assignedClassIds?: unknown;
      branchId?: unknown;
      phone?: unknown;
      deviceLockEnabled?: unknown;
      allowedStartTime?: unknown;
      allowedEndTime?: unknown;
    };
    const institutionKey = typeof body.institutionKey === 'string' ? normalizeInstitutionKey(body.institutionKey) : '';
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const secret = typeof body.pinOrPassword === 'string' ? body.pinOrPassword.trim() : '';
    const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
    const role =
      body.role === 'teacher'
        ? 'teacher'
        : body.role === 'card_marker'
        ? 'card_marker'
        : body.role === 'manager'
        ? 'manager'
        : null;

    if (!institutionKey) {
      res.status(400).json({ error: 'Institution key is required.' });
      return;
    }
    const authCheck = await verifyInstitutionOwnerAccess(req, institutionKey);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    if (!role) {
      res.status(400).json({ error: 'Role must be manager, teacher, or card_marker.' });
      return;
    }
    if (username.length < 3 || username.length > 40 || !/^[a-z0-9._-]+$/.test(username)) {
      res.status(400).json({ error: 'Username must be 3–40 characters (letters, numbers, dot, dash, underscore).' });
      return;
    }
    if (secret.length < 6 || secret.length > 64) {
      res.status(400).json({ error: 'For better security, PIN / Password must be at least 6 characters.' });
      return;
    }
    if (!displayName) {
      res.status(400).json({ error: 'Display name is required.' });
      return;
    }

    const aliases = collectInstitutionAliases(institutionKey, authCheck.email);
    const accounts = readStaffAccounts();
    const conflict = accounts.find(
      (a) => aliases.has(normalizeInstitutionKey(a.institutionKey)) && a.username === username,
    );
    if (conflict) {
      res.status(409).json({ error: 'That username is already used in your institution.' });
      return;
    }

    const startTime =
      typeof body.allowedStartTime === 'string' && /^\d{2}:\d{2}$/.test(body.allowedStartTime.trim())
        ? body.allowedStartTime.trim()
        : '';
    const endTime =
      typeof body.allowedEndTime === 'string' && /^\d{2}:\d{2}$/.test(body.allowedEndTime.trim())
        ? body.allowedEndTime.trim()
        : '';

    const { salt, hash } = hashStaffPassword(secret);
    const created: StoredStaffAccount = {
      id: `stfa-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      institutionKey,
      username,
      displayName: displayName.slice(0, 120),
      role,
      passwordSalt: salt,
      passwordHash: hash,
      teacherId: typeof body.teacherId === 'string' && body.teacherId.trim() ? body.teacherId.trim() : undefined,
      assignedClassIds: Array.isArray(body.assignedClassIds)
        ? body.assignedClassIds.map((c) => String(c)).filter(Boolean)
        : [],
      branchId: typeof body.branchId === 'string' && body.branchId.trim() ? body.branchId.trim() : undefined,
      phone: typeof body.phone === 'string' ? body.phone.trim().slice(0, 40) : '',
      status: 'active',
      preferredTheme: role === 'teacher' ? 'emerald' : role === 'manager' ? 'sapphire' : 'ocean',
      preferredLanguage: 'en',
      deviceLockEnabled: body.deviceLockEnabled !== false,
      approvedDevices: [],
      allowedStartTime: startTime,
      allowedEndTime: endTime,
      failedAttempts: 0,
      lockedUntil: null,
      lastLoginAt: null,
      lastLoginDevice: null,
      createdAt: new Date().toISOString(),
    };

    accounts.unshift(created);
    writeStaffAccounts(accounts);
    appendStaffSecurityLog({
      institutionKey,
      accountId: created.id,
      username: created.username,
      role: created.role,
      event: 'ACCOUNT_CREATED',
      detail: `Created ${created.role.replace('_', ' ')} account (${created.deviceLockEnabled ? 'Device Lock ON' : 'Device Lock OFF'})`,
      ip: getClientIp(req),
    });
    res.status(201).json({ account: sanitizeStaffAccount(created) });
  });

  app.patch('/api/staff/accounts/:id', async (req, res) => {
    const accountId = req.params.id;
    const body = req.body as {
      displayName?: unknown;
      pinOrPassword?: unknown;
      assignedClassIds?: unknown;
      branchId?: unknown;
      phone?: unknown;
      status?: unknown;
      teacherId?: unknown;
      role?: unknown;
      deviceLockEnabled?: unknown;
      allowedStartTime?: unknown;
      allowedEndTime?: unknown;
      unlock?: unknown;
      deviceAction?: { deviceId?: string; action?: 'approve' | 'block' | 'remove' };
    };
    const accounts = readStaffAccounts();
    const target = accounts.find((a) => a.id === accountId);
    if (!target) {
      res.status(404).json({ error: 'Staff account not found.' });
      return;
    }

    const authCheck = await verifyInstitutionOwnerAccess(req, target.institutionKey);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const revokeSessionsForAccount = (deviceIdOnly?: string) => {
      let changed = false;
      for (const [sid, sess] of activeStaffSessions.entries()) {
        if (sess.accountId === target.id && (!deviceIdOnly || sess.deviceId === deviceIdOnly)) {
          activeStaffSessions.delete(sid);
          changed = true;
        }
      }
      if (changed) saveSessionMap(STAFF_SESSIONS_FILE, activeStaffSessions);
    };

    if (typeof body.displayName === 'string' && body.displayName.trim()) {
      target.displayName = body.displayName.trim().slice(0, 120);
    }
    if (body.role === 'manager' || body.role === 'teacher' || body.role === 'card_marker') {
      target.role = body.role;
      revokeSessionsForAccount();
    }
    if (Array.isArray(body.assignedClassIds)) {
      target.assignedClassIds = body.assignedClassIds.map((c) => String(c)).filter(Boolean);
    }
    if (typeof body.branchId === 'string') {
      target.branchId = body.branchId.trim() || undefined;
    }
    if (typeof body.teacherId === 'string') {
      target.teacherId = body.teacherId.trim() || undefined;
    }
    if (typeof body.phone === 'string') {
      target.phone = body.phone.trim().slice(0, 40);
    }
    if (typeof body.deviceLockEnabled === 'boolean') {
      target.deviceLockEnabled = body.deviceLockEnabled;
    }
    if (typeof body.allowedStartTime === 'string') {
      target.allowedStartTime = /^\d{2}:\d{2}$/.test(body.allowedStartTime.trim()) ? body.allowedStartTime.trim() : '';
    }
    if (typeof body.allowedEndTime === 'string') {
      target.allowedEndTime = /^\d{2}:\d{2}$/.test(body.allowedEndTime.trim()) ? body.allowedEndTime.trim() : '';
    }
    if (body.unlock === true) {
      target.failedAttempts = 0;
      target.lockedUntil = null;
      appendStaffSecurityLog({
        institutionKey: target.institutionKey,
        accountId: target.id,
        username: target.username,
        role: target.role,
        event: 'ACCOUNT_UNLOCKED',
        detail: 'Account unlocked manually by institution owner.',
        ip: getClientIp(req),
      });
    }
    if (body.deviceAction && typeof body.deviceAction.deviceId === 'string') {
      const devId = body.deviceAction.deviceId;
      const action = body.deviceAction.action;
      if (!Array.isArray(target.approvedDevices)) target.approvedDevices = [];
      const dev = target.approvedDevices.find((d) => d.deviceId === devId);
      if (action === 'approve' && dev) {
        dev.status = 'approved';
        dev.requestCode = undefined;
        dev.lastSeenAt = new Date().toISOString();
        appendStaffSecurityLog({
          institutionKey: target.institutionKey,
          accountId: target.id,
          username: target.username,
          role: target.role,
          event: 'DEVICE_APPROVED',
          detail: `Approved trusted device: ${dev.label}`,
          deviceLabel: dev.label,
          ip: getClientIp(req),
        });
      } else if (action === 'block' && dev) {
        dev.status = 'blocked';
        dev.requestCode = undefined;
        revokeSessionsForAccount(devId);
        appendStaffSecurityLog({
          institutionKey: target.institutionKey,
          accountId: target.id,
          username: target.username,
          role: target.role,
          event: 'DEVICE_BLOCKED',
          detail: `Blocked & logged out device: ${dev.label}`,
          deviceLabel: dev.label,
          ip: getClientIp(req),
        });
      } else if (action === 'remove') {
        const removed = target.approvedDevices.find((d) => d.deviceId === devId);
        target.approvedDevices = target.approvedDevices.filter((d) => d.deviceId !== devId);
        revokeSessionsForAccount(devId);
        if (removed) {
          appendStaffSecurityLog({
            institutionKey: target.institutionKey,
            accountId: target.id,
            username: target.username,
            role: target.role,
            event: 'DEVICE_BLOCKED',
            detail: `Removed device: ${removed.label}`,
            deviceLabel: removed.label,
            ip: getClientIp(req),
          });
        }
      }
    }
    if (body.status === 'active' || body.status === 'disabled') {
      target.status = body.status;
      if (body.status === 'disabled') {
        revokeSessionsForAccount();
        appendStaffSecurityLog({
          institutionKey: target.institutionKey,
          accountId: target.id,
          username: target.username,
          role: target.role,
          event: 'ACCOUNT_DISABLED',
          detail: 'Account disabled and active sessions terminated.',
          ip: getClientIp(req),
        });
      }
    }
    if (typeof body.pinOrPassword === 'string' && body.pinOrPassword.trim().length > 0) {
      if (body.pinOrPassword.trim().length < 6) {
        res.status(400).json({ error: 'New PIN / Password must be at least 6 characters.' });
        return;
      }
      const { salt, hash } = hashStaffPassword(body.pinOrPassword.trim());
      target.passwordSalt = salt;
      target.passwordHash = hash;
      target.failedAttempts = 0;
      target.lockedUntil = null;
      revokeSessionsForAccount();
      appendStaffSecurityLog({
        institutionKey: target.institutionKey,
        accountId: target.id,
        username: target.username,
        role: target.role,
        event: 'PIN_CHANGED',
        detail: 'PIN / Password reset by owner; all previous sessions logged out.',
        ip: getClientIp(req),
      });
    }
    writeStaffAccounts(accounts);
    res.json({ account: sanitizeStaffAccount(target) });
  });

  app.delete('/api/staff/accounts/:id', async (req, res) => {
    const accountId = req.params.id;
    const accounts = readStaffAccounts();
    const target = accounts.find((a) => a.id === accountId);
    if (!target) {
      res.status(404).json({ error: 'Staff account not found.' });
      return;
    }
    const authCheck = await verifyInstitutionOwnerAccess(req, target.institutionKey);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const next = accounts.filter((a) => a.id !== accountId);
    writeStaffAccounts(next);
    let changed = false;
    for (const [sid, sess] of activeStaffSessions.entries()) {
      if (sess.accountId === accountId) {
        activeStaffSessions.delete(sid);
        changed = true;
      }
    }
    if (changed) saveSessionMap(STAFF_SESSIONS_FILE, activeStaffSessions);
    res.json({ ok: true });
  });

  // --- Dedicated Staff Login (Manager, Teacher & Card Marker) with Device Lock + Brute-Force Protection ---
  app.post('/api/staff/login', (req, res) => {
    if (!checkRateLimit(req, 'staff-login', 30)) {
      res.status(429).json({ error: 'Too many login attempts. Please wait a few minutes.' });
      return;
    }
    const body = req.body as {
      username?: unknown;
      password?: unknown;
      institutionCode?: unknown;
      deviceId?: unknown;
      deviceLabel?: unknown;
    };
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password.trim() : '';
    const instInput = typeof body.institutionCode === 'string' ? body.institutionCode.trim().toLowerCase() : '';
    const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim().slice(0, 64) : '';
    const deviceLabel = typeof body.deviceLabel === 'string' && body.deviceLabel.trim()
      ? body.deviceLabel.trim().slice(0, 80)
      : 'Unknown Device';
    const ip = getClientIp(req);

    if (!username || !password) {
      res.status(400).json({ error: 'Enter both username and PIN / password.' });
      return;
    }

    const store = readPlatformStore();
    const accounts = readStaffAccounts();
    const matchedCentre = instInput ? findCentreByKey(store, instInput) : undefined;
    const candidates = accounts.filter((a) => {
      if (a.username !== username) return false;
      if (!instInput) return true;
      return (
        a.institutionKey === instInput ||
        (matchedCentre &&
          (a.institutionKey === matchedCentre.email.toLowerCase() ||
            a.institutionKey === matchedCentre.id.toLowerCase()))
      );
    });

    if (candidates.length === 0) {
      res.status(401).json({ error: 'Invalid username or PIN / password.' });
      return;
    }

    // Check if single matching username is currently locked
    const single = candidates.length === 1 ? candidates[0] : undefined;
    if (single && single.lockedUntil && new Date(single.lockedUntil).getTime() > Date.now()) {
      const minsLeft = Math.max(1, Math.ceil((new Date(single.lockedUntil).getTime() - Date.now()) / 60000));
      res.status(423).json({
        locked: true,
        error: `Account temporarily locked after repeated wrong attempts. Try again in ${minsLeft} min or ask the owner to unlock.`,
      });
      return;
    }

    const matched = candidates.find((a) => verifyStaffPassword(password, a.passwordSalt, a.passwordHash));
    if (!matched) {
      if (single) {
        single.failedAttempts = (single.failedAttempts || 0) + 1;
        if (single.failedAttempts >= 5) {
          single.lockedUntil = new Date(Date.now() + 15 * 60 * 1000).toISOString();
          appendStaffSecurityLog({
            institutionKey: single.institutionKey,
            accountId: single.id,
            username: single.username,
            role: single.role,
            event: 'ACCOUNT_LOCKED',
            detail: `Locked for 15 min after ${single.failedAttempts} failed login attempts.`,
            deviceLabel,
            ip,
          });
        } else {
          appendStaffSecurityLog({
            institutionKey: single.institutionKey,
            accountId: single.id,
            username: single.username,
            role: single.role,
            event: 'LOGIN_FAILED',
            detail: `Wrong password attempt (${single.failedAttempts}/5).`,
            deviceLabel,
            ip,
          });
        }
        writeStaffAccounts(accounts);
      }
      res.status(401).json({ error: 'Invalid username or PIN / password.' });
      return;
    }

    if (matched.lockedUntil && new Date(matched.lockedUntil).getTime() > Date.now()) {
      const minsLeft = Math.max(1, Math.ceil((new Date(matched.lockedUntil).getTime() - Date.now()) / 60000));
      res.status(423).json({
        locked: true,
        error: `Account temporarily locked. Try again in ${minsLeft} min or ask the owner to unlock.`,
      });
      return;
    }

    if (matched.status !== 'active') {
      res.status(403).json({ error: 'This staff account has been disabled by the institution owner.' });
      return;
    }

    const centre = findCentreByKey(store, matched.institutionKey);
    if (centre && centre.status !== 'active') {
      res.status(403).json({
        hold: true,
        error: 'Your institution account is on hold pending Platform Owner activation.',
        institution: {
          id: centre.id,
          institutionCode: centre.institutionCode || centre.id,
          name: centre.name,
          status: centre.status,
        },
        supportConfig: store.supportConfig,
      });
      return;
    }

    // Shift hours enforcement (Sri Lanka time)
    if (!isWithinShiftWindow(matched.allowedStartTime, matched.allowedEndTime)) {
      appendStaffSecurityLog({
        institutionKey: matched.institutionKey,
        accountId: matched.id,
        username: matched.username,
        role: matched.role,
        event: 'OUTSIDE_SHIFT',
        detail: `Login blocked outside allowed hours (${matched.allowedStartTime}–${matched.allowedEndTime}).`,
        deviceLabel,
        ip,
      });
      res.status(403).json({
        disabled: true,
        error: `Login allowed only during your shift hours (${matched.allowedStartTime}–${matched.allowedEndTime}).`,
      });
      return;
    }

    // Trusted Device Lock: prevents anyone (e.g., students) who saw credentials from signing in on an unapproved device
    if (matched.deviceLockEnabled !== false) {
      if (!deviceId) {
        res.status(403).json({
          disabled: true,
          error: 'Device verification required. Please enable browser storage and try again.',
        });
        return;
      }
      if (!Array.isArray(matched.approvedDevices)) matched.approvedDevices = [];
      let dev = matched.approvedDevices.find((d) => d.deviceId === deviceId);
      const nowIso = new Date().toISOString();
      if (!dev) {
        const requestCode = String(100000 + crypto.randomInt(0, 900000));
        dev = {
          deviceId,
          label: deviceLabel,
          status: 'pending',
          requestCode,
          firstSeenAt: nowIso,
          lastSeenAt: nowIso,
          lastIp: ip,
        };
        matched.approvedDevices = [dev, ...matched.approvedDevices].slice(0, 15);
        matched.failedAttempts = 0;
        matched.lockedUntil = null;
        writeStaffAccounts(accounts);
        appendStaffSecurityLog({
          institutionKey: matched.institutionKey,
          accountId: matched.id,
          username: matched.username,
          role: matched.role,
          event: 'DEVICE_PENDING',
          detail: `New device blocked pending owner approval (Code: ${requestCode})`,
          deviceLabel,
          ip,
        });
        res.status(403).json({
          pendingDevice: true,
          requestCode,
          deviceLabel,
          error: `New device detected (${deviceLabel}). Ask the Institution Owner to approve request code ${requestCode} in Staff & Logins.`,
        });
        return;
      }
      dev.lastSeenAt = nowIso;
      dev.lastIp = ip;
      dev.label = deviceLabel;
      if (dev.status === 'blocked') {
        writeStaffAccounts(accounts);
        appendStaffSecurityLog({
          institutionKey: matched.institutionKey,
          accountId: matched.id,
          username: matched.username,
          role: matched.role,
          event: 'DEVICE_BLOCKED',
          detail: `Blocked device tried to sign in: ${deviceLabel}`,
          deviceLabel,
          ip,
        });
        res.status(403).json({
          disabled: true,
          error: 'This device has been blocked by the Institution Owner.',
        });
        return;
      }
      if (dev.status === 'pending') {
        if (!dev.requestCode) dev.requestCode = String(100000 + crypto.randomInt(0, 900000));
        writeStaffAccounts(accounts);
        res.status(403).json({
          pendingDevice: true,
          requestCode: dev.requestCode,
          deviceLabel,
          error: `Waiting for Institution Owner approval for ${deviceLabel} (Code: ${dev.requestCode}).`,
        });
        return;
      }
    }

    matched.failedAttempts = 0;
    matched.lockedUntil = null;
    matched.lastLoginAt = new Date().toISOString();
    matched.lastLoginDevice = deviceLabel;
    writeStaffAccounts(accounts);

    const sessionId = crypto.randomBytes(32).toString('base64url');
    const expiresAt = Date.now() + 8 * 60 * 60 * 1000;
    activeStaffSessions.set(sessionId, {
      accountId: matched.id,
      institutionKey: matched.institutionKey,
      role: matched.role,
      deviceId: matched.deviceLockEnabled !== false ? deviceId : undefined,
      expiresAt,
    });
    saveSessionMap(STAFF_SESSIONS_FILE, activeStaffSessions);

    appendStaffSecurityLog({
      institutionKey: matched.institutionKey,
      accountId: matched.id,
      username: matched.username,
      role: matched.role,
      event: 'LOGIN_OK',
      detail: `Signed in successfully (${matched.role.replace('_', ' ')})`,
      deviceLabel,
      ip,
    });

    const allWs = readWorkspaces();
    const ws = getOrCreateWorkspace(allWs, matched.institutionKey);

    res.json({
      sessionToken: signToken(sessionId),
      account: sanitizeStaffAccount(matched),
      institution: centre
        ? {
            id: centre.id,
            institutionCode: centre.institutionCode || centre.id,
            name: centre.name,
            status: centre.status,
          }
        : {
            id: matched.institutionKey,
            institutionCode: matched.institutionKey,
            name: String(ws.settings?.name || 'MyClass Institute'),
            status: 'active',
          },
      workspace: buildScopedWorkspaceForStaff(matched, ws),
      supportConfig: store.supportConfig,
    });
  });

  app.get('/api/staff/me', requireStaffSession, (req: AuthenticatedStaffRequest, res) => {
    const account = req.staffAccount!;
    const store = readPlatformStore();
    const centre = findCentreByKey(store, account.institutionKey);
    const allWs = readWorkspaces();
    const ws = getOrCreateWorkspace(allWs, account.institutionKey);
    res.json({
      account: sanitizeStaffAccount(account),
      institution: centre
        ? {
            id: centre.id,
            institutionCode: centre.institutionCode || centre.id,
            name: centre.name,
            status: centre.status,
          }
        : {
            id: account.institutionKey,
            institutionCode: account.institutionKey,
            name: String(ws.settings?.name || 'MyClass Institute'),
            status: 'active',
          },
      workspace: buildScopedWorkspaceForStaff(account, ws),
      supportConfig: store.supportConfig,
    });
  });

  app.post('/api/staff/preferences', requireStaffSession, (req: AuthenticatedStaffRequest, res) => {
    const body = req.body as { preferredTheme?: unknown; preferredLanguage?: unknown };
    const allowedThemes = ['auto', 'sapphire', 'emerald', 'amber', 'violet', 'crimson', 'ocean'];
    const accounts = readStaffAccounts();
    const target = accounts.find((a) => a.id === req.staffAccount!.id);
    if (!target) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    if (typeof body.preferredTheme === 'string' && allowedThemes.includes(body.preferredTheme)) {
      target.preferredTheme = body.preferredTheme;
    }
    if (body.preferredLanguage === 'en' || body.preferredLanguage === 'si' || body.preferredLanguage === 'ta') {
      target.preferredLanguage = body.preferredLanguage;
    }
    writeStaffAccounts(accounts);
    res.json({ account: sanitizeStaffAccount(target) });
  });

  app.post('/api/staff/logout', requireStaffSession, (req: AuthenticatedStaffRequest, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.slice('Bearer '.length).trim();
    const payload = verifySignedToken(token);
    if (payload) {
      activeStaffSessions.delete(payload);
      saveSessionMap(STAFF_SESSIONS_FILE, activeStaffSessions);
    }
    res.json({ ok: true });
  });

  // --- Card Marker & Manager Fast Operations ---
  app.post('/api/staff/marker/scan', requireStaffSession, (req: AuthenticatedStaffRequest, res) => {
    const account = req.staffAccount!;
    if (account.role !== 'card_marker' && account.role !== 'manager') {
      res.status(403).json({ error: 'Card Marker or Manager role required.' });
      return;
    }
    const body = req.body as { studentId?: unknown; classId?: unknown; method?: unknown };
    const studentId = typeof body.studentId === 'string' ? body.studentId.trim() : '';
    const classId = typeof body.classId === 'string' ? body.classId.trim() : '';
    const method = typeof body.method === 'string' ? body.method : 'QR';
    if (!studentId || !classId) {
      res.status(400).json({ error: 'studentId and classId are required.' });
      return;
    }

    const allWs = readWorkspaces();
    const ws = getOrCreateWorkspace(allWs, account.institutionKey);
    const studentExists = ws.students.some((s) => String(s.id) === studentId);
    const classExists = ws.classes.some((c) => String(c.id) === classId);
    if (!studentExists) {
      res.status(404).json({ error: 'Student not found in this institute. Please sync data.' });
      return;
    }
    if (!classExists) {
      res.status(404).json({ error: 'Selected class not found. Please sync data.' });
      return;
    }
    const slDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Colombo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const slTimeRaw = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Colombo',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());
    const slTime = slTimeRaw.startsWith('24:') ? `00:${slTimeRaw.slice(3)}` : slTimeRaw;
    const dup = ws.attendance.some(
      (a) => String(a.studentId) === studentId && String(a.classId) === classId && String(a.date) === slDate,
    );
    if (dup) {
      res.status(409).json({ duplicate: true, error: 'Already scanned for this class today.' });
      return;
    }

    const record = {
      id: `att-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      studentId,
      classId,
      date: slDate,
      time: slTime,
      status: 'present',
      method,
      station: account.displayName,
    };
    ws.attendance = [record, ...ws.attendance];
    ws.updatedAt = new Date().toISOString();
    writeWorkspaces(allWs);
    res.status(201).json({ record, workspace: buildScopedWorkspaceForStaff(account, ws) });
  });

  app.post('/api/staff/marker/pay', requireStaffSession, (req: AuthenticatedStaffRequest, res) => {
    const account = req.staffAccount!;
    if (account.role !== 'card_marker' && account.role !== 'manager') {
      res.status(403).json({ error: 'Card Marker or Manager role required.' });
      return;
    }
    const body = req.body as {
      studentId?: unknown;
      classId?: unknown;
      method?: unknown;
      markAttendance?: unknown;
      amount?: unknown;
    };
    const studentId = typeof body.studentId === 'string' ? body.studentId.trim() : '';
    const classId = typeof body.classId === 'string' ? body.classId.trim() : '';
    if (!studentId || !classId) {
      res.status(400).json({ error: 'studentId and classId are required.' });
      return;
    }

    const allWs = readWorkspaces();
    const ws = getOrCreateWorkspace(allWs, account.institutionKey);
    const cls = ws.classes.find((c) => String(c.id) === classId);
    if (!cls) {
      res.status(404).json({ error: 'Selected class was not found. Please sync data and try again.' });
      return;
    }
    const configuredFee = Math.max(0, Number(cls.monthlyFee) || 0);
    const requestedAmount = Number(body.amount);
    const lockedAmount =
      configuredFee > 0
        ? configuredFee
        : Number.isFinite(requestedAmount) && requestedAmount > 0
        ? Math.round(requestedAmount)
        : 0;
    if (lockedAmount <= 0) {
      res.status(400).json({ error: 'Enter a valid payment amount (LKR) for this class.' });
      return;
    }

    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Colombo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const currentMonth = today.slice(0, 7);
    const alreadyPaid = ws.payments.some(
      (p) =>
        String(p.studentId) === studentId &&
        String(p.classId) === classId &&
        String(p.month) === currentMonth &&
        String(p.status) === 'completed',
    );
    if (alreadyPaid) {
      res.status(409).json({ alreadyPaid: true, error: 'Already paid for this class this month.' });
      return;
    }

    const rawPayTime = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Colombo',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());
    const nowTime = rawPayTime.startsWith('24:') ? `00:${rawPayTime.slice(3)}` : rawPayTime;
    const receiptNo = `REC-${1001 + ws.payments.length}`;
    const payment = {
      id: `pay-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      receiptNo,
      studentId,
      classId,
      category: 'Monthly',
      month: currentMonth,
      amount: lockedAmount,
      discount: 0,
      method: body.method === 'Card' || body.method === 'Bank Transfer' ? body.method : 'Cash',
      status: 'completed',
      cashierName: account.displayName,
      branchId: account.branchId || String(cls.branchId || ''),
      date: today,
      time: nowTime,
      note: 'Scan & Pay counter',
    };
    ws.payments = [payment, ...ws.payments];

    let attendanceRecord = null;
    if (body.markAttendance) {
      const dup = ws.attendance.some(
        (a) => String(a.studentId) === studentId && String(a.classId) === classId && String(a.date) === today,
      );
      if (!dup) {
        attendanceRecord = {
          id: `att-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          studentId,
          classId,
          date: today,
          time: nowTime,
          status: 'present',
          method: 'QR',
          station: account.displayName,
        };
        ws.attendance = [attendanceRecord, ...ws.attendance];
      }
    }

    ws.updatedAt = new Date().toISOString();
    writeWorkspaces(allWs);
    res.status(201).json({
      payment,
      attendanceRecord,
      workspace: buildScopedWorkspaceForStaff(account, ws),
    });
  });

  app.post('/api/staff/marker/undo', requireStaffSession, (req: AuthenticatedStaffRequest, res) => {
    const account = req.staffAccount!;
    if (account.role !== 'card_marker' && account.role !== 'manager') {
      res.status(403).json({ error: 'Card Marker or Manager role required.' });
      return;
    }
    const body = req.body as { type?: unknown; id?: unknown };
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    const allWs = readWorkspaces();
    const ws = getOrCreateWorkspace(allWs, account.institutionKey);
    if (body.type === 'attendance') {
      ws.attendance = ws.attendance.filter((a) => String(a.id) !== id);
    } else if (body.type === 'payment') {
      ws.payments = ws.payments.filter((p) => String(p.id) !== id);
    }
    ws.updatedAt = new Date().toISOString();
    writeWorkspaces(allWs);
    res.json({ ok: true, workspace: buildScopedWorkspaceForStaff(account, ws) });
  });

  app.post('/api/staff/marker/handover', requireStaffSession, (req: AuthenticatedStaffRequest, res) => {
    const account = req.staffAccount!;
    if (account.role !== 'card_marker' && account.role !== 'manager') {
      res.status(403).json({ error: 'Card Marker or Manager role required.' });
      return;
    }
    const body = req.body as {
      openedAt?: unknown;
      totalCash?: unknown;
      receiptCount?: unknown;
      classBreakdown?: unknown;
      notes?: unknown;
    };
    const allWs = readWorkspaces();
    const ws = getOrCreateWorkspace(allWs, account.institutionKey);
    const today = new Date().toISOString().slice(0, 10);
    const handover = {
      id: `ho-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      markerAccountId: account.id,
      markerName: account.displayName,
      date: today,
      openedAt: typeof body.openedAt === 'string' ? body.openedAt : '08:00',
      closedAt: new Date().toTimeString().slice(0, 5),
      totalCash: Math.max(0, Number(body.totalCash) || 0),
      receiptCount: Math.max(0, Number(body.receiptCount) || 0),
      classBreakdown: Array.isArray(body.classBreakdown) ? body.classBreakdown : [],
      notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 400) : '',
    };
    ws.cashHandovers = [handover, ...ws.cashHandovers];
    ws.updatedAt = new Date().toISOString();
    writeWorkspaces(allWs);
    res.status(201).json({ handover, workspace: buildScopedWorkspaceForStaff(account, ws) });
  });

  // --- Branch Manager Delegated Operations (Students, Classes, Teachers) ---
  app.post('/api/staff/manager/students', requireStaffSession, (req: AuthenticatedStaffRequest, res) => {
    const account = req.staffAccount!;
    if (account.role !== 'manager') {
      res.status(403).json({ error: 'Manager role required.' });
      return;
    }
    const body = req.body as {
      id?: unknown;
      name?: unknown;
      school?: unknown;
      grade?: unknown;
      phone?: unknown;
      parentName?: unknown;
      parentPhone?: unknown;
      parentEmail?: unknown;
      address?: unknown;
      branchId?: unknown;
      enrolledClassIds?: unknown;
      scholarshipDiscountPercent?: unknown;
      freeCard?: unknown;
    };
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const school = typeof body.school === 'string' ? body.school.trim() : '';
    const parentName = typeof body.parentName === 'string' ? body.parentName.trim() : '';
    if (!name || !school || !parentName) {
      res.status(400).json({ error: 'Student name, school, and parent/guardian name are required.' });
      return;
    }

    const allWs = readWorkspaces();
    const ws = getOrCreateWorkspace(allWs, account.institutionKey);
    const chosenBranchId = '';
    const settingsObj = ws.settings as Record<string, unknown>;
    const explicitPrefix = String(settingsObj?.studentIdPrefix || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 10);
    const instCodePrefix = String(settingsObj?.institutionCode || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 10);
    const rawName = String(settingsObj?.name || '').trim();
    const safeName = rawName.toLowerCase() === 'myclass institute' ? '' : rawName;
    const fallbackRaw = String(settingsObj?.district || safeName || 'MC')
      .replace(/[^a-zA-Z0-9]/g, '')
      .toUpperCase()
      .slice(0, 3);
    const branchCodeRaw = explicitPrefix || instCodePrefix || fallbackRaw || 'MC';

    const existingId = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : '';
    const existing = existingId ? ws.students.find((s) => String(s.id) === existingId) : undefined;
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Colombo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const year = Number(today.slice(0, 4));
    const enrolledClassIds = Array.isArray(body.enrolledClassIds)
      ? body.enrolledClassIds.map((c) => String(c)).filter(Boolean)
      : [];

    if (existing) {
      Object.assign(existing, {
        name: name.slice(0, 120),
        school: school.slice(0, 120),
        grade: typeof body.grade === 'string' && body.grade.trim() ? body.grade.trim() : String(existing.grade || 'Grade 10'),
        phone: typeof body.phone === 'string' ? body.phone.trim().slice(0, 40) : String(existing.phone || ''),
        parentName: parentName.slice(0, 120),
        parentPhone: typeof body.parentPhone === 'string' ? body.parentPhone.trim().slice(0, 40) : String(existing.parentPhone || ''),
        parentEmail: typeof body.parentEmail === 'string' ? body.parentEmail.trim().slice(0, 120) : String(existing.parentEmail || ''),
        address: typeof body.address === 'string' ? body.address.trim().slice(0, 200) : String(existing.address || ''),
        branchId: chosenBranchId,
        enrolledClassIds,
        scholarshipDiscountPercent: Math.min(100, Math.max(0, Number(body.scholarshipDiscountPercent) || 0)),
        freeCard: Boolean(body.freeCard),
      });
      ws.updatedAt = new Date().toISOString();
      writeWorkspaces(allWs);
      res.json({ student: existing, workspace: buildScopedWorkspaceForStaff(account, ws) });
      return;
    }

    const usedIds = new Set(ws.students.map((s) => String(s.id || '').trim().toLowerCase()));
    const usedNums = new Set<number>();
    let maxSeq = 0;
    for (const s of ws.students) {
      const m = String(s.id || '').trim().match(/(\d+)$/);
      const n = m ? parseInt(m[1], 10) : 0;
      if (Number.isFinite(n) && n > 0) {
        usedNums.add(n);
        if (n > maxSeq) maxSeq = n;
      }
    }
    let nextSeq = maxSeq + 1;
    while (usedNums.has(nextSeq) || usedIds.has(`mc-${branchCodeRaw.toLowerCase()}-${String(nextSeq).padStart(4, '0')}`)) {
      nextSeq += 1;
    }
    const newId = `MC-${branchCodeRaw}-${String(nextSeq).padStart(4, '0')}`;
    const randChars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let tok = '';
    for (let i = 0; i < 12; i++) {
      tok += randChars[crypto.randomInt(0, randChars.length)];
      if (i === 3 || i === 7) tok += '-';
    }

    const newStudent = {
      id: newId,
      name: name.slice(0, 120),
      photoUrl: '',
      dob: '',
      school: school.slice(0, 120),
      grade: typeof body.grade === 'string' && body.grade.trim() ? body.grade.trim() : 'Grade 10',
      address: typeof body.address === 'string' ? body.address.trim().slice(0, 200) : '',
      phone: typeof body.phone === 'string' ? body.phone.trim().slice(0, 40) : (typeof body.parentPhone === 'string' ? body.parentPhone.trim().slice(0, 40) : ''),
      parentName: parentName.slice(0, 120),
      parentPhone: typeof body.parentPhone === 'string' ? body.parentPhone.trim().slice(0, 40) : '',
      parentEmail: typeof body.parentEmail === 'string' ? body.parentEmail.trim().slice(0, 120) : '',
      emergencyContact: typeof body.parentPhone === 'string' ? body.parentPhone.trim().slice(0, 40) : '',
      branchId: chosenBranchId,
      enrolledClassIds,
      registrationDate: today,
      status: 'active',
      cardToken: `QRK-${tok}`,
      cardStatus: 'active',
      cardExpiry: `${year + 1}-12-31`,
      scholarshipDiscountPercent: Math.min(100, Math.max(0, Number(body.scholarshipDiscountPercent) || 0)),
      freeCard: Boolean(body.freeCard),
      documents: ['Registration Form'],
    };

    ws.students = [newStudent, ...ws.students];
    ws.updatedAt = new Date().toISOString();
    writeWorkspaces(allWs);
    appendStaffSecurityLog({
      institutionKey: account.institutionKey,
      accountId: account.id,
      username: account.username,
      role: account.role,
      event: 'STUDENT_ADDED',
      detail: `Registered student ${newStudent.name} (${newStudent.id})`,
      ip: getClientIp(req),
    });
    res.status(201).json({ student: newStudent, workspace: buildScopedWorkspaceForStaff(account, ws) });
  });

  app.post('/api/staff/manager/classes', requireStaffSession, (req: AuthenticatedStaffRequest, res) => {
    const account = req.staffAccount!;
    if (account.role !== 'manager') {
      res.status(403).json({ error: 'Manager role required.' });
      return;
    }
    const body = req.body as {
      title?: unknown;
      subject?: unknown;
      grade?: unknown;
      teacherId?: unknown;
      branchId?: unknown;
      dayOfWeek?: unknown;
      startTime?: unknown;
      endTime?: unknown;
      monthlyFee?: unknown;
      capacity?: unknown;
      mode?: unknown;
    };
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title) {
      res.status(400).json({ error: 'Class title is required.' });
      return;
    }
    const allWs = readWorkspaces();
    const ws = getOrCreateWorkspace(allWs, account.institutionKey);
    const cls = {
      id: `cls-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      title: title.slice(0, 120),
      subject: typeof body.subject === 'string' && body.subject.trim() ? body.subject.trim() : 'General',
      grade: typeof body.grade === 'string' && body.grade.trim() ? body.grade.trim() : 'Grade 10',
      teacherId: typeof body.teacherId === 'string' ? body.teacherId.trim() : String(ws.teachers[0]?.id || ''),
      branchId: typeof body.branchId === 'string' && body.branchId.trim() ? body.branchId.trim() : account.branchId || String(ws.branches[0]?.id || ''),
      hallId: '',
      mode: body.mode === 'Online' || body.mode === 'Physical' ? body.mode : 'Hybrid',
      session: 'Morning',
      dayOfWeek: typeof body.dayOfWeek === 'string' ? body.dayOfWeek : 'Saturday',
      startTime: typeof body.startTime === 'string' ? body.startTime : '09:00',
      endTime: typeof body.endTime === 'string' ? body.endTime : '11:00',
      monthlyFee: Math.max(0, Number(body.monthlyFee) || 0),
      capacity: Math.max(1, Number(body.capacity) || 60),
      enrolledCount: 0,
      type: 'Regular',
      status: 'active',
      description: '',
      startDate: new Date().toISOString().slice(0, 10),
    };
    ws.classes = [cls, ...ws.classes];
    ws.updatedAt = new Date().toISOString();
    writeWorkspaces(allWs);
    appendStaffSecurityLog({
      institutionKey: account.institutionKey,
      accountId: account.id,
      username: account.username,
      role: account.role,
      event: 'CLASS_ADDED',
      detail: `Created class ${cls.title} (Rs. ${cls.monthlyFee})`,
      ip: getClientIp(req),
    });
    res.status(201).json({ classItem: cls, workspace: buildScopedWorkspaceForStaff(account, ws) });
  });

  app.post('/api/staff/manager/teachers', requireStaffSession, (req: AuthenticatedStaffRequest, res) => {
    const account = req.staffAccount!;
    if (account.role !== 'manager') {
      res.status(403).json({ error: 'Manager role required.' });
      return;
    }
    const body = req.body as {
      name?: unknown;
      subjects?: unknown;
      phone?: unknown;
      qualifications?: unknown;
    };
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) {
      res.status(400).json({ error: 'Teacher name is required.' });
      return;
    }
    const subjectsList = typeof body.subjects === 'string'
      ? body.subjects.split(',').map((s) => s.trim()).filter(Boolean)
      : [];
    const allWs = readWorkspaces();
    const ws = getOrCreateWorkspace(allWs, account.institutionKey);
    const teacher = {
      id: `tch-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      name: name.slice(0, 120),
      photoUrl: '',
      qualifications: typeof body.qualifications === 'string' ? body.qualifications.trim().slice(0, 120) : '',
      subjects: subjectsList.length > 0 ? subjectsList : ['General'],
      grades: [],
      phone: typeof body.phone === 'string' ? body.phone.trim().slice(0, 40) : '',
      email: '',
      branchIds: account.branchId ? [account.branchId] : (ws.branches[0] ? [String(ws.branches[0].id)] : []),
      commissionType: 'percentage',
      commissionValue: 70,
      attendanceRate: 100,
      status: 'active',
      joinedDate: new Date().toISOString().slice(0, 10),
    };
    ws.teachers = [teacher, ...ws.teachers];
    ws.updatedAt = new Date().toISOString();
    writeWorkspaces(allWs);
    appendStaffSecurityLog({
      institutionKey: account.institutionKey,
      accountId: account.id,
      username: account.username,
      role: account.role,
      event: 'TEACHER_ADDED',
      detail: `Registered teacher ${teacher.name}`,
      ip: getClientIp(req),
    });
    res.status(201).json({ teacher, workspace: buildScopedWorkspaceForStaff(account, ws) });
  });

  // --- Vite Dev Middleware / Production Static Serving ---
  if (process.env.NODE_ENV !== 'production') {
    const viteModule = await import('vite');
    const vite = await viteModule.createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MyClass server listening on port ${PORT}`);
  });
}

void startServer();
