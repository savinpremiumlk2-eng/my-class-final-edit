import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { tr } from '../data/translations';
import type { Language } from '../types';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  detail: string;
}

function getPreferredLang(): Language {
  try {
    const raw = localStorage.getItem('myclass_lang_v1');
    if (raw === 'si' || raw === 'en' || raw === 'ta') return raw;
  } catch {
    // ignore
  }
  return 'en';
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '', detail: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = 'Something went wrong while loading your workspace.';
    let detail = error.message;
    try {
      const parsed = JSON.parse(error.message) as {
        error?: string;
        operationType?: string;
        path?: string | null;
      };
      if (parsed && typeof parsed.error === 'string') {
        message = parsed.error.toLowerCase().includes('permission')
          ? 'Firestore denied access for this request. Confirm your email is verified and your Firestore security rules match this app.'
          : parsed.error;
        detail = `${parsed.operationType ?? 'operation'} on ${parsed.path ?? 'firestore'}`;
      }
    } catch {
      // Plain non-JSON error
    }
    return { hasError: true, message, detail };
  }

  render() {
    if (this.state.hasError) {
      const lang = getPreferredLang();
      return (
        <div className="min-h-screen theme-canvas flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[var(--theme-border)] rounded-2xl p-6 text-center shadow-sm">
            <div className="w-12 h-12 rounded-xl bg-red-50 text-[#DC2626] flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="mt-4 text-lg font-bold text-[var(--theme-ink)]">
              {tr('Workspace Error', lang)}
            </h1>
            <p className="mt-2 text-sm text-[#475569] leading-relaxed">
              {tr(this.state.message, lang)}
            </p>
            {this.state.detail && (
              <p className="mt-2 text-xs text-[#64748B] font-mono break-all">{this.state.detail}</p>
            )}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '', detail: '' })}
                className="px-4 py-2 text-sm font-semibold text-[var(--theme-ink)] border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                {tr('Dismiss', lang)}
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg theme-accent-btn"
              >
                <RefreshCw className="w-4 h-4" />
                {tr('Reload Application', lang)}
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
