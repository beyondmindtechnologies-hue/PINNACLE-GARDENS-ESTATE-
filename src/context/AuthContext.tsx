import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, setAuthToken } from '../lib/api.ts';
import type { SafeUser } from '../shared/types.ts';

export interface PersistenceStatus {
  mode: 'supabase' | 'local_json' | 'supabase_unavailable';
  authoritative?: boolean;
  tableReady: boolean;
  lastSyncedAt: string | null;
  lastError?: string | null;
}

interface AuthContextValue {
  user: SafeUser | null;
  token: string | null;
  isCheckingAuth: boolean;
  envPasscodeConfigured: boolean;
  sessionSecretConfigured: boolean;
  needsInitialCeoSetup: boolean;
  emailOtpReady: boolean;
  persistence: PersistenceStatus | null;
  refreshBootstrapStatus: () => Promise<void>;
  login: (email: string, password: string) => Promise<SafeUser>;
  staffLogin: (identifier: string, password: string) => Promise<SafeUser>;
  activateInvite: (input: { accessToken: string; password: string }) => Promise<SafeUser>;
  bootstrapCeo: (input: { fullName: string; email: string; phone?: string; password: string }) => Promise<SafeUser>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<SafeUser>;
  clearSession: () => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SafeUser | null>(null);
  const [token, setTokenState] = useState<string | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [envPasscodeConfigured, setEnvPasscodeConfigured] = useState(false);
  const [sessionSecretConfigured, setSessionSecretConfigured] = useState(true);
  const [needsInitialCeoSetup, setNeedsInitialCeoSetup] = useState(false);
  const [emailOtpReady, setEmailOtpReady] = useState(false);
  const [persistence, setPersistence] = useState<PersistenceStatus | null>(null);

  const clearSession = useCallback(() => {
    setAuthToken(null);
    setTokenState(null);
    setUser(null);
  }, []);

  const verifyActiveSession = useCallback(
    async (issuedToken: string | null): Promise<SafeUser> => {
      if (issuedToken) {
        setAuthToken(issuedToken);
        setTokenState(issuedToken);
      }
      try {
        const verified = await apiRequest<{ user: SafeUser }>('/api/auth/me');
        if (!verified?.user) {
          throw new Error('Your login succeeded, but your session could not be verified.');
        }
        setUser(verified.user);
        return verified.user;
      } catch {
        clearSession();
        throw new Error(
          'We could not finish signing you in. Please refresh the page and try again. If this keeps happening, contact the administrator.'
        );
      }
    },
    [clearSession]
  );

  const refreshBootstrapStatus = useCallback(async () => {
    try {
      const status = await apiRequest<{
        envPasscodeConfigured: boolean;
        sessionSecretConfigured?: boolean;
        needsInitialCeoSetup: boolean;
        emailOtpReady?: boolean;
        persistence?: PersistenceStatus;
      }>('/api/auth/bootstrap-status');
      setEnvPasscodeConfigured(status.envPasscodeConfigured);
      if (typeof status.sessionSecretConfigured === 'boolean') {
        setSessionSecretConfigured(status.sessionSecretConfigured);
      }
      setNeedsInitialCeoSetup(status.needsInitialCeoSetup);
      setEmailOtpReady(Boolean(status.emailOtpReady));
      if (status.persistence) {
        setPersistence(status.persistence);
      }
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
          clearSession();
        }
      } finally {
        if (active) setIsCheckingAuth(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [refreshBootstrapStatus, clearSession]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await apiRequest<{ token: string; user: SafeUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      return verifyActiveSession(res.token);
    },
    [verifyActiveSession]
  );

  const staffLogin = useCallback(
    async (identifier: string, password: string) => {
      const res = await apiRequest<{ token: string; user: SafeUser }>('/api/auth/staff-login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      return verifyActiveSession(res.token);
    },
    [verifyActiveSession]
  );

  const activateInvite = useCallback(
    async (input: { accessToken: string; password: string }) => {
      const res = await apiRequest<{ token: string; user: SafeUser }>('/api/auth/staff-activate', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      return verifyActiveSession(res.token);
    },
    [verifyActiveSession]
  );

  const bootstrapCeo = useCallback(
    async (input: { fullName: string; email: string; phone?: string; password: string }) => {
      const res = await apiRequest<{ token: string; user: SafeUser }>('/api/auth/bootstrap-ceo', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      const verified = await verifyActiveSession(res.token);
      setNeedsInitialCeoSetup(false);
      return verified;
    },
    [verifyActiveSession]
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

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Always clear local session state even if network request fails
    } finally {
      clearSession();
    }
  }, [clearSession]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isCheckingAuth,
        envPasscodeConfigured,
        sessionSecretConfigured,
        needsInitialCeoSetup,
        emailOtpReady,
        persistence,
        refreshBootstrapStatus,
        login,
        staffLogin,
        activateInvite,
        bootstrapCeo,
        changePassword,
        clearSession,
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
