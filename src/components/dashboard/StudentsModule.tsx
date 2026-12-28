import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Download,
  Edit2,
  Plus,
  Search,
  Trash2,
  Upload,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { useApp } from '../../data/dataService';
import {
  buildMonthPaymentLookupMap,
  calculateAttendancePercentage,
  calculateGrade,
  calculateInvoiceBalance,
  deriveInstitutionIdPrefix,
  downloadCsv,
  extractStudentIdNumber,
  findActiveGatePass,
  findDuplicateStudentGroups,
  formatLkr,
  generateSecureCardToken,
  generateUniqueStudentId,
  getGatePassDates,
  getSriLankaDate,
  matchesStudentSearch,
  normalizeSriLankanPhone,
  parseCsvRows,
  validateSriLankanPhone,
} from '../../utils/logic';
import type { Student, StudentGatePass } from '../../types';
import {
  Avatar,
  ConfirmDialog,
  EmptyState,
  Modal,
  Pagination,
  QrCodeSvg,
  StatusLabel,
} from '../ui/SharedUI';

type SortOption = 'newest' | 'name_asc' | 'id_asc' | 'grade_asc';
type FeeFilter = 'All' | 'paid' | 'unpaid' | 'free';

interface ParsedImportRow {
  rowNo: number;
  name: string;
  school: string;
  grade: string;
  parentName: string;
  parentPhone: string;
  phone: string;
  address: string;
  freeCard: boolean;
  error?: string;
  duplicateWarning?: string;
}

const GRADE_OPTIONS = Array.from({ length: 13 }, (_, i) => `Grade ${i + 1}`);

export const StudentsModule: React.FC = () => {
  const { db, updateDb, flushCloudSyncNow, openStudentProfile, setDashboardSection, pushToast, tr } = useApp();
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [gradeFilter, setGradeFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [feeFilter, setFeeFilter] = useState<FeeFilter>('All');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkEnrollClassId, setBulkEnrollClassId] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [classPickerSearch, setClassPickerSearch] = useState('');
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);
  const [formError, setFormError] = useState('');

  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importClassId, setImportClassId] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [draft, setDraft] = useState({
    name: '',
    school: '',
    grade: 'Grade 10',
    phone: '',
    parentName: '',
    parentPhone: '',
    parentEmail: '',
    address: '',
    branchId: db.branches[0]?.id ?? '',
    enrolledClassIds: [] as string[],
    scholarshipDiscountPercent: 0,
    freeCard: false,
  });

  const currentMonth = getSriLankaDate().slice(0, 7);

  // O(1) lookup maps for large-scale filtering & summary KPIs
  const classTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of db.classes) map.set(c.id, c.title);
    return map;
  }, [db.classes]);

  const monthPaidMap = useMemo(
    () => buildMonthPaymentLookupMap(db.payments, currentMonth),
    [db.payments, currentMonth],
  );

  const invoiceDueByStudent = useMemo(() => {
    const map = new Map<string, number>();
    for (const inv of db.invoices) {
      const bal = calculateInvoiceBalance(inv);
      if (bal > 0) map.set(inv.studentId, (map.get(inv.studentId) ?? 0) + bal);
    }
    return map;
  }, [db.invoices]);

  const studentFeeStateMap = useMemo(() => {
    const map = new Map<string, 'paid' | 'unpaid' | 'free'>();
    for (const s of db.students) {
      if (s.freeCard || s.scholarshipDiscountPercent >= 100) {
        map.set(s.id, 'free');
        continue;
      }
      if (s.enrolledClassIds.length === 0) {
        const due = invoiceDueByStudent.get(s.id) ?? 0;
        map.set(s.id, due > 0 ? 'unpaid' : 'paid');
        continue;
      }
      const allPaid = s.enrolledClassIds.every((cid) => monthPaidMap.has(`${s.id}::${cid}`));
      map.set(s.id, allPaid ? 'paid' : 'unpaid');
    }
    return map;
  }, [db.students, monthPaidMap, invoiceDueByStudent]);

  const kpis = useMemo(() => {
    let active = 0;
    let freeOrScholarship = 0;
    let unpaid = 0;
    let unassigned = 0;
    for (const s of db.students) {
      if (s.status === 'active') active += 1;
      if (s.freeCard || s.scholarshipDiscountPercent > 0) freeOrScholarship += 1;
      if (s.status === 'active' && studentFeeStateMap.get(s.id) === 'unpaid') unpaid += 1;
      if (s.enrolledClassIds.length === 0) unassigned += 1;
    }
    return { total: db.students.length, active, freeOrScholarship, unpaid, unassigned };
  }, [db.students, studentFeeStateMap]);

  const availableGrades = useMemo(() => {
    const set = new Set<string>(GRADE_OPTIONS);
    for (const s of db.students) {
      if (s.grade) set.add(s.grade);
    }
    return Array.from(set);
  }, [db.students]);

  const filtered = useMemo(() => {
    const list = db.students.filter((s) => {
      if (classFilter === '__none__' && s.enrolledClassIds.length > 0) return false;
      if (classFilter !== 'All' && classFilter !== '__none__' && !s.enrolledClassIds.includes(classFilter)) {
        return false;
      }
      if (gradeFilter !== 'All' && s.grade !== gradeFilter) return false;
      if (statusFilter !== 'All' && s.status !== statusFilter) return false;
      if (feeFilter !== 'All' && studentFeeStateMap.get(s.id) !== feeFilter) return false;
      return matchesStudentSearch(s, search);
    });

    const sorted = [...list];
    if (sortBy === 'name_asc') {
      sorted.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortBy === 'id_asc') {
      sorted.sort((a, b) => extractStudentIdNumber(a.id) - extractStudentIdNumber(b.id));
    } else if (sortBy === 'grade_asc') {
      sorted.sort((a, b) => a.grade.localeCompare(b.grade, undefined, { numeric: true }));
    }
    return sorted;
  }, [db.students, classFilter, gradeFilter, statusFilter, feeFilter, search, sortBy, studentFeeStateMap]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize],
  );

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allVisibleSelected = paginated.length > 0 && paginated.every((s) => selectedSet.has(s.id));

  const resetFilters = () => {
    setSearch('');
    setClassFilter('All');
    setGradeFilter('All');
    setStatusFilter('All');
    setFeeFilter('All');
    setSortBy('newest');
    setPage(1);
  };

  const hasActiveFilters =
    search.trim() !== '' ||
    classFilter !== 'All' ||
    gradeFilter !== 'All' ||
    statusFilter !== 'All' ||
    feeFilter !== 'All';

  const openAdd = () => {
    setEditingStudent(null);
    setFormError('');
    setClassPickerSearch('');
    setDraft({
      name: '',
      school: '',
      grade: 'Grade 10',
      phone: '',
      parentName: '',
      parentPhone: '',
      parentEmail: '',
      address: '',
      branchId: db.branches[0]?.id ?? '',
      enrolledClassIds: classFilter !== 'All' && classFilter !== '__none__' ? [classFilter] : [],
      scholarshipDiscountPercent: 0,
      freeCard: false,
    });
    setFormOpen(true);
  };

  const openEdit = (s: Student) => {
    setEditingStudent(s);
    setFormError('');
    setClassPickerSearch('');
    setDraft({
      name: s.name,
      school: s.school,
      grade: s.grade,
      phone: s.phone,
      parentName: s.parentName,
      parentPhone: s.parentPhone,
      parentEmail: s.parentEmail,
      address: s.address,
      branchId: s.branchId || db.branches[0]?.id || '',
      enrolledClassIds: Array.isArray(s.enrolledClassIds) ? [...s.enrolledClassIds] : [],
      scholarshipDiscountPercent: s.scholarshipDiscountPercent,
      freeCard: s.freeCard,
    });
    setFormOpen(true);
  };

  const saveStudent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.name.trim()) {
      const msg = tr('Student full name is required.');
      setFormError(msg);
      pushToast(msg, 'error');
      return;
    }
    if (draft.parentPhone.trim() && !validateSriLankanPhone(draft.parentPhone)) {
      const msg = tr('Enter a valid Sri Lankan parent phone number (e.g., 077 123 4567 or 771234567).');
      setFormError(msg);
      pushToast(msg, 'error');
      return;
    }
    if (draft.phone.trim() && !validateSriLankanPhone(draft.phone)) {
      const msg = tr('Enter a valid Sri Lankan student phone number (e.g., 071 123 4567 or 711234567).');
      setFormError(msg);
      pushToast(msg, 'error');
      return;
    }
    const cleanParentPhone = normalizeSriLankanPhone(draft.parentPhone);
    const cleanStudentPhone = normalizeSriLankanPhone(draft.phone);
    const cleanEnrolledIds = Array.from(new Set(draft.enrolledClassIds.filter(Boolean)));

    if (editingStudent) {
      updateDb((prev) => ({
        ...prev,
        students: prev.students.map((s) =>
          s.id === editingStudent.id
            ? {
                ...s,
                ...draft,
                name: draft.name.trim(),
                school: draft.school.trim(),
                parentName: draft.parentName.trim(),
                parentPhone: cleanParentPhone,
                phone: cleanStudentPhone,
                address: draft.address.trim(),
                branchId: draft.branchId || prev.branches[0]?.id || '',
                enrolledClassIds: cleanEnrolledIds,
                scholarshipDiscountPercent: Math.min(100, Math.max(0, Number(draft.scholarshipDiscountPercent) || 0)),
              }
            : s,
        ),
        auditLogs: [
          {
            id: `aud-${Date.now()}`,
            actor: 'Centre Owner',
            role: 'Owner',
            action: 'Updated student profile',
            target: `${draft.name.trim()} (${editingStudent.id})`,
            timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
          },
          ...prev.auditLogs,
        ],
      }));
      void flushCloudSyncNow();
      pushToast(`Updated ${draft.name.trim()}`, 'success');
    } else {
      const today = getSriLankaDate();
      const year = Number(today.slice(0, 4));
      const idPrefix = deriveInstitutionIdPrefix(db.settings);
      let assignedId = '';
      updateDb((prev) => {
        const newId = generateUniqueStudentId(prev.students, idPrefix, prev.settings);
        assignedId = newId;
        const newStudent: Student = {
          id: newId,
          name: draft.name.trim(),
          photoUrl: '',
          dob: '',
          school: draft.school.trim(),
          grade: draft.grade,
          address: draft.address.trim(),
          phone: cleanStudentPhone || cleanParentPhone,
          parentName: draft.parentName.trim(),
          parentPhone: cleanParentPhone,
          parentEmail: draft.parentEmail.trim(),
          emergencyContact: cleanParentPhone,
          branchId: draft.branchId || prev.branches[0]?.id || '',
          enrolledClassIds: cleanEnrolledIds,
          registrationDate: today,
          status: 'active',
          cardToken: generateSecureCardToken('QRK'),
          cardStatus: 'active',
          cardExpiry: `${year + 1}-12-31`,
          scholarshipDiscountPercent: Math.min(100, Math.max(0, Number(draft.scholarshipDiscountPercent) || 0)),
          freeCard: draft.freeCard,
          documents: ['Registration Form'],
        };
        return {
          ...prev,
          students: [newStudent, ...prev.students],
          auditLogs: [
            {
              id: `aud-${Date.now()}`,
              actor: 'Centre Owner',
              role: 'Owner',
              action: 'Registered new student',
              target: `${newStudent.name} (${newStudent.id})`,
              timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
            },
            ...prev.auditLogs,
          ],
        };
      });
      void flushCloudSyncNow();
      pushToast(`Registered ${draft.name.trim()} (${assignedId || 'unique ID'})`, 'success');
    }
    setFormOpen(false);
  };

  const deleteImpact = useMemo(() => {
    if (!deleteTarget) return { att: 0, pay: 0 };
    return {
      att: db.attendance.filter((a) => a.studentId === deleteTarget.id).length,
      pay: db.payments.filter((p) => p.studentId === deleteTarget.id).length,
    };
  }, [deleteTarget, db.attendance, db.payments]);

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const removedId = deleteTarget.id;
    const removedName = deleteTarget.name;
    updateDb((prev) => ({
      ...prev,
      students: prev.students.filter((s) => s.id !== removedId),
      auditLogs: [
        {
          id: `aud-${Date.now()}`,
          actor: 'Centre Owner',
          role: 'Owner',
          action: 'Removed student',
          target: `${removedName} (${removedId})`,
          timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
        },
        ...prev.auditLogs,
      ],
    }));
    setSelectedIds((prev) => prev.filter((id) => id !== removedId));
    pushToast(`Removed ${removedName} from roster.`, 'warning');
  };

  const handleBulkStatus = (nextStatus: Student['status']) => {
    if (selectedIds.length === 0) return;
    const ids = new Set(selectedIds);
    updateDb((prev) => ({
      ...prev,
      students: prev.students.map((s) => (ids.has(s.id) ? { ...s, status: nextStatus } : s)),
    }));
    pushToast(`Updated ${selectedIds.length} students to ${nextStatus}.`, 'info');
    setSelectedIds([]);
  };

  const handleBulkEnroll = (mode: 'add' | 'remove') => {
    if (selectedIds.length === 0 || !bulkEnrollClassId) return;
    const ids = new Set(selectedIds);
    const clsTitle = classTitleMap.get(bulkEnrollClassId) ?? 'class';
    updateDb((prev) => ({
      ...prev,
      students: prev.students.map((s) => {
        if (!ids.has(s.id)) return s;
        const currentIds = Array.isArray(s.enrolledClassIds) ? s.enrolledClassIds : [];
        const has = currentIds.includes(bulkEnrollClassId);
        if (mode === 'add') {
          return has ? s : { ...s, enrolledClassIds: [...currentIds, bulkEnrollClassId] };
        }
        return has
          ? { ...s, enrolledClassIds: currentIds.filter((c) => c !== bulkEnrollClassId) }
          : s;
      }),
    }));
    void flushCloudSyncNow();
    pushToast(
      mode === 'add'
        ? `Enrolled ${selectedIds.length} students into ${clsTitle}.`
        : `Removed ${selectedIds.length} students from ${clsTitle}.`,
      'success',
    );
    setBulkEnrollClassId('');
    setSelectedIds([]);
  };

  const exportRows = (rowsToExport: Student[], filename: string) => {
    downloadCsv(
      filename,
      ['Student ID', 'Name', 'Grade', 'School', 'Parent', 'Parent Phone', 'Student Phone', 'Classes', 'Fee Status', 'Card Token', 'Status'],
      rowsToExport.map((s) => [
        s.id,
        s.name,
        s.grade,
        s.school,
        s.parentName,
        s.parentPhone,
        s.phone,
        s.enrolledClassIds.map((cid) => classTitleMap.get(cid) ?? cid).join('; '),
        studentFeeStateMap.get(s.id) ?? 'unpaid',
        s.cardToken,
        s.status,
      ]),
    );
    pushToast(`Exported ${rowsToExport.length} students to CSV.`, 'success');
  };

  const parsedImportRows = useMemo<ParsedImportRow[]>(() => {
    if (!importText.trim()) return [];
    const rawRows = parseCsvRows(importText);
    if (rawRows.length === 0) return [];
    // Detect header row automatically
    const firstLower = rawRows[0].map((c) => c.toLowerCase());
    const hasHeader =
      firstLower.some((c) => c.includes('name')) &&
      firstLower.some((c) => c.includes('school') || c.includes('grade') || c.includes('parent') || c.includes('phone'));
    const dataRows = hasHeader ? rawRows.slice(1) : rawRows;

    const existingNamePhones = new Set(
      db.students.map((s) => `${s.name.trim().toLowerCase()}::${(s.parentPhone || s.phone).replace(/\D/g, '')}`),
    );
    const seenInBatch = new Set<string>();

    return dataRows.slice(0, 500).map((cols, idx) => {
      const name = (cols[0] ?? '').trim();
      const school = (cols[1] ?? '').trim();
      const gradeRaw = (cols[2] ?? '').trim();
      const grade = gradeRaw
        ? /^\d{1,2}$/.test(gradeRaw)
          ? `Grade ${gradeRaw}`
          : gradeRaw
        : 'Grade 10';
      const parentName = (cols[3] ?? '').trim();
      const parentPhone = (cols[4] ?? '').trim();
      const phone = (cols[5] ?? '').trim();
      const address = (cols[6] ?? '').trim();
      const freeRaw = (cols[7] ?? '').trim().toLowerCase();
      const freeCard = freeRaw === 'yes' || freeRaw === 'true' || freeRaw === '1' || freeRaw === 'free';

      let error: string | undefined;
      if (!name) error = tr('Missing name');
      else if (parentPhone && !validateSriLankanPhone(parentPhone)) error = tr('Invalid parent phone');
      else if (phone && !validateSriLankanPhone(phone)) error = tr('Invalid student phone');

      const key = `${name.toLowerCase()}::${(parentPhone || phone).replace(/\D/g, '')}`;
      let duplicateWarning: string | undefined;
      if (!error && name && (existingNamePhones.has(key) || seenInBatch.has(key))) {
        duplicateWarning = tr('Possible duplicate');
      }
      if (name) seenInBatch.add(key);

      return {
        rowNo: idx + (hasHeader ? 2 : 1),
        name,
        school: school || '-',
        grade,
        parentName: parentName || '-',
        parentPhone,
        phone,
        address,
        freeCard,
        error,
        duplicateWarning,
      };
    });
  }, [importText, db.students, tr]);

  const validImportRows = useMemo(() => parsedImportRows.filter((r) => !r.error), [parsedImportRows]);

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setImportText(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const commitBulkImport = () => {
    if (validImportRows.length === 0) return;
    const today = getSriLankaDate();
    const year = Number(today.slice(0, 4));
    const idPrefix = deriveInstitutionIdPrefix(db.settings);
    let importedCount = 0;

    updateDb((prev) => {
      const workingStudents = [...prev.students];
      const added: Student[] = [];
      const defaultBranchId = prev.branches[0]?.id ?? '';
      for (const row of validImportRows) {
        const newId = generateUniqueStudentId(workingStudents, idPrefix, prev.settings);
        const st: Student = {
          id: newId,
          name: row.name,
          photoUrl: '',
          dob: '',
          school: row.school,
          grade: row.grade,
          address: row.address,
          phone: row.phone || row.parentPhone,
          parentName: row.parentName,
          parentPhone: row.parentPhone,
          parentEmail: '',
          emergencyContact: row.parentPhone,
          branchId: defaultBranchId,
          enrolledClassIds: importClassId ? [importClassId] : [],
          registrationDate: today,
          status: 'active',
          cardToken: generateSecureCardToken('QRK'),
          cardStatus: 'active',
          cardExpiry: `${year + 1}-12-31`,
          scholarshipDiscountPercent: 0,
          freeCard: row.freeCard,
          documents: ['CSV Import'],
        };
        workingStudents.push(st);
        added.push(st);
        importedCount += 1;
      }
      return {
        ...prev,
        students: [...added.reverse(), ...prev.students],
        auditLogs: [
          {
            id: `aud-${Date.now()}`,
            actor: 'Centre Owner',
            role: 'Owner',
            action: 'Bulk imported students via CSV',
            target: `${importedCount} students${importClassId ? ` → ${classTitleMap.get(importClassId) ?? importClassId}` : ''}`,
            timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
          },
          ...prev.auditLogs,
        ],
      };
    });

    pushToast(`Imported ${importedCount} students with unique IDs.`, 'success');
    setImportText('');
    setImportClassId('');
    setImportOpen(false);
    setPage(1);
  };

  const filteredModalClasses = useMemo(() => {
    const q = classPickerSearch.trim().toLowerCase();
    if (!q) return db.classes;
    return db.classes.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.subject.toLowerCase().includes(q) ||
        c.dayOfWeek.toLowerCase().includes(q),
    );
  }, [db.classes, classPickerSearch]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--theme-primary)' }}>
            {tr('Students')}
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            {tr('Register, bulk import, filter, enroll into multiple batches, and manage smart cards.')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 min-h-[38px]"
            style={{ color: 'var(--theme-primary)' }}
          >
            <Upload className="w-3.5 h-3.5" />
            {tr('Import CSV')}
          </button>
          <button
            type="button"
            onClick={() => exportRows(filtered, 'myclass-students.csv')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 min-h-[38px]"
            style={{ color: 'var(--theme-primary)' }}
          >
            <Download className="w-3.5 h-3.5" />
            {tr('Export CSV')}
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="theme-accent-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 min-h-[38px]"
          >
            <Plus className="w-4 h-4" />
            {tr('Add Student')}
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      {db.students.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: tr('Total Students'), value: kpis.total, color: 'var(--theme-primary)' },
            { label: tr('Active'), value: kpis.active, color: '#15803D' },
            { label: tr('Unpaid This Month'), value: kpis.unpaid, color: kpis.unpaid > 0 ? '#B45309' : '#64748B' },
            { label: tr('Free / Scholarship'), value: kpis.freeOrScholarship, color: 'var(--theme-accent-ink)' },
            { label: tr('No Class Assigned'), value: kpis.unassigned, color: kpis.unassigned > 0 ? '#DC2626' : '#64748B' },
          ].map((stat) => (
            <div key={stat.label} className="bg-white border border-slate-200 rounded-xl px-4 py-3">
              <p className="text-[11px] font-medium text-[#64748B] truncate">{stat.label}</p>
              <p className="text-xl font-bold font-mono-num mt-0.5" style={{ color: stat.color }}>
                {stat.value.toLocaleString('en-LK')}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Duplicate Student ID Number Warning & 1-Click Fix */}
      {(() => {
        const dupGroups = findDuplicateStudentGroups(db.students);
        if (dupGroups.length === 0) return null;
        const fixDuplicates = () => {
          const idPrefix = deriveInstitutionIdPrefix(db.settings);
          let changed = 0;
          updateDb((prev) => {
            const groups = findDuplicateStudentGroups(prev.students);
            if (groups.length === 0) return prev;
            const refCount = (sid: string) =>
              prev.attendance.filter((a) => a.studentId === sid).length +
              prev.payments.filter((p) => p.studentId === sid).length +
              prev.invoices.filter((i) => i.studentId === sid).length;
            const workingStudents = prev.students.map((s) => ({ ...s }));
            const idRemap = new Map<string, string>();
            const cardTokenRemap = new Map<string, string>();

            for (const g of groups) {
              const sorted = [...g.students].sort((a, b) => refCount(b.id) - refCount(a.id));
              for (let i = 1; i < sorted.length; i++) {
                const target = workingStudents.find((s) => s.cardToken === sorted[i].cardToken);
                if (!target) continue;
                const oldId = target.id;
                const nextId = generateUniqueStudentId(workingStudents, idPrefix, prev.settings);
                target.id = nextId;
                idRemap.set(`${oldId}::${target.cardToken}`, nextId);
                if (oldId === nextId) continue;
                if (oldId !== sorted[0].id) {
                  cardTokenRemap.set(oldId, nextId);
                }
                changed += 1;
              }
            }

            if (changed === 0) return prev;
            return {
              ...prev,
              students: workingStudents,
              attendance: prev.attendance.map((a) =>
                cardTokenRemap.has(a.studentId) ? { ...a, studentId: cardTokenRemap.get(a.studentId)! } : a,
              ),
              payments: prev.payments.map((p) =>
                cardTokenRemap.has(p.studentId) ? { ...p, studentId: cardTokenRemap.get(p.studentId)! } : p,
              ),
              invoices: prev.invoices.map((inv) =>
                cardTokenRemap.has(inv.studentId) ? { ...inv, studentId: cardTokenRemap.get(inv.studentId)! } : inv,
              ),
              results: prev.results.map((r) =>
                cardTokenRemap.has(r.studentId) ? { ...r, studentId: cardTokenRemap.get(r.studentId)! } : r,
              ),
              auditLogs: [
                {
                  id: `aud-${Date.now()}`,
                  actor: 'Centre Owner',
                  role: 'Owner',
                  action: 'Fixed duplicate student IDs',
                  target: Array.from(idRemap.entries())
                    .map(([k, v]) => `${k.split('::')[0]} → ${v}`)
                    .join(', '),
                  timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
                },
                ...prev.auditLogs,
              ],
            };
          });
          if (changed > 0) {
            pushToast(`Fixed ${changed} duplicate student ID${changed === 1 ? '' : 's'}. Every student now has a unique number.`, 'success');
          }
        };

        return (
          <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-[#78350F] space-y-1">
              <p className="font-bold text-[#92400E]">
                {tr('Duplicate student number detected')}:{' '}
                <span className="font-mono-num">
                  {dupGroups.map((g) => `#${g.num} (${g.students.map((s) => s.name).join(', ')})`).join(' · ')}
                </span>
              </p>
              <p>{tr('Click below to assign unique sequential IDs without losing attendance or payment history.')}</p>
            </div>
            <button
              type="button"
              onClick={fixDuplicates}
              className="px-3.5 py-2 text-xs font-bold rounded-lg bg-[#D97706] text-white hover:bg-[#B45309] shrink-0 whitespace-nowrap"
            >
              {tr('Fix Duplicate IDs')}
            </button>
          </div>
        );
      })()}

      {/* Recommended Setup Order Guide when Classes are missing */}
      {db.classes.length === 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2.5">
          <p className="text-xs font-bold text-[#92400E]">
            {tr('Recommended Setup Order: 1. Teachers → 2. Classes → 3. Students')}
          </p>
          <p className="text-xs text-[#78350F]">
            {tr('Create at least one class so you can enroll students directly when registering them.')}
          </p>
          <div className="flex flex-wrap gap-2">
            {db.teachers.length === 0 && (
              <button
                type="button"
                onClick={() => setDashboardSection('teachers')}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-amber-400 bg-white text-[#92400E]"
              >
                {tr('Step 1: Add Teacher')}
              </button>
            )}
            <button
              type="button"
              onClick={() => setDashboardSection('classes')}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#92400E] text-white hover:opacity-90"
            >
              {tr('Step 2: Create Class')}
            </button>
          </div>
        </div>
      )}

      {/* Search, Filters & Sort */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label={tr('Search students')}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={tr('Search name, ID / 4-digit no., phone, school, or QR...')}
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg bg-[#F8FAFC] focus:bg-white min-h-[38px]"
            />
          </div>
          <select
            aria-label={tr('Filter by class')}
            value={classFilter}
            onChange={(e) => {
              setClassFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white min-h-[38px] max-w-[200px]"
          >
            <option value="All">{tr('All Classes')}</option>
            <option value="__none__">{tr('No Class Assigned')}</option>
            {db.classes.map((c) => (
              <option key={c.id} value={c.id}>{c.title}</option>
            ))}
          </select>
          <select
            aria-label={tr('Filter by grade')}
            value={gradeFilter}
            onChange={(e) => {
              setGradeFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white min-h-[38px]"
          >
            <option value="All">{tr('All Grades')}</option>
            {availableGrades.map((g) => (
              <option key={g} value={g}>{tr(g)}</option>
            ))}
          </select>
          <select
            aria-label={tr('Filter by fee status')}
            value={feeFilter}
            onChange={(e) => {
              setFeeFilter(e.target.value as FeeFilter);
              setPage(1);
            }}
            className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white min-h-[38px]"
          >
            <option value="All">{tr('All Fee Status')}</option>
            <option value="paid">{tr('Paid')}</option>
            <option value="unpaid">{tr('Unpaid')}</option>
            <option value="free">{tr('Free Card')}</option>
          </select>
          <select
            aria-label={tr('Filter by status')}
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white min-h-[38px]"
          >
            <option value="All">{tr('All Statuses')}</option>
            <option value="active">{tr('Active')}</option>
            <option value="suspended">{tr('Suspended')}</option>
            <option value="inactive">{tr('Inactive')}</option>
            <option value="withdrawn">{tr('Withdrawn')}</option>
          </select>
          <select
            aria-label={tr('Sort students')}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white min-h-[38px]"
          >
            <option value="newest">{tr('Sort: Newest')}</option>
            <option value="name_asc">{tr('Sort: Name A–Z')}</option>
            <option value="id_asc">{tr('Sort: Student ID')}</option>
            <option value="grade_asc">{tr('Sort: Grade')}</option>
          </select>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-[#64748B] hover:text-slate-900 whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" /> {tr('Reset')}
            </button>
          )}
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="theme-card-tint rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs border border-[var(--theme-border)]">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-bold font-mono-num" style={{ color: 'var(--theme-primary)' }}>
              {selectedIds.length} {tr('selected')}
            </span>
            {selectedIds.length < filtered.length && (
              <button
                type="button"
                onClick={() => setSelectedIds(filtered.map((s) => s.id))}
                className="font-semibold hover:underline whitespace-nowrap"
                style={{ color: 'var(--theme-accent-ink)' }}
              >
                {tr(`Select all ${filtered.length} matching`)}
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {db.classes.length > 0 && (
              <div className="inline-flex items-center gap-1.5">
                <select
                  value={bulkEnrollClassId}
                  onChange={(e) => setBulkEnrollClassId(e.target.value)}
                  aria-label={tr('Select class for bulk enrollment')}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white max-w-[170px]"
                >
                  <option value="">{tr('Bulk class...')}</option>
                  {db.classes.map((c) => (
                    <option key={c.id} value={c.id}>{c.title}</option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!bulkEnrollClassId}
                  onClick={() => handleBulkEnroll('add')}
                  className="px-2.5 py-1.5 font-semibold rounded-lg bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
                  style={{ color: 'var(--theme-primary)' }}
                >
                  {tr('Enroll')}
                </button>
                <button
                  type="button"
                  disabled={!bulkEnrollClassId}
                  onClick={() => handleBulkEnroll('remove')}
                  className="px-2.5 py-1.5 font-semibold rounded-lg bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 text-[#B45309] whitespace-nowrap"
                >
                  {tr('Unenroll')}
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => handleBulkStatus('active')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold rounded-lg bg-white border border-emerald-200 text-[#15803D] hover:bg-emerald-50 whitespace-nowrap"
            >
              <UserCheck className="w-3.5 h-3.5" /> {tr('Activate')}
            </button>
            <button
              type="button"
              onClick={() => handleBulkStatus('inactive')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold rounded-lg bg-white border border-red-200 text-[#DC2626] hover:bg-red-50 whitespace-nowrap"
            >
              <UserX className="w-3.5 h-3.5" /> {tr('Mark Inactive')}
            </button>
            <button
              type="button"
              onClick={() => exportRows(db.students.filter((s) => selectedSet.has(s.id)), 'myclass-students-selected.csv')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold rounded-lg bg-white border border-slate-300 hover:bg-slate-50 whitespace-nowrap"
              style={{ color: 'var(--theme-primary)' }}
            >
              <Download className="w-3.5 h-3.5" /> {tr('Export')}
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-2 py-1.5 font-semibold text-[#64748B] hover:text-slate-900 whitespace-nowrap"
            >
              {tr('Clear')}
            </button>
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          title="No matching students"
          description="Try clearing your search or filters, import a CSV list, or register a new student."
          actionLabel="Add Student"
          onAction={openAdd}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-5">
          {/* Mobile Card List */}
          <div className="md:hidden space-y-2.5">
            {paginated.map((s) => {
              const feeState = studentFeeStateMap.get(s.id) ?? 'unpaid';
              return (
                <div key={s.id} className="border border-slate-200 rounded-xl p-3 space-y-2 bg-slate-50/50">
                  <div className="flex items-start gap-2.5">
                    <Avatar src={s.photoUrl} name={s.name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => openStudentProfile(s.id)}
                        className="text-sm font-bold truncate block text-left"
                        style={{ color: 'var(--theme-primary)' }}
                      >
                        {s.name}
                      </button>
                      <p className="text-[11px] font-mono-num text-[#475569] truncate">
                        {s.id} · {tr(s.grade)} · {s.enrolledClassIds.length} {tr(s.enrolledClassIds.length !== 1 ? 'classes' : 'class')}
                      </p>
                      <p className="text-[11px] text-[#64748B] truncate">
                        {s.school} ·{' '}
                        <span
                          className={
                            feeState === 'paid'
                              ? 'text-[#15803D] font-semibold'
                              : feeState === 'free'
                              ? 'text-[var(--theme-accent-ink)] font-semibold'
                              : 'text-[#B45309] font-semibold'
                          }
                        >
                          {feeState === 'free' ? tr('Free Card') : tr(feeState)}
                        </span>
                      </p>
                    </div>
                    <StatusLabel status={s.status} />
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/80 text-[11px]">
                    <span className="font-mono-num text-[#475569] truncate">{s.parentPhone || s.phone}</span>
                    <div className="inline-flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openStudentProfile(s.id)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold min-h-[34px]"
                        style={{ color: 'var(--theme-primary)' }}
                      >
                        {tr('Profile')}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(s)}
                        className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 min-h-[34px] min-w-[34px] inline-flex items-center justify-center"
                        aria-label={`${tr('Edit')} ${s.name}`}
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(s)}
                        className="p-2 rounded-lg border border-red-200 bg-white text-[#DC2626] min-h-[34px] min-w-[34px] inline-flex items-center justify-center"
                        aria-label={`${tr('Delete')} ${s.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto max-h-[68vh] overflow-y-auto thin-scroll">
            <table className="w-full text-left text-sm min-w-[820px]">
              <thead className="sticky top-0 bg-white z-10 shadow-[0_1px_0_0_#e2e8f0]">
                <tr className="text-xs text-[#64748B]">
                  <th className="py-2.5 pr-3 w-8">
                    <input
                      type="checkbox"
                      aria-label={tr('Select all visible students')}
                      checked={allVisibleSelected}
                      onChange={(e) => {
                        if (e.target.checked) {
                          const next = new Set(selectedIds);
                          for (const s of paginated) next.add(s.id);
                          setSelectedIds(Array.from(next));
                        } else {
                          const visibleSet = new Set(paginated.map((s) => s.id));
                          setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
                        }
                      }}
                    />
                  </th>
                  <th className="py-2.5 pr-3 font-semibold">{tr('Student')}</th>
                  <th className="py-2.5 pr-3 font-semibold">{tr('ID')}</th>
                  <th className="py-2.5 pr-3 font-semibold">{tr('Grade / School')}</th>
                  <th className="py-2.5 pr-3 font-semibold">{tr('Parent Contact')}</th>
                  <th className="py-2.5 pr-3 font-semibold">{tr('Month Fee')}</th>
                  <th className="py-2.5 pr-3 font-semibold">{tr('Status')}</th>
                  <th className="py-2.5 font-semibold text-right">{tr('Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginated.map((s) => {
                  const feeState = studentFeeStateMap.get(s.id) ?? 'unpaid';
                  const due = invoiceDueByStudent.get(s.id) ?? 0;
                  return (
                    <tr key={s.id} className={`hover:bg-slate-50 transition-colors ${selectedSet.has(s.id) ? 'bg-[var(--theme-accent-soft)]/30' : ''}`}>
                      <td className="py-2.5 pr-3">
                        <input
                          type="checkbox"
                          aria-label={`Select ${s.name}`}
                          checked={selectedSet.has(s.id)}
                          onChange={(e) => {
                            if (e.target.checked) setSelectedIds((prev) => [...prev, s.id]);
                            else setSelectedIds((prev) => prev.filter((id) => id !== s.id));
                          }}
                        />
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2.5">
                          <Avatar src={s.photoUrl} name={s.name} size="sm" />
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => openStudentProfile(s.id)}
                              className="font-semibold text-[13px] hover:opacity-80 text-left truncate block"
                              style={{ color: 'var(--theme-primary)' }}
                            >
                              {s.name}
                            </button>
                            <p className="text-[11px] text-[#64748B] truncate max-w-[230px]">
                              {s.enrolledClassIds.length} {tr(s.enrolledClassIds.length !== 1 ? 'classes' : 'class')}
                              {s.freeCard
                                ? ` · ${tr('Free Card')}`
                                : s.scholarshipDiscountPercent > 0
                                ? ` · ${s.scholarshipDiscountPercent}% ${tr('Off')}`
                                : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 font-mono-num text-xs text-[#475569] whitespace-nowrap">{s.id}</td>
                      <td className="py-2.5 pr-3">
                        <p className="text-xs font-medium text-[#172033]">{tr(s.grade)}</p>
                        <p className="text-[11px] text-[#64748B] truncate max-w-[160px]">{s.school}</p>
                      </td>
                      <td className="py-2.5 pr-3">
                        <p className="text-xs text-[#172033] truncate max-w-[150px]">{s.parentName}</p>
                        <p className="text-[11px] font-mono-num text-[#64748B]">{s.parentPhone || s.phone}</p>
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        {feeState === 'free' ? (
                          <span className="text-xs font-semibold" style={{ color: 'var(--theme-accent-ink)' }}>
                            {tr('Free Card')}
                          </span>
                        ) : (
                          <div>
                            <StatusLabel status={feeState} />
                            {due > 0 && (
                              <p className="text-[10px] font-mono-num text-[#B45309]">{formatLkr(due)} {tr('due')}</p>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        <StatusLabel status={s.status} />
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openStudentProfile(s.id)}
                            title={tr('View Profile & Card')}
                            aria-label={`${tr('View profile for')} ${s.name}`}
                            className="p-1.5 text-slate-500 hover:text-[var(--theme-accent)] rounded hover:bg-slate-100"
                          >
                            <CreditCard className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(s)}
                            title={tr('Edit')}
                            aria-label={`${tr('Edit')} ${s.name}`}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(s)}
                            title={tr('Delete')}
                            aria-label={`${tr('Delete')} ${s.name}`}
                            className="p-1.5 text-slate-500 hover:text-[#DC2626] rounded hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination
            page={safePage}
            pageSize={pageSize}
            total={filtered.length}
            onPageChange={setPage}
            pageSizeOptions={[25, 50, 100]}
            onPageSizeChange={setPageSize}
          />
        </div>
      )}

      {/* Add / Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingStudent ? `${tr('Edit')} ${editingStudent.name}` : tr('Register New Student')}
        subtitle={
          editingStudent
            ? `Student ID: ${editingStudent.id}`
            : `Next ID Preview: ${generateUniqueStudentId(db.students, deriveInstitutionIdPrefix(db.settings), db.settings)}`
        }
      >
        <form onSubmit={saveStudent} className="space-y-4">
          {formError && (
            <p className="text-xs text-[#DC2626] bg-red-50 border border-red-200 rounded-lg px-3 py-2">{formError}</p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Full Name *')}</span>
              <input
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('School (Optional)')}</span>
              <input
                value={draft.school}
                onChange={(e) => setDraft({ ...draft, school: e.target.value })}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Grade')}</span>
              <select
                value={draft.grade}
                onChange={(e) => setDraft({ ...draft, grade: e.target.value })}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {GRADE_OPTIONS.map((g) => <option key={g} value={g}>{tr(g)}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Scholarship (%)')}</span>
              <input
                type="number"
                min={0}
                max={100}
                value={draft.scholarshipDiscountPercent}
                onChange={(e) => setDraft({ ...draft, scholarshipDiscountPercent: Number(e.target.value) })}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
              />
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Parent / Guardian (Optional)')}</span>
              <input
                value={draft.parentName}
                onChange={(e) => setDraft({ ...draft, parentName: e.target.value })}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Parent Phone (Optional)')}</span>
              <input
                value={draft.parentPhone}
                onChange={(e) => setDraft({ ...draft, parentPhone: e.target.value })}
                placeholder="077 123 4567"
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
              />
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Student Phone (Optional)')}</span>
              <input
                value={draft.phone}
                onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                placeholder="071 123 4567"
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Address (Optional)')}</span>
              <input
                value={draft.address}
                onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </label>
          </div>
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>
                {tr('Enroll in Classes')} ({draft.enrolledClassIds.length})
              </span>
              {db.classes.length > 0 && (
                <div className="inline-flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, enrolledClassIds: db.classes.map((c) => c.id) }))}
                    className="font-semibold hover:underline"
                    style={{ color: 'var(--theme-accent-ink)' }}
                  >
                    {tr('Select all')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, enrolledClassIds: [] }))}
                    className="text-[#64748B] hover:text-slate-900"
                  >
                    {tr('Clear')}
                  </button>
                </div>
              )}
            </div>
            {db.classes.length > 6 && (
              <input
                type="search"
                value={classPickerSearch}
                onChange={(e) => setClassPickerSearch(e.target.value)}
                placeholder={tr('Filter classes...')}
                className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-[#F8FAFC] focus:bg-white"
              />
            )}
            {db.classes.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                <p className="text-xs text-[#92400E]">{tr('No classes created yet. You can enroll this student after creating classes.')}</p>
                <button
                  type="button"
                  onClick={() => {
                    setFormOpen(false);
                    setDashboardSection('classes');
                  }}
                  className="text-xs font-bold text-[#92400E] underline hover:opacity-80"
                >
                  {tr('Create Class')}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto thin-scroll pr-1">
                {filteredModalClasses.map((cls) => {
                  const checked = draft.enrolledClassIds.includes(cls.id);
                  return (
                    <label
                      key={cls.id}
                      className={`flex items-center gap-2 text-xs text-[#172033] border rounded-lg px-3 py-2 cursor-pointer transition-colors ${
                        checked ? 'border-[var(--theme-accent)] bg-[var(--theme-accent-soft)]/50' : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setDraft((prev) => ({
                            ...prev,
                            enrolledClassIds: checked
                              ? prev.enrolledClassIds.filter((id) => id !== cls.id)
                              : [...prev.enrolledClassIds, cls.id],
                          }));
                        }}
                      />
                      <span className="truncate flex-1">{cls.title}</span>
                      <span className="text-[10px] font-mono-num text-[#64748B] shrink-0">
                        {formatLkr(cls.monthlyFee)}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-[#172033]">
            <input
              type="checkbox"
              checked={draft.freeCard}
              onChange={(e) => setDraft({ ...draft, freeCard: e.target.checked })}
            />
            {tr('Issue as Free Card (waive monthly tuition charges)')}
          </label>
          <div className="pt-3 flex justify-end gap-2 border-t border-slate-200">
            <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 text-sm font-medium border border-slate-300 rounded-lg">
              {tr('Cancel')}
            </button>
            <button type="submit" className="theme-accent-btn px-5 py-2 text-sm font-semibold rounded-lg">
              {editingStudent ? tr('Save Changes') : tr('Register Student')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Bulk CSV Import Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title={tr('Bulk Import Students (CSV)')}
        subtitle={tr('Upload a .csv file or paste rows. Unique sequential IDs are assigned automatically.')}
        maxWidth="xl"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv,text/plain"
                onChange={handleImportFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 font-semibold border border-slate-300 rounded-lg bg-white hover:bg-slate-50"
                style={{ color: 'var(--theme-primary)' }}
              >
                <Upload className="w-3.5 h-3.5" /> {tr('Choose CSV File')}
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    'myclass-student-import-template.csv',
                    ['Name', 'School', 'Grade', 'Parent Name', 'Parent Phone', 'Student Phone', 'Address', 'Free Card'],
                    [['Kavindu Perera', 'Royal College', 'Grade 11', 'Nimal Perera', '0771234567', '0711234567', 'Colombo 07', 'no']],
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 font-semibold border border-slate-200 rounded-lg text-[#475569] hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5" /> {tr('Download Template')}
              </button>
            </div>
            {db.classes.length > 0 && (
              <select
                value={importClassId}
                onChange={(e) => setImportClassId(e.target.value)}
                aria-label={tr('Auto-enroll imported students')}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white max-w-[220px]"
              >
                <option value="">{tr('Optional: Auto-enroll in class')}</option>
                {db.classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
            )}
          </div>

          <textarea
            rows={5}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder={'Name,School,Grade,Parent Name,Parent Phone,Student Phone,Address,Free Card\nKavindu Perera,Royal College,Grade 11,Nimal Perera,0771234567,0711234567,Colombo 07,no'}
            className="w-full px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-lg bg-[#F8FAFC] focus:bg-white"
          />

          {parsedImportRows.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold" style={{ color: 'var(--theme-primary)' }}>
                  {tr('Preview')}: <span className="font-mono-num">{validImportRows.length}</span> {tr('ready')} ·{' '}
                  <span className="font-mono-num text-[#DC2626]">{parsedImportRows.length - validImportRows.length}</span> {tr('invalid')}
                </span>
                <span className="text-[11px] text-[#64748B]">
                  {tr('Showing first 20 rows')}
                </span>
              </div>
              <div className="border border-slate-200 rounded-lg overflow-x-auto max-h-56 overflow-y-auto thin-scroll">
                <table className="w-full text-left text-xs min-w-[540px]">
                  <thead className="bg-slate-50 border-b border-slate-200 sticky top-0">
                    <tr className="text-[#64748B]">
                      <th className="px-2.5 py-2 font-semibold">#</th>
                      <th className="px-2.5 py-2 font-semibold">{tr('Name')}</th>
                      <th className="px-2.5 py-2 font-semibold">{tr('Grade')}</th>
                      <th className="px-2.5 py-2 font-semibold">{tr('Parent Phone')}</th>
                      <th className="px-2.5 py-2 font-semibold text-right">{tr('Check')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parsedImportRows.slice(0, 20).map((r) => (
                      <tr key={r.rowNo} className={r.error ? 'bg-red-50/50' : r.duplicateWarning ? 'bg-amber-50/50' : ''}>
                        <td className="px-2.5 py-1.5 font-mono-num text-[#64748B]">{r.rowNo}</td>
                        <td className="px-2.5 py-1.5 font-medium" style={{ color: 'var(--theme-primary)' }}>{r.name || '-'}</td>
                        <td className="px-2.5 py-1.5 text-[#475569]">{r.grade}</td>
                        <td className="px-2.5 py-1.5 font-mono-num text-[#475569]">{r.parentPhone || '-'}</td>
                        <td className="px-2.5 py-1.5 text-right whitespace-nowrap">
                          {r.error ? (
                            <span className="text-[#DC2626] font-semibold">{r.error}</span>
                          ) : r.duplicateWarning ? (
                            <span className="text-[#B45309] font-semibold">{r.duplicateWarning}</span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[#15803D] font-semibold">
                              <CheckCircle2 className="w-3 h-3" /> {tr('OK')}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="pt-3 flex justify-end gap-2 border-t border-slate-200">
            <button type="button" onClick={() => setImportOpen(false)} className="px-4 py-2 text-sm font-medium border border-slate-300 rounded-lg">
              {tr('Cancel')}
            </button>
            <button
              type="button"
              disabled={validImportRows.length === 0}
              onClick={commitBulkImport}
              className="theme-accent-btn px-5 py-2 text-sm font-semibold rounded-lg disabled:opacity-40"
            >
              {tr(`Import ${validImportRows.length} Students`)}
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Remove Student"
        description={
          deleteImpact.att > 0 || deleteImpact.pay > 0
            ? `Are you sure you want to remove ${deleteTarget?.name ?? 'this student'}? They have ${deleteImpact.att} attendance and ${deleteImpact.pay} payment records in history (those records will remain preserved).`
            : `Are you sure you want to remove ${deleteTarget?.name ?? 'this student'} from the roster?`
        }
        confirmLabel="Remove"
      />
    </div>
  );
};

export const StudentProfileModule: React.FC = () => {
  const { db, updateDb, flushCloudSyncNow, selectedStudentId, setDashboardSection, pushToast, tr } = useApp();
  const [tab, setTab] = useState<'overview' | 'classes' | 'attendance' | 'payments' | 'receipts' | 'assessments' | 'materials' | 'notifications' | 'activity'>('overview');
  const [passClassId, setPassClassId] = useState<string>('');
  const [enrollSearch, setEnrollSearch] = useState('');

  const student = db.students.find((s) => s.id === selectedStudentId) ?? db.students[0];
  if (!student) {
    return (
      <EmptyState
        title="No student selected"
        description="Choose a student from the roster to view their complete profile."
        actionLabel="Back to Students"
        onAction={() => setDashboardSection('students')}
      />
    );
  }

  const enrolledClasses = db.classes.filter((c) => student.enrolledClassIds.includes(c.id));
  const studentAttendance = db.attendance.filter((a) => a.studentId === student.id);
  const attendancePct = calculateAttendancePercentage(studentAttendance);
  const studentInvoices = db.invoices.filter((i) => i.studentId === student.id);
  const studentPayments = db.payments.filter((p) => p.studentId === student.id);
  const studentResults = db.results.filter((r) => r.studentId === student.id);
  const studentLogs = db.deliveryLogs.filter((l) => l.studentName === student.name);
  const studentMaterials = db.materials.filter((m) => student.enrolledClassIds.includes(m.classId));
  const today = getSriLankaDate();
  const effectivePassClassId =
    passClassId && enrolledClasses.some((c) => c.id === passClassId)
      ? passClassId
      : enrolledClasses[0]?.id ?? '';
  const selectedPassClass = enrolledClasses.find((c) => c.id === effectivePassClassId);
  const activePass = effectivePassClassId ? findActiveGatePass(student, effectivePassClassId, today) : undefined;
  const gatePasses = Array.isArray(student.gatePasses) ? student.gatePasses : [];

  const issueQuickPass = async (passType: 'one_day' | 'one_week' | 'one_month') => {
    if (!effectivePassClassId || !selectedPassClass) {
      pushToast('Select a specific enrolled class first — passes apply to one class only.', 'error');
      return;
    }
    const dates = getGatePassDates(passType, today);
    const newPass: StudentGatePass = {
      id: `pass-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      studentId: student.id,
      classId: effectivePassClassId,
      passType,
      label: dates.label,
      validFrom: dates.validFrom,
      validUntil: dates.validUntil,
      reason: `Issued for ${selectedPassClass.title}`,
      issuedBy: 'Centre Owner',
      issuedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
      status: 'active',
    };
    updateDb((prev) => ({
      ...prev,
      students: prev.students.map((s) =>
        s.id === student.id ? { ...s, gatePasses: [newPass, ...(s.gatePasses || [])] } : s,
      ),
      auditLogs: [
        {
          id: `aud-${Date.now()}`,
          actor: 'Centre Owner',
          role: 'Owner',
          action: `Issued ${dates.label}`,
          target: `${student.name} (${student.id}) · ${selectedPassClass.title} · valid ${dates.validFrom} to ${dates.validUntil}`,
          timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
        },
        ...prev.auditLogs,
      ],
    }));
    const saved = await flushCloudSyncNow();
    pushToast(
      saved
        ? `${dates.label} granted for ${selectedPassClass.title} only (${dates.validFrom} → ${dates.validUntil}).`
        : `${dates.label} saved locally for ${selectedPassClass.title}. Cloud sync pending.`,
      saved ? 'success' : 'info',
    );
  };

  const revokePass = async (passId: string) => {
    updateDb((prev) => ({
      ...prev,
      students: prev.students.map((s) =>
        s.id === student.id
          ? {
              ...s,
              gatePasses: (s.gatePasses || []).map((p) =>
                p.id === passId
                  ? {
                      ...p,
                      status: 'revoked',
                      revokedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
                      revokedBy: 'Centre Owner',
                      revokeReason: 'Revoked from student profile',
                    }
                  : p,
              ),
            }
          : s,
      ),
    }));
    const saved = await flushCloudSyncNow();
    pushToast(
      saved ? 'Gate pass revoked and synced.' : 'Gate pass revoked locally. Cloud sync pending.',
      saved ? 'info' : 'error',
    );
  };

  const tabs: Array<{ id: typeof tab; label: string }> = [
    { id: 'overview', label: tr('Overview') },
    { id: 'classes', label: tr('Classes') },
    { id: 'attendance', label: tr('Attendance') },
    { id: 'payments', label: tr('Payments') },
    { id: 'receipts', label: tr('Receipts') },
    { id: 'assessments', label: tr('Assessments') },
    { id: 'materials', label: tr('Materials') },
    { id: 'notifications', label: tr('Notifications') },
    { id: 'activity', label: tr('Activity History') },
  ];

  const toggleStatus = () => {
    const nextStatus = student.status === 'active' ? 'suspended' : 'active';
    updateDb((prev) => ({
      ...prev,
      students: prev.students.map((s) =>
        s.id === student.id ? { ...s, status: nextStatus } : s
      ),
    }));
    pushToast(`${student.name} marked as ${nextStatus}.`, 'info');
  };

  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={() => setDashboardSection('students')}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#64748B] hover:text-slate-900"
      >
        <ArrowLeft className="w-3.5 h-3.5" /> {tr('Back to Students')}
      </button>

      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <Avatar src={student.photoUrl} name={student.name} size="xl" />
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-bold" style={{ color: 'var(--theme-primary)' }}>{student.name}</h1>
              <StatusLabel status={student.status} />
            </div>
            <p className="text-xs font-mono-num text-[#64748B] mt-1">
              {student.id} · {tr(student.grade)} · {student.school}
            </p>
            <p className="text-xs text-[#64748B] mt-1">
              {tr('Card')}: {student.cardToken} ({tr(student.cardStatus)})
            </p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="hidden sm:block p-1.5 bg-white border border-slate-200 rounded-lg">
            <QrCodeSvg value={student.cardToken} size={64} />
          </div>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => setTab('classes')}
              className="theme-accent-btn inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" /> {tr('Enroll / Manage Classes')}
            </button>
            <button type="button" onClick={toggleStatus} className="px-3.5 py-2 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-50">
              {student.status === 'active' ? tr('Suspend Student') : tr('Reactivate Student')}
            </button>
            <button
              type="button"
              onClick={() => setDashboardSection('cards')}
              className="px-3.5 py-2 text-xs font-semibold text-white rounded-lg hover:opacity-90"
              style={{ backgroundColor: 'var(--theme-primary)' }}
            >
              {tr('Manage Smart Card')}
            </button>
          </div>
        </div>
      </div>

      {/* 9-Tab Bar */}
      <div className="flex gap-1 overflow-x-auto thin-scroll border-b border-slate-200 pb-px">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors ${
              tab === t.id
                ? 'border-[var(--theme-accent)] text-[var(--theme-primary)]'
                : 'border-transparent text-[#64748B] hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6">
        {tab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
              <div className="space-y-2.5">
                <h2 className="font-bold" style={{ color: 'var(--theme-primary)' }}>{tr('Personal & Contact Details')}</h2>
                <p><span className="text-[#64748B]">{tr('Date of Birth')}:</span> <span className="font-mono-num">{student.dob}</span></p>
                <p><span className="text-[#64748B]">{tr('Phone')}:</span> <span className="font-mono-num">{student.phone}</span></p>
                <p><span className="text-[#64748B]">{tr('Address')}:</span> {student.address}</p>
                <p><span className="text-[#64748B]">{tr('Registered')}:</span> <span className="font-mono-num">{student.registrationDate}</span></p>
                <p><span className="text-[#64748B]">{tr('Documents')}:</span> {student.documents.map((d) => tr(d)).join(', ') || tr('None')}</p>
              </div>
              <div className="space-y-2.5">
                <h2 className="font-bold" style={{ color: 'var(--theme-primary)' }}>{tr('Parent / Guardian & Summary')}</h2>
                <p><span className="text-[#64748B]">{tr('Guardian')}:</span> {student.parentName}</p>
                <p><span className="text-[#64748B]">{tr('Parent Phone')}:</span> <span className="font-mono-num">{student.parentPhone}</span></p>
                <p><span className="text-[#64748B]">{tr('Emergency')}:</span> <span className="font-mono-num">{student.emergencyContact}</span></p>
                <p><span className="text-[#64748B]">{tr('Attendance Rate')}:</span> <strong className="font-mono-num">{attendancePct}%</strong></p>
                <p><span className="text-[#64748B]">{tr('Outstanding Balance')}:</span> <strong className="font-mono-num">{formatLkr(studentInvoices.reduce((s, i) => s + calculateInvoiceBalance(i), 0))}</strong></p>
              </div>
            </div>

            <div className="pt-5 border-t border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold" style={{ color: 'var(--theme-primary)' }}>{tr('Single-Class Free Gate Passes')}</h2>
                  <p className="text-xs text-[#64748B]">
                    {activePass && selectedPassClass
                      ? `Active for ${selectedPassClass.title}: ${activePass.label} (${activePass.validFrom} → ${activePass.validUntil}).`
                      : tr('Each pass unlocks ONE selected class only — never all classes.')}
                  </p>
                </div>
                {enrolledClasses.length === 0 ? (
                  <p className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
                    {tr('Enroll this student in a class to issue a class pass.')}
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={tr('Select class for gate pass')}
                      value={effectivePassClassId}
                      onChange={(e) => setPassClassId(e.target.value)}
                      className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-[#10233F]"
                    >
                      {enrolledClasses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => void issueQuickPass('one_day')}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                    >
                      + 1-Day Pass
                    </button>
                    <button
                      type="button"
                      onClick={() => void issueQuickPass('one_week')}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                    >
                      + 1-Week Pass
                    </button>
                    <button
                      type="button"
                      onClick={() => void issueQuickPass('one_month')}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                    >
                      + 1-Month Pass
                    </button>
                  </div>
                )}
              </div>

              {gatePasses.length > 0 && (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                  {gatePasses.slice(0, 6).map((p) => {
                    const isExpired = p.status === 'active' && today > p.validUntil;
                    const passCls = db.classes.find((c) => c.id === p.classId);
                    return (
                      <div key={p.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs bg-white">
                        <div>
                          <span className="font-bold text-[#10233F]">{p.label}</span>
                          <span className="ml-2 font-semibold text-indigo-700">
                            {passCls?.title || tr('Unassigned class (inactive)')}
                          </span>
                          <span className="text-[#64748B] ml-2 font-mono-num">
                            {p.validFrom} → {p.validUntil}
                          </span>
                          <span className="block text-[11px] text-[#64748B]">{p.reason}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusLabel status={p.status === 'revoked' ? 'revoked' : isExpired || !p.classId ? 'inactive' : 'active'} />
                          {p.status === 'active' && !isExpired && (
                            <button
                              type="button"
                              onClick={() => void revokePass(p.id)}
                              className="px-2.5 py-1 text-[11px] font-semibold text-red-700 border border-red-200 rounded-md hover:bg-red-50"
                            >
                              {tr('Revoke')}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'classes' && (() => {
          const currentEnrolledIds = Array.isArray(student.enrolledClassIds) ? student.enrolledClassIds : [];
          const q = enrollSearch.trim().toLowerCase();
          const availableClasses = db.classes.filter((c) => {
            if (currentEnrolledIds.includes(c.id)) return false;
            if (!q) return true;
            return (
              c.title.toLowerCase().includes(q) ||
              c.subject.toLowerCase().includes(q) ||
              c.grade.toLowerCase().includes(q) ||
              c.dayOfWeek.toLowerCase().includes(q)
            );
          });

          const toggleEnrollment = async (classId: string, enroll: boolean) => {
            const cls = db.classes.find((c) => c.id === classId);
            if (!cls) return;
            updateDb((prev) => ({
              ...prev,
              students: prev.students.map((s) => {
                if (s.id !== student.id) return s;
                const existing = Array.isArray(s.enrolledClassIds) ? s.enrolledClassIds : [];
                const nextIds = enroll
                  ? Array.from(new Set([...existing, classId]))
                  : existing.filter((id) => id !== classId);
                return { ...s, enrolledClassIds: nextIds };
              }),
              auditLogs: [
                {
                  id: `aud-${Date.now()}`,
                  actor: 'Centre Owner',
                  role: 'Owner',
                  action: enroll ? 'Enrolled student in class' : 'Removed student from class',
                  target: `${student.name} (${student.id}) · ${cls.title}`,
                  timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
                },
                ...prev.auditLogs,
              ],
            }));
            const saved = await flushCloudSyncNow();
            pushToast(
              enroll
                ? saved
                  ? `Enrolled ${student.name} in ${cls.title}.`
                  : `Enrolled ${student.name} in ${cls.title} locally.`
                : `Removed ${student.name} from ${cls.title}.`,
              enroll ? 'success' : 'info',
            );
          };

          return (
            <div className="space-y-6">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h2 className="text-sm font-bold" style={{ color: 'var(--theme-primary)' }}>
                    {tr('Enrolled Classes')} ({enrolledClasses.length})
                  </h2>
                </div>
                {enrolledClasses.length === 0 ? (
                  <p className="text-sm text-[#64748B] bg-slate-50 border border-slate-200 rounded-lg p-3">
                    {tr('No classes currently enrolled.')}
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {enrolledClasses.map((c) => {
                      const teacher = db.teachers.find((t) => t.id === c.teacherId);
                      return (
                        <div key={c.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm bg-white">
                          <div className="min-w-0">
                            <p className="font-semibold truncate" style={{ color: 'var(--theme-primary)' }}>{c.title}</p>
                            <p className="text-xs text-[#64748B]">
                              {tr(c.dayOfWeek)} · {c.startTime}–{c.endTime} · {tr(c.mode)}
                              {teacher ? ` · ${teacher.name}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="font-mono-num text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>
                              {formatLkr(c.monthlyFee)} / {tr('mo')}
                            </span>
                            <button
                              type="button"
                              onClick={() => void toggleEnrollment(c.id, false)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 border border-red-200 rounded-lg hover:bg-red-50"
                            >
                              <X className="w-3.5 h-3.5" /> {tr('Remove')}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="pt-5 border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                  <div>
                    <h2 className="text-sm font-bold" style={{ color: 'var(--theme-primary)' }}>
                      {tr('Enroll in New Class')}
                    </h2>
                    <p className="text-xs text-[#64748B]">
                      {tr('Tap Enroll on any class below to add this student right away.')}
                    </p>
                  </div>
                  {db.classes.length === 0 && (
                    <button
                      type="button"
                      onClick={() => setDashboardSection('classes')}
                      className="theme-accent-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg"
                    >
                      <Plus className="w-3.5 h-3.5" /> {tr('Create Class')}
                    </button>
                  )}
                </div>

                {db.classes.length > 0 && (
                  <div className="space-y-3">
                    {db.classes.length > 5 && (
                      <div className="relative">
                        <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="search"
                          value={enrollSearch}
                          onChange={(e) => setEnrollSearch(e.target.value)}
                          placeholder={tr('Filter classes...')}
                          className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>
                    )}
                    {availableClasses.length === 0 ? (
                      <p className="text-xs text-[#64748B] bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2.5">
                        {enrollSearch.trim()
                          ? tr('No matching classes found.')
                          : tr('This student is already enrolled in all available classes.')}
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {availableClasses.map((c) => {
                          const teacher = db.teachers.find((t) => t.id === c.teacherId);
                          return (
                            <div
                              key={c.id}
                              className="flex items-center justify-between gap-3 border border-slate-200 rounded-xl px-3.5 py-3 bg-slate-50/60 hover:bg-white transition-colors"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-semibold truncate" style={{ color: 'var(--theme-primary)' }}>
                                  {c.title}
                                </p>
                                <p className="text-[11px] text-[#64748B] truncate">
                                  {tr(c.dayOfWeek)} · {c.startTime}–{c.endTime} · {formatLkr(c.monthlyFee)}
                                  {teacher ? ` · ${teacher.name}` : ''}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => void toggleEnrollment(c.id, true)}
                                className="theme-accent-btn inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg shrink-0"
                              >
                                <Plus className="w-3.5 h-3.5" /> {tr('Enroll')}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {tab === 'attendance' && (
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b border-slate-200 text-xs text-[#64748B]"><th className="py-2">{tr('Date')}</th><th className="py-2">{tr('Time')}</th><th className="py-2">{tr('Class')}</th><th className="py-2">{tr('Method')}</th><th className="py-2 text-right">{tr('Status')}</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {studentAttendance.length === 0 ? <tr><td colSpan={5} className="py-4 text-xs text-[#64748B]">{tr('No attendance records yet.')}</td></tr> : studentAttendance.map((a) => (
                <tr key={a.id}><td className="py-2 font-mono-num text-xs">{a.date}</td><td className="py-2 font-mono-num text-xs">{a.time}</td><td className="py-2 text-xs">{db.classes.find((c) => c.id === a.classId)?.title ?? a.classId}</td><td className="py-2 text-xs">{tr(a.method)}</td><td className="py-2 text-right"><StatusLabel status={a.status} /></td></tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'payments' && (
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b border-slate-200 text-xs text-[#64748B]"><th className="py-2">{tr('Invoice')}</th><th className="py-2">{tr('Month')}</th><th className="py-2 text-right">{tr('Amount')}</th><th className="py-2 text-right">{tr('Paid')}</th><th className="py-2 text-right">{tr('Balance')}</th><th className="py-2 text-right">{tr('Status')}</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {studentInvoices.length === 0 ? <tr><td colSpan={6} className="py-4 text-xs text-[#64748B]">{tr('No invoices issued yet.')}</td></tr> : studentInvoices.map((inv) => (
                <tr key={inv.id}><td className="py-2 text-xs font-medium">{inv.title}</td><td className="py-2 font-mono-num text-xs">{inv.month}</td><td className="py-2 font-mono-num text-xs text-right">{formatLkr(inv.amount)}</td><td className="py-2 font-mono-num text-xs text-right">{formatLkr(inv.paidAmount)}</td><td className="py-2 font-mono-num text-xs text-right">{formatLkr(calculateInvoiceBalance(inv))}</td><td className="py-2 text-right"><StatusLabel status={inv.status} /></td></tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'receipts' && (
          <div className="space-y-2 text-sm">
            {studentPayments.length === 0 ? <p className="text-xs text-[#64748B]">{tr('No receipts issued yet.')}</p> : studentPayments.map((p) => (
              <div key={p.id} className="py-2.5 border-b border-slate-100 flex justify-between items-center">
                <div>
                  <p className="font-mono-num text-xs font-bold" style={{ color: 'var(--theme-primary)' }}>{p.receiptNo} · {tr(p.category)}</p>
                  <p className="text-[11px] text-[#64748B]">{p.date} {p.time} · {tr(p.method)}</p>
                </div>
                <span className="font-mono-num text-xs font-semibold">{formatLkr(p.amount)}</span>
              </div>
            ))}
          </div>
        )}

        {tab === 'assessments' && (
          <div className="space-y-2">
            {studentResults.length === 0 ? <p className="text-xs text-[#64748B]">{tr('No assessment marks recorded yet.')}</p> : studentResults.map((r) => {
              const ex = db.exams.find((e) => e.id === r.examId);
              const pct = Math.round((r.marks / r.maxMarks) * 100);
              const g = calculateGrade(pct);
              return (
                <div key={r.id} className="py-3 border-b border-slate-100 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-semibold" style={{ color: 'var(--theme-primary)' }}>{ex?.title ?? r.examId}</p>
                    <p className="text-xs text-[#64748B]">{r.remarks}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono-num font-bold" style={{ color: 'var(--theme-primary)' }}>{r.marks}/{r.maxMarks} ({pct}%)</p>
                    <p className="text-xs text-[#15803D] font-semibold">{tr('Grade')} {g.grade} · {tr(g.label)}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'materials' && (
          <div className="space-y-2">
            {studentMaterials.length === 0 ? <p className="text-xs text-[#64748B]">{tr("No study materials linked to this student's classes yet.")}</p> : studentMaterials.map((m) => (
              <div key={m.id} className="py-2.5 border-b border-slate-100 flex justify-between text-xs">
                <span className="font-semibold" style={{ color: 'var(--theme-primary)' }}>{m.title}</span>
                <span className="text-[#64748B]">{tr(m.type)} · {m.sizeOrDuration}</span>
              </div>
            ))}
          </div>
        )}

        {tab === 'notifications' && (
          <div className="space-y-2">
            {studentLogs.length === 0 ? <p className="text-xs text-[#64748B]">{tr('No notifications logged for this student.')}</p> : studentLogs.map((l) => (
              <div key={l.id} className="py-2.5 border-b border-slate-100 text-xs">
                <p className="font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr(l.channel)} · {tr(l.category)} · <span className="font-mono-num font-normal text-[#64748B]">{l.timestamp}</span></p>
                <p className="text-[#475569] mt-0.5">{l.message}</p>
              </div>
            ))}
          </div>
        )}

        {tab === 'activity' && (
          <div className="space-y-2 text-xs">
            <p className="text-[#475569]">{tr('Registered')}: <span className="font-mono-num">{student.registrationDate}</span></p>
            <p className="text-[#475569]">{tr('Card')}: <span className="font-mono-num">{student.cardToken}</span> · <strong>{tr(student.cardStatus)}</strong> ({tr('Expires')} {student.cardExpiry})</p>
            {student.notes && <p className="text-[#475569]">{tr('Note')}: {student.notes}</p>}
          </div>
        )}
      </div>
    </div>
  );
};
