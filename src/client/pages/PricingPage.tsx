import { Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { usdPerMillionFromModelRatio } from '../../shared/billing';
import type { ModelPriceItem, UserGroupItem } from '../../shared/types';
import { CopyButton, StatusBadge } from '../components/UiPrimitives';
import { apiFetch, formatContext } from '../lib/api';
import { useAuth } from '../lib/auth';

type EnrichedModel = ModelPriceItem & { available: boolean; channel_count: number };

export function PricingPage() {
  const { config } = useAuth();
  const [models, setModels] = useState<EnrichedModel[]>([]);
  const [groups, setGroups] = useState<UserGroupItem[]>([]);
  const [query, setQuery] = useState('');
  const [provider, setProvider] = useState('ALL');
  const [selectedGroup, setSelectedGroup] = useState('default');
  const [showCny, setShowCny] = useState(false);

  useEffect(() => {
    apiFetch<{ models: EnrichedModel[]; groups: UserGroupItem[] }>('/api/public/models')
      .then((res) => {
        setModels(res.models);
        setGroups(res.groups);
      })
      .catch(() => {});
  }, []);

  const providers = useMemo(() => {
    const set = new Set(models.map((m) => m.provider));
    return ['ALL', ...Array.from(set)];
  }, [models]);

  const activeGroup = groups.find((g) => g.name === selectedGroup) || { ratio: 1.0, display_name: '标准' };
  const cnyRate = config?.cny_exchange_rate || 7.2;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return models.filter((m) => {
      if (provider !== 'ALL' && m.provider !== provider) return false;
      if (!q) return true;
      return (
        m.model_name.toLowerCase().includes(q) ||
        m.provider.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.tags.toLowerCase().includes(q)
      );
    });
  }, [models, provider, query]);

  const fmtPrice = (usd: number) => {
    if (showCny) {
      const cny = usd * cnyRate;
      return `¥${cny < 0.01 ? cny.toFixed(4) : cny.toFixed(2)}`;
    }
    return `$${usd < 0.01 ? usd.toFixed(4) : usd.toFixed(2)}`;
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <h1 className="text-3xl font-bold text-white">模型目录与透明计费表</h1>
          <p className="mt-2 text-sm text-slate-400">
            统一配额标准：1 USD = 500,000 配额单位。选择下方会员分组或货币单位即可实时试算价格。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCny(!showCny)}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-cyan-500/50"
          >
            计价货币：{showCny ? `人民币 (1 USD = ¥${cnyRate})` : '美元 (USD)'}
          </button>
        </div>
      </div>

      {/* Filters & group simulator */}
      <div className="mb-6 flex flex-col gap-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {providers.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setProvider(p)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                provider === p
                  ? 'bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/40'
                  : 'bg-slate-800/70 text-slate-400 hover:text-white'
              }`}
            >
              {p === 'ALL' ? '全部厂商' : p}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索模型名称 / 标签..."
              className="w-56 rounded-xl border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <select
            value={selectedGroup}
            onChange={(e) => setSelectedGroup(e.target.value)}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
          >
            {groups.map((g) => (
              <option key={g.name} value={g.name}>
                分组模拟：{g.display_name} ({g.ratio}x)
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/50">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 bg-slate-900/90 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-5 py-3.5">模型标识</th>
                <th className="px-5 py-3.5">厂商</th>
                <th className="px-5 py-3.5">上下文</th>
                <th className="px-5 py-3.5">输入 / 1M</th>
                <th className="px-5 py-3.5">输出 / 1M</th>
                <th className="px-5 py-3.5">缓存命中倍率</th>
                <th className="px-5 py-3.5">渠道状态</th>
                <th className="px-5 py-3.5 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filtered.map((m) => {
                const inputUsd = usdPerMillionFromModelRatio(m.model_ratio) * activeGroup.ratio;
                const outputUsd = inputUsd * m.completion_ratio;
                const callUsd = m.fixed_price_usd * activeGroup.ratio;

                return (
                  <tr key={m.id} className="transition hover:bg-slate-800/35">
                    <td className="px-5 py-4">
                      <div className="font-mono font-medium text-white">{m.model_name}</div>
                      {m.description && <div className="mt-0.5 text-xs text-slate-500">{m.description}</div>}
                    </td>
                    <td className="px-5 py-4 text-slate-300">{m.provider}</td>
                    <td className="px-5 py-4 font-mono text-xs text-slate-300">
                      {formatContext(m.context_length)}
                    </td>
                    <td className="px-5 py-4 font-mono text-cyan-300 tabular-nums">
                      {m.billing_type === 'per_call' ? `${fmtPrice(callUsd)} / 次` : fmtPrice(inputUsd)}
                    </td>
                    <td className="px-5 py-4 font-mono text-indigo-300 tabular-nums">
                      {m.billing_type === 'per_call' ? '按次计费' : fmtPrice(outputUsd)}
                    </td>
                    <td className="px-5 py-4 font-mono text-xs text-slate-400">
                      {m.billing_type === 'per_call' ? '—' : `${Math.round(m.cache_read_ratio * 100)}%`}
                    </td>
                    <td className="px-5 py-4">
                      {m.available ? (
                        <StatusBadge tone="green">在线 ({m.channel_count})</StatusBadge>
                      ) : (
                        <StatusBadge tone="slate">暂未绑定</StatusBadge>
                      )}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <CopyButton text={m.model_name} label="复制 ID" />
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-sm text-slate-500">
                    未找到匹配的模型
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
