import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';

interface LoginCardProps {
  readonly title?: string;
  readonly subtitle?: string;
}

const LoginCard: React.FC<LoginCardProps> = ({
  title = '會員帳密登入',
  subtitle = '請輸入管理員核發的帳號（或 Email）與密碼以存取受保護功能',
}) => {
  const { login, sessionNotice } = useAuth();
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginId.trim() || !password) {
      setError('請輸入帳號與密碼');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await login(loginId, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : '登入失敗，請稍後再試');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto p-8 bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl text-slate-100">
      <div className="text-center mb-6">
        <div className="inline-flex items-center justify-center w-14 h-14 bg-slate-800 rounded-full mb-3 border border-slate-700">
          <svg
            className="w-7 h-7 text-sky-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
            />
          </svg>
        </div>
        <h2 className="text-xl font-bold text-slate-100 mb-1.5">{title}</h2>
        <p className="text-xs text-slate-400 leading-relaxed">{subtitle}</p>
      </div>

      {sessionNotice && (
        <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-xs text-amber-200 leading-relaxed">
          ⏱ {sessionNotice}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-1.5">
            帳號或 Email
          </label>
          <input
            type="text"
            autoComplete="username"
            value={loginId}
            onChange={(e) => setLoginId(e.target.value)}
            disabled={submitting}
            placeholder="例如：admin"
            className="w-full bg-slate-800 text-white px-3.5 py-2.5 rounded-lg border border-slate-600 focus:border-sky-400 focus:ring-1 focus:ring-sky-400 outline-none text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-1.5">
            密碼
          </label>
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={submitting}
            placeholder="請輸入密碼..."
            className="w-full bg-slate-800 text-white px-3.5 py-2.5 rounded-lg border border-slate-600 focus:border-sky-400 focus:ring-1 focus:ring-sky-400 outline-none text-sm"
          />
        </div>

        {error && (
          <div className="px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full bg-sky-600 hover:bg-sky-500 disabled:bg-slate-700 disabled:text-slate-400 text-white font-bold py-2.5 rounded-lg transition-colors text-sm shadow-lg"
        >
          {submitting ? '登入驗證中...' : '登入系統'}
        </button>

        <p className="text-[11px] text-center text-slate-500 pt-1">
          本系統不開放外部自助註冊，帳號與權限由管理員於後台統一核發
        </p>
      </form>
    </div>
  );
};

export default LoginCard;
