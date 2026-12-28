import React, { useState } from 'react';
import { Plus, Send } from 'lucide-react';
import { useApp } from '../../data/dataService';
import type { DeliveryLog, Language, NotificationTemplate } from '../../types';
import { EmptyState, StatusLabel } from '../ui/SharedUI';

export const CommunicationModule: React.FC<{ view: 'communication' | 'templates' | 'delivery-logs' }> = ({ view }) => {
  const { db, updateDb, pushToast, tr } = useApp();
  const [channel, setChannel] = useState<DeliveryLog['channel']>('WhatsApp');
  const [lang, setLang] = useState<Language>('en');
  const [recipientClass, setRecipientClass] = useState(db.classes[0]?.id ?? '');
  const [message, setMessage] = useState('');

  const [tplName, setTplName] = useState('');
  const [tplCategory, setTplCategory] = useState<NotificationTemplate['category']>('Reminder');
  const [tplBody, setTplBody] = useState('');

  const activeClassId = db.classes.some((c) => c.id === recipientClass) ? recipientClass : (db.classes[0]?.id ?? '');

  const addTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplName.trim() || !tplBody.trim()) return;
    updateDb((prev) => ({
      ...prev,
      templates: [
        {
          id: `tpl-${Date.now()}`,
          name: tplName.trim(),
          category: tplCategory,
          channel,
          language: lang,
          body: tplBody.trim(),
        },
        ...prev.templates,
      ],
    }));
    setTplName('');
    setTplBody('');
    pushToast('Notification template saved.', 'success');
  };

  const sendSimulated = (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) return;
    if (db.students.length === 0) {
      pushToast('Register students first to queue a broadcast.', 'warning');
      return;
    }
    const cls = db.classes.find((c) => c.id === activeClassId);
    const recipients = activeClassId
      ? db.students.filter((s) => s.enrolledClassIds.includes(activeClassId))
      : db.students;
    if (recipients.length === 0) {
      pushToast('No students enrolled in the selected batch.', 'warning');
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const logs: DeliveryLog[] = recipients.map((s, i) => ({
      id: `log-${Date.now()}-${i}`,
      channel,
      recipient: s.parentPhone,
      studentName: s.name,
      category: 'Announcement',
      language: lang,
      message: `${cls ? `${cls.title}: ` : ''}${message.trim()}`,
      status: 'simulated_sent',
      timestamp: `${today} ${new Date().toTimeString().slice(0, 5)}`,
    }));

    updateDb((prev) => ({
      ...prev,
      deliveryLogs: [...logs, ...prev.deliveryLogs],
    }));
    setMessage('');
    pushToast(`Logged ${channel} broadcast for ${logs.length} recipient(s) in Delivery Logs.`, 'info');
  };

  if (view === 'templates') {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-[#10233F]">{tr('Trilingual Notification Templates')}</h1>
          <p className="text-sm text-[#64748B]">{tr('Create reusable English, Sinhala, and Tamil SMS/WhatsApp templates.')}</p>
        </div>

        <form onSubmit={addTemplate} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 max-w-3xl">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder={tr('Template name *')} className="px-3 py-2 text-sm border border-slate-300 rounded-lg sm:col-span-2" />
            <select value={tplCategory} onChange={(e) => setTplCategory(e.target.value as NotificationTemplate['category'])} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              {(['Arrival', 'Absence', 'Payment', 'Reminder', 'Cancellation', 'Results', 'Material'] as const).map((c) => <option key={c} value={c}>{tr(c)}</option>)}
            </select>
            <select value={lang} onChange={(e) => setLang(e.target.value as Language)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              <option value="en">{tr('English')}</option>
              <option value="si">{tr('Sinhala')}</option>
              <option value="ta">{tr('Tamil')}</option>
            </select>
          </div>
          <textarea rows={3} value={tplBody} onChange={(e) => setTplBody(e.target.value)} placeholder={tr('Message template body...')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white theme-accent-btn rounded-lg">
            <Plus className="w-3.5 h-3.5" /> {tr('Save Template')}
          </button>
        </form>

        {db.templates.length === 0 ? (
          <EmptyState title="No templates saved yet" description="Create reusable English, Sinhala, or Tamil message templates above." />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {db.templates.map((tpl) => (
              <article key={tpl.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
                <div className="flex justify-between text-xs text-[#64748B]">
                  <span className="font-semibold text-[var(--theme-primary)]">{tpl.channel} · {tpl.language.toUpperCase()}</span>
                  <span>{tr(tpl.category)}</span>
                </div>
                <h2 className="text-sm font-bold text-[#10233F] mt-2">{tpl.name}</h2>
                <p className="text-xs text-[#475569] mt-2 leading-relaxed flex-1">{tpl.body}</p>
                <button
                  type="button"
                  onClick={() => {
                    setChannel(tpl.channel);
                    setLang(tpl.language);
                    setMessage(tpl.body);
                    pushToast('Template loaded into composer.', 'info');
                  }}
                  className="mt-4 text-left text-xs font-semibold text-[var(--theme-primary)] hover:underline"
                >
                  {tr('Use in Broadcast →')}
                </button>
              </article>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (view === 'delivery-logs') {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-[#10233F]">{tr('Delivery Logs')}</h1>
          <p className="text-sm text-[#64748B] mt-0.5">{tr('All broadcasts logged locally (no live carrier SMS or WhatsApp gateway is connected).')}</p>
        </div>
        {db.deliveryLogs.length === 0 ? (
          <EmptyState title="No delivery logs yet" description="Queued broadcasts and automated alert logs will appear here." />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
            <table className="w-full text-left text-sm min-w-[700px]">
              <thead><tr className="border-b border-slate-200 text-xs text-[#64748B]"><th className="py-2.5">{tr('Timestamp')}</th><th className="py-2.5">{tr('Channel')}</th><th className="py-2.5">{tr('Recipient')}</th><th className="py-2.5">{tr('Message')}</th><th className="py-2.5 text-right">{tr('Status')}</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {db.deliveryLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2.5 font-mono-num text-xs whitespace-nowrap pr-3">{l.timestamp}</td>
                    <td className="py-2.5 text-xs pr-3">{l.channel} ({l.language.toUpperCase()})</td>
                    <td className="py-2.5 text-xs pr-3"><p className="font-medium text-[#10233F]">{l.studentName ?? tr('Parent')}</p><p className="font-mono-num text-[11px] text-[#64748B]">{l.recipient}</p></td>
                    <td className="py-2.5 text-xs text-[#475569] pr-3 max-w-sm truncate">{l.message}</td>
                    <td className="py-2.5 text-right"><StatusLabel status={l.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#10233F]">{tr('SMS & WhatsApp Communication')}</h1>
        <p className="text-sm text-[#64748B] mt-0.5">{tr('Compose parent arrival, fee, and timetable alerts (logged locally — connect an SMS/WhatsApp gateway for live delivery).')}</p>
      </div>

      <form onSubmit={sendSimulated} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 max-w-3xl">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="block"><span className="text-xs font-semibold text-[#10233F]">{tr('Channel')}</span><select value={channel} onChange={(e) => setChannel(e.target.value as DeliveryLog['channel'])} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"><option value="WhatsApp">WhatsApp</option><option value="SMS">SMS</option><option value="Email">{tr('Email')}</option><option value="In-App">{tr('In-App')}</option></select></label>
          <label className="block"><span className="text-xs font-semibold text-[#10233F]">{tr('Language')}</span><select value={lang} onChange={(e) => setLang(e.target.value as Language)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"><option value="en">{tr('English')}</option><option value="si">{tr('Sinhala')}</option><option value="ta">{tr('Tamil')}</option></select></label>
          <label className="block">
            <span className="text-xs font-semibold text-[#10233F]">{tr('Target Batch')}</span>
            <select value={activeClassId} onChange={(e) => setRecipientClass(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              <option value="">{tr('All Registered Students')}</option>
              {db.classes.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </label>
        </div>
        <label className="block">
          <span className="text-xs font-semibold text-[#10233F]">{tr('Message Body')}</span>
          <textarea rows={4} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={tr('Type your parent announcement or fee reminder...')} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-[#64748B]">{tr('Logs entry locally in Delivery Logs without calling external carrier APIs.')}</span>
          <button type="submit" className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-semibold text-white theme-accent-btn rounded-lg">
            <Send className="w-4 h-4" /> {tr('Queue Broadcast')}
          </button>
        </div>
      </form>
    </div>
  );
};
