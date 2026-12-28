import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Copy,
  Edit2,
  ExternalLink,
  KeyRound,
  Lock,
  Plus,
  Power,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import firestoreRulesText from '../../../firestore.rules?raw';
import { useApp } from '../../data/dataService';
import { auth } from '../../lib/firebase';
import {
  createStaffLoginCloud,
  deleteStaffLoginCloud,
  isRulesPermissionError,
  listStaffLoginsCloud,
  listStaffSecurityLogsCloud,
  updateStaffLoginCloud,
  type CloudStaffAccount,
} from '../../lib/firebaseStaff';
import { formatLkr } from '../../utils/logic';
import { Avatar, ConfirmDialog, EmptyState, Modal, StatusLabel } from '../ui/SharedUI';
import type { StaffAccount, StaffMember, StaffRole, StaffSecurityLog, Teacher } from '../../types';

export const TeachersModule: React.FC = () => {
  const { db, updateDb, pushToast, tr } = useApp();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Teacher | null>(null);
  const [draft, setDraft] = useState({
    name: '',
    qualifications: '',
    subjects: '',
    phone: '',
    email: '',
    commissionType: 'percentage' as Teacher['commissionType'],
    commissionValue: 70,
    status: 'active' as Teacher['status'],
  });

  const openAddModal = () => {
    setEditingTeacher(null);
    setDraft({
      name: '',
      qualifications: '',
      subjects: '',
      phone: '',
      email: '',
      commissionType: 'percentage',
      commissionValue: 70,
      status: 'active',
    });
    setModalOpen(true);
  };

  const openEditModal = (t: Teacher) => {
    setEditingTeacher(t);
    setDraft({
      name: t.name,
      qualifications: t.qualifications || '',
      subjects: (t.subjects || []).join(', '),
      phone: t.phone || '',
      email: t.email || '',
      commissionType: t.commissionType,
      commissionValue: t.commissionValue,
      status: t.status,
    });
    setModalOpen(true);
  };

  const saveTeacher = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.name.trim()) return;
    const subjectsList = draft.subjects
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (editingTeacher) {
      updateDb((prev) => ({
        ...prev,
        teachers: prev.teachers.map((t) =>
          t.id === editingTeacher.id
            ? {
                ...t,
                name: draft.name.trim(),
                qualifications: draft.qualifications.trim(),
                subjects: subjectsList.length > 0 ? subjectsList : ['General'],
                phone: draft.phone.trim(),
                email: draft.email.trim(),
                commissionType: draft.commissionType,
                commissionValue: Math.max(0, Number(draft.commissionValue) || 0),
                status: draft.status,
              }
            : t,
        ),
      }));
      pushToast(`Updated lecturer ${draft.name.trim()}.`, 'success');
    } else {
      const teacher: Teacher = {
        id: `tch-${Date.now()}`,
        name: draft.name.trim(),
        photoUrl: '',
        qualifications: draft.qualifications.trim(),
        subjects: subjectsList.length > 0 ? subjectsList : ['General'],
        grades: [],
        phone: draft.phone.trim(),
        email: draft.email.trim(),
        branchIds: db.branches[0] ? [db.branches[0].id] : [],
        commissionType: draft.commissionType,
        commissionValue: Math.max(0, Number(draft.commissionValue) || 0),
        attendanceRate: 100,
        status: draft.status,
        joinedDate: new Date().toISOString().slice(0, 10),
      };
      updateDb((prev) => ({
        ...prev,
        teachers: [teacher, ...prev.teachers],
      }));
      pushToast(`Added lecturer ${teacher.name}.`, 'success');
    }
    setEditingTeacher(null);
    setModalOpen(false);
  };

  const confirmDeleteTeacher = () => {
    if (!deleteTarget) return;
    updateDb((prev) => ({
      ...prev,
      teachers: prev.teachers.filter((t) => t.id !== deleteTarget.id),
      classes: prev.classes.map((c) =>
        c.teacherId === deleteTarget.id ? { ...c, teacherId: '' } : c,
      ),
    }));
    pushToast(`Removed lecturer ${deleteTarget.name}.`, 'info');
    setDeleteTarget(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold" style={{ color: 'var(--theme-primary)' }}>{tr('Teachers & Lecturers')}</h1>
          <p className="text-sm text-[#64748B] mt-0.5">{tr('Profiles, qualifications, subjects, and commission structures.')}</p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="theme-accent-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg"
        >
          <Plus className="w-4 h-4" /> {tr('Add Teacher')}
        </button>
      </div>

      {db.teachers.length === 0 ? (
        <EmptyState
          title="No teachers added yet"
          description="Register teachers and configure their commission structure to assign classes and calculate payouts."
          actionLabel="Add Teacher"
          onAction={openAddModal}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {db.teachers.map((t) => {
            const classesCount = db.classes.filter((c) => c.teacherId === t.id).length;
            const payoutRule =
              t.commissionType === 'percentage'
                ? `${t.commissionValue}% ${tr('of collected fees')}`
                : t.commissionType === 'per_student'
                ? `Rs. ${t.commissionValue.toLocaleString()} / ${tr('student')}`
                : t.commissionType === 'per_session'
                ? `Rs. ${t.commissionValue.toLocaleString()} / ${tr('session')}`
                : `${tr('Fixed')} Rs. ${t.commissionValue.toLocaleString()} / ${tr('mo')}`;

            return (
              <article key={t.id} className="bg-white border border-slate-200 rounded-xl p-5 flex gap-4">
                <Avatar src={t.photoUrl} name={t.name} size="lg" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold" style={{ color: 'var(--theme-primary)' }}>{t.name}</h2>
                      {t.qualifications && <p className="text-xs text-[#64748B]">{t.qualifications}</p>}
                    </div>
                    <StatusLabel status={t.status} />
                  </div>
                  <p className="text-xs text-[#475569] mt-2">
                    {tr('Subjects')}: <strong>{t.subjects.map((s) => tr(s)).join(', ')}</strong> · {classesCount} {tr(classesCount !== 1 ? 'active classes' : 'active class')}
                  </p>
                  {(t.phone || t.email) && (
                    <p className="text-xs text-[#64748B] mt-1 font-mono-num">{[t.phone, t.email].filter(Boolean).join(' · ')}</p>
                  )}
                  <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Payout')}: {payoutRule}</span>
                      <span className="ml-2 text-[#15803D] font-mono-num">{t.attendanceRate}% {tr('attendance')}</span>
                    </div>
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(t)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#10233F] border border-slate-300 rounded-md hover:bg-slate-50"
                      >
                        <Edit2 className="w-3 h-3" /> {tr('Edit')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(t)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-red-700 border border-red-200 rounded-md hover:bg-red-50"
                      >
                        <Trash2 className="w-3 h-3" /> {tr('Delete')}
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingTeacher(null);
        }}
        title={editingTeacher ? 'Edit Teacher / Lecturer' : 'Add Teacher / Lecturer'}
      >
        <form onSubmit={saveTeacher} className="space-y-3.5">
          <label className="block">
            <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Full Name *')}</span>
            <input required value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Qualifications (Optional)')}</span>
              <input value={draft.qualifications} onChange={(e) => setDraft({ ...draft, qualifications: e.target.value })} placeholder={tr('e.g. B.Sc. (Hons)')} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </label>
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Subjects (comma-separated)')}</span>
              <input value={draft.subjects} onChange={(e) => setDraft({ ...draft, subjects: e.target.value })} placeholder={tr('e.g. Mathematics, Physics')} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Phone (Optional)')}</span>
              <input value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} placeholder="077 123 4567" className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </label>
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Email (Optional)')}</span>
              <input type="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </label>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Commission Model')}</span>
              <select value={draft.commissionType} onChange={(e) => setDraft({ ...draft, commissionType: e.target.value as Teacher['commissionType'] })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="percentage">{tr('Percentage (%)')}</option>
                <option value="per_student">{tr('Per Student (LKR)')}</option>
                <option value="per_session">{tr('Per Session (LKR)')}</option>
                <option value="fixed">{tr('Fixed Monthly (LKR)')}</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Value')}</span>
              <input type="number" min={0} value={draft.commissionValue} onChange={(e) => setDraft({ ...draft, commissionValue: Number(e.target.value) })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num" />
            </label>
            <label className="block col-span-2 sm:col-span-1">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Status')}</span>
              <select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as Teacher['status'] })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="active">{tr('Active')}</option>
                <option value="inactive">{tr('Inactive')}</option>
              </select>
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg">{tr('Cancel')}</button>
            <button type="submit" className="theme-accent-btn px-5 py-2 text-sm font-semibold rounded-lg">
              {tr(editingTeacher ? 'Update Teacher' : 'Save Teacher')}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteTeacher}
        title="Delete Teacher"
        description={
          deleteTarget
            ? `Remove ${deleteTarget.name}? Any classes assigned to them (${db.classes.filter((c) => c.teacherId === deleteTarget.id).length}) will be set to TBD so you can assign another teacher later.`
            : ''
        }
        confirmLabel="Delete Teacher"
      />
    </div>
  );
};

const ROLE_LABELS: Record<StaffRole, string> = {
  manager: 'Manager',
  teacher: 'Teacher',
  card_marker: 'Card Marker',
};

const isAccountLocked = (acc: StaffAccount): boolean =>
  Boolean(acc.lockedUntil && new Date(acc.lockedUntil).getTime() > Date.now());

const LOGIN_META_PREFIX = 'stfa-meta-';

const roleToDirectoryRole = (r: StaffRole): StaffMember['role'] =>
  r === 'manager' ? 'Branch Manager' : r === 'teacher' ? 'Academic Coordinator' : 'Attendance Operator';

const directoryRoleToLoginRole = (r: StaffMember['role']): StaffRole =>
  r === 'Branch Manager' || r === 'Administrator'
    ? 'manager'
    : r === 'Academic Coordinator'
    ? 'teacher'
    : 'card_marker';

export const StaffModule: React.FC = () => {
  const { db, updateDb, firebaseUser, getInstitutionKey, pushToast, tr } = useApp();

  const [accounts, setAccounts] = useState<CloudStaffAccount[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [rulesPermissionBlocked, setRulesPermissionBlocked] = useState(false);
  const [showRulesBox, setShowRulesBox] = useState(false);
  const [rulesCopied, setRulesCopied] = useState(false);
  const [accountsLoadedOnce, setAccountsLoadedOnce] = useState(false);
  const [securityLogs, setSecurityLogs] = useState<StaffSecurityLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [activeTab, setActiveTab] = useState<'accounts' | 'security'>('accounts');

  const [createOpen, setCreateOpen] = useState(false);
  const [restoreHint, setRestoreHint] = useState<string | null>(null);
  const [resetTarget, setResetTarget] = useState<StaffAccount | null>(null);
  const [newPin, setNewPin] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<StaffAccount | null>(null);
  const [devicesTargetId, setDevicesTargetId] = useState<string | null>(null);

  const [form, setForm] = useState({
    role: 'card_marker' as StaffRole,
    displayName: '',
    username: '',
    pinOrPassword: '',
    phone: '',
    branchId: '',
    teacherId: '',
    assignedClassIds: [] as string[],
    deviceLockEnabled: true,
    allowedStartTime: '',
    allowedEndTime: '',
  });

  // Legacy role-permission matrix state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<StaffMember['role']>('Cashier');
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [editStaffDraft, setEditStaffDraft] = useState({
    name: '',
    email: '',
    phone: '',
    role: 'Cashier' as StaffMember['role'],
    status: 'active' as StaffMember['status'],
  });
  const [deleteStaffTarget, setDeleteStaffTarget] = useState<StaffMember | null>(null);

  const institutionKey = getInstitutionKey();
  const staffLoginUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/login` : '/login';

  const devicesTarget = useMemo(
    () => (devicesTargetId ? accounts.find((a) => a.id === devicesTargetId) || null : null),
    [accounts, devicesTargetId],
  );

  const pendingApprovals = useMemo(() => {
    const items: Array<{ account: StaffAccount; device: NonNullable<StaffAccount['approvedDevices']>[number] }> = [];
    for (const acc of accounts) {
      for (const dev of acc.approvedDevices || []) {
        if (dev.status === 'pending') items.push({ account: acc, device: dev });
      }
    }
    return items;
  }, [accounts]);

  const backupStaffEntries = useMemo(
    () =>
      db.staff.filter(
        (st) => st.id.startsWith(LOGIN_META_PREFIX) && st.email.trim().length > 0,
      ),
    [db.staff],
  );

  const missingBackups = useMemo(() => {
    if (!accountsLoadedOnce || loadingAccounts || accountsError) return [];
    const activeUsernames = new Set(accounts.map((a) => a.username.trim().toLowerCase()));
    return backupStaffEntries.filter(
      (st) => !activeUsernames.has(st.email.trim().toLowerCase()),
    );
  }, [accounts, accountsError, accountsLoadedOnce, backupStaffEntries, loadingAccounts]);

  const mirrorAccountsToDirectory = useCallback(
    (serverAccounts: StaffAccount[]) => {
      if (serverAccounts.length === 0) return;
      updateDb((prev) => {
        let changed = false;
        const nextStaff = [...prev.staff];
        for (const acc of serverAccounts) {
          const uname = acc.username.trim().toLowerCase();
          if (!uname) continue;
          const metaId = `${LOGIN_META_PREFIX}${uname}`;
          const mappedRole = roleToDirectoryRole(acc.role);
          const lastLoginStr = acc.lastLoginAt ? acc.lastLoginAt : 'Never';
          const branchId = acc.branchId || prev.branches[0]?.id || '';
          const idx = nextStaff.findIndex((s) => s.id === metaId);
          if (idx === -1) {
            changed = true;
            nextStaff.push({
              id: metaId,
              name: acc.displayName,
              email: uname,
              phone: acc.phone || '',
              role: mappedRole,
              branchId,
              status: acc.status === 'active' ? 'active' : 'suspended',
              lastLogin: lastLoginStr,
              permissions: {
                students: acc.role === 'manager',
                attendance: true,
                finance: acc.role === 'manager' || acc.role === 'card_marker',
                academics: acc.role === 'manager' || acc.role === 'teacher',
                communication: acc.role === 'manager',
                settings: false,
                viewOnly: acc.role === 'teacher',
              },
            });
          } else {
            const existing = nextStaff[idx];
            const desiredStatus: StaffMember['status'] = acc.status === 'active' ? 'active' : 'suspended';
            if (
              existing.name !== acc.displayName ||
              existing.role !== mappedRole ||
              existing.status !== desiredStatus ||
              existing.lastLogin !== lastLoginStr ||
              existing.phone !== (acc.phone || '')
            ) {
              changed = true;
              nextStaff[idx] = {
                ...existing,
                name: acc.displayName,
                role: mappedRole,
                branchId: branchId || existing.branchId,
                phone: acc.phone || '',
                status: desiredStatus,
                lastLogin: lastLoginStr,
              };
            }
          }
        }
        return changed ? { ...prev, staff: nextStaff } : prev;
      });
    },
    [updateDb],
  );

  const ownerUid = firebaseUser?.uid || auth.currentUser?.uid || '';

  const loadAccounts = useCallback(async () => {
    if (!ownerUid) {
      setRulesPermissionBlocked(false);
      setAccountsError('Sign in with your verified Institute Owner account to manage staff logins.');
      return;
    }
    setLoadingAccounts(true);
    setAccountsError(null);
    setRulesPermissionBlocked(false);
    try {
      const list = await listStaffLoginsCloud(ownerUid);
      setAccounts(list);
      setAccountsLoadedOnce(true);
      mirrorAccountsToDirectory(list);
    } catch (err) {
      if (isRulesPermissionError(err)) {
        setRulesPermissionBlocked(true);
        setAccountsError(
          'Your Firebase project (eng-lms) is still running the old Firestore rules, so it blocks staff logins until you publish the updated rules once.',
        );
      } else {
        setAccountsError(err instanceof Error ? err.message : 'Could not load staff logins from Firebase.');
      }
    } finally {
      setLoadingAccounts(false);
    }
  }, [ownerUid, mirrorAccountsToDirectory]);

  const copyFirestoreRules = async () => {
    try {
      await navigator.clipboard.writeText(firestoreRulesText);
      setRulesCopied(true);
      pushToast('Copied updated firestore.rules! Paste & publish it in Firebase Console.', 'success');
      window.setTimeout(() => setRulesCopied(false), 3000);
    } catch {
      setShowRulesBox(true);
      pushToast('Select and copy the rules text shown below.', 'info');
    }
  };

  const loadSecurityLogs = useCallback(async () => {
    if (!ownerUid) return;
    setLoadingLogs(true);
    try {
      const logs = await listStaffSecurityLogsCloud(ownerUid);
      setSecurityLogs(logs);
    } catch {
      // Non-fatal; rules banner already surfaces from loadAccounts
    } finally {
      setLoadingLogs(false);
    }
  }, [ownerUid]);

  useEffect(() => {
    void loadAccounts();
    void loadSecurityLogs();
  }, [loadAccounts, loadSecurityLogs]);

  const copyStaffUrl = async () => {
    try {
      await navigator.clipboard.writeText(staffLoginUrl);
      pushToast('Login link copied!', 'success');
    } catch {
      pushToast(staffLoginUrl, 'info');
    }
  };

  const toggleClassAssignment = (classId: string) => {
    setForm((prev) => ({
      ...prev,
      assignedClassIds: prev.assignedClassIds.includes(classId)
        ? prev.assignedClassIds.filter((id) => id !== classId)
        : [...prev.assignedClassIds, classId],
    }));
  };

  const createStaffAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownerUid) {
      pushToast('Sign in with your verified owner account first.', 'error');
      return;
    }
    if (!form.displayName.trim() || !form.username.trim() || form.pinOrPassword.trim().length < 6) {
      pushToast('Enter name, username, and a strong PIN/password (min 6 chars).', 'error');
      return;
    }
    try {
      const created = await createStaffLoginCloud({
        ownerUid,
        institutionKey: institutionKey || db.settings.email || ownerUid,
        institutionCode: db.settings.institutionCode || '',
        role: form.role,
        displayName: form.displayName.trim(),
        username: form.username.trim().toLowerCase(),
        pinOrPassword: form.pinOrPassword.trim(),
        phone: form.phone.trim(),
        branchId: form.branchId || db.branches[0]?.id || undefined,
        teacherId: form.role === 'teacher' ? form.teacherId || undefined : undefined,
        assignedClassIds: form.role === 'teacher' ? form.assignedClassIds : [],
        deviceLockEnabled: form.deviceLockEnabled,
        allowedStartTime: form.allowedStartTime || '',
        allowedEndTime: form.allowedEndTime || '',
      });
      setCreateOpen(false);
      setRestoreHint(null);
      setForm({
        role: 'card_marker',
        displayName: '',
        username: '',
        pinOrPassword: '',
        phone: '',
        branchId: '',
        teacherId: '',
        assignedClassIds: [],
        deviceLockEnabled: true,
        allowedStartTime: '',
        allowedEndTime: '',
      });
      await Promise.all([loadAccounts(), loadSecurityLogs()]);
      pushToast(
        `Saved ${ROLE_LABELS[created.role]} login directly to Firebase. Device Lock is ${created.deviceLockEnabled === false ? 'OFF' : 'ON'}.`,
        'success',
      );
    } catch (err) {
      if (isRulesPermissionError(err)) {
        pushToast('Publish the updated firestore.rules in Firebase Console (eng-lms) first.', 'error');
      } else {
        pushToast(err instanceof Error ? err.message : 'Could not create staff login.', 'error');
      }
    }
  };

  const patchStaffAccount = async (
    accountId: string,
    payload: Record<string, unknown>,
    successMsg?: string,
  ) => {
    if (!ownerUid) return false;
    const target = accounts.find((a) => a.id === accountId);
    if (!target) return false;
    try {
      await updateStaffLoginCloud(ownerUid, target, payload as Parameters<typeof updateStaffLoginCloud>[2]);
      await Promise.all([loadAccounts(), loadSecurityLogs()]);
      if (successMsg) pushToast(successMsg, 'success');
      return true;
    } catch (err) {
      if (isRulesPermissionError(err)) {
        pushToast('Publish the updated firestore.rules in Firebase Console (eng-lms) first.', 'error');
      } else {
        pushToast(err instanceof Error ? err.message : 'Could not update staff account.', 'error');
      }
      return false;
    }
  };

  const toggleAccountStatus = async (acc: StaffAccount) => {
    const nextStatus = acc.status === 'active' ? 'disabled' : 'active';
    await patchStaffAccount(
      acc.id,
      { status: nextStatus },
      `${acc.displayName} ${nextStatus === 'active' ? 'enabled' : 'disabled and logged out'}.`,
    );
  };

  const handleDeviceAction = async (
    acc: StaffAccount,
    deviceId: string,
    action: 'approve' | 'block' | 'remove',
    deviceLabel: string,
  ) => {
    const msg =
      action === 'approve'
        ? `Approved ${deviceLabel} for ${acc.displayName}.`
        : action === 'block'
        ? `Blocked and signed out ${deviceLabel}.`
        : `Removed ${deviceLabel}.`;
    await patchStaffAccount(acc.id, { deviceAction: { deviceId, action } }, msg);
  };

  const handleUnlockAccount = async (acc: StaffAccount) => {
    await patchStaffAccount(acc.id, { unlock: true }, `Unlocked ${acc.displayName}.`);
  };

  const submitPinReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || newPin.trim().length < 6) {
      pushToast('New PIN / password must be at least 6 characters.', 'error');
      return;
    }
    const ok = await patchStaffAccount(
      resetTarget.id,
      { pinOrPassword: newPin.trim() },
      'PIN / password updated and previous sessions disabled immediately.',
    );
    if (ok) {
      setResetTarget(null);
      setNewPin('');
    }
  };

  const confirmDeleteAccount = async () => {
    if (!deleteTarget || !ownerUid) return;
    const target = accounts.find((a) => a.id === deleteTarget.id);
    try {
      if (target) {
        await deleteStaffLoginCloud(ownerUid, target);
      }
      const removedMetaId = `${LOGIN_META_PREFIX}${deleteTarget.username.trim().toLowerCase()}`;
      updateDb((prev) => ({
        ...prev,
        staff: prev.staff.filter((s) => s.id !== removedMetaId),
      }));
      await Promise.all([loadAccounts(), loadSecurityLogs()]);
      pushToast(`Removed login account ${deleteTarget.username}.`, 'info');
    } catch {
      pushToast('Could not remove staff account.', 'error');
    }
    setDeleteTarget(null);
  };

  const openRestoreModal = (backup: StaffMember) => {
    const loginRole = directoryRoleToLoginRole(backup.role);
    setForm({
      role: loginRole,
      displayName: backup.name,
      username: backup.email.trim().toLowerCase(),
      pinOrPassword: '',
      phone: backup.phone || '',
      branchId: backup.branchId || db.branches[0]?.id || '',
      teacherId: '',
      assignedClassIds: [],
      deviceLockEnabled: true,
      allowedStartTime: '',
      allowedEndTime: '',
    });
    setRestoreHint(`Restoring login for ${backup.name} (${backup.email}). Set a new PIN / password (min 6 characters) to re-enable access.`);
    setCreateOpen(true);
  };

  const permKeys: Array<keyof StaffMember['permissions']> = [
    'students',
    'attendance',
    'finance',
    'academics',
    'communication',
    'settings',
    'viewOnly',
  ];

  const addStaff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const member: StaffMember = {
      id: `stf-${Date.now()}`,
      name: name.trim(),
      email: email.trim(),
      phone: '',
      role,
      branchId: db.branches[0]?.id ?? '',
      status: 'active',
      lastLogin: 'Never',
      permissions: {
        students: role === 'Branch Manager' || role === 'Administrator' || role === 'Receptionist',
        attendance: true,
        finance: role === 'Branch Manager' || role === 'Administrator' || role === 'Cashier' || role === 'Accountant',
        academics: role === 'Branch Manager' || role === 'Administrator' || role === 'Academic Coordinator',
        communication: role === 'Branch Manager' || role === 'Administrator' || role === 'Receptionist',
        settings: role === 'Branch Manager' || role === 'Administrator' || role === 'Institution Owner',
        viewOnly: false,
      },
    };
    updateDb((prev) => ({ ...prev, staff: [...prev.staff, member] }));
    setName('');
    setEmail('');
    pushToast(`Added staff member ${member.name}.`, 'success');
  };

  const togglePermission = (staffId: string, key: keyof StaffMember['permissions']) => {
    updateDb((prev) => ({
      ...prev,
      staff: prev.staff.map((st) =>
        st.id === staffId
          ? { ...st, permissions: { ...st.permissions, [key]: !st.permissions[key] } }
          : st,
      ),
    }));
    pushToast('Updated staff role permission.', 'info');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold" style={{ color: 'var(--theme-primary)' }}>
            {tr('Staff Logins & Security')}
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            {tr('Delegate Managers, Teachers, and Card Markers with trusted device approvals and login protection.')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void copyStaffUrl()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-slate-300 bg-white rounded-lg hover:bg-slate-50"
          >
            <Copy className="w-3.5 h-3.5" /> {tr('Copy Login Link')}
          </button>
          <button
            type="button"
            onClick={() => {
              setRestoreHint(null);
              setCreateOpen(true);
            }}
            className="theme-accent-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg"
          >
            <Plus className="w-4 h-4" /> {tr('Add Login Account')}
          </button>
        </div>
      </div>

      {/* Pending Device Approval Banner */}
      {pendingApprovals.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-amber-900">
            <ShieldCheck className="w-5 h-5 shrink-0" />
            <div>
              <p className="text-sm font-bold">
                {pendingApprovals.length} New Device Approval Request{pendingApprovals.length > 1 ? 's' : ''}
              </p>
              <p className="text-xs text-amber-800">
                Verify the 6-digit code with your staff member before approving. Block any unrecognized phone or PC immediately.
              </p>
            </div>
          </div>
          <div className="space-y-2">
            {pendingApprovals.map(({ account, device }) => (
              <div
                key={`${account.id}-${device.deviceId}`}
                className="bg-white border border-amber-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#10233F]">
                    {account.displayName} ({ROLE_LABELS[account.role]}) · {device.label}
                  </p>
                  <p className="text-[11px] font-mono-num text-[#64748B]">
                    Request Code:{' '}
                    <span className="font-black text-amber-900 bg-amber-100 px-1.5 py-0.5 rounded">
                      {device.requestCode || '------'}
                    </span>
                    {device.lastIp ? ` · IP ${device.lastIp}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleDeviceAction(account, device.deviceId, 'approve', device.label)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg bg-[#15803D] text-white hover:bg-[#166534]"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeviceAction(account, device.deviceId, 'block', device.label)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg bg-[#DC2626] text-white hover:bg-[#B91C1C]"
                  >
                    <Ban className="w-3.5 h-3.5" /> Block
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Accounts / Security Log Tabs */}
      <div className="flex gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('accounts')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-colors ${
            activeTab === 'accounts'
              ? 'border-[var(--theme-accent)] text-[#10233F]'
              : 'border-transparent text-[#64748B] hover:text-[#10233F]'
          }`}
        >
          {tr('Login Accounts')} ({accounts.length})
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('security');
            void loadSecurityLogs();
          }}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-colors ${
            activeTab === 'security'
              ? 'border-[var(--theme-accent)] text-[#10233F]'
              : 'border-transparent text-[#64748B] hover:text-[#10233F]'
          }`}
        >
          {tr('Security Log')} ({securityLogs.length})
        </button>
      </div>

      {activeTab === 'accounts' ? (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[var(--theme-accent)]" />
              <h2 className="text-sm font-bold text-[#10233F]">{tr('Managers, Teachers & Card Markers')}</h2>
            </div>
            <button
              type="button"
              onClick={() => {
                void loadAccounts();
                void loadSecurityLogs();
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#64748B] hover:text-[#10233F]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingAccounts ? 'animate-spin' : ''}`} /> {tr('Refresh')}
            </button>
          </div>

          {accountsError && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 text-amber-950 min-w-0">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-bold">
                      {rulesPermissionBlocked
                        ? tr('One-Time Step: Publish Updated Firestore Rules on eng-lms')
                        : tr('Could not load staff logins')}
                    </p>
                    <p className="text-[11px] text-amber-900 break-words">{accountsError}</p>
                    {rulesPermissionBlocked && (
                      <ol className="text-[11px] text-amber-900 list-decimal list-inside space-y-0.5 pt-1">
                        <li>{tr('Click')} <strong>{tr('Copy Rules')}</strong> {tr('below.')}</li>
                        <li>{tr('Click')} <strong>{tr('Open Firebase Rules')}</strong>, {tr('replace the rules text, and click')} <strong>{tr('Publish')}</strong>.</li>
                        <li>{tr('Come back here and click')} <strong>{tr('Check Again')}</strong>.</li>
                      </ol>
                    )}
                    {rulesPermissionBlocked && backupStaffEntries.length > 0 && (
                      <p className="text-[11px] font-semibold text-emerald-800 pt-1">
                        {tr(`Good news: ${backupStaffEntries.length} staff backup record(s) are safely stored in Firebase and will appear for 1-click restore right after you publish the rules.`)} ({backupStaffEntries.map((s) => s.name).join(', ')})
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {rulesPermissionBlocked && (
                    <>
                      <button
                        type="button"
                        onClick={() => void copyFirestoreRules()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-[#10233F] text-white hover:opacity-90"
                      >
                        {rulesCopied ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {rulesCopied ? 'Copied!' : 'Copy Rules'}
                      </button>
                      <a
                        href="https://console.firebase.google.com/project/eng-lms/firestore/databases/-default-/rules"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg border border-amber-400 bg-white text-amber-950 hover:bg-amber-100"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Open Firebase Rules
                      </a>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => void loadAccounts()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-amber-600 text-white hover:bg-amber-700"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingAccounts ? 'animate-spin' : ''}`} /> Check Again
                  </button>
                </div>
              </div>
              {rulesPermissionBlocked && (
                <div className="pt-1 border-t border-amber-200">
                  <button
                    type="button"
                    onClick={() => setShowRulesBox((v) => !v)}
                    className="text-[11px] font-bold text-amber-900 underline"
                  >
                    {showRulesBox ? 'Hide firestore.rules text' : 'View firestore.rules text (manual copy)'}
                  </button>
                  {showRulesBox && (
                    <textarea
                      readOnly
                      value={firestoreRulesText}
                      onFocus={(e) => e.currentTarget.select()}
                      className="mt-2 w-full h-56 p-2.5 text-[10px] font-mono bg-white border border-amber-300 rounded-lg text-slate-800"
                    />
                  )}
                </div>
              )}
            </div>
          )}

          {missingBackups.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 space-y-2.5">
              <div className="flex items-start gap-2.5 text-amber-900">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <div>
                  <p className="text-xs font-bold">
                    {missingBackups.length} Backed-up Staff Login{missingBackups.length > 1 ? 's' : ''} Need Password Restore
                  </p>
                  <p className="text-[11px] text-amber-800 mt-0.5">
                    Passwords are never stored in backups. Click Restore Login to set a new PIN / password in Firebase Auth and re-enable direct cloud sign-in.
                  </p>
                </div>
              </div>
              <div className="space-y-2">
                {missingBackups.map((backup) => (
                  <div
                    key={backup.id}
                    className="bg-white border border-amber-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#10233F] truncate">{backup.name}</p>
                      <p className="text-[11px] font-mono-num text-[#64748B] truncate">
                        {backup.email} · {ROLE_LABELS[directoryRoleToLoginRole(backup.role)]}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openRestoreModal(backup)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-amber-600 text-white hover:bg-amber-700 shrink-0"
                    >
                      <KeyRound className="w-3.5 h-3.5" /> Restore Login
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {accounts.length === 0 ? (
            accountsError ? null : (
              <EmptyState
                title="No staff logins created yet"
                description="Create a Manager to add students and classes, Card Markers for fast QR scanning, or Teachers for scoped class logs."
                actionLabel="Add Login Account"
                onAction={() => {
                  setRestoreHint(null);
                  setCreateOpen(true);
                }}
              />
            )
          ) : (
            <>
              {/* Mobile card list */}
              <div className="md:hidden space-y-2.5">
                {accounts.map((acc) => {
                  const locked = isAccountLocked(acc);
                  const pendingCount = (acc.approvedDevices || []).filter((d) => d.status === 'pending').length;
                  const approvedCount = (acc.approvedDevices || []).filter((d) => d.status === 'approved').length;

                  return (
                    <div key={acc.id} className="border border-slate-200 rounded-xl p-3.5 space-y-2.5 bg-slate-50/60">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#10233F] truncate">{acc.displayName}</p>
                          <p className="text-xs font-mono-num text-[#64748B] truncate">
                            {acc.username} · {ROLE_LABELS[acc.role]}
                          </p>
                        </div>
                        <StatusLabel status={locked ? 'suspended' : acc.status} />
                      </div>
                      <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                        <span className={`px-2 py-0.5 rounded-md ${acc.deviceLockEnabled === false ? 'bg-slate-200 text-slate-700' : 'bg-emerald-50 text-emerald-800 border border-emerald-200'}`}>
                          {acc.deviceLockEnabled === false ? 'Device Lock OFF' : `Device Lock ON (${approvedCount})`}
                        </span>
                        {pendingCount > 0 && (
                          <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300">
                            {pendingCount} {tr('Pending')}
                          </span>
                        )}
                        {acc.allowedStartTime && acc.allowedEndTime && (
                          <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200 inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" /> {acc.allowedStartTime}–{acc.allowedEndTime}
                          </span>
                        )}
                        {locked && (
                          <span className="px-2 py-0.5 rounded-md bg-red-100 text-red-800">{tr('Locked')}</span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#64748B]">
                        {acc.role === 'manager'
                          ? tr('Students, Classes, Teachers & Scan/Pay')
                          : acc.role === 'card_marker'
                          ? tr('All Classes (Fast Scan & Pay)')
                          : acc.assignedClassIds.length > 0
                          ? acc.assignedClassIds
                              .map((cid) => db.classes.find((c) => c.id === cid)?.title || cid)
                              .join(', ')
                          : tr('No classes assigned yet')}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-slate-200/80">
                        <button
                          type="button"
                          onClick={() => setDevicesTargetId(acc.id)}
                          className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 text-[11px] font-semibold rounded-lg border border-slate-200 bg-white text-[#10233F]"
                        >
                          <Smartphone className="w-3.5 h-3.5" /> {tr('Devices')}
                        </button>
                        {locked && (
                          <button
                            type="button"
                            onClick={() => void handleUnlockAccount(acc)}
                            className="px-2.5 py-1.5 text-[11px] font-bold rounded-lg bg-amber-100 text-amber-900 border border-amber-300"
                          >
                            <Unlock className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setResetTarget(acc);
                            setNewPin('');
                          }}
                          className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-slate-200 bg-white text-[#475569]"
                          title={tr('Reset PIN')}
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void toggleAccountStatus(acc)}
                          className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-slate-200 bg-white text-[#B45309]"
                          title={tr(acc.status === 'active' ? 'Disable login' : 'Enable login')}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(acc)}
                          className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-red-200 bg-white text-[#DC2626]"
                          title={tr('Delete account')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[820px]">
                  <thead>
                    <tr className="border-b border-slate-200 text-[#64748B]">
                      <th className="py-2.5 pr-3">{tr('Name')}</th>
                      <th className="py-2.5 pr-3">{tr('Username')}</th>
                      <th className="py-2.5 pr-3">{tr('Role')}</th>
                      <th className="py-2.5 pr-3">{tr('Security')}</th>
                      <th className="py-2.5 pr-3">{tr('Last Sign-in')}</th>
                      <th className="py-2.5 pr-3">{tr('Status')}</th>
                      <th className="py-2.5 text-right">{tr('Actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {accounts.map((acc) => {
                      const locked = isAccountLocked(acc);
                      const pendingCount = (acc.approvedDevices || []).filter((d) => d.status === 'pending').length;
                      const approvedCount = (acc.approvedDevices || []).filter((d) => d.status === 'approved').length;

                      return (
                        <tr key={acc.id} className="hover:bg-slate-50">
                          <td className="py-3 pr-3 font-bold text-[#10233F]">{acc.displayName}</td>
                          <td className="py-3 pr-3 font-mono-num text-[#475569]">{acc.username}</td>
                          <td className="py-3 pr-3 font-semibold text-[#10233F]">{tr(ROLE_LABELS[acc.role])}</td>
                          <td className="py-3 pr-3">
                            <div className="flex flex-wrap gap-1">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                  acc.deviceLockEnabled === false
                                    ? 'bg-slate-100 text-slate-600'
                                    : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                }`}
                              >
                                {acc.deviceLockEnabled === false ? tr('Lock OFF') : tr(`${approvedCount} trusted`)}
                              </span>
                              {pendingCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                  {pendingCount} {tr('pending')}
                                </span>
                              )}
                              {acc.allowedStartTime && acc.allowedEndTime && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-800">
                                  {acc.allowedStartTime}–{acc.allowedEndTime}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 pr-3 text-[#64748B] text-[11px]">
                            {acc.lastLoginAt
                              ? `${new Date(acc.lastLoginAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}${acc.lastLoginDevice ? ` · ${acc.lastLoginDevice}` : ''}`
                              : tr('Never')}
                          </td>
                          <td className="py-3 pr-3">
                            {locked ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-100 text-red-800 text-[11px] font-bold">
                                <Lock className="w-3 h-3" /> {tr('Locked')}
                              </span>
                            ) : (
                              <StatusLabel status={acc.status} />
                            )}
                          </td>
                          <td className="py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {locked && (
                                <button
                                  type="button"
                                  onClick={() => void handleUnlockAccount(acc)}
                                  title={tr('Unlock account')}
                                  className="px-2 py-1 rounded-lg bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-bold inline-flex items-center gap-1"
                                >
                                  <Unlock className="w-3.5 h-3.5" /> {tr('Unlock')}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setDevicesTargetId(acc.id)}
                                title={tr('Trusted devices & shift hours')}
                                className="p-1.5 rounded-lg border border-slate-200 text-[#10233F] hover:bg-slate-100"
                              >
                                <Smartphone className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setResetTarget(acc);
                                  setNewPin('');
                                }}
                                title={tr('Reset PIN / Password')}
                                className="p-1.5 rounded-lg border border-slate-200 text-[#475569] hover:bg-slate-100"
                              >
                                <KeyRound className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void toggleAccountStatus(acc)}
                                title={tr(acc.status === 'active' ? 'Disable login' : 'Enable login')}
                                className="p-1.5 rounded-lg border border-slate-200 text-[#B45309] hover:bg-amber-50"
                              >
                                <Power className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(acc)}
                                title={tr('Delete account')}
                                className="p-1.5 rounded-lg border border-red-200 text-[#DC2626] hover:bg-red-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      ) : (
        /* Security Audit Log Panel */
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--theme-accent)]" />
              <h2 className="text-sm font-bold text-[#10233F]">{tr('Staff Sign-in & Activity Audit Log')}</h2>
            </div>
            <button
              type="button"
              onClick={() => void loadSecurityLogs()}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#64748B] hover:text-[#10233F]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingLogs ? 'animate-spin' : ''}`} /> {tr('Refresh')}
            </button>
          </div>
          {securityLogs.length === 0 ? (
            <p className="text-xs text-[#64748B] py-6 text-center">{tr('No staff security events recorded yet.')}</p>
          ) : (
            <div className="space-y-2 max-h-[480px] overflow-y-auto">
              {securityLogs.map((log) => {
                const isAlert =
                  log.event === 'LOGIN_FAILED' ||
                  log.event === 'ACCOUNT_LOCKED' ||
                  log.event === 'DEVICE_PENDING' ||
                  log.event === 'DEVICE_BLOCKED' ||
                  log.event === 'OUTSIDE_SHIFT';
                const isPositive =
                  log.event === 'LOGIN_OK' ||
                  log.event === 'DEVICE_APPROVED' ||
                  log.event === 'STUDENT_ADDED' ||
                  log.event === 'CLASS_ADDED' ||
                  log.event === 'TEACHER_ADDED';
                return (
                  <div
                    key={log.id}
                    className={`rounded-lg border p-3 text-xs flex flex-wrap items-start justify-between gap-2 ${
                      isAlert
                        ? 'border-amber-200 bg-amber-50/50'
                        : isPositive
                        ? 'border-slate-200 bg-slate-50/60'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-bold text-[#10233F]">
                        {log.event.replace(/_/g, ' ')} · <span className="font-mono-num">{log.username}</span>{' '}
                        <span className="font-normal text-[#64748B]">({log.role.replace('_', ' ')})</span>
                      </p>
                      <p className="text-[#475569]">{log.detail}</p>
                      {(log.deviceLabel || log.ip) && (
                        <p className="text-[10px] font-mono-num text-[#64748B]">
                          {[log.deviceLabel, log.ip ? `IP ${log.ip}` : ''].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </div>
                    <span className="text-[10px] font-mono-num text-[#64748B] shrink-0">
                      {new Date(log.timestamp).toLocaleString()}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Legacy Office Role Matrix */}
      <div className="pt-2 space-y-4">
        <h2 className="text-sm font-bold text-[#10233F]">{tr('Office Staff Directory & Permissions')}</h2>
        <form onSubmit={addStaff} className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <label className="block">
            <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Staff Name *')}</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={tr('Full name')} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Email')}</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="staff@institute.lk" className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Role')}</span>
            <select value={role} onChange={(e) => setRole(e.target.value as StaffMember['role'])} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              {(['Branch Manager', 'Administrator', 'Cashier', 'Receptionist', 'Attendance Operator', 'Academic Coordinator', 'Accountant'] as const).map((r) => (
                <option key={r} value={r}>{tr(r)}</option>
              ))}
            </select>
          </label>
          <button type="submit" className="theme-accent-btn px-4 py-2 text-xs font-semibold rounded-lg h-[38px]">{tr('Add Staff Member')}</button>
        </form>

        {db.staff.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[780px]">
              <thead>
                <tr className="border-b border-slate-200 text-[#64748B]">
                  <th className="py-2.5 pr-3 font-semibold">{tr('Staff Member')}</th>
                  <th className="py-2.5 pr-3 font-semibold">{tr('Role')}</th>
                  {permKeys.map((k) => (
                    <th key={k} className="py-2.5 px-2 font-semibold text-center capitalize">
                      {k === 'viewOnly' ? tr('View Only') : tr(k)}
                    </th>
                  ))}
                  <th className="py-2.5 pl-3 text-right font-semibold">{tr('Status')}</th>
                  <th className="py-2.5 pl-3 text-right font-semibold">{tr('Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.staff.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-3">
                      <p className="font-bold" style={{ color: 'var(--theme-primary)' }}>{st.name}</p>
                      {(st.email || st.phone) && (
                        <p className="text-[11px] text-[#64748B]">{[st.email, st.phone].filter(Boolean).join(' · ')}</p>
                      )}
                    </td>
                    <td className="py-3 pr-3 text-[#475569]">{tr(st.role)}</td>
                    {permKeys.map((k) => (
                      <td key={k} className="py-3 px-2 text-center">
                        <input
                          type="checkbox"
                          aria-label={`${st.name} permission ${k}`}
                          checked={st.permissions[k]}
                          onChange={() => togglePermission(st.id, k)}
                        />
                      </td>
                    ))}
                    <td className="py-3 pl-3 text-right"><StatusLabel status={st.status} /></td>
                    <td className="py-3 pl-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingStaff(st);
                            setEditStaffDraft({
                              name: st.name,
                              email: st.email || '',
                              phone: st.phone || '',
                              role: st.role,
                              status: st.status,
                            });
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#10233F] border border-slate-300 rounded-md hover:bg-slate-100"
                        >
                          <Edit2 className="w-3 h-3" /> {tr('Edit')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteStaffTarget(st)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-red-700 border border-red-200 rounded-md hover:bg-red-50"
                        >
                          <Trash2 className="w-3 h-3" /> {tr('Delete')}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Staff Login Modal */}
      <Modal
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          setRestoreHint(null);
        }}
        title={restoreHint ? 'Restore Staff Login Account' : 'Add Staff Login Account'}
        subtitle="They sign in through the normal login portal. New devices are blocked until you approve them."
      >
        <form onSubmit={(e) => void createStaffAccount(e)} className="space-y-4">
          {restoreHint && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-[11px] font-semibold text-amber-900">
              {restoreHint}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setForm((f) => ({ ...f, role: 'card_marker' }))}
              className={`py-2.5 px-2 text-xs font-bold rounded-xl border ${form.role === 'card_marker' ? 'bg-[#10233F] text-white border-[#10233F]' : 'bg-white text-[#475569] border-slate-300'}`}
            >
              {tr('Card Marker')}
              <span className="block text-[10px] font-normal opacity-80">{tr('Fast Scan & Pay')}</span>
            </button>
            <button
              type="button"
              onClick={() => setForm((f) => ({ ...f, role: 'manager' }))}
              className={`py-2.5 px-2 text-xs font-bold rounded-xl border ${form.role === 'manager' ? 'bg-[#2563EB] text-white border-[#2563EB]' : 'bg-white text-[#475569] border-slate-300'}`}
            >
              {tr('Manager')}
              <span className="block text-[10px] font-normal opacity-80">{tr('Add Students & Classes')}</span>
            </button>
            <button
              type="button"
              onClick={() => setForm((f) => ({ ...f, role: 'teacher' }))}
              className={`py-2.5 px-2 text-xs font-bold rounded-xl border ${form.role === 'teacher' ? 'bg-[#15803D] text-white border-[#15803D]' : 'bg-white text-[#475569] border-slate-300'}`}
            >
              {tr('Teacher')}
              <span className="block text-[10px] font-normal opacity-80">{tr('Scoped Class Logs')}</span>
            </button>
          </div>

          <label className="block">
            <span className="text-xs font-bold text-[#10233F]">{tr('Display Name *')}</span>
            <input
              required
              value={form.displayName}
              onChange={(e) => setForm({ ...form, displayName: e.target.value })}
              placeholder={tr('e.g. Kamal Perera')}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-bold text-[#10233F]">{tr('Username *')}</span>
              <input
                required
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                placeholder={tr('e.g. kamal.mgr')}
                className="mt-1 w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-[#10233F]">{tr('PIN / Password * (min 6 chars)')}</span>
              <input
                required
                minLength={6}
                type="password"
                value={form.pinOrPassword}
                onChange={(e) => setForm({ ...form, pinOrPassword: e.target.value })}
                placeholder={tr('At least 6 characters')}
                className="mt-1 w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
              />
            </label>
          </div>

          {/* Security Options */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-3">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={form.deviceLockEnabled}
                onChange={(e) => setForm({ ...form, deviceLockEnabled: e.target.checked })}
                className="mt-0.5"
              />
              <div>
                <p className="text-xs font-bold text-[#10233F]">{tr('Trusted Device Lock (Recommended)')}</p>
                <p className="text-[11px] text-[#64748B]">
                  {tr('Even if a student sees the login details, any new phone or computer is blocked until you approve its 6-digit code.')}
                </p>
              </div>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-[11px] font-semibold text-[#475569]">{tr('Shift Start (Optional)')}</span>
                <input
                  type="time"
                  value={form.allowedStartTime}
                  onChange={(e) => setForm({ ...form, allowedStartTime: e.target.value })}
                  className="mt-1 w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono-num"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-semibold text-[#475569]">{tr('Shift End (Optional)')}</span>
                <input
                  type="time"
                  value={form.allowedEndTime}
                  onChange={(e) => setForm({ ...form, allowedEndTime: e.target.value })}
                  className="mt-1 w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono-num"
                />
              </label>
            </div>
          </div>

          {form.role === 'teacher' && (
            <div className="space-y-3">
              {db.teachers.length > 0 && (
                <label className="block">
                  <span className="text-xs font-bold text-[#10233F]">{tr('Link Teacher Profile (Optional)')}</span>
                  <select
                    value={form.teacherId}
                    onChange={(e) => setForm({ ...form, teacherId: e.target.value })}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">{tr('None')}</option>
                    {db.teachers.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </label>
              )}

              <div>
                <p className="text-xs font-bold text-[#10233F] mb-1.5">{tr('Assign Classes (Teacher will only see these)')}</p>
                {db.classes.length === 0 ? (
                  <p className="text-xs text-[#64748B]">{tr('No classes created yet. Add classes first.')}</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto border border-slate-200 rounded-lg p-2.5">
                    {db.classes.map((cls) => (
                      <label key={cls.id} className="flex items-center gap-2 text-xs text-[#172033] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.assignedClassIds.includes(cls.id)}
                          onChange={() => toggleClassAssignment(cls.id)}
                        />
                        <span className="truncate">{cls.title}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg">
              {tr('Cancel')}
            </button>
            <button type="submit" className="theme-accent-btn px-5 py-2 text-xs font-bold rounded-lg">
              {tr('Create Login Account')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Trusted Devices & Shift Window Modal */}
      <Modal
        open={Boolean(devicesTarget)}
        onClose={() => setDevicesTargetId(null)}
        title={`Devices & Security — ${devicesTarget?.displayName || ''}`}
        subtitle={devicesTarget ? `${tr(ROLE_LABELS[devicesTarget.role])} · ${devicesTarget.username}` : undefined}
      >
        {devicesTarget && (
          <div className="space-y-4">
            <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer">
              <div>
                <p className="text-xs font-bold text-[#10233F]">{tr('Trusted Device Lock')}</p>
                <p className="text-[11px] text-[#64748B]">{tr('Require your approval before any new device can sign in.')}</p>
              </div>
              <input
                type="checkbox"
                checked={devicesTarget.deviceLockEnabled !== false}
                onChange={(e) =>
                  void patchStaffAccount(
                    devicesTarget.id,
                    { deviceLockEnabled: e.target.checked },
                    `Device Lock turned ${e.target.checked ? 'ON' : 'OFF'}.`,
                  )
                }
              />
            </label>

            <div className="space-y-2">
              <p className="text-xs font-bold text-[#10233F]">{tr('Registered Devices')}</p>
              {!devicesTarget.approvedDevices || devicesTarget.approvedDevices.length === 0 ? (
                <p className="text-xs text-[#64748B] border border-dashed border-slate-300 rounded-lg p-4 text-center">
                  {tr('No devices have tried to sign in yet.')}
                </p>
              ) : (
                devicesTarget.approvedDevices.map((dev) => (
                  <div
                    key={dev.deviceId}
                    className="border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#10233F] truncate">{dev.label}</p>
                      <p className="text-[11px] font-mono-num text-[#64748B]">
                        {tr('Status')}: <span className="font-bold uppercase">{tr(dev.status)}</span>
                        {dev.requestCode ? ` · ${tr('Code')} ${dev.requestCode}` : ''}
                        {dev.lastIp ? ` · ${dev.lastIp}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {dev.status !== 'approved' && (
                        <button
                          type="button"
                          onClick={() => void handleDeviceAction(devicesTarget, dev.deviceId, 'approve', dev.label)}
                          className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-[#15803D] text-white"
                        >
                          {tr('Approve')}
                        </button>
                      )}
                      {dev.status !== 'blocked' && (
                        <button
                          type="button"
                          onClick={() => void handleDeviceAction(devicesTarget, dev.deviceId, 'block', dev.label)}
                          className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-[#DC2626] text-white"
                        >
                          {tr('Block')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDeviceAction(devicesTarget, dev.deviceId, 'remove', dev.label)}
                        className="px-2 py-1 text-[11px] font-semibold rounded-lg border border-slate-300 text-[#475569]"
                      >
                        {tr('Remove')}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Reset PIN Modal */}
      <Modal open={Boolean(resetTarget)} onClose={() => setResetTarget(null)} title={`Reset PIN — ${resetTarget?.displayName || ''}`} maxWidth="md">
        <form onSubmit={(e) => void submitPinReset(e)} className="space-y-4">
          <label className="block">
            <span className="text-xs font-bold text-[#10233F]">{tr('New PIN / Password (min 6 characters)')}</span>
            <input
              required
              minLength={6}
              type="password"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              className="mt-1 w-full px-3 py-2.5 text-sm font-mono-num border border-slate-300 rounded-lg"
            />
          </label>
          <p className="text-[11px] text-[#64748B]">
            {tr('Resetting the PIN automatically logs out all active sessions for this account and clears any lockout.')}
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setResetTarget(null)} className="px-4 py-2 text-xs border border-slate-300 rounded-lg">{tr('Cancel')}</button>
            <button type="submit" className="theme-accent-btn px-5 py-2 text-xs font-bold rounded-lg">{tr('Update PIN')}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDeleteAccount()}
        title="Remove Staff Login Account"
        description={`Are you sure you want to permanently remove login access for ${deleteTarget?.displayName} (${deleteTarget?.username})?`}
        confirmLabel="Remove Account"
      />

      <Modal
        open={Boolean(editingStaff)}
        onClose={() => setEditingStaff(null)}
        title="Edit Staff Member"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!editingStaff || !editStaffDraft.name.trim()) return;
            updateDb((prev) => ({
              ...prev,
              staff: prev.staff.map((st) =>
                st.id === editingStaff.id
                  ? {
                      ...st,
                      name: editStaffDraft.name.trim(),
                      email: editStaffDraft.email.trim(),
                      phone: editStaffDraft.phone.trim(),
                      role: editStaffDraft.role,
                      status: editStaffDraft.status,
                    }
                  : st,
              ),
            }));
            pushToast(`Updated staff member ${editStaffDraft.name.trim()}.`, 'success');
            setEditingStaff(null);
          }}
          className="space-y-3.5"
        >
          <label className="block">
            <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Full Name *')}</span>
            <input
              required
              value={editStaffDraft.name}
              onChange={(e) => setEditStaffDraft((d) => ({ ...d, name: e.target.value }))}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Email (Optional)')}</span>
              <input
                type="email"
                value={editStaffDraft.email}
                onChange={(e) => setEditStaffDraft((d) => ({ ...d, email: e.target.value }))}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Phone (Optional)')}</span>
              <input
                value={editStaffDraft.phone}
                onChange={(e) => setEditStaffDraft((d) => ({ ...d, phone: e.target.value }))}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Role')}</span>
              <select
                value={editStaffDraft.role}
                onChange={(e) => setEditStaffDraft((d) => ({ ...d, role: e.target.value as StaffMember['role'] }))}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {(['Branch Manager', 'Administrator', 'Cashier', 'Receptionist', 'Attendance Operator', 'Academic Coordinator', 'Accountant'] as const).map((r) => (
                  <option key={r} value={r}>{tr(r)}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Status')}</span>
              <select
                value={editStaffDraft.status}
                onChange={(e) => setEditStaffDraft((d) => ({ ...d, status: e.target.value as StaffMember['status'] }))}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="active">{tr('Active')}</option>
                <option value="suspended">{tr('Suspended')}</option>
              </select>
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setEditingStaff(null)} className="px-4 py-2 text-xs border border-slate-300 rounded-lg">{tr('Cancel')}</button>
            <button type="submit" className="theme-accent-btn px-5 py-2 text-xs font-bold rounded-lg">{tr('Update Staff Member')}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteStaffTarget)}
        onClose={() => setDeleteStaffTarget(null)}
        onConfirm={() => {
          if (!deleteStaffTarget) return;
          updateDb((prev) => ({
            ...prev,
            staff: prev.staff.filter((s) => s.id !== deleteStaffTarget.id),
          }));
          pushToast(`Removed staff member ${deleteStaffTarget.name}.`, 'info');
          setDeleteStaffTarget(null);
        }}
        title="Delete Staff Member"
        description={
          deleteStaffTarget
            ? `Remove ${deleteStaffTarget.name} from your Office Staff Directory?`
            : ''
        }
        confirmLabel="Delete Staff"
      />
    </div>
  );
};

export const CashHandoversModule: React.FC = () => {
  const { db, syncWorkspaceToServer, pushToast, tr } = useApp();
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    await syncWorkspaceToServer('pull');
    setRefreshing(false);
    pushToast('Synced latest Card Marker handovers.', 'success');
  };

  const handovers = Array.isArray(db.cashHandovers) ? db.cashHandovers : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold" style={{ color: 'var(--theme-primary)' }}>
            {tr('Card Marker Daily Cash Handovers')}
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            {tr('End-of-shift cash summaries submitted from Card Marker desks.')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleRefresh()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-slate-300 bg-white rounded-lg hover:bg-slate-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} /> {tr('Sync Handovers')}
        </button>
      </div>

      {handovers.length === 0 ? (
        <EmptyState
          title="No cash handovers submitted yet"
          description="When a Card Marker closes their daily shift from the Card Marker console, their cash breakdown appears here."
        />
      ) : (
        <div className="space-y-3">
          {handovers.map((h) => {
            const breakdown = Array.isArray(h.classBreakdown) ? h.classBreakdown : [];
            return (
              <div key={h.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-[#10233F]">{h.markerName}</p>
                    <p className="text-xs font-mono-num text-[#64748B]">
                      {h.date} · Shift {h.openedAt}–{h.closedAt} · {h.receiptCount} receipts
                    </p>
                  </div>
                  <p className="text-xl font-black font-mono-num text-[#15803D]">{formatLkr(h.totalCash)}</p>
                </div>
                {breakdown.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs">
                    {breakdown.map((b) => (
                      <div key={b.classId} className="px-3 py-2 rounded-lg bg-slate-50 flex justify-between">
                        <span className="truncate text-[#475569]">{b.classTitle} ({b.count})</span>
                        <span className="font-mono-num font-bold text-[#10233F]">{formatLkr(b.subtotal)}</span>
                      </div>
                    ))}
                  </div>
                )}
                {h.notes && <p className="text-xs text-[#64748B] italic">{h.notes}</p>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
