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
          <h1 className="text-3xl font-semibold tracking-tight text-neutral-950">模型目录与计费表</h1>
          <p className="mt-2 text-sm text-neutral-500">
            统一配额标准：1 USD = 500,000 配额单位。选择会员分组或货币即可实时试算价格。
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCny(!showCny)}
          className="rounded-full border border-neutral-300 bg-white px-4 py-2 text-xs font-medium text-neutral-800 hover:border-neutral-400"
        >
          计价货币：{showCny ? `人民币 (1 USD = ¥${cnyRate})` : '美元 (USD)'}
        </button>
      </div>

      <div className="mb-6 flex flex-col gap-4 rounded-2xl border border-neutral-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {providers.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setProvider(p)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                provider === p
                  ? 'bg-neutral-950 text-white'
                  : 'bg-neutral-100 text-neutral-600 hover:text-neutral-950'
              }`}
            >
              {p === 'ALL' ? '全部厂商' : p}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-neutral-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索模型名称 / 标签..."
              className="w-56 rounded-xl border border-neutral-200 bg-neutral-50 py-2 pl-9 pr-3 text-xs text-neutral-900 placeholder-neutral-400 focus:border-neutral-400 focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={selectedGroup}
            onChange={(e) => setSelectedGroup(e.target.value)}
            className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-800 focus:border-neutral-400 focus:outline-none"
          >
            {groups.map((g) => (
              <option key={g.name} value={g.name}>
                分组模拟：{g.display_name} ({g.ratio}x)
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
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
            <tbody className="divide-y divide-neutral-200/70">
              {filtered.map((m) => {
                const inputUsd = usdPerMillionFromModelRatio(m.model_ratio) * activeGroup.ratio;
                const outputUsd = inputUsd * m.completion_ratio;
                const callUsd = m.fixed_price_usd * activeGroup.ratio;

                return (
                  <tr key={m.id} className="transition hover:bg-neutral-50/80">
                    <td className="px-5 py-4">
                      <div className="font-mono font-medium text-neutral-950">{m.model_name}</div>
                      {m.description && <div className="mt-0.5 text-xs text-neutral-500">{m.description}</div>}
                    </td>
                    <td className="px-5 py-4 text-neutral-700">{m.provider}</td>
                    <td className="px-5 py-4 font-mono text-xs text-neutral-600">
                      {formatContext(m.context_length)}
                    </td>
                    <td className="px-5 py-4 font-mono font-medium text-neutral-900 tabular-nums">
                      {m.billing_type === 'per_call' ? `${fmtPrice(callUsd)} / 次` : fmtPrice(inputUsd)}
                    </td>
                    <td className="px-5 py-4 font-mono text-neutral-600 tabular-nums">
                      {m.billing_type === 'per_call' ? '按次计费' : fmtPrice(outputUsd)}
                    </td>
                    <td className="px-5 py-4 font-mono text-xs text-neutral-500">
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
                  <td colSpan={8} className="px-5 py-12 text-center text-sm text-neutral-400">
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
