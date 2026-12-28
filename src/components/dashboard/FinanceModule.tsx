import React, { useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Download,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../../data/dataService';
import {
  buildMonthPaymentLookupMap,
  calculateInvoiceBalance,
  calculateLecturerPayout,
  checkDuplicateMonthlyPayment,
  deriveInstitutionIdPrefix,
  deriveInvoiceStatus,
  downloadCsv,
  formatLkr,
  generateNextInvoiceId,
  generateNextReceiptNo,
  getSriLankaDate,
  getSriLankaTime,
  matchesStudentSearch,
  resolveStudentByCodeOrShortNumber,
} from '../../utils/logic';
import type { FeePlan, Invoice, Payment } from '../../types';
import { EmptyState, Modal, Pagination, StatusLabel } from '../ui/SharedUI';
import { MyClassReceiptLogo } from '../ui/StudentIdCard';

interface PendingPaymentRequest {
  source: 'pos' | 'roster' | 'invoice';
  studentId: string;
  studentName: string;
  classId?: string;
  classTitle?: string;
  invoiceId?: string;
  category: string;
  month: string;
  amount: number;
  discount: number;
  method: Payment['method'];
  note: string;
}

export const FinanceModule: React.FC<{
  view: 'fees' | 'invoices' | 'payments' | 'pos' | 'receipts' | 'expenses' | 'payouts';
}> = ({ view }) => {
  const { db, updateDb, flushCloudSyncNow, pushToast, setDashboardSection, tr } = useApp();
  const today = getSriLankaDate();
  const currentMonth = today.slice(0, 7);

  const [posTab, setPosTab] = useState<'counter' | 'roster'>('counter');
  const [selectedStudentId, setSelectedStudentId] = useState(db.students[0]?.id ?? '');
  const [posSearch, setPosSearch] = useState('');
  const [posClassId, setPosClassId] = useState('');
  const [posMonth, setPosMonth] = useState(currentMonth);
  const [selectedCategory, setSelectedCategory] = useState('Monthly');
  const [amountInput, setAmountInput] = useState('');
  const [discountInput, setDiscountInput] = useState('0');
  const [method, setMethod] = useState<Payment['method']>('Cash');
  const receiptFormat: '58mm' | '80mm' | 'A4' = db.settings.defaultReceiptFormat || '80mm';
  const [activeReceiptId, setActiveReceiptId] = useState(db.payments[0]?.id ?? '');

  // Class Unpaid Roster state inside POS
  const [rosterClassId, setRosterClassId] = useState(db.classes[0]?.id ?? '');
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterFilter, setRosterFilter] = useState<'unpaid' | 'all' | 'paid' | 'free'>('unpaid');
  const [rosterPage, setRosterPage] = useState(1);
  const [rosterPageSize, setRosterPageSize] = useState(25);

  // Payment History state
  const [historySearch, setHistorySearch] = useState('');
  const [historyDateMode, setHistoryDateMode] = useState<'all' | 'today' | 'month' | 'custom'>('all');
  const [historyCustomDate, setHistoryCustomDate] = useState(today);
  const [historyClassFilter, setHistoryClassFilter] = useState('All');
  const [historyMethodFilter, setHistoryMethodFilter] = useState('All');
  const [historyStatusFilter, setHistoryStatusFilter] = useState('All');
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState(25);
  const [voidTarget, setVoidTarget] = useState<Payment | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidBusy, setVoidBusy] = useState(false);
  const [receiptPreviewModal, setReceiptPreviewModal] = useState<Payment | null>(null);

  // Secure Payment Verification Modal state
  const [pendingPayment, setPendingPayment] = useState<PendingPaymentRequest | null>(null);
  const [confirmMethod, setConfirmMethod] = useState<Payment['method']>('Cash');
  const [confirmRefNo, setConfirmRefNo] = useState('');
  const [confirmNote, setConfirmNote] = useState('');
  const [confirmVerified, setConfirmVerified] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Bill / Invoice Revocation state
  const [revokeInvoiceTarget, setRevokeInvoiceTarget] = useState<Invoice | null>(null);
  const [revokeInvoiceReason, setRevokeInvoiceReason] = useState('');
  const [revokeInvoiceBusy, setRevokeInvoiceBusy] = useState(false);

  // Expenses / Fee Plans / Invoices state
  const [expenseTitle, setExpenseTitle] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [feeName, setFeeName] = useState('');
  const [feeCategory, setFeeCategory] = useState<FeePlan['category']>('Monthly');
  const [feeAmount, setFeeAmount] = useState('');
  const [feeDesc, setFeeDesc] = useState('');

  const [invStudentId, setInvStudentId] = useState('');
  const [invClassId, setInvClassId] = useState('');
  const [invTitle, setInvTitle] = useState('');
  const [invAmount, setInvAmount] = useState('');
  const [invSearch, setInvSearch] = useState('');
  const [invStatusFilter, setInvStatusFilter] = useState('All');
  const [invPage, setInvPage] = useState(1);
  const [invPageSize, setInvPageSize] = useState(25);

  // O(1) lookup maps for large-scale performance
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

  const posMonthPaymentMap = useMemo(
    () => buildMonthPaymentLookupMap(db.payments, posMonth),
    [db.payments, posMonth],
  );

  const invoiceDueByStudent = useMemo(() => {
    const map = new Map<string, number>();
    for (const inv of db.invoices) {
      const bal = calculateInvoiceBalance(inv);
      if (bal > 0) map.set(inv.studentId, (map.get(inv.studentId) ?? 0) + bal);
    }
    return map;
  }, [db.invoices]);

  const activeStudentId = studentById.has(selectedStudentId)
    ? selectedStudentId
    : (db.students[0]?.id ?? '');
  const activeStudent = studentById.get(activeStudentId) ?? null;
  const activeReceipt = db.payments.find((p) => p.id === activeReceiptId) ?? db.payments[0];
  const studentInvoices = useMemo(
    () => db.invoices.filter((i) => i.studentId === activeStudentId),
    [db.invoices, activeStudentId],
  );
  const totalStudentDue = invoiceDueByStudent.get(activeStudentId) ?? 0;

  const isDuplicateMonthlyClassPayment = Boolean(
    activeStudentId &&
      posClassId &&
      selectedCategory === 'Monthly' &&
      posMonthPaymentMap.has(`${activeStudentId}::${posClassId}`),
  );

  // Searchable top matching students for POS (scales to 2,000+ students cleanly)
  const posStudentMatches = useMemo(() => {
    const q = posSearch.trim();
    if (!q) return db.students.slice(0, 12);
    return db.students.filter((s) => matchesStudentSearch(s, q)).slice(0, 18);
  }, [db.students, posSearch]);

  const openPaymentVerification = (req: PendingPaymentRequest) => {
    setPendingPayment(req);
    setConfirmMethod(req.method);
    setConfirmRefNo('');
    setConfirmNote(req.note);
    setConfirmVerified(false);
  };

  const commitVerifiedPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingPayment || !confirmVerified || confirmBusy) return;
    const req = pendingPayment;
    const student = studentById.get(req.studentId);
    setConfirmBusy(true);
    let created: Payment | null = null;
    let blockedDuplicate = false;

    try {
      updateDb((prev) => {
        if (
          req.classId &&
          req.category === 'Monthly' &&
          checkDuplicateMonthlyPayment(prev.payments, req.studentId, req.classId, req.month)
        ) {
          blockedDuplicate = true;
          return prev;
        }
        const receiptNo = generateNextReceiptNo(prev.payments, 'REC');
        const newPay: Payment = {
          id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          receiptNo,
          studentId: req.studentId,
          invoiceId: req.invoiceId,
          classId: req.classId,
          category: req.category,
          month: req.month,
          amount: req.amount,
          discount: req.discount,
          method: confirmMethod,
          ...(confirmRefNo.trim() ? { referenceNo: confirmRefNo.trim() } : {}),
          verifiedBy: 'Centre Owner',
          status: 'completed',
          cashierName: 'Centre Owner',
          branchId: student?.branchId ?? prev.branches[0]?.id ?? '',
          date: today,
          time: getSriLankaTime(),
          note: confirmNote.trim() || req.note,
        };
        created = newPay;

        return {
          ...prev,
          payments: [newPay, ...prev.payments],
          invoices: req.invoiceId
            ? prev.invoices.map((inv) => {
                if (inv.id !== req.invoiceId) return inv;
                const nextPaid = inv.paidAmount + req.amount;
                const nextDiscount = inv.discount + req.discount;
                return {
                  ...inv,
                  paidAmount: nextPaid,
                  discount: nextDiscount,
                  status: deriveInvoiceStatus(inv.amount, nextDiscount, nextPaid, inv.status === 'overdue'),
                };
              })
            : prev.invoices,
          auditLogs: [
            {
              id: `aud-${Date.now()}`,
              actor: 'Centre Owner',
              role: 'Owner',
              action: 'Verified & recorded payment',
              target: `${receiptNo} · ${req.studentName} · ${formatLkr(req.amount)}${confirmRefNo.trim() ? ` (Ref: ${confirmRefNo.trim()})` : ''}`,
              timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
            },
            ...prev.auditLogs,
          ],
          deliveryLogs:
            prev.settings.smsPaymentEnabled && student
              ? [
                  {
                    id: `log-${Date.now()}`,
                    channel: 'SMS',
                    recipient: student.parentPhone,
                    studentName: student.name,
                    category: 'Payment',
                    language: 'en',
                    message: `Received ${formatLkr(req.amount)} for ${req.category} (${req.month}). Receipt #${receiptNo}.`,
                    status: 'simulated_sent',
                    timestamp: `${newPay.date} ${newPay.time}`,
                  },
                  ...prev.deliveryLogs,
                ]
              : prev.deliveryLogs,
        };
      });

      if (blockedDuplicate) {
        pushToast('This student already paid for the selected class and month.', 'warning');
        setPendingPayment(null);
        return;
      }

      if (created) {
        const c = created as Payment;
        setActiveReceiptId(c.id);
        if (req.source === 'pos') {
          setAmountInput('');
          setDiscountInput('0');
        }
        setPendingPayment(null);
        const saved = await flushCloudSyncNow();
        if (saved) {
          pushToast(`Verified payment ${c.receiptNo} (${formatLkr(c.amount)}) saved to cloud.`, 'success');
        } else {
          pushToast(`Receipt ${c.receiptNo} saved locally. Cloud sync failed — check connection.`, 'error');
        }
      }
    } finally {
      setConfirmBusy(false);
    }
  };

  const recordQuickClassPayment = (studentId: string, classId: string, payMonthVal = posMonth) => {
    const student = studentById.get(studentId);
    const cls = classById.get(classId);
    if (!student || !cls) return;
    if (student.freeCard) {
      pushToast(`${student.name} holds a Free Card (monthly fee waived).`, 'info');
      return;
    }
    if (cls.monthlyFee <= 0) {
      setSelectedStudentId(student.id);
      setPosClassId(cls.id);
      setPosTab('counter');
      pushToast('Enter a custom fee amount for this class.', 'info');
      return;
    }
    if (checkDuplicateMonthlyPayment(db.payments, student.id, cls.id, payMonthVal)) {
      pushToast(`${student.name} already paid for ${cls.title} (${payMonthVal}).`, 'warning');
      return;
    }
    const discountPct = Math.min(100, Math.max(0, student.scholarshipDiscountPercent || 0));
    const netAmount = Math.max(0, Math.round(cls.monthlyFee * (1 - discountPct / 100)));
    const discountAmt = cls.monthlyFee - netAmount;
    openPaymentVerification({
      source: 'roster',
      studentId: student.id,
      studentName: student.name,
      classId: cls.id,
      classTitle: cls.title,
      category: 'Monthly',
      month: payMonthVal,
      amount: netAmount,
      discount: discountAmt,
      method,
      note: 'Collected via Class Fee Roster',
    });
  };

  const recordPosPayment = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(amountInput);
    const discount = Math.max(0, Number(discountInput) || 0);
    if (!activeStudentId || !Number.isFinite(amount) || amount <= 0) {
      pushToast('Select a student and enter a valid LKR payment amount.', 'error');
      return;
    }
    if (isDuplicateMonthlyClassPayment) {
      pushToast('This student already paid for the selected class and month.', 'warning');
      return;
    }
    const targetInv = studentInvoices.find((i) => calculateInvoiceBalance(i) > 0);
    const student = studentById.get(activeStudentId);
    const chosenClass = posClassId ? classById.get(posClassId) : targetInv?.classId ? classById.get(targetInv.classId) : undefined;
    openPaymentVerification({
      source: 'pos',
      studentId: activeStudentId,
      studentName: student?.name ?? activeStudentId,
      classId: posClassId || targetInv?.classId,
      classTitle: chosenClass?.title,
      invoiceId: targetInv?.id,
      category: selectedCategory,
      month: posMonth,
      amount,
      discount,
      method,
      note: posClassId ? 'Scan & Pay POS (class fee)' : 'Recorded via POS counter',
    });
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
      setVoidTarget(null);
      setVoidReason('');
      const saved = await flushCloudSyncNow();
      if (saved) {
        pushToast(`Receipt ${target.receiptNo} revoked & saved to cloud.`, 'warning');
      } else {
        pushToast(`Receipt ${target.receiptNo} revoked locally, but cloud sync failed. Retry when online.`, 'error');
      }
    } finally {
      setVoidBusy(false);
    }
  };

  const confirmRevokeInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revokeInvoiceTarget || revokeInvoiceBusy) return;
    const reason = revokeInvoiceReason.trim();
    if (!reason) {
      pushToast('Enter a reason before revoking this bill.', 'error');
      return;
    }
    const target = revokeInvoiceTarget;
    const nowStamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    setRevokeInvoiceBusy(true);
    try {
      updateDb((prev) => ({
        ...prev,
        invoices: prev.invoices.map((inv) =>
          inv.id === target.id
            ? {
                ...inv,
                status: 'revoked',
                revokedAt: nowStamp,
                revokedBy: 'Centre Owner',
                revokeReason: reason,
              }
            : inv,
        ),
        auditLogs: [
          {
            id: `aud-${Date.now()}`,
            actor: 'Centre Owner',
            role: 'Owner',
            action: 'Revoked bill / invoice',
            target: `${target.id} (${formatLkr(target.amount)}) — ${reason}`,
            timestamp: nowStamp,
          },
          ...prev.auditLogs,
        ],
      }));
      setRevokeInvoiceTarget(null);
      setRevokeInvoiceReason('');
      const saved = await flushCloudSyncNow();
      if (saved) {
        pushToast(`Bill ${target.id} revoked & saved to cloud.`, 'warning');
      } else {
        pushToast(`Bill ${target.id} revoked locally, but cloud sync failed. Retry when online.`, 'error');
      }
    } finally {
      setRevokeInvoiceBusy(false);
    }
  };

  const restoreRevokedInvoice = async (invoiceId: string) => {
    const inv = db.invoices.find((i) => i.id === invoiceId);
    if (!inv || inv.status !== 'revoked') return;
    const restoredStatus = deriveInvoiceStatus(inv.amount, inv.discount, inv.paidAmount, Boolean(inv.dueDate && inv.dueDate < today));
    updateDb((prev) => ({
      ...prev,
      invoices: prev.invoices.map((i) =>
        i.id === invoiceId
          ? {
              ...i,
              status: restoredStatus,
              revokedAt: undefined,
              revokedBy: undefined,
              revokeReason: undefined,
            }
          : i,
      ),
      auditLogs: [
        {
          id: `aud-${Date.now()}`,
          actor: 'Centre Owner',
          role: 'Owner',
          action: 'Restored revoked invoice',
          target: `${inv.id} → ${restoredStatus}`,
          timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
        },
        ...prev.auditLogs,
      ],
    }));
    const saved = await flushCloudSyncNow();
    pushToast(
      saved ? `Invoice ${inv.id} restored & saved to cloud.` : `Invoice ${inv.id} restored locally. Cloud sync pending.`,
      saved ? 'success' : 'error',
    );
  };

  const addExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(expenseAmount);
    if (!expenseTitle.trim() || !Number.isFinite(amt) || amt <= 0) return;
    updateDb((prev) => ({
      ...prev,
      expenses: [
        {
          id: `exp-${Date.now()}`,
          title: expenseTitle.trim(),
          category: 'Other',
          branchId: prev.branches[0]?.id ?? '',
          amount: amt,
          date: today,
          paidTo: 'Vendor',
          status: 'paid',
        },
        ...prev.expenses,
      ],
    }));
    setExpenseTitle('');
    setExpenseAmount('');
    pushToast('Expense recorded in ledger.', 'success');
  };

  const addFeePlan = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(feeAmount);
    if (!feeName.trim() || !Number.isFinite(amt) || amt <= 0) return;
    updateDb((prev) => ({
      ...prev,
      feePlans: [
        ...prev.feePlans,
        {
          id: `fee-${Date.now()}`,
          name: feeName.trim(),
          category: feeCategory,
          amount: amt,
          description: feeDesc.trim(),
          active: true,
        },
      ],
    }));
    setFeeName('');
    setFeeAmount('');
    setFeeDesc('');
    pushToast('Fee plan created.', 'success');
  };

  const addInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    const studentId = invStudentId || db.students[0]?.id || '';
    const amt = Number(invAmount);
    if (!studentId || !invTitle.trim() || !Number.isFinite(amt) || amt <= 0) return;
    let nextId = '';
    updateDb((prev) => {
      nextId = generateNextInvoiceId(prev.invoices, 'INV');
      return {
        ...prev,
        invoices: [
          {
            id: nextId,
            studentId,
            classId: invClassId || prev.classes[0]?.id || '',
            title: invTitle.trim(),
            category: 'Monthly',
            month: currentMonth,
            amount: amt,
            discount: 0,
            paidAmount: 0,
            dueDate: today,
            status: 'unpaid',
          },
          ...prev.invoices,
        ],
      };
    });
    setInvTitle('');
    setInvAmount('');
    pushToast(`Invoice ${nextId} created.`, 'success');
  };

  const markInvoicePaid = (invoiceId: string) => {
    const inv = db.invoices.find((i) => i.id === invoiceId);
    if (!inv || inv.status === 'revoked') return;
    const balance = calculateInvoiceBalance(inv);
    if (balance <= 0) return;
    if (
      inv.category === 'Monthly' &&
      inv.classId &&
      checkDuplicateMonthlyPayment(db.payments, inv.studentId, inv.classId, inv.month)
    ) {
      pushToast(`Already paid for this class and month (${inv.month}).`, 'warning');
      return;
    }
    const st = studentById.get(inv.studentId);
    const cls = inv.classId ? classById.get(inv.classId) : undefined;
    openPaymentVerification({
      source: 'invoice',
      studentId: inv.studentId,
      studentName: st?.name ?? inv.studentId,
      classId: inv.classId,
      classTitle: cls?.title ?? inv.title,
      invoiceId: inv.id,
      category: inv.category,
      month: inv.month,
      amount: balance,
      discount: 0,
      method,
      note: `Settled invoice ${inv.id}`,
    });
  };

  const paymentVerificationModal = (
    <Modal
      open={Boolean(pendingPayment)}
      onClose={() => {
        if (!confirmBusy) setPendingPayment(null);
      }}
      title={tr('Verify & Confirm Payment')}
      subtitle={tr('Review student, amount, and payment reference before issuing an official receipt.')}
    >
      {pendingPayment && (
        <form onSubmit={commitVerifiedPayment} className="space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div className="text-xs text-emerald-950 space-y-0.5">
              <p className="font-bold">{tr('Protected Payment Checkout')}</p>
              <p className="text-emerald-800">
                {tr('This payment is audited and immediately synced to the cloud once you confirm.')}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-[#64748B]">{tr('Student')}</span>
              <span className="font-bold text-[#0F172A] text-right">
                {pendingPayment.studentName} ({pendingPayment.studentId})
              </span>
            </div>
            {pendingPayment.classTitle && (
              <div className="flex justify-between gap-2">
                <span className="text-[#64748B]">{tr('Class / Bill')}</span>
                <span className="font-semibold text-[#0F172A] text-right">{pendingPayment.classTitle}</span>
              </div>
            )}
            <div className="flex justify-between gap-2">
              <span className="text-[#64748B]">{tr('Category & Month')}</span>
              <span className="font-mono-num font-semibold text-[#0F172A]">
                {tr(pendingPayment.category)} · {pendingPayment.month}
              </span>
            </div>
            {pendingPayment.discount > 0 && (
              <div className="flex justify-between gap-2">
                <span className="text-[#64748B]">{tr('Discount Applied')}</span>
                <span className="font-mono-num text-[#64748B]">-{formatLkr(pendingPayment.discount)}</span>
              </div>
            )}
            <div className="pt-2 mt-1 border-t border-slate-200 flex justify-between items-baseline">
              <span className="font-bold text-sm text-[#0F172A]">{tr('Total to Collect')}</span>
              <span className="text-xl font-black font-mono-num text-emerald-700">
                {formatLkr(pendingPayment.amount)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-bold text-[#0F172A]">{tr('Payment Method')}</span>
              <select
                value={confirmMethod}
                onChange={(e) => setConfirmMethod(e.target.value as Payment['method'])}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
              >
                {(['Cash', 'Bank Transfer', 'Card', 'Split'] as const).map((m) => (
                  <option key={m} value={m}>{tr(m)}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-bold text-[#0F172A]">
                {tr('Reference / Slip No.')} {confirmMethod === 'Bank Transfer' || confirmMethod === 'Card' ? '*' : ''}
              </span>
              <input
                value={confirmRefNo}
                onChange={(e) => setConfirmRefNo(e.target.value)}
                required={confirmMethod === 'Bank Transfer' || confirmMethod === 'Card'}
                placeholder={tr('e.g., Slip #88421 or Bank Ref')}
                className="mt-1 w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-xl"
              />
            </label>
          </div>

          <label className="block">
            <span className="text-xs font-bold text-[#0F172A]">{tr('Cashier Note (Optional)')}</span>
            <input
              value={confirmNote}
              onChange={(e) => setConfirmNote(e.target.value)}
              placeholder={tr('Optional verification remark')}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
            />
          </label>

          <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-white cursor-pointer text-xs text-[#0F172A]">
            <input
              type="checkbox"
              checked={confirmVerified}
              onChange={(e) => setConfirmVerified(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded accent-emerald-600 shrink-0"
            />
            <span className="font-medium leading-relaxed">
              {tr('I have verified the payment details and received')} <strong>{formatLkr(pendingPayment.amount)}</strong>.
            </span>
          </label>

          <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              disabled={confirmBusy}
              onClick={() => setPendingPayment(null)}
              className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-xl hover:bg-slate-50"
            >
              {tr('Cancel')}
            </button>
            <button
              type="submit"
              disabled={!confirmVerified || confirmBusy}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-40"
            >
              <ShieldCheck className="w-4 h-4" />
              {confirmBusy ? tr('Saving...') : tr('Confirm & Issue Receipt')}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );

  const renderReceiptCard = (receipt: Payment) => {
    const receiptStudent = studentById.get(receipt.studentId);
    const receiptClass = receipt.classId ? classById.get(receipt.classId) : undefined;
    const instituteHeading =
      db.settings.name?.trim() || db.publicSite.instituteName?.trim() || 'Institute Name';
    return (
      <div
        className={`bg-white border border-slate-300 rounded-xl shadow-sm p-5 text-[#0F172A] max-w-full ${
          receiptFormat === '58mm' ? 'receipt-58mm' : receiptFormat === '80mm' ? 'receipt-80mm' : 'receipt-a4'
        }`}
      >
        <div className="text-center pb-3 border-b border-dashed border-slate-300">
          <p className="font-extrabold text-base leading-tight" style={{ color: 'var(--theme-primary)' }}>
            {instituteHeading}
          </p>
          {db.settings.institutionCode && (
            <p className="text-[10px] font-mono-num font-semibold text-[#64748B] mt-0.5">
              {tr('Institute ID')}: {db.settings.institutionCode}
            </p>
          )}
          {db.settings.address && <p className="text-[11px] text-[#64748B] mt-0.5">{db.settings.address}</p>}
          {db.settings.phone && <p className="text-[11px] text-[#64748B]">{db.settings.phone}</p>}
          <p className="text-[10px] font-semibold mt-1.5" style={{ color: 'var(--theme-accent)' }}>
            {tr('PAYMENT RECEIPT')} — {receiptFormat}
            {receipt.status === 'refunded' ? ` (${tr('REFUNDED')})` : ''}
          </p>
        </div>
        <div className="py-3 space-y-1.5 border-b border-dashed border-slate-300 text-xs">
          <div className="flex justify-between gap-2"><span>{tr('Receipt No')}:</span><strong className="font-mono-num">{receipt.receiptNo}</strong></div>
          <div className="flex justify-between gap-2"><span>{tr('Date/Time')}:</span><span className="font-mono-num">{receipt.date} {receipt.time}</span></div>
          <div className="flex justify-between gap-2"><span>{tr('Student')}:</span><span className="text-right font-medium">{receiptStudent?.name ?? receipt.studentId}</span></div>
          <div className="flex justify-between gap-2"><span>{tr('Student ID')}:</span><span className="font-mono-num">{receipt.studentId}</span></div>
          {receiptClass && (
            <div className="flex justify-between gap-2"><span>{tr('Class')}:</span><span className="text-right">{receiptClass.title}</span></div>
          )}
          <div className="flex justify-between gap-2"><span>{tr('Category')}:</span><span>{tr(receipt.category)} ({receipt.month})</span></div>
          <div className="flex justify-between gap-2"><span>{tr('Method')}:</span><span>{tr(receipt.method)}</span></div>
        </div>
        <div className="py-3 space-y-1 border-b border-dashed border-slate-300">
          {receipt.discount > 0 && (
            <div className="flex justify-between text-xs text-[#64748B]">
              <span>{tr('Discount')}:</span>
              <span className="font-mono-num">-{formatLkr(receipt.discount)}</span>
            </div>
          )}
          <div className="flex justify-between font-bold text-sm" style={{ color: 'var(--theme-primary)' }}>
            <span>{tr('TOTAL PAID')}:</span>
            <span className="font-mono-num">{formatLkr(receipt.amount)}</span>
          </div>
        </div>
        {db.settings.receiptFooter && (
          <p className="text-[10px] text-center text-[#64748B] mt-3 leading-relaxed">{db.settings.receiptFooter}</p>
        )}
        <div className="mt-3 pt-2.5 border-t border-slate-100">
          <MyClassReceiptLogo compact={receiptFormat === '58mm'} />
        </div>
      </div>
    );
  };

  if (view === 'pos' || view === 'receipts') {
    if (view === 'pos' && db.students.length === 0) {
      return (
        <div className="space-y-5">
          <h1 className="text-2xl font-bold" style={{ color: 'var(--theme-primary)' }}>{tr('POS Cash Counter')}</h1>
          <EmptyState
            title="No students registered yet"
            description="Register a student before collecting tuition fees and issuing receipts."
            actionLabel="Go to Students"
            onAction={() => setDashboardSection('students')}
          />
        </div>
      );
    }

    const rosterEnrolled = rosterClassId
      ? db.students
          .filter((s) => s.status === 'active' && s.enrolledClassIds.includes(rosterClassId))
          .sort((a, b) => a.name.localeCompare(b.name))
      : [];
    const rosterFiltered = rosterEnrolled.filter((s) => {
      if (!matchesStudentSearch(s, rosterSearch)) return false;
      const isFree = s.freeCard || s.scholarshipDiscountPercent >= 100;
      const isPaid = posMonthPaymentMap.has(`${s.id}::${rosterClassId}`);
      if (rosterFilter === 'free') return isFree;
      if (rosterFilter === 'paid') return isPaid;
      if (rosterFilter === 'unpaid') return !isPaid && !isFree;
      return true;
    });
    const rosterTotalPages = Math.max(1, Math.ceil(rosterFiltered.length / rosterPageSize));
    const safeRosterPage = Math.min(rosterPage, rosterTotalPages);
    const rosterPaginated = rosterFiltered.slice((safeRosterPage - 1) * rosterPageSize, safeRosterPage * rosterPageSize);
    const rosterClass = classById.get(rosterClassId);

    const rosterPaidCount = rosterEnrolled.filter((s) => posMonthPaymentMap.has(`${s.id}::${rosterClassId}`)).length;
    const rosterFreeCount = rosterEnrolled.filter((s) => s.freeCard || s.scholarshipDiscountPercent >= 100).length;
    const rosterUnpaidCount = Math.max(0, rosterEnrolled.length - rosterPaidCount - rosterFreeCount);

    const studentInitials = activeStudent
      ? activeStudent.name
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() || '')
          .join('') || 'S'
      : '';

    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 no-print">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0F172A]">
              {view === 'pos' ? tr('POS Cash Counter') : tr('Receipts & Thermal Preview')}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              {tr('Fast fee collection with collision-free receipt numbering.')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {view === 'pos' && db.classes.length > 0 && (
              <div className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto p-1 bg-slate-200/80 border border-slate-200 rounded-xl gap-1">
                <button
                  type="button"
                  onClick={() => setPosTab('counter')}
                  className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg whitespace-nowrap transition-all min-h-[38px] ${
                    posTab === 'counter'
                      ? 'bg-white text-[#0F172A] shadow-sm ring-1 ring-slate-200/80'
                      : 'text-slate-600 hover:text-[#0F172A]'
                  }`}
                >
                  <Receipt className="w-3.5 h-3.5 shrink-0" /> {tr('Counter POS')}
                </button>
                <button
                  type="button"
                  onClick={() => setPosTab('roster')}
                  className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg whitespace-nowrap transition-all min-h-[38px] ${
                    posTab === 'roster'
                      ? 'bg-white text-[#0F172A] shadow-sm ring-1 ring-slate-200/80'
                      : 'text-slate-600 hover:text-[#0F172A]'
                  }`}
                >
                  <Users className="w-3.5 h-3.5 shrink-0" /> {tr('Class Unpaid Roster')}
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
          {view === 'pos' && posTab === 'roster' ? (
            <div className="lg:col-span-7 bg-white border border-slate-200/90 shadow-sm rounded-2xl p-4 sm:p-5 space-y-4 no-print">
              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  value={rosterClassId}
                  onChange={(e) => {
                    setRosterClassId(e.target.value);
                    setRosterPage(1);
                  }}
                  className="px-3 py-2 text-sm font-semibold text-[#0F172A] border border-slate-300 rounded-xl bg-white min-h-[42px] max-w-full sm:max-w-[260px]"
                >
                  {db.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} ({formatLkr(c.monthlyFee)})
                    </option>
                  ))}
                </select>
                <input
                  type="month"
                  value={posMonth}
                  onChange={(e) => {
                    setPosMonth(e.target.value);
                    setRosterPage(1);
                  }}
                  className="px-3 py-2 text-sm font-mono-num text-[#0F172A] border border-slate-300 rounded-xl bg-white min-h-[42px]"
                />
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as Payment['method'])}
                  className="px-3 py-2 text-sm font-semibold text-[#0F172A] border border-slate-300 rounded-xl bg-white min-h-[42px]"
                >
                  {(['Cash', 'Bank Transfer', 'Card', 'Split'] as const).map((m) => (
                    <option key={m} value={m}>{tr(m)}</option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap gap-3 font-mono-num">
                  <span className="text-slate-700">{tr('Enrolled')}: <strong className="text-[#0F172A]">{rosterEnrolled.length}</strong></span>
                  <span className="text-emerald-700">{tr('Paid')}: <strong>{rosterPaidCount}</strong></span>
                  <span className="text-amber-700">{tr('Unpaid')}: <strong>{rosterUnpaidCount}</strong></span>
                  {rosterFreeCount > 0 && <span className="text-slate-600">{tr('Free')}: <strong>{rosterFreeCount}</strong></span>}
                </div>
                <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
                  {(['unpaid', 'all', 'paid', 'free'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => {
                        setRosterFilter(f);
                        setRosterPage(1);
                      }}
                      className={`px-2.5 py-1 rounded-md text-xs font-bold capitalize transition-colors ${
                        rosterFilter === f
                          ? 'bg-white text-[#0F172A] shadow-xs'
                          : 'text-slate-600 hover:text-[#0F172A]'
                      }`}
                    >
                      {tr(f)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={rosterSearch}
                  onChange={(e) => {
                    setRosterSearch(e.target.value);
                    setRosterPage(1);
                  }}
                  placeholder={tr('Search student by name, ID, 4-digit no., or phone...')}
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] placeholder:text-slate-400 focus:border-[var(--theme-accent)] focus:ring-2 focus:ring-[var(--theme-accent)]/20 min-h-[42px]"
                />
              </div>

              {rosterPaginated.length === 0 ? (
                <p className="text-sm text-slate-500 py-8 text-center">
                  {rosterEnrolled.length === 0
                    ? tr('No students enrolled in this class yet.')
                    : tr('No students match this filter.')}
                </p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-[56vh] overflow-y-auto thin-scroll">
                  {rosterPaginated.map((st) => {
                    const paidRec = posMonthPaymentMap.get(`${st.id}::${rosterClassId}`);
                    const isFree = st.freeCard || st.scholarshipDiscountPercent >= 100;
                    const discountPct = Math.min(100, Math.max(0, st.scholarshipDiscountPercent || 0));
                    const netFee = rosterClass ? Math.max(0, Math.round(rosterClass.monthlyFee * (1 - discountPct / 100))) : 0;
                    return (
                      <div key={st.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#0F172A] truncate">{st.name}</p>
                          <p className="text-xs font-mono-num text-slate-600 mt-0.5">
                            {st.id} · {st.parentPhone || st.phone}
                            {st.scholarshipDiscountPercent > 0 && !st.freeCard ? ` · ${st.scholarshipDiscountPercent}% ${tr('Off')}` : ''}
                          </p>
                        </div>
                        <div className="shrink-0">
                          {isFree ? (
                            <span className="font-bold text-xs px-2.5 py-1 rounded-lg bg-[var(--theme-accent-soft)]" style={{ color: 'var(--theme-accent-ink)' }}>{tr('Free Card')}</span>
                          ) : paidRec ? (
                            <button
                              type="button"
                              onClick={() => setActiveReceiptId(paidRec.id)}
                              className="inline-flex items-center gap-1.5 font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-lg hover:bg-emerald-100"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> {paidRec.receiptNo}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => recordQuickClassPayment(st.id, rosterClassId, posMonth)}
                              className="theme-accent-btn px-3.5 py-2 text-xs font-bold rounded-xl whitespace-nowrap min-h-[38px]"
                            >
                              {netFee > 0 ? `${tr('Collect')} ${formatLkr(netFee)}` : tr('Enter Amount')}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <Pagination
                page={safeRosterPage}
                pageSize={rosterPageSize}
                total={rosterFiltered.length}
                onPageChange={setRosterPage}
                pageSizeOptions={[25, 50, 100]}
                onPageSizeChange={setRosterPageSize}
              />
            </div>
          ) : view === 'pos' ? (
            <form onSubmit={recordPosPayment} className="lg:col-span-6 bg-white border border-slate-200/90 shadow-sm rounded-2xl p-4 sm:p-6 space-y-5 no-print">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                    style={{ backgroundColor: 'var(--theme-accent-soft)', color: 'var(--theme-accent-ink)' }}
                  >
                    <Receipt className="w-4 h-4" />
                  </div>
                  <h2 className="text-base font-extrabold text-[#0F172A] truncate">{tr('Collect Tuition Payment')}</h2>
                </div>
                <span className="text-xs font-mono-num font-bold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-lg shrink-0">
                  {posMonth}
                </span>
              </div>

              {/* Scalable live student search picker */}
              <div className="space-y-2.5">
                <label className="block">
                  <span className="text-xs font-bold text-[#0F172A]">
                    {tr('Find Student (4-digit ID / Name / Phone / QR)')}
                  </span>
                  <div className="relative mt-1.5">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={posSearch}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPosSearch(val);
                        if (val.trim()) {
                          const match = resolveStudentByCodeOrShortNumber(db.students, val, {
                            branchCode: deriveInstitutionIdPrefix(db.settings),
                          });
                          if (match) setSelectedStudentId(match.id);
                        }
                      }}
                      placeholder={tr('Type 0042, name, phone, or scan QR...')}
                      className="w-full pl-10 pr-10 py-2.5 text-sm font-medium text-[#0F172A] placeholder:text-slate-400 border border-slate-300 rounded-xl bg-white focus:border-[var(--theme-accent)] focus:ring-2 focus:ring-[var(--theme-accent)]/20 min-h-[46px]"
                    />
                    {posSearch && (
                      <button
                        type="button"
                        onClick={() => setPosSearch('')}
                        aria-label={tr('Clear search')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </label>

                {posSearch.trim() !== '' && posStudentMatches.length > 0 && (
                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-52 overflow-y-auto thin-scroll bg-white shadow-sm">
                    {posStudentMatches.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setSelectedStudentId(s.id);
                          setPosSearch('');
                        }}
                        className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 hover:bg-slate-50 transition-colors min-h-[44px] ${
                          s.id === activeStudentId ? 'bg-[var(--theme-accent-soft)]/60' : ''
                        }`}
                      >
                        <span className="truncate text-sm font-bold text-[#0F172A]">
                          {s.name} <span className="text-xs font-mono-num font-medium text-slate-500">· {s.id}</span>
                        </span>
                        <span className="font-mono-num text-xs font-medium text-slate-600 shrink-0">
                          {s.freeCard ? tr('Free Card') : s.parentPhone || s.phone}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {activeStudent && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex items-start sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div
                        className="w-10 h-10 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0"
                        style={{ backgroundColor: 'var(--theme-accent-soft)', color: 'var(--theme-accent-ink)' }}
                      >
                        {studentInitials}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-extrabold text-[#0F172A] leading-snug break-words">
                          {activeStudent.name}
                        </p>
                        <p className="text-xs font-mono-num text-slate-600 mt-0.5 leading-relaxed break-words">
                          {activeStudent.id} · {tr(activeStudent.grade)}
                          {(activeStudent.parentPhone || activeStudent.phone) ? ` · ${activeStudent.parentPhone || activeStudent.phone}` : ''}
                        </p>
                        {(activeStudent.freeCard || activeStudent.scholarshipDiscountPercent > 0) && (
                          <p className="text-[11px] font-bold mt-1" style={{ color: 'var(--theme-accent-ink)' }}>
                            {activeStudent.freeCard
                              ? tr('Free Card')
                              : `${activeStudent.scholarshipDiscountPercent}% ${tr('Scholarship')}`}
                          </p>
                        )}
                      </div>
                    </div>
                    <span
                      className={`font-mono-num text-xs font-bold shrink-0 px-2.5 py-1.5 rounded-lg border whitespace-nowrap ${
                        totalStudentDue > 0
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      }`}
                    >
                      {totalStudentDue > 0 ? `${formatLkr(totalStudentDue)} ${tr('due')}` : tr('No dues')}
                    </span>
                  </div>
                )}
              </div>

              {activeStudent && (() => {
                const studentClasses = activeStudent.enrolledClassIds
                  .map((cid) => classById.get(cid))
                  .filter((c): c is NonNullable<typeof c> => Boolean(c));
                return (
                  <div className="space-y-3.5">
                    {studentClasses.length > 0 && (
                      <div className="space-y-2">
                        <span className="text-xs font-bold text-[#0F172A] flex items-center justify-between gap-2">
                          <span>{tr('Enrolled Classes')} ({studentClasses.length})</span>
                          <span className="font-mono-num font-semibold text-slate-500">{posMonth}</span>
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {studentClasses.map((c) => {
                            const paid = posMonthPaymentMap.has(`${activeStudentId}::${c.id}`);
                            const selected = posClassId === c.id;
                            const discountPct = Math.min(100, Math.max(0, activeStudent.scholarshipDiscountPercent || 0));
                            const discAmt = Math.round((c.monthlyFee * discountPct) / 100);
                            const netFee = Math.max(0, c.monthlyFee - discAmt);
                            return (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => {
                                  setPosClassId(c.id);
                                  if (c.monthlyFee > 0) {
                                    setAmountInput(String(netFee));
                                    setDiscountInput(String(discAmt));
                                  }
                                }}
                                className={`text-left p-3.5 rounded-xl border transition-all min-h-[68px] ${
                                  selected
                                    ? 'border-[var(--theme-accent)] bg-[var(--theme-accent-soft)]/70 ring-2 ring-[var(--theme-accent)]/20 shadow-xs'
                                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <p className="text-sm font-bold text-[#0F172A] leading-snug break-words">
                                    {c.title}
                                  </p>
                                  {activeStudent.freeCard ? (
                                    <span className="text-xs font-bold shrink-0" style={{ color: 'var(--theme-accent-ink)' }}>{tr('Free')}</span>
                                  ) : (
                                    <StatusLabel status={paid ? 'paid' : 'unpaid'} />
                                  )}
                                </div>
                                <p className="text-sm font-extrabold font-mono-num text-slate-800 mt-1.5">
                                  {c.monthlyFee > 0 ? (
                                    <>
                                      {formatLkr(netFee)} <span className="text-xs font-semibold text-slate-500">/ {tr('mo')}</span>
                                    </>
                                  ) : (
                                    <span className="text-xs font-semibold text-slate-600">{tr('Custom Fee')}</span>
                                  )}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {db.classes.length > 0 && (
                      <label className="block">
                        <span className="text-xs font-bold text-[#0F172A]">
                          {studentClasses.length > 0 ? tr('Or Select Any Class') : tr('Select Class (Auto-fills Monthly Fee)')}
                        </span>
                        <select
                          value={posClassId}
                          onChange={(e) => {
                            const cid = e.target.value;
                            setPosClassId(cid);
                            const cls = classById.get(cid);
                            if (cls && cls.monthlyFee > 0) {
                              const discountPct = Math.min(100, Math.max(0, activeStudent.scholarshipDiscountPercent || 0));
                              const discAmt = Math.round((cls.monthlyFee * discountPct) / 100);
                              setAmountInput(String(Math.max(0, cls.monthlyFee - discAmt)));
                              setDiscountInput(String(discAmt));
                            }
                          }}
                          className="mt-1.5 w-full px-3.5 py-2.5 text-sm font-medium text-[#0F172A] border border-slate-300 rounded-xl bg-white min-h-[44px] focus:border-[var(--theme-accent)] focus:ring-2 focus:ring-[var(--theme-accent)]/20"
                        >
                          <option value="">{tr('Custom amount (optional class)')}</option>
                          {db.classes.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.title} — {c.monthlyFee > 0 ? formatLkr(c.monthlyFee) : tr('Custom Fee')}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                );
              })()}

              {isDuplicateMonthlyClassPayment && (
                <p className="text-xs font-semibold text-[#92400E] bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
                  {tr('Already paid for this class and month. Change the billing month or category to avoid duplicate charges.')}
                </p>
              )}

              {activeStudent?.freeCard && selectedCategory === 'Monthly' && (
                <p className="text-xs font-semibold text-[#0F4C81] bg-sky-50 border border-sky-200 rounded-xl px-3.5 py-2.5">
                  {tr('This student has a Free Card (monthly tuition fee is waived).')}
                </p>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <label className="block col-span-2 sm:col-span-1">
                  <span className="text-xs font-bold text-[#0F172A]">{tr('Month')}</span>
                  <input
                    type="month"
                    value={posMonth}
                    onChange={(e) => setPosMonth(e.target.value)}
                    className="mt-1.5 w-full px-3 py-2.5 text-sm font-mono-num font-medium text-[#0F172A] border border-slate-300 rounded-xl bg-white min-h-[44px]"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-bold text-[#0F172A]">{tr('Category')}</span>
                  <select
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value)}
                    className="mt-1.5 w-full px-3 py-2.5 text-sm font-medium text-[#0F172A] border border-slate-300 rounded-xl bg-white min-h-[44px]"
                  >
                    {['Monthly', 'Admission', 'Tute', 'Seminar', 'Revision', 'Exam', 'AC'].map((c) => (
                      <option key={c} value={c}>{tr(c)}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-bold text-[#0F172A]">{tr('Method')}</span>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value as Payment['method'])}
                    className="mt-1.5 w-full px-3 py-2.5 text-sm font-medium text-[#0F172A] border border-slate-300 rounded-xl bg-white min-h-[44px]"
                  >
                    {['Cash', 'Bank Transfer', 'Card', 'Split'].map((m) => (
                      <option key={m} value={m}>{tr(m)}</option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-bold text-[#0F172A]">{tr('Amount Received (LKR)')}</span>
                  <input
                    type="number"
                    min={1}
                    inputMode="numeric"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder={tr('e.g. 2500')}
                    className="mt-1.5 w-full px-3.5 py-2.5 text-base font-bold text-[#0F172A] placeholder:text-slate-400 border border-slate-300 rounded-xl bg-white font-mono-num min-h-[46px] focus:border-[var(--theme-accent)] focus:ring-2 focus:ring-[var(--theme-accent)]/20"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-bold text-[#0F172A]">{tr('Discount (LKR)')}</span>
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={discountInput}
                    onChange={(e) => setDiscountInput(e.target.value)}
                    className="mt-1.5 w-full px-3 sm:px-3.5 py-2 sm:py-2.5 text-sm sm:text-base font-bold text-[#0F172A] border border-slate-300 rounded-xl bg-white font-mono-num min-h-[42px] sm:min-h-[46px] focus:border-[var(--theme-accent)] focus:ring-2 focus:ring-[var(--theme-accent)]/20"
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={isDuplicateMonthlyClassPayment}
                className="theme-accent-btn w-full py-2.5 sm:py-3 text-xs sm:text-sm font-bold rounded-xl shadow-sm inline-flex items-center justify-center gap-2 min-h-[42px] sm:min-h-[46px] disabled:opacity-40"
              >
                <ShieldCheck className="w-4 h-4" />
                {tr('Review & Verify Payment')}
              </button>
            </form>
          ) : null}

          <div
            className={`${
              view === 'pos' ? (posTab === 'roster' ? 'lg:col-span-5' : 'lg:col-span-6') : 'lg:col-span-12'
            } flex flex-col items-center bg-slate-100/80 border border-slate-200/90 rounded-2xl p-3 sm:p-6 overflow-x-auto`}
          >
            <div className="w-full flex items-center justify-between gap-2 mb-3 sm:mb-4 pb-2.5 sm:pb-3 border-b border-slate-200/80 no-print">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                {tr('Receipt Preview')}
              </span>
            </div>

            {db.payments.length === 0 ? (
              <p className="text-xs sm:text-sm text-slate-600 py-8 sm:py-10 text-center">
                {tr('No receipts generated yet. Record a payment to preview printable receipts.')}
              </p>
            ) : (
              <>
                {view === 'receipts' && (
                  <div className="w-full max-w-md mb-3 sm:mb-4 no-print">
                    <select
                      value={activeReceipt?.id ?? ''}
                      onChange={(e) => setActiveReceiptId(e.target.value)}
                      className="w-full px-3 sm:px-3.5 py-2 sm:py-2.5 text-xs sm:text-sm font-medium text-[#0F172A] border border-slate-300 rounded-xl bg-white min-h-[40px] sm:min-h-[44px]"
                    >
                      {db.payments.slice(0, 100).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.receiptNo} — {studentById.get(p.studentId)?.name ?? p.studentId} ({formatLkr(p.amount)})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {activeReceipt && renderReceiptCard(activeReceipt)}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="mt-3.5 sm:mt-4 w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-2 sm:py-2.5 text-xs sm:text-sm font-bold text-white rounded-xl no-print hover:opacity-90 shadow-sm min-h-[40px] sm:min-h-[44px]"
                  style={{ backgroundColor: 'var(--theme-primary)' }}
                >
                  <Printer className="w-4 h-4" /> {tr('Print Receipt')} ({receiptFormat})
                </button>
              </>
            )}
          </div>
        </div>
        {paymentVerificationModal}
      </div>
    );
  }

  if (view === 'fees') {
    return (
      <div className="space-y-5">
        <h1 className="text-2xl font-bold" style={{ color: 'var(--theme-primary)' }}>{tr('Fee Plans & Categories')}</h1>
        <form onSubmit={addFeePlan} className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <label className="block">
            <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Plan Name *')}</span>
            <input value={feeName} onChange={(e) => setFeeName(e.target.value)} placeholder={tr('e.g. Monthly Tuition')} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Category')}</span>
            <select value={feeCategory} onChange={(e) => setFeeCategory(e.target.value as FeePlan['category'])} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              {['Monthly', 'Weekly', 'Daily', 'Admission', 'Registration', 'Exam', 'Tute', 'AC', 'Seminar', 'Revision'].map((c) => <option key={c} value={c}>{tr(c)}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Amount (LKR) *')}</span>
            <input type="number" min={1} value={feeAmount} onChange={(e) => setFeeAmount(e.target.value)} placeholder="2500" className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Description')}</span>
            <input value={feeDesc} onChange={(e) => setFeeDesc(e.target.value)} placeholder={tr('Optional details')} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </label>
          <button type="submit" className="theme-accent-btn inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg h-[38px]">
            <Plus className="w-3.5 h-3.5" /> {tr('Add Plan')}
          </button>
        </form>

        {db.feePlans.length === 0 ? (
          <EmptyState
            title="No fee plans configured"
            description="Create your first fee category above (e.g., Monthly, Admission, Tute, or Exam fees)."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {db.feePlans.map((fp) => (
              <div key={fp.id} className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="flex justify-between items-start">
                  <h2 className="text-sm font-bold" style={{ color: 'var(--theme-primary)' }}>{fp.name}</h2>
                  <span className="text-xs font-semibold" style={{ color: 'var(--theme-accent)' }}>{tr(fp.category)}</span>
                </div>
                <p className="text-xl font-bold font-mono-num mt-3" style={{ color: 'var(--theme-primary)' }}>{formatLkr(fp.amount)}</p>
                {fp.description && <p className="text-xs text-[#64748B] mt-2 leading-relaxed">{fp.description}</p>}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (view === 'invoices') {
    const filteredInvoices = db.invoices.filter((inv) => {
      if (invStatusFilter !== 'All' && inv.status !== invStatusFilter) return false;
      const q = invSearch.trim();
      if (!q) return true;
      const st = studentById.get(inv.studentId);
      return (
        inv.id.toLowerCase().includes(q.toLowerCase()) ||
        inv.title.toLowerCase().includes(q.toLowerCase()) ||
        (st ? matchesStudentSearch(st, q) : inv.studentId.toLowerCase().includes(q.toLowerCase()))
      );
    });
    const invTotalPages = Math.max(1, Math.ceil(filteredInvoices.length / invPageSize));
    const safeInvPage = Math.min(invPage, invTotalPages);
    const invPaginated = filteredInvoices.slice((safeInvPage - 1) * invPageSize, safeInvPage * invPageSize);
    const totalOutstanding = filteredInvoices.reduce((s, i) => s + calculateInvoiceBalance(i), 0);

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap justify-between items-end gap-3">
          <div>
            <h1 className="text-2xl font-bold" style={{ color: 'var(--theme-primary)' }}>{tr('Invoices & Balances')}</h1>
            <p className="text-sm text-[#64748B] mt-0.5">
              {tr('Total outstanding:')} <strong className="font-mono-num text-[#B45309]">{formatLkr(totalOutstanding)}</strong> · <span className="font-mono-num">{filteredInvoices.length}</span> {tr('invoices')}
            </p>
          </div>
        </div>

        {db.students.length > 0 && (
          <form onSubmit={addInvoice} className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Student *')}</span>
              <select value={invStudentId || db.students[0]?.id || ''} onChange={(e) => setInvStudentId(e.target.value)} className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white h-[38px]">
                {db.students.slice(0, 300).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.id})</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Class')}</span>
              <select value={invClassId || db.classes[0]?.id || ''} onChange={(e) => setInvClassId(e.target.value)} className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white h-[38px]">
                {db.classes.length === 0 ? <option value="">{tr('General')}</option> : db.classes.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Invoice Title *')}</span>
              <input value={invTitle} onChange={(e) => setInvTitle(e.target.value)} placeholder={tr('e.g. Monthly Tuition Fee')} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg h-[38px]" />
            </label>
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Amount (LKR) *')}</span>
              <input type="number" min={1} value={invAmount} onChange={(e) => setInvAmount(e.target.value)} placeholder="2500" className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num h-[38px]" />
            </label>
            <button type="submit" className="theme-accent-btn inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg h-[38px]">
              <Plus className="w-3.5 h-3.5" /> {tr('Create Invoice')}
            </button>
          </form>
        )}

        {db.invoices.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap gap-2.5">
            <input
              type="search"
              value={invSearch}
              onChange={(e) => {
                setInvSearch(e.target.value);
                setInvPage(1);
              }}
              placeholder={tr('Search invoice ID, student name, or phone...')}
              className="flex-1 min-w-[200px] px-3 py-2 text-xs border border-slate-200 rounded-lg bg-[#F8FAFC] focus:bg-white min-h-[38px]"
            />
            <select
              value={invStatusFilter}
              onChange={(e) => {
                setInvStatusFilter(e.target.value);
                setInvPage(1);
              }}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white min-h-[38px]"
            >
              <option value="All">{tr('All Statuses')}</option>
              <option value="unpaid">{tr('Unpaid')}</option>
              <option value="partial">{tr('Partial')}</option>
              <option value="overdue">{tr('Overdue')}</option>
              <option value="paid">{tr('Paid')}</option>
              <option value="waived">{tr('Waived')}</option>
              <option value="revoked">{tr('Revoked')}</option>
            </select>
          </div>
        )}

        {filteredInvoices.length === 0 ? (
          <EmptyState
            title="No invoices found"
            description={db.students.length === 0 ? 'Register students first to issue tuition invoices.' : 'Use the form above to issue an invoice or clear your filter.'}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-5">
            <div className="overflow-x-auto max-h-[65vh] overflow-y-auto thin-scroll">
              <table className="w-full text-left text-sm min-w-[740px]">
                <thead className="sticky top-0 bg-white z-10 shadow-[0_1px_0_0_#e2e8f0]">
                  <tr className="text-xs text-[#64748B]">
                    <th className="py-2.5 pr-3">{tr('Invoice')}</th>
                    <th className="py-2.5 pr-3">{tr('Student')}</th>
                    <th className="py-2.5 pr-3 text-right">{tr('Fee')}</th>
                    <th className="py-2.5 pr-3 text-right">{tr('Discount')}</th>
                    <th className="py-2.5 pr-3 text-right">{tr('Paid')}</th>
                    <th className="py-2.5 pr-3 text-right">{tr('Balance')}</th>
                    <th className="py-2.5 pr-3 text-right">{tr('Status')}</th>
                    <th className="py-2.5 text-right">{tr('Action')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invPaginated.map((inv) => {
                    const bal = calculateInvoiceBalance(inv);
                    return (
                      <tr key={inv.id} className={`hover:bg-slate-50 ${inv.status === 'revoked' ? 'bg-rose-50/40' : ''}`}>
                        <td className="py-2.5 pr-3 text-xs">
                          <p className="font-mono-num font-semibold" style={{ color: 'var(--theme-primary)' }}>{inv.id}</p>
                          <p className="text-[#64748B] truncate max-w-[200px]">{inv.title}</p>
                          {inv.status === 'revoked' && inv.revokeReason && (
                            <p className="text-[11px] text-rose-700 font-medium mt-0.5">
                              {tr('Revoked')}: {inv.revokeReason}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-xs">{studentById.get(inv.studentId)?.name ?? inv.studentId}</td>
                        <td className="py-2.5 pr-3 text-xs font-mono-num text-right">{formatLkr(inv.amount)}</td>
                        <td className="py-2.5 pr-3 text-xs font-mono-num text-right text-[#64748B]">{formatLkr(inv.discount)}</td>
                        <td className="py-2.5 pr-3 text-xs font-mono-num text-right text-[#15803D]">{formatLkr(inv.paidAmount)}</td>
                        <td className={`py-2.5 pr-3 text-xs font-mono-num font-bold text-right ${inv.status === 'revoked' ? 'line-through text-slate-400' : ''}`}>{formatLkr(bal)}</td>
                        <td className="py-2.5 pr-3 text-right"><StatusLabel status={inv.status} /></td>
                        <td className="py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {bal > 0 && inv.status !== 'revoked' && (
                              <button
                                type="button"
                                onClick={() => markInvoicePaid(inv.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
                              >
                                <ShieldCheck className="w-3.5 h-3.5" /> {tr('Collect')}
                              </button>
                            )}
                            {inv.status !== 'revoked' ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setRevokeInvoiceTarget(inv);
                                  setRevokeInvoiceReason('');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700"
                              >
                                <Ban className="w-3.5 h-3.5" /> {tr('Revoke')}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void restoreRevokedInvoice(inv.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[#0F172A]"
                              >
                                <RotateCcw className="w-3.5 h-3.5" /> {tr('Restore')}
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
              page={safeInvPage}
              pageSize={invPageSize}
              total={filteredInvoices.length}
              onPageChange={setInvPage}
              pageSizeOptions={[25, 50, 100]}
              onPageSizeChange={setInvPageSize}
            />
          </div>
        )}

        <Modal
          open={Boolean(revokeInvoiceTarget)}
          onClose={() => {
            if (!revokeInvoiceBusy) setRevokeInvoiceTarget(null);
          }}
          title={tr('Revoke Bill / Invoice')}
          subtitle={tr('This sets the balance due to zero and persists the audit record to the cloud.')}
        >
          {revokeInvoiceTarget && (
            <form onSubmit={confirmRevokeInvoice} className="space-y-4">
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-950 space-y-1">
                <p className="font-bold font-mono-num">
                  {revokeInvoiceTarget.id} · {formatLkr(revokeInvoiceTarget.amount)}
                </p>
                <p>
                  {studentById.get(revokeInvoiceTarget.studentId)?.name ?? revokeInvoiceTarget.studentId} — {revokeInvoiceTarget.title}
                </p>
              </div>
              <label className="block">
                <span className="text-xs font-bold text-[#0F172A]">{tr('Reason for Revocation *')}</span>
                <input
                  value={revokeInvoiceReason}
                  onChange={(e) => setRevokeInvoiceReason(e.target.value)}
                  required
                  placeholder={tr('e.g., Duplicate bill, student dropped class, owner waiver')}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  disabled={revokeInvoiceBusy}
                  onClick={() => setRevokeInvoiceTarget(null)}
                  className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-xl"
                >
                  {tr('Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={revokeInvoiceBusy}
                  className="px-4 py-2 text-xs font-bold rounded-xl bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50"
                >
                  {revokeInvoiceBusy ? tr('Revoking...') : tr('Revoke Bill')}
                </button>
              </div>
            </form>
          )}
        </Modal>

        {paymentVerificationModal}
      </div>
    );
  }

  if (view === 'expenses') {
    const totalExp = db.expenses.reduce((s, e) => s + e.amount, 0);
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold" style={{ color: 'var(--theme-primary)' }}>{tr('Expenses & Cash Reconciliation')}</h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            {tr('Opening cash float:')} {formatLkr(db.settings.openingCashFloat)} · {tr('Recorded expenses:')} <strong className="font-mono-num">{formatLkr(totalExp)}</strong>
          </p>
        </div>
        <form onSubmit={addExpense} className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap gap-3 items-end">
          <label className="flex-1 min-w-[200px]"><span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Expense Description')}</span><input value={expenseTitle} onChange={(e) => setExpenseTitle(e.target.value)} placeholder={tr('e.g. Whiteboard markers & paper')} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" /></label>
          <label className="w-40"><span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Amount (LKR)')}</span><input type="number" min={1} value={expenseAmount} onChange={(e) => setExpenseAmount(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num" /></label>
          <button type="submit" className="theme-accent-btn px-4 py-2 text-xs font-semibold rounded-lg h-[38px]">{tr('Log Expense')}</button>
        </form>
        {db.expenses.length === 0 ? (
          <EmptyState title="No expenses recorded yet" description="Use the form above to track hall rentals, printing, and utility expenses." />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
            <table className="w-full text-left text-sm min-w-[600px]">
              <thead><tr className="border-b border-slate-200 text-xs text-[#64748B]"><th className="py-2.5">{tr('Date')}</th><th className="py-2.5">{tr('Title')}</th><th className="py-2.5">{tr('Category')}</th><th className="py-2.5 text-right">{tr('Amount')}</th><th className="py-2.5 text-right">{tr('Status')}</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {db.expenses.map((ex) => (
                  <tr key={ex.id}><td className="py-2.5 font-mono-num text-xs">{ex.date}</td><td className="py-2.5 text-xs font-medium" style={{ color: 'var(--theme-primary)' }}>{ex.title}</td><td className="py-2.5 text-xs text-[#64748B]">{tr(ex.category)}</td><td className="py-2.5 text-xs font-mono-num font-bold text-right">{formatLkr(ex.amount)}</td><td className="py-2.5 text-right"><StatusLabel status={ex.status} /></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  if (view === 'payouts') {
    return (
      <div className="space-y-5">
        <h1 className="text-2xl font-bold" style={{ color: 'var(--theme-primary)' }}>{tr('Lecturer Commission Payouts')}</h1>
        {db.teachers.length === 0 ? (
          <EmptyState
            title="No lecturers registered"
            description="Add teachers and assign them to classes to automatically compute commission payouts."
            actionLabel="Go to Teachers"
            onAction={() => setDashboardSection('teachers')}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
            <table className="w-full text-left text-sm min-w-[680px]">
              <thead><tr className="border-b border-slate-200 text-xs text-[#64748B]"><th className="py-2.5">{tr('Lecturer')}</th><th className="py-2.5">{tr('Commission Model')}</th><th className="py-2.5 text-right">{tr('Collected Revenue')}</th><th className="py-2.5 text-right">{tr('Students')}</th><th className="py-2.5 text-right">{tr('Classes')}</th><th className="py-2.5 text-right">{tr('Calculated Payout')}</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {db.teachers.map((t) => {
                  const classes = db.classes.filter((c) => c.teacherId === t.id);
                  const classIds = new Set(classes.map((c) => c.id));
                  const studentCount = db.students.filter((s) => s.enrolledClassIds.some((id) => classIds.has(id))).length;
                  const collectedRevenue = db.payments
                    .filter((p) => p.status === 'completed' && p.classId && classIds.has(p.classId))
                    .reduce((s, p) => s + p.amount, 0);
                  const sessions = classes.length;
                  const payout = calculateLecturerPayout(t, { collectedRevenue, studentCount, sessionsConducted: sessions });
                  return (
                    <tr key={t.id}>
                      <td className="py-3 text-xs font-bold" style={{ color: 'var(--theme-primary)' }}>{t.name}</td>
                      <td className="py-3 text-xs text-[#64748B] capitalize">{tr(t.commissionType.replace('_', ' '))} ({t.commissionValue}{t.commissionType === 'percentage' ? '%' : ' LKR'})</td>
                      <td className="py-3 text-xs font-mono-num text-right">{formatLkr(collectedRevenue)}</td>
                      <td className="py-3 text-xs font-mono-num text-right">{studentCount}</td>
                      <td className="py-3 text-xs font-mono-num text-right">{sessions}</td>
                      <td className="py-3 text-xs font-mono-num font-bold text-right text-[#15803D]">{formatLkr(payout)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  // Default view: Payment History (large-scale with KPI strip, multi-filter, pagination, print & void)
  const filteredPayments = db.payments.filter((p) => {
    if (historyDateMode === 'today' && p.date !== today) return false;
    if (historyDateMode === 'month' && p.month !== currentMonth) return false;
    if (historyDateMode === 'custom' && p.date !== historyCustomDate) return false;
    if (historyClassFilter !== 'All' && p.classId !== historyClassFilter) return false;
    if (historyMethodFilter !== 'All' && p.method !== historyMethodFilter) return false;
    if (historyStatusFilter !== 'All' && p.status !== historyStatusFilter) return false;
    const q = historySearch.trim();
    if (!q) return true;
    const st = studentById.get(p.studentId);
    return (
      p.receiptNo.toLowerCase().includes(q.toLowerCase()) ||
      (st ? matchesStudentSearch(st, q) : p.studentId.toLowerCase().includes(q.toLowerCase()))
    );
  });

  const payTotals = filteredPayments.reduce(
    (acc, p) => {
      if (p.status === 'completed') {
        acc.total += p.amount;
        acc.count += 1;
        if (p.method === 'Cash') acc.cash += p.amount;
        else acc.other += p.amount;
      }
      return acc;
    },
    { total: 0, cash: 0, other: 0, count: 0 },
  );

  const histTotalPages = Math.max(1, Math.ceil(filteredPayments.length / historyPageSize));
  const safeHistPage = Math.min(historyPage, histTotalPages);
  const paginatedPayments = filteredPayments.slice(
    (safeHistPage - 1) * historyPageSize,
    safeHistPage * historyPageSize,
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap justify-between items-end gap-4">
        <div>
          <h1 className="text-2xl font-bold" style={{ color: 'var(--theme-primary)' }}>{tr('Payment History')}</h1>
          <p className="text-sm text-[#64748B] mt-0.5">{tr('All fee collections recorded across cash counters.')}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            downloadCsv(
              'myclass-payments.csv',
              ['Receipt', 'Date', 'Time', 'Student ID', 'Student', 'Class', 'Month', 'Category', 'Method', 'Discount', 'Amount', 'Status'],
              filteredPayments.map((p) => [
                p.receiptNo,
                p.date,
                p.time,
                p.studentId,
                studentById.get(p.studentId)?.name ?? p.studentId,
                p.classId ? classById.get(p.classId)?.title ?? p.classId : '',
                p.month,
                p.category,
                p.method,
                p.discount,
                p.amount,
                p.status,
              ]),
            );
            pushToast(`Exported ${filteredPayments.length} payments to CSV.`, 'success');
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:bg-slate-50 min-h-[38px]"
        >
          <Download className="w-3.5 h-3.5" /> {tr('Export CSV')}
        </button>
      </div>

      {/* KPI Strip */}
      {db.payments.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: tr('Total Collected'), value: formatLkr(payTotals.total), color: 'var(--theme-primary)' },
            { label: tr('Cash Collected'), value: formatLkr(payTotals.cash), color: '#15803D' },
            { label: tr('Card / Transfer'), value: formatLkr(payTotals.other), color: 'var(--theme-accent-ink)' },
            { label: tr('Valid Receipts'), value: payTotals.count.toLocaleString('en-LK'), color: '#475569' },
          ].map((k) => (
            <div key={k.label} className="bg-white border border-slate-200 rounded-xl px-4 py-3">
              <p className="text-[11px] font-medium text-[#64748B] truncate">{k.label}</p>
              <p className="text-lg sm:text-xl font-bold font-mono-num mt-0.5 truncate" style={{ color: k.color }}>
                {k.value}
              </p>
            </div>
          ))}
        </div>
      )}

      {db.payments.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 flex flex-wrap gap-2.5 items-center">
          <input
            type="search"
            value={historySearch}
            onChange={(e) => {
              setHistorySearch(e.target.value);
              setHistoryPage(1);
            }}
            placeholder={tr('Search receipt no., student name, ID, or phone...')}
            className="flex-1 min-w-[200px] px-3 py-2 text-xs border border-slate-200 rounded-lg bg-[#F8FAFC] focus:bg-white min-h-[38px]"
          />
          <select
            value={historyDateMode}
            onChange={(e) => {
              setHistoryDateMode(e.target.value as typeof historyDateMode);
              setHistoryPage(1);
            }}
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white min-h-[38px]"
          >
            <option value="all">{tr('All Dates')}</option>
            <option value="today">{tr('Today')}</option>
            <option value="month">{tr('This Month')}</option>
            <option value="custom">{tr('Pick Date')}</option>
          </select>
          {historyDateMode === 'custom' && (
            <input
              type="date"
              value={historyCustomDate}
              onChange={(e) => {
                setHistoryCustomDate(e.target.value);
                setHistoryPage(1);
              }}
              className="px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg bg-white min-h-[38px]"
            />
          )}
          <select
            value={historyClassFilter}
            onChange={(e) => {
              setHistoryClassFilter(e.target.value);
              setHistoryPage(1);
            }}
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white min-h-[38px] max-w-[190px]"
          >
            <option value="All">{tr('All Classes')}</option>
            {db.classes.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
          <select
            value={historyMethodFilter}
            onChange={(e) => {
              setHistoryMethodFilter(e.target.value);
              setHistoryPage(1);
            }}
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white min-h-[38px]"
          >
            <option value="All">{tr('All Methods')}</option>
            {['Cash', 'Bank Transfer', 'Card', 'Split'].map((m) => <option key={m} value={m}>{tr(m)}</option>)}
          </select>
          <select
            value={historyStatusFilter}
            onChange={(e) => {
              setHistoryStatusFilter(e.target.value);
              setHistoryPage(1);
            }}
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white min-h-[38px]"
          >
            <option value="All">{tr('All Statuses')}</option>
            <option value="completed">{tr('Completed')}</option>
            <option value="refunded">{tr('Refunded')}</option>
          </select>
        </div>
      )}

      {db.payments.length === 0 ? (
        <EmptyState
          title="No payments recorded yet"
          description="Collect tuition fees in the POS Counter to see payment records and receipts here."
          actionLabel="Open POS Counter"
          onAction={() => setDashboardSection('pos')}
        />
      ) : filteredPayments.length === 0 ? (
        <EmptyState
          title="No matching payments"
          description="Try clearing your search or date filters."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-5">
          <div className="overflow-x-auto max-h-[65vh] overflow-y-auto thin-scroll">
            <table className="w-full text-left text-sm min-w-[780px]">
              <thead className="sticky top-0 bg-white z-10 shadow-[0_1px_0_0_#e2e8f0]">
                <tr className="text-xs text-[#64748B]">
                  <th className="py-2.5 pr-3">{tr('Receipt')}</th>
                  <th className="py-2.5 pr-3">{tr('Date')}</th>
                  <th className="py-2.5 pr-3">{tr('Student')}</th>
                  <th className="py-2.5 pr-3">{tr('Class / Category')}</th>
                  <th className="py-2.5 pr-3">{tr('Method')}</th>
                  <th className="py-2.5 pr-3 text-right">{tr('Amount')}</th>
                  <th className="py-2.5 pr-3 text-right">{tr('Status')}</th>
                  <th className="py-2.5 text-right">{tr('Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedPayments.map((p) => (
                  <tr key={p.id} className={`hover:bg-slate-50 ${p.status === 'refunded' ? 'bg-rose-50/40' : ''}`}>
                    <td className="py-2.5 pr-3 font-mono-num text-xs font-semibold whitespace-nowrap" style={{ color: 'var(--theme-primary)' }}>
                      {p.receiptNo}
                      {p.referenceNo && (
                        <span className="block text-[10px] font-normal text-[#64748B]">Ref: {p.referenceNo}</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 font-mono-num text-xs whitespace-nowrap">{p.date} {p.time}</td>
                    <td className="py-2.5 pr-3 text-xs">{studentById.get(p.studentId)?.name ?? p.studentId}</td>
                    <td className="py-2.5 pr-3 text-xs text-[#475569]">
                      {p.classId ? classById.get(p.classId)?.title ?? tr(p.category) : tr(p.category)}
                      <span className="text-[10px] text-[#64748B] font-mono-num ml-1.5">({p.month})</span>
                      {p.status === 'refunded' && p.revokeReason && (
                        <span className="block text-[11px] text-rose-700 font-medium mt-0.5">
                          {tr('Revoked')}: {p.revokeReason}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-[#64748B] whitespace-nowrap">{tr(p.method)}</td>
                    <td className={`py-2.5 pr-3 text-xs font-mono-num font-bold text-right whitespace-nowrap ${p.status === 'refunded' ? 'line-through text-slate-400' : ''}`}>
                      {formatLkr(p.amount)}
                    </td>
                    <td className="py-2.5 pr-3 text-right whitespace-nowrap"><StatusLabel status={p.status} /></td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveReceiptId(p.id);
                            setReceiptPreviewModal(p);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-slate-200 bg-white hover:bg-slate-50 rounded-lg text-[#0F172A]"
                        >
                          <Printer className="w-3.5 h-3.5" /> {tr('Receipt')}
                        </button>
                        {p.status === 'completed' && (
                          <button
                            type="button"
                            onClick={() => {
                              setVoidTarget(p);
                              setVoidReason('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-rose-200 bg-rose-50 hover:bg-rose-100 rounded-lg text-rose-700"
                          >
                            <Ban className="w-3.5 h-3.5" /> {tr('Revoke')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={safeHistPage}
            pageSize={historyPageSize}
            total={filteredPayments.length}
            onPageChange={setHistoryPage}
            pageSizeOptions={[25, 50, 100]}
            onPageSizeChange={setHistoryPageSize}
          />
        </div>
      )}

      {receiptPreviewModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setReceiptPreviewModal(null);
          }}
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl p-5 space-y-4 max-w-md w-full flex flex-col items-center">
            {renderReceiptCard(receiptPreviewModal)}
            <div className="flex items-center gap-2 no-print">
              <button
                type="button"
                onClick={() => setReceiptPreviewModal(null)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg"
              >
                {tr('Close')}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="theme-accent-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg"
              >
                <Printer className="w-3.5 h-3.5" /> {tr('Print Receipt')}
              </button>
            </div>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(voidTarget)}
        onClose={() => {
          if (!voidBusy) setVoidTarget(null);
        }}
        title={tr('Revoke / Refund Receipt')}
        subtitle={tr('Requires a reason and immediately updates cloud records and any linked invoice.')}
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
                placeholder={tr('e.g., Wrong student selected, duplicate cash entry, refunded to parent')}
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
