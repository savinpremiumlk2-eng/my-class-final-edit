import React, { useState } from 'react';
import { BookOpen, FileText, Plus, Video } from 'lucide-react';
import { useApp } from '../../data/dataService';
import type { OnlineClassSession } from '../../types';
import { EmptyState, StatusLabel } from '../ui/SharedUI';

export const LearningModule: React.FC<{ view: 'materials' | 'videos' | 'assignments' | 'online-classes' }> = ({ view }) => {
  const { db, updateDb, pushToast, tr } = useApp();
  const [title, setTitle] = useState('');
  const [classId, setClassId] = useState(db.classes[0]?.id ?? '');

  const [assignTitle, setAssignTitle] = useState('');
  const [assignDue, setAssignDue] = useState(new Date().toISOString().slice(0, 10));
  const [assignDesc, setAssignDesc] = useState('');

  const [ocTitle, setOcTitle] = useState('');
  const [ocPlatform, setOcPlatform] = useState<OnlineClassSession['platform']>('Zoom');
  const [ocDate, setOcDate] = useState(new Date().toISOString().slice(0, 10));
  const [ocTime, setOcTime] = useState('18:00');
  const [ocLink, setOcLink] = useState('');

  const today = new Date().toISOString().slice(0, 10);
  const activeClassId = db.classes.some((c) => c.id === classId) ? classId : (db.classes[0]?.id ?? '');

  const addMaterial = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    updateDb((prev) => ({
      ...prev,
      materials: [
        {
          id: `mat-${Date.now()}`,
          title: title.trim(),
          classId: activeClassId,
          topic: 'Lesson Update',
          type: view === 'videos' ? 'Video' : 'PDF',
          sizeOrDuration: view === 'videos' ? 'Video' : 'Document',
          publishDate: today,
          downloadAllowed: view !== 'videos',
          completions: 0,
          description: '',
        },
        ...prev.materials,
      ],
    }));
    setTitle('');
    pushToast('Learning item published to class portal.', 'success');
  };

  const addAssignment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignTitle.trim()) return;
    const totalStudents = db.students.filter((s) => s.enrolledClassIds.includes(activeClassId)).length;
    updateDb((prev) => ({
      ...prev,
      assignments: [
        {
          id: `asg-${Date.now()}`,
          title: assignTitle.trim(),
          classId: activeClassId,
          dueDate: assignDue,
          maxMarks: 100,
          submissionsCount: 0,
          totalStudents,
          status: 'open',
          description: assignDesc.trim(),
        },
        ...prev.assignments,
      ],
    }));
    setAssignTitle('');
    setAssignDesc('');
    pushToast('Assignment created.', 'success');
  };

  const addOnlineClass = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ocTitle.trim()) return;
    updateDb((prev) => ({
      ...prev,
      onlineClasses: [
        {
          id: `oc-${Date.now()}`,
          title: ocTitle.trim(),
          classId: activeClassId,
          platform: ocPlatform,
          date: ocDate,
          startTime: ocTime,
          durationMinutes: 60,
          meetingLink: ocLink.trim(),
          attendeesCount: 0,
          status: 'upcoming',
        },
        ...prev.onlineClasses,
      ],
    }));
    setOcTitle('');
    setOcLink('');
    pushToast('Online class scheduled.', 'success');
  };

  if (view === 'assignments') {
    return (
      <div className="space-y-5">
        <h1 className="text-2xl font-bold text-[#10233F]">{tr('Assignments & Submissions')}</h1>
        <form onSubmit={addAssignment} className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <label className="block">
            <span className="text-xs font-semibold text-[#10233F]">{tr('Assignment Title *')}</span>
            <input value={assignTitle} onChange={(e) => setAssignTitle(e.target.value)} placeholder={tr('e.g. Weekly Problem Set')} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-[#10233F]">{tr('Class')}</span>
            <select value={activeClassId} onChange={(e) => setClassId(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              {db.classes.length === 0 ? <option value="">{tr('General')}</option> : db.classes.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-[#10233F]">{tr('Due Date')}</span>
            <input type="date" value={assignDue} onChange={(e) => setAssignDue(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-[#10233F]">{tr('Instructions')}</span>
            <input value={assignDesc} onChange={(e) => setAssignDesc(e.target.value)} placeholder={tr('Optional details')} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </label>
          <button type="submit" className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white theme-accent-btn rounded-lg h-[38px]">
            <Plus className="w-3.5 h-3.5" /> {tr('Create')}
          </button>
        </form>

        {db.assignments.length === 0 ? (
          <EmptyState title="No assignments created yet" description="Create an assignment above to track student submissions and due dates." />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {db.assignments.map((a) => {
              const pct = Math.round((a.submissionsCount / Math.max(1, a.totalStudents)) * 100);
              return (
                <article key={a.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
                  <div className="flex justify-between items-start gap-2">
                    <h2 className="text-sm font-bold text-[#10233F]">{a.title}</h2>
                    <StatusLabel status={a.status} />
                  </div>
                  <p className="text-xs text-[#64748B] mt-1">{db.classes.find((c) => c.id === a.classId)?.title ?? tr('General')}</p>
                  {a.description && <p className="text-xs text-[#475569] mt-3 leading-relaxed flex-1">{a.description}</p>}
                  <div className="mt-4 pt-3 border-t border-slate-100 text-xs space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-[#64748B]">{tr('Due')}: <span className="font-mono-num">{a.dueDate}</span></span>
                      <span className="font-mono-num font-semibold text-[#10233F]">{tr(`${a.submissionsCount}/${a.totalStudents} submitted`)}</span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-[var(--theme-primary)]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (view === 'online-classes') {
    return (
      <div className="space-y-5">
        <h1 className="text-2xl font-bold text-[#10233F]">{tr('Online Classes (Zoom & Google Meet)')}</h1>
        <form onSubmit={addOnlineClass} className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <label className="block lg:col-span-2">
            <span className="text-xs font-semibold text-[#10233F]">{tr('Session Title *')}</span>
            <input value={ocTitle} onChange={(e) => setOcTitle(e.target.value)} placeholder={tr('e.g. Evening Revision Stream')} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-[#10233F]">{tr('Platform')}</span>
            <select value={ocPlatform} onChange={(e) => setOcPlatform(e.target.value as OnlineClassSession['platform'])} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              <option>Zoom</option>
              <option>Google Meet</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-[#10233F]">{tr('Date')}</span>
            <input type="date" value={ocDate} onChange={(e) => setOcDate(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-[#10233F]">{tr('Time')}</span>
            <input type="time" value={ocTime} onChange={(e) => setOcTime(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num" />
          </label>
          <button type="submit" className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white theme-accent-btn rounded-lg h-[38px]">
            <Plus className="w-3.5 h-3.5" /> {tr('Schedule')}
          </button>
          <label className="block sm:col-span-2 lg:col-span-4">
            <span className="text-xs font-semibold text-[#10233F]">{tr('Meeting Link')}</span>
            <input value={ocLink} onChange={(e) => setOcLink(e.target.value)} placeholder="https://meet.google.com/..." className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num" />
          </label>
          <label className="block sm:col-span-2">
            <span className="text-xs font-semibold text-[#10233F]">{tr('Class')}</span>
            <select value={activeClassId} onChange={(e) => setClassId(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              {db.classes.length === 0 ? <option value="">{tr('General')}</option> : db.classes.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </label>
        </form>

        {db.onlineClasses.length === 0 ? (
          <EmptyState title="No online classes scheduled" description="Schedule a Zoom, Google Meet, or YouTube Live session above." />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {db.onlineClasses.map((oc) => (
              <article key={oc.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
                <div className="flex justify-between items-start gap-2">
                  <span className="text-xs font-semibold text-[var(--theme-primary)]">{oc.platform}</span>
                  <StatusLabel status={oc.status} />
                </div>
                <h2 className="text-sm font-bold text-[#10233F] mt-2">{oc.title}</h2>
                <p className="text-xs text-[#64748B] mt-1">{oc.date} · <span className="font-mono-num">{oc.startTime}</span> ({oc.durationMinutes} {tr('min')})</p>
                {oc.meetingLink && <p className="text-[11px] font-mono-num text-[#475569] mt-3 truncate">{oc.meetingLink}</p>}
              </article>
            ))}
          </div>
        )}
      </div>
    );
  }

  const list = view === 'videos' ? db.materials.filter((m) => m.type === 'Video') : db.materials;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#10233F]">{tr(view === 'videos' ? 'Video Lesson Library' : 'LMS Learning Materials')}</h1>
        <p className="text-sm text-[#64748B] mt-0.5">{tr('Share PDF notes, past papers, worksheets, presentations, and recorded lectures.')}</p>
      </div>

      <form onSubmit={addMaterial} className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap gap-3 items-end">
        <label className="flex-1 min-w-[200px]">
          <span className="text-xs font-semibold text-[#10233F]">{tr(view === 'videos' ? 'Video Lesson Title' : 'Material Title')}</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tr('e.g. Calculus Revision Sheet')} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        </label>
        <label className="w-52">
          <span className="text-xs font-semibold text-[#10233F]">{tr('Class')}</span>
          <select value={activeClassId} onChange={(e) => setClassId(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            {db.classes.length === 0 ? <option value="">{tr('General')}</option> : db.classes.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
        </label>
        <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white theme-accent-btn rounded-lg h-[38px]">
          <Plus className="w-3.5 h-3.5" /> {tr('Publish')}
        </button>
      </form>

      {list.length === 0 ? (
        <EmptyState
          title={view === 'videos' ? 'No video lessons published' : 'No study materials published'}
          description="Publish notes, worksheets, or recorded lessons above to share them with enrolled students."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {list.map((m) => {
            const Icon = m.type === 'Video' ? Video : m.type === 'PDF' ? FileText : BookOpen;
            return (
              <article key={m.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
                <div className="flex items-center justify-between text-xs text-[#64748B] mb-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--theme-primary)]"><Icon className="w-3.5 h-3.5" />{tr(m.type)}</span>
                  <span className="font-mono-num">{tr(m.sizeOrDuration)}</span>
                </div>
                <h2 className="text-sm font-bold text-[#10233F]">{m.title}</h2>
                <p className="text-xs text-[#64748B] mt-1">{tr(m.topic)} · {db.classes.find((c) => c.id === m.classId)?.title ?? tr('General')}</p>
                {m.description && <p className="text-xs text-[#475569] mt-2 leading-relaxed flex-1">{m.description}</p>}
                <div className="mt-4 pt-2.5 border-t border-slate-100 flex justify-between text-[11px] text-[#64748B]">
                  <span>{tr(`${m.completions} completions`)}</span>
                  <span>{tr(m.downloadAllowed ? 'Download enabled' : 'Stream only')}</span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
