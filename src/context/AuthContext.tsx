import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, setAuthToken } from '../lib/api.ts';
import type { SafeUser } from '../shared/types.ts';

interface AuthContextValue {
  user: SafeUser | null;
  token: string | null;
  isCheckingAuth: boolean;
  envPasscodeConfigured: boolean;
  needsInitialCeoSetup: boolean;
  refreshBootstrapStatus: () => Promise<void>;
  login: (email: string, password: string) => Promise<SafeUser>;
  staffLogin: (staffCode: string, password: string) => Promise<SafeUser>;
  bootstrapCeo: (input: { fullName: string; email: string; phone?: string; password: string }) => Promise<SafeUser>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<SafeUser>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SafeUser | null>(null);
  const [token, setTokenState] = useState<string | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [envPasscodeConfigured, setEnvPasscodeConfigured] = useState(false);
  const [needsInitialCeoSetup, setNeedsInitialCeoSetup] = useState(false);

  const refreshBootstrapStatus = useCallback(async () => {
    try {
      const status = await apiRequest<{
        envPasscodeConfigured: boolean;
        needsInitialCeoSetup: boolean;
      }>('/api/auth/bootstrap-status');
      setEnvPasscodeConfigured(status.envPasscodeConfigured);
      setNeedsInitialCeoSetup(status.needsInitialCeoSetup);
    } catch {
      // Keep current state safely
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const [, meResult] = await Promise.allSettled([
          refreshBootstrapStatus(),
          apiRequest<{ user: SafeUser }>('/api/auth/me'),
        ]);
        if (!active) return;
        if (meResult.status === 'fulfilled' && meResult.value?.user) {
          setUser(meResult.value.user);
        } else {
          setAuthToken(null);
          setTokenState(null);
          setUser(null);
        }
      } finally {
        if (active) setIsCheckingAuth(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [refreshBootstrapStatus]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiRequest<{ token: string; user: SafeUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setAuthToken(res.token);
    setTokenState(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const staffLogin = useCallback(async (staffCode: string, password: string) => {
    const res = await apiRequest<{ token: string; user: SafeUser }>('/api/auth/staff-login', {
      method: 'POST',
      body: JSON.stringify({ staffCode, password }),
    });
    setAuthToken(res.token);
    setTokenState(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const bootstrapCeo = useCallback(
    async (input: { fullName: string; email: string; phone?: string; password: string }) => {
      const res = await apiRequest<{ token: string; user: SafeUser }>('/api/auth/bootstrap-ceo', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      setAuthToken(res.token);
      setTokenState(res.token);
      setUser(res.user);
      setNeedsInitialCeoSetup(false);
      return res.user;
    },
    []
  );

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    const res = await apiRequest<{ ok: boolean; token?: string; user: SafeUser }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    if (res.token) {
      setAuthToken(res.token);
      setTokenState(res.token);
    }
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(() => {
    void apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {
      // Clear local session state even if network request fails
    });
    setAuthToken(null);
    setTokenState(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isCheckingAuth,
        envPasscodeConfigured,
        needsInitialCeoSetup,
        refreshBootstrapStatus,
        login,
        staffLogin,
        bootstrapCeo,
        changePassword,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
