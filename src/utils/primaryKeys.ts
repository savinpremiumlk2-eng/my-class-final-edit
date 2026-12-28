/**
 * Canonical primary data keys registry & sanitization utilities for MyClass.
 *
 * Ensures every Firestore document and domain record has a deterministic,
 * non-empty primary key and prevents duplicate records across reads, writes,
 * and cross-device merges.
 */

export interface PrimaryKeySpec {
  primaryKey: string;
  uniqueKeys: string[];
  firestorePath: string;
  ownerField: 'ownerUid' | 'institutionKey' | 'system';
  description: string;
}

export const WORKSPACE_COLLECTION_KEYS: Record<string, PrimaryKeySpec> = {
  branches: {
    primaryKey: 'id',
    uniqueKeys: ['id', 'code'],
    firestorePath: 'users/{ownerUid}/slices/branches',
    ownerField: 'ownerUid',
    description: 'Institute branches identified by branch ID and code.',
  },
  halls: {
    primaryKey: 'id',
    uniqueKeys: ['id'],
    firestorePath: 'users/{ownerUid}/slices/halls',
    ownerField: 'ownerUid',
    description: 'Class halls/rooms scoped by hall ID.',
  },
  subjects: {
    primaryKey: 'id',
    uniqueKeys: ['id', 'name'],
    firestorePath: 'users/{ownerUid}/slices/subjects',
    ownerField: 'ownerUid',
    description: 'Academic subjects scoped by subject ID.',
  },
  classes: {
    primaryKey: 'id',
    uniqueKeys: ['id'],
    firestorePath: 'users/{ownerUid}/slices/classes',
    ownerField: 'ownerUid',
    description: 'Class cohorts identified by class ID.',
  },
  teachers: {
    primaryKey: 'id',
    uniqueKeys: ['id', 'email'],
    firestorePath: 'users/{ownerUid}/slices/teachers',
    ownerField: 'ownerUid',
    description: 'Lecturers/teachers identified by teacher ID.',
  },
  staff: {
    primaryKey: 'id',
    uniqueKeys: ['id', 'email'],
    firestorePath: 'users/{ownerUid}/slices/staff',
    ownerField: 'ownerUid',
    description: 'Office staff directory and non-secret login metadata backups (stfa-meta-<username>).',
  },
  students: {
    primaryKey: 'id',
    uniqueKeys: ['id'],
    firestorePath: 'users/{ownerUid}/slices/students',
    ownerField: 'ownerUid',
    description: 'Students identified by unique Student ID (MC-<PREFIX>-<SEQ>, unique trailing sequence across prefixes).',
  },
  attendance: {
    primaryKey: 'id',
    uniqueKeys: ['id', 'studentId+classId+date'],
    firestorePath: 'users/{ownerUid}/slices/attendance',
    ownerField: 'ownerUid',
    description: 'Attendance events keyed by event ID and unique per (studentId, classId, date).',
  },
  sessions: {
    primaryKey: 'id',
    uniqueKeys: ['id'],
    firestorePath: 'users/{ownerUid}/slices/sessions',
    ownerField: 'ownerUid',
    description: 'Class sessions keyed by session ID.',
  },
  feePlans: {
    primaryKey: 'id',
    uniqueKeys: ['id'],
    firestorePath: 'users/{ownerUid}/slices/feePlans',
    ownerField: 'ownerUid',
    description: 'Fee plans keyed by plan ID.',
  },
  invoices: {
    primaryKey: 'id',
    uniqueKeys: ['id'],
    firestorePath: 'users/{ownerUid}/slices/invoices',
    ownerField: 'ownerUid',
    description: 'Student invoices keyed by invoice ID.',
  },
  payments: {
    primaryKey: 'id',
    uniqueKeys: ['id', 'receiptNo'],
    firestorePath: 'users/{ownerUid}/slices/payments',
    ownerField: 'ownerUid',
    description: 'Fee payments keyed by payment ID and receipt number.',
  },
  expenses: {
    primaryKey: 'id',
    uniqueKeys: ['id'],
    firestorePath: 'users/{ownerUid}/slices/expenses',
    ownerField: 'ownerUid',
    description: 'Institute expenses keyed by expense ID.',
  },
  cashHandovers: {
    primaryKey: 'id',
    uniqueKeys: ['id'],
    firestorePath: 'users/{ownerUid}/slices/cashHandovers',
    ownerField: 'ownerUid',
    description: 'Daily Card Marker cash handovers keyed by handover ID.',
  },
  exams: {
    primaryKey: 'id',
    uniqueKeys: ['id'],
    firestorePath: 'users/{ownerUid}/slices/exams',
    ownerField: 'ownerUid',
    description: 'Exams keyed by exam ID.',
  },
  results: {
    primaryKey: 'id',
    uniqueKeys: ['id', 'examId+studentId'],
    firestorePath: 'users/{ownerUid}/slices/results',
    ownerField: 'ownerUid',
    description: 'Exam results keyed by result ID and unique per (examId, studentId).',
  },
  questionBank: {
    primaryKey: 'id',
    uniqueKeys: ['id'],
    firestorePath: 'users/{ownerUid}/slices/questionBank',
    ownerField: 'ownerUid',
    description: 'Question bank items keyed by question ID.',
  },
  materials: {
    primaryKey: 'id',
    uniqueKeys: ['id'],
    firestorePath: 'users/{ownerUid}/slices/materials',
    ownerField: 'ownerUid',
    description: 'Study materials keyed by material ID.',
  },
  assignments: {
    primaryKey: 'id',
    uniqueKeys: ['id'],
    firestorePath: 'users/{ownerUid}/slices/assignments',
    ownerField: 'ownerUid',
    description: 'Assignments keyed by assignment ID.',
  },
  onlineClasses: {
    primaryKey: 'id',
    uniqueKeys: ['id'],
    firestorePath: 'users/{ownerUid}/slices/onlineClasses',
    ownerField: 'ownerUid',
    description: 'Online class links keyed by online class ID.',
  },
  templates: {
    primaryKey: 'id',
    uniqueKeys: ['id'],
    firestorePath: 'users/{ownerUid}/slices/templates',
    ownerField: 'ownerUid',
    description: 'Message templates keyed by template ID.',
  },
  deliveryLogs: {
    primaryKey: 'id',
    uniqueKeys: ['id'],
    firestorePath: 'users/{ownerUid}/slices/deliveryLogs',
    ownerField: 'ownerUid',
    description: 'Message delivery logs keyed by log ID.',
  },
  enquiries: {
    primaryKey: 'id',
    uniqueKeys: ['id'],
    firestorePath: 'users/{ownerUid}/slices/enquiries',
    ownerField: 'ownerUid',
    description: 'Admission enquiries keyed by enquiry ID.',
  },
  centres: {
    primaryKey: 'id',
    uniqueKeys: ['id', 'email', 'institutionCode'],
    firestorePath: 'users/{ownerUid}/slices/centres',
    ownerField: 'ownerUid',
    description: 'Registered tuition centres keyed by centre ID, email, and institution code.',
  },
  saasPlans: {
    primaryKey: 'id',
    uniqueKeys: ['id'],
    firestorePath: 'users/{ownerUid}/slices/saasPlans',
    ownerField: 'ownerUid',
    description: 'SaaS subscription plans keyed by plan ID.',
  },
  auditLogs: {
    primaryKey: 'id',
    uniqueKeys: ['id'],
    firestorePath: 'users/{ownerUid}/slices/auditLogs',
    ownerField: 'ownerUid',
    description: 'Audit trail records keyed by log ID.',
  },
  platformAnnouncements: {
    primaryKey: 'id',
    uniqueKeys: ['id'],
    firestorePath: 'users/{ownerUid}/slices/platformAnnouncements',
    ownerField: 'ownerUid',
    description: 'Platform announcements keyed by announcement ID.',
  },
};

export const SERVER_COLLECTION_KEYS: Record<string, PrimaryKeySpec> = {
  system_platform: {
    primaryKey: 'configKey',
    uniqueKeys: ['configKey'],
    firestorePath: 'system_platform/store',
    ownerField: 'system',
    description: 'Platform billing config, support contacts, plans, announcements, and audit logs.',
  },
  system_staff_accounts: {
    primaryKey: 'id',
    uniqueKeys: ['id', 'institutionKey+username'],
    firestorePath: 'system_staff_accounts/{accountId}',
    ownerField: 'institutionKey',
    description: 'Staff login accounts keyed by accountId and unique per (institutionKey, username).',
  },
  system_staff_security_logs: {
    primaryKey: 'id',
    uniqueKeys: ['id'],
    firestorePath: 'system_staff_security_logs/{logId}',
    ownerField: 'institutionKey',
    description: 'Staff login and activity audit logs keyed by logId.',
  },
  system_staff_sessions: {
    primaryKey: 'sessionId',
    uniqueKeys: ['sessionId'],
    firestorePath: 'system_staff_sessions/{sessionId}',
    ownerField: 'institutionKey',
    description: 'Active server-side staff sessions keyed by hashed session ID.',
  },
  system_owner_sessions: {
    primaryKey: 'sessionId',
    uniqueKeys: ['sessionId'],
    firestorePath: 'system_owner_sessions/{sessionId}',
    ownerField: 'system',
    description: 'Active Platform Owner sessions keyed by hashed session ID.',
  },
  system_owner_vault: {
    primaryKey: 'vaultKey',
    uniqueKeys: ['vaultKey'],
    firestorePath: 'system_owner_vault/primary',
    ownerField: 'system',
    description: 'Encrypted Platform Owner credentials vault keyed by primary.',
  },
  system_workspaces: {
    primaryKey: 'institutionKey',
    uniqueKeys: ['institutionKey'],
    firestorePath: 'system_workspaces/{docId}',
    ownerField: 'institutionKey',
    description: 'Shared staff-synced workspace keyed by canonical institutionKey.',
  },
};

/**
 * Produces a deterministic Firestore document ID from any string key
 * (safe for slashes, dots, spaces, and case sensitivity).
 */
export function toFirestoreDocId(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
  return (cleaned || 'unknown').slice(0, 128);
}

/**
 * Resolves the stable canonical primary key for a tenant/institution.
 * Priority: authenticated email -> settings email -> institutionCode -> Firebase UID.
 * Never falls back to a mutable display name or generic placeholder.
 */
export function canonicalInstitutionKey(params: {
  email?: string | null;
  institutionCode?: string | null;
  uid?: string | null;
}): string {
  const email = (params.email || '').trim().toLowerCase();
  if (email && email.includes('@')) return email;
  const code = (params.institutionCode || '').trim().toUpperCase();
  if (code) return code.toLowerCase();
  const uid = (params.uid || '').trim();
  if (uid) return `uid-${uid}`;
  return '';
}

function getCompositeBusinessKey(sliceKey: string, item: Record<string, unknown>): string | null {
  if (sliceKey === 'attendance') {
    const studentId = String(item.studentId || '').trim().toUpperCase();
    const classId = String(item.classId || '').trim();
    const date = String(item.date || '').trim();
    if (studentId && classId && date) return `att:${studentId}|${classId}|${date}`;
  }
  if (sliceKey === 'payments') {
    const status = String(item.status || '').trim().toLowerCase();
    const category = String(item.category || 'Monthly').trim();
    const studentId = String(item.studentId || '').trim().toUpperCase();
    const classId = String(item.classId || '').trim();
    const month = String(item.month || '').trim();
    if (status === 'completed' && category === 'Monthly' && studentId && classId && month) {
      return `pay-month:${studentId}|${classId}|${month}`;
    }
  }
  if (sliceKey === 'results') {
    const examId = String(item.examId || '').trim();
    const studentId = String(item.studentId || '').trim().toUpperCase();
    if (examId && studentId) return `res:${examId}|${studentId}`;
  }
  if (sliceKey === 'staff') {
    const id = String(item.id || '').trim();
    const email = String(item.email || '').trim().toLowerCase();
    if (id.startsWith('stfa-meta-') && email) return `staff-meta:${email}`;
  }
  return null;
}

/**
 * Ensures every item in a slice has a non-empty primary key `id` and
 * removes duplicate entries by primary key (and composite natural key where applicable).
 */
export function enforceSlicePrimaryKeys<T>(sliceKey: string, items: T[]): T[] {
  if (!Array.isArray(items)) return [];
  const seenIds = new Set<string>();
  const seenNatural = new Set<string>();
  const result: T[] = [];

  for (let i = 0; i < items.length; i++) {
    const raw = items[i];
    if (!raw || typeof raw !== 'object') continue;
    const obj = { ...(raw as Record<string, unknown>) };

    let id = typeof obj.id === 'string' ? obj.id.trim() : '';
    if (!id) {
      id = `${sliceKey}-${i + 1}`;
      obj.id = id;
    }

    const idNorm = sliceKey === 'students' ? id.toUpperCase() : id;
    if (seenIds.has(idNorm)) {
      continue;
    }

    const naturalKey = getCompositeBusinessKey(sliceKey, obj);
    if (naturalKey && seenNatural.has(naturalKey)) {
      continue;
    }

    seenIds.add(idNorm);
    if (naturalKey) seenNatural.add(naturalKey);
    result.push(obj as T);
  }

  return result;
}
