import type { AppArea, DashboardSection, PublicPage, ThemeId, ThemePreference } from '../types';

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  nameSi: string;
  swatch: string;
  sidebarSwatch: string;
  accentHex: string;
  secondaryHex: string;
}

export const THEMES: ThemeMeta[] = [
  {
    id: 'midnight',
    name: 'Royal Indigo',
    nameSi: 'රාජකීය ඉන්ඩිගෝ',
    swatch: '#6366F1',
    sidebarSwatch: '#312E81',
    accentHex: '#4F46E5',
    secondaryHex: '#7C3AED',
  },
  {
    id: 'sapphire',
    name: 'Iris Blue',
    nameSi: 'අයිරිස් නිල්',
    swatch: '#4F46E5',
    sidebarSwatch: '#1E1B4B',
    accentHex: '#4F46E5',
    secondaryHex: '#6366F1',
  },
  {
    id: 'emerald',
    name: 'Ceylon Emerald',
    nameSi: 'ලංකා මරකත',
    swatch: '#059669',
    sidebarSwatch: '#063729',
    accentHex: '#059669',
    secondaryHex: '#10B981',
  },
  {
    id: 'violet',
    name: 'Kandy Royal Lotus',
    nameSi: 'මහනුවර නෙළුම් දම්',
    swatch: '#7C3AED',
    sidebarSwatch: '#271259',
    accentHex: '#7C3AED',
    secondaryHex: '#A855F7',
  },
  {
    id: 'amber',
    name: 'Sigiriya Amber Gold',
    nameSi: 'සීගිරි රන්වන්',
    swatch: '#D97706',
    sidebarSwatch: '#3A1F0A',
    accentHex: '#D97706',
    secondaryHex: '#F59E0B',
  },
  {
    id: 'ocean',
    name: 'Galle Lagoon Teal',
    nameSi: 'ගාල්ල සමුද්‍ර නිල්',
    swatch: '#0891B2',
    sidebarSwatch: '#083344',
    accentHex: '#0891B2',
    secondaryHex: '#14B8A6',
  },
  {
    id: 'crimson',
    name: 'Ratnapura Ruby',
    nameSi: 'රත්නපුර රුබි',
    swatch: '#E11D48',
    sidebarSwatch: '#3F0C1D',
    accentHex: '#E11D48',
    secondaryHex: '#F43F5E',
  },
];

export function resolveActiveTheme(
  preference: ThemePreference,
  area: AppArea,
  publicPage: PublicPage,
  dashboardSection: DashboardSection,
): ThemeId {
  if (preference !== 'auto') {
    return preference;
  }

  if (area === 'platform-owner' || area === 'platform') {
    return 'crimson';
  }
  if (area === 'teacher') {
    return 'emerald';
  }
  if (area === 'portal') {
    return 'amber';
  }
  if (area === 'auth' || area === 'onboarding') {
    return 'ocean';
  }
  if (area === 'dashboard') {
    switch (dashboardSection) {
      case 'overview':
        return 'violet';
      case 'students':
      case 'student-profile':
      case 'cards':
      case 'teachers':
      case 'staff':
        return 'sapphire';
      case 'scanner':
      case 'attendance':
      case 'sessions':
      case 'classes':
      case 'branches':
      case 'halls':
      case 'timetable':
        return 'ocean';
      case 'fees':
      case 'invoices':
      case 'payments':
      case 'pos':
      case 'receipts':
      case 'expenses':
      case 'payouts':
        return 'emerald';
      case 'examinations':
      case 'mcq':
      case 'question-bank':
      case 'results':
      case 'materials':
      case 'videos':
      case 'assignments':
      case 'online-classes':
        return 'amber';
      case 'communication':
      case 'templates':
      case 'delivery-logs':
      case 'website-builder':
      case 'enquiries':
      case 'analytics':
      case 'settings':
        return 'crimson';
      default:
        return 'violet';
    }
  }

  // Public site distinct per-page themes
  switch (publicPage) {
    case 'features':
      return 'violet';
    case 'solutions':
      return 'emerald';
    case 'pricing':
      return 'amber';
    case 'how-it-works':
    case 'about':
      return 'ocean';
    case 'contact':
    case 'request-demo':
      return 'crimson';
    case 'home':
    case 'faq':
    case 'privacy':
    case 'terms':
    default:
      return 'sapphire';
  }
}

export function getThemeMeta(id: ThemeId): ThemeMeta {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}
