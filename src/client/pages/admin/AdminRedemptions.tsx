import { Ban, Download, Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { formatUsd } from '../../../shared/billing';
import type { RedemptionItem } from '../../../shared/types';
import { CopyButton, StatusBadge } from '../../components/UiPrimitives';
import { apiFetch, formatUnixTime } from '../../lib/api';

export function AdminRedemptions() {
  const [items, setItems] = useState<RedemptionItem[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [name, setName] = useState('$10 标准充值卡');
  const [usdAmount, setUsdAmount] = useState('10');
  const [count, setCount] = useState('10');
  const [expiresDays, setExpiresDays] = useState('-1');
  const [generatedCodes, setGeneratedCodes] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const loadItems = async () => {
    const res = await apiFetch<{ redemptions: RedemptionItem[] }>(
      `/api/admin/redemptions?status=${encodeURIComponent(statusFilter)}`,
    );
    setItems(res.redemptions);
  };

  useEffect(() => {
    void loadItems();
  }, [statusFilter]);

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiFetch<{ codes: string[] }>('/api/admin/redemptions', {
        method: 'POST',
        body: JSON.stringify({
          name,
          usd_amount: Number(usdAmount),
          count: Number(count),
          expires_in_days: Number(expiresDays),
        }),
      });
      setGeneratedCodes(res.codes);
      await loadItems();
    } finally {
      setSubmitting(false);
    }
  };

  const handleVoid = async (item: RedemptionItem) => {
    if (!window.confirm(`确定作废卡密 ${item.code} 吗？`)) return;
    await apiFetch(`/api/admin/redemptions/${item.id}`, { method: 'DELETE' });
    await loadItems();
  };

  const exportCsv = (rows: Array<{ code: string; name: string; usd: string }>) => {
    const csv = ['code,name,usd', ...rows.map((r) => `${r.code},"${r.name.replace(/"/g, '""')}",${r.usd}`)].join(
      '\n',
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `one-lazzor-redemptions-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">商业兑换码批发生卡中心</h1>
        <p className="mt-1 text-xs text-slate-400">
          支持单次批量生成最多 200 张卡密、一键导出 CSV 对接自动发卡平台或微信/Telegram 人工发货。
        </p>
      </div>

      <form
        onSubmit={handleGenerate}
        className="grid gap-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-5 sm:grid-cols-2 lg:grid-cols-5"
      >
        <div>
          <label className="mb-1 block text-xs text-slate-400">批次 / 卡密标签</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs text-slate-400">单张面额 (USD)</label>
          <input
            type="number"
            step="0.1"
            min="0.1"
            required
            value={usdAmount}
            onChange={(e) => setUsdAmount(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs text-slate-400">生成数量 (1-200)</label>
          <input
            type="number"
            min="1"
            max="200"
            required
            value={count}
            onChange={(e) => setCount(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs text-slate-400">有效天数 (-1 永久)</label>
          <input
            type="number"
            value={expiresDays}
            onChange={(e) => setExpiresDays(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          />
        </div>
        <div className="flex items-end">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 py-2 text-xs font-semibold text-slate-950"
          >
            <Plus className="h-4 w-4" />
            {submitting ? '生成中...' : '批量生卡'}
          </button>
        </div>
      </form>

      {generatedCodes.length > 0 && (
        <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-emerald-200">
              本批次新生成 {generatedCodes.length} 张卡密（面额 ${usdAmount}）
            </h2>
            <div className="flex gap-2">
              <CopyButton text={generatedCodes.join('\n')} label="复制全部卡密" />
              <button
                type="button"
                onClick={() =>
                  exportCsv(generatedCodes.map((c) => ({ code: c, name, usd: usdAmount })))
                }
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-950/60 px-2.5 py-1 text-xs text-emerald-200"
              >
                <Download className="h-3.5 w-3.5" />
                导出 CSV
              </button>
            </div>
          </div>
          <pre className="max-h-40 overflow-y-auto rounded-xl bg-black/50 p-3 font-mono text-xs text-emerald-100">
            {generatedCodes.join('\n')}
          </pre>
        </div>
      )}

      <div className="flex items-center justify-between">
        <div className="flex gap-2 text-xs">
          {[
            { v: 'all', l: '全部' },
            { v: '1', l: '未使用' },
            { v: '2', l: '已兑换' },
            { v: '3', l: '已作废' },
          ].map((tab) => (
            <button
              key={tab.v}
              type="button"
              onClick={() => setStatusFilter(tab.v)}
              className={`rounded-lg px-3 py-1.5 font-medium ${
                statusFilter === tab.v ? 'bg-cyan-500/20 text-cyan-300' : 'bg-slate-900 text-slate-400'
              }`}
            >
              {tab.l}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() =>
            exportCsv(
              items
                .filter((i) => i.status === 1)
                .map((i) => ({ code: i.code, name: i.name, usd: (i.quota / 500000).toFixed(2) })),
            )
          }
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-200"
        >
          <Download className="h-3.5 w-3.5" />
          导出当前未用卡密 CSV
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/50">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-900/90 text-slate-400">
              <tr>
                <th className="px-4 py-3">卡密编号</th>
                <th className="px-4 py-3">批次标签</th>
                <th className="px-4 py-3">面额</th>
                <th className="px-4 py-3">状态</th>
                <th className="px-4 py-3">创建时间</th>
                <th className="px-4 py-3">核销时间 / 用户ID</th>
                <th className="px-4 py-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {items.map((item) => (
                <tr key={item.id} className="hover:bg-slate-800/30">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <code className="text-cyan-200">{item.code}</code>
                      {item.status === 1 && <CopyButton text={item.code} label="复制" />}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-200">{item.name}</td>
                  <td className="px-4 py-3 font-mono text-emerald-300">{formatUsd(item.quota)}</td>
                  <td className="px-4 py-3">
                    {item.status === 1 ? (
                      <StatusBadge tone="green">未使用</StatusBadge>
                    ) : item.status === 2 ? (
                      <StatusBadge tone="cyan">已兑换</StatusBadge>
                    ) : (
                      <StatusBadge tone="slate">已作废</StatusBadge>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-400">{formatUnixTime(item.created_at)}</td>
                  <td className="px-4 py-3 text-slate-400">
                    {item.used_at ? `${formatUnixTime(item.used_at)} (UID ${item.used_by})` : '—'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {item.status === 1 && (
                      <button
                        type="button"
                        onClick={() => handleVoid(item)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-slate-300 hover:border-rose-500/50 hover:text-rose-300"
                      >
                        <Ban className="h-3 w-3" />
                        作废
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {items.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    暂无卡密记录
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
