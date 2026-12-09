import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/worker/index';
import type { Env } from '../src/worker/env';
import { createTestD1Database, createTestKvNamespace } from './helpers/mock-d1';

function createTestEnv(): Env {
  return {
    DB: createTestD1Database(),
    CACHE_KV: createTestKvNamespace(),
    SESSION_SECRET: 'test-session-secret-for-vitest-at-least-32-chars',
  };
}

describe('commercial API gateway end-to-end worker routes', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('supports root setup, RBAC guard, referral registration, redemption codes, and affiliate commission', async () => {
    const app = createApp();
    const env = createTestEnv();

    // 1. Setup root admin
    const setupRes = await app.request(
      '/api/auth/setup',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          username: 'rootadmin',
          email: 'root@lazzor.com',
          password: 'Password123!',
        }),
      },
      env,
    );
    expect(setupRes.status).toBe(201);
    const setupJson = (await setupRes.json()) as {
      user: { id: number; role: string; aff_code: string };
      token: string;
      starterKey: string;
    };
    expect(setupJson.user.role).toBe('root');
    expect(setupJson.starterKey.startsWith('sk-lz-')).toBe(true);

    // Second setup attempt must be rejected
    const secondSetup = await app.request(
      '/api/auth/setup',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'hacker', email: 'x@x.com', password: 'Password123!' }),
      },
      env,
    );
    expect(secondSetup.status).toBe(403);

    // 2. Register normal user using root's aff_code
    const regRes = await app.request(
      '/api/auth/register',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          username: 'alice',
          email: 'alice@example.com',
          password: 'Password123!',
          affCode: setupJson.user.aff_code,
        }),
      },
      env,
    );
    expect(regRes.status).toBe(201);
    const regJson = (await regRes.json()) as { user: { id: number; quota: number }; token: string };
    // new_user_quota (100000) + invitee_reward_quota (100000) = 200000
    expect(regJson.user.quota).toBe(200_000);

    // 3. Normal user blocked from admin endpoints
    const forbiddenRes = await app.request(
      '/api/admin/users',
      { headers: { authorization: `Bearer ${regJson.token}` } },
      env,
    );
    expect(forbiddenRes.status).toBe(403);

    // 4. Admin generates redemption code ($10 = 5,000,000 quota)
    const genRes = await app.request(
      '/api/admin/redemptions',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${setupJson.token}`,
        },
        body: JSON.stringify({ name: '$10 Card', usd_amount: 10, count: 1 }),
      },
      env,
    );
    expect(genRes.status).toBe(201);
    const genJson = (await genRes.json()) as { codes: string[]; quota: number };
    expect(genJson.codes).toHaveLength(1);
    expect(genJson.quota).toBe(5_000_000);

    // 5. Alice redeems the code
    const redeemRes = await app.request(
      '/api/user/redeem',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${regJson.token}`,
        },
        body: JSON.stringify({ code: genJson.codes[0] }),
      },
      env,
    );
    expect(redeemRes.status).toBe(200);
    const redeemJson = (await redeemRes.json()) as { new_quota: number };
    expect(redeemJson.new_quota).toBe(5_200_000);

    // Re-redeeming same code must fail with 409
    const doubleRedeem = await app.request(
      '/api/user/redeem',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${regJson.token}`,
        },
        body: JSON.stringify({ code: genJson.codes[0] }),
      },
      env,
    );
    expect(doubleRedeem.status).toBe(409);

    // Inviter (root) got registration reward (250k) + 10% commission (500k)
    const affRes = await app.request(
      '/api/user/affiliate',
      { headers: { authorization: `Bearer ${setupJson.token}` } },
      env,
    );
    const affJson = (await affRes.json()) as { invited_count: number; aff_quota: number };
    expect(affJson.invited_count).toBe(1);
    expect(affJson.aff_quota).toBe(750_000);
  });

  it('relays /v1/chat/completions and Claude Code /v1/messages with failover and exact billing', async () => {
    const app = createApp();
    const env = createTestEnv();

    // Setup root
    const setupRes = await app.request(
      '/api/auth/setup',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'admin', email: 'a@b.com', password: 'Password123!' }),
      },
      env,
    );
    const { token: adminJwt } = (await setupRes.json()) as { token: string };

    // Register buyer & get buyer's auto-created sk-lz API key
    const regRes = await app.request(
      '/api/auth/register',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'buyer', email: 'buyer@test.com', password: 'Password123!' }),
      },
      env,
    );
    const { token: buyerJwt, user: buyerBefore } = (await regRes.json()) as {
      token: string;
      user: { quota: number };
    };
    const tokRes = await app.request(
      '/api/user/tokens',
      { headers: { authorization: `Bearer ${buyerJwt}` } },
      env,
    );
    const { tokens } = (await tokRes.json()) as { tokens: Array<{ key: string }> };
    const apiKey = tokens[0].key;

    // Create bad high-priority channel (returns 401 -> auto-ban) + good backup OpenAI channel
    await app.request(
      '/api/admin/channels',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
        body: JSON.stringify({
          name: 'Broken Primary',
          type: 'openai',
          base_url: 'https://bad.upstream.test',
          api_key: 'sk-bad',
          models: 'gpt-4o,claude-sonnet-4-6',
          priority: 100,
          auto_ban: 1,
        }),
      },
      env,
    );

    await app.request(
      '/api/admin/channels',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${adminJwt}` },
        body: JSON.stringify({
          name: 'Healthy Backup',
          type: 'openai',
          base_url: 'https://good.upstream.test',
          api_key: 'sk-good',
          models: 'gpt-4o,claude-sonnet-4-6',
          priority: 10,
          auto_ban: 1,
        }),
      },
      env,
    );

    // Mock upstream fetch
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('https://bad.upstream.test')) {
        return new Response(JSON.stringify({ error: { message: 'Invalid key' } }), { status: 401 });
      }
      return new Response(
        JSON.stringify({
          id: 'chatcmpl-ok',
          object: 'chat.completion',
          choices: [{ index: 0, message: { role: 'assistant', content: 'Pong!' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 100, completion_tokens: 50 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    // Test Claude Code /v1/messages endpoint (cross-protocol translated to OpenAI Healthy Backup!)
    const claudeRes = await app.request(
      '/v1/messages',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: 'claude-sonnet-4-6',
          max_tokens: 256,
          messages: [{ role: 'user', content: 'Ping' }],
        }),
      },
      env,
    );

    expect(claudeRes.status).toBe(200);
    const claudeJson = (await claudeRes.json()) as { type: string; content: Array<{ text: string }> };
    expect(claudeJson.type).toBe('message');
    expect(claudeJson.content[0].text).toBe('Pong!');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Test Claude Code count_tokens endpoint
    const countRes = await app.request(
      '/v1/messages/count_tokens',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': apiKey },
        body: JSON.stringify({ model: 'claude-sonnet-4-6', messages: [{ role: 'user', content: 'Hello' }] }),
      },
      env,
    );
    expect(countRes.status).toBe(200);
    const countJson = (await countRes.json()) as { input_tokens: number };
    expect(countJson.input_tokens).toBeGreaterThan(0);

    // Check buyer quota deducted accurately:
    // claude-sonnet-4-6 has model_ratio=1.5, completion_ratio=5.0, group=1.0
    // (100 + 50*5.0) * 1.5 = 350 * 1.5 = 525 quota
    const meRes = await app.request('/api/auth/me', { headers: { authorization: `Bearer ${buyerJwt}` } }, env);
    const meJson = (await meRes.json()) as { user: { quota: number; used_quota: number; request_count: number } };
    expect(meJson.user.used_quota).toBe(525);
    expect(meJson.user.quota).toBe(buyerBefore.quota - 525);
    expect(meJson.user.request_count).toBe(1);

    // Verify bad channel was auto-banned (status = 3)
    const channelsRes = await app.request(
      '/api/admin/channels',
      { headers: { authorization: `Bearer ${adminJwt}` } },
      env,
    );
    const { channels } = (await channelsRes.json()) as { channels: Array<{ name: string; status: number }> };
    const bad = channels.find((ch) => ch.name === 'Broken Primary');
    expect(bad?.status).toBe(3);
  });

  it('auto-bootstraps schema and default catalog on a blank D1 database', async () => {
    const app = createApp();
    const sqlite = new DatabaseSync(':memory:');
    const blankDb = {
      prepare(sql: string) {
        let bound: Array<string | number | bigint | Uint8Array | null> = [];
        return {
          bind(...vals: unknown[]) {
            bound = vals.map((v) => (v === undefined || v === null ? null : (v as string | number)));
            return this;
          },
          async first() {
            const row = sqlite.prepare(sql).get(...bound) as Record<string, unknown> | undefined;
            return row ? { ...row } : null;
          },
          async all() {
            const rows = sqlite.prepare(sql).all(...bound) as Array<Record<string, unknown>>;
            return { results: rows.map((r) => ({ ...r })), success: true, meta: {} };
          },
          async run() {
            const res = sqlite.prepare(sql).run(...bound);
            return { success: true, meta: { changes: Number(res.changes || 0), last_row_id: Number(res.lastInsertRowid || 0) } };
          },
        };
      },
      async batch(stmts: Array<{ run: () => Promise<unknown> }>) {
        const out = [];
        for (const s of stmts) out.push(await s.run());
        return out;
      },
    } as unknown as D1Database;

    const res = await app.request('/api/public/config', {}, { DB: blankDb });
    expect(res.status).toBe(200);
    const cfg = (await res.json()) as { needs_setup: boolean; site_name: string };
    expect(cfg.needs_setup).toBe(true);
    expect(cfg.site_name).toBe('One Lazzor');
  });
});
