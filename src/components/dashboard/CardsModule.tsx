import React, { useEffect, useState } from 'react';
import { Check, Printer, RefreshCw, ShieldAlert } from 'lucide-react';
import { useApp } from '../../data/dataService';
import { generateSecureCardToken } from '../../utils/logic';
import { EmptyState, StatusLabel } from '../ui/SharedUI';
import { CARD_THEMES, StudentIdCard, type CardThemeId } from '../ui/StudentIdCard';

export const CardsModule: React.FC = () => {
  const { db, updateDb, flushCloudSyncNow, pushToast, setDashboardSection, tr } = useApp();
  const [selectedId, setSelectedId] = useState(db.students[0]?.id ?? '');
  const instituteDefaultTheme = (db.settings.studentCardTheme as CardThemeId) || 'navy';
  const [themeId, setThemeId] = useState<CardThemeId>(instituteDefaultTheme);
  const [layout, setLayout] = useState<'horizontal' | 'vertical'>('horizontal');
  const [bulkMode, setBulkMode] = useState(false);

  useEffect(() => {
    setThemeId((db.settings.studentCardTheme as CardThemeId) || 'navy');
  }, [db.settings.studentCardTheme]);

  const student = db.students.find((s) => s.id === selectedId) ?? db.students[0];

  const saveDefaultCardTheme = async () => {
    updateDb((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        studentCardTheme: themeId,
      },
    }));
    const saved = await flushCloudSyncNow();
    pushToast(
      saved
        ? `Default card style saved for your institute.`
        : `Card style saved locally. Cloud sync pending.`,
      saved ? 'success' : 'info',
    );
  };

  if (db.students.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--theme-primary)' }}>{tr('Smart Student Card Designer')}</h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            {tr('QR codes encode opaque random tokens only — never student names, phone numbers, or private details.')}
          </p>
        </div>
        <EmptyState
          title="No students registered yet"
          description="Register students to generate scannable QR, barcode, and printable PVC ID cards."
          actionLabel="Go to Students"
          onAction={() => setDashboardSection('students')}
        />
      </div>
    );
  }

  const replaceLostCard = () => {
    if (!student) return;
    const nextToken = generateSecureCardToken('QRK');
    updateDb((prev) => ({
      ...prev,
      students: prev.students.map((s) =>
        s.id === student.id ? { ...s, cardToken: nextToken, cardStatus: 'active' } : s
      ),
      auditLogs: [
        {
          id: `aud-${Date.now()}`,
          actor: 'Centre Owner',
          role: 'Owner',
          action: 'Reissued student QR card',
          target: `${student.name} → ${nextToken}`,
          timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
        },
        ...prev.auditLogs,
      ],
    }));
    pushToast(`Old card deactivated. New QR token ${nextToken} assigned.`, 'success');
  };

  const markStatus = (cardStatus: 'active' | 'lost' | 'deactivated') => {
    if (!student) return;
    updateDb((prev) => ({
      ...prev,
      students: prev.students.map((s) => (s.id === student.id ? { ...s, cardStatus } : s)),
    }));
    pushToast(`${student.name}'s card marked as ${cardStatus}.`, 'info');
  };

  const renderCard = (s: typeof student) => {
    if (!s) return null;
    const classTitle = db.classes.find((c) => c.id === s.enrolledClassIds[0])?.title ?? tr(s.grade);
    return (
      <StudentIdCard
        key={s.id}
        student={s}
        instituteName={db.settings.name}
        institutionCode={db.settings.institutionCode}
        classTitle={classTitle}
        themeId={themeId}
        layout={layout}
        tr={tr}
      />
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--theme-primary)' }}>{tr('Smart Student Card Designer')}</h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            {tr('QR codes encode opaque random tokens only — never student names, phone numbers, or private details.')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setBulkMode((v) => !v)}
            className="px-3.5 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            style={{ color: 'var(--theme-primary)' }}
          >
            {bulkMode ? tr('Single Designer') : tr('Bulk Print Preview')}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg hover:opacity-90"
            style={{ backgroundColor: 'var(--theme-primary)' }}
          >
            <Printer className="w-4 h-4" />
            {tr('Print PVC Preview')}
          </button>
        </div>
      </div>

      {bulkMode ? (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 place-items-center">
          {db.students.slice(0, 6).map((s) => renderCard(s))}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5 no-print">
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Select Student')}</span>
              <select
                value={student?.id ?? ''}
                onChange={(e) => setSelectedId(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {db.students.map((s) => (
                  <option key={s.id} value={s.id}>{s.id} — {s.name}</option>
                ))}
              </select>
            </label>

            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Card Colour Template')}</span>
                <button
                  type="button"
                  onClick={saveDefaultCardTheme}
                  disabled={themeId === instituteDefaultTheme}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50"
                  style={{ color: 'var(--theme-accent-ink)' }}
                >
                  <Check className="w-3 h-3" />
                  {themeId === instituteDefaultTheme ? tr('Institute Default') : tr('Set as Default')}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {CARD_THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setThemeId(t.id)}
                    className={`flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border ${
                      themeId === t.id ? 'theme-card-tint font-semibold' : 'border-slate-200 text-[#475569]'
                    }`}
                  >
                    <span className="w-4 h-4 rounded border border-slate-300 shrink-0" style={{ backgroundColor: t.swatch }} />
                    {tr(t.label)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="text-xs font-semibold block mb-2" style={{ color: 'var(--theme-primary)' }}>{tr('Orientation')}</span>
              <div className="inline-flex p-1 bg-slate-100 rounded-lg">
                <button type="button" onClick={() => setLayout('horizontal')} className={`px-3 py-1.5 text-xs font-semibold rounded-md ${layout === 'horizontal' ? 'bg-white text-slate-900 shadow-xs' : 'text-[#64748B]'}`}>{tr('Landscape PVC')}</button>
                <button type="button" onClick={() => setLayout('vertical')} className={`px-3 py-1.5 text-xs font-semibold rounded-md ${layout === 'vertical' ? 'bg-white text-slate-900 shadow-xs' : 'text-[#64748B]'}`}>{tr('Portrait Lanyard')}</button>
              </div>
            </div>

            {student && (
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#64748B]">{tr('Current Card Status')}</span>
                  <StatusLabel status={student.cardStatus} />
                </div>
                <p className="text-xs font-mono-num text-[#64748B]">{tr('RFID Tag')}: {student.rfidTag ?? tr('Not paired')}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={replaceLostCard}
                    className="theme-accent-btn inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    {tr('Reissue New Token')}
                  </button>
                  <button
                    type="button"
                    onClick={() => markStatus(student.cardStatus === 'active' ? 'lost' : 'active')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-50"
                    style={{ color: 'var(--theme-primary)' }}
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    {student.cardStatus === 'active' ? tr('Report Lost') : tr('Reactivate')}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 bg-[#F1F5F9] border border-slate-200 rounded-xl p-4 sm:p-8 flex flex-col items-center justify-center min-h-[380px] overflow-x-auto">
            {renderCard(student)}
            <p className="text-xs text-[#64748B] mt-5 no-print text-center">
              {tr('Live scannable QR preview · Use Ctrl/Cmd+P or “Print PVC Preview” to export PDF.')}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
