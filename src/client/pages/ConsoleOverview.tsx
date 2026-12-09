import { Activity, Coins, KeyRound, TrendingUp, Wallet } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatCny, formatUsd } from '../../shared/billing';
import type { LogItem, PublicUser } from '../../shared/types';
import { CodeSnippetTabs } from '../components/CodeSnippetTabs';
import { StatCard, StatusBadge } from '../components/UiPrimitives';
import { apiFetch, formatUnixTime } from '../lib/api';
import { useAuth } from '../lib/auth';

interface OverviewResponse {
  user: PublicUser;
  active_tokens: number;
  daily: Array<{ day: string; requests: number; quota: number; tokens: number }>;
  recent_logs: LogItem[];
}

export function ConsoleOverview() {
  const { config, user, refresh } = useAuth();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [redeemCode, setRedeemCode] = useState('');
  const [redeemMsg, setRedeemMsg] = useState('');
  const [redeemErr, setRedeemErr] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadOverview = async () => {
    try {
      const res = await apiFetch<OverviewResponse>('/api/user/overview');
      setData(res);
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    void loadOverview();
  }, []);

  const handleQuickRedeem = async () => {
    if (!redeemCode.trim()) return;
    setRedeemErr('');
    setRedeemMsg('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ added_quota: number; redemption_name: string }>('/api/user/redeem', {
        method: 'POST',
        body: JSON.stringify({ code: redeemCode }),
      });
      setRedeemMsg(`充值成功！到账 ${formatUsd(res.added_quota)}（${res.redemption_name}）`);
      setRedeemCode('');
      await Promise.all([refresh(), loadOverview()]);
    } catch (err) {
      setRedeemErr(err instanceof Error ? err.message : '兑换失败');
    } finally {
      setSubmitting(false);
    }
  };

  const currentUser = data?.user || user;
  const maxDailyQuota = Math.max(1, ...(data?.daily || []).map((d) => d.quota));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-950">
            欢迎回来，{currentUser?.display_name || currentUser?.username}
          </h1>
          <p className="mt-1 text-xs text-neutral-500">
            当前分组：<span className="font-mono font-medium text-neutral-900">{currentUser?.user_group}</span> · 邀请码：
            <span className="font-mono font-medium text-neutral-900">{currentUser?.aff_code || '—'}</span>
          </p>
        </div>
        <Link
          to="/console/tokens"
          className="rounded-full bg-neutral-950 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800"
        >
          管理 API 密钥
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="可用余额"
          value={formatUsd(currentUser?.quota || 0, config?.quota_per_unit)}
          sub={`约 ${formatCny(currentUser?.quota || 0, config?.cny_exchange_rate, config?.quota_per_unit)}`}
          icon={<Wallet className="h-5 w-5" />}
        />
        <StatCard
          title="累计消费"
          value={formatUsd(currentUser?.used_quota || 0, config?.quota_per_unit)}
          sub={`${((currentUser?.used_quota || 0) / 1000).toFixed(0)}k 配额单位`}
          icon={<Coins className="h-5 w-5" />}
        />
        <StatCard
          title="累计调用次数"
          value={String(currentUser?.request_count || 0)}
          sub="所有协议总计"
          icon={<Activity className="h-5 w-5" />}
        />
        <StatCard
          title="活跃密钥"
          value={String(data?.active_tokens ?? 0)}
          sub={`返佣累计 ${formatUsd(currentUser?.aff_quota || 0, config?.quota_per_unit)}`}
          icon={<KeyRound className="h-5 w-5" />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-neutral-200 bg-white p-5 lg:col-span-5">
          <h2 className="text-base font-semibold text-neutral-950">快速兑换卡密充值</h2>
          <p className="mt-1 text-xs text-neutral-500">输入管理员发放的 LZ-XXXX 卡密即可秒级到账</p>
          <div className="mt-4 flex gap-2">
            <input
              type="text"
              value={redeemCode}
              onChange={(e) => setRedeemCode(e.target.value.toUpperCase())}
              placeholder="LZ-XXXX-XXXX-XXXX-XXXX"
              className="flex-1 rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2 font-mono text-xs text-neutral-950 placeholder-neutral-400 focus:border-neutral-400 focus:bg-white focus:outline-none"
            />
            <button
              type="button"
              onClick={handleQuickRedeem}
              disabled={submitting}
              className="rounded-xl bg-neutral-950 px-4 py-2 text-xs font-medium text-white transition hover:bg-neutral-800 disabled:opacity-60"
            >
              {submitting ? '兑换中' : '立即兑换'}
            </button>
          </div>
          {redeemMsg && <p className="mt-3 text-xs text-emerald-700">{redeemMsg}</p>}
          {redeemErr && <p className="mt-3 text-xs text-rose-600">{redeemErr}</p>}
        </div>

        <div className="rounded-2xl border border-neutral-200 bg-white p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold text-neutral-950">
              <TrendingUp className="h-4 w-4 text-neutral-700" />
              近 7 日消耗趋势
            </h2>
            <span className="text-xs text-neutral-400">单位：USD</span>
          </div>
          {data && data.daily.length > 0 ? (
            <div className="flex h-32 items-end gap-2 pt-2">
              {data.daily.map((d) => {
                const heightPct = Math.max(8, Math.round((d.quota / maxDailyQuota) * 100));
                return (
                  <div key={d.day} className="flex flex-1 flex-col items-center gap-1.5">
                    <span className="text-[10px] text-neutral-600 tabular-nums">{formatUsd(d.quota)}</span>
                    <div className="flex h-20 w-full items-end rounded-lg bg-neutral-100 p-1">
                      <div
                        className="w-full rounded-md bg-neutral-900"
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-neutral-400">{d.day.slice(5)}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex h-28 items-center justify-center text-xs text-neutral-400">
              最近 7 天暂无 API 消费记录，前往在线调试台或本地 CLI 发起第一次请求吧！
            </div>
          )}
        </div>
      </div>

      <CodeSnippetTabs domain={config?.primary_domain || 'https://one.lazzor.com'} />

      <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white">
        <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-neutral-950">最近流水记录</h2>
          <Link to="/console/logs" className="text-xs font-medium text-neutral-700 underline underline-offset-4 hover:text-neutral-950">
            查看全部 →
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-neutral-500">
              <tr>
                <th className="px-4 py-3">时间</th>
                <th className="px-4 py-3">类型</th>
                <th className="px-4 py-3">模型 / 描述</th>
                <th className="px-4 py-3">Tokens</th>
                <th className="px-4 py-3">金额变动</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200/70">
              {(data?.recent_logs || []).map((log) => (
                <tr key={log.id} className="hover:bg-neutral-50/80">
                  <td className="px-4 py-3 text-neutral-500">{formatUnixTime(log.created_at)}</td>
                  <td className="px-4 py-3">
                    {log.type === 1 ? (
                      <StatusBadge tone="green">充值</StatusBadge>
                    ) : log.type === 2 ? (
                      <StatusBadge tone="cyan">消费</StatusBadge>
                    ) : log.type === 5 ? (
                      <StatusBadge tone="red">错误</StatusBadge>
                    ) : (
                      <StatusBadge tone="slate">系统</StatusBadge>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-mono text-neutral-950">{log.model_name || log.content}</div>
                    {log.model_name && <div className="text-neutral-500">{log.content}</div>}
                  </td>
                  <td className="px-4 py-3 font-mono text-neutral-700 tabular-nums">
                    {log.type === 2 ? `${log.prompt_tokens} + ${log.completion_tokens}` : '—'}
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums">
                    <span className={log.type === 1 ? 'text-emerald-700' : 'text-neutral-900'}>
                      {log.type === 1 ? '+' : log.type === 2 ? '-' : ''}
                      {formatUsd(Math.abs(log.quota))}
                    </span>
                  </td>
                </tr>
              ))}
              {(!data || data.recent_logs.length === 0) && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-neutral-400">
                    暂无记录
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
