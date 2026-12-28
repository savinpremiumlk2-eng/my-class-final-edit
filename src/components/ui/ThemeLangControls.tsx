import React, { useEffect, useRef, useState } from 'react';
import { Check, Moon, Palette, Sparkles, Sun } from 'lucide-react';
import type { Language, ThemeId, ThemePreference } from '../../types';
import { THEMES, getThemeMeta } from '../../utils/themes';
import { tr } from '../../data/translations';
import { useApp } from '../../data/dataService';

export const SriLankaFlagSvg: React.FC<{ className?: string }> = ({ className = 'w-8 h-5' }) => (
  <svg
    viewBox="0 0 60 32"
    className={`${className} rounded-[3px] shadow-sm ring-1 ring-black/15 shrink-0`}
    aria-hidden="true"
  >
    {/* Gold border */}
    <rect width="60" height="32" fill="#FFBE29" />
    {/* Green & Saffron stripes */}
    <rect x="2.2" y="2.2" width="7.2" height="27.6" fill="#00534E" />
    <rect x="9.4" y="2.2" width="7.2" height="27.6" fill="#EB7400" />
    {/* Maroon main panel */}
    <rect x="18.8" y="2.2" width="39" height="27.6" fill="#8D153A" />
    {/* Corner Bo leaves */}
    <polygon points="21,4.5 23,6.8 21,7.6 19.8,6.2" fill="#FFBE29" />
    <polygon points="55.6,4.5 56.8,6.2 55.6,7.6 53.6,6.8" fill="#FFBE29" />
    <polygon points="21,27.5 19.8,25.8 21,24.4 23,25.2" fill="#FFBE29" />
    <polygon points="55.6,27.5 53.6,25.2 55.6,24.4 56.8,25.8" fill="#FFBE29" />
    {/* Stylized Golden Lion + Sword */}
    <g fill="#FFBE29">
      {/* Sword */}
      <rect x="27.5" y="9" width="1.5" height="9.5" transform="rotate(-12 28 14)" />
      <rect x="26.5" y="16.5" width="4" height="1.2" />
      {/* Lion body & head */}
      <ellipse cx="39" cy="17.5" rx="6.5" ry="4.2" />
      <circle cx="33.5" cy="13.5" r="2.8" />
      {/* Mane / crown */}
      <path d="M31.5 11.2 L33.5 9.2 L35.5 11.2 Z" />
      {/* Raised foreleg */}
      <path d="M32 16 L28.8 14.5 L29.5 16.5 L33 17.8 Z" />
      {/* Legs */}
      <rect x="34.5" y="20" width="2" height="4.2" rx="0.8" />
      <rect x="38" y="20.4" width="2" height="3.8" rx="0.8" />
      <rect x="42.5" y="20" width="2" height="4.2" rx="0.8" />
      {/* Curled tail */}
      <path
        d="M45 16 C48.5 14 49 10 46 9.5 C44.5 9.2 44.5 11 45.8 11.4"
        fill="none"
        stroke="#FFBE29"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </g>
  </svg>
);

export const UkFlagSvg: React.FC<{ className?: string }> = ({ className = 'w-8 h-5' }) => (
  <svg
    viewBox="0 0 60 32"
    className={`${className} rounded-[3px] shadow-sm ring-1 ring-black/15 shrink-0`}
    aria-hidden="true"
  >
    <clipPath id="uk-clip">
      <rect width="60" height="32" />
    </clipPath>
    <g clipPath="url(#uk-clip)">
      <rect width="60" height="32" fill="#012169" />
      <path d="M0,0 L60,32 M60,0 L0,32" stroke="#FFFFFF" strokeWidth="6" />
      <path d="M0,0 L60,32 M60,0 L0,32" stroke="#C8102E" strokeWidth="2.4" />
      <path d="M30,0 V32 M0,16 H60" stroke="#FFFFFF" strokeWidth="9.5" />
      <path d="M30,0 V32 M0,16 H60" stroke="#C8102E" strokeWidth="5.4" />
    </g>
  </svg>
);

export const CrystalLanguageModal: React.FC<{
  open: boolean;
  onSelect: (lang: 'si' | 'en') => void;
}> = ({ open, onSelect }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xl animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Select Language / භාෂාව තෝරන්න"
    >
      {/* Subtle crystal refraction aura */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-80 h-80 rounded-full bg-sky-500/20 blur-3xl" />
        <div className="absolute bottom-1/3 left-1/2 -translate-x-1/2 translate-y-1/2 w-80 h-80 rounded-full bg-amber-500/15 blur-3xl" />
      </div>

      <div className="relative w-full max-w-[390px] rounded-2xl border border-white/30 bg-slate-900/80 backdrop-blur-2xl shadow-[0_24px_70px_rgba(0,0,0,0.6)] p-5 sm:p-6 text-white animate-modal-in overflow-hidden">
        {/* Crystal glossy shine */}
        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/20 via-transparent to-transparent opacity-70"
          aria-hidden="true"
        />

        <div className="relative z-10 text-center">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/20 text-[11px] font-semibold tracking-wide text-white/90 mb-3">
            <Sparkles className="w-3 h-3 text-amber-300" />
            <span>භාෂාව තෝරන්න · Select Language</span>
          </div>

          <h2 className="text-lg font-bold text-white tracking-tight drop-shadow-sm">
            MyClass Sri Lanka
          </h2>
          <p className="mt-1 text-xs text-white/75 leading-relaxed">
            ඔබේ පෙරනිමි භාෂාව තෝරන්න · Choose your default language
          </p>

          <div className="mt-5 grid grid-cols-2 gap-3">
            {/* Sri Lanka Flag - Sinhala */}
            <button
              type="button"
              data-testid="welcome-lang-si"
              onClick={() => onSelect('si')}
              className="group flex flex-col items-center justify-center p-3.5 rounded-xl border border-white/30 bg-white/15 hover:bg-white/25 hover:border-amber-400/60 transition-all duration-150 active:scale-95 shadow-sm focus-visible:ring-2 focus-visible:ring-amber-300"
            >
              <div className="p-1.5 rounded-lg bg-black/20 border border-white/25 shadow-inner mb-2 group-hover:scale-105 transition-transform">
                <SriLankaFlagSvg className="w-12 h-7" />
              </div>
              <span className="text-base font-extrabold text-white">සිංහල</span>
              <span className="text-[11px] font-medium text-amber-200 mt-0.5">Sinhala</span>
            </button>

            {/* UK Flag - English */}
            <button
              type="button"
              data-testid="welcome-lang-en"
              onClick={() => onSelect('en')}
              className="group flex flex-col items-center justify-center p-3.5 rounded-xl border border-white/30 bg-white/15 hover:bg-white/25 hover:border-sky-400/60 transition-all duration-150 active:scale-95 shadow-sm focus-visible:ring-2 focus-visible:ring-sky-300"
            >
              <div className="p-1.5 rounded-lg bg-black/20 border border-white/25 shadow-inner mb-2 group-hover:scale-105 transition-transform">
                <UkFlagSvg className="w-12 h-7" />
              </div>
              <span className="text-base font-extrabold text-white">English</span>
              <span className="text-[11px] font-medium text-sky-200 mt-0.5">UK English</span>
            </button>
          </div>

          <p className="mt-4 text-[10px] text-white/60">
            ඉහළ ඇති ධජ බොත්තමෙන් ඕනෑම වේලාවක භාෂාව මාරු කළ හැක
          </p>
        </div>
      </div>
    </div>
  );
};

export const LanguageToggle: React.FC<{
  language?: Language;
  onChange?: (lang: Language) => void;
  inverted?: boolean;
  compact?: boolean;
}> = ({ language: propLang, onChange: propOnChange, inverted = false, compact = false }) => {
  const app = useApp();
  const language = propLang ?? app.language;
  const onChange = propOnChange ?? app.setLanguage;
  const isSi = language === 'si';

  return (
    <div
      className={`inline-flex items-center rounded-lg p-0.5 border shrink-0 ${
        inverted
          ? 'bg-white/10 border-white/20 text-white'
          : 'bg-white border-slate-200 text-slate-800 shadow-xs'
      }`}
      role="group"
      aria-label={tr('Switch language', language)}
    >
      <button
        type="button"
        data-testid="toggle-lang-si"
        onClick={() => onChange('si')}
        title="සිංහල (Sri Lanka)"
        className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-bold transition-all whitespace-nowrap ${
          isSi
            ? inverted
              ? 'bg-white text-slate-950 shadow-sm'
              : 'bg-[var(--theme-accent)] text-white shadow-sm'
            : inverted
            ? 'text-white/80 hover:text-white hover:bg-white/10'
            : 'text-slate-600 hover:text-slate-950 hover:bg-slate-50'
        }`}
      >
        <SriLankaFlagSvg className="w-4 h-2.5" />
        <span>{compact ? 'සිං' : 'සිංහල'}</span>
      </button>
      <button
        type="button"
        data-testid="toggle-lang-en"
        onClick={() => onChange('en')}
        title="English (UK)"
        className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-bold transition-all whitespace-nowrap ${
          !isSi
            ? inverted
              ? 'bg-white text-slate-950 shadow-sm'
              : 'bg-[var(--theme-accent)] text-white shadow-sm'
            : inverted
            ? 'text-white/80 hover:text-white hover:bg-white/10'
            : 'text-slate-600 hover:text-slate-950 hover:bg-slate-50'
        }`}
      >
        <UkFlagSvg className="w-4 h-2.5" />
        <span>{compact ? 'EN' : 'English'}</span>
      </button>
    </div>
  );
};

export const ThemeSwitcher: React.FC<{
  activeThemeId?: ThemeId;
  preference?: ThemePreference;
  onChange?: (pref: ThemePreference) => void;
  language?: Language;
  inverted?: boolean;
}> = ({
  activeThemeId: propActiveThemeId,
  preference: propPreference,
  onChange: propOnChange,
  language: propLanguage,
  inverted = false,
}) => {
  const app = useApp();
  const activeThemeId = propActiveThemeId ?? app.activeThemeId;
  const preference = propPreference ?? app.themePreference;
  const onChange = propOnChange ?? app.setThemePreference;
  const language = propLanguage ?? app.language;

  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const meta = getThemeMeta(activeThemeId);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onDocClick);
    return () => window.removeEventListener('mousedown', onDocClick);
  }, [open]);

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        type="button"
        data-testid="theme-switcher-btn"
        onClick={() => setOpen((v) => !v)}
        title={tr('Color Theme', language)}
        aria-expanded={open}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap ${
          inverted
            ? 'bg-white/10 border-white/20 text-white hover:bg-white/20'
            : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
        }`}
      >
        <span
          className="w-3 h-3 rounded-full border border-black/15 shrink-0"
          style={{ backgroundColor: meta.swatch }}
        />
        <Palette className="w-3.5 h-3.5 shrink-0 opacity-80" />
        <span className="hidden xl:inline">{language === 'si' ? meta.nameSi : meta.name}</span>
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-60 bg-white text-slate-900 border border-slate-200 rounded-xl shadow-xl p-2 z-50 animate-modal-in">
          <div className="px-2.5 py-1.5 border-b border-slate-100 mb-1">
            <p className="text-[11px] font-bold text-slate-900">
              {tr('Page & Dashboard Theme', language)}
            </p>
            <p className="text-[10px] text-slate-500">
              {tr('Auto gives each page its own vibrant palette.', language)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onChange('auto');
              setOpen(false);
            }}
            className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium transition-colors ${
              preference === 'auto' ? 'bg-[var(--theme-accent-soft)] text-[var(--theme-accent-ink)] font-semibold' : 'hover:bg-slate-50'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-[var(--theme-accent)]" />
              {tr('Auto (Per Page / Dashboard)', language)}
            </span>
            {preference === 'auto' && <Check className="w-3.5 h-3.5" />}
          </button>
          <div className="mt-1 space-y-0.5">
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  onChange(t.id);
                  setOpen(false);
                }}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  preference === t.id ? 'bg-[var(--theme-accent-soft)] text-[var(--theme-accent-ink)] font-semibold' : 'hover:bg-slate-50'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                    style={{
                      background:
                        t.id === 'midnight'
                          ? 'linear-gradient(135deg, #4F46E5 0%, #6366F1 55%, #7C3AED 100%)'
                          : `linear-gradient(135deg, ${t.sidebarSwatch} 0%, ${t.swatch} 100%)`,
                    }}
                  />
                  <span>{language === 'si' ? t.nameSi : t.name}</span>
                </span>
                {preference === t.id && <Check className="w-3.5 h-3.5" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const DarkModeToggle: React.FC<{
  language?: Language;
}> = ({ language: propLanguage }) => {
  const { darkMode, setDarkMode, language: ctxLanguage } = useApp();
  const language = propLanguage ?? ctxLanguage;
  return (
    <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50">
      <div className="flex items-center gap-3 min-w-0">
        <div
          className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border border-slate-200 bg-white"
          style={{ color: 'var(--theme-accent)' }}
        >
          {darkMode ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold text-[#0F172A]">
            {tr(darkMode ? 'Dark Mode' : 'Light Mode', language)}
          </p>
          <p className="text-[11px] text-[#64748B] truncate">
            {tr('Switch between light and dark appearance.', language)}
          </p>
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={darkMode}
        aria-label={tr('Toggle dark mode', language)}
        onClick={() => setDarkMode(!darkMode)}
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
          darkMode
            ? 'bg-[var(--theme-accent)] border-[var(--theme-accent)]'
            : 'bg-slate-300 border-slate-300'
        }`}
      >
        <span
          className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
            darkMode ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
};

export const ThemePaletteGrid: React.FC<{
  preference?: ThemePreference;
  onChange?: (pref: ThemePreference) => void;
  language?: Language;
  savedLabel?: string;
}> = ({
  preference: propPreference,
  onChange: propOnChange,
  language: propLanguage,
  savedLabel,
}) => {
  const app = useApp();
  const preference = propPreference ?? app.themePreference;
  const onChange = propOnChange ?? app.setThemePreference;
  const language = propLanguage ?? app.language;
  const [justSaved, setJustSaved] = useState(false);

  const pick = (pref: ThemePreference) => {
    onChange(pref);
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 2200);
  };

  return (
    <div className="space-y-3.5">
      <DarkModeToggle language={language} />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <button
          type="button"
          data-testid="settings-theme-auto"
          onClick={() => pick('auto')}
          className={`flex flex-col items-start p-3 rounded-xl border text-left transition-all ${
            preference === 'auto'
              ? 'border-[var(--theme-accent)] bg-[var(--theme-accent-soft)] ring-1 ring-[var(--theme-accent)]'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="w-full flex items-center justify-between mb-2">
            <span className="inline-flex w-6 h-6 rounded-full items-center justify-center bg-gradient-to-br from-sky-600 via-emerald-500 to-amber-500 text-white">
              <Sparkles className="w-3.5 h-3.5" />
            </span>
            {preference === 'auto' && <Check className="w-4 h-4 text-[var(--theme-accent)]" />}
          </div>
          <span className="text-xs font-bold text-[#10233F]">
            {tr('Auto', language)}
          </span>
          <span className="text-[10px] text-[#64748B] mt-0.5 leading-snug">
            {tr('Per page palette', language)}
          </span>
        </button>

        {THEMES.map((t) => {
          const selected = preference === t.id;
          return (
            <button
              key={t.id}
              type="button"
              data-testid={`settings-theme-${t.id}`}
              onClick={() => pick(t.id)}
              className={`flex flex-col items-start p-3 rounded-xl border text-left transition-all ${
                selected
                  ? 'border-[var(--theme-accent)] bg-[var(--theme-accent-soft)] ring-1 ring-[var(--theme-accent)]'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="w-full flex items-center justify-between mb-2">
                <span
                  className="w-6 h-6 rounded-full border border-black/15 shrink-0"
                  style={{
                    background:
                      t.id === 'midnight'
                        ? 'linear-gradient(135deg, #4F46E5 0%, #6366F1 55%, #7C3AED 100%)'
                        : `linear-gradient(135deg, ${t.sidebarSwatch} 0%, ${t.swatch} 100%)`,
                  }}
                />
                {selected && <Check className="w-4 h-4 text-[var(--theme-accent)]" />}
              </div>
              <span className="text-xs font-bold text-[#10233F]">
                {language === 'si' ? t.nameSi : t.name}
              </span>
              <span className="text-[10px] text-[#64748B] mt-0.5 leading-snug">
                {language === 'si' ? t.name : t.nameSi}
              </span>
            </button>
          );
        })}
      </div>

      <p className="text-[11px] text-[#64748B] flex items-center gap-1.5">
        <Check className={`w-3.5 h-3.5 transition-opacity ${justSaved ? 'text-[#15803D] opacity-100' : 'text-slate-400 opacity-70'}`} />
        <span className={justSaved ? 'text-[#15803D] font-semibold' : ''}>
          {justSaved
            ? tr(savedLabel || 'Theme saved to your account.', language)
            : tr('Your chosen color theme is saved automatically for this account.', language)}
        </span>
      </p>
    </div>
  );
};

