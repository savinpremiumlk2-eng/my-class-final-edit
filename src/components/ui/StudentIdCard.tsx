import React, { useId, useState } from 'react';
import { BookOpen, GraduationCap, IdCard, Landmark } from 'lucide-react';
import type { Student } from '../../types';
import { QrCodeSvg } from './SharedUI';

export type CardThemeId = 'navy' | 'blue' | 'slate' | 'teal';

export interface CardTheme {
  id: CardThemeId;
  label: string;
  swatch: string;
  bgStart: string;
  bgMid: string;
  bgEnd: string;
  beamColor: string;
  waveAccent: string;
  waveSecondary: string;
  waveBack: string;
  waveFront: string;
  textPrimary: string;
  textMuted: string;
  brandAccent: string;
  divider: string;
  reticle: string;
  qrDark: string;
  badgeBg: string;
  badgeIcon: string;
  footerText: string;
  footerBrand: string;
  footerToken: string;
  capBody: string;
  capSwoosh: string;
  avatarBg: string;
  avatarBorder: string;
  avatarText: string;
  avatarBadgeBg: string;
  isLight: boolean;
}

export const CARD_THEMES: CardTheme[] = [
  {
    id: 'navy',
    label: 'Navy Classic',
    swatch: '#061B44',
    bgStart: '#031230',
    bgMid: '#071F52',
    bgEnd: '#0C3E99',
    beamColor: '#2B7BFF',
    waveAccent: '#007BFF',
    waveSecondary: '#38BDF8',
    waveBack: '#EAF2FF',
    waveFront: '#FFFFFF',
    textPrimary: '#FFFFFF',
    textMuted: '#DBEAFE',
    brandAccent: '#2FA4FF',
    divider: '#1D84FF',
    reticle: '#1685FF',
    qrDark: '#061636',
    badgeBg: '#FFFFFF',
    badgeIcon: '#06286B',
    footerText: '#0F254A',
    footerBrand: '#0056D6',
    footerToken: '#1E3A5F',
    capBody: '#062052',
    capSwoosh: '#007BFF',
    avatarBg: '#FFFFFF',
    avatarBorder: '#60A5FA',
    avatarText: '#061B44',
    avatarBadgeBg: '#0B74FF',
    isLight: false,
  },
  {
    id: 'blue',
    label: 'Royal Blue',
    swatch: '#1D4ED8',
    bgStart: '#0F2C8F',
    bgMid: '#1D4ED8',
    bgEnd: '#2563EB',
    beamColor: '#93C5FD',
    waveAccent: '#38BDF8',
    waveSecondary: '#7DD3FC',
    waveBack: '#EFF6FF',
    waveFront: '#FFFFFF',
    textPrimary: '#FFFFFF',
    textMuted: '#E0F2FE',
    brandAccent: '#7DD3FC',
    divider: '#60A5FA',
    reticle: '#2563EB',
    qrDark: '#0F2C8F',
    badgeBg: '#FFFFFF',
    badgeIcon: '#1D4ED8',
    footerText: '#1E3A8A',
    footerBrand: '#1D4ED8',
    footerToken: '#1E40AF',
    capBody: '#1E3A8A',
    capSwoosh: '#2563EB',
    avatarBg: '#FFFFFF',
    avatarBorder: '#93C5FD',
    avatarText: '#1E3A8A',
    avatarBadgeBg: '#0284C7',
    isLight: false,
  },
  {
    id: 'slate',
    label: 'Minimal Light',
    swatch: '#F8FAFC',
    bgStart: '#FFFFFF',
    bgMid: '#F8FAFC',
    bgEnd: '#E6F0FF',
    beamColor: '#93C5FD',
    waveAccent: '#2563EB',
    waveSecondary: '#60A5FA',
    waveBack: '#DBEAFE',
    waveFront: '#FFFFFF',
    textPrimary: '#0B1F44',
    textMuted: '#334155',
    brandAccent: '#1D4ED8',
    divider: '#93C5FD',
    reticle: '#2563EB',
    qrDark: '#0B1F44',
    badgeBg: '#0B1F44',
    badgeIcon: '#FFFFFF',
    footerText: '#0B1F44',
    footerBrand: '#1D4ED8',
    footerToken: '#334155',
    capBody: '#0B1F44',
    capSwoosh: '#2563EB',
    avatarBg: '#FFFFFF',
    avatarBorder: '#93C5FD',
    avatarText: '#0B1F44',
    avatarBadgeBg: '#2563EB',
    isLight: true,
  },
  {
    id: 'teal',
    label: 'Campus Teal',
    swatch: '#0F766E',
    bgStart: '#063B3A',
    bgMid: '#0B5E5B',
    bgEnd: '#0D9488',
    beamColor: '#5EEAD4',
    waveAccent: '#14B8A6',
    waveSecondary: '#5EEAD4',
    waveBack: '#E6FFFA',
    waveFront: '#FFFFFF',
    textPrimary: '#FFFFFF',
    textMuted: '#CCFBF1',
    brandAccent: '#5EEAD4',
    divider: '#2DD4BF',
    reticle: '#0D9488',
    qrDark: '#063B3A',
    badgeBg: '#FFFFFF',
    badgeIcon: '#0F766E',
    footerText: '#0F3D3E',
    footerBrand: '#0F766E',
    footerToken: '#115E59',
    capBody: '#063B3A',
    capSwoosh: '#0D9488',
    avatarBg: '#FFFFFF',
    avatarBorder: '#5EEAD4',
    avatarText: '#063B3A',
    avatarBadgeBg: '#0D9488',
    isLight: false,
  },
];

const formatDisplayToken = (token: string): string =>
  (token || 'QRK-0000-0000-0000').replace(/-/g, ' - ');

const CardBarcode: React.FC<{ value: string; color: string; className?: string }> = ({
  value,
  color,
  className = '',
}) => {
  const seed = value || 'MC2026';
  const bars: Array<{ x: number; w: number }> = [];
  let cursor = 0;
  for (let i = 0; i < seed.length * 5 && cursor < 168; i++) {
    const code = seed.charCodeAt(i % seed.length);
    const barW = ((code * 3 + i * 5) % 3) + 1.2;
    const gap = ((code + i * 7) % 2) + 1.4;
    if (cursor + barW <= 168) {
      bars.push({ x: cursor, w: barW });
    }
    cursor += barW + gap;
  }

  return (
    <div className={`flex flex-col items-center ${className}`}>
      <svg
        viewBox="0 0 168 32"
        className="w-full h-7 sm:h-8 block"
        role="img"
        aria-label={`Barcode for ${value}`}
        preserveAspectRatio="none"
      >
        {bars.map((b, idx) => (
          <rect key={idx} x={b.x} y={0} width={b.w} height={32} fill={color} rx={0.3} />
        ))}
      </svg>
      <span
        className="text-[10px] sm:text-[11px] font-mono-num font-bold tracking-[0.06em] mt-1 leading-none"
        style={{ color }}
      >
        {value}
      </span>
    </div>
  );
};

const CardAvatar: React.FC<{
  src?: string;
  name: string;
  theme: CardTheme;
  sizeClass: string;
}> = ({ src, name, theme, sizeClass }) => {
  const [errored, setErrored] = useState(false);
  const initial = (name.trim()[0] || 'S').toUpperCase();

  return (
    <div className={`relative shrink-0 ${sizeClass}`}>
      <div
        className="w-full h-full rounded-[18px] overflow-hidden flex items-center justify-center shadow-lg"
        style={{
          backgroundColor: theme.avatarBg,
          border: `2.5px solid ${theme.avatarBorder}`,
          boxShadow: theme.isLight
            ? '0 6px 18px rgba(15, 23, 42, 0.08)'
            : '0 0 0 1px rgba(255,255,255,0.22), 0 8px 20px rgba(0,0,0,0.35)',
        }}
      >
        {src && !errored ? (
          <img
            src={src}
            alt={name}
            referrerPolicy="no-referrer"
            onError={() => setErrored(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <span
            className="font-extrabold leading-none select-none"
            style={{
              color: theme.avatarText,
              fontSize: 'clamp(2.2rem, 5vw, 3.1rem)',
            }}
          >
            {initial}
          </span>
        )}
      </div>
      <div
        className="absolute -bottom-1 -right-1 w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center shadow-md ring-2 ring-white/85"
        style={{ backgroundColor: theme.avatarBadgeBg }}
        aria-hidden="true"
      >
        <GraduationCap className="w-4 h-4 text-white" strokeWidth={2.2} />
      </div>
    </div>
  );
};

const GradCapEmblem: React.FC<{ capColor: string; swooshColor: string; className?: string }> = ({
  capColor,
  swooshColor,
  className = 'w-14 h-9',
}) => (
  <svg viewBox="0 0 96 58" fill="none" className={className} aria-hidden="true">
    <path
      d="M17 34C7 41 12 52 38 51C62 50 83 41 81 30C80 26 75 24 71 23"
      stroke={swooshColor}
      strokeWidth="5.5"
      strokeLinecap="round"
    />
    <path
      d="M14 44C23 48 42 47 59 42"
      stroke={capColor}
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeOpacity="0.22"
    />
    <path d="M48 8L17 20.5L48 33L79 20.5L48 8Z" fill={capColor} />
    <path
      d="M28 27.5V37.5C28 37.5 36.5 43.5 48 43.5C59.5 43.5 68 37.5 68 37.5V27.5L48 35.5L28 27.5Z"
      fill={capColor}
      fillOpacity="0.96"
    />
    <path
      d="M73 23.5V38.5"
      stroke={capColor}
      strokeWidth="3"
      strokeLinecap="round"
    />
    <circle cx="73" cy="39.5" r="2.8" fill={capColor} />
  </svg>
);

const BrandMark: React.FC<{ theme: CardTheme }> = ({ theme }) => (
  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
    <div
      className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center shrink-0 shadow-md"
      style={{ backgroundColor: theme.badgeBg }}
    >
      <svg viewBox="0 0 40 40" className="w-7 h-7 sm:w-8 sm:h-8" fill="none" aria-hidden="true">
        <path
          d="M8 29V11.5L20 21.5L32 11.5V29"
          stroke={theme.badgeIcon}
          strokeWidth="4.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M20 21.5L30.5 12.8"
          stroke={theme.brandAccent}
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      </svg>
    </div>
    <div className="min-w-0 leading-none">
      <div className="flex items-baseline font-extrabold tracking-tight text-[22px] sm:text-[26px] leading-none">
        <span style={{ color: theme.textPrimary }}>My</span>
        <span style={{ color: theme.brandAccent }}>Class</span>
      </div>
      <p
        className="text-[7px] sm:text-[8.5px] font-semibold tracking-[0.26em] uppercase mt-1 whitespace-nowrap"
        style={{ color: theme.textPrimary, opacity: theme.isLight ? 0.72 : 0.9 }}
      >
        LEARN • PRACTICE • GROW
      </p>
    </div>
  </div>
);

export const MyClassReceiptLogo: React.FC<{
  compact?: boolean;
  monochrome?: boolean;
}> = ({ compact = false, monochrome = false }) => {
  const badgeBg = monochrome ? '#111111' : '#061B44';
  const strokeMain = '#FFFFFF';
  const strokeAccent = monochrome ? '#FFFFFF' : '#2FA4FF';
  const textPrimary = monochrome ? '#111111' : '#061B44';
  const textAccent = monochrome ? '#111111' : '#0066E0';
  const muted = monochrome ? '#333333' : '#64748B';

  return (
    <div className="flex flex-col items-center justify-center gap-1 [print-color-adjust:exact]">
      <div className="inline-flex items-center gap-1.5">
        <span
          className="text-[8px] font-medium uppercase tracking-wider"
          style={{ color: muted }}
        >
          Powered by
        </span>
        <span className="inline-flex items-center gap-1">
          <span
            className={`${compact ? 'w-4 h-4 rounded-[4px]' : 'w-5 h-5 rounded-[5px]'} inline-flex items-center justify-center shrink-0`}
            style={{ backgroundColor: badgeBg }}
          >
            <svg viewBox="0 0 40 40" className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} fill="none" aria-hidden="true">
              <path
                d="M8 29V11.5L20 21.5L32 11.5V29"
                stroke={strokeMain}
                strokeWidth="4.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M20 21.5L30.5 12.8"
                stroke={strokeAccent}
                strokeWidth="3"
                strokeLinecap="round"
              />
            </svg>
          </span>
          <span className={`${compact ? 'text-[10.5px]' : 'text-xs'} font-extrabold tracking-tight leading-none`}>
            <span style={{ color: textPrimary }}>My</span>
            <span style={{ color: textAccent }}>Class</span>
          </span>
        </span>
      </div>
      {!compact && (
        <span
          className="text-[6.5px] font-semibold tracking-[0.24em] uppercase leading-none"
          style={{ color: muted }}
        >
          LEARN • PRACTICE • GROW
        </span>
      )}
    </div>
  );
};

const QrScanFrame: React.FC<{
  value: string;
  size: number;
  sizeClass?: string;
  theme: CardTheme;
}> = ({ value, size, sizeClass, theme }) => (
  <div
    className="relative bg-white rounded-[16px] sm:rounded-[18px] p-2 sm:p-3 shrink-0 shadow-xl"
    style={{
      boxShadow: theme.isLight
        ? '0 8px 20px rgba(15, 23, 42, 0.1)'
        : '0 10px 26px rgba(2, 6, 23, 0.45)',
    }}
  >
    {/* Corner reticle brackets */}
    <span
      className="absolute top-1.5 left-1.5 w-3 h-3 sm:w-3.5 sm:h-3.5 border-t-[2.5px] sm:border-t-[3px] border-l-[2.5px] sm:border-l-[3px] rounded-tl-md pointer-events-none"
      style={{ borderColor: theme.reticle }}
      aria-hidden="true"
    />
    <span
      className="absolute top-1.5 right-1.5 w-3 h-3 sm:w-3.5 sm:h-3.5 border-t-[2.5px] sm:border-t-[3px] border-r-[2.5px] sm:border-r-[3px] rounded-tr-md pointer-events-none"
      style={{ borderColor: theme.reticle }}
      aria-hidden="true"
    />
    <span
      className="absolute bottom-1.5 left-1.5 w-3 h-3 sm:w-3.5 sm:h-3.5 border-b-[2.5px] sm:border-b-[3px] border-l-[2.5px] sm:border-l-[3px] rounded-bl-md pointer-events-none"
      style={{ borderColor: theme.reticle }}
      aria-hidden="true"
    />
    <span
      className="absolute bottom-1.5 right-1.5 w-3 h-3 sm:w-3.5 sm:h-3.5 border-b-[2.5px] sm:border-b-[3px] border-r-[2.5px] sm:border-r-[3px] rounded-br-md pointer-events-none"
      style={{ borderColor: theme.reticle }}
      aria-hidden="true"
    />
    <div className={sizeClass ? `${sizeClass} [&_img]:!w-full [&_img]:!h-full [&_img]:rounded-sm` : ''}>
      <QrCodeSvg value={value} size={size} dark={theme.qrDark} light="#FFFFFF" />
    </div>
  </div>
);

export interface StudentIdCardProps {
  student: Student;
  instituteName?: string;
  institutionCode?: string;
  classTitle?: string;
  themeId?: CardThemeId;
  layout?: 'horizontal' | 'vertical';
  tr?: (text: string) => string;
}

export const StudentIdCard: React.FC<StudentIdCardProps> = ({
  student,
  instituteName,
  institutionCode,
  classTitle,
  themeId = 'navy',
  layout = 'horizontal',
  tr = (t) => t,
}) => {
  const uid = useId().replace(/:/g, '');
  const theme = CARD_THEMES.find((t) => t.id === themeId) ?? CARD_THEMES[0];
  const displayInstitute = instituteName?.trim() || 'Institute Name';
  const academicYear = student.cardExpiry?.slice(0, 4) || String(new Date().getFullYear());
  const compactBarcodeId = student.id.replace(/-/g, '');
  const gradeLine = classTitle && classTitle !== tr(student.grade) ? `${tr(student.grade)} · ${classTitle}` : tr(student.grade);

  const gradId = `bg-${uid}`;
  const beamId = `beam-${uid}`;
  const waveId = `wave-${uid}`;
  const dotsId = `dots-${uid}`;

  if (layout === 'vertical') {
    return (
      <div
        className="relative w-full max-w-[300px] rounded-[22px] overflow-hidden shadow-2xl select-none [print-color-adjust:exact]"
        style={{
          border: theme.isLight ? '1px solid #CBD5E1' : '1px solid rgba(147, 197, 253, 0.25)',
        }}
      >
        {/* Background artwork */}
        <svg
          viewBox="0 0 300 460"
          className="absolute inset-0 w-full h-full pointer-events-none"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={theme.bgStart} />
              <stop offset="55%" stopColor={theme.bgMid} />
              <stop offset="100%" stopColor={theme.bgEnd} />
            </linearGradient>
            <linearGradient id={beamId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={theme.beamColor} stopOpacity="0.28" />
              <stop offset="100%" stopColor={theme.beamColor} stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id={waveId} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={theme.waveAccent} />
              <stop offset="65%" stopColor={theme.waveSecondary} />
              <stop offset="100%" stopColor={theme.waveAccent} />
            </linearGradient>
            <pattern id={dotsId} width="12" height="12" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1.4" fill={theme.beamColor} fillOpacity="0.28" />
            </pattern>
          </defs>
          <rect width="300" height="460" fill={`url(#${gradId})`} />
          <rect x="0" y="0" width="90" height="90" fill={`url(#${dotsId})`} />
          <polygon points="150,0 210,0 70,220 10,220" fill={`url(#${beamId})`} />
          <polygon points="225,0 265,0 130,220 90,220" fill={theme.beamColor} fillOpacity="0.08" />
          {/* Open book watermark */}
          <g transform="translate(175 68) rotate(-14) scale(0.9)" opacity={theme.isLight ? 0.14 : 0.18}>
            <path d="M40 12C28 7 14 9 4 16V44C14 37 28 36 40 42C52 36 66 37 76 44V16C66 9 52 7 40 12Z" stroke={theme.beamColor} strokeWidth="2.4" fill="none" />
            <path d="M40 12V42" stroke={theme.beamColor} strokeWidth="2" />
          </g>
          {/* Sweeping footer waves */}
          <path d="M0 330 Q 120 382 300 326 L 300 460 L 0 460 Z" fill={`url(#${waveId})`} />
          <path d="M0 350 Q 140 398 300 342 L 300 460 L 0 460 Z" fill={theme.waveBack} />
          <path d="M0 356 Q 150 404 300 350 L 300 460 L 0 460 Z" fill={theme.waveFront} />
        </svg>

        <div className="relative z-10 flex flex-col">
          {/* Top bar */}
          <div className="px-5 pt-4 pb-3 flex items-center justify-between gap-2">
            <div className="scale-[0.86] origin-left">
              <BrandMark theme={theme} />
            </div>
            <div
              className="text-right pl-2.5 shrink-0"
              style={{ borderLeft: `1px solid ${theme.isLight ? 'rgba(15,23,42,0.2)' : 'rgba(255,255,255,0.35)'}` }}
            >
              <p className="text-[8px] font-medium leading-tight" style={{ color: theme.textMuted }}>{tr('Academic Year')}</p>
              <p className="text-sm font-extrabold font-mono-num leading-none mt-0.5" style={{ color: theme.textPrimary }}>{academicYear}</p>
            </div>
          </div>

          {/* Center info */}
          <div className="px-5 pt-2 pb-4 flex flex-col items-center text-center">
            <CardAvatar src={student.photoUrl} name={student.name} theme={theme} sizeClass="w-24 h-24" />
            <h3
              className="text-xl font-extrabold tracking-tight mt-3 leading-snug max-w-full truncate"
              style={{ color: theme.textPrimary }}
            >
              {student.name}
            </h3>
            <div className="mt-2 space-y-1 text-xs" style={{ color: theme.textMuted }}>
              <p className="font-mono-num font-semibold flex items-center justify-center gap-1.5">
                <IdCard className="w-3.5 h-3.5 shrink-0 opacity-85" />
                <span>{student.id}</span>
              </p>
              <p className="flex items-center justify-center gap-1.5 max-w-[240px]">
                <BookOpen className="w-3.5 h-3.5 shrink-0 opacity-85" />
                <span className="truncate">{gradeLine}</span>
              </p>
              <p className="flex items-center justify-center gap-1.5 max-w-[240px]">
                <Landmark className="w-3.5 h-3.5 shrink-0 opacity-85" />
                <span className="truncate">{displayInstitute}{institutionCode ? ` · ${institutionCode}` : ''}</span>
              </p>
            </div>

            <div className="mt-4">
              <QrScanFrame value={student.cardToken} size={96} theme={theme} />
            </div>
          </div>

          {/* Bottom white footer */}
          <div className="px-5 pt-6 pb-4 flex flex-col items-center gap-2.5">
            <CardBarcode value={compactBarcodeId} color={theme.footerText} className="w-40" />
            <div className="w-full flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/80">
              <p className="text-[10px] italic leading-tight" style={{ color: theme.footerText }}>
                Your Learning Journey
                <br />
                with <span className="font-extrabold not-italic" style={{ color: theme.footerBrand }}>MyClass</span>
              </p>
              <span className="text-[9px] font-mono-num font-semibold tracking-tight text-right" style={{ color: theme.footerToken }}>
                {formatDisplayToken(student.cardToken)}
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Horizontal PVC Card (matches reference image proportions closely)
  return (
    <div
      className="relative w-full max-w-[520px] rounded-[22px] overflow-hidden shadow-2xl select-none flex flex-col justify-between [print-color-adjust:exact]"
      style={{
        minHeight: '304px',
        border: theme.isLight ? '1px solid #CBD5E1' : '1px solid rgba(147, 197, 253, 0.25)',
      }}
    >
      {/* Full-bleed layered SVG background */}
      <svg
        viewBox="0 0 520 316"
        className="absolute inset-0 w-full h-full pointer-events-none"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="0.8">
            <stop offset="0%" stopColor={theme.bgStart} />
            <stop offset="52%" stopColor={theme.bgMid} />
            <stop offset="100%" stopColor={theme.bgEnd} />
          </linearGradient>
          <linearGradient id={beamId} x1="0.8" y1="0" x2="0.1" y2="1">
            <stop offset="0%" stopColor={theme.beamColor} stopOpacity="0.34" />
            <stop offset="100%" stopColor={theme.beamColor} stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id={waveId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={theme.waveAccent} />
            <stop offset="55%" stopColor={theme.waveSecondary} />
            <stop offset="100%" stopColor={theme.waveAccent} />
          </linearGradient>
          <pattern id={dotsId} width="10" height="10" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1.4" fill={theme.beamColor} fillOpacity="0.32" />
          </pattern>
        </defs>

        {/* Deep gradient navy base */}
        <rect width="520" height="316" fill={`url(#${gradId})`} />

        {/* Subtle halftone dot matrix top-left */}
        <rect x="0" y="0" width="96" height="84" fill={`url(#${dotsId})`} />

        {/* Glossy diagonal translucent blue beams */}
        <polygon points="285,0 356,0 165,240 100,240" fill={`url(#${beamId})`} />
        <polygon points="364,0 412,0 245,240 205,240" fill={theme.beamColor} fillOpacity="0.09" />
        <path
          d="M0 104 Q 44 82 96 76 Q 48 89 0 116 Z"
          fill={theme.waveAccent}
          fillOpacity={theme.isLight ? 0.25 : 0.72}
        />

        {/* Upper-right electric blue glow */}
        <path
          d="M330 112 Q 430 88 520 56 L 520 130 Q 420 110 330 112 Z"
          fill={theme.waveAccent}
          fillOpacity={theme.isLight ? 0.14 : 0.35}
        />

        {/* Subtle glowing open-book watermark */}
        <g
          transform="translate(292 42) rotate(14) scale(1.05)"
          opacity={theme.isLight ? 0.15 : 0.2}
        >
          <path
            d="M42 12C29 6 14 9 3 16V46C14 39 29 38 42 44C55 38 70 39 81 46V16C70 9 55 6 42 12Z"
            stroke={theme.beamColor}
            strokeWidth="2.8"
            fill="none"
          />
          <path d="M42 12V44" stroke={theme.beamColor} strokeWidth="2.2" />
          <path d="M12 22C20 18 29 18 36 22" stroke={theme.beamColor} strokeWidth="1.8" fill="none" />
          <path d="M12 29C20 25 29 25 36 29" stroke={theme.beamColor} strokeWidth="1.8" fill="none" />
          <path d="M48 22C55 18 64 18 72 22" stroke={theme.beamColor} strokeWidth="1.8" fill="none" />
          <path d="M48 29C55 25 64 25 72 29" stroke={theme.beamColor} strokeWidth="1.8" fill="none" />
        </g>

        {/* Bottom electric blue curved wave divider */}
        <path
          d="M0 218 Q 110 232 238 258 Q 375 268 520 206 L 520 316 L 0 316 Z"
          fill={`url(#${waveId})`}
        />
        {/* Secondary pale-blue wave on right behind emblem */}
        <path
          d="M325 316 Q 370 252 520 212 L 520 316 Z"
          fill={theme.waveBack}
        />
        {/* Clean crisp white sweeping footer */}
        <path
          d="M0 242 Q 52 224 148 242 Q 290 270 520 220 L 520 316 L 0 316 Z"
          fill={theme.waveFront}
        />
        {/* Extra soft pale-ice tint corner under graduation cap */}
        <path
          d="M342 316 Q 408 264 520 224 L 520 316 Z"
          fill={theme.waveBack}
          fillOpacity="0.65"
        />
      </svg>

      {/* Top Header Row */}
      <div className="relative z-10 px-4 sm:px-6 pt-4 sm:pt-5 flex items-center justify-between gap-2 sm:gap-3">
        <div className="scale-[0.88] sm:scale-100 origin-left min-w-0">
          <BrandMark theme={theme} />
        </div>

        <div
          className="pl-2.5 sm:pl-4 flex items-center gap-1.5 sm:gap-2 shrink-0"
          style={{ borderLeft: `1px solid ${theme.isLight ? 'rgba(15,23,42,0.22)' : 'rgba(255,255,255,0.45)'}` }}
        >
          <GraduationCap
            className="w-5 h-5 sm:w-7 sm:h-7 shrink-0"
            style={{ color: theme.brandAccent }}
            strokeWidth={2}
          />
          <div className="leading-tight">
            <p
              className="text-[8px] sm:text-[10px] font-medium whitespace-nowrap"
              style={{ color: theme.textMuted }}
            >
              {tr('Academic Year')}
            </p>
            <p
              className="text-base sm:text-[21px] font-extrabold font-mono-num leading-none mt-0.5"
              style={{ color: theme.textPrimary }}
            >
              {academicYear}
            </p>
          </div>
        </div>
      </div>

      {/* Middle Body Row */}
      <div className="relative z-10 px-4 sm:px-6 py-3.5 sm:py-5 flex items-center gap-2.5 sm:gap-5">
        <CardAvatar
          src={student.photoUrl}
          name={student.name}
          theme={theme}
          sizeClass="w-[62px] h-[62px] sm:w-[96px] sm:h-[96px]"
        />

        {/* Student Details */}
        <div className="min-w-0 flex-1 space-y-0.5 sm:space-y-1">
          <h3
            className="text-base sm:text-[27px] font-extrabold tracking-tight leading-tight truncate"
            style={{ color: theme.textPrimary }}
            title={student.name}
          >
            {student.name}
          </h3>
          <div className="space-y-0.5 sm:space-y-1 pt-0.5 text-[11px] sm:text-[13.5px]" style={{ color: theme.textMuted }}>
            <p className="flex items-center gap-1.5 sm:gap-2 font-mono-num font-semibold leading-snug">
              <IdCard className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 opacity-90" />
              <span className="truncate">{student.id}</span>
            </p>
            <p className="flex items-center gap-1.5 sm:gap-2 font-medium leading-snug">
              <BookOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 opacity-90" />
              <span className="truncate">{gradeLine}</span>
            </p>
            <p className="flex items-center gap-1.5 sm:gap-2 font-medium leading-snug">
              <Landmark className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 opacity-90" />
              <span className="truncate">
                {displayInstitute}
                {institutionCode ? ` · ${institutionCode}` : ''}
              </span>
            </p>
          </div>
        </div>

        {/* Vertical bright-blue separator */}
        <div
          className="hidden sm:block self-stretch my-2 w-[1.5px] shrink-0 rounded-full opacity-80"
          style={{ backgroundColor: theme.divider }}
          aria-hidden="true"
        />

        {/* QR Code inside scan reticle */}
        <div className="shrink-0">
          <QrScanFrame
            value={student.cardToken}
            size={84}
            sizeClass="w-[62px] h-[62px] sm:w-[82px] sm:h-[82px]"
            theme={theme}
          />
        </div>
      </div>

      {/* Bottom Sweeping White Footer */}
      <div className="relative z-10 px-4 sm:px-6 pt-3 sm:pt-4 pb-3 sm:pb-4 flex items-end justify-between gap-2 sm:gap-3">
        {/* Barcode */}
        <div className="w-[96px] sm:w-[162px] shrink-0">
          <CardBarcode value={compactBarcodeId} color={theme.footerText} />
        </div>

        {/* Vertical divider */}
        <div
          className="self-stretch my-0.5 w-[1.5px] shrink-0 rounded-full opacity-75"
          style={{ backgroundColor: theme.footerBrand }}
          aria-hidden="true"
        />

        {/* Center Tagline */}
        <div className="flex-1 text-center leading-tight pb-0.5 min-w-0">
          <p
            className="text-[8.5px] sm:text-[12.5px] italic font-medium leading-tight"
            style={{ color: theme.footerText }}
          >
            Your Learning Journey
          </p>
          <p
            className="text-[8.5px] sm:text-[12.5px] italic font-medium leading-tight mt-0.5"
            style={{ color: theme.footerText }}
          >
            with{' '}
            <span className="font-extrabold" style={{ color: theme.footerBrand }}>
              MyClass
            </span>
          </p>
        </div>

        {/* Right Graduation Emblem & Token */}
        <div className="flex flex-col items-end shrink-0">
          <GradCapEmblem
            capColor={theme.capBody}
            swooshColor={theme.capSwoosh}
            className="w-10 h-6 sm:w-16 sm:h-10 -mb-0.5"
          />
          <span
            className="text-[7px] sm:text-[10px] font-mono-num font-bold tracking-[0.01em] leading-none whitespace-nowrap"
            style={{ color: theme.footerToken }}
          >
            {formatDisplayToken(student.cardToken)}
          </span>
        </div>
      </div>
    </div>
  );
};
