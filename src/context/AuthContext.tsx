import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  AUTH_IDLE_TIMEOUT_MS,
  AUTH_LAST_ACTIVITY_KEY,
  AUTH_TOKEN_KEY,
  clearAuthToken,
  fetchCurrentUser,
  isAuthSessionIdle,
  loginWithCredentials,
  logoutSession,
  readAuthToken,
  readLastAuthActivity,
  saveAuthToken,
  touchAuthActivity,
  type AuthUser,
} from '../utils/auth';

const ACTIVITY_WRITE_THROTTLE_MS = 30 * 1000;
const IDLE_CHECK_INTERVAL_MS = 30 * 1000;
const HEARTBEAT_INTERVAL_MS = 15 * 60 * 1000;
const IDLE_LOGOUT_NOTICE = '因超過 1 小時未操作，系統已自動登出，請重新登入。';

interface AuthContextValue {
  readonly user: AuthUser | null;
  readonly token: string | null;
  readonly isBootstrapping: boolean;
  readonly sessionNotice: string;
  readonly clearSessionNotice: () => void;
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
  const [sessionNotice, setSessionNotice] = useState<string>('');
  const [isBootstrapping, setIsBootstrapping] = useState<boolean>(
    () => readAuthToken() !== null,
  );
  const lastActivityRef = useRef<number>(0);
  const lastActivityWriteRef = useRef<number>(0);
  const lastHeartbeatRef = useRef<number>(0);

  const clearSessionNotice = useCallback(() => {
    setSessionNotice('');
  }, []);

  const performLogout = useCallback(async (notice: string = '') => {
    const activeToken = readAuthToken();
    clearAuthToken();
    setToken(null);
    setUser(null);
    if (notice) {
      setSessionNotice(notice);
    }
    if (activeToken) {
      await logoutSession(activeToken);
    }
  }, []);

  const refreshUser = useCallback(async (): Promise<AuthUser | null> => {
    const activeToken = readAuthToken();
    if (!activeToken) {
      setToken(null);
      setUser(null);
      return null;
    }
    if (isAuthSessionIdle()) {
      await performLogout(IDLE_LOGOUT_NOTICE);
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
      const now = Date.now();
      lastActivityRef.current = now;
      lastHeartbeatRef.current = now;
      touchAuthActivity(now);
      setToken(activeToken);
      setUser(me);
      return me;
    } catch {
      return null;
    }
  }, [performLogout]);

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

  // 監聽會員操作、跨分頁活動與 1 小時閒置自動登出
  useEffect(() => {
    if (!token || !user) {
      return;
    }

    const initNow = Date.now();
    if (lastActivityRef.current === 0) {
      lastActivityRef.current = readLastAuthActivity() ?? initNow;
    }
    if (lastHeartbeatRef.current === 0) {
      lastHeartbeatRef.current = initNow;
    }

    const recordActivity = () => {
      const now = Date.now();
      lastActivityRef.current = now;
      if (now - lastActivityWriteRef.current >= ACTIVITY_WRITE_THROTTLE_MS) {
        lastActivityWriteRef.current = now;
        touchAuthActivity(now);
      }
    };

    const checkIdleAndHeartbeat = () => {
      const now = Date.now();
      const storedLast = readLastAuthActivity();
      const latestActivity =
        storedLast !== null
          ? Math.max(lastActivityRef.current, storedLast)
          : lastActivityRef.current;
      lastActivityRef.current = latestActivity;

      if (now - latestActivity >= AUTH_IDLE_TIMEOUT_MS) {
        void performLogout(IDLE_LOGOUT_NOTICE);
        return;
      }

      // 若會員持續有本機互動（例如下戰棋），每 15 分鐘靜默續約後端 Token 活動時間
      if (
        latestActivity > lastHeartbeatRef.current &&
        now - lastHeartbeatRef.current >= HEARTBEAT_INTERVAL_MS
      ) {
        lastHeartbeatRef.current = now;
        void fetchCurrentUser(token)
          .then((me) => {
            if (!me) {
              clearAuthToken();
              setToken(null);
              setUser(null);
              setSessionNotice(IDLE_LOGOUT_NOTICE);
            }
          })
          .catch(() => {
            // 網路暫時異常不強制踢出
          });
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkIdleAndHeartbeat();
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === AUTH_TOKEN_KEY && !e.newValue) {
        setToken(null);
        setUser(null);
      } else if (e.key === AUTH_LAST_ACTIVITY_KEY && e.newValue) {
        const parsed = Number(e.newValue);
        if (Number.isFinite(parsed) && parsed > lastActivityRef.current) {
          lastActivityRef.current = parsed;
        }
      }
    };

    const activityEvents: readonly (keyof WindowEventMap)[] = [
      'pointerdown',
      'keydown',
      'wheel',
      'touchstart',
      'click',
    ];
    for (const evt of activityEvents) {
      window.addEventListener(evt, recordActivity, { passive: true });
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('storage', handleStorage);

    const timer = window.setInterval(checkIdleAndHeartbeat, IDLE_CHECK_INTERVAL_MS);

    return () => {
      for (const evt of activityEvents) {
        window.removeEventListener(evt, recordActivity);
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('storage', handleStorage);
      window.clearInterval(timer);
    };
  }, [token, user, performLogout]);

  const login = useCallback(
    async (loginId: string, password: string): Promise<AuthUser> => {
      const result = await loginWithCredentials(loginId, password);
      const now = Date.now();
      lastActivityRef.current = now;
      lastActivityWriteRef.current = now;
      lastHeartbeatRef.current = now;
      saveAuthToken(result.token);
      setSessionNotice('');
      setToken(result.token);
      setUser(result.user);
      return result.user;
    },
    [],
  );

  const logout = useCallback(async () => {
    setSessionNotice('');
    await performLogout('');
  }, [performLogout]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isBootstrapping,
        sessionNotice,
        clearSessionNotice,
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
