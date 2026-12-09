import { Activity, BarChart3, Coins, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatUsd } from '../../../shared/billing';
import { StatCard } from '../../components/UiPrimitives';
import { apiFetch } from '../../lib/api';

interface AnalyticsPayload {
  summary: {
    user_count: number;
    remaining_quota: number;
    total_used_quota: number;
    total_requests: number;
    requests_24h: number;
    quota_24h: number;
    tokens_24h: number;
    total_channels: number;
    active_channels: number;
  };
  top_models: Array<{ model_name: string; requests: number; quota: number; tokens: number }>;
  daily_trend: Array<{ day: string; requests: number; quota: number; tokens: number }>;
}

export function AdminAnalytics() {
  const [data, setData] = useState<AnalyticsPayload | null>(null);

  useEffect(() => {
    apiFetch<AnalyticsPayload>('/api/admin/analytics')
      .then(setData)
      .catch(() => {});
  }, []);

  const s = data?.summary;
  const maxDayQuota = Math.max(1, ...(data?.daily_trend || []).map((d) => d.quota));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">商业运营数据大盘</h1>
        <p className="mt-1 text-xs text-slate-400">全站营收额度、渠道健康与模型消耗概览</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="注册用户数"
          value={String(s?.user_count ?? 0)}
          sub={`账户总沉淀余额 ${formatUsd(s?.remaining_quota ?? 0)}`}
          icon={<Users className="h-5 w-5" />}
          accent="cyan"
        />
        <StatCard
          title="24h 消费金额"
          value={formatUsd(s?.quota_24h ?? 0)}
          sub={`24h 请求 ${s?.requests_24h ?? 0} 次 · ${((s?.tokens_24h ?? 0) / 1000).toFixed(1)}k tokens`}
          icon={<Coins className="h-5 w-5" />}
          accent="emerald"
        />
        <StatCard
          title="累计总消费"
          value={formatUsd(s?.total_used_quota ?? 0)}
          sub={`累计转发 ${s?.total_requests ?? 0} 次请求`}
          icon={<BarChart3 className="h-5 w-5" />}
          accent="violet"
        />
        <StatCard
          title="上游渠道健康"
          value={`${s?.active_channels ?? 0} / ${s?.total_channels ?? 0}`}
          sub="启用中渠道 / 总渠道数"
          icon={<Activity className="h-5 w-5" />}
          accent="amber"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 lg:col-span-7">
          <h2 className="mb-4 text-sm font-semibold text-white">近 14 日全站流水趋势</h2>
          {data && data.daily_trend.length > 0 ? (
            <div className="flex h-44 items-end gap-2 pt-4">
              {data.daily_trend.map((d) => {
                const h = Math.max(8, Math.round((d.quota / maxDayQuota) * 100));
                return (
                  <div key={d.day} className="flex flex-1 flex-col items-center gap-1.5">
                    <span className="text-[10px] text-cyan-300 tabular-nums">{formatUsd(d.quota)}</span>
                    <div className="flex h-28 w-full items-end rounded-lg bg-slate-800/50 p-1">
                      <div
                        className="w-full rounded-md bg-gradient-to-t from-violet-500 to-cyan-400"
                        style={{ height: `${h}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-slate-500">{d.day.slice(5)}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex h-40 items-center justify-center text-xs text-slate-500">暂无趋势数据</div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 lg:col-span-5">
          <h2 className="mb-4 text-sm font-semibold text-white">近 14 日热门消耗模型</h2>
          <div className="space-y-3">
            {(data?.top_models || []).map((m) => (
              <div
                key={m.model_name}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-xs"
              >
                <div>
                  <div className="font-mono font-medium text-white">{m.model_name}</div>
                  <div className="text-[11px] text-slate-500">
                    {m.requests} 次 · {(m.tokens / 1000).toFixed(1)}k tokens
                  </div>
                </div>
                <span className="font-mono text-emerald-300 tabular-nums">{formatUsd(m.quota)}</span>
              </div>
            ))}
            {(!data || data.top_models.length === 0) && (
              <div className="py-10 text-center text-xs text-slate-500">暂无消耗排行</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
