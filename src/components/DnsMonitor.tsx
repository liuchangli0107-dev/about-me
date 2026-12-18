import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { getApiEndpoint } from '../utils/auth';
import LoginCard from './LoginCard';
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

const DnsMonitor: React.FC = () => {
  const { user, token, isBootstrapping, logout } = useAuth();
  const [statuses, setStatuses] = useState<DeviceStatus[]>([]);
  const [fetchError, setFetchError] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const canViewDns = Boolean(
    user && token && user.is_active && (user.role === 'admin' || user.can_access_dns),
  );

  useEffect(() => {
    if (!canViewDns || !token) {
      return;
    }

    let isCancelled = false;
    let activeController: AbortController | null = null;

    const fetchStatus = async () => {
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;

      try {
        const response = await fetch(getApiEndpoint('/api/dns'), {
          cache: 'no-store',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          },
          signal: controller.signal,
        });

        if (isCancelled) {
          return;
        }

        if (response.status === 401) {
          await logout();
          return;
        }

        if (response.status === 403) {
          setFetchError('您的帳號尚未開通 DNS 監控權限，請聯繫管理員於後台開啟');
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
  }, [canViewDns, token, logout]);

  if (isBootstrapping) {
    return (
      <section id="dns-monitor" className="pt-28 pb-20 px-6 bg-ivory">
        <div className="max-w-md mx-auto p-8 bg-slate-900 border border-slate-700 rounded-2xl text-center text-slate-300 text-sm">
          正在驗證會員權限...
        </div>
      </section>
    );
  }

  if (!user) {
    return (
      <section id="dns-monitor" className="pt-28 pb-20 px-6 bg-ivory">
        <LoginCard
          title="DNS 監控系統 · 會員登入"
          subtitle="請使用管理員核發的會員帳密登入以檢視即時 DNS 設備狀態"
        />
      </section>
    );
  }

  if (!canViewDns) {
    return (
      <section id="dns-monitor" className="pt-28 pb-20 px-6 bg-ivory">
        <div className="max-w-lg mx-auto p-8 bg-slate-900 border border-slate-700 rounded-2xl text-center shadow-2xl text-slate-100">
          <h2 className="text-xl font-bold text-amber-300 mb-2">權限不足</h2>
          <p className="text-sm text-slate-400 mb-6">
            目前登入帳號「{user.name}（@{user.username}）」尚未開通 DNS 監控權限，請聯繫管理員於後台開啟。
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="px-5 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 transition-colors"
          >
            切換其他帳號
          </button>
        </div>
      </section>
    );
  }

  return (
    <section id="dns-monitor" className="pt-28 pb-20 px-6 bg-ivory">
      <div className="max-w-5xl mx-auto p-6 bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
          <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
            <span className="relative flex h-3 w-3 mt-1">
              <span className="animate-ping absolute inline-flex h-3 w-3 rounded-full bg-sky-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-sky-500"></span>
            </span>
            系統網路狀態
          </h2>
          <div className="flex items-center gap-3 text-xs">
            <span className="text-slate-400 font-mono">
              {user.name}（@{user.username}）
            </span>
            <button
              type="button"
              onClick={() => void logout()}
              className="text-slate-400 hover:text-slate-200 transition-colors"
            >
              登出系統
            </button>
          </div>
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
          ) : statuses.length > 0 ? (
            statuses.map((device) => {
              const hasLegacyStatus =
                typeof device.status === 'string' && device.status.length > 0;
              const badgeLabel = hasLegacyStatus ? device.status : 'ACTIVE';
              const isHealthy = hasLegacyStatus ? device.status === 'online' : true;

              return (
                <div
                  key={device.id ?? device.device_name}
                  className="group p-4 bg-slate-800/50 border border-slate-700 hover:border-sky-500/50 transition-all rounded-xl"
                >
                  <div className="flex justify-between items-start mb-2">
                    <span className="text-slate-200 font-medium">
                      {device.device_name}
                    </span>
                    <div
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        isHealthy
                          ? 'bg-green-500/10 text-green-400'
                          : 'bg-red-500/10 text-red-400'
                      }`}
                    >
                      {badgeLabel}
                    </div>
                  </div>
                  {device.domain && (
                    <p
                      className="text-xs text-sky-400/90 font-mono truncate mb-2"
                      title={device.domain}
                    >
                      {device.domain}
                    </p>
                  )}
                  <div className="flex items-end justify-between">
                    {typeof device.count === 'number' ? (
                      <span className="text-2xl font-mono font-light text-slate-100">
                        {device.count}
                        <span className="text-xs text-slate-400 ml-1">次</span>
                      </span>
                    ) : (
                      <span className="text-2xl font-mono font-light text-slate-100">
                        {device.latency ?? '--'}
                        <span className="text-xs text-slate-400 ml-1">ms</span>
                      </span>
                    )}
                    <TimeAgo timestamp={device.recorded_at} />
                  </div>
                </div>
              );
            })
          ) : (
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
