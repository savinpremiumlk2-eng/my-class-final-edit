import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { firebaseConfig } from '../lib/firebaseConfig.ts';
import { toFirestoreDocId } from '../utils/primaryKeys.ts';

/**
 * Firebase-only server persistence layer powered by Firebase Admin SDK.
 *
 * Guarantees:
 * - Zero local files (.data/*.json or *.key) are ever created or written.
 * - Every Firestore document uses an explicit canonical primary key.
 * - If the preview service account lacks `roles/datastore.user` on the
 *   user's Firebase project, errors are surfaced honestly via status without
 *   silently dropping back to ephemeral disk storage.
 */

export interface ServerFirestoreStatus {
  ok: boolean;
  initialized: boolean;
  projectId: string;
  storageMode: 'firebase-only';
  localFileWrites: false;
  errorCode: string | number | null;
  errorMessage: string | null;
  missingRole: string | null;
  lastCheckedAt: string | null;
}

const app = getApps().length > 0 ? getApp() : initializeApp({ projectId: firebaseConfig.projectId });
const firestore: Firestore = getFirestore(app);

let status: ServerFirestoreStatus = {
  ok: false,
  initialized: false,
  projectId: firebaseConfig.projectId,
  storageMode: 'firebase-only',
  localFileWrites: false,
  errorCode: null,
  errorMessage: null,
  missingRole: null,
  lastCheckedAt: null,
};

function recordError(err: unknown): void {
  const anyErr = err as { code?: string | number; message?: string };
  const code = anyErr?.code ?? null;
  const msg = String(anyErr?.message ?? err ?? 'Unknown Firestore error');
  const isPerm =
    code === 7 ||
    code === 'permission-denied' ||
    msg.toUpperCase().includes('PERMISSION_DENIED') ||
    msg.toLowerCase().includes('insufficient permissions');
  status = {
    ok: false,
    initialized: true,
    projectId: firebaseConfig.projectId,
    storageMode: 'firebase-only',
    localFileWrites: false,
    errorCode: code,
    errorMessage: msg.slice(0, 300),
    missingRole: isPerm ? 'roles/datastore.user' : null,
    lastCheckedAt: new Date().toISOString(),
  };
}

function recordOk(): void {
  status = {
    ok: true,
    initialized: true,
    projectId: firebaseConfig.projectId,
    storageMode: 'firebase-only',
    localFileWrites: false,
    errorCode: null,
    errorMessage: null,
    missingRole: null,
    lastCheckedAt: new Date().toISOString(),
  };
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

export function getServerFirestoreStatus(): ServerFirestoreStatus {
  return { ...status };
}

export interface HydratedServerState<TPlatform, TAccount, TLog, TWorkspace, TOwnerSession, TStaffSession, TVault> {
  platformStore: TPlatform | null;
  staffAccounts: TAccount[];
  staffSecurityLogs: TLog[];
  workspaces: Record<string, TWorkspace>;
  ownerSessions: Record<string, TOwnerSession>;
  staffSessions: Record<string, TStaffSession>;
  ownerVault: TVault | null;
}

export async function loadAllServerStateFromFirestore<
  TPlatform,
  TAccount extends { id: string },
  TLog extends { id: string },
  TWorkspace extends { institutionKey: string },
  TOwnerSession extends { expiresAt: number },
  TStaffSession extends { expiresAt: number },
  TVault,
>(): Promise<{ ok: boolean; data: HydratedServerState<TPlatform, TAccount, TLog, TWorkspace, TOwnerSession, TStaffSession, TVault> | null }> {
  try {
    const now = Date.now();
    const [
      platformSnap,
      vaultSnap,
      accountsSnap,
      logsSnap,
      workspacesSnap,
      ownerSessSnap,
      staffSessSnap,
    ] = await Promise.all([
      firestore.collection('system_platform').doc('store').get(),
      firestore.collection('system_owner_vault').doc('primary').get(),
      firestore.collection('system_staff_accounts').get(),
      firestore.collection('system_staff_security_logs').orderBy('timestamp', 'desc').limit(1500).get().catch(() =>
        firestore.collection('system_staff_security_logs').limit(1500).get(),
      ),
      firestore.collection('system_workspaces').get(),
      firestore.collection('system_owner_sessions').get(),
      firestore.collection('system_staff_sessions').get(),
    ]);

    const staffAccounts: TAccount[] = [];
    accountsSnap.forEach((docSnap) => {
      const d = docSnap.data() as TAccount;
      if (d && typeof d.id === 'string' && d.id.trim()) staffAccounts.push(d);
    });

    const staffSecurityLogs: TLog[] = [];
    logsSnap.forEach((docSnap) => {
      const d = docSnap.data() as TLog;
      if (d && typeof d.id === 'string' && d.id.trim()) staffSecurityLogs.push(d);
    });

    const workspaces: Record<string, TWorkspace> = {};
    workspacesSnap.forEach((docSnap) => {
      const d = docSnap.data() as TWorkspace;
      if (d && typeof d.institutionKey === 'string' && d.institutionKey.trim()) {
        workspaces[d.institutionKey.trim().toLowerCase()] = d;
      }
    });

    const ownerSessions: Record<string, TOwnerSession> = {};
    ownerSessSnap.forEach((docSnap) => {
      const d = docSnap.data() as TOwnerSession;
      if (d && typeof d.expiresAt === 'number' && d.expiresAt > now) {
        ownerSessions[docSnap.id] = d;
      }
    });

    const staffSessions: Record<string, TStaffSession> = {};
    staffSessSnap.forEach((docSnap) => {
      const d = docSnap.data() as TStaffSession;
      if (d && typeof d.expiresAt === 'number' && d.expiresAt > now) {
        staffSessions[docSnap.id] = d;
      }
    });

    recordOk();
    return {
      ok: true,
      data: {
        platformStore: platformSnap.exists ? (platformSnap.data() as TPlatform) : null,
        staffAccounts,
        staffSecurityLogs,
        workspaces,
        ownerSessions,
        staffSessions,
        ownerVault: vaultSnap.exists ? (vaultSnap.data() as TVault) : null,
      },
    };
  } catch (err) {
    recordError(err);
    return { ok: false, data: null };
  }
}

export async function pingServerFirestore(): Promise<ServerFirestoreStatus> {
  try {
    await firestore.collection('system_platform').doc('store').get();
    recordOk();
  } catch (err) {
    recordError(err);
  }
  return getServerFirestoreStatus();
}

export function persistPlatformStoreToFirestore(store: Record<string, unknown>): void {
  void firestore
    .collection('system_platform')
    .doc('store')
    .set(
      stripUndefined({
        ...store,
        configKey: 'store',
        updatedAt: new Date().toISOString(),
      }),
    )
    .then(() => recordOk())
    .catch((err) => {
      recordError(err);
      console.error('[Firebase] Failed to persist system_platform/store:', status.errorMessage);
    });
}

export function persistOwnerVaultToFirestore(record: Record<string, unknown>): void {
  void firestore
    .collection('system_owner_vault')
    .doc('primary')
    .set(stripUndefined({ ...record, vaultKey: 'primary' }))
    .then(() => recordOk())
    .catch((err) => {
      recordError(err);
      console.error('[Firebase] Failed to persist system_owner_vault/primary:', status.errorMessage);
    });
}

export function persistStaffAccountsToFirestore(
  prevIds: Set<string>,
  accounts: Array<{ id: string; institutionKey: string; username: string } & Record<string, unknown>>,
): void {
  const batch = firestore.batch();
  const nextIds = new Set<string>();
  for (const acc of accounts) {
    const id = String(acc.id || '').trim();
    if (!id) continue;
    nextIds.add(id);
    const docRef = firestore.collection('system_staff_accounts').doc(toFirestoreDocId(id));
    batch.set(
      docRef,
      stripUndefined({
        ...acc,
        id,
        institutionKey: String(acc.institutionKey || '').trim().toLowerCase(),
        username: String(acc.username || '').trim().toLowerCase(),
        uniqueKey: `${String(acc.institutionKey || '').trim().toLowerCase()}__${String(acc.username || '').trim().toLowerCase()}`,
      }),
    );
  }
  for (const oldId of prevIds) {
    if (!nextIds.has(oldId)) {
      batch.delete(firestore.collection('system_staff_accounts').doc(toFirestoreDocId(oldId)));
    }
  }
  void batch
    .commit()
    .then(() => recordOk())
    .catch((err) => {
      recordError(err);
      console.error('[Firebase] Failed to persist system_staff_accounts:', status.errorMessage);
    });
}

export function persistStaffSecurityLogToFirestore(log: { id: string } & Record<string, unknown>): void {
  const id = String(log.id || '').trim();
  if (!id) return;
  void firestore
    .collection('system_staff_security_logs')
    .doc(toFirestoreDocId(id))
    .set(stripUndefined(log))
    .then(() => recordOk())
    .catch((err) => {
      recordError(err);
      console.error('[Firebase] Failed to persist staff security log:', status.errorMessage);
    });
}

export function persistWorkspaceToFirestore(
  institutionKey: string,
  workspace: Record<string, unknown>,
): void {
  const key = institutionKey.trim().toLowerCase();
  if (!key) return;
  void firestore
    .collection('system_workspaces')
    .doc(toFirestoreDocId(key))
    .set(
      stripUndefined({
        ...workspace,
        institutionKey: key,
        updatedAt: new Date().toISOString(),
      }),
    )
    .then(() => recordOk())
    .catch((err) => {
      recordError(err);
      console.error(`[Firebase] Failed to persist system_workspaces/${key}:`, status.errorMessage);
    });
}

export function persistSessionMapToFirestore(
  collectionName: 'system_owner_sessions' | 'system_staff_sessions',
  prevKeys: Set<string>,
  map: Map<string, { expiresAt: number } & Record<string, unknown>>,
): void {
  const now = Date.now();
  const batch = firestore.batch();
  const nextKeys = new Set<string>();
  for (const [k, v] of map.entries()) {
    if (v && typeof v.expiresAt === 'number' && v.expiresAt > now) {
      nextKeys.add(k);
      batch.set(
        firestore.collection(collectionName).doc(toFirestoreDocId(k)),
        stripUndefined({ ...v, sessionId: k }),
      );
    }
  }
  for (const oldKey of prevKeys) {
    if (!nextKeys.has(oldKey)) {
      batch.delete(firestore.collection(collectionName).doc(toFirestoreDocId(oldKey)));
    }
  }
  void batch
    .commit()
    .then(() => recordOk())
    .catch((err) => {
      recordError(err);
      console.error(`[Firebase] Failed to persist ${collectionName}:`, status.errorMessage);
    });
}

export interface StoredPaymentReceiptBlob {
  submissionId: string;
  centreId: string;
  ownerEmail: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  uploadedAt: string;
}

export async function savePaymentReceiptToFirestore(receipt: StoredPaymentReceiptBlob): Promise<{ ok: boolean; error?: string }> {
  try {
    await firestore
      .collection('system_payment_receipts')
      .doc(toFirestoreDocId(receipt.submissionId))
      .set(stripUndefined(receipt));
    recordOk();
    return { ok: true };
  } catch (err) {
    recordError(err);
    console.error('[Firebase] Failed to persist payment receipt:', status.errorMessage);
    return { ok: false, error: status.errorMessage || 'Failed to save receipt to cloud storage.' };
  }
}

export async function getPaymentReceiptFromFirestore(submissionId: string): Promise<StoredPaymentReceiptBlob | null> {
  try {
    const snap = await firestore
      .collection('system_payment_receipts')
      .doc(toFirestoreDocId(submissionId))
      .get();
    recordOk();
    if (!snap.exists) return null;
    return snap.data() as StoredPaymentReceiptBlob;
  } catch (err) {
    recordError(err);
    return null;
  }
}

