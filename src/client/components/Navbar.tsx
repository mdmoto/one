import { Cpu, LogOut, Menu, ShieldCheck, Wallet, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { formatUsd } from '../../shared/billing';
import { useAuth } from '../lib/auth';

export function Navbar() {
  const { config, user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navLinks = [
    { to: '/', label: '首页' },
    { to: '/pricing', label: '模型与费率' },
    { to: '/docs', label: '接入指南' },
  ];

  const isAdmin = user?.role === 'root' || user?.role === 'admin';

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#070b14]/85 backdrop-blur-xl">
      {config?.announcement && (
        <div className="border-b border-cyan-500/15 bg-gradient-to-r from-cyan-950/60 via-slate-900/80 to-indigo-950/60 px-4 py-1.5 text-center text-xs text-cyan-200">
          {config.announcement}
        </div>
      )}
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-8">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 text-slate-950 shadow-lg shadow-cyan-500/20">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-white">
                {config?.site_name || 'One Lazzor'}
              </span>
              <span className="ml-2 hidden rounded-md border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300 sm:inline-block">
                one.lazzor.com
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-1 md:flex">
            {navLinks.map((item) => {
              const active = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                    active
                      ? 'bg-slate-800/90 text-white'
                      : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            {user && (
              <Link
                to="/console"
                className={`rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                  location.pathname.startsWith('/console')
                    ? 'bg-cyan-500/15 text-cyan-300'
                    : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-100'
                }`}
              >
                控制台
              </Link>
            )}
            {isAdmin && (
              <Link
                to="/admin"
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                  location.pathname.startsWith('/admin')
                    ? 'bg-violet-500/15 text-violet-300'
                    : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-100'
                }`}
              >
                <ShieldCheck className="h-4 w-4" />
                管理后台
              </Link>
            )}
          </nav>
        </div>

        <div className="hidden items-center gap-3 md:flex">
          {config?.needs_setup ? (
            <Link
              to="/setup"
              className="rounded-xl bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-amber-300"
            >
              初始化系统管理员
            </Link>
          ) : user ? (
            <>
              <Link
                to="/console/topup"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900/90 px-3.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-500/50"
              >
                <Wallet className="h-3.5 w-3.5 text-emerald-400" />
                <span className="tabular-nums text-emerald-300">
                  {formatUsd(user.quota, config?.quota_per_unit)}
                </span>
              </Link>
              <Link
                to="/console"
                className="rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-100 transition hover:bg-slate-700"
              >
                {user.display_name || user.username}
              </Link>
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  navigate('/');
                }}
                title="退出登录"
                className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-800 hover:text-rose-300"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="rounded-xl px-4 py-2 text-sm font-medium text-slate-300 transition hover:text-white"
              >
                登录
              </Link>
              <Link
                to="/register"
                className="rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 px-4 py-2 text-sm font-semibold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:opacity-95"
              >
                免费注册
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen(!mobileOpen)}
          className="rounded-lg p-2 text-slate-300 md:hidden"
        >
          {mobileOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="border-t border-slate-800 bg-[#0a0f1c] px-4 py-4 md:hidden">
          <div className="flex flex-col gap-2">
            {navLinks.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2 text-sm text-slate-200 hover:bg-slate-800"
              >
                {item.label}
              </Link>
            ))}
            {user ? (
              <>
                <Link
                  to="/console"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg px-3 py-2 text-sm text-cyan-300 hover:bg-slate-800"
                >
                  用户控制台 ({formatUsd(user.quota, config?.quota_per_unit)})
                </Link>
                {isAdmin && (
                  <Link
                    to="/admin"
                    onClick={() => setMobileOpen(false)}
                    className="rounded-lg px-3 py-2 text-sm text-violet-300 hover:bg-slate-800"
                  >
                    管理后台
                  </Link>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    setMobileOpen(false);
                    navigate('/');
                  }}
                  className="rounded-lg px-3 py-2 text-left text-sm text-rose-300 hover:bg-slate-800"
                >
                  退出登录
                </button>
              </>
            ) : (
              <div className="mt-2 flex gap-2">
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-xl border border-slate-700 py-2 text-center text-sm text-slate-200"
                >
                  登录
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-xl bg-cyan-400 py-2 text-center text-sm font-semibold text-slate-950"
                >
                  注册
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
