import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Save,
  Send,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type {
  CentreTenant,
  PaymentReminder,
  PlatformBillingConfig,
  SubscriptionPaymentSubmission,
} from '../../types';
import { evaluateInstitutionBilling } from '../../utils/billing';
import { formatLkr } from '../../utils/logic';
import {
  getReceiptBlobCloud,
  reviewSubmissionCloud,
  sendPlatformReminderCloud,
  updateBillingConfigCloud,
  updateCentreCloud,
  type AdminPlatformSnapshot,
} from '../../lib/firebasePlatform';
import { Modal } from '../ui/SharedUI';

interface CompanyPaymentsPanelProps {
  centres: CentreTenant[];
  submissions: SubscriptionPaymentSubmission[];
  reminders: PaymentReminder[];
  billingConfig: PlatformBillingConfig;
  onSnapshot: (snapshot: AdminPlatformSnapshot) => void;
  pushToast: (msg: string, tone?: 'success' | 'info' | 'warning' | 'error') => void;
  tr: (text: string) => string;
}

function dataUrlToBlobUrl(dataUrl: string): string | null {
  try {
    const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
    if (!match) return null;
    const bin = atob(match[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return URL.createObjectURL(new Blob([bytes], { type: match[1] }));
  } catch {
    return null;
  }
}

export const CompanyPaymentsPanel: React.FC<CompanyPaymentsPanelProps> = ({
  centres,
  submissions,
  reminders,
  billingConfig,
  onSnapshot,
  pushToast,
  tr,
}) => {
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [viewing, setViewing] = useState<{
    submission: SubscriptionPaymentSubmission;
    dataUrl: string;
    mimeType: string;
    fileName: string;
    blobUrl: string | null;
  } | null>(null);
  const [rejectTarget, setRejectTarget] = useState<SubscriptionPaymentSubmission | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const [reminderTarget, setReminderTarget] = useState<CentreTenant | null>(null);
  const [remTitle, setRemTitle] = useState('Monthly Payment Reminder');
  const [remMessage, setRemMessage] = useState('');

  const [dueDrafts, setDueDrafts] = useState<Record<string, string>>({});

  const [bankDraft, setBankDraft] = useState<PlatformBillingConfig>({
    monthlySubscriptionsEnabled: billingConfig.monthlySubscriptionsEnabled,
    annualSubscriptionsEnabled: billingConfig.annualSubscriptionsEnabled,
    bankName: billingConfig.bankName || '',
    bankBranch: billingConfig.bankBranch || '',
    accountName: billingConfig.accountName || '',
    accountNumber: billingConfig.accountNumber || '',
    paymentInstructions: billingConfig.paymentInstructions || '',
    reminderDaysBefore: billingConfig.reminderDaysBefore ?? 7,
    restrictAfterDays: billingConfig.restrictAfterDays ?? 15,
    suspendAfterDays: billingConfig.suspendAfterDays ?? 25,
  });
  const [savingBank, setSavingBank] = useState(false);

  useEffect(() => {
    setBankDraft({
      monthlySubscriptionsEnabled: billingConfig.monthlySubscriptionsEnabled,
      annualSubscriptionsEnabled: billingConfig.annualSubscriptionsEnabled,
      bankName: billingConfig.bankName || '',
      bankBranch: billingConfig.bankBranch || '',
      accountName: billingConfig.accountName || '',
      accountNumber: billingConfig.accountNumber || '',
      paymentInstructions: billingConfig.paymentInstructions || '',
      reminderDaysBefore: billingConfig.reminderDaysBefore ?? 7,
      restrictAfterDays: billingConfig.restrictAfterDays ?? 15,
      suspendAfterDays: billingConfig.suspendAfterDays ?? 25,
    });
  }, [billingConfig]);

  useEffect(() => {
    return () => {
      if (viewing?.blobUrl) URL.revokeObjectURL(viewing.blobUrl);
    };
  }, [viewing]);

  const evaluatedCentres = useMemo(
    () =>
      centres.map((centre) => ({
        centre,
        evaluation: evaluateInstitutionBilling({
          status: centre.status,
          renewalDate: centre.renewalDate,
          reminderDaysBefore: billingConfig.reminderDaysBefore ?? 7,
          restrictAfterDays: billingConfig.restrictAfterDays ?? 15,
          suspendAfterDays: billingConfig.suspendAfterDays ?? 25,
        }),
      })),
    [centres, billingConfig],
  );

  const pendingCount = submissions.filter((s) => s.status === 'pending').length;
  const approvedTotal = submissions
    .filter((s) => s.status === 'approved')
    .reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
  const restrictedCount = evaluatedCentres.filter(
    (x) => x.evaluation.isRestricted && !x.evaluation.isSuspendedOverdue,
  ).length;
  const suspendedOverdueCount = evaluatedCentres.filter((x) => x.evaluation.isSuspendedOverdue).length;

  const filteredSubmissions = useMemo(() => {
    if (filter === 'all') return submissions;
    return submissions.filter((s) => s.status === filter);
  }, [submissions, filter]);

  const handleViewReceipt = async (submission: SubscriptionPaymentSubmission) => {
    setBusyId(submission.id);
    try {
      const data = await getReceiptBlobCloud(submission.id);
      if (!data) {
        pushToast('Could not load receipt file from Firestore.', 'error');
        return;
      }
      const blobUrl = data.mimeType === 'application/pdf' ? dataUrlToBlobUrl(data.dataUrl) : null;
      setViewing({
        submission,
        dataUrl: data.dataUrl,
        mimeType: data.mimeType,
        fileName: data.fileName || submission.receiptFileName,
        blobUrl,
      });
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not load receipt file.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleApprove = async (submission: SubscriptionPaymentSubmission) => {
    setBusyId(submission.id);
    try {
      const updated = await reviewSubmissionCloud({ submissionId: submission.id, action: 'approve' });
      onSnapshot(updated);
      pushToast(`Approved payment from ${submission.institutionName}. Due date extended automatically.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not approve receipt.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setBusyId(rejectTarget.id);
    try {
      const updated = await reviewSubmissionCloud({
        submissionId: rejectTarget.id,
        action: 'reject',
        rejectionReason: rejectReason.trim(),
      });
      onSnapshot(updated);
      pushToast(`Rejected receipt from ${rejectTarget.institutionName}. Owner notified.`, 'info');
      setRejectTarget(null);
      setRejectReason('');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not reject receipt.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveDueDate = async (centre: CentreTenant) => {
    const nextDate = dueDrafts[centre.id];
    if (!nextDate) return;
    setBusyId(centre.id);
    try {
      const updated = await updateCentreCloud(centre.id, { renewalDate: nextDate });
      onSnapshot(updated);
      pushToast(`Updated due date for ${centre.name} to ${nextDate}.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not update due date.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSendReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reminderTarget) return;
    setBusyId(reminderTarget.id);
    try {
      const updated = await sendPlatformReminderCloud({
        centreId: reminderTarget.id,
        title: remTitle.trim() || 'Monthly Payment Reminder',
        message: remMessage.trim(),
        dueDate: reminderTarget.renewalDate,
      });
      onSnapshot(updated);
      pushToast(`Reminder sent to ${reminderTarget.name}.`, 'success');
      setReminderTarget(null);
      setRemMessage('');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not send reminder.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveBankConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBank(true);
    try {
      const updated = await updateBillingConfigCloud({
        bankName: bankDraft.bankName,
        bankBranch: bankDraft.bankBranch,
        accountName: bankDraft.accountName,
        accountNumber: bankDraft.accountNumber,
        paymentInstructions: bankDraft.paymentInstructions,
        reminderDaysBefore: Number(bankDraft.reminderDaysBefore) || 7,
        restrictAfterDays: Number(bankDraft.restrictAfterDays) || 15,
        suspendAfterDays: Number(bankDraft.suspendAfterDays) || 25,
      });
      onSnapshot(updated);
      pushToast('Company bank details & auto-restriction policy saved.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not save bank policy.', 'error');
    } finally {
      setSavingBank(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-[#64748B]">{tr('Pending Receipt Reviews')}</p>
          <p className="text-2xl font-black font-mono-num text-[#B45309] mt-1">{pendingCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-[#64748B]">{tr('Approved Receipts Total')}</p>
          <p className="text-xl font-black font-mono-num text-[#059669] mt-1">{formatLkr(approvedTotal)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-[#64748B]">{tr('Restricted (Days 15–25)')}</p>
          <p className="text-2xl font-black font-mono-num text-[#D97706] mt-1">{restrictedCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-[#64748B]">{tr('Suspended (25+ Days Overdue)')}</p>
          <p className="text-2xl font-black font-mono-num text-[#DC2626] mt-1">{suspendedOverdueCount}</p>
        </div>
      </div>

      {/* Receipt Submissions Review Table */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0F172A]">{tr('Institution Payment Receipt Submissions')}</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              {tr('Review uploaded bank slips. Approving extends the due date and lifts any restriction automatically.')}
            </p>
          </div>
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs">
            {(['pending', 'approved', 'rejected', 'all'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1.5 rounded-lg font-semibold capitalize ${
                  filter === tab ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {tr(tab)}
                {tab === 'pending' && pendingCount > 0 ? ` (${pendingCount})` : ''}
              </button>
            ))}
          </div>
        </div>

        {filteredSubmissions.length === 0 ? (
          <p className="text-xs text-[#64748B] py-8 text-center border border-dashed border-slate-200 rounded-xl">
            {tr('No payment receipts in this view.')}
          </p>
        ) : (
          <div className="overflow-x-auto thin-scroll">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[#64748B] border-b border-slate-200">
                  <th className="py-2 pr-3 font-semibold">{tr('Institution')}</th>
                  <th className="py-2 pr-3 font-semibold">{tr('Month')}</th>
                  <th className="py-2 pr-3 font-semibold">{tr('Amount')}</th>
                  <th className="py-2 pr-3 font-semibold">{tr('Reference')}</th>
                  <th className="py-2 pr-3 font-semibold">{tr('Status')}</th>
                  <th className="py-2 text-right font-semibold">{tr('Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSubmissions.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 pr-3">
                      <p className="font-bold text-[#0F172A]">{s.institutionName}</p>
                      <p className="text-[11px] font-mono-num text-[#64748B]">
                        {s.institutionCode} · {s.paymentDate}
                      </p>
                    </td>
                    <td className="py-3 pr-3 font-mono-num text-[#475569]">{s.billingMonth}</td>
                    <td className="py-3 pr-3 font-mono-num font-bold text-[#0F172A]">{formatLkr(s.amount)}</td>
                    <td className="py-3 pr-3 font-mono-num text-[#475569]">
                      <p>{s.referenceNo}</p>
                      <p className="text-[10.5px] text-[#64748B]">{s.method}</p>
                    </td>
                    <td className="py-3 pr-3">
                      {s.status === 'approved' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[#15803D] font-bold text-[10.5px]">
                          <CheckCircle2 className="w-3 h-3" /> {tr('Approved')}
                        </span>
                      ) : s.status === 'rejected' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 border border-red-200 text-[#DC2626] font-bold text-[10.5px]">
                          <XCircle className="w-3 h-3" /> {tr('Rejected')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[#92400E] font-bold text-[10.5px]">
                          <Clock className="w-3 h-3" /> {tr('Pending')}
                        </span>
                      )}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === s.id}
                          onClick={() => void handleViewReceipt(s)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 font-semibold"
                        >
                          <Eye className="w-3.5 h-3.5" /> {tr('Receipt')}
                        </button>
                        {s.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              disabled={busyId === s.id}
                              onClick={() => void handleApprove(s)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#059669] hover:bg-emerald-700 text-white font-semibold disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> {tr('Approve')}
                            </button>
                            <button
                              type="button"
                              disabled={busyId === s.id}
                              onClick={() => {
                                setRejectTarget(s);
                                setRejectReason('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-red-200 text-[#DC2626] hover:bg-red-50 font-semibold disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" /> {tr('Reject')}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Institution Due Dates & Manual Reminders */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-[var(--theme-accent)]" />
          <h2 className="text-base font-bold text-[#0F172A]">{tr('Institution Due Dates & Payment Reminders')}</h2>
        </div>
        {evaluatedCentres.length === 0 ? (
          <p className="text-xs text-[#64748B] py-4">{tr('No institutions registered yet.')}</p>
        ) : (
          <div className="overflow-x-auto thin-scroll">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[#64748B] border-b border-slate-200">
                  <th className="py-2 pr-3 font-semibold">{tr('Institution')}</th>
                  <th className="py-2 pr-3 font-semibold">{tr('Fee')}</th>
                  <th className="py-2 pr-3 font-semibold">{tr('Standing')}</th>
                  <th className="py-2 pr-3 font-semibold">{tr('Due Date')}</th>
                  <th className="py-2 text-right font-semibold">{tr('Reminder')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {evaluatedCentres.map(({ centre, evaluation }) => {
                  const centreRemCount = reminders.filter((r) => r.centreId === centre.id && !r.acknowledgedAt).length;
                  return (
                    <tr key={centre.id}>
                      <td className="py-3 pr-3">
                        <p className="font-bold text-[#0F172A]">{centre.name}</p>
                        <p className="text-[11px] font-mono-num text-[#64748B]">{centre.institutionCode || centre.id}</p>
                      </td>
                      <td className="py-3 pr-3 font-mono-num font-semibold text-[#0F172A]">
                        {formatLkr(centre.monthlyFee)}/mo
                      </td>
                      <td className="py-3 pr-3">
                        {evaluation.isSuspendedOverdue ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 border border-red-200 text-[#DC2626] font-bold text-[10.5px]">
                            <ShieldAlert className="w-3 h-3" /> {evaluation.daysOverdue}d {tr('Overdue · Suspended')}
                          </span>
                        ) : evaluation.isRestricted ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-300 text-[#B45309] font-bold text-[10.5px]">
                            <AlertTriangle className="w-3 h-3" /> {evaluation.daysOverdue}d {tr('Overdue · Restricted')}
                          </span>
                        ) : evaluation.daysOverdue > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[#92400E] font-bold text-[10.5px]">
                            {evaluation.daysOverdue}d {tr('Overdue')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[#15803D] font-bold text-[10.5px]">
                            {tr(evaluation.label)}
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="date"
                            value={dueDrafts[centre.id] ?? centre.renewalDate}
                            onChange={(e) => setDueDrafts((prev) => ({ ...prev, [centre.id]: e.target.value }))}
                            className="px-2 py-1 border border-slate-300 rounded-lg font-mono-num text-[11px]"
                          />
                          {dueDrafts[centre.id] && dueDrafts[centre.id] !== centre.renewalDate && (
                            <button
                              type="button"
                              disabled={busyId === centre.id}
                              onClick={() => void handleSaveDueDate(centre)}
                              className="p-1.5 rounded-lg theme-accent-btn"
                              title={tr('Save due date')}
                            >
                              <Save className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setReminderTarget(centre);
                            setRemTitle('Monthly Payment Reminder');
                            setRemMessage(
                              `Your monthly subscription (${formatLkr(centre.monthlyFee)}) is due on ${centre.renewalDate}. Please transfer and upload your receipt to avoid Day 15 restriction.`,
                            );
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 font-semibold"
                        >
                          <Send className="w-3.5 h-3.5" />
                          {tr('Send Reminder')}
                          {centreRemCount > 0 ? ` (${centreRemCount})` : ''}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Company Bank Account Details & Grace Policy Settings */}
      <form onSubmit={(e) => void handleSaveBankConfig(e)} className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Building2 className="w-4 h-4 text-[var(--theme-accent)]" />
          <div>
            <h2 className="text-base font-bold text-[#0F172A]">{tr('Company Bank Details & Auto-Restriction Policy')}</h2>
            <p className="text-xs text-[#64748B]">
              {tr('Shown to institution owners when they transfer their monthly subscription and upload receipts.')}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="block">
            <span className="font-semibold text-[#475569]">{tr('Bank Name')}</span>
            <input
              type="text"
              value={bankDraft.bankName || ''}
              onChange={(e) => setBankDraft((p) => ({ ...p, bankName: e.target.value }))}
              placeholder="e.g. Commercial Bank"
              className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl"
            />
          </label>
          <label className="block">
            <span className="font-semibold text-[#475569]">{tr('Branch')}</span>
            <input
              type="text"
              value={bankDraft.bankBranch || ''}
              onChange={(e) => setBankDraft((p) => ({ ...p, bankBranch: e.target.value }))}
              placeholder="e.g. Colombo 03"
              className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl"
            />
          </label>
          <label className="block">
            <span className="font-semibold text-[#475569]">{tr('Account Holder Name')}</span>
            <input
              type="text"
              value={bankDraft.accountName || ''}
              onChange={(e) => setBankDraft((p) => ({ ...p, accountName: e.target.value }))}
              placeholder="MyClass Education Systems"
              className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl"
            />
          </label>
          <label className="block">
            <span className="font-semibold text-[#475569]">{tr('Account Number')}</span>
            <input
              type="text"
              value={bankDraft.accountNumber || ''}
              onChange={(e) => setBankDraft((p) => ({ ...p, accountNumber: e.target.value }))}
              placeholder="8001234567"
              className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl font-mono-num"
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="font-semibold text-[#475569]">{tr('Transfer Instructions')}</span>
            <textarea
              rows={2}
              value={bankDraft.paymentInstructions || ''}
              onChange={(e) => setBankDraft((p) => ({ ...p, paymentInstructions: e.target.value }))}
              className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl"
            />
          </label>
          <label className="block">
            <span className="font-semibold text-[#475569]">{tr('Reminder Days Before Due')}</span>
            <input
              type="number"
              min={1}
              max={30}
              value={bankDraft.reminderDaysBefore ?? 7}
              onChange={(e) => setBankDraft((p) => ({ ...p, reminderDaysBefore: Number(e.target.value) }))}
              className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl font-mono-num"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="font-semibold text-[#475569]">{tr('Restrict After (Days)')}</span>
              <input
                type="number"
                min={1}
                max={60}
                value={bankDraft.restrictAfterDays ?? 15}
                onChange={(e) => setBankDraft((p) => ({ ...p, restrictAfterDays: Number(e.target.value) }))}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl font-mono-num"
              />
            </label>
            <label className="block">
              <span className="font-semibold text-[#475569]">{tr('Suspend After (Days)')}</span>
              <input
                type="number"
                min={2}
                max={120}
                value={bankDraft.suspendAfterDays ?? 25}
                onChange={(e) => setBankDraft((p) => ({ ...p, suspendAfterDays: Number(e.target.value) }))}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl font-mono-num"
              />
            </label>
          </div>
        </div>
        <button
          type="submit"
          disabled={savingBank}
          className="theme-accent-btn px-5 py-2.5 text-xs font-bold rounded-xl disabled:opacity-60"
        >
          {savingBank ? tr('Saving...') : tr('Save Bank & Grace Policy')}
        </button>
      </form>

      {/* Receipt Preview Modal */}
      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={viewing ? `${viewing.submission.institutionName} · ${viewing.submission.referenceNo}` : ''}
        maxWidth="2xl"
      >
        {viewing && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
              <span>
                <strong>{formatLkr(viewing.submission.amount)}</strong> · {viewing.submission.billingMonth} ·{' '}
                {viewing.submission.method}
              </span>
              <a
                href={viewing.blobUrl || viewing.dataUrl}
                download={viewing.fileName}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 font-semibold text-[#0F172A]"
              >
                <Download className="w-3.5 h-3.5" /> {tr('Download')}
              </a>
            </div>
            {viewing.submission.note && (
              <p className="text-xs bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-[#475569]">
                <strong>{tr('Owner note')}:</strong> {viewing.submission.note}
              </p>
            )}
            {viewing.mimeType.startsWith('image/') ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-2 flex justify-center">
                <img
                  src={viewing.dataUrl}
                  alt={viewing.fileName}
                  className="max-h-[60vh] w-auto rounded-lg object-contain"
                />
              </div>
            ) : viewing.blobUrl ? (
              <object
                data={viewing.blobUrl}
                type="application/pdf"
                className="w-full h-[60vh] rounded-xl border border-slate-200"
              >
                <p className="text-xs text-[#64748B] p-4">{tr('Use the Download button above to inspect this PDF.')}</p>
              </object>
            ) : null}
            {viewing.submission.status === 'pending' && (
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    const target = viewing.submission;
                    setViewing(null);
                    setRejectTarget(target);
                    setRejectReason('');
                  }}
                  className="px-4 py-2 text-xs font-semibold border border-red-200 text-[#DC2626] rounded-xl hover:bg-red-50"
                >
                  {tr('Reject')}
                </button>
                <button
                  type="button"
                  disabled={busyId === viewing.submission.id}
                  onClick={async () => {
                    const target = viewing.submission;
                    setViewing(null);
                    await handleApprove(target);
                  }}
                  className="px-5 py-2 text-xs font-bold bg-[#059669] hover:bg-emerald-700 text-white rounded-xl"
                >
                  {tr('Approve & Extend Due Date')}
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Reject Reason Modal */}
      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title={tr('Reject Payment Receipt')}
        maxWidth="md"
      >
        {rejectTarget && (
          <form onSubmit={(e) => void handleReject(e)} className="space-y-4 text-xs">
            <p className="text-[#475569]">
              {tr(`Provide a reason for rejecting ${rejectTarget.institutionName}'s receipt (Ref: ${rejectTarget.referenceNo}).`)}
            </p>
            <textarea
              rows={3}
              required
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder={tr('e.g. Slip image is blurry or transfer reference could not be matched.')}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-semibold"
              >
                {tr('Cancel')}
              </button>
              <button
                type="submit"
                disabled={busyId === rejectTarget.id}
                className="px-4 py-2 rounded-xl bg-[#DC2626] hover:bg-red-700 text-white font-bold"
              >
                {tr('Reject Receipt')}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Send Reminder Modal */}
      <Modal
        open={Boolean(reminderTarget)}
        onClose={() => setReminderTarget(null)}
        title={reminderTarget ? `${tr('Send Reminder')} · ${reminderTarget.name}` : ''}
        maxWidth="md"
      >
        {reminderTarget && (
          <form onSubmit={(e) => void handleSendReminder(e)} className="space-y-3 text-xs">
            <label className="block">
              <span className="font-semibold text-[#475569]">{tr('Reminder Title')}</span>
              <input
                type="text"
                required
                value={remTitle}
                onChange={(e) => setRemTitle(e.target.value)}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl"
              />
            </label>
            <label className="block">
              <span className="font-semibold text-[#475569]">{tr('Message')}</span>
              <textarea
                rows={3}
                required
                value={remMessage}
                onChange={(e) => setRemMessage(e.target.value)}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReminderTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-semibold"
              >
                {tr('Cancel')}
              </button>
              <button
                type="submit"
                disabled={busyId === reminderTarget.id}
                className="theme-accent-btn px-4 py-2 rounded-xl font-bold inline-flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" /> {tr('Send Reminder')}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
