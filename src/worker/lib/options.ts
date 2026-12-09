import type { PublicSiteConfig } from '../../shared/types';
import type { Env } from '../env';
import { randomBytesHex } from './crypto';

const OPTIONS_CACHE_KEY = 'one_lazzor:options_v1';
let memoryCache: { expiresAt: number; data: Record<string, string> } | null = null;

export async function getOptionsMap(env: Env): Promise<Record<string, string>> {
  const now = Date.now();
  if (memoryCache && memoryCache.expiresAt > now) {
    return memoryCache.data;
  }

  if (env.CACHE_KV) {
    try {
      const cached = await env.CACHE_KV.get<Record<string, string>>(OPTIONS_CACHE_KEY, 'json');
      if (cached) {
        memoryCache = { expiresAt: now + 15_000, data: cached };
        return cached;
      }
    } catch {
      // Fall through to D1
    }
  }

  const { results } = await env.DB.prepare('SELECT key, value FROM options').all<{
    key: string;
    value: string;
  }>();

  const map: Record<string, string> = {};
  for (const row of results) {
    map[row.key] = row.value;
  }

  memoryCache = { expiresAt: now + 15_000, data: map };
  if (env.CACHE_KV) {
    await env.CACHE_KV.put(OPTIONS_CACHE_KEY, JSON.stringify(map), { expirationTtl: 60 }).catch(() => {});
  }
  return map;
}

export async function invalidateOptionsCache(env: Env): Promise<void> {
  memoryCache = null;
  if (env.CACHE_KV) {
    await env.CACHE_KV.delete(OPTIONS_CACHE_KEY).catch(() => {});
  }
}

export async function setOptions(env: Env, updates: Record<string, string>): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  const statements = Object.entries(updates).map(([key, value]) =>
    env.DB.prepare(
      'INSERT INTO options (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
    ).bind(key, String(value), now),
  );

  if (statements.length > 0) {
    await env.DB.batch(statements);
    await invalidateOptionsCache(env);
  }
}

export async function resolveSessionSecret(env: Env): Promise<string> {
  if (env.SESSION_SECRET && env.SESSION_SECRET.trim().length >= 16) {
    return env.SESSION_SECRET.trim();
  }

  const opts = await getOptionsMap(env);
  if (opts._internal_session_secret && opts._internal_session_secret.length >= 32) {
    return opts._internal_session_secret;
  }

  const generated = randomBytesHex(32);
  await setOptions(env, { _internal_session_secret: generated });
  return generated;
}

export async function getPublicSiteConfig(env: Env): Promise<PublicSiteConfig> {
  const [opts, userCountRow] = await Promise.all([
    getOptionsMap(env),
    env.DB.prepare('SELECT COUNT(*) as cnt FROM users').first<{ cnt: number }>(),
  ]);

  const githubReady = opts.github_oauth_enabled === '1' && Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET);
  const googleReady = opts.google_oauth_enabled === '1' && Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
  const turnstileReady = opts.turnstile_enabled === '1' && Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY);

  return {
    site_name: opts.site_name || 'One Lazzor',
    site_subtitle: opts.site_subtitle || '商业级统一大模型 API 网关',
    announcement: opts.announcement || '',
    register_enabled: opts.register_enabled !== '0',
    email_register_enabled: opts.email_register_enabled !== '0',
    github_oauth_enabled: githubReady,
    google_oauth_enabled: googleReady,
    turnstile_enabled: turnstileReady,
    turnstile_site_key: turnstileReady ? env.TURNSTILE_SITE_KEY || '' : '',
    new_user_quota: Number(opts.new_user_quota || 100000),
    inviter_reward_quota: Number(opts.inviter_reward_quota || 250000),
    invitee_reward_quota: Number(opts.invitee_reward_quota || 100000),
    aff_commission_rate: Number(opts.aff_commission_rate || 0.1),
    quota_per_unit: Number(opts.quota_per_unit || 500000),
    cny_exchange_rate: Number(opts.cny_exchange_rate || 7.2),
    support_contact: opts.support_contact || 'cmai@lazzor.com',
    primary_domain: opts.primary_domain || 'https://one.lazzor.com',
    needs_setup: (userCountRow?.cnt || 0) === 0,
  };
}
