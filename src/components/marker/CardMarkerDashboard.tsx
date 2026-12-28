import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  BookOpen,
  Camera,
  CameraOff,
  CheckCircle2,
  ClipboardCheck,
  History,
  LogOut,
  Menu,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Search,
  Settings,
  Ticket,
  Volume2,
  VolumeX,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { useApp, type StaffWorkspace } from '../../data/dataService';
import {
  appendStaffSecurityLogCloud,
  saveStaffWorkspaceSliceCloud,
} from '../../lib/firebaseStaff';
import {
  buildAttendanceLookupMap,
  buildMonthPaymentLookupMap,
  checkDuplicateAttendance,
  checkDuplicateMonthlyPayment,
  deriveInstitutionIdPrefix,
  findActiveGatePass,
  formatLkr,
  generateNextReceiptNo,
  getSriLankaDate,
  getSriLankaMonth,
  getSriLankaTime,
  isStudentEnrolledInClass,
  matchesStudentSearch,
  resolveStudentByCodeOrShortNumber,
} from '../../utils/logic';
import { playScanSound, speakNotPaid, unlockScanAudio } from '../../utils/sound';
import type { AttendanceRecord, CashHandover, ClassItem, Payment, Student } from '../../types';
import { Avatar, BrandLogo, EmptyState, Modal, Pagination, StatusLabel } from '../ui/SharedUI';
import { BottomNavBar } from '../ui/BottomNavBar';
import { MyClassReceiptLogo } from '../ui/StudentIdCard';
import { SriLankaClock } from '../ui/SriLankaClock';
import { LanguageToggle, ThemePaletteGrid } from '../ui/ThemeLangControls';

type MarkerSection = 'attendance' | 'payment' | 'logs' | 'handover' | 'settings';

const AUTO_CLEAR_MS = 10_000;

interface FeedbackState {
  tone: 'success' | 'warning' | 'error';
  title: string;
  subtitle?: string;
}

export const CardMarkerDashboard: React.FC = () => {
  const {
    staffSessionToken,
    staffOwnerUid,
    staffAccount,
    staffInstitution,
    staffWorkspace,
    setStaffWorkspace,
    refreshStaffSession,
    logoutStaff,
    pushToast,
    setArea,
    soundMuted: muted,
    setSoundMuted,
    autoPrintReceipts: autoPrint,
    setAutoPrintReceipts,
    markAttendanceOnPayment: alsoMarkAttendance,
    setMarkAttendanceOnPayment,
    tr,
  } = useApp();

  const classes = useMemo(() => staffWorkspace?.classes ?? [], [staffWorkspace]);
  const teachers = useMemo(() => staffWorkspace?.teachers ?? [], [staffWorkspace]);
  const students = useMemo(() => staffWorkspace?.students ?? [], [staffWorkspace]);
  const attendance = useMemo(() => staffWorkspace?.attendance ?? [], [staffWorkspace]);
  const payments = useMemo(() => staffWorkspace?.payments ?? [], [staffWorkspace]);
  const handovers = useMemo(() => staffWorkspace?.cashHandovers ?? [], [staffWorkspace]);
  const instituteName = staffInstitution?.name || staffWorkspace?.settings?.name || 'MyClass Institute';

  const today = getSriLankaDate();
  const currentMonth = today.slice(0, 7);
  const activeBranchCode = deriveInstitutionIdPrefix(staffWorkspace?.settings);

  const [section, setSection] = useState<MarkerSection>('attendance');
  const [classFilterId, setClassFilterId] = useState<string>('all');
  const [logsTab, setLogsTab] = useState<'attendance' | 'payments'>('attendance');
  const [payMethod, setPayMethod] = useState<'Cash' | 'Card' | 'Bank Transfer'>('Cash');
  const [customAmounts, setCustomAmounts] = useState<Record<string, string>>({});
  const [showOtherClasses, setShowOtherClasses] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [autoClearDeadline, setAutoClearDeadline] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanInputRef = useRef<HTMLInputElement | null>(null);
  const studentCardRef = useRef<HTMLDivElement | null>(null);
  const scanIntervalRef = useRef<number | null>(null);
  const isDetectingRef = useRef(false);
  const submittingRef = useRef<Set<string>>(new Set());
  const lastDecodedRef = useRef<{ code: string; ts: number }>({ code: '', ts: 0 });

  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const [lastPaidConfirm, setLastPaidConfirm] = useState<{
    payment: Payment;
    studentName: string;
    classTitle: string;
  } | null>(null);
  const [receiptToPrint, setReceiptToPrint] = useState<Payment | null>(null);
  const [handoverOpen, setHandoverOpen] = useState(false);
  const [handoverNotes, setHandoverNotes] = useState('');
  const [shiftOpenedAt] = useState(() => getSriLankaTime());

  const [logsSearch, setLogsSearch] = useState('');
  const [logsPage, setLogsPage] = useState(1);
  const [logsPageSize, setLogsPageSize] = useState(25);

  // O(1) indexed lookup maps for instant scanning at 500–2,000+ students
  const studentById = useMemo(() => {
    const map = new Map<string, Student>();
    for (const s of students) map.set(s.id, s);
    return map;
  }, [students]);

  const classById = useMemo(() => {
    const map = new Map<string, ClassItem>();
    for (const c of classes) map.set(c.id, c);
    return map;
  }, [classes]);

  const todayAttendanceMap = useMemo(
    () => buildAttendanceLookupMap(attendance, today),
    [attendance, today],
  );

  const monthPaymentMap = useMemo(
    () => buildMonthPaymentLookupMap(payments, currentMonth),
    [payments, currentMonth],
  );

  const enrolledCountByClass = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of students) {
      if (s.status !== 'active') continue;
      for (const cid of s.enrolledClassIds || []) {
        map.set(cid, (map.get(cid) ?? 0) + 1);
      }
    }
    return map;
  }, [students]);

  const selectedStudent = useMemo(
    () => (selectedStudentId ? studentById.get(selectedStudentId) ?? null : null),
    [selectedStudentId, studentById],
  );

  const findStudent = useCallback(
    (raw: string): Student | undefined => {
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
    },
    [activeBranchCode, students],
  );

  const notifyResult = useCallback(
    (tone: FeedbackState['tone'], title: string, subtitle?: string) => {
      playScanSound(tone === 'success' ? 'success' : tone === 'warning' ? 'warning' : 'error', muted);
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(tone === 'success' ? 40 : [45, 35, 45]);
        }
      } catch {
        // ignore unsupported browsers
      }
      setFeedback({ tone, title, subtitle });
    },
    [muted],
  );

  const focusScannerInput = useCallback(() => {
    window.setTimeout(() => scanInputRef.current?.focus(), 60);
  }, []);

  useEffect(() => {
    if (!staffSessionToken) return;
    const id = window.setInterval(() => {
      void refreshStaffSession();
    }, 30000);
    return () => window.clearInterval(id);
  }, [staffSessionToken, refreshStaffSession]);

  const clearActiveAttendance = useCallback(() => {
    setAutoClearDeadline(null);
    setSecondsLeft(0);
    setSelectedStudentId(null);
    setFeedback(null);
    setShowOtherClasses(false);
  }, []);

  const resetAutoClearTimer = useCallback(() => {
    setAutoClearDeadline(Date.now() + AUTO_CLEAR_MS);
    setSecondsLeft(Math.ceil(AUTO_CLEAR_MS / 1000));
  }, []);

  useEffect(() => {
    if (section !== 'attendance' || autoClearDeadline === null) return;
    const tick = () => {
      const remaining = autoClearDeadline - Date.now();
      if (remaining <= 0) {
        clearActiveAttendance();
      } else {
        setSecondsLeft(Math.ceil(remaining / 1000));
      }
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [section, autoClearDeadline, clearActiveAttendance]);

  const stopCamera = useCallback(() => {
    if (scanIntervalRef.current) {
      window.clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    isDetectingRef.current = false;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  // Attach stream after <video> mounts to prevent blue/blank camera screen
  useEffect(() => {
    if (!cameraActive) {
      setCameraReady(false);
      return;
    }
    const videoEl = videoRef.current;
    const stream = streamRef.current;
    if (!videoEl || !stream) return;

    videoEl.srcObject = stream;
    const onReady = () => setCameraReady(true);
    videoEl.addEventListener('loadedmetadata', onReady);
    videoEl.addEventListener('playing', onReady);
    const playPromise = videoEl.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        setCameraError(tr('Tap the camera preview or allow autoplay to show live video.'));
      });
    }
    const track = stream.getVideoTracks()[0];
    const onEnded = () => {
      stopCamera();
      setCameraError(tr('Camera stopped. Tap Turn Camera On to reconnect.'));
    };
    if (track) track.addEventListener('ended', onEnded);

    return () => {
      videoEl.removeEventListener('loadedmetadata', onReady);
      videoEl.removeEventListener('playing', onReady);
      if (track) track.removeEventListener('ended', onEnded);
    };
  }, [cameraActive, stopCamera, tr]);

  const getTodayAttendanceRecord = useCallback(
    (studentId: string, classId: string) =>
      todayAttendanceMap.get(`${studentId}::${classId}::${today}`) ?? null,
    [todayAttendanceMap, today],
  );

  const getCurrentMonthPayment = useCallback(
    (studentId: string, classId: string) =>
      monthPaymentMap.get(`${studentId}::${classId}`) ?? null,
    [monthPaymentMap],
  );

  const handleMarkAttendance = useCallback(
    async (student: Student, cls: ClassItem) => {
      if (!staffSessionToken || !staffOwnerUid || !staffWorkspace) return;
      if (!isStudentEnrolledInClass(student, cls.id)) {
        notifyResult(
          'error',
          tr('Not enrolled in this class'),
          `${student.name} · ${cls.title}`,
        );
        resetAutoClearTimer();
        pushToast(`${student.name} is not enrolled in ${cls.title}.`, 'error');
        return;
      }
      const lockKey = `att:${student.id}:${cls.id}`;
      if (submittingRef.current.has(lockKey)) return;
      submittingRef.current.add(lockKey);
      setBusyKey(`att:${cls.id}`);
      try {
        const scanDate = getSriLankaDate();
        if (checkDuplicateAttendance(attendance, student.id, cls.id, scanDate)) {
          notifyResult('warning', tr('Already marked present today'), `${student.name} · ${cls.title}`);
          resetAutoClearTimer();
          return;
        }
        const discountPct = Math.min(100, Math.max(0, student.scholarshipDiscountPercent || 0));
        const isFree = Boolean(student.freeCard || discountPct >= 100);
        const isPaid = Boolean(getCurrentMonthPayment(student.id, cls.id));
        const activePass = findActiveGatePass(student, cls.id, scanDate);
        if (!isFree && !isPaid && !activePass) {
          speakNotPaid(muted);
          try {
            if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
              navigator.vibrate([80, 40, 80, 40, 120]);
            }
          } catch {
            // ignore unsupported browsers
          }
          setFeedback({
            tone: 'error',
            title: tr('NOT PAID — DO NOT ENTER'),
            subtitle: `${student.name} · ${cls.title} (${tr('Attendance NOT marked')})`,
          });
          setAutoClearDeadline(null);
          setSecondsLeft(0);
          return;
        }
        const record: AttendanceRecord = {
          id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          studentId: student.id,
          classId: cls.id,
          date: scanDate,
          time: getSriLankaTime(),
          status: 'present',
          method: cameraActive ? 'QR' : 'Manual',
          station: staffAccount?.displayName || 'Card Marker',
          ...(activePass ? { gatePassId: activePass.id } : {}),
        };
        const nextAttendance = [record, ...attendance];
        const mergedAttendance = (await saveStaffWorkspaceSliceCloud(
          staffOwnerUid,
          'attendance',
          nextAttendance,
        )) as AttendanceRecord[];
        setStaffWorkspace({ ...staffWorkspace, attendance: mergedAttendance });
        const wasInserted = mergedAttendance.some((a) => a.id === record.id);
        if (!wasInserted) {
          notifyResult('warning', tr('Already marked present today'), `${student.name} · ${cls.title}`);
          resetAutoClearTimer();
          return;
        }
        notifyResult(
          'success',
          activePass ? `${tr('Marked Present')} (${activePass.label})` : tr('Marked Present'),
          `${student.name} · ${cls.title}`,
        );
        resetAutoClearTimer();
        pushToast(`${student.name} marked present for ${cls.title}.`, 'success');
      } catch (err) {
        notifyResult('error', err instanceof Error ? err.message : tr('Could not mark attendance'), cls.title);
        resetAutoClearTimer();
      } finally {
        submittingRef.current.delete(lockKey);
        setBusyKey(null);
      }
    },
    [
      attendance,
      cameraActive,
      getCurrentMonthPayment,
      muted,
      notifyResult,
      pushToast,
      resetAutoClearTimer,
      setStaffWorkspace,
      staffAccount,
      staffOwnerUid,
      staffSessionToken,
      staffWorkspace,
      tr,
    ],
  );

  const handleCollectFee = useCallback(
    async (student: Student, cls: ClassItem) => {
      if (!staffSessionToken || !staffOwnerUid || !staffWorkspace) return;
      const discountPct = Math.min(100, Math.max(0, student.scholarshipDiscountPercent || 0));
      const baseAmount = cls.monthlyFee > 0 ? cls.monthlyFee : Number(customAmounts[cls.id] || 0);
      if (!Number.isFinite(baseAmount) || baseAmount <= 0) {
        notifyResult('error', tr('Enter a valid amount (LKR)'), cls.title);
        return;
      }
      const feeAmount = Math.max(0, Math.round(baseAmount * (1 - discountPct / 100)));
      const discountAmt = baseAmount - feeAmount;

      const lockKey = `pay:${student.id}:${cls.id}`;
      if (submittingRef.current.has(lockKey)) return;
      submittingRef.current.add(lockKey);
      setBusyKey(`pay:${cls.id}`);
      try {
        const payMonth = getSriLankaMonth();
        const payDate = getSriLankaDate();
        if (checkDuplicateMonthlyPayment(payments, student.id, cls.id, payMonth)) {
          notifyResult('warning', tr('Already paid for this month'), `${student.name} · ${cls.title}`);
          return;
        }
        if (student.freeCard || discountPct >= 100) {
          notifyResult('warning', tr('Free Card student (fee waived)'), `${student.name} · ${cls.title}`);
          return;
        }
        const payment: Payment = {
          id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          receiptNo: generateNextReceiptNo(payments, 'RCP'),
          studentId: student.id,
          classId: cls.id,
          category: 'Monthly',
          month: payMonth,
          amount: feeAmount,
          discount: discountAmt,
          method: payMethod,
          branchId: cls.branchId || staffWorkspace.branches[0]?.id || '',
          date: payDate,
          time: getSriLankaTime(),
          cashierName: staffAccount?.displayName || 'Card Marker',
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
          notifyResult('warning', tr('Already paid for this month'), `${student.name} · ${cls.title}`);
          return;
        }
        const canAutoMarkAtt = alsoMarkAttendance && isStudentEnrolledInClass(student, cls.id);
        let nextAttendance = attendance;
        if (
          canAutoMarkAtt &&
          !checkDuplicateAttendance(attendance, student.id, cls.id, payDate)
        ) {
          const att: AttendanceRecord = {
            id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            studentId: student.id,
            classId: cls.id,
            date: payDate,
            time: getSriLankaTime(),
            status: 'present',
            method: 'Manual',
            station: staffAccount?.displayName || 'Card Marker',
          };
          nextAttendance = (await saveStaffWorkspaceSliceCloud(staffOwnerUid, 'attendance', [
            att,
            ...attendance,
          ])) as AttendanceRecord[];
        }
        void appendStaffSecurityLogCloud(staffOwnerUid, {
          institutionKey: staffAccount?.institutionKey || '',
          accountId: staffAccount?.id,
          username: staffAccount?.username || 'marker',
          role: staffAccount?.role || 'card_marker',
          event: 'PAYMENT_COLLECTED',
          detail: `Collected ${formatLkr(feeAmount)} from ${student.name} (${cls.title})`,
        });
        setStaffWorkspace({ ...staffWorkspace, payments: mergedPayments, attendance: nextAttendance });
        setReceiptToPrint(payment);
        setLastPaidConfirm({
          payment,
          studentName: student.name,
          classTitle: cls.title,
        });
        setCustomAmounts((prev) => ({ ...prev, [cls.id]: '' }));
        playScanSound('payment', muted);
        setFeedback({
          tone: 'success',
          title: `${tr('PAID')} ${formatLkr(payment.amount)} (${payment.receiptNo})`,
          subtitle: `${student.name} · ${cls.title}${canAutoMarkAtt ? ` · ${tr('Attendance marked')}` : ''}`,
        });
        pushToast(`Collected ${formatLkr(payment.amount)} (${payment.receiptNo}).`, 'success');
        if (autoPrint) {
          window.setTimeout(() => window.print(), 280);
        }
      } catch (err) {
        notifyResult('error', err instanceof Error ? err.message : tr('Payment failed'), cls.title);
      } finally {
        submittingRef.current.delete(lockKey);
        setBusyKey(null);
      }
    },
    [
      alsoMarkAttendance,
      attendance,
      autoPrint,
      customAmounts,
      muted,
      notifyResult,
      payMethod,
      payments,
      pushToast,
      setStaffWorkspace,
      staffAccount,
      staffOwnerUid,
      staffSessionToken,
      staffWorkspace,
      tr,
    ],
  );

  const handleCollectAllFees = useCallback(
    async (student: Student, classList: ClassItem[]) => {
      if (!staffSessionToken || !staffOwnerUid || !staffWorkspace) return;
      if (student.freeCard || student.scholarshipDiscountPercent >= 100) return;
      const discountPct = Math.min(100, Math.max(0, student.scholarshipDiscountPercent || 0));
      const eligible = classList.filter(
        (c) =>
          c.monthlyFee > 0 &&
          !checkDuplicateMonthlyPayment(payments, student.id, c.id, getSriLankaMonth()),
      );
      if (eligible.length === 0) return;

      const batchKey = `pay:batch:${student.id}`;
      if (submittingRef.current.has(batchKey)) return;
      submittingRef.current.add(batchKey);
      setBusyKey('pay:batch');

      try {
        const slToday = getSriLankaDate();
        const slMonth = getSriLankaMonth();
        const nowTime = getSriLankaTime();
        const nextPaymentsList = [...payments];
        const newPayments: Payment[] = [];
        const newAttendance: AttendanceRecord[] = [];

        for (const cls of eligible) {
          if (checkDuplicateMonthlyPayment(nextPaymentsList, student.id, cls.id, slMonth)) continue;
          const baseAmount = cls.monthlyFee;
          const netAmount = Math.max(0, Math.round(baseAmount * (1 - discountPct / 100)));
          const payment: Payment = {
            id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            receiptNo: generateNextReceiptNo(nextPaymentsList, 'REC'),
            studentId: student.id,
            classId: cls.id,
            category: 'Monthly',
            month: slMonth,
            amount: netAmount,
            discount: baseAmount - netAmount,
            method: payMethod,
            status: 'completed',
            cashierName: staffAccount?.displayName || 'Card Marker',
            branchId: student.branchId || cls.branchId || staffWorkspace.branches?.[0]?.id || '',
            date: slToday,
            time: nowTime,
            note: 'Card Marker Pay All',
          };
          nextPaymentsList.unshift(payment);
          newPayments.push(payment);

          if (
            alsoMarkAttendance &&
            isStudentEnrolledInClass(student, cls.id) &&
            !checkDuplicateAttendance([...newAttendance, ...attendance], student.id, cls.id, slToday)
          ) {
            newAttendance.unshift({
              id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              studentId: student.id,
              classId: cls.id,
              date: slToday,
              time: nowTime,
              status: 'present',
              method: 'Manual',
              station: staffAccount?.displayName || 'Card Marker',
            });
          }
        }

        if (newPayments.length === 0) return;

        const mergedPayments = (await saveStaffWorkspaceSliceCloud(
          staffOwnerUid,
          'payments',
          nextPaymentsList,
        )) as Payment[];
        let nextAttendance = attendance;
        if (newAttendance.length > 0) {
          nextAttendance = (await saveStaffWorkspaceSliceCloud(
            staffOwnerUid,
            'attendance',
            [...newAttendance, ...attendance],
          )) as AttendanceRecord[];
        }
        const totalCollected = newPayments.reduce((sum, p) => sum + p.amount, 0);
        const lastPay = newPayments[newPayments.length - 1];
        void appendStaffSecurityLogCloud(staffOwnerUid, {
          institutionKey: staffAccount?.institutionKey || '',
          accountId: staffAccount?.id,
          username: staffAccount?.username || 'marker',
          role: staffAccount?.role || 'card_marker',
          event: 'PAYMENT_COLLECTED',
          detail: `Collected ${formatLkr(totalCollected)} (${newPayments.length} classes) from ${student.name}`,
        });
        setStaffWorkspace({ ...staffWorkspace, payments: mergedPayments, attendance: nextAttendance });
        setReceiptToPrint(lastPay);
        setLastPaidConfirm({
          payment: { ...lastPay, amount: totalCollected },
          studentName: student.name,
          classTitle: `${newPayments.length} ${tr('classes paid')}`,
        });
        playScanSound('payment', muted);
        setFeedback({
          tone: 'success',
          title: `${tr('PAID ALL')} ${formatLkr(totalCollected)}`,
          subtitle: `${student.name} · ${newPayments.length} ${tr('classes')}`,
        });
        pushToast(`Collected ${formatLkr(totalCollected)} for ${newPayments.length} classes.`, 'success');
      } catch (err) {
        notifyResult('error', err instanceof Error ? err.message : tr('Payment failed'), student.name);
      } finally {
        submittingRef.current.delete(batchKey);
        setBusyKey(null);
      }
    },
    [
      alsoMarkAttendance,
      attendance,
      muted,
      notifyResult,
      payMethod,
      payments,
      pushToast,
      setStaffWorkspace,
      staffAccount,
      staffOwnerUid,
      staffSessionToken,
      staffWorkspace,
      tr,
    ],
  );

  const handleLookupCode = useCallback(
    async (raw: string, fromSubmit = false) => {
      const clean = raw.trim();
      if (!clean) return;
      const student = findStudent(clean);
      if (!student) {
        if (fromSubmit) {
          if (section === 'attendance') {
            setSelectedStudentId(null);
            setShowOtherClasses(false);
            resetAutoClearTimer();
          }
          notifyResult('error', tr('Student not found'), clean);
        }
        return;
      }

      setSelectedStudentId(student.id);
      setShowOtherClasses(section === 'payment' && (student.enrolledClassIds?.length ?? 0) === 0);
      if (section === 'attendance') {
        resetAutoClearTimer();
      } else {
        window.setTimeout(() => {
          studentCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 90);
      }

      if (fromSubmit) {
        setManualInput('');
        if (section === 'attendance') {
          if (classFilterId !== 'all') {
            const lockedClass = classes.find((c) => c.id === classFilterId);
            if (lockedClass) {
              await handleMarkAttendance(student, lockedClass);
              focusScannerInput();
              return;
            }
          }
          const enrolledCount = classes.filter((c) => student.enrolledClassIds?.includes(c.id)).length;
          notifyResult(
            enrolledCount > 0 ? 'success' : 'error',
            `${student.name} (${student.id})`,
            enrolledCount > 0
              ? `${enrolledCount} ${tr(enrolledCount === 1 ? 'enrolled class loaded' : 'enrolled classes loaded')}`
              : tr('This student is not enrolled in any class.'),
          );
          resetAutoClearTimer();
        } else {
          const enrolledClassesForStudent = classes.filter((c) => student.enrolledClassIds?.includes(c.id));
          const isFreeStudent = Boolean(student.freeCard || student.scholarshipDiscountPercent >= 100);
          const unpaidCount = isFreeStudent
            ? 0
            : enrolledClassesForStudent.filter((c) => !getCurrentMonthPayment(student.id, c.id)).length;
          notifyResult(
            isFreeStudent || unpaidCount === 0 ? 'success' : 'warning',
            `${student.name} (${student.id})${isFreeStudent ? ` · ${tr('Free Card')}` : ''}`,
            isFreeStudent
              ? tr('Free Card — no need to pay.')
              : unpaidCount === 0
              ? `${tr('All classes PAID for')} ${currentMonth}.`
              : `${unpaidCount} ${tr(unpaidCount === 1 ? 'class NOT PAID for' : 'classes NOT PAID for')} ${currentMonth}.`,
          );
        }
        focusScannerInput();
      }
    },
    [classFilterId, classes, currentMonth, findStudent, focusScannerInput, getCurrentMonthPayment, handleMarkAttendance, notifyResult, resetAutoClearTimer, section, tr],
  );

  const handleManualChange = (value: string) => {
    setManualInput(value);
    const trimmed = value.trim();
    if (!trimmed) return;
    const match = findStudent(trimmed);
    if (match) {
      setSelectedStudentId(match.id);
      if (section === 'attendance') {
        resetAutoClearTimer();
      }
      if (section === 'payment' && (match.enrolledClassIds?.length ?? 0) === 0) {
        setShowOtherClasses(true);
      }
    }
  };

  const toggleCamera = async () => {
    unlockScanAudio();
    if (cameraActive) {
      stopCamera();
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(tr('Camera unavailable in this browser. Use the Student ID input or search list below.'));
      return;
    }
    try {
      setCameraError('');
      setCameraReady(false);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);

      const BarcodeDetectorCtor = (window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => {
          detect: (src: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
        };
      }).BarcodeDetector;

      if (BarcodeDetectorCtor) {
        const detector = new BarcodeDetectorCtor({ formats: ['qr_code', 'code_128', 'code_39', 'ean_13'] });
        scanIntervalRef.current = window.setInterval(async () => {
          if (isDetectingRef.current || !videoRef.current || videoRef.current.readyState < 2) return;
          isDetectingRef.current = true;
          try {
            const codes = await detector.detect(videoRef.current);
            const val = codes[0]?.rawValue?.trim();
            if (val) {
              const now = Date.now();
              if (lastDecodedRef.current.code !== val || now - lastDecodedRef.current.ts > 2500) {
                lastDecodedRef.current = { code: val, ts: now };
                void handleLookupCode(val, true);
              }
            }
          } catch {
            // ignore transient frame errors
          } finally {
            isDetectingRef.current = false;
          }
        }, 280);
      }
    } catch {
      stopCamera();
      setCameraError(tr('Camera permission denied or unavailable. Allow camera access and tap Turn Camera On.'));
    }
  };

  const handleUndo = async (type: 'attendance' | 'payment', id: string) => {
    if (!staffSessionToken || !staffOwnerUid || !staffWorkspace) return;
    try {
      if (type === 'attendance') {
        const nextAttendance = attendance.filter((a) => a.id !== id);
        const mergedAttendance = (await saveStaffWorkspaceSliceCloud(staffOwnerUid, 'attendance', nextAttendance, {
          removeIds: [id],
        })) as AttendanceRecord[];
        setStaffWorkspace({ ...staffWorkspace, attendance: mergedAttendance });
        pushToast('Attendance scan undone.', 'info');
      } else {
        const nextPayments = payments.filter((p) => p.id !== id);
        const mergedPayments = (await saveStaffWorkspaceSliceCloud(staffOwnerUid, 'payments', nextPayments, {
          removeIds: [id],
        })) as Payment[];
        setStaffWorkspace({ ...staffWorkspace, payments: mergedPayments });
        pushToast('Payment receipt undone.', 'info');
      }
    } catch {
      pushToast('Could not undo item in Firebase.', 'error');
    }
  };

  const todayAttendanceList = useMemo(
    () =>
      attendance.filter((a) => a.date === today && (classFilterId === 'all' || a.classId === classFilterId)),
    [attendance, today, classFilterId],
  );

  const todayMyPayments = useMemo(
    () =>
      payments.filter(
        (p) =>
          p.date === today &&
          p.status === 'completed' &&
          (classFilterId === 'all' || p.classId === classFilterId) &&
          (!staffAccount?.displayName || p.cashierName === staffAccount.displayName),
      ),
    [payments, today, classFilterId, staffAccount],
  );

  const filteredLogsAttendance = useMemo(() => {
    const q = logsSearch.trim();
    if (!q) return todayAttendanceList;
    return todayAttendanceList.filter((a) => {
      const st = studentById.get(a.studentId);
      return st ? matchesStudentSearch(st, q) : a.studentId.toLowerCase().includes(q.toLowerCase());
    });
  }, [todayAttendanceList, logsSearch, studentById]);

  const filteredLogsPayments = useMemo(() => {
    const q = logsSearch.trim();
    if (!q) return todayMyPayments;
    return todayMyPayments.filter((p) => {
      const st = studentById.get(p.studentId);
      return (
        p.receiptNo.toLowerCase().includes(q.toLowerCase()) ||
        (st ? matchesStudentSearch(st, q) : p.studentId.toLowerCase().includes(q.toLowerCase()))
      );
    });
  }, [todayMyPayments, logsSearch, studentById]);

  const handoverSummary = useMemo(() => {
    const allTodayMine = payments.filter(
      (p) =>
        p.date === today &&
        p.status === 'completed' &&
        (!staffAccount?.displayName || p.cashierName === staffAccount.displayName),
    );
    const cashPayments = allTodayMine.filter((p) => p.method === 'Cash');
    const totalCash = cashPayments.reduce((s, p) => s + p.amount, 0);
    const totalAll = allTodayMine.reduce((s, p) => s + p.amount, 0);
    const byClassMap = new Map<string, { classId: string; classTitle: string; count: number; subtotal: number }>();
    for (const p of allTodayMine) {
      const cid = p.classId || 'general';
      const title = classById.get(cid)?.title || 'General Class';
      const cur = byClassMap.get(cid) || { classId: cid, classTitle: title, count: 0, subtotal: 0 };
      cur.count += 1;
      cur.subtotal += p.amount;
      byClassMap.set(cid, cur);
    }
    return {
      totalCash,
      totalAll,
      receiptCount: allTodayMine.length,
      classBreakdown: Array.from(byClassMap.values()),
    };
  }, [payments, today, staffAccount, classById]);

  const submitHandover = async () => {
    if (!staffSessionToken || !staffOwnerUid || !staffWorkspace) return;
    try {
      const handover: CashHandover = {
        id: `ho-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        markerAccountId: staffAccount?.id || '',
        markerName: staffAccount?.displayName || 'Card Marker',
        date: today,
        openedAt: shiftOpenedAt,
        closedAt: getSriLankaTime(),
        totalCash: handoverSummary.totalCash,
        receiptCount: handoverSummary.receiptCount,
        classBreakdown: handoverSummary.classBreakdown,
        notes: handoverNotes.trim(),
      };
      const existingHandovers = Array.isArray(staffWorkspace.cashHandovers) ? staffWorkspace.cashHandovers : [];
      const nextHandovers = [handover, ...existingHandovers];
      const mergedHandovers = (await saveStaffWorkspaceSliceCloud(
        staffOwnerUid,
        'cashHandovers',
        nextHandovers,
      )) as CashHandover[];
      setStaffWorkspace({ ...staffWorkspace, cashHandovers: mergedHandovers });
      setHandoverNotes('');
      setHandoverOpen(false);
      pushToast('Daily cash handover saved to Firebase!', 'success');
    } catch {
      pushToast('Could not save cash handover to Firebase.', 'error');
    }
  };

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return [];
    return students.filter((s) => matchesStudentSearch(s, q)).slice(0, 16);
  }, [students, searchQuery]);

  const teacherById = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of teachers) map.set(t.id, t.name);
    return map;
  }, [teachers]);

  const enrolledClasses = useMemo(() => {
    if (!selectedStudent) return [];
    const ids = new Set(selectedStudent.enrolledClassIds || []);
    return classes.filter((c) => ids.has(c.id));
  }, [classes, selectedStudent]);

  const otherClasses = useMemo(() => {
    if (!selectedStudent) return [];
    const ids = new Set(selectedStudent.enrolledClassIds || []);
    return classes.filter((c) => !ids.has(c.id));
  }, [classes, selectedStudent]);

  const selectedStudentPayments = useMemo(() => {
    if (!selectedStudent) return [];
    const norm = selectedStudent.id.trim().toUpperCase();
    return payments
      .filter((p) => p.studentId.trim().toUpperCase() === norm && p.status === 'completed')
      .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
  }, [payments, selectedStudent]);

  const lastPaymentByClass = useMemo(() => {
    const map = new Map<string, Payment>();
    for (const p of selectedStudentPayments) {
      if (p.classId && !map.has(p.classId)) map.set(p.classId, p);
    }
    return map;
  }, [selectedStudentPayments]);

  const enrolledFeeSummary = useMemo(() => {
    if (!selectedStudent) {
      return { isFree: false, paidCount: 0, unpaidClasses: [] as ClassItem[], unpaidPayable: [] as ClassItem[], totalDue: 0 };
    }
    const discountPct = Math.min(100, Math.max(0, selectedStudent.scholarshipDiscountPercent || 0));
    const isFree = Boolean(selectedStudent.freeCard || discountPct >= 100);
    if (isFree) {
      return { isFree: true, paidCount: enrolledClasses.length, unpaidClasses: [], unpaidPayable: [], totalDue: 0 };
    }
    let paidCount = 0;
    const unpaidClasses: ClassItem[] = [];
    const unpaidPayable: ClassItem[] = [];
    let totalDue = 0;
    for (const cls of enrolledClasses) {
      if (getCurrentMonthPayment(selectedStudent.id, cls.id)) {
        paidCount += 1;
      } else {
        unpaidClasses.push(cls);
        if (cls.monthlyFee > 0) {
          unpaidPayable.push(cls);
          totalDue += Math.max(0, Math.round(cls.monthlyFee * (1 - discountPct / 100)));
        }
      }
    }
    return { isFree: false, paidCount, unpaidClasses, unpaidPayable, totalDue };
  }, [enrolledClasses, getCurrentMonthPayment, selectedStudent]);

  if (!staffSessionToken || !staffAccount) {
    return (
      <div className="min-h-screen theme-canvas flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-md w-full text-center space-y-4">
          <BrandLogo />
          <h1 className="text-lg font-bold" style={{ color: 'var(--theme-primary)' }}>
            {tr('Card Marker Session Ended')}
          </h1>
          <p className="text-xs text-[#64748B]">
            {tr('Please sign in again using your staff username and PIN.')}
          </p>
          <button
            type="button"
            onClick={() => setArea('auth')}
            className="theme-accent-btn w-full py-2.5 text-sm font-semibold rounded-lg"
          >
            {tr('Sign In')}
          </button>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: MarkerSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'attendance', label: 'QR Attendance', icon: QrCode },
    { id: 'payment', label: 'QR Payment', icon: Wallet },
    { id: 'logs', label: "Today's Logs", icon: ClipboardCheck },
    { id: 'handover', label: 'Cash Handover', icon: Banknote },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const renderAttendanceClassRow = (cls: ClassItem, student: Student, enrolled: boolean) => {
    const attRec = getTodayAttendanceRecord(student.id, cls.id);
    const isAttBusy = busyKey === `att:${cls.id}`;
    const disc = Math.min(100, Math.max(0, student.scholarshipDiscountPercent || 0));
    const isFree = Boolean(student.freeCard || disc >= 100);
    const isPaid = Boolean(getCurrentMonthPayment(student.id, cls.id));
    const classPass = findActiveGatePass(student, cls.id, today);
    const needsPay = !isFree && !isPaid && !classPass && !attRec;

    return (
      <div
        key={cls.id}
        className={`rounded-2xl border-2 p-4 flex flex-wrap items-center justify-between gap-3 transition-colors ${
          needsPay
            ? 'border-red-500 bg-red-50'
            : attRec
            ? 'border-emerald-400 bg-emerald-50/70'
            : classFilterId === cls.id
            ? 'border-[var(--theme-accent)] bg-[var(--theme-accent-soft)]/50'
            : 'border-slate-200 bg-[#F8FAFC]/70'
        }`}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {needsPay && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-black uppercase bg-red-600 text-white">
                <XCircle className="w-3.5 h-3.5" /> {tr('NOT PAID')}
              </span>
            )}
            <p className="text-sm font-extrabold truncate text-[#0F172A]">
              {cls.title}
            </p>
            {!enrolled && (
              <span className="text-[10px] font-semibold text-[#64748B] bg-slate-200/70 px-1.5 py-0.5 rounded">
                {tr('Not enrolled')}
              </span>
            )}
          </div>
          <p className={`text-xs mt-0.5 ${needsPay ? 'text-red-800 font-semibold' : 'text-[#64748B]'}`}>
            {tr(cls.subject)} · {tr(cls.dayOfWeek)} · <span className="font-mono-num">{cls.startTime}–{cls.endTime}</span>
          </p>
        </div>

        <div className="shrink-0 flex flex-wrap items-center gap-2">
          {(() => {
            if (attRec) {
              return (
                <button
                  type="button"
                  onClick={() => void handleUndo('attendance', attRec.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-200 bg-emerald-50 text-[#15803D] hover:bg-emerald-100 whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {tr('Present')} ({attRec.time})
                  <RotateCcw className="w-3 h-3 ml-0.5 opacity-70" />
                </button>
              );
            }
            if (needsPay) {
              return (
                <button
                  type="button"
                  onClick={() => {
                    unlockScanAudio();
                    speakNotPaid(muted);
                    setFeedback({
                      tone: 'error',
                      title: tr('NOT PAID — DO NOT ENTER'),
                      subtitle: `${student.name} · ${cls.title} (${tr('Attendance NOT marked')})`,
                    });
                    setSection('payment');
                    setClassFilterId(cls.id);
                    setSelectedStudentId(student.id);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-black rounded-xl bg-red-600 hover:bg-red-700 text-white whitespace-nowrap min-h-[46px] shadow-sm"
                >
                  <Wallet className="w-4 h-4" />
                  {tr('NOT PAID — PAY FEE')}
                </button>
              );
            }
            return (
              <button
                type="button"
                disabled={Boolean(busyKey)}
                onClick={() => {
                  unlockScanAudio();
                  void handleMarkAttendance(student, cls);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg text-white hover:opacity-90 disabled:opacity-60 whitespace-nowrap min-h-[40px]"
                style={{ backgroundColor: 'var(--theme-primary)' }}
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                {isAttBusy ? tr('Marking...') : classPass ? `${tr('Mark Present')} (${tr('Pass')})` : tr('Mark Present')}
              </button>
            );
          })()}
        </div>
      </div>
    );
  };

  const renderPaymentClassRow = (cls: ClassItem, student: Student, enrolled: boolean) => {
    const payRec = getCurrentMonthPayment(student.id, cls.id);
    const lastPay = lastPaymentByClass.get(cls.id);
    const teacherName = cls.teacherId ? teacherById.get(cls.teacherId) : '';
    const isPayBusy = busyKey === `pay:${cls.id}`;
    const isCustomFee = cls.monthlyFee <= 0;
    const discountPct = Math.min(100, Math.max(0, student.scholarshipDiscountPercent || 0));
    const isFree = Boolean(student.freeCard || discountPct >= 100);
    const netMonthly = cls.monthlyFee > 0 ? Math.max(0, Math.round(cls.monthlyFee * (1 - discountPct / 100))) : 0;
    const classPass = findActiveGatePass(student, cls.id, today);

    const cardTone = isFree
      ? 'border-indigo-200 bg-indigo-50/60'
      : payRec
      ? 'border-emerald-400 bg-emerald-50/90'
      : classPass
      ? 'border-amber-400 bg-amber-50/70'
      : 'border-rose-300 bg-rose-50/70';

    return (
      <div
        key={cls.id}
        className={`rounded-2xl border-2 p-4 flex flex-col gap-3 transition-colors ${cardTone}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              {payRec ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase bg-emerald-600 text-white">
                  <CheckCircle2 className="w-3.5 h-3.5" /> {tr('PAID')}
                </span>
              ) : isFree ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase bg-indigo-600 text-white">
                  {tr('FREE CARD')}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase bg-rose-600 text-white">
                  <AlertTriangle className="w-3.5 h-3.5" /> {tr('NOT PAID')}
                </span>
              )}
              {classPass && (
                <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-amber-900 bg-amber-200/90 px-2 py-0.5 rounded-full">
                  <Ticket className="w-3 h-3" /> {classPass.label}
                </span>
              )}
              {!enrolled && (
                <span className="text-[11px] font-semibold text-slate-700 bg-slate-200 px-2 py-0.5 rounded-full">
                  {tr('Other Class')}
                </span>
              )}
            </div>
            <p className="text-base font-extrabold text-[#0F172A] leading-snug">{cls.title}</p>
            <p className="text-xs font-medium text-[#475569]">
              {tr(cls.dayOfWeek)}
              {cls.startTime ? ` · ${cls.startTime}` : ''}
              {teacherName ? ` · ${teacherName}` : ''}
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className={`text-lg sm:text-xl font-black font-mono-num leading-none ${payRec ? 'text-emerald-800' : isFree ? 'text-indigo-800' : 'text-rose-900'}`}>
              {isFree ? tr('FREE') : isCustomFee ? tr('Custom') : formatLkr(payRec ? payRec.amount : netMonthly)}
            </p>
            <p className="text-[11px] font-mono-num text-[#64748B] mt-1">{currentMonth}</p>
          </div>
        </div>

        {payRec ? (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-200/80">
            <p className="text-xs font-semibold text-emerald-900 font-mono-num">
              {tr('Paid on')} {payRec.date} · {payRec.receiptNo}
            </p>
            <button
              type="button"
              onClick={() => {
                setReceiptToPrint(payRec);
                window.setTimeout(() => window.print(), 180);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl border-2 border-emerald-600 bg-white text-emerald-800 hover:bg-emerald-100 min-h-[42px]"
            >
              <Printer className="w-4 h-4" />
              {tr('Receipt')}
            </button>
          </div>
        ) : isFree ? (
          <p className="text-xs font-semibold text-indigo-800 pt-2 border-t border-indigo-200/80">
            {tr('Student has a free card — do not collect fee.')}
          </p>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-rose-200/80">
            <p className="text-xs font-medium text-[#475569]">
              {lastPay
                ? `${tr('Last paid')}: ${lastPay.month} (${formatLkr(lastPay.amount)})`
                : tr('No past payments for this class')}
              {discountPct > 0 && discountPct < 100 && !isCustomFee ? ` · -${discountPct}%` : ''}
            </p>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
              {isCustomFee && (
                <input
                  type="number"
                  min={1}
                  inputMode="numeric"
                  value={customAmounts[cls.id] ?? ''}
                  onChange={(e) => setCustomAmounts((prev) => ({ ...prev, [cls.id]: e.target.value }))}
                  placeholder={tr('Enter Rs.')}
                  className="w-full sm:w-28 px-3 py-2 text-sm font-bold font-mono-num border-2 border-slate-300 rounded-xl bg-white min-h-[48px]"
                />
              )}
              <button
                type="button"
                disabled={Boolean(busyKey)}
                onClick={() => {
                  unlockScanAudio();
                  void handleCollectFee(student, cls);
                }}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 text-base font-black rounded-xl disabled:opacity-60 whitespace-nowrap min-h-[52px] bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm"
              >
                <Wallet className="w-5 h-5" />
                {isPayBusy
                  ? tr('Saving...')
                  : isCustomFee
                  ? tr('PAY NOW')
                  : `${tr('PAY')} ${formatLkr(netMonthly)}`}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const switchMarkerSection = (target: MarkerSection) => {
    if (target !== section) {
      stopCamera();
      setSelectedStudentId(null);
      setFeedback(null);
      setAutoClearDeadline(null);
      setSecondsLeft(0);
      setShowOtherClasses(false);
    }
    setSection(target);
  };

  return (
    <div className="min-h-screen flex theme-canvas">
      {/* Printable thermal receipt */}
      {receiptToPrint && (() => {
        const instCode = staffInstitution?.institutionCode || staffWorkspace?.settings?.institutionCode;
        const receiptStudent = students.find((s) => s.id === receiptToPrint.studentId);
        const markerReceiptFormat: '58mm' | '80mm' | 'A4' = staffWorkspace?.settings?.defaultReceiptFormat || '80mm';
        const markerSizeClass =
          markerReceiptFormat === '58mm'
            ? 'receipt-58mm'
            : markerReceiptFormat === '80mm'
            ? 'receipt-80mm'
            : 'receipt-a4';
        return (
          <div className={`hidden print:block p-4 mx-auto text-[#111] ${markerSizeClass}`}>
            <div className="text-center border-b border-dashed border-black pb-2">
              <p className="font-bold text-sm">{instituteName}</p>
              {instCode && <p className="text-[10px] font-mono">{tr('Institute ID')}: {instCode}</p>}
              {staffWorkspace?.settings?.phone && <p className="text-[10px]">{staffWorkspace.settings.phone}</p>}
              <p className="text-[10px] font-semibold mt-0.5">{tr('PAYMENT RECEIPT')}</p>
            </div>
            <div className="py-2 space-y-1 text-[11px] border-b border-dashed border-black">
              <div className="flex justify-between"><span>{tr('Receipt')}:</span><strong>{receiptToPrint.receiptNo}</strong></div>
              <div className="flex justify-between"><span>{tr('Date')}:</span><span>{receiptToPrint.date} {receiptToPrint.time}</span></div>
              <div className="flex justify-between"><span>{tr('Student')}:</span><span>{receiptStudent?.name || receiptToPrint.studentId}</span></div>
              <div className="flex justify-between"><span>{tr('Student ID')}:</span><span className="font-mono">{receiptToPrint.studentId}</span></div>
              <div className="flex justify-between"><span>{tr('Class')}:</span><span>{classes.find((c) => c.id === receiptToPrint.classId)?.title || ''}</span></div>
              <div className="flex justify-between"><span>{tr('Month')}:</span><span>{receiptToPrint.month}</span></div>
              <div className="flex justify-between"><span>{tr('Method')}:</span><span>{tr(receiptToPrint.method)}</span></div>
            </div>
            <div className="py-2 flex justify-between font-bold text-sm border-b border-dashed border-black">
              <span>{tr('TOTAL PAID')}:</span>
              <span>{formatLkr(receiptToPrint.amount)}</span>
            </div>
            <p className="text-[10px] text-center pt-1.5">{tr('Officer')}: {staffAccount.displayName}</p>
            <div className="pt-2 mt-1 border-t border-dashed border-black">
              <MyClassReceiptLogo compact={markerReceiptFormat === '58mm'} monochrome />
            </div>
          </div>
        );
      })()}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col no-print">
        <header className="sticky top-0 z-30 h-[52px] sm:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <BrandLogo size="sm" />
            <span className="hidden sm:block h-5 w-px bg-slate-200 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#0F172A] truncate">{instituteName}</p>
              <p className="text-[11px] text-[#64748B] truncate hidden sm:block">
                {tr('Card Marker')} · {staffAccount.displayName} · <span className="font-mono-num">MC-{activeBranchCode}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <SriLankaClock className="hidden md:inline-flex" />
            <button
              type="button"
              onClick={() => void refreshStaffSession()}
              title={tr('Sync latest data')}
              className="p-2 min-h-[34px] min-w-[34px] sm:min-h-[36px] sm:min-w-[36px] rounded-xl border border-slate-200 bg-white text-[#475569] hover:bg-slate-50 flex items-center justify-center"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 pt-3 sm:pt-6 pb-bottom-nav space-y-4 sm:space-y-6">
          {(section === 'attendance' || section === 'payment') && (() => {
            const isAtt = section === 'attendance';
            return (
              <>
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 sm:gap-4">
                  <div>
                    <h1 className="text-xl sm:text-2xl font-bold tracking-tight" style={{ color: 'var(--theme-primary)' }}>
                      {isAtt ? tr('QR Attendance') : tr('QR Payment Counter')}
                    </h1>
                    <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">
                      {isAtt
                        ? tr('Scan QR or enter a student ID to mark attendance. Details clear automatically after 10 seconds.')
                        : tr('Scan QR or enter a student ID to collect monthly class fees and issue receipts.')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <select
                      aria-label={tr('Optional class filter')}
                      value={classFilterId}
                      onChange={(e) => setClassFilterId(e.target.value)}
                      className="w-full sm:w-auto px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white sm:max-w-[260px]"
                    >
                      <option value="all">{tr('All Classes (Auto-detect by ID)')}</option>
                      {classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {isAtt
                            ? `${c.title} (${enrolledCountByClass.get(c.id) ?? 0})`
                            : `${c.title} (${enrolledCountByClass.get(c.id) ?? 0}) — ${c.monthlyFee > 0 ? formatLkr(c.monthlyFee) : tr('Custom Fee')}`}
                        </option>
                      ))}
                    </select>
                    {isAtt && classFilterId !== 'all' && (
                      <span className="text-xs font-mono-num text-[#475569] px-2.5 py-2 bg-white border border-slate-200 rounded-lg">
                        <strong style={{ color: 'var(--theme-primary)' }}>{todayAttendanceList.length}</strong> / {enrolledCountByClass.get(classFilterId) ?? 0}
                      </span>
                    )}
                    {!isAtt && (
                      <button
                        type="button"
                        onClick={() => setHandoverOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                        style={{ color: 'var(--theme-primary)' }}
                      >
                        <Banknote className="w-3.5 h-3.5 text-[#15803D]" />
                        <span className="font-mono-num">{formatLkr(handoverSummary.totalCash)}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Bold Payment Received Confirmation Card */}
                {!isAtt && lastPaidConfirm && (
                  <div className="rounded-2xl border-2 border-emerald-500 bg-emerald-50 p-4 sm:p-5 space-y-3 shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                          <CheckCircle2 className="w-7 h-7" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[11px] font-black uppercase tracking-wider text-emerald-800">
                            {tr('Payment Received')}
                          </p>
                          <p className="text-2xl sm:text-3xl font-black font-mono-num text-emerald-950 leading-tight">
                            {formatLkr(lastPaidConfirm.payment.amount)}
                          </p>
                          <p className="text-xs font-semibold text-emerald-900 truncate">
                            {lastPaidConfirm.studentName} · {lastPaidConfirm.classTitle} · {lastPaidConfirm.payment.receiptNo}
                          </p>
                          {selectedStudent && (
                            <p className="text-xs font-extrabold mt-0.5 text-emerald-800">
                              {enrolledFeeSummary.unpaidClasses.length === 0
                                ? tr('All classes are now PAID!')
                                : `${enrolledFeeSummary.unpaidClasses.length} ${tr(enrolledFeeSummary.unpaidClasses.length === 1 ? 'more class left to pay' : 'more classes left to pay')}`}
                            </p>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setLastPaidConfirm(null)}
                        aria-label={tr('Dismiss')}
                        className="p-1.5 rounded-lg text-emerald-800 hover:bg-emerald-100 shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setReceiptToPrint(lastPaidConfirm.payment);
                          window.setTimeout(() => window.print(), 180);
                        }}
                        className="min-h-[48px] px-4 py-2.5 rounded-xl bg-white border-2 border-emerald-600 text-emerald-800 hover:bg-emerald-100 font-bold text-sm inline-flex items-center justify-center gap-2"
                      >
                        <Printer className="w-4 h-4" />
                        {tr('Print Receipt')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLastPaidConfirm(null);
                          setSelectedStudentId(null);
                          setManualInput('');
                          setFeedback(null);
                          focusScannerInput();
                        }}
                        className="min-h-[48px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm inline-flex items-center justify-center gap-2"
                      >
                        <QrCode className="w-4 h-4" />
                        {tr('Scan Next Student')}
                      </button>
                    </div>
                  </div>
                )}

                {/* Feedback Banner */}
                {feedback && (!lastPaidConfirm || isAtt) && (
                  <div
                    className={`rounded-2xl border-2 px-4 py-3.5 flex items-center justify-between gap-3 shadow-sm ${
                      feedback.tone === 'success'
                        ? 'bg-emerald-50 border-emerald-400 text-[#14532D]'
                        : feedback.tone === 'warning'
                        ? 'bg-amber-50 border-amber-400 text-[#78350F]'
                        : 'bg-red-600 border-red-800 text-white'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {feedback.tone === 'success' ? (
                        <CheckCircle2 className="w-6 h-6 shrink-0 text-[#15803D]" />
                      ) : feedback.tone === 'warning' ? (
                        <AlertTriangle className="w-6 h-6 shrink-0 text-[#B45309]" />
                      ) : (
                        <XCircle className="w-8 h-8 shrink-0 text-white" />
                      )}
                      <div className="min-w-0">
                        <p className={`${feedback.tone === 'error' ? 'text-base sm:text-lg font-black uppercase tracking-wide' : 'text-xs font-bold'} truncate`}>
                          {feedback.title}
                        </p>
                        {feedback.subtitle && (
                          <p className={`${feedback.tone === 'error' ? 'text-xs font-semibold text-red-100' : 'text-[11px] opacity-85'} truncate`}>
                            {feedback.subtitle}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {isAtt && secondsLeft > 0 && (
                        <span className="text-[11px] font-mono-num opacity-80">
                          {tr('Clears in')} {secondsLeft}s
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => (isAtt ? clearActiveAttendance() : setFeedback(null))}
                        aria-label={tr('Dismiss')}
                        className="p-1 rounded hover:bg-black/5 shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* LEFT: Scanner / ID Lookup + Student's Classes */}
                  <div className="lg:col-span-7 space-y-5">
                    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleLookupCode(manualInput, true);
                        }}
                        className="flex flex-col sm:flex-row gap-2"
                      >
                        <div className="flex-1 flex items-stretch border border-slate-300 rounded-lg overflow-hidden bg-white focus-within:border-[var(--theme-accent)]">
                          <span className="px-3 flex items-center bg-slate-100 border-r border-slate-200 text-xs font-bold font-mono-num text-[#475569] shrink-0 select-none">
                            MC-{activeBranchCode}-
                          </span>
                          <input
                            ref={scanInputRef}
                            type="text"
                            autoComplete="off"
                            autoCapitalize="characters"
                            enterKeyHint="go"
                            value={manualInput}
                            onChange={(e) => handleManualChange(e.target.value)}
                            placeholder={tr('Enter 4-digit ID (e.g. 0001) or scan QR...')}
                            className="flex-1 min-w-0 px-3 py-2.5 text-sm font-mono-num focus:outline-none"
                          />
                        </div>
                        <button
                          type="submit"
                          className="theme-accent-btn px-4 py-2.5 text-xs font-semibold rounded-lg whitespace-nowrap"
                        >
                          {isAtt
                            ? classFilterId !== 'all'
                              ? tr('Mark Present')
                              : tr('Find Student')
                            : tr('Load Fees')}
                        </button>
                      </form>

                      {/* Payment controls (QR Payment section only) */}
                      {!isAtt && (
                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[#64748B] font-medium mr-1">{tr('Method')}:</span>
                            {(['Cash', 'Card', 'Bank Transfer'] as const).map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => setPayMethod(m)}
                                className={`px-2.5 py-1 rounded-md border font-semibold transition-colors ${
                                  payMethod === m
                                    ? 'bg-[var(--theme-primary)] text-white border-[var(--theme-primary)]'
                                    : 'bg-white text-[#475569] border-slate-200 hover:bg-slate-50'
                                }`}
                              >
                                {tr(m)}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Prominent Turn Camera On / Off button (always visible) */}
                      <div className="pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => void toggleCamera()}
                          className={`w-full min-h-[48px] px-4 py-2.5 rounded-xl font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors shadow-xs ${
                            cameraActive
                              ? 'bg-rose-600 hover:bg-rose-700 text-white'
                              : 'bg-[#10233F] hover:opacity-95 text-white'
                          }`}
                        >
                          {cameraActive ? (
                            <>
                              <CameraOff className="w-5 h-5" />
                              {tr('Turn Camera Off')}
                            </>
                          ) : (
                            <>
                              <Camera className="w-5 h-5" />
                              {tr('Turn Camera On (QR Scanner)')}
                            </>
                          )}
                        </button>
                      </div>

                      {cameraActive && (
                        <div className="rounded-2xl overflow-hidden bg-black aspect-[3/4] sm:aspect-video min-h-[300px] sm:min-h-[340px] relative border-2 border-slate-900">
                          <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
                          {!cameraReady && (
                            <div className="absolute inset-0 bg-black/80 text-white flex flex-col items-center justify-center gap-2 text-xs font-semibold">
                              <Camera className="w-8 h-8 opacity-80 animate-pulse" />
                              <span>{tr('Starting camera...')}</span>
                            </div>
                          )}
                          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                            <div className="w-52 h-52 sm:w-56 sm:h-56 relative">
                              <span className="absolute top-0 left-0 w-7 h-7 border-t-4 border-l-4 border-emerald-400 rounded-tl-xl" />
                              <span className="absolute top-0 right-0 w-7 h-7 border-t-4 border-r-4 border-emerald-400 rounded-tr-xl" />
                              <span className="absolute bottom-0 left-0 w-7 h-7 border-b-4 border-l-4 border-emerald-400 rounded-bl-xl" />
                              <span className="absolute bottom-0 right-0 w-7 h-7 border-b-4 border-r-4 border-emerald-400 rounded-br-xl" />
                            </div>
                          </div>
                        </div>
                      )}
                      {cameraError && (
                        <p className="text-xs text-[#B45309] bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                          {cameraError}
                        </p>
                      )}
                    </div>

                    {/* Active Student & Classes */}
                    {selectedStudent ? (
                      <div ref={studentCardRef} className="bg-white border-2 border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
                        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                          <div className="flex items-center gap-3 min-w-0">
                            <Avatar src={selectedStudent.photoUrl} name={selectedStudent.name} size="lg" />
                            <div className="min-w-0">
                              <p className="text-lg font-extrabold truncate text-[#0F172A]">
                                {selectedStudent.name}
                              </p>
                              <p className="text-xs font-mono-num font-semibold text-[#64748B] truncate">
                                {selectedStudent.id} · {tr(selectedStudent.grade)}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {isAtt && secondsLeft > 0 && (
                              <span className="text-[11px] font-mono-num text-[#64748B]">
                                {tr('Clears in')} {secondsLeft}s
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => (isAtt ? clearActiveAttendance() : setSelectedStudentId(null))}
                              className="p-2 rounded-xl text-[#64748B] hover:bg-slate-100 shrink-0"
                              aria-label={tr('Clear student')}
                            >
                              <X className="w-5 h-5" />
                            </button>
                          </div>
                        </div>

                        {/* Big Simple Status Summary for Payment Mode */}
                        {!isAtt && (
                          enrolledFeeSummary.isFree ? (
                            <div className="rounded-2xl border-2 border-indigo-300 bg-indigo-50 p-4 text-center">
                              <p className="text-base font-black text-indigo-900">{tr('FREE CARD — NO NEED TO PAY')}</p>
                              <p className="text-xs font-medium text-indigo-700 mt-0.5">{tr('This student can join all enrolled classes without paying.')}</p>
                            </div>
                          ) : (
                            <div className="space-y-3">
                              <div className="grid grid-cols-2 gap-3">
                                <div className="rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-3 text-center">
                                  <p className="text-2xl font-black font-mono-num text-emerald-700 leading-none">{enrolledFeeSummary.paidCount}</p>
                                  <p className="text-xs font-black uppercase text-emerald-900 mt-1">{tr('PAID')}</p>
                                </div>
                                <div className={`rounded-2xl border-2 p-3 text-center ${enrolledFeeSummary.unpaidClasses.length > 0 ? 'border-rose-300 bg-rose-50' : 'border-emerald-300 bg-emerald-50'}`}>
                                  <p className={`text-2xl font-black font-mono-num leading-none ${enrolledFeeSummary.unpaidClasses.length > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                                    {enrolledFeeSummary.unpaidClasses.length}
                                  </p>
                                  <p className={`text-xs font-black uppercase mt-1 ${enrolledFeeSummary.unpaidClasses.length > 0 ? 'text-rose-900' : 'text-emerald-900'}`}>
                                    {enrolledFeeSummary.unpaidClasses.length > 0 ? tr('NOT PAID') : tr('ALL PAID')}
                                  </p>
                                </div>
                              </div>
                              {enrolledFeeSummary.unpaidPayable.length >= 2 && (
                                <button
                                  type="button"
                                  disabled={Boolean(busyKey)}
                                  onClick={() => {
                                    unlockScanAudio();
                                    void handleCollectAllFees(selectedStudent, enrolledFeeSummary.unpaidPayable);
                                  }}
                                  className="w-full min-h-[56px] px-5 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-black text-base inline-flex items-center justify-center gap-2 shadow-sm"
                                >
                                  <Wallet className="w-5 h-5" />
                                  {busyKey === 'pay:batch'
                                    ? tr('Saving...')
                                    : `${tr('PAY ALL')} (${enrolledFeeSummary.unpaidPayable.length} ${tr('classes')}) — ${formatLkr(enrolledFeeSummary.totalDue)}`}
                                </button>
                              )}
                            </div>
                          )
                        )}

                        {classes.length === 0 ? (
                          <div className="rounded-lg bg-amber-50 border border-amber-200 p-4 text-xs text-[#78350F] flex flex-wrap items-center justify-between gap-2">
                            <span>{tr('No classes are synced yet. Create classes in the Owner or Manager dashboard, then click Sync.')}</span>
                            <button
                              type="button"
                              onClick={() => void refreshStaffSession()}
                              className="inline-flex items-center gap-1 font-semibold underline"
                            >
                              <RefreshCw className="w-3.5 h-3.5" /> {tr('Sync Data')}
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-4">
                            <div className="space-y-3">
                              <div className="flex items-center justify-between">
                                <h2 className="text-sm font-extrabold flex items-center gap-1.5 text-[#0F172A]">
                                  <BookOpen className="w-4 h-4" style={{ color: 'var(--theme-accent)' }} />
                                  {tr('All Classes')} ({enrolledClasses.length})
                                </h2>
                                {!isAtt && <span className="text-xs font-mono-num font-bold text-[#475569] bg-slate-100 px-2.5 py-1 rounded-lg">{currentMonth}</span>}
                              </div>
                              {enrolledClasses.length === 0 ? (
                                <p className="text-sm font-semibold text-[#64748B] bg-slate-50 border border-slate-200 rounded-xl p-4 text-center">
                                  {isAtt
                                    ? tr('No classes assigned to this student yet. Enroll this student in a class before marking attendance.')
                                    : tr('No classes for this student yet. Tap below to pick a class.')}
                                </p>
                              ) : (
                                <div className="space-y-3">
                                  {enrolledClasses.map((cls) =>
                                    isAtt
                                      ? renderAttendanceClassRow(cls, selectedStudent, true)
                                      : renderPaymentClassRow(cls, selectedStudent, true),
                                  )}
                                </div>
                              )}
                            </div>

                            {!isAtt && (
                              <div className="pt-3 border-t border-slate-200 space-y-2.5">
                                <p className="text-sm font-extrabold text-[#0F172A] flex items-center gap-1.5">
                                  <History className="w-4 h-4 text-emerald-600" />
                                  {tr('Past Payments')} ({selectedStudentPayments.length})
                                </p>
                                {selectedStudentPayments.length === 0 ? (
                                  <p className="text-xs text-[#64748B] bg-slate-50 border border-slate-200 rounded-xl p-3 text-center">
                                    {tr('No payments yet for this student.')}
                                  </p>
                                ) : (
                                  <div className="space-y-2 max-h-60 overflow-y-auto thin-scroll">
                                    {selectedStudentPayments.slice(0, 12).map((p) => {
                                      const cls = p.classId ? classById.get(p.classId) : undefined;
                                      return (
                                        <div key={p.id} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 flex items-center justify-between gap-2">
                                          <div className="min-w-0">
                                            <p className="text-xs font-bold text-[#0F172A] truncate">{cls?.title || p.category}</p>
                                            <p className="text-[11px] font-mono-num text-[#64748B]">
                                              {p.month} · {p.date} · {p.receiptNo}
                                            </p>
                                          </div>
                                          <div className="flex items-center gap-2 shrink-0">
                                            <span className="text-sm font-black font-mono-num text-emerald-700">{formatLkr(p.amount)}</span>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setReceiptToPrint(p);
                                                window.setTimeout(() => window.print(), 180);
                                              }}
                                              aria-label={tr('Print receipt')}
                                              className="p-2 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                                            >
                                              <Printer className="w-3.5 h-3.5" />
                                            </button>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            )}

                            {!isAtt && otherClasses.length > 0 && (
                              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                                <button
                                  type="button"
                                  onClick={() => setShowOtherClasses((v) => !v)}
                                  className="w-full py-2.5 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-[#334155] hover:bg-slate-100"
                                >
                                  {showOtherClasses
                                    ? tr('Hide Other Classes')
                                    : `${tr('Show Other Classes')} (${otherClasses.length})`}
                                </button>
                                {showOtherClasses && (
                                  <div className="space-y-2.5">
                                    {otherClasses.map((cls) =>
                                      renderPaymentClassRow(cls, selectedStudent, false),
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="bg-white border border-slate-200 rounded-xl p-6 text-center">
                        <ScanLine className="w-9 h-9 mx-auto mb-2.5" style={{ color: 'var(--theme-accent)' }} />
                        <p className="text-sm font-semibold" style={{ color: 'var(--theme-primary)' }}>
                          {isAtt ? tr('Ready to mark attendance') : tr('Ready to collect fees')}
                        </p>
                        <p className="text-xs text-[#64748B] mt-1">
                          {isAtt
                            ? tr('Type a 4-digit student ID, scan a QR card, or pick a student below.')
                            : tr('Type a 4-digit student ID, scan a QR card, or pick a student below to collect monthly fees.')}
                        </p>
                      </div>
                    )}

                    {/* Quick Student Search — only shows matches after typing */}
                    <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
                      <div className="relative">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="search"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder={tr('Search student by name, ID, or phone...')}
                          className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:outline-none focus:border-[var(--theme-accent)] min-h-[38px]"
                        />
                      </div>
                      {searchQuery.trim() === '' ? (
                        <p className="text-[11px] text-[#64748B] py-1.5 text-center">
                          {students.length === 0
                            ? tr('No students registered yet.')
                            : tr('Type a name, ID, or phone to search.')}
                        </p>
                      ) : filteredStudents.length === 0 ? (
                        <p className="text-xs text-[#64748B] py-3 text-center">
                          {tr('No matching students found.')}
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[260px] overflow-y-auto thin-scroll">
                          {filteredStudents.map((s) => {
                            const isSelected = s.id === selectedStudentId;
                            const clsCount = (s.enrolledClassIds || []).length;
                            return (
                              <button
                                key={s.id}
                                type="button"
                                onClick={() => {
                                  setSelectedStudentId(s.id);
                                  setSearchQuery('');
                                  setShowOtherClasses(clsCount === 0);
                                  if (isAtt) resetAutoClearTimer();
                                }}
                                className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-colors ${
                                  isSelected
                                    ? 'border-[var(--theme-accent)] bg-[var(--theme-accent-soft)]'
                                    : 'border-slate-200 bg-white hover:bg-slate-50'
                                }`}
                              >
                                <Avatar src={s.photoUrl} name={s.name} size="sm" />
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs font-bold truncate text-[#0F172A]">
                                    {s.name}
                                  </p>
                                  <p className="text-[11px] font-mono-num text-[#64748B] truncate">
                                    {s.id} · {clsCount} {tr(clsCount === 1 ? 'class' : 'classes')}
                                  </p>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* RIGHT: Today's Scans (Attendance) OR Today's Payments (Payment) */}
                  <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-bold" style={{ color: 'var(--theme-primary)' }}>
                          {isAtt ? tr("Today's Scans") : tr("Today's Payments")}
                        </h2>
                        <p className="text-[11px] text-[#64748B] font-mono-num">{today}</p>
                      </div>
                      <span className="text-xs font-mono-num font-bold" style={{ color: isAtt ? 'var(--theme-primary)' : '#15803D' }}>
                        {isAtt
                          ? `${todayAttendanceList.length}`
                          : `${todayMyPayments.length} · ${formatLkr(todayMyPayments.reduce((s, p) => s + p.amount, 0))}`}
                      </span>
                    </div>

                    {isAtt ? (
                      <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto thin-scroll">
                        {todayAttendanceList.length === 0 ? (
                          <p className="text-xs text-[#64748B] py-10 text-center">
                            {tr('No scans recorded today.')}
                          </p>
                        ) : (
                          todayAttendanceList.slice(0, 40).map((a) => {
                            const st = studentById.get(a.studentId);
                            const cls = classById.get(a.classId);
                            return (
                              <div key={a.id} className="py-2.5 flex items-center gap-2.5">
                                <Avatar src={st?.photoUrl} name={st?.name || a.studentId} size="sm" />
                                <div className="min-w-0 flex-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (st) {
                                        setSelectedStudentId(st.id);
                                        resetAutoClearTimer();
                                      }
                                    }}
                                    className="text-xs font-semibold truncate block text-left hover:underline"
                                    style={{ color: 'var(--theme-primary)' }}
                                  >
                                    {st?.name || a.studentId}
                                  </button>
                                  <p className="text-[11px] text-[#64748B] truncate">
                                    {cls?.title || a.classId} · <span className="font-mono-num">{a.time}</span>
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => void handleUndo('attendance', a.id)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#DC2626] border border-red-200 rounded-md hover:bg-red-50 shrink-0"
                                >
                                  <RotateCcw className="w-3 h-3" /> {tr('Undo')}
                                </button>
                              </div>
                            );
                          })
                        )}
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto thin-scroll">
                        {todayMyPayments.length === 0 ? (
                          <p className="text-xs text-[#64748B] py-10 text-center">
                            {tr('No payments collected today.')}
                          </p>
                        ) : (
                          todayMyPayments.slice(0, 40).map((p) => {
                            const st = studentById.get(p.studentId);
                            const cls = p.classId ? classById.get(p.classId) : undefined;
                            return (
                              <div key={p.id} className="py-2.5 flex items-center gap-2.5">
                                <Avatar src={st?.photoUrl} name={st?.name || p.studentId} size="sm" />
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs font-semibold truncate" style={{ color: 'var(--theme-primary)' }}>
                                    {st?.name || p.studentId}
                                  </p>
                                  <p className="text-[11px] text-[#64748B] truncate">
                                    {cls?.title || ''} · <span className="font-mono-num">{p.receiptNo} · {formatLkr(p.amount)}</span>
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReceiptToPrint(p);
                                    window.setTimeout(() => window.print(), 180);
                                  }}
                                  className="p-1.5 text-[#475569] border border-slate-200 rounded-md hover:bg-slate-50"
                                  title={tr('Print receipt')}
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleUndo('payment', p.id)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#DC2626] border border-red-200 rounded-md hover:bg-red-50 shrink-0"
                                >
                                  <RotateCcw className="w-3 h-3" /> {tr('Undo')}
                                </button>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </>
            );
          })()}

          {section === 'logs' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--theme-primary)' }}>
                    {tr("Today's Logs")}
                  </h1>
                  <p className="text-sm text-[#64748B] mt-0.5 font-mono-num">{today}</p>
                </div>
                <div className="inline-flex p-1 bg-slate-200/70 rounded-lg text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setLogsTab('attendance');
                      setLogsPage(1);
                    }}
                    className={`px-3 py-1.5 rounded-md font-semibold ${
                      logsTab === 'attendance' ? 'bg-white text-[var(--theme-primary)] shadow-sm' : 'text-[#64748B]'
                    }`}
                  >
                    {tr('Attendance')} ({todayAttendanceList.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLogsTab('payments');
                      setLogsPage(1);
                    }}
                    className={`px-3 py-1.5 rounded-md font-semibold ${
                      logsTab === 'payments' ? 'bg-white text-[var(--theme-primary)] shadow-sm' : 'text-[#64748B]'
                    }`}
                  >
                    {tr('Payments')} ({todayMyPayments.length})
                  </button>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                <div className="relative max-w-md">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={logsSearch}
                    onChange={(e) => {
                      setLogsSearch(e.target.value);
                      setLogsPage(1);
                    }}
                    placeholder={tr('Search student name, ID, phone, or receipt no...')}
                    className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg bg-[#F8FAFC] focus:bg-white"
                  />
                </div>
              </div>

              {logsTab === 'attendance' ? (
                filteredLogsAttendance.length === 0 ? (
                  <EmptyState title={tr('No attendance records found')} description={tr('Scan or mark students from the QR Attendance section.')} />
                ) : (
                  <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-2">
                    <div className="overflow-x-auto max-h-[65vh] overflow-y-auto thin-scroll">
                      <table className="w-full text-left text-xs min-w-[620px]">
                        <thead className="sticky top-0 bg-white z-10 shadow-[0_1px_0_0_#e2e8f0]">
                          <tr className="text-[#64748B]">
                            <th className="py-2.5 pr-3 font-semibold">{tr('Time')}</th>
                            <th className="py-2.5 pr-3 font-semibold">{tr('Student')}</th>
                            <th className="py-2.5 pr-3 font-semibold">{tr('Class')}</th>
                            <th className="py-2.5 pr-3 font-semibold">{tr('Fee Status')}</th>
                            <th className="py-2.5 text-right font-semibold">{tr('Action')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredLogsAttendance
                            .slice((logsPage - 1) * logsPageSize, logsPage * logsPageSize)
                            .map((a) => {
                              const st = studentById.get(a.studentId);
                              const cls = classById.get(a.classId);
                              const isFree = Boolean(st?.freeCard || (st?.scholarshipDiscountPercent ?? 0) >= 100);
                              const paid = Boolean(getCurrentMonthPayment(a.studentId, a.classId));
                              return (
                                <tr key={a.id} className="hover:bg-slate-50">
                                  <td className="py-2.5 pr-3 font-mono-num">{a.time}</td>
                                  <td className="py-2.5 pr-3 font-semibold" style={{ color: 'var(--theme-primary)' }}>{st?.name || a.studentId}</td>
                                  <td className="py-2.5 pr-3 text-[#475569]">{cls?.title || a.classId}</td>
                                  <td className="py-2.5 pr-3">
                                    {isFree ? (
                                      <span className="font-semibold" style={{ color: 'var(--theme-accent-ink)' }}>{tr('Free Card')}</span>
                                    ) : (
                                      <StatusLabel status={paid ? 'paid' : 'unpaid'} />
                                    )}
                                  </td>
                                  <td className="py-2.5 text-right">
                                    <button
                                      type="button"
                                      onClick={() => void handleUndo('attendance', a.id)}
                                      className="text-xs font-semibold text-[#DC2626] hover:underline"
                                    >
                                      {tr('Undo')}
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>
                    <Pagination
                      page={logsPage}
                      pageSize={logsPageSize}
                      total={filteredLogsAttendance.length}
                      onPageChange={setLogsPage}
                      pageSizeOptions={[25, 50, 100]}
                      onPageSizeChange={setLogsPageSize}
                    />
                  </div>
                )
              ) : filteredLogsPayments.length === 0 ? (
                <EmptyState title={tr('No payments collected today')} description={tr('Collected monthly fees will appear here.')} />
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-2">
                  <div className="overflow-x-auto max-h-[65vh] overflow-y-auto thin-scroll">
                    <table className="w-full text-left text-xs min-w-[660px]">
                      <thead className="sticky top-0 bg-white z-10 shadow-[0_1px_0_0_#e2e8f0]">
                        <tr className="text-[#64748B]">
                          <th className="py-2.5 pr-3 font-semibold">{tr('Receipt')}</th>
                          <th className="py-2.5 pr-3 font-semibold">{tr('Student')}</th>
                          <th className="py-2.5 pr-3 font-semibold">{tr('Class')}</th>
                          <th className="py-2.5 pr-3 font-semibold">{tr('Method')}</th>
                          <th className="py-2.5 pr-3 text-right font-semibold">{tr('Amount')}</th>
                          <th className="py-2.5 text-right font-semibold">{tr('Action')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredLogsPayments
                          .slice((logsPage - 1) * logsPageSize, logsPage * logsPageSize)
                          .map((p) => {
                            const st = studentById.get(p.studentId);
                            const cls = p.classId ? classById.get(p.classId) : undefined;
                            return (
                              <tr key={p.id} className="hover:bg-slate-50">
                                <td className="py-2.5 pr-3 font-mono-num font-semibold" style={{ color: 'var(--theme-primary)' }}>{p.receiptNo}</td>
                                <td className="py-2.5 pr-3">{st?.name || p.studentId}</td>
                                <td className="py-2.5 pr-3 text-[#475569]">{cls?.title || ''}</td>
                                <td className="py-2.5 pr-3 text-[#64748B]">{tr(p.method)}</td>
                                <td className="py-2.5 pr-3 font-mono-num font-bold text-right">{formatLkr(p.amount)}</td>
                                <td className="py-2.5 text-right space-x-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReceiptToPrint(p);
                                      window.setTimeout(() => window.print(), 180);
                                    }}
                                    className="font-semibold hover:underline"
                                    style={{ color: 'var(--theme-accent-ink)' }}
                                  >
                                    {tr('Print')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleUndo('payment', p.id)}
                                    className="font-semibold text-[#DC2626] hover:underline"
                                  >
                                    {tr('Undo')}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                  <Pagination
                    page={logsPage}
                    pageSize={logsPageSize}
                    total={filteredLogsPayments.length}
                    onPageChange={setLogsPage}
                    pageSizeOptions={[25, 50, 100]}
                    onPageSizeChange={setLogsPageSize}
                  />
                </div>
              )}
            </div>
          )}

          {section === 'handover' && (
            <div className="space-y-5 max-w-3xl">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--theme-primary)' }}>
                    {tr('Daily Cash Handover')}
                  </h1>
                  <p className="text-sm text-[#64748B] mt-0.5">
                    {staffAccount.displayName} · <span className="font-mono-num">{today}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setHandoverOpen(true)}
                  className="theme-accent-btn px-4 py-2 text-xs font-semibold rounded-lg"
                >
                  {tr('Close Shift & Handover')}
                </button>
              </div>

              <div className="grid grid-cols-3 gap-3 sm:gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs text-[#64748B]">{tr('Cash Total')}</p>
                  <p className="text-lg sm:text-xl font-bold font-mono-num text-[#15803D] mt-1">{formatLkr(handoverSummary.totalCash)}</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs text-[#64748B]">{tr('All Methods')}</p>
                  <p className="text-lg sm:text-xl font-bold font-mono-num mt-1" style={{ color: 'var(--theme-primary)' }}>{formatLkr(handoverSummary.totalAll)}</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs text-[#64748B]">{tr('Receipts')}</p>
                  <p className="text-lg sm:text-xl font-bold font-mono-num mt-1" style={{ color: 'var(--theme-primary)' }}>{handoverSummary.receiptCount}</p>
                </div>
              </div>

              {handovers.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
                  <h2 className="text-sm font-bold" style={{ color: 'var(--theme-primary)' }}>{tr('Previous Shift Handovers')}</h2>
                  <div className="divide-y divide-slate-100 text-xs">
                    {handovers.map((h) => (
                      <div key={h.id} className="py-2.5 flex justify-between items-center gap-2">
                        <span className="font-mono-num text-[#475569]">{h.date} {h.closedAt} · {h.receiptCount} {tr('receipts')}</span>
                        <span className="font-mono-num font-bold text-[#15803D]">{formatLkr(h.totalCash)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {section === 'settings' && (
            <div className="space-y-5 max-w-2xl">
              <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--theme-primary)' }}>
                {tr('Account Preferences')}
              </h1>
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
                <div>
                  <p className="text-xs font-semibold mb-2" style={{ color: 'var(--theme-primary)' }}>{tr('Language')}</p>
                  <LanguageToggle />
                </div>
                <div>
                  <p className="text-xs font-semibold mb-2" style={{ color: 'var(--theme-primary)' }}>{tr('Color Theme')}</p>
                  <ThemePaletteGrid savedLabel={tr('Theme saved to your Card Marker account.')} />
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-bold text-[#0F172A]">{tr('Scanner, Sound & Receipt Behavior')}</h2>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    {tr('Applies to QR Attendance and QR Payment Counter. Changes save automatically.')}
                  </p>
                </div>

                <div className="divide-y divide-slate-100">
                  <div className="py-3 first:pt-0 flex items-center justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                          muted
                            ? 'border-slate-200 bg-slate-50 text-slate-500'
                            : 'border-emerald-200 bg-emerald-50 text-[#15803D]'
                        }`}
                      >
                        {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#0F172A]">{tr('Scan & Alert Sound')}</p>
                        <p className="text-xs text-[#64748B] mt-0.5">
                          {muted
                            ? tr('Sound feedback is muted during QR scans and payments.')
                            : tr('Play audio confirmation beeps on scan success, warning, or error.')}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={!muted}
                      onClick={() => {
                        const nextMuted = !muted;
                        setSoundMuted(nextMuted);
                        pushToast(nextMuted ? tr('Mute sound') : tr('Unmute sound'), 'info');
                      }}
                      className={`shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-bold transition-colors min-h-[38px] ${
                        muted
                          ? 'border-slate-300 bg-white text-[#475569] hover:bg-slate-50'
                          : 'border-emerald-200 bg-emerald-50 text-[#15803D] hover:bg-emerald-100'
                      }`}
                    >
                      {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                      {muted ? tr('Muted') : tr('Sound On')}
                    </button>
                  </div>

                  <div className="py-3 flex items-center justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border border-slate-200 bg-slate-50"
                        style={{ color: autoPrint ? 'var(--theme-accent)' : '#64748B' }}
                      >
                        <Printer className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#0F172A]">{tr('Receipt Auto-Print')}</p>
                        <p className="text-xs text-[#64748B] mt-0.5">
                          {tr('Automatically open the print dialog immediately after collecting a fee.')}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={autoPrint}
                      onClick={() => {
                        const next = !autoPrint;
                        setAutoPrintReceipts(next);
                        pushToast(
                          `${tr('Receipt Auto-Print')}: ${next ? tr('Enabled') : tr('Disabled')}`,
                          'info',
                        );
                      }}
                      className={`shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-bold transition-colors min-h-[38px] ${
                        autoPrint
                          ? 'border-[var(--theme-accent)]/40 bg-[var(--theme-accent-soft)] text-[var(--theme-accent-ink)]'
                          : 'border-slate-300 bg-white text-[#475569] hover:bg-slate-50'
                      }`}
                    >
                      <Printer className="w-3.5 h-3.5" />
                      {autoPrint ? tr('Enabled') : tr('Disabled')}
                    </button>
                  </div>

                  <div className="py-3 last:pb-0 flex items-center justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border border-slate-200 bg-slate-50"
                        style={{ color: alsoMarkAttendance ? 'var(--theme-accent)' : '#64748B' }}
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
                      aria-checked={alsoMarkAttendance}
                      onClick={() => {
                        const next = !alsoMarkAttendance;
                        setMarkAttendanceOnPayment(next);
                        pushToast(
                          `${tr('Mark Attendance on Payment')}: ${next ? tr('Enabled') : tr('Disabled')}`,
                          'info',
                        );
                      }}
                      className={`shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-bold transition-colors min-h-[38px] ${
                        alsoMarkAttendance
                          ? 'border-[var(--theme-accent)]/40 bg-[var(--theme-accent-soft)] text-[var(--theme-accent-ink)]'
                          : 'border-slate-300 bg-white text-[#475569] hover:bg-slate-50'
                      }`}
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      {alsoMarkAttendance ? tr('Enabled') : tr('Disabled')}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Daily Cash Handover Modal */}
      <Modal
        open={handoverOpen}
        onClose={() => setHandoverOpen(false)}
        title={tr('Daily Cash Handover')}
        subtitle={`${staffAccount.displayName} · ${today}`}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2 sm:gap-3 text-center">
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
              <p className="text-[11px] text-[#15803D] font-semibold">{tr('Cash Total')}</p>
              <p className="text-sm sm:text-base font-bold font-mono-num text-[#15803D] mt-0.5 truncate">{formatLkr(handoverSummary.totalCash)}</p>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-[11px] text-[#64748B] font-semibold">{tr('All Methods')}</p>
              <p className="text-sm sm:text-base font-bold font-mono-num mt-0.5 truncate" style={{ color: 'var(--theme-primary)' }}>{formatLkr(handoverSummary.totalAll)}</p>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-[11px] text-[#64748B] font-semibold">{tr('Receipts')}</p>
              <p className="text-sm sm:text-base font-bold font-mono-num mt-0.5" style={{ color: 'var(--theme-primary)' }}>{handoverSummary.receiptCount}</p>
            </div>
          </div>

          {handoverSummary.classBreakdown.length > 0 && (
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 text-xs">
              {handoverSummary.classBreakdown.map((b) => (
                <div key={b.classId} className="px-3.5 py-2.5 flex justify-between items-center">
                  <span className="font-semibold" style={{ color: 'var(--theme-primary)' }}>{b.classTitle} ({b.count})</span>
                  <span className="font-mono-num font-bold text-[#15803D]">{formatLkr(b.subtotal)}</span>
                </div>
              ))}
            </div>
          )}

          <label className="block">
            <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Notes (Optional)')}</span>
            <textarea
              rows={2}
              value={handoverNotes}
              onChange={(e) => setHandoverNotes(e.target.value)}
              placeholder={tr('e.g. Handed over to office counter')}
              className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </label>

          <div className="flex flex-wrap justify-between gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <Printer className="w-4 h-4" /> {tr('Print Summary')}
            </button>
            <button
              type="button"
              onClick={() => void submitHandover()}
              className="theme-accent-btn px-5 py-2 text-xs font-semibold rounded-lg"
            >
              {tr('Close Shift & Handover')}
            </button>
          </div>
        </div>
      </Modal>

      <BottomNavBar
        tr={tr}
        accountTitle={staffAccount.displayName}
        accountSubtitle={`${instituteName} · MC-${activeBranchCode}`}
        leftItems={[
          {
            id: 'logs',
            label: 'Logs',
            icon: ClipboardCheck,
            active: section === 'logs',
            onClick: () => switchMarkerSection('logs'),
          },
          {
            id: 'payment',
            label: 'QR Pay',
            icon: Wallet,
            active: section === 'payment',
            onClick: () => switchMarkerSection('payment'),
          },
        ]}
        centerAction={{
          id: 'attendance',
          label: 'QR Scan',
          icon: ScanLine,
          active: section === 'attendance',
          onClick: () => switchMarkerSection('attendance'),
        }}
        rightItem={{
          id: 'handover',
          label: 'Handover',
          icon: Banknote,
          active: section === 'handover',
          onClick: () => switchMarkerSection('handover'),
        }}
        groups={[
          {
            title: 'Card Marker Desk',
            items: navItems.map((item) => ({
              id: item.id,
              label: item.label,
              icon: item.icon,
              active: section === item.id,
              onClick: () => switchMarkerSection(item.id),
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
    </div>
  );
};
