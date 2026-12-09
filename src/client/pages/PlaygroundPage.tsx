import { Send, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { ApiTokenItem, ModelPriceItem } from '../../shared/types';
import { apiFetch } from '../lib/api';

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
}

export function PlaygroundPage() {
  const [tokens, setTokens] = useState<ApiTokenItem[]>([]);
  const [models, setModels] = useState<ModelPriceItem[]>([]);
  const [selectedKey, setSelectedKey] = useState('');
  const [selectedModel, setSelectedModel] = useState('claude-sonnet-4-6');
  const [systemPrompt, setSystemPrompt] = useState('You are a helpful AI assistant.');
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [streaming, setStreaming] = useState(true);
  const [loading, setLoading] = useState(false);
  const [metaInfo, setMetaInfo] = useState('');

  useEffect(() => {
    Promise.all([
      apiFetch<{ tokens: ApiTokenItem[] }>('/api/user/tokens'),
      apiFetch<{ models: ModelPriceItem[] }>('/api/public/models'),
    ])
      .then(([tokRes, modRes]) => {
        const active = tokRes.tokens.filter((t) => t.status === 1);
        setTokens(active);
        if (active[0]) setSelectedKey(active[0].key);
        setModels(modRes.models);
        if (modRes.models[0]) setSelectedModel(modRes.models[0].model_name);
      })
      .catch(() => {});
  }, []);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim() || !selectedKey || loading) return;

    const userMsg: ChatMsg = { role: 'user', content: input.trim() };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);
    setMetaInfo('');
    const started = performance.now();

    try {
      const payload = {
        model: selectedModel,
        stream: streaming,
        messages: [
          ...(systemPrompt.trim() ? [{ role: 'system', content: systemPrompt.trim() }] : []),
          ...nextHistory,
        ],
      };

      const res = await fetch('/v1/chat/completions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${selectedKey}`,
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        const msg = (errJson as { error?: { message?: string } })?.error?.message || `HTTP ${res.status}`;
        setMessages([...nextHistory, { role: 'assistant', content: `错误：${msg}` }]);
        return;
      }

      if (!streaming) {
        const json = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
        const text = json.choices?.[0]?.message?.content || '';
        setMessages([...nextHistory, { role: 'assistant', content: text }]);
        const elapsed = Math.round(performance.now() - started);
        setMetaInfo(
          `耗时 ${elapsed}ms · Prompt ${json.usage?.prompt_tokens ?? 0} / Completion ${json.usage?.completion_tokens ?? 0}`,
        );
        return;
      }

      setMessages([...nextHistory, { role: 'assistant', content: '' }]);
      const reader = res.body?.getReader();
      if (!reader) return;
      const decoder = new TextDecoder();
      let buf = '';
      let acc = '';
      let ttft = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() || '';
        for (const raw of lines) {
          const line = raw.trim();
          if (!line.startsWith('data:')) continue;
          const rawData = line.slice(5).trim();
          if (!rawData || rawData === '[DONE]') continue;
          try {
            const parsed = JSON.parse(rawData) as {
              choices?: Array<{ delta?: { content?: string } }>;
              usage?: { prompt_tokens?: number; completion_tokens?: number };
            };
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) {
              if (!ttft) ttft = Math.round(performance.now() - started);
              acc += delta;
              setMessages([...nextHistory, { role: 'assistant', content: acc }]);
            }
            if (parsed.usage) {
              setMetaInfo(
                `TTFT ${ttft}ms · 总耗时 ${Math.round(performance.now() - started)}ms · Tokens ${parsed.usage.prompt_tokens ?? 0}+${parsed.usage.completion_tokens ?? 0}`,
              );
            }
          } catch {
            // Ignore partial JSON
          }
        }
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-950">在线 API 调试台</h1>
          <p className="mt-1 text-xs text-neutral-500">
            直接向 <code className="text-neutral-900">/v1/chat/completions</code> 发起真实签名请求并实时查看消耗与延迟
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setMessages([]);
            setMetaInfo('');
          }}
          className="inline-flex items-center gap-1.5 rounded-full border border-neutral-300 bg-white px-3.5 py-1.5 text-xs text-neutral-700 hover:border-neutral-400"
        >
          <Trash2 className="h-3.5 w-3.5" />
          清空对话
        </button>
      </div>

      <div className="grid gap-3 rounded-2xl border border-neutral-200 bg-white p-4 sm:grid-cols-3">
        <div>
          <label className="mb-1 block text-[11px] text-neutral-500">使用密钥</label>
          <select
            value={selectedKey}
            onChange={(e) => setSelectedKey(e.target.value)}
            className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-950 focus:border-neutral-400 focus:outline-none"
          >
            {tokens.map((t) => (
              <option key={t.id} value={t.key}>
                {t.name} ({t.key.slice(0, 10)}...)
              </option>
            ))}
            {tokens.length === 0 && <option value="">请先创建 API 令牌</option>}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-neutral-500">目标模型</label>
          <select
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
            className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 font-mono text-xs text-neutral-950 focus:border-neutral-400 focus:outline-none"
          >
            {models.map((m) => (
              <option key={m.id} value={m.model_name}>
                {m.model_name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-end justify-between gap-2">
          <label className="flex items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-800">
            <input
              type="checkbox"
              checked={streaming}
              onChange={(e) => setStreaming(e.target.checked)}
              className="accent-neutral-950"
            />
            SSE 流式输出
          </label>
          {metaInfo && <span className="text-[11px] text-emerald-700">{metaInfo}</span>}
        </div>
      </div>

      <div className="rounded-2xl border border-neutral-200 bg-white p-4">
        <div className="mb-3">
          <input
            type="text"
            value={systemPrompt}
            onChange={(e) => setSystemPrompt(e.target.value)}
            placeholder="System Prompt..."
            className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-700 focus:border-neutral-400 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="h-[360px] space-y-3 overflow-y-auto rounded-xl border border-neutral-200/80 bg-neutral-50 p-4">
          {messages.length === 0 && (
            <div className="flex h-full items-center justify-center text-xs text-neutral-400">
              发送一条消息测试上游渠道连通性与多协议转换效果
            </div>
          )}
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap ${
                m.role === 'user'
                  ? 'ml-auto bg-neutral-950 text-white'
                  : 'mr-auto border border-neutral-200 bg-white text-neutral-900'
              }`}
            >
              {m.content || '...'}
            </div>
          ))}
        </div>

        <form onSubmit={handleSend} className="mt-3 flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="输入测试提示词..."
            className="flex-1 rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-2.5 text-sm text-neutral-950 focus:border-neutral-400 focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !selectedKey}
            className="inline-flex items-center gap-2 rounded-xl bg-neutral-950 px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            {loading ? '请求中' : '发送'}
          </button>
        </form>
      </div>
    </div>
  );
}
