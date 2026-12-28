import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Camera,
  CameraOff,
  CheckCircle2,
  History,
  Printer,
  ScanLine,
  Search,
  Ticket,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../../data/dataService';
import {
  buildMonthPaymentLookupMap,
  checkDuplicateAttendance,
  checkDuplicateMonthlyPayment,
  deriveInstitutionIdPrefix,
  deriveInvoiceStatus,
  findActiveGatePass,
  formatLkr,
  generateNextReceiptNo,
  getSriLankaDate,
  getSriLankaTime,
  isStudentEnrolledInClass,
  matchesStudentSearch,
  resolveStudentByCodeOrShortNumber,
} from '../../utils/logic';
import { playScanSound, unlockScanAudio } from '../../utils/sound';
import type { AttendanceRecord, ClassItem, Payment, Student } from '../../types';
import { Avatar, EmptyState, Modal, StatusLabel } from '../ui/SharedUI';
import { MyClassReceiptLogo } from '../ui/StudentIdCard';

export const QrPaymentModule: React.FC = () => {
  const {
    db,
    updateDb,
    flushCloudSyncNow,
    pushToast,
    setDashboardSection,
    soundMuted: muted,
    autoPrintReceipts: autoPrint,
    markAttendanceOnPayment: alsoMarkAttendance,
    tr,
  } = useApp();

  const today = getSriLankaDate();
  const [billingMonth, setBillingMonth] = useState(() => today.slice(0, 7));
  const [payMethod, setPayMethod] = useState<Payment['method']>('Cash');
  const receiptFormat: '58mm' | '80mm' | 'A4' = db.settings.defaultReceiptFormat || '80mm';

  const [manualInput, setManualInput] = useState('');
  const [lookupQuery, setLookupQuery] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [showOtherClasses, setShowOtherClasses] = useState(false);
  const [customAmounts, setCustomAmounts] = useState<Record<string, string>>({});
  const [receiptToPrint, setReceiptToPrint] = useState<Payment | null>(null);
  const [voidTarget, setVoidTarget] = useState<Payment | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidBusy, setVoidBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'warning' | 'error';
    title: string;
    subtitle?: string;
  } | null>(null);

  const [lastPaidConfirm, setLastPaidConfirm] = useState<{
    payment: Payment;
    studentName: string;
    classTitle: string;
  } | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [detectorSupported, setDetectorSupported] = useState(true);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanIntervalRef = useRef<number | null>(null);
  const isDetectingRef = useRef(false);
  const scanInputRef = useRef<HTMLInputElement | null>(null);
  const studentCardRef = useRef<HTMLDivElement | null>(null);
  const lastDecodedRef = useRef<{ code: string; ts: number }>({ code: '', ts: 0 });
  const submittingRef = useRef<Set<string>>(new Set());

  const activeBranchCode = deriveInstitutionIdPrefix(db.settings);

  const studentById = useMemo(() => {
    const map = new Map<string, Student>();
    for (const s of db.students) map.set(s.id, s);
    return map;
  }, [db.students]);

  const classById = useMemo(() => {
    const map = new Map<string, ClassItem>();
    for (const c of db.classes) map.set(c.id, c);
    return map;
  }, [db.classes]);

  const teacherById = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of db.teachers) map.set(t.id, t.name);
    return map;
  }, [db.teachers]);

  const monthPaymentMap = useMemo(
    () => buildMonthPaymentLookupMap(db.payments, billingMonth),
    [db.payments, billingMonth],
  );

  const todayPayments = useMemo(
    () => db.payments.filter((p) => p.date === today && p.status === 'completed'),
    [db.payments, today],
  );

  const todayTotal = useMemo(
    () => todayPayments.reduce((sum, p) => sum + p.amount, 0),
    [todayPayments],
  );

  const activeStudent = selectedStudentId ? studentById.get(selectedStudentId) ?? null : null;

  const enrolledClasses = useMemo(() => {
    if (!activeStudent) return [];
    const ids = new Set(activeStudent.enrolledClassIds);
    return db.classes.filter((c) => ids.has(c.id));
  }, [db.classes, activeStudent]);

  const otherClasses = useMemo(() => {
    if (!activeStudent) return [];
    const ids = new Set(activeStudent.enrolledClassIds);
    return db.classes.filter((c) => !ids.has(c.id));
  }, [db.classes, activeStudent]);

  const activeStudentPayments = useMemo(() => {
    if (!activeStudent) return [];
    const norm = activeStudent.id.trim().toUpperCase();
    return db.payments
      .filter((p) => p.studentId.trim().toUpperCase() === norm && p.status === 'completed')
      .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
  }, [activeStudent, db.payments]);

  const lastPaymentByClass = useMemo(() => {
    const map = new Map<string, Payment>();
    for (const p of activeStudentPayments) {
      if (p.classId && !map.has(p.classId)) {
        map.set(p.classId, p);
      }
    }
    return map;
  }, [activeStudentPayments]);

  const enrolledSummary = useMemo(() => {
    if (!activeStudent) {
      return { isFree: false, paidCount: 0, unpaidClasses: [] as ClassItem[], unpaidPayable: [] as ClassItem[], totalDue: 0 };
    }
    const discountPct = Math.min(100, Math.max(0, activeStudent.scholarshipDiscountPercent || 0));
    const isFree = Boolean(activeStudent.freeCard || discountPct >= 100);
    if (isFree) {
      return { isFree: true, paidCount: enrolledClasses.length, unpaidClasses: [], unpaidPayable: [], totalDue: 0 };
    }
    let paidCount = 0;
    const unpaidClasses: ClassItem[] = [];
    const unpaidPayable: ClassItem[] = [];
    let totalDue = 0;
    for (const cls of enrolledClasses) {
      if (monthPaymentMap.has(`${activeStudent.id}::${cls.id}`)) {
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
  }, [activeStudent, enrolledClasses, monthPaymentMap]);

  const quickLookupStudents = useMemo(() => {
    const q = lookupQuery.trim();
    if (!q) return [];
    return db.students.filter((s) => matchesStudentSearch(s, q)).slice(0, 12);
  }, [db.students, lookupQuery]);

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

  // Attach MediaStream to <video> after cameraActive mounts it (prevents blue/blank screen)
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

  const resolveStudent = useCallback(
    (raw: string): Student | undefined => {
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

  const notify = useCallback(
    (tone: 'success' | 'warning' | 'error', title: string, subtitle?: string) => {
      playScanSound(tone, muted);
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

  const processScan = useCallback(
    (raw: string) => {
      const clean = raw.trim();
      if (!clean) return;
      const student = resolveStudent(clean);
      if (!student) {
        notify('error', tr('Unrecognized Card / ID'), clean);
        pushToast('Unrecognized student identifier.', 'error');
        return;
      }
      setSelectedStudentId(student.id);
      setShowOtherClasses(student.enrolledClassIds.length === 0);
      setManualInput('');

      const enrolled = db.classes.filter((c) => student.enrolledClassIds.includes(c.id));
      const isFree = Boolean(student.freeCard || student.scholarshipDiscountPercent >= 100);
      const unpaidCount = isFree
        ? 0
        : enrolled.filter((c) => !monthPaymentMap.has(`${student.id}::${c.id}`)).length;

      notify(
        isFree || unpaidCount === 0 ? 'success' : 'warning',
        `${student.name} (${student.id})`,
        isFree
          ? tr('Free Card — no need to pay.')
          : unpaidCount === 0
          ? `${tr('All classes PAID for')} ${billingMonth}.`
          : `${unpaidCount} ${tr(unpaidCount === 1 ? 'class NOT PAID for' : 'classes NOT PAID for')} ${billingMonth}.`,
      );
      window.setTimeout(() => {
        studentCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (!cameraActive) scanInputRef.current?.focus();
      }, 90);
    },
    [billingMonth, cameraActive, db.classes, monthPaymentMap, notify, pushToast, resolveStudent, tr],
  );

  const collectClassFee = (student: Student, cls: ClassItem) => {
    if (student.freeCard || student.scholarshipDiscountPercent >= 100) {
      notify('warning', tr('Free Card student (fee waived)'), `${student.name} · ${cls.title}`);
      return;
    }

    const discountPct = Math.min(100, Math.max(0, student.scholarshipDiscountPercent || 0));
    const baseAmount = cls.monthlyFee > 0 ? cls.monthlyFee : Number(customAmounts[cls.id] || 0);
    if (!Number.isFinite(baseAmount) || baseAmount <= 0) {
      notify('error', tr('Enter a valid amount (LKR)'), cls.title);
      return;
    }
    const netAmount = Math.max(0, Math.round(baseAmount * (1 - discountPct / 100)));
    const discountAmt = baseAmount - netAmount;

    const lockKey = `${student.id}:${cls.id}:${billingMonth}`;
    if (submittingRef.current.has(lockKey)) return;
    if (
      monthPaymentMap.has(`${student.id}::${cls.id}`) ||
      checkDuplicateMonthlyPayment(db.payments, student.id, cls.id, billingMonth)
    ) {
      notify('warning', tr('Already paid for this month'), `${student.name} · ${cls.title}`);
      return;
    }

    submittingRef.current.add(lockKey);
    const slToday = getSriLankaDate();
    const nowTime = getSriLankaTime();
    let createdPayment: Payment | null = null;

    updateDb((prev) => {
      if (checkDuplicateMonthlyPayment(prev.payments, student.id, cls.id, billingMonth)) {
        return prev;
      }

      const receiptNo = generateNextReceiptNo(prev.payments, 'REC');
      const payment: Payment = {
        id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        receiptNo,
        studentId: student.id,
        classId: cls.id,
        category: 'Monthly',
        month: billingMonth,
        amount: netAmount,
        discount: discountAmt,
        method: payMethod,
        status: 'completed',
        cashierName: 'Owner',
        branchId: student.branchId || cls.branchId || prev.branches[0]?.id || '',
        date: slToday,
        time: nowTime,
        note: 'QR Payment Counter',
      };
      createdPayment = payment;

      let nextAttendance = prev.attendance;
      if (
        alsoMarkAttendance &&
        isStudentEnrolledInClass(student, cls.id) &&
        !checkDuplicateAttendance(prev.attendance, student.id, cls.id, slToday)
      ) {
        const att: AttendanceRecord = {
          id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          studentId: student.id,
          classId: cls.id,
          date: slToday,
          time: nowTime,
          status: 'present',
          method: cameraActive ? 'QR' : 'Manual',
          station: 'QR Payment Counter',
        };
        nextAttendance = [att, ...prev.attendance];
      }

      return {
        ...prev,
        payments: [payment, ...prev.payments],
        attendance: nextAttendance,
      };
    });

    window.setTimeout(() => submittingRef.current.delete(lockKey), 600);

    if (createdPayment) {
      const saved = createdPayment as Payment;
      setReceiptToPrint(saved);
      setLastPaidConfirm({
        payment: saved,
        studentName: student.name,
        classTitle: cls.title,
      });
      setCustomAmounts((prev) => ({ ...prev, [cls.id]: '' }));
      playScanSound('payment', muted);
      setFeedback({
        tone: 'success',
        title: `${tr('PAID')} ${formatLkr(saved.amount)} (${saved.receiptNo})`,
        subtitle: `${student.name} · ${cls.title}${alsoMarkAttendance && isStudentEnrolledInClass(student, cls.id) ? ` · ${tr('Attendance marked')}` : ''}`,
      });
      void flushCloudSyncNow().then((ok) => {
        if (!ok) {
          pushToast(`Receipt ${saved.receiptNo} saved locally. Cloud sync pending.`, 'error');
        }
      });
      pushToast(`Collected ${formatLkr(saved.amount)} (${saved.receiptNo}) via ${payMethod}.`, 'success');
      if (autoPrint) {
        window.setTimeout(() => window.print(), 260);
      }
    } else {
      notify('warning', tr('Already paid for this month'), `${student.name} · ${cls.title}`);
    }
  };

  const collectAllClassFees = (student: Student, classList: ClassItem[]) => {
    if (student.freeCard || student.scholarshipDiscountPercent >= 100) return;
    const discountPct = Math.min(100, Math.max(0, student.scholarshipDiscountPercent || 0));
    const eligible = classList.filter(
      (c) =>
        c.monthlyFee > 0 &&
        !monthPaymentMap.has(`${student.id}::${c.id}`) &&
        !checkDuplicateMonthlyPayment(db.payments, student.id, c.id, billingMonth),
    );
    if (eligible.length === 0) return;

    const batchKey = `batch:${student.id}:${billingMonth}`;
    if (submittingRef.current.has(batchKey)) return;
    submittingRef.current.add(batchKey);

    const slToday = getSriLankaDate();
    const nowTime = getSriLankaTime();
    const createdPayments: Payment[] = [];

    updateDb((prev) => {
      let runningPayments = [...prev.payments];
      let nextAttendance = [...prev.attendance];

      for (const cls of eligible) {
        if (checkDuplicateMonthlyPayment(runningPayments, student.id, cls.id, billingMonth)) continue;
        const baseAmount = cls.monthlyFee;
        const netAmount = Math.max(0, Math.round(baseAmount * (1 - discountPct / 100)));
        const receiptNo = generateNextReceiptNo(runningPayments, 'REC');
        const payment: Payment = {
          id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          receiptNo,
          studentId: student.id,
          classId: cls.id,
          category: 'Monthly',
          month: billingMonth,
          amount: netAmount,
          discount: baseAmount - netAmount,
          method: payMethod,
          status: 'completed',
          cashierName: 'Owner',
          branchId: student.branchId || cls.branchId || prev.branches[0]?.id || '',
          date: slToday,
          time: nowTime,
          note: 'QR Payment Counter (Pay All)',
        };
        runningPayments = [payment, ...runningPayments];
        createdPayments.push(payment);

        if (
          alsoMarkAttendance &&
          isStudentEnrolledInClass(student, cls.id) &&
          !checkDuplicateAttendance(nextAttendance, student.id, cls.id, slToday)
        ) {
          nextAttendance = [
            {
              id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              studentId: student.id,
              classId: cls.id,
              date: slToday,
              time: nowTime,
              status: 'present',
              method: cameraActive ? 'QR' : 'Manual',
              station: 'QR Payment Counter',
            },
            ...nextAttendance,
          ];
        }
      }

      return { ...prev, payments: runningPayments, attendance: nextAttendance };
    });

    window.setTimeout(() => submittingRef.current.delete(batchKey), 700);

    if (createdPayments.length > 0) {
      const totalCollected = createdPayments.reduce((sum, p) => sum + p.amount, 0);
      const lastPay = createdPayments[createdPayments.length - 1];
      setReceiptToPrint(lastPay);
      setLastPaidConfirm({
        payment: { ...lastPay, amount: totalCollected },
        studentName: student.name,
        classTitle: `${createdPayments.length} ${tr('classes paid')}`,
      });
      playScanSound('payment', muted);
      setFeedback({
        tone: 'success',
        title: `${tr('PAID ALL')} ${formatLkr(totalCollected)}`,
        subtitle: `${student.name} · ${createdPayments.length} ${tr('classes')}`,
      });
      void flushCloudSyncNow().then((ok) => {
        if (!ok) pushToast('Payments saved locally. Cloud sync pending.', 'error');
      });
      pushToast(`Collected ${formatLkr(totalCollected)} for ${createdPayments.length} classes.`, 'success');
    }
  };

  const confirmVoidPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidTarget || voidBusy) return;
    const reason = voidReason.trim();
    if (!reason) {
      pushToast('Enter a reason before revoking this receipt.', 'error');
      return;
    }
    const target = voidTarget;
    const nowStamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    setVoidBusy(true);
    try {
      updateDb((prev) => ({
        ...prev,
        payments: prev.payments.map((p) =>
          p.id === target.id
            ? {
                ...p,
                status: 'refunded',
                revokedAt: nowStamp,
                revokedBy: 'Centre Owner',
                revokeReason: reason,
              }
            : p,
        ),
        invoices: target.invoiceId
          ? prev.invoices.map((inv) => {
              if (inv.id !== target.invoiceId) return inv;
              const nextPaid = Math.max(0, inv.paidAmount - target.amount);
              const nextDiscount = Math.max(0, inv.discount - target.discount);
              return {
                ...inv,
                paidAmount: nextPaid,
                discount: nextDiscount,
                status:
                  inv.status === 'revoked'
                    ? 'revoked'
                    : deriveInvoiceStatus(inv.amount, nextDiscount, nextPaid, inv.status === 'overdue'),
              };
            })
          : prev.invoices,
        auditLogs: [
          {
            id: `aud-${Date.now()}`,
            actor: 'Centre Owner',
            role: 'Owner',
            action: 'Revoked / refunded receipt',
            target: `${target.receiptNo} (${formatLkr(target.amount)}) — ${reason}`,
            timestamp: nowStamp,
          },
          ...prev.auditLogs,
        ],
      }));
      if (receiptToPrint?.id === target.id) {
        setReceiptToPrint(null);
      }
      setVoidTarget(null);
      setVoidReason('');
      const saved = await flushCloudSyncNow();
      pushToast(
        saved
          ? `Receipt ${target.receiptNo} revoked & saved to cloud.`
          : `Receipt ${target.receiptNo} revoked locally. Cloud sync failed.`,
        saved ? 'warning' : 'error',
      );
    } finally {
      setVoidBusy(false);
    }
  };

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
              processScan(val);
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
      setCameraError(tr('Camera permission denied or unavailable. Allow camera access and tap Turn Camera On.'));
    }
  };

  if (db.classes.length === 0 || db.students.length === 0) {
    return (
      <div className="space-y-6 animate-view-in">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--theme-primary)' }}>
            {tr('QR Payment Scanner')}
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            {tr('Scan a student QR card or enter an ID to collect monthly class fees and print receipts.')}
          </p>
        </div>
        <EmptyState
          title={db.classes.length === 0 ? 'Create a class first' : 'Register students first'}
          description="You need at least one class and one registered student before collecting QR payments."
          actionLabel={db.classes.length === 0 ? 'Go to Classes' : 'Go to Students'}
          onAction={() => setDashboardSection(db.classes.length === 0 ? 'classes' : 'students')}
        />
      </div>
    );
  }

  const renderClassFeeRow = (cls: ClassItem, student: Student, enrolled: boolean) => {
    const existingPay = monthPaymentMap.get(`${student.id}::${cls.id}`);
    const lastPay = lastPaymentByClass.get(cls.id);
    const teacherName = cls.teacherId ? teacherById.get(cls.teacherId) : '';
    const isFree = Boolean(student.freeCard || student.scholarshipDiscountPercent >= 100);
    const discountPct = Math.min(100, Math.max(0, student.scholarshipDiscountPercent || 0));
    const netMonthly = cls.monthlyFee > 0 ? Math.max(0, Math.round(cls.monthlyFee * (1 - discountPct / 100))) : 0;
    const isCustomFee = cls.monthlyFee <= 0;
    const classPass = findActiveGatePass(student, cls.id, today);

    const cardTone = isFree
      ? 'border-indigo-200 bg-indigo-50/60'
      : existingPay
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
              {existingPay ? (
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
            <p className={`text-lg sm:text-xl font-black font-mono-num leading-none ${existingPay ? 'text-emerald-800' : isFree ? 'text-indigo-800' : 'text-rose-900'}`}>
              {isFree ? tr('FREE') : isCustomFee ? tr('Custom') : formatLkr(existingPay ? existingPay.amount : netMonthly)}
            </p>
            <p className="text-[11px] font-mono-num text-[#64748B] mt-1">{billingMonth}</p>
          </div>
        </div>

        {/* Simple payment history line for this exact class */}
        {existingPay ? (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-200/80">
            <p className="text-xs font-semibold text-emerald-900 font-mono-num">
              {tr('Paid on')} {existingPay.date} · {existingPay.receiptNo}
            </p>
            <button
              type="button"
              onClick={() => {
                setReceiptToPrint(existingPay);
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
                onClick={() => {
                  unlockScanAudio();
                  collectClassFee(student, cls);
                }}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 text-base font-black rounded-xl min-h-[52px] bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm whitespace-nowrap"
              >
                <Wallet className="w-5 h-5" />
                {isCustomFee ? tr('PAY NOW') : `${tr('PAY')} ${formatLkr(netMonthly)}`}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5 animate-view-in">
      {/* Hidden print receipt block */}
      {receiptToPrint && (() => {
        const st = studentById.get(receiptToPrint.studentId);
        const cls = receiptToPrint.classId ? classById.get(receiptToPrint.classId) : undefined;
        const sizeClass = receiptFormat === '80mm' ? 'receipt-80mm' : receiptFormat === 'A4' ? 'max-w-lg border border-slate-300 p-8' : 'receipt-58mm';
        return (
          <div className={`hidden print:block p-4 mx-auto text-[#111] ${sizeClass}`}>
            <div className="text-center border-b border-dashed border-black pb-2">
              <p className="font-bold text-sm">{db.settings.name}</p>
              {db.settings.institutionCode && <p className="text-[10px] font-mono">{tr('Institute ID')}: {db.settings.institutionCode}</p>}
              {db.settings.phone && <p className="text-[10px]">{db.settings.phone}</p>}
              <p className="text-[10px] font-semibold mt-0.5">{tr('PAYMENT RECEIPT')}</p>
            </div>
            <div className="py-2 space-y-1 text-[11px] border-b border-dashed border-black">
              <div className="flex justify-between"><span>{tr('Receipt')}:</span><strong>{receiptToPrint.receiptNo}</strong></div>
              <div className="flex justify-between"><span>{tr('Date')}:</span><span>{receiptToPrint.date} {receiptToPrint.time}</span></div>
              <div className="flex justify-between"><span>{tr('Student')}:</span><span>{st?.name || receiptToPrint.studentId}</span></div>
              <div className="flex justify-between"><span>{tr('Student ID')}:</span><span className="font-mono">{receiptToPrint.studentId}</span></div>
              <div className="flex justify-between"><span>{tr('Class')}:</span><span>{cls?.title || ''}</span></div>
              <div className="flex justify-between"><span>{tr('Month')}:</span><span>{receiptToPrint.month}</span></div>
              <div className="flex justify-between"><span>{tr('Method')}:</span><span>{tr(receiptToPrint.method)}</span></div>
              {receiptToPrint.discount > 0 && (
                <div className="flex justify-between"><span>{tr('Discount')}:</span><span>-{formatLkr(receiptToPrint.discount)}</span></div>
              )}
            </div>
            <div className="py-2 flex justify-between font-bold text-sm border-b border-dashed border-black">
              <span>{tr('TOTAL PAID')}:</span>
              <span>{formatLkr(receiptToPrint.amount)}</span>
            </div>
            <div className="pt-2 mt-1">
              <MyClassReceiptLogo compact monochrome />
            </div>
          </div>
        );
      })()}

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 no-print">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0F172A]">
            {tr('QR Payment Scanner')}
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            {tr('Scan QR or enter ID to collect monthly fees.')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-mono-num">
            <span className="text-[#64748B] mr-1">{tr('Today')}:</span>
            <strong className="text-[#15803D]">{formatLkr(todayTotal)}</strong>
          </div>
          <button
            type="button"
            onClick={() => setDashboardSection('pos')}
            className="px-3 py-1.5 text-xs font-bold border border-slate-300 bg-white rounded-xl hover:bg-slate-50 whitespace-nowrap min-h-[34px] text-[#0F172A]"
          >
            {tr('Full POS')}
          </button>
        </div>
      </div>

      {/* Bold Payment Received Confirmation Card */}
      {lastPaidConfirm && (
        <div className="no-print rounded-2xl border-2 border-emerald-500 bg-emerald-50 p-4 sm:p-5 space-y-3 shadow-sm">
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
                {activeStudent && (
                  <p className="text-xs font-extrabold mt-0.5 text-emerald-800">
                    {enrolledSummary.unpaidClasses.length === 0
                      ? tr('All classes are now PAID!')
                      : `${enrolledSummary.unpaidClasses.length} ${tr(enrolledSummary.unpaidClasses.length === 1 ? 'more class left to pay' : 'more classes left to pay')}`}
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
                scanInputRef.current?.focus();
              }}
              className="min-h-[48px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm inline-flex items-center justify-center gap-2"
            >
              <ScanLine className="w-4 h-4" />
              {tr('Scan Next Student')}
            </button>
          </div>
        </div>
      )}

      {/* Feedback Banner */}
      {feedback && !lastPaidConfirm && (
        <div
          className={`no-print rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 ${
            feedback.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-[#14532D]'
              : feedback.tone === 'warning'
              ? 'bg-amber-50 border-amber-200 text-[#78350F]'
              : 'bg-red-50 border-red-200 text-[#7F1D1D]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {feedback.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[#15803D]" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <div className="min-w-0">
              <p className="text-xs font-bold truncate">{feedback.title}</p>
              {feedback.subtitle && <p className="text-[11px] opacity-85 truncate">{feedback.subtitle}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label={tr('Dismiss')}
            className="p-1 rounded hover:bg-black/5 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        {/* LEFT: Compact Controls + Scanner + Lookup */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-5 space-y-3.5 shadow-xs">
            {/* Compact Row 1: Month + Payment Method */}
            <div className="grid grid-cols-2 gap-2">
              <input
                type="month"
                aria-label={tr('Month')}
                value={billingMonth}
                onChange={(e) => setBillingMonth(e.target.value)}
                className="w-full min-w-0 px-2.5 py-2 text-xs font-mono-num font-semibold border border-slate-300 rounded-xl bg-white text-[#0F172A] min-h-[38px]"
              />
              <select
                aria-label={tr('Payment method')}
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as Payment['method'])}
                className="w-full min-w-0 px-2.5 py-2 text-xs font-semibold border border-slate-300 rounded-xl bg-white min-h-[38px]"
              >
                {(['Cash', 'Card', 'Bank Transfer'] as const).map((m) => (
                  <option key={m} value={m}>{tr(m)}</option>
                ))}
              </select>
            </div>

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

            {/* Live Camera Viewfinder */}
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

            {/* Compact inline scan / ID input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                processScan(manualInput);
              }}
              className="flex gap-2"
            >
              <div className="flex-1 min-w-0 flex items-stretch border border-slate-300 rounded-xl overflow-hidden bg-white focus-within:border-[var(--theme-accent)] focus-within:ring-2 focus-within:ring-[var(--theme-accent)]/15 min-h-[42px]">
                <span className="hidden xs:flex sm:flex px-2 items-center bg-slate-100 border-r border-slate-300 text-[10px] font-bold font-mono-num text-[#475569] shrink-0 select-none">
                  MC-{activeBranchCode}-
                </span>
                <input
                  ref={scanInputRef}
                  aria-label={tr('Student ID or QR Token')}
                  value={manualInput}
                  autoComplete="off"
                  autoCapitalize="characters"
                  enterKeyHint="go"
                  onChange={(e) => {
                    const val = e.target.value;
                    setManualInput(val);
                    const found = resolveStudent(val);
                    if (found) {
                      setSelectedStudentId(found.id);
                      if (found.enrolledClassIds.length === 0) setShowOtherClasses(true);
                    }
                  }}
                  placeholder={tr('0042 or scan QR...')}
                  className="flex-1 min-w-0 px-3 py-2 text-sm sm:text-xs font-mono-num focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="theme-accent-btn px-4 py-2 text-xs font-bold rounded-xl whitespace-nowrap min-h-[42px] shrink-0"
              >
                {tr('Load Fees')}
              </button>
            </form>

            {/* Quick Student Lookup — only shows students after typing */}
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#64748B]">{tr('Quick Student Lookup')}</p>
                {lookupQuery.trim() !== '' && (
                  <span className="text-[11px] font-mono-num text-[#64748B]">
                    {quickLookupStudents.length}
                  </span>
                )}
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={lookupQuery}
                  onChange={(e) => setLookupQuery(e.target.value)}
                  placeholder={tr('Search name, ID, or phone...')}
                  className="w-full pl-8 pr-8 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white min-h-[38px]"
                />
                {lookupQuery && (
                  <button
                    type="button"
                    onClick={() => setLookupQuery('')}
                    aria-label={tr('Clear search')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {lookupQuery.trim() === '' ? (
                <p className="text-[11px] text-[#64748B] text-center py-1.5">
                  {tr('Type a name, ID, or phone to search.')}
                </p>
              ) : quickLookupStudents.length === 0 ? (
                <p className="text-xs text-[#64748B] text-center py-2">
                  {tr('No matching students found.')}
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto thin-scroll">
                  {quickLookupStudents.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setSelectedStudentId(s.id);
                        setLookupQuery('');
                        setShowOtherClasses(s.enrolledClassIds.length === 0);
                      }}
                      className={`px-3 py-2 text-left border rounded-xl transition-colors min-h-[42px] ${
                        selectedStudentId === s.id
                          ? 'border-[var(--theme-accent)] bg-[var(--theme-accent-soft)]'
                          : 'bg-slate-50 border-slate-200 hover:border-[var(--theme-accent)]'
                      }`}
                    >
                      <p className="text-xs font-bold truncate text-[#0F172A]">{s.name}</p>
                      <p className="text-[10px] font-mono-num text-[#64748B] truncate">{s.id} · {s.enrolledClassIds.length} {tr('cls')}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Selected Student Fee Cards */}
          {activeStudent ? (
            <div ref={studentCardRef} className="bg-white border-2 border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 animate-view-in shadow-xs">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar src={activeStudent.photoUrl} name={activeStudent.name} size="lg" />
                  <div className="min-w-0">
                    <p className="text-lg font-extrabold truncate text-[#0F172A]">{activeStudent.name}</p>
                    <p className="text-xs font-mono-num font-semibold text-[#64748B] truncate">
                      {activeStudent.id} · {tr(activeStudent.grade)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedStudentId(null)}
                  aria-label={tr('Clear student')}
                  className="p-2 rounded-xl text-[#64748B] hover:bg-slate-100 shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Big Simple Status Summary */}
              {enrolledSummary.isFree ? (
                <div className="rounded-2xl border-2 border-indigo-300 bg-indigo-50 p-4 text-center">
                  <p className="text-base font-black text-indigo-900">{tr('FREE CARD — NO NEED TO PAY')}</p>
                  <p className="text-xs font-medium text-indigo-700 mt-0.5">{tr('This student can join all enrolled classes without paying.')}</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-3 text-center">
                    <p className="text-2xl font-black font-mono-num text-emerald-700 leading-none">{enrolledSummary.paidCount}</p>
                    <p className="text-xs font-black uppercase text-emerald-900 mt-1">{tr('PAID')}</p>
                  </div>
                  <div className={`rounded-2xl border-2 p-3 text-center ${enrolledSummary.unpaidClasses.length > 0 ? 'border-rose-300 bg-rose-50' : 'border-emerald-300 bg-emerald-50'}`}>
                    <p className={`text-2xl font-black font-mono-num leading-none ${enrolledSummary.unpaidClasses.length > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                      {enrolledSummary.unpaidClasses.length}
                    </p>
                    <p className={`text-xs font-black uppercase mt-1 ${enrolledSummary.unpaidClasses.length > 0 ? 'text-rose-900' : 'text-emerald-900'}`}>
                      {enrolledSummary.unpaidClasses.length > 0 ? tr('NOT PAID') : tr('ALL PAID')}
                    </p>
                  </div>
                </div>
              )}

              {/* One-tap Pay All button when 2+ unpaid fixed-fee classes */}
              {!enrolledSummary.isFree && enrolledSummary.unpaidPayable.length >= 2 && (
                <button
                  type="button"
                  onClick={() => {
                    unlockScanAudio();
                    collectAllClassFees(activeStudent, enrolledSummary.unpaidPayable);
                  }}
                  className="w-full min-h-[56px] px-5 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-base inline-flex items-center justify-center gap-2 shadow-sm"
                >
                  <Wallet className="w-5 h-5" />
                  {tr('PAY ALL')} ({enrolledSummary.unpaidPayable.length} {tr('classes')}) — {formatLkr(enrolledSummary.totalDue)}
                </button>
              )}

              {/* All Enrolled Classes */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-extrabold text-[#0F172A]">
                    {tr('All Classes')} ({enrolledClasses.length})
                  </p>
                  <span className="text-xs font-mono-num font-bold text-[#475569] bg-slate-100 px-2.5 py-1 rounded-lg">{billingMonth}</span>
                </div>
                {enrolledClasses.length === 0 ? (
                  <p className="text-sm text-[#64748B] bg-slate-50 border border-slate-200 rounded-xl p-4 text-center">
                    {tr('No classes for this student yet. Tap below to pick a class.')}
                  </p>
                ) : (
                  enrolledClasses.map((cls) => renderClassFeeRow(cls, activeStudent, true))
                )}
              </div>

              {/* Past Payments for this student */}
              <div className="pt-3 border-t border-slate-200 space-y-2.5">
                <p className="text-sm font-extrabold text-[#0F172A] flex items-center gap-1.5">
                  <History className="w-4 h-4 text-emerald-600" />
                  {tr('Past Payments')} ({activeStudentPayments.length})
                </p>
                {activeStudentPayments.length === 0 ? (
                  <p className="text-xs text-[#64748B] bg-slate-50 border border-slate-200 rounded-xl p-3 text-center">
                    {tr('No payments yet for this student.')}
                  </p>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto thin-scroll">
                    {activeStudentPayments.slice(0, 12).map((p) => {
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

              {otherClasses.length > 0 && (
                <div className="pt-2 border-t border-slate-100 space-y-2.5">
                  <button
                    type="button"
                    onClick={() => setShowOtherClasses((v) => !v)}
                    className="w-full py-2.5 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-[#334155] hover:bg-slate-100"
                  >
                    {showOtherClasses ? tr('Hide Other Classes') : `${tr('Show Other Classes')} (${otherClasses.length})`}
                  </button>
                  {showOtherClasses && (
                    <div className="space-y-2.5 max-h-72 overflow-y-auto thin-scroll">
                      {otherClasses.map((cls) => renderClassFeeRow(cls, activeStudent, false))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-6 text-center">
              <ScanLine className="w-8 h-8 mx-auto mb-2" style={{ color: 'var(--theme-accent)' }} />
              <p className="text-sm font-semibold" style={{ color: 'var(--theme-primary)' }}>
                {tr('Ready to collect fees')}
              </p>
              <p className="text-xs text-[#64748B] mt-1">
                {tr('Scan a student QR card, enter their ID, or pick a student above to view monthly fee status.')}
              </p>
            </div>
          )}
        </div>

        {/* RIGHT: Latest Receipt + Today's Payments */}
        <div className="lg:col-span-5 space-y-5">
          {receiptToPrint && (() => {
            const st = studentById.get(receiptToPrint.studentId);
            const cls = receiptToPrint.classId ? classById.get(receiptToPrint.classId) : undefined;
            return (
              <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold" style={{ color: 'var(--theme-primary)' }}>{tr('Latest Receipt')}</h2>
                  <button
                    type="button"
                    onClick={() => setReceiptToPrint(null)}
                    aria-label={tr('Close')}
                    className="p-1 text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="rounded-lg border border-dashed border-slate-300 bg-[#F8FAFC] p-3.5 text-xs space-y-1.5 font-mono-num">
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">{tr('Receipt')}</span>
                    <strong style={{ color: 'var(--theme-primary)' }}>{receiptToPrint.receiptNo}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">{tr('Student')}</span>
                    <span className="font-sans font-semibold text-[#0F172A] truncate ml-3">{st?.name || receiptToPrint.studentId}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">{tr('Class')}</span>
                    <span className="font-sans text-[#0F172A] truncate ml-3">{cls?.title || ''}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">{tr('Month')}</span>
                    <span>{receiptToPrint.month}</span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-bold text-[#15803D]">
                    <span>{tr('Total Paid')}</span>
                    <span>{formatLkr(receiptToPrint.amount)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="theme-accent-btn w-full inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold rounded-lg"
                >
                  <Printer className="w-4 h-4" /> {tr('Print Receipt')}
                </button>
              </div>
            );
          })()}

          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold" style={{ color: 'var(--theme-primary)' }}>{tr("Today's Payments")}</h2>
              <button
                type="button"
                onClick={() => setDashboardSection('payments')}
                className="text-xs font-semibold hover:underline"
                style={{ color: 'var(--theme-accent-ink)' }}
              >
                {tr('View all')} ({todayPayments.length})
              </button>
            </div>
            <ul className="divide-y divide-slate-100 text-xs max-h-[420px] overflow-y-auto thin-scroll">
              {todayPayments.length === 0 ? (
                <li className="py-6 text-center text-[#64748B]">{tr('No payments collected today.')}</li>
              ) : (
                todayPayments.slice(0, 25).map((p) => {
                  const st = studentById.get(p.studentId);
                  const cls = p.classId ? classById.get(p.classId) : undefined;
                  return (
                    <li key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold truncate" style={{ color: 'var(--theme-primary)' }}>
                          {st?.name ?? p.studentId}
                        </p>
                        <p className="text-[11px] text-[#64748B] truncate font-mono-num">
                          {p.receiptNo} · {cls?.title ?? ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono-num font-bold text-[#15803D]">{formatLkr(p.amount)}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setReceiptToPrint(p);
                            window.setTimeout(() => window.print(), 180);
                          }}
                          title={tr('Print receipt')}
                          className="p-1 text-slate-400 hover:text-[var(--theme-primary)]"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setVoidTarget(p);
                            setVoidReason('');
                          }}
                          title={tr('Revoke / Refund')}
                          className="p-1 text-slate-400 hover:text-[#DC2626]"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })
              )}
            </ul>
            {todayPayments.length > 0 && (
              <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-[#64748B]">{tr('Status')}</span>
                <StatusLabel status="paid" />
              </div>
            )}
          </div>
        </div>
      </div>

      <Modal
        open={Boolean(voidTarget)}
        onClose={() => {
          if (!voidBusy) setVoidTarget(null);
        }}
        title={tr('Revoke / Refund Receipt')}
        subtitle={tr('Requires a reason and immediately syncs the revocation to the cloud.')}
      >
        {voidTarget && (
          <form onSubmit={confirmVoidPayment} className="space-y-4">
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-950 space-y-1">
              <p className="font-bold font-mono-num">
                {voidTarget.receiptNo} · {formatLkr(voidTarget.amount)} ({tr(voidTarget.method)})
              </p>
              <p>
                {studentById.get(voidTarget.studentId)?.name ?? voidTarget.studentId} · {voidTarget.date} {voidTarget.time}
              </p>
              {voidTarget.invoiceId && (
                <p className="text-rose-800 font-medium">
                  {tr('Linked invoice')} {voidTarget.invoiceId} {tr('balance will be restored automatically.')}
                </p>
              )}
            </div>
            <label className="block">
              <span className="text-xs font-bold text-[#0F172A]">{tr('Reason for Revocation / Refund *')}</span>
              <input
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                required
                placeholder={tr('e.g., Wrong student scanned, duplicate collection')}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                disabled={voidBusy}
                onClick={() => setVoidTarget(null)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-xl"
              >
                {tr('Cancel')}
              </button>
              <button
                type="submit"
                disabled={voidBusy}
                className="px-4 py-2 text-xs font-bold rounded-xl bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50"
              >
                {voidBusy ? tr('Revoking...') : tr('Confirm Revoke / Refund')}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
