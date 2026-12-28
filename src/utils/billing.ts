import type { DashboardSection } from '../types';

export const BILLING_RESTRICT_AFTER_DAYS = 15;
export const BILLING_SUSPEND_AFTER_DAYS = 25;
export const DEFAULT_REMINDER_DAYS_BEFORE = 7;

export type BillingAccessTier =
  | 'good'
  | 'due_soon'
  | 'due_today'
  | 'overdue_reminder'
  | 'restricted'
  | 'suspended_overdue'
  | 'manual_hold';

export interface BillingEvaluation {
  tier: BillingAccessTier;
  dueDate: string;
  today: string;
  daysUntilDue: number;
  daysOverdue: number;
  daysUntilRestriction: number;
  daysUntilSuspension: number;
  restrictAfterDays: number;
  suspendAfterDays: number;
  reminderDaysBefore: number;
  shouldRemind: boolean;
  isRestricted: boolean;
  isSuspendedOverdue: boolean;
  isManualHold: boolean;
  label: string;
  summary: string;
}

/** Sections an Institution Owner can still use during temporary Day 15–25 restriction */
export const RESTRICTED_ALLOWED_OWNER_SECTIONS: ReadonlySet<DashboardSection> = new Set<DashboardSection>([
  'scanner',
  'attendance',
  'sessions',
  'qr-payment',
  'pos',
  'payments',
  'receipts',
  'handovers',
  'company-billing',
]);

export function isSectionAllowedDuringRestriction(section: DashboardSection): boolean {
  return RESTRICTED_ALLOWED_OWNER_SECTIONS.has(section);
}

/** Current date in Sri Lanka (Asia/Colombo, UTC+05:30) as YYYY-MM-DD */
export function getSriLankaTodayIso(now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Colombo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    const colomboMs = now.getTime() + 5.5 * 60 * 60 * 1000;
    return new Date(colomboMs).toISOString().slice(0, 10);
  }
}

export function isValidIsoDate(value?: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Whole day difference (target - base), positive if target is in the future */
export function diffIsoDays(baseIso: string, targetIso: string): number {
  const [by, bm, bd] = baseIso.split('-').map(Number);
  const [ty, tm, td] = targetIso.split('-').map(Number);
  const baseMs = Date.UTC(by, bm - 1, bd);
  const targetMs = Date.UTC(ty, tm - 1, td);
  return Math.round((targetMs - baseMs) / 86_400_000);
}

/** Adds months safely clamping to the last day of the destination month */
export function addMonthsIso(isoDate: string, months: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const targetMonthIndex = m - 1 + months;
  const destYear = y + Math.floor(targetMonthIndex / 12);
  const destMonth = ((targetMonthIndex % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(destYear, destMonth + 1, 0)).getUTCDate();
  const destDay = Math.min(d, lastDay);
  const mm = String(destMonth + 1).padStart(2, '0');
  const dd = String(destDay).padStart(2, '0');
  return `${destYear}-${mm}-${dd}`;
}

export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function computeNextRenewalDate(
  currentDueDate: string | undefined,
  cycle: 'monthly' | 'annual',
  todayIso: string = getSriLankaTodayIso(),
): string {
  const validToday = isValidIsoDate(todayIso) ? todayIso : getSriLankaTodayIso();
  const months = cycle === 'annual' ? 12 : 1;
  if (!isValidIsoDate(currentDueDate)) {
    return addMonthsIso(validToday, months);
  }
  const daysOverdue = Math.max(0, -diffIsoDays(validToday, currentDueDate));
  const base = daysOverdue <= 45 ? currentDueDate : validToday;
  const candidate = addMonthsIso(base, months);
  // Ensure the approved renewal date moves into the future
  return diffIsoDays(validToday, candidate) <= 0 ? addMonthsIso(validToday, months) : candidate;
}

export function getBillingMonthFromDate(isoDate: string): string {
  return isValidIsoDate(isoDate) ? isoDate.slice(0, 7) : getSriLankaTodayIso().slice(0, 7);
}

export interface EvaluateBillingParams {
  status?: 'active' | 'trial' | 'pending' | 'hold' | 'suspended';
  renewalDate?: string;
  reminderDaysBefore?: number;
  restrictAfterDays?: number;
  suspendAfterDays?: number;
  todayIso?: string;
}

export function evaluateInstitutionBilling(params: EvaluateBillingParams): BillingEvaluation {
  const today = isValidIsoDate(params.todayIso) ? params.todayIso : getSriLankaTodayIso();
  const dueDate = isValidIsoDate(params.renewalDate) ? params.renewalDate : today;
  const reminderDaysBefore = Math.max(1, Math.min(30, Math.round(params.reminderDaysBefore ?? DEFAULT_REMINDER_DAYS_BEFORE)));
  const restrictAfterDays = Math.max(1, Math.min(60, Math.round(params.restrictAfterDays ?? BILLING_RESTRICT_AFTER_DAYS)));
  const suspendAfterDays = Math.max(
    restrictAfterDays + 1,
    Math.min(120, Math.round(params.suspendAfterDays ?? BILLING_SUSPEND_AFTER_DAYS)),
  );

  const daysUntilDue = diffIsoDays(today, dueDate);
  const daysOverdue = Math.max(0, -daysUntilDue);
  const daysUntilRestriction = Math.max(0, restrictAfterDays - daysOverdue);
  const daysUntilSuspension = Math.max(0, suspendAfterDays - daysOverdue);

  if (params.status === 'pending' || params.status === 'hold' || params.status === 'suspended') {
    return {
      tier: 'manual_hold',
      dueDate,
      today,
      daysUntilDue,
      daysOverdue,
      daysUntilRestriction,
      daysUntilSuspension,
      restrictAfterDays,
      suspendAfterDays,
      reminderDaysBefore,
      shouldRemind: true,
      isRestricted: false,
      isSuspendedOverdue: false,
      isManualHold: true,
      label:
        params.status === 'pending'
          ? 'Waiting for Activation'
          : params.status === 'hold'
          ? 'Account On Hold'
          : 'Account Suspended',
      summary: 'Your account is currently held by the Platform Owner.',
    };
  }

  if (daysOverdue > suspendAfterDays) {
    return {
      tier: 'suspended_overdue',
      dueDate,
      today,
      daysUntilDue,
      daysOverdue,
      daysUntilRestriction: 0,
      daysUntilSuspension: 0,
      restrictAfterDays,
      suspendAfterDays,
      reminderDaysBefore,
      shouldRemind: true,
      isRestricted: true,
      isSuspendedOverdue: true,
      isManualHold: false,
      label: 'Suspended (Overdue)',
      summary: `Monthly payment is ${daysOverdue} days overdue (passed the ${suspendAfterDays}-day grace limit). Upload your payment receipt to reactivate.`,
    };
  }

  if (daysOverdue >= restrictAfterDays) {
    return {
      tier: 'restricted',
      dueDate,
      today,
      daysUntilDue,
      daysOverdue,
      daysUntilRestriction: 0,
      daysUntilSuspension,
      restrictAfterDays,
      suspendAfterDays,
      reminderDaysBefore,
      shouldRemind: true,
      isRestricted: true,
      isSuspendedOverdue: false,
      isManualHold: false,
      label: 'Restricted (Attendance & Payments Only)',
      summary: `Payment is ${daysOverdue} days overdue. Only attendance marking, payment processing, and receipt upload are allowed until day ${suspendAfterDays}.`,
    };
  }

  if (daysOverdue >= 1) {
    return {
      tier: 'overdue_reminder',
      dueDate,
      today,
      daysUntilDue,
      daysOverdue,
      daysUntilRestriction,
      daysUntilSuspension,
      restrictAfterDays,
      suspendAfterDays,
      reminderDaysBefore,
      shouldRemind: true,
      isRestricted: false,
      isSuspendedOverdue: false,
      isManualHold: false,
      label: `Overdue (${daysOverdue}d)`,
      summary: `Monthly payment is ${daysOverdue} day${daysOverdue === 1 ? '' : 's'} overdue. Temporary restriction starts in ${daysUntilRestriction} day${daysUntilRestriction === 1 ? '' : 's'}.`,
    };
  }

  if (daysUntilDue === 0) {
    return {
      tier: 'due_today',
      dueDate,
      today,
      daysUntilDue: 0,
      daysOverdue: 0,
      daysUntilRestriction: restrictAfterDays,
      daysUntilSuspension: suspendAfterDays,
      restrictAfterDays,
      suspendAfterDays,
      reminderDaysBefore,
      shouldRemind: true,
      isRestricted: false,
      isSuspendedOverdue: false,
      isManualHold: false,
      label: 'Due Today',
      summary: 'Your monthly subscription payment is due today. Upload your transfer receipt to avoid reminders.',
    };
  }

  if (daysUntilDue <= reminderDaysBefore) {
    return {
      tier: 'due_soon',
      dueDate,
      today,
      daysUntilDue,
      daysOverdue: 0,
      daysUntilRestriction: restrictAfterDays + daysUntilDue,
      daysUntilSuspension: suspendAfterDays + daysUntilDue,
      restrictAfterDays,
      suspendAfterDays,
      reminderDaysBefore,
      shouldRemind: true,
      isRestricted: false,
      isSuspendedOverdue: false,
      isManualHold: false,
      label: `Due in ${daysUntilDue}d`,
      summary: `Your monthly subscription payment is due in ${daysUntilDue} day${daysUntilDue === 1 ? '' : 's'} (${dueDate}).`,
    };
  }

  return {
    tier: 'good',
    dueDate,
    today,
    daysUntilDue,
    daysOverdue: 0,
    daysUntilRestriction: restrictAfterDays + daysUntilDue,
    daysUntilSuspension: suspendAfterDays + daysUntilDue,
    restrictAfterDays,
    suspendAfterDays,
    reminderDaysBefore,
    shouldRemind: false,
    isRestricted: false,
    isSuspendedOverdue: false,
    isManualHold: false,
    label: 'Up to Date',
    summary: `Next monthly payment due on ${dueDate} (${daysUntilDue} days remaining).`,
  };
}
