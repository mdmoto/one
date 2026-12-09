import { Eye, EyeOff, Plus, Power, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { formatUsd } from '../../shared/billing';
import type { ApiTokenItem } from '../../shared/types';
import { CopyButton, Modal, StatusBadge } from '../components/UiPrimitives';
import { apiFetch, formatUnixTime } from '../lib/api';

export function TokensPage() {
  const [tokens, setTokens] = useState<ApiTokenItem[]>([]);
  const [revealed, setRevealed] = useState<Record<number, boolean>>({});
  const [modalOpen, setModalOpen] = useState(false);

  const [name, setName] = useState('');
  const [unlimitedQuota, setUnlimitedQuota] = useState(true);
  const [usdLimit, setUsdLimit] = useState('10');
  const [modelLimitsEnabled, setModelLimitsEnabled] = useState(false);
  const [modelLimits, setModelLimits] = useState('');
  const [subnet, setSubnet] = useState('');
  const [saving, setSaving] = useState(false);

  const loadTokens = async () => {
    const res = await apiFetch<{ tokens: ApiTokenItem[] }>('/api/user/tokens');
    setTokens(res.tokens);
  };

  useEffect(() => {
    void loadTokens();
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/user/tokens', {
        method: 'POST',
        body: JSON.stringify({
          name: name || 'API Key',
          unlimited_quota: unlimitedQuota,
          usd_limit: Number(usdLimit || 0),
          model_limits_enabled: modelLimitsEnabled,
          model_limits: modelLimits,
          subnet,
        }),
      });
      setModalOpen(false);
      setName('');
      setModelLimits('');
      setSubnet('');
      await loadTokens();
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (tok: ApiTokenItem) => {
    await apiFetch(`/api/user/tokens/${tok.id}`, {
      method: 'PUT',
      body: JSON.stringify({ status: tok.status === 1 ? 2 : 1 }),
    });
    await loadTokens();
  };

  const deleteToken = async (tok: ApiTokenItem) => {
    if (!window.confirm(`确定删除密钥 "${tok.name}" 吗？删除后立即失效。`)) return;
    await apiFetch(`/api/user/tokens/${tok.id}`, { method: 'DELETE' });
    await loadTokens();
  };

  const inputCls =
    'w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2 text-neutral-950 focus:border-neutral-400 focus:bg-white focus:outline-none';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-950">API 令牌管理</h1>
          <p className="mt-1 text-xs text-neutral-500">
            可创建多个独立密钥分别用于 Claude Code、Codex、Cursor 或生产业务，支持额度上限、模型白名单与 IP 限制。
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-full bg-neutral-950 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800"
        >
          <Plus className="h-4 w-4" />
          新建 API 令牌
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50 uppercase text-neutral-500">
              <tr>
                <th className="px-4 py-3.5">名称</th>
                <th className="px-4 py-3.5">密钥 (sk-lz-...)</th>
                <th className="px-4 py-3.5">状态</th>
                <th className="px-4 py-3.5">已用 / 额度</th>
                <th className="px-4 py-3.5">限制规则</th>
                <th className="px-4 py-3.5">最近调用</th>
                <th className="px-4 py-3.5 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200/70">
              {tokens.map((t) => {
                const show = Boolean(revealed[t.id]);
                const masked = `${t.key.slice(0, 10)}••••••••••••${t.key.slice(-4)}`;
                return (
                  <tr key={t.id} className="hover:bg-neutral-50/80">
                    <td className="px-4 py-4 font-medium text-neutral-950">{t.name}</td>
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-2">
                        <code className="rounded border border-neutral-200 bg-neutral-50 px-2 py-1 text-neutral-800">
                          {show ? t.key : masked}
                        </code>
                        <button
                          type="button"
                          onClick={() => setRevealed((prev) => ({ ...prev, [t.id]: !prev[t.id] }))}
                          className="text-neutral-400 hover:text-neutral-900"
                          title={show ? '隐藏' : '显示'}
                        >
                          {show ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                        <CopyButton text={t.key} label="复制" />
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      {t.status === 1 ? (
                        <StatusBadge tone="green">启用</StatusBadge>
                      ) : t.status === 4 ? (
                        <StatusBadge tone="amber">已耗尽</StatusBadge>
                      ) : (
                        <StatusBadge tone="red">禁用</StatusBadge>
                      )}
                    </td>
                    <td className="px-4 py-4 font-mono text-neutral-700 tabular-nums">
                      {formatUsd(t.used_quota)} / {t.unlimited_quota === 1 ? '共享账户余额' : formatUsd(t.remain_quota)}
                    </td>
                    <td className="px-4 py-4 text-neutral-500">
                      <div>{t.model_limits_enabled === 1 ? `模型: ${t.model_limits}` : '全模型可用'}</div>
                      {t.subnet && <div className="text-[11px] text-amber-700">IP: {t.subnet}</div>}
                    </td>
                    <td className="px-4 py-4 text-neutral-500">{formatUnixTime(t.accessed_at)}</td>
                    <td className="px-4 py-4">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => toggleStatus(t)}
                          className="rounded-lg border border-neutral-200 p-1.5 text-neutral-600 hover:border-neutral-400 hover:text-neutral-950"
                          title={t.status === 1 ? '禁用' : '启用'}
                        >
                          <Power className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteToken(t)}
                          className="rounded-lg border border-neutral-200 p-1.5 text-neutral-500 hover:border-rose-300 hover:text-rose-600"
                          title="删除"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {tokens.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-neutral-400">
                    暂无 API 令牌，点击右上角创建第一把密钥
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={modalOpen} title="新建 API 令牌" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4 text-sm">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-neutral-700">令牌名称</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：Claude Code 主力机"
              className={inputCls}
            />
          </div>

          <div className="flex items-center justify-between rounded-xl border border-neutral-200 bg-neutral-50 p-3">
            <div>
              <div className="text-xs font-medium text-neutral-950">不限子额度（直接共享主账户余额）</div>
              <div className="text-[11px] text-neutral-500">关闭后可为该密钥设置独立 USD 消费封顶</div>
            </div>
            <input
              type="checkbox"
              checked={unlimitedQuota}
              onChange={(e) => setUnlimitedQuota(e.target.checked)}
              className="h-4 w-4 accent-neutral-950"
            />
          </div>

          {!unlimitedQuota && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-neutral-700">独立可用额度 (USD)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={usdLimit}
                onChange={(e) => setUsdLimit(e.target.value)}
                className={inputCls}
              />
            </div>
          )}

          <div className="flex items-center justify-between rounded-xl border border-neutral-200 bg-neutral-50 p-3">
            <div>
              <div className="text-xs font-medium text-neutral-950">启用模型白名单</div>
              <div className="text-[11px] text-neutral-500">限制此密钥仅可调用指定模型</div>
            </div>
            <input
              type="checkbox"
              checked={modelLimitsEnabled}
              onChange={(e) => setModelLimitsEnabled(e.target.checked)}
              className="h-4 w-4 accent-neutral-950"
            />
          </div>

          {modelLimitsEnabled && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-neutral-700">允许的模型（逗号分隔）</label>
              <input
                type="text"
                value={modelLimits}
                onChange={(e) => setModelLimits(e.target.value)}
                placeholder="claude-sonnet-4-6,gpt-5,deepseek-chat"
                className={`${inputCls} font-mono text-xs`}
              />
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-neutral-700">IP / CIDR 白名单（留空不限制）</label>
            <input
              type="text"
              value={subnet}
              onChange={(e) => setSubnet(e.target.value)}
              placeholder="例如：1.2.3.4, 10.0.0.0/24"
              className={`${inputCls} font-mono text-xs`}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-full border border-neutral-300 px-4 py-2 text-xs text-neutral-700"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-full bg-neutral-950 px-5 py-2 text-xs font-medium text-white disabled:opacity-60"
            >
              {saving ? '生成中...' : '确认创建'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
