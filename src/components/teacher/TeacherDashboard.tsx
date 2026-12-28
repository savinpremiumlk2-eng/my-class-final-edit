import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  ClipboardCheck,
  Download,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  Search,
  Settings,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useApp } from '../../data/dataService';
import { downloadCsv, formatLkr } from '../../utils/logic';
import type { TeacherSection } from '../../types';
import { BottomNavBar } from '../ui/BottomNavBar';
import { Avatar, BrandLogo, EmptyState, StatusLabel, SvgLineChart } from '../ui/SharedUI';
import { SriLankaClock } from '../ui/SriLankaClock';
import { LanguageToggle, ThemePaletteGrid } from '../ui/ThemeLangControls';

const TEACHER_NAV: Array<{ id: TeacherSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Analytics', icon: TrendingUp },
  { id: 'attendance', label: 'Attendance Logs', icon: ClipboardCheck },
  { id: 'payments', label: 'Payment Logs', icon: Wallet },
  { id: 'classes', label: 'My Classes', icon: BookOpen },
  { id: 'students', label: 'My Students', icon: GraduationCap },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const TeacherDashboard: React.FC = () => {
  const {
    db,
    staffSessionToken,
    staffAccount,
    staffInstitution,
    staffWorkspace,
    refreshStaffSession,
    logoutStaff,
    teacherSection,
    setTeacherSection,
    setDashboardSection,
    loginAsRole,
    logout,
    pushToast,
    billingEvaluation,
    tr,
  } = useApp();
  const isTempRestricted = Boolean(billingEvaluation?.isRestricted && !billingEvaluation.isSuspendedOverdue);

  const [filterClassId, setFilterClassId] = useState('All');
  const [attSearch, setAttSearch] = useState('');
  const [attStatusFilter, setAttStatusFilter] = useState('All');
  const [paySearch, setPaySearch] = useState('');
  const [payViewMode, setPayViewMode] = useState<'paid' | 'unpaid'>('paid');
  const [studentSearch, setStudentSearch] = useState('');

  const isRealStaffLogin = Boolean(staffSessionToken && staffAccount && staffWorkspace);

  // Scoped dataset: strictly assignedClassIds when logged in as a real staff teacher
  const sourceClasses = isRealStaffLogin ? staffWorkspace!.classes : db.classes;
  const sourceStudents = isRealStaffLogin ? staffWorkspace!.students : db.students;
  const sourceAttendance = isRealStaffLogin ? staffWorkspace!.attendance : db.attendance;
  const sourcePayments = isRealStaffLogin ? staffWorkspace!.payments : db.payments;
  const teacherProfile = isRealStaffLogin ? staffWorkspace!.teachers[0] : db.teachers[0];

  const myClasses = useMemo(() => {
    if (isRealStaffLogin) return sourceClasses;
    return teacherProfile ? sourceClasses.filter((c) => c.teacherId === teacherProfile.id) : [];
  }, [isRealStaffLogin, sourceClasses, teacherProfile]);

  const myClassIds = useMemo(() => new Set(myClasses.map((c) => c.id)), [myClasses]);

  const myStudents = useMemo(
    () => sourceStudents.filter((s) => s.enrolledClassIds.some((id) => myClassIds.has(id))),
    [sourceStudents, myClassIds],
  );

  const myAttendance = useMemo(
    () =>
      sourceAttendance.filter(
        (a) => myClassIds.has(a.classId) && (filterClassId === 'All' || a.classId === filterClassId),
      ),
    [sourceAttendance, myClassIds, filterClassId],
  );

  const myPayments = useMemo(
    () =>
      sourcePayments.filter(
        (p) =>
          p.status === 'completed' &&
          p.classId &&
          myClassIds.has(p.classId) &&
          (filterClassId === 'All' || p.classId === filterClassId),
      ),
    [sourcePayments, myClassIds, filterClassId],
  );

  const currentMonth = new Date().toISOString().slice(0, 7);

  // Attendance Line Chart Data (grouped by date, latest 10 active dates)
  const attendanceTrend = useMemo(() => {
    const byDate = new Map<string, number>();
    for (const a of myAttendance) {
      if (a.status === 'present' || a.status === 'late') {
        byDate.set(a.date, (byDate.get(a.date) || 0) + 1);
      }
    }
    const entries = Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-10);
    if (entries.length === 0) return [];
    return entries.map(([date, count]) => ({ label: date.slice(5), value: count }));
  }, [myAttendance]);

  // Payment Collection Line Chart Data (grouped by date, latest 10 active dates)
  const paymentTrend = useMemo(() => {
    const byDate = new Map<string, number>();
    for (const p of myPayments) {
      byDate.set(p.date, (byDate.get(p.date) || 0) + p.amount);
    }
    const entries = Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-10);
    if (entries.length === 0) return [];
    return entries.map(([date, total]) => ({ label: date.slice(5), value: total }));
  }, [myPayments]);

  const totalCollected = myPayments.reduce((s, p) => s + p.amount, 0);
  const monthCollected = myPayments
    .filter((p) => p.month === currentMonth)
    .reduce((s, p) => s + p.amount, 0);
  const presentCount = myAttendance.filter((a) => a.status === 'present' || a.status === 'late').length;
  const attRate = myAttendance.length > 0 ? Math.round((presentCount / myAttendance.length) * 100) : 0;

  const filteredAttendanceLogs = useMemo(() => {
    const q = attSearch.trim().toLowerCase();
    return myAttendance.filter((a) => {
      if (attStatusFilter !== 'All' && a.status !== attStatusFilter) return false;
      if (!q) return true;
      const st = myStudents.find((s) => s.id === a.studentId);
      return (
        a.studentId.toLowerCase().includes(q) ||
        (st?.name.toLowerCase().includes(q) ?? false) ||
        (st?.phone.toLowerCase().includes(q) ?? false) ||
        a.date.includes(q)
      );
    });
  }, [myAttendance, myStudents, attSearch, attStatusFilter]);

  const filteredPaymentLogs = useMemo(() => {
    const q = paySearch.trim().toLowerCase();
    return myPayments.filter((p) => {
      if (!q) return true;
      const st = myStudents.find((s) => s.id === p.studentId);
      return (
        p.receiptNo.toLowerCase().includes(q) ||
        p.studentId.toLowerCase().includes(q) ||
        (st?.name.toLowerCase().includes(q) ?? false) ||
        p.month.includes(q)
      );
    });
  }, [myPayments, myStudents, paySearch]);

  const unpaidCurrentMonthRows = useMemo(() => {
    const q = paySearch.trim().toLowerCase();
    const targetClasses = filterClassId === 'All' ? myClasses : myClasses.filter((c) => c.id === filterClassId);
    const out: Array<{ studentId: string; studentName: string; phone: string; classId: string; classTitle: string; fee: number }> = [];
    for (const cls of targetClasses) {
      const enrolled = myStudents.filter((s) => s.enrolledClassIds.includes(cls.id));
      for (const st of enrolled) {
        const paid = sourcePayments.some(
          (p) =>
            p.studentId === st.id &&
            p.classId === cls.id &&
            p.month === currentMonth &&
            p.status === 'completed',
        );
        if (!paid) {
          if (q && !st.name.toLowerCase().includes(q) && !st.id.toLowerCase().includes(q) && !st.phone.toLowerCase().includes(q)) {
            continue;
          }
          out.push({
            studentId: st.id,
            studentName: st.name,
            phone: st.parentPhone || st.phone,
            classId: cls.id,
            classTitle: cls.title,
            fee: cls.monthlyFee,
          });
        }
      }
    }
    return out;
  }, [myClasses, myStudents, sourcePayments, filterClassId, currentMonth, paySearch]);

  const filteredMyStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return myStudents.filter((s) => {
      if (filterClassId !== 'All' && !s.enrolledClassIds.includes(filterClassId)) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        s.school.toLowerCase().includes(q)
      );
    });
  }, [myStudents, filterClassId, studentSearch]);

  const displayName = staffAccount?.displayName || teacherProfile?.name || tr('Teacher Workspace');
  const instituteName = staffInstitution?.name || db.settings.name;

  return (
    <div className="min-h-screen flex flex-col theme-canvas">
      <header className="sticky top-0 z-30 h-[52px] sm:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-3 no-print">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <BrandLogo size="sm" />
          <span className="hidden sm:block h-5 w-px bg-slate-200 shrink-0" />
          <Avatar src={teacherProfile?.photoUrl} name={displayName} size="sm" className="hidden sm:flex" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#0F172A] truncate">{displayName}</p>
            <p className="text-[11px] text-[#64748B] truncate hidden sm:block">
              {instituteName} · {myClasses.length} {tr(myClasses.length === 1 ? 'assigned class' : 'assigned classes')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <SriLankaClock className="hidden md:inline-flex" />
          {isRealStaffLogin && (
            <button
              type="button"
              onClick={() => void refreshStaffSession()}
              title={tr('Refresh logs')}
              className="p-2 min-h-[34px] min-w-[34px] sm:min-h-[36px] sm:min-w-[36px] rounded-xl border border-slate-200 bg-white text-[#475569] hover:bg-slate-50 flex items-center justify-center"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 pt-3 sm:pt-6 pb-bottom-nav space-y-4 sm:space-y-5 overflow-x-hidden">
          {isTempRestricted ? (
            <div className="max-w-lg mx-auto my-10 bg-white border border-amber-300 rounded-2xl p-6 text-center space-y-3">
              <h2 className="text-lg font-bold text-[#0F172A]">{tr('Temporary Account Restriction')}</h2>
              <p className="text-xs text-[#475569] leading-relaxed">
                {tr(
                  billingEvaluation?.summary ||
                    'This institution account is overdue on its monthly payment. Only attendance marking and payment processing counters are active until the institution owner uploads and settles payment.',
                )}
              </p>
            </div>
          ) : (
          <>
          {/* Shared Class Filter when teacher has classes */}
          {myClasses.length > 0 && teacherSection !== 'settings' && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-xl font-bold text-[#10233F] flex items-center gap-2">
                <LayoutDashboard className="w-5 h-5 text-[var(--theme-accent)]" />
                {tr(TEACHER_NAV.find((n) => n.id === teacherSection)?.label || 'Analytics')}
              </h1>
              <select
                aria-label={tr('Filter by assigned class')}
                value={filterClassId}
                onChange={(e) => setFilterClassId(e.target.value)}
                className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
              >
                <option value="All">{tr('All My Assigned Classes')}</option>
                {myClasses.map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
            </div>
          )}

          {!isRealStaffLogin && !teacherProfile && teacherSection !== 'settings' ? (
            <EmptyState
              title="No teacher profile registered yet"
              description="Add a teacher and create their Staff Login in the Centre Owner Workspace to view their assigned classes, logs, and analytics."
              actionLabel="Go to Owner Workspace → Teachers"
              onAction={() => {
                setDashboardSection('teachers');
                loginAsRole('owner');
              }}
            />
          ) : (
            <>
              {teacherSection === 'overview' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
                    <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 min-w-0">
                      <p className="text-[11px] sm:text-xs text-[#64748B] truncate">{tr('Assigned Classes')}</p>
                      <p className="text-lg sm:text-2xl font-bold font-mono-num text-[#10233F] mt-1">{myClasses.length}</p>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 min-w-0">
                      <p className="text-[11px] sm:text-xs text-[#64748B] truncate">{tr('Enrolled Students')}</p>
                      <p className="text-lg sm:text-2xl font-bold font-mono-num text-[#10233F] mt-1">{myStudents.length}</p>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 min-w-0">
                      <p className="text-[11px] sm:text-xs text-[#64748B] truncate">{tr('Attendance Rate')}</p>
                      <p className="text-lg sm:text-2xl font-bold font-mono-num text-[#15803D] mt-1">{attRate}%</p>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 min-w-0">
                      <p className="text-[11px] sm:text-xs text-[#64748B] truncate">{tr(`This Month Fees (${currentMonth})`)}</p>
                      <p className="text-base sm:text-2xl font-bold font-mono-num text-[var(--theme-accent)] mt-1 truncate">{formatLkr(monthCollected)}</p>
                    </div>
                  </div>

                  {/* Line Graphs for Attendance & Payments */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <h2 className="text-sm font-bold text-[#10233F]">{tr('Attendance Trend')}</h2>
                          <p className="text-[11px] text-[#64748B]">{tr('Present students per session date (hover points for details)')}</p>
                        </div>
                        <span className="text-xs font-mono-num font-bold text-[#15803D]">{presentCount} total</span>
                      </div>
                      {attendanceTrend.length === 0 ? (
                        <p className="text-xs text-[#64748B] py-12 text-center">{tr('No attendance records yet for your assigned classes.')}</p>
                      ) : (
                        <SvgLineChart data={attendanceTrend} stroke="#15803D" height={190} />
                      )}
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <h2 className="text-sm font-bold text-[#10233F]">{tr('Fee Collection Trend')}</h2>
                          <p className="text-[11px] text-[#64748B]">{tr('Daily LKR collected across assigned classes')}</p>
                        </div>
                        <span className="text-xs font-mono-num font-bold text-[var(--theme-accent)]">{formatLkr(totalCollected)}</span>
                      </div>
                      {paymentTrend.length === 0 ? (
                        <p className="text-xs text-[#64748B] py-12 text-center">{tr('No fee payments recorded yet for your assigned classes.')}</p>
                      ) : (
                        <SvgLineChart
                          data={paymentTrend}
                          stroke="var(--theme-accent, #2563EB)"
                          height={190}
                          formatValue={(v) => `Rs.${v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v}`}
                        />
                      )}
                    </div>
                  </div>
                </div>
              )}

              {teacherSection === 'attendance' && (
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={attSearch}
                        onChange={(e) => setAttSearch(e.target.value)}
                        placeholder={tr('Search student name, ID, phone, or date...')}
                        className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <select
                      value={attStatusFilter}
                      onChange={(e) => setAttStatusFilter(e.target.value)}
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="All">{tr('All Statuses')}</option>
                      <option value="present">{tr('Present')}</option>
                      <option value="late">{tr('Late')}</option>
                      <option value="absent">{tr('Absent')}</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        downloadCsv(
                          'teacher-attendance-logs.csv',
                          ['Date', 'Time', 'Student ID', 'Student', 'Class', 'Method', 'Status'],
                          filteredAttendanceLogs.map((a) => [
                            a.date,
                            a.time,
                            a.studentId,
                            myStudents.find((s) => s.id === a.studentId)?.name || a.studentId,
                            myClasses.find((c) => c.id === a.classId)?.title || a.classId,
                            a.method,
                            a.status,
                          ]),
                        );
                        pushToast('Attendance CSV downloaded.', 'success');
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-50"
                    >
                      <Download className="w-3.5 h-3.5" /> {tr('Export CSV')}
                    </button>
                  </div>

                  {filteredAttendanceLogs.length === 0 ? (
                    <p className="text-xs text-[#64748B] py-8 text-center">{tr('No matching attendance logs found.')}</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs min-w-[600px]">
                        <thead>
                          <tr className="border-b border-slate-200 text-[#64748B]">
                            <th className="py-2.5 pr-3">{tr('Date / Time')}</th>
                            <th className="py-2.5 pr-3">{tr('Student')}</th>
                            <th className="py-2.5 pr-3">{tr('Class')}</th>
                            <th className="py-2.5 pr-3">{tr('Method')}</th>
                            <th className="py-2.5 text-right">{tr('Status')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredAttendanceLogs.map((a) => (
                            <tr key={a.id} className="hover:bg-slate-50">
                              <td className="py-2.5 pr-3 font-mono-num">{a.date} {a.time}</td>
                              <td className="py-2.5 pr-3 font-semibold text-[#10233F]">{myStudents.find((s) => s.id === a.studentId)?.name || a.studentId}</td>
                              <td className="py-2.5 pr-3 text-[#475569]">{myClasses.find((c) => c.id === a.classId)?.title || a.classId}</td>
                              <td className="py-2.5 pr-3 text-[#64748B]">{a.method}</td>
                              <td className="py-2.5 text-right"><StatusLabel status={a.status} /></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {teacherSection === 'payments' && (
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex p-1 bg-slate-100 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setPayViewMode('paid')}
                        className={`px-3 py-1.5 text-xs font-bold rounded-md ${payViewMode === 'paid' ? 'bg-white text-[#10233F] shadow-xs' : 'text-[#64748B]'}`}
                      >
                        {tr('Paid Logs')} ({filteredPaymentLogs.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setPayViewMode('unpaid')}
                        className={`px-3 py-1.5 text-xs font-bold rounded-md ${payViewMode === 'unpaid' ? 'bg-white text-[#DC2626] shadow-xs' : 'text-[#64748B]'}`}
                      >
                        {tr('Unpaid This Month')} ({unpaidCurrentMonthRows.length})
                      </button>
                    </div>

                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={paySearch}
                        onChange={(e) => setPaySearch(e.target.value)}
                        placeholder={tr('Search student name, ID, receipt no...')}
                        className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (payViewMode === 'paid') {
                          downloadCsv(
                            'teacher-payment-logs.csv',
                            ['Receipt', 'Date', 'Month', 'Student', 'Class', 'Method', 'Amount'],
                            filteredPaymentLogs.map((p) => [
                              p.receiptNo,
                              p.date,
                              p.month,
                              myStudents.find((s) => s.id === p.studentId)?.name || p.studentId,
                              myClasses.find((c) => c.id === p.classId)?.title || p.classId || '',
                              p.method,
                              p.amount,
                            ]),
                          );
                        } else {
                          downloadCsv(
                            'teacher-unpaid-students.csv',
                            ['Student ID', 'Student', 'Parent Phone', 'Class', 'Month', 'Fee'],
                            unpaidCurrentMonthRows.map((u) => [u.studentId, u.studentName, u.phone, u.classTitle, currentMonth, u.fee]),
                          );
                        }
                        pushToast('Payment CSV downloaded.', 'success');
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-50"
                    >
                      <Download className="w-3.5 h-3.5" /> {tr('Export CSV')}
                    </button>
                  </div>

                  {payViewMode === 'paid' ? (
                    filteredPaymentLogs.length === 0 ? (
                      <p className="text-xs text-[#64748B] py-8 text-center">{tr('No payment logs found for your assigned classes.')}</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs min-w-[640px]">
                          <thead>
                            <tr className="border-b border-slate-200 text-[#64748B]">
                              <th className="py-2.5 pr-3">{tr('Receipt')}</th>
                              <th className="py-2.5 pr-3">{tr('Date')}</th>
                              <th className="py-2.5 pr-3">{tr('Student')}</th>
                              <th className="py-2.5 pr-3">{tr('Class')}</th>
                              <th className="py-2.5 pr-3">{tr('Method')}</th>
                              <th className="py-2.5 text-right">{tr('Amount')}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {filteredPaymentLogs.map((p) => (
                              <tr key={p.id} className="hover:bg-slate-50">
                                <td className="py-2.5 pr-3 font-mono-num font-bold text-[#10233F]">{p.receiptNo}</td>
                                <td className="py-2.5 pr-3 font-mono-num">{p.date} · {p.month}</td>
                                <td className="py-2.5 pr-3 font-semibold text-[#10233F]">{myStudents.find((s) => s.id === p.studentId)?.name || p.studentId}</td>
                                <td className="py-2.5 pr-3 text-[#475569]">{myClasses.find((c) => c.id === p.classId)?.title || ''}</td>
                                <td className="py-2.5 pr-3 text-[#64748B]">{p.method}</td>
                                <td className="py-2.5 text-right font-mono-num font-bold text-[#15803D]">{formatLkr(p.amount)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )
                  ) : unpaidCurrentMonthRows.length === 0 ? (
                    <p className="text-xs text-[#15803D] font-semibold py-8 text-center">{tr('All enrolled students have paid for this month!')}</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs min-w-[600px]">
                        <thead>
                          <tr className="border-b border-slate-200 text-[#64748B]">
                            <th className="py-2.5 pr-3">{tr('Student')}</th>
                            <th className="py-2.5 pr-3">{tr('Phone')}</th>
                            <th className="py-2.5 pr-3">{tr('Class')}</th>
                            <th className="py-2.5 text-right">{tr('Monthly Fee')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {unpaidCurrentMonthRows.map((u) => (
                            <tr key={`${u.studentId}-${u.classId}`} className="hover:bg-slate-50">
                              <td className="py-2.5 pr-3 font-semibold text-[#10233F]">{u.studentName} · <span className="font-mono-num text-[#64748B] font-normal">{u.studentId}</span></td>
                              <td className="py-2.5 pr-3 font-mono-num text-[#475569]">{u.phone}</td>
                              <td className="py-2.5 pr-3 text-[#475569]">{u.classTitle}</td>
                              <td className="py-2.5 text-right font-mono-num font-bold text-[#DC2626]">{formatLkr(u.fee)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {teacherSection === 'classes' && (
                myClasses.length === 0 ? (
                  <EmptyState title="No assigned classes" description="Ask your Institution Owner to assign classes to your teacher login." />
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {myClasses.map((c) => {
                      const count = myStudents.filter((s) => s.enrolledClassIds.includes(c.id)).length;
                      return (
                        <div key={c.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
                          <h2 className="text-base font-bold text-[#10233F]">{c.title}</h2>
                          <p className="text-xs text-[#64748B]">{tr(c.dayOfWeek)} · {c.startTime}–{c.endTime} · {tr(c.mode)}</p>
                          <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                            <span className="font-mono-num font-semibold text-[#10233F]">{count}/{c.capacity} students</span>
                            <span className="font-mono-num font-bold text-[#15803D]">{formatLkr(c.monthlyFee)} / mo</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              )}

              {teacherSection === 'students' && (
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div className="relative max-w-sm">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={studentSearch}
                      onChange={(e) => setStudentSearch(e.target.value)}
                      placeholder={tr('Search student by name, ID or phone...')}
                      className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  {filteredMyStudents.length === 0 ? (
                    <p className="text-xs text-[#64748B] py-6 text-center">{tr('No students found.')}</p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {filteredMyStudents.map((s) => (
                        <div key={s.id} className="py-3 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <Avatar src={s.photoUrl} name={s.name} size="sm" />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-[#10233F] truncate">{s.name}</p>
                              <p className="text-[11px] font-mono-num text-[#64748B] truncate">{s.id} · {s.school} · {s.parentPhone}</p>
                            </div>
                          </div>
                          <StatusLabel status={s.status} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {teacherSection === 'settings' && (
                <div className="max-w-3xl space-y-5">
                  <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                    <div>
                      <h2 className="text-base font-bold text-[#10233F]">{tr('Account Appearance & Language')}</h2>
                      <p className="text-xs text-[#64748B] mt-0.5">
                        {tr('Saved automatically for your Teacher account.')}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-[#10233F] mb-2">{tr('Language')}</p>
                      <LanguageToggle />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-[#10233F] mb-2">{tr('Color Theme')}</p>
                      <ThemePaletteGrid savedLabel="Theme saved to your Teacher account." />
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
          </>
          )}
      </main>

      <BottomNavBar
        tr={tr}
        accountTitle={displayName}
        accountSubtitle={`${instituteName} · ${tr('Teacher Portal')}`}
        leftItems={[
          {
            id: 'overview',
            label: 'Analytics',
            icon: TrendingUp,
            active: teacherSection === 'overview',
            onClick: () => setTeacherSection('overview'),
          },
          {
            id: 'attendance',
            label: 'Attendance',
            icon: ClipboardCheck,
            active: teacherSection === 'attendance',
            onClick: () => setTeacherSection('attendance'),
          },
        ]}
        centerAction={{
          id: 'classes',
          label: 'Classes',
          icon: BookOpen,
          active: teacherSection === 'classes',
          onClick: () => setTeacherSection('classes'),
        }}
        rightItem={{
          id: 'students',
          label: 'Students',
          icon: GraduationCap,
          active: teacherSection === 'students',
          onClick: () => setTeacherSection('students'),
        }}
        groups={[
          {
            title: 'Teacher Workspace',
            items: TEACHER_NAV.map((item) => ({
              id: item.id,
              label: item.label,
              icon: item.icon,
              active: teacherSection === item.id,
              onClick: () => setTeacherSection(item.id),
            })),
          },
        ]}
        footerActions={[
          {
            id: 'signout',
            label: isRealStaffLogin ? 'Sign Out' : 'Back to Website',
            icon: LogOut,
            danger: isRealStaffLogin,
            onClick: () => {
              if (isRealStaffLogin) void logoutStaff();
              else logout();
            },
          },
        ]}
      />
    </div>
  );
};
