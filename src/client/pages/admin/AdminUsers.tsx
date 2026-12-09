import { DollarSign, Search, ShieldBan, UserCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { formatUsd } from '../../../shared/billing';
import type { PublicUser, UserGroupItem } from '../../../shared/types';
import { Modal, StatusBadge } from '../../components/UiPrimitives';
import { apiFetch } from '../../lib/api';

export function AdminUsers() {
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [groups, setGroups] = useState<UserGroupItem[]>([]);
  const [query, setQuery] = useState('');
  const [editingUser, setEditingUser] = useState<PublicUser | null>(null);
  const [addUsd, setAddUsd] = useState('10');
  const [nextGroup, setNextGroup] = useState('default');
  const [nextRole, setNextRole] = useState('user');

  const loadAll = async () => {
    const [uRes, gRes] = await Promise.all([
      apiFetch<{ users: PublicUser[] }>(`/api/admin/users?q=${encodeURIComponent(query)}`),
      apiFetch<{ groups: UserGroupItem[] }>('/api/admin/groups'),
    ]);
    setUsers(uRes.users);
    setGroups(gRes.groups);
  };

  useEffect(() => {
    void loadAll();
  }, [query]);

  const openManage = (u: PublicUser) => {
    setEditingUser(u);
    setAddUsd('0');
    setNextGroup(u.user_group);
    setNextRole(u.role);
  };

  const handleSaveUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    await apiFetch(`/api/admin/users/${editingUser.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        add_usd: Number(addUsd || 0),
        user_group: nextGroup,
        role: nextRole,
      }),
    });
    setEditingUser(null);
    await loadAll();
  };

  const toggleBan = async (u: PublicUser) => {
    await apiFetch(`/api/admin/users/${u.id}`, {
      method: 'PUT',
      body: JSON.stringify({ status: u.status === 1 ? 2 : 1 }),
    });
    await loadAll();
  };

  const updateGroupRatio = async (g: UserGroupItem, ratio: number) => {
    await apiFetch(`/api/admin/groups/${g.name}`, {
      method: 'PUT',
      body: JSON.stringify({ ratio }),
    });
    await loadAll();
  };

  const inputCls =
    'w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-neutral-950 focus:border-neutral-400 focus:bg-white focus:outline-none';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-950">用户管理与会员分组倍率</h1>
          <p className="mt-1 text-xs text-neutral-500">支持快捷加减额度、切换 VIP 折扣分组及封禁风控用户。</p>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-neutral-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索用户名或邮箱..."
            className="w-60 rounded-xl border border-neutral-200 bg-white py-2 pl-9 pr-3 text-xs text-neutral-900"
          />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {groups.map((g) => (
          <div key={g.name} className="rounded-2xl border border-neutral-200 bg-white p-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-neutral-950">{g.display_name}</span>
              <code className="text-neutral-500">{g.name}</code>
            </div>
            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="text-neutral-500">费率倍率：</span>
              <input
                type="number"
                step="0.05"
                min="0.05"
                defaultValue={g.ratio}
                onBlur={(e) => {
                  const val = Number(e.target.value);
                  if (val > 0 && val !== g.ratio) void updateGroupRatio(g, val);
                }}
                className="w-20 rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1 text-right font-mono text-neutral-950"
              />
            </div>
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-neutral-500">
              <tr>
                <th className="px-4 py-3">ID / 账号</th>
                <th className="px-4 py-3">角色 / 分组</th>
                <th className="px-4 py-3">状态</th>
                <th className="px-4 py-3">剩余余额</th>
                <th className="px-4 py-3">已消耗</th>
                <th className="px-4 py-3">请求次数</th>
                <th className="px-4 py-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200/70">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-neutral-50/80">
                  <td className="px-4 py-3.5">
                    <div className="font-medium text-neutral-950">
                      #{u.id} {u.username}
                    </div>
                    <div className="text-[11px] text-neutral-500">{u.email || 'OAuth 用户'}</div>
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-1.5">
                      <StatusBadge tone={u.role === 'root' ? 'amber' : u.role === 'admin' ? 'cyan' : 'slate'}>
                        {u.role}
                      </StatusBadge>
                      <span className="font-mono text-neutral-700">{u.user_group}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    {u.status === 1 ? (
                      <StatusBadge tone="green">正常</StatusBadge>
                    ) : (
                      <StatusBadge tone="red">封禁</StatusBadge>
                    )}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-emerald-700">{formatUsd(u.quota)}</td>
                  <td className="px-4 py-3.5 font-mono text-neutral-700">{formatUsd(u.used_quota)}</td>
                  <td className="px-4 py-3.5 font-mono text-neutral-500">{u.request_count}</td>
                  <td className="px-4 py-3.5">
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => openManage(u)}
                        className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 px-2.5 py-1 text-neutral-700 hover:border-neutral-400"
                      >
                        <DollarSign className="h-3.5 w-3.5 text-emerald-600" />
                        调额 / 分组
                      </button>
                      {u.role !== 'root' && (
                        <button
                          type="button"
                          onClick={() => toggleBan(u)}
                          className="rounded-lg border border-neutral-200 p-1.5 text-neutral-600 hover:border-rose-300"
                          title={u.status === 1 ? '封禁' : '解封'}
                        >
                          {u.status === 1 ? (
                            <ShieldBan className="h-3.5 w-3.5 text-rose-600" />
                          ) : (
                            <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                          )}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={Boolean(editingUser)}
        title={`管理用户：${editingUser?.username || ''}`}
        onClose={() => setEditingUser(null)}
      >
        <form onSubmit={handleSaveUser} className="space-y-4 text-xs">
          <div>
            <label className="mb-1 block font-medium text-neutral-700">
              增减额度 (USD，正数加款，负数扣款，当前 {formatUsd(editingUser?.quota || 0)})
            </label>
            <input
              type="number"
              step="0.01"
              value={addUsd}
              onChange={(e) => setAddUsd(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-neutral-700">所属会员分组</label>
            <select
              value={nextGroup}
              onChange={(e) => setNextGroup(e.target.value)}
              className={inputCls}
            >
              {groups.map((g) => (
                <option key={g.name} value={g.name}>
                  {g.display_name} ({g.ratio}x)
                </option>
              ))}
            </select>
          </div>
          {editingUser?.role !== 'root' && (
            <div>
              <label className="mb-1 block font-medium text-neutral-700">系统角色</label>
              <select
                value={nextRole}
                onChange={(e) => setNextRole(e.target.value)}
                className={inputCls}
              >
                <option value="user">普通用户 (user)</option>
                <option value="admin">管理员 (admin)</option>
              </select>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditingUser(null)} className="rounded-full border border-neutral-300 px-4 py-2 text-neutral-700">
              取消
            </button>
            <button type="submit" className="rounded-full bg-neutral-950 px-5 py-2 font-medium text-white">
              保存变更
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
