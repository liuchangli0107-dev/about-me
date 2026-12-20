import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  changeMyPassword,
  createAdminUser,
  deleteAdminUser,
  fetchAdminDashboard,
  fetchAdminUsers,
  resetAdminUserPassword,
  updateAdminUser,
  type AdminDashboardStats,
  type AuthUser,
  type UserRole,
} from '../utils/auth';
import LoginCard from './LoginCard';
import { isLocalHostEnvironment } from '../utils/localDnsQuota';

interface AdminPortalProps {
  readonly onNavigateSection?: (section: 'dns-monitor' | 'local-dns-quota' | 'wesnoth') => void;
}

const AdminPortal: React.FC<AdminPortalProps> = ({ onNavigateSection }) => {
  const { user, token, isBootstrapping, logout } = useAuth();

  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loadingAdmin, setLoadingAdmin] = useState(false);
  const [adminError, setAdminError] = useState('');
  const [notice, setNotice] = useState('');

  // Search & filter state
  const [searchQ, setSearchQ] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Create member modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({
    username: '',
    name: '',
    email: '',
    password: '',
    role: 'member' as UserRole,
    can_access_dns: false,
    can_access_quota: false,
    can_access_wesnoth: true,
  });

  // Edit member modal
  const [editingUser, setEditingUser] = useState<AuthUser | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    email: '',
    role: 'member' as UserRole,
    is_active: true,
    can_access_dns: false,
    can_access_quota: false,
    can_access_wesnoth: true,
  });

  // Reset password modal
  const [resetTarget, setResetTarget] = useState<AuthUser | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');

  // Self change-password state
  const [myCurrentPwd, setMyCurrentPwd] = useState('');
  const [myNewPwd, setMyNewPwd] = useState('');
  const [pwdMessage, setPwdMessage] = useState('');
  const [pwdError, setPwdError] = useState('');

  const loadAdminData = useCallback(async () => {
    if (!token || user?.role !== 'admin') {
      return;
    }
    setLoadingAdmin(true);
    setAdminError('');
    try {
      const [dashStats, userList] = await Promise.all([
        fetchAdminDashboard(token),
        fetchAdminUsers(token, {
          q: searchQ,
          role: roleFilter,
          status: statusFilter,
        }),
      ]);
      setStats(dashStats);
      setUsers(userList);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : '載入後台資料失敗');
    } finally {
      setLoadingAdmin(false);
    }
  }, [token, user?.role, searchQ, roleFilter, statusFilter]);

  useEffect(() => {
    if (!token || user?.role !== 'admin') {
      return;
    }
    let cancelled = false;
    const run = async () => {
      try {
        const [dashStats, userList] = await Promise.all([
          fetchAdminDashboard(token),
          fetchAdminUsers(token, {
            q: searchQ,
            role: roleFilter,
            status: statusFilter,
          }),
        ]);
        if (!cancelled) {
          setStats(dashStats);
          setUsers(userList);
          setAdminError('');
          setLoadingAdmin(false);
        }
      } catch (err) {
        if (!cancelled) {
          setAdminError(err instanceof Error ? err.message : '載入後台資料失敗');
          setLoadingAdmin(false);
        }
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [token, user?.role, searchQ, roleFilter, statusFilter]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(''), 3500);
    return () => window.clearTimeout(t);
  }, [notice]);

  const handleQuickToggle = async (
    target: AuthUser,
    field: 'is_active' | 'can_access_dns' | 'can_access_quota' | 'can_access_wesnoth',
  ) => {
    if (!token) return;
    setAdminError('');
    try {
      await updateAdminUser(token, target.id, { [field]: !target[field] });
      setNotice(`已更新「${target.name}」的權限設定`);
      await loadAdminData();
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : '更新失敗');
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setAdminError('');
    try {
      const created = await createAdminUser(token, {
        username: createForm.username.trim(),
        name: createForm.name.trim(),
        email: createForm.email.trim() || undefined,
        password: createForm.password,
        role: createForm.role,
        is_active: true,
        can_access_dns: createForm.role === 'admin' ? true : createForm.can_access_dns,
        can_access_quota: createForm.role === 'admin' ? true : createForm.can_access_quota,
        can_access_wesnoth: createForm.role === 'admin' ? true : createForm.can_access_wesnoth,
      });
      setShowCreateModal(false);
      setCreateForm({
        username: '',
        name: '',
        email: '',
        password: '',
        role: 'member',
        can_access_dns: false,
        can_access_quota: false,
        can_access_wesnoth: true,
      });
      setNotice(`已建立帳號「${created.username}」（${created.name}）`);
      await loadAdminData();
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : '建立帳號失敗');
    }
  };

  const openEditModal = (u: AuthUser) => {
    setEditingUser(u);
    setEditForm({
      name: u.name,
      email: u.email ?? '',
      role: u.role,
      is_active: u.is_active,
      can_access_dns: u.can_access_dns,
      can_access_quota: u.can_access_quota,
      can_access_wesnoth: u.can_access_wesnoth,
    });
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !editingUser) return;
    setAdminError('');
    try {
      await updateAdminUser(token, editingUser.id, {
        name: editForm.name.trim(),
        email: editForm.email.trim() || undefined,
        role: editForm.role,
        is_active: editForm.is_active,
        can_access_dns: editForm.role === 'admin' ? true : editForm.can_access_dns,
        can_access_quota: editForm.role === 'admin' ? true : editForm.can_access_quota,
        can_access_wesnoth: editForm.role === 'admin' ? true : editForm.can_access_wesnoth,
      });
      setEditingUser(null);
      setNotice(`已更新會員「${editForm.name}」資料`);
      await loadAdminData();
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : '更新失敗');
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !resetTarget) return;
    setAdminError('');
    try {
      await resetAdminUserPassword(token, resetTarget.id, resetPasswordVal);
      setNotice(`已重設「${resetTarget.username}」的密碼並登出其舊裝置`);
      setResetTarget(null);
      setResetPasswordVal('');
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : '重設密碼失敗');
    }
  };

  const handleDeleteUser = async (target: AuthUser) => {
    if (!token) return;
    if (!window.confirm(`確定要永久刪除會員「${target.name}（${target.username}）」嗎？`)) {
      return;
    }
    setAdminError('');
    try {
      await deleteAdminUser(token, target.id);
      setNotice(`已刪除會員「${target.username}」`);
      await loadAdminData();
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : '刪除失敗');
    }
  };

  const handleChangeMyPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setPwdError('');
    setPwdMessage('');
    try {
      await changeMyPassword(token, myCurrentPwd, myNewPwd);
      setMyCurrentPwd('');
      setMyNewPwd('');
      setPwdMessage('密碼已更新成功');
    } catch (err) {
      setPwdError(err instanceof Error ? err.message : '修改密碼失敗');
    }
  };

  if (isBootstrapping) {
    return (
      <section className="pt-28 pb-20 px-6 bg-ivory min-h-screen">
        <div className="max-w-md mx-auto p-8 bg-slate-900 border border-slate-700 rounded-2xl text-center text-slate-300 text-sm">
          正在驗證會員登入狀態...
        </div>
      </section>
    );
  }

  if (!user) {
    return (
      <section className="pt-28 pb-20 px-6 bg-ivory min-h-screen">
        <LoginCard
          title="會員登入 / 管理後台"
          subtitle="登入後可依後台核發權限存取「DNS 狀態」、「六角戰棋」與「管理後台」"
        />
      </section>
    );
  }

  return (
    <section className="pt-24 pb-16 px-4 sm:px-6 bg-slate-950 min-h-screen text-slate-100">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Top Profile & Navigation Header */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-700 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <h2 className="text-xl font-bold text-white">
                {user.role === 'admin' ? '🛡️ 系統管理後台' : '👤 會員中心'}
              </h2>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                  user.role === 'admin'
                    ? 'bg-amber-500/20 text-amber-300 border-amber-400/40'
                    : 'bg-sky-500/20 text-sky-300 border-sky-400/40'
                }`}
              >
                {user.role === 'admin' ? '管理員' : '一般會員'}
              </span>
            </div>
            <p className="text-xs text-slate-400 font-mono">
              目前登入：{user.name}（@{user.username}
              {user.email ? ` · ${user.email}` : ''}）
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {user.can_access_dns && onNavigateSection && (
              <button
                type="button"
                onClick={() => onNavigateSection('dns-monitor')}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-200 border border-emerald-500/40 transition-colors"
              >
                📡 前往 DNS 狀態
              </button>
            )}
            {isLocalHostEnvironment() && user.can_access_quota && onNavigateSection && (
              <button
                type="button"
                onClick={() => onNavigateSection('local-dns-quota')}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-600/20 hover:bg-amber-600/30 text-amber-200 border border-amber-500/40 transition-colors"
              >
                ⏱️ 前往時間控管
              </button>
            )}
            {user.can_access_wesnoth && onNavigateSection && (
              <button
                type="button"
                onClick={() => onNavigateSection('wesnoth')}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-200 border border-indigo-500/40 transition-colors"
              >
                ⚔️ 前往六角戰棋
              </button>
            )}
            <button
              type="button"
              onClick={() => void logout()}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-600 transition-colors"
            >
              登出帳號
            </button>
          </div>
        </div>

        {notice && (
          <div className="px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-xs font-semibold text-emerald-200">
            ✓ {notice}
          </div>
        )}
        {adminError && (
          <div className="px-4 py-2.5 rounded-xl bg-rose-500/15 border border-rose-400/40 text-xs font-semibold text-rose-200">
            ✕ {adminError}
          </div>
        )}

        {/* Admin Dashboard + Member CRUD */}
        {user.role === 'admin' && (
          <>
            {/* Overview Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="p-4 rounded-xl bg-slate-900 border border-slate-700">
                <div className="text-xs text-slate-400 mb-1">總會員數 / 啟用中</div>
                <div className="text-2xl font-extrabold font-mono text-white">
                  {stats ? `${stats.total_users} / ${stats.active_users}` : '—'}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  管理員 {stats?.admin_count ?? 0} · 會員 {stats?.member_count ?? 0}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-slate-900 border border-slate-700">
                <div className="text-xs text-slate-400 mb-1">DNS 監控 / 時間控管</div>
                <div className="text-2xl font-extrabold font-mono text-emerald-300">
                  {stats
                    ? `${stats.dns_enabled_count} / ${stats.quota_enabled_count ?? 0} 人`
                    : '—'}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  DNS 監控與本機時間控管權限
                </div>
              </div>
              <div className="p-4 rounded-xl bg-slate-900 border border-slate-700">
                <div className="text-xs text-slate-400 mb-1">六角戰棋權限</div>
                <div className="text-2xl font-extrabold font-mono text-sky-300">
                  {stats ? `${stats.wesnoth_enabled_count} 人` : '—'}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  可進入六角戰棋對戰區
                </div>
              </div>
              <div className="p-4 rounded-xl bg-slate-900 border border-slate-700">
                <div className="text-xs text-slate-400 mb-1">DNS 監控設備數</div>
                <div className="text-2xl font-extrabold font-mono text-amber-300">
                  {stats ? `${stats.dns_device_count} 台` : '—'}
                </div>
                <div className="text-[11px] text-slate-400 mt-1 truncate">
                  最新：{stats?.latest_dns_recorded_at ?? '尚無紀錄'}
                </div>
              </div>
            </div>

            {/* Member Management Table */}
            <div className="rounded-2xl bg-slate-900 border border-slate-700 overflow-hidden">
              <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    placeholder="搜尋帳號 / 姓名 / Email..."
                    className="bg-slate-800 text-slate-100 px-3 py-1.5 rounded-lg border border-slate-700 text-xs focus:border-sky-400 outline-none w-52"
                  />
                  <select
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
                    className="bg-slate-800 text-slate-200 px-2.5 py-1.5 rounded-lg border border-slate-700 text-xs"
                  >
                    <option value="all">全部角色</option>
                    <option value="admin">管理員</option>
                    <option value="member">一般會員</option>
                  </select>
                  <select
                    value={statusFilter}
                    onChange={(e) =>
                      setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')
                    }
                    className="bg-slate-800 text-slate-200 px-2.5 py-1.5 rounded-lg border border-slate-700 text-xs"
                  >
                    <option value="all">全部狀態</option>
                    <option value="active">啟用中</option>
                    <option value="inactive">已停用</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  className="px-4 py-1.5 rounded-lg text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white shadow transition-colors"
                >
                  ＋ 新增會員帳號
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-950/60 text-slate-400 border-b border-slate-800">
                      <th className="py-3 px-4">帳號 / 姓名</th>
                      <th className="py-3 px-3">角色</th>
                      <th className="py-3 px-3 text-center">狀態</th>
                      <th className="py-3 px-3 text-center">DNS 監控</th>
                      <th className="py-3 px-3 text-center">時間控管</th>
                      <th className="py-3 px-3 text-center">六角戰棋</th>
                      <th className="py-3 px-3">最後登入</th>
                      <th className="py-3 px-4 text-right">操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {loadingAdmin && users.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-slate-500">
                          載入會員資料中...
                        </td>
                      </tr>
                    ) : users.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-slate-500">
                          查無符合條件的會員
                        </td>
                      </tr>
                    ) : (
                      users.map((u) => {
                        const isSelf = u.id === user.id;
                        const isAdminRow = u.role === 'admin';
                        return (
                          <tr key={u.id} className="hover:bg-slate-800/40">
                            <td className="py-3 px-4">
                              <div className="font-bold text-slate-100">
                                {u.name}{' '}
                                {isSelf && (
                                  <span className="text-[10px] text-amber-300 font-normal">
                                    （目前帳號）
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] font-mono text-slate-400">
                                @{u.username}
                                {u.email ? ` · ${u.email}` : ''}
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                  isAdminRow
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : 'bg-slate-800 text-slate-300'
                                }`}
                              >
                                {isAdminRow ? '管理員' : '會員'}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-center">
                              <button
                                type="button"
                                disabled={isSelf}
                                onClick={() => void handleQuickToggle(u, 'is_active')}
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition-colors disabled:opacity-50 ${
                                  u.is_active
                                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                    : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                }`}
                              >
                                {u.is_active ? '啟用' : '停用'}
                              </button>
                            </td>
                            <td className="py-3 px-3 text-center">
                              <button
                                type="button"
                                disabled={isAdminRow}
                                onClick={() => void handleQuickToggle(u, 'can_access_dns')}
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition-colors disabled:opacity-60 ${
                                  u.can_access_dns
                                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                    : 'bg-slate-800 text-slate-500 border-slate-700'
                                }`}
                              >
                                {u.can_access_dns ? '✓ 允許' : '✕ 關閉'}
                              </button>
                            </td>
                            <td className="py-3 px-3 text-center">
                              <button
                                type="button"
                                disabled={isAdminRow}
                                onClick={() => void handleQuickToggle(u, 'can_access_quota')}
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition-colors disabled:opacity-60 ${
                                  u.can_access_quota
                                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                    : 'bg-slate-800 text-slate-500 border-slate-700'
                                }`}
                              >
                                {u.can_access_quota ? '✓ 允許' : '✕ 關閉'}
                              </button>
                            </td>
                            <td className="py-3 px-3 text-center">
                              <button
                                type="button"
                                disabled={isAdminRow}
                                onClick={() =>
                                  void handleQuickToggle(u, 'can_access_wesnoth')
                                }
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition-colors disabled:opacity-60 ${
                                  u.can_access_wesnoth
                                    ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                                    : 'bg-slate-800 text-slate-500 border-slate-700'
                                }`}
                              >
                                {u.can_access_wesnoth ? '✓ 允許' : '✕ 關閉'}
                              </button>
                            </td>
                            <td className="py-3 px-3 font-mono text-[11px] text-slate-400">
                              {u.last_login_at
                                ? new Date(u.last_login_at).toLocaleString('zh-TW')
                                : '尚未登入'}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                              <button
                                type="button"
                                onClick={() => openEditModal(u)}
                                className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                              >
                                編輯
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setResetTarget(u);
                                  setResetPasswordVal('');
                                }}
                                className="px-2.5 py-1 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/30"
                              >
                                重設密碼
                              </button>
                              {!isSelf && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteUser(u)}
                                  className="px-2.5 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30"
                                >
                                  刪除
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {/* Member Permissions Summary (for non-admin) */}
        {user.role !== 'admin' && (
          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-700 space-y-3">
            <h3 className="text-sm font-bold text-slate-200">我的功能權限</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between">
                <span>📡 DNS 設備監控</span>
                <span
                  className={
                    user.can_access_dns
                      ? 'text-emerald-300 font-bold'
                      : 'text-slate-500'
                  }
                >
                  {user.can_access_dns ? '已開通' : '未開通'}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between">
                <span>⏱️ 本機時間控管</span>
                <span
                  className={
                    user.can_access_quota
                      ? 'text-amber-300 font-bold'
                      : 'text-slate-500'
                  }
                >
                  {user.can_access_quota ? '已開通' : '未開通'}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between">
                <span>⚔️ 六角戰棋（Wesnoth）</span>
                <span
                  className={
                    user.can_access_wesnoth
                      ? 'text-sky-300 font-bold'
                      : 'text-slate-500'
                  }
                >
                  {user.can_access_wesnoth ? '已開通' : '未開通'}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Self Change Password Card */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-700">
          <h3 className="text-sm font-bold text-slate-200 mb-3">🔐 修改目前帳號密碼</h3>
          <form
            onSubmit={handleChangeMyPassword}
            className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
          >
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">目前密碼</label>
              <input
                type="password"
                required
                value={myCurrentPwd}
                onChange={(e) => setMyCurrentPwd(e.target.value)}
                className="w-full bg-slate-800 text-white px-3 py-2 rounded-lg border border-slate-700 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                新密碼（至少 6 碼）
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={myNewPwd}
                onChange={(e) => setMyNewPwd(e.target.value)}
                className="w-full bg-slate-800 text-white px-3 py-2 rounded-lg border border-slate-700 text-xs"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-xs font-bold bg-slate-700 hover:bg-slate-600 text-white transition-colors"
            >
              更新密碼
            </button>
          </form>
          {pwdMessage && <p className="text-xs text-emerald-300 mt-2">✓ {pwdMessage}</p>}
          {pwdError && <p className="text-xs text-rose-300 mt-2">✕ {pwdError}</p>}
        </div>
      </div>

      {/* Create Member Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
          <form
            onSubmit={handleCreateSubmit}
            className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-bold text-white">＋ 新增會員帳號</h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 mb-1">登入帳號（英數/底線）*</label>
                <input
                  type="text"
                  required
                  value={createForm.username}
                  onChange={(e) =>
                    setCreateForm((p) => ({ ...p, username: e.target.value }))
                  }
                  className="w-full bg-slate-800 text-white px-3 py-2 rounded-lg border border-slate-600"
                />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">顯示名稱 *</label>
                <input
                  type="text"
                  required
                  value={createForm.name}
                  onChange={(e) =>
                    setCreateForm((p) => ({ ...p, name: e.target.value }))
                  }
                  className="w-full bg-slate-800 text-white px-3 py-2 rounded-lg border border-slate-600"
                />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Email（選填）</label>
                <input
                  type="email"
                  value={createForm.email}
                  onChange={(e) =>
                    setCreateForm((p) => ({ ...p, email: e.target.value }))
                  }
                  className="w-full bg-slate-800 text-white px-3 py-2 rounded-lg border border-slate-600"
                />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">初始密碼（至少 6 碼）*</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={createForm.password}
                  onChange={(e) =>
                    setCreateForm((p) => ({ ...p, password: e.target.value }))
                  }
                  className="w-full bg-slate-800 text-white px-3 py-2 rounded-lg border border-slate-600"
                />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">角色</label>
                <select
                  value={createForm.role}
                  onChange={(e) =>
                    setCreateForm((p) => ({ ...p, role: e.target.value as UserRole }))
                  }
                  className="w-full bg-slate-800 text-white px-3 py-2 rounded-lg border border-slate-600"
                >
                  <option value="member">一般會員</option>
                  <option value="admin">系統管理員（自動擁有全權限）</option>
                </select>
              </div>
              {createForm.role === 'member' && (
                <div className="pt-1 flex flex-wrap gap-4">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={createForm.can_access_dns}
                      onChange={(e) =>
                        setCreateForm((p) => ({ ...p, can_access_dns: e.target.checked }))
                      }
                    />
                    <span>開通 DNS 監控權限</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={createForm.can_access_quota}
                      onChange={(e) =>
                        setCreateForm((p) => ({ ...p, can_access_quota: e.target.checked }))
                      }
                    />
                    <span>開通時間控管權限</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={createForm.can_access_wesnoth}
                      onChange={(e) =>
                        setCreateForm((p) => ({
                          ...p,
                          can_access_wesnoth: e.target.checked,
                        }))
                      }
                    />
                    <span>開通六角戰棋權限</span>
                  </label>
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-1.5 rounded-lg text-xs bg-slate-800 text-slate-300 border border-slate-700"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white"
              >
                建立帳號
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Member Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
          <form
            onSubmit={handleEditSubmit}
            className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-bold text-white">
              ✏️ 編輯會員：@{editingUser.username}
            </h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 mb-1">顯示名稱</label>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full bg-slate-800 text-white px-3 py-2 rounded-lg border border-slate-600"
                />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Email</label>
                <input
                  type="email"
                  value={editForm.email}
                  onChange={(e) => setEditForm((p) => ({ ...p, email: e.target.value }))}
                  className="w-full bg-slate-800 text-white px-3 py-2 rounded-lg border border-slate-600"
                />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">角色</label>
                <select
                  value={editForm.role}
                  disabled={editingUser.id === user.id}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, role: e.target.value as UserRole }))
                  }
                  className="w-full bg-slate-800 text-white px-3 py-2 rounded-lg border border-slate-600 disabled:opacity-50"
                >
                  <option value="member">一般會員</option>
                  <option value="admin">系統管理員</option>
                </select>
              </div>
              {editForm.role === 'member' && (
                <div className="pt-1 flex flex-wrap gap-4">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editForm.can_access_dns}
                      onChange={(e) =>
                        setEditForm((p) => ({ ...p, can_access_dns: e.target.checked }))
                      }
                    />
                    <span>DNS 監控權限</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editForm.can_access_quota}
                      onChange={(e) =>
                        setEditForm((p) => ({ ...p, can_access_quota: e.target.checked }))
                      }
                    />
                    <span>時間控管權限</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editForm.can_access_wesnoth}
                      onChange={(e) =>
                        setEditForm((p) => ({
                          ...p,
                          can_access_wesnoth: e.target.checked,
                        }))
                      }
                    />
                    <span>六角戰棋權限</span>
                  </label>
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-4 py-1.5 rounded-lg text-xs bg-slate-800 text-slate-300 border border-slate-700"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white"
              >
                儲存變更
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
          <form
            onSubmit={handleResetPasswordSubmit}
            className="w-full max-w-sm rounded-2xl bg-slate-900 border border-slate-700 p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-bold text-white">
              🔑 重設密碼：@{resetTarget.username}
            </h3>
            <p className="text-xs text-slate-400">
              重設密碼後會立即撤銷該帳號所有既有登入憑證。
            </p>
            <input
              type="password"
              required
              minLength={6}
              placeholder="輸入新密碼（至少 6 碼）..."
              value={resetPasswordVal}
              onChange={(e) => setResetPasswordVal(e.target.value)}
              className="w-full bg-slate-800 text-white px-3 py-2 rounded-lg border border-slate-600 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="px-4 py-1.5 rounded-lg text-xs bg-slate-800 text-slate-300 border border-slate-700"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950"
              >
                確認重設
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};

export default AdminPortal;
