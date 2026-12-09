import { AlertCircle, KeyRound, ShieldAlert } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { formatUsd } from '../../shared/billing';
import type { PublicUser } from '../../shared/types';
import { TurnstileWidget } from '../components/TurnstileWidget';
import { CopyButton } from '../components/UiPrimitives';
import { apiFetch, setStoredToken } from '../lib/api';
import { getSavedAffCode, useAuth } from '../lib/auth';

export function AuthPage({ mode }: { mode: 'login' | 'register' | 'setup' }) {
  const { config, refresh, setUser } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [username, setUsername] = useState(mode === 'setup' ? 'root' : '');
  const [email, setEmail] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [affCode, setAffCode] = useState(searchParams.get('aff') || getSavedAffCode());
  const [initSecret, setInitSecret] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [error, setError] = useState(searchParams.get('error') || '');
  const [submitting, setSubmitting] = useState(false);
  const [setupResultKey, setSetupResultKey] = useState('');

  useEffect(() => {
    const errParam = searchParams.get('error');
    if (errParam) setError(errParam);
  }, [searchParams]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      if (mode === 'setup') {
        const res = await apiFetch<{ user: PublicUser; token: string; starterKey: string }>('/api/auth/setup', {
          method: 'POST',
          body: JSON.stringify({ username, email, password, initSecret }),
        });
        setStoredToken(res.token);
        setUser(res.user);
        await refresh();
        setSetupResultKey(res.starterKey);
      } else if (mode === 'register') {
        const res = await apiFetch<{ user: PublicUser; token: string }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ username, email, password, affCode, turnstileToken }),
        });
        setStoredToken(res.token);
        setUser(res.user);
        await refresh();
        navigate('/console');
      } else {
        const res = await apiFetch<{ user: PublicUser; token: string }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ identifier, password, turnstileToken }),
        });
        setStoredToken(res.token);
        setUser(res.user);
        await refresh();
        navigate(res.user.role === 'root' || res.user.role === 'admin' ? '/admin' : '/console');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '请求失败');
    } finally {
      setSubmitting(false);
    }
  };

  if (setupResultKey) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="rounded-2xl border border-emerald-500/30 bg-slate-900/80 p-7">
          <div className="mb-3 inline-flex rounded-xl bg-emerald-500/15 p-3 text-emerald-400">
            <KeyRound className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-white">系统初始化成功！</h1>
          <p className="mt-2 text-sm text-slate-300">
            Root 管理员账号已创建，并自动为您生成了一把默认测试密钥（附带 $100.00 内部测试额度）：
          </p>
          <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-slate-700 bg-black/50 p-3">
            <code className="truncate text-xs text-cyan-300">{setupResultKey}</code>
            <CopyButton text={setupResultKey} />
          </div>
          <button
            type="button"
            onClick={() => navigate('/admin/channels')}
            className="mt-6 w-full rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 py-2.5 text-sm font-semibold text-slate-950"
          >
            前往配置上游渠道 →
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-7 shadow-2xl">
        <h1 className="text-2xl font-bold text-white">
          {mode === 'setup'
            ? '初始化超级管理员'
            : mode === 'register'
              ? `注册 ${config?.site_name || 'One Lazzor'}`
              : `登录 ${config?.site_name || 'One Lazzor'}`}
        </h1>
        <p className="mt-1.5 text-sm text-slate-400">
          {mode === 'setup'
            ? '首次启动仅需设置一次 Root 管理员账户，创建后此页面将永久锁定。'
            : mode === 'register'
              ? `注册即送 ${formatUsd(config?.new_user_quota || 100000)} 体验额度，立即获取 sk-lz 密钥`
              : '登录管理您的 API 密钥、额度充值与调用日志'}
        </p>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {mode === 'login' ? (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">用户名或邮箱</label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="username or email@example.com"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>
          ) : (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">用户名</label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="小写字母、数字或下划线"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">电子邮箱</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>
            </>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">密码</label>
            <input
              type="password"
              required
              minLength={mode === 'login' ? 1 : 8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'login' ? '请输入密码' : '至少 8 位字符'}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
            />
          </div>

          {mode === 'register' && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">邀请码（选填，双方均享奖励）</label>
              <input
                type="text"
                value={affCode}
                onChange={(e) => setAffCode(e.target.value.toUpperCase())}
                placeholder="例如: A7B9X2K1"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>
          )}

          {mode === 'setup' && (
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
                ADMIN_INIT_SECRET（若 Worker 未配置可留空）
              </label>
              <input
                type="password"
                value={initSecret}
                onChange={(e) => setInitSecret(e.target.value)}
                placeholder="仅当 Cloudflare Secret 设置了此项时填写"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>
          )}

          {mode !== 'setup' && config?.turnstile_enabled && config.turnstile_site_key && (
            <TurnstileWidget siteKey={config.turnstile_site_key} onVerify={setTurnstileToken} />
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:opacity-95 disabled:opacity-60"
          >
            {submitting
              ? '提交中...'
              : mode === 'setup'
                ? '创建超级管理员'
                : mode === 'register'
                  ? '立即注册并进入控制台'
                  : '登录'}
          </button>
        </form>

        {mode !== 'setup' && (config?.github_oauth_enabled || config?.google_oauth_enabled) && (
          <div className="mt-6 border-t border-slate-800 pt-5">
            <p className="mb-3 text-center text-xs text-slate-500">或使用第三方账号快捷登录</p>
            <div className="flex flex-col gap-2.5">
              {config.github_oauth_enabled && (
                <a
                  href={`/api/auth/oauth/github${affCode ? `?aff=${encodeURIComponent(affCode)}` : ''}`}
                  className="flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
                    <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z" />
                  </svg>
                  使用 GitHub 登录
                </a>
              )}
              {config.google_oauth_enabled && (
                <a
                  href={`/api/auth/oauth/google${affCode ? `?aff=${encodeURIComponent(affCode)}` : ''}`}
                  className="flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
                >
                  使用 Google 登录
                </a>
              )}
            </div>
          </div>
        )}

        {mode === 'login' && (
          <p className="mt-5 text-center text-xs text-slate-400">
            还没有账号？{' '}
            <Link to="/register" className="text-cyan-400 hover:text-cyan-300">
              立即免费注册
            </Link>
          </p>
        )}
        {mode === 'register' && (
          <p className="mt-5 text-center text-xs text-slate-400">
            已有账号？{' '}
            <Link to="/login" className="text-cyan-400 hover:text-cyan-300">
              返回登录
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}
