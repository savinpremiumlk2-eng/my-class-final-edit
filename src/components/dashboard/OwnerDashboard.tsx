import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Building2,
  ChevronDown,
  ClipboardCheck,
  CreditCard,
  FileText,
  Globe,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  MailCheck,
  QrCode,
  Receipt,
  RefreshCw,
  ScanLine,
  Settings,
  Users,
  Wallet,
} from 'lucide-react';
import { useApp } from '../../data/dataService';
import type { DashboardSection } from '../../types';
import { BottomNavBar } from '../ui/BottomNavBar';
import { BrandLogo } from '../ui/SharedUI';
import { SriLankaClock } from '../ui/SriLankaClock';
import { OverviewModule } from './OverviewModule';
import { StudentProfileModule, StudentsModule } from './StudentsModule';
import { CardsModule } from './CardsModule';
import { AttendanceRecordsModule, AttendanceScannerModule } from './AttendanceModule';
import { BranchesHallsModule, ClassesModule, TimetableModule } from './OperationsModule';
import { CashHandoversModule, StaffModule, TeachersModule } from './PeopleModule';
import { FinanceModule } from './FinanceModule';
import { QrPaymentModule } from './QrPaymentModule';
import { AcademicsModule } from './AcademicsModule';
import { LearningModule } from './LearningModule';
import { CommunicationModule } from './CommunicationModule';
import { BusinessModule } from './BusinessModule';
import { SettingsModule } from './SettingsModule';
import { CompanyBillingModule } from './CompanyBillingModule';
import { isSectionAllowedDuringRestriction } from '../../utils/billing';

// Focused Tuition Institute Navigation (Attendance, Payments/POS, and Student Management)
const FOCUSED_OWNER_NAV: Array<{
  title: string;
  items: Array<{ id: DashboardSection; label: string; icon: React.ComponentType<{ className?: string }> }>;
}> = [
  {
    title: 'Overview',
    items: [{ id: 'overview', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    title: 'Attendance System',
    items: [
      { id: 'scanner', label: 'Live Scanner', icon: QrCode },
      { id: 'attendance', label: 'Attendance Records', icon: ClipboardCheck },
    ],
  },
  {
    title: 'Payments & POS',
    items: [
      { id: 'qr-payment', label: 'QR Payment', icon: QrCode },
      { id: 'pos', label: 'POS Counter', icon: Receipt },
      { id: 'payments', label: 'Payments', icon: Wallet },
      { id: 'receipts', label: 'Receipts', icon: Receipt },
      { id: 'handovers', label: 'Cash Handovers', icon: BarChart3 },
      { id: 'fees', label: 'Fee Plans', icon: Wallet },
      { id: 'invoices', label: 'Invoices', icon: FileText },
    ],
  },
  {
    title: 'Institute Setup & People',
    items: [
      { id: 'teachers', label: 'Teachers', icon: Users },
      { id: 'classes', label: 'Classes', icon: BookOpen },
      { id: 'students', label: 'Students', icon: GraduationCap },
      { id: 'cards', label: 'Student Cards', icon: CreditCard },
      { id: 'halls', label: 'Halls & Rooms', icon: Building2 },
      { id: 'staff', label: 'Staff & Logins', icon: Users },
    ],
  },
  {
    title: 'Billing & Settings',
    items: [
      { id: 'company-billing', label: 'Company Payments', icon: Receipt },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

// Dedicated Scoped Navigation for Card Markers (Attendance Operators)
const CARD_MARKER_NAV: Array<{
  title: string;
  items: Array<{ id: DashboardSection; label: string; icon: React.ComponentType<{ className?: string }> }>;
}> = [
  {
    title: 'Attendance System',
    items: [
      { id: 'scanner', label: 'Live Scanner', icon: QrCode },
      { id: 'attendance', label: 'Attendance Records', icon: ClipboardCheck },
    ],
  },
  {
    title: 'Student Cards',
    items: [
      { id: 'cards', label: 'Student Cards', icon: CreditCard },
      { id: 'students', label: 'Student Registry', icon: GraduationCap },
    ],
  },
];

export const OwnerDashboard: React.FC = () => {
  const {
    dashboardSection,
    setDashboardSection,
    db,
    logout,
    firebaseUser,
    cloudSyncStatus,
    cloudSyncError,
    retryCloudSync,
    syncWorkspaceToServer,
    setArea,
    tr,
    activeRole,
    resendVerificationEmail,
    refreshVerificationStatus,
    pushToast,
    billingEvaluation,
    ownerBilling,
  } = useApp();
  const [verifyingEmail, setVerifyingEmail] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [manualSyncing, setManualSyncing] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [accountMenuOpen]);

  const isCardMarker = activeRole === 'attendance_operator';
  const navGroups = isCardMarker ? CARD_MARKER_NAV : FOCUSED_OWNER_NAV;

  const select = (id: DashboardSection) => {
    setDashboardSection(id);
  };

  const isTempRestricted = Boolean(
    !isCardMarker &&
    billingEvaluation?.isRestricted &&
    !billingEvaluation.isSuspendedOverdue,
  );
  const unreadPlatformReminders = (ownerBilling?.reminders || []).filter((r) => !r.acknowledgedAt);

  const renderContent = () => {
    if (isTempRestricted && !isSectionAllowedDuringRestriction(dashboardSection)) {
      return (
        <div className="max-w-xl mx-auto my-4 sm:my-8 bg-white border border-amber-300 rounded-2xl p-4 sm:p-8 shadow-sm space-y-4 sm:space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 sm:w-6 sm:h-6 text-[#B45309]" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#0F172A]">
                {tr('Temporary Account Restriction')}
              </h2>
              <p className="text-xs text-[#475569] mt-1 leading-relaxed">
                {tr(
                  billingEvaluation?.summary ||
                    'Your monthly subscription payment is 15+ days overdue. Only attendance marking, payment processing, and receipt upload are allowed until day 25.',
                )}
              </p>
            </div>
          </div>
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 sm:p-3.5 flex items-center justify-between gap-3 text-xs">
            <span className="font-semibold text-[#92400E]">
              {tr('Days until full suspension')}
            </span>
            <span className="font-mono-num font-extrabold text-sm text-[#DC2626] shrink-0">
              {billingEvaluation?.daysUntilSuspension ?? 0} {tr('day(s)')}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
            <button
              type="button"
              onClick={() => select('company-billing')}
              className="col-span-2 sm:col-span-1 theme-accent-btn px-3.5 py-2.5 text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5"
            >
              <Receipt className="w-4 h-4 shrink-0" />
              {tr('Upload Payment Receipt')}
            </button>
            <button
              type="button"
              onClick={() => select('scanner')}
              className="px-3 py-2 text-xs font-semibold border border-slate-300 bg-white rounded-xl hover:bg-slate-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <ScanLine className="w-3.5 h-3.5 shrink-0" />
              {tr('Scanner')}
            </button>
            <button
              type="button"
              onClick={() => select('qr-payment')}
              className="px-3 py-2 text-xs font-semibold border border-slate-300 bg-white rounded-xl hover:bg-slate-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Wallet className="w-3.5 h-3.5 shrink-0" />
              {tr('Payments')}
            </button>
          </div>
        </div>
      );
    }

    switch (dashboardSection) {
      case 'overview':
        return <OverviewModule />;
      case 'students':
        return <StudentsModule />;
      case 'student-profile':
        return <StudentProfileModule />;
      case 'cards':
        return <CardsModule />;
      case 'scanner':
        return <AttendanceScannerModule />;
      case 'attendance':
      case 'sessions':
        return <AttendanceRecordsModule />;
      case 'classes':
        return <ClassesModule />;
      case 'branches':
      case 'halls':
        return <BranchesHallsModule />;
      case 'timetable':
        return <TimetableModule />;
      case 'teachers':
        return <TeachersModule />;
      case 'staff':
        return <StaffModule />;
      case 'handovers':
        return <CashHandoversModule />;
      case 'fees':
        return <FinanceModule view="fees" />;
      case 'invoices':
        return <FinanceModule view="invoices" />;
      case 'payments':
        return <FinanceModule view="payments" />;
      case 'qr-payment':
        return <QrPaymentModule />;
      case 'pos':
        return <FinanceModule view="pos" />;
      case 'receipts':
        return <FinanceModule view="receipts" />;
      case 'expenses':
        return <FinanceModule view="expenses" />;
      case 'payouts':
        return <FinanceModule view="payouts" />;
      case 'examinations':
        return <AcademicsModule view="examinations" />;
      case 'mcq':
        return <AcademicsModule view="mcq" />;
      case 'question-bank':
        return <AcademicsModule view="question-bank" />;
      case 'results':
        return <AcademicsModule view="results" />;
      case 'materials':
        return <LearningModule view="materials" />;
      case 'videos':
        return <LearningModule view="videos" />;
      case 'assignments':
        return <LearningModule view="assignments" />;
      case 'online-classes':
        return <LearningModule view="online-classes" />;
      case 'communication':
        return <CommunicationModule view="communication" />;
      case 'templates':
        return <CommunicationModule view="templates" />;
      case 'delivery-logs':
        return <CommunicationModule view="delivery-logs" />;
      case 'website-builder':
        return <BusinessModule view="website-builder" />;
      case 'enquiries':
        return <BusinessModule view="enquiries" />;
      case 'analytics':
        return <BusinessModule view="analytics" />;
      case 'company-billing':
        return <CompanyBillingModule />;
      case 'settings':
        return <SettingsModule />;
      default:
        return <OverviewModule />;
    }
  };

  const activeNavLabel =
    navGroups.flatMap((g) => g.items).find((i) => i.id === dashboardSection)?.label ??
    (dashboardSection === 'student-profile' ? 'Students' : 'Dashboard');

  const bottomGroups = navGroups.map((group) => ({
    title: group.title,
    items: group.items.map((item) => ({
      id: item.id,
      label: item.label,
      icon: item.icon,
      active:
        dashboardSection === item.id ||
        (item.id === 'students' && dashboardSection === 'student-profile'),
      onClick: () => select(item.id),
    })),
  }));

  return (
    <div className="min-h-screen flex flex-col theme-canvas">
      {/* Clean Single-Row Top Header */}
      <header className="sticky top-0 z-30 h-[52px] sm:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-3 no-print">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => select(isCardMarker ? 'scanner' : 'overview')}
            className="shrink-0 focus-visible:outline-[var(--theme-accent)]"
            aria-label={tr('MyClass Dashboard')}
          >
            <BrandLogo size="sm" />
          </button>
          <span className="hidden sm:block h-5 w-px bg-slate-200 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#0F172A] truncate">{db.settings.name}</p>
            <p className="text-[11px] text-[#64748B] truncate hidden sm:block">
              {firebaseUser?.emailVerified
                ? `${firebaseUser.email} · ${tr(activeNavLabel)}`
                : tr(`Local Workspace · ${activeNavLabel}`)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <SriLankaClock className="hidden md:inline-flex mr-0.5" />
          <div ref={accountMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setAccountMenuOpen((v) => !v)}
              aria-expanded={accountMenuOpen}
              aria-haspopup="menu"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 min-h-[36px] text-xs font-semibold border border-slate-200 bg-white rounded-xl text-[#0F172A] hover:bg-slate-50 whitespace-nowrap"
            >
              <span>{tr(firebaseUser ? 'Account' : 'Sign In')}</span>
              <ChevronDown className={`w-3.5 h-3.5 text-slate-500 transition-transform ${accountMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {accountMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-60 bg-white border border-slate-200 rounded-2xl shadow-xl py-2 z-50"
              >
                <div className="px-3.5 py-2 border-b border-slate-100">
                  <p className="text-xs font-bold text-[#0F172A] truncate">
                    {firebaseUser?.displayName || db.settings.name}
                  </p>
                  <p className="text-[11px] text-[#64748B] truncate mt-0.5">
                    {firebaseUser?.email || tr('Not signed in')}
                  </p>
                </div>

                {firebaseUser && firebaseUser.emailVerified && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={manualSyncing}
                    onClick={async () => {
                      setManualSyncing(true);
                      try {
                        await syncWorkspaceToServer('push');
                        await syncWorkspaceToServer('pull');
                        pushToast('Cloud data synced.', 'success');
                      } catch {
                        pushToast('Could not sync cloud data.', 'error');
                      } finally {
                        setManualSyncing(false);
                        setAccountMenuOpen(false);
                      }
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#0F172A] hover:bg-slate-50 flex items-center gap-2.5 disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-[var(--theme-accent)] ${manualSyncing ? 'animate-spin' : ''}`} />
                    {tr(manualSyncing ? 'Syncing…' : 'Sync Cloud Data')}
                  </button>
                )}

                {!isCardMarker && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        select('company-billing');
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#0F172A] hover:bg-slate-50 flex items-center gap-2.5"
                    >
                      <Receipt className="w-3.5 h-3.5 text-slate-500" />
                      {tr('Company Payments')}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        select('settings');
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#0F172A] hover:bg-slate-50 flex items-center gap-2.5"
                    >
                      <Settings className="w-3.5 h-3.5 text-slate-500" />
                      {tr('Settings')}
                    </button>
                  </>
                )}

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    setArea('public');
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#0F172A] hover:bg-slate-50 flex items-center gap-2.5"
                >
                  <Globe className="w-3.5 h-3.5 text-slate-500" />
                  {tr('Back to Website')}
                </button>

                <div className="my-1 border-t border-slate-100" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    logout();
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-semibold text-[#DC2626] hover:bg-rose-50 flex items-center gap-2.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {tr('Sign Out')}
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 pt-3 sm:pt-6 pb-bottom-nav overflow-x-hidden">
          {firebaseUser && cloudSyncStatus === 'error' && cloudSyncError && (
            <div className="mb-3.5 sm:mb-5 bg-red-50 border border-red-200 rounded-xl p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 no-print">
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle className="w-5 h-5 text-[#DC2626] shrink-0 mt-0.5" />
                <div className="text-xs text-red-900">
                  <p className="font-bold">{tr('Firebase Cloud Sync Blocked')}</p>
                  <p className="mt-0.5 text-red-800 break-words">{cloudSyncError}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto shrink-0">
                <button
                  type="button"
                  disabled={verifyingEmail}
                  onClick={async () => {
                    setVerifyingEmail(true);
                    try {
                      await retryCloudSync();
                    } finally {
                      setVerifyingEmail(false);
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-semibold text-white bg-[#DC2626] hover:bg-red-700 rounded-lg disabled:opacity-60 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${verifyingEmail ? 'animate-spin' : ''}`} />
                  {tr('Retry Sync')}
                </button>
                <button
                  type="button"
                  onClick={logout}
                  className="inline-flex items-center justify-center px-3 py-2 sm:py-1.5 text-xs font-semibold text-red-900 bg-white border border-red-300 hover:bg-red-100 rounded-lg whitespace-nowrap"
                >
                  {tr('Sign Out')}
                </button>
              </div>
            </div>
          )}
          {firebaseUser && !firebaseUser.emailVerified && (
            <div className="mb-3.5 sm:mb-5 bg-amber-50 border border-amber-200 rounded-xl p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 no-print">
              <div className="flex items-start gap-2.5 min-w-0">
                <MailCheck className="w-4 h-4 sm:w-5 sm:h-5 text-amber-700 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-900">
                  <p className="font-bold">{tr('Verify your email to load and sync your Firebase cloud data')}</p>
                  <p className="mt-0.5 text-amber-800">
                    {tr(`Cloud Firestore sync is paused until ${firebaseUser.email ?? 'your email'} is verified.`)}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto shrink-0">
                <button
                  type="button"
                  disabled={verifyingEmail}
                  onClick={async () => {
                    setVerifyingEmail(true);
                    try {
                      await resendVerificationEmail();
                    } catch (err) {
                      pushToast(err instanceof Error ? err.message : 'Could not send verification email.', 'error');
                    } finally {
                      setVerifyingEmail(false);
                    }
                  }}
                  className="inline-flex items-center justify-center px-2.5 sm:px-3 py-2 sm:py-1.5 text-xs font-semibold text-amber-900 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg disabled:opacity-60 whitespace-nowrap"
                >
                  {tr('Resend Email')}
                </button>
                <button
                  type="button"
                  disabled={verifyingEmail}
                  onClick={async () => {
                    setVerifyingEmail(true);
                    try {
                      await refreshVerificationStatus();
                    } finally {
                      setVerifyingEmail(false);
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 sm:py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg disabled:opacity-60 whitespace-nowrap truncate"
                >
                  <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${verifyingEmail ? 'animate-spin' : ''}`} />
                  <span className="truncate">{tr('I Verified — Sync Now')}</span>
                </button>
              </div>
            </div>
          )}
          {!isCardMarker &&
            dashboardSection !== 'company-billing' &&
            (billingEvaluation?.shouldRemind || unreadPlatformReminders.length > 0) && (
              <div
                className={`mb-3.5 sm:mb-5 border rounded-xl p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 no-print ${
                  isTempRestricted
                    ? 'bg-amber-50 border-amber-300'
                    : billingEvaluation?.daysOverdue && billingEvaluation.daysOverdue > 0
                    ? 'bg-red-50 border-red-200'
                    : 'bg-amber-50 border-amber-200'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <AlertTriangle
                    className={`w-4 h-4 sm:w-5 sm:h-5 shrink-0 mt-0.5 ${
                      isTempRestricted
                        ? 'text-[#B45309]'
                        : billingEvaluation?.daysOverdue && billingEvaluation.daysOverdue > 0
                        ? 'text-[#DC2626]'
                        : 'text-[#B45309]'
                    }`}
                  />
                  <div className="text-xs min-w-0">
                    <p className="font-bold text-[#0F172A]">
                      {billingEvaluation?.shouldRemind
                        ? tr(billingEvaluation.label)
                        : tr(unreadPlatformReminders[0]?.title || 'Payment Reminder')}
                    </p>
                    <p className="mt-0.5 text-[#475569]">
                      {billingEvaluation?.shouldRemind
                        ? tr(billingEvaluation.summary)
                        : unreadPlatformReminders[0]?.message}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => select('company-billing')}
                  className="theme-accent-btn w-full sm:w-auto px-3.5 py-2 text-xs font-bold rounded-lg shrink-0 inline-flex items-center justify-center gap-1.5"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  {tr('Upload Receipt')}
                </button>
              </div>
            )}
        {renderContent()}
      </main>

      <BottomNavBar
        tr={tr}
        accountTitle={db.settings.name}
        accountSubtitle={
          firebaseUser?.emailVerified
            ? firebaseUser.email || undefined
            : tr(isCardMarker ? 'Card Marker Desk' : 'Centre Owner Workspace')
        }
        leftItems={
          isCardMarker
            ? [
                {
                  id: 'attendance',
                  label: 'Records',
                  icon: ClipboardCheck,
                  active: dashboardSection === 'attendance' || dashboardSection === 'sessions',
                  onClick: () => select('attendance'),
                },
                {
                  id: 'students',
                  label: 'Students',
                  icon: GraduationCap,
                  active: dashboardSection === 'students' || dashboardSection === 'student-profile',
                  onClick: () => select('students'),
                },
              ]
            : [
                {
                  id: 'overview',
                  label: 'Overview',
                  icon: LayoutDashboard,
                  active: dashboardSection === 'overview',
                  onClick: () => select('overview'),
                },
                {
                  id: 'students',
                  label: 'Students',
                  icon: GraduationCap,
                  active: dashboardSection === 'students' || dashboardSection === 'student-profile',
                  onClick: () => select('students'),
                },
              ]
        }
        centerAction={{
          id: 'scanner',
          label: 'QR Scan',
          icon: ScanLine,
          active: dashboardSection === 'scanner',
          onClick: () => select('scanner'),
        }}
        rightItem={
          isCardMarker
            ? {
                id: 'cards',
                label: 'Cards',
                icon: CreditCard,
                active: dashboardSection === 'cards',
                onClick: () => select('cards'),
              }
            : {
                id: 'qr-payment',
                label: 'Payments',
                icon: Wallet,
                active: dashboardSection === 'qr-payment' || dashboardSection === 'payments' || dashboardSection === 'pos',
                onClick: () => select('qr-payment'),
              }
        }
        groups={bottomGroups}
        footerActions={[
          {
            id: 'website',
            label: 'Back to Website',
            icon: Globe,
            onClick: () => setArea('public'),
          },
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

