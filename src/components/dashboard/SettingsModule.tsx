import React, { useEffect, useState } from 'react';
import { Check, ClipboardCheck, CreditCard, Printer, RefreshCcw, ShieldCheck, Volume2, VolumeX } from 'lucide-react';
import { useApp } from '../../data/dataService';
import { ConfirmDialog } from '../ui/SharedUI';
import { LanguageToggle, ThemePaletteGrid } from '../ui/ThemeLangControls';
import { CARD_THEMES, type CardThemeId } from '../ui/StudentIdCard';
import { deriveInstitutionIdPrefix, formatStudentIdByStyle, generateInstitutionCode } from '../../utils/logic';
import type { StudentIdFormat, StudentIdStyleConfig } from '../../types';

const ID_FORMAT_OPTIONS: Array<{ value: StudentIdFormat; label: string; exampleNote: string }> = [
  { value: 'mc_prefix_seq', label: 'MC-PREFIX-0001', exampleNote: 'Standard MyClass format' },
  { value: 'prefix_seq', label: 'PREFIX-0001', exampleNote: 'Short institute prefix' },
  { value: 'prefix_year_seq', label: 'PREFIX-2026-0001', exampleNote: 'Prefix + academic year' },
  { value: 'mc_year_seq', label: 'MC-2026-0001', exampleNote: 'MyClass + year' },
  { value: 'year_seq', label: '2026-0001', exampleNote: 'Year + number' },
  { value: 'plain_seq', label: '0001', exampleNote: 'Numeric sequence only' },
];

export const SettingsModule: React.FC = () => {
  const {
    db,
    updateDb,
    flushCloudSyncNow,
    clearAllData,
    pushToast,
    language,
    themePreference,
    soundMuted,
    setSoundMuted,
    autoPrintReceipts,
    setAutoPrintReceipts,
    markAttendanceOnPayment,
    setMarkAttendanceOnPayment,
    tr,
  } = useApp();
  const [draft, setDraft] = useState(db.settings);
  const [dirty, setDirty] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  useEffect(() => {
    if (!dirty) {
      setDraft(db.settings);
    }
  }, [db.settings, dirty]);

  const updateDraft = (patch: Partial<typeof draft>) => {
    setDirty(true);
    setDraft((prev) => ({ ...prev, ...patch }));
  };

  const saveReceiptFormat = (fmt: '58mm' | '80mm' | 'A4') => {
    setDraft((prev) => ({ ...prev, defaultReceiptFormat: fmt }));
    updateDb((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        defaultReceiptFormat: fmt,
      },
    }));
    pushToast(`${tr('Printer size saved')}: ${fmt}`, 'success');
  };

  const currentIdStyle: StudentIdStyleConfig = {
    format: draft.studentIdStyle?.format ?? 'mc_prefix_seq',
    digits: draft.studentIdStyle?.digits ?? 4,
    separator: draft.studentIdStyle?.separator ?? '-',
    startNumber: draft.studentIdStyle?.startNumber ?? 1,
  };

  const updateIdStyle = (patch: Partial<StudentIdStyleConfig>) => {
    updateDraft({
      studentIdStyle: {
        ...currentIdStyle,
        ...patch,
      },
    });
  };

  const idPreviewPrefix = deriveInstitutionIdPrefix(draft);
  const idPreviewYear = Number(String(draft.academicYear || '').slice(0, 4)) || undefined;
  const studentIdPreview = formatStudentIdByStyle(
    Math.max(1, Number(currentIdStyle.startNumber) || 1),
    idPreviewPrefix,
    currentIdStyle,
    idPreviewYear,
  );

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = draft.name.trim() || db.settings.name || 'MyClass Institute';
    const nextInstCode =
      draft.institutionCode?.trim() ||
      db.settings.institutionCode?.trim() ||
      (cleanName.toLowerCase() !== 'myclass institute' ? generateInstitutionCode(cleanName) : '');
    const nextPrefix =
      draft.studentIdPrefix?.trim() ||
      (nextInstCode ? deriveInstitutionIdPrefix({ institutionCode: nextInstCode, name: cleanName }) : '');
    const normalizedIdStyle: StudentIdStyleConfig = {
      format: currentIdStyle.format,
      digits: Math.min(8, Math.max(2, Number(currentIdStyle.digits) || 4)),
      separator: currentIdStyle.separator,
      startNumber: Math.max(1, Math.floor(Number(currentIdStyle.startNumber) || 1)),
    };

    updateDb((prev) => {
      const shouldSyncPublicName =
        !prev.publicSite.instituteName ||
        prev.publicSite.instituteName === prev.settings.name ||
        prev.publicSite.instituteName.trim().toLowerCase() === 'myclass institute';
      return {
        ...prev,
        settings: {
          ...draft,
          name: cleanName,
          ...(nextInstCode ? { institutionCode: nextInstCode } : {}),
          ...(nextPrefix ? { studentIdPrefix: nextPrefix } : {}),
          studentIdStyle: normalizedIdStyle,
          studentCardTheme: draft.studentCardTheme || 'navy',
          preferredLanguage: language,
          preferredTheme: themePreference,
          scanSoundMuted: soundMuted,
          autoPrintReceipts,
          markAttendanceOnPayment,
        },
        publicSite: shouldSyncPublicName
          ? { ...prev.publicSite, instituteName: cleanName }
          : prev.publicSite,
      };
    });
    setDirty(false);
    const saved = await flushCloudSyncNow();
    if (saved) {
      pushToast('Centre settings saved & synced to cloud.', 'success');
    } else {
      pushToast('Settings saved locally. Cloud sync pending — please check connection.', 'info');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-[#10233F]">{tr('Centre Settings & Integrations')}</h1>
        <p className="text-sm text-[#64748B] mt-0.5">{tr('Configure institute profile, currency, thermal receipt preferences, and notification flags.')}</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div>
          <h2 className="text-sm font-bold text-[#10233F]">{tr('Account Default Language & Color Theme')}</h2>
          <p className="text-xs text-[#64748B] mt-0.5">{tr('Changes save automatically as your account default and sync to your profile.')}</p>
        </div>
        <div className="space-y-5">
          <div>
            <p className="text-xs font-semibold text-[#10233F] mb-2">{tr('Default Dashboard Language')}</p>
            <LanguageToggle />
          </div>
          <div>
            <p className="text-xs font-semibold text-[#10233F] mb-2">{tr('Default Color Theme')}</p>
            <ThemePaletteGrid savedLabel="Theme saved to your Institution Owner account." />
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div
            className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border border-slate-200 bg-slate-50"
            style={{ color: 'var(--theme-accent)' }}
          >
            <Printer className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[#0F172A]">{tr('Receipt Printer Paper Size')}</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              {tr('Applies to POS Counter, QR Payments, and Card Marker receipts. Saves automatically.')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {(
            [
              {
                value: '58mm' as const,
                title: '58mm Thermal',
                desc: 'Compact narrow roll',
                paperClass: 'w-5 h-7',
              },
              {
                value: '80mm' as const,
                title: '80mm Thermal',
                desc: 'Standard POS roll',
                paperClass: 'w-7 h-8',
              },
              {
                value: 'A4' as const,
                title: 'A4 Printable',
                desc: 'Full office page',
                paperClass: 'w-8 h-10',
              },
            ]
          ).map((opt) => {
            const active = (db.settings.defaultReceiptFormat || '80mm') === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => saveReceiptFormat(opt.value)}
                aria-pressed={active}
                className={`relative text-left rounded-xl border p-4 transition-all min-h-[96px] flex items-center gap-3.5 ${
                  active
                    ? 'border-[var(--theme-accent)] bg-[var(--theme-accent-soft)]/60 ring-2 ring-[var(--theme-accent)]/20 shadow-sm'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <div className="w-11 h-12 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                  <span
                    className={`${opt.paperClass} rounded-[3px] border-2 bg-white shadow-xs transition-colors ${
                      active ? 'border-[var(--theme-accent)]' : 'border-slate-400'
                    }`}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-[#0F172A] flex items-center gap-1.5">
                    {tr(opt.title)}
                  </p>
                  <p className="text-xs text-[#64748B] mt-0.5">{tr(opt.desc)}</p>
                  {active && (
                    <span
                      className="inline-flex items-center gap-1 text-[11px] font-bold mt-1.5"
                      style={{ color: 'var(--theme-accent-ink)' }}
                    >
                      <Check className="w-3.5 h-3.5" /> {tr('Saved')}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-[#0F172A]">{tr('Scanner, Sound & Receipt Behavior')}</h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            {tr('Applies to Live Scanner and QR Payment Counter. Changes save automatically.')}
          </p>
        </div>

        <div className="divide-y divide-slate-100">
          <div className="py-3.5 first:pt-0 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                  soundMuted
                    ? 'border-slate-200 bg-slate-50 text-slate-500'
                    : 'border-emerald-200 bg-emerald-50 text-[#15803D]'
                }`}
              >
                {soundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#0F172A]">{tr('Scan & Alert Sound')}</p>
                <p className="text-xs text-[#64748B] mt-0.5">
                  {soundMuted
                    ? tr('Sound feedback is muted during QR scans and payments.')
                    : tr('Play audio confirmation beeps on scan success, warning, or error.')}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={!soundMuted}
              onClick={() => {
                const nextMuted = !soundMuted;
                setSoundMuted(nextMuted);
                pushToast(nextMuted ? tr('Mute scan sound') : tr('Unmute scan sound'), 'info');
              }}
              className={`shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-bold transition-colors min-h-[38px] ${
                soundMuted
                  ? 'border-slate-300 bg-white text-[#475569] hover:bg-slate-50'
                  : 'border-emerald-200 bg-emerald-50 text-[#15803D] hover:bg-emerald-100'
              }`}
            >
              {soundMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              {soundMuted ? tr('Muted') : tr('Sound On')}
            </button>
          </div>

          <div className="py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border border-slate-200 bg-slate-50"
                style={{ color: autoPrintReceipts ? 'var(--theme-accent)' : '#64748B' }}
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
              aria-checked={autoPrintReceipts}
              onClick={() => {
                const next = !autoPrintReceipts;
                setAutoPrintReceipts(next);
                pushToast(
                  `${tr('Receipt Auto-Print')}: ${next ? tr('Enabled') : tr('Disabled')}`,
                  'info',
                );
              }}
              className={`shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-bold transition-colors min-h-[38px] ${
                autoPrintReceipts
                  ? 'border-[var(--theme-accent)]/40 bg-[var(--theme-accent-soft)] text-[var(--theme-accent-ink)]'
                  : 'border-slate-300 bg-white text-[#475569] hover:bg-slate-50'
              }`}
            >
              <Printer className="w-3.5 h-3.5" />
              {autoPrintReceipts ? tr('Enabled') : tr('Disabled')}
            </button>
          </div>

          <div className="py-3.5 last:pb-0 flex items-center justify-between gap-4">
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

      {db.settings.institutionCode && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-[#10233F]">{tr('Institution Reference Code (for Support & Verification)')}</p>
            <p className="text-xs text-[#64748B]">{tr('Share this code with Teachers, Card Markers, or Platform Owner support.')}</p>
          </div>
          <span className="text-base font-black font-mono-num text-[var(--theme-accent)]">{db.settings.institutionCode}</span>
        </div>
      )}

      <form onSubmit={save} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block"><span className="text-xs font-semibold text-[#10233F]">{tr('Institute Name')}</span><input value={draft.name} onChange={(e) => updateDraft({ name: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" /></label>
          <label className="block">
            <span className="text-xs font-semibold text-[#10233F]">{tr('Student ID Prefix (from Institute ID)')}</span>
            <input
              maxLength={10}
              value={draft.studentIdPrefix ?? ''}
              onChange={(e) =>
                updateDraft({
                  studentIdPrefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                })
              }
              placeholder={deriveInstitutionIdPrefix(draft)}
              className="mt-1 w-full px-3 py-2 text-sm font-mono-num uppercase border border-slate-300 rounded-lg"
            />
          </label>
          <label className="block"><span className="text-xs font-semibold text-[#10233F]">{tr('Academic Year')}</span><input value={draft.academicYear} onChange={(e) => updateDraft({ academicYear: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num" /></label>
          <label className="block"><span className="text-xs font-semibold text-[#10233F]">{tr('Email')}</span><input value={draft.email} onChange={(e) => updateDraft({ email: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" /></label>
          <label className="block"><span className="text-xs font-semibold text-[#10233F]">{tr('Phone')}</span><input value={draft.phone} onChange={(e) => updateDraft({ phone: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" /></label>
          <label className="block"><span className="text-xs font-semibold text-[#10233F]">{tr('Currency / Timezone')}</span><input disabled value={`${draft.currency} · ${draft.timezone}`} className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 bg-slate-50 rounded-lg text-[#64748B]" /></label>
        </div>

        {/* Institute-Managed Student ID Style & Default Card Theme */}
        <div className="pt-5 border-t border-slate-200 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div
                className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border border-slate-200 bg-slate-50"
                style={{ color: 'var(--theme-accent)' }}
              >
                <CreditCard className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#10233F]">{tr('Student ID Number Style & Card Theme')}</h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  {tr('Customize how new student IDs are generated and set your default PVC card color template.')}
                </p>
              </div>
            </div>
            <div className="px-3.5 py-2 rounded-lg border border-slate-200 bg-slate-50 text-right">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                {tr('Next ID Preview')}
              </span>
              <span className="text-sm font-black font-mono-num" style={{ color: 'var(--theme-primary)' }}>
                {studentIdPreview}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <label className="block sm:col-span-2">
              <span className="text-xs font-semibold text-[#10233F]">{tr('ID Format Template')}</span>
              <select
                value={currentIdStyle.format}
                onChange={(e) => updateIdStyle({ format: e.target.value as StudentIdFormat })}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {ID_FORMAT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label} — {opt.exampleNote}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-[#10233F]">{tr('Digits')}</span>
              <select
                value={currentIdStyle.digits}
                onChange={(e) => updateIdStyle({ digits: Number(e.target.value) })}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono-num"
              >
                {[3, 4, 5, 6].map((d) => (
                  <option key={d} value={d}>
                    {d} digits ({String(1).padStart(d, '0')})
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-[#10233F]">{tr('Separator')}</span>
              <select
                value={currentIdStyle.separator}
                onChange={(e) => updateIdStyle({ separator: e.target.value as '-' | '/' | '' })}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono-num"
              >
                <option value="-">Hyphen ( - )</option>
                <option value="/">Slash ( / )</option>
                <option value="">None (compact)</option>
              </select>
            </label>

            <label className="block sm:col-span-2">
              <span className="text-xs font-semibold text-[#10233F]">{tr('Starting Sequence Number')}</span>
              <input
                type="number"
                min={1}
                max={999999}
                value={currentIdStyle.startNumber}
                onChange={(e) => updateIdStyle({ startNumber: Math.max(1, Number(e.target.value) || 1) })}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
              />
              <span className="block text-[11px] text-[#64748B] mt-1">
                {tr('Existing student IDs are never overwritten. New students start after the highest existing number or this floor.')}
              </span>
            </label>

            <div className="sm:col-span-2">
              <span className="text-xs font-semibold text-[#10233F] block mb-1.5">{tr('Default Student Card Theme')}</span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {CARD_THEMES.map((t) => {
                  const selected = (draft.studentCardTheme || 'navy') === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => updateDraft({ studentCardTheme: t.id as CardThemeId })}
                      className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors ${
                        selected
                          ? 'theme-card-tint font-semibold ring-1 ring-[var(--theme-accent)]'
                          : 'border-slate-200 bg-white text-[#475569] hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded border border-slate-300 shrink-0"
                        style={{ backgroundColor: t.swatch }}
                      />
                      <span className="truncate">{tr(t.label)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <label className="block">
          <span className="text-xs font-semibold text-[#10233F]">{tr('Receipt Footer Note')}</span>
          <input value={draft.receiptFooter} onChange={(e) => updateDraft({ receiptFooter: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        </label>

        <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-[#172033]">
          <label className="flex items-center gap-2"><input type="checkbox" checked={draft.smsArrivalEnabled} onChange={(e) => updateDraft({ smsArrivalEnabled: e.target.checked })} /> {tr('Queue Arrival Alerts on Scan (Simulated)')}</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={draft.smsPaymentEnabled} onChange={(e) => updateDraft({ smsPaymentEnabled: e.target.checked })} /> {tr('Queue Payment Confirmations (Simulated)')}</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={draft.allowUnpaidAttendance} onChange={(e) => updateDraft({ allowUnpaidAttendance: e.target.checked })} /> {tr('Allow Attendance When Fees Are Unpaid')}</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={draft.whatsappEnabled} onChange={(e) => updateDraft({ whatsappEnabled: e.target.checked })} /> {tr('Enable WhatsApp Template Option')}</label>
        </div>

        <div className="flex flex-wrap justify-between items-center gap-3 pt-4 border-t border-slate-200">
          <button
            type="button"
            onClick={() => setResetOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#DC2626] border border-red-200 hover:bg-red-50 rounded-lg"
          >
            <RefreshCcw className="w-3.5 h-3.5" /> {tr('Clear All Local Data')}
          </button>
          <button type="submit" className="px-5 py-2 text-sm font-semibold text-white theme-accent-btn rounded-lg">
            {tr('Save Settings')}
          </button>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-[var(--theme-primary)] shrink-0 mt-0.5" />
        <div className="text-xs text-[#475569] leading-relaxed">
          <p className="font-bold text-[#10233F]">{tr('Hardware & Production Integrations Note')}</p>
          <p className="mt-1">
            {tr('USB barcode scanners, RFID readers, NFC tags, thermal printers, SMS gateways, WhatsApp Business API, Zoom, Google Meet, and payment gateways require server-side adapters or supported browser APIs in live deployments.')}
          </p>
        </div>
      </div>

      <ConfirmDialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        onConfirm={() => {
          clearAllData();
          pushToast('All local workspace data cleared.', 'info');
        }}
        title="Clear All Local Data"
        description="This permanently removes all students, classes, attendance, payments, and settings stored in this browser."
        confirmLabel="Clear Data"
      />
    </div>
  );
};
