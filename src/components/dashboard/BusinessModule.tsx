import React, { useMemo, useState } from 'react';
import { Download, Globe } from 'lucide-react';
import { useApp } from '../../data/dataService';
import { calculateAttendancePercentage, calculateInvoiceBalance, downloadCsv, formatLkr } from '../../utils/logic';
import { EmptyState, StatusLabel, SvgBarChart, SvgLineChart } from '../ui/SharedUI';

export const BusinessModule: React.FC<{ view: 'website-builder' | 'enquiries' | 'analytics' }> = ({ view }) => {
  const { db, updateDb, pushToast, tr } = useApp();
  const [siteDraft, setSiteDraft] = useState(db.publicSite);

  const saveSite = (e: React.FormEvent) => {
    e.preventDefault();
    updateDb((prev) => ({ ...prev, publicSite: siteDraft }));
    pushToast('Public academy website preview updated.', 'success');
  };

  const branchData = useMemo(() => {
    return db.branches.map((b) => {
      const revenue = db.payments
        .filter((p) => {
          if (p.status !== 'completed') return false;
          if (p.branchId) return p.branchId === b.id;
          const st = db.students.find((s) => s.id === p.studentId);
          return st?.branchId === b.id;
        })
        .reduce((sum, p) => sum + p.amount, 0);
      return {
        label: b.city.split(' ')[0] || b.name.slice(0, 8),
        value: revenue,
      };
    });
  }, [db.branches, db.payments, db.students]);

  const enrollmentSeries = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of db.students) {
      const monthKey = s.registrationDate.slice(0, 7) || 'Current';
      counts.set(monthKey, (counts.get(monthKey) ?? 0) + 1);
    }
    let running = 0;
    return Array.from(counts.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, count]) => {
        running += count;
        return {
          label: month.length === 7 ? `${month.slice(2, 4)}/${month.slice(5, 7)}` : month,
          value: running,
        };
      });
  }, [db.students]);

  if (view === 'website-builder') {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-[#10233F]">{tr('Public Institute Website Builder')}</h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            {tr('Preview URL')}: <span className="font-mono-num text-[var(--theme-primary)]">myclass.lk/academy/{siteDraft.slug || 'your-centre'}</span>
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={saveSite} className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3.5">
            <label className="block"><span className="text-xs font-semibold text-[#10233F]">{tr('Institute Name')}</span><input value={siteDraft.instituteName} onChange={(e) => setSiteDraft({ ...siteDraft, instituteName: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" /></label>
            <label className="block"><span className="text-xs font-semibold text-[#10233F]">{tr('Public URL Slug')}</span><input value={siteDraft.slug} onChange={(e) => setSiteDraft({ ...siteDraft, slug: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num" /></label>
            <label className="block"><span className="text-xs font-semibold text-[#10233F]">{tr('Tagline')}</span><input value={siteDraft.tagline} onChange={(e) => setSiteDraft({ ...siteDraft, tagline: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" /></label>
            <label className="block"><span className="text-xs font-semibold text-[#10233F]">{tr('Public Announcement')}</span><input value={siteDraft.announcement} onChange={(e) => setSiteDraft({ ...siteDraft, announcement: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" /></label>
            <label className="block"><span className="text-xs font-semibold text-[#10233F]">{tr('WhatsApp Enquiry Number')}</span><input value={siteDraft.whatsapp} onChange={(e) => setSiteDraft({ ...siteDraft, whatsapp: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num" /></label>
            <div className="space-y-1.5 pt-1 text-xs text-[#475569]">
              <label className="flex items-center gap-2"><input type="checkbox" checked={siteDraft.showTimetable} onChange={(e) => setSiteDraft({ ...siteDraft, showTimetable: e.target.checked })} /> {tr('Show Weekly Timetable')}</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={siteDraft.showTeachers} onChange={(e) => setSiteDraft({ ...siteDraft, showTeachers: e.target.checked })} /> {tr('Show Lecturer Profiles')}</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={siteDraft.showEnquiryForm} onChange={(e) => setSiteDraft({ ...siteDraft, showEnquiryForm: e.target.checked })} /> {tr('Enable Admission Enquiries')}</label>
            </div>
            <button type="submit" className="w-full py-2.5 text-sm font-semibold text-white theme-accent-btn rounded-lg">{tr('Save Preview')}</button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
            <div className="bg-slate-100 border-b border-slate-200 px-4 py-2 flex items-center gap-2 text-xs text-[#64748B]">
              <Globe className="w-3.5 h-3.5" />
              <span className="font-mono-num truncate">https://myclass.lk/academy/{siteDraft.slug || 'your-centre'}</span>
            </div>
            <div className="p-6 text-white" style={{ backgroundColor: siteDraft.primaryColor }}>
              <h2 className="text-2xl font-bold">{siteDraft.instituteName || db.settings.name}</h2>
              {siteDraft.tagline && <p className="text-sm text-slate-200 mt-1">{siteDraft.tagline}</p>}
              {siteDraft.announcement && (
                <p className="mt-4 text-xs bg-white/10 rounded-lg px-3 py-2">{siteDraft.announcement}</p>
              )}
            </div>
            <div className="p-6 space-y-5">
              {siteDraft.showTeachers && (
                <div>
                  <h3 className="text-xs font-bold text-[#10233F] mb-2">{tr('Featured Lecturers')}</h3>
                  {db.teachers.length === 0 ? (
                    <p className="text-xs text-[#64748B]">{tr('No teachers published yet.')}</p>
                  ) : (
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      {db.teachers.slice(0, 2).map((t) => (
                        <div key={t.id} className="border border-slate-200 rounded-lg p-3">
                          <p className="font-semibold text-[#10233F]">{t.name}</p>
                          <p className="text-[#64748B]">{t.subjects.join(', ')}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {siteDraft.showTimetable && (
                <div>
                  <h3 className="text-xs font-bold text-[#10233F] mb-2">{tr('Available Classes')}</h3>
                  {db.classes.length === 0 ? (
                    <p className="text-xs text-[#64748B]">{tr('No classes scheduled yet.')}</p>
                  ) : (
                    <div className="space-y-1.5 text-xs">
                      {db.classes.slice(0, 3).map((c) => (
                        <div key={c.id} className="flex justify-between py-1.5 border-b border-slate-100">
                          <span className="font-medium text-[#10233F]">{c.title}</span>
                          <span className="font-mono-num text-[#64748B]">{tr(c.dayOfWeek.slice(0, 3))} {c.startTime}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {siteDraft.showEnquiryForm && siteDraft.whatsapp && (
                <p className="text-xs text-[var(--theme-primary)] font-semibold">{tr('Online Admission Form Enabled')} · WhatsApp: +{siteDraft.whatsapp}</p>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (view === 'enquiries') {
    return (
      <div className="space-y-5">
        <h1 className="text-2xl font-bold text-[#10233F]">{tr('Admission Enquiries')}</h1>
        {db.enquiries.length === 0 ? (
          <EmptyState
            title="No enquiries received yet"
            description="Submissions from the Contact and Walkthrough forms appear here automatically."
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
            <table className="w-full text-left text-sm min-w-[680px]">
              <thead><tr className="border-b border-slate-200 text-xs text-[#64748B]"><th className="py-2.5">{tr('Student / Parent')}</th><th className="py-2.5">{tr('Class')}</th><th className="py-2.5">{tr('Source')}</th><th className="py-2.5">{tr('Phone')}</th><th className="py-2.5 text-right">{tr('Status (Click to advance)')}</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {db.enquiries.map((enq) => (
                  <tr key={enq.id}>
                    <td className="py-3 text-xs"><p className="font-bold text-[#10233F]">{enq.studentName}</p><p className="text-[#64748B]">{tr('Parent')}: {enq.parentName}</p></td>
                    <td className="py-3 text-xs">{enq.interestedClass} ({enq.grade})</td>
                    <td className="py-3 text-xs text-[#64748B]">{enq.source}</td>
                    <td className="py-3 font-mono-num text-xs">{enq.phone}</td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          const order: Array<typeof enq.status> = ['new', 'contacted', 'admitted', 'closed'];
                          const next = order[(order.indexOf(enq.status) + 1) % order.length];
                          updateDb((prev) => ({
                            ...prev,
                            enquiries: prev.enquiries.map((x) => (x.id === enq.id ? { ...x, status: next } : x)),
                          }));
                          pushToast(`Enquiry moved to ${next}.`, 'info');
                        }}
                      >
                        <StatusLabel status={enq.status} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  const totalPayments = db.payments
    .filter((p) => p.status === 'completed')
    .reduce((s, p) => s + p.amount, 0);
  const totalExpenses = db.expenses.reduce((s, e) => s + e.amount, 0);
  const netRevenue = totalPayments - totalExpenses;

  const exportAnalytics = () => {
    downloadCsv(
      'myclass-branch-analytics.csv',
      ['Branch', 'City', 'Collected Revenue LKR', 'Students'],
      db.branches.map((b, i) => [b.name, b.city, branchData[i]?.value ?? 0, db.students.filter((s) => s.branchId === b.id).length])
    );
    pushToast('Exported analytics summary CSV.', 'success');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-end gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#10233F]">{tr('Financial & Academic Analytics')}</h1>
          <p className="text-sm text-[#64748B] mt-0.5">{tr('All figures are calculated directly from your workspace records.')}</p>
        </div>
        <button type="button" onClick={exportAnalytics} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg">
          <Download className="w-3.5 h-3.5" /> {tr('Export CSV')}
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Net Revenue', value: formatLkr(netRevenue) },
          { label: 'Outstanding Fees', value: formatLkr(db.invoices.reduce((s, i) => s + calculateInvoiceBalance(i), 0)) },
          { label: 'Total Expenses', value: formatLkr(totalExpenses) },
          { label: 'Overall Attendance', value: `${calculateAttendancePercentage(db.attendance)}%` },
        ].map((k) => (
          <div key={k.label} className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-[#64748B]">{tr(k.label)}</p>
            <p className="text-xl font-bold font-mono-num text-[#10233F] mt-1">{k.value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-bold text-[#10233F] mb-3">{tr('Branch Revenue Comparison (LKR)')}</h2>
          {branchData.length === 0 ? (
            <div className="h-[200px] flex items-center justify-center border border-dashed border-slate-200 rounded-lg text-xs text-[#64748B]">
              {tr('Add branches and record payments to compare revenue.')}
            </div>
          ) : (
            <SvgBarChart data={branchData} height={200} formatValue={(v) => `Rs. ${Math.round(v / 1000)}k`} />
          )}
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-bold text-[#10233F] mb-3">{tr('Student Enrollment Growth')}</h2>
          {enrollmentSeries.length === 0 ? (
            <div className="h-[200px] flex items-center justify-center border border-dashed border-slate-200 rounded-lg text-xs text-[#64748B]">
              {tr('Register students to track cumulative enrollment growth.')}
            </div>
          ) : (
            <SvgLineChart data={enrollmentSeries} height={200} stroke="var(--theme-primary)" domainMin={0} />
          )}
        </div>
      </div>
    </div>
  );
};
