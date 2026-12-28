import React, { useMemo, useState } from 'react';
import { Clock, LogOut, Mail, MessageCircle, Phone, Receipt, RefreshCw, ShieldAlert } from 'lucide-react';
import { useApp, type HoldState } from '../../data/dataService';
import { CompanyBillingModule } from '../dashboard/CompanyBillingModule';
import { BrandLogo } from './SharedUI';
import { LanguageToggle } from './ThemeLangControls';

function shortDeterministicCode(seed: string): string {
  const clean = seed.trim().toLowerCase() || 'myclass';
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i += 1) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(0, 6);
}

function looksLikeSanitizedDocId(value: string): boolean {
  const v = value.trim();
  if (!v) return true;
  if (v.includes('@')) return true;
  if (v.includes('_') && !v.includes(' ') && /(gmail|yahoo|outlook|hotmail|com|lk|net|org)/i.test(v)) {
    return true;
  }
  return false;
}

export const AccountHoldScreen: React.FC<{ hold: HoldState }> = ({ hold }) => {
  const { checkInstitutionHold, logout, logoutStaff, refreshStaffSession, staffSessionToken, firebaseUser, clearHoldState, pushToast, tr } = useApp();
  const [checking, setChecking] = useState(false);
  const [showBillingForm, setShowBillingForm] = useState(false);
  const canUploadReceipt = Boolean(hold.isOverdueSuspension && firebaseUser && !staffSessionToken);

  const support = hold.supportConfig;
  const whatsappDigits = (support.whatsapp || support.phone || '').replace(/[^\d]/g, '');

  const displayInfo = useMemo(() => {
    const rawName = (hold.institutionName || '').trim();
    const rawCode = (hold.institutionCode || '').trim();
    const safeName =
      !rawName || looksLikeSanitizedDocId(rawName) || (rawCode && rawName.toUpperCase() === rawCode.toUpperCase())
        ? 'Pending Institution'
        : rawName;

    const seed = hold.email || rawCode || safeName;
    const hash6 = shortDeterministicCode(seed);
    const hasCleanInstCode =
      rawCode &&
      rawCode.toUpperCase() !== 'PENDING' &&
      rawCode.toUpperCase() !== 'ACTIVE' &&
      !looksLikeSanitizedDocId(rawCode) &&
      rawCode.toLowerCase() !== safeName.toLowerCase();

    const instCode = hasCleanInstCode ? rawCode.toUpperCase() : `MC-${hash6.slice(0, 4)}`;
    const refCode = `REF-${hash6}`;

    return { safeName, instCode, refCode };
  }, [hold.email, hold.institutionCode, hold.institutionName]);

  const handleRecheck = async () => {
    setChecking(true);
    try {
      if (staffSessionToken) {
        const stillHeld = await checkInstitutionHold(hold.email || hold.institutionCode);
        if (!stillHeld) {
          await refreshStaffSession();
          clearHoldState();
          pushToast('Your institution account is now active!', 'success');
          return;
        }
        pushToast('Still waiting for Platform Owner activation.', 'warning');
      } else {
        const stillHeld = await checkInstitutionHold(hold.email);
        if (!stillHeld) {
          pushToast('Your institution account is now active!', 'success');
        } else {
          pushToast('Still waiting for Platform Owner activation.', 'warning');
        }
      }
    } finally {
      setChecking(false);
    }
  };

  const isRedLock = hold.status === 'suspended' || hold.status === 'hold';
  const statusTitle =
    hold.status === 'suspended'
      ? tr('Account Restricted — Suspended')
      : hold.status === 'hold'
      ? tr('Account Restricted — On Hold')
      : tr('Account Restricted — Waiting Approval');

  const reasonLabel =
    hold.status === 'suspended'
      ? tr('Reason')
      : hold.status === 'hold'
      ? tr('Reason On Hold')
      : tr('Reason');

  const contactMsg = `Hello MyClass, please review my account:\nInstitution: ${displayInfo.safeName}\nInstitution Code: ${displayInfo.instCode}\nReference ID: ${displayInfo.refCode}${hold.email ? `\nEmail: ${hold.email}` : ''}`;

  return (
    <div className="min-h-[100dvh] bg-slate-100 flex flex-col">
      <header className="h-12 sm:h-14 bg-white border-b border-slate-200 px-3 sm:px-5 flex items-center justify-between gap-2 shrink-0">
        <BrandLogo size="sm" />
        <LanguageToggle compact />
      </header>

      <main className="flex-1 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
        <div
          className={`w-full ${showBillingForm ? 'max-w-3xl' : 'max-w-lg'} bg-white border-2 ${
            isRedLock ? 'border-red-400' : 'border-amber-400'
          } rounded-2xl p-4 sm:p-5 shadow-md space-y-3 sm:space-y-3.5`}
        >
          {/* Compact Status Header */}
          <div className="flex items-center gap-3">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                isRedLock ? 'bg-red-600 text-white' : 'bg-amber-500 text-white'
              }`}
            >
              {isRedLock ? <ShieldAlert className="w-6 h-6" /> : <Clock className="w-6 h-6" />}
            </div>
            <div className="min-w-0">
              <p className={`text-[10px] font-black uppercase tracking-wider leading-none ${isRedLock ? 'text-red-700' : 'text-amber-700'}`}>
                {tr('Access Blocked')}
              </p>
              <h1 className="text-base sm:text-lg font-black text-[#0F172A] leading-snug mt-0.5">
                {statusTitle}
              </h1>
              <p className="text-[11px] text-[#64748B] leading-tight">
                {tr('All features are hidden until unlocked by the Platform Owner.')}
              </p>
            </div>
          </div>

          {/* Reason Box */}
          <div
            className={`rounded-xl border px-3.5 py-2.5 space-y-0.5 ${
              isRedLock ? 'bg-red-50 border-red-200' : 'bg-amber-50 border-amber-200'
            }`}
          >
            <p className={`text-[10px] font-black uppercase tracking-wide ${isRedLock ? 'text-red-800' : 'text-amber-900'}`}>
              {reasonLabel}
            </p>
            <p className={`text-xs sm:text-[13px] font-semibold leading-snug ${isRedLock ? 'text-red-950' : 'text-amber-950'}`}>
              {tr(hold.message)}
            </p>
            {hold.dueDate && (
              <p className="text-[11px] font-mono-num text-[#475569] pt-0.5">
                {tr('Due')}: <strong>{hold.dueDate}</strong>
                {typeof hold.overdueDays === 'number' && hold.overdueDays > 0 ? ` · ${hold.overdueDays} ${tr('days overdue')}` : ''}
              </p>
            )}
          </div>

          {/* Clean Institution Name + Institution Code + Reference Code */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2 text-xs">
            <div className="min-w-0">
              <p className="text-[10px] uppercase font-bold tracking-wide text-[#64748B]">{tr('Institution Name')}</p>
              <p className="text-sm font-extrabold text-[#0F172A] truncate">{displayInfo.safeName}</p>
              {hold.email && <p className="text-[11px] text-[#64748B] truncate">{hold.email}</p>}
            </div>
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/80">
              <div className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 min-w-0">
                <p className="text-[10px] font-semibold text-[#64748B]">{tr('Institution Code')}</p>
                <p className="text-xs sm:text-sm font-black font-mono-num text-[#0F172A] truncate">{displayInfo.instCode}</p>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 min-w-0">
                <p className="text-[10px] font-semibold text-[#64748B]">{tr('Reference ID')}</p>
                <p className="text-xs sm:text-sm font-black font-mono-num text-[#0F172A] truncate">{displayInfo.refCode}</p>
              </div>
            </div>
          </div>

          {/* Platform Owner Contact Details */}
          <div className="space-y-2">
            <p className="text-xs font-extrabold text-[#10233F]">
              {tr('Contact Platform Owner to Unlock')}
            </p>
            {support.note && (
              <p className="text-[11px] text-[#475569] leading-snug">
                {tr(support.note)}
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              {support.phone && (
                <a
                  href={`tel:${support.phone.replace(/[^\d+]/g, '')}`}
                  className="flex items-center gap-2 px-2.5 py-2 rounded-xl border border-slate-200 hover:border-[var(--theme-accent)] hover:bg-slate-50 transition-colors min-w-0"
                >
                  <Phone className="w-4 h-4 text-[var(--theme-accent)] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[10px] text-[#64748B] leading-none">{tr('Call')}</p>
                    <p className="font-mono-num font-bold text-[#10233F] text-[11px] truncate mt-0.5">{support.phone}</p>
                  </div>
                </a>
              )}
              {whatsappDigits && (
                <a
                  href={`https://wa.me/${whatsappDigits}?text=${encodeURIComponent(contactMsg)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 px-2.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50/60 hover:bg-emerald-50 transition-colors min-w-0"
                >
                  <MessageCircle className="w-4 h-4 text-[#15803D] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[10px] text-[#15803D] leading-none">WhatsApp</p>
                    <p className="font-mono-num font-bold text-[#10233F] text-[11px] truncate mt-0.5">{support.whatsapp || support.phone}</p>
                  </div>
                </a>
              )}
              {support.email && (
                <a
                  href={`mailto:${support.email}?subject=${encodeURIComponent(`Unlock MyClass: ${displayInfo.instCode} (${displayInfo.refCode})`)}&body=${encodeURIComponent(contactMsg)}`}
                  className="flex items-center gap-2 px-2.5 py-2 rounded-xl border border-slate-200 hover:border-[var(--theme-accent)] hover:bg-slate-50 transition-colors min-w-0"
                >
                  <Mail className="w-4 h-4 text-[var(--theme-accent)] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[10px] text-[#64748B] leading-none">{tr('Email')}</p>
                    <p className="font-semibold text-[#10233F] text-[11px] truncate mt-0.5">{support.email}</p>
                  </div>
                </a>
              )}
            </div>
          </div>

          {canUploadReceipt && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5 text-xs">
                <p className="font-semibold text-[#92400E] text-[11px]">
                  {tr('Upload your monthly receipt to reactivate.')}
                </p>
                <button
                  type="button"
                  onClick={() => setShowBillingForm((prev) => !prev)}
                  className="theme-accent-btn px-3 py-1.5 rounded-lg font-bold inline-flex items-center gap-1.5 text-[11px] shrink-0"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  {showBillingForm ? tr('Hide Form') : tr('Upload Receipt')}
                </button>
              </div>
              {showBillingForm && (
                <div className="border border-slate-200 rounded-xl p-3 bg-slate-50/50 max-h-[50vh] overflow-y-auto">
                  <CompanyBillingModule embeddedOnHold />
                </div>
              )}
            </div>
          )}

          {/* Compact Footer Actions */}
          <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                if (staffSessionToken) {
                  void logoutStaff();
                } else {
                  logout();
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#475569] border border-slate-300 rounded-xl hover:bg-slate-50"
            >
              <LogOut className="w-3.5 h-3.5" />
              {tr('Sign Out')}
            </button>
            <button
              type="button"
              disabled={checking}
              onClick={() => void handleRecheck()}
              className="theme-accent-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
              {checking ? tr('Checking...') : tr('Check Status')}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};
