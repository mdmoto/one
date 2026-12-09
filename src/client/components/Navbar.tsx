import { LogOut, Menu, ShieldCheck, Wallet, X } from 'lucide-react';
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
    <header className="sticky top-0 z-40 border-b border-neutral-200/80 bg-white/85 backdrop-blur-md">
      {config?.announcement && (
        <div className="border-b border-neutral-200/70 bg-neutral-950 px-4 py-1.5 text-center text-xs text-neutral-200">
          {config.announcement}
        </div>
      )}
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-8">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-neutral-950 text-xs font-bold tracking-tight text-white">
              1L
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-base font-semibold tracking-tight text-neutral-950">
                {config?.site_name || 'One Lazzor'}
              </span>
              <span className="hidden font-mono text-[11px] text-neutral-400 sm:inline-block">
                one.lazzor.com
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-1 rounded-full border border-neutral-200/80 bg-neutral-100/70 px-2 py-1 md:flex">
            {navLinks.map((item) => {
              const active = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`rounded-full px-3.5 py-1 text-[13px] font-medium transition ${
                    active
                      ? 'bg-white text-neutral-950 shadow-sm'
                      : 'text-neutral-600 hover:text-neutral-950'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            {user && (
              <Link
                to="/console"
                className={`rounded-full px-3.5 py-1 text-[13px] font-medium transition ${
                  location.pathname.startsWith('/console')
                    ? 'bg-white text-neutral-950 shadow-sm'
                    : 'text-neutral-600 hover:text-neutral-950'
                }`}
              >
                控制台
              </Link>
            )}
            {isAdmin && (
              <Link
                to="/admin"
                className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1 text-[13px] font-medium transition ${
                  location.pathname.startsWith('/admin')
                    ? 'bg-neutral-950 text-white shadow-sm'
                    : 'text-neutral-600 hover:text-neutral-950'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                管理后台
              </Link>
            )}
          </nav>
        </div>

        <div className="hidden items-center gap-2.5 md:flex">
          {config?.needs_setup ? (
            <Link
              to="/setup"
              className="rounded-full bg-neutral-950 px-4 py-2 text-xs font-medium text-white transition hover:bg-neutral-800"
            >
              初始化管理员
            </Link>
          ) : user ? (
            <>
              <Link
                to="/console/topup"
                className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50 px-3.5 py-1.5 text-xs font-medium text-neutral-700 transition hover:border-neutral-400"
              >
                <Wallet className="h-3.5 w-3.5 text-emerald-600" />
                <span className="tabular-nums font-semibold text-neutral-950">
                  {formatUsd(user.quota, config?.quota_per_unit)}
                </span>
              </Link>
              <Link
                to="/console"
                className="rounded-full bg-neutral-950 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-neutral-800"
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
                className="rounded-full p-2 text-neutral-400 transition hover:bg-neutral-100 hover:text-rose-600"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="rounded-full px-4 py-1.5 text-xs font-medium text-neutral-600 transition hover:text-neutral-950"
              >
                登录
              </Link>
              <Link
                to="/register"
                className="rounded-full bg-neutral-950 px-4 py-2 text-xs font-medium text-white transition hover:bg-neutral-800"
              >
                免费注册
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen(!mobileOpen)}
          className="rounded-lg p-2 text-neutral-700 md:hidden"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="border-t border-neutral-200 bg-white px-4 py-4 md:hidden">
          <div className="flex flex-col gap-1.5">
            {navLinks.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-100"
              >
                {item.label}
              </Link>
            ))}
            {user ? (
              <>
                <Link
                  to="/console"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-neutral-950 hover:bg-neutral-100"
                >
                  用户控制台 ({formatUsd(user.quota, config?.quota_per_unit)})
                </Link>
                {isAdmin && (
                  <Link
                    to="/admin"
                    onClick={() => setMobileOpen(false)}
                    className="rounded-lg px-3 py-2 text-sm font-medium text-neutral-950 hover:bg-neutral-100"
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
                  className="rounded-lg px-3 py-2 text-left text-sm text-rose-600 hover:bg-neutral-100"
                >
                  退出登录
                </button>
              </>
            ) : (
              <div className="mt-2 flex gap-2">
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-full border border-neutral-300 py-2 text-center text-sm text-neutral-800"
                >
                  登录
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-full bg-neutral-950 py-2 text-center text-sm font-medium text-white"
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
