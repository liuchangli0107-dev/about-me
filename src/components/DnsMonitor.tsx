import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  created_at?: string;
  updated_at?: string;
}

interface DnsLogRecord {
  id: number;
  device_name: string;
  domain: string;
  count: number;
  recorded_at: string;
  created_at?: string;
  updated_at?: string;
}

interface DnsLogsMeta {
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}

interface DnsLogsSummary {
  total_records: number;
  total_count: number;
  unique_domains: number;
  devices: string[];
}

type SortOption =
  | 'recorded_at_desc'
  | 'count_desc'
  | 'domain_asc'
  | 'recorded_at_asc';

type PerPageOption = 25 | 50 | 100;
const PER_PAGE_OPTIONS: readonly PerPageOption[] = [25, 50, 100];

function escapeCsvCell(raw: string | number | undefined): string {
  const str = raw === undefined ? '' : String(raw);
  const safe =
    str.length > 0 && ['=', '+', '-', '@', '\t', '\r'].includes(str[0])
      ? `'${str}`
      : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function triggerCsvDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function formatDateTime(value?: string): string {
  if (!value) return '—';
  const parsed = new Date(value.includes('T') ? value : value.replace(' ', 'T'));
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString('zh-TW', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

const DnsMonitor: React.FC = () => {
  const { user, token, isBootstrapping, logout } = useAuth();
  const [statuses, setStatuses] = useState<DeviceStatus[]>([]);
  const [fetchError, setFetchError] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Detail logs list state
  const [logs, setLogs] = useState<DnsLogRecord[]>([]);
  const [logsMeta, setLogsMeta] = useState<DnsLogsMeta>({
    current_page: 1,
    last_page: 1,
    per_page: 25,
    total: 0,
  });
  const [logsSummary, setLogsSummary] = useState<DnsLogsSummary>({
    total_records: 0,
    total_count: 0,
    unique_domains: 0,
    devices: [],
  });
  const [isLogsLoading, setIsLogsLoading] = useState<boolean>(true);
  const [logsError, setLogsError] = useState<string>('');
  const [isFallbackMode, setIsFallbackMode] = useState<boolean>(false);

  // Filter / Sort / Pagination state
  const [selectedDevice, setSelectedDevice] = useState<string>('');
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [sortBy, setSortBy] = useState<SortOption>('recorded_at_desc');
  const [perPage, setPerPage] = useState<PerPageOption>(25);
  const [page, setPage] = useState<number>(1);
  const [refreshNonce, setRefreshNonce] = useState<number>(0);
  const [isExportingCsv, setIsExportingCsv] = useState<boolean>(false);

  // Expanded row detail & copy feedback
  const [expandedRowKey, setExpandedRowKey] = useState<string | null>(null);
  const [copiedDomain, setCopiedDomain] = useState<string | null>(null);

  const canViewDns = Boolean(
    user && token && user.is_active && (user.role === 'admin' || user.can_access_dns),
  );

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Poll summary device cards (/api/dns) every 10s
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

        if (isCancelled) return;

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
        if (isCancelled) return;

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
  }, [canViewDns, token, logout, refreshNonce]);

  // Fetch detailed logs (/api/dns/logs) on filter/sort/page change & 10s poll
  useEffect(() => {
    if (!canViewDns || !token) {
      return;
    }

    let isCancelled = false;
    let activeController: AbortController | null = null;

    const fetchLogs = async () => {
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;

      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('per_page', String(perPage));
      params.set('sort', sortBy);
      if (selectedDevice) params.set('device', selectedDevice);
      if (debouncedSearch) params.set('search', debouncedSearch);
      if (dateFilter) params.set('date', dateFilter);

      try {
        const response = await fetch(
          getApiEndpoint(`/api/dns/logs?${params.toString()}`),
          {
            cache: 'no-store',
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: 'application/json',
            },
            signal: controller.signal,
          },
        );

        if (isCancelled) return;

        if (response.status === 401) {
          await logout();
          return;
        }

        if (response.status === 404) {
          // Graceful fallback if remote Cloud Run backend hasn't been redeployed with /api/dns/logs yet
          setIsFallbackMode(true);
          setLogsError('');
          return;
        }

        if (response.status === 403) {
          setLogsError('無權檢視詳細 DNS 紀錄');
          return;
        }

        if (!response.ok) {
          setLogsError(`讀取詳情列表失敗（HTTP ${response.status}）`);
          return;
        }

        const payload = (await response.json()) as {
          data?: DnsLogRecord[];
          meta?: DnsLogsMeta;
          summary?: DnsLogsSummary;
        };
        if (isCancelled) return;

        setIsFallbackMode(false);
        setLogs(Array.isArray(payload.data) ? payload.data : []);
        if (payload.meta) {
          setLogsMeta(payload.meta);
        }
        if (payload.summary) {
          setLogsSummary(payload.summary);
        }
        setLogsError('');
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (!isCancelled) {
          setLogsError('無法連線至詳情列表 API，將於 10 秒後重試');
        }
      } finally {
        if (!isCancelled && activeController === controller) {
          setIsLogsLoading(false);
        }
      }
    };

    void fetchLogs();
    const timer = setInterval(() => {
      void fetchLogs();
    }, 10000);

    return () => {
      isCancelled = true;
      activeController?.abort();
      clearInterval(timer);
    };
  }, [
    canViewDns,
    token,
    logout,
    selectedDevice,
    debouncedSearch,
    dateFilter,
    sortBy,
    perPage,
    page,
    refreshNonce,
  ]);

  // Fallback derived records when /api/dns/logs isn't deployed on remote backend yet
  const fallbackDerived = useMemo(() => {
    const baseRecords: DnsLogRecord[] = statuses.map((s, idx) => ({
      id: s.id ?? idx + 1,
      device_name: s.device_name,
      domain: s.domain ?? '—',
      count: typeof s.count === 'number' ? s.count : 0,
      recorded_at: s.recorded_at,
      created_at: s.created_at,
      updated_at: s.updated_at,
    }));

    const filtered = baseRecords.filter((rec) => {
      if (selectedDevice && rec.device_name !== selectedDevice) return false;
      if (dateFilter && !rec.recorded_at.startsWith(dateFilter)) return false;
      if (debouncedSearch) {
        const kw = debouncedSearch.toLowerCase();
        if (
          !rec.domain.toLowerCase().includes(kw) &&
          !rec.device_name.toLowerCase().includes(kw)
        ) {
          return false;
        }
      }
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      if (sortBy === 'count_desc') return b.count - a.count;
      if (sortBy === 'domain_asc') return a.domain.localeCompare(b.domain);
      if (sortBy === 'recorded_at_asc') {
        return a.recorded_at.localeCompare(b.recorded_at);
      }
      return b.recorded_at.localeCompare(a.recorded_at);
    });

    const uniqueDomains = new Set(sorted.map((r) => r.domain)).size;
    const totalCount = sorted.reduce((sum, r) => sum + r.count, 0);
    const devices = Array.from(new Set(baseRecords.map((r) => r.device_name))).sort();

    return {
      records: sorted,
      summary: {
        total_records: sorted.length,
        total_count: totalCount,
        unique_domains: uniqueDomains,
        devices,
      },
    };
  }, [statuses, selectedDevice, dateFilter, debouncedSearch, sortBy]);

  const displayedLogs = isFallbackMode
    ? fallbackDerived.records.slice((page - 1) * perPage, page * perPage)
    : logs;
  const displayedSummary = isFallbackMode ? fallbackDerived.summary : logsSummary;
  const displayedMeta: DnsLogsMeta = isFallbackMode
    ? {
        current_page: page,
        last_page: Math.max(1, Math.ceil(fallbackDerived.records.length / perPage)),
        per_page: perPage,
        total: fallbackDerived.records.length,
      }
    : logsMeta;

  const deviceOptions = useMemo(() => {
    const set = new Set<string>(displayedSummary.devices);
    for (const s of statuses) {
      if (s.device_name) set.add(s.device_name);
    }
    return Array.from(set).sort();
  }, [displayedSummary.devices, statuses]);

  const maxRowCount = useMemo(
    () => displayedLogs.reduce((max, r) => Math.max(max, r.count), 1),
    [displayedLogs],
  );

  const hasActiveFilters = Boolean(
    selectedDevice || searchInput.trim() || dateFilter || sortBy !== 'recorded_at_desc',
  );

  const handleResetFilters = () => {
    setSelectedDevice('');
    setSearchInput('');
    setDebouncedSearch('');
    setDateFilter('');
    setSortBy('recorded_at_desc');
    setPage(1);
    setExpandedRowKey(null);
  };

  const handleToggleDeviceFilter = (deviceName: string) => {
    setSelectedDevice((prev) => (prev === deviceName ? '' : deviceName));
    setPage(1);
    setExpandedRowKey(null);
  };

  const handleCopyDomain = useCallback(async (domain: string) => {
    try {
      await navigator.clipboard.writeText(domain);
      setCopiedDomain(domain);
      setTimeout(() => {
        setCopiedDomain((prev) => (prev === domain ? null : prev));
      }, 1800);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  }, []);

  const handleExportCsv = useCallback(async () => {
    if (!token || isExportingCsv) return;
    setIsExportingCsv(true);
    setLogsError('');

    const timestampTag = new Date()
      .toISOString()
      .replace(/[-:T]/g, '')
      .slice(0, 14);
    const defaultFilename = `dns-logs-${timestampTag}.csv`;

    const exportClientSide = (records: DnsLogRecord[]) => {
      const header = ['ID', '設備名稱', '網域', '請求次數', '記錄時間', '寫入時間', '最後更新'];
      const lines = [
        header.join(','),
        ...records.map((r) =>
          [
            escapeCsvCell(r.id),
            escapeCsvCell(r.device_name),
            escapeCsvCell(r.domain),
            escapeCsvCell(r.count),
            escapeCsvCell(r.recorded_at),
            escapeCsvCell(r.created_at ?? ''),
            escapeCsvCell(r.updated_at ?? ''),
          ].join(','),
        ),
      ];
      const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
        type: 'text/csv;charset=utf-8',
      });
      triggerCsvDownload(blob, defaultFilename);
    };

    try {
      if (isFallbackMode) {
        exportClientSide(fallbackDerived.records);
        return;
      }

      const params = new URLSearchParams();
      params.set('sort', sortBy);
      if (selectedDevice) params.set('device', selectedDevice);
      if (debouncedSearch) params.set('search', debouncedSearch);
      if (dateFilter) params.set('date', dateFilter);

      const response = await fetch(
        getApiEndpoint(`/api/dns/logs/export?${params.toString()}`),
        {
          cache: 'no-store',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'text/csv, application/json',
          },
        },
      );

      if (response.status === 401) {
        await logout();
        return;
      }

      if (response.status === 404) {
        exportClientSide(displayedLogs);
        return;
      }

      if (!response.ok) {
        setLogsError(`匯出 CSV 失敗（HTTP ${response.status}）`);
        return;
      }

      const blob = await response.blob();
      const disposition = response.headers.get('content-disposition') ?? '';
      const match = disposition.match(/filename="?([^";]+)"?/i);
      triggerCsvDownload(blob, match?.[1] ?? defaultFilename);
    } catch {
      setLogsError('匯出 CSV 時發生網路錯誤，請稍後再試');
    } finally {
      setIsExportingCsv(false);
    }
  }, [
    token,
    isExportingCsv,
    isFallbackMode,
    fallbackDerived.records,
    sortBy,
    selectedDevice,
    debouncedSearch,
    dateFilter,
    logout,
    displayedLogs,
  ]);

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

  const pageStart =
    displayedMeta.total === 0
      ? 0
      : (displayedMeta.current_page - 1) * displayedMeta.per_page + 1;
  const pageEnd = Math.min(
    displayedMeta.total,
    displayedMeta.current_page * displayedMeta.per_page,
  );

  return (
    <section id="dns-monitor" className="pt-28 pb-20 px-6 bg-ivory">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Top Panel: Device Summary Cards */}
        <div className="p-6 bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
            <div>
              <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
                <span className="relative flex h-3 w-3">
                  <span className="animate-ping absolute inline-flex h-3 w-3 rounded-full bg-sky-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-sky-500"></span>
                </span>
                系統網路狀態
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                點擊任一設備卡片可即時篩選下方詳情數據列表（每 10 秒自動同步）
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => {
                  setIsLoading(true);
                  setIsLogsLoading(true);
                  setRefreshNonce((n) => n + 1);
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-600 transition-colors font-medium"
                title="立即重新讀取監控數據"
              >
                ↻ 立即更新
              </button>
              <span className="text-slate-400 font-mono hidden sm:inline">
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
            {isLoading && statuses.length === 0 ? (
              <div className="col-span-full text-center py-4 text-slate-400 text-sm italic">
                正在獲取安全數據中...
              </div>
            ) : statuses.length > 0 ? (
              statuses.map((device) => {
                const hasLegacyStatus =
                  typeof device.status === 'string' && device.status.length > 0;
                const badgeLabel = hasLegacyStatus ? device.status : 'ACTIVE';
                const isHealthy = hasLegacyStatus ? device.status === 'online' : true;
                const isSelected = selectedDevice === device.device_name;

                return (
                  <button
                    key={device.id ?? device.device_name}
                    type="button"
                    onClick={() => handleToggleDeviceFilter(device.device_name)}
                    className={`group text-left p-4 transition-all rounded-xl border ${
                      isSelected
                        ? 'bg-sky-950/45 border-sky-400 ring-1 ring-sky-400/50 shadow-lg shadow-sky-950/40'
                        : 'bg-slate-800/50 border-slate-700 hover:border-sky-500/50'
                    }`}
                  >
                    <div className="flex justify-between items-start gap-2 mb-2">
                      <span className="text-slate-200 font-medium truncate">
                        {device.device_name}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isSelected && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-500/20 text-sky-300 border border-sky-400/40">
                            篩選中
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            isHealthy
                              ? 'bg-green-500/10 text-green-400'
                              : 'bg-red-500/10 text-red-400'
                          }`}
                        >
                          {badgeLabel}
                        </span>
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
                  </button>
                );
              })
            ) : (
              <div className="col-span-full text-center py-4 text-slate-400 text-sm italic">
                暫無數據，或所有監控裝置皆離線。
              </div>
            )}
          </div>
        </div>

        {/* Bottom Panel: Detailed DNS Logs List */}
        <div className="p-6 bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl text-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-lg font-bold text-slate-100 flex items-center gap-2">
                <span>📋</span>
                <span>DNS 詳情數據列表</span>
                {selectedDevice && (
                  <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-400/40">
                    設備：{selectedDevice}
                  </span>
                )}
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                點擊任一列即可展開完整網域、請求佔比與建檔／更新時間等詳細資訊
              </p>
            </div>

            {/* Summary KPIs & CSV Export */}
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
              <div className="px-3 py-1.5 rounded-lg bg-slate-800/80 border border-slate-700">
                <span className="text-slate-400 mr-1.5">紀錄筆數</span>
                <span className="text-sky-300 font-bold">
                  {displayedSummary.total_records.toLocaleString()}
                </span>
              </div>
              <div className="px-3 py-1.5 rounded-lg bg-slate-800/80 border border-slate-700">
                <span className="text-slate-400 mr-1.5">累計次數</span>
                <span className="text-emerald-300 font-bold">
                  {displayedSummary.total_count.toLocaleString()}
                </span>
              </div>
              <div className="px-3 py-1.5 rounded-lg bg-slate-800/80 border border-slate-700">
                <span className="text-slate-400 mr-1.5">獨立網域</span>
                <span className="text-amber-300 font-bold">
                  {displayedSummary.unique_domains.toLocaleString()}
                </span>
              </div>
              <button
                type="button"
                disabled={isExportingCsv || displayedMeta.total === 0}
                onClick={() => void handleExportCsv()}
                title="依目前篩選與排序條件匯出全部符合紀錄為 Excel 相容 UTF-8 CSV"
                className="px-3 py-1.5 rounded-lg font-sans font-semibold bg-emerald-600/20 hover:bg-emerald-600/35 disabled:opacity-40 disabled:cursor-not-allowed text-emerald-200 border border-emerald-500/45 transition-colors"
              >
                {isExportingCsv ? '⏳ 匯出中...' : '📥 匯出 CSV'}
              </button>
            </div>
          </div>

          {isFallbackMode && (
            <div className="mb-4 px-3.5 py-2 rounded-lg bg-sky-500/10 border border-sky-500/30 text-sky-200 text-xs">
              ℹ️ 目前遠端 API 尚未部署歷史詳情端點（<code>/api/dns/logs</code>），暫時顯示各設備最新回報數據；重新部署後端即可檢視完整歷史分頁紀錄。
            </div>
          )}

          {logsError && (
            <div className="mb-4 px-3.5 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs">
              {logsError}
            </div>
          )}

          {/* Filters & Sorting Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 mb-4 text-xs">
            <div className="lg:col-span-3">
              <label className="sr-only" htmlFor="dns-filter-device">
                依設備篩選
              </label>
              <select
                id="dns-filter-device"
                value={selectedDevice}
                onChange={(e) => {
                  setSelectedDevice(e.target.value);
                  setPage(1);
                  setExpandedRowKey(null);
                }}
                className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 focus:outline-none focus:border-sky-400"
              >
                <option value="">全部設備（{deviceOptions.length}）</option>
                {deviceOptions.map((dev) => (
                  <option key={dev} value={dev}>
                    {dev}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-4 relative">
              <label className="sr-only" htmlFor="dns-filter-search">
                搜尋網域或設備
              </label>
              <input
                id="dns-filter-search"
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="搜尋網域（如 google.com）或設備名稱..."
                className="w-full px-3 py-2 pr-8 rounded-lg bg-slate-800 border border-slate-700 text-slate-100 placeholder-slate-400 focus:outline-none focus:border-sky-400"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  aria-label="清除搜尋關鍵字"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                >
                  ✕
                </button>
              )}
            </div>

            <div className="lg:col-span-2">
              <label className="sr-only" htmlFor="dns-filter-date">
                依日期篩選
              </label>
              <input
                id="dns-filter-date"
                type="date"
                value={dateFilter}
                onChange={(e) => {
                  setDateFilter(e.target.value);
                  setPage(1);
                  setExpandedRowKey(null);
                }}
                className="w-full px-2.5 py-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 focus:outline-none focus:border-sky-400"
              />
            </div>

            <div className="lg:col-span-3 flex gap-2">
              <label className="sr-only" htmlFor="dns-sort-select">
                排序方式
              </label>
              <select
                id="dns-sort-select"
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as SortOption);
                  setPage(1);
                }}
                className="flex-1 px-2.5 py-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 focus:outline-none focus:border-sky-400"
              >
                <option value="recorded_at_desc">最新時間優先</option>
                <option value="count_desc">請求次數（高→低）</option>
                <option value="domain_asc">網域名稱（A→Z）</option>
                <option value="recorded_at_asc">最舊時間優先</option>
              </select>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-300 shrink-0"
                  title="重設全部篩選條件"
                >
                  重設
                </button>
              )}
            </div>
          </div>

          {/* Data Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/60">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-800/80 text-slate-300 border-b border-slate-700">
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                    設備名稱
                  </th>
                  <th className="py-2.5 px-3 font-semibold">網域（Domain）</th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                    請求次數
                  </th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                    記錄時間
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                    詳情
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {isLogsLoading && displayedLogs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-8 text-center text-slate-400 italic"
                    >
                      正在載入 DNS 詳情數據...
                    </td>
                  </tr>
                ) : displayedLogs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-8 text-center text-slate-400"
                    >
                      {hasActiveFilters
                        ? '找不到符合目前篩選條件的 DNS 紀錄。'
                        : '目前尚無任何 DNS 歷史詳情數據。'}
                    </td>
                  </tr>
                ) : (
                  displayedLogs.map((record) => {
                    const rowKey = `${record.id}-${record.device_name}-${record.recorded_at}`;
                    const isExpanded = expandedRowKey === rowKey;
                    const barRatio = Math.max(
                      4,
                      Math.min(100, Math.round((record.count / maxRowCount) * 100)),
                    );
                    const totalShare =
                      displayedSummary.total_count > 0
                        ? ((record.count / displayedSummary.total_count) * 100).toFixed(1)
                        : '0.0';

                    return (
                      <React.Fragment key={rowKey}>
                        <tr
                          onClick={() =>
                            setExpandedRowKey((prev) =>
                              prev === rowKey ? null : rowKey,
                            )
                          }
                          className={`cursor-pointer transition-colors ${
                            isExpanded
                              ? 'bg-sky-950/35'
                              : 'hover:bg-slate-800/45'
                          }`}
                        >
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-200 font-medium">
                              {record.device_name}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 max-w-[240px] sm:max-w-[340px]">
                            <span
                              className="font-mono text-sky-300 block truncate"
                              title={record.domain}
                            >
                              {record.domain}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex flex-col items-end gap-1 min-w-[76px]">
                              <span className="font-mono font-bold text-emerald-300">
                                {record.count.toLocaleString()}
                                <span className="text-[10px] text-slate-400 font-normal ml-0.5">
                                  次
                                </span>
                              </span>
                              <div className="w-16 h-1 rounded-full bg-slate-800 overflow-hidden">
                                <div
                                  className="h-full bg-sky-400/80 rounded-full"
                                  style={{ width: `${barRatio}%` }}
                                />
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <div className="font-mono text-slate-300">
                              {formatDateTime(record.recorded_at)}
                            </div>
                            <div className="text-[10px]">
                              <TimeAgo timestamp={record.recorded_at} />
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedRowKey((prev) =>
                                  prev === rowKey ? null : rowKey,
                                );
                              }}
                              className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
                                isExpanded
                                  ? 'bg-sky-500/20 text-sky-200 border-sky-400/50'
                                  : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:border-slate-500'
                              }`}
                            >
                              {isExpanded ? '收合 ▴' : '詳情 ▾'}
                            </button>
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-slate-900/95">
                            <td colSpan={5} className="p-4 border-t border-sky-500/20">
                              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                                <div className="p-3 rounded-lg bg-slate-800/70 border border-slate-700/80 md:col-span-2 lg:col-span-3 flex flex-wrap items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <span className="text-[10px] text-slate-400 block mb-0.5">
                                      完整網域名稱（Domain）
                                    </span>
                                    <span className="font-mono text-sm text-sky-300 break-all">
                                      {record.domain}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyDomain(record.domain)}
                                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-700 border border-slate-600 text-[11px] text-slate-200 shrink-0 transition-colors"
                                  >
                                    {copiedDomain === record.domain
                                      ? '✅ 已複製'
                                      : '📋 複製網域'}
                                  </button>
                                </div>

                                <div className="p-2.5 rounded-lg bg-slate-800/60 border border-slate-700/70">
                                  <span className="text-[10px] text-slate-400 block mb-0.5">
                                    紀錄編號 / 設備名稱
                                  </span>
                                  <span className="font-mono text-slate-200">
                                    #{record.id} · {record.device_name}
                                  </span>
                                </div>

                                <div className="p-2.5 rounded-lg bg-slate-800/60 border border-slate-700/70">
                                  <span className="text-[10px] text-slate-400 block mb-0.5">
                                    請求次數 / 篩選結果佔比
                                  </span>
                                  <span className="font-mono text-emerald-300 font-bold">
                                    {record.count.toLocaleString()} 次
                                    <span className="text-slate-400 font-normal ml-1.5">
                                      （佔 {totalShare}%）
                                    </span>
                                  </span>
                                </div>

                                <div className="p-2.5 rounded-lg bg-slate-800/60 border border-slate-700/70">
                                  <span className="text-[10px] text-slate-400 block mb-0.5">
                                    統計記錄時間（recorded_at）
                                  </span>
                                  <span className="font-mono text-slate-200">
                                    {formatDateTime(record.recorded_at)}
                                  </span>
                                </div>

                                {record.created_at && (
                                  <div className="p-2.5 rounded-lg bg-slate-800/60 border border-slate-700/70">
                                    <span className="text-[10px] text-slate-400 block mb-0.5">
                                      寫入時間（created_at）
                                    </span>
                                    <span className="font-mono text-slate-300">
                                      {formatDateTime(record.created_at)}
                                    </span>
                                  </div>
                                )}

                                {record.updated_at && (
                                  <div className="p-2.5 rounded-lg bg-slate-800/60 border border-slate-700/70">
                                    <span className="text-[10px] text-slate-400 block mb-0.5">
                                      最後更新（updated_at）
                                    </span>
                                    <span className="font-mono text-slate-300">
                                      {formatDateTime(record.updated_at)}
                                    </span>
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination & Per-Page Switcher Footer */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono">
                顯示第 {pageStart}–{pageEnd} 筆，共 {displayedMeta.total.toLocaleString()} 筆
              </span>
              <div className="inline-flex items-center gap-1">
                <span className="text-slate-400">每頁：</span>
                {PER_PAGE_OPTIONS.map((size) => (
                  <button
                    key={size}
                    type="button"
                    onClick={() => {
                      setPerPage(size);
                      setPage(1);
                      setExpandedRowKey(null);
                    }}
                    className={`px-2 py-0.5 rounded font-mono border transition-colors ${
                      perPage === size
                        ? 'bg-sky-500/25 border-sky-400 text-sky-200 font-bold'
                        : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {size}
                  </button>
                ))}
                <span className="text-slate-400">筆</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={displayedMeta.current_page <= 1}
                onClick={() => {
                  setPage((p) => Math.max(1, p - 1));
                  setExpandedRowKey(null);
                }}
                className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-200 border border-slate-700 transition-colors"
              >
                ← 上一頁
              </button>
              <span className="font-mono text-slate-300">
                第 {displayedMeta.current_page} / {Math.max(1, displayedMeta.last_page)} 頁
              </span>
              <button
                type="button"
                disabled={displayedMeta.current_page >= displayedMeta.last_page}
                onClick={() => {
                  setPage((p) => Math.min(displayedMeta.last_page, p + 1));
                  setExpandedRowKey(null);
                }}
                className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-200 border border-slate-700 transition-colors"
              >
                下一頁 →
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default DnsMonitor;
