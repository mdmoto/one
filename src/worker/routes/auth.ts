import { Hono, type Context } from 'hono';
import type { PublicUser } from '../../shared/types';
import type { AppContext } from '../env';
import {
  constantTimeStringEqual,
  generateAffCode,
  generateApiKey,
  hashPassword,
  signJwt,
  verifyJwt,
  verifyPassword,
} from '../lib/crypto';
import { getOptionsMap, resolveSessionSecret } from '../lib/options';
import { checkRateLimit } from '../lib/rate-limit';
import { verifyTurnstileIfEnabled } from '../lib/turnstile';
import { SESSION_COOKIE_NAME, getClientIp, requireUser, resolveAuthUser } from '../middleware/auth';

export const authRoutes = new Hono<AppContext>();

function setSessionCookie(c: Context<AppContext>, jwtToken: string) {
  const url = new URL(c.req.url);
  const secureAttr = url.protocol === 'https:' ? '; Secure' : '';
  c.header(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(jwtToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 7}${secureAttr}`,
  );
}

function clearSessionCookie(c: Context<AppContext>) {
  c.header('Set-Cookie', `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

async function issueUserSession(c: Context<AppContext>, user: PublicUser) {
  const secret = await resolveSessionSecret(c.env);
  const token = await signJwt({ sub: user.id, role: user.role }, secret);
  setSessionCookie(c, token);
  return token;
}

async function loadPublicUserById(db: D1Database, userId: number): Promise<PublicUser | null> {
  return db
    .prepare(
      `SELECT id, username, email, display_name, role, status, user_group,
              quota, used_quota, request_count, aff_code, aff_quota, avatar_url, created_at
       FROM users WHERE id = ?`,
    )
    .bind(userId)
    .first<PublicUser>();
}

function sanitizeUsername(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);
}

async function ensureUniqueUsername(db: D1Database, base: string): Promise<string> {
  const clean = sanitizeUsername(base) || 'user';
  for (let i = 0; i < 10; i += 1) {
    const candidate = i === 0 ? clean : `${clean.slice(0, 22)}_${Math.floor(1000 + Math.random() * 9000)}`;
    const existing = await db.prepare('SELECT id FROM users WHERE username = ?').bind(candidate).first();
    if (!existing) return candidate;
  }
  return `user_${Date.now().toString(36)}`;
}

// First-time Root Admin Bootstrap (only succeeds when zero users exist)
authRoutes.post('/setup', async (c) => {
  const countRow = await c.env.DB.prepare('SELECT COUNT(*) as cnt FROM users').first<{ cnt: number }>();
  if ((countRow?.cnt || 0) > 0) {
    return c.json({ error: { message: '系统已完成初始化，请直接登录' } }, 403);
  }

  const body = (await c.req.json().catch(() => ({}))) as {
    username?: string;
    email?: string;
    password?: string;
    initSecret?: string;
  };

  if (c.env.ADMIN_INIT_SECRET && !(await constantTimeStringEqual(body.initSecret || '', c.env.ADMIN_INIT_SECRET))) {
    return c.json({ error: { message: '初始化密钥 ADMIN_INIT_SECRET 不正确' } }, 403);
  }

  const username = (body.username || 'root').trim().toLowerCase();
  const email = (body.email || '').trim().toLowerCase();
  const password = body.password || '';

  if (!/^[a-z0-9_-]{3,30}$/.test(username)) {
    return c.json({ error: { message: '用户名需为 3-30 位字母、数字、下划线或短横线' } }, 400);
  }
  if (!email || !email.includes('@')) {
    return c.json({ error: { message: '请输入有效的管理员邮箱' } }, 400);
  }
  if (password.length < 8) {
    return c.json({ error: { message: '管理员密码至少需要 8 位字符' } }, 400);
  }

  const passwordHash = await hashPassword(password);
  const nowSec = Math.floor(Date.now() / 1000);
  const affCode = generateAffCode();

  const res = await c.env.DB.prepare(
    `INSERT INTO users (
       username, email, password_hash, display_name, role, status, user_group,
       quota, used_quota, request_count, aff_code, aff_quota, created_at, updated_at
     ) VALUES (?, ?, ?, ?, 'root', 1, 'svip', 50000000, 0, 0, ?, 0, ?, ?)`,
  )
    .bind(username, email, passwordHash, 'Root Administrator', affCode, nowSec, nowSec)
    .run();

  const userId = Number(res.meta.last_row_id);
  const starterKey = generateApiKey();
  await c.env.DB.prepare(
    `INSERT INTO tokens (user_id, key, name, status, remain_quota, unlimited_quota, expired_time, created_at)
     VALUES (?, ?, 'Default Root Key', 1, 0, 1, -1, ?)`,
  )
    .bind(userId, starterKey, nowSec)
    .run();

  const user = await loadPublicUserById(c.env.DB, userId);
  if (!user) return c.json({ error: { message: '创建管理员失败' } }, 500);

  const token = await issueUserSession(c, user);
  return c.json({ user, token, starterKey }, 201);
});

authRoutes.post('/register', async (c) => {
  const clientIp = getClientIp(c);
  const rl = await checkRateLimit(c.env, `reg:${clientIp}`, 12, 600);
  if (!rl.allowed) {
    return c.json({ error: { message: '注册请求过于频繁，请稍后再试' } }, 429);
  }

  const opts = await getOptionsMap(c.env);
  if (opts.register_enabled === '0' || opts.email_register_enabled === '0') {
    return c.json({ error: { message: '当前暂未开放自主注册' } }, 403);
  }

  const body = (await c.req.json().catch(() => ({}))) as {
    username?: string;
    email?: string;
    password?: string;
    affCode?: string;
    turnstileToken?: string;
  };

  const ts = await verifyTurnstileIfEnabled(c.env, body.turnstileToken, clientIp);
  if (!ts.ok) {
    return c.json({ error: { message: ts.error || '人机验证失败' } }, 400);
  }

  const username = (body.username || '').trim().toLowerCase();
  const email = (body.email || '').trim().toLowerCase();
  const password = body.password || '';

  if (!/^[a-z0-9_-]{3,28}$/.test(username)) {
    return c.json({ error: { message: '用户名需为 3-28 位小写字母、数字、下划线或短横线' } }, 400);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return c.json({ error: { message: '请输入有效的电子邮箱地址' } }, 400);
  }
  if (password.length < 8) {
    return c.json({ error: { message: '密码长度至少为 8 位' } }, 400);
  }

  const existing = await c.env.DB.prepare('SELECT id FROM users WHERE username = ? OR email = ?')
    .bind(username, email)
    .first();
  if (existing) {
    return c.json({ error: { message: '用户名或邮箱已被注册' } }, 409);
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const baseQuota = Math.max(0, Number(opts.new_user_quota || 100000));
  const inviterReward = Math.max(0, Number(opts.inviter_reward_quota || 0));
  const inviteeReward = Math.max(0, Number(opts.invitee_reward_quota || 0));

  let inviterId: number | null = null;
  let inviterUsername = '';
  if (body.affCode && body.affCode.trim()) {
    const inviter = await c.env.DB.prepare('SELECT id, username FROM users WHERE aff_code = ? AND status = 1')
      .bind(body.affCode.trim().toUpperCase())
      .first<{ id: number; username: string }>();
    if (inviter) {
      inviterId = inviter.id;
      inviterUsername = inviter.username;
    }
  }

  const initialQuota = baseQuota + (inviterId ? inviteeReward : 0);
  const passwordHash = await hashPassword(password);
  const myAffCode = generateAffCode();

  const insertRes = await c.env.DB.prepare(
    `INSERT INTO users (
       username, email, password_hash, display_name, role, status, user_group,
       quota, used_quota, request_count, aff_code, inviter_id, aff_quota, created_at, updated_at
     ) VALUES (?, ?, ?, ?, 'user', 1, 'default', ?, 0, 0, ?, ?, 0, ?, ?)`,
  )
    .bind(username, email, passwordHash, username, initialQuota, myAffCode, inviterId, nowSec, nowSec)
    .run();

  const userId = Number(insertRes.meta.last_row_id);
  const statements: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `INSERT INTO tokens (user_id, key, name, status, remain_quota, unlimited_quota, expired_time, created_at)
       VALUES (?, ?, 'Default Key', 1, 0, 1, -1, ?)`,
    ).bind(userId, generateApiKey(), nowSec),
  ];

  if (initialQuota > 0) {
    statements.push(
      c.env.DB.prepare(
        `INSERT INTO logs (user_id, username, type, quota, client_ip, content, created_at)
         VALUES (?, ?, 1, ?, ?, ?, ?)`,
      ).bind(
        userId,
        username,
        initialQuota,
        clientIp,
        inviterId ? '新用户注册赠送 + 邀请奖励额度' : '新用户注册体验额度',
        nowSec,
      ),
    );
  }

  if (inviterId && inviterReward > 0) {
    statements.push(
      c.env.DB.prepare('UPDATE users SET quota = quota + ?, aff_quota = aff_quota + ?, updated_at = ? WHERE id = ?').bind(
        inviterReward,
        inviterReward,
        nowSec,
        inviterId,
      ),
      c.env.DB.prepare(
        `INSERT INTO logs (user_id, username, type, quota, client_ip, content, created_at)
         VALUES (?, ?, 1, ?, ?, ?, ?)`,
      ).bind(inviterId, inviterUsername, inviterReward, clientIp, `邀请新用户 ${username} 注册奖励`, nowSec),
    );
  }

  await c.env.DB.batch(statements);

  const user = await loadPublicUserById(c.env.DB, userId);
  if (!user) return c.json({ error: { message: '注册成功但加载用户失败' } }, 500);

  const token = await issueUserSession(c, user);
  return c.json({ user, token }, 201);
});

authRoutes.post('/login', async (c) => {
  const clientIp = getClientIp(c);
  const rl = await checkRateLimit(c.env, `login:${clientIp}`, 30, 300);
  if (!rl.allowed) {
    return c.json({ error: { message: '登录尝试次数过多，请 5 分钟后再试' } }, 429);
  }

  const body = (await c.req.json().catch(() => ({}))) as {
    identifier?: string;
    password?: string;
    turnstileToken?: string;
  };

  const ts = await verifyTurnstileIfEnabled(c.env, body.turnstileToken, clientIp);
  if (!ts.ok) {
    return c.json({ error: { message: ts.error || '人机验证失败' } }, 400);
  }

  const identifier = (body.identifier || '').trim().toLowerCase();
  const password = body.password || '';
  if (!identifier || !password) {
    return c.json({ error: { message: '请输入账号和密码' } }, 400);
  }

  const row = await c.env.DB.prepare(
    'SELECT id, password_hash, status FROM users WHERE username = ? OR email = ?',
  )
    .bind(identifier, identifier)
    .first<{ id: number; password_hash: string | null; status: number }>();

  if (!row || !row.password_hash) {
    return c.json({ error: { message: '账号或密码错误' } }, 401);
  }

  const valid = await verifyPassword(password, row.password_hash);
  if (!valid) {
    return c.json({ error: { message: '账号或密码错误' } }, 401);
  }

  if (row.status !== 1) {
    return c.json({ error: { message: '该账户已被封禁或停用，请联系管理员' } }, 403);
  }

  const user = await loadPublicUserById(c.env.DB, row.id);
  if (!user) return c.json({ error: { message: '用户不存在' } }, 404);

  const token = await issueUserSession(c, user);
  return c.json({ user, token });
});

authRoutes.post('/logout', (c) => {
  clearSessionCookie(c);
  return c.json({ ok: true });
});

authRoutes.get('/me', async (c) => {
  const user = await resolveAuthUser(c);
  if (!user) return c.json({ user: null });
  return c.json({ user });
});

authRoutes.put('/profile', requireUser, async (c) => {
  const user = c.get('authUser')!;
  const body = (await c.req.json().catch(() => ({}))) as {
    display_name?: string;
    current_password?: string;
    new_password?: string;
  };
  const nowSec = Math.floor(Date.now() / 1000);

  if (body.new_password) {
    if (body.new_password.length < 8) {
      return c.json({ error: { message: '新密码至少需要 8 位字符' } }, 400);
    }
    const row = await c.env.DB.prepare('SELECT password_hash FROM users WHERE id = ?')
      .bind(user.id)
      .first<{ password_hash: string | null }>();
    if (row?.password_hash) {
      const ok = await verifyPassword(body.current_password || '', row.password_hash);
      if (!ok) {
        return c.json({ error: { message: '当前密码验证失败' } }, 400);
      }
    }
    const newHash = await hashPassword(body.new_password);
    await c.env.DB.prepare('UPDATE users SET password_hash = ?, display_name = ?, updated_at = ? WHERE id = ?')
      .bind(newHash, (body.display_name ?? user.display_name).trim(), nowSec, user.id)
      .run();
  } else if (body.display_name !== undefined) {
    await c.env.DB.prepare('UPDATE users SET display_name = ?, updated_at = ? WHERE id = ?')
      .bind(body.display_name.trim().slice(0, 60), nowSec, user.id)
      .run();
  }

  const updated = await loadPublicUserById(c.env.DB, user.id);
  return c.json({ user: updated });
});

// ---------------- OAuth2 (GitHub & Google) ----------------

async function createOAuthStateCookie(c: Context<AppContext>, provider: 'github' | 'google', affCode: string) {
  const secret = await resolveSessionSecret(c.env);
  const stateJwt = await signJwt({ sub: 0, role: provider, purpose: affCode || '' }, secret, 600);
  const url = new URL(c.req.url);
  const secureAttr = url.protocol === 'https:' ? '; Secure' : '';
  c.header('Set-Cookie', `one_lazzor_oauth_state=${encodeURIComponent(stateJwt)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600${secureAttr}`);
  return stateJwt;
}

async function verifyOAuthState(c: Context<AppContext>, stateParam: string | undefined, expectedProvider: string) {
  if (!stateParam) return null;
  const cookieHeader = c.req.header('cookie') || '';
  const match = cookieHeader.match(/(?:^|;\s*)one_lazzor_oauth_state=([^;]+)/);
  if (!match || decodeURIComponent(match[1]) !== stateParam) return null;

  const secret = await resolveSessionSecret(c.env);
  const payload = await verifyJwt(stateParam, secret);
  if (!payload || payload.role !== expectedProvider) return null;
  return payload.purpose || '';
}

async function loginOrCreateOAuthUser(
  c: Context<AppContext>,
  params: {
    provider: 'github' | 'google';
    providerId: string;
    email: string | null;
    suggestedName: string;
    avatarUrl: string;
    affCode: string;
  },
) {
  const idColumn = params.provider === 'github' ? 'github_id' : 'google_id';
  const nowSec = Math.floor(Date.now() / 1000);
  const clientIp = getClientIp(c);

  let existing = await c.env.DB.prepare(`SELECT id, status FROM users WHERE ${idColumn} = ?`)
    .bind(params.providerId)
    .first<{ id: number; status: number }>();

  if (!existing && params.email) {
    const byEmail = await c.env.DB.prepare('SELECT id, status FROM users WHERE email = ?')
      .bind(params.email.toLowerCase())
      .first<{ id: number; status: number }>();
    if (byEmail) {
      await c.env.DB.prepare(`UPDATE users SET ${idColumn} = ?, avatar_url = CASE WHEN avatar_url = '' THEN ? ELSE avatar_url END, updated_at = ? WHERE id = ?`)
        .bind(params.providerId, params.avatarUrl, nowSec, byEmail.id)
        .run();
      existing = byEmail;
    }
  }

  if (existing) {
    if (existing.status !== 1) return { error: '账户已被停用' };
    const user = await loadPublicUserById(c.env.DB, existing.id);
    if (!user) return { error: '读取用户失败' };
    await issueUserSession(c, user);
    return { user };
  }

  const opts = await getOptionsMap(c.env);
  if (opts.register_enabled === '0') {
    return { error: '当前系统已关闭新用户注册' };
  }

  const username = await ensureUniqueUsername(c.env.DB, params.suggestedName);
  const baseQuota = Math.max(0, Number(opts.new_user_quota || 100000));
  const inviterReward = Math.max(0, Number(opts.inviter_reward_quota || 0));
  const inviteeReward = Math.max(0, Number(opts.invitee_reward_quota || 0));

  let inviterId: number | null = null;
  let inviterUsername = '';
  if (params.affCode) {
    const inviter = await c.env.DB.prepare('SELECT id, username FROM users WHERE aff_code = ? AND status = 1')
      .bind(params.affCode.toUpperCase())
      .first<{ id: number; username: string }>();
    if (inviter) {
      inviterId = inviter.id;
      inviterUsername = inviter.username;
    }
  }

  const initialQuota = baseQuota + (inviterId ? inviteeReward : 0);
  const insertRes = await c.env.DB.prepare(
    `INSERT INTO users (
       username, email, password_hash, display_name, role, status, user_group,
       quota, used_quota, request_count, aff_code, inviter_id, aff_quota, ${idColumn}, avatar_url, created_at, updated_at
     ) VALUES (?, ?, NULL, ?, 'user', 1, 'default', ?, 0, 0, ?, ?, 0, ?, ?, ?, ?)`,
  )
    .bind(
      username,
      params.email ? params.email.toLowerCase() : null,
      params.suggestedName || username,
      initialQuota,
      generateAffCode(),
      inviterId,
      params.providerId,
      params.avatarUrl,
      nowSec,
      nowSec,
    )
    .run();

  const userId = Number(insertRes.meta.last_row_id);
  const statements: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `INSERT INTO tokens (user_id, key, name, status, remain_quota, unlimited_quota, expired_time, created_at)
       VALUES (?, ?, 'Default Key', 1, 0, 1, -1, ?)`,
    ).bind(userId, generateApiKey(), nowSec),
  ];

  if (initialQuota > 0) {
    statements.push(
      c.env.DB.prepare(
        'INSERT INTO logs (user_id, username, type, quota, client_ip, content, created_at) VALUES (?, ?, 1, ?, ?, ?, ?)',
      ).bind(userId, username, initialQuota, clientIp, `${params.provider.toUpperCase()} OAuth 注册赠送`, nowSec),
    );
  }
  if (inviterId && inviterReward > 0) {
    statements.push(
      c.env.DB.prepare('UPDATE users SET quota = quota + ?, aff_quota = aff_quota + ?, updated_at = ? WHERE id = ?').bind(
        inviterReward,
        inviterReward,
        nowSec,
        inviterId,
      ),
      c.env.DB.prepare(
        'INSERT INTO logs (user_id, username, type, quota, client_ip, content, created_at) VALUES (?, ?, 1, ?, ?, ?, ?)',
      ).bind(inviterId, inviterUsername, inviterReward, clientIp, `邀请新用户 ${username} 注册奖励`, nowSec),
    );
  }
  await c.env.DB.batch(statements);

  const user = await loadPublicUserById(c.env.DB, userId);
  if (!user) return { error: '创建用户失败' };
  await issueUserSession(c, user);
  return { user };
}

authRoutes.get('/oauth/github', async (c) => {
  const opts = await getOptionsMap(c.env);
  if (opts.github_oauth_enabled !== '1' || !c.env.GITHUB_CLIENT_ID || !c.env.GITHUB_CLIENT_SECRET) {
    return c.redirect('/login?error=github_oauth_disabled');
  }
  const origin = new URL(c.req.url).origin;
  const state = await createOAuthStateCookie(c, 'github', c.req.query('aff') || '');
  const params = new URLSearchParams({
    client_id: c.env.GITHUB_CLIENT_ID,
    redirect_uri: `${origin}/api/auth/oauth/github/callback`,
    scope: 'read:user user:email',
    state,
  });
  return c.redirect(`https://github.com/login/oauth/authorize?${params.toString()}`);
});

authRoutes.get('/oauth/github/callback', async (c) => {
  const code = c.req.query('code');
  const affCode = await verifyOAuthState(c, c.req.query('state'), 'github');
  if (!code || affCode === null || !c.env.GITHUB_CLIENT_ID || !c.env.GITHUB_CLIENT_SECRET) {
    return c.redirect('/login?error=oauth_state_invalid');
  }

  const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      client_id: c.env.GITHUB_CLIENT_ID,
      client_secret: c.env.GITHUB_CLIENT_SECRET,
      code,
    }),
  });
  const tokenJson = (await tokenRes.json().catch(() => ({}))) as { access_token?: string };
  if (!tokenJson.access_token) {
    return c.redirect('/login?error=github_token_failed');
  }

  const ghHeaders = {
    authorization: `Bearer ${tokenJson.access_token}`,
    'user-agent': 'One-Lazzor-Gateway',
    accept: 'application/vnd.github+json',
  };
  const [profileRes, emailsRes] = await Promise.all([
    fetch('https://api.github.com/user', { headers: ghHeaders }),
    fetch('https://api.github.com/user/emails', { headers: ghHeaders }),
  ]);
  const profile = (await profileRes.json().catch(() => ({}))) as {
    id?: number;
    login?: string;
    name?: string;
    email?: string;
    avatar_url?: string;
  };
  if (!profile.id) return c.redirect('/login?error=github_profile_failed');

  let email: string | null = profile.email || null;
  if (!email && emailsRes.ok) {
    const emails = (await emailsRes.json().catch(() => [])) as Array<{
      email: string;
      primary: boolean;
      verified: boolean;
    }>;
    const primary = emails.find((e) => e.primary && e.verified) || emails.find((e) => e.verified);
    if (primary) email = primary.email;
  }

  const result = await loginOrCreateOAuthUser(c, {
    provider: 'github',
    providerId: String(profile.id),
    email,
    suggestedName: profile.login || profile.name || `gh_${profile.id}`,
    avatarUrl: profile.avatar_url || '',
    affCode,
  });

  if (result.error) {
    return c.redirect(`/login?error=${encodeURIComponent(result.error)}`);
  }
  return c.redirect('/console');
});

authRoutes.get('/oauth/google', async (c) => {
  const opts = await getOptionsMap(c.env);
  if (opts.google_oauth_enabled !== '1' || !c.env.GOOGLE_CLIENT_ID || !c.env.GOOGLE_CLIENT_SECRET) {
    return c.redirect('/login?error=google_oauth_disabled');
  }
  const origin = new URL(c.req.url).origin;
  const state = await createOAuthStateCookie(c, 'google', c.req.query('aff') || '');
  const params = new URLSearchParams({
    client_id: c.env.GOOGLE_CLIENT_ID,
    redirect_uri: `${origin}/api/auth/oauth/google/callback`,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });
  return c.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

authRoutes.get('/oauth/google/callback', async (c) => {
  const code = c.req.query('code');
  const affCode = await verifyOAuthState(c, c.req.query('state'), 'google');
  if (!code || affCode === null || !c.env.GOOGLE_CLIENT_ID || !c.env.GOOGLE_CLIENT_SECRET) {
    return c.redirect('/login?error=oauth_state_invalid');
  }

  const origin = new URL(c.req.url).origin;
  const form = new URLSearchParams({
    code,
    client_id: c.env.GOOGLE_CLIENT_ID,
    client_secret: c.env.GOOGLE_CLIENT_SECRET,
    redirect_uri: `${origin}/api/auth/oauth/google/callback`,
    grant_type: 'authorization_code',
  });

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: form,
  });
  const tokenJson = (await tokenRes.json().catch(() => ({}))) as { access_token?: string };
  if (!tokenJson.access_token) {
    return c.redirect('/login?error=google_token_failed');
  }

  const userRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { authorization: `Bearer ${tokenJson.access_token}` },
  });
  const profile = (await userRes.json().catch(() => ({}))) as {
    id?: string;
    email?: string;
    verified_email?: boolean;
    name?: string;
    picture?: string;
  };
  if (!profile.id) return c.redirect('/login?error=google_profile_failed');

  const result = await loginOrCreateOAuthUser(c, {
    provider: 'google',
    providerId: String(profile.id),
    email: profile.email || null,
    suggestedName: (profile.email ? profile.email.split('@')[0] : profile.name) || `gg_${profile.id}`,
    avatarUrl: profile.picture || '',
    affCode,
  });

  if (result.error) {
    return c.redirect(`/login?error=${encodeURIComponent(result.error)}`);
  }
  return c.redirect('/console');
});
