import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  FileText,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  ShieldAlert,
  Upload,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../data/dataService';
import { auth } from '../../lib/firebase';
import {
  acknowledgeOwnerReminderCloud,
  addOwnerReminderCloud,
  getReceiptBlobCloud,
  saveOwnerReminderPrefsCloud,
  submitPaymentReceiptCloud,
} from '../../lib/firebasePlatform';
import type { SubscriptionPaymentSubmission } from '../../types';
import { getBillingMonthFromDate, getSriLankaTodayIso } from '../../utils/billing';
import { formatLkr } from '../../utils/logic';
import { Modal } from '../ui/SharedUI';

const MAX_UPLOAD_BYTES = 700 * 1024;
const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

async function fileToDataUrl(file: File): Promise<{ dataUrl: string; mimeType: string; sizeBytes: number; fileName: string }> {
  if (!ACCEPTED_TYPES.has(file.type)) {
    throw new Error('Only JPG, PNG, WEBP images or PDF files are supported.');
  }
  if (file.type === 'application/pdf') {
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error('PDF receipt must be smaller than 700 KB.');
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read PDF file.'));
      reader.readAsDataURL(file);
    });
    return { dataUrl, mimeType: 'application/pdf', sizeBytes: file.size, fileName: file.name };
  }

  // Compress images via canvas so phone camera photos stay crisp & well under 700 KB
  const imgUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  if (file.size <= 220 * 1024 && (file.type === 'image/jpeg' || file.type === 'image/webp')) {
    return { dataUrl: imgUrl, mimeType: file.type, sizeBytes: file.size, fileName: file.name };
  }

  const compressed = await new Promise<{ dataUrl: string; sizeBytes: number }>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1280;
      let width = img.naturalWidth || img.width;
      let height = img.naturalHeight || img.height;
      if (width > maxDim || height > maxDim) {
        const scale = maxDim / Math.max(width, height);
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Could not process receipt image.'));
        return;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      let quality = 0.8;
      let dataUrl = canvas.toDataURL('image/jpeg', quality);
      let approxBytes = Math.round(((dataUrl.length - 'data:image/jpeg;base64,'.length) * 3) / 4);
      while (approxBytes > MAX_UPLOAD_BYTES && quality > 0.35) {
        quality -= 0.12;
        dataUrl = canvas.toDataURL('image/jpeg', quality);
        approxBytes = Math.round(((dataUrl.length - 'data:image/jpeg;base64,'.length) * 3) / 4);
      }
      resolve({ dataUrl, sizeBytes: approxBytes });
    };
    img.onerror = () => reject(new Error('Invalid image file.'));
    img.src = imgUrl;
  });

  if (compressed.sizeBytes > MAX_UPLOAD_BYTES) {
    throw new Error('Receipt image is still too large after compression. Please use a smaller image.');
  }
  const safeName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
  return {
    dataUrl: compressed.dataUrl,
    mimeType: 'image/jpeg',
    sizeBytes: compressed.sizeBytes,
    fileName: safeName,
  };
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

export const CompanyBillingModule: React.FC<{ embeddedOnHold?: boolean }> = ({ embeddedOnHold = false }) => {
  const { ownerBilling, setOwnerBilling, refreshOwnerBilling, pushToast, tr, db } = useApp();
  const [loading, setLoading] = useState(!ownerBilling);
  const [submitting, setSubmitting] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [addingReminder, setAddingReminder] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [amount, setAmount] = useState('');
  const [billingMonth, setBillingMonth] = useState(getBillingMonthFromDate(getSriLankaTodayIso()));
  const [paymentDate, setPaymentDate] = useState(getSriLankaTodayIso());
  const [method, setMethod] = useState<'Bank Transfer' | 'Cash Deposit' | 'Online Transfer' | 'Other'>('Bank Transfer');
  const [referenceNo, setReferenceNo] = useState('');
  const [note, setNote] = useState('');
  const [receiptPreview, setReceiptPreview] = useState<{
    dataUrl: string;
    mimeType: string;
    sizeBytes: number;
    fileName: string;
  } | null>(null);

  const [remTitle, setRemTitle] = useState('');
  const [remDate, setRemDate] = useState(getSriLankaTodayIso());
  const [remMessage, setRemMessage] = useState('');

  const [prefEnabled, setPrefEnabled] = useState(true);
  const [prefDaysBefore, setPrefDaysBefore] = useState(7);

  const [viewingReceipt, setViewingReceipt] = useState<{
    submission: SubscriptionPaymentSubmission;
    dataUrl: string;
    mimeType: string;
    fileName: string;
    blobUrl: string | null;
  } | null>(null);
  const [loadingReceiptId, setLoadingReceiptId] = useState<string | null>(null);

  const loadBilling = useCallback(async () => {
    setLoading(true);
    try {
      await refreshOwnerBilling();
    } finally {
      setLoading(false);
    }
  }, [refreshOwnerBilling]);

  useEffect(() => {
    void loadBilling();
  }, [loadBilling]);

  useEffect(() => {
    if (!ownerBilling) return;
    if (!amount && ownerBilling.expectedAmount > 0) {
      setAmount(String(ownerBilling.expectedAmount));
    }
    if (ownerBilling.evaluation?.dueDate) {
      setBillingMonth(getBillingMonthFromDate(ownerBilling.evaluation.dueDate));
      setRemDate(ownerBilling.evaluation.dueDate);
    }
    setPrefEnabled(ownerBilling.centre?.reminderPrefs?.enabled !== false);
    setPrefDaysBefore(
      ownerBilling.centre?.reminderPrefs?.daysBefore ?? ownerBilling.billingConfig.reminderDaysBefore ?? 7,
    );
  }, [ownerBilling?.centre?.id, ownerBilling?.expectedAmount, ownerBilling?.evaluation?.dueDate]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    return () => {
      if (viewingReceipt?.blobUrl) URL.revokeObjectURL(viewingReceipt.blobUrl);
    };
  }, [viewingReceipt]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const processed = await fileToDataUrl(file);
      setReceiptPreview(processed);
      pushToast(`Attached ${processed.fileName} (${Math.max(1, Math.round(processed.sizeBytes / 1024))} KB).`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not attach receipt.', 'error');
      e.target.value = '';
    }
  };

  const handleSubmitReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    const user = auth.currentUser;
    if (!user) {
      pushToast('Please sign in to submit a payment receipt.', 'error');
      return;
    }
    const amtNum = Number(amount);
    if (!Number.isFinite(amtNum) || amtNum <= 0) {
      pushToast('Enter a valid transfer amount in LKR.', 'error');
      return;
    }
    if (!referenceNo.trim()) {
      pushToast('Enter the bank slip or transfer reference number.', 'error');
      return;
    }
    if (!receiptPreview) {
      pushToast('Please upload your payment receipt image or PDF.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const updated = await submitPaymentReceiptCloud({
        institutionName: db.settings.name || ownerBilling?.centre?.name,
        institutionCode: db.settings.institutionCode || ownerBilling?.centre?.institutionCode,
        amount: amtNum,
        billingMonth,
        paymentDate,
        method,
        referenceNo: referenceNo.trim(),
        note: note.trim(),
        receiptDataUrl: receiptPreview.dataUrl,
        receiptFileName: receiptPreview.fileName,
        receiptMimeType: receiptPreview.mimeType,
        receiptSizeBytes: receiptPreview.sizeBytes,
      });
      if (updated) setOwnerBilling(updated);
      setReferenceNo('');
      setNote('');
      setReceiptPreview(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      pushToast('Payment receipt uploaded and sent for Platform Owner verification!', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not upload receipt. Please try again.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveReminderPrefs = async () => {
    const user = auth.currentUser;
    if (!user) return;
    setSavingPrefs(true);
    try {
      const updated = await saveOwnerReminderPrefsCloud({
        enabled: prefEnabled,
        daysBefore: prefDaysBefore,
        institutionName: db.settings.name || ownerBilling?.centre?.name,
        institutionCode: db.settings.institutionCode || ownerBilling?.centre?.institutionCode,
      });
      if (updated) setOwnerBilling(updated);
      pushToast('Payment reminder preferences saved.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not save reminder preferences.', 'error');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleAddReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    const user = auth.currentUser;
    if (!user || !remTitle.trim()) return;
    setAddingReminder(true);
    try {
      const updated = await addOwnerReminderCloud({
        title: remTitle.trim(),
        dueDate: remDate,
        message: remMessage.trim(),
        institutionName: db.settings.name || ownerBilling?.centre?.name,
        institutionCode: db.settings.institutionCode || ownerBilling?.centre?.institutionCode,
      });
      if (updated) setOwnerBilling(updated);
      setRemTitle('');
      setRemMessage('');
      pushToast('Payment reminder added.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not add reminder.', 'error');
    } finally {
      setAddingReminder(false);
    }
  };

  const handleAckReminder = async (id: string) => {
    const user = auth.currentUser;
    if (!user) return;
    try {
      const updated = await acknowledgeOwnerReminderCloud({
        reminderId: id,
        institutionName: db.settings.name || ownerBilling?.centre?.name,
        institutionCode: db.settings.institutionCode || ownerBilling?.centre?.institutionCode,
      });
      if (updated) setOwnerBilling(updated);
      pushToast('Reminder marked as acknowledged.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not acknowledge reminder.', 'error');
    }
  };

  const handleViewReceipt = async (submission: SubscriptionPaymentSubmission) => {
    const user = auth.currentUser;
    if (!user) return;
    setLoadingReceiptId(submission.id);
    try {
      const data = await getReceiptBlobCloud(submission.id);
      if (!data) {
        pushToast('Could not load receipt file from Firestore.', 'error');
        return;
      }
      const blobUrl = data.mimeType === 'application/pdf' ? dataUrlToBlobUrl(data.dataUrl) : null;
      setViewingReceipt({
        submission,
        dataUrl: data.dataUrl,
        mimeType: data.mimeType,
        fileName: data.fileName || submission.receiptFileName,
        blobUrl,
      });
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not load receipt file.', 'error');
    } finally {
      setLoadingReceiptId(null);
    }
  };

  const copyText = (text: string, label: string) => {
    if (!text) return;
    void navigator.clipboard?.writeText(text);
    pushToast(`${label} copied.`, 'success');
  };

  const ev = ownerBilling?.evaluation;
  const activeReminders = useMemo(
    () => (ownerBilling?.reminders || []).filter((r) => !r.acknowledgedAt),
    [ownerBilling?.reminders],
  );

  const tierStyles = (() => {
    if (!ev) return { bg: 'bg-slate-50 border-slate-200', text: 'text-slate-700', icon: Clock };
    if (ev.tier === 'suspended_overdue' || ev.tier === 'manual_hold') {
      return { bg: 'bg-red-50 border-red-200', text: 'text-[#DC2626]', icon: ShieldAlert };
    }
    if (ev.tier === 'restricted') {
      return { bg: 'bg-amber-50 border-amber-300', text: 'text-[#B45309]', icon: AlertTriangle };
    }
    if (ev.tier === 'overdue_reminder' || ev.tier === 'due_today' || ev.tier === 'due_soon') {
      return { bg: 'bg-amber-50 border-amber-200', text: 'text-[#92400E]', icon: Bell };
    }
    return { bg: 'bg-emerald-50 border-emerald-200', text: 'text-[#15803D]', icon: CheckCircle2 };
  })();
  const TierIcon = tierStyles.icon;

  const progressPct = ev
    ? Math.min(100, Math.round((ev.daysOverdue / Math.max(1, ev.suspendAfterDays)) * 100))
    : 0;

  if (loading && !ownerBilling) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 flex items-center justify-center gap-3 text-xs text-[#64748B]">
        <RefreshCw className="w-4 h-4 animate-spin text-[var(--theme-accent)]" />
        {tr('Loading company billing & payment status...')}
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {!embeddedOnHold && (
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 sm:gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight" style={{ color: 'var(--theme-primary)' }}>
              {tr('Company Subscription & Receipts')}
            </h1>
            <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">
              {tr('Upload your monthly payment receipt, manage reminders, and track account standing.')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadBilling()}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-slate-200 bg-white rounded-xl hover:bg-slate-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {tr('Refresh Status')}
          </button>
        </div>
      )}

      {!ownerBilling?.found && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 text-xs text-amber-900">
          <p className="font-bold">{tr('Institution record not linked yet')}</p>
          <p className="mt-1">
            {tr('Register your institute under the same email address as this account so monthly billing, reminders, and receipt uploads can connect to the Platform Owner.')}
          </p>
        </div>
      )}

      {/* Status + 15/25 Day Grace Policy Card */}
      {ownerBilling?.found && ev && (
        <div className={`border rounded-2xl p-5 space-y-4 ${tierStyles.bg}`}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white border border-slate-200/80 flex items-center justify-center shrink-0">
                <TierIcon className={`w-5 h-5 ${tierStyles.text}`} />
              </div>
              <div className="min-w-0">
                <p className={`text-sm font-bold ${tierStyles.text}`}>{tr(ev.label)}</p>
                <p className="text-xs text-[#475569] mt-0.5 leading-relaxed">{tr(ev.summary)}</p>
              </div>
            </div>
            <div className="text-left sm:text-right shrink-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                {tr(ownerBilling.centre?.billingCycle === 'annual' ? 'Annual Fee' : 'Monthly Fee')}
              </p>
              <p className="text-xl font-extrabold font-mono-num text-[#0F172A]">
                {formatLkr(ownerBilling.expectedAmount)}
              </p>
              <p className="text-[11px] text-[#64748B] font-mono-num">
                {tr('Due')}: {ev.dueDate}
              </p>
            </div>
          </div>

          {ownerBilling.pendingSubmissionCount > 0 && (
            <div className="bg-white/90 border border-sky-200 rounded-xl px-3.5 py-2.5 text-xs text-[#0F4C81] flex items-center gap-2">
              <Clock className="w-4 h-4 shrink-0" />
              <span>
                {tr(`You have ${ownerBilling.pendingSubmissionCount} payment receipt(s) awaiting Platform Owner approval. Once approved, your due date updates automatically and any restriction is lifted.`)}
              </span>
            </div>
          )}

          {/* Overdue Grace Timeline */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#475569]">
              <span>{tr('Grace Timeline')}</span>
              <span className="font-mono-num">
                {ev.daysOverdue === 0
                  ? `${ev.daysUntilDue} ${tr('days until due')}`
                  : `${ev.daysOverdue} / ${ev.suspendAfterDays} ${tr('days overdue')}`}
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-white/90 border border-slate-200 overflow-hidden relative">
              <div
                className={`h-full transition-all ${
                  ev.isSuspendedOverdue
                    ? 'bg-[#DC2626]'
                    : ev.isRestricted
                    ? 'bg-[#D97706]'
                    : ev.daysOverdue > 0
                    ? 'bg-amber-500'
                    : 'bg-[#059669]'
                }`}
                style={{ width: `${ev.daysOverdue === 0 ? 4 : progressPct}%` }}
              />
              {/* 15-day marker */}
              <span
                className="absolute top-0 bottom-0 w-0.5 bg-slate-900/40"
                style={{ left: `${Math.round((ev.restrictAfterDays / Math.max(1, ev.suspendAfterDays)) * 100)}%` }}
                title={tr(`Day ${ev.restrictAfterDays}: Temporary Restriction`)}
              />
            </div>
            <div className="grid grid-cols-3 gap-2 text-[10.5px] text-[#475569]">
              <div>
                <strong className="text-[#0F172A]">{tr(`Days 1–${ev.restrictAfterDays - 1}`)}</strong>
                <p>{tr('Reminders · Full access')}</p>
              </div>
              <div className="text-center">
                <strong className="text-[#B45309]">{tr(`Days ${ev.restrictAfterDays}–${ev.suspendAfterDays}`)}</strong>
                <p>{tr('Attendance & Payments only')}</p>
              </div>
              <div className="text-right">
                <strong className="text-[#DC2626]">{tr(`After Day ${ev.suspendAfterDays}`)}</strong>
                <p>{tr('Account suspended')}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Upload Receipt Form */}
        <form
          onSubmit={(e) => void handleSubmitReceipt(e)}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#0F172A]">{tr('Submit Monthly Payment Receipt')}</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                {tr('Upload a clear JPG, PNG, WEBP photo or PDF of your bank slip (max 700 KB).')}
              </p>
            </div>
            <Upload className="w-5 h-5 text-[var(--theme-accent)] shrink-0" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="block">
              <span className="font-semibold text-[#475569]">{tr('Amount Paid (LKR)')}</span>
              <input
                type="number"
                min="1"
                step="1"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="5900"
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl font-mono-num"
              />
            </label>
            <label className="block">
              <span className="font-semibold text-[#475569]">{tr('Billing Month')}</span>
              <input
                type="month"
                required
                value={billingMonth}
                onChange={(e) => setBillingMonth(e.target.value)}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl font-mono-num"
              />
            </label>
            <label className="block">
              <span className="font-semibold text-[#475569]">{tr('Payment Date')}</span>
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl font-mono-num"
              />
            </label>
            <label className="block">
              <span className="font-semibold text-[#475569]">{tr('Payment Method')}</span>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as typeof method)}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
              >
                <option value="Bank Transfer">{tr('Bank Transfer')}</option>
                <option value="Cash Deposit">{tr('Cash Deposit')}</option>
                <option value="Online Transfer">{tr('Online Transfer')}</option>
                <option value="Other">{tr('Other')}</option>
              </select>
            </label>
          </div>

          <label className="block text-xs">
            <span className="font-semibold text-[#475569]">{tr('Slip / Transfer Reference Number')}</span>
            <input
              type="text"
              required
              maxLength={80}
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              placeholder={tr('e.g. TXN-98451230 or branch deposit slip ID')}
              className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl font-mono-num"
            />
          </label>

          <label className="block text-xs">
            <span className="font-semibold text-[#475569]">{tr('Note (Optional)')}</span>
            <input
              type="text"
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={tr('Optional message for the accounts team')}
              className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl"
            />
          </label>

          <div className="space-y-2">
            <span className="text-xs font-semibold text-[#475569] block">{tr('Upload Receipt File')}</span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full border-2 border-dashed border-slate-300 hover:border-[var(--theme-accent)] rounded-xl p-4 text-center transition-colors bg-slate-50/70"
            >
              {receiptPreview ? (
                <div className="flex items-center justify-between gap-3 text-left">
                  <div className="flex items-center gap-3 min-w-0">
                    {receiptPreview.mimeType.startsWith('image/') ? (
                      <img
                        src={receiptPreview.dataUrl}
                        alt={receiptPreview.fileName}
                        className="w-12 h-12 rounded-lg object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5 text-[var(--theme-accent)]" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#0F172A] truncate">{receiptPreview.fileName}</p>
                      <p className="text-[11px] text-[#64748B]">
                        {Math.max(1, Math.round(receiptPreview.sizeBytes / 1024))} KB · {tr('Click to replace')}
                      </p>
                    </div>
                  </div>
                  <CheckCircle2 className="w-5 h-5 text-[#059669] shrink-0" />
                </div>
              ) : (
                <div className="flex flex-col items-center gap-1.5 py-2">
                  <div className="w-10 h-10 rounded-full bg-white border border-slate-200 flex items-center justify-center">
                    <ImageIcon className="w-5 h-5 text-[var(--theme-accent)]" />
                  </div>
                  <p className="text-xs font-bold text-[#0F172A]">{tr('Tap to upload bank slip / receipt')}</p>
                  <p className="text-[11px] text-[#64748B]">{tr('JPG, PNG, WEBP or PDF · Auto-compressed for fast upload')}</p>
                </div>
              )}
            </button>
          </div>

          <button
            type="submit"
            disabled={submitting || !ownerBilling?.found}
            className="w-full theme-accent-btn py-2.5 px-5 text-xs font-bold rounded-xl disabled:opacity-50 inline-flex items-center justify-center gap-2"
          >
            <Upload className="w-4 h-4" />
            {submitting ? tr('Uploading Receipt...') : tr('Submit Payment Receipt')}
          </button>
        </form>

        {/* Company Bank Details & Payment Reminder Settings */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[var(--theme-accent)]" />
              <h2 className="text-sm font-bold text-[#0F172A]">{tr('Company Bank Transfer Details')}</h2>
            </div>
            {ownerBilling?.billingConfig.bankName || ownerBilling?.billingConfig.accountNumber ? (
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2 p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                  <div>
                    <p className="text-[10.5px] text-[#64748B]">{tr('Bank & Branch')}</p>
                    <p className="font-bold text-[#0F172A]">
                      {ownerBilling.billingConfig.bankName}
                      {ownerBilling.billingConfig.bankBranch ? ` · ${ownerBilling.billingConfig.bankBranch}` : ''}
                    </p>
                  </div>
                </div>
                {ownerBilling.billingConfig.accountName && (
                  <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                    <p className="text-[10.5px] text-[#64748B]">{tr('Account Name')}</p>
                    <p className="font-bold text-[#0F172A]">{ownerBilling.billingConfig.accountName}</p>
                  </div>
                )}
                {ownerBilling.billingConfig.accountNumber && (
                  <div className="flex items-center justify-between gap-2 p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                    <div>
                      <p className="text-[10.5px] text-[#64748B]">{tr('Account Number')}</p>
                      <p className="font-mono-num font-bold text-sm text-[#0F172A]">
                        {ownerBilling.billingConfig.accountNumber}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(ownerBilling.billingConfig.accountNumber || '', tr('Account number'))}
                      className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-100"
                      aria-label={tr('Copy account number')}
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#64748B] bg-slate-50 border border-slate-200 rounded-xl p-3">
                {tr('Bank transfer details are managed by the Platform Owner. Contact support if you need deposit details.')}
              </p>
            )}
            {ownerBilling?.centre?.institutionCode && (
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-[var(--theme-accent)]/25 bg-[var(--theme-accent-soft)] text-xs">
                <div>
                  <p className="text-[10.5px] font-semibold text-[var(--theme-accent-ink)]">
                    {tr('Use Reference Code in Transfer')}
                  </p>
                  <p className="font-mono-num font-extrabold text-[#0F172A]">{ownerBilling.centre.institutionCode}</p>
                </div>
                <button
                  type="button"
                  onClick={() => copyText(ownerBilling.centre?.institutionCode || '', tr('Reference code'))}
                  className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-100"
                  aria-label={tr('Copy reference code')}
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {ownerBilling?.billingConfig.paymentInstructions && (
              <p className="text-[11px] text-[#64748B] leading-relaxed">
                {tr(ownerBilling.billingConfig.paymentInstructions)}
              </p>
            )}
          </div>

          {/* Reminder Preferences */}
          {!embeddedOnHold && ownerBilling?.found && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-[var(--theme-accent)]" />
                <h2 className="text-sm font-bold text-[#0F172A]">{tr('Payment Reminder Settings')}</h2>
              </div>
              <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                <span className="font-medium text-[#475569]">{tr('Show upcoming due reminders')}</span>
                <input
                  type="checkbox"
                  checked={prefEnabled}
                  onChange={(e) => setPrefEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[var(--theme-accent)]"
                />
              </label>
              <label className="block text-xs">
                <span className="font-medium text-[#475569]">{tr('Remind me before due date')}</span>
                <select
                  value={prefDaysBefore}
                  onChange={(e) => setPrefDaysBefore(Number(e.target.value))}
                  disabled={!prefEnabled}
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl bg-white disabled:opacity-50"
                >
                  <option value={3}>{tr('3 days before due date')}</option>
                  <option value={5}>{tr('5 days before due date')}</option>
                  <option value={7}>{tr('7 days before due date')}</option>
                  <option value={14}>{tr('14 days before due date')}</option>
                </select>
              </label>
              <button
                type="button"
                disabled={savingPrefs}
                onClick={() => void handleSaveReminderPrefs()}
                className="w-full py-2 px-4 text-xs font-semibold border border-slate-300 rounded-xl hover:bg-slate-50 disabled:opacity-60"
              >
                {savingPrefs ? tr('Saving...') : tr('Save Reminder Settings')}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Payment Reminders List & Add Custom Reminder */}
      {!embeddedOnHold && ownerBilling?.found && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-[var(--theme-accent)]" />
              <h2 className="text-base font-bold text-[#0F172A]">{tr('Payment Reminders')}</h2>
              {activeReminders.length > 0 && (
                <span className="px-2 py-0.5 text-[10.5px] font-bold rounded-full bg-amber-100 text-[#92400E]">
                  {activeReminders.length} {tr('active')}
                </span>
              )}
            </div>
          </div>

          <form onSubmit={(e) => void handleAddReminder(e)} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs">
            <input
              type="text"
              required
              maxLength={120}
              value={remTitle}
              onChange={(e) => setRemTitle(e.target.value)}
              placeholder={tr('Add reminder title (e.g. Pay monthly fee at bank)')}
              className="sm:col-span-5 px-3 py-2 border border-slate-300 rounded-xl"
            />
            <input
              type="date"
              value={remDate}
              onChange={(e) => setRemDate(e.target.value)}
              className="sm:col-span-3 px-3 py-2 border border-slate-300 rounded-xl font-mono-num"
            />
            <input
              type="text"
              maxLength={250}
              value={remMessage}
              onChange={(e) => setRemMessage(e.target.value)}
              placeholder={tr('Optional note')}
              className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-xl"
            />
            <button
              type="submit"
              disabled={addingReminder}
              className="sm:col-span-2 theme-accent-btn px-3 py-2 rounded-xl font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-60"
            >
              <Plus className="w-3.5 h-3.5" />
              {tr('Add')}
            </button>
          </form>

          {ownerBilling.reminders.length === 0 ? (
            <p className="text-xs text-[#64748B] py-4 text-center border border-dashed border-slate-200 rounded-xl">
              {tr('No custom reminders yet. Automatic reminders appear when your due date is near or overdue.')}
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {ownerBilling.reminders.map((r) => (
                <div key={r.id} className="py-3 flex flex-wrap items-start justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`font-bold ${r.acknowledgedAt ? 'text-[#64748B] line-through' : 'text-[#0F172A]'}`}>
                        {r.title}
                      </span>
                      <span className="text-[10.5px] font-mono-num text-[#64748B]">
                        {tr('Due')}: {r.dueDate}
                      </span>
                      {r.createdBy === 'platform' && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[#92400E] text-[10px] font-semibold">
                          {tr('Company Notice')}
                        </span>
                      )}
                    </div>
                    <p className="text-[#475569] mt-0.5">{r.message}</p>
                  </div>
                  {!r.acknowledgedAt ? (
                    <button
                      type="button"
                      onClick={() => void handleAckReminder(r.id)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 font-semibold text-[#0F172A] shrink-0"
                    >
                      {tr('Mark Done')}
                    </button>
                  ) : (
                    <span className="text-[11px] font-semibold text-[#059669] shrink-0 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> {tr('Done')}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Submission History */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-bold text-[#0F172A]">{tr('Submitted Receipts History')}</h2>
        {!ownerBilling?.submissions || ownerBilling.submissions.length === 0 ? (
          <p className="text-xs text-[#64748B] py-6 text-center border border-dashed border-slate-200 rounded-xl">
            {tr('No monthly payment receipts submitted yet.')}
          </p>
        ) : (
          <div className="overflow-x-auto thin-scroll">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[#64748B] border-b border-slate-200">
                  <th className="py-2 pr-3 font-semibold">{tr('Month')}</th>
                  <th className="py-2 pr-3 font-semibold">{tr('Date')}</th>
                  <th className="py-2 pr-3 font-semibold">{tr('Amount')}</th>
                  <th className="py-2 pr-3 font-semibold">{tr('Reference')}</th>
                  <th className="py-2 pr-3 font-semibold">{tr('Status')}</th>
                  <th className="py-2 text-right font-semibold">{tr('Receipt')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ownerBilling.submissions.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 pr-3 font-mono-num font-semibold text-[#0F172A]">{s.billingMonth}</td>
                    <td className="py-2.5 pr-3 font-mono-num text-[#475569]">{s.paymentDate}</td>
                    <td className="py-2.5 pr-3 font-mono-num font-bold text-[#0F172A]">{formatLkr(s.amount)}</td>
                    <td className="py-2.5 pr-3 font-mono-num text-[#475569]">{s.referenceNo}</td>
                    <td className="py-2.5 pr-3">
                      {s.status === 'approved' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[#15803D] font-bold text-[10.5px]">
                          <CheckCircle2 className="w-3 h-3" /> {tr('Approved')}
                        </span>
                      ) : s.status === 'rejected' ? (
                        <div>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 border border-red-200 text-[#DC2626] font-bold text-[10.5px]">
                            <XCircle className="w-3 h-3" /> {tr('Rejected')}
                          </span>
                          {s.rejectionReason && (
                            <p className="text-[10.5px] text-[#DC2626] mt-0.5 max-w-[220px]">{s.rejectionReason}</p>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[#92400E] font-bold text-[10.5px]">
                          <Clock className="w-3 h-3" /> {tr('Pending Review')}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        disabled={loadingReceiptId === s.id}
                        onClick={() => void handleViewReceipt(s)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 font-semibold text-[#0F172A] disabled:opacity-50"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {loadingReceiptId === s.id ? tr('Loading...') : tr('View')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Safe Receipt Preview Modal */}
      <Modal
        open={Boolean(viewingReceipt)}
        onClose={() => setViewingReceipt(null)}
        title={viewingReceipt ? `${tr('Payment Receipt')} · ${viewingReceipt.submission.referenceNo}` : ''}
        maxWidth="2xl"
      >
        {viewingReceipt && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
              <span>
                <strong>{formatLkr(viewingReceipt.submission.amount)}</strong> · {viewingReceipt.submission.method} ·{' '}
                <span className="font-mono-num">{viewingReceipt.submission.paymentDate}</span>
              </span>
              <a
                href={viewingReceipt.blobUrl || viewingReceipt.dataUrl}
                download={viewingReceipt.fileName}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 font-semibold text-[#0F172A]"
              >
                <Download className="w-3.5 h-3.5" /> {tr('Download')}
              </a>
            </div>
            {viewingReceipt.mimeType.startsWith('image/') ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-2 flex justify-center">
                <img
                  src={viewingReceipt.dataUrl}
                  alt={viewingReceipt.fileName}
                  className="max-h-[65vh] w-auto rounded-lg object-contain"
                />
              </div>
            ) : viewingReceipt.blobUrl ? (
              <object
                data={viewingReceipt.blobUrl}
                type="application/pdf"
                className="w-full h-[65vh] rounded-xl border border-slate-200"
              >
                <p className="text-xs text-[#64748B] p-4">
                  {tr('PDF preview is not supported in this browser. Use the Download button above.')}
                </p>
              </object>
            ) : (
              <p className="text-xs text-[#64748B]">{tr('Use the Download button above to open this PDF receipt.')}</p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
