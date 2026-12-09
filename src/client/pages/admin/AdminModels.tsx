import { Edit3, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { usdPerMillionFromModelRatio } from '../../../shared/billing';
import type { ModelPriceItem } from '../../../shared/types';
import { Modal, StatusBadge } from '../../components/UiPrimitives';
import { apiFetch, formatContext } from '../../lib/api';

export function AdminModels() {
  const [models, setModels] = useState<ModelPriceItem[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  const [modelName, setModelName] = useState('');
  const [provider, setProvider] = useState('OpenAI');
  const [billingType, setBillingType] = useState<'token' | 'per_call'>('token');
  const [inputUsdPerM, setInputUsdPerM] = useState('2.50');
  const [outputUsdPerM, setOutputUsdPerM] = useState('10.00');
  const [cacheReadRatio, setCacheReadRatio] = useState('0.1');
  const [fixedPriceUsd, setFixedPriceUsd] = useState('0.04');
  const [contextLength, setContextLength] = useState('128000');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState('chat,tools');
  const [enabled, setEnabled] = useState(true);
  const [sortOrder, setSortOrder] = useState('100');

  const loadModels = async () => {
    const res = await apiFetch<{ models: ModelPriceItem[] }>('/api/admin/models');
    setModels(res.models);
  };

  useEffect(() => {
    void loadModels();
  }, []);

  const openCreate = () => {
    setEditingId(null);
    setModelName('');
    setProvider('OpenAI');
    setBillingType('token');
    setInputUsdPerM('2.50');
    setOutputUsdPerM('10.00');
    setCacheReadRatio('0.1');
    setFixedPriceUsd('0.04');
    setContextLength('128000');
    setDescription('');
    setTags('chat,tools');
    setEnabled(true);
    setSortOrder('100');
    setModalOpen(true);
  };

  const openEdit = (m: ModelPriceItem) => {
    const inUsd = usdPerMillionFromModelRatio(m.model_ratio);
    const outUsd = Number((inUsd * m.completion_ratio).toFixed(4));
    setEditingId(m.id);
    setModelName(m.model_name);
    setProvider(m.provider);
    setBillingType(m.billing_type);
    setInputUsdPerM(String(inUsd));
    setOutputUsdPerM(String(outUsd));
    setCacheReadRatio(String(m.cache_read_ratio));
    setFixedPriceUsd(String(m.fixed_price_usd));
    setContextLength(String(m.context_length));
    setDescription(m.description);
    setTags(m.tags);
    setEnabled(m.enabled === 1);
    setSortOrder(String(m.sort_order));
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const payload = {
      model_name: modelName,
      provider,
      billing_type: billingType,
      input_usd_per_m: Number(inputUsdPerM || 0),
      output_usd_per_m: Number(outputUsdPerM || 0),
      cache_read_ratio: Number(cacheReadRatio || 0.1),
      fixed_price_usd: Number(fixedPriceUsd || 0),
      context_length: Number(contextLength || 128000),
      description,
      tags,
      enabled: enabled ? 1 : 0,
      sort_order: Number(sortOrder || 100),
    };

    if (editingId) {
      await apiFetch(`/api/admin/models/${editingId}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
    } else {
      await apiFetch('/api/admin/models', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }
    setModalOpen(false);
    await loadModels();
  };

  const handleDelete = async (m: ModelPriceItem) => {
    if (!window.confirm(`确定删除模型 "${m.model_name}" 的定价配置吗？`)) return;
    await apiFetch(`/api/admin/models/${m.id}`, { method: 'DELETE' });
    await loadModels();
  };

  const inputCls =
    'w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-neutral-950 focus:border-neutral-400 focus:bg-white focus:outline-none';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-950">商业模型定价表</h1>
          <p className="mt-1 text-xs text-neutral-500">
            直接填写美元 / 1M Tokens 单价，系统自动换算为 New-API 标准 model_ratio 与 completion_ratio。
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-full bg-neutral-950 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800"
        >
          <Plus className="h-4 w-4" />
          新增模型定价
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-neutral-500">
              <tr>
                <th className="px-4 py-3.5">模型 ID</th>
                <th className="px-4 py-3.5">厂商</th>
                <th className="px-4 py-3.5">输入 / 1M</th>
                <th className="px-4 py-3.5">输出 / 1M</th>
                <th className="px-4 py-3.5">Ratio (模型×输出)</th>
                <th className="px-4 py-3.5">上下文</th>
                <th className="px-4 py-3.5">状态</th>
                <th className="px-4 py-3.5 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200/70">
              {models.map((m) => {
                const inUsd = usdPerMillionFromModelRatio(m.model_ratio);
                const outUsd = Number((inUsd * m.completion_ratio).toFixed(4));
                return (
                  <tr key={m.id} className="hover:bg-neutral-50/80">
                    <td className="px-4 py-3.5">
                      <div className="font-mono font-medium text-neutral-950">{m.model_name}</div>
                      <div className="text-[11px] text-neutral-500">{m.description}</div>
                    </td>
                    <td className="px-4 py-3.5 text-neutral-700">{m.provider}</td>
                    <td className="px-4 py-3.5 font-mono font-medium text-neutral-950">
                      {m.billing_type === 'per_call' ? `$${m.fixed_price_usd}/次` : `$${inUsd}`}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-neutral-600">
                      {m.billing_type === 'per_call' ? '按次' : `$${outUsd}`}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-neutral-500">
                      {m.model_ratio} × {m.completion_ratio}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-neutral-700">{formatContext(m.context_length)}</td>
                    <td className="px-4 py-3.5">
                      {m.enabled === 1 ? (
                        <StatusBadge tone="green">上架</StatusBadge>
                      ) : (
                        <StatusBadge tone="slate">下架</StatusBadge>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(m)}
                          className="rounded-lg border border-neutral-200 p-1.5 text-neutral-600 hover:border-neutral-400"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(m)}
                          className="rounded-lg border border-neutral-200 p-1.5 text-neutral-500 hover:border-rose-300 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={modalOpen} title={editingId ? '编辑模型定价' : '新增模型定价'} onClose={() => setModalOpen(false)} wide>
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-neutral-700">模型名称</label>
              <input
                type="text"
                required
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-neutral-700">厂商标识</label>
              <input
                type="text"
                required
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-medium text-neutral-700">计费模式</label>
              <select
                value={billingType}
                onChange={(e) => setBillingType(e.target.value as 'token' | 'per_call')}
                className={inputCls}
              >
                <option value="token">按 Token 计费</option>
                <option value="per_call">按次固定计费</option>
              </select>
            </div>
            {billingType === 'token' ? (
              <>
                <div>
                  <label className="mb-1 block font-medium text-neutral-700">输入价格 ($ / 1M)</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={inputUsdPerM}
                    onChange={(e) => setInputUsdPerM(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-neutral-700">输出价格 ($ / 1M)</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={outputUsdPerM}
                    onChange={(e) => setOutputUsdPerM(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </>
            ) : (
              <div>
                <label className="mb-1 block font-medium text-neutral-700">单次调用价格 (USD)</label>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  value={fixedPriceUsd}
                  onChange={(e) => setFixedPriceUsd(e.target.value)}
                  className={inputCls}
                />
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-medium text-neutral-700">缓存命中倍率 (默认 0.1)</label>
              <input
                type="number"
                step="0.05"
                min="0"
                value={cacheReadRatio}
                onChange={(e) => setCacheReadRatio(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-neutral-700">上下文长度</label>
              <input
                type="number"
                value={contextLength}
                onChange={(e) => setContextLength(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-neutral-700">排序权重</label>
              <input
                type="number"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-neutral-700">模型说明</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={inputCls}
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            <label className="flex items-center gap-2 text-neutral-700">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="accent-neutral-950" />
              公开上架展示
            </label>
            <div className="flex gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-full border border-neutral-300 px-4 py-2 text-neutral-700">
                取消
              </button>
              <button type="submit" className="rounded-full bg-neutral-950 px-5 py-2 font-medium text-white">
                保存模型
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
