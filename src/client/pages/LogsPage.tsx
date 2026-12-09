import { useEffect, useState } from 'react';
import { formatUsd } from '../../shared/billing';
import type { LogItem } from '../../shared/types';
import { StatusBadge } from '../components/UiPrimitives';
import { apiFetch, formatUnixTime } from '../lib/api';

export function LogsPage() {
  const [logs, setLogs] = useState<LogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [typeFilter, setTypeFilter] = useState('all');
  const [modelFilter, setModelFilter] = useState('');
  const [offset, setOffset] = useState(0);
  const limit = 25;

  useEffect(() => {
    const params = new URLSearchParams({
      type: typeFilter,
      model: modelFilter,
      limit: String(limit),
      offset: String(offset),
    });
    apiFetch<{ logs: LogItem[]; total: number }>(`/api/user/logs?${params.toString()}`)
      .then((res) => {
        setLogs(res.logs);
        setTotal(res.total);
      })
      .catch(() => {});
  }, [typeFilter, modelFilter, offset]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-950">调用与消费明细</h1>
          <p className="mt-1 text-xs text-neutral-500">共 {total} 条记录</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={typeFilter}
            onChange={(e) => {
              setOffset(0);
              setTypeFilter(e.target.value);
            }}
            className="rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-800"
          >
            <option value="all">全部类型</option>
            <option value="2">API 消费</option>
            <option value="1">额度充值</option>
            <option value="3">管理调整</option>
            <option value="5">调用异常</option>
          </select>
          <input
            type="text"
            value={modelFilter}
            onChange={(e) => {
              setOffset(0);
              setModelFilter(e.target.value);
            }}
            placeholder="按模型名筛选..."
            className="rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-900"
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-neutral-500">
              <tr>
                <th className="px-4 py-3">时间</th>
                <th className="px-4 py-3">类型</th>
                <th className="px-4 py-3">令牌</th>
                <th className="px-4 py-3">模型 / 说明</th>
                <th className="px-4 py-3">输入 / 缓存 / 输出</th>
                <th className="px-4 py-3">延迟 / TTFT</th>
                <th className="px-4 py-3 text-right">费用变动</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200/70">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-neutral-50/80">
                  <td className="px-4 py-3 text-neutral-500">{formatUnixTime(log.created_at)}</td>
                  <td className="px-4 py-3">
                    {log.type === 1 ? (
                      <StatusBadge tone="green">充值</StatusBadge>
                    ) : log.type === 2 ? (
                      <StatusBadge tone="cyan">消费</StatusBadge>
                    ) : log.type === 5 ? (
                      <StatusBadge tone="red">异常</StatusBadge>
                    ) : (
                      <StatusBadge tone="slate">管理</StatusBadge>
                    )}
                  </td>
                  <td className="px-4 py-3 text-neutral-700">{log.token_name || '—'}</td>
                  <td className="px-4 py-3">
                    <div className="font-mono text-neutral-950">{log.model_name || '—'}</div>
                    <div className="max-w-xs truncate text-[11px] text-neutral-500">{log.content}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-neutral-700 tabular-nums">
                    {log.type === 2
                      ? `${log.prompt_tokens} (${log.cached_tokens} cached) / ${log.completion_tokens}`
                      : '—'}
                  </td>
                  <td className="px-4 py-3 font-mono text-neutral-500 tabular-nums">
                    {log.latency_ms > 0 ? `${log.latency_ms}ms (${log.ttft_ms}ms)` : '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    <span className={log.type === 1 ? 'text-emerald-700' : 'text-neutral-950'}>
                      {log.type === 1 ? '+' : log.type === 2 ? '-' : ''}
                      {formatUsd(Math.abs(log.quota))}
                    </span>
                  </td>
                </tr>
              ))}
              {logs.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-neutral-400">
                    暂无匹配日志
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {total > limit && (
        <div className="flex items-center justify-end gap-2 text-xs">
          <button
            type="button"
            disabled={offset === 0}
            onClick={() => setOffset(Math.max(0, offset - limit))}
            className="rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-neutral-700 disabled:opacity-40"
          >
            上一页
          </button>
          <span className="text-neutral-500">
            {offset + 1} - {Math.min(total, offset + limit)} / {total}
          </span>
          <button
            type="button"
            disabled={offset + limit >= total}
            onClick={() => setOffset(offset + limit)}
            className="rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-neutral-700 disabled:opacity-40"
          >
            下一页
          </button>
        </div>
      )}
    </div>
  );
}
