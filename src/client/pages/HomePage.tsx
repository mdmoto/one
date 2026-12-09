import { ArrowRight, CheckCircle2, Cpu, Globe2, Layers, Shield, Sparkles, Terminal, Zap } from 'lucide-react';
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
    <div className="relative overflow-hidden">
      {/* Ambient background glow */}
      <div className="pointer-events-none absolute inset-x-0 -top-40 -z-10 h-[520px] bg-[radial-gradient(ellipse_at_top,_rgba(34,211,238,0.16),_rgba(59,130,246,0.08)_45%,_transparent_75%)]" />

      <section className="mx-auto max-w-7xl px-4 pb-16 pt-14 sm:px-6 lg:pt-20">
        {config?.needs_setup && (
          <div className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-5 py-4">
            <div className="flex items-center gap-3 text-sm text-amber-200">
              <Sparkles className="h-5 w-5 shrink-0 text-amber-400" />
              <span>检测到平台尚未初始化超级管理员账号，请先完成 Root 管理员创建即可开始配置上游渠道与卡密。</span>
            </div>
            <Link
              to="/setup"
              className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-300"
            >
              立即初始化 Root 管理员
            </Link>
          </div>
        )}

        <div className="grid items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3.5 py-1 text-xs font-medium text-cyan-300">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              Cloudflare 全球边缘网络驱动 · 商业级 AI API 中转平台
            </div>

            <h1 className="mt-6 text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-[3.35rem] lg:leading-[1.12]">
              一个 Key 统一调用
              <span className="block bg-gradient-to-r from-cyan-300 via-sky-400 to-indigo-400 bg-clip-text text-transparent">
                全球顶尖大模型 API
              </span>
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
              {config?.site_name || 'One Lazzor'} 提供高可用多协议 AI 网关，原生兼容{' '}
              <span className="font-semibold text-white">OpenAI / Anthropic Claude / Gemini / DeepSeek</span>，
              开箱即用适配 <span className="text-cyan-300">Claude Code</span>、
              <span className="text-cyan-300">Codex CLI</span> 与 <span className="text-cyan-300">Cursor</span>。
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                to={user ? '/console' : '/register'}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 px-6 py-3 text-sm font-semibold text-slate-950 shadow-xl shadow-cyan-500/20 transition hover:opacity-95"
              >
                {user ? '进入控制台' : `立即注册领 ${formatUsd(config?.new_user_quota || 100000)} 体验金`}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/pricing"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/80 px-5 py-3 text-sm font-medium text-slate-200 transition hover:border-slate-500 hover:text-white"
              >
                查看全模型费率
              </Link>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5">
              <span className="text-xs font-medium text-slate-400">统一接入点 (Base URL)</span>
              <code className="rounded-lg bg-black/50 px-2.5 py-1 text-xs text-cyan-300">{domain}/v1</code>
              <CopyButton text={`${domain}/v1`} label="复制 /v1" />
              <CopyButton text={domain} label="复制根域名 (Claude Code)" />
            </div>
          </div>

          <div className="lg:col-span-6">
            <CodeSnippetTabs domain={domain} />
          </div>
        </div>
      </section>

      {/* Core architecture pillars */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: <Globe2 className="h-5 w-5 text-cyan-400" />,
              title: '全球边缘低延迟',
              desc: '依托 Cloudflare 全球 300+ 边缘节点就近响应并自带防 DDoS 保护，SSE 流式首字更快。',
            },
            {
              icon: <Layers className="h-5 w-5 text-indigo-400" />,
              title: '全协议双向互转',
              desc: '支持 Chat Completions、Responses、Anthropic Messages 与 Gemini 原生协议及交叉转换。',
            },
            {
              icon: <Zap className="h-5 w-5 text-amber-400" />,
              title: '多渠道号池容灾',
              desc: '支持单渠道多 Key 轮询、权重优先级路由、模型重定向与异常 Key 自动熔断切换。',
            },
            {
              icon: <Shield className="h-5 w-5 text-emerald-400" />,
              title: '精细化商业计费',
              desc: '原子级额度预扣与流式结算、Prompt Cache 缓存折扣、卡密兑换与多级 VIP 分组倍率。',
            },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded-2xl border border-slate-800/80 bg-slate-900/50 p-6 transition hover:border-slate-700"
            >
              <div className="mb-4 inline-flex rounded-xl border border-slate-700/80 bg-slate-800/70 p-2.5">
                {item.icon}
              </div>
              <h3 className="text-base font-semibold text-white">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Featured live models */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-white">主力商业模型费率一览</h2>
            <p className="mt-1 text-sm text-slate-400">
              按百万 Tokens 透明计费（$1.00 = 500,000 配额单位），支持 Prompt Caching 最高 90% 折扣
            </p>
          </div>
          <Link to="/pricing" className="text-sm font-medium text-cyan-400 hover:text-cyan-300">
            查看全部 {models.length} 个模型 →
          </Link>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/50">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 bg-slate-900/90 text-xs uppercase text-slate-400">
                <tr>
                  <th className="px-5 py-3.5">模型 ID</th>
                  <th className="px-5 py-3.5">提供商</th>
                  <th className="px-5 py-3.5">上下文</th>
                  <th className="px-5 py-3.5">输入价 / 1M</th>
                  <th className="px-5 py-3.5">输出价 / 1M</th>
                  <th className="px-5 py-3.5">通道状态</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {featuredModels.map((m) => {
                  const inputUsd = usdPerMillionFromModelRatio(m.model_ratio);
                  const outputUsd = Number((inputUsd * m.completion_ratio).toFixed(4));
                  return (
                    <tr key={m.id} className="transition hover:bg-slate-800/35">
                      <td className="px-5 py-3.5">
                        <div className="font-mono font-medium text-white">{m.model_name}</div>
                        <div className="text-xs text-slate-500">{m.description}</div>
                      </td>
                      <td className="px-5 py-3.5 text-slate-300">{m.provider}</td>
                      <td className="px-5 py-3.5 font-mono text-xs text-slate-300">
                        {formatContext(m.context_length)}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-cyan-300 tabular-nums">
                        {m.billing_type === 'per_call' ? `$${m.fixed_price_usd}/次` : `$${inputUsd}`}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-indigo-300 tabular-nums">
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

      {/* Commercial group tiers */}
      {groups.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
          <div className="mb-8 text-center">
            <h2 className="text-2xl font-bold text-white">会员分组与批量折扣体系</h2>
            <p className="mt-2 text-sm text-slate-400">
              针对个人开发者、重度 AI 编程用户与企业团队提供梯度费率与专属高并发渠道
            </p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {groups.map((g) => (
              <div
                key={g.name}
                className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/60 p-6"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-base font-semibold text-white">{g.display_name}</span>
                    <StatusBadge tone={g.ratio < 0.8 ? 'cyan' : 'slate'}>
                      {g.ratio === 1 ? '1.0x 原价' : `${Math.round(g.ratio * 100)} 折`}
                    </StatusBadge>
                  </div>
                  <p className="mt-3 text-sm text-slate-400">{g.description}</p>
                </div>
                <div className="mt-5 flex items-center gap-2 text-xs text-slate-300">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  <span>分组标识: <code>{g.name}</code></span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Footer */}
      <footer className="mt-12 border-t border-slate-800/80 bg-[#050810] py-10">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-xs text-slate-500 sm:flex-row sm:px-6">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-cyan-400" />
            <span>
              {config?.site_name || 'One Lazzor'} · Powered by Cloudflare Workers + D1 · {domain}
            </span>
          </div>
          <div className="flex items-center gap-5">
            <Link to="/docs" className="hover:text-slate-300">
              接入文档
            </Link>
            <Link to="/pricing" className="hover:text-slate-300">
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
