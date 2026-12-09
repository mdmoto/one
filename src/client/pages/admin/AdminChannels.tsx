import { Activity, Edit3, Plus, Power, Trash2, Zap } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { formatUsd } from '../../../shared/billing';
import type { ChannelItem, ChannelType } from '../../../shared/types';
import { Modal, StatusBadge } from '../../components/UiPrimitives';
import { apiFetch } from '../../lib/api';

const PRESETS: Record<ChannelType, { label: string; baseUrl: string; models: string }> = {
  openai: {
    label: 'OpenAI 官方',
    baseUrl: 'https://api.openai.com',
    models: 'gpt-5,gpt-5-mini,gpt-4o,gpt-4o-mini,o3,o4-mini,text-embedding-3-small,text-embedding-3-large,gpt-image-1',
  },
  anthropic: {
    label: 'Anthropic Claude',
    baseUrl: 'https://api.anthropic.com',
    models: 'claude-opus-4-6,claude-sonnet-4-6,claude-haiku-4-5',
  },
  gemini: {
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com',
    models: 'gemini-2.5-pro,gemini-2.5-flash',
  },
  deepseek: {
    label: 'DeepSeek 官方',
    baseUrl: 'https://api.deepseek.com',
    models: 'deepseek-chat,deepseek-reasoner',
  },
  openrouter: {
    label: 'OpenRouter 聚合',
    baseUrl: 'https://openrouter.ai/api',
    models: 'claude-sonnet-4-6,gpt-5,gemini-2.5-pro,deepseek-chat',
  },
  azure: {
    label: 'Azure OpenAI',
    baseUrl: 'https://YOUR_RESOURCE.openai.azure.com',
    models: 'gpt-4o,gpt-4o-mini',
  },
  openai_compatible: {
    label: '通用 OpenAI 兼容 / 下游中转',
    baseUrl: 'https://api.example.com',
    models: 'gpt-5,claude-sonnet-4-6,deepseek-chat',
  },
};

export function AdminChannels() {
  const [channels, setChannels] = useState<ChannelItem[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [testingId, setTestingId] = useState<number | null>(null);
  const [testToast, setTestToast] = useState('');

  const [name, setName] = useState('');
  const [type, setType] = useState<ChannelType>('openai');
  const [baseUrl, setBaseUrl] = useState(PRESETS.openai.baseUrl);
  const [apiKey, setApiKey] = useState('');
  const [models, setModels] = useState(PRESETS.openai.models);
  const [modelMapping, setModelMapping] = useState('{}');
  const [groups, setGroups] = useState('default,vip,svip,enterprise');
  const [priority, setPriority] = useState('10');
  const [weight, setWeight] = useState('100');
  const [autoBan, setAutoBan] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadChannels = async () => {
    const res = await apiFetch<{ channels: ChannelItem[] }>('/api/admin/channels');
    setChannels(res.channels);
  };

  useEffect(() => {
    void loadChannels();
  }, []);

  const openCreate = () => {
    setEditingId(null);
    setName('');
    setType('openai');
    setBaseUrl(PRESETS.openai.baseUrl);
    setApiKey('');
    setModels(PRESETS.openai.models);
    setModelMapping('{}');
    setGroups('default,vip,svip,enterprise');
    setPriority('10');
    setWeight('100');
    setAutoBan(true);
    setModalOpen(true);
  };

  const openEdit = (ch: ChannelItem) => {
    setEditingId(ch.id);
    setName(ch.name);
    setType(ch.type);
    setBaseUrl(ch.base_url);
    setApiKey(ch.api_key);
    setModels(ch.models);
    setModelMapping(ch.model_mapping || '{}');
    setGroups(ch.groups || 'default');
    setPriority(String(ch.priority));
    setWeight(String(ch.weight));
    setAutoBan(ch.auto_ban === 1);
    setModalOpen(true);
  };

  const applyPreset = (nextType: ChannelType) => {
    setType(nextType);
    if (!editingId) {
      setBaseUrl(PRESETS[nextType].baseUrl);
      setModels(PRESETS[nextType].models);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name,
        type,
        base_url: baseUrl,
        api_key: apiKey,
        models,
        model_mapping: modelMapping,
        groups,
        priority: Number(priority || 0),
        weight: Number(weight || 100),
        auto_ban: autoBan ? 1 : 0,
      };
      if (editingId) {
        await apiFetch(`/api/admin/channels/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/admin/channels', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      await loadChannels();
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (ch: ChannelItem) => {
    setTestingId(ch.id);
    setTestToast('');
    try {
      const res = await apiFetch<{ ok: boolean; latency_ms: number; status_code: number; message: string }>(
        `/api/admin/channels/${ch.id}/test`,
        { method: 'POST' },
      );
      setTestToast(
        `[${ch.name}] ${res.ok ? '测速成功' : `异常 (${res.status_code})`} · ${res.latency_ms}ms · ${res.message}`,
      );
      await loadChannels();
    } finally {
      setTestingId(null);
    }
  };

  const toggleStatus = async (ch: ChannelItem) => {
    await apiFetch(`/api/admin/channels/${ch.id}`, {
      method: 'PUT',
      body: JSON.stringify({ status: ch.status === 1 ? 2 : 1 }),
    });
    await loadChannels();
  };

  const handleDelete = async (ch: ChannelItem) => {
    if (!window.confirm(`确定删除渠道 "${ch.name}" 吗？`)) return;
    await apiFetch(`/api/admin/channels/${ch.id}`, { method: 'DELETE' });
    await loadChannels();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">上游渠道池与容灾路由</h1>
          <p className="mt-1 text-xs text-slate-400">
            支持多 Key 换行轮询、同优先级权重分发、跨优先级自动容灾重试及 401/402 自动熔断禁用。
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 px-4 py-2 text-xs font-semibold text-slate-950"
        >
          <Plus className="h-4 w-4" />
          新增上游渠道
        </button>
      </div>

      {testToast && (
        <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-2.5 text-xs text-cyan-200">
          {testToast}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/50">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-900/90 text-slate-400">
              <tr>
                <th className="px-4 py-3.5">渠道名称 / 类型</th>
                <th className="px-4 py-3.5">状态</th>
                <th className="px-4 py-3.5">支持模型数</th>
                <th className="px-4 py-3.5">分组</th>
                <th className="px-4 py-3.5">优先级 / 权重</th>
                <th className="px-4 py-3.5">测速延迟</th>
                <th className="px-4 py-3.5">已转发消耗</th>
                <th className="px-4 py-3.5 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {channels.map((ch) => {
                const keyCount = ch.api_key.split(/[\n,]+/).filter((k) => k.trim()).length;
                const modelCount = ch.models.split(/[\n,]+/).filter((m) => m.trim()).length;
                return (
                  <tr key={ch.id} className="hover:bg-slate-800/30">
                    <td className="px-4 py-4">
                      <div className="font-medium text-white">{ch.name}</div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                        {ch.type} · {keyCount} Key(s) · {ch.base_url}
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      {ch.status === 1 ? (
                        <StatusBadge tone="green">运行中</StatusBadge>
                      ) : ch.status === 3 ? (
                        <StatusBadge tone="amber">自动熔断</StatusBadge>
                      ) : (
                        <StatusBadge tone="red">手动禁用</StatusBadge>
                      )}
                    </td>
                    <td className="px-4 py-4 font-mono text-slate-300">{modelCount} 个</td>
                    <td className="px-4 py-4 font-mono text-[11px] text-cyan-300">{ch.groups}</td>
                    <td className="px-4 py-4 font-mono text-slate-300">
                      P{ch.priority} / W{ch.weight}
                    </td>
                    <td className="px-4 py-4 font-mono text-slate-300">
                      {ch.response_time_ms > 0 ? `${ch.response_time_ms}ms` : '—'}
                    </td>
                    <td className="px-4 py-4 font-mono text-emerald-300">{formatUsd(ch.used_quota)}</td>
                    <td className="px-4 py-4">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleTest(ch)}
                          disabled={testingId === ch.id}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-slate-200 hover:border-cyan-500/50"
                          title="测速"
                        >
                          <Zap className="h-3.5 w-3.5 text-amber-400" />
                          {testingId === ch.id ? '...' : '测速'}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleStatus(ch)}
                          className="rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:border-cyan-500/50"
                          title={ch.status === 1 ? '禁用' : '启用'}
                        >
                          <Power className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(ch)}
                          className="rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:border-cyan-500/50"
                          title="编辑"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(ch)}
                          className="rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:border-rose-500/50 hover:text-rose-300"
                          title="删除"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {channels.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-slate-500">
                    <Activity className="mx-auto mb-2 h-6 w-6 text-slate-600" />
                    尚未添加任何上游渠道，点击右上角添加 OpenAI / Anthropic / Gemini / DeepSeek 密钥即可开始接流
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={modalOpen} title={editingId ? '编辑上游渠道' : '新增上游渠道'} onClose={() => setModalOpen(false)} wide>
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-slate-300">渠道名称</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：Anthropic 主号池"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-300">渠道类型</label>
              <select
                value={type}
                onChange={(e) => applyPreset(e.target.value as ChannelType)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              >
                {Object.entries(PRESETS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label} ({k})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-300">上游 Base URL（不含 /v1）</label>
            <input
              type="url"
              required
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white"
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-300">上游 API Keys（支持换行填入多把 Key 自动随机轮询）</label>
            <textarea
              required
              rows={3}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={'sk-xxxx1\nsk-xxxx2'}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white"
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-300">支持模型列表（逗号分隔，填 * 表示通配全部模型）</label>
            <textarea
              rows={2}
              value={models}
              onChange={(e) => setModels(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-slate-300">模型重定向 JSON（选填）</label>
              <input
                type="text"
                value={modelMapping}
                onChange={(e) => setModelMapping(e.target.value)}
                placeholder='{"claude-sonnet-4-6":"anthropic/claude-sonnet-4"}'
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-300">允许用户分组（逗号分隔）</label>
              <input
                type="text"
                value={groups}
                onChange={(e) => setGroups(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-medium text-slate-300">优先级（越大越优先）</label>
              <input
                type="number"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-300">权重（同级随机比例）</label>
              <input
                type="number"
                min="1"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              />
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-slate-200">
                <input
                  type="checkbox"
                  checked={autoBan}
                  onChange={(e) => setAutoBan(e.target.checked)}
                  className="accent-cyan-400"
                />
                401/402 自动熔断禁用
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-700 px-4 py-2 text-slate-300"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-cyan-400 px-5 py-2 font-semibold text-slate-950 disabled:opacity-60"
            >
              {saving ? '保存中...' : '保存渠道'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
