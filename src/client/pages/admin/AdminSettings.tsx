import { CheckCircle2, Save, XCircle } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/auth';

interface SecretsStatus {
  session_secret_configured: boolean;
  github_oauth_ready: boolean;
  google_oauth_ready: boolean;
  turnstile_ready: boolean;
}

export function AdminSettings() {
  const { refresh } = useAuth();
  const [opts, setOpts] = useState<Record<string, string>>({});
  const [secrets, setSecrets] = useState<SecretsStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    apiFetch<{ options: Record<string, string>; secrets_status: SecretsStatus }>('/api/admin/options')
      .then((res) => {
        setOpts(res.options);
        setSecrets(res.secrets_status);
      })
      .catch(() => {});
  }, []);

  const setVal = (key: string, val: string) => setOpts((prev) => ({ ...prev, [key]: val }));

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setToast('');
    try {
      await apiFetch('/api/admin/options', {
        method: 'PUT',
        body: JSON.stringify(opts),
      });
      await refresh();
      setToast('系统配置已保存并刷新边缘缓存');
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-neutral-950 focus:border-neutral-400 focus:bg-white focus:outline-none';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-950">商业运营与系统配置</h1>
        <p className="mt-1 text-xs text-neutral-500">配置站点品牌、注册开关、新客赠金、邀请返佣与安全验证。</p>
      </div>

      {secrets && (
        <div className="grid gap-3 rounded-2xl border border-neutral-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'SESSION_SECRET', ok: secrets.session_secret_configured },
            { label: 'GitHub OAuth Keys', ok: secrets.github_oauth_ready },
            { label: 'Google OAuth Keys', ok: secrets.google_oauth_ready },
            { label: 'Cloudflare Turnstile', ok: secrets.turnstile_ready },
          ].map((item) => (
            <div key={item.label} className="flex items-center justify-between rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs">
              <span className="font-mono text-neutral-700">{item.label}</span>
              {item.ok ? (
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" /> 已绑定
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-neutral-400">
                  <XCircle className="h-3.5 w-3.5" /> 未设 Secret
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-5 rounded-2xl border border-neutral-200 bg-white p-6 text-xs">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-medium text-neutral-700">站点品牌名称</label>
            <input type="text" value={opts.site_name || ''} onChange={(e) => setVal('site_name', e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="mb-1 block font-medium text-neutral-700">主域名 (用于文档及推广链接)</label>
            <input type="text" value={opts.primary_domain || ''} onChange={(e) => setVal('primary_domain', e.target.value)} className={`${inputCls} font-mono`} />
          </div>
        </div>

        <div>
          <label className="mb-1 block font-medium text-neutral-700">全站顶部公告（留空则隐藏）</label>
          <input type="text" value={opts.announcement || ''} onChange={(e) => setVal('announcement', e.target.value)} className={inputCls} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block font-medium text-neutral-700">新用户注册赠额 (500k = $1)</label>
            <input type="number" value={opts.new_user_quota || '100000'} onChange={(e) => setVal('new_user_quota', e.target.value)} className={`${inputCls} font-mono`} />
          </div>
          <div>
            <label className="mb-1 block font-medium text-neutral-700">邀请人注册奖励 (配额)</label>
            <input type="number" value={opts.inviter_reward_quota || '250000'} onChange={(e) => setVal('inviter_reward_quota', e.target.value)} className={`${inputCls} font-mono`} />
          </div>
          <div>
            <label className="mb-1 block font-medium text-neutral-700">充值返佣比例 (0.10 = 10%)</label>
            <input type="number" step="0.01" min="0" max="0.5" value={opts.aff_commission_rate || '0.10'} onChange={(e) => setVal('aff_commission_rate', e.target.value)} className={`${inputCls} font-mono`} />
          </div>
          <div>
            <label className="mb-1 block font-medium text-neutral-700">USD / CNY 参考汇率</label>
            <input type="number" step="0.01" value={opts.cny_exchange_rate || '7.20'} onChange={(e) => setVal('cny_exchange_rate', e.target.value)} className={`${inputCls} font-mono`} />
          </div>
        </div>

        <div>
          <label className="mb-1 block font-medium text-neutral-700">商务与购买卡密联系方式</label>
          <input type="text" value={opts.support_contact || ''} onChange={(e) => setVal('support_contact', e.target.value)} className={inputCls} />
        </div>

        <div className="grid gap-3 border-t border-neutral-200 pt-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { key: 'register_enabled', label: '开放新用户注册' },
            { key: 'github_oauth_enabled', label: '启用 GitHub 登录' },
            { key: 'google_oauth_enabled', label: '启用 Google 登录' },
            { key: 'turnstile_enabled', label: '启用 Turnstile 验证' },
          ].map((t) => (
            <label
              key={t.key}
              className="flex items-center justify-between rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-neutral-800"
            >
              <span>{t.label}</span>
              <input
                type="checkbox"
                checked={opts[t.key] === '1'}
                onChange={(e) => setVal(t.key, e.target.checked ? '1' : '0')}
                className="accent-neutral-950"
              />
            </label>
          ))}
        </div>

        <div className="flex items-center justify-between pt-2">
          <span className="text-emerald-700">{toast}</span>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-full bg-neutral-950 px-5 py-2.5 font-medium text-white hover:bg-neutral-800"
          >
            <Save className="h-4 w-4" />
            {saving ? '保存中...' : '保存系统配置'}
          </button>
        </div>
      </form>
    </div>
  );
}
