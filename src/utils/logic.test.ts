import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveActiveTheme } from './themes';
import { tr } from '../data/translations';
import {
  formatLkr,
  calculateAttendancePercentage,
  checkDuplicateAttendance,
  checkDuplicateMonthlyPayment,
  isStudentEnrolledInClass,
  getSriLankaDate,
  getSriLankaTime,
  getSriLankaMonth,
  getSriLankaClock,
  calculateMcqScore,
  calculateGrade,
  calculateLecturerPayout,
  detectTimetableConflict,
  calculateInvoiceBalance,
  deriveInvoiceStatus,
  generateStudentId,
  generateInstitutionCode,
  deriveInstitutionIdPrefix,
  generateBranchStudentId,
  extractStudentIdNumber,
  getNextStudentSequence,
  generateUniqueStudentId,
  findDuplicateStudentGroups,
  generateSecureCardToken,
  validateSriLankanPhone,
  normalizeSriLankanPhone,
  findActiveGatePass,
  validateEmail,
  csvEscape,
  detectUserRoleFromCredentials,
} from './logic';

test('formatLkr formats Sri Lankan Rupee amounts properly', () => {
  assert.equal(formatLkr(2500), 'Rs. 2,500');
  assert.equal(formatLkr(125000), 'Rs. 125,000');
  assert.equal(formatLkr(0), 'Rs. 0');
  assert.equal(formatLkr(-1500), '-Rs. 1,500');
});

test('calculateAttendancePercentage counts present and late as attended', () => {
  const records = [
    { status: 'present' as const },
    { status: 'late' as const },
    { status: 'absent' as const },
    { status: 'present' as const },
  ];
  assert.equal(calculateAttendancePercentage(records), 75);
  assert.equal(calculateAttendancePercentage([]), 0);
});

test('checkDuplicateAttendance detects same student, class, and date', () => {
  const existing = [{ studentId: 'MC-2026-001', classId: 'cls-1', date: '2026-12-23' }];
  assert.equal(checkDuplicateAttendance(existing, 'MC-2026-001', 'cls-1', '2026-12-23'), true);
  assert.equal(checkDuplicateAttendance(existing, 'MC-2026-001', 'cls-2', '2026-12-23'), false);
  assert.equal(checkDuplicateAttendance(existing, 'MC-2026-002', 'cls-1', '2026-12-23'), false);
});

test('calculateMcqScore handles negative marking and unanswered items', () => {
  const qs = [
    { id: 'q1', correctIndex: 1, marks: 2 },
    { id: 'q2', correctIndex: 0, marks: 2 },
    { id: 'q3', correctIndex: 3, marks: 2 },
  ];
  const result = calculateMcqScore(qs, { q1: 1, q2: 2 }, 0.5);
  assert.equal(result.correctCount, 1);
  assert.equal(result.wrongCount, 1);
  assert.equal(result.unansweredCount, 1);
  assert.equal(result.rawScore, 2);
  assert.equal(result.finalScore, 1.5);
  assert.equal(result.maxScore, 6);
  assert.equal(result.percentage, 25);
});

test('calculateGrade returns Sri Lankan band labels', () => {
  assert.equal(calculateGrade(82).grade, 'A');
  assert.equal(calculateGrade(68).grade, 'B');
  assert.equal(calculateGrade(56).grade, 'C');
  assert.equal(calculateGrade(40).grade, 'S');
  assert.equal(calculateGrade(22).grade, 'W');
});

test('calculateLecturerPayout computes all four commission modes', () => {
  const params = { collectedRevenue: 100000, studentCount: 40, sessionsConducted: 8 };
  assert.equal(calculateLecturerPayout({ commissionType: 'percentage', commissionValue: 70 }, params), 70000);
  assert.equal(calculateLecturerPayout({ commissionType: 'fixed', commissionValue: 45000 }, params), 45000);
  assert.equal(calculateLecturerPayout({ commissionType: 'per_student', commissionValue: 1200 }, params), 48000);
  assert.equal(calculateLecturerPayout({ commissionType: 'per_session', commissionValue: 5500 }, params), 44000);
});

test('detectTimetableConflict flags overlapping hall or teacher slots', () => {
  const existing = [
    {
      id: 'cls-1',
      title: 'Grade 10 Maths',
      dayOfWeek: 'Saturday' as const,
      startTime: '08:00',
      endTime: '10:00',
      hallId: 'hall-1',
      teacherId: 'tch-1',
      status: 'active' as const,
    },
  ];
  const hallConflict = detectTimetableConflict(existing, {
    id: 'cls-2',
    dayOfWeek: 'Saturday',
    startTime: '09:30',
    endTime: '11:30',
    hallId: 'hall-1',
    teacherId: 'tch-2',
  });
  assert.equal(hallConflict.length, 1);
  assert.equal(hallConflict[0].reason, 'Hall');

  const noConflict = detectTimetableConflict(existing, {
    id: 'cls-3',
    dayOfWeek: 'Saturday',
    startTime: '10:00',
    endTime: '12:00',
    hallId: 'hall-1',
    teacherId: 'tch-1',
  });
  assert.equal(noConflict.length, 0);
});

test('invoice balance and status derive accurately', () => {
  assert.equal(calculateInvoiceBalance({ amount: 2500, discount: 500, paidAmount: 1000 }), 1000);
  assert.equal(deriveInvoiceStatus(2500, 0, 2500), 'paid');
  assert.equal(deriveInvoiceStatus(2500, 0, 1000), 'partial');
  assert.equal(deriveInvoiceStatus(2500, 2500, 0), 'waived');
  assert.equal(deriveInvoiceStatus(2500, 0, 0, true), 'overdue');
  assert.equal(deriveInvoiceStatus(2500, 0, 0, false), 'unpaid');
});

test('student ID, card token, CSV, and validators behave safely', () => {
  assert.equal(generateStudentId(13, 2026), 'MC-2026-014');
  assert.match(generateSecureCardToken('QRK'), /^QRK-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.equal(validateSriLankanPhone('077 123 4567'), true);
  assert.equal(validateSriLankanPhone('+94 71 987 6543'), true);
  assert.equal(validateSriLankanPhone('12345'), false);
  assert.equal(validateEmail('owner@myclass.lk'), true);
  assert.equal(validateEmail('not-an-email'), false);
  assert.equal(csvEscape('Colombo, Sri Lanka'), '"Colombo, Sri Lanka"');
});

test('resolveActiveTheme assigns distinct themes per page/dashboard and honors manual override', () => {
  assert.equal(resolveActiveTheme('auto', 'public', 'home', 'overview'), 'sapphire');
  assert.equal(resolveActiveTheme('auto', 'public', 'features', 'overview'), 'violet');
  assert.equal(resolveActiveTheme('auto', 'public', 'solutions', 'overview'), 'emerald');
  assert.equal(resolveActiveTheme('auto', 'public', 'pricing', 'overview'), 'amber');
  assert.equal(resolveActiveTheme('auto', 'public', 'contact', 'overview'), 'crimson');
  assert.equal(resolveActiveTheme('auto', 'teacher', 'home', 'overview'), 'emerald');
  assert.equal(resolveActiveTheme('auto', 'portal', 'home', 'overview'), 'amber');
  assert.equal(resolveActiveTheme('auto', 'platform-owner', 'home', 'overview'), 'crimson');
  assert.equal(resolveActiveTheme('auto', 'dashboard', 'home', 'overview'), 'violet');
  assert.equal(resolveActiveTheme('auto', 'dashboard', 'home', 'pos'), 'emerald');
  assert.equal(resolveActiveTheme('ocean', 'dashboard', 'home', 'overview'), 'ocean');
});

test('tr translates static keys and dynamic patterns into Sinhala', () => {
  assert.equal(tr('Dashboard Overview', 'si'), 'පාලන පුවරු සාරාංශය');
  assert.equal(tr('Centre Settings & Integrations', 'si'), 'ආයතන සැකසුම් සහ ඒකාබද්ධ කිරීම්');
  assert.equal(tr('Grade 11', 'si'), '11 ශ්‍රේණිය');
  assert.equal(tr('3 active classes', 'si'), 'සක්‍රිය පන්ති 3');
  assert.equal(tr('Showing 1–10 of 24', 'si'), 'මුළු 24 න් 1–10 පෙන්වයි');
  assert.equal(tr('Dashboard Overview', 'en'), 'Dashboard Overview');
});

test('detectUserRoleFromCredentials accurately identifies roles', () => {
  assert.equal(detectUserRoleFromCredentials('savin@owner.com'), 'platform_owner');
  assert.equal(detectUserRoleFromCredentials('Savin@owner.com'), 'platform_owner');
  assert.notEqual(detectUserRoleFromCredentials('Savin@321'), 'platform_owner');
  assert.notEqual(detectUserRoleFromCredentials('savinnekshadewasingha@gmail.com'), 'platform_owner');
  assert.notEqual(detectUserRoleFromCredentials('owner'), 'platform_owner');
  assert.notEqual(detectUserRoleFromCredentials('platform_admin'), 'platform_owner');
  assert.notEqual(detectUserRoleFromCredentials('0718882359'), 'platform_owner');
  assert.equal(detectUserRoleFromCredentials('teacher@institute.lk'), 'teacher');
  assert.equal(detectUserRoleFromCredentials('kamal.lecturer@gmail.com'), 'teacher');
  assert.equal(detectUserRoleFromCredentials('cardmarker@institute.lk'), 'card_marker');
  assert.equal(detectUserRoleFromCredentials('scanner_gate1@gmail.com'), 'card_marker');
  assert.equal(detectUserRoleFromCredentials('master@institute.lk'), 'institution');
  assert.equal(detectUserRoleFromCredentials('director@academy.lk'), 'institution');
  assert.equal(detectUserRoleFromCredentials('savinpremium.lk@gmail.com'), 'institution');
});

test('auto-assigned Institute ID drives generated Student IDs', () => {
  const code = generateInstitutionCode('Wisdom Academy');
  assert.match(code, /^WISD-\d{4}$/);
  assert.equal(deriveInstitutionIdPrefix({ institutionCode: 'WISD-4821', name: 'Wisdom Academy' }), 'WISD4821');
  assert.equal(generateBranchStudentId(0, 'WISD4821'), 'MC-WISD4821-0001');
  assert.equal(deriveInstitutionIdPrefix({ name: 'MyClass Institute' }), 'MC');
});

test('Sri Lanka time helpers use Asia/Colombo across UTC midnight boundary', () => {
  // 2026-12-24 20:15:05 UTC == 2026-12-25 01:45:05 IST (Asia/Colombo, UTC+05:30)
  const sample = new Date('2026-12-24T20:15:05Z');
  assert.equal(getSriLankaDate(sample), '2026-12-25');
  assert.equal(getSriLankaMonth(sample), '2026-12');
  assert.equal(getSriLankaTime(sample), '01:45');
  assert.equal(getSriLankaTime(sample, true), '01:45:05');
  assert.match(getSriLankaClock(sample), /1:45:05\s*AM/i);
});

test('cross-prefix unique student ID generation prevents repeated numbers like 0001', () => {
  assert.equal(extractStudentIdNumber('MC-MYC-0001'), 1);
  assert.equal(extractStudentIdNumber('MC-ABC1625-0002'), 2);
  assert.equal(extractStudentIdNumber('NO-NUM'), 0);

  const existing = [
    { id: 'MC-MYC-0001' },
  ];
  assert.equal(getNextStudentSequence(existing), 2);
  assert.equal(generateUniqueStudentId(existing, 'ABC1625'), 'MC-ABC1625-0002');

  const withGap = [
    { id: 'MC-MYC-0001' },
    { id: 'MC-ABC1625-0003' },
  ];
  assert.equal(getNextStudentSequence(withGap), 4);
  assert.equal(generateUniqueStudentId(withGap, 'ABC1625'), 'MC-ABC1625-0004');
});

test('findDuplicateStudentGroups flags both exact IDs and repeated numeric sequences across prefixes', () => {
  const students = [
    { id: 'MC-MYC-0001' },
    { id: 'MC-ABC1625-0001' },
    { id: 'MC-ABC1625-0002' },
  ];
  const groups = findDuplicateStudentGroups(students);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].num, '0001');
  assert.equal(groups[0].students.length, 2);
  assert.deepEqual(
    groups[0].students.map((s) => s.id).sort(),
    ['MC-ABC1625-0001', 'MC-MYC-0001'],
  );
  assert.equal(findDuplicateStudentGroups([{ id: 'MC-MYC-0001' }, { id: 'MC-ABC1625-0002' }]).length, 0);
});

test('isStudentEnrolledInClass enforces related-class attendance and duplicate checks are case-insensitive', () => {
  const student = { id: 'MC-MYC-0001', enrolledClassIds: ['cls-1', 'cls-3'] };
  assert.equal(isStudentEnrolledInClass(student, 'cls-1'), true);
  assert.equal(isStudentEnrolledInClass(student, 'cls-2'), false);
  assert.equal(isStudentEnrolledInClass({ enrolledClassIds: [] }, 'cls-1'), false);

  const att = [{ studentId: 'MC-MYC-0001', classId: 'cls-1', date: '2026-12-27' }];
  assert.equal(checkDuplicateAttendance(att, 'mc-myc-0001', 'cls-1', '2026-12-27'), true);
  assert.equal(checkDuplicateAttendance(att, 'mc-myc-0001', 'cls-3', '2026-12-27'), false);
});

test('checkDuplicateMonthlyPayment blocks repeat completed Monthly payments for same month only', () => {
  const payments = [
    { studentId: 'MC-MYC-0001', classId: 'cls-1', category: 'Monthly', month: '2026-12', status: 'completed' },
    { studentId: 'MC-MYC-0001', classId: 'cls-2', category: 'Monthly', month: '2026-12', status: 'refunded' },
    { studentId: 'MC-MYC-0001', classId: 'cls-3', category: 'Tutorial', month: '2026-12', status: 'completed' },
  ];
  assert.equal(checkDuplicateMonthlyPayment(payments, 'mc-myc-0001', 'cls-1', '2026-12'), true);
  assert.equal(checkDuplicateMonthlyPayment(payments, 'MC-MYC-0001', 'cls-1', '2027-01'), false);
  assert.equal(checkDuplicateMonthlyPayment(payments, 'MC-MYC-0001', 'cls-2', '2026-12'), false);
  assert.equal(checkDuplicateMonthlyPayment(payments, 'MC-MYC-0001', 'cls-3', '2026-12'), false);
});

test('normalizeSriLankanPhone and validateSriLankanPhone accept numbers missing leading 0', () => {
  assert.equal(validateSriLankanPhone('771234567'), true);
  assert.equal(validateSriLankanPhone('0771234567'), true);
  assert.equal(validateSriLankanPhone('94771234567'), true);
  assert.equal(validateSriLankanPhone('+94 77 123 4567'), true);
  assert.equal(validateSriLankanPhone('01234'), false);
  assert.equal(validateSriLankanPhone('077123456789'), false);
  assert.equal(validateSriLankanPhone('abc'), false);

  assert.equal(normalizeSriLankanPhone('771234567'), '0771234567');
  assert.equal(normalizeSriLankanPhone('0771234567'), '0771234567');
  assert.equal(normalizeSriLankanPhone('94771234567'), '0771234567');
  assert.equal(normalizeSriLankanPhone(''), '');
});

test('findActiveGatePass only matches the exact assigned class and exact date for one_day passes', () => {
  const student = {
    gatePasses: [
      {
        id: 'pass-1',
        studentId: 'MC-2026-001',
        passType: 'one_day' as const,
        label: '1-Day Free Pass',
        classId: 'cls-1',
        reason: 'Approved 1-day pass',
        validFrom: '2026-12-28',
        validUntil: '2026-12-28',
        issuedBy: 'Owner',
        issuedAt: '2026-12-28T08:00:00Z',
        status: 'active' as const,
      },
      {
        id: 'pass-legacy-no-class',
        studentId: 'MC-2026-001',
        passType: 'one_day' as const,
        label: '1-Day Free Pass',
        reason: 'Legacy missing class',
        validFrom: '2026-12-28',
        validUntil: '2026-12-28',
        issuedBy: 'Owner',
        issuedAt: '2026-12-28T08:00:00Z',
        status: 'active' as const,
      },
    ],
  };

  assert.equal(findActiveGatePass(student, 'cls-1', '2026-12-28')?.id, 'pass-1');
  assert.equal(findActiveGatePass(student, 'cls-2', '2026-12-28'), undefined);
  assert.equal(findActiveGatePass(student, 'cls-1', '2026-12-29'), undefined);
  assert.equal(findActiveGatePass(student, 'all', '2026-12-28'), undefined);
  assert.equal(findActiveGatePass(student, undefined, '2026-12-28'), undefined);
});

