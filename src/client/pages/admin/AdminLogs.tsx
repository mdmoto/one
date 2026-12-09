import { useEffect, useState } from 'react';
import { formatUsd } from '../../../shared/billing';
import type { LogItem } from '../../../shared/types';
import { StatusBadge } from '../../components/UiPrimitives';
import { apiFetch, formatUnixTime } from '../../lib/api';

export function AdminLogs() {
  const [logs, setLogs] = useState<LogItem[]>([]);
  const [typeFilter, setTypeFilter] = useState('all');

  useEffect(() => {
    apiFetch<{ logs: LogItem[] }>(`/api/admin/logs?type=${encodeURIComponent(typeFilter)}`)
      .then((res) => setLogs(res.logs))
      .catch(() => {});
  }, [typeFilter]);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-950">全站审计与消费日志</h1>
          <p className="mt-1 text-xs text-neutral-500">查看全站用户请求、渠道转发、充值核销及上游异常日志</p>
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-800"
        >
          <option value="all">全部类型</option>
          <option value="2">API 消费</option>
          <option value="1">充值 / 返佣</option>
          <option value="3">管理调额</option>
          <option value="5">错误异常</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-neutral-500">
              <tr>
                <th className="px-4 py-3">时间</th>
                <th className="px-4 py-3">用户</th>
                <th className="px-4 py-3">类型</th>
                <th className="px-4 py-3">渠道 / 模型</th>
                <th className="px-4 py-3">Tokens</th>
                <th className="px-4 py-3">IP / 耗时</th>
                <th className="px-4 py-3 text-right">金额</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200/70">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-neutral-50/80">
                  <td className="px-4 py-3 text-neutral-500">{formatUnixTime(log.created_at)}</td>
                  <td className="px-4 py-3 font-medium text-neutral-950">{log.username}</td>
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
                  <td className="px-4 py-3">
                    <div className="font-mono text-neutral-950">
                      {log.channel_name ? `[${log.channel_name}] ` : ''}
                      {log.model_name || '—'}
                    </div>
                    <div className="max-w-xs truncate text-[11px] text-neutral-500">{log.content}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-neutral-700 tabular-nums">
                    {log.type === 2 ? `${log.prompt_tokens} + ${log.completion_tokens}` : '—'}
                  </td>
                  <td className="px-4 py-3 font-mono text-neutral-500">
                    {log.client_ip || '—'} {log.latency_ms > 0 ? `· ${log.latency_ms}ms` : ''}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-neutral-950 tabular-nums">
                    {formatUsd(Math.abs(log.quota))}
                  </td>
                </tr>
              ))}
              {logs.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-neutral-400">
                    暂无日志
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
