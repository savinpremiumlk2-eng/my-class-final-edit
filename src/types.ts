export type Language = 'en' | 'si' | 'ta';

export type ThemeId = 'midnight' | 'sapphire' | 'emerald' | 'amber' | 'violet' | 'crimson' | 'ocean';
export type ThemePreference = 'auto' | ThemeId;

export type UserRole =
  | 'owner'
  | 'platform_admin'
  | 'teacher'
  | 'card_marker'
  | 'manager'
  | 'branch_manager'
  | 'receptionist'
  | 'cashier'
  | 'attendance_operator'
  | 'parent'
  | 'student';

export type AppArea =
  | 'public'
  | 'auth'
  | 'staff-login'
  | 'onboarding'
  | 'dashboard'
  | 'platform'
  | 'manager'
  | 'teacher'
  | 'card-marker'
  | 'portal'
  | 'platform-owner';

export type PublicPage =
  | 'home'
  | 'features'
  | 'solutions'
  | 'pricing'
  | 'how-it-works'
  | 'about'
  | 'contact'
  | 'faq'
  | 'privacy'
  | 'terms'
  | 'request-demo';

export type DashboardSection =
  | 'overview'
  | 'students'
  | 'student-profile'
  | 'cards'
  | 'scanner'
  | 'attendance'
  | 'sessions'
  | 'classes'
  | 'branches'
  | 'halls'
  | 'timetable'
  | 'teachers'
  | 'staff'
  | 'handovers'
  | 'fees'
  | 'invoices'
  | 'payments'
  | 'qr-payment'
  | 'pos'
  | 'receipts'
  | 'expenses'
  | 'payouts'
  | 'examinations'
  | 'mcq'
  | 'question-bank'
  | 'results'
  | 'materials'
  | 'videos'
  | 'assignments'
  | 'online-classes'
  | 'communication'
  | 'templates'
  | 'delivery-logs'
  | 'website-builder'
  | 'enquiries'
  | 'analytics'
  | 'company-billing'
  | 'settings';

export type PlatformSection =
  | 'overview'
  | 'centres'
  | 'requests'
  | 'subscriptions'
  | 'plans'
  | 'revenue'
  | 'company-payments'
  | 'announcements'
  | 'monitoring'
  | 'audit'
  | 'settings';

export type TeacherSection =
  | 'overview'
  | 'attendance'
  | 'payments'
  | 'classes'
  | 'students'
  | 'timetable'
  | 'exams'
  | 'materials'
  | 'assignments'
  | 'online-classes'
  | 'settings';

export type PortalSection =
  | 'overview'
  | 'digital-id'
  | 'classes'
  | 'timetable'
  | 'attendance'
  | 'payments'
  | 'results'
  | 'materials'
  | 'assignments'
  | 'online-classes'
  | 'notifications'
  | 'settings';

export interface Branch {
  id: string;
  code?: string;
  name: string;
  city: string;
  address: string;
  phone: string;
  managerName: string;
  status: 'active' | 'inactive';
}

export interface Hall {
  id: string;
  branchId: string;
  name: string;
  capacity: number;
  hasAc: boolean;
  rentalPerMonth: number;
  facilities: string;
}

export interface Subject {
  id: string;
  name: string;
  code: string;
  stream: string;
}

export interface ClassItem {
  id: string;
  title: string;
  subject: string;
  grade: string;
  teacherId: string;
  branchId: string;
  hallId: string;
  mode: 'Physical' | 'Online' | 'Hybrid';
  session: 'Morning' | 'Afternoon' | 'Evening';
  dayOfWeek: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday';
  startTime: string;
  endTime: string;
  monthlyFee: number;
  capacity: number;
  enrolledCount: number;
  type: 'Regular' | 'Revision' | 'Seminar';
  status: 'active' | 'inactive' | 'completed';
  description: string;
  startDate: string;
  announcement?: string;
}

export interface Teacher {
  id: string;
  name: string;
  email: string;
  phone: string;
  qualifications: string;
  subjects: string[];
  grades: string[];
  branchIds: string[];
  photoUrl: string;
  commissionType: 'percentage' | 'fixed' | 'per_student' | 'per_session';
  commissionValue: number;
  attendanceRate: number;
  status: 'active' | 'on_leave';
  joinedDate: string;
}

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: 'Institution Owner' | 'Branch Manager' | 'Administrator' | 'Receptionist' | 'Cashier' | 'Attendance Operator' | 'Academic Coordinator' | 'Accountant';
  branchId: string;
  status: 'active' | 'suspended';
  lastLogin: string;
  permissions: {
    students: boolean;
    attendance: boolean;
    finance: boolean;
    academics: boolean;
    communication: boolean;
    settings: boolean;
    viewOnly: boolean;
  };
}

export interface StudentGatePass {
  id: string;
  studentId: string;
  passType: 'one_day' | 'one_week' | 'one_month' | 'custom';
  label: string;
  classId?: string;
  validFrom: string;
  validUntil: string;
  reason: string;
  issuedBy: string;
  issuedAt: string;
  status: 'active' | 'revoked';
  revokedAt?: string;
  revokedBy?: string;
  revokeReason?: string;
}

export interface Student {
  id: string;
  name: string;
  photoUrl: string;
  dob: string;
  school: string;
  grade: string;
  address: string;
  phone: string;
  parentName: string;
  parentPhone: string;
  parentEmail: string;
  emergencyContact: string;
  branchId: string;
  enrolledClassIds: string[];
  registrationDate: string;
  status: 'active' | 'suspended' | 'withdrawn' | 'inactive';
  cardToken: string;
  cardStatus: 'active' | 'deactivated' | 'lost' | 'expired';
  cardExpiry: string;
  scholarshipDiscountPercent: number;
  freeCard: boolean;
  rfidTag?: string;
  documents: string[];
  notes?: string;
  gatePasses?: StudentGatePass[];
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  classId: string;
  date: string;
  time: string;
  status: 'present' | 'late' | 'absent' | 'excused';
  method: 'QR' | 'Barcode' | 'RFID' | 'NFC' | 'Manual' | 'Online';
  station: string;
  checkOutTime?: string;
  note?: string;
}

export interface AttendanceSession {
  id: string;
  classId: string;
  date: string;
  startTime: string;
  endTime: string;
  operatorName: string;
  presentCount: number;
  lateCount: number;
  absentCount: number;
  status: 'open' | 'closed';
}

export interface FeePlan {
  id: string;
  name: string;
  category: 'Monthly' | 'Weekly' | 'Daily' | 'Admission' | 'Registration' | 'Exam' | 'Tute' | 'AC' | 'Hall' | 'Seminar' | 'Revision' | 'One-Time';
  amount: number;
  description: string;
  classId?: string;
  active: boolean;
}

export interface Invoice {
  id: string;
  studentId: string;
  classId?: string;
  title: string;
  category: FeePlan['category'];
  month: string;
  amount: number;
  discount: number;
  paidAmount: number;
  dueDate: string;
  status: 'paid' | 'partial' | 'unpaid' | 'overdue' | 'waived' | 'revoked';
  revokedAt?: string;
  revokedBy?: string;
  revokeReason?: string;
}

export interface Payment {
  id: string;
  receiptNo: string;
  studentId: string;
  invoiceId?: string;
  classId?: string;
  category: string;
  month: string;
  amount: number;
  discount: number;
  method: 'Cash' | 'Bank Transfer' | 'Card' | 'Online Gateway' | 'Split';
  status: 'completed' | 'refunded' | 'pending_verification';
  cashierName: string;
  branchId: string;
  date: string;
  time: string;
  note?: string;
  referenceNo?: string;
  verifiedBy?: string;
  revokedAt?: string;
  revokedBy?: string;
  revokeReason?: string;
}

export interface Expense {
  id: string;
  title: string;
  category: 'Hall Rental' | 'Utilities' | 'Printing & Tutes' | 'Staff Salary' | 'Marketing' | 'Equipment' | 'Other';
  branchId: string;
  amount: number;
  date: string;
  paidTo: string;
  status: 'paid' | 'pending';
}

export interface Exam {
  id: string;
  title: string;
  classId: string;
  type: 'Class Test' | 'Monthly' | 'Term' | 'Model' | 'Revision' | 'Practical';
  date: string;
  maxMarks: number;
  durationMinutes: number;
  negativeMarking: number;
  status: 'scheduled' | 'completed' | 'published';
}

export interface ExamResult {
  id: string;
  examId: string;
  studentId: string;
  marks: number;
  maxMarks: number;
  remarks?: string;
}

export interface McqQuestion {
  id: string;
  subject: string;
  topic: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  question: string;
  options: string[];
  correctIndex: number;
  marks: number;
  explanation: string;
}

export interface LearningMaterial {
  id: string;
  title: string;
  classId: string;
  topic: string;
  type: 'PDF' | 'Past Paper' | 'Worksheet' | 'Video' | 'Audio' | 'Presentation';
  sizeOrDuration: string;
  publishDate: string;
  downloadAllowed: boolean;
  completions: number;
  url?: string;
  description: string;
}

export interface Assignment {
  id: string;
  title: string;
  classId: string;
  dueDate: string;
  maxMarks: number;
  submissionsCount: number;
  totalStudents: number;
  status: 'open' | 'grading' | 'closed';
  description: string;
}

export interface OnlineClassSession {
  id: string;
  title: string;
  classId: string;
  platform: 'Zoom' | 'Google Meet';
  date: string;
  startTime: string;
  durationMinutes: number;
  meetingLink: string;
  recordedLink?: string;
  attendeesCount: number;
  status: 'upcoming' | 'live' | 'recorded';
}

export interface NotificationTemplate {
  id: string;
  name: string;
  channel: 'SMS' | 'WhatsApp' | 'Email' | 'In-App';
  category: 'Arrival' | 'Absence' | 'Payment' | 'Reminder' | 'Cancellation' | 'Results' | 'Material';
  language: Language;
  body: string;
}

export interface DeliveryLog {
  id: string;
  channel: 'SMS' | 'WhatsApp' | 'Email' | 'In-App';
  recipient: string;
  studentName?: string;
  category: string;
  language: Language;
  message: string;
  status: 'simulated_sent' | 'simulated_delivered' | 'failed';
  timestamp: string;
}

export interface Enquiry {
  id: string;
  studentName: string;
  parentName: string;
  phone: string;
  grade: string;
  interestedClass: string;
  branchId: string;
  source: 'Public Website' | 'WhatsApp' | 'Walk-in' | 'Referral';
  status: 'new' | 'contacted' | 'admitted' | 'closed';
  date: string;
  notes: string;
}

export interface CentreTenant {
  id: string;
  institutionCode?: string;
  name: string;
  ownerName: string;
  email: string;
  phone: string;
  province: string;
  district: string;
  planId: string;
  billingCycle?: 'monthly' | 'annual';
  status: 'active' | 'trial' | 'pending' | 'hold' | 'suspended';
  studentsCount: number;
  teachersCount: number;
  branchesCount: number;
  monthlyFee: number;
  renewalDate: string;
  storageUsedGb: number;
  smsUsed: number;
  joinedDate: string;
}

export interface PlatformSupportConfig {
  phone: string;
  whatsapp: string;
  email: string;
  note: string;
}

export type StaffRole = 'manager' | 'teacher' | 'card_marker';

export interface StaffDevice {
  deviceId: string;
  label: string;
  status: 'approved' | 'pending' | 'blocked';
  requestCode?: string;
  firstSeenAt: string;
  lastSeenAt: string;
  lastIp?: string;
}

export interface StaffSecurityLog {
  id: string;
  institutionKey: string;
  accountId?: string;
  username: string;
  role: string;
  event:
    | 'LOGIN_OK'
    | 'LOGIN_FAILED'
    | 'ACCOUNT_LOCKED'
    | 'ACCOUNT_UNLOCKED'
    | 'DEVICE_PENDING'
    | 'DEVICE_APPROVED'
    | 'DEVICE_BLOCKED'
    | 'OUTSIDE_SHIFT'
    | 'PIN_CHANGED'
    | 'ACCOUNT_CREATED'
    | 'ACCOUNT_DISABLED'
    | 'STUDENT_ADDED'
    | 'CLASS_ADDED'
    | 'TEACHER_ADDED'
    | 'PAYMENT_COLLECTED';
  detail: string;
  deviceLabel?: string;
  ip?: string;
  timestamp: string;
}

export interface StaffAccount {
  id: string;
  institutionKey: string;
  username: string;
  displayName: string;
  role: StaffRole;
  teacherId?: string;
  assignedClassIds: string[];
  branchId?: string;
  phone?: string;
  status: 'active' | 'disabled';
  preferredTheme?: ThemePreference;
  preferredLanguage?: Language;
  deviceLockEnabled?: boolean;
  approvedDevices?: StaffDevice[];
  allowedStartTime?: string;
  allowedEndTime?: string;
  failedAttempts?: number;
  lockedUntil?: string | null;
  lastLoginAt?: string | null;
  lastLoginDevice?: string | null;
  createdAt: string;
}

export interface CashHandover {
  id: string;
  markerAccountId: string;
  markerName: string;
  date: string;
  openedAt: string;
  closedAt: string;
  totalCash: number;
  receiptCount: number;
  classBreakdown: Array<{
    classId: string;
    classTitle: string;
    count: number;
    subtotal: number;
  }>;
  notes?: string;
}

export interface SaasPlan {
  id: string;
  name: string;
  audience: string;
  monthlyPriceLabel: string;
  yearlyPriceLabel: string;
  monthlyPriceValue: number;
  yearlyPriceValue: number;
  monthlyEnabled?: boolean;
  annualEnabled?: boolean;
  active?: boolean;
  trialDays: number;
  studentLimit: number;
  teacherLimit: number;
  branchLimit: number;
  storageGb: number;
  smsAllowance: number;
  highlighted?: boolean;
  features: string[];
}

export interface PlatformBillingConfig {
  monthlySubscriptionsEnabled: boolean;
  annualSubscriptionsEnabled: boolean;
  bankName?: string;
  bankBranch?: string;
  accountName?: string;
  accountNumber?: string;
  paymentInstructions?: string;
  reminderDaysBefore?: number;
  restrictAfterDays?: number;
  suspendAfterDays?: number;
}

export type SubscriptionSubmissionStatus = 'pending' | 'approved' | 'rejected';

export interface SubscriptionPaymentSubmission {
  id: string;
  centreId: string;
  institutionCode: string;
  institutionName: string;
  ownerEmail: string;
  planId: string;
  planName: string;
  billingCycle: 'monthly' | 'annual';
  billingMonth: string; // YYYY-MM
  amount: number;
  paymentDate: string; // YYYY-MM-DD
  method: 'Bank Transfer' | 'Cash Deposit' | 'Online Transfer' | 'Other';
  referenceNo: string;
  note?: string;
  receiptFileName: string;
  receiptMimeType: string;
  receiptSizeBytes: number;
  hasReceipt: boolean;
  status: SubscriptionSubmissionStatus;
  submittedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  rejectionReason?: string;
  approvedRenewalDate?: string;
}

export interface PaymentReminder {
  id: string;
  centreId: string;
  title: string;
  message: string;
  dueDate: string;
  createdBy: 'platform' | 'owner';
  createdAt: string;
  acknowledgedAt?: string;
}

export interface OwnerReminderPreferences {
  enabled: boolean;
  daysBefore: number;
  emailNote?: string;
}

export interface OwnerBillingOverview {
  found: boolean;
  centre?: CentreTenant & { reminderPrefs?: OwnerReminderPreferences };
  planName?: string;
  expectedAmount: number;
  evaluation: import('./utils/billing').BillingEvaluation;
  billingConfig: PlatformBillingConfig;
  supportConfig: PlatformSupportConfig;
  submissions: SubscriptionPaymentSubmission[];
  reminders: PaymentReminder[];
  pendingSubmissionCount: number;
}

export interface AuditLog {
  id: string;
  actor: string;
  role: string;
  action: string;
  target: string;
  timestamp: string;
}

export interface PublicSiteConfig {
  slug: string;
  instituteName: string;
  tagline: string;
  about: string;
  primaryColor: string;
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  seoTitle: string;
  seoDescription: string;
  showTimetable: boolean;
  showTeachers: boolean;
  showEnquiryForm: boolean;
  announcement: string;
}

export type StudentIdFormat =
  | 'mc_prefix_seq'
  | 'prefix_seq'
  | 'prefix_year_seq'
  | 'mc_year_seq'
  | 'year_seq'
  | 'plain_seq';

export interface StudentIdStyleConfig {
  format: StudentIdFormat;
  digits: number;
  separator: '-' | '/' | '';
  startNumber: number;
}

export interface CentreSettings {
  name: string;
  tagline: string;
  email: string;
  phone: string;
  address: string;
  province: string;
  district: string;
  currency: string;
  timezone: string;
  academicYear: string;
  receiptFooter: string;
  defaultReceiptFormat: '58mm' | '80mm' | 'A4';
  smsArrivalEnabled: boolean;
  smsPaymentEnabled: boolean;
  whatsappEnabled: boolean;
  emailEnabled: boolean;
  duplicateScanMinutes: number;
  allowUnpaidAttendance: boolean;
  openingCashFloat: number;
  institutionCode?: string;
  studentIdPrefix?: string;
  studentIdStyle?: StudentIdStyleConfig;
  studentCardTheme?: 'navy' | 'blue' | 'slate' | 'teal';
  preferredLanguage?: Language;
  preferredTheme?: ThemePreference;
  scanSoundMuted?: boolean;
  autoPrintReceipts?: boolean;
  markAttendanceOnPayment?: boolean;
}

export interface AppDatabase {
  isDemoData: boolean;
  settings: CentreSettings;
  publicSite: PublicSiteConfig;
  branches: Branch[];
  halls: Hall[];
  subjects: Subject[];
  classes: ClassItem[];
  teachers: Teacher[];
  staff: StaffMember[];
  students: Student[];
  attendance: AttendanceRecord[];
  sessions: AttendanceSession[];
  feePlans: FeePlan[];
  invoices: Invoice[];
  payments: Payment[];
  expenses: Expense[];
  cashHandovers: CashHandover[];
  exams: Exam[];
  results: ExamResult[];
  questionBank: McqQuestion[];
  materials: LearningMaterial[];
  assignments: Assignment[];
  onlineClasses: OnlineClassSession[];
  templates: NotificationTemplate[];
  deliveryLogs: DeliveryLog[];
  enquiries: Enquiry[];
  centres: CentreTenant[];
  saasPlans: SaasPlan[];
  auditLogs: AuditLog[];
  platformAnnouncements: { id: string; title: string; body: string; audience: string; date: string }[];
}
