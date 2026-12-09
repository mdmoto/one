import type { Context, Next } from 'hono';
import type { ApiTokenItem, PublicUser } from '../../shared/types';
import type { AppContext } from '../env';
import { verifyJwt } from '../lib/crypto';
import { resolveSessionSecret } from '../lib/options';

export const SESSION_COOKIE_NAME = 'one_lazzor_session';

export function getClientIp(c: Context<AppContext>): string {
  return (
    c.req.header('cf-connecting-ip') ||
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export async function resolveAuthUser(c: Context<AppContext>): Promise<PublicUser | null> {
  const authHeader = c.req.header('authorization');
  let jwtToken = '';

  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const candidate = authHeader.slice(7).trim();
    if (!candidate.startsWith('sk-')) {
      jwtToken = candidate;
    }
  }

  if (!jwtToken) {
    const cookies = parseCookies(c.req.header('cookie'));
    jwtToken = cookies[SESSION_COOKIE_NAME] || '';
  }

  if (!jwtToken) return null;

  const secret = await resolveSessionSecret(c.env);
  const payload = await verifyJwt(jwtToken, secret);
  if (!payload || !payload.sub) return null;

  const user = await c.env.DB.prepare(
    `SELECT id, username, email, display_name, role, status, user_group,
            quota, used_quota, request_count, aff_code, aff_quota, avatar_url, created_at
     FROM users WHERE id = ?`,
  )
    .bind(payload.sub)
    .first<PublicUser>();

  if (!user || user.status !== 1) return null;
  return user;
}

export async function requireUser(c: Context<AppContext>, next: Next) {
  const user = await resolveAuthUser(c);
  if (!user) {
    return c.json({ error: { message: '未登录或会话已过期', type: 'unauthorized' } }, 401);
  }
  c.set('authUser', user);
  await next();
}

export async function requireAdmin(c: Context<AppContext>, next: Next) {
  const user = await resolveAuthUser(c);
  if (!user) {
    return c.json({ error: { message: '未登录或会话已过期', type: 'unauthorized' } }, 401);
  }
  if (user.role !== 'root' && user.role !== 'admin') {
    return c.json({ error: { message: '需要管理员权限', type: 'forbidden' } }, 403);
  }
  c.set('authUser', user);
  await next();
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let num = 0;
  for (const part of parts) {
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    num = (num << 8) | n;
  }
  return num >>> 0;
}

export function isIpAllowed(clientIp: string, subnetConfig: string): boolean {
  const rules = subnetConfig
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (rules.length === 0) return true;
  if (!clientIp || clientIp === 'unknown') return false;

  for (const rule of rules) {
    if (rule === clientIp) return true;
    if (rule.includes('/')) {
      const [baseIp, bitsStr] = rule.split('/');
      const bits = Number(bitsStr);
      const ipInt = ipv4ToInt(clientIp);
      const baseInt = ipv4ToInt(baseIp);
      if (ipInt !== null && baseInt !== null && Number.isInteger(bits) && bits >= 0 && bits <= 32) {
        const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
        if ((ipInt & mask) === (baseInt & mask)) return true;
      }
    }
  }
  return false;
}

export function extractApiKeyFromRequest(c: Context<AppContext>): string {
  const authHeader = c.req.header('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }

  const xApiKey = c.req.header('x-api-key');
  if (xApiKey && xApiKey.trim()) return xApiKey.trim();

  const xGoogApiKey = c.req.header('x-goog-api-key');
  if (xGoogApiKey && xGoogApiKey.trim()) return xGoogApiKey.trim();

  const queryKey = c.req.query('key');
  if (queryKey && queryKey.trim()) return queryKey.trim();

  return '';
}

export async function requireApiToken(c: Context<AppContext>, next: Next) {
  const apiKey = extractApiKeyFromRequest(c);
  if (!apiKey) {
    return c.json(
      { error: { message: 'Missing API key. Provide Authorization: Bearer sk-... or x-api-key.', type: 'invalid_request_error', code: 'missing_api_key' } },
      401,
    );
  }

  const row = await c.env.DB.prepare(
    `SELECT
       t.id as t_id, t.user_id as t_user_id, t.key as t_key, t.name as t_name, t.status as t_status,
       t.remain_quota as t_remain_quota, t.used_quota as t_used_quota, t.unlimited_quota as t_unlimited_quota,
       t.expired_time as t_expired_time, t.model_limits_enabled as t_model_limits_enabled,
       t.model_limits as t_model_limits, t.subnet as t_subnet, t.group_name as t_group_name,
       t.created_at as t_created_at, t.accessed_at as t_accessed_at,
       u.id as u_id, u.username as u_username, u.email as u_email, u.display_name as u_display_name,
       u.role as u_role, u.status as u_status, u.user_group as u_user_group,
       u.quota as u_quota, u.used_quota as u_used_quota, u.request_count as u_request_count,
       u.aff_code as u_aff_code, u.aff_quota as u_aff_quota, u.avatar_url as u_avatar_url,
       u.created_at as u_created_at
     FROM tokens t
     JOIN users u ON t.user_id = u.id
     WHERE t.key = ?`,
  )
    .bind(apiKey)
    .first<Record<string, unknown>>();

  if (!row) {
    return c.json(
      { error: { message: 'Invalid API key provided.', type: 'authentication_error', code: 'invalid_api_key' } },
      401,
    );
  }

  const token: ApiTokenItem = {
    id: Number(row.t_id),
    user_id: Number(row.t_user_id),
    key: String(row.t_key),
    name: String(row.t_name),
    status: Number(row.t_status),
    remain_quota: Number(row.t_remain_quota),
    used_quota: Number(row.t_used_quota),
    unlimited_quota: Number(row.t_unlimited_quota),
    expired_time: Number(row.t_expired_time),
    model_limits_enabled: Number(row.t_model_limits_enabled),
    model_limits: String(row.t_model_limits || ''),
    subnet: String(row.t_subnet || ''),
    group_name: String(row.t_group_name || ''),
    created_at: Number(row.t_created_at),
    accessed_at: Number(row.t_accessed_at),
  };

  const user: PublicUser = {
    id: Number(row.u_id),
    username: String(row.u_username),
    email: row.u_email ? String(row.u_email) : null,
    display_name: String(row.u_display_name || ''),
    role: String(row.u_role) as PublicUser['role'],
    status: Number(row.u_status),
    user_group: String(row.u_user_group || 'default'),
    quota: Number(row.u_quota),
    used_quota: Number(row.u_used_quota),
    request_count: Number(row.u_request_count),
    aff_code: row.u_aff_code ? String(row.u_aff_code) : null,
    aff_quota: Number(row.u_aff_quota),
    avatar_url: String(row.u_avatar_url || ''),
    created_at: Number(row.u_created_at),
  };

  if (user.status !== 1) {
    return c.json(
      { error: { message: 'Account is suspended.', type: 'permission_error', code: 'account_disabled' } },
      403,
    );
  }

  if (token.status !== 1) {
    return c.json(
      { error: { message: 'This API key is disabled or exhausted.', type: 'authentication_error', code: 'token_disabled' } },
      401,
    );
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (token.expired_time !== -1 && token.expired_time <= nowSec) {
    return c.json(
      { error: { message: 'This API key has expired.', type: 'authentication_error', code: 'token_expired' } },
      401,
    );
  }

  const clientIp = getClientIp(c);
  if (token.subnet && !isIpAllowed(clientIp, token.subnet)) {
    return c.json(
      { error: { message: `IP ${clientIp} is not allowed for this API key.`, type: 'permission_error', code: 'ip_not_allowed' } },
      403,
    );
  }

  if (token.unlimited_quota === 0 && token.remain_quota <= 0) {
    return c.json(
      { error: { message: 'API key quota exhausted.', type: 'insufficient_quota', code: 'token_quota_exhausted' } },
      402,
    );
  }

  if (user.quota <= 0) {
    return c.json(
      { error: { message: 'Insufficient account balance. Please top up at one.lazzor.com.', type: 'insufficient_quota', code: 'insufficient_quota' } },
      402,
    );
  }

  c.set('apiToken', token);
  c.set('tokenUser', user);
  await next();
}
