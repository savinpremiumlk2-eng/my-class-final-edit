import React, { useState } from 'react';
import {
  ArrowRight,
  Building2,
  CalendarClock,
  Check,
  ChevronDown,
  CreditCard,
  FileSpreadsheet,
  Globe,
  GraduationCap,
  Menu,
  MessageSquare,
  Phone,
  QrCode,
  Receipt,
  ShieldCheck,
  Smartphone,
  Users,
  Video,
  Wallet,
  X,
  BarChart3,
  BookOpen,
  ClipboardCheck,
  Wifi,
  Clock,
} from 'lucide-react';
import { useApp } from '../../data/dataService';
import { UI_STRINGS } from '../../data/translations';
import { validateEmail, validateSriLankanPhone } from '../../utils/logic';
import type { PublicPage } from '../../types';
import { BrandLogo } from '../ui/SharedUI';
import { LanguageToggle } from '../ui/ThemeLangControls';
import { SriLankaClock } from '../ui/SriLankaClock';

const TWENTY_FEATURES = [
  { title: 'Smart QR Attendance', desc: 'Scan secure non-PII QR tokens using any smartphone camera or USB scanner.', icon: QrCode, group: 'Attendance' },
  { title: 'Barcode & RFID Support', desc: 'Compatible with external USB barcode readers, RFID tags, and NFC cards.', icon: Wifi, group: 'Attendance' },
  { title: 'Student Identity Cards', desc: 'Design, customize, preview, and print PVC-ready student ID cards in bulk.', icon: CreditCard, group: 'Students' },
  { title: 'Automated Fee Collection', desc: 'Manage monthly, admission, revision, tute, AC, and seminar fee structures.', icon: Wallet, group: 'Finance' },
  { title: 'POS & Thermal Receipts', desc: 'Instant cash counter billing formatted for 58mm, 80mm thermal, and A4 paper.', icon: Receipt, group: 'Finance' },
  { title: 'Financial Management', desc: 'Track partial payments, discounts, scholarships, overdue balances, and expenses.', icon: BarChart3, group: 'Finance' },
  { title: 'Lecturer Commissions', desc: 'Calculate percentage, fixed, per-student, or per-session teacher payouts.', icon: Users, group: 'Finance' },
  { title: 'Parent SMS & WhatsApp', desc: 'Sinhala, Tamil, and English templates for arrivals, payments, and reminders.', icon: MessageSquare, group: 'Communication' },
  { title: 'Student Profiles', desc: 'Centralized records with guardian contacts, documents, history, and status.', icon: GraduationCap, group: 'Students' },
  { title: 'Examinations & Marks', desc: 'Class tests, term papers, Excel mark imports, rankings, and report cards.', icon: ClipboardCheck, group: 'Academics' },
  { title: 'Online MCQ Exams', desc: 'Timed quizzes with negative marking, randomized options, and auto-grading.', icon: Clock, group: 'Academics' },
  { title: 'Learning Management (LMS)', desc: 'Distribute PDF notes, past papers, worksheets, and track topic completion.', icon: BookOpen, group: 'Learning' },
  { title: 'Video Lesson Library', desc: 'Organize recorded lecture links with class-level access control.', icon: Video, group: 'Learning' },
  { title: 'Assignment Management', desc: 'Set deadlines, track submissions, record teacher feedback, and score work.', icon: FileSpreadsheet, group: 'Learning' },
  { title: 'Zoom & Google Meet', desc: 'Schedule online and hybrid sessions with recorded replay archiving.', icon: Globe, group: 'Learning' },
  { title: 'Simple Setup Per Centre', desc: 'Every tuition centre or branch registers as its own clean, easy-to-run account.', icon: Building2, group: 'Operations' },
  { title: 'Halls & Timetables', desc: 'Weekly scheduling with automatic hall and teacher conflict detection.', icon: CalendarClock, group: 'Operations' },
  { title: 'Public Website Builder', desc: 'Launch a branded academy page with timetable, teachers, and admissions.', icon: Globe, group: 'Growth' },
  { title: 'Parent & Student Portal', desc: 'Mobile-first access to attendance, digital ID cards, receipts, and results.', icon: Smartphone, group: 'Portals' },
  { title: 'Analytics & CSV Exports', desc: 'Actionable revenue, retention, and academic performance reports.', icon: BarChart3, group: 'Growth' },
];

const FAQ_ITEMS = [
  {
    q: 'Does MyClass work on smartphones?',
    a: 'Yes. Staff can scan student QR cards, look up payment balances, and view live attendance counts directly from any modern smartphone browser.',
  },
  {
    q: 'Do I need an RFID reader to get started?',
    a: 'No. Smartphone camera QR scanning is built in as the default option. Barcode scanners, RFID readers, and NFC cards are optional upgrades.',
  },
  {
    q: 'Can I import my existing student records?',
    a: 'Yes. You can bulk-import students from Excel or CSV spreadsheets and generate sequential student IDs automatically.',
  },
  {
    q: 'How should we set up multiple locations?',
    a: 'To keep everything simple for staff, each location or branch registers as its own separate MyClass institution with its own student ID prefix and logins.',
  },
  {
    q: 'Can parents receive notifications in Sinhala, Tamil, and English?',
    a: 'Yes. Notification templates support all three languages. Outgoing messages are logged locally until you connect an SMS or WhatsApp Business gateway.',
  },
  {
    q: 'Does it support monthly, partial, and one-time payments?',
    a: 'Yes. Handle monthly recurring fees, admission fees, tute packs, seminars, scholarships, free cards, and partial balances with instant receipts.',
  },
  {
    q: 'Can teachers access only their own classes?',
    a: 'Yes. Role-based permissions keep teacher, cashier, receptionist, and attendance operator workspaces scoped to authorized modules.',
  },
  {
    q: 'Can I print student cards and thermal receipts?',
    a: 'Yes. The built-in PVC card preview and 58mm/80mm/A4 receipt layouts print cleanly through your browser print dialog.',
  },
  {
    q: 'Is student information isolated between institutes?',
    a: 'In production deployments, strict server-side multi-tenant isolation ensures one tuition centre can never view another centre’s records.',
  },
  {
    q: 'Can I export financial and attendance reports?',
    a: 'Yes. Tables and analytics views include one-click CSV export for spreadsheets and accounting workflows.',
  },
];

const NAV_LINKS: Array<{ id: PublicPage; label: string }> = [
  { id: 'features', label: 'Attendance & Fees' },
  { id: 'solutions', label: 'Smart Cards' },
  { id: 'pricing', label: 'Pricing' },
  { id: 'contact', label: 'Contact' },
];

export const PublicSite: React.FC = () => {
  const {
    publicPage,
    setPublicPage,
    setArea,
    language,
    setLanguage,
    tr,
    updateDb,
    pushToast,
    publicPlatform,
    firebaseUser,
    staffSessionToken,
    staffAccount,
    ownerSessionToken,
  } = useApp();
  const isSignedIn = Boolean(firebaseUser || staffSessionToken || ownerSessionToken);
  const openActiveWorkspace = () => {
    setMobileMenuOpen(false);
    if (
      (ownerSessionToken && !staffSessionToken) ||
      (firebaseUser?.email || '').trim().toLowerCase() === 'savin@owner.com'
    ) {
      setArea('platform-owner');
    } else if (staffSessionToken && staffAccount) {
      setArea(
        staffAccount.role === 'card_marker'
          ? 'card-marker'
          : staffAccount.role === 'manager'
            ? 'manager'
            : 'teacher',
      );
    } else if (firebaseUser) {
      setArea('dashboard');
    } else {
      setArea('auth');
    }
  };
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [billing, setBilling] = useState<'monthly' | 'yearly'>('monthly');
  const [openFaq, setOpenFaq] = useState<number>(0);
  const [featureFilter, setFeatureFilter] = useState<string>('All');
  const [contactForm, setContactForm] = useState({ name: '', email: '', phone: '', centre: '', message: '' });
  const [contactError, setContactError] = useState('');
  const [contactSent, setContactSent] = useState(false);
  const [demoForm, setDemoForm] = useState({ name: '', email: '', phone: '', centre: '', size: '100–500 students' });
  const [demoError, setDemoError] = useState('');
  const [demoSent, setDemoSent] = useState(false);

  const t = UI_STRINGS[language];
  const monthlyEnabled = publicPlatform.billingConfig.monthlySubscriptionsEnabled;
  const annualEnabled = publicPlatform.billingConfig.annualSubscriptionsEnabled;
  const effectiveBilling: 'monthly' | 'yearly' =
    billing === 'monthly' && !monthlyEnabled && annualEnabled
      ? 'yearly'
      : billing === 'yearly' && !annualEnabled && monthlyEnabled
        ? 'monthly'
        : billing;
  const publishedPlans = publicPlatform.saasPlans;

  const navigate = (page: PublicPage) => {
    setPublicPage(page);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactForm.name.trim() || !validateEmail(contactForm.email) || !validateSriLankanPhone(contactForm.phone)) {
      setContactError('Please enter your name, a valid email address, and a Sri Lankan phone number (e.g., 077 123 4567).');
      return;
    }
    setContactError('');
    updateDb((prev) => ({
      ...prev,
      enquiries: [
        {
          id: `enq-${Date.now()}`,
          studentName: contactForm.name.trim(),
          parentName: contactForm.centre.trim() || 'Website Enquiry',
          phone: contactForm.phone.trim(),
          grade: 'General',
          interestedClass: 'Contact Enquiry',
          branchId: prev.branches[0]?.id ?? '',
          source: 'Public Website',
          status: 'new',
          date: new Date().toISOString().slice(0, 10),
          notes: contactForm.message.trim(),
        },
        ...prev.enquiries,
      ],
    }));
    setContactSent(true);
    pushToast('Enquiry saved to your workspace.', 'success');
  };

  const handleDemoSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!demoForm.name.trim() || !validateEmail(demoForm.email) || !validateSriLankanPhone(demoForm.phone)) {
      setDemoError('Please provide your name, valid email, and phone number to submit a request.');
      return;
    }
    setDemoError('');
    updateDb((prev) => ({
      ...prev,
      enquiries: [
        {
          id: `enq-${Date.now()}`,
          studentName: demoForm.name.trim(),
          parentName: demoForm.centre.trim() || 'Prospective Centre',
          phone: demoForm.phone.trim(),
          grade: demoForm.size,
          interestedClass: 'Walkthrough Request',
          branchId: prev.branches[0]?.id ?? '',
          source: 'Public Website',
          status: 'new',
          date: new Date().toISOString().slice(0, 10),
          notes: `Email: ${demoForm.email.trim()}`,
        },
        ...prev.enquiries,
      ],
    }));
    setDemoSent(true);
    pushToast('Request saved to workspace enquiries.', 'success');
  };

  const featureGroups = ['All', 'Attendance', 'Finance', 'Students', 'Academics', 'Learning', 'Operations'];
  const filteredFeatures =
    featureFilter === 'All'
      ? TWENTY_FEATURES
      : TWENTY_FEATURES.filter((f) => f.group === featureFilter);

  const openFeatureGroup = (group: string) => {
    setFeatureFilter(featureGroups.includes(group) ? group : 'All');
    navigate('features');
  };

  const supportPhone = publicPlatform.supportConfig?.phone?.trim() || '';
  const supportEmail = publicPlatform.supportConfig?.email?.trim() || '';

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[var(--theme-ink)] overflow-x-hidden">
      {/* Compact 3-Zone Header */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[var(--theme-border)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="focus-visible:outline-[var(--theme-accent)] shrink-0"
            aria-label={tr('MyClass home')}
          >
            <BrandLogo size="sm" />
          </button>

          <nav className="hidden lg:flex items-center gap-7" aria-label={tr('Primary navigation')}>
            {NAV_LINKS.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => navigate(link.id)}
                className={`text-sm whitespace-nowrap shrink-0 transition-colors py-1 border-b-2 ${
                  publicPage === link.id
                    ? 'text-[var(--theme-ink)] border-[var(--theme-accent)] font-semibold'
                    : 'text-[#64748B] border-transparent font-medium hover:text-[var(--theme-ink)]'
                }`}
              >
                {tr(link.label)}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <SriLankaClock className="hidden xl:inline-flex" />
            <div className="hidden md:flex items-center">
              <LanguageToggle language={language} onChange={setLanguage} compact />
            </div>
            {isSignedIn ? (
              <button
                type="button"
                onClick={openActiveWorkspace}
                className="theme-accent-btn inline-flex items-center justify-center px-3.5 sm:px-5 h-9 sm:h-10 text-xs sm:text-sm font-semibold rounded-xl transition-opacity hover:opacity-95 whitespace-nowrap shrink-0 shadow-[0_6px_18px_-6px_rgba(79,70,229,0.55)]"
              >
                {tr('Open Dashboard')}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setArea('auth')}
                  className="hidden sm:inline-flex text-sm font-semibold px-3.5 h-10 items-center rounded-xl transition-colors shrink-0 text-[var(--theme-ink)] hover:bg-slate-100 whitespace-nowrap"
                >
                  {tr('Log In')}
                </button>
                <button
                  type="button"
                  onClick={() => setArea('auth')}
                  className="theme-accent-btn inline-flex items-center justify-center px-3.5 sm:px-5 h-9 sm:h-10 text-xs sm:text-sm font-semibold rounded-xl transition-opacity hover:opacity-95 whitespace-nowrap shrink-0 shadow-[0_6px_18px_-6px_rgba(79,70,229,0.55)]"
                >
                  <span className="sm:hidden">{tr('Log In')}</span>
                  <span className="hidden sm:inline">{tr('Register Centre')}</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={tr('Toggle navigation menu')}
              aria-expanded={mobileMenuOpen}
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-xl text-[var(--theme-ink)] hover:bg-slate-100 shrink-0"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Clean Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-[var(--theme-border)] bg-white px-4 py-4 space-y-3 shadow-lg">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <span className="text-xs font-medium text-[#64748B]">{tr('Language')}</span>
              <LanguageToggle language={language} onChange={setLanguage} compact />
            </div>
            <div className="space-y-0.5">
              {[...NAV_LINKS, { id: 'how-it-works' as PublicPage, label: 'How It Works' }, { id: 'faq' as PublicPage, label: 'FAQ' }].map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => navigate(link.id)}
                  className={`flex items-center justify-between w-full text-left px-3 py-2.5 min-h-[44px] text-sm font-medium rounded-xl transition-colors ${
                    publicPage === link.id
                      ? 'bg-[var(--theme-accent-soft)] text-[var(--theme-accent-ink)] font-semibold'
                      : 'text-[var(--theme-ink)] hover:bg-slate-50'
                  }`}
                >
                  <span>{tr(link.label)}</span>
                  <ArrowRight className="w-4 h-4 opacity-40" />
                </button>
              ))}
            </div>
            <div className="pt-3 border-t border-slate-100 flex flex-col gap-2">
              {isSignedIn ? (
                <button
                  type="button"
                  onClick={openActiveWorkspace}
                  className="theme-accent-btn w-full min-h-[46px] text-sm font-semibold rounded-xl"
                >
                  {tr('Open Dashboard')}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setArea('auth');
                    }}
                    className="theme-accent-btn w-full min-h-[46px] text-sm font-semibold rounded-xl"
                  >
                    {t.startTrial}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('request-demo')}
                    className="w-full min-h-[44px] text-sm font-semibold border border-[var(--theme-border)] text-[var(--theme-ink)] rounded-xl hover:bg-slate-50"
                  >
                    {tr('Request a Demo')}
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        {publicPage === 'home' && (
          <>
            {/* 1. HERO — Clean Centered Editorial Layout on Soft Lavender Glow */}
            <section className="theme-hero relative overflow-hidden">
              <div className="max-w-4xl mx-auto px-5 sm:px-6 lg:px-8 pt-16 pb-16 sm:pt-24 sm:pb-24 lg:pt-28 lg:pb-28 text-center">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--theme-accent-ink)] tracking-wide">
                  <span>{tr('Sri Lanka Edition')}</span>
                  <span aria-hidden="true" className="opacity-50">·</span>
                  <span>{tr('LKR Billing')}</span>
                </p>

                <h1
                  className="mt-5 text-[2.15rem] leading-[1.12] sm:text-5xl sm:leading-[1.08] lg:text-[3.5rem] lg:leading-[1.06] font-extrabold tracking-tight text-[#0F172A]"
                  style={{ textWrap: 'balance' }}
                >
                  <span className="block">{tr('Your Entire Tuition Business.')}</span>
                  <span
                    className="block mt-1 bg-clip-text text-transparent"
                    style={{
                      backgroundImage:
                        'linear-gradient(95deg, #4338CA 0%, #4F46E5 50%, #7C3AED 100%)',
                    }}
                  >
                    {tr('One Smart Platform.')}
                  </span>
                </h1>

                <p className="mt-5 sm:mt-6 text-[15px] sm:text-lg text-[#475569] leading-relaxed max-w-2xl mx-auto">
                  {tr(
                    'Manage students, automate QR attendance, collect tuition fees in LKR, connect with parents, and grow your academy — all from one reliable platform built for Sri Lanka.',
                  )}
                </p>

                <div className="mt-8 sm:mt-10 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 sm:gap-4 max-w-sm sm:max-w-none mx-auto">
                  <button
                    type="button"
                    onClick={() => (isSignedIn ? openActiveWorkspace() : setArea('auth'))}
                    className="theme-accent-btn w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 min-h-[48px] sm:min-h-[50px] text-sm font-semibold rounded-xl shadow-[0_10px_26px_-8px_rgba(79,70,229,0.6)] hover:opacity-95 transition-opacity"
                  >
                    {isSignedIn ? tr('Open Dashboard') : tr('Set Up Your Centre')}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('features')}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 min-h-[48px] sm:min-h-[50px] text-sm font-semibold text-[#0F172A] bg-white hover:bg-slate-50 border border-slate-200 rounded-xl shadow-xs transition-colors"
                  >
                    {tr('Explore Features')}
                  </button>
                </div>

                <p className="mt-6 text-xs text-[#64748B]">
                  {tr('Built for individual tutors, growing academies, and multi-branch educational institutions.')}
                </p>
              </div>

              {/* Dark Navy Trust Strip */}
              <div className="bg-[#0F172A] text-white border-t border-white/10">
                <div className="max-w-7xl mx-auto px-5 sm:px-6 lg:px-8 py-4 sm:py-5">
                  <ul className="grid grid-cols-2 sm:grid-cols-3 lg:flex lg:flex-wrap lg:items-center lg:justify-between gap-x-5 gap-y-2.5 text-xs sm:text-[13px] font-medium text-slate-100">
                    {[
                      'Smart QR Attendance',
                      'Automated Fee Management',
                      'Parent Notifications',
                      'Academic & MCQ Exams',
                      'Simple Setup Per Centre',
                      'Online Learning LMS',
                    ].map((item) => (
                      <li key={item} className="inline-flex items-center gap-2 whitespace-nowrap">
                        <Check className="w-3.5 h-3.5 text-sky-400 shrink-0 stroke-[2.5]" />
                        <span className="truncate">{tr(item)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>

            {/* 2. WHY INSTITUTES SWITCH — Before vs With MyClass */}
            <section className="bg-[#F6F7FB] border-b border-[var(--theme-border)]">
              <div className="max-w-7xl mx-auto px-5 sm:px-6 lg:px-8 py-16 sm:py-24 lg:py-28">
                <div className="max-w-2xl">
                  <p className="text-xs font-semibold text-[var(--theme-accent-ink)]">
                    {tr('Why Institutes Switch')}
                  </p>
                  <h2
                    className="mt-2.5 text-2xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A] leading-[1.15]"
                    style={{ textWrap: 'balance' }}
                  >
                    {tr('Stop Managing Your Tuition Centre With Paperwork.')}
                  </h2>
                  <p className="mt-3 text-sm sm:text-base text-[#475569] leading-relaxed">
                    {tr(
                      'Replace disconnected register books, handwritten receipts, and manual follow-up messages with one structured workflow.',
                    )}
                  </p>
                </div>

                <div className="mt-10 sm:mt-12 grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-8">
                  {/* Before MyClass */}
                  <div className="bg-white rounded-2xl border border-slate-200/90 p-6 sm:p-8 shadow-xs">
                    <h3 className="text-base font-bold text-[#DC2626]">{tr('Before MyClass')}</h3>
                    <ul className="mt-5 space-y-3.5 text-sm text-[#475569]">
                      {[
                        'Slow manual attendance registers and crowded entrance queues',
                        'Lost or damaged paper student cards with no replacement trail',
                        'Untracked monthly tuition fees and forgotten partial balances',
                        'Difficult overdue fee follow-ups across multiple batches',
                        'Repetitive manual parent SMS and WhatsApp updates',
                        'Disorganized exam marks and separate spreadsheet files',
                      ].map((point) => (
                        <li key={point} className="flex items-start gap-3">
                          <X className="w-4 h-4 text-[#DC2626] mt-0.5 shrink-0 stroke-[2.2]" />
                          <span className="leading-relaxed">{tr(point)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* With MyClass */}
                  <div className="theme-banner rounded-2xl p-6 sm:p-8 text-white shadow-[0_20px_48px_-22px_rgba(49,46,129,0.55)]">
                    <h3 className="text-base font-bold text-indigo-100">{tr('With MyClass')}</h3>
                    <ul className="mt-5 space-y-3.5 text-sm text-white/95">
                      {[
                        'Smartphone QR, barcode, RFID, and NFC scanning with duplicate checks',
                        'Unique non-PII smart card tokens, custom ID styles & free gate passes',
                        'Automated LKR fee invoices, discounts, scholarships, and free cards',
                        'Verified POS billing with 58mm, 80mm thermal, A4 receipts & revocation log',
                        'Sinhala, Tamil, and English parent alert templates ready to send',
                        'Unified exams, MCQ auto-marking, LMS materials, and analytics',
                      ].map((point) => (
                        <li key={point} className="flex items-start gap-3">
                          <Check className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0 stroke-[2.5]" />
                          <span className="leading-relaxed">{tr(point)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </section>

            {/* 3. PRICING — Clean Dynamic Tiers */}
            <section className="bg-white border-b border-[var(--theme-border)]">
              <div className="max-w-7xl mx-auto px-5 sm:px-6 lg:px-8 py-16 sm:py-24 lg:py-28">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-5 mb-10 sm:mb-12">
                  <div className="max-w-xl">
                    <p className="text-xs font-semibold text-[var(--theme-accent-ink)]">
                      {tr('Configurable Plans')}
                    </p>
                    <h2 className="mt-2 text-2xl sm:text-4xl font-extrabold text-[#0F172A] tracking-tight">
                      {tr('Simple Pricing That Scales With You.')}
                    </h2>
                    <p className="mt-2.5 text-sm sm:text-base text-[#475569]">
                      {tr('Plans and limits configured in Platform Admin sync directly to this page.')}
                    </p>
                  </div>
                  {(monthlyEnabled || annualEnabled) && (
                    <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start shrink-0">
                      {monthlyEnabled && (
                        <button
                          type="button"
                          onClick={() => setBilling('monthly')}
                          className={`px-4 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg transition-colors ${
                            effectiveBilling === 'monthly'
                              ? 'bg-white text-[#0F172A] shadow-xs'
                              : 'text-[#64748B] hover:text-[#0F172A]'
                          }`}
                        >
                          {tr('Monthly')}
                        </button>
                      )}
                      {annualEnabled && (
                        <button
                          type="button"
                          onClick={() => setBilling('yearly')}
                          className={`px-4 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg transition-colors ${
                            effectiveBilling === 'yearly'
                              ? 'bg-white text-[#0F172A] shadow-xs'
                              : 'text-[#64748B] hover:text-[#0F172A]'
                          }`}
                        >
                          {tr('Annual')}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {publishedPlans.length === 0 ? (
                  <div className="bg-[#F8FAFC] border border-dashed border-[var(--theme-border)] rounded-2xl p-10 text-center">
                    <p className="text-sm font-semibold text-[#0F172A]">{tr('No subscription plans published yet')}</p>
                    <p className="text-xs text-[#64748B] mt-1">
                      {tr('Subscription tiers configured by the Platform Owner appear here automatically.')}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8 items-stretch">
                    {publishedPlans.map((plan) => {
                      const planSupportsCycle =
                        effectiveBilling === 'monthly'
                          ? monthlyEnabled && plan.monthlyEnabled !== false
                          : annualEnabled && plan.annualEnabled !== false;
                      return (
                        <div
                          key={plan.id}
                          className={`rounded-2xl p-6 sm:p-8 flex flex-col ${
                            plan.highlighted
                              ? 'theme-banner text-white shadow-[0_22px_50px_-20px_rgba(49,46,129,0.58)]'
                              : 'bg-white text-[#0F172A] border border-slate-200/90 shadow-xs'
                          }`}
                        >
                          <p
                            className={`text-xs font-semibold ${
                              plan.highlighted ? 'text-indigo-200' : 'text-[var(--theme-accent-ink)]'
                            }`}
                          >
                            {tr(plan.audience)}
                          </p>
                          <h3 className="text-2xl font-bold mt-2">{plan.name}</h3>
                          <p className="text-2xl sm:text-[1.7rem] font-mono-num font-extrabold mt-4">
                            {planSupportsCycle
                              ? effectiveBilling === 'monthly'
                                ? tr(plan.monthlyPriceLabel)
                                : tr(plan.yearlyPriceLabel)
                              : tr('Unavailable')}
                          </p>
                          <p
                            className={`text-xs mt-1.5 ${
                              plan.highlighted ? 'text-indigo-100/80' : 'text-[#64748B]'
                            }`}
                          >
                            {tr(`Up to ${plan.studentLimit.toLocaleString()} students · ${plan.branchLimit} ${plan.branchLimit === 1 ? 'branch' : 'branches'}`)}
                          </p>
                          <ul className="mt-6 space-y-3 text-sm flex-1">
                            {plan.features.slice(0, 5).map((feat) => (
                              <li key={feat} className="flex items-start gap-2.5">
                                <Check
                                  className={`w-4 h-4 mt-0.5 shrink-0 stroke-[2.5] ${
                                    plan.highlighted ? 'text-emerald-400' : 'text-[#16A34A]'
                                  }`}
                                />
                                <span className={plan.highlighted ? 'text-white/95' : 'text-[#475569]'}>
                                  {tr(feat)}
                                </span>
                              </li>
                            ))}
                          </ul>
                          <button
                            type="button"
                            disabled={!planSupportsCycle}
                            onClick={() => setArea('auth')}
                            className={`mt-8 w-full min-h-[46px] text-sm font-semibold rounded-xl disabled:opacity-50 transition-colors ${
                              plan.highlighted
                                ? 'bg-indigo-500/80 hover:bg-indigo-500 text-white border border-white/15'
                                : 'bg-white hover:bg-slate-50 text-[#0F172A] border border-slate-200'
                            }`}
                          >
                            {planSupportsCycle ? tr('Get Started') : tr('Unavailable')}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* 4. FREQUENTLY ASKED QUESTIONS — Clean Accordion */}
            <section className="bg-white">
              <div className="max-w-3xl mx-auto px-5 sm:px-6 lg:px-8 py-16 sm:py-24">
                <h2 className="text-center text-2xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A]">
                  {tr('Frequently Asked Questions')}
                </h2>

                <div className="mt-10 sm:mt-12 rounded-2xl border border-slate-200 bg-white overflow-hidden divide-y divide-slate-200">
                  {FAQ_ITEMS.slice(0, 6).map((item, idx) => {
                    const isOpen = openFaq === idx;
                    return (
                      <div key={item.q}>
                        <button
                          type="button"
                          onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                          aria-expanded={isOpen}
                          className="w-full px-5 sm:px-6 py-4 sm:py-5 min-h-[56px] text-left flex items-center justify-between gap-4 hover:bg-indigo-50/40 transition-colors"
                        >
                          <span className="text-sm sm:text-[15px] font-semibold text-[#0F172A]">
                            {tr(item.q)}
                          </span>
                          <ChevronDown
                            className={`w-4 h-4 text-[#64748B] shrink-0 transition-transform duration-200 ${
                              isOpen ? 'rotate-180 text-[var(--theme-accent)]' : ''
                            }`}
                          />
                        </button>
                        {isOpen && (
                          <div className="px-5 sm:px-6 pb-5 pt-0.5 text-sm text-[#475569] leading-relaxed">
                            {tr(item.a)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* 5. FINAL CTA */}
            <section className="theme-banner text-white py-16 sm:py-20">
              <div className="max-w-2xl mx-auto px-5 sm:px-6 lg:px-8 text-center">
                <h2
                  className="text-2xl sm:text-3xl font-extrabold tracking-tight"
                  style={{ textWrap: 'balance' }}
                >
                  {tr('Ready to modernize your tuition centre?')}
                </h2>
                <p className="mt-3 text-sm sm:text-base text-indigo-100/90">
                  {tr('Set up your workspace in minutes and bring attendance, fees, and student cards into one place.')}
                </p>
                <div className="mt-8 flex flex-col sm:flex-row justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => (isSignedIn ? openActiveWorkspace() : setArea('auth'))}
                    className="w-full sm:w-auto px-7 min-h-[48px] text-sm font-semibold rounded-xl bg-white text-[#312E81] hover:bg-indigo-50 transition-colors inline-flex items-center justify-center gap-2"
                  >
                    {isSignedIn ? tr('Open Dashboard') : tr('Set Up Your Centre')}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('request-demo')}
                    className="w-full sm:w-auto px-7 min-h-[48px] text-sm font-semibold bg-white/10 hover:bg-white/20 border border-white/25 rounded-xl transition-colors"
                  >
                    {tr('Request a Demo')}
                  </button>
                </div>
                {supportPhone && (
                  <p className="mt-6 inline-flex items-center gap-1.5 text-xs text-indigo-100/80 font-mono-num">
                    <Phone className="w-3.5 h-3.5" />
                    {supportPhone}
                  </p>
                )}
              </div>
            </section>
          </>
        )}

        {/* FEATURES SUB-PAGE */}
        {publicPage === 'features' && (
          <>
            <section className="theme-sidebar text-white py-8 sm:py-12">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight">{tr('Complete Feature Catalogue')}</h1>
                <p className="mt-2.5 text-sm sm:text-base text-white/80 max-w-2xl">
                  {tr('Explore all 20 integrated modules supporting student registration, QR smart cards, POS billing, examinations, LMS, and operations.')}
                </p>
              </div>
            </section>
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
              <div className="flex overflow-x-auto gap-1.5 pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap">
                {featureGroups.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setFeatureFilter(g)}
                    className={`px-3.5 py-2 min-h-[36px] text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 transition-colors ${
                      featureFilter === g
                        ? 'theme-accent-btn'
                        : 'bg-white border border-[var(--theme-border)] text-[#64748B] hover:text-[var(--theme-ink)]'
                    }`}
                  >
                    {tr(g)}
                  </button>
                ))}
              </div>
              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {filteredFeatures.map((feat) => {
                  const Icon = feat.icon;
                  return (
                    <article key={feat.title} className="bg-white border border-[var(--theme-border)] rounded-2xl p-5 flex flex-col">
                      <div className="flex items-center justify-between mb-3">
                        <div className="w-8 h-8 rounded-lg bg-[var(--theme-accent-soft)] text-[var(--theme-accent-ink)] flex items-center justify-center">
                          <Icon className="w-4 h-4" />
                        </div>
                        <span className="text-[11px] font-medium text-[#64748B]">{tr(feat.group)}</span>
                      </div>
                      <h2 className="text-sm font-bold text-[var(--theme-ink)]">{tr(feat.title)}</h2>
                      <p className="text-xs text-[#64748B] mt-1.5 leading-relaxed flex-1">{tr(feat.desc)}</p>
                      <button
                        type="button"
                        onClick={() => setArea('auth')}
                        className="mt-4 text-left text-xs font-semibold text-[var(--theme-accent-ink)] hover:underline"
                      >
                        {tr('Sign In to Use Module →')}
                      </button>
                    </article>
                  );
                })}
              </div>
            </section>
          </>
        )}

        {/* SOLUTIONS SUB-PAGE */}
        {publicPage === 'solutions' && (
          <>
            <section className="theme-sidebar text-white py-8 sm:py-12">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight">{tr('Built for Every Tuition Model')}</h1>
                <p className="mt-2.5 text-sm sm:text-base text-white/80 max-w-2xl">
                  {tr('Whether you run one evening batch or multiple regional centres, MyClass adapts to your team size and workflows.')}
                </p>
              </div>
            </section>
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
                {[
                  { num: '01', name: 'Individual Tutors', desc: 'Replace paper registers with mobile QR attendance and simple monthly LKR fee logs.' },
                  { num: '02', name: 'Small Tuition Classes', desc: 'Issue branded student IDs, send parent reminders, and track overdue payments effortlessly.' },
                  { num: '03', name: 'Growing Academies', desc: 'Coordinate receptionists, cashiers, attendance operators, and multiple subject batches.' },
                  { num: '04', name: 'Multi-Teacher Institutes', desc: 'Automate lecturer percentage or per-student commissions and hall booking schedules.' },
                  { num: '05', name: 'Individual Tuition Centres', desc: 'Each location gets its own simple workspace with no confusing branch switching.' },
                ].map((s) => (
                  <article key={s.name} className="bg-white border border-[var(--theme-border)] rounded-2xl p-5 sm:p-6">
                    <span className="text-xs font-mono-num font-semibold text-[var(--theme-accent-ink)]">{s.num}</span>
                    <h2 className="text-lg font-bold text-[var(--theme-ink)] mt-2">{tr(s.name)}</h2>
                    <p className="text-sm text-[#475569] mt-1.5 leading-relaxed">{tr(s.desc)}</p>
                    <button
                      type="button"
                      onClick={() => navigate('request-demo')}
                      className="mt-5 text-xs font-semibold text-[var(--theme-accent-ink)] hover:underline"
                    >
                      {tr('Request tailored walkthrough →')}
                    </button>
                  </article>
                ))}
              </div>
            </section>
          </>
        )}

        {/* PRICING SUB-PAGE */}
        {publicPage === 'pricing' && (
          <>
            <section className="theme-sidebar text-white py-8 sm:py-12">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight">{tr('Subscription Plans')}</h1>
                  <p className="mt-2 text-sm sm:text-base text-white/80">{tr('Configurable indicative tiers for planning — contact us for exact commercial quotes.')}</p>
                </div>
                <div className="inline-flex items-center gap-1 p-1 bg-white/15 rounded-xl self-start">
                  {monthlyEnabled && (
                    <button type="button" onClick={() => setBilling('monthly')} className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg ${effectiveBilling === 'monthly' ? 'bg-white text-[var(--theme-ink)]' : 'text-white/80'}`}>{tr('Monthly')}</button>
                  )}
                  {annualEnabled && (
                    <button type="button" onClick={() => setBilling('yearly')} className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg ${effectiveBilling === 'yearly' ? 'bg-white text-[var(--theme-ink)]' : 'text-white/80'}`}>{tr('Annual')}</button>
                  )}
                  {!monthlyEnabled && !annualEnabled && (
                    <span className="px-3 py-1.5 text-xs font-medium text-white/80">{tr('Subscriptions Paused')}</span>
                  )}
                </div>
              </div>
            </section>
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
              {publishedPlans.length === 0 ? (
                <div className="bg-white border border-dashed border-[var(--theme-border)] rounded-2xl p-8 text-center">
                  <p className="text-sm font-semibold text-[var(--theme-ink)]">{tr('No subscription plans published yet')}</p>
                  <p className="text-xs text-[#64748B] mt-1">{tr('Pricing tiers published from the Platform Owner Portal will appear here automatically.')}</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
                  {publishedPlans.map((plan) => {
                    const planSupportsCycle =
                      effectiveBilling === 'monthly'
                        ? monthlyEnabled && plan.monthlyEnabled !== false
                        : annualEnabled && plan.annualEnabled !== false;
                    return (
                      <div key={plan.id} className={`rounded-2xl p-5 sm:p-7 border flex flex-col ${plan.highlighted ? 'theme-sidebar text-white border-transparent shadow-lg' : 'bg-white border-[var(--theme-border)]'}`}>
                        <p className={`text-xs font-semibold ${plan.highlighted ? 'text-white/75' : 'text-[var(--theme-accent-ink)]'}`}>{tr(plan.audience)}</p>
                        <h2 className="text-2xl font-bold mt-1">{plan.name}</h2>
                        <p className="text-xl font-mono-num font-extrabold mt-3">
                          {planSupportsCycle
                            ? effectiveBilling === 'monthly'
                              ? tr(plan.monthlyPriceLabel)
                              : tr(plan.yearlyPriceLabel)
                            : tr(`${effectiveBilling === 'monthly' ? 'Monthly' : 'Annual'} subscription disabled`)}
                        </p>
                        <div className={`mt-4 text-xs space-y-1 ${plan.highlighted ? 'text-white/75' : 'text-[#64748B]'}`}>
                          <p>{tr(`Students limit: ${plan.studentLimit.toLocaleString()}`)}</p>
                          <p>{tr(`Teachers limit: ${plan.teacherLimit}`)}</p>
                          <p>{tr(`Storage: ${plan.storageGb} GB · SMS allowance: ${plan.smsAllowance.toLocaleString()}`)}</p>
                        </div>
                        <ul className="mt-5 space-y-2 text-sm flex-1">
                          {plan.features.map((f) => (
                            <li key={f} className="flex items-start gap-2"><Check className={`w-4 h-4 mt-0.5 shrink-0 ${plan.highlighted ? 'text-emerald-300' : 'text-[#15803D]'}`} /><span>{tr(f)}</span></li>
                          ))}
                        </ul>
                        <button
                          type="button"
                          disabled={!planSupportsCycle}
                          onClick={() => setArea('auth')}
                          className={`mt-6 w-full min-h-[44px] text-sm font-semibold rounded-xl disabled:opacity-50 ${plan.highlighted ? 'theme-accent-btn' : 'theme-sidebar text-white'}`}
                        >
                          {planSupportsCycle ? tr('Register with This Plan') : tr('Unavailable for Cycle')}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}

        {/* HOW IT WORKS */}
        {publicPage === 'how-it-works' && (
          <>
            <section className="theme-sidebar text-white py-8 sm:py-12">
              <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
                <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight">{tr('How MyClass Works')}</h1>
                <p className="mt-2.5 text-sm sm:text-base text-white/80">{tr('Launch your digitized tuition operations in four straightforward steps.')}</p>
              </div>
            </section>
            <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
                {[
                  { step: '01', title: 'Register your tuition centre', desc: 'Enter your institute profile, choose a short Student ID prefix, and pick a plan.' },
                  { step: '02', title: 'Set up classes and student records', desc: 'Create subjects, batches, fee rules, and import student rosters from Excel or CSV.' },
                  { step: '03', title: 'Generate smart student cards', desc: 'Issue secure QR tokens and print PVC-ready cards directly from the card designer.' },
                  { step: '04', title: 'Manage attendance, fees & alerts', desc: 'Scan cards at the gate, print thermal receipts at the counter, and keep parents informed.' },
                ].map((s) => (
                  <div key={s.step} className="bg-white border border-[var(--theme-border)] rounded-2xl p-5 sm:p-6">
                    <span className="font-mono-num text-xs font-bold text-[var(--theme-accent-ink)]">{s.step}</span>
                    <h2 className="text-lg font-bold text-[var(--theme-ink)] mt-2">{tr(s.title)}</h2>
                    <p className="text-sm text-[#475569] mt-1.5 leading-relaxed">{tr(s.desc)}</p>
                  </div>
                ))}
              </div>
              <button type="button" onClick={() => setArea('onboarding')} className="mt-6 w-full sm:w-auto px-6 min-h-[46px] text-sm font-semibold rounded-xl theme-accent-btn">
                {tr('Try the 8-Step Onboarding Wizard')}
              </button>
            </section>
          </>
        )}

        {/* ABOUT */}
        {publicPage === 'about' && (
          <>
            <section className="theme-sidebar text-white py-8 sm:py-12">
              <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
                <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight">{tr('About MyClass')}</h1>
              </div>
            </section>
            <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-6">
              <p className="text-sm sm:text-base text-[#475569] leading-relaxed">
                {tr('MyClass is built as a dedicated tuition management operating system tailored for Sri Lanka’s educational ecosystem — combining English, Sinhala, and Tamil readiness with LKR billing, O/L and A/L batch workflows, lecturer commission structures, and multi-branch control.')}
              </p>
              <div className="bg-white border border-[var(--theme-border)] rounded-2xl p-5 flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-[var(--theme-accent)] mt-0.5 shrink-0" />
                <p className="text-sm text-[#475569] leading-relaxed">
                  {tr('Every tuition centre runs in an isolated workspace with strict role scoping, encrypted session handling, and opaque non-PII student QR identifiers.')}
                </p>
              </div>
            </section>
          </>
        )}

        {/* CONTACT */}
        {publicPage === 'contact' && (
          <>
            <section className="theme-sidebar text-white py-8 sm:py-12">
              <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">{tr('Contact MyClass')}</h1>
                <p className="mt-2 text-sm sm:text-base text-white/80">{tr('Send an enquiry for onboarding support or academy pricing.')}</p>
              </div>
            </section>
            <section className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
              {contactSent ? (
                <div className="bg-white border border-[var(--theme-border)] rounded-2xl p-8 text-center">
                  <p className="text-lg font-bold text-[#15803D]">{tr('Enquiry Saved')}</p>
                  <p className="text-sm text-[#475569] mt-2">
                    {tr(`Thank you, ${contactForm.name}. Your enquiry has been recorded under Dashboard → Enquiries.`)}
                  </p>
                  <button type="button" onClick={() => setContactSent(false)} className="mt-5 px-5 min-h-[42px] text-sm font-semibold border border-slate-300 rounded-xl">{tr('Send Another')}</button>
                </div>
              ) : (
                <form onSubmit={handleContactSubmit} className="bg-white border border-[var(--theme-border)] rounded-2xl p-5 sm:p-6 space-y-4">
                  {contactError && <p className="text-sm text-[#DC2626] bg-red-50 border border-red-200 rounded-xl px-4 py-2.5">{tr(contactError)}</p>}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block">
                      <span className="text-xs font-semibold text-[var(--theme-ink)]">{tr('Full Name *')}</span>
                      <input value={contactForm.name} onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })} className="mt-1 w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-xl" />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-[var(--theme-ink)]">{tr('Tuition Centre Name')}</span>
                      <input value={contactForm.centre} onChange={(e) => setContactForm({ ...contactForm, centre: e.target.value })} className="mt-1 w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-xl" />
                    </label>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block">
                      <span className="text-xs font-semibold text-[var(--theme-ink)]">{tr('Email *')}</span>
                      <input type="email" value={contactForm.email} onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })} className="mt-1 w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-xl" />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-[var(--theme-ink)]">{tr('Phone Number *')}</span>
                      <input placeholder="077 123 4567" value={contactForm.phone} onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })} className="mt-1 w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-xl" />
                    </label>
                  </div>
                  <label className="block">
                    <span className="text-xs font-semibold text-[var(--theme-ink)]">{tr('Message')}</span>
                    <textarea rows={4} value={contactForm.message} onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })} className="mt-1 w-full px-3 py-2.5 text-base sm:text-sm border border-slate-300 rounded-xl" />
                  </label>
                  <button type="submit" className="w-full sm:w-auto px-6 min-h-[46px] text-sm font-semibold rounded-xl theme-accent-btn">
                    {tr('Submit Enquiry')}
                  </button>
                </form>
              )}
            </section>
          </>
        )}

        {/* REQUEST DEMO */}
        {publicPage === 'request-demo' && (
          <>
            <section className="theme-sidebar text-white py-8 sm:py-12">
              <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">{tr('Request a Walkthrough')}</h1>
                <p className="mt-2 text-sm sm:text-base text-white/80">{tr('Submit your institute details for a tailored walkthrough or register your tuition centre account.')}</p>
              </div>
            </section>
            <section className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
              {demoSent ? (
                <div className="bg-white border border-[var(--theme-border)] rounded-2xl p-8 text-center">
                  <p className="text-lg font-bold text-[#15803D]">{tr('Request Saved')}</p>
                  <p className="text-sm text-[#475569] mt-2">
                    {tr(`Your request for ${demoForm.centre || 'your centre'} has been saved under Enquiries.`)}
                  </p>
                </div>
              ) : (
                <form onSubmit={handleDemoSubmit} className="bg-white border border-[var(--theme-border)] rounded-2xl p-5 sm:p-6 space-y-4">
                  {demoError && <p className="text-sm text-[#DC2626] bg-red-50 border border-red-200 rounded-xl px-4 py-2.5">{tr(demoError)}</p>}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block"><span className="text-xs font-semibold text-[var(--theme-ink)]">{tr('Your Name *')}</span><input value={demoForm.name} onChange={(e) => setDemoForm({ ...demoForm, name: e.target.value })} className="mt-1 w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-xl" /></label>
                    <label className="block"><span className="text-xs font-semibold text-[var(--theme-ink)]">{tr('Institute Name')}</span><input value={demoForm.centre} onChange={(e) => setDemoForm({ ...demoForm, centre: e.target.value })} className="mt-1 w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-xl" /></label>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block"><span className="text-xs font-semibold text-[var(--theme-ink)]">{tr('Email *')}</span><input type="email" value={demoForm.email} onChange={(e) => setDemoForm({ ...demoForm, email: e.target.value })} className="mt-1 w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-xl" /></label>
                    <label className="block"><span className="text-xs font-semibold text-[var(--theme-ink)]">{tr('Phone *')}</span><input value={demoForm.phone} onChange={(e) => setDemoForm({ ...demoForm, phone: e.target.value })} className="mt-1 w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-xl" /></label>
                  </div>
                  <label className="block">
                    <span className="text-xs font-semibold text-[var(--theme-ink)]">{tr('Estimated Student Volume')}</span>
                    <select value={demoForm.size} onChange={(e) => setDemoForm({ ...demoForm, size: e.target.value })} className="mt-1 w-full min-h-[44px] px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-xl bg-white">
                      <option value="Under 100 students">{tr('Under 100 students')}</option>
                      <option value="100–500 students">{tr('100–500 students')}</option>
                      <option value="500–2,000 students">{tr('500–2,000 students')}</option>
                      <option value="2,000+ students / Multi-branch">{tr('2,000+ students / Multi-branch')}</option>
                    </select>
                  </label>
                  <button type="submit" className="w-full sm:w-auto px-6 min-h-[46px] text-sm font-semibold rounded-xl theme-accent-btn">
                    {tr('Confirm Demo Request')}
                  </button>
                </form>
              )}
            </section>
          </>
        )}

        {/* FAQ PAGE */}
        {publicPage === 'faq' && (
          <>
            <section className="theme-sidebar text-white py-8 sm:py-12">
              <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">{tr('Frequently Asked Questions')}</h1>
              </div>
            </section>
            <section className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
              <div className="divide-y divide-slate-200 border-y border-slate-200">
                {FAQ_ITEMS.map((item, idx) => (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(openFaq === idx ? -1 : idx)}
                      aria-expanded={openFaq === idx}
                      className="w-full py-4 min-h-[52px] text-left flex items-center justify-between gap-4 hover:text-[var(--theme-accent-ink)]"
                    >
                      <span className="text-sm font-semibold text-[var(--theme-ink)]">{tr(item.q)}</span>
                      <ChevronDown className={`w-4 h-4 text-[#64748B] shrink-0 transition-transform ${openFaq === idx ? 'rotate-180' : ''}`} />
                    </button>
                    {openFaq === idx && <p className="pb-4 text-sm text-[#475569] leading-relaxed">{tr(item.a)}</p>}
                  </div>
                ))}
              </div>
            </section>
          </>
        )}

        {/* PRIVACY & TERMS */}
        {(publicPage === 'privacy' || publicPage === 'terms') && (
          <>
            <section className="theme-sidebar text-white py-8 sm:py-12">
              <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                  {publicPage === 'privacy' ? tr('Privacy Policy (Summary)') : tr('Terms & Conditions (Summary)')}
                </h1>
              </div>
            </section>
            <section className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-5">
              <p className="text-sm text-[#475569] leading-relaxed">
                {tr('MyClass stores only the records you enter for your tuition centre workspace. No fictional student profiles, phone numbers, payments, or attendance logs are preloaded.')}
              </p>
              <p className="text-sm text-[#475569] leading-relaxed">
                {tr('In production deployments, tenant data is strictly segregated per institute, password hashes and session tokens are managed server-side, QR smart cards store only opaque non-PII identifiers, and financial transactions require verification and audit reasons for revocation.')}
              </p>
            </section>
          </>
        )}
      </main>

      {/* CLEAN 4-COLUMN FOOTER */}
      <footer className="bg-white border-t border-[var(--theme-border)] mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-7 sm:gap-8">
            <div className="col-span-2 lg:col-span-1">
              <BrandLogo size="sm" />
              <p className="text-xs text-[#64748B] mt-3 leading-relaxed max-w-xs">
                {tr('One Platform. Complete Tuition Management. Built for tutors, academies, and tuition centres across Sri Lanka.')}
              </p>
              {(supportPhone || supportEmail) && (
                <div className="mt-3.5 space-y-1 text-xs text-[#475569]">
                  {supportPhone && <p className="font-mono-num">{supportPhone}</p>}
                  {supportEmail && <p className="truncate">{supportEmail}</p>}
                </div>
              )}
            </div>
            <div>
              <h3 className="text-xs font-bold text-[var(--theme-ink)] mb-3">{tr('Modules')}</h3>
              <ul className="space-y-2 text-xs text-[#64748B]">
                <li><button type="button" onClick={() => openFeatureGroup('Attendance')} className="hover:text-[var(--theme-accent-ink)]">{tr('QR Attendance')}</button></li>
                <li><button type="button" onClick={() => openFeatureGroup('Finance')} className="hover:text-[var(--theme-accent-ink)]">{tr('Fees & POS')}</button></li>
                <li><button type="button" onClick={() => openFeatureGroup('Students')} className="hover:text-[var(--theme-accent-ink)]">{tr('Students & IDs')}</button></li>
                <li><button type="button" onClick={() => openFeatureGroup('Learning')} className="hover:text-[var(--theme-accent-ink)]">{tr('Exams & LMS')}</button></li>
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-bold text-[var(--theme-ink)] mb-3">{tr('Product')}</h3>
              <ul className="space-y-2 text-xs text-[#64748B]">
                <li><button type="button" onClick={() => navigate('features')} className="hover:text-[var(--theme-accent-ink)]">{tr('All Features')}</button></li>
                <li><button type="button" onClick={() => navigate('solutions')} className="hover:text-[var(--theme-accent-ink)]">{tr('Solutions')}</button></li>
                <li><button type="button" onClick={() => navigate('pricing')} className="hover:text-[var(--theme-accent-ink)]">{tr('Pricing')}</button></li>
                <li><button type="button" onClick={() => navigate('how-it-works')} className="hover:text-[var(--theme-accent-ink)]">{tr('How It Works')}</button></li>
              </ul>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <h3 className="text-xs font-bold text-[var(--theme-ink)] mb-3">{tr('Support & Legal')}</h3>
              <ul className="space-y-2 text-xs text-[#64748B]">
                <li><button type="button" onClick={() => navigate('faq')} className="hover:text-[var(--theme-accent-ink)]">{tr('FAQ')}</button></li>
                <li><button type="button" onClick={() => navigate('contact')} className="hover:text-[var(--theme-accent-ink)]">{tr('Contact')}</button></li>
                <li><button type="button" onClick={() => navigate('request-demo')} className="hover:text-[var(--theme-accent-ink)]">{tr('Request Walkthrough')}</button></li>
                <li className="pt-1 flex gap-3">
                  <button type="button" onClick={() => navigate('privacy')} className="hover:text-[var(--theme-accent-ink)]">{tr('Privacy')}</button>
                  <button type="button" onClick={() => navigate('terms')} className="hover:text-[var(--theme-accent-ink)]">{tr('Terms')}</button>
                </li>
              </ul>
            </div>
          </div>
          <div className="mt-8 pt-5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#64748B]">
            <span>{tr('© 2026 MyClass. Built for tuition centres across Sri Lanka.')}</span>
            <LanguageToggle language={language} onChange={setLanguage} compact />
          </div>
        </div>
      </footer>
    </div>
  );
};
