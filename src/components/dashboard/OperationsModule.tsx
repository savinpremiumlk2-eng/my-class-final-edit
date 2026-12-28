import React, { useState } from 'react';
import { AlertTriangle, Edit2, Plus, Search, Trash2, Users } from 'lucide-react';
import { useApp } from '../../data/dataService';
import { detectTimetableConflict, formatLkr, matchesStudentSearch } from '../../utils/logic';
import type { ClassItem } from '../../types';
import { ConfirmDialog, EmptyState, Modal, StatusLabel } from '../ui/SharedUI';

export const ClassesModule: React.FC = () => {
  const { db, updateDb, flushCloudSyncNow, pushToast, tr } = useApp();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [deleteClassTarget, setDeleteClassTarget] = useState<ClassItem | null>(null);
  const [enrollClassTarget, setEnrollClassTarget] = useState<ClassItem | null>(null);
  const [enrollStudentSearch, setEnrollStudentSearch] = useState('');
  const [draft, setDraft] = useState<Omit<ClassItem, 'id' | 'enrolledCount'>>({
    title: '',
    subject: 'Mathematics',
    grade: 'Grade 10',
    teacherId: '',
    branchId: '',
    hallId: '',
    mode: 'Hybrid',
    session: 'Morning',
    dayOfWeek: 'Saturday',
    startTime: '09:00',
    endTime: '11:00',
    monthlyFee: 2000,
    capacity: 60,
    type: 'Regular',
    status: 'active',
    description: '',
    startDate: new Date().toISOString().slice(0, 10),
  });

  const openModal = () => {
    setEditingClassId(null);
    setDraft({
      title: '',
      subject: 'Mathematics',
      grade: 'Grade 10',
      teacherId: db.teachers[0]?.id ?? '',
      branchId: db.branches[0]?.id ?? '',
      hallId: db.halls[0]?.id ?? '',
      mode: 'Hybrid',
      session: 'Morning',
      dayOfWeek: 'Saturday',
      startTime: '09:00',
      endTime: '11:00',
      monthlyFee: 2000,
      capacity: 60,
      type: 'Regular',
      status: 'active',
      description: '',
      startDate: new Date().toISOString().slice(0, 10),
    });
    setModalOpen(true);
  };

  const openEditModal = (c: ClassItem) => {
    setEditingClassId(c.id);
    setDraft({
      title: c.title,
      subject: c.subject,
      grade: c.grade,
      teacherId: c.teacherId || '',
      branchId: c.branchId || '',
      hallId: c.hallId || '',
      mode: c.mode,
      session: c.session,
      dayOfWeek: c.dayOfWeek,
      startTime: c.startTime,
      endTime: c.endTime,
      monthlyFee: c.monthlyFee,
      capacity: c.capacity,
      type: c.type,
      status: c.status,
      description: c.description || '',
      startDate: c.startDate || new Date().toISOString().slice(0, 10),
    });
    setModalOpen(true);
  };

  const conflicts =
    draft.hallId || draft.teacherId
      ? detectTimetableConflict(db.classes, {
          id: editingClassId || '__new__',
          dayOfWeek: draft.dayOfWeek,
          startTime: draft.startTime,
          endTime: draft.endTime,
          hallId: draft.hallId,
          teacherId: draft.teacherId,
        })
      : [];

  const saveClass = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim()) {
      pushToast('Enter a class title.', 'error');
      return;
    }
    if (editingClassId) {
      updateDb((prev) => ({
        ...prev,
        classes: prev.classes.map((c) =>
          c.id === editingClassId
            ? {
                ...c,
                ...draft,
                title: draft.title.trim(),
                branchId: draft.branchId || c.branchId || prev.branches[0]?.id || '',
                teacherId: draft.teacherId,
                hallId: draft.hallId,
              }
            : c,
        ),
      }));
      pushToast(`Updated class "${draft.title.trim()}".`, 'success');
    } else {
      const newCls: ClassItem = {
        ...draft,
        title: draft.title.trim(),
        branchId: draft.branchId || db.branches[0]?.id || '',
        teacherId: draft.teacherId,
        hallId: draft.hallId,
        id: `cls-${Date.now()}`,
        enrolledCount: 0,
      };
      updateDb((prev) => ({ ...prev, classes: [newCls, ...prev.classes] }));
      pushToast(`Created class "${newCls.title}".`, 'success');
    }
    setEditingClassId(null);
    setModalOpen(false);
  };

  const confirmDeleteClass = () => {
    if (!deleteClassTarget) return;
    updateDb((prev) => ({
      ...prev,
      classes: prev.classes.filter((c) => c.id !== deleteClassTarget.id),
      students: prev.students.map((s) => ({
        ...s,
        enrolledClassIds: s.enrolledClassIds.filter((id) => id !== deleteClassTarget.id),
      })),
    }));
    pushToast(`Deleted class "${deleteClassTarget.title}".`, 'info');
    setDeleteClassTarget(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold" style={{ color: 'var(--theme-primary)' }}>{tr('Classes & Batches')}</h1>
          <p className="text-sm text-[#64748B] mt-0.5">{tr('Physical, online, and hybrid batches across Grades 1–13 with capacity limits.')}</p>
        </div>
        <button type="button" onClick={openModal} className="theme-accent-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg">
          <Plus className="w-4 h-4" /> {tr('Create Class')}
        </button>
      </div>

      {db.teachers.length === 0 && (
        <div className="bg-sky-50 border border-sky-200 rounded-xl p-3.5 text-xs text-[#0369A1]">
          {tr('Tip: Add Teachers anytime — you can edit any class later to assign or change its teacher.')}
        </div>
      )}

      {db.classes.length === 0 ? (
        <EmptyState
          title="No classes created yet"
          description="Create your first physical, online, or hybrid batch to build your timetable and enroll students."
          actionLabel="Create Class"
          onAction={openModal}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {db.classes.map((c) => {
            const teacher = db.teachers.find((t) => t.id === c.teacherId);
            const hall = db.halls.find((h) => h.id === c.hallId);
            const enrolledCount = db.students.filter((s) => s.enrolledClassIds.includes(c.id)).length;
            const fillPct = Math.min(100, Math.round((enrolledCount / Math.max(1, c.capacity)) * 100));
            return (
              <article key={c.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-sm font-bold" style={{ color: 'var(--theme-primary)' }}>{c.title}</h2>
                  <StatusLabel status={c.status} />
                </div>
                <p className="text-xs text-[#64748B] mt-1">{tr(c.subject)} · {tr(c.grade)} · {tr(c.mode)} · {tr(c.type)}</p>
                {c.description && <p className="text-xs text-[#475569] mt-3 leading-relaxed flex-1">{c.description}</p>}
                <div className="mt-4 pt-3 border-t border-slate-100 space-y-1.5 text-xs">
                  <p><span className="text-[#64748B]">{tr('Teacher')}:</span> <strong>{teacher?.name ?? tr('TBD / Unassigned')}</strong></p>
                  <p><span className="text-[#64748B]">{tr('Schedule')}:</span> {tr(c.dayOfWeek)} · <span className="font-mono-num">{c.startTime}–{c.endTime}</span></p>
                  <p><span className="text-[#64748B]">{tr('Hall')}:</span> {hall?.name ?? (c.mode === 'Online' ? tr('Online') : tr('Unassigned'))}</p>
                  <div className="flex items-center justify-between pt-1">
                    <span className="font-mono-num font-bold" style={{ color: 'var(--theme-primary)' }}>{formatLkr(c.monthlyFee)} / {tr('mo')}</span>
                    <span className="font-mono-num text-[#64748B]">{enrolledCount}/{c.capacity} ({fillPct}%)</span>
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full" style={{ width: `${fillPct}%`, backgroundColor: 'var(--theme-accent)' }} />
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEnrollStudentSearch('');
                        setEnrollClassTarget(c);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100"
                    >
                      <Users className="w-3 h-3" /> {tr('Enroll')}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(c)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#10233F] border border-slate-300 rounded-md hover:bg-slate-50"
                    >
                      <Edit2 className="w-3 h-3" /> {tr(teacher ? 'Edit' : 'Edit / Assign Teacher')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteClassTarget(c)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-red-700 border border-red-200 rounded-md hover:bg-red-50"
                    >
                      <Trash2 className="w-3 h-3" /> {tr('Delete')}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingClassId(null);
        }}
        title={editingClassId ? 'Edit Class / Batch' : 'Create Class / Batch'}
        subtitle="Automatic hall and teacher conflict detection runs live."
      >
        <form onSubmit={saveClass} className="space-y-4">
          {conflicts.length > 0 && (
            <div className="flex items-start gap-2 text-xs text-[#B45309] bg-amber-50 border border-amber-200 rounded-lg p-3">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <strong>{tr('Scheduling conflict detected:')}</strong>{' '}
                {conflicts.map((cf) => `${tr(cf.reason)} ${tr('overlap with')} ${cf.classTitle}`).join('; ')}
              </div>
            </div>
          )}
          <label className="block"><span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Class Title *')}</span><input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder={tr('e.g. Grade 11 Mathematics Revision')} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" /></label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <label className="block"><span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Subject')}</span><input value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" /></label>
            <label className="block"><span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Grade')}</span><select value={draft.grade} onChange={(e) => setDraft({ ...draft, grade: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">{Array.from({ length: 13 }, (_, i) => `Grade ${i + 1}`).map((g) => <option key={g} value={g}>{tr(g)}</option>)}</select></label>
            <label className="block"><span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Mode')}</span><select value={draft.mode} onChange={(e) => setDraft({ ...draft, mode: e.target.value as ClassItem['mode'] })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"><option value="Physical">{tr('Physical')}</option><option value="Online">{tr('Online')}</option><option value="Hybrid">{tr('Hybrid')}</option></select></label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Teacher')}</span>
              <select value={draft.teacherId} onChange={(e) => setDraft({ ...draft, teacherId: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="">{tr('TBD / Assign later')}</option>
                {db.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Hall (Optional)')}</span>
              <select value={draft.hallId} onChange={(e) => setDraft({ ...draft, hallId: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="">{tr('Unassigned')}</option>
                {db.halls.map((h) => <option key={h.id} value={h.id}>{h.name} ({h.capacity} {tr('seats')})</option>)}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <label className="block"><span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Day')}</span><select value={draft.dayOfWeek} onChange={(e) => setDraft({ ...draft, dayOfWeek: e.target.value as ClassItem['dayOfWeek'] })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">{['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d) => <option key={d} value={d}>{tr(d)}</option>)}</select></label>
            <label className="block"><span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Start')}</span><input type="time" value={draft.startTime} onChange={(e) => setDraft({ ...draft, startTime: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num" /></label>
            <label className="block"><span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('End')}</span><input type="time" value={draft.endTime} onChange={(e) => setDraft({ ...draft, endTime: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num" /></label>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <label className="block"><span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Monthly Fee (LKR)')}</span><input type="number" min={0} value={draft.monthlyFee} onChange={(e) => setDraft({ ...draft, monthlyFee: Number(e.target.value) })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num" /></label>
            <label className="block"><span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Capacity')}</span><input type="number" min={1} value={draft.capacity} onChange={(e) => setDraft({ ...draft, capacity: Number(e.target.value) })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num" /></label>
            <label className="block col-span-2 sm:col-span-1">
              <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Status')}</span>
              <select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as ClassItem['status'] })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="active">{tr('Active')}</option>
                <option value="inactive">{tr('Inactive')}</option>
              </select>
            </label>
          </div>
          <label className="block"><span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Description')}</span><input value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder={tr('Optional batch overview...')} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" /></label>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg">{tr('Cancel')}</button>
            <button type="submit" className="theme-accent-btn px-5 py-2 text-sm font-semibold rounded-lg">{tr(editingClassId ? 'Update Class' : 'Save Class')}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteClassTarget)}
        onClose={() => setDeleteClassTarget(null)}
        onConfirm={confirmDeleteClass}
        title="Delete Class"
        description={
          deleteClassTarget
            ? `Delete "${deleteClassTarget.title}"? Enrolled students will be unenrolled from this class.`
            : ''
        }
        confirmLabel="Delete Class"
      />

      <Modal
        open={Boolean(enrollClassTarget)}
        onClose={() => setEnrollClassTarget(null)}
        title={enrollClassTarget ? `${tr('Enroll Students')} — ${enrollClassTarget.title}` : tr('Enroll Students')}
        subtitle={tr('Check or uncheck students to update enrollment for this class immediately.')}
      >
        {enrollClassTarget && (() => {
          const matchingStudents = db.students.filter((s) => matchesStudentSearch(s, enrollStudentSearch));
          const enrolledCount = db.students.filter(
            (s) => Array.isArray(s.enrolledClassIds) && s.enrolledClassIds.includes(enrollClassTarget.id),
          ).length;

          const toggleStudentInClass = async (studentId: string, enroll: boolean) => {
            const st = db.students.find((s) => s.id === studentId);
            if (!st) return;
            updateDb((prev) => ({
              ...prev,
              students: prev.students.map((s) => {
                if (s.id !== studentId) return s;
                const existing = Array.isArray(s.enrolledClassIds) ? s.enrolledClassIds : [];
                const nextIds = enroll
                  ? Array.from(new Set([...existing, enrollClassTarget.id]))
                  : existing.filter((id) => id !== enrollClassTarget.id);
                return { ...s, enrolledClassIds: nextIds };
              }),
              auditLogs: [
                {
                  id: `aud-${Date.now()}`,
                  actor: 'Centre Owner',
                  role: 'Owner',
                  action: enroll ? 'Enrolled student in class' : 'Removed student from class',
                  target: `${st.name} (${st.id}) · ${enrollClassTarget.title}`,
                  timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
                },
                ...prev.auditLogs,
              ],
            }));
            void flushCloudSyncNow();
          };

          return (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs text-[#64748B]">
                <span>{enrolledCount} / {enrollClassTarget.capacity} {tr('enrolled')}</span>
                <span className="font-mono-num">{formatLkr(enrollClassTarget.monthlyFee)} / {tr('mo')}</span>
              </div>
              <div className="relative">
                <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={enrollStudentSearch}
                  onChange={(e) => setEnrollStudentSearch(e.target.value)}
                  placeholder={tr('Search name or ID...')}
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              {db.students.length === 0 ? (
                <p className="text-xs text-[#64748B] py-4 text-center">{tr('No students registered yet.')}</p>
              ) : matchingStudents.length === 0 ? (
                <p className="text-xs text-[#64748B] py-4 text-center">{tr('No matching students found.')}</p>
              ) : (
                <div className="max-h-72 overflow-y-auto thin-scroll divide-y divide-slate-100 border border-slate-200 rounded-xl">
                  {matchingStudents.map((st) => {
                    const isEnrolled = Array.isArray(st.enrolledClassIds) && st.enrolledClassIds.includes(enrollClassTarget.id);
                    return (
                      <label
                        key={st.id}
                        className={`flex items-center gap-3 px-3.5 py-2.5 text-xs cursor-pointer transition-colors ${
                          isEnrolled ? 'bg-emerald-50/70' : 'bg-white hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isEnrolled}
                          onChange={(e) => void toggleStudentInClass(st.id, e.target.checked)}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-[#10233F] truncate">{st.name}</p>
                          <p className="text-[11px] font-mono-num text-[#64748B] truncate">{st.id} · {tr(st.grade)}</p>
                        </div>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${isEnrolled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
                          {isEnrolled ? tr('Enrolled') : tr('Not enrolled')}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
              <div className="flex justify-end pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setEnrollClassTarget(null);
                    pushToast(`Updated enrollment for ${enrollClassTarget.title}.`, 'success');
                  }}
                  className="theme-accent-btn px-5 py-2 text-xs font-bold rounded-lg"
                >
                  {tr('Done')}
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
};

export const BranchesHallsModule: React.FC = () => {
  const { db, updateDb, pushToast, tr } = useApp();
  const [hallName, setHallName] = useState('');
  const [hallCapacity, setHallCapacity] = useState('60');
  const [hallRent, setHallRent] = useState('0');
  const [hallAc, setHallAc] = useState(true);

  const addHall = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hallName.trim()) return;
    updateDb((prev) => ({
      ...prev,
      halls: [
        ...prev.halls,
        {
          id: `hall-${Date.now()}`,
          branchId: '',
          name: hallName.trim(),
          capacity: Math.max(1, Number(hallCapacity) || 60),
          hasAc: hallAc,
          facilities: hallAc ? 'AC' : 'Standard',
          rentalPerMonth: Math.max(0, Number(hallRent) || 0),
        },
      ],
    }));
    setHallName('');
    setHallCapacity('60');
    setHallRent('0');
    pushToast('Lecture hall added.', 'success');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold" style={{ color: 'var(--theme-primary)' }}>{tr('Halls & Rooms')}</h1>
        <p className="text-sm text-[#64748B] mt-0.5">
          {tr('Optional: add classrooms and lecture halls to check seat capacity and prevent double-booking.')}
        </p>
      </div>

      <form onSubmit={addHall} className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
        <label className="block">
          <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Hall / Room Name *')}</span>
          <input value={hallName} onChange={(e) => setHallName(e.target.value)} placeholder={tr('e.g. Hall A')} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        </label>
        <label className="block">
          <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Seat Capacity')}</span>
          <input type="number" min={1} value={hallCapacity} onChange={(e) => setHallCapacity(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num" />
        </label>
        <label className="block">
          <span className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('Monthly Rent (LKR)')}</span>
          <input type="number" min={0} value={hallRent} onChange={(e) => setHallRent(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num" />
        </label>
        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-xs text-[#172033]">
            <input type="checkbox" checked={hallAc} onChange={(e) => setHallAc(e.target.checked)} /> {tr('AC')}
          </label>
          <button type="submit" className="flex-1 theme-accent-btn px-4 py-2 text-xs font-semibold rounded-lg h-[38px]">{tr('Add Hall')}</button>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
        <h2 className="text-sm font-bold mb-3" style={{ color: 'var(--theme-primary)' }}>{tr('Lecture Halls & Facilities')}</h2>
        {db.halls.length === 0 ? (
          <EmptyState
            title="No halls added yet"
            description="Adding halls is optional. Use it if you want automatic room conflict checks on your timetable."
          />
        ) : (
          <table className="w-full text-left text-sm min-w-[520px]">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-[#64748B]">
                <th className="py-2.5 pr-3 font-semibold">{tr('Hall')}</th>
                <th className="py-2.5 pr-3 font-semibold text-right">{tr('Capacity')}</th>
                <th className="py-2.5 pr-3 font-semibold">{tr('AC')}</th>
                <th className="py-2.5 pr-3 font-semibold">{tr('Facilities')}</th>
                <th className="py-2.5 text-right font-semibold">{tr('Monthly Rent')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {db.halls.map((h) => (
                <tr key={h.id}>
                  <td className="py-2.5 pr-3 font-semibold text-xs" style={{ color: 'var(--theme-primary)' }}>{h.name}</td>
                  <td className="py-2.5 pr-3 text-xs font-mono-num text-right">{h.capacity}</td>
                  <td className="py-2.5 pr-3 text-xs">{h.hasAc ? tr('Yes') : tr('No')}</td>
                  <td className="py-2.5 pr-3 text-xs text-[#64748B]">{tr(h.facilities)}</td>
                  <td className="py-2.5 text-right font-mono-num text-xs font-semibold">{formatLkr(h.rentalPerMonth)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

export const TimetableModule: React.FC = () => {
  const { db, setDashboardSection, tr } = useApp();
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

  const detectedConflicts = db.classes.flatMap((c) =>
    detectTimetableConflict(db.classes, c).map((cf) => ({ source: c.title, ...cf }))
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold" style={{ color: 'var(--theme-primary)' }}>{tr('Weekly Timetable')}</h1>
        <p className="text-sm text-[#64748B] mt-0.5">
          {db.classes.length === 0
            ? tr('Schedule classes to populate your weekly timetable.')
            : detectedConflicts.length === 0
            ? tr('No hall or teacher scheduling conflicts detected across active batches.')
            : tr(`${detectedConflicts.length} scheduling conflict(s) detected.`)}
        </p>
      </div>

      {db.classes.length === 0 ? (
        <EmptyState
          title="Timetable is empty"
          description="Create classes in the Classes module to visualize your weekly schedule."
          actionLabel="Go to Classes"
          onAction={() => setDashboardSection('classes')}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
          {days.map((day) => {
            const dayClasses = db.classes.filter((c) => c.dayOfWeek === day);
            return (
              <div key={day} className="bg-white border border-slate-200 rounded-xl p-3 min-h-[160px] flex flex-col">
                <p className="text-xs font-bold pb-2 border-b border-slate-100" style={{ color: 'var(--theme-primary)' }}>{tr(day.slice(0, 3))}</p>
                <div className="mt-2.5 space-y-2 flex-1">
                  {dayClasses.length === 0 ? (
                    <p className="text-[11px] text-slate-400">{tr('No classes')}</p>
                  ) : (
                    dayClasses.map((c) => (
                      <div key={c.id} className="theme-card-tint rounded-lg p-2.5">
                        <p className="text-[11px] font-bold leading-snug" style={{ color: 'var(--theme-primary)' }}>{c.title}</p>
                        <p className="text-[10px] font-mono-num mt-1" style={{ color: 'var(--theme-accent)' }}>{c.startTime}–{c.endTime}</p>
                        <p className="text-[10px] text-[#64748B] truncate mt-0.5">{tr(c.mode)} · {db.halls.find((h) => h.id === c.hallId)?.name ?? tr('Online')}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
