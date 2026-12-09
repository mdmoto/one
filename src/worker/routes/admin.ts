import { Hono } from 'hono';
import { modelRatioFromUsdPerMillion, usdToQuota } from '../../shared/billing';
import type {
  ChannelItem,
  ChannelType,
  LogItem,
  ModelPriceItem,
  PublicUser,
  RedemptionItem,
  UserGroupItem,
} from '../../shared/types';
import type { AppContext } from '../env';
import { generateRedeemCode } from '../lib/crypto';
import { getOptionsMap, setOptions } from '../lib/options';
import { requireAdmin } from '../middleware/auth';
import { defaultBaseUrlForType, pickChannelApiKey, trimTrailingSlash } from '../relay/router';

export const adminRoutes = new Hono<AppContext>();
adminRoutes.use('*', requireAdmin);

adminRoutes.get('/analytics', async (c) => {
  const since14d = Math.floor(Date.now() / 1000) - 14 * 86400;
  const since24h = Math.floor(Date.now() / 1000) - 86400;

  const [totals, todayTotals, channelsCount, topModels, dailyTrend] = await Promise.all([
    c.env.DB.prepare(
      `SELECT COUNT(*) as user_count,
              COALESCE(SUM(quota), 0) as remaining_quota,
              COALESCE(SUM(used_quota), 0) as total_used_quota,
              COALESCE(SUM(request_count), 0) as total_requests
       FROM users`,
    ).first<Record<string, number>>(),
    c.env.DB.prepare(
      `SELECT COUNT(*) as requests_24h,
              COALESCE(SUM(quota), 0) as quota_24h,
              COALESCE(SUM(prompt_tokens + completion_tokens), 0) as tokens_24h
       FROM logs
       WHERE type = 2 AND created_at >= ?`,
    )
      .bind(since24h)
      .first<Record<string, number>>(),
    c.env.DB.prepare(
      `SELECT COUNT(*) as total_channels,
              COALESCE(SUM(CASE WHEN status = 1 THEN 1 ELSE 0 END), 0) as active_channels
       FROM channels`,
    ).first<Record<string, number>>(),
    c.env.DB.prepare(
      `SELECT model_name,
              COUNT(*) as requests,
              COALESCE(SUM(quota), 0) as quota,
              COALESCE(SUM(prompt_tokens + completion_tokens), 0) as tokens
       FROM logs
       WHERE type = 2 AND created_at >= ?
       GROUP BY model_name
       ORDER BY quota DESC
       LIMIT 8`,
    )
      .bind(since14d)
      .all<Record<string, unknown>>(),
    c.env.DB.prepare(
      `SELECT date(created_at, 'unixepoch') as day,
              COUNT(*) as requests,
              COALESCE(SUM(quota), 0) as quota,
              COALESCE(SUM(prompt_tokens + completion_tokens), 0) as tokens
       FROM logs
       WHERE type = 2 AND created_at >= ?
       GROUP BY day
       ORDER BY day ASC`,
    )
      .bind(since14d)
      .all<Record<string, unknown>>(),
  ]);

  return c.json({
    summary: {
      user_count: Number(totals?.user_count || 0),
      remaining_quota: Number(totals?.remaining_quota || 0),
      total_used_quota: Number(totals?.total_used_quota || 0),
      total_requests: Number(totals?.total_requests || 0),
      requests_24h: Number(todayTotals?.requests_24h || 0),
      quota_24h: Number(todayTotals?.quota_24h || 0),
      tokens_24h: Number(todayTotals?.tokens_24h || 0),
      total_channels: Number(channelsCount?.total_channels || 0),
      active_channels: Number(channelsCount?.active_channels || 0),
    },
    top_models: topModels.results,
    daily_trend: dailyTrend.results,
  });
});

// ---------------- Channels CRUD & Latency Test ----------------

adminRoutes.get('/channels', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT * FROM channels ORDER BY priority DESC, id DESC',
  ).all<ChannelItem>();
  return c.json({ channels: results });
});

adminRoutes.post('/channels', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Partial<ChannelItem>;
  const type = (body.type || 'openai') as ChannelType;
  const name = (body.name || '').trim();
  const baseUrl = trimTrailingSlash((body.base_url || defaultBaseUrlForType(type)).trim());
  const apiKey = (body.api_key || '').trim();
  const models = (body.models || '').trim();

  if (!name || !apiKey) {
    return c.json({ error: { message: '渠道名称和上游 API Key 不能为空' } }, 400);
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const res = await c.env.DB.prepare(
    `INSERT INTO channels (
       name, type, base_url, api_key, models, model_mapping, groups,
       priority, weight, status, auto_ban, used_quota, response_time_ms, test_time, header_override,
       created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?, ?)`,
  )
    .bind(
      name,
      type,
      baseUrl,
      apiKey,
      models,
      (body.model_mapping || '{}').trim() || '{}',
      (body.groups || 'default,vip,svip,enterprise').trim(),
      Number(body.priority ?? 0),
      Math.max(1, Number(body.weight ?? 100)),
      body.status === 2 ? 2 : 1,
      body.auto_ban === 0 ? 0 : 1,
      (body.header_override || '{}').trim() || '{}',
      nowSec,
      nowSec,
    )
    .run();

  const channel = await c.env.DB.prepare('SELECT * FROM channels WHERE id = ?')
    .bind(res.meta.last_row_id)
    .first<ChannelItem>();
  return c.json({ channel }, 201);
});

adminRoutes.put('/channels/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const existing = await c.env.DB.prepare('SELECT * FROM channels WHERE id = ?')
    .bind(id)
    .first<ChannelItem>();
  if (!existing) return c.json({ error: { message: '渠道不存在' } }, 404);

  const body = (await c.req.json().catch(() => ({}))) as Partial<ChannelItem>;
  const type = (body.type || existing.type) as ChannelType;
  const nowSec = Math.floor(Date.now() / 1000);

  await c.env.DB.prepare(
    `UPDATE channels
     SET name = ?, type = ?, base_url = ?, api_key = ?, models = ?, model_mapping = ?,
         groups = ?, priority = ?, weight = ?, status = ?, auto_ban = ?, header_override = ?, updated_at = ?
     WHERE id = ?`,
  )
    .bind(
      (body.name ?? existing.name).trim(),
      type,
      trimTrailingSlash((body.base_url ?? existing.base_url).trim()),
      (body.api_key ?? existing.api_key).trim(),
      (body.models ?? existing.models).trim(),
      (body.model_mapping ?? existing.model_mapping).trim() || '{}',
      (body.groups ?? existing.groups).trim(),
      Number(body.priority ?? existing.priority),
      Math.max(1, Number(body.weight ?? existing.weight)),
      Number(body.status ?? existing.status),
      body.auto_ban !== undefined ? (body.auto_ban ? 1 : 0) : existing.auto_ban,
      (body.header_override ?? existing.header_override).trim() || '{}',
      nowSec,
      id,
    )
    .run();

  const updated = await c.env.DB.prepare('SELECT * FROM channels WHERE id = ?').bind(id).first<ChannelItem>();
  return c.json({ channel: updated });
});

adminRoutes.delete('/channels/:id', async (c) => {
  const id = Number(c.req.param('id'));
  await c.env.DB.prepare('DELETE FROM channels WHERE id = ?').bind(id).run();
  return c.json({ ok: true });
});

adminRoutes.post('/channels/:id/test', async (c) => {
  const id = Number(c.req.param('id'));
  const channel = await c.env.DB.prepare('SELECT * FROM channels WHERE id = ?')
    .bind(id)
    .first<ChannelItem>();
  if (!channel) return c.json({ error: { message: '渠道不存在' } }, 404);

  const apiKey = pickChannelApiKey(channel);
  const baseUrl = trimTrailingSlash(channel.base_url || defaultBaseUrlForType(channel.type));
  const startedAt = Date.now();
  let ok = false;
  let statusCode = 0;
  let message = '';

  try {
    let testUrl = `${baseUrl}/v1/models`;
    const headers: Record<string, string> = {};

    if (channel.type === 'anthropic') {
      testUrl = `${baseUrl}/v1/models`;
      headers['x-api-key'] = apiKey;
      headers['anthropic-version'] = '2023-06-01';
    } else if (channel.type === 'gemini') {
      testUrl = `${baseUrl}/v1beta/models`;
      headers['x-goog-api-key'] = apiKey;
    } else if (channel.type === 'azure') {
      testUrl = `${baseUrl}/openai/models?api-version=2024-10-21`;
      headers['api-key'] = apiKey;
    } else {
      headers['authorization'] = `Bearer ${apiKey}`;
    }

    const res = await fetch(testUrl, { method: 'GET', headers });
    statusCode = res.status;
    ok = res.ok;
    message = ok ? '连通正常' : (await res.text().catch(() => res.statusText)).slice(0, 200);
  } catch (err) {
    message = err instanceof Error ? err.message : '网络请求失败';
  }

  const latencyMs = Date.now() - startedAt;
  const nowSec = Math.floor(Date.now() / 1000);
  await c.env.DB.prepare(
    'UPDATE channels SET response_time_ms = ?, test_time = ?, updated_at = ? WHERE id = ?',
  )
    .bind(latencyMs, nowSec, nowSec, id)
    .run();

  return c.json({ ok, status_code: statusCode, latency_ms: latencyMs, message });
});

// ---------------- Model Prices CRUD ----------------

adminRoutes.get('/models', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT * FROM model_prices ORDER BY sort_order ASC, id ASC',
  ).all<ModelPriceItem>();
  return c.json({ models: results });
});

adminRoutes.post('/models', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Partial<ModelPriceItem> & {
    input_usd_per_m?: number;
    output_usd_per_m?: number;
  };
  const modelName = (body.model_name || '').trim();
  const provider = (body.provider || 'OpenAI').trim();
  if (!modelName) return c.json({ error: { message: '模型名称不能为空' } }, 400);

  let modelRatio = Number(body.model_ratio ?? 1.0);
  let completionRatio = Number(body.completion_ratio ?? 2.0);
  if (body.input_usd_per_m !== undefined) {
    modelRatio = modelRatioFromUsdPerMillion(Number(body.input_usd_per_m));
    if (body.output_usd_per_m !== undefined && Number(body.input_usd_per_m) > 0) {
      completionRatio = Number((Number(body.output_usd_per_m) / Number(body.input_usd_per_m)).toFixed(4));
    }
  }

  await c.env.DB.prepare(
    `INSERT INTO model_prices (
       model_name, provider, billing_type, model_ratio, completion_ratio, cache_read_ratio,
       fixed_price_usd, context_length, description, tags, enabled, sort_order
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(model_name) DO UPDATE SET
       provider = excluded.provider,
       billing_type = excluded.billing_type,
       model_ratio = excluded.model_ratio,
       completion_ratio = excluded.completion_ratio,
       cache_read_ratio = excluded.cache_read_ratio,
       fixed_price_usd = excluded.fixed_price_usd,
       context_length = excluded.context_length,
       description = excluded.description,
       tags = excluded.tags,
       enabled = excluded.enabled,
       sort_order = excluded.sort_order`,
  )
    .bind(
      modelName,
      provider,
      body.billing_type === 'per_call' ? 'per_call' : 'token',
      modelRatio,
      completionRatio,
      Number(body.cache_read_ratio ?? 0.1),
      Number(body.fixed_price_usd ?? 0),
      Number(body.context_length ?? 128000),
      (body.description || '').trim(),
      (body.tags || '').trim(),
      body.enabled === 0 ? 0 : 1,
      Number(body.sort_order ?? 100),
    )
    .run();

  const saved = await c.env.DB.prepare('SELECT * FROM model_prices WHERE model_name = ?')
    .bind(modelName)
    .first<ModelPriceItem>();
  return c.json({ model: saved }, 201);
});

adminRoutes.put('/models/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const existing = await c.env.DB.prepare('SELECT * FROM model_prices WHERE id = ?')
    .bind(id)
    .first<ModelPriceItem>();
  if (!existing) return c.json({ error: { message: '模型配置不存在' } }, 404);

  const body = (await c.req.json().catch(() => ({}))) as Partial<ModelPriceItem> & {
    input_usd_per_m?: number;
    output_usd_per_m?: number;
  };

  let modelRatio = Number(body.model_ratio ?? existing.model_ratio);
  let completionRatio = Number(body.completion_ratio ?? existing.completion_ratio);
  if (body.input_usd_per_m !== undefined) {
    modelRatio = modelRatioFromUsdPerMillion(Number(body.input_usd_per_m));
    if (body.output_usd_per_m !== undefined && Number(body.input_usd_per_m) > 0) {
      completionRatio = Number((Number(body.output_usd_per_m) / Number(body.input_usd_per_m)).toFixed(4));
    }
  }

  await c.env.DB.prepare(
    `UPDATE model_prices
     SET model_name = ?, provider = ?, billing_type = ?, model_ratio = ?, completion_ratio = ?,
         cache_read_ratio = ?, fixed_price_usd = ?, context_length = ?, description = ?, tags = ?,
         enabled = ?, sort_order = ?
     WHERE id = ?`,
  )
    .bind(
      (body.model_name ?? existing.model_name).trim(),
      (body.provider ?? existing.provider).trim(),
      body.billing_type ?? existing.billing_type,
      modelRatio,
      completionRatio,
      Number(body.cache_read_ratio ?? existing.cache_read_ratio),
      Number(body.fixed_price_usd ?? existing.fixed_price_usd),
      Number(body.context_length ?? existing.context_length),
      (body.description ?? existing.description).trim(),
      (body.tags ?? existing.tags).trim(),
      body.enabled !== undefined ? (body.enabled ? 1 : 0) : existing.enabled,
      Number(body.sort_order ?? existing.sort_order),
      id,
    )
    .run();

  const updated = await c.env.DB.prepare('SELECT * FROM model_prices WHERE id = ?').bind(id).first<ModelPriceItem>();
  return c.json({ model: updated });
});

adminRoutes.delete('/models/:id', async (c) => {
  const id = Number(c.req.param('id'));
  await c.env.DB.prepare('DELETE FROM model_prices WHERE id = ?').bind(id).run();
  return c.json({ ok: true });
});

// ---------------- Redemptions Batch CRUD ----------------

adminRoutes.get('/redemptions', async (c) => {
  const status = c.req.query('status');
  const limit = Math.min(200, Math.max(20, Number(c.req.query('limit') || 100)));
  const sql =
    status && status !== 'all'
      ? 'SELECT * FROM redemptions WHERE status = ? ORDER BY id DESC LIMIT ?'
      : 'SELECT * FROM redemptions ORDER BY id DESC LIMIT ?';

  const { results } =
    status && status !== 'all'
      ? await c.env.DB.prepare(sql).bind(Number(status), limit).all<RedemptionItem>()
      : await c.env.DB.prepare(sql).bind(limit).all<RedemptionItem>();

  return c.json({ redemptions: results });
});

adminRoutes.post('/redemptions', async (c) => {
  const adminUser = c.get('authUser')!;
  const body = (await c.req.json().catch(() => ({}))) as {
    name?: string;
    usd_amount?: number;
    quota?: number;
    count?: number;
    expires_in_days?: number;
  };

  const count = Math.min(200, Math.max(1, Math.floor(Number(body.count || 1))));
  const quota = body.quota && body.quota > 0 ? Math.round(body.quota) : usdToQuota(Number(body.usd_amount || 10));
  if (quota <= 0) {
    return c.json({ error: { message: '兑换码额度必须大于 0' } }, 400);
  }

  const name = (body.name || `$${(quota / 500000).toFixed(2)} 充值卡`).trim().slice(0, 60);
  const nowSec = Math.floor(Date.now() / 1000);
  const expiredAt =
    body.expires_in_days && body.expires_in_days > 0 ? nowSec + Math.floor(body.expires_in_days) * 86400 : -1;

  const codes: string[] = [];
  const statements: D1PreparedStatement[] = [];
  for (let i = 0; i < count; i += 1) {
    const code = generateRedeemCode();
    codes.push(code);
    statements.push(
      c.env.DB.prepare(
        `INSERT INTO redemptions (code, name, quota, status, created_by, expired_at, created_at)
         VALUES (?, ?, ?, 1, ?, ?, ?)`,
      ).bind(code, name, quota, adminUser.id, expiredAt, nowSec),
    );
  }

  await c.env.DB.batch(statements);
  return c.json({ codes, count: codes.length, quota, name }, 201);
});

adminRoutes.delete('/redemptions/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const res = await c.env.DB.prepare('UPDATE redemptions SET status = 3 WHERE id = ? AND status = 1')
    .bind(id)
    .run();
  if ((res.meta.changes || 0) === 0) {
    return c.json({ error: { message: '仅可作废未使用的兑换码' } }, 400);
  }
  return c.json({ ok: true });
});

// ---------------- Users & Groups ----------------

adminRoutes.get('/users', async (c) => {
  const q = (c.req.query('q') || '').trim().toLowerCase();
  const limit = Math.min(100, Math.max(20, Number(c.req.query('limit') || 50)));
  const sql = q
    ? `SELECT id, username, email, display_name, role, status, user_group, quota, used_quota, request_count, aff_code, aff_quota, avatar_url, created_at
       FROM users
       WHERE LOWER(username) LIKE ? OR LOWER(email) LIKE ?
       ORDER BY id DESC LIMIT ?`
    : `SELECT id, username, email, display_name, role, status, user_group, quota, used_quota, request_count, aff_code, aff_quota, avatar_url, created_at
       FROM users ORDER BY id DESC LIMIT ?`;

  const { results } = q
    ? await c.env.DB.prepare(sql).bind(`%${q}%`, `%${q}%`, limit).all<PublicUser>()
    : await c.env.DB.prepare(sql).bind(limit).all<PublicUser>();

  return c.json({ users: results });
});

adminRoutes.put('/users/:id', async (c) => {
  const actor = c.get('authUser')!;
  const targetId = Number(c.req.param('id'));
  const target = await c.env.DB.prepare('SELECT id, username, role, status, user_group, quota FROM users WHERE id = ?')
    .bind(targetId)
    .first<PublicUser>();
  if (!target) return c.json({ error: { message: '用户不存在' } }, 404);
  if (target.role === 'root' && actor.role !== 'root') {
    return c.json({ error: { message: '无权修改超级管理员账号' } }, 403);
  }

  const body = (await c.req.json().catch(() => ({}))) as {
    status?: number;
    role?: string;
    user_group?: string;
    quota?: number;
    add_usd?: number;
  };

  let newQuota = body.quota !== undefined ? Math.max(0, Math.round(body.quota)) : target.quota;
  if (body.add_usd !== undefined && Number.isFinite(body.add_usd)) {
    newQuota = Math.max(0, newQuota + Math.round(body.add_usd * 500000));
  }

  const newRole =
    actor.role === 'root' && (body.role === 'admin' || body.role === 'user') ? body.role : target.role;
  const newStatus = body.status === 1 || body.status === 2 ? body.status : target.status;
  const newGroup = (body.user_group || target.user_group).trim();
  const nowSec = Math.floor(Date.now() / 1000);

  const statements: D1PreparedStatement[] = [
    c.env.DB.prepare(
      'UPDATE users SET status = ?, role = ?, user_group = ?, quota = ?, updated_at = ? WHERE id = ?',
    ).bind(newStatus, newRole, newGroup, newQuota, nowSec, targetId),
  ];

  const diff = newQuota - target.quota;
  if (diff !== 0) {
    statements.push(
      c.env.DB.prepare(
        'INSERT INTO logs (user_id, username, type, quota, content, created_at) VALUES (?, ?, 3, ?, ?, ?)',
      ).bind(
        targetId,
        target.username,
        diff,
        `管理员 ${actor.username} 调整额度 (${diff > 0 ? '+' : ''}$${(diff / 500000).toFixed(2)})`,
        nowSec,
      ),
    );
  }

  await c.env.DB.batch(statements);
  const updated = await c.env.DB.prepare(
    `SELECT id, username, email, display_name, role, status, user_group, quota, used_quota,
            request_count, aff_code, aff_quota, avatar_url, created_at
     FROM users WHERE id = ?`,
  )
    .bind(targetId)
    .first<PublicUser>();

  return c.json({ user: updated });
});

adminRoutes.get('/groups', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT * FROM user_groups ORDER BY sort_order ASC',
  ).all<UserGroupItem>();
  return c.json({ groups: results });
});

adminRoutes.put('/groups/:name', async (c) => {
  const name = c.req.param('name');
  const body = (await c.req.json().catch(() => ({}))) as Partial<UserGroupItem>;
  await c.env.DB.prepare(
    'UPDATE user_groups SET display_name = COALESCE(?, display_name), ratio = COALESCE(?, ratio), description = COALESCE(?, description) WHERE name = ?',
  )
    .bind(
      body.display_name ?? null,
      body.ratio !== undefined ? Math.max(0.05, Number(body.ratio)) : null,
      body.description ?? null,
      name,
    )
    .run();
  const group = await c.env.DB.prepare('SELECT * FROM user_groups WHERE name = ?')
    .bind(name)
    .first<UserGroupItem>();
  return c.json({ group });
});

// ---------------- Global Logs & System Options ----------------

adminRoutes.get('/logs', async (c) => {
  const typeParam = c.req.query('type');
  const limit = Math.min(150, Math.max(20, Number(c.req.query('limit') || 60)));
  const sql =
    typeParam && typeParam !== 'all'
      ? 'SELECT * FROM logs WHERE type = ? ORDER BY id DESC LIMIT ?'
      : 'SELECT * FROM logs ORDER BY id DESC LIMIT ?';

  const { results } =
    typeParam && typeParam !== 'all'
      ? await c.env.DB.prepare(sql).bind(Number(typeParam), limit).all<LogItem>()
      : await c.env.DB.prepare(sql).bind(limit).all<LogItem>();

  return c.json({ logs: results });
});

adminRoutes.get('/options', async (c) => {
  const opts = await getOptionsMap(c.env);
  const filtered: Record<string, string> = {};
  for (const [k, v] of Object.entries(opts)) {
    if (!k.startsWith('_internal_')) filtered[k] = v;
  }
  return c.json({
    options: filtered,
    secrets_status: {
      session_secret_configured: Boolean(c.env.SESSION_SECRET),
      github_oauth_ready: Boolean(c.env.GITHUB_CLIENT_ID && c.env.GITHUB_CLIENT_SECRET),
      google_oauth_ready: Boolean(c.env.GOOGLE_CLIENT_ID && c.env.GOOGLE_CLIENT_SECRET),
      turnstile_ready: Boolean(c.env.TURNSTILE_SITE_KEY && c.env.TURNSTILE_SECRET_KEY),
    },
  });
});

adminRoutes.put('/options', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, string | number | boolean>;
  const allowedKeys = new Set([
    'site_name',
    'site_subtitle',
    'announcement',
    'register_enabled',
    'email_register_enabled',
    'github_oauth_enabled',
    'google_oauth_enabled',
    'turnstile_enabled',
    'new_user_quota',
    'inviter_reward_quota',
    'invitee_reward_quota',
    'aff_commission_rate',
    'quota_per_unit',
    'cny_exchange_rate',
    'support_contact',
    'primary_domain',
  ]);

  const updates: Record<string, string> = {};
  for (const [k, v] of Object.entries(body)) {
    if (allowedKeys.has(k)) {
      updates[k] = typeof v === 'boolean' ? (v ? '1' : '0') : String(v);
    }
  }
  await setOptions(c.env, updates);
  return c.json({ ok: true });
});
