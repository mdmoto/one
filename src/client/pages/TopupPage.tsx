import { Gift, Share2, Ticket, UserCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { formatCny, formatUsd } from '../../shared/billing';
import type { RedemptionItem } from '../../shared/types';
import { CopyButton, StatCard } from '../components/UiPrimitives';
import { apiFetch, formatUnixTime } from '../lib/api';
import { useAuth } from '../lib/auth';

interface AffiliateInfo {
  aff_code: string | null;
  aff_quota: number;
  invited_count: number;
  commission_rate: number;
  inviter_reward_quota: number;
  invitee_reward_quota: number;
}

export function TopupPage() {
  const { config, user, refresh } = useAuth();
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<Partial<RedemptionItem>[]>([]);
  const [aff, setAff] = useState<AffiliateInfo | null>(null);

  const [displayName, setDisplayName] = useState(user?.display_name || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [profileMsg, setProfileMsg] = useState('');

  const loadData = async () => {
    const [histRes, affRes] = await Promise.all([
      apiFetch<{ redemptions: Partial<RedemptionItem>[] }>('/api/user/redemptions'),
      apiFetch<AffiliateInfo>('/api/user/affiliate'),
    ]);
    setHistory(histRes.redemptions);
    setAff(affRes);
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleRedeem = async (e: FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    setLoading(true);
    try {
      const res = await apiFetch<{ added_quota: number; redemption_name: string }>('/api/user/redeem', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      setMsg(`兑换成功！已到账 ${formatUsd(res.added_quota)}（${res.redemption_name}）`);
      setCode('');
      await Promise.all([refresh(), loadData()]);
    } catch (error) {
      setErr(error instanceof Error ? error.message : '兑换失败');
    } finally {
      setLoading(false);
    }
  };

  const handleProfileSave = async (e: FormEvent) => {
    e.preventDefault();
    setProfileMsg('');
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          display_name: displayName,
          ...(newPassword ? { current_password: currentPassword, new_password: newPassword } : {}),
        }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setProfileMsg('账户资料已保存');
      await refresh();
    } catch (error) {
      setProfileMsg(error instanceof Error ? error.message : '保存失败');
    }
  };

  const domain = (config?.primary_domain || 'https://one.lazzor.com').replace(/\/+$/, '');
  const inviteLink = `${domain}/register?aff=${aff?.aff_code || user?.aff_code || ''}`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-950">充值兑换与邀请返佣</h1>
        <p className="mt-1 text-xs text-neutral-500">
          使用兑换码快速充值账户余额；购买卡密或大客户企业授信请联系：{config?.support_contact || 'cmai@lazzor.com'}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          title="当前可用余额"
          value={formatUsd(user?.quota || 0)}
          sub={`约 ${formatCny(user?.quota || 0, config?.cny_exchange_rate)}`}
          icon={<Ticket className="h-5 w-5" />}
        />
        <StatCard
          title="已邀请好友"
          value={`${aff?.invited_count ?? 0} 人`}
          sub={`每邀请一人送 ${formatUsd(aff?.inviter_reward_quota || 0)}`}
          icon={<UserCheck className="h-5 w-5" />}
        />
        <StatCard
          title="累计返佣收益"
          value={formatUsd(aff?.aff_quota ?? user?.aff_quota ?? 0)}
          sub={`好友卡密充值享 ${Math.round((aff?.commission_rate ?? 0.1) * 100)}% 返佣`}
          icon={<Gift className="h-5 w-5" />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-neutral-200 bg-white p-6">
          <h2 className="text-base font-semibold text-neutral-950">兑换码充值</h2>
          <p className="mt-1 text-xs text-neutral-500">输入格式如 LZ-XXXX-XXXX-XXXX-XXXX 的充值卡密</p>
          <form onSubmit={handleRedeem} className="mt-4 space-y-3">
            <input
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="LZ-XXXX-XXXX-XXXX-XXXX"
              className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-2.5 font-mono text-sm text-neutral-950 focus:border-neutral-400 focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-full bg-neutral-950 py-2.5 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-60"
            >
              {loading ? '核销中...' : '确认兑换到余额'}
            </button>
          </form>
          {msg && <p className="mt-3 text-xs text-emerald-700">{msg}</p>}
          {err && <p className="mt-3 text-xs text-rose-600">{err}</p>}
        </div>

        <div className="rounded-2xl border border-neutral-200 bg-white p-6">
          <h2 className="flex items-center gap-2 text-base font-semibold text-neutral-950">
            <Share2 className="h-4 w-4 text-neutral-700" />
            我的专属推广链接
          </h2>
          <p className="mt-1 text-xs text-neutral-500">
            好友通过您的链接注册可获 {formatUsd(aff?.invitee_reward_quota || 100000)} 额外体验金，且每次充值您均获得{' '}
            {Math.round((aff?.commission_rate ?? 0.1) * 100)}% 永久返佣！
          </p>
          <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-neutral-50 p-3">
            <code className="truncate text-xs text-neutral-900">{inviteLink}</code>
            <CopyButton text={inviteLink} label="复制链接" />
          </div>

          <form onSubmit={handleProfileSave} className="mt-6 space-y-3 border-t border-neutral-200 pt-4">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">账户资料与密码</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="昵称"
                className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-950"
              />
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="原密码（改密必填）"
                className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-950"
              />
            </div>
            <div className="flex gap-2">
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="新密码（至少 8 位，不修改请留空）"
                className="flex-1 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-950"
              />
              <button
                type="submit"
                className="rounded-xl border border-neutral-300 bg-white px-4 py-2 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
              >
                保存资料
              </button>
            </div>
            {profileMsg && <p className="text-xs text-neutral-700">{profileMsg}</p>}
          </form>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white">
        <div className="border-b border-neutral-200 px-5 py-3.5 text-sm font-semibold text-neutral-950">历史兑换记录</div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-neutral-500">
            <tr>
              <th className="px-4 py-3">兑换时间</th>
              <th className="px-4 py-3">卡密名称</th>
              <th className="px-4 py-3">卡密编号</th>
              <th className="px-4 py-3">到账金额</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200/70">
            {history.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-3 text-neutral-500">{formatUnixTime(r.used_at || 0)}</td>
                <td className="px-4 py-3 text-neutral-950">{r.name}</td>
                <td className="px-4 py-3 font-mono text-neutral-700">{r.code}</td>
                <td className="px-4 py-3 font-mono text-emerald-700">+{formatUsd(r.quota || 0)}</td>
              </tr>
            ))}
            {history.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-neutral-400">
                  暂无兑换记录
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
