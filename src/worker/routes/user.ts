import { Hono } from 'hono';
import { usdToQuota } from '../../shared/billing';
import type { ApiTokenItem, LogItem, RedemptionItem } from '../../shared/types';
import type { AppContext } from '../env';
import { generateApiKey } from '../lib/crypto';
import { getOptionsMap } from '../lib/options';
import { checkRateLimit } from '../lib/rate-limit';
import { getClientIp, requireUser } from '../middleware/auth';

export const userRoutes = new Hono<AppContext>();
userRoutes.use('*', requireUser);

userRoutes.get('/overview', async (c) => {
  const user = c.get('authUser')!;
  const sinceSec = Math.floor(Date.now() / 1000) - 7 * 86400;

  const [tokenCountRow, dailyRes, recentRes] = await Promise.all([
    c.env.DB.prepare('SELECT COUNT(*) as cnt FROM tokens WHERE user_id = ? AND status = 1')
      .bind(user.id)
      .first<{ cnt: number }>(),
    c.env.DB.prepare(
      `SELECT date(created_at, 'unixepoch') as day,
              COUNT(*) as requests,
              COALESCE(SUM(quota), 0) as quota,
              COALESCE(SUM(prompt_tokens + completion_tokens), 0) as tokens
       FROM logs
       WHERE user_id = ? AND type = 2 AND created_at >= ?
       GROUP BY day
       ORDER BY day ASC`,
    )
      .bind(user.id, sinceSec)
      .all<{ day: string; requests: number; quota: number; tokens: number }>(),
    c.env.DB.prepare(
      `SELECT id, user_id, username, token_id, token_name, channel_id, channel_name,
              type, model_name, prompt_tokens, completion_tokens, cached_tokens,
              quota, latency_ms, ttft_ms, is_stream, client_ip, request_id, content, created_at
       FROM logs
       WHERE user_id = ?
       ORDER BY id DESC
       LIMIT 10`,
    )
      .bind(user.id)
      .all<LogItem>(),
  ]);

  return c.json({
    user,
    active_tokens: tokenCountRow?.cnt || 0,
    daily: dailyRes.results,
    recent_logs: recentRes.results,
  });
});

userRoutes.get('/tokens', async (c) => {
  const user = c.get('authUser')!;
  const { results } = await c.env.DB.prepare(
    `SELECT id, user_id, key, name, status, remain_quota, used_quota, unlimited_quota,
            expired_time, model_limits_enabled, model_limits, subnet, group_name, created_at, accessed_at
     FROM tokens
     WHERE user_id = ?
     ORDER BY id DESC`,
  )
    .bind(user.id)
    .all<ApiTokenItem>();
  return c.json({ tokens: results });
});

userRoutes.post('/tokens', async (c) => {
  const user = c.get('authUser')!;
  const body = (await c.req.json().catch(() => ({}))) as {
    name?: string;
    unlimited_quota?: boolean;
    usd_limit?: number;
    remain_quota?: number;
    expired_time?: number;
    model_limits_enabled?: boolean;
    model_limits?: string;
    subnet?: string;
    group_name?: string;
  };

  const name = (body.name || 'API Key').trim().slice(0, 50) || 'API Key';
  const unlimited = body.unlimited_quota === false ? 0 : 1;
  const remainQuota =
    unlimited === 1
      ? 0
      : Math.max(0, body.remain_quota ?? usdToQuota(Number(body.usd_limit || 0)));
  const expiredTime = body.expired_time && body.expired_time > 0 ? Math.floor(body.expired_time) : -1;
  const modelLimitsEnabled = body.model_limits_enabled ? 1 : 0;
  const modelLimits = (body.model_limits || '').trim();
  const subnet = (body.subnet || '').trim();
  const groupName = (body.group_name || '').trim();
  const key = generateApiKey();
  const nowSec = Math.floor(Date.now() / 1000);

  const res = await c.env.DB.prepare(
    `INSERT INTO tokens (
       user_id, key, name, status, remain_quota, used_quota, unlimited_quota,
       expired_time, model_limits_enabled, model_limits, subnet, group_name, created_at, accessed_at
     ) VALUES (?, ?, ?, 1, ?, 0, ?, ?, ?, ?, ?, ?, ?, 0)`,
  )
    .bind(
      user.id,
      key,
      name,
      remainQuota,
      unlimited,
      expiredTime,
      modelLimitsEnabled,
      modelLimits,
      subnet,
      groupName,
      nowSec,
    )
    .run();

  const created = await c.env.DB.prepare('SELECT * FROM tokens WHERE id = ?')
    .bind(res.meta.last_row_id)
    .first<ApiTokenItem>();
  return c.json({ token: created }, 201);
});

userRoutes.put('/tokens/:id', async (c) => {
  const user = c.get('authUser')!;
  const id = Number(c.req.param('id'));
  const existing = await c.env.DB.prepare('SELECT * FROM tokens WHERE id = ? AND user_id = ?')
    .bind(id, user.id)
    .first<ApiTokenItem>();
  if (!existing) return c.json({ error: { message: '令牌不存在' } }, 404);

  const body = (await c.req.json().catch(() => ({}))) as {
    name?: string;
    status?: number;
    unlimited_quota?: boolean;
    usd_limit?: number;
    remain_quota?: number;
    expired_time?: number;
    model_limits_enabled?: boolean;
    model_limits?: string;
    subnet?: string;
    group_name?: string;
  };

  const name = body.name !== undefined ? body.name.trim().slice(0, 50) || existing.name : existing.name;
  const unlimited =
    body.unlimited_quota !== undefined ? (body.unlimited_quota ? 1 : 0) : existing.unlimited_quota;
  const remainQuota =
    body.remain_quota !== undefined
      ? Math.max(0, body.remain_quota)
      : body.usd_limit !== undefined
        ? Math.max(0, usdToQuota(body.usd_limit))
        : existing.remain_quota;
  const status = body.status === 1 || body.status === 2 ? body.status : existing.status;
  const expiredTime = body.expired_time !== undefined ? body.expired_time : existing.expired_time;
  const modelLimitsEnabled =
    body.model_limits_enabled !== undefined
      ? body.model_limits_enabled
        ? 1
        : 0
      : existing.model_limits_enabled;
  const modelLimits = body.model_limits !== undefined ? body.model_limits.trim() : existing.model_limits;
  const subnet = body.subnet !== undefined ? body.subnet.trim() : existing.subnet;
  const groupName = body.group_name !== undefined ? body.group_name.trim() : existing.group_name;

  await c.env.DB.prepare(
    `UPDATE tokens
     SET name = ?, status = ?, unlimited_quota = ?, remain_quota = ?, expired_time = ?,
         model_limits_enabled = ?, model_limits = ?, subnet = ?, group_name = ?
     WHERE id = ? AND user_id = ?`,
  )
    .bind(
      name,
      status,
      unlimited,
      remainQuota,
      expiredTime,
      modelLimitsEnabled,
      modelLimits,
      subnet,
      groupName,
      id,
      user.id,
    )
    .run();

  const updated = await c.env.DB.prepare('SELECT * FROM tokens WHERE id = ?').bind(id).first<ApiTokenItem>();
  return c.json({ token: updated });
});

userRoutes.delete('/tokens/:id', async (c) => {
  const user = c.get('authUser')!;
  const id = Number(c.req.param('id'));
  const res = await c.env.DB.prepare('DELETE FROM tokens WHERE id = ? AND user_id = ?')
    .bind(id, user.id)
    .run();
  if ((res.meta.changes || 0) === 0) {
    return c.json({ error: { message: '令牌不存在' } }, 404);
  }
  return c.json({ ok: true });
});

userRoutes.post('/redeem', async (c) => {
  const user = c.get('authUser')!;
  const clientIp = getClientIp(c);
  const rl = await checkRateLimit(c.env, `redeem:${user.id}:${clientIp}`, 12, 60);
  if (!rl.allowed) {
    return c.json({ error: { message: '兑换操作过于频繁，请稍后再试' } }, 429);
  }

  const body = (await c.req.json().catch(() => ({}))) as { code?: string };
  const code = (body.code || '').trim().toUpperCase();
  if (!code) {
    return c.json({ error: { message: '请输入兑换码' } }, 400);
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const claimRes = await c.env.DB.prepare(
    `UPDATE redemptions
     SET status = 2, used_by = ?, used_at = ?
     WHERE code = ? AND status = 1 AND (expired_at = -1 OR expired_at > ?)`,
  )
    .bind(user.id, nowSec, code, nowSec)
    .run();

  if ((claimRes.meta.changes || 0) === 0) {
    const existing = await c.env.DB.prepare('SELECT status, expired_at FROM redemptions WHERE code = ?')
      .bind(code)
      .first<{ status: number; expired_at: number }>();
    if (!existing) return c.json({ error: { message: '兑换码不存在，请检查是否输入有误' } }, 404);
    if (existing.status === 2) return c.json({ error: { message: '该兑换码已被使用' } }, 409);
    if (existing.status === 3) return c.json({ error: { message: '该兑换码已作废' } }, 410);
    return c.json({ error: { message: '该兑换码已过期' } }, 410);
  }

  const redemption = await c.env.DB.prepare('SELECT * FROM redemptions WHERE code = ?')
    .bind(code)
    .first<RedemptionItem>();
  if (!redemption) {
    return c.json({ error: { message: '读取兑换记录失败' } }, 500);
  }

  const statements: D1PreparedStatement[] = [
    c.env.DB.prepare('UPDATE users SET quota = quota + ?, updated_at = ? WHERE id = ?').bind(
      redemption.quota,
      nowSec,
      user.id,
    ),
    c.env.DB.prepare(
      `INSERT INTO logs (user_id, username, type, quota, client_ip, content, created_at)
       VALUES (?, ?, 1, ?, ?, ?, ?)`,
    ).bind(
      user.id,
      user.username,
      redemption.quota,
      clientIp,
      `兑换码充值：${redemption.name} (${redemption.code})`,
      nowSec,
    ),
  ];

  // Affiliate commission on redemption top-up
  const opts = await getOptionsMap(c.env);
  const affRate = Math.max(0, Math.min(0.5, Number(opts.aff_commission_rate || 0)));
  if (affRate > 0) {
    const inviterRow = await c.env.DB.prepare(
      'SELECT u2.id, u2.username FROM users u1 JOIN users u2 ON u1.inviter_id = u2.id WHERE u1.id = ? AND u2.status = 1',
    )
      .bind(user.id)
      .first<{ id: number; username: string }>();
    if (inviterRow) {
      const commission = Math.round(redemption.quota * affRate);
      if (commission > 0) {
        statements.push(
          c.env.DB.prepare(
            'UPDATE users SET quota = quota + ?, aff_quota = aff_quota + ?, updated_at = ? WHERE id = ?',
          ).bind(commission, commission, nowSec, inviterRow.id),
          c.env.DB.prepare(
            `INSERT INTO logs (user_id, username, type, quota, client_ip, content, created_at)
             VALUES (?, ?, 1, ?, ?, ?, ?)`,
          ).bind(
            inviterRow.id,
            inviterRow.username,
            commission,
            clientIp,
            `下级用户 ${user.username} 充值返佣 (${Math.round(affRate * 100)}%)`,
            nowSec,
          ),
        );
      }
    }
  }

  await c.env.DB.batch(statements);

  const updatedUser = await c.env.DB.prepare('SELECT quota FROM users WHERE id = ?')
    .bind(user.id)
    .first<{ quota: number }>();

  return c.json({
    ok: true,
    added_quota: redemption.quota,
    new_quota: updatedUser?.quota ?? user.quota + redemption.quota,
    redemption_name: redemption.name,
  });
});

userRoutes.get('/redemptions', async (c) => {
  const user = c.get('authUser')!;
  const { results } = await c.env.DB.prepare(
    'SELECT id, code, name, quota, status, used_at FROM redemptions WHERE used_by = ? ORDER BY used_at DESC LIMIT 50',
  )
    .bind(user.id)
    .all<Partial<RedemptionItem>>();
  return c.json({ redemptions: results });
});

userRoutes.get('/affiliate', async (c) => {
  const user = c.get('authUser')!;
  const [invitedRow, opts] = await Promise.all([
    c.env.DB.prepare('SELECT COUNT(*) as cnt FROM users WHERE inviter_id = ?')
      .bind(user.id)
      .first<{ cnt: number }>(),
    getOptionsMap(c.env),
  ]);

  return c.json({
    aff_code: user.aff_code,
    aff_quota: user.aff_quota,
    invited_count: invitedRow?.cnt || 0,
    commission_rate: Number(opts.aff_commission_rate || 0.1),
    inviter_reward_quota: Number(opts.inviter_reward_quota || 250000),
    invitee_reward_quota: Number(opts.invitee_reward_quota || 100000),
  });
});

userRoutes.get('/logs', async (c) => {
  const user = c.get('authUser')!;
  const typeParam = c.req.query('type');
  const modelParam = (c.req.query('model') || '').trim();
  const limit = Math.min(100, Math.max(10, Number(c.req.query('limit') || 30)));
  const offset = Math.max(0, Number(c.req.query('offset') || 0));

  const conditions = ['user_id = ?'];
  const binds: unknown[] = [user.id];

  if (typeParam && typeParam !== 'all') {
    conditions.push('type = ?');
    binds.push(Number(typeParam));
  }
  if (modelParam) {
    conditions.push('model_name LIKE ?');
    binds.push(`%${modelParam}%`);
  }

  const whereSql = conditions.join(' AND ');
  const [rowsRes, countRow] = await Promise.all([
    c.env.DB.prepare(
      `SELECT * FROM logs WHERE ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`,
    )
      .bind(...binds, limit, offset)
      .all<LogItem>(),
    c.env.DB.prepare(`SELECT COUNT(*) as total FROM logs WHERE ${whereSql}`)
      .bind(...binds)
      .first<{ total: number }>(),
  ]);

  return c.json({
    logs: rowsRes.results,
    total: countRow?.total || 0,
    limit,
    offset,
  });
});
