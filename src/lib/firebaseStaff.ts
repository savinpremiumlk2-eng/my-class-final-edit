import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  signOut as firebaseSignOut,
  type Auth,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, firestore } from './firebase';
import { firebaseConfig } from './firebaseConfig';
import type {
  AppDatabase,
  CashHandover,
  Language,
  StaffAccount,
  StaffDevice,
  StaffRole,
  StaffSecurityLog,
  ThemePreference,
} from '../types';
import { enforceSlicePrimaryKeys, toFirestoreDocId } from '../utils/primaryKeys';

export interface CloudStaffAccount extends StaffAccount {
  ownerUid: string;
  institutionCode?: string;
  authUid: string;
  authEmail: string;
  authVersion: number;
}

export interface StaffIndexEntry {
  ownerUid: string;
  accountId: string;
  authUid: string;
  authEmail: string;
  institutionCode: string;
  username: string;
  role: StaffRole;
  status: 'active' | 'disabled';
}

export interface StaffUserBinding {
  ownerUid: string;
  accountId: string;
  username: string;
  displayName: string;
  role: StaffRole;
  status: 'active' | 'disabled';
  assignedClassIds: string[];
  branchId?: string;
  deviceLockEnabled: boolean;
}

export interface PublicCentreRecord {
  ownerUid: string;
  email: string;
  name: string;
  institutionCode: string;
  ownerName?: string;
  phone?: string;
  province?: string;
  district?: string;
  planId?: string;
  billingCycle?: 'monthly' | 'annual';
  status: 'active' | 'trial' | 'pending' | 'hold' | 'suspended';
  joinedDate?: string;
  renewalDate?: string;
}

function getSecondaryAuth(): Auth {
  const appName = 'myclass-staff-provisioner';
  const existing = getApps().find((a) => a.name === appName);
  const secondaryApp = existing || initializeApp(firebaseConfig, appName);
  return getAuth(secondaryApp);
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

export function isRulesPermissionError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const code = (err as { code?: string })?.code ?? '';
  return (
    code === 'permission-denied' ||
    msg.toLowerCase().includes('missing or insufficient permissions') ||
    msg.toLowerCase().includes('permission-denied')
  );
}

export function buildStaffAuthEmail(ownerUid: string, username: string, version: number): string {
  const cleanUser = username.trim().toLowerCase().replace(/[^a-z0-9]/g, '') || 'staff';
  const ownerTag = ownerUid.replace(/[^a-zA-Z0-9]/g, '').toLowerCase().slice(0, 8) || 'inst';
  return `mc_${cleanUser}_${ownerTag}_v${version}@staff.myclass.lk`;
}

function staffIndexDocKeys(username: string, institutionCode?: string): string[] {
  const u = username.trim().toLowerCase();
  const keys = [toFirestoreDocId(u)];
  const code = (institutionCode || '').trim().toLowerCase();
  if (code) {
    keys.push(toFirestoreDocId(`${code}__${u}`));
  }
  return Array.from(new Set(keys));
}

async function provisionStaffFirebaseUser(
  ownerUid: string,
  username: string,
  password: string,
  startVersion: number,
): Promise<{ authUid: string; authEmail: string; authVersion: number }> {
  const secondaryAuth = getSecondaryAuth();
  let version = Math.max(1, startVersion);
  for (let attempt = 0; attempt < 8; attempt++) {
    const email = buildStaffAuthEmail(ownerUid, username, version);
    try {
      const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
      const authUid = cred.user.uid;
      await firebaseSignOut(secondaryAuth).catch(() => {});
      return { authUid, authEmail: email, authVersion: version };
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/email-already-in-use') {
        version += 1;
        continue;
      }
      if (code === 'auth/weak-password') {
        throw new Error('PIN / password must be at least 6 characters.');
      }
      if (code === 'auth/operation-not-allowed') {
        throw new Error('Enable Email/Password sign-in in Firebase Console (eng-lms → Authentication → Sign-in method).');
      }
      throw err;
    }
  }
  throw new Error('Could not allocate a unique staff login credential. Try a different username.');
}

export async function listStaffLoginsCloud(ownerUid: string): Promise<CloudStaffAccount[]> {
  const colRef = collection(firestore, 'users', ownerUid, 'staffLogins');
  const snap = await getDocs(query(colRef, limit(200)));
  const items: CloudStaffAccount[] = [];
  snap.forEach((d) => {
    const data = d.data() as CloudStaffAccount;
    if (data && data.id) items.push(data);
  });
  return items.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}

export async function listStaffSecurityLogsCloud(ownerUid: string): Promise<StaffSecurityLog[]> {
  const colRef = collection(firestore, 'users', ownerUid, 'staffSecurityLogs');
  try {
    const snap = await getDocs(query(colRef, orderBy('timestamp', 'desc'), limit(120)));
    const items: StaffSecurityLog[] = [];
    snap.forEach((d) => {
      const data = d.data() as StaffSecurityLog;
      if (data && data.id) items.push(data);
    });
    return items;
  } catch {
    const snap = await getDocs(query(colRef, limit(120)));
    const items: StaffSecurityLog[] = [];
    snap.forEach((d) => {
      const data = d.data() as StaffSecurityLog;
      if (data && data.id) items.push(data);
    });
    return items.sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));
  }
}

export async function appendStaffSecurityLogCloud(
  ownerUid: string,
  entry: Omit<StaffSecurityLog, 'id' | 'timestamp'>,
): Promise<void> {
  const id = `slog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const full: StaffSecurityLog = {
    ...entry,
    id,
    timestamp: new Date().toISOString(),
  };
  await setDoc(doc(firestore, 'users', ownerUid, 'staffSecurityLogs', id), stripUndefined(full)).catch(() => {
    // Non-fatal if audit write fails
  });
}

export async function createStaffLoginCloud(params: {
  ownerUid: string;
  institutionKey: string;
  institutionCode?: string;
  role: StaffRole;
  displayName: string;
  username: string;
  pinOrPassword: string;
  phone?: string;
  branchId?: string;
  teacherId?: string;
  assignedClassIds?: string[];
  deviceLockEnabled?: boolean;
  allowedStartTime?: string;
  allowedEndTime?: string;
}): Promise<CloudStaffAccount> {
  const username = params.username.trim().toLowerCase();
  if (username.length < 3 || username.length > 40 || !/^[a-z0-9._-]+$/.test(username)) {
    throw new Error('Username must be 3–40 characters (letters, numbers, dot, dash, underscore).');
  }
  if (params.pinOrPassword.trim().length < 6) {
    throw new Error('PIN / password must be at least 6 characters.');
  }

  // Check duplicate username inside same institute
  const existing = await listStaffLoginsCloud(params.ownerUid);
  const existingByName = existing.find((a) => a.username.trim().toLowerCase() === username);

  // If restoring or creating same username, rotate authVersion cleanly instead of duplicating accountId
  const startVersion = existingByName ? (existingByName.authVersion || 1) + 1 : 1;
  const { authUid, authEmail, authVersion } = await provisionStaffFirebaseUser(
    params.ownerUid,
    username,
    params.pinOrPassword.trim(),
    startVersion,
  );

  const accountId = existingByName ? existingByName.id : `stfa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const nowIso = new Date().toISOString();

  const record: CloudStaffAccount = {
    id: accountId,
    ownerUid: params.ownerUid,
    institutionKey: params.institutionKey.trim().toLowerCase(),
    institutionCode: (params.institutionCode || '').trim().toUpperCase(),
    username,
    displayName: params.displayName.trim().slice(0, 120),
    role: params.role,
    authUid,
    authEmail,
    authVersion,
    teacherId: params.role === 'teacher' ? params.teacherId : undefined,
    assignedClassIds: params.role === 'teacher' ? params.assignedClassIds || [] : [],
    branchId: params.branchId || undefined,
    phone: (params.phone || '').trim().slice(0, 40),
    status: 'active',
    preferredTheme: params.role === 'teacher' ? 'emerald' : params.role === 'manager' ? 'sapphire' : 'ocean',
    preferredLanguage: 'en',
    deviceLockEnabled: params.deviceLockEnabled !== false,
    approvedDevices: existingByName?.approvedDevices || [],
    allowedStartTime: params.allowedStartTime || '',
    allowedEndTime: params.allowedEndTime || '',
    failedAttempts: 0,
    lockedUntil: null,
    lastLoginAt: existingByName?.lastLoginAt || null,
    lastLoginDevice: existingByName?.lastLoginDevice || null,
    createdAt: existingByName?.createdAt || nowIso,
  };

  // Disable old staffUsers binding if rotating an existing username
  if (existingByName && existingByName.authUid && existingByName.authUid !== authUid) {
    await updateDoc(doc(firestore, 'staffUsers', existingByName.authUid), {
      status: 'disabled',
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }

  // Write main login doc
  await setDoc(doc(firestore, 'users', params.ownerUid, 'staffLogins', accountId), stripUndefined(record));

  // Write RBAC binding doc (staffUsers/{authUid})
  const binding: StaffUserBinding = {
    ownerUid: params.ownerUid,
    accountId,
    username,
    displayName: record.displayName,
    role: record.role,
    status: record.status,
    assignedClassIds: record.assignedClassIds,
    branchId: record.branchId,
    deviceLockEnabled: record.deviceLockEnabled !== false,
  };
  await setDoc(doc(firestore, 'staffUsers', authUid), stripUndefined({ ...binding, updatedAt: serverTimestamp() }));

  // Write direct-get lookup index doc(s) (NO password/hash/PII!)
  const indexEntry: StaffIndexEntry = {
    ownerUid: params.ownerUid,
    accountId,
    authUid,
    authEmail,
    institutionCode: record.institutionCode || '',
    username,
    role: record.role,
    status: record.status,
  };
  const scopedKey = record.institutionCode
    ? toFirestoreDocId(`${record.institutionCode}__${username}`)
    : null;
  const bareKey = toFirestoreDocId(username);
  if (scopedKey) {
    await setDoc(doc(firestore, 'staffIndex', scopedKey), stripUndefined(indexEntry));
    // Bare username fallback is best-effort so another institute using the same username won't collide
    await setDoc(doc(firestore, 'staffIndex', bareKey), stripUndefined(indexEntry)).catch(() => {});
  } else {
    await setDoc(doc(firestore, 'staffIndex', bareKey), stripUndefined(indexEntry));
  }

  await appendStaffSecurityLogCloud(params.ownerUid, {
    institutionKey: record.institutionKey,
    accountId,
    username,
    role: record.role,
    event: existingByName ? 'PIN_CHANGED' : 'ACCOUNT_CREATED',
    detail: existingByName
      ? `Restored / rotated ${record.role.replace('_', ' ')} login`
      : `Created ${record.role.replace('_', ' ')} account (Device Lock ${record.deviceLockEnabled ? 'ON' : 'OFF'})`,
  });

  return record;
}

export async function updateStaffLoginCloud(
  ownerUid: string,
  account: CloudStaffAccount,
  patch: {
    status?: 'active' | 'disabled';
    deviceLockEnabled?: boolean;
    unlock?: boolean;
    pinOrPassword?: string;
    deviceAction?: { deviceId: string; action: 'approve' | 'block' | 'remove' };
    allowedStartTime?: string;
    allowedEndTime?: string;
    preferredTheme?: ThemePreference;
    preferredLanguage?: Language;
  },
): Promise<CloudStaffAccount> {
  const next: CloudStaffAccount = { ...account };

  if (patch.pinOrPassword && patch.pinOrPassword.trim().length >= 6) {
    const oldAuthUid = account.authUid;
    const { authUid, authEmail, authVersion } = await provisionStaffFirebaseUser(
      ownerUid,
      account.username,
      patch.pinOrPassword.trim(),
      (account.authVersion || 1) + 1,
    );
    next.authUid = authUid;
    next.authEmail = authEmail;
    next.authVersion = authVersion;
    next.failedAttempts = 0;
    next.lockedUntil = null;
    next.status = 'active';

    if (oldAuthUid && oldAuthUid !== authUid) {
      await updateDoc(doc(firestore, 'staffUsers', oldAuthUid), {
        status: 'disabled',
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
    const newBinding: StaffUserBinding = {
      ownerUid,
      accountId: next.id,
      username: next.username,
      displayName: next.displayName,
      role: next.role,
      status: 'active',
      assignedClassIds: next.assignedClassIds || [],
      branchId: next.branchId,
      deviceLockEnabled: next.deviceLockEnabled !== false,
    };
    await setDoc(doc(firestore, 'staffUsers', authUid), stripUndefined({ ...newBinding, updatedAt: serverTimestamp() }));
    const indexEntry: StaffIndexEntry = {
      ownerUid,
      accountId: next.id,
      authUid,
      authEmail,
      institutionCode: next.institutionCode || '',
      username: next.username,
      role: next.role,
      status: 'active',
    };
    const scopedKey = next.institutionCode
      ? toFirestoreDocId(`${next.institutionCode}__${next.username}`)
      : null;
    const bareKey = toFirestoreDocId(next.username);
    if (scopedKey) {
      await setDoc(doc(firestore, 'staffIndex', scopedKey), stripUndefined(indexEntry));
      await setDoc(doc(firestore, 'staffIndex', bareKey), stripUndefined(indexEntry)).catch(() => {});
    } else {
      await setDoc(doc(firestore, 'staffIndex', bareKey), stripUndefined(indexEntry));
    }
    await appendStaffSecurityLogCloud(ownerUid, {
      institutionKey: next.institutionKey,
      accountId: next.id,
      username: next.username,
      role: next.role,
      event: 'PIN_CHANGED',
      detail: 'PIN / password updated by owner (old password disabled immediately).',
    });
  }

  if (patch.status) {
    next.status = patch.status;
    await updateDoc(doc(firestore, 'staffUsers', next.authUid), {
      status: patch.status,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
    for (const key of staffIndexDocKeys(next.username, next.institutionCode)) {
      await updateDoc(doc(firestore, 'staffIndex', key), { status: patch.status }).catch(() => {});
    }
    if (patch.status === 'disabled') {
      await appendStaffSecurityLogCloud(ownerUid, {
        institutionKey: next.institutionKey,
        accountId: next.id,
        username: next.username,
        role: next.role,
        event: 'ACCOUNT_DISABLED',
        detail: 'Account disabled by institution owner.',
      });
    }
  }

  if (typeof patch.deviceLockEnabled === 'boolean') {
    next.deviceLockEnabled = patch.deviceLockEnabled;
    await updateDoc(doc(firestore, 'staffUsers', next.authUid), {
      deviceLockEnabled: patch.deviceLockEnabled,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }

  if (patch.unlock) {
    next.failedAttempts = 0;
    next.lockedUntil = null;
    await appendStaffSecurityLogCloud(ownerUid, {
      institutionKey: next.institutionKey,
      accountId: next.id,
      username: next.username,
      role: next.role,
      event: 'ACCOUNT_UNLOCKED',
      detail: 'Account unlocked manually by institution owner.',
    });
  }

  if (typeof patch.allowedStartTime === 'string') next.allowedStartTime = patch.allowedStartTime;
  if (typeof patch.allowedEndTime === 'string') next.allowedEndTime = patch.allowedEndTime;
  if (patch.preferredTheme) next.preferredTheme = patch.preferredTheme;
  if (patch.preferredLanguage) next.preferredLanguage = patch.preferredLanguage;

  if (patch.deviceAction) {
    const devs: StaffDevice[] = Array.isArray(next.approvedDevices) ? [...next.approvedDevices] : [];
    const { deviceId, action } = patch.deviceAction;
    if (action === 'remove') {
      next.approvedDevices = devs.filter((d) => d.deviceId !== deviceId);
    } else {
      const target = devs.find((d) => d.deviceId === deviceId);
      if (target) {
        target.status = action === 'approve' ? 'approved' : 'blocked';
        if (action === 'approve') target.requestCode = undefined;
        target.lastSeenAt = new Date().toISOString();
        await appendStaffSecurityLogCloud(ownerUid, {
          institutionKey: next.institutionKey,
          accountId: next.id,
          username: next.username,
          role: next.role,
          event: action === 'approve' ? 'DEVICE_APPROVED' : 'DEVICE_BLOCKED',
          detail: `${action === 'approve' ? 'Approved' : 'Blocked'} device ${target.label}`,
          deviceLabel: target.label,
        });
      }
      next.approvedDevices = devs;
    }
  }

  await setDoc(doc(firestore, 'users', ownerUid, 'staffLogins', next.id), stripUndefined(next));
  return next;
}

export async function deleteStaffLoginCloud(ownerUid: string, account: CloudStaffAccount): Promise<void> {
  await deleteDoc(doc(firestore, 'users', ownerUid, 'staffLogins', account.id));
  if (account.authUid) {
    await deleteDoc(doc(firestore, 'staffUsers', account.authUid)).catch(() => {});
  }
  for (const key of staffIndexDocKeys(account.username, account.institutionCode)) {
    await deleteDoc(doc(firestore, 'staffIndex', key)).catch(() => {});
  }
}

export async function lookupStaffIndexCloud(
  username: string,
  institutionCode?: string,
): Promise<StaffIndexEntry | null> {
  const cleanUser = username.trim().toLowerCase();
  if (!cleanUser) return null;
  const cleanCode = (institutionCode || '').trim().toLowerCase();
  if (cleanCode) {
    const keyed = await getDoc(doc(firestore, 'staffIndex', toFirestoreDocId(`${cleanCode}__${cleanUser}`)));
    if (keyed.exists()) return keyed.data() as StaffIndexEntry;
  }
  const simple = await getDoc(doc(firestore, 'staffIndex', toFirestoreDocId(cleanUser)));
  if (simple.exists()) return simple.data() as StaffIndexEntry;
  return null;
}

export async function getStaffUserBinding(authUid: string): Promise<StaffUserBinding | null> {
  const snap = await getDoc(doc(firestore, 'staffUsers', authUid));
  if (!snap.exists()) return null;
  return snap.data() as StaffUserBinding;
}

export async function loadOwnerWorkspaceForStaffCloud(ownerUid: string): Promise<{
  settings: Partial<AppDatabase['settings']>;
  branches: AppDatabase['branches'];
  teachers: AppDatabase['teachers'];
  classes: AppDatabase['classes'];
  students: AppDatabase['students'];
  attendance: AppDatabase['attendance'];
  payments: AppDatabase['payments'];
  invoices: AppDatabase['invoices'];
  cashHandovers: CashHandover[];
}> {
  const sliceNames = ['branches', 'teachers', 'classes', 'students', 'attendance', 'payments', 'invoices', 'cashHandovers'] as const;
  const [rootSnap, ...sliceSnaps] = await Promise.all([
    getDoc(doc(firestore, 'users', ownerUid)),
    ...sliceNames.map((name) => getDoc(doc(firestore, 'users', ownerUid, 'slices', name))),
  ]);

  const settings = rootSnap.exists()
    ? ((rootSnap.data() as { settings?: Partial<AppDatabase['settings']> }).settings || {})
    : {};

  const out: Record<string, unknown[]> = {};
  sliceNames.forEach((name, idx) => {
    const s = sliceSnaps[idx];
    const items = s.exists() ? (s.data() as { items?: unknown[] }).items : [];
    out[name] = enforceSlicePrimaryKeys(name, Array.isArray(items) ? items : []);
  });

  return {
    settings,
    branches: out.branches as AppDatabase['branches'],
    teachers: out.teachers as AppDatabase['teachers'],
    classes: out.classes as AppDatabase['classes'],
    students: out.students as AppDatabase['students'],
    attendance: out.attendance as AppDatabase['attendance'],
    payments: out.payments as AppDatabase['payments'],
    invoices: out.invoices as AppDatabase['invoices'],
    cashHandovers: out.cashHandovers as CashHandover[],
  };
}

export interface SaveSliceOptions {
  removeIds?: string[];
  replace?: boolean;
}

function normalizeItemId(sliceKey: string, id: unknown): string {
  const raw = typeof id === 'string' ? id.trim() : '';
  return sliceKey === 'students' ? raw.toUpperCase() : raw;
}

function getNaturalConflictKey(sliceKey: string, item: unknown): string | null {
  if (!item || typeof item !== 'object') return null;
  const r = item as Record<string, unknown>;
  if (sliceKey === 'attendance') {
    const studentId = String(r.studentId || '').trim().toUpperCase();
    const classId = String(r.classId || '').trim();
    const date = String(r.date || '').trim();
    if (studentId && classId && date) return `att:${studentId}|${classId}|${date}`;
  }
  if (sliceKey === 'payments') {
    const status = String(r.status || '').trim().toLowerCase();
    const category = String(r.category || 'Monthly').trim();
    const studentId = String(r.studentId || '').trim().toUpperCase();
    const classId = String(r.classId || '').trim();
    const month = String(r.month || '').trim();
    if (status === 'completed' && category === 'Monthly' && studentId && classId && month) {
      return `pay-month:${studentId}|${classId}|${month}`;
    }
  }
  return null;
}

function mergeSliceRecords(
  sliceKey: string,
  serverItems: unknown[],
  incomingItems: unknown[],
  options?: SaveSliceOptions,
): unknown[] {
  const cleanIncoming = stripUndefined(enforceSlicePrimaryKeys(sliceKey, incomingItems));
  if (options?.replace) return cleanIncoming;

  const removeSet = new Set(
    (options?.removeIds || [])
      .map((id) => normalizeItemId(sliceKey, id))
      .filter(Boolean),
  );

  const cleanServer = stripUndefined(enforceSlicePrimaryKeys(sliceKey, serverItems)).filter((item) => {
    const id = normalizeItemId(sliceKey, (item as Record<string, unknown>)?.id);
    return !id || !removeSet.has(id);
  });

  const incomingMap = new Map<string, unknown>();
  for (const item of cleanIncoming) {
    const id = normalizeItemId(sliceKey, (item as Record<string, unknown>)?.id);
    if (!id || removeSet.has(id)) continue;
    incomingMap.set(id, item);
  }

  const serverIds = new Set<string>();
  const serverNaturalKeys = new Set<string>();
  const updatedServer: unknown[] = [];
  for (const sItem of cleanServer) {
    const id = normalizeItemId(sliceKey, (sItem as Record<string, unknown>)?.id);
    const chosen = id && incomingMap.has(id) ? incomingMap.get(id)! : sItem;
    updatedServer.push(chosen);
    if (id) serverIds.add(id);
    const nk = getNaturalConflictKey(sliceKey, chosen);
    if (nk) serverNaturalKeys.add(nk);
  }

  const brandNew: unknown[] = [];
  for (const item of cleanIncoming) {
    const id = normalizeItemId(sliceKey, (item as Record<string, unknown>)?.id);
    if (!id || removeSet.has(id) || serverIds.has(id)) continue;
    const nk = getNaturalConflictKey(sliceKey, item);
    if (nk && serverNaturalKeys.has(nk)) continue;
    if (nk) serverNaturalKeys.add(nk);
    brandNew.push(item);
  }

  return stripUndefined(enforceSlicePrimaryKeys(sliceKey, [...brandNew, ...updatedServer]));
}

export async function saveStaffWorkspaceSliceCloud(
  ownerUid: string,
  sliceKey: 'students' | 'classes' | 'teachers' | 'attendance' | 'payments' | 'invoices' | 'cashHandovers',
  items: unknown[],
  options?: SaveSliceOptions,
): Promise<unknown[]> {
  const sliceRef = doc(firestore, 'users', ownerUid, 'slices', sliceKey);

  const execute = async (): Promise<unknown[]> =>
    runTransaction(firestore, async (tx) => {
      const snap = await tx.get(sliceRef);
      const serverItems = snap.exists() && Array.isArray((snap.data() as { items?: unknown[] }).items)
        ? ((snap.data() as { items: unknown[] }).items)
        : [];
      const merged = mergeSliceRecords(sliceKey, serverItems, items, options);
      tx.set(sliceRef, {
        ownerUid,
        sliceKey,
        items: merged,
        updatedAt: serverTimestamp(),
      });
      return merged;
    });

  try {
    return await execute();
  } catch (err) {
    if (isRulesPermissionError(err) && auth.currentUser) {
      await auth.currentUser.getIdToken(true);
      return execute();
    }
    throw err;
  }
}

export async function registerOrSyncPublicCentreCloud(record: PublicCentreRecord): Promise<void> {
  const keys = [toFirestoreDocId(record.email)];
  if (record.institutionCode) keys.push(toFirestoreDocId(record.institutionCode));
  const payload = stripUndefined({ ...record, updatedAt: serverTimestamp() });
  for (const key of Array.from(new Set(keys))) {
    await setDoc(doc(firestore, 'publicCentres', key), payload, { merge: true }).catch(() => {
      // Non-fatal if rules aren't updated yet
    });
  }
}

export async function getPublicCentreStatusCloud(params: {
  email?: string;
  code?: string;
}): Promise<PublicCentreRecord | null> {
  const email = (params.email || '').trim().toLowerCase();
  const code = (params.code || '').trim().toLowerCase();
  if (email) {
    const snap = await getDoc(doc(firestore, 'publicCentres', toFirestoreDocId(email))).catch(() => null);
    if (snap?.exists()) return snap.data() as PublicCentreRecord;
  }
  if (code) {
    const snap = await getDoc(doc(firestore, 'publicCentres', toFirestoreDocId(code))).catch(() => null);
    if (snap?.exists()) return snap.data() as PublicCentreRecord;
  }
  return null;
}

export async function listPublicCentresCloud(): Promise<PublicCentreRecord[]> {
  try {
    const snap = await getDocs(query(collection(firestore, 'publicCentres'), limit(500)));
    const byKey = new Map<string, PublicCentreRecord>();
    snap.forEach((docSnap) => {
      const data = docSnap.data() as PublicCentreRecord;
      if (!data || !data.name) return;
      const dedupeKey = (data.email || data.institutionCode || docSnap.id).trim().toLowerCase();
      if (!byKey.has(dedupeKey) || (data.institutionCode && !byKey.get(dedupeKey)?.institutionCode)) {
        byKey.set(dedupeKey, data);
      }
    });
    return Array.from(byKey.values());
  } catch {
    return [];
  }
}

export async function updateStaffDeviceRecordCloud(
  ownerUid: string,
  accountId: string,
  patch: {
    approvedDevices?: StaffDevice[];
    lastLoginAt?: string | null;
    lastLoginDevice?: string | null;
  },
): Promise<void> {
  await updateDoc(
    doc(firestore, 'users', ownerUid, 'staffLogins', accountId),
    stripUndefined({ ...patch, updatedAt: serverTimestamp() }),
  ).catch(() => {
    // Non-fatal
  });
}
