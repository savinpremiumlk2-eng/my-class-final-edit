/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AppProvider, useApp } from './data/dataService';
import { PublicSite } from './components/public/PublicSite';
import { AuthView, OnboardingWizard } from './components/auth/AuthViews';
import { OwnerDashboard } from './components/dashboard/OwnerDashboard';
import { PlatformOwnerPortal } from './components/platform/PlatformOwnerPortal';
import { ManagerDashboard } from './components/manager/ManagerDashboard';
import { TeacherDashboard } from './components/teacher/TeacherDashboard';
import { CardMarkerDashboard } from './components/marker/CardMarkerDashboard';
import { StudentParentPortal } from './components/portal/StudentParentPortal';
import { AccountHoldScreen } from './components/ui/AccountHoldScreen';
import { ToastHost } from './components/ui/SharedUI';
import { CrystalLanguageModal } from './components/ui/ThemeLangControls';
import { ErrorBoundary } from './components/ErrorBoundary';
import { detectUserRoleFromCredentials } from './utils/logic';

const SessionLoadingGate: React.FC = () => (
  <div className="min-h-screen theme-canvas flex items-center justify-center p-6">
    <div className="flex flex-col items-center gap-3 text-center">
      <div className="w-9 h-9 rounded-full border-3 border-slate-200 border-t-[var(--theme-accent)] animate-spin" />
      <p className="text-sm font-semibold text-slate-700">Reconnecting your session…</p>
    </div>
  </div>
);

const AppRouter: React.FC = () => {
  const {
    area,
    toasts,
    dismissToast,
    firebaseUser,
    sessionRestoring,
    staffSessionToken,
    staffAccount,
    holdState,
    showLanguageWelcome,
    selectWelcomeLanguage,
    tr,
  } = useApp();

  const hasRealSession = Boolean(firebaseUser || staffSessionToken);
  const isProtectedArea =
    area === 'dashboard' ||
    area === 'manager' ||
    area === 'teacher' ||
    area === 'card-marker' ||
    area === 'portal' ||
    area === 'onboarding';

  const isPlatformOwner = Boolean(
    firebaseUser && detectUserRoleFromCredentials(firebaseUser.email || '') === 'platform_owner',
  );

  const isHeldArea =
    !isPlatformOwner &&
    holdState !== null &&
    (area === 'auth' ||
      area === 'dashboard' ||
      area === 'manager' ||
      area === 'teacher' ||
      area === 'card-marker' ||
      area === 'portal' ||
      area === 'onboarding' ||
      area === 'staff-login');

  if (sessionRestoring && (isProtectedArea || area === 'auth' || area === 'staff-login')) {
    return (
      <>
        <SessionLoadingGate />
        <ToastHost toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <>
      {isHeldArea && holdState ? (
        <AccountHoldScreen hold={holdState} />
      ) : (
        <>
          {area === 'platform-owner' && <PlatformOwnerPortal />}
          {area === 'platform' && <PlatformOwnerPortal />}
          {area === 'public' && <PublicSite />}
          {area === 'auth' && <AuthView />}
          {area === 'staff-login' && <AuthView />}
          {area === 'onboarding' &&
            (firebaseUser ? (
              detectUserRoleFromCredentials(firebaseUser.email || '') === 'platform_owner' ? (
                <PlatformOwnerPortal />
              ) : (
                <OnboardingWizard />
              )
            ) : (
              <AuthView />
            ))}
          {area === 'dashboard' &&
            (firebaseUser ? (
              detectUserRoleFromCredentials(firebaseUser.email || '') === 'platform_owner' ? (
                <PlatformOwnerPortal />
              ) : (
                <OwnerDashboard />
              )
            ) : (
              <AuthView />
            ))}
          {area === 'manager' &&
            (staffSessionToken && staffAccount?.role === 'manager' ? <ManagerDashboard /> : <AuthView />)}
          {area === 'card-marker' &&
            (staffSessionToken && staffAccount?.role === 'card_marker' ? <CardMarkerDashboard /> : <AuthView />)}
          {area === 'teacher' && (hasRealSession ? <TeacherDashboard /> : <AuthView />)}
          {area === 'portal' && (hasRealSession ? <StudentParentPortal /> : <AuthView />)}
        </>
      )}
      <CrystalLanguageModal
        open={!sessionRestoring && showLanguageWelcome && area === 'public'}
        onSelect={selectWelcomeLanguage}
      />
      <ToastHost toasts={toasts} onDismiss={dismissToast} />
      <span className="sr-only">{tr('Ready')}</span>
    </>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppRouter />
      </AppProvider>
    </ErrorBoundary>
  );
}
