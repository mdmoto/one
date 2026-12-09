import { useState } from 'react';
import { CopyButton } from './UiPrimitives';

interface SnippetTab {
  id: string;
  label: string;
  note: string;
  code: string;
}

export function CodeSnippetTabs({
  domain = 'https://one.lazzor.com',
  apiKey = 'sk-lz-your-api-key',
}: {
  domain?: string;
  apiKey?: string;
}) {
  const base = domain.replace(/\/+$/, '');
  const tabs: SnippetTab[] = [
    {
      id: 'claude-code',
      label: 'Claude Code',
      note: '注意：ANTHROPIC_BASE_URL 不要包含 /v1 后缀，平台原生兼容 /v1/messages 与 count_tokens',
      code: `export ANTHROPIC_BASE_URL="${base}"
export ANTHROPIC_AUTH_TOKEN="${apiKey}"
claude`,
    },
    {
      id: 'codex',
      label: 'Codex CLI',
      note: '全面支持 /v1/responses 与 /v1/chat/completions 双协议',
      code: `export OPENAI_BASE_URL="${base}/v1"
export OPENAI_API_KEY="${apiKey}"
codex`,
    },
    {
      id: 'cursor',
      label: 'Cursor / Cherry Studio',
      note: '在任意支持 OpenAI 协议的客户端填入 Base URL 与 API Key 即可',
      code: `Base URL: ${base}/v1
API Key:  ${apiKey}
Model:    claude-sonnet-4-6 / gpt-5 / deepseek-chat / gemini-2.5-pro`,
    },
    {
      id: 'python',
      label: 'Python OpenAI SDK',
      note: '零代码改造，只需替换 base_url 与 api_key',
      code: `from openai import OpenAI

client = OpenAI(
    base_url="${base}/v1",
    api_key="${apiKey}",
)

resp = client.chat.completions.create(
    model="gpt-5",
    messages=[{"role": "user", "content": "Hello from One Lazzor!"}],
)
print(resp.choices[0].message.content)`,
    },
    {
      id: 'curl',
      label: 'cURL',
      note: '直接通过 HTTP POST 测试流式或非流式响应',
      code: `curl ${base}/v1/chat/completions \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer ${apiKey}" \\
  -d '{
    "model": "claude-sonnet-4-6",
    "messages": [{"role": "user", "content": "你好，请介绍一下你自己"}],
    "stream": true
  }'`,
    },
  ];

  const [activeId, setActiveId] = useState(tabs[0].id);
  const current = tabs.find((t) => t.id === activeId) || tabs[0];

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0a0f1c] shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/60 px-4 py-2.5">
        <div className="flex flex-wrap gap-1.5">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveId(tab.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                tab.id === activeId
                  ? 'bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/40'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <CopyButton text={current.code} />
      </div>
      <div className="p-4">
        <p className="mb-3 text-xs text-slate-400">{current.note}</p>
        <pre className="overflow-x-auto rounded-xl bg-black/50 p-4 text-xs leading-relaxed text-cyan-100">
          <code>{current.code}</code>
        </pre>
      </div>
    </div>
  );
}
