import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  Edit3,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import LoginCard from './LoginCard';
import {
  createLocalDnsQuotaGroup,
  deleteLocalDnsQuotaGroup,
  extendLocalDnsQuotaGroup,
  fetchLocalDnsQuota,
  isLocalHostEnvironment,
  syncLocalDnsQuota,
  updateLocalDnsQuotaGroup,
  updateLocalDnsQuotaSettings,
  type QuotaApiMode,
  type QuotaForceMode,
  type QuotaGroup,
  type QuotaStatePayload,
} from '../utils/localDnsQuota';

const DEFAULT_QUOTA_DEVICE_NAME = 'default';

interface GroupFormState {
  group_name: string;
  weekday_limit: number;
  weekend_limit: number;
  gap_threshold: number;
  domainsText: string;
  force_mode: QuotaForceMode;
  enabled: boolean;
}

const EMPTY_FORM: GroupFormState = {
  group_name: '',
  weekday_limit: 45,
  weekend_limit: 120,
  gap_threshold: 10,
  domainsText: '',
  force_mode: 'auto',
  enabled: true,
};

function parseDomainsText(text: string): string[] {
  return text
    .split(/[\r\n,]+/)
    .map((d) => d.trim().toLowerCase())
    .filter((d) => d !== '');
}

const LocalDnsQuotaManager: React.FC = () => {
  const { user, token, isBootstrapping: authLoading } = useAuth();
  const isLocalHost = isLocalHostEnvironment();
  const apiMode: QuotaApiMode = isLocalHost ? 'local' : 'remote';
  const [data, setData] = useState<QuotaStatePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState<GroupFormState>(EMPTY_FORM);

  const [editingGroupId, setEditingGroupId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<GroupFormState>(EMPTY_FORM);

  const [showBlockList, setShowBlockList] = useState(false);
  const loadedKeyRef = useRef<string | null>(null);

  const activeDeviceName =
    apiMode === 'remote' ? (data?.selected_device || DEFAULT_QUOTA_DEVICE_NAME) : '';

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  const loadQuota = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const payload = await fetchLocalDnsQuota(token, apiMode);
      loadedKeyRef.current = apiMode;
      setData(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : '無法讀取域名配額資料');
    } finally {
      setLoading(false);
    }
  }, [token, apiMode]);

  useEffect(() => {
    if (!token || !user?.can_access_quota) {
      loadedKeyRef.current = null;
      return;
    }
    if (loadedKeyRef.current === apiMode) {
      return;
    }
    let cancelled = false;
    fetchLocalDnsQuota(token, apiMode)
      .then((payload) => {
        if (!cancelled) {
          loadedKeyRef.current = apiMode;
          setData(payload);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '無法讀取域名配額資料');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token, user?.can_access_quota, apiMode]);

  if (authLoading) {
    return (
      <section className="pt-28 pb-20 px-6 bg-ivory text-center text-slate-500">
        正在驗證會員登入狀態...
      </section>
    );
  }

  if (!user || !token) {
    return (
      <section className="pt-28 pb-20 px-6 bg-ivory min-h-screen">
        <div className="max-w-md mx-auto">
          <LoginCard
            title="本機域名時間控管登入"
            subtitle="請使用具備「時間控管」權限的會員帳號登入，以調整本機 ~/dns-monitor 配額規則。"
          />
        </div>
      </section>
    );
  }

  if (!user.can_access_quota) {
    return (
      <section className="pt-28 pb-20 px-6 bg-ivory min-h-screen">
        <div className="max-w-xl mx-auto bg-slate-900 text-slate-100 rounded-3xl p-8 border border-slate-700 shadow-2xl text-center">
          <ShieldAlert className="w-12 h-12 text-amber-400 mx-auto mb-4" />
          <h2 className="text-xl font-bold mb-2">權限不足</h2>
          <p className="text-slate-400 text-sm">
            您的帳號目前尚未開啟「時間控管」權限，請聯繫系統管理員於後台開通。
          </p>
        </div>
      </section>
    );
  }

  const handleToggleGlobal = async () => {
    if (!data) return;
    if (apiMode === 'remote' && !activeDeviceName) return;
    setBusyId('global');
    setError(null);
    try {
      const next = await updateLocalDnsQuotaSettings(
        token,
        { global_enabled: !data.settings.global_enabled },
        apiMode,
        activeDeviceName || undefined,
      );
      setData(next);
      showToast(next.settings.global_enabled ? '已開啟全域域名時間控管' : '已暫停全域域名時間控管');
    } catch (err) {
      setError(err instanceof Error ? err.message : '更新全域開關失敗');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleTelegramNotify = async () => {
    if (!data) return;
    if (apiMode === 'remote' && !activeDeviceName) return;
    setBusyId('tg');
    setError(null);
    try {
      const next = await updateLocalDnsQuotaSettings(
        token,
        { telegram_notify_enabled: !data.settings.telegram_notify_enabled },
        apiMode,
        activeDeviceName || undefined,
      );
      setData(next);
      showToast(next.settings.telegram_notify_enabled ? '已開啟超時 Telegram 推播' : '已關閉超時 Telegram 推播');
    } catch (err) {
      setError(err instanceof Error ? err.message : '更新通知設定失敗');
    } finally {
      setBusyId(null);
    }
  };

  const handleSyncNow = async () => {
    if (apiMode === 'remote') {
      await loadQuota();
      showToast('已重新載入最新狀態（quota_enforcer.py 將於 1 分鐘內自動同步套用）');
      return;
    }
    setBusyId('sync');
    setError(null);
    try {
      const next = await syncLocalDnsQuota(token);
      setData(next);
      showToast('已完成本機配額重算與 active_block.hosts 同步');
    } catch (err) {
      setError(err instanceof Error ? err.message : '同步失敗');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleGroup = async (group: QuotaGroup) => {
    setBusyId(`toggle-${group.id}`);
    setError(null);
    try {
      const next = await updateLocalDnsQuotaGroup(
        token,
        group.id,
        { enabled: !group.enabled },
        apiMode,
      );
      setData(next);
      showToast(`${group.group_name} 已${!group.enabled ? '啟用' : '停用'}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '切換群組開關失敗');
    } finally {
      setBusyId(null);
    }
  };

  const handleChangeForceMode = async (group: QuotaGroup, mode: QuotaForceMode) => {
    if (group.force_mode === mode) return;
    setBusyId(`mode-${group.id}`);
    setError(null);
    try {
      const next = await updateLocalDnsQuotaGroup(token, group.id, { force_mode: mode }, apiMode);
      setData(next);
      const label = mode === 'auto' ? '自動計時' : mode === 'force_block' ? '強制封鎖' : '今日放行';
      showToast(
        `${group.group_name} 已切換為「${label}」${apiMode === 'remote' ? '（裝置 1 分鐘內同步生效）' : ''}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : '切換模式失敗');
    } finally {
      setBusyId(null);
    }
  };

  const handleExtend = async (group: QuotaGroup, minutes?: number, reset?: boolean) => {
    setBusyId(`ext-${group.id}`);
    setError(null);
    try {
      const next = await extendLocalDnsQuotaGroup(
        token,
        group.id,
        reset ? { reset: true } : { minutes },
        apiMode,
      );
      setData(next);
      const updatedGroup = next.groups.find((g) => g.id === group.id);
      showToast(
        reset
          ? `已重設 ${group.group_name} 今日延長時間`
          : updatedGroup && minutes && minutes > 0
            ? `已為 ${group.group_name} 延長 +${minutes} 分鐘（新上限 ${updatedGroup.total_limit} 分，剩餘 ${updatedGroup.remaining_minutes} 分）`
            : `已調整 ${group.group_name} 今日配額 ${minutes && minutes > 0 ? `+${minutes}` : minutes} 分鐘`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : '調整延長時間失敗');
    } finally {
      setBusyId(null);
    }
  };

  const openEditGroup = (group: QuotaGroup) => {
    setEditingGroupId(group.id);
    setEditForm({
      group_name: group.group_name,
      weekday_limit: group.weekday_limit,
      weekend_limit: group.weekend_limit,
      gap_threshold: group.gap_threshold,
      domainsText: group.domains.join('\n'),
      force_mode: group.force_mode,
      enabled: group.enabled,
    });
  };

  const handleSaveEdit = async (groupId: number) => {
    const domains = parseDomainsText(editForm.domainsText);
    if (!editForm.group_name.trim() || domains.length === 0) {
      setError('群組名稱與至少一個網域不可為空');
      return;
    }
    setBusyId(`save-${groupId}`);
    setError(null);
    try {
      const next = await updateLocalDnsQuotaGroup(
        token,
        groupId,
        {
          group_name: editForm.group_name.trim(),
          weekday_limit: editForm.weekday_limit,
          weekend_limit: editForm.weekend_limit,
          gap_threshold: editForm.gap_threshold,
          domains,
          force_mode: editForm.force_mode,
          enabled: editForm.enabled,
        },
        apiMode,
      );
      setData(next);
      setEditingGroupId(null);
      showToast(`已更新「${editForm.group_name.trim()}」規則並套用`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '儲存規則失敗');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    const domains = parseDomainsText(createForm.domainsText);
    if (!createForm.group_name.trim() || domains.length === 0) {
      setError('請輸入群組名稱與至少一個網域（如 *.youtube.com）');
      return;
    }
    if (apiMode === 'remote' && !activeDeviceName) {
      setError('請先選擇或新增一台裝置');
      return;
    }
    setBusyId('create');
    setError(null);
    try {
      const next = await createLocalDnsQuotaGroup(
        token,
        {
          group_name: createForm.group_name.trim(),
          enabled: createForm.enabled,
          weekday_limit: createForm.weekday_limit,
          weekend_limit: createForm.weekend_limit,
          gap_threshold: createForm.gap_threshold,
          domains,
          force_mode: createForm.force_mode,
        },
        apiMode,
        activeDeviceName || undefined,
      );
      setData(next);
      setShowCreateModal(false);
      setCreateForm(EMPTY_FORM);
      showToast(`已新增域名群組「${createForm.group_name.trim()}」`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '新增群組失敗');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteGroup = async (group: QuotaGroup) => {
    if (!window.confirm(`確定要刪除「${group.group_name}」控管規則嗎？`)) {
      return;
    }
    setBusyId(`del-${group.id}`);
    setError(null);
    try {
      const next = await deleteLocalDnsQuotaGroup(token, group.id, apiMode);
      setData(next);
      if (editingGroupId === group.id) {
        setEditingGroupId(null);
      }
      showToast(`已刪除「${group.group_name}」`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '刪除群組失敗');
    } finally {
      setBusyId(null);
    }
  };

  const enabledGroupsCount = data ? data.groups.filter((g) => g.enabled).length : 0;
  const blockedGroupsCount = data ? data.groups.filter((g) => g.is_blocked).length : 0;
  const totalUsedMinutes = data
    ? Math.round(data.groups.reduce((acc, g) => acc + g.used_minutes, 0) * 10) / 10
    : 0;

  return (
    <section className="pt-20 sm:pt-24 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:pb-20 px-3 sm:px-6 bg-ivory min-h-screen">
      <div className="max-w-6xl mx-auto space-y-4 sm:space-y-6">
        {/* Top Control Card */}
        <div className="bg-slate-900 text-slate-100 rounded-3xl p-4 sm:p-6 lg:p-8 border border-slate-700/80 shadow-2xl">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-2.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-sky-500/20 text-sky-300 border border-sky-500/30 whitespace-nowrap">
                  <Shield size={13} />
                  {apiMode === 'local' ? '127.0.0.1 本機直連' : '本機域名控管'}
                </span>
                {data && (
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border whitespace-nowrap ${
                      data.is_weekend
                        ? 'bg-violet-500/20 text-violet-300 border-violet-500/30'
                        : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                    }`}
                  >
                    <Clock size={13} />
                    {data.date}（{data.is_weekend ? '假日額度' : '平日額度'}）
                  </span>
                )}
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                域名使用時間控管中心
              </h1>
              <p className="text-slate-400 text-sm leading-relaxed break-words mt-1">
                {apiMode === 'remote' ? (
                  <>
                    即時控管本機域名規則與計時；每分鐘透過{' '}
                    <code className="text-sky-300 break-all">quota_enforcer.py</code> 自動雙向同步。
                  </>
                ) : (
                  <>
                    直接讀寫 <code className="text-sky-300 break-all">~/dns-monitor/dns_monitor.db</code>，與每分鐘 cron 與 Telegram Bot 即時同步。
                  </>
                )}
              </p>
            </div>

            {/* Action Buttons: Mobile 2-col grid + full-width Sync at bottom; Desktop horizontal flex */}
            <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center">
              {data && (
                <button
                  type="button"
                  disabled={busyId === 'global'}
                  onClick={handleToggleGlobal}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all border whitespace-nowrap ${
                    data.settings.global_enabled
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30'
                      : 'bg-rose-500/20 text-rose-300 border-rose-500/40 hover:bg-rose-500/30'
                  }`}
                >
                  <Power size={15} className="shrink-0" />
                  {data.settings.global_enabled ? '總控管：開啟中' : '總控管：已暫停'}
                </button>
              )}

              {data && (
                <button
                  type="button"
                  disabled={busyId === 'tg'}
                  onClick={handleToggleTelegramNotify}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all border whitespace-nowrap ${
                    data.settings.telegram_notify_enabled
                      ? 'bg-sky-500/15 text-sky-300 border-sky-500/30 hover:bg-sky-500/25'
                      : 'bg-slate-800 text-slate-400 border-slate-700 hover:bg-slate-700'
                  }`}
                  title="超時封鎖時是否發送 Telegram 延長通知"
                >
                  <Bell size={14} className="shrink-0" />
                  TG 通知：{data.settings.telegram_notify_enabled ? '開' : '關'}
                </button>
              )}

              <button
                type="button"
                disabled={busyId === 'sync'}
                onClick={handleSyncNow}
                className="order-last sm:order-none col-span-2 w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-3 sm:py-2.5 rounded-xl text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30 transition-all whitespace-nowrap"
              >
                <Zap size={14} className={`shrink-0 ${busyId === 'sync' ? 'animate-pulse' : ''}`} />
                立即同步封鎖檔
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={() => void loadQuota()}
                className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2.5 rounded-xl text-xs font-bold bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 transition-all whitespace-nowrap"
              >
                <RefreshCw size={14} className={`shrink-0 ${loading ? 'animate-spin' : ''}`} />
                重新整理
              </button>

              <button
                type="button"
                onClick={() => {
                  setCreateForm({
                    ...EMPTY_FORM,
                    gap_threshold: data?.settings.default_gap_threshold ?? 10,
                  });
                  setShowCreateModal(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 rounded-xl text-xs font-bold bg-sky-500 text-white hover:bg-sky-400 transition-all shadow-lg shadow-sky-900/40 whitespace-nowrap"
              >
                <Plus size={15} className="shrink-0" />
                新增群組
              </button>
            </div>
          </div>

          {/* Summary KPI Row */}
          {data && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 mt-5 sm:mt-6 pt-5 sm:pt-6 border-t border-slate-800">
              <div className="bg-slate-800/70 rounded-2xl p-3 sm:p-4 border border-slate-700/60">
                <div className="text-[11px] sm:text-xs text-slate-400 whitespace-nowrap truncate">啟用群組 / 總數</div>
                <div className="text-xl sm:text-2xl font-extrabold text-white mt-1">
                  {enabledGroupsCount} <span className="text-xs sm:text-sm font-normal text-slate-400">/ {data.groups.length}</span>
                </div>
              </div>
              <div className="bg-slate-800/70 rounded-2xl p-3 sm:p-4 border border-slate-700/60">
                <div className="text-[11px] sm:text-xs text-slate-400 whitespace-nowrap truncate">目前封鎖中群組</div>
                <div className={`text-xl sm:text-2xl font-extrabold mt-1 ${blockedGroupsCount > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                  {blockedGroupsCount}
                </div>
              </div>
              <div className="bg-slate-800/70 rounded-2xl p-3 sm:p-4 border border-slate-700/60">
                <div className="text-[11px] sm:text-xs text-slate-400 whitespace-nowrap truncate">今日累計使用</div>
                <div className="text-xl sm:text-2xl font-extrabold text-sky-400 mt-1">
                  {totalUsedMinutes} <span className="text-xs font-normal text-slate-400">分鐘</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowBlockList((v) => !v)}
                className="text-left bg-slate-800/70 hover:bg-slate-800 rounded-2xl p-3 sm:p-4 border border-slate-700/60 transition-colors"
              >
                <div className="text-[11px] sm:text-xs text-slate-400 whitespace-nowrap truncate">封鎖網域清單（檢視）</div>
                <div className="text-xl sm:text-2xl font-extrabold text-amber-300 mt-1">
                  {data.block_file.count} <span className="text-xs font-normal text-slate-400">個子網域</span>
                </div>
              </button>
            </div>
          )}

          {/* Corefile Warning if not mounted */}
          {data && !data.block_file.corefile_mounted && (
            <div className="mt-4 flex items-start gap-3 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs leading-relaxed">
              <AlertTriangle className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-amber-300 mb-0.5">
                  提醒：偵測到 ~/dns-monitor/Corefile 尚未掛載 active_block.hosts
                </div>
                規則與 <code className="text-amber-100">active_block.hosts</code> 皆會即時更新，但須在 Corefile 加入{' '}
                <code className="bg-slate-950/70 px-1.5 py-0.5 rounded text-amber-100">
                  {`hosts ${data.block_file.path ?? '~/dns-monitor/active_block.hosts'} { reload 5s; fallthrough }`}
                </code>{' '}
                後 CoreDNS 才會實際攔截連線。
              </div>
            </div>
          )}
        </div>

        {/* Toast & Error */}
        {toast && (
          <div className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-emerald-900/90 text-emerald-100 border border-emerald-500/40 shadow-lg text-sm font-medium">
            <CheckCircle2 size={18} className="text-emerald-400" />
            <span>{toast}</span>
          </div>
        )}
        {error && (
          <div className="flex items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-rose-900/90 text-rose-100 border border-rose-500/40 shadow-lg text-sm">
            <div className="flex items-center gap-2">
              <AlertTriangle size={18} className="text-rose-400" />
              <span>{error}</span>
            </div>
            <button type="button" onClick={() => setError(null)} className="text-rose-200 hover:text-white">
              <X size={16} />
            </button>
          </div>
        )}

        {/* Active Blocklist Collapsible Preview */}
        {data && showBlockList && (
          <div className="bg-slate-900 text-slate-200 rounded-2xl p-5 border border-slate-700/80 shadow-xl">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-bold text-sm text-amber-300">active_block.hosts 目前封鎖清單</h3>
                <p className="text-xs text-slate-400">{data.block_file.header ?? '尚未產生'}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowBlockList(false)}
                className="text-slate-400 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>
            {data.block_file.domains.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">目前無封鎖中的網域。</p>
            ) : (
              <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto">
                {data.block_file.domains.map((domain) => (
                  <span
                    key={domain}
                    className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-200 border border-rose-500/30 font-mono text-xs"
                  >
                    {domain}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Group Cards */}
        {loading && !data ? (
          <div className="bg-slate-900 text-slate-400 rounded-3xl p-12 text-center border border-slate-800">
            載入本機域名配額設定中...
          </div>
        ) : data && data.groups.length === 0 ? (
          <div className="bg-slate-900 text-slate-400 rounded-3xl p-12 text-center border border-slate-800">
            尚無任何域名控管群組，請點擊右上角「新增群組」建立第一筆規則。
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
            {data?.groups.map((group) => {
              const pct =
                group.total_limit > 0
                  ? Math.min(100, Math.round((group.used_minutes / group.total_limit) * 100))
                  : group.used_minutes > 0
                    ? 100
                    : 0;
              const isEditing = editingGroupId === group.id;

              const statusBadge = (() => {
                switch (group.status) {
                  case 'disabled':
                    return { label: '⏸️ 已停用', cls: 'bg-slate-700/80 text-slate-300 border-slate-600' };
                  case 'force_block':
                    return { label: '⛔ 強制封鎖', cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40' };
                  case 'force_allow':
                    return { label: '🟢 今日放行', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' };
                  case 'blocked':
                    return { label: '🔴 超時已封鎖', cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40' };
                  default:
                    return { label: '🟢 計時監控中', cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40' };
                }
              })();

              return (
                <div
                  key={group.id}
                  className={`bg-slate-900 text-slate-100 rounded-3xl p-4 sm:p-6 border shadow-xl transition-all ${
                    group.is_blocked
                      ? 'border-rose-500/50'
                      : !group.enabled || !data.settings.global_enabled
                        ? 'border-slate-800 opacity-80'
                        : 'border-slate-700/80'
                  }`}
                >
                  {/* Card Header: Row 1 (Name + Controls), Row 2 (Status Badge + Rule Summary) */}
                  <div className="mb-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-lg sm:text-xl font-extrabold text-white truncate min-w-0">
                        {group.group_name}
                      </h2>

                      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                        {/* Enable Toggle */}
                        <button
                          type="button"
                          disabled={busyId === `toggle-${group.id}`}
                          onClick={() => void handleToggleGroup(group)}
                          aria-label={`切換 ${group.group_name} 開關`}
                          className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors ${
                            group.enabled ? 'bg-emerald-500' : 'bg-slate-700'
                          }`}
                        >
                          <span
                            className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                              group.enabled ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>

                        <button
                          type="button"
                          onClick={() => (isEditing ? setEditingGroupId(null) : openEditGroup(group))}
                          className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
                          title="編輯規則"
                        >
                          <Edit3 size={15} />
                        </button>

                        <button
                          type="button"
                          disabled={busyId === `del-${group.id}`}
                          onClick={() => void handleDeleteGroup(group)}
                          className="p-2 rounded-xl bg-slate-800 hover:bg-rose-600/80 text-slate-400 hover:text-white transition-colors"
                          title="刪除群組"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border whitespace-nowrap shrink-0 ${statusBadge.cls}`}>
                        {statusBadge.label}
                      </span>
                      <div className="text-xs text-slate-400 w-full sm:w-auto leading-relaxed">
                        平日 {group.weekday_limit} 分 / 假日 {group.weekend_limit} 分 · 連續間隔 ≤ {group.gap_threshold} 分
                      </div>
                    </div>
                  </div>

                  {/* Usage Progress Bar */}
                  <div className="mb-4">
                    <div className="flex items-baseline justify-between text-xs mb-1.5">
                      <span className="text-slate-300 font-semibold">
                        今日已用 <span className="text-base font-extrabold text-white">{group.used_minutes}</span> /{' '}
                        {group.total_limit} 分鐘
                      </span>
                      <span className="text-slate-400">
                        基礎 {group.base_limit}
                        {group.extra_minutes !== 0 && (
                          <span className={group.extra_minutes > 0 ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                            {' '}
                            {group.extra_minutes > 0 ? `+${group.extra_minutes}` : group.extra_minutes}
                          </span>
                        )}
                        {' · '}剩餘 {group.remaining_minutes} 分
                      </span>
                    </div>
                    <div className="h-3 w-full rounded-full bg-slate-800 overflow-hidden border border-slate-700/60">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          group.is_blocked
                            ? 'bg-gradient-to-r from-rose-500 to-red-400'
                            : pct >= 80
                              ? 'bg-gradient-to-r from-amber-500 to-orange-400'
                              : 'bg-gradient-to-r from-sky-500 to-emerald-400'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {/* Mode Selector & Quick Time Adjust Buttons */}
                  <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5 mb-4">
                    <div className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto gap-1 rounded-xl bg-slate-800 p-1 border border-slate-700/70">
                      {(
                        [
                          { id: 'auto', label: '自動計時' },
                          { id: 'force_block', label: '立即封鎖' },
                          { id: 'force_allow', label: '今日放行' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          disabled={busyId === `mode-${group.id}`}
                          onClick={() => void handleChangeForceMode(group, m.id)}
                          className={`min-h-[40px] sm:min-h-0 flex items-center justify-center px-2 sm:px-3 py-1.5 sm:py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
                            group.force_mode === m.id
                              ? m.id === 'force_block'
                                ? 'bg-rose-500 text-white'
                                : m.id === 'force_allow'
                                  ? 'bg-emerald-500 text-white'
                                  : 'bg-sky-500 text-white'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    {/* Quick Time Adjust Buttons: Mobile 4-col single row (>= 42px tap height) */}
                    <div className="grid grid-cols-4 gap-2 w-full sm:flex sm:flex-wrap sm:items-center sm:w-auto sm:gap-1.5">
                      {[10, 30, 60].map((mins) => (
                        <button
                          key={mins}
                          type="button"
                          disabled={busyId === `ext-${group.id}`}
                          onClick={() => void handleExtend(group, mins)}
                          title={`以目前上限與已用時間較大者為基準 +${mins} 分鐘，確保超時立即解除並增加 ${mins} 分鐘可用時間`}
                          className="min-h-[42px] sm:min-h-0 flex items-center justify-center px-2 sm:px-2.5 py-2 sm:py-1 rounded-lg text-xs font-bold whitespace-nowrap bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/30 transition-colors"
                        >
                          +{mins}分
                        </button>
                      ))}
                      <button
                        type="button"
                        disabled={busyId === `ext-${group.id}`}
                        onClick={() => void handleExtend(group, -15)}
                        className="min-h-[42px] sm:min-h-0 flex items-center justify-center px-2 sm:px-2.5 py-2 sm:py-1 rounded-lg text-xs font-bold whitespace-nowrap bg-rose-500/15 text-rose-300 border border-rose-500/30 hover:bg-rose-500/30 transition-colors"
                      >
                        -15分
                      </button>
                      {group.extra_minutes !== 0 && (
                        <button
                          type="button"
                          disabled={busyId === `ext-${group.id}`}
                          onClick={() => void handleExtend(group, undefined, true)}
                          className="col-span-4 sm:col-span-1 min-h-[38px] sm:min-h-0 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 sm:py-1 rounded-lg text-xs font-bold whitespace-nowrap bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700"
                          title="重設今日延長分鐘數"
                        >
                          <RotateCcw size={12} />
                          歸零
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Domain Pills */}
                  {!isEditing && (
                    <div className="flex flex-wrap gap-1.5 pt-3 border-t border-slate-800">
                      {group.domains.map((d) => (
                        <span
                          key={d}
                          className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-slate-700/70 font-mono text-xs"
                        >
                          {d}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Inline Edit Form */}
                  {isEditing && (
                    <div className="mt-4 pt-4 border-t border-slate-700/80 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="block">
                          <span className="text-xs text-slate-400">群組名稱</span>
                          <input
                            type="text"
                            value={editForm.group_name}
                            onChange={(e) => setEditForm((f) => ({ ...f, group_name: e.target.value }))}
                            className="mt-1 w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                          />
                        </label>
                        <label className="block">
                          <span className="text-xs text-slate-400">連續使用判定間隔（分鐘）</span>
                          <input
                            type="number"
                            min={1}
                            max={120}
                            value={editForm.gap_threshold}
                            onChange={(e) => setEditForm((f) => ({ ...f, gap_threshold: Number(e.target.value) || 1 }))}
                            className="mt-1 w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <label className="block">
                          <span className="text-xs text-slate-400">平日上限（分鐘）</span>
                          <input
                            type="number"
                            min={0}
                            max={1440}
                            value={editForm.weekday_limit}
                            onChange={(e) => setEditForm((f) => ({ ...f, weekday_limit: Math.max(0, Number(e.target.value) || 0) }))}
                            className="mt-1 w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                          />
                        </label>
                        <label className="block">
                          <span className="text-xs text-slate-400">假日上限（分鐘）</span>
                          <input
                            type="number"
                            min={0}
                            max={1440}
                            value={editForm.weekend_limit}
                            onChange={(e) => setEditForm((f) => ({ ...f, weekend_limit: Math.max(0, Number(e.target.value) || 0) }))}
                            className="mt-1 w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                          />
                        </label>
                      </div>

                      <label className="block">
                        <span className="text-xs text-slate-400">控管網域清單（每行一個或逗號分隔，支援 *.domain.com）</span>
                        <textarea
                          rows={3}
                          value={editForm.domainsText}
                          onChange={(e) => setEditForm((f) => ({ ...f, domainsText: e.target.value }))}
                          className="mt-1 w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs font-mono text-white focus:border-sky-500 focus:outline-none"
                        />
                      </label>

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingGroupId(null)}
                          className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-800 text-slate-300 hover:bg-slate-700"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          disabled={busyId === `save-${group.id}`}
                          onClick={() => void handleSaveEdit(group.id)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-sky-500 text-white hover:bg-sky-400"
                        >
                          <Save size={14} />
                          儲存並套用
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Create Group Modal */}
        {showCreateModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
            <div className="w-full max-w-lg bg-slate-900 text-slate-100 rounded-3xl p-6 border border-slate-700 shadow-2xl">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-extrabold flex items-center gap-2">
                  <ShieldCheck className="text-sky-400" size={20} />
                  新增域名時間控管群組
                </h3>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="text-slate-400 hover:text-white"
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={(e) => void handleCreateGroup(e)} className="space-y-4">
                <label className="block">
                  <span className="text-xs text-slate-400">群組名稱</span>
                  <input
                    type="text"
                    required
                    placeholder="例如：TikTok / Roblox / Netflix"
                    value={createForm.group_name}
                    onChange={(e) => setCreateForm((f) => ({ ...f, group_name: e.target.value }))}
                    className="mt-1 w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-white focus:border-sky-500 focus:outline-none"
                  />
                </label>

                <div className="grid grid-cols-3 gap-3">
                  <label className="block">
                    <span className="text-xs text-slate-400">平日上限 (分)</span>
                    <input
                      type="number"
                      min={0}
                      max={1440}
                      required
                      value={createForm.weekday_limit}
                      onChange={(e) => setCreateForm((f) => ({ ...f, weekday_limit: Math.max(0, Number(e.target.value) || 0) }))}
                      className="mt-1 w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-slate-400">假日上限 (分)</span>
                    <input
                      type="number"
                      min={0}
                      max={1440}
                      required
                      value={createForm.weekend_limit}
                      onChange={(e) => setCreateForm((f) => ({ ...f, weekend_limit: Math.max(0, Number(e.target.value) || 0) }))}
                      className="mt-1 w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-slate-400">連續間隔 (分)</span>
                    <input
                      type="number"
                      min={1}
                      max={120}
                      required
                      value={createForm.gap_threshold}
                      onChange={(e) => setCreateForm((f) => ({ ...f, gap_threshold: Math.max(1, Number(e.target.value) || 1) }))}
                      className="mt-1 w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                    />
                  </label>
                </div>

                <label className="block">
                  <span className="text-xs text-slate-400">控管網域清單（每行一個或逗號分隔）</span>
                  <textarea
                    rows={3}
                    required
                    placeholder={'*.tiktok.com\n*.tiktokcdn.com'}
                    value={createForm.domainsText}
                    onChange={(e) => setCreateForm((f) => ({ ...f, domainsText: e.target.value }))}
                    className="mt-1 w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs font-mono text-white focus:border-sky-500 focus:outline-none"
                  />
                </label>

                <div className="flex items-center justify-between pt-2">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={createForm.enabled}
                      onChange={(e) => setCreateForm((f) => ({ ...f, enabled: e.target.checked }))}
                      className="rounded border-slate-600 bg-slate-950 text-sky-500"
                    />
                    建立後立即啟用
                  </label>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCreateModal(false)}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-800 text-slate-300 hover:bg-slate-700"
                    >
                      取消
                    </button>
                    <button
                      type="submit"
                      disabled={busyId === 'create'}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-sky-500 text-white hover:bg-sky-400"
                    >
                      <Plus size={14} />
                      確認新增
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

export default LocalDnsQuotaManager;
