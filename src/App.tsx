/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { MotionConfig } from 'framer-motion';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { ToastProvider } from './context/ToastContext.tsx';
import { WelcomePage } from './pages/WelcomePage.tsx';
import { PropertiesPage } from './pages/PropertiesPage.tsx';
import { PropertyDetailPage } from './pages/PropertyDetailPage.tsx';
import { InvestmentPage } from './pages/InvestmentPage.tsx';
import { ConsultationPage } from './pages/ConsultationPage.tsx';
import { AboutPage, ContactPage } from './pages/AboutAndContactPages.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { StaffPortal } from './pages/StaffPortal.tsx';
import { AdminPortal } from './pages/AdminPortal.tsx';

function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles: Array<'staff' | 'ceo'>;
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
    return <Navigate to={user.role === 'ceo' ? '/admin/dashboard' : '/staff/dashboard'} replace />;
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              {/* Portal 1: Standalone Welcome / Cover Page */}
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

              {/* Portal 3a: Staff Workspace (Protected) */}
              <Route
                path="/staff/dashboard"
                element={
                  <ProtectedRoute allowedRoles={['staff', 'ceo']}>
                    <StaffPortal />
                  </ProtectedRoute>
                }
              />

              {/* Portal 3b: CEO / Administrator Portal (CEO Role Strictly Required) */}
              <Route
                path="/admin/*"
                element={
                  <ProtectedRoute allowedRoles={['ceo']}>
                    <AdminPortal />
                  </ProtectedRoute>
                }
              />

              {/* Fallback */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </MotionConfig>
  );
}
