import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Menu, X } from 'lucide-react';
import { LanguageToggle } from './ThemeLangControls';

export interface BottomNavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  active?: boolean;
  badge?: number;
  onClick: () => void;
}

export interface BottomNavGroup {
  title: string;
  items: BottomNavItem[];
}

export interface BottomNavFooterAction {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  danger?: boolean;
  onClick: () => void;
}

interface BottomNavBarProps {
  leftItems: [BottomNavItem, BottomNavItem];
  centerAction: BottomNavItem;
  rightItem: BottomNavItem;
  moreLabel?: string;
  groups: BottomNavGroup[];
  accountTitle?: string;
  accountSubtitle?: string;
  showLanguageInSheet?: boolean;
  sheetExtras?: React.ReactNode;
  footerActions?: BottomNavFooterAction[];
  mobileOnly?: boolean;
  tr?: (text: string) => string;
}

export const BottomNavBar: React.FC<BottomNavBarProps> = ({
  leftItems,
  centerAction,
  rightItem,
  moreLabel = 'More',
  groups,
  accountTitle,
  accountSubtitle,
  showLanguageInSheet = false,
  sheetExtras,
  footerActions = [],
  mobileOnly = false,
  tr = (s) => s,
}) => {
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moreOpen]);

  const CenterIcon = centerAction.icon;
  const visibleIds = new Set([leftItems[0].id, leftItems[1].id, centerAction.id, rightItem.id]);
  const hasActiveInMore = groups.some((g) => g.items.some((i) => i.active && !visibleIds.has(i.id)));

  const renderTab = (item: BottomNavItem) => {
    const Icon = item.icon;
    const active = Boolean(item.active);
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => {
          setMoreOpen(false);
          item.onClick();
        }}
        aria-current={active ? 'page' : undefined}
        className={`relative flex flex-col items-center justify-center gap-0.5 sm:gap-1 min-h-[46px] sm:min-h-[52px] px-0.5 sm:px-1 rounded-xl transition-colors focus-visible:outline-[var(--theme-accent)] ${
          active
            ? 'text-[var(--theme-accent)] font-bold'
            : 'text-[#64748B] hover:text-[#0F172A] font-medium'
        }`}
      >
        <span className="relative inline-flex items-center justify-center">
          <Icon className={`w-[18px] h-[18px] sm:w-5 sm:h-5 ${active ? 'stroke-[2.3]' : 'stroke-[1.9]'}`} />
          {typeof item.badge === 'number' && item.badge > 0 && (
            <span className="absolute -top-1.5 -right-2.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#DC2626] text-white text-[9px] font-bold font-mono-num flex items-center justify-center leading-none">
              {item.badge > 99 ? '99+' : item.badge}
            </span>
          )}
        </span>
        <span className="text-[10px] sm:text-[11px] leading-tight whitespace-nowrap truncate max-w-[68px] sm:max-w-[76px]">
          {tr(item.label)}
        </span>
      </button>
    );
  };

  const content = (
    <>
      {/* Fixed Bottom Bar on mobile, Centered Floating Dock on tablet & desktop (no CSS transform/backdrop-filter on fixed layer to prevent compositor dropouts) */}
      <div className={`no-print pointer-events-none fixed inset-x-0 bottom-0 z-[45] flex justify-center md:bottom-4 md:px-4${mobileOnly ? ' md:hidden' : ''}`}>
        <nav
          data-bottom-nav="true"
          aria-label={tr('Primary account navigation')}
          className="pointer-events-auto w-full bg-white border-t border-slate-200 shadow-[0_-4px_24px_rgba(15,23,42,0.08)] pb-safe md:max-w-[600px] md:rounded-2xl md:border md:border-slate-200 md:shadow-[0_12px_36px_rgba(15,23,42,0.14)] md:pb-0"
        >
          <div className="grid grid-cols-5 items-end h-[58px] sm:h-[64px] px-1 sm:px-3">
            {renderTab(leftItems[0])}
            {renderTab(leftItems[1])}

            {/* Raised Floating Center Action Button */}
            <div className="flex flex-col items-center justify-end pb-1 sm:pb-1.5 relative">
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  centerAction.onClick();
                }}
                aria-current={centerAction.active ? 'page' : undefined}
                aria-label={tr(centerAction.label)}
                className="group flex flex-col items-center focus-visible:outline-[var(--theme-accent)] focus-visible:rounded-2xl"
              >
                <span
                  className={`-mt-6 sm:-mt-8 w-12 h-12 sm:w-14 sm:h-14 rounded-full border-[3px] sm:border-4 border-white bottom-fab-gradient text-white flex items-center justify-center transition-transform duration-150 group-hover:-translate-y-0.5 group-active:scale-95 ${
                    centerAction.active ? 'ring-2 ring-[var(--theme-accent)]/35' : ''
                  }`}
                >
                  <CenterIcon className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.2]" />
                </span>
                <span
                  className={`mt-0.5 sm:mt-1 text-[9.5px] sm:text-[10.5px] font-extrabold tracking-tight uppercase leading-none whitespace-nowrap truncate max-w-[72px] sm:max-w-[82px] ${
                    centerAction.active ? 'text-[var(--theme-accent)]' : 'text-[var(--theme-accent-ink)]'
                  }`}
                >
                  {tr(centerAction.label)}
                </span>
              </button>
            </div>

            {renderTab(rightItem)}

            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-expanded={moreOpen}
              aria-haspopup="dialog"
              className={`relative flex flex-col items-center justify-center gap-0.5 sm:gap-1 min-h-[46px] sm:min-h-[52px] px-0.5 sm:px-1 rounded-xl transition-colors focus-visible:outline-[var(--theme-accent)] ${
                moreOpen || hasActiveInMore
                  ? 'text-[var(--theme-accent)] font-bold'
                  : 'text-[#64748B] hover:text-[#0F172A] font-medium'
              }`}
            >
              <Menu className={`w-[18px] h-[18px] sm:w-5 sm:h-5 ${moreOpen || hasActiveInMore ? 'stroke-[2.3]' : 'stroke-[1.9]'}`} />
              <span className="text-[10px] sm:text-[11px] leading-tight whitespace-nowrap truncate max-w-[68px] sm:max-w-[76px]">
                {tr(moreLabel)}
              </span>
            </button>
          </div>
        </nav>
      </div>

      {/* "More" Bottom Sheet (Mobile) / Centered Floating Menu (Tablet & Desktop) */}
      {moreOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-end md:items-center justify-center md:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={tr('All Sections & Controls')}
        >
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px]"
            onClick={() => setMoreOpen(false)}
          />
          <div className="relative z-10 w-full md:max-w-lg max-h-[84vh] bg-white rounded-t-3xl md:rounded-2xl border border-slate-200 shadow-[0_-12px_40px_rgba(15,23,42,0.16)] md:shadow-2xl flex flex-col overflow-hidden animate-sheet-up">
            {/* Drag handle for mobile feel */}
            <div className="md:hidden pt-2.5 pb-1 flex justify-center shrink-0">
              <span className="w-10 h-1 rounded-full bg-slate-200" />
            </div>

            {/* Header */}
            <div className="px-4 sm:px-5 py-2.5 sm:py-3.5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#0F172A] truncate">
                  {accountTitle || tr('Navigation & Menu')}
                </p>
                {accountSubtitle && (
                  <p className="text-[11px] sm:text-xs text-[#64748B] truncate mt-0.5">{accountSubtitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label={tr('Close menu')}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-slate-100 text-[#475569] hover:bg-slate-200 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable grouped sections */}
            <div className="flex-1 overflow-y-auto thin-scroll px-3.5 sm:px-5 py-3 sm:py-4 space-y-4 sm:space-y-5">
              {groups.map((group) => (
                <div key={group.title}>
                  <p className="px-1 text-[10.5px] sm:text-[11px] font-bold tracking-wider uppercase text-[#64748B] mb-1.5 sm:mb-2">
                    {tr(group.title)}
                  </p>
                  <div className="grid grid-cols-2 gap-1.5 sm:gap-2">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = Boolean(item.active);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setMoreOpen(false);
                            item.onClick();
                          }}
                          className={`flex items-center gap-2 sm:gap-2.5 px-2.5 sm:px-3 py-2 sm:py-3 rounded-xl border text-left transition-all min-h-[42px] sm:min-h-[48px] ${
                            active
                              ? 'bg-[var(--theme-accent-soft)] border-[var(--theme-accent)]/40 text-[var(--theme-accent-ink)] font-bold'
                              : 'bg-[#F8FAFC] border-slate-200/80 text-[#0F172A] hover:bg-white hover:border-slate-300 font-medium'
                          }`}
                        >
                          <span
                            className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center shrink-0 ${
                              active
                                ? 'bg-[var(--theme-accent)] text-white'
                                : 'bg-white border border-slate-200 text-[#475569]'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                          </span>
                          <span className="text-[11.5px] sm:text-xs leading-tight line-clamp-2 flex-1 min-w-0">
                            {tr(item.label)}
                          </span>
                          {typeof item.badge === 'number' && item.badge > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-[#DC2626] text-white text-[10px] font-bold font-mono-num shrink-0">
                              {item.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              {sheetExtras && (
                <div className="pt-2 border-t border-slate-100">{sheetExtras}</div>
              )}

              {showLanguageInSheet && (
                <div className="pt-2.5 sm:pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-[#475569]">{tr('Language')}</span>
                  <LanguageToggle compact />
                </div>
              )}
            </div>

            {/* Footer actions */}
            {footerActions.length > 0 && (
              <div
                className={`px-3.5 sm:px-5 py-2.5 sm:py-3 border-t border-slate-100 bg-[#F8FAFC] gap-2 shrink-0 pb-safe md:pb-3 ${
                  footerActions.length === 2
                    ? 'grid grid-cols-2 sm:flex sm:items-center'
                    : 'flex flex-wrap items-center'
                }`}
              >
                {footerActions.map((act) => {
                  const Icon = act.icon;
                  return (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        act.onClick();
                      }}
                      className={`sm:flex-1 inline-flex items-center justify-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-2 sm:py-2.5 rounded-xl text-[11.5px] sm:text-xs font-semibold border transition-colors whitespace-nowrap ${
                        act.danger
                          ? 'bg-white border-rose-200 text-[#DC2626] hover:bg-rose-50'
                          : 'bg-white border-slate-200 text-[#0F172A] hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                      <span className="truncate">{tr(act.label)}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );

  if (typeof document === 'undefined') return content;
  return createPortal(content, document.body);
};
