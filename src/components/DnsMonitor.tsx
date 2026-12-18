import React, { useCallback, useEffect, useState } from 'react';
import TimeAgo from './TimeAgo';

interface DeviceStatus {
  id?: number;
  device_name: string;
  domain?: string;
  count?: number;
  status?: string;
  latency?: number | null;
  recorded_at: string;
}

interface TokenData {
  token: string;
  timestamp: number;
}

const STORAGE_KEY = 'monitor_token_data';
const ONE_HOUR_MS = 60 * 60 * 1000;
const CLOUD_RUN_API_BASE = 'https://api-backend-515652614351.asia-east1.run.app';
const SAME_ORIGIN_API_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  'home-dns-manager.web.app',
  'home-dns-manager.firebaseapp.com',
]);

function getDnsApiUrl(): string {
  const envBase = import.meta.env.VITE_API_BASE_URL?.trim();
  if (envBase) {
    return `${envBase.replace(/\/+$/, '')}/api/dns`;
  }
  if (typeof window !== 'undefined' && SAME_ORIGIN_API_HOSTS.has(window.location.hostname)) {
    return '/api/dns';
  }
  return `${CLOUD_RUN_API_BASE}/api/dns`;
}

function readValidToken(): string | null {
  const savedDataString = localStorage.getItem(STORAGE_KEY);
  if (!savedDataString) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(savedDataString);
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof (parsed as TokenData).token !== 'string' ||
      !(parsed as TokenData).token.trim() ||
      typeof (parsed as TokenData).timestamp !== 'number' ||
      !Number.isFinite((parsed as TokenData).timestamp)
    ) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }

    const { token, timestamp } = parsed as TokenData;
    if (Date.now() - timestamp > ONE_HOUR_MS) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }

    return token.trim();
  } catch {
    localStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

const DnsMonitor: React.FC = () => {
  const [statuses, setStatuses] = useState<DeviceStatus[]>([]);
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(() => readValidToken() !== null);
  const [password, setPassword] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [fetchError, setFetchError] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const handleLogout = useCallback((reason = '') => {
    localStorage.removeItem(STORAGE_KEY);
    setIsLoggedIn(false);
    setStatuses([]);
    setPassword('');
    setFetchError('');
    setError(reason);
    setIsLoading(true);
  }, []);

  useEffect(() => {
    if (!isLoggedIn) {
      return;
    }

    let isCancelled = false;
    let activeController: AbortController | null = null;

    const fetchStatus = async () => {
      const token = readValidToken();
      if (!token) {
        handleLogout('登入憑證已過期，請重新輸入訪問暗號');
        return;
      }

      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;

      try {
        const response = await fetch(getDnsApiUrl(), {
          cache: 'no-store',
          headers: {
            'X-Monitor-Token': token,
            'Accept': 'application/json'
          },
          signal: controller.signal
        });

        if (isCancelled) {
          return;
        }

        if (response.status === 401) {
          handleLogout('訪問暗號錯誤或已失效，請重新輸入');
          return;
        }

        if (!response.ok) {
          console.error('DNS Monitor 獲取失敗', response.status);
          setFetchError(`讀取監控數據失敗（HTTP ${response.status}）`);
          return;
        }

        const contentType = response.headers.get('content-type') ?? '';
        if (!contentType.includes('application/json')) {
          console.error('DNS Monitor 回傳非 JSON 內容', contentType);
          setFetchError('監控 API 回傳格式異常（非 JSON）');
          return;
        }

        const data: unknown = await response.json();
        if (isCancelled) {
          return;
        }

        if (!Array.isArray(data)) {
          console.error('DNS Monitor 回傳格式異常', data);
          setFetchError('後端回傳資料格式異常');
          return;
        }

        setStatuses(data as DeviceStatus[]);
        setFetchError('');
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        console.error('DNS Monitor 獲取失敗', err);
        if (!isCancelled) {
          setFetchError('無法連線至監控 API，將於 10 秒後重試');
        }
      } finally {
        if (!isCancelled && activeController === controller) {
          setIsLoading(false);
        }
      }
    };

    void fetchStatus();
    const timer = setInterval(() => {
      void fetchStatus();
    }, 10000);

    return () => {
      isCancelled = true;
      activeController?.abort();
      clearInterval(timer);
    };
  }, [isLoggedIn, handleLogout]);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = password.trim();
    if (trimmed) {
      const tokenData: TokenData = {
        token: trimmed,
        timestamp: Date.now()
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(tokenData));
      setIsLoading(true);
      setFetchError('');
      setError('');
      setIsLoggedIn(true);
    } else {
      setError('請輸入有效的訪問暗號');
    }
  };

  // --- 登入介面 ---
  if (!isLoggedIn) {
    return (
      <section id="dns-monitor" className="pt-28 pb-20 px-6 bg-ivory">
        <div className="max-w-lg mx-auto p-8 bg-slate-900 border border-slate-700 rounded-2xl text-center shadow-2xl">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-slate-800 rounded-full mb-4">
            <svg className="w-8 h-8 text-sky-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          </div>
          <h2 className="text-xl font-bold text-slate-100 mb-2">監控系統已鎖定</h2>
          <p className="text-slate-400 text-sm mb-6">請輸入 X-Monitor-Token 以解鎖數據</p>

          <form onSubmit={handleLogin} className="max-w-xs mx-auto">
            <input
              type="password"
              className="w-full bg-slate-800 text-white p-3 rounded-lg border border-slate-600 focus:border-sky-500 focus:ring-1 focus:ring-sky-500 outline-none transition-all mb-3 text-center"
              placeholder="輸入訪問暗號..."
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {error && <p className="text-red-400 text-xs mb-3">{error}</p>}
            <button type="submit" className="w-full bg-sky-600 hover:bg-sky-500 text-white font-bold py-3 rounded-lg transition-colors">
              確認解鎖
            </button>
          </form>
        </div>
      </section>
    );
  }

  // --- 數據面板 ---
  return (
    <section id="dns-monitor" className="pt-28 pb-20 px-6 bg-ivory">
      <div className="max-w-5xl mx-auto p-6 bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
          <span className="relative flex h-3 w-3 mt-1">
            <span className="animate-ping absolute inline-flex h-3 w-3 rounded-full bg-sky-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-3 w-3 bg-sky-500"></span>
          </span>
          系統網路狀態
        </h2>
        <button
          onClick={() => handleLogout()}
          className="text-xs text-slate-400 hover:text-slate-200 transition-colors"
        >
          登出系統
        </button>
      </div>

      {fetchError && (
        <div className="mb-4 px-4 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs">
          {fetchError}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {isLoading ? (
          <div className="col-span-full text-center py-4 text-slate-400 text-sm italic">
            正在獲取安全數據中...
          </div>
        ) : statuses.length > 0 ? statuses.map((device) => {
          const hasLegacyStatus = typeof device.status === 'string' && device.status.length > 0;
          const badgeLabel = hasLegacyStatus ? device.status : 'ACTIVE';
          const isHealthy = hasLegacyStatus ? device.status === 'online' : true;

          return (
            <div key={device.id ?? device.device_name} className="group p-4 bg-slate-800/50 border border-slate-700 hover:border-sky-500/50 transition-all rounded-xl">
              <div className="flex justify-between items-start mb-2">
                <span className="text-slate-200 font-medium">{device.device_name}</span>
                <div className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                  isHealthy ? 'bg-green-500/10 text-green-400' : 'bg-red-500/10 text-red-400'
                }`}>
                  {badgeLabel}
                </div>
              </div>
              {device.domain && (
                <p className="text-xs text-sky-400/90 font-mono truncate mb-2" title={device.domain}>
                  {device.domain}
                </p>
              )}
              <div className="flex items-end justify-between">
                {typeof device.count === 'number' ? (
                  <span className="text-2xl font-mono font-light text-slate-100">
                    {device.count}<span className="text-xs text-slate-400 ml-1">次</span>
                  </span>
                ) : (
                  <span className="text-2xl font-mono font-light text-slate-100">
                    {device.latency ?? '--'}<span className="text-xs text-slate-400 ml-1">ms</span>
                  </span>
                )}
                <TimeAgo timestamp={device.recorded_at} />
              </div>
            </div>
          );
        }) : (
          <div className="col-span-full text-center py-4 text-slate-400 text-sm italic">
            暫無數據，或所有監控裝置皆離線。
          </div>
        )}
      </div>
      </div>
    </section>
  );
};

export default DnsMonitor;
