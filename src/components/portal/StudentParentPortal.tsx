import React, { useState } from 'react';
import {
  Bell,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  CreditCard,
  FileText,
  Home,
  LogOut,
  Settings,
  Wallet,
} from 'lucide-react';
import { useApp } from '../../data/dataService';
import {
  calculateAttendancePercentage,
  calculateGrade,
  calculateInvoiceBalance,
  formatLkr,
} from '../../utils/logic';
import type { PortalSection } from '../../types';
import { Avatar, BrandLogo, EmptyState, StatusLabel } from '../ui/SharedUI';
import { BottomNavBar } from '../ui/BottomNavBar';
import { StudentIdCard } from '../ui/StudentIdCard';
import { SriLankaClock } from '../ui/SriLankaClock';
import { LanguageToggle, ThemePaletteGrid } from '../ui/ThemeLangControls';

export const StudentParentPortal: React.FC = () => {
  const { db, portalSection, setPortalSection, setDashboardSection, loginAsRole, logout, tr } = useApp();
  const children = db.students.slice(0, 4);
  const [activeChildIdx, setActiveChildIdx] = useState(0);
  const child = children[activeChildIdx] ?? children[0];

  const nav: Array<{ id: PortalSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'Overview', icon: Home },
    { id: 'digital-id', label: 'Digital ID', icon: CreditCard },
    { id: 'timetable', label: 'Schedule', icon: CalendarClock },
    { id: 'attendance', label: 'Attendance', icon: ClipboardCheck },
    { id: 'payments', label: 'Payments', icon: Wallet },
    { id: 'results', label: 'Results', icon: FileText },
    { id: 'materials', label: 'Materials', icon: BookOpen },
    { id: 'notifications', label: 'Alerts', icon: Bell },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  if (!child) {
    return (
      <div className="min-h-screen flex flex-col theme-canvas">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo size="sm" />
            <span className="hidden sm:inline text-xs text-[#64748B] truncate">{tr('Parent & Student Portal')}</span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <SriLankaClock />
            <LanguageToggle compact />
            <button type="button" onClick={logout} aria-label={tr('Sign out')} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100">
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="max-w-3xl w-full mx-auto px-4 sm:px-6 py-12 flex-1">
          <EmptyState
            title="No student accounts registered yet"
            description="Register a student in the Centre Owner Workspace to view their digital ID, attendance, payments, results, and alerts here."
            actionLabel="Go to Owner Workspace → Students"
            onAction={() => {
              setDashboardSection('students');
              loginAsRole('owner');
            }}
          />
        </main>
      </div>
    );
  }

  const myClasses = db.classes.filter((c) => child.enrolledClassIds.includes(c.id));
  const myAttendance = db.attendance.filter((a) => a.studentId === child.id);
  const myAttPct = calculateAttendancePercentage(myAttendance);
  const myInvoices = db.invoices.filter((i) => i.studentId === child.id);
  const myDue = myInvoices.reduce((s, i) => s + calculateInvoiceBalance(i), 0);
  const myPayments = db.payments.filter((p) => p.studentId === child.id);
  const myResults = db.results.filter((r) => r.studentId === child.id);
  const myMaterials = db.materials.filter((m) => child.enrolledClassIds.includes(m.classId));
  const myNotifications = db.deliveryLogs.filter((l) => l.studentName === child.name);

  return (
    <div className="min-h-screen flex flex-col theme-canvas">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-3 sm:px-6 lg:px-8 h-[52px] sm:h-16 flex items-center justify-between gap-2 sm:gap-3 no-print">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <BrandLogo size="sm" />
          <span className="hidden sm:block h-5 w-px bg-slate-200 shrink-0" />
          <span className="hidden sm:inline text-xs font-medium text-[#64748B] truncate">{tr('Parent & Student Portal')}</span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <SriLankaClock className="hidden md:inline-flex" />
          <button
            type="button"
            onClick={logout}
            aria-label={tr('Sign Out')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] sm:min-h-[36px] text-xs font-semibold border border-slate-200 rounded-xl text-[#475569] hover:bg-slate-50"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{tr('Sign Out')}</span>
          </button>
        </div>
      </header>

      <main className="max-w-5xl w-full mx-auto px-3 sm:px-6 lg:px-8 pt-3 sm:pt-6 pb-bottom-nav flex-1 space-y-3.5 sm:space-y-5">
        {/* Student selector */}
        <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4 shadow-xs">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <Avatar src={child.photoUrl} name={child.name} size="md" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-[var(--theme-primary)] truncate">{child.name}</p>
              <p className="text-[11px] sm:text-xs font-mono-num text-[#64748B] truncate">{child.id} · {tr(child.grade)} · {child.school}</p>
            </div>
          </div>

          {children.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto thin-scroll pb-0.5">
              {children.map((c, idx) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveChildIdx(idx)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    idx === activeChildIdx
                      ? 'theme-accent-btn'
                      : 'bg-slate-100 text-[#475569] hover:text-[var(--theme-primary)]'
                  }`}
                >
                  {c.name.split(' ')[0]}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Navigation moved to floating BottomNavBar below */}

        {/* Portal Views */}
        {portalSection === 'overview' && (
          <div className="space-y-3.5 sm:space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 shadow-xs"><p className="text-[11px] sm:text-xs text-[#64748B] truncate">{tr('Enrolled Classes')}</p><p className="text-lg sm:text-xl font-bold font-mono-num text-[var(--theme-primary)] mt-1">{myClasses.length}</p></div>
              <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 shadow-xs"><p className="text-[11px] sm:text-xs text-[#64748B] truncate">{tr('Attendance Rate')}</p><p className="text-lg sm:text-xl font-bold font-mono-num text-[#15803D] mt-1">{myAttPct}%</p></div>
              <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 shadow-xs"><p className="text-[11px] sm:text-xs text-[#64748B] truncate">{tr('Outstanding Fees')}</p><p className={`text-lg sm:text-xl font-bold font-mono-num mt-1 truncate ${myDue > 0 ? 'text-[#B45309]' : 'text-[#15803D]'}`}>{formatLkr(myDue)}</p></div>
              <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 shadow-xs"><p className="text-[11px] sm:text-xs text-[#64748B] truncate">{tr('Published Results')}</p><p className="text-lg sm:text-xl font-bold font-mono-num text-[var(--theme-primary)] mt-1">{myResults.length}</p></div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-5">
              <h2 className="text-sm font-bold text-[var(--theme-primary)] mb-2.5 sm:mb-3">{tr('Upcoming Batches')}</h2>
              {myClasses.length === 0 ? (
                <p className="text-xs text-[#64748B] py-4">{tr('Not enrolled in any classes yet.')}</p>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {myClasses.map((c) => (
                    <div key={c.id} className="py-2.5 flex justify-between">
                      <span className="font-semibold text-[#172033]">{c.title}</span>
                      <span className="font-mono-num text-[#64748B]">{tr(c.dayOfWeek)} · {c.startTime}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {portalSection === 'digital-id' && (
          <div className="flex flex-col items-center py-6">
            <StudentIdCard
              student={child}
              instituteName={db.settings.name}
              institutionCode={db.settings.institutionCode}
              classTitle={myClasses[0]?.title ?? tr(child.grade)}
              themeId="navy"
              layout="horizontal"
              tr={tr}
            />
          </div>
        )}

        {portalSection === 'timetable' && (
          myClasses.length === 0 ? (
            <EmptyState title="No scheduled classes" description="Enrolled class times will appear here once assigned." />
          ) : (
            <div className="space-y-3">
              {myClasses.map((c) => (
                <div key={c.id} className="bg-white border border-slate-200 rounded-xl p-4 flex justify-between items-center text-sm">
                  <div>
                    <p className="font-bold text-[#172033]">{c.title}</p>
                    <p className="text-xs text-[#64748B]">{tr(c.mode)} · {db.halls.find((h) => h.id === c.hallId)?.name ?? tr('Online')}</p>
                  </div>
                  <span className="font-mono-num text-xs font-semibold text-[var(--theme-accent)]">{tr(c.dayOfWeek)} · {c.startTime}–{c.endTime}</span>
                </div>
              ))}
            </div>
          )
        )}

        {portalSection === 'attendance' && (
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-bold text-[var(--theme-primary)] mb-3">{tr(`Attendance History (${myAttPct}%)`)}</h2>
            <div className="divide-y divide-slate-100 text-xs">
              {myAttendance.length === 0 ? <p className="text-[#64748B] py-4">{tr('No attendance records logged yet.')}</p> : myAttendance.map((a) => (
                <div key={a.id} className="py-2.5 flex justify-between">
                  <span>{db.classes.find((c) => c.id === a.classId)?.title ?? a.classId}</span>
                  <span className="font-mono-num">{a.date} {a.time} · <StatusLabel status={a.status} /></span>
                </div>
              ))}
            </div>
          </div>
        )}

        {portalSection === 'payments' && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h2 className="text-sm font-bold text-[var(--theme-primary)] mb-3">{tr(`Invoices & Balance (${formatLkr(myDue)} due)`)}</h2>
              <div className="divide-y divide-slate-100 text-xs">
                {myInvoices.length === 0 ? <p className="text-[#64748B] py-4">{tr('No invoices issued yet.')}</p> : myInvoices.map((inv) => (
                  <div key={inv.id} className="py-2.5 flex justify-between gap-2">
                    <span>{inv.title}</span>
                    <span className="font-mono-num">{formatLkr(calculateInvoiceBalance(inv))} · <StatusLabel status={inv.status} /></span>
                  </div>
                ))}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h2 className="text-sm font-bold text-[var(--theme-primary)] mb-3">{tr('Receipts')}</h2>
              <div className="divide-y divide-slate-100 text-xs">
                {myPayments.length === 0 ? <p className="text-[#64748B] py-4">{tr('No receipts available.')}</p> : myPayments.map((p) => (
                  <div key={p.id} className="py-2.5 flex justify-between">
                    <span className="font-mono-num font-semibold">{p.receiptNo} · {tr(p.category)}</span>
                    <span className="font-mono-num">{p.date} · {formatLkr(p.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {portalSection === 'results' && (
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-bold text-[var(--theme-primary)] mb-3">{tr('Examination Results')}</h2>
            <div className="divide-y divide-slate-100 text-xs">
              {myResults.length === 0 ? <p className="text-[#64748B] py-4">{tr('No examination marks published yet.')}</p> : myResults.map((r) => {
                const pct = Math.round((r.marks / Math.max(1, r.maxMarks)) * 100);
                const g = calculateGrade(pct);
                return (
                  <div key={r.id} className="py-3 flex justify-between">
                    <div>
                      <p className="font-bold text-[#172033]">{db.exams.find((e) => e.id === r.examId)?.title ?? r.examId}</p>
                      {r.remarks && <p className="text-[#64748B]">{r.remarks}</p>}
                    </div>
                    <span className="font-mono-num font-bold text-[#15803D]">{r.marks}/{r.maxMarks} ({g.grade})</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {portalSection === 'materials' && (
          myMaterials.length === 0 ? (
            <EmptyState title="No learning materials yet" description="Notes and videos published for enrolled classes will appear here." />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {myMaterials.map((m) => (
                <div key={m.id} className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-semibold text-[var(--theme-accent)]">{m.type} · {m.sizeOrDuration}</p>
                  <p className="text-sm font-bold text-[#172033] mt-1">{m.title}</p>
                  {m.description && <p className="text-xs text-[#64748B] mt-1">{m.description}</p>}
                </div>
              ))}
            </div>
          )
        )}

        {portalSection === 'notifications' && (
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-bold text-[var(--theme-primary)] mb-3">{tr('Parent & Student Notifications')}</h2>
            <div className="divide-y divide-slate-100 text-xs">
              {myNotifications.length === 0 ? <p className="text-[#64748B] py-4">{tr('No notifications recorded.')}</p> : myNotifications.map((l) => (
                <div key={l.id} className="py-2.5">
                  <p className="font-semibold text-[#172033]">{l.channel} · {l.category} <span className="font-mono-num font-normal text-[#64748B]">{l.timestamp}</span></p>
                  <p className="text-[#475569] mt-0.5">{l.message}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {portalSection === 'settings' && (
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 max-w-3xl">
            <div>
              <h2 className="text-base font-bold text-[#10233F]">{tr('Appearance & Language')}</h2>
              <p className="text-xs text-[#64748B] mt-0.5">{tr('Your chosen color theme and language save automatically.')}</p>
            </div>
            <div>
              <p className="text-xs font-bold text-[#10233F] mb-2">{tr('Language')}</p>
              <LanguageToggle />
            </div>
            <div>
              <p className="text-xs font-bold text-[#10233F] mb-2">{tr('Color Theme')}</p>
              <ThemePaletteGrid savedLabel="Theme saved to your account." />
            </div>
          </div>
        )}
      </main>

      <BottomNavBar
        tr={tr}
        accountTitle={child.name}
        accountSubtitle={`${child.id} · ${tr(child.grade)}`}
        leftItems={[
          {
            id: 'overview',
            label: 'Home',
            icon: Home,
            active: portalSection === 'overview',
            onClick: () => setPortalSection('overview'),
          },
          {
            id: 'attendance',
            label: 'Attendance',
            icon: ClipboardCheck,
            active: portalSection === 'attendance',
            onClick: () => setPortalSection('attendance'),
          },
        ]}
        centerAction={{
          id: 'digital-id',
          label: 'My ID Card',
          icon: CreditCard,
          active: portalSection === 'digital-id',
          onClick: () => setPortalSection('digital-id'),
        }}
        rightItem={{
          id: 'payments',
          label: 'Fees',
          icon: Wallet,
          active: portalSection === 'payments',
          onClick: () => setPortalSection('payments'),
        }}
        groups={[
          {
            title: 'Student Portal',
            items: nav.map((item) => ({
              id: item.id,
              label: item.label,
              icon: item.icon,
              active: portalSection === item.id,
              onClick: () => setPortalSection(item.id),
            })),
          },
        ]}
        footerActions={[
          {
            id: 'signout',
            label: 'Sign Out',
            icon: LogOut,
            danger: true,
            onClick: logout,
          },
        ]}
      />
    </div>
  );
};

