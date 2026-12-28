import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Phone,
  RotateCcw,
  Search,
  Ticket,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../data/dataService';
import {
  buildAttendanceLookupMap,
  buildMonthPaymentLookupMap,
  calculateAttendancePercentage,
  calculateInvoiceBalance,
  checkDuplicateAttendance,
  deriveInstitutionIdPrefix,
  downloadCsv,
  findActiveGatePass,
  formatLkr,
  getGatePassDates,
  getSriLankaDate,
  getSriLankaTime,
  isStudentEnrolledInClass,
  matchesStudentSearch,
  resolveStudentByCodeOrShortNumber,
} from '../../utils/logic';
import { playScanSound, speakNotPaid, unlockScanAudio } from '../../utils/sound';
import type { AttendanceRecord, Invoice, Payment, StudentGatePass } from '../../types';
import { Avatar, ConfirmDialog, EmptyState, Pagination, StatusLabel } from '../ui/SharedUI';

const AUTO_CLEAR_MS = 10_000;

const triggerHaptic = (pattern: number | number[]) => {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // ignore unsupported browsers
  }
};

export const AttendanceScannerModule: React.FC = () => {
  const { db, updateDb, flushCloudSyncNow, pushToast, setDashboardSection, soundMuted: muted, tr } = useApp();
  const [deskMode, setDeskMode] = useState<'scan' | 'rollcall' | 'followup' | 'passes'>('scan');
  const [selectedClassId, setSelectedClassId] = useState<string>(() => db.classes[0]?.id ?? 'all');
  const [method, setMethod] = useState<AttendanceRecord['method']>('QR');
  const [markStatusMode, setMarkStatusMode] = useState<'present' | 'late'>('present');
  const [manualInput, setManualInput] = useState('');
  const [rosterTab, setRosterTab] = useState<'to_mark' | 'here' | 'absent'>('to_mark');
  const [rosterSearch, setRosterSearch] = useState('');
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<Set<string>>(new Set());
  const [followupSearch, setFollowupSearch] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [autoClearDeadline, setAutoClearDeadline] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [detectorSupported, setDetectorSupported] = useState(true);

  // Roll Call state
  const [rollClassId, setRollClassId] = useState<string>(db.classes[0]?.id ?? '');
  const [rollDate, setRollDate] = useState<string>(() => getSriLankaDate());
  const [rollSearch, setRollSearch] = useState('');
  const [rollFilter, setRollFilter] = useState<'all' | 'unmarked' | 'present' | 'late' | 'absent'>('all');
  const [rollPage, setRollPage] = useState(1);
  const [rollPageSize, setRollPageSize] = useState(25);
  const [bulkConfirm, setBulkConfirm] = useState<'present' | 'absent' | null>(null);

  // Free Gate Pass composer state (strictly per-class)
  const [passStudentId, setPassStudentId] = useState<string>('');
  const [passClassId, setPassClassId] = useState<string>(() => db.classes[0]?.id ?? '');
  const [passType, setPassType] = useState<StudentGatePass['passType']>('one_day');
  const [passValidFrom, setPassValidFrom] = useState<string>(() => getSriLankaDate());
  const [passValidUntil, setPassValidUntil] = useState<string>(() => getSriLankaDate());
  const [passReason, setPassReason] = useState<string>('');
  const [passSearch, setPassSearch] = useState<string>('');

  const [lastResult, setLastResult] = useState<{
    recordId?: string;
    studentId: string;
    name: string;
    photoUrl: string;
    classTitle?: string;
    status: 'recorded' | 'duplicate' | 'error' | 'fee_hold';
    message: string;
    time: string;
    passLabel?: string;
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanIntervalRef = useRef<number | null>(null);
  const isDetectingRef = useRef(false);
  const scanInputRef = useRef<HTMLInputElement | null>(null);
  const lastDecodedRef = useRef<{ code: string; ts: number }>({ code: '', ts: 0 });
  const recentMarkLockRef = useRef<Set<string>>(new Set());

  const today = getSriLankaDate();
  const activeBranchCode = deriveInstitutionIdPrefix(db.settings);

  // O(1) indexed lookup maps so 500–2,000+ students stay instant
  const studentById = useMemo(() => {
    const map = new Map<string, (typeof db.students)[number]>();
    for (const s of db.students) map.set(s.id, s);
    return map;
  }, [db.students]);

  const classById = useMemo(() => {
    const map = new Map<string, (typeof db.classes)[number]>();
    for (const c of db.classes) map.set(c.id, c);
    return map;
  }, [db.classes]);

  const todayAttendanceMap = useMemo(
    () => buildAttendanceLookupMap(db.attendance, today),
    [db.attendance, today],
  );

  const rollAttendanceMap = useMemo(
    () => buildAttendanceLookupMap(db.attendance, rollDate),
    [db.attendance, rollDate],
  );

  const enrolledCountByClass = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of db.students) {
      if (s.status !== 'active') continue;
      for (const cid of s.enrolledClassIds) {
        map.set(cid, (map.get(cid) ?? 0) + 1);
      }
    }
    return map;
  }, [db.students]);

  const activeStudent = selectedStudentId ? studentById.get(selectedStudentId) ?? null : null;

  const clearActiveScan = useCallback(() => {
    setAutoClearDeadline(null);
    setSecondsLeft(0);
    setLastResult(null);
    setSelectedStudentId(null);
  }, []);

  const resetAutoClearTimer = useCallback(() => {
    setAutoClearDeadline(Date.now() + AUTO_CLEAR_MS);
    setSecondsLeft(Math.ceil(AUTO_CLEAR_MS / 1000));
  }, []);

  useEffect(() => {
    if (deskMode !== 'scan' || autoClearDeadline === null) return;
    const tick = () => {
      const remaining = autoClearDeadline - Date.now();
      if (remaining <= 0) {
        clearActiveScan();
      } else {
        setSecondsLeft(Math.ceil(remaining / 1000));
      }
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [deskMode, autoClearDeadline, clearActiveScan]);

  const stopCamera = useCallback(() => {
    if (scanIntervalRef.current !== null) {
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

  const hallById = useMemo(() => {
    const map = new Map<string, (typeof db.halls)[number]>();
    for (const h of db.halls) map.set(h.id, h);
    return map;
  }, [db.halls]);

  const unpaidInvoicesByStudent = useMemo(() => {
    const map = new Map<string, Invoice[]>();
    for (const inv of db.invoices) {
      if (inv.status === 'paid' || inv.status === 'waived') continue;
      if (calculateInvoiceBalance(inv) <= 0) continue;
      const list = map.get(inv.studentId) ?? [];
      list.push(inv);
      map.set(inv.studentId, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => String(a.dueDate || a.month).localeCompare(String(b.dueDate || b.month)));
    }
    return map;
  }, [db.invoices]);

  const currentMonth = today.slice(0, 7);
  const monthPaymentMap = useMemo(
    () => buildMonthPaymentLookupMap(db.payments, currentMonth),
    [db.payments, currentMonth],
  );

  const checkUnpaidForClass = useCallback(
    (student: { id: string; freeCard?: boolean; scholarshipDiscountPercent?: number; gatePasses?: StudentGatePass[] }, classId: string) => {
      const activePass = findActiveGatePass(student, classId, today);
      if (activePass) {
        return { unpaid: false, activePass, isFree: false, dueTotal: 0 };
      }
      const disc = Math.min(100, Math.max(0, student.scholarshipDiscountPercent || 0));
      const isFree = Boolean(student.freeCard || disc >= 100);
      if (isFree) {
        return { unpaid: false, activePass: undefined, isFree: true, dueTotal: 0 };
      }
      const studentInvoices = (unpaidInvoicesByStudent.get(student.id) ?? []).filter(
        (inv) => !inv.classId || inv.classId === classId,
      );
      const dueTotal = studentInvoices.reduce((sum, inv) => sum + calculateInvoiceBalance(inv), 0);
      const cls = classById.get(classId);
      const paidThisMonth = monthPaymentMap.has(`${student.id}::${classId}`);
      const missingMonthlyPayment = Boolean(cls && cls.monthlyFee > 0 && !paidThisMonth);
      return {
        unpaid: dueTotal > 0 || missingMonthlyPayment,
        activePass: undefined,
        isFree: false,
        dueTotal: dueTotal > 0 ? dueTotal : missingMonthlyPayment ? Math.max(0, Math.round((cls?.monthlyFee || 0) * (1 - disc / 100))) : 0,
      };
    },
    [classById, monthPaymentMap, today, unpaidInvoicesByStudent],
  );

  const activeStudentUnpaidInvoices = useMemo(() => {
    if (!selectedStudentId) return [];
    const all = unpaidInvoicesByStudent.get(selectedStudentId) ?? [];
    if (selectedClassId === 'all') return all;
    return all.filter((inv) => !inv.classId || inv.classId === selectedClassId);
  }, [selectedStudentId, unpaidInvoicesByStudent, selectedClassId]);

  useEffect(() => {
    if (!selectedStudentId) {
      setSelectedInvoiceIds(new Set());
      return;
    }
    const ids = new Set(activeStudentUnpaidInvoices.map((inv) => inv.id));
    setSelectedInvoiceIds(ids);
  }, [selectedStudentId, activeStudentUnpaidInvoices]);

  useEffect(() => {
    if (!rollClassId && db.classes[0]?.id) {
      setRollClassId(db.classes[0].id);
    }
    if (!passClassId && db.classes[0]?.id) {
      setPassClassId(db.classes[0].id);
    }
    if (selectedClassId !== 'all' && !db.classes.some((c) => c.id === selectedClassId)) {
      setSelectedClassId(db.classes[0]?.id ?? 'all');
    }
  }, [db.classes, passClassId, rollClassId, selectedClassId]);

  const resolveStudent = useCallback(
    (raw: string) => {
      const clean = raw.trim();
      if (!clean) return undefined;
      const byCode = resolveStudentByCodeOrShortNumber(db.students, clean, {
        branchCode: activeBranchCode,
      });
      if (byCode) return byCode;
      const q = clean.toLowerCase();
      const digits = clean.replace(/\s+/g, '');
      return db.students.find(
        (s) =>
          s.name.toLowerCase() === q ||
          s.phone.replace(/\s+/g, '') === digits ||
          s.parentPhone.replace(/\s+/g, '') === digits,
      );
    },
    [activeBranchCode, db.students],
  );

  const markAttendanceForClass = useCallback(
    (
      studentId: string,
      classId: string,
      overrideMethod?: AttendanceRecord['method'],
      overrideStatus?: AttendanceRecord['status'],
      overrideDate?: string,
      activePass?: StudentGatePass,
    ) => {
      const student = studentById.get(studentId);
      const cls = classById.get(classId);
      if (!student || !cls) return;

      if (!isStudentEnrolledInClass(student, cls.id)) {
        playScanSound('error', muted);
        triggerHaptic([60, 40, 60]);
        setLastResult({
          studentId: student.id,
          name: student.name,
          photoUrl: student.photoUrl,
          classTitle: cls.title,
          status: 'error',
          message: `${tr('Not enrolled in')} ${cls.title}. ${tr('Attendance can only be marked for enrolled classes.')}`,
          time: getSriLankaTime(),
        });
        resetAutoClearTimer();
        pushToast(`${student.name} is not enrolled in ${cls.title}.`, 'error');
        return;
      }

      const targetDate = overrideDate ?? getSriLankaDate();
      const nowTime = getSriLankaTime();
      const targetStatus = overrideStatus ?? markStatusMode;
      const lockKey = `${student.id}:${cls.id}:${targetDate}`;
      if (recentMarkLockRef.current.has(lockKey)) return;

      // If called from Roll Call with explicit status override, allow updating an existing record
      const normStudentId = student.id.trim().toUpperCase();
      const existingOnDate = db.attendance.find(
        (a) =>
          a.studentId.trim().toUpperCase() === normStudentId &&
          a.classId === cls.id &&
          a.date === targetDate,
      );

      if (existingOnDate && !overrideStatus) {
        playScanSound('warning', muted);
        triggerHaptic([45, 35, 45]);
        setLastResult({
          recordId: existingOnDate.id,
          studentId: student.id,
          name: student.name,
          photoUrl: student.photoUrl,
          classTitle: cls.title,
          status: 'duplicate',
          message: `${tr('Already checked in for')} ${cls.title} (${existingOnDate.time}).`,
          time: nowTime,
        });
        resetAutoClearTimer();
        pushToast(`Duplicate scan prevented for ${student.name}.`, 'warning');
        return;
      }

      if (existingOnDate && overrideStatus) {
        if (existingOnDate.status === overrideStatus) return;
        updateDb((prev) => ({
          ...prev,
          attendance: prev.attendance.map((a) =>
            a.id === existingOnDate.id ? { ...a, status: overrideStatus, time: nowTime } : a,
          ),
        }));
        pushToast(`${student.name} updated to ${overrideStatus}.`, 'info');
        return;
      }

      recentMarkLockRef.current.add(lockKey);
      window.setTimeout(() => recentMarkLockRef.current.delete(lockKey), 900);

      const usedMethod = overrideMethod ?? method;
      // Strict hard block: NEVER mark an unpaid student present/late without a free card or active single-class pass
      if (targetStatus !== 'absent' && !activePass) {
        const payCheck = checkUnpaidForClass(student, cls.id);
        if (payCheck.unpaid) {
          speakNotPaid(muted);
          triggerHaptic([80, 40, 80, 40, 120]);
          setAutoClearDeadline(null);
          setSecondsLeft(0);
          setLastResult({
            studentId: student.id,
            name: student.name,
            photoUrl: student.photoUrl,
            classTitle: cls.title,
            status: 'fee_hold',
            message: `${tr('NOT PAID')} — ${formatLkr(payCheck.dueTotal)} ${tr('due. Do not mark!')}`,
            time: nowTime,
          });
          pushToast(`NOT PAID! ${student.name} blocked from ${cls.title}.`, 'error');
          return;
        }
      }
      const newRecordId = `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newRecord: AttendanceRecord = {
        id: newRecordId,
        studentId: student.id,
        classId: cls.id,
        date: targetDate,
        time: nowTime,
        status: targetStatus,
        method: usedMethod,
        station: activePass
          ? `Free Pass (${activePass.label})`
          : cameraActive
          ? 'Browser Camera'
          : deskMode === 'rollcall'
          ? 'Class Roll Call'
          : 'Scanner Desk',
      };

      let inserted = false;
      updateDb((prev) => {
        if (checkDuplicateAttendance(prev.attendance, student.id, cls.id, targetDate)) {
          return prev;
        }
        inserted = true;
        return {
          ...prev,
          attendance: [newRecord, ...prev.attendance],
          deliveryLogs:
            prev.settings.smsArrivalEnabled && targetStatus !== 'absent' && !overrideDate
              ? [
                  {
                    id: `log-${Date.now()}`,
                    channel: 'WhatsApp',
                    recipient: student.parentPhone,
                    studentName: student.name,
                    category: 'Arrival',
                    language: 'en',
                    message: `${student.name} arrived (${targetStatus}) for ${cls.title} at ${nowTime} SL.`,
                    status: 'simulated_delivered',
                    timestamp: `${targetDate} ${nowTime}`,
                  },
                  ...prev.deliveryLogs,
                ]
              : prev.deliveryLogs,
        };
      });

      if (!inserted) {
        if (!overrideStatus) {
          playScanSound('warning', muted);
          triggerHaptic([45, 35, 45]);
        }
        return;
      }

      if (deskMode === 'scan') {
        playScanSound('success', muted);
        triggerHaptic(40);
        resetAutoClearTimer();
      }

      setLastResult({
        recordId: newRecordId,
        studentId: student.id,
        name: student.name,
        photoUrl: student.photoUrl,
        classTitle: cls.title,
        status: 'recorded',
        passLabel: activePass?.label,
        message: activePass
          ? `${tr('Allowed via')} ${activePass.label} (${tr('valid until')} ${activePass.validUntil})`
          : `${tr(targetStatus === 'late' ? 'Marked Late' : targetStatus === 'absent' ? 'Marked Absent' : 'Checked in')} — ${cls.title} (${tr(usedMethod)}).`,
        time: nowTime,
      });
      pushToast(
        activePass
          ? `${student.name} allowed free via ${activePass.label}.`
          : `Marked ${student.name} ${targetStatus} for ${cls.title}.`,
        'success',
      );
    },
    [
      cameraActive,
      classById,
      db.attendance,
      deskMode,
      markStatusMode,
      method,
      muted,
      checkUnpaidForClass,
      pushToast,
      resetAutoClearTimer,
      studentById,
      tr,
      updateDb,
    ],
  );

  const undoAttendanceRecord = useCallback(
    (recordId: string) => {
      updateDb((prev) => ({
        ...prev,
        attendance: prev.attendance.filter((a) => a.id !== recordId),
      }));
      setLastResult((prev) => (prev?.recordId === recordId ? null : prev));
      pushToast('Attendance record undone.', 'info');
    },
    [pushToast, updateDb],
  );

  const processScan = useCallback(
    (query: string, sourceMethod?: AttendanceRecord['method']) => {
      const clean = query.trim();
      if (!clean) return;
      const student = resolveStudent(clean);
      const nowTime = getSriLankaTime();
      if (!student) {
        playScanSound('error', muted);
        triggerHaptic([60, 40, 60]);
        setSelectedStudentId(null);
        setLastResult({
          studentId: clean,
          name: tr('Unrecognized Card / ID'),
          photoUrl: '',
          status: 'error',
          message: tr('No student matched that ID, QR token, or RFID tag.'),
          time: nowTime,
        });
        resetAutoClearTimer();
        pushToast('Unrecognized student identifier.', 'error');
        return;
      }

      setSelectedStudentId(student.id);
      setManualInput('');

      if (selectedClassId !== 'all' && classById.has(selectedClassId)) {
        const cls = classById.get(selectedClassId)!;
        const already = checkDuplicateAttendance(db.attendance, student.id, cls.id, today);
        const payCheck = checkUnpaidForClass(student, cls.id);
        if (payCheck.activePass) {
          // Active single-class free gate pass grants entry with green success beep
          markAttendanceForClass(student.id, selectedClassId, sourceMethod, undefined, undefined, payCheck.activePass);
        } else if (payCheck.unpaid && !already) {
          speakNotPaid(muted);
          triggerHaptic([80, 40, 80, 40, 120]);
          setAutoClearDeadline(null);
          setSecondsLeft(0);
          setLastResult({
            studentId: student.id,
            name: student.name,
            photoUrl: student.photoUrl,
            classTitle: cls.title,
            status: 'fee_hold',
            message: `${tr('NOT PAID')} — ${formatLkr(payCheck.dueTotal)} ${tr('due. Do not mark!')}`,
            time: nowTime,
          });
          pushToast(`NOT PAID! ${student.name} blocked from ${cls.title}.`, 'error');
        } else {
          markAttendanceForClass(student.id, selectedClassId, sourceMethod);
        }
      } else {
        playScanSound('success', muted);
        triggerHaptic(30);
        resetAutoClearTimer();
        setLastResult({
          studentId: student.id,
          name: student.name,
          photoUrl: student.photoUrl,
          status: 'recorded',
          message: tr('Select a class below to mark attendance.'),
          time: nowTime,
        });
      }
      if (!cameraActive) {
        window.setTimeout(() => scanInputRef.current?.focus(), 60);
      }
    },
    [
      cameraActive,
      classById,
      db.attendance,
      markAttendanceForClass,
      muted,
      pushToast,
      resetAutoClearTimer,
      resolveStudent,
      selectedClassId,
      today,
      tr,
      checkUnpaidForClass,
    ],
  );

  const collectAndMarkPresent = useCallback(
    (studentId: string, classId: string, invoiceIdsToPay: string[]) => {
      const student = studentById.get(studentId);
      const cls = classById.get(classId);
      if (!student || !cls) return;
      const toPay = (unpaidInvoicesByStudent.get(studentId) ?? []).filter((inv) => invoiceIdsToPay.includes(inv.id));
      const nowDate = getSriLankaDate();
      const nowTime = getSriLankaTime();
      const newRecordId = `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const branchId = db.branches[0]?.id ?? '';
      let totalCollected = 0;

      updateDb((prev) => {
        const createdPayments: Payment[] = [];
        const paidInvoiceMap = new Map<string, number>();
        for (const inv of toPay) {
          const bal = calculateInvoiceBalance(inv);
          if (bal <= 0) continue;
          totalCollected += bal;
          paidInvoiceMap.set(inv.id, bal);
          createdPayments.push({
            id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            receiptNo: `RC-${Date.now().toString().slice(-6)}-${createdPayments.length + 1}`,
            studentId: student.id,
            invoiceId: inv.id,
            classId: inv.classId || cls.id,
            category: inv.category,
            month: inv.month,
            amount: bal,
            discount: 0,
            method: 'Cash',
            status: 'completed',
            cashierName: 'Attendance Desk',
            branchId,
            date: nowDate,
            time: nowTime,
            note: `Collected during check-in for ${cls.title}`,
          });
        }
        const alreadyMarked = checkDuplicateAttendance(prev.attendance, student.id, cls.id, nowDate);
        const addedAtt: AttendanceRecord[] = alreadyMarked
          ? []
          : [
              {
                id: newRecordId,
                studentId: student.id,
                classId: cls.id,
                date: nowDate,
                time: nowTime,
                status: markStatusMode,
                method: 'Manual',
                station: 'Check-in Desk',
              },
            ];
        return {
          ...prev,
          invoices: prev.invoices.map((inv) => {
            const added = paidInvoiceMap.get(inv.id);
            if (!added) return inv;
            return {
              ...inv,
              paidAmount: inv.paidAmount + added,
              status: 'paid' as const,
            };
          }),
          payments: [...createdPayments, ...prev.payments],
          attendance: [...addedAtt, ...prev.attendance],
        };
      });

      playScanSound('payment', muted);
      triggerHaptic(40);
      setLastResult({
        recordId: newRecordId,
        studentId: student.id,
        name: student.name,
        photoUrl: student.photoUrl,
        classTitle: cls.title,
        status: 'recorded',
        message: `${tr('Collected')} ${formatLkr(totalCollected)} & ${tr('marked present')}`,
        time: nowTime,
      });
      resetAutoClearTimer();
      pushToast(`Collected ${formatLkr(totalCollected)} & marked ${student.name} present.`, 'success');
    },
    [
      classById,
      db.branches,
      markStatusMode,
      muted,
      pushToast,
      resetAutoClearTimer,
      studentById,
      tr,
      unpaidInvoicesByStudent,
      updateDb,
    ],
  );

  // Attach MediaStream to <video> AFTER cameraActive mounts the element (fixes blue/blank screen)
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
        setCameraError(tr('Tap the video area or allow autoplay to show camera preview.'));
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

  const toggleCamera = async () => {
    unlockScanAudio();
    if (cameraActive) {
      stopCamera();
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(tr('Camera unavailable in this browser. Use Manual ID lookup or a USB scanner.'));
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

      if (!BarcodeDetectorCtor) {
        setDetectorSupported(false);
        return;
      }
      setDetectorSupported(true);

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
              processScan(val, 'QR');
            }
          }
        } catch {
          // ignore transient frame decode errors
        } finally {
          isDetectingRef.current = false;
        }
      }, 280);
    } catch {
      stopCamera();
      setCameraError(tr('Camera permission denied or unavailable. Allow camera access in browser settings and tap Turn Camera On.'));
    }
  };

  const allGatePasses = useMemo(() => {
    const rows: Array<{ pass: StudentGatePass; student: (typeof db.students)[number] }> = [];
    for (const st of db.students) {
      if (!Array.isArray(st.gatePasses)) continue;
      for (const p of st.gatePasses) {
        rows.push({ pass: p, student: st });
      }
    }
    return rows.sort((a, b) => String(b.pass.issuedAt || '').localeCompare(String(a.pass.issuedAt || '')));
  }, [db.students]);

  const activePassesCount = useMemo(
    () =>
      allGatePasses.filter(
        ({ pass }) => pass.status === 'active' && pass.validFrom <= today && today <= pass.validUntil,
      ).length,
    [allGatePasses, today],
  );

  const filteredGatePasses = useMemo(() => {
    const q = passSearch.trim().toLowerCase();
    if (!q) return allGatePasses;
    return allGatePasses.filter(
      ({ pass, student }) =>
        student.name.toLowerCase().includes(q) ||
        student.id.toLowerCase().includes(q) ||
        pass.label.toLowerCase().includes(q) ||
        pass.reason.toLowerCase().includes(q),
    );
  }, [allGatePasses, passSearch]);

  const grantFreePassAndOptionallyMark = useCallback(
    async (opts: {
      studentId: string;
      passType: StudentGatePass['passType'];
      classId?: string;
      validFrom?: string;
      validUntil?: string;
      reason?: string;
      markClassId?: string;
    }) => {
      const student = studentById.get(opts.studentId);
      if (!student) {
        pushToast('Select a student first.', 'error');
        return;
      }
      const computed = getGatePassDates(opts.passType, opts.validFrom || today);
      const validFrom = opts.validFrom || computed.validFrom;
      const validUntil = opts.passType === 'custom' ? opts.validUntil || computed.validUntil : computed.validUntil;
      if (validUntil < validFrom) {
        pushToast('End date cannot be before start date.', 'error');
        return;
      }
      const scopedClassId = opts.classId && opts.classId !== 'all' ? opts.classId : '';
      if (!scopedClassId) {
        pushToast('Select a specific class — gate passes apply to one class only.', 'error');
        return;
      }
      const clsTitle = classById.get(scopedClassId)?.title || scopedClassId;
      const newPass: StudentGatePass = {
        id: `pass-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        studentId: student.id,
        passType: opts.passType,
        label: computed.label,
        classId: scopedClassId,
        validFrom,
        validUntil,
        reason: (opts.reason || '').trim() || `Granted for ${clsTitle} (${computed.label})`,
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
            action: `Issued ${computed.label}`,
            target: `${student.name} (${student.id}) · ${clsTitle} · ${validFrom} → ${validUntil}`,
            timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
          },
          ...prev.auditLogs,
        ],
      }));

      if (opts.markClassId && opts.markClassId !== 'all') {
        markAttendanceForClass(student.id, opts.markClassId, 'Manual', undefined, undefined, newPass);
      } else {
        playScanSound('success', muted);
      }

      const saved = await flushCloudSyncNow();
      pushToast(
        saved
          ? `${computed.label} granted for ${clsTitle} only (${validFrom} → ${validUntil}).`
          : `${computed.label} saved locally for ${clsTitle}. Cloud sync pending.`,
        saved ? 'success' : 'info',
      );
    },
    [classById, flushCloudSyncNow, markAttendanceForClass, muted, pushToast, studentById, today, updateDb],
  );

  const revokeGatePass = useCallback(
    async (studentId: string, passId: string) => {
      updateDb((prev) => ({
        ...prev,
        students: prev.students.map((s) =>
          s.id === studentId
            ? {
                ...s,
                gatePasses: (s.gatePasses || []).map((p) =>
                  p.id === passId
                    ? {
                        ...p,
                        status: 'revoked',
                        revokedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
                        revokedBy: 'Centre Owner',
                        revokeReason: 'Revoked from Attendance desk',
                      }
                    : p,
                ),
              }
            : s,
        ),
      }));
      const saved = await flushCloudSyncNow();
      pushToast(
        saved ? 'Free pass revoked & saved to cloud.' : 'Free pass revoked locally. Cloud sync pending.',
        saved ? 'info' : 'error',
      );
    },
    [flushCloudSyncNow, pushToast, updateDb],
  );

  const activeStudentPass = useMemo(
    () => (activeStudent ? findActiveGatePass(activeStudent, selectedClassId === 'all' ? undefined : selectedClassId, today) : undefined),
    [activeStudent, selectedClassId, today],
  );

  const activeClassObj = selectedClassId !== 'all' ? classById.get(selectedClassId) ?? null : null;

  const selectedClassRoster = useMemo(() => {
    const pool =
      selectedClassId !== 'all'
        ? db.students.filter((s) => s.status === 'active' && s.enrolledClassIds.includes(selectedClassId))
        : db.students.filter((s) => s.status === 'active');
    return [...pool].sort((a, b) => a.name.localeCompare(b.name));
  }, [db.students, selectedClassId]);

  const rosterCounts = useMemo(() => {
    let toMark = 0;
    let here = 0;
    let absent = 0;
    for (const s of selectedClassRoster) {
      if (selectedClassId === 'all') {
        const anyToday = db.attendance.some((a) => a.date === today && a.studentId === s.id);
        if (anyToday) here += 1;
        else toMark += 1;
      } else {
        const rec = todayAttendanceMap.get(`${s.id}::${selectedClassId}::${today}`);
        if (!rec) toMark += 1;
        else if (rec.status === 'absent') absent += 1;
        else here += 1;
      }
    }
    return { toMark, here, absent, total: selectedClassRoster.length };
  }, [selectedClassRoster, selectedClassId, db.attendance, today, todayAttendanceMap]);

  const filteredRoster = useMemo(() => {
    return selectedClassRoster.filter((s) => {
      if (rosterSearch.trim() && !matchesStudentSearch(s, rosterSearch)) return false;
      if (selectedClassId === 'all') {
        const anyToday = db.attendance.some((a) => a.date === today && a.studentId === s.id);
        if (rosterTab === 'here') return anyToday;
        if (rosterTab === 'absent') return false;
        return !anyToday;
      }
      const rec = todayAttendanceMap.get(`${s.id}::${selectedClassId}::${today}`);
      if (rosterTab === 'to_mark') return !rec;
      if (rosterTab === 'here') return Boolean(rec && rec.status !== 'absent');
      return rec?.status === 'absent';
    });
  }, [selectedClassRoster, rosterSearch, selectedClassId, db.attendance, today, rosterTab, todayAttendanceMap]);

  const followUpRows = useMemo(() => {
    const out: Array<{ student: (typeof db.students)[number]; totalDue: number; overdueCount: number; invoices: Invoice[] }> = [];
    for (const st of selectedClassRoster) {
      const invs = (unpaidInvoicesByStudent.get(st.id) ?? []).filter(
        (inv) => selectedClassId === 'all' || !inv.classId || inv.classId === selectedClassId,
      );
      if (invs.length === 0) continue;
      if (followupSearch.trim() && !matchesStudentSearch(st, followupSearch)) continue;
      const totalDue = invs.reduce((sum, inv) => sum + calculateInvoiceBalance(inv), 0);
      const overdueCount = invs.filter((inv) => inv.status === 'overdue' || (inv.dueDate && inv.dueDate < today)).length;
      if (totalDue > 0) out.push({ student: st, totalDue, overdueCount, invoices: invs });
    }
    return out.sort((a, b) => b.totalDue - a.totalDue);
  }, [selectedClassRoster, unpaidInvoicesByStudent, selectedClassId, followupSearch, today]);

  const selectedInvoiceTotal = useMemo(
    () =>
      activeStudentUnpaidInvoices
        .filter((inv) => selectedInvoiceIds.has(inv.id))
        .reduce((sum, inv) => sum + calculateInvoiceBalance(inv), 0),
    [activeStudentUnpaidInvoices, selectedInvoiceIds],
  );

  const enrolledClasses = activeStudent
    ? db.classes.filter((c) => activeStudent.enrolledClassIds.includes(c.id))
    : [];

  // Roll Call computed data
  const rollEnrolledStudents = useMemo(() => {
    if (!rollClassId) return [];
    return db.students
      .filter((s) => s.status === 'active' && s.enrolledClassIds.includes(rollClassId))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [db.students, rollClassId]);

  const rollStats = useMemo(() => {
    let present = 0;
    let late = 0;
    let absent = 0;
    let unmarked = 0;
    for (const s of rollEnrolledStudents) {
      const rec = rollAttendanceMap.get(`${s.id}::${rollClassId}::${rollDate}`);
      if (!rec) unmarked += 1;
      else if (rec.status === 'present') present += 1;
      else if (rec.status === 'late') late += 1;
      else if (rec.status === 'absent') absent += 1;
    }
    return { total: rollEnrolledStudents.length, present, late, absent, unmarked };
  }, [rollEnrolledStudents, rollAttendanceMap, rollClassId, rollDate]);

  const filteredRollStudents = useMemo(() => {
    return rollEnrolledStudents.filter((s) => {
      if (!matchesStudentSearch(s, rollSearch)) return false;
      const rec = rollAttendanceMap.get(`${s.id}::${rollClassId}::${rollDate}`);
      if (rollFilter === 'unmarked') return !rec;
      if (rollFilter === 'present') return rec?.status === 'present';
      if (rollFilter === 'late') return rec?.status === 'late';
      if (rollFilter === 'absent') return rec?.status === 'absent';
      return true;
    });
  }, [rollEnrolledStudents, rollSearch, rollFilter, rollAttendanceMap, rollClassId, rollDate]);

  const rollTotalPages = Math.max(1, Math.ceil(filteredRollStudents.length / rollPageSize));
  const safeRollPage = Math.min(rollPage, rollTotalPages);
  const paginatedRoll = useMemo(
    () => filteredRollStudents.slice((safeRollPage - 1) * rollPageSize, safeRollPage * rollPageSize),
    [filteredRollStudents, safeRollPage, rollPageSize],
  );

  const commitBulkRollCall = (targetStatus: 'present' | 'absent') => {
    if (!rollClassId) return;
    const nowTime = getSriLankaTime();
    let count = 0;
    updateDb((prev) => {
      const existingSet = new Set(
        prev.attendance
          .filter((a) => a.classId === rollClassId && a.date === rollDate)
          .map((a) => a.studentId.trim().toUpperCase()),
      );
      const added: AttendanceRecord[] = [];
      for (const s of rollEnrolledStudents) {
        if (existingSet.has(s.id.trim().toUpperCase())) continue;
        added.push({
          id: `att-${Date.now()}-${count}-${Math.random().toString(36).slice(2, 5)}`,
          studentId: s.id,
          classId: rollClassId,
          date: rollDate,
          time: nowTime,
          status: targetStatus,
          method: 'Manual',
          station: 'Class Roll Call',
        });
        count += 1;
      }
      if (added.length === 0) return prev;
      return {
        ...prev,
        attendance: [...added, ...prev.attendance],
      };
    });
    if (count > 0) {
      pushToast(`Marked ${count} remaining students as ${targetStatus}.`, 'success');
    } else {
      pushToast('All enrolled students already have a status for this date.', 'info');
    }
  };

  if (db.classes.length === 0 || db.students.length === 0) {
    return (
      <div className="space-y-6 animate-view-in">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--theme-primary)' }}>
            {tr('Live Attendance Scanner')}
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            {tr('Scan student QR cards or enter IDs to mark attendance quickly.')}
          </p>
        </div>
        <EmptyState
          title={db.classes.length === 0 ? 'Create a class first' : 'Register students first'}
          description="You need at least one class and one registered student before scanning attendance."
          actionLabel={db.classes.length === 0 ? 'Go to Classes' : 'Go to Students'}
          onAction={() => setDashboardSection(db.classes.length === 0 ? 'classes' : 'students')}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5 animate-view-in">
      {/* Crisp Header */}
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0F172A]">
          {tr('Attendance')}
        </h1>
        <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">
          {tr("Scan or type a student's ID as they arrive. Fees show right away.")}
        </p>
      </div>

      {/* Minimal Horizontal Underline Tab Bar */}
      <div className="flex items-center gap-5 border-b border-slate-200 overflow-x-auto no-scrollbar">
        {[
          { id: 'scan' as const, label: 'Check-in' },
          { id: 'rollcall' as const, label: 'Register' },
          { id: 'followup' as const, label: 'Follow up', count: followUpRows.length },
          { id: 'passes' as const, label: 'Free Passes', count: activePassesCount },
        ].map((tab) => {
          const active = deskMode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (tab.id !== 'scan') stopCamera();
                setDeskMode(tab.id);
              }}
              className={`relative pb-2.5 text-sm whitespace-nowrap transition-colors border-b-2 -mb-px flex items-center gap-1.5 ${
                active
                  ? 'border-[var(--theme-accent)] text-[#0F172A] font-semibold'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A] font-medium'
              }`}
            >
              <span>{tr(tab.label)}</span>
              {typeof tab.count === 'number' && tab.count > 0 && (
                <span className="font-mono-num text-[11px] font-bold text-[#B45309]">({tab.count})</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Horizontal Class Selector Strip */}
      {deskMode !== 'rollcall' && deskMode !== 'passes' && (
        <div className="flex items-stretch gap-2 overflow-x-auto pb-1 no-scrollbar">
          {db.classes.map((cls) => {
            const active = selectedClassId === cls.id;
            return (
              <button
                key={cls.id}
                type="button"
                onClick={() => {
                  setSelectedClassId(cls.id);
                  setRosterTab('to_mark');
                }}
                className={`shrink-0 text-left px-3.5 py-2.5 rounded-xl border transition-all min-w-[160px] max-w-[230px] ${
                  active
                    ? 'bg-[var(--theme-accent)] text-white border-[var(--theme-accent)] shadow-sm'
                    : 'bg-white text-[#0F172A] border-slate-200 hover:border-slate-300'
                }`}
              >
                <p className={`text-[11px] font-mono-num font-bold truncate ${active ? 'text-white/95' : 'text-[#0F172A]'}`}>
                  {cls.startTime}
                  {active ? ` · ${tr('Active')}` : ` · ${tr(cls.dayOfWeek)}`}
                </p>
                <p className={`text-xs truncate mt-0.5 ${active ? 'text-white/90' : 'text-[#64748B]'}`}>
                  {cls.title}
                </p>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setSelectedClassId('all')}
            className={`shrink-0 text-left px-3.5 py-2.5 rounded-xl border transition-all min-w-[125px] ${
              selectedClassId === 'all'
                ? 'bg-[var(--theme-accent)] text-white border-[var(--theme-accent)] shadow-sm'
                : 'bg-white text-[#0F172A] border-slate-200 hover:border-slate-300'
            }`}
          >
            <p className={`text-[11px] font-bold truncate ${selectedClassId === 'all' ? 'text-white/95' : 'text-[#0F172A]'}`}>
              {tr('All Classes')}
            </p>
            <p className={`text-xs truncate mt-0.5 ${selectedClassId === 'all' ? 'text-white/90' : 'text-[#64748B]'}`}>
              {tr('Auto-detect ID')}
            </p>
          </button>
        </div>
      )}

      {deskMode === 'rollcall' ? (
        <div className="space-y-4">
          {/* Roll Call Controls */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
            <select
              aria-label={tr('Select class for roll call')}
              value={rollClassId}
              onChange={(e) => {
                setRollClassId(e.target.value);
                setRollPage(1);
              }}
              className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white min-h-[38px] max-w-[260px]"
            >
              {db.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ({enrolledCountByClass.get(c.id) ?? 0})
                </option>
              ))}
            </select>
            <input
              type="date"
              aria-label={tr('Roll call date')}
              value={rollDate}
              onChange={(e) => {
                setRollDate(e.target.value);
                setRollPage(1);
              }}
              className="px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-lg bg-white min-h-[38px]"
            />
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={rollSearch}
                onChange={(e) => {
                  setRollSearch(e.target.value);
                  setRollPage(1);
                }}
                placeholder={tr('Search name, ID, or phone...')}
                className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg bg-[#F8FAFC] focus:bg-white min-h-[38px]"
              />
            </div>
            <select
              value={rollFilter}
              onChange={(e) => {
                setRollFilter(e.target.value as typeof rollFilter);
                setRollPage(1);
              }}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white min-h-[38px]"
            >
              <option value="all">{tr('All Enrolled')}</option>
              <option value="unmarked">{tr('Unmarked Only')}</option>
              <option value="present">{tr('Present')}</option>
              <option value="late">{tr('Late')}</option>
              <option value="absent">{tr('Absent')}</option>
            </select>
          </div>

          {/* KPI Strip + Bulk Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 flex-1 min-w-[260px]">
              {[
                { label: tr('Enrolled'), val: rollStats.total, color: 'var(--theme-primary)' },
                { label: tr('Present'), val: rollStats.present, color: '#15803D' },
                { label: tr('Late'), val: rollStats.late, color: '#B45309' },
                { label: tr('Absent'), val: rollStats.absent, color: '#DC2626' },
                { label: tr('Unmarked'), val: rollStats.unmarked, color: '#64748B' },
              ].map((s) => (
                <div key={s.label} className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5">
                  <p className="text-[11px] text-[#64748B] truncate">{s.label}</p>
                  <p className="text-lg font-bold font-mono-num" style={{ color: s.color }}>{s.val}</p>
                </div>
              ))}
            </div>
            {rollStats.unmarked > 0 && (
              <div className="flex flex-wrap gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setBulkConfirm('present')}
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#15803D] text-white hover:opacity-90 whitespace-nowrap min-h-[38px]"
                >
                  {tr(`Mark ${rollStats.unmarked} Remaining Present`)}
                </button>
                <button
                  type="button"
                  onClick={() => setBulkConfirm('absent')}
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-red-200 bg-white text-[#DC2626] hover:bg-red-50 whitespace-nowrap min-h-[38px]"
                >
                  {tr('Mark Remaining Absent')}
                </button>
              </div>
            )}
          </div>

          {filteredRollStudents.length === 0 ? (
            <EmptyState
              title="No enrolled students found"
              description={rollEnrolledStudents.length === 0 ? 'Enroll students into this class from the Students page.' : 'Try clearing your search or status filter.'}
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-5">
              <div className="overflow-x-auto max-h-[65vh] overflow-y-auto thin-scroll">
                <table className="w-full text-left text-xs min-w-[600px]">
                  <thead className="sticky top-0 bg-white z-10 shadow-[0_1px_0_0_#e2e8f0]">
                    <tr className="text-[#64748B]">
                      <th className="py-2.5 pr-3 font-semibold">{tr('Student')}</th>
                      <th className="py-2.5 pr-3 font-semibold">{tr('ID')}</th>
                      <th className="py-2.5 pr-3 font-semibold">{tr('Time')}</th>
                      <th className="py-2.5 text-right font-semibold">{tr('Mark Attendance')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paginatedRoll.map((st) => {
                      const rec = rollAttendanceMap.get(`${st.id}::${rollClassId}::${rollDate}`);
                      return (
                        <tr key={st.id} className="hover:bg-slate-50">
                          <td className="py-2.5 pr-3">
                            <div className="flex items-center gap-2.5">
                              <Avatar src={st.photoUrl} name={st.name} size="sm" />
                              <div className="min-w-0">
                                <p className="font-semibold text-[13px] truncate" style={{ color: 'var(--theme-primary)' }}>{st.name}</p>
                                <p className="text-[11px] font-mono-num text-[#64748B]">{st.parentPhone || st.phone}</p>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 pr-3 font-mono-num text-[#475569] whitespace-nowrap">{st.id}</td>
                          <td className="py-2.5 pr-3 font-mono-num text-[#64748B] whitespace-nowrap">
                            {rec ? rec.time : '—'}
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {(['present', 'late', 'absent'] as const).map((statusVal) => {
                                const active = rec?.status === statusVal;
                                const activeStyle =
                                  statusVal === 'present'
                                    ? 'bg-[#15803D] text-white border-[#15803D]'
                                    : statusVal === 'late'
                                    ? 'bg-[#B45309] text-white border-[#B45309]'
                                    : 'bg-[#DC2626] text-white border-[#DC2626]';
                                return (
                                  <button
                                    key={statusVal}
                                    type="button"
                                    onClick={() => markAttendanceForClass(st.id, rollClassId, 'Manual', statusVal, rollDate)}
                                    className={`px-2.5 py-1.5 text-xs font-semibold rounded-md border transition-colors min-h-[34px] ${
                                      active ? activeStyle : 'bg-white text-[#475569] border-slate-200 hover:bg-slate-100'
                                    }`}
                                  >
                                    {tr(statusVal === 'present' ? 'Present' : statusVal === 'late' ? 'Late' : 'Absent')}
                                  </button>
                                );
                              })}
                              {rec && (
                                <button
                                  type="button"
                                  onClick={() => undoAttendanceRecord(rec.id)}
                                  title={tr('Clear')}
                                  className="p-1.5 text-slate-400 hover:text-[#DC2626]"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={safeRollPage}
                pageSize={rollPageSize}
                total={filteredRollStudents.length}
                onPageChange={setRollPage}
                pageSizeOptions={[25, 50, 100]}
                onPageSizeChange={setRollPageSize}
              />
            </div>
          )}
        </div>
      ) : deskMode === 'followup' ? (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[#0F172A]">{tr('Fee Follow-up List')}</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                {followUpRows.length} {tr('students with unpaid or overdue balances')}
              </p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={followupSearch}
                onChange={(e) => setFollowupSearch(e.target.value)}
                placeholder={tr('Search name or ID...')}
                className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white"
              />
            </div>
          </div>
          {followUpRows.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-semibold text-emerald-700">{tr('All enrolled students are paid up.')}</p>
              <p className="text-xs text-[#64748B] mt-1">{tr('No pending or overdue fees for this class selection.')}</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto thin-scroll">
              {followUpRows.map(({ student, totalDue, overdueCount, invoices }) => (
                <div key={student.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar src={student.photoUrl} name={student.name} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0F172A] truncate">{student.name}</p>
                      <p className="text-xs font-mono-num text-[#64748B] truncate">
                        {student.id} · {invoices.length} {tr('unpaid')}
                        {overdueCount > 0 && (
                          <span className="text-rose-600 font-semibold"> · {overdueCount} {tr('overdue')}</span>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <div className="text-left sm:text-right">
                      <p className="text-sm font-bold font-mono-num text-rose-700">{formatLkr(totalDue)}</p>
                      {student.parentPhone && (
                        <a
                          href={`tel:${student.parentPhone.replace(/\s+/g, '')}`}
                          className="inline-flex items-center gap-1 text-[11px] font-mono-num text-[#64748B] hover:text-[var(--theme-accent-ink)]"
                        >
                          <Phone className="w-3 h-3" /> {student.parentPhone}
                        </a>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedStudentId(student.id);
                        setDeskMode('scan');
                        setAutoClearDeadline(null);
                      }}
                      className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 bg-white hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent-ink)] whitespace-nowrap"
                    >
                      {tr('Collect')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : deskMode === 'passes' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Issue Free Gate Pass Form */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!passStudentId) {
                pushToast('Select a student to issue a free pass.', 'error');
                return;
              }
              await grantFreePassAndOptionallyMark({
                studentId: passStudentId,
                passType,
                classId: passClassId,
                validFrom: passValidFrom,
                validUntil: passValidUntil,
                reason: passReason,
              });
              setPassReason('');
            }}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-xs"
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                <Ticket className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#0F172A]">{tr('Issue Free Gate Pass')}</h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  {tr('Lets an unpaid student enter with a green beep for 1 day, 1 week, 1 month, or custom dates.')}
                </p>
              </div>
            </div>

            <label className="block">
              <span className="text-xs font-semibold text-[#0F172A]">{tr('Student *')}</span>
              <select
                value={passStudentId}
                onChange={(e) => setPassStudentId(e.target.value)}
                required
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
              >
                <option value="">{tr('Select student...')}</option>
                {db.students.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name} ({st.id})
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-[#0F172A]">{tr('Class (One Class Only) *')}</span>
              <select
                value={passClassId}
                required
                onChange={(e) => setPassClassId(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
              >
                <option value="">{tr('Select one class...')}</option>
                {db.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </label>

            <div>
              <span className="text-xs font-semibold text-[#0F172A] block mb-1.5">{tr('Pass Duration')}</span>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'one_day' as const, label: '1-Day Pass' },
                    { id: 'one_week' as const, label: '1-Week Pass' },
                    { id: 'one_month' as const, label: '1-Month Pass' },
                    { id: 'custom' as const, label: 'Custom Dates' },
                  ]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setPassType(opt.id);
                      const d = getGatePassDates(opt.id, passValidFrom || today);
                      setPassValidFrom(d.validFrom);
                      setPassValidUntil(d.validUntil);
                    }}
                    className={`px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                      passType === opt.id
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-white text-[#475569] hover:bg-slate-50'
                    }`}
                  >
                    {tr(opt.label)}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-semibold text-[#0F172A]">{tr('Valid From')}</span>
                <input
                  type="date"
                  value={passValidFrom}
                  onChange={(e) => {
                    const nextFrom = e.target.value;
                    setPassValidFrom(nextFrom);
                    if (passType !== 'custom') {
                      const d = getGatePassDates(passType, nextFrom);
                      setPassValidUntil(d.validUntil);
                    }
                  }}
                  className="mt-1 w-full px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-xl bg-white"
                />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-[#0F172A]">{tr('Valid Until')}</span>
                <input
                  type="date"
                  value={passValidUntil}
                  disabled={passType !== 'custom'}
                  onChange={(e) => setPassValidUntil(e.target.value)}
                  className="mt-1 w-full px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-xl bg-white disabled:bg-slate-50"
                />
              </label>
            </div>

            <label className="block">
              <span className="text-xs font-semibold text-[#0F172A]">{tr('Reason / Approval Note *')}</span>
              <input
                value={passReason}
                onChange={(e) => setPassReason(e.target.value)}
                required
                placeholder={tr('e.g., Parent promised payment next Friday / Scholarship trial')}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
              />
            </label>

            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold transition-colors"
            >
              {tr('Issue Free Pass (Green Gate Beep)')}
            </button>
          </form>

          {/* Issued Gate Passes Table */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
            <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#0F172A]">{tr('Issued Free Gate Passes')}</h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  {activePassesCount} {tr('active today')} · {allGatePasses.length} {tr('total recorded')}
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={passSearch}
                  onChange={(e) => setPassSearch(e.target.value)}
                  placeholder={tr('Search student or reason...')}
                  className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white"
                />
              </div>
            </div>

            {filteredGatePasses.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-semibold text-[#0F172A]">{tr('No free gate passes issued yet.')}</p>
                <p className="text-xs text-[#64748B] mt-1">
                  {tr('Use the form to grant a 1-day, 1-week, or 1-month pass for unpaid class entry.')}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto thin-scroll">
                {filteredGatePasses.map(({ pass, student }) => {
                  const isExpired = pass.status === 'active' && today > pass.validUntil;
                  const clsName = pass.classId
                    ? classById.get(pass.classId)?.title ?? pass.classId
                    : tr('Unassigned class (inactive)');
                  return (
                    <div key={pass.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-[#0F172A] truncate">{student.name}</p>
                          <span className="text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5">
                            {pass.label}
                          </span>
                          <StatusLabel status={pass.status === 'revoked' ? 'revoked' : isExpired ? 'inactive' : 'active'} />
                        </div>
                        <p className="text-xs font-mono-num text-[#64748B] mt-0.5">
                          {student.id} · {clsName} · {pass.validFrom} → {pass.validUntil}
                        </p>
                        <p className="text-xs text-[#475569] mt-0.5">{pass.reason}</p>
                      </div>
                      {pass.status === 'active' && !isExpired && (
                        <button
                          type="button"
                          onClick={() => void revokeGatePass(student.id, pass.id)}
                          className="shrink-0 px-3 py-1.5 text-xs font-semibold text-rose-700 border border-rose-200 bg-rose-50 hover:bg-rose-100 rounded-lg"
                        >
                          {tr('Revoke Pass')}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* CHECK-IN 2-COLUMN WORKSPACE */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
          {/* LEFT COLUMN: Scanner Card + Student Fee / Status Card */}
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
              {/* Active Class Title + Live Progress Counter */}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-bold text-[#0F172A] truncate">
                    {activeClassObj ? activeClassObj.title : tr('All Classes (Auto-detect by ID)')}
                  </h2>
                  <p className="text-xs text-[#64748B] mt-0.5 truncate">
                    {activeClassObj
                      ? `${activeClassObj.startTime} · ${hallById.get(activeClassObj.hallId)?.name || tr(activeClassObj.dayOfWeek)}`
                      : `${today} · ${tr('Scan any enrolled student card')}`}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-mono-num text-[#64748B]">
                    <span className="text-xl font-extrabold text-[#0F172A]">{rosterCounts.here}</span>
                    /{rosterCounts.total} {tr('here')}
                  </p>
                </div>
              </div>

              {/* Slim Progress Bar */}
              <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                  style={{
                    width: `${rosterCounts.total > 0 ? Math.min(100, Math.round((rosterCounts.here / rosterCounts.total) * 100)) : 0}%`,
                  }}
                />
              </div>

              {/* Prominent Turn Camera On / Off button (always visible) */}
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

              {/* Big Clean Scan / ID Input + Primary Check in */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  unlockScanAudio();
                  processScan(manualInput);
                }}
                className="flex items-stretch gap-2"
              >
                <div className="flex-1 min-w-0 flex items-stretch border-2 border-[var(--theme-accent)]/35 focus-within:border-[var(--theme-accent)] focus-within:ring-4 focus-within:ring-[var(--theme-accent)]/10 rounded-xl bg-white overflow-hidden min-h-[48px] transition-all">
                  <span className="hidden sm:flex px-2.5 items-center bg-slate-50 border-r border-slate-200 text-[11px] font-bold font-mono-num text-[#64748B] shrink-0 select-none">
                    MC-{activeBranchCode}-
                  </span>
                  <input
                    ref={scanInputRef}
                    aria-label={tr('Scan or type student ID')}
                    value={manualInput}
                    autoComplete="off"
                    autoCapitalize="characters"
                    enterKeyHint="go"
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setManualInput('');
                        clearActiveScan();
                      }
                    }}
                    onChange={(e) => setManualInput(e.target.value)}
                    placeholder={tr('Scan or type student ID')}
                    className="flex-1 min-w-0 px-3.5 py-2.5 text-sm font-medium focus:outline-none placeholder:text-slate-400"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 sm:px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-[var(--theme-accent)] hover:opacity-95 whitespace-nowrap min-h-[48px] shrink-0 transition-opacity"
                >
                  {selectedClassId !== 'all' ? tr('Check in') : tr('Find')}
                </button>
              </form>

              {/* Live Camera Viewfinder (large portrait-friendly frame on mobile) */}
              {cameraActive && (
                <div className="rounded-2xl overflow-hidden bg-black aspect-[3/4] sm:aspect-video min-h-[300px] sm:min-h-[340px] relative border-2 border-slate-900">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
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
                  {!detectorSupported && (
                    <div className="absolute bottom-2 inset-x-2 bg-black/75 text-white text-[11px] rounded-lg px-3 py-1.5 text-center">
                      {tr('Auto QR decoding is unavailable in this browser. Type the student ID or use a USB scanner.')}
                    </div>
                  )}
                </div>
              )}

              {cameraError && (
                <p className="text-xs text-[#B45309] bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">{cameraError}</p>
              )}

              {/* Compact controls — hidden on mobile while camera is actively scanning to reduce distractions */}
              <div className={`${cameraActive ? 'hidden sm:flex' : 'flex'} flex-wrap items-center justify-between gap-2`}>
                <span className="text-[11px] font-semibold text-[#B45309]">
                  {tr('Unpaid students are blocked unless given a class-specific gate pass.')}
                </span>

                <div className="flex items-center gap-2">
                  <div className="inline-flex p-0.5 bg-slate-100 border border-slate-200 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setMarkStatusMode('present')}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg ${
                        markStatusMode === 'present' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#64748B]'
                      }`}
                    >
                      {tr('Present')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMarkStatusMode('late')}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg ${
                        markStatusMode === 'late' ? 'bg-white text-[#B45309] shadow-xs' : 'text-[#64748B]'
                      }`}
                    >
                      {tr('Late')}
                    </button>
                  </div>
                  <select
                    aria-label={tr('Select scan method')}
                    value={method}
                    onChange={(e) => setMethod(e.target.value as AttendanceRecord['method'])}
                    className="px-2 py-1 text-[11px] font-semibold border border-slate-200 rounded-lg bg-white min-h-[30px]"
                  >
                    {['QR', 'Barcode', 'RFID', 'NFC', 'Manual'].map((m) => (
                      <option key={m} value={m}>{tr(m)}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* STUDENT CHECK-IN & FEE CARD */}
            {(activeStudent || lastResult) && (
              <div
                className={`rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm border-2 animate-view-in ${
                  lastResult?.status === 'fee_hold'
                    ? 'bg-red-50 border-red-600'
                    : activeStudent && activeStudentUnpaidInvoices.length > 0 && lastResult?.status !== 'recorded'
                    ? 'bg-red-50/70 border-red-500'
                    : lastResult?.status === 'error'
                    ? 'bg-red-50 border-red-500'
                    : lastResult?.status === 'duplicate'
                    ? 'bg-white border-amber-300'
                    : 'bg-white border-emerald-400'
                }`}
              >
                {/* BIG BRIGHT RED NOT PAID ALERT BANNER */}
                {lastResult?.status === 'fee_hold' && (
                  <div className="rounded-xl bg-red-600 text-white px-4 py-3.5 flex items-center gap-3 shadow-sm">
                    <XCircle className="w-8 h-8 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-lg sm:text-xl font-black uppercase tracking-wide leading-tight">
                        {tr('NOT PAID — DO NOT ENTER')}
                      </p>
                      <p className="text-xs sm:text-sm font-semibold text-red-100">
                        {lastResult.classTitle ? `${lastResult.classTitle} · ` : ''}{tr('Attendance was NOT marked.')}
                      </p>
                    </div>
                  </div>
                )}

                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      src={activeStudent?.photoUrl || lastResult?.photoUrl || ''}
                      name={activeStudent?.name || lastResult?.name || 'Student'}
                      size="lg"
                    />
                    <div className="min-w-0">
                      <p className="text-base sm:text-lg font-extrabold text-[#0F172A] truncate">
                        {activeStudent?.name || lastResult?.name}
                      </p>
                      <p className="text-xs font-mono-num text-[#64748B] truncate">
                        {activeStudent?.id || lastResult?.studentId}
                        {lastResult?.time ? ` · ${lastResult.time}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {lastResult && lastResult.status !== 'fee_hold' && (
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-bold ${
                          lastResult.status === 'recorded'
                            ? 'text-emerald-700'
                            : lastResult.status === 'duplicate'
                            ? 'text-[#B45309]'
                            : 'text-red-700'
                        }`}
                      >
                        {lastResult.status === 'recorded' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span className="hidden sm:inline">{lastResult.message}</span>
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={clearActiveScan}
                      aria-label={tr('Clear')}
                      className="p-1.5 rounded-lg text-[#64748B] hover:bg-white/80"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Active Free Gate Pass Banner */}
                {activeStudentPass && (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900">
                    <div className="flex items-center gap-2 min-w-0">
                      <Ticket className="w-4 h-4 text-emerald-700 shrink-0" />
                      <div className="min-w-0">
                        <p className="font-bold">
                          {activeStudentPass.label} {tr('Active')} — {tr('Free Entry Allowed')}
                        </p>
                        <p className="text-[11px] text-emerald-800 truncate">
                          {tr('Valid until')} <span className="font-mono-num font-semibold">{activeStudentPass.validUntil}</span> · {activeStudentPass.reason}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">
                      {tr('Green Beep')}
                    </span>
                  </div>
                )}

                {/* Unpaid Invoices Card (Real Live Invoices) */}
                {activeStudent && activeStudentUnpaidInvoices.length > 0 && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 sm:p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs text-[#64748B]">{tr('Balance due for this student')}</p>
                        <p className="text-2xl font-extrabold font-mono-num text-rose-700 mt-0.5">
                          {formatLkr(selectedInvoiceTotal)}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-rose-700">
                        {activeStudentUnpaidInvoices.length} {tr('unpaid')}
                      </span>
                    </div>

                    <div className="divide-y divide-slate-200/70 border-t border-slate-200/70">
                      {activeStudentUnpaidInvoices.map((inv) => {
                        const bal = calculateInvoiceBalance(inv);
                        const checked = selectedInvoiceIds.has(inv.id);
                        const isOverdue = inv.status === 'overdue' || (inv.dueDate && inv.dueDate < today);
                        return (
                          <label key={inv.id} className="py-2.5 flex items-center justify-between gap-3 cursor-pointer">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  setSelectedInvoiceIds((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(inv.id)) next.delete(inv.id);
                                    else next.add(inv.id);
                                    return next;
                                  });
                                }}
                                className="w-4 h-4 rounded accent-emerald-600 shrink-0"
                              />
                              <div className="min-w-0">
                                <span className="text-xs sm:text-sm font-semibold text-[#0F172A] truncate block">
                                  {inv.title || inv.month}
                                </span>
                                <span className={`text-[11px] font-medium ${isOverdue ? 'text-rose-600' : 'text-[#64748B]'}`}>
                                  {isOverdue ? tr('overdue') : inv.month}
                                </span>
                              </div>
                            </div>
                            <span className="text-xs sm:text-sm font-bold font-mono-num text-[#0F172A] shrink-0">
                              {formatLkr(bal)}
                            </span>
                          </label>
                        );
                      })}
                    </div>

                    {selectedClassId !== 'all' && selectedInvoiceTotal > 0 && (
                      <div className="space-y-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            unlockScanAudio();
                            collectAndMarkPresent(activeStudent.id, selectedClassId, Array.from(selectedInvoiceIds));
                          }}
                          className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold transition-colors min-h-[50px] shadow-xs"
                        >
                          {tr('Collect')} {formatLkr(selectedInvoiceTotal)} & {tr('mark present')}
                        </button>
                        {!activeStudentPass && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <span className="text-[11px] font-medium text-[#64748B]">{tr('Grant free pass & allow in:')}</span>
                            <button
                              type="button"
                              onClick={() =>
                                void grantFreePassAndOptionallyMark({
                                  studentId: activeStudent.id,
                                  passType: 'one_day',
                                  classId: selectedClassId,
                                  markClassId: selectedClassId,
                                  reason: 'Temporary 1-day gate pass',
                                })
                              }
                              className="px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                            >
                              + 1-Day Pass
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void grantFreePassAndOptionallyMark({
                                  studentId: activeStudent.id,
                                  passType: 'one_month',
                                  classId: selectedClassId,
                                  markClassId: selectedClassId,
                                  reason: 'Temporary 1-month gate pass',
                                })
                              }
                              className="px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                            >
                              + 1-Month Pass
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Enrolled Classes quick actions when viewing "All Classes" */}
                {activeStudent && selectedClassId === 'all' && (
                  <div className="space-y-2 pt-1 border-t border-slate-100">
                    <p className="text-xs font-bold text-[#0F172A]">
                      {tr('Enrolled Classes')} ({enrolledClasses.length})
                    </p>
                    {enrolledClasses.length === 0 ? (
                      <p className="text-xs text-[#64748B]">{tr('No classes assigned to this student yet.')}</p>
                    ) : (
                      enrolledClasses.map((cls) => {
                        const checkedIn = todayAttendanceMap.get(`${activeStudent.id}::${cls.id}::${today}`);
                        const payCheck = checkUnpaidForClass(activeStudent, cls.id);
                        const classPass = payCheck.activePass;
                        const classDue = payCheck.dueTotal;
                        const isBlocked = payCheck.unpaid;
                        return (
                          <div key={cls.id} className={`rounded-xl border-2 px-3 py-2.5 flex items-center justify-between gap-2 ${isBlocked && !checkedIn ? 'border-red-500 bg-red-50' : 'border-slate-200 bg-slate-50/70'}`}>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-[#0F172A] truncate">{cls.title}</p>
                              <p className={`text-[11px] font-mono-num ${isBlocked && !checkedIn ? 'text-red-700 font-bold' : 'text-[#64748B]'}`}>
                                {cls.startTime}–{cls.endTime}
                                {classPass ? ` · ${tr('Pass active')}` : isBlocked ? ` · ${tr('NOT PAID')} (${formatLkr(classDue)})` : ''}
                              </p>
                            </div>
                            {checkedIn ? (
                              <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1 shrink-0">
                                <Check className="w-3.5 h-3.5" /> {checkedIn.time}
                              </span>
                            ) : isBlocked ? (
                              <button
                                type="button"
                                onClick={() => {
                                  unlockScanAudio();
                                  speakNotPaid(muted);
                                  triggerHaptic([80, 40, 80, 40, 120]);
                                  setSelectedClassId(cls.id);
                                  setAutoClearDeadline(null);
                                  setLastResult({
                                    studentId: activeStudent.id,
                                    name: activeStudent.name,
                                    photoUrl: activeStudent.photoUrl,
                                    classTitle: cls.title,
                                    status: 'fee_hold',
                                    message: `${tr('NOT PAID')} — ${formatLkr(classDue)} ${tr('due. Do not mark!')}`,
                                    time: getSriLankaTime(),
                                  });
                                }}
                                className="px-3 py-1.5 text-xs font-extrabold rounded-lg bg-red-600 hover:bg-red-700 text-white whitespace-nowrap shrink-0"
                              >
                                {tr('NOT PAID')}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  unlockScanAudio();
                                  markAttendanceForClass(activeStudent.id, cls.id, 'Manual', undefined, undefined, classPass);
                                }}
                                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[var(--theme-accent)] text-white whitespace-nowrap shrink-0"
                              >
                                {tr('Check in')}
                              </button>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}

                {/* Undo / Clear Footer */}
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                  <span className="text-[#64748B]">
                    {secondsLeft > 0 ? `${tr('Clears in')} ${secondsLeft}s` : lastResult?.message || ''}
                  </span>
                  <div className="flex items-center gap-3">
                    {lastResult?.recordId && (
                      <button
                        type="button"
                        onClick={() => undoAttendanceRecord(lastResult.recordId!)}
                        className="inline-flex items-center gap-1 font-semibold text-[#64748B] hover:text-rose-600"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> {tr('Undo')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={clearActiveScan}
                      className="font-semibold text-[#64748B] hover:text-[#0F172A]"
                    >
                      {tr('Clear')}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT COLUMN: Live Class Roster */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
            {/* Roster Tabs */}
            <div className="grid grid-cols-3 bg-slate-50 border-b border-slate-200 p-1 gap-1">
              {[
                { id: 'to_mark' as const, label: 'To mark', count: rosterCounts.toMark, activeTone: 'text-[var(--theme-accent)]' },
                { id: 'here' as const, label: 'Here', count: rosterCounts.here, activeTone: 'text-emerald-700' },
                { id: 'absent' as const, label: 'Absent', count: rosterCounts.absent, activeTone: 'text-rose-600' },
              ].map((t) => {
                const active = rosterTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setRosterTab(t.id)}
                    className={`py-2 px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                      active ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    <span>{tr(t.label)}</span>
                    <span className={`font-mono-num text-[11px] font-bold ${active ? t.activeTone : 'text-[#64748B]'}`}>
                      {t.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Search */}
            <div className="p-3 border-b border-slate-100">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={rosterSearch}
                  onChange={(e) => setRosterSearch(e.target.value)}
                  placeholder={`${tr('Find in all')} ${rosterCounts.total} ${tr('by name or ID')}`}
                  className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:outline-none focus:border-[var(--theme-accent)]"
                />
              </div>
            </div>

            {/* Roster Rows */}
            <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto thin-scroll">
              {filteredRoster.length === 0 ? (
                <p className="p-8 text-center text-xs text-[#64748B]">
                  {rosterTab === 'to_mark'
                    ? tr('Everyone in this class is marked.')
                    : rosterTab === 'here'
                    ? tr('No students checked in yet.')
                    : tr('No students marked absent.')}
                </p>
              ) : (
                filteredRoster.map((st) => {
                  const invs = (unpaidInvoicesByStudent.get(st.id) ?? []).filter(
                    (inv) => selectedClassId === 'all' || !inv.classId || inv.classId === selectedClassId,
                  );
                  const dueTotal = invs.reduce((sum, inv) => sum + calculateInvoiceBalance(inv), 0);
                  const hasOverdue = invs.some((inv) => inv.status === 'overdue' || (inv.dueDate && inv.dueDate < today));
                  const rec =
                    selectedClassId !== 'all' ? todayAttendanceMap.get(`${st.id}::${selectedClassId}::${today}`) : undefined;
                  const isSelected = selectedStudentId === st.id;
                  const rowPass = findActiveGatePass(st, selectedClassId === 'all' ? undefined : selectedClassId, today);

                  return (
                    <div
                      key={st.id}
                      onClick={() => {
                        setSelectedStudentId(st.id);
                        setAutoClearDeadline(null);
                      }}
                      className={`px-3.5 py-2.5 flex items-center justify-between gap-2.5 cursor-pointer transition-colors ${
                        isSelected ? 'bg-[var(--theme-accent-soft)]' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar src={st.photoUrl} name={st.name} size="sm" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p className="text-[13px] font-semibold text-[#0F172A] truncate">{st.name}</p>
                            {rowPass && (
                              <span className="shrink-0 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-1 py-px">
                                PASS
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] font-mono-num text-[#64748B] truncate">
                            {st.id}
                            {dueTotal > 0 && (
                              <span className={hasOverdue ? 'text-rose-600 font-semibold' : 'text-[#B45309] font-semibold'}>
                                {' '}· {formatLkr(dueTotal)} {tr(hasOverdue ? 'overdue' : 'due')}
                              </span>
                            )}
                          </p>
                        </div>
                      </div>

                      {selectedClassId !== 'all' && rec && rec.status !== 'absent' ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[11px] font-mono-num font-semibold text-emerald-700">{rec.time}</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              undoAttendanceRecord(rec.id);
                            }}
                            title={tr('Undo')}
                            className="p-1 text-slate-400 hover:text-rose-600"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : selectedClassId !== 'all' ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            unlockScanAudio();
                            setSelectedStudentId(st.id);
                            const payCheck = checkUnpaidForClass(st, selectedClassId);
                            if (payCheck.unpaid) {
                              speakNotPaid(muted);
                              triggerHaptic([80, 40, 80, 40, 120]);
                              setAutoClearDeadline(null);
                              setLastResult({
                                studentId: st.id,
                                name: st.name,
                                photoUrl: st.photoUrl,
                                classTitle: activeClassObj?.title,
                                status: 'fee_hold',
                                message: `${tr('NOT PAID')} — ${formatLkr(payCheck.dueTotal)} ${tr('due. Do not mark!')}`,
                                time: getSriLankaTime(),
                              });
                            } else {
                              markAttendanceForClass(st.id, selectedClassId, 'Manual', undefined, undefined, payCheck.activePass);
                            }
                          }}
                          className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                            !rowPass && checkUnpaidForClass(st, selectedClassId).unpaid
                              ? 'bg-red-600 hover:bg-red-700 text-white'
                              : 'bg-[var(--theme-accent-soft)] text-[var(--theme-accent-ink)] hover:bg-[var(--theme-accent)] hover:text-white'
                          }`}
                        >
                          {!rowPass && checkUnpaidForClass(st, selectedClassId).unpaid ? tr('NOT PAID') : tr('Check in')}
                        </button>
                      ) : (
                        <span className="text-[11px] font-semibold text-[#64748B] shrink-0">
                          {st.enrolledClassIds.length} {tr('cls')}
                        </span>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(bulkConfirm)}
        onClose={() => setBulkConfirm(null)}
        onConfirm={() => bulkConfirm && commitBulkRollCall(bulkConfirm)}
        title={bulkConfirm === 'present' ? 'Mark Remaining Present' : 'Mark Remaining Absent'}
        description={`This will mark ${rollStats.unmarked} unmarked enrolled students as ${bulkConfirm ?? ''} for ${rollDate}.`}
        confirmLabel={bulkConfirm === 'present' ? 'Mark Present' : 'Mark Absent'}
        destructive={bulkConfirm === 'absent'}
      />
    </div>
  );
};

export const AttendanceRecordsModule: React.FC = () => {
  const { db, updateDb, pushToast, tr } = useApp();
  const [dateMode, setDateMode] = useState<'all' | 'today' | 'custom'>('all');
  const [customDate, setCustomDate] = useState(() => getSriLankaDate());
  const [filterClass, setFilterClass] = useState('All');
  const [filterStatus, setFilterStatus] = useState('All');
  const [filterMethod, setFilterMethod] = useState('All');
  const [studentSearch, setStudentSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const today = getSriLankaDate();

  const studentById = useMemo(() => {
    const map = new Map<string, (typeof db.students)[number]>();
    for (const s of db.students) map.set(s.id, s);
    return map;
  }, [db.students]);

  const classById = useMemo(() => {
    const map = new Map<string, (typeof db.classes)[number]>();
    for (const c of db.classes) map.set(c.id, c);
    return map;
  }, [db.classes]);

  const rows = useMemo(() => {
    return db.attendance.filter((a) => {
      if (dateMode === 'today' && a.date !== today) return false;
      if (dateMode === 'custom' && a.date !== customDate) return false;
      if (filterClass !== 'All' && a.classId !== filterClass) return false;
      if (filterStatus !== 'All' && a.status !== filterStatus) return false;
      if (filterMethod !== 'All' && a.method !== filterMethod) return false;
      if (studentSearch.trim()) {
        const st = studentById.get(a.studentId);
        if (st) {
          if (!matchesStudentSearch(st, studentSearch)) return false;
        } else if (!a.studentId.toLowerCase().includes(studentSearch.trim().toLowerCase())) {
          return false;
        }
      }
      return true;
    });
  }, [db.attendance, dateMode, today, customDate, filterClass, filterStatus, filterMethod, studentSearch, studentById]);

  const stats = useMemo(() => {
    let present = 0;
    let late = 0;
    let absent = 0;
    for (const r of rows) {
      if (r.status === 'present') present += 1;
      else if (r.status === 'late') late += 1;
      else if (r.status === 'absent') absent += 1;
    }
    return { total: rows.length, present, late, absent, rate: calculateAttendancePercentage(rows) };
  }, [rows]);

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(
    () => rows.slice((safePage - 1) * pageSize, safePage * pageSize),
    [rows, safePage, pageSize],
  );

  const exportCsv = () => {
    downloadCsv(
      'myclass-attendance.csv',
      ['Date', 'Time', 'Student ID', 'Student', 'Class', 'Method', 'Station', 'Status'],
      rows.map((a) => [
        a.date,
        a.time,
        a.studentId,
        studentById.get(a.studentId)?.name ?? a.studentId,
        classById.get(a.classId)?.title ?? a.classId,
        a.method,
        a.station,
        a.status,
      ]),
    );
    pushToast(`Exported ${rows.length} attendance records.`, 'success');
  };

  const toggleStatus = (id: string, current: AttendanceRecord['status']) => {
    const order: AttendanceRecord['status'][] = ['present', 'late', 'absent', 'excused'];
    const next = order[(order.indexOf(current) + 1) % order.length];
    updateDb((prev) => ({
      ...prev,
      attendance: prev.attendance.map((a) => (a.id === id ? { ...a, status: next } : a)),
    }));
    pushToast(`Attendance corrected to ${next}.`, 'info');
  };

  const removeRecord = (id: string) => {
    updateDb((prev) => ({
      ...prev,
      attendance: prev.attendance.filter((a) => a.id !== id),
    }));
    pushToast('Attendance record removed.', 'info');
  };

  return (
    <div className="space-y-5 animate-view-in">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold" style={{ color: 'var(--theme-primary)' }}>
            {tr('Attendance Records & Sessions')}
          </h1>
          <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">
            {tr('Click any status to cycle correction, or remove mistaken scans.')}
          </p>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:bg-slate-50 min-h-[38px] whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" /> {tr('Export CSV')}
        </button>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: tr('Records'), value: stats.total.toLocaleString('en-LK'), color: 'var(--theme-primary)' },
          { label: tr('Present'), value: stats.present.toLocaleString('en-LK'), color: '#15803D' },
          { label: tr('Late'), value: stats.late.toLocaleString('en-LK'), color: '#B45309' },
          { label: tr('Absent'), value: stats.absent.toLocaleString('en-LK'), color: '#DC2626' },
          { label: tr('Attendance Rate'), value: `${stats.rate}%`, color: 'var(--theme-accent-ink)' },
        ].map((k) => (
          <div key={k.label} className="bg-white border border-slate-200 rounded-xl px-4 py-3">
            <p className="text-[11px] font-medium text-[#64748B] truncate">{k.label}</p>
            <p className="text-xl font-bold font-mono-num mt-0.5" style={{ color: k.color }}>{k.value}</p>
          </div>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 flex flex-wrap gap-2.5 items-center">
        <input
          type="search"
          aria-label={tr('Search student by name, ID or phone')}
          value={studentSearch}
          onChange={(e) => {
            setStudentSearch(e.target.value);
            setPage(1);
          }}
          placeholder={tr('Search student name, ID / 4-digit no., or phone...')}
          className="flex-1 min-w-[200px] px-3 py-2 text-xs border border-slate-200 rounded-lg bg-[#F8FAFC] focus:bg-white min-h-[38px]"
        />
        <select
          value={dateMode}
          onChange={(e) => {
            setDateMode(e.target.value as typeof dateMode);
            setPage(1);
          }}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white min-h-[38px]"
        >
          <option value="all">{tr('All Dates')}</option>
          <option value="today">{tr('Today Only')}</option>
          <option value="custom">{tr('Pick Date')}</option>
        </select>
        {dateMode === 'custom' && (
          <input
            type="date"
            value={customDate}
            onChange={(e) => {
              setCustomDate(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg bg-white min-h-[38px]"
          />
        )}
        <select
          value={filterClass}
          onChange={(e) => {
            setFilterClass(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white min-h-[38px] max-w-[200px]"
        >
          <option value="All">{tr('All Classes')}</option>
          {db.classes.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
        <select
          value={filterStatus}
          onChange={(e) => {
            setFilterStatus(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white min-h-[38px]"
        >
          <option value="All">{tr('All Statuses')}</option>
          <option value="present">{tr('Present')}</option>
          <option value="late">{tr('Late')}</option>
          <option value="absent">{tr('Absent')}</option>
          <option value="excused">{tr('Excused')}</option>
        </select>
        <select
          value={filterMethod}
          onChange={(e) => {
            setFilterMethod(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white min-h-[38px]"
        >
          <option value="All">{tr('All Methods')}</option>
          {['QR', 'Barcode', 'RFID', 'NFC', 'Manual'].map((m) => (
            <option key={m} value={m}>{tr(m)}</option>
          ))}
        </select>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          title="No attendance records found"
          description="Try adjusting your filters or use the Live Attendance Scanner to start recording check-ins."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-5">
          <div className="overflow-x-auto max-h-[65vh] overflow-y-auto thin-scroll">
            <table className="w-full text-left text-sm min-w-[740px]">
              <thead className="sticky top-0 bg-white z-10 shadow-[0_1px_0_0_#e2e8f0]">
                <tr className="text-xs text-[#64748B]">
                  <th className="py-2.5 pr-3 font-semibold">{tr('Date / Time')}</th>
                  <th className="py-2.5 pr-3 font-semibold">{tr('Student')}</th>
                  <th className="py-2.5 pr-3 font-semibold">{tr('Class')}</th>
                  <th className="py-2.5 pr-3 font-semibold">{tr('Method')}</th>
                  <th className="py-2.5 pr-3 font-semibold">{tr('Station')}</th>
                  <th className="py-2.5 pr-3 text-right font-semibold">{tr('Status')}</th>
                  <th className="py-2.5 text-right font-semibold w-10">{tr('Del')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginated.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2.5 pr-3 font-mono-num text-xs whitespace-nowrap">{a.date} {a.time}</td>
                    <td className="py-2.5 pr-3 text-xs font-medium" style={{ color: 'var(--theme-primary)' }}>
                      {studentById.get(a.studentId)?.name ?? a.studentId}
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-[#475569]">{classById.get(a.classId)?.title ?? a.classId}</td>
                    <td className="py-2.5 pr-3 text-xs text-[#64748B]">{tr(a.method)}</td>
                    <td className="py-2.5 pr-3 text-xs text-[#64748B]">{tr(a.station)}</td>
                    <td className="py-2.5 pr-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleStatus(a.id, a.status)}
                        title={tr('Click to cycle status')}
                        className="hover:underline py-1 px-2 rounded"
                      >
                        <StatusLabel status={a.status} />
                      </button>
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => removeRecord(a.id)}
                        title={tr('Remove record')}
                        aria-label={tr('Remove record')}
                        className="p-1 text-slate-400 hover:text-[#DC2626] rounded hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={safePage}
            pageSize={pageSize}
            total={rows.length}
            onPageChange={setPage}
            pageSizeOptions={[25, 50, 100]}
            onPageSizeChange={setPageSize}
          />
        </div>
      )}
    </div>
  );
};
