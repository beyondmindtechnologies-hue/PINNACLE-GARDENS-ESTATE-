/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy } from 'react';
import { MotionConfig } from 'framer-motion';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { ToastProvider } from './context/ToastContext.tsx';
import { WelcomePage } from './pages/WelcomePage.tsx';

// Route-level code splitting so dashboard/chart bundles never slow the initial cover page
const PropertiesPage = lazy(() =>
  import('./pages/PropertiesPage.tsx').then((m) => ({ default: m.PropertiesPage }))
);
const PropertyDetailPage = lazy(() =>
  import('./pages/PropertyDetailPage.tsx').then((m) => ({ default: m.PropertyDetailPage }))
);
const InvestmentPage = lazy(() =>
  import('./pages/InvestmentPage.tsx').then((m) => ({ default: m.InvestmentPage }))
);
const ConsultationPage = lazy(() =>
  import('./pages/ConsultationPage.tsx').then((m) => ({ default: m.ConsultationPage }))
);
const AboutPage = lazy(() =>
  import('./pages/AboutAndContactPages.tsx').then((m) => ({ default: m.AboutPage }))
);
const ContactPage = lazy(() =>
  import('./pages/AboutAndContactPages.tsx').then((m) => ({ default: m.ContactPage }))
);
const LoginPage = lazy(() =>
  import('./pages/LoginPage.tsx').then((m) => ({ default: m.LoginPage }))
);
const StaffActivatePage = lazy(() =>
  import('./pages/StaffActivatePage.tsx').then((m) => ({ default: m.StaffActivatePage }))
);
const StaffPortal = lazy(() =>
  import('./pages/StaffPortal.tsx').then((m) => ({ default: m.StaffPortal }))
);
const AdminPortal = lazy(() =>
  import('./pages/AdminPortal.tsx').then((m) => ({ default: m.AdminPortal }))
);

function RouteLoadingFallback() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-[#F3F6FC] text-[#0B1530]">
      <div className="w-9 h-9 rounded-full border-2 border-[#2F6BFF]/20 border-t-[#2F6BFF] animate-spin" />
      <p className="text-sm font-medium text-[#475467]">Loading...</p>
    </div>
  );
}

function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles: Array<'staff' | 'manager' | 'ceo'>;
  children: React.ReactNode;
}) {
  const { user, isCheckingAuth } = useAuth();
  if (isCheckingAuth) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-[#0B1530] text-white">
        <div className="w-10 h-10 rounded-full border-2 border-white/20 border-t-[#2F6BFF] animate-spin" />
        <p className="text-sm font-medium text-white/85 tracking-wide">
          Loading Pinnacle Gardens Estate...
        </p>
      </div>
    );
  }
  if (!user) return <Navigate to="/staff/login" replace />;
  if (user.mustChangePassword) return <Navigate to="/staff/login" replace />;
  if (!allowedRoles.includes(user.role)) {
    return (
      <Navigate
        to={user.role === 'ceo' || user.role === 'manager' ? '/admin/dashboard' : '/staff/dashboard'}
        replace
      />
    );
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Suspense fallback={<RouteLoadingFallback />}>
              <Routes>
                {/* Portal 1: Standalone Welcome / Cover Page (eager for instant paint) */}
                <Route path="/" element={<WelcomePage />} />

                {/* Portal 2: Public Customer Portal (No login required) */}
                <Route path="/properties" element={<PropertiesPage />} />
                <Route path="/properties/:id" element={<PropertyDetailPage />} />
                <Route path="/investment" element={<InvestmentPage />} />
                <Route path="/consultation" element={<ConsultationPage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/contact" element={<ContactPage />} />

                {/* Shared Authentication Screen */}
                <Route path="/staff/login" element={<LoginPage />} />
                <Route path="/staff/activate" element={<StaffActivatePage />} />

                {/* Portal 3a: Staff Workspace (Protected) */}
                <Route
                  path="/staff/dashboard"
                  element={
                    <ProtectedRoute allowedRoles={['staff', 'manager', 'ceo']}>
                      <StaffPortal />
                    </ProtectedRoute>
                  }
                />

                {/* Portal 3b: CEO / Management Portal (CEO & Manager roles; CEO-only endpoints remain strictly gated server-side) */}
                <Route
                  path="/admin/*"
                  element={
                    <ProtectedRoute allowedRoles={['ceo', 'manager']}>
                      <AdminPortal />
                    </ProtectedRoute>
                  }
                />

                {/* Fallback */}
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </MotionConfig>
  );
}
