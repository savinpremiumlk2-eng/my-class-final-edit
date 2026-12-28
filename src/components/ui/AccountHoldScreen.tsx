import React, { useState } from 'react';
import { Clock, LogOut, Mail, MessageCircle, Phone, Receipt, RefreshCw, ShieldAlert } from 'lucide-react';
import { useApp, type HoldState } from '../../data/dataService';
import { CompanyBillingModule } from '../dashboard/CompanyBillingModule';
import { BrandLogo } from './SharedUI';
import { LanguageToggle } from './ThemeLangControls';

export const AccountHoldScreen: React.FC<{ hold: HoldState }> = ({ hold }) => {
  const { checkInstitutionHold, logout, logoutStaff, refreshStaffSession, staffSessionToken, firebaseUser, clearHoldState, pushToast, tr } = useApp();
  const [checking, setChecking] = useState(false);
  const [showBillingForm, setShowBillingForm] = useState(false);
  const canUploadReceipt = Boolean(hold.isOverdueSuspension && firebaseUser && !staffSessionToken);

  const support = hold.supportConfig;
  const whatsappDigits = (support.whatsapp || support.phone || '').replace(/[^\d]/g, '');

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

  const statusTitle =
    hold.status === 'suspended'
      ? tr('Account Suspended')
      : hold.status === 'hold'
      ? tr('Account On Hold')
      : tr('Waiting for Activation');

  return (
    <div className="min-h-screen theme-canvas flex flex-col">
      <header className="h-16 bg-white/95 border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-3">
        <BrandLogo size="sm" />
        <LanguageToggle compact />
      </header>

      <main className="flex-1 flex items-center justify-center p-4 py-10">
        <div className={`w-full ${showBillingForm ? 'max-w-4xl' : 'max-w-xl'} bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6`}>
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
              {hold.status === 'suspended' ? (
                <ShieldAlert className="w-6 h-6 text-[#DC2626]" />
              ) : (
                <Clock className="w-6 h-6 text-[#B45309]" />
              )}
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-bold text-[#10233F]">
                {statusTitle}
              </h1>
              <p className="text-xs text-[#64748B] mt-2 leading-relaxed">
                {tr(hold.message)}
              </p>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <p className="text-[#64748B] font-medium">{tr('Institution')}</p>
              <p className="text-sm font-bold text-[#10233F] mt-0.5">{hold.institutionName}</p>
            </div>
            <div>
              <p className="text-[#64748B] font-medium">{tr('Reference Code')}</p>
              <p className="text-sm font-bold font-mono-num text-[#10233F] mt-0.5">{hold.institutionCode}</p>
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-xs font-bold text-[#10233F]">
              {tr('Contact Platform Owner to Activate')}
            </p>
            {support.note && (
              <p className="text-xs text-[#475569] leading-relaxed">
                {tr(support.note)}
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              {support.phone && (
                <a
                  href={`tel:${support.phone.replace(/[^\d+]/g, '')}`}
                  className="flex items-center gap-2 p-3 rounded-xl border border-slate-200 hover:border-[var(--theme-accent)] hover:bg-slate-50 transition-colors"
                >
                  <Phone className="w-4 h-4 text-[var(--theme-accent)] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[10px] text-[#64748B]">{tr('Call')}</p>
                    <p className="font-mono-num font-bold text-[#10233F] truncate">{support.phone}</p>
                  </div>
                </a>
              )}
              {whatsappDigits && (
                <a
                  href={`https://wa.me/${whatsappDigits}?text=${encodeURIComponent(`Hello MyClass, please activate my institution: ${hold.institutionName} (Code: ${hold.institutionCode})`)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 p-3 rounded-xl border border-emerald-200 bg-emerald-50/50 hover:bg-emerald-50 transition-colors"
                >
                  <MessageCircle className="w-4 h-4 text-[#15803D] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[10px] text-[#15803D]">WhatsApp</p>
                    <p className="font-mono-num font-bold text-[#10233F] truncate">{support.whatsapp || support.phone}</p>
                  </div>
                </a>
              )}
              {support.email && (
                <a
                  href={`mailto:${support.email}?subject=${encodeURIComponent(`Activate MyClass Account: ${hold.institutionCode}`)}`}
                  className="flex items-center gap-2 p-3 rounded-xl border border-slate-200 hover:border-[var(--theme-accent)] hover:bg-slate-50 transition-colors"
                >
                  <Mail className="w-4 h-4 text-[var(--theme-accent)] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[10px] text-[#64748B]">{tr('Email')}</p>
                    <p className="font-semibold text-[#10233F] truncate">{support.email}</p>
                  </div>
                </a>
              )}
            </div>
          </div>

          {canUploadReceipt && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-xl p-3.5 text-xs">
                <p className="font-semibold text-[#92400E]">
                  {tr('Upload your monthly payment receipt directly to reactivate this account.')}
                </p>
                <button
                  type="button"
                  onClick={() => setShowBillingForm((prev) => !prev)}
                  className="theme-accent-btn px-3.5 py-2 rounded-lg font-bold inline-flex items-center gap-1.5 shrink-0"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  {showBillingForm ? tr('Hide Upload Form') : tr('Upload Receipt Now')}
                </button>
              </div>
              {showBillingForm && (
                <div className="border border-slate-200 rounded-2xl p-4 bg-slate-50/50">
                  <CompanyBillingModule embeddedOnHold />
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                if (staffSessionToken) {
                  void logoutStaff();
                } else {
                  logout();
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#475569] border border-slate-300 rounded-xl hover:bg-slate-50"
            >
              <LogOut className="w-4 h-4" />
              {tr('Sign Out')}
            </button>
            <button
              type="button"
              disabled={checking}
              onClick={() => void handleRecheck()}
              className="theme-accent-btn inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold rounded-xl disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
              {checking ? tr('Checking...') : tr('Check Status')}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};
