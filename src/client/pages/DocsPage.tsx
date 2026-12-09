import { BookOpen, Terminal } from 'lucide-react';
import { CodeSnippetTabs } from '../components/CodeSnippetTabs';
import { useAuth } from '../lib/auth';

export function DocsPage() {
  const { config } = useAuth();
  const domain = config?.primary_domain || 'https://one.lazzor.com';

  const endpoints = [
    { method: 'POST', path: '/v1/chat/completions', desc: 'OpenAI Chat Completions 协议（自动路由/转换至所有上游模型）' },
    { method: 'POST', path: '/v1/responses', desc: 'OpenAI Responses API（Codex CLI、GPT-5 原生支持及 Chat 降级）' },
    { method: 'POST', path: '/v1/messages', desc: 'Anthropic Messages API（Claude Code 原生直通与交叉转换）' },
    { method: 'POST', path: '/v1/messages/count_tokens', desc: 'Claude Code 上下文 Token 预估接口' },
    { method: 'POST', path: '/v1beta/models/{model}:generateContent', desc: 'Google Gemini 原生非流式与 :streamGenerateContent 流式接口' },
    { method: 'POST', path: '/v1/embeddings', desc: '文本向量检索 Embedding 接口' },
    { method: 'POST', path: '/v1/images/generations', desc: '文生图接口（支持按次定价）' },
    { method: 'POST', path: '/v1/audio/speech', desc: 'TTS 语音合成二进制音频流' },
    { method: 'GET', path: '/v1/models', desc: '实时返回当前令牌可用模型列表' },
  ];

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="mb-8">
        <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs text-cyan-300">
          <BookOpen className="h-3.5 w-3.5" />
          开发者接入文档
        </div>
        <h1 className="mt-4 text-3xl font-bold text-white">快速接入 {config?.site_name || 'One Lazzor'}</h1>
        <p className="mt-2 text-sm text-slate-400">
          只需替换客户端的 Base URL 与 API Key，即可在 30 秒内完成迁移，无需改动业务代码。
        </p>
      </div>

      <section className="mb-10">
        <h2 className="mb-4 text-lg font-semibold text-white">1. 主流 AI 编程工具与 SDK 示例</h2>
        <CodeSnippetTabs domain={domain} />
      </section>

      <section className="mb-10 rounded-2xl border border-slate-800 bg-slate-900/50 p-6">
        <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-white">
          <Terminal className="h-5 w-5 text-cyan-400" />
          2. 鉴权请求头规范
        </h2>
        <div className="space-y-2 text-sm text-slate-300">
          <p>网关同时兼容以下四种标准鉴权传递方式：</p>
          <ul className="list-inside list-disc space-y-1.5 font-mono text-xs text-cyan-200">
            <li>Authorization: Bearer sk-lz-xxxxxxxx</li>
            <li>x-api-key: sk-lz-xxxxxxxx （Anthropic / Claude Code 标准）</li>
            <li>x-goog-api-key: sk-lz-xxxxxxxx （Google Gemini SDK 标准）</li>
            <li>?key=sk-lz-xxxxxxxx （Gemini HTTP Query 参数）</li>
          </ul>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/50">
        <div className="border-b border-slate-800 px-6 py-4">
          <h2 className="text-lg font-semibold text-white">3. 支持的网关端点列表</h2>
        </div>
        <div className="divide-y divide-slate-800/80">
          {endpoints.map((ep) => (
            <div key={ep.path} className="flex flex-col gap-1 px-6 py-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <span className="rounded bg-cyan-500/15 px-2 py-0.5 font-mono text-xs font-semibold text-cyan-300">
                  {ep.method}
                </span>
                <code className="text-sm text-white">{ep.path}</code>
              </div>
              <span className="text-xs text-slate-400">{ep.desc}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
