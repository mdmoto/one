import {
  Activity,
  BarChart3,
  Coins,
  CreditCard,
  KeyRound,
  LayoutDashboard,
  MessageSquareCode,
  ScrollText,
  Settings,
  ShieldCheck,
  Sliders,
  Ticket,
  Users,
} from 'lucide-react';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth';

export function ConsoleLayout({ mode }: { mode: 'user' | 'admin' }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-sm text-slate-400">
        正在加载会话...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (mode === 'admin' && user.role !== 'root' && user.role !== 'admin') {
    return <Navigate to="/console" replace />;
  }

  const userNav = [
    { to: '/console', label: '账户概览', icon: LayoutDashboard, exact: true },
    { to: '/console/tokens', label: 'API 令牌', icon: KeyRound },
    { to: '/console/playground', label: '在线调试台', icon: MessageSquareCode },
    { to: '/console/topup', label: '兑换充值与推广', icon: CreditCard },
    { to: '/console/logs', label: '调用与账单日志', icon: ScrollText },
  ];

  const adminNav = [
    { to: '/admin', label: '运营数据大盘', icon: BarChart3, exact: true },
    { to: '/admin/channels', label: '上游渠道池', icon: Activity },
    { to: '/admin/models', label: '模型定价表', icon: Coins },
    { to: '/admin/redemptions', label: '兑换码发卡', icon: Ticket },
    { to: '/admin/users', label: '用户与分组', icon: Users },
    { to: '/admin/logs', label: '全局审计日志', icon: ScrollText },
    { to: '/admin/settings', label: '系统配置', icon: Settings },
  ];

  const items = mode === 'admin' ? adminNav : userNav;
  const isAdmin = user.role === 'root' || user.role === 'admin';

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 sm:px-6 lg:flex-row">
      <aside className="w-full shrink-0 lg:w-60">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-3">
          <div className="mb-3 flex items-center justify-between px-3 py-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              {mode === 'admin' ? '商业管理后台' : '用户控制台'}
            </span>
            {mode === 'admin' ? (
              <ShieldCheck className="h-4 w-4 text-violet-400" />
            ) : (
              <Sliders className="h-4 w-4 text-cyan-400" />
            )}
          </div>

          <nav className="flex flex-row gap-1 overflow-x-auto lg:flex-col">
            {items.map((item) => {
              const Icon = item.icon;
              const active = item.exact
                ? location.pathname === item.to
                : location.pathname.startsWith(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                    active
                      ? mode === 'admin'
                        ? 'bg-violet-500/15 text-violet-200 ring-1 ring-violet-500/30'
                        : 'bg-cyan-500/15 text-cyan-200 ring-1 ring-cyan-500/30'
                      : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {isAdmin && (
            <div className="mt-4 border-t border-slate-800 pt-3">
              <Link
                to={mode === 'admin' ? '/console' : '/admin'}
                className="flex items-center justify-center gap-2 rounded-xl border border-slate-700/80 bg-slate-800/60 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-cyan-500/40"
              >
                {mode === 'admin' ? '切换至个人控制台' : '进入商业管理后台'}
              </Link>
            </div>
          )}
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <Outlet />
      </main>
    </div>
  );
}
