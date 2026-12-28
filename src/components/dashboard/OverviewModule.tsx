import React, { useMemo } from 'react';
import { ArrowRight, QrCode, Receipt, UserPlus, CalendarClock } from 'lucide-react';
import { useApp } from '../../data/dataService';
import { calculateAttendancePercentage, calculateInvoiceBalance, formatLkr } from '../../utils/logic';
import { StatusLabel, SvgBarChart, SvgLineChart } from '../ui/SharedUI';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const OverviewModule: React.FC = () => {
  const { db, setDashboardSection, openStudentProfile, tr } = useApp();

  const totalStudents = db.students.length;
  const activeClasses = db.classes.filter((c) => c.status === 'active').length;
  const activeTeachers = db.teachers.length;
  const attendancePct = calculateAttendancePercentage(db.attendance);
  const monthlyCollected = db.payments
    .filter((p) => p.status === 'completed')
    .reduce((sum, p) => sum + p.amount, 0);
  const outstandingTotal = db.invoices.reduce(
    (sum, inv) => sum + calculateInvoiceBalance(inv),
    0
  );

  const revenueSeries = useMemo(() => {
    const grouped = new Map<string, number>();
    for (const p of db.payments) {
      if (p.status !== 'completed') continue;
      const key = p.date.slice(0, 7);
      grouped.set(key, (grouped.get(key) ?? 0) + p.amount);
    }
    return Array.from(grouped.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-6)
      .map(([month, value]) => ({
        label: month.slice(5) ? `${month.slice(2, 4)}/${month.slice(5, 7)}` : month,
        value,
      }));
  }, [db.payments]);

  const attendanceSeries = useMemo(() => {
    const buckets = new Map<string, { attended: number; total: number }>();
    for (const a of db.attendance) {
      const d = new Date(`${a.date}T00:00:00`);
      if (Number.isNaN(d.getTime())) continue;
      const day = WEEKDAYS[(d.getDay() + 6) % 7];
      const curr = buckets.get(day) ?? { attended: 0, total: 0 };
      curr.total += 1;
      if (a.status === 'present' || a.status === 'late') curr.attended += 1;
      buckets.set(day, curr);
    }
    return WEEKDAYS.filter((day) => buckets.has(day)).map((day) => {
      const b = buckets.get(day)!;
      return { label: tr(day), value: Math.round((b.attended / b.total) * 100) };
    });
  }, [db.attendance, tr]);

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight" style={{ color: 'var(--theme-primary)' }}>
            {tr('Dashboard Overview')}
          </h1>
          <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">
            {db.settings.name} · {tr('Academic Year')} {db.settings.academicYear}
          </p>
        </div>
        <div className="grid grid-cols-3 sm:flex sm:flex-wrap gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setDashboardSection('scanner')}
            className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3.5 py-2 text-[11px] sm:text-xs font-semibold text-white rounded-lg hover:opacity-90 transition-opacity whitespace-nowrap min-w-0"
            style={{ backgroundColor: 'var(--theme-primary)' }}
          >
            <QrCode className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{tr('Live Scanner')}</span>
          </button>
          <button
            type="button"
            onClick={() => setDashboardSection('pos')}
            className="theme-accent-btn inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3.5 py-2 text-[11px] sm:text-xs font-semibold rounded-lg whitespace-nowrap min-w-0"
          >
            <Receipt className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{tr('POS Counter')}</span>
          </button>
          <button
            type="button"
            onClick={() => setDashboardSection('students')}
            className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3.5 py-2 text-[11px] sm:text-xs font-semibold bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap min-w-0"
            style={{ color: 'var(--theme-primary)' }}
          >
            <UserPlus className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{tr('Students')}</span>
          </button>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-2.5 sm:gap-4">
        {[
          { label: tr('Total Students'), value: String(totalStudents), note: `${db.students.filter((s) => s.status === 'active').length} ${tr('active')}` },
          { label: tr('Active Classes'), value: String(activeClasses), note: `${db.halls.length > 0 ? `${db.halls.length} ${tr('halls')}` : tr('Ready to enroll')}` },
          { label: tr('Teachers'), value: String(activeTeachers), note: db.teachers.length > 0 ? tr('Registered') : tr('None added') },
          { label: tr('Attendance Rate'), value: `${attendancePct}%`, note: `${db.attendance.length} ${tr('logs recorded')}` },
          { label: tr('Recorded Payments'), value: formatLkr(monthlyCollected), note: `${db.payments.filter((p) => p.status === 'completed').length} ${tr('completed')}` },
          { label: tr('Outstanding Fees'), value: formatLkr(outstandingTotal), note: `${db.invoices.filter((i) => calculateInvoiceBalance(i) > 0).length} ${tr('pending invoices')}` },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 min-w-0 shadow-xs">
            <p className="text-[11px] sm:text-xs text-[#64748B] truncate">{kpi.label}</p>
            <p className="text-base sm:text-lg xl:text-xl font-bold font-mono-num mt-1 whitespace-nowrap truncate" style={{ color: 'var(--theme-primary)' }}>
              {kpi.value}
            </p>
            <p className="text-[10px] sm:text-[11px] text-[#64748B] mt-1 truncate">{kpi.note}</p>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-3.5 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
            <div className="min-w-0">
              <h2 className="text-sm font-bold truncate" style={{ color: 'var(--theme-primary)' }}>{tr('Monthly Fee Collection Trend (LKR)')}</h2>
              <p className="text-[11px] sm:text-xs text-[#64748B] truncate">{tr('Calculated from completed payments in your workspace')}</p>
            </div>
            <button
              type="button"
              onClick={() => setDashboardSection('analytics')}
              className="text-xs font-semibold hover:opacity-80 whitespace-nowrap shrink-0"
              style={{ color: 'var(--theme-accent)' }}
            >
              {tr('Analytics')} →
            </button>
          </div>
          {revenueSeries.length === 0 ? (
            <div className="h-[160px] sm:h-[190px] flex flex-col items-center justify-center text-center border border-dashed border-slate-200 rounded-lg px-4">
              <p className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('No payment history yet')}</p>
              <p className="text-[11px] text-[#64748B] mt-1">{tr('Record payments in the POS Counter to populate monthly revenue trends.')}</p>
            </div>
          ) : (
            <SvgBarChart
              height={190}
              data={revenueSeries}
              formatValue={(v) => `Rs. ${Math.round(v / 1000)}k`}
            />
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-3.5 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
            <div className="min-w-0">
              <h2 className="text-sm font-bold truncate" style={{ color: 'var(--theme-primary)' }}>{tr('Attendance Rate by Day')}</h2>
              <p className="text-[11px] sm:text-xs text-[#64748B] truncate">{tr('Derived from recorded attendance logs')}</p>
            </div>
            <span className="text-xs font-semibold text-[#15803D] whitespace-nowrap shrink-0">
              {db.attendance.length > 0 ? `${tr('Avg')} ${attendancePct}%` : tr('No logs')}
            </span>
          </div>
          {attendanceSeries.length === 0 ? (
            <div className="h-[160px] sm:h-[190px] flex flex-col items-center justify-center text-center border border-dashed border-slate-200 rounded-lg px-4">
              <p className="text-xs font-semibold" style={{ color: 'var(--theme-primary)' }}>{tr('No attendance data yet')}</p>
              <p className="text-[11px] text-[#64748B] mt-1">{tr('Check in students via Live Scanner to view weekday attendance trends.')}</p>
            </div>
          ) : (
            <SvgLineChart data={attendanceSeries} height={190} stroke="var(--theme-primary)" domainMin={0} suffix="%" />
          )}
        </div>
      </div>

      {/* Tables row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-3.5 sm:p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold" style={{ color: 'var(--theme-primary)' }}>{tr('Recent Payments')}</h2>
            <button
              type="button"
              onClick={() => setDashboardSection('payments')}
              className="text-xs font-semibold hover:opacity-80 inline-flex items-center gap-1"
              style={{ color: 'var(--theme-accent)' }}
            >
              {tr('View All')} <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {db.payments.length === 0 ? (
            <p className="text-xs text-[#64748B] py-8 text-center">{tr('No payments recorded yet.')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-[#64748B]">
                    <th className="py-2.5 pr-3 font-semibold">{tr('Receipt')}</th>
                    <th className="py-2.5 pr-3 font-semibold">{tr('Student')}</th>
                    <th className="py-2.5 pr-3 font-semibold">{tr('Method')}</th>
                    <th className="py-2.5 pr-3 font-semibold text-right">{tr('Amount')}</th>
                    <th className="py-2.5 font-semibold text-right">{tr('Status')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {db.payments.slice(0, 5).map((p) => {
                    const student = db.students.find((s) => s.id === p.studentId);
                    return (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="py-2.5 pr-3 font-mono-num text-xs" style={{ color: 'var(--theme-primary)' }}>{p.receiptNo}</td>
                        <td className="py-2.5 pr-3">
                          <button
                            type="button"
                            onClick={() => openStudentProfile(p.studentId)}
                            className="text-xs font-medium hover:opacity-80"
                            style={{ color: 'var(--theme-primary)' }}
                          >
                            {student?.name ?? p.studentId}
                          </button>
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-[#64748B]">{tr(p.method)}</td>
                        <td className="py-2.5 pr-3 text-xs font-mono-num font-semibold text-right" style={{ color: 'var(--theme-primary)' }}>{formatLkr(p.amount)}</td>
                        <td className="py-2.5 text-right"><StatusLabel status={p.status} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-3.5 sm:p-5">
          <div className="flex items-center justify-between mb-3 sm:mb-4">
            <h2 className="text-sm font-bold" style={{ color: 'var(--theme-primary)' }}>{tr('Upcoming Classes')}</h2>
            <button
              type="button"
              onClick={() => setDashboardSection('timetable')}
              className="text-xs font-semibold hover:opacity-80"
              style={{ color: 'var(--theme-accent)' }}
            >
              {tr('Timetable')} →
            </button>
          </div>
          {db.classes.length === 0 ? (
            <p className="text-xs text-[#64748B] py-8 text-center">{tr('No classes scheduled yet.')}</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {db.classes.slice(0, 5).map((c) => {
                const teacher = db.teachers.find((t) => t.id === c.teacherId);
                return (
                  <li key={c.id} className="py-2.5 sm:py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate" style={{ color: 'var(--theme-primary)' }}>{c.title}</p>
                      <p className="text-[11px] text-[#64748B] mt-0.5 truncate">
                        {teacher?.name ?? tr('TBD')} · {tr(c.mode)} · {c.enrolledCount}/{c.capacity} {tr('seats')}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[11px] font-semibold inline-flex items-center gap-1" style={{ color: 'var(--theme-primary)' }}>
                        <CalendarClock className="w-3 h-3" style={{ color: 'var(--theme-accent)' }} />
                        {tr(c.dayOfWeek.slice(0, 3))}
                      </p>
                      <p className="text-[11px] font-mono-num text-[#64748B]">{c.startTime}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Recent activity */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-5">
        <h2 className="text-sm font-bold mb-2.5 sm:mb-3" style={{ color: 'var(--theme-primary)' }}>{tr('Recent Activity Log')}</h2>
        {db.auditLogs.length === 0 ? (
          <p className="text-xs text-[#64748B] py-4">{tr('No activity recorded yet.')}</p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {db.auditLogs.slice(0, 5).map((log) => (
              <div key={log.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[#172033]">
                  <strong>{tr(log.actor)}</strong> <span className="text-[#64748B]">({tr(log.role)})</span> — {tr(log.action)} · {log.target}
                </span>
                <span className="font-mono-num text-[#64748B]">{log.timestamp}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
