import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Pencil,
  Plus,
  QrCode,
  Search,
  Settings,
  UserCheck,
  Users,
} from 'lucide-react';
import { useApp } from '../../data/dataService';
import {
  appendStaffSecurityLogCloud,
  saveStaffWorkspaceSliceCloud,
} from '../../lib/firebaseStaff';
import {
  deriveInstitutionIdPrefix,
  formatLkr,
  generateSecureCardToken,
  generateUniqueStudentId,
  getSriLankaDate,
  getSriLankaMonth,
  getSriLankaTime,
  checkDuplicateAttendance,
  checkDuplicateMonthlyPayment,
  isStudentEnrolledInClass,
  resolveStudentByCodeOrShortNumber,
} from '../../utils/logic';
import { EmptyState, Modal, StatusLabel } from '../ui/SharedUI';
import { BottomNavBar } from '../ui/BottomNavBar';
import { SriLankaClock } from '../ui/SriLankaClock';
import { LanguageToggle, ThemePaletteGrid } from '../ui/ThemeLangControls';
import { BrandLogo } from '../ui/SharedUI';
import type { AttendanceRecord, ClassItem, Payment, Student, Teacher } from '../../types';

type ManagerSection = 'overview' | 'teachers' | 'classes' | 'students' | 'scanner' | 'settings';

const NAV_ITEMS: Array<{ id: ManagerSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'teachers', label: 'Teachers', icon: UserCheck },
  { id: 'classes', label: 'Classes', icon: BookOpen },
  { id: 'students', label: 'Students', icon: GraduationCap },
  { id: 'scanner', label: 'Scan & Pay', icon: QrCode },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const ManagerDashboard: React.FC = () => {
  const {
    staffAccount,
    staffOwnerUid,
    staffWorkspace,
    setStaffWorkspace,
    logoutStaff,
    pushToast,
    markAttendanceOnPayment,
    setMarkAttendanceOnPayment,
    billingEvaluation,
    tr,
  } = useApp();

  const [section, setSection] = useState<ManagerSection>('overview');
  const isTempRestricted = Boolean(billingEvaluation?.isRestricted && !billingEvaluation.isSuspendedOverdue);
  const [busy, setBusy] = useState(false);

  // Student form state
  const [studentSearch, setStudentSearch] = useState('');
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [studentDraft, setStudentDraft] = useState({
    name: '',
    school: '',
    grade: 'Grade 10',
    phone: '',
    parentName: '',
    parentPhone: '',
    parentEmail: '',
    address: '',
    branchId: '',
    enrolledClassIds: [] as string[],
    scholarshipDiscountPercent: 0,
    freeCard: false,
  });

  // Class form state
  const [classModalOpen, setClassModalOpen] = useState(false);
  const [classDraft, setClassDraft] = useState({
    title: '',
    subject: 'Mathematics',
    grade: 'Grade 10',
    teacherId: '',
    branchId: '',
    dayOfWeek: 'Saturday',
    startTime: '09:00',
    endTime: '11:00',
    monthlyFee: 2500,
    capacity: 60,
    mode: 'Physical' as 'Physical' | 'Online' | 'Hybrid',
  });

  // Teacher form state
  const [teacherModalOpen, setTeacherModalOpen] = useState(false);
  const [teacherDraft, setTeacherDraft] = useState({
    name: '',
    qualifications: '',
    subjects: '',
    phone: '',
  });

  // Scan & Pay desk state
  const [scanClassId, setScanClassId] = useState('all');
  const [scanInput, setScanInput] = useState('');
  const [selectedScanStudentId, setSelectedScanStudentId] = useState<string | null>(null);
  const [showOtherScanClasses, setShowOtherScanClasses] = useState(false);
  const [scanCustomAmounts, setScanCustomAmounts] = useState<Record<string, string>>({});
  const [lastScanResult, setLastScanResult] = useState<{
    tone: 'ok' | 'warn' | 'err';
    title: string;
    detail: string;
  } | null>(null);

  const teachers = useMemo(() => staffWorkspace?.teachers || [], [staffWorkspace]);
  const classes = useMemo(() => staffWorkspace?.classes || [], [staffWorkspace]);
  const students = useMemo(() => staffWorkspace?.students || [], [staffWorkspace]);
  const attendance = useMemo(() => staffWorkspace?.attendance || [], [staffWorkspace]);
  const payments = useMemo(() => staffWorkspace?.payments || [], [staffWorkspace]);

  const activeBranchCode = deriveInstitutionIdPrefix(staffWorkspace?.settings);
  const nextStudentIdPreview = useMemo(
    () => generateUniqueStudentId(students, activeBranchCode, staffWorkspace?.settings),
    [activeBranchCode, staffWorkspace?.settings, students],
  );

  const today = getSriLankaDate();
  const todayScans = useMemo(() => attendance.filter((a) => a.date === today), [attendance, today]);
  const todayPayments = useMemo(
    () => payments.filter((p) => p.date === today && p.status === 'completed'),
    [payments, today],
  );
  const todayTotal = useMemo(
    () => todayPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0),
    [todayPayments],
  );

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        s.school.toLowerCase().includes(q) ||
        s.parentPhone.toLowerCase().includes(q),
    );
  }, [students, studentSearch]);

  const selectedScanClass = useMemo(
    () => (scanClassId !== 'all' ? classes.find((c) => c.id === scanClassId) || null : null),
    [classes, scanClassId],
  );
  const selectedScanStudent = useMemo(
    () => (selectedScanStudentId ? students.find((s) => s.id === selectedScanStudentId) || null : null),
    [selectedScanStudentId, students],
  );
  const currentMonth = today.slice(0, 7);

  const openNewStudent = () => {
    setEditingStudentId(null);
    setStudentDraft({
      name: '',
      school: '',
      grade: 'Grade 10',
      phone: '',
      parentName: '',
      parentPhone: '',
      parentEmail: '',
      address: '',
      branchId: '',
      enrolledClassIds: [],
      scholarshipDiscountPercent: 0,
      freeCard: false,
    });
    setStudentModalOpen(true);
  };

  const openEditStudent = (s: Student) => {
    setEditingStudentId(s.id);
    setStudentDraft({
      name: s.name,
      school: s.school,
      grade: s.grade,
      phone: s.phone || '',
      parentName: s.parentName,
      parentPhone: s.parentPhone || '',
      parentEmail: s.parentEmail || '',
      address: s.address || '',
      branchId: '',
      enrolledClassIds: Array.isArray(s.enrolledClassIds) ? s.enrolledClassIds : [],
      scholarshipDiscountPercent: Number(s.scholarshipDiscountPercent) || 0,
      freeCard: Boolean(s.freeCard),
    });
    setStudentModalOpen(true);
  };

  const toggleStudentClass = (classId: string) => {
    setStudentDraft((prev) => ({
      ...prev,
      enrolledClassIds: prev.enrolledClassIds.includes(classId)
        ? prev.enrolledClassIds.filter((id) => id !== classId)
        : [...prev.enrolledClassIds, classId],
    }));
  };

  const saveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffOwnerUid || !staffWorkspace) return;
    if (!studentDraft.name.trim() || !studentDraft.school.trim() || !studentDraft.parentName.trim()) {
      pushToast('Enter student name, school, and parent/guardian name.', 'error');
      return;
    }
    setBusy(true);
    try {
      let saved: Student;
      let nextStudents: Student[];
      if (editingStudentId) {
        const existing = students.find((s) => s.id === editingStudentId);
        if (!existing) {
          pushToast('Student not found.', 'error');
          return;
        }
        saved = {
          ...existing,
          name: studentDraft.name.trim(),
          school: studentDraft.school.trim(),
          grade: studentDraft.grade,
          phone: studentDraft.phone.trim(),
          parentName: studentDraft.parentName.trim(),
          parentPhone: studentDraft.parentPhone.trim(),
          parentEmail: studentDraft.parentEmail.trim(),
          address: studentDraft.address.trim(),
          branchId: studentDraft.branchId || existing.branchId,
          enrolledClassIds: studentDraft.enrolledClassIds,
        };
        nextStudents = students.map((s) => (s.id === editingStudentId ? saved : s));
      } else {
        const newId = generateUniqueStudentId(students, activeBranchCode, staffWorkspace?.settings);
        const todayStr = getSriLankaDate();
        const expiryDate = new Date();
        expiryDate.setFullYear(expiryDate.getFullYear() + 1);
        saved = {
          id: newId,
          name: studentDraft.name.trim(),
          photoUrl: '',
          dob: '',
          school: studentDraft.school.trim(),
          grade: studentDraft.grade,
          address: studentDraft.address.trim(),
          phone: studentDraft.phone.trim(),
          parentName: studentDraft.parentName.trim(),
          parentPhone: studentDraft.parentPhone.trim(),
          parentEmail: studentDraft.parentEmail.trim(),
          emergencyContact: studentDraft.parentPhone.trim(),
          branchId: studentDraft.branchId || staffWorkspace.branches[0]?.id || '',
          enrolledClassIds: studentDraft.enrolledClassIds,
          registrationDate: todayStr,
          status: 'active',
          cardToken: generateSecureCardToken('QRK'),
          cardStatus: 'active',
          cardExpiry: expiryDate.toISOString().slice(0, 10),
          scholarshipDiscountPercent: Math.max(0, Math.min(100, Number(studentDraft.scholarshipDiscountPercent) || 0)),
          freeCard: Boolean(studentDraft.freeCard),
          documents: [],
          notes: '',
        };
        nextStudents = [saved, ...students];
      }
      const mergedStudents = (await saveStaffWorkspaceSliceCloud(
        staffOwnerUid,
        'students',
        nextStudents,
      )) as Student[];
      setStaffWorkspace({ ...staffWorkspace, students: mergedStudents });
      if (!editingStudentId) {
        void appendStaffSecurityLogCloud(staffOwnerUid, {
          institutionKey: staffAccount?.institutionKey || '',
          accountId: staffAccount?.id,
          username: staffAccount?.username || 'manager',
          role: staffAccount?.role || 'manager',
          event: 'STUDENT_ADDED',
          detail: `Registered student ${saved.name} (${saved.id})`,
        });
      }
      setStudentModalOpen(false);
      pushToast(
        editingStudentId
          ? `Updated ${saved.name}.`
          : `Registered ${saved.name} (${saved.id}).`,
        'success',
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not save student.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffOwnerUid || !staffWorkspace) return;
    if (!classDraft.title.trim()) {
      pushToast('Enter a class title.', 'error');
      return;
    }
    setBusy(true);
    try {
      const clsHour = parseInt((classDraft.startTime || '09:00').split(':')[0], 10);
      const clsSession: ClassItem['session'] = clsHour < 12 ? 'Morning' : clsHour < 17 ? 'Afternoon' : 'Evening';
      const cls: ClassItem = {
        id: `cls-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        title: classDraft.title.trim(),
        subject: classDraft.subject,
        grade: classDraft.grade,
        teacherId: classDraft.teacherId || teachers[0]?.id || '',
        branchId: staffAccount?.branchId || staffWorkspace.branches[0]?.id || '',
        hallId: '',
        dayOfWeek: classDraft.dayOfWeek as ClassItem['dayOfWeek'],
        startTime: classDraft.startTime,
        endTime: classDraft.endTime,
        monthlyFee: Math.max(0, Number(classDraft.monthlyFee) || 0),
        capacity: Math.max(1, Number(classDraft.capacity) || 60),
        enrolledCount: 0,
        mode: classDraft.mode,
        session: clsSession,
        type: 'Regular',
        status: 'active',
        description: '',
        startDate: getSriLankaDate(),
      };
      const nextClasses = [cls, ...classes];
      const mergedClasses = (await saveStaffWorkspaceSliceCloud(
        staffOwnerUid,
        'classes',
        nextClasses,
      )) as ClassItem[];
      setStaffWorkspace({ ...staffWorkspace, classes: mergedClasses });
      void appendStaffSecurityLogCloud(staffOwnerUid, {
        institutionKey: staffAccount?.institutionKey || '',
        accountId: staffAccount?.id,
        username: staffAccount?.username || 'manager',
        role: staffAccount?.role || 'manager',
        event: 'CLASS_ADDED',
        detail: `Created class ${cls.title}`,
      });
      setClassModalOpen(false);
      setClassDraft({
        title: '',
        subject: 'Mathematics',
        grade: 'Grade 10',
        teacherId: '',
        branchId: '',
        dayOfWeek: 'Saturday',
        startTime: '09:00',
        endTime: '11:00',
        monthlyFee: 2500,
        capacity: 60,
        mode: 'Physical',
      });
      pushToast('Class created successfully.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not create class.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffOwnerUid || !staffWorkspace) return;
    if (!teacherDraft.name.trim()) {
      pushToast('Enter teacher name.', 'error');
      return;
    }
    setBusy(true);
    try {
      const subjectsList = teacherDraft.subjects
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const teacher: Teacher = {
        id: `tch-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: teacherDraft.name.trim(),
        photoUrl: '',
        qualifications: teacherDraft.qualifications.trim(),
        subjects: subjectsList.length > 0 ? subjectsList : ['General'],
        grades: [],
        phone: teacherDraft.phone.trim(),
        email: '',
        branchIds: staffAccount?.branchId ? [staffAccount.branchId] : [],
        commissionType: 'percentage',
        commissionValue: 70,
        attendanceRate: 100,
        status: 'active',
        joinedDate: getSriLankaDate(),
      };
      const nextTeachers = [teacher, ...teachers];
      const mergedTeachers = (await saveStaffWorkspaceSliceCloud(
        staffOwnerUid,
        'teachers',
        nextTeachers,
      )) as Teacher[];
      setStaffWorkspace({ ...staffWorkspace, teachers: mergedTeachers });
      void appendStaffSecurityLogCloud(staffOwnerUid, {
        institutionKey: staffAccount?.institutionKey || '',
        accountId: staffAccount?.id,
        username: staffAccount?.username || 'manager',
        role: staffAccount?.role || 'manager',
        event: 'TEACHER_ADDED',
        detail: `Registered teacher ${teacher.name}`,
      });
      setTeacherModalOpen(false);
      setTeacherDraft({ name: '', qualifications: '', subjects: '', phone: '' });
      pushToast('Teacher registered successfully.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not add teacher.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const resolveScanStudent = (raw: string) => {
    const clean = raw.trim();
    if (!clean) return undefined;
    const byCode = resolveStudentByCodeOrShortNumber(students, clean, {
      branchCode: activeBranchCode,
    });
    if (byCode) return byCode;
    const q = clean.toLowerCase();
    return students.find(
      (s) =>
        s.name.toLowerCase() === q ||
        s.phone.replace(/\s+/g, '') === clean.replace(/\s+/g, '') ||
        s.parentPhone.replace(/\s+/g, '') === clean.replace(/\s+/g, ''),
    );
  };

  const handleManagerMarkAttendance = async (student: Student, classId: string) => {
    if (!staffOwnerUid || !staffWorkspace) return;
    const cls = classes.find((c) => c.id === classId);
    if (!cls) return;
    if (!isStudentEnrolledInClass(student, cls.id)) {
      setLastScanResult({
        tone: 'err',
        title: `Not Enrolled — ${student.name}`,
        detail: `${student.id} is not enrolled in ${cls.title}. Attendance can only be marked for enrolled classes.`,
      });
      return;
    }
    setBusy(true);
    try {
      const scanDate = getSriLankaDate();
      if (checkDuplicateAttendance(attendance, student.id, cls.id, scanDate)) {
        setLastScanResult({
          tone: 'warn',
          title: `Already Marked — ${student.name}`,
          detail: `${student.id} is already present for ${cls.title} today.`,
        });
        return;
      }
      const record: AttendanceRecord = {
        id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        studentId: student.id,
        classId: cls.id,
        date: scanDate,
        time: getSriLankaTime(),
        status: 'present',
        method: 'Manual',
        station: staffAccount?.displayName || 'Manager',
      };
      const nextAttendance = [record, ...attendance];
      const mergedAttendance = (await saveStaffWorkspaceSliceCloud(
        staffOwnerUid,
        'attendance',
        nextAttendance,
      )) as AttendanceRecord[];
      setStaffWorkspace({ ...staffWorkspace, attendance: mergedAttendance });
      if (!mergedAttendance.some((a) => a.id === record.id)) {
        setLastScanResult({
          tone: 'warn',
          title: `Already Marked — ${student.name}`,
          detail: `${student.id} is already present for ${cls.title} today.`,
        });
        return;
      }
      setLastScanResult({
        tone: 'ok',
        title: `Present — ${student.name}`,
        detail: `${student.id} marked for ${cls.title}.`,
      });
    } catch (err) {
      setLastScanResult({
        tone: 'err',
        title: 'Scan Failed',
        detail: err instanceof Error ? err.message : 'Could not record attendance.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleManagerCollectFee = async (student: Student, classId: string) => {
    if (!staffOwnerUid || !staffWorkspace) return;
    const cls = classes.find((c) => c.id === classId);
    if (!cls) return;
    const feeAmount = cls.monthlyFee > 0 ? cls.monthlyFee : Number(scanCustomAmounts[cls.id] || 0);
    if (!Number.isFinite(feeAmount) || feeAmount <= 0) {
      setLastScanResult({ tone: 'err', title: 'Enter Amount', detail: `Enter a valid LKR fee for ${cls.title}.` });
      return;
    }
    setBusy(true);
    try {
      const payMonth = getSriLankaMonth();
      const payDate = getSriLankaDate();
      if (checkDuplicateMonthlyPayment(payments, student.id, cls.id, payMonth)) {
        setLastScanResult({
          tone: 'warn',
          title: `Already Paid — ${student.name}`,
          detail: `${student.id} has already paid for ${cls.title} this month.`,
        });
        return;
      }
      const payment: Payment = {
        id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        receiptNo: `RCP-${String(Date.now()).slice(-6)}`,
        studentId: student.id,
        classId: cls.id,
        category: 'Monthly',
        month: payMonth,
        amount: feeAmount,
        discount: 0,
        method: 'Cash',
        branchId: cls.branchId || staffWorkspace.branches[0]?.id || '',
        date: payDate,
        time: getSriLankaTime(),
        cashierName: staffAccount?.displayName || 'Manager',
        status: 'completed',
      };
      const nextPayments = [payment, ...payments];
      const mergedPayments = (await saveStaffWorkspaceSliceCloud(
        staffOwnerUid,
        'payments',
        nextPayments,
      )) as Payment[];
      if (!mergedPayments.some((p) => p.id === payment.id)) {
        setStaffWorkspace({ ...staffWorkspace, payments: mergedPayments });
        setLastScanResult({
          tone: 'warn',
          title: `Already Paid — ${student.name}`,
          detail: `${student.id} has already paid for ${cls.title} this month.`,
        });
        return;
      }
      let nextAttendance = attendance;
      const canAutoMarkAtt = markAttendanceOnPayment && isStudentEnrolledInClass(student, cls.id);
      if (canAutoMarkAtt && !checkDuplicateAttendance(attendance, student.id, cls.id, payDate)) {
        const att: AttendanceRecord = {
          id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          studentId: student.id,
          classId: cls.id,
          date: payDate,
          time: getSriLankaTime(),
          status: 'present',
          method: 'Manual',
          station: staffAccount?.displayName || 'Manager',
        };
        nextAttendance = (await saveStaffWorkspaceSliceCloud(staffOwnerUid, 'attendance', [
          att,
          ...attendance,
        ])) as AttendanceRecord[];
      }
      setStaffWorkspace({ ...staffWorkspace, payments: mergedPayments, attendance: nextAttendance });
      setScanCustomAmounts((prev) => ({ ...prev, [cls.id]: '' }));
      setLastScanResult({
        tone: 'ok',
        title: `Paid ${formatLkr(feeAmount)} — ${student.name}`,
        detail: canAutoMarkAtt
          ? `Receipt ${payment.receiptNo} · Attendance marked.`
          : `Receipt ${payment.receiptNo}.`,
      });
    } catch (err) {
      setLastScanResult({
        tone: 'err',
        title: 'Payment Failed',
        detail: err instanceof Error ? err.message : 'Could not record payment.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleQuickScanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = scanInput.trim();
    if (!raw) return;
    const found = resolveScanStudent(raw);
    if (!found) {
      setLastScanResult({
        tone: 'err',
        title: 'Student Not Found',
        detail: `No match for "${raw}". Try 4 digits (e.g. 0001) or full ID.`,
      });
      return;
    }

    setSelectedScanStudentId(found.id);
    setShowOtherScanClasses((found.enrolledClassIds || []).length === 0);
    setScanInput('');

    if (selectedScanClass) {
      await handleManagerMarkAttendance(found, selectedScanClass.id);
    } else {
      setLastScanResult({
        tone: 'ok',
        title: `${found.name} (${found.id})`,
        detail: 'Select a class below to mark attendance or collect monthly fee.',
      });
    }
  };

  return (
    <div className="min-h-screen flex flex-col theme-canvas">
      {/* Clean Single-Row Top Header */}
      <header className="sticky top-0 z-30 h-[52px] sm:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-3 no-print">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <BrandLogo size="sm" />
          <span className="hidden sm:block h-5 w-px bg-slate-200 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#0F172A] truncate">
              {staffWorkspace?.settings?.name || 'Manager Portal'}
            </p>
            <p className="text-[11px] text-[#64748B] truncate hidden sm:block">
              {tr('Manager')} · {staffAccount?.displayName} · <span className="font-mono-num">MC-{activeBranchCode}</span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <SriLankaClock className="hidden md:inline-flex" />
          <span className="hidden sm:inline-block text-[11px] font-mono-num font-semibold text-[#475569] bg-slate-100 px-2.5 py-1 rounded-lg">
            MC-{activeBranchCode}
          </span>
          <button
            type="button"
            onClick={() => void logoutStaff()}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 min-h-[34px] sm:min-h-[36px] text-xs font-semibold border border-slate-200 bg-white rounded-xl text-[#475569] hover:bg-slate-50"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{tr('Sign Out')}</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 pt-3 sm:pt-6 pb-bottom-nav space-y-4 sm:space-y-5 overflow-x-hidden">
          {isTempRestricted && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 sm:p-3.5 text-xs text-[#92400E] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span>
                <strong>{tr('Temporary Restriction Active')}:</strong>{' '}
                {tr(billingEvaluation?.summary || 'Only attendance marking and payment processing are allowed until the monthly payment is settled.')}
              </span>
              {section !== 'scanner' && (
                <button
                  type="button"
                  onClick={() => setSection('scanner')}
                  className="theme-accent-btn w-full sm:w-auto px-3 py-1.5 rounded-lg font-bold"
                >
                  {tr('Open Scan & Pay')}
                </button>
              )}
            </div>
          )}
          {isTempRestricted && section !== 'scanner' ? (
            <div className="max-w-lg mx-auto my-10 bg-white border border-amber-300 rounded-2xl p-6 text-center space-y-4">
              <h2 className="text-base font-bold text-[#0F172A]">{tr('Section Temporarily Restricted')}</h2>
              <p className="text-xs text-[#64748B]">
                {tr('This institution account is overdue on its monthly subscription. Only attendance marking and payment processing are allowed until day 25.')}
              </p>
              <button
                type="button"
                onClick={() => setSection('scanner')}
                className="theme-accent-btn px-4 py-2 text-xs font-bold rounded-xl"
              >
                {tr('Go to Scan & Pay Desk')}
              </button>
            </div>
          ) : (
          <>
          {section === 'overview' && (
            <div className="space-y-5">
              <div>
                <h2 className="text-xl sm:text-2xl font-bold" style={{ color: 'var(--theme-primary)' }}>
                  {tr(`Welcome, ${staffAccount?.displayName || ''}`)}
                </h2>
                <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">
                  {tr('Manage teachers, classes, student registrations, and daily scan & fee desks for your institution.')}
                </p>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-[11px] font-semibold text-[#64748B]">{tr('Students')}</p>
                  <p className="text-2xl font-black font-mono-num mt-1" style={{ color: 'var(--theme-primary)' }}>
                    {students.length}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-[11px] font-semibold text-[#64748B]">{tr('Classes')}</p>
                  <p className="text-2xl font-black font-mono-num mt-1" style={{ color: 'var(--theme-primary)' }}>
                    {classes.length}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-[11px] font-semibold text-[#64748B]">{tr("Today's Scans")}</p>
                  <p className="text-2xl font-black font-mono-num mt-1 text-[#2563EB]">{todayScans.length}</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-[11px] font-semibold text-[#64748B]">{tr("Today's Fees")}</p>
                  <p className="text-xl sm:text-2xl font-black font-mono-num mt-1 text-[#15803D]">
                    {formatLkr(todayTotal)}
                  </p>
                </div>
              </div>

              {/* Recommended Setup Order */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h3 className="text-sm font-bold text-[#10233F]">{tr('Recommended Setup Order')}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {[
                    { step: '1', label: 'Add Teachers', done: teachers.length > 0, target: 'teachers' as ManagerSection },
                    { step: '2', label: 'Create Classes', done: classes.length > 0, target: 'classes' as ManagerSection },
                    { step: '3', label: 'Register Students', done: students.length > 0, target: 'students' as ManagerSection },
                    { step: '4', label: 'Scan & Collect Fees', done: todayScans.length > 0, target: 'scanner' as ManagerSection },
                  ].map((s) => (
                    <button
                      key={s.step}
                      type="button"
                      onClick={() => setSection(s.target)}
                      className={`text-left rounded-xl border p-3.5 flex items-center justify-between gap-2 transition-colors ${
                        s.done ? 'border-emerald-200 bg-emerald-50/50' : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase text-[#64748B]">{tr(`Step ${s.step}`)}</p>
                        <p className="text-xs font-bold text-[#10233F] truncate">{tr(s.label)}</p>
                      </div>
                      {s.done ? (
                        <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" />
                      ) : (
                        <ArrowRight className="w-4 h-4 text-[#64748B] shrink-0" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-[#475569]">
                <strong className="text-[#10233F]">{tr('Delegated Access:')}</strong> {tr('Staff logins, trusted device approvals, subscription billing, and institution settings are controlled exclusively by the Institution Owner.')}
              </div>
            </div>
          )}

          {section === 'teachers' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold" style={{ color: 'var(--theme-primary)' }}>
                    {tr('Teachers')}
                  </h2>
                  <p className="text-xs text-[#64748B]">{tr('Step 1: Register lecturers before creating classes.')}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setTeacherModalOpen(true)}
                  className="theme-accent-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg"
                >
                  <Plus className="w-4 h-4" /> {tr('Add Teacher')}
                </button>
              </div>
              {teachers.length === 0 ? (
                <EmptyState
                  title="No teachers added yet"
                  description="Add lecturers so you can assign them when creating classes."
                  actionLabel="Add Teacher"
                  onAction={() => setTeacherModalOpen(true)}
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {teachers.map((t) => (
                    <div key={t.id} className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#10233F] truncate">{t.name}</p>
                        <p className="text-xs text-[#64748B] truncate">
                          {t.subjects.join(', ')} {t.qualifications ? `· ${t.qualifications}` : ''}
                        </p>
                        {t.phone && <p className="text-[11px] font-mono-num text-[#64748B] mt-0.5">{t.phone}</p>}
                      </div>
                      <StatusLabel status={t.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {section === 'classes' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold" style={{ color: 'var(--theme-primary)' }}>
                    {tr('Classes')}
                  </h2>
                  <p className="text-xs text-[#64748B]">{tr('Step 2: Create classes with fees before enrolling students.')}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setClassModalOpen(true)}
                  className="theme-accent-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg"
                >
                  <Plus className="w-4 h-4" /> {tr('Create Class')}
                </button>
              </div>
              {classes.length === 0 ? (
                <EmptyState
                  title="No classes created yet"
                  description="Create your first class and set the monthly fee so students can be enrolled."
                  actionLabel="Create Class"
                  onAction={() => setClassModalOpen(true)}
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {classes.map((cls) => {
                    const teacher = teachers.find((t) => t.id === cls.teacherId);
                    return (
                      <div key={cls.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#10233F] truncate">{cls.title}</p>
                            <p className="text-xs text-[#64748B]">
                              {tr(cls.subject)} · {tr(cls.grade)} · {teacher?.name || tr('Unassigned')}
                            </p>
                          </div>
                          <span className="text-xs font-black font-mono-num text-[#15803D] shrink-0">
                            {formatLkr(cls.monthlyFee)}
                          </span>
                        </div>
                        <p className="text-[11px] font-mono-num text-[#64748B]">
                          {tr(cls.dayOfWeek)} · {cls.startTime}–{cls.endTime} · {tr(cls.mode)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {section === 'students' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold" style={{ color: 'var(--theme-primary)' }}>
                    {tr('Students')}
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    {tr('Step 3: Register students with auto-assigned')} <span className="font-mono-num font-semibold">MC-{activeBranchCode}-XXXX</span> {tr('IDs.')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openNewStudent}
                  className="theme-accent-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg"
                >
                  <Plus className="w-4 h-4" /> {tr('Register Student')}
                </button>
              </div>

              {classes.length === 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
                  <span>{tr('Tip: Create classes first so you can enroll students right away.')}</span>
                  <button
                    type="button"
                    onClick={() => setSection('classes')}
                    className="font-bold underline"
                  >
                    {tr('Go to Classes')} →
                  </button>
                </div>
              )}

              <div className="relative">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder={tr('Search by name, ID (e.g. 0001), school, or parent phone...')}
                  className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-slate-300 rounded-xl"
                />
              </div>

              {filteredStudents.length === 0 ? (
                <EmptyState
                  title="No students found"
                  description="Register a new student to generate their branch ID and QR card token."
                  actionLabel="Register Student"
                  onAction={openNewStudent}
                />
              ) : (
                <>
                  {/* Mobile cards */}
                  <div className="md:hidden space-y-2.5">
                    {filteredStudents.map((s) => (
                      <div key={s.id} className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#10233F] truncate">{s.name}</p>
                            <p className="text-xs font-mono-num text-[#64748B]">{s.id} · {s.grade}</p>
                          </div>
                          <StatusLabel status={s.status} />
                        </div>
                        <p className="text-xs text-[#475569] truncate">
                          {s.school} · {s.parentName} {s.parentPhone ? `(${s.parentPhone})` : ''}
                        </p>
                        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                          <span className="text-[11px] text-[#64748B]">
                            {tr(`${s.enrolledClassIds.length} ${s.enrolledClassIds.length === 1 ? 'class' : 'classes'}`)}
                          </span>
                          <button
                            type="button"
                            onClick={() => openEditStudent(s)}
                            className="inline-flex items-center gap-1 text-xs font-bold text-[#10233F]"
                          >
                            <Pencil className="w-3.5 h-3.5" /> {tr('Edit')}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop table */}
                  <div className="hidden md:block bg-white border border-slate-200 rounded-xl p-4 overflow-x-auto">
                    <table className="w-full text-left text-xs min-w-[700px]">
                      <thead>
                        <tr className="border-b border-slate-200 text-[#64748B]">
                          <th className="py-2 pr-3">{tr('ID')}</th>
                          <th className="py-2 pr-3">{tr('Student')}</th>
                          <th className="py-2 pr-3">{tr('School / Grade')}</th>
                          <th className="py-2 pr-3">{tr('Parent / Phone')}</th>
                          <th className="py-2 pr-3">{tr('Classes')}</th>
                          <th className="py-2 pr-3">{tr('Status')}</th>
                          <th className="py-2 text-right">{tr('Edit')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredStudents.map((s) => (
                          <tr key={s.id} className="hover:bg-slate-50">
                            <td className="py-2.5 pr-3 font-mono-num font-bold text-[#10233F]">{s.id}</td>
                            <td className="py-2.5 pr-3 font-bold text-[#10233F]">{s.name}</td>
                            <td className="py-2.5 pr-3 text-[#475569]">{s.school} · {tr(s.grade)}</td>
                            <td className="py-2.5 pr-3 text-[#475569]">
                              {s.parentName}
                              {s.parentPhone && <span className="block font-mono-num text-[11px] text-[#64748B]">{s.parentPhone}</span>}
                            </td>
                            <td className="py-2.5 pr-3 text-[#64748B]">{s.enrolledClassIds.length}</td>
                            <td className="py-2.5 pr-3"><StatusLabel status={s.status} /></td>
                            <td className="py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => openEditStudent(s)}
                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-[#10233F]"
                                title={tr('Edit student')}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}

          {section === 'scanner' && (
            <div className="space-y-4 max-w-3xl">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold" style={{ color: 'var(--theme-primary)' }}>
                    {tr('Scan & Fee Counter')}
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    {tr('Enter a 4-digit student number (e.g. 0001) or QR token to view their classes, mark attendance, and collect fees.')}
                  </p>
                </div>
                <select
                  value={scanClassId}
                  onChange={(e) => setScanClassId(e.target.value)}
                  className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
                >
                  <option value="all">{tr('All Classes (Auto-detect by ID)')}</option>
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.title} — {cls.monthlyFee > 0 ? formatLkr(cls.monthlyFee) : tr('Custom Fee')}
                    </option>
                  ))}
                </select>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <form onSubmit={(e) => void handleQuickScanSubmit(e)} className="flex flex-col sm:flex-row gap-2">
                  <div className="flex-1 flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden focus-within:border-[var(--theme-accent)]">
                    <span className="px-3 py-2.5 bg-slate-100 text-xs font-mono-num font-bold text-[#475569] border-r border-slate-200 shrink-0">
                      MC-{activeBranchCode}-
                    </span>
                    <input
                      value={scanInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        setScanInput(val);
                        const found = resolveScanStudent(val);
                        if (found) {
                          setSelectedScanStudentId(found.id);
                          if ((found.enrolledClassIds || []).length === 0) setShowOtherScanClasses(true);
                        }
                      }}
                      placeholder={tr('0001 or QR token')}
                      className="flex-1 px-3 py-2.5 text-sm font-mono-num outline-none min-w-0"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="theme-accent-btn px-5 py-2.5 text-xs font-semibold rounded-lg disabled:opacity-60 whitespace-nowrap"
                  >
                    {selectedScanClass ? tr('Mark Present') : tr('Find Student')}
                  </button>
                </form>

                {lastScanResult && (
                  <div
                    className={`rounded-lg p-3 border text-xs ${
                      lastScanResult.tone === 'ok'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : lastScanResult.tone === 'warn'
                        ? 'bg-amber-50 border-amber-200 text-amber-900'
                        : 'bg-red-50 border-red-200 text-red-900'
                    }`}
                  >
                    <p className="font-bold">{lastScanResult.title}</p>
                    <p className="mt-0.5">{lastScanResult.detail}</p>
                  </div>
                )}

                {selectedScanStudent && (() => {
                  const enrolledIds = new Set(selectedScanStudent.enrolledClassIds || []);
                  const enrolled = classes.filter((c) => enrolledIds.has(c.id));
                  const others = classes.filter((c) => !enrolledIds.has(c.id));
                  const renderRow = (cls: typeof classes[number], isEnrolled: boolean) => {
                    const marked = attendance.find(
                      (a) => a.studentId === selectedScanStudent.id && a.classId === cls.id && a.date === today,
                    );
                    const paid = payments.find(
                      (p) =>
                        p.studentId.trim().toUpperCase() === selectedScanStudent.id.trim().toUpperCase() &&
                        p.classId === cls.id &&
                        p.month === currentMonth &&
                        p.status === 'completed' &&
                        (!p.category || p.category === 'Monthly'),
                    );
                    return (
                      <div key={cls.id} className="rounded-lg border border-slate-200 bg-[#F8FAFC]/70 p-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-xs font-bold truncate" style={{ color: 'var(--theme-primary)' }}>{cls.title}</p>
                            {!isEnrolled && (
                              <span className="text-[10px] font-semibold text-[#64748B] bg-slate-200/70 px-1.5 py-0.5 rounded">
                                {tr('Not enrolled')}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#64748B] font-mono-num">
                            {cls.dayOfWeek} · {cls.startTime}–{cls.endTime} · {cls.monthlyFee > 0 ? formatLkr(cls.monthlyFee) : tr('Custom Fee')}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {isEnrolled &&
                            (marked ? (
                              <span className="text-xs font-semibold text-[#15803D]">{tr('Present')} {marked.time}</span>
                            ) : (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleManagerMarkAttendance(selectedScanStudent, cls.id)}
                                className="px-3 py-1.5 text-xs font-semibold text-white rounded-lg hover:opacity-90 disabled:opacity-60"
                                style={{ backgroundColor: 'var(--theme-primary)' }}
                              >
                                {tr('Mark Present')}
                              </button>
                            ))}
                          {paid ? (
                            <StatusLabel status="paid" />
                          ) : (
                            <>
                              {cls.monthlyFee <= 0 && (
                                <input
                                  type="number"
                                  min={1}
                                  value={scanCustomAmounts[cls.id] ?? ''}
                                  onChange={(e) => setScanCustomAmounts((prev) => ({ ...prev, [cls.id]: e.target.value }))}
                                  placeholder={tr('LKR')}
                                  className="w-24 px-2 py-1.5 text-xs font-mono-num border border-slate-300 rounded-lg bg-white"
                                />
                              )}
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleManagerCollectFee(selectedScanStudent, cls.id)}
                                className="theme-accent-btn inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg disabled:opacity-60"
                              >
                                <CreditCard className="w-3.5 h-3.5" />
                                {cls.monthlyFee > 0 ? `${tr('Pay')} ${formatLkr(cls.monthlyFee)}` : tr('Pay')}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  };

                  return (
                    <div className="pt-3 border-t border-slate-100 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold" style={{ color: 'var(--theme-primary)' }}>{selectedScanStudent.name}</p>
                          <p className="text-[11px] font-mono-num text-[#64748B]">{selectedScanStudent.id} · {selectedScanStudent.grade}</p>
                        </div>
                        <span className="text-[11px] font-mono-num text-[#64748B]">{currentMonth}</span>
                      </div>
                      <div className="space-y-2">
                        <p className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>
                          {tr('Enrolled Classes')} ({enrolled.length})
                        </p>
                        {enrolled.length === 0 ? (
                          <p className="text-xs text-[#64748B] bg-slate-50 border border-slate-200 rounded-lg p-3">
                            {tr('No classes assigned to this student yet. Pick any class below.')}
                          </p>
                        ) : (
                          enrolled.map((cls) => renderRow(cls, true))
                        )}
                      </div>
                      {others.length > 0 && (
                        <div className="space-y-2">
                          <button
                            type="button"
                            onClick={() => setShowOtherScanClasses((v) => !v)}
                            className="text-xs font-semibold hover:underline"
                            style={{ color: 'var(--theme-accent-ink)' }}
                          >
                            {showOtherScanClasses
                              ? tr('Hide other classes')
                              : `${tr('Show other classes')} (${others.length})`}
                          </button>
                          {showOtherScanClasses && others.map((cls) => renderRow(cls, false))}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {section === 'settings' && (
            <div className="space-y-5 max-w-2xl">
              <h2 className="text-xl font-bold" style={{ color: 'var(--theme-primary)' }}>
                {tr('Account Preferences')}
              </h2>
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
                <div>
                  <p className="text-xs font-bold text-[#10233F] mb-2">{tr('Language')}</p>
                  <LanguageToggle />
                </div>
                <div>
                  <p className="text-xs font-bold text-[#10233F] mb-2">{tr('Color Theme')}</p>
                  <ThemePaletteGrid />
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-[#0F172A]">{tr('Scanner & Payment Behavior')}</h3>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    {tr('Applies to the Scan & Pay desk. Changes save automatically.')}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border border-slate-200 bg-slate-50"
                      style={{ color: markAttendanceOnPayment ? 'var(--theme-accent)' : '#64748B' }}
                    >
                      <ClipboardCheck className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0F172A]">{tr('Mark Attendance on Payment')}</p>
                      <p className="text-xs text-[#64748B] mt-0.5">
                        {tr('Automatically record student attendance when collecting their monthly fee.')}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={markAttendanceOnPayment}
                    onClick={() => {
                      const next = !markAttendanceOnPayment;
                      setMarkAttendanceOnPayment(next);
                      pushToast(
                        `${tr('Mark Attendance on Payment')}: ${next ? tr('Enabled') : tr('Disabled')}`,
                        'info',
                      );
                    }}
                    className={`shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-bold transition-colors min-h-[38px] ${
                      markAttendanceOnPayment
                        ? 'border-[var(--theme-accent)]/40 bg-[var(--theme-accent-soft)] text-[var(--theme-accent-ink)]'
                        : 'border-slate-300 bg-white text-[#475569] hover:bg-slate-50'
                    }`}
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    {markAttendanceOnPayment ? tr('Enabled') : tr('Disabled')}
                  </button>
                </div>
              </div>
            </div>
          )}
          </>
          )}
      </main>

      <BottomNavBar
        tr={tr}
        accountTitle={staffWorkspace?.settings?.name || 'Manager Portal'}
        accountSubtitle={`${staffAccount?.displayName || ''} · MC-${activeBranchCode}`}
        leftItems={[
          {
            id: 'overview',
            label: 'Home',
            icon: LayoutDashboard,
            active: section === 'overview',
            onClick: () => setSection('overview'),
          },
          {
            id: 'students',
            label: 'Students',
            icon: GraduationCap,
            active: section === 'students',
            onClick: () => setSection('students'),
          },
        ]}
        centerAction={{
          id: 'scanner',
          label: 'Scan & Pay',
          icon: QrCode,
          active: section === 'scanner',
          onClick: () => setSection('scanner'),
        }}
        rightItem={{
          id: 'classes',
          label: 'Classes',
          icon: BookOpen,
          active: section === 'classes',
          onClick: () => setSection('classes'),
        }}
        groups={[
          {
            title: 'Manager Workspace',
            items: NAV_ITEMS.map((item) => ({
              id: item.id,
              label: item.label,
              icon: item.icon,
              active: section === item.id,
              onClick: () => setSection(item.id),
            })),
          },
        ]}
        footerActions={[
          {
            id: 'signout',
            label: 'Sign Out',
            icon: LogOut,
            danger: true,
            onClick: () => void logoutStaff(),
          },
        ]}
      />

      {/* Add / Edit Student Modal */}
      <Modal
        open={studentModalOpen}
        onClose={() => setStudentModalOpen(false)}
        title={editingStudentId ? `Edit Student (${editingStudentId})` : 'Register New Student'}
        subtitle={editingStudentId ? 'Update details and class enrollment.' : `Next ID Preview: ${nextStudentIdPreview}`}
      >
        <form onSubmit={(e) => void saveStudent(e)} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-bold text-[#10233F]">{tr('Student Full Name *')}</span>
              <input
                required
                value={studentDraft.name}
                onChange={(e) => setStudentDraft({ ...studentDraft, name: e.target.value })}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-[#10233F]">{tr('School *')}</span>
              <input
                required
                value={studentDraft.school}
                onChange={(e) => setStudentDraft({ ...studentDraft, school: e.target.value })}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-bold text-[#10233F]">{tr('Grade')}</span>
              <input
                value={studentDraft.grade}
                onChange={(e) => setStudentDraft({ ...studentDraft, grade: e.target.value })}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-[#10233F]">{tr('Student Phone (Optional)')}</span>
              <input
                value={studentDraft.phone}
                onChange={(e) => setStudentDraft({ ...studentDraft, phone: e.target.value })}
                className="mt-1 w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
              />
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-bold text-[#10233F]">{tr('Parent / Guardian Name *')}</span>
              <input
                required
                value={studentDraft.parentName}
                onChange={(e) => setStudentDraft({ ...studentDraft, parentName: e.target.value })}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-[#10233F]">{tr('Parent Phone')}</span>
              <input
                value={studentDraft.parentPhone}
                onChange={(e) => setStudentDraft({ ...studentDraft, parentPhone: e.target.value })}
                className="mt-1 w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
              />
            </label>
          </div>
          <label className="block">
            <span className="text-xs font-bold text-[#10233F]">{tr('Address (Optional)')}</span>
            <input
              value={studentDraft.address}
              onChange={(e) => setStudentDraft({ ...studentDraft, address: e.target.value })}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </label>
          <div>
            <p className="text-xs font-bold text-[#10233F] mb-1.5">{tr('Enroll in Classes')}</p>
            {classes.length === 0 ? (
              <p className="text-xs text-[#64748B]">{tr('No classes created yet. You can enroll later.')}</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto border border-slate-200 rounded-lg p-2.5">
                {classes.map((cls) => (
                  <label key={cls.id} className="flex items-center gap-2 text-xs text-[#172033] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={studentDraft.enrolledClassIds.includes(cls.id)}
                      onChange={() => toggleStudentClass(cls.id)}
                    />
                    <span className="truncate">{cls.title}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setStudentModalOpen(false)}
              className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg"
            >
              {tr('Cancel')}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="theme-accent-btn px-5 py-2 text-xs font-bold rounded-lg disabled:opacity-60"
            >
              {tr(editingStudentId ? 'Save Changes' : 'Register Student')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Create Class Modal */}
      <Modal open={classModalOpen} onClose={() => setClassModalOpen(false)} title="Create Class">
        <form onSubmit={(e) => void saveClass(e)} className="space-y-3.5">
          <label className="block">
            <span className="text-xs font-bold text-[#10233F]">{tr('Class Title *')}</span>
            <input
              required
              value={classDraft.title}
              onChange={(e) => setClassDraft({ ...classDraft, title: e.target.value })}
              placeholder={tr('e.g. 2027 O/L Maths Theory')}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-bold text-[#10233F]">{tr('Subject')}</span>
              <input
                value={classDraft.subject}
                onChange={(e) => setClassDraft({ ...classDraft, subject: e.target.value })}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-[#10233F]">{tr('Grade')}</span>
              <input
                value={classDraft.grade}
                onChange={(e) => setClassDraft({ ...classDraft, grade: e.target.value })}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-bold text-[#10233F]">{tr('Teacher')}</span>
              <select
                value={classDraft.teacherId}
                onChange={(e) => setClassDraft({ ...classDraft, teacherId: e.target.value })}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">{tr('Assign later')}</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-bold text-[#10233F]">{tr('Monthly Fee (LKR)')}</span>
              <input
                type="number"
                min={0}
                value={classDraft.monthlyFee}
                onChange={(e) => setClassDraft({ ...classDraft, monthlyFee: Number(e.target.value) })}
                className="mt-1 w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
              />
            </label>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <label className="block">
              <span className="text-xs font-bold text-[#10233F]">{tr('Day')}</span>
              <select
                value={classDraft.dayOfWeek}
                onChange={(e) => setClassDraft({ ...classDraft, dayOfWeek: e.target.value })}
                className="mt-1 w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d) => (
                  <option key={d} value={d}>{tr(d)}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-bold text-[#10233F]">{tr('Start')}</span>
              <input
                type="time"
                value={classDraft.startTime}
                onChange={(e) => setClassDraft({ ...classDraft, startTime: e.target.value })}
                className="mt-1 w-full px-2.5 py-2 text-xs font-mono-num border border-slate-300 rounded-lg"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-[#10233F]">{tr('End')}</span>
              <input
                type="time"
                value={classDraft.endTime}
                onChange={(e) => setClassDraft({ ...classDraft, endTime: e.target.value })}
                className="mt-1 w-full px-2.5 py-2 text-xs font-mono-num border border-slate-300 rounded-lg"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setClassModalOpen(false)}
              className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg"
            >
              {tr('Cancel')}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="theme-accent-btn px-5 py-2 text-xs font-bold rounded-lg disabled:opacity-60"
            >
              {tr('Create Class')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Teacher Modal */}
      <Modal open={teacherModalOpen} onClose={() => setTeacherModalOpen(false)} title="Add Teacher">
        <form onSubmit={(e) => void saveTeacher(e)} className="space-y-3.5">
          <label className="block">
            <span className="text-xs font-bold text-[#10233F]">{tr('Teacher Full Name *')}</span>
            <input
              required
              value={teacherDraft.name}
              onChange={(e) => setTeacherDraft({ ...teacherDraft, name: e.target.value })}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-bold text-[#10233F]">{tr('Subjects (comma-separated)')}</span>
              <input
                value={teacherDraft.subjects}
                onChange={(e) => setTeacherDraft({ ...teacherDraft, subjects: e.target.value })}
                placeholder={tr('Mathematics, Physics')}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-[#10233F]">{tr('Phone')}</span>
              <input
                value={teacherDraft.phone}
                onChange={(e) => setTeacherDraft({ ...teacherDraft, phone: e.target.value })}
                className="mt-1 w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
              />
            </label>
          </div>
          <label className="block">
            <span className="text-xs font-bold text-[#10233F]">{tr('Qualifications')}</span>
            <input
              value={teacherDraft.qualifications}
              onChange={(e) => setTeacherDraft({ ...teacherDraft, qualifications: e.target.value })}
              placeholder={tr('e.g. B.Sc. (Hons)')}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </label>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setTeacherModalOpen(false)}
              className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg"
            >
              {tr('Cancel')}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="theme-accent-btn px-5 py-2 text-xs font-bold rounded-lg disabled:opacity-60"
            >
              {tr('Save Teacher')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
