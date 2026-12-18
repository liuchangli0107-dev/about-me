import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  clearAuthToken,
  fetchCurrentUser,
  loginWithCredentials,
  logoutSession,
  readAuthToken,
  saveAuthToken,
  type AuthUser,
} from '../utils/auth';

interface AuthContextValue {
  readonly user: AuthUser | null;
  readonly token: string | null;
  readonly isBootstrapping: boolean;
  readonly login: (loginId: string, password: string) => Promise<AuthUser>;
  readonly logout: () => Promise<void>;
  readonly refreshUser: () => Promise<AuthUser | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ readonly children: React.ReactNode }> = ({
  children,
}) => {
  const [token, setToken] = useState<string | null>(() => readAuthToken());
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isBootstrapping, setIsBootstrapping] = useState<boolean>(
    () => readAuthToken() !== null,
  );

  const refreshUser = useCallback(async (): Promise<AuthUser | null> => {
    const activeToken = readAuthToken();
    if (!activeToken) {
      setToken(null);
      setUser(null);
      return null;
    }
    try {
      const me = await fetchCurrentUser(activeToken);
      if (!me) {
        clearAuthToken();
        setToken(null);
        setUser(null);
        return null;
      }
      setToken(activeToken);
      setUser(me);
      return me;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      if (!readAuthToken()) {
        if (active) setIsBootstrapping(false);
        return;
      }
      await refreshUser();
      if (active) setIsBootstrapping(false);
    };
    void init();
    return () => {
      active = false;
    };
  }, [refreshUser]);

  const login = useCallback(
    async (loginId: string, password: string): Promise<AuthUser> => {
      const result = await loginWithCredentials(loginId, password);
      saveAuthToken(result.token);
      setToken(result.token);
      setUser(result.user);
      return result.user;
    },
    [],
  );

  const logout = useCallback(async () => {
    const activeToken = readAuthToken();
    clearAuthToken();
    setToken(null);
    setUser(null);
    if (activeToken) {
      await logoutSession(activeToken);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isBootstrapping,
        login,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
