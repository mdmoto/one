import { ArrowRight, CheckCircle2, Globe2, Layers, Shield, Terminal, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatUsd, usdPerMillionFromModelRatio } from '../../shared/billing';
import type { ModelPriceItem, UserGroupItem } from '../../shared/types';
import { CodeSnippetTabs } from '../components/CodeSnippetTabs';
import { CopyButton, StatusBadge } from '../components/UiPrimitives';
import { apiFetch, formatContext } from '../lib/api';
import { useAuth } from '../lib/auth';

type EnrichedModel = ModelPriceItem & { available: boolean; channel_count: number };

export function HomePage() {
  const { config, user } = useAuth();
  const [models, setModels] = useState<EnrichedModel[]>([]);
  const [groups, setGroups] = useState<UserGroupItem[]>([]);

  useEffect(() => {
    apiFetch<{ models: EnrichedModel[]; groups: UserGroupItem[] }>('/api/public/models')
      .then((res) => {
        setModels(res.models);
        setGroups(res.groups);
      })
      .catch(() => {});
  }, []);

  const domain = config?.primary_domain || 'https://one.lazzor.com';
  const featuredModels = models.slice(0, 8);

  return (
    <div className="bg-[#fafafa]">
      <section className="border-b border-neutral-200/80 bg-white">
        <div className="mx-auto max-w-7xl px-4 pb-16 pt-14 sm:px-6 lg:pt-20">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <div className="mb-4 inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-neutral-500">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Lazzor AI Infrastructure · Unified Gateway
              </div>

              <h1 className="text-4xl font-light tracking-tight text-neutral-950 sm:text-5xl lg:text-[3.25rem] lg:leading-[1.1]">
                一个 Key 统一接入
                <span className="mt-1 block font-semibold">全球顶尖大模型 API</span>
              </h1>

              <p className="mt-5 max-w-xl text-base font-light leading-relaxed text-neutral-600 sm:text-lg">
                {config?.site_name || 'One Lazzor'} 基于 Cloudflare 全球边缘网络构建，兼容 OpenAI、Anthropic Claude、Google Gemini 与 DeepSeek，原生适配 Claude Code、Codex CLI 与 Cursor。
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  to={user ? '/console' : '/register'}
                  className="inline-flex items-center gap-2 rounded-full bg-neutral-950 px-6 py-3 text-sm font-medium text-white transition hover:bg-neutral-800"
                >
                  {user ? '进入控制台' : `立即注册领 ${formatUsd(config?.new_user_quota || 100000)} 体验金`}
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/pricing"
                  className="inline-flex items-center gap-2 rounded-full border border-neutral-300 bg-white px-5 py-3 text-sm font-medium text-neutral-800 transition hover:border-neutral-400 hover:bg-neutral-50"
                >
                  查看模型费率
                </Link>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-2.5 rounded-2xl border border-neutral-200 bg-neutral-50 p-3.5">
                <span className="text-xs font-medium text-neutral-500">Base URL</span>
                <code className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs text-neutral-900">
                  {domain}/v1
                </code>
                <CopyButton text={`${domain}/v1`} label="复制 /v1" />
                <CopyButton text={domain} label="复制根域名" />
              </div>
            </div>

            <div className="lg:col-span-6">
              <CodeSnippetTabs domain={domain} />
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: <Globe2 className="h-5 w-5 text-neutral-700" />,
              title: '全球边缘低延迟',
              desc: '依托 Cloudflare 全球边缘节点就近响应并自带抗 DDoS 保护，流式首字更快。',
            },
            {
              icon: <Layers className="h-5 w-5 text-neutral-700" />,
              title: '全协议双向互转',
              desc: '支持 Chat Completions、Responses、Anthropic Messages 与 Gemini 原生协议互转。',
            },
            {
              icon: <Zap className="h-5 w-5 text-neutral-700" />,
              title: '多渠道号池容灾',
              desc: '支持单渠道多 Key 轮询、权重优先级路由、模型重定向与异常 Key 自动熔断。',
            },
            {
              icon: <Shield className="h-5 w-5 text-neutral-700" />,
              title: '精细化商业计费',
              desc: '原子级额度预扣与流式结算、Prompt Cache 缓存折扣、卡密兑换与分组倍率。',
            },
          ].map((item) => (
            <div key={item.title} className="rounded-2xl border border-neutral-200/90 bg-white p-6">
              <div className="mb-4 inline-flex rounded-xl border border-neutral-200 bg-neutral-50 p-2.5">
                {item.icon}
              </div>
              <h3 className="text-base font-semibold text-neutral-950">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-neutral-500">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-14 sm:px-6">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-neutral-950">主力商业模型费率</h2>
            <p className="mt-1 text-sm text-neutral-500">
              按百万 Tokens 透明计费（$1.00 = 500,000 配额单位），支持 Prompt Caching 折扣
            </p>
          </div>
          <Link to="/pricing" className="text-sm font-medium text-neutral-900 underline underline-offset-4 hover:text-neutral-600">
            查看全部 {models.length} 个模型 →
          </Link>
        </div>

        <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                <tr>
                  <th className="px-5 py-3.5">模型 ID</th>
                  <th className="px-5 py-3.5">厂商</th>
                  <th className="px-5 py-3.5">上下文</th>
                  <th className="px-5 py-3.5">输入价 / 1M</th>
                  <th className="px-5 py-3.5">输出价 / 1M</th>
                  <th className="px-5 py-3.5">通道状态</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200/70">
                {featuredModels.map((m) => {
                  const inputUsd = usdPerMillionFromModelRatio(m.model_ratio);
                  const outputUsd = Number((inputUsd * m.completion_ratio).toFixed(4));
                  return (
                    <tr key={m.id} className="transition hover:bg-neutral-50/80">
                      <td className="px-5 py-3.5">
                        <div className="font-mono font-medium text-neutral-950">{m.model_name}</div>
                        <div className="text-xs text-neutral-500">{m.description}</div>
                      </td>
                      <td className="px-5 py-3.5 text-neutral-700">{m.provider}</td>
                      <td className="px-5 py-3.5 font-mono text-xs text-neutral-600">
                        {formatContext(m.context_length)}
                      </td>
                      <td className="px-5 py-3.5 font-mono font-medium text-neutral-900 tabular-nums">
                        {m.billing_type === 'per_call' ? `$${m.fixed_price_usd}/次` : `$${inputUsd}`}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-neutral-600 tabular-nums">
                        {m.billing_type === 'per_call' ? '按次计费' : `$${outputUsd}`}
                      </td>
                      <td className="px-5 py-3.5">
                        {m.available ? (
                          <StatusBadge tone="green">在线 ({m.channel_count})</StatusBadge>
                        ) : (
                          <StatusBadge tone="slate">待配置渠道</StatusBadge>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {groups.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
          <div className="mb-8">
            <h2 className="text-2xl font-semibold tracking-tight text-neutral-950">会员分组与折扣体系</h2>
            <p className="mt-1 text-sm text-neutral-500">
              针对个人开发者、重度 AI 编程用户与企业团队提供梯度费率
            </p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {groups.map((g) => (
              <div
                key={g.name}
                className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-white p-6"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-base font-semibold text-neutral-950">{g.display_name}</span>
                    <StatusBadge tone={g.ratio < 0.8 ? 'cyan' : 'slate'}>
                      {g.ratio === 1 ? '1.0x 原价' : `${Math.round(g.ratio * 100)} 折`}
                    </StatusBadge>
                  </div>
                  <p className="mt-3 text-sm text-neutral-500">{g.description}</p>
                </div>
                <div className="mt-5 flex items-center gap-2 text-xs text-neutral-600">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span>
                    分组标识: <code>{g.name}</code>
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <footer className="border-t border-neutral-200 bg-white py-10">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-xs text-neutral-500 sm:flex-row sm:px-6">
          <div>
            {config?.site_name || 'One Lazzor'} · Powered by Cloudflare Workers + D1 · {domain}
          </div>
          <div className="flex items-center gap-5">
            <Link to="/docs" className="hover:text-neutral-900">
              接入文档
            </Link>
            <Link to="/pricing" className="hover:text-neutral-900">
              模型费率
            </Link>
            <span className="inline-flex items-center gap-1">
              <Terminal className="h-3.5 w-3.5" />
              商务支持: {config?.support_contact || 'cmai@lazzor.com'}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
