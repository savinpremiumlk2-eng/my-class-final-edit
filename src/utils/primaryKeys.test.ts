import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WORKSPACE_COLLECTION_KEYS,
  SERVER_COLLECTION_KEYS,
  canonicalInstitutionKey,
  enforceSlicePrimaryKeys,
  toFirestoreDocId,
} from './primaryKeys';

test('canonicalInstitutionKey prefers email, then institutionCode, then uid', () => {
  assert.equal(
    canonicalInstitutionKey({ email: 'Owner@MyClass.lk ', institutionCode: 'ABC-1625', uid: 'u123' }),
    'owner@myclass.lk',
  );
  assert.equal(
    canonicalInstitutionKey({ email: '', institutionCode: 'ABC-1625', uid: 'u123' }),
    'abc-1625',
  );
  assert.equal(
    canonicalInstitutionKey({ uid: 'u123' }),
    'uid-u123',
  );
  assert.equal(canonicalInstitutionKey({}), '');
});

test('toFirestoreDocId produces safe Firestore document IDs', () => {
  assert.equal(toFirestoreDocId('SavinPremium.LK@gmail.com'), 'savinpremium.lk_gmail.com');
  assert.equal(toFirestoreDocId('  ABC / 1625  '), 'abc_1625');
});

test('enforceSlicePrimaryKeys removes duplicate student IDs case-insensitively and preserves order', () => {
  const students = [
    { id: 'MC-ABC1625-0001', name: 'First' },
    { id: 'mc-abc1625-0001', name: 'Duplicate Case' },
    { id: 'MC-ABC1625-0002', name: 'Second' },
  ];
  const deduped = enforceSlicePrimaryKeys('students', students);
  assert.equal(deduped.length, 2);
  assert.deepEqual(
    deduped.map((s) => s.name),
    ['First', 'Second'],
  );
});

test('enforceSlicePrimaryKeys deduplicates attendance by natural key (studentId, classId, date)', () => {
  const rows = [
    { id: 'att-1', studentId: 'MC-MYC-0001', classId: 'cls-1', date: '2026-12-25', status: 'present' },
    { id: 'att-2', studentId: 'mc-myc-0001', classId: 'cls-1', date: '2026-12-25', status: 'present' },
    { id: 'att-3', studentId: 'MC-MYC-0001', classId: 'cls-2', date: '2026-12-25', status: 'present' },
  ];
  const deduped = enforceSlicePrimaryKeys('attendance', rows);
  assert.equal(deduped.length, 2);
  assert.deepEqual(
    deduped.map((r) => r.id),
    ['att-1', 'att-3'],
  );
});

test('enforceSlicePrimaryKeys assigns missing primary keys and keeps registry complete', () => {
  const items = enforceSlicePrimaryKeys('notes' as string, [{ title: 'No ID' } as { id?: string; title: string }]);
  assert.equal(items[0].id, 'notes-1');
  assert.equal(WORKSPACE_COLLECTION_KEYS.students.primaryKey, 'id');
  assert.equal(SERVER_COLLECTION_KEYS.system_staff_accounts.primaryKey, 'id');
  assert.deepEqual(SERVER_COLLECTION_KEYS.system_staff_accounts.uniqueKeys, ['id', 'institutionKey+username']);
});

test('enforceSlicePrimaryKeys deduplicates completed Monthly payments by (studentId, classId, month)', () => {
  const rows = [
    { id: 'pay-1', studentId: 'MC-MYC-0001', classId: 'cls-1', category: 'Monthly', month: '2026-12', status: 'completed' },
    { id: 'pay-2', studentId: 'mc-myc-0001', classId: 'cls-1', category: 'Monthly', month: '2026-12', status: 'completed' },
    { id: 'pay-3', studentId: 'MC-MYC-0001', classId: 'cls-1', category: 'Monthly', month: '2026-12', status: 'refunded' },
    { id: 'pay-4', studentId: 'MC-MYC-0001', classId: 'cls-1', category: 'Tutorial', month: '2026-12', status: 'completed' },
    { id: 'pay-5', studentId: 'MC-MYC-0001', classId: 'cls-1', category: 'Monthly', month: '2027-01', status: 'completed' },
  ];
  const deduped = enforceSlicePrimaryKeys('payments', rows);
  assert.deepEqual(
    deduped.map((r) => r.id),
    ['pay-1', 'pay-3', 'pay-4', 'pay-5'],
  );
});
