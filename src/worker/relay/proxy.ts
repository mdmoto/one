import type { Context } from 'hono';
import { calculateFixedCallQuota, calculateTokenQuota } from '../../shared/billing';
import type { ApiTokenItem, ChannelItem, PublicUser } from '../../shared/types';
import type { AppContext } from '../env';
import { getClientIp } from '../middleware/auth';
import { checkRateLimit } from '../lib/rate-limit';
import {
  defaultBaseUrlForType,
  parseCsvList,
  parseModelMapping,
  pickChannelApiKey,
  resolveGroupRatio,
  resolveModelPrice,
  resolveUpstreamModel,
  selectCandidateChannels,
  trimTrailingSlash,
} from './router';
import {
  type ExtractedUsage,
  SseUsageTracker,
  estimatePayloadInputTokens,
  extractUsageFromJson,
} from './tokens-estimate';
import {
  anthropicResponseToOpenaiChat,
  anthropicToOpenaiChatRequest,
  createAnthropicToOpenaiStreamTransformer,
  createGeminiToOpenaiStreamTransformer,
  createOpenaiToAnthropicStreamTransformer,
  geminiResponseToOpenaiChat,
  openaiChatResponseToAnthropic,
  openaiChatResponseToResponses,
  openaiChatToAnthropicRequest,
  openaiChatToGeminiRequest,
  openaiResponsesToChatRequest,
} from './translate';

type ClientProtocol =
  | 'openai_chat'
  | 'openai_responses'
  | 'anthropic_messages'
  | 'gemini_native'
  | 'openai_embeddings'
  | 'openai_images'
  | 'openai_audio_speech';

function runInBackground(c: Context<AppContext>, task: Promise<unknown>): Promise<void> | void {
  try {
    c.executionCtx.waitUntil(task);
    return;
  } catch {
    return task.then(() => undefined);
  }
}

function parseJsonSafe(raw: string): Record<string, unknown> {
  try {
    const obj = JSON.parse(raw);
    return obj && typeof obj === 'object' ? (obj as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function readBoundedText(res: Response, maxBytes = 8192): Promise<string> {
  if (!res.body) return res.statusText || '';
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let out = '';
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      out += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return out.slice(0, maxBytes);
}

function buildErrorBody(protocol: ClientProtocol, message: string, code = 'gateway_error', type = 'api_error') {
  if (protocol === 'anthropic_messages') {
    return {
      type: 'error',
      error: { type, message },
    };
  }
  return {
    error: { message, type, code },
  };
}

function isTokenModelAllowed(token: ApiTokenItem, requestedModel: string): boolean {
  if (token.model_limits_enabled !== 1) return true;
  const allowed = parseCsvList(token.model_limits);
  if (allowed.length === 0 || allowed.includes('*')) return true;
  return allowed.includes(requestedModel);
}

function parseHeaderOverrides(channel: ChannelItem): Record<string, string> {
  const obj = parseJsonSafe(channel.header_override);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'string' && k.trim()) out[k.trim()] = v;
  }
  return out;
}

interface UpstreamCallPlan {
  url: string;
  headers: Record<string, string>;
  body: BodyInit;
  mode: 'passthrough' | 'openai_to_anthropic' | 'anthropic_to_openai' | 'openai_to_gemini' | 'responses_to_chat';
}

function buildUpstreamPlan(
  protocol: ClientProtocol,
  channel: ChannelItem,
  apiKey: string,
  upstreamModel: string,
  bodyObj: Record<string, unknown>,
  rawHeaders: Headers,
  geminiAction?: string,
): UpstreamCallPlan {
  const baseUrl = trimTrailingSlash(channel.base_url || defaultBaseUrlForType(channel.type));
  const overrides = parseHeaderOverrides(channel);

  const openaiBaseHeaders = (): Record<string, string> => ({
    'content-type': 'application/json',
    authorization: `Bearer ${apiKey}`,
    ...(channel.type === 'openrouter'
      ? { 'http-referer': 'https://one.lazzor.com', 'x-title': 'One Lazzor' }
      : {}),
    ...overrides,
  });

  const anthropicBaseHeaders = (): Record<string, string> => ({
    'content-type': 'application/json',
    'x-api-key': apiKey,
    'anthropic-version': rawHeaders.get('anthropic-version') || '2023-06-01',
    ...(rawHeaders.get('anthropic-beta') ? { 'anthropic-beta': rawHeaders.get('anthropic-beta')! } : {}),
    ...overrides,
  });

  if (protocol === 'openai_chat') {
    if (channel.type === 'anthropic') {
      return {
        url: `${baseUrl}/v1/messages`,
        headers: anthropicBaseHeaders(),
        body: JSON.stringify(openaiChatToAnthropicRequest(bodyObj, upstreamModel)),
        mode: 'openai_to_anthropic',
      };
    }

    if (channel.type === 'gemini') {
      const isStream = Boolean(bodyObj.stream);
      const action = isStream ? 'streamGenerateContent?alt=sse' : 'generateContent';
      return {
        url: `${baseUrl}/v1beta/models/${encodeURIComponent(upstreamModel)}:${action}`,
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': apiKey,
          ...overrides,
        },
        body: JSON.stringify(openaiChatToGeminiRequest(bodyObj)),
        mode: 'openai_to_gemini',
      };
    }

    if (channel.type === 'azure') {
      const apiVersion = overrides['api-version'] || '2025-01-01-preview';
      return {
        url: `${baseUrl}/openai/deployments/${encodeURIComponent(upstreamModel)}/chat/completions?api-version=${encodeURIComponent(apiVersion)}`,
        headers: {
          'content-type': 'application/json',
          'api-key': apiKey,
          ...overrides,
        },
        body: JSON.stringify({
          ...bodyObj,
          model: upstreamModel,
          ...(bodyObj.stream ? { stream_options: { include_usage: true } } : {}),
        }),
        mode: 'passthrough',
      };
    }

    return {
      url: `${baseUrl}/v1/chat/completions`,
      headers: openaiBaseHeaders(),
      body: JSON.stringify({
        ...bodyObj,
        model: upstreamModel,
        ...(bodyObj.stream && !bodyObj.stream_options ? { stream_options: { include_usage: true } } : {}),
      }),
      mode: 'passthrough',
    };
  }

  if (protocol === 'anthropic_messages') {
    if (channel.type === 'anthropic') {
      return {
        url: `${baseUrl}/v1/messages`,
        headers: anthropicBaseHeaders(),
        body: JSON.stringify({ ...bodyObj, model: upstreamModel }),
        mode: 'passthrough',
      };
    }

    return {
      url: `${baseUrl}/v1/chat/completions`,
      headers: openaiBaseHeaders(),
      body: JSON.stringify(anthropicToOpenaiChatRequest(bodyObj, upstreamModel)),
      mode: 'anthropic_to_openai',
    };
  }

  if (protocol === 'openai_responses') {
    if (channel.type === 'openai' || channel.type === 'openai_compatible') {
      return {
        url: `${baseUrl}/v1/responses`,
        headers: openaiBaseHeaders(),
        body: JSON.stringify({ ...bodyObj, model: upstreamModel }),
        mode: 'passthrough',
      };
    }

    // Fallback to chat completions on non-Responses channels
    const chatPayload = openaiResponsesToChatRequest(bodyObj, upstreamModel);
    return {
      url: `${baseUrl}/v1/chat/completions`,
      headers: openaiBaseHeaders(),
      body: JSON.stringify(chatPayload),
      mode: 'responses_to_chat',
    };
  }

  if (protocol === 'gemini_native') {
    const action = geminiAction || (bodyObj.stream ? 'streamGenerateContent?alt=sse' : 'generateContent');
    return {
      url: `${baseUrl}/v1beta/models/${encodeURIComponent(upstreamModel)}:${action}`,
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': apiKey,
        ...overrides,
      },
      body: JSON.stringify(bodyObj),
      mode: 'passthrough',
    };
  }

  if (protocol === 'openai_embeddings') {
    return {
      url: `${baseUrl}/v1/embeddings`,
      headers: openaiBaseHeaders(),
      body: JSON.stringify({ ...bodyObj, model: upstreamModel }),
      mode: 'passthrough',
    };
  }

  if (protocol === 'openai_images') {
    return {
      url: `${baseUrl}/v1/images/generations`,
      headers: openaiBaseHeaders(),
      body: JSON.stringify({ ...bodyObj, model: upstreamModel }),
      mode: 'passthrough',
    };
  }

  // openai_audio_speech
  return {
    url: `${baseUrl}/v1/audio/speech`,
    headers: openaiBaseHeaders(),
    body: JSON.stringify({ ...bodyObj, model: upstreamModel }),
    mode: 'passthrough',
  };
}

async function settleConsumption(
  c: Context<AppContext>,
  params: {
    user: PublicUser;
    token: ApiTokenItem;
    channel: ChannelItem;
    modelName: string;
    billingType: 'token' | 'per_call';
    modelRatio: number;
    completionRatio: number;
    cacheReadRatio: number;
    fixedPriceUsd: number;
    groupRatio: number;
    reservedQuota: number;
    usage: ExtractedUsage;
    latencyMs: number;
    ttftMs: number;
    isStream: boolean;
    clientIp: string;
  },
) {
  const actualQuota =
    params.billingType === 'per_call'
      ? calculateFixedCallQuota(params.fixedPriceUsd, params.groupRatio)
      : calculateTokenQuota({
          uncachedPromptTokens: params.usage.uncachedPromptTokens,
          cachedReadTokens: params.usage.cachedReadTokens,
          cacheCreationTokens: params.usage.cacheCreationTokens,
          completionTokens: params.usage.completionTokens,
          modelRatio: params.modelRatio,
          completionRatio: params.completionRatio,
          cacheReadRatio: params.cacheReadRatio,
          groupRatio: params.groupRatio,
        });

  const delta = actualQuota - params.reservedQuota;
  const nowSec = Math.floor(Date.now() / 1000);
  const totalPrompt =
    params.usage.uncachedPromptTokens + params.usage.cachedReadTokens + params.usage.cacheCreationTokens;

  const statements: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `UPDATE users
       SET quota = MAX(0, quota - ?),
           used_quota = used_quota + ?,
           request_count = request_count + 1,
           updated_at = ?
       WHERE id = ?`,
    ).bind(delta, actualQuota, nowSec, params.user.id),
    c.env.DB.prepare(
      `UPDATE tokens
       SET used_quota = used_quota + ?,
           remain_quota = CASE WHEN unlimited_quota = 1 THEN remain_quota ELSE MAX(0, remain_quota - ?) END,
           status = CASE WHEN unlimited_quota = 0 AND remain_quota - ? <= 0 THEN 4 ELSE status END,
           accessed_at = ?
       WHERE id = ?`,
    ).bind(actualQuota, actualQuota, actualQuota, nowSec, params.token.id),
    c.env.DB.prepare(
      'UPDATE channels SET used_quota = used_quota + ?, response_time_ms = ?, updated_at = ? WHERE id = ?',
    ).bind(actualQuota, params.latencyMs, nowSec, params.channel.id),
    c.env.DB.prepare(
      `INSERT INTO logs (
         user_id, username, token_id, token_name, channel_id, channel_name,
         type, model_name, prompt_tokens, completion_tokens, cached_tokens,
         quota, latency_ms, ttft_ms, is_stream, client_ip, request_id, content, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, 2, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      params.user.id,
      params.user.username,
      params.token.id,
      params.token.name,
      params.channel.id,
      params.channel.name,
      params.modelName,
      totalPrompt,
      params.usage.completionTokens,
      params.usage.cachedReadTokens,
      actualQuota,
      params.latencyMs,
      params.ttftMs,
      params.isStream ? 1 : 0,
      params.clientIp,
      c.get('requestId'),
      `倍率 ${params.modelRatio}×${params.completionRatio} (分组 ${params.groupRatio})`,
      nowSec,
    ),
  ];

  await c.env.DB.batch(statements);
}

export async function handleListModels(c: Context<AppContext>) {
  const user = c.get('tokenUser');
  const token = c.get('apiToken');
  if (!user || !token) {
    return c.json({ error: { message: 'Unauthorized', type: 'authentication_error' } }, 401);
  }
  const effectiveGroup = token.group_name || user.user_group || 'default';

  const [{ results: channels }, { results: catalog }] = await Promise.all([
    c.env.DB.prepare('SELECT models, model_mapping, groups FROM channels WHERE status = 1').all<
      Pick<ChannelItem, 'models' | 'model_mapping' | 'groups'>
    >(),
    c.env.DB.prepare('SELECT model_name, provider FROM model_prices WHERE enabled = 1 ORDER BY sort_order ASC').all<{
      model_name: string;
      provider: string;
    }>(),
  ]);

  const providerMap = new Map<string, string>();
  for (const row of catalog) {
    providerMap.set(row.model_name, row.provider.toLowerCase());
  }

  const available = new Set<string>();
  let wildcardChannel = false;

  for (const ch of channels) {
    const groups = parseCsvList(ch.groups);
    if (groups.length > 0 && !groups.includes(effectiveGroup) && !groups.includes('*')) continue;

    for (const m of parseCsvList(ch.models)) {
      if (m === '*') wildcardChannel = true;
      else available.add(m);
    }
    for (const alias of Object.keys(parseModelMapping(ch.model_mapping))) {
      available.add(alias);
    }
  }

  if (wildcardChannel || channels.length === 0) {
    for (const row of catalog) available.add(row.model_name);
  }

  const modelsList = Array.from(available)
    .filter((m) => isTokenModelAllowed(token, m))
    .map((id) => ({
      id,
      object: 'model',
      created: 1735689600,
      owned_by: providerMap.get(id) || 'one-lazzor',
    }));

  return c.json({ object: 'list', data: modelsList });
}

export async function handleCountTokens(c: Context<AppContext>) {
  const token = c.get('apiToken');
  if (!token) {
    return c.json(buildErrorBody('anthropic_messages', 'Unauthorized', 'unauthorized', 'authentication_error'), 401);
  }
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const model = String(body.model || 'claude-sonnet-4-6');

  if (!isTokenModelAllowed(token, model)) {
    return c.json(buildErrorBody('anthropic_messages', `Model ${model} is not permitted for this API key.`, 'model_not_allowed', 'permission_error'), 403);
  }

  const inputTokens = estimatePayloadInputTokens({
    system: body.system,
    messages: body.messages,
    tools: body.tools,
  });

  return c.json({ input_tokens: inputTokens });
}

export async function handleRelayRequest(
  c: Context<AppContext>,
  protocol: ClientProtocol,
  explicitModel?: string,
  geminiAction?: string,
) {
  const user = c.get('tokenUser');
  const token = c.get('apiToken');
  if (!user || !token) {
    return c.json(buildErrorBody(protocol, 'Unauthorized', 'unauthorized', 'authentication_error'), 401);
  }
  const clientIp = getClientIp(c);

  const rl = await checkRateLimit(c.env, `api:${token.id}`, 180, 60);
  if (!rl.allowed) {
    return c.json(buildErrorBody(protocol, 'Rate limit exceeded for API key.', 'rate_limit_exceeded', 'rate_limit_error'), 429);
  }

  const bodyObj = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!bodyObj || typeof bodyObj !== 'object') {
    return c.json(buildErrorBody(protocol, 'Invalid JSON request body.', 'invalid_json', 'invalid_request_error'), 400);
  }

  const requestedModel = (explicitModel || String(bodyObj.model || '')).trim();
  if (!requestedModel) {
    return c.json(buildErrorBody(protocol, 'Missing required field: model.', 'missing_model', 'invalid_request_error'), 400);
  }

  if (!isTokenModelAllowed(token, requestedModel)) {
    return c.json(
      buildErrorBody(protocol, `Model "${requestedModel}" is not allowed by this API key.`, 'model_not_allowed', 'permission_error'),
      403,
    );
  }

  const effectiveGroup = token.group_name || user.user_group || 'default';
  const [candidates, price, groupRatio] = await Promise.all([
    selectCandidateChannels(c.env.DB, requestedModel, effectiveGroup),
    resolveModelPrice(c.env.DB, requestedModel),
    resolveGroupRatio(c.env.DB, effectiveGroup),
  ]);

  if (candidates.length === 0) {
    return c.json(
      buildErrorBody(protocol, `No active upstream channel available for model "${requestedModel}" in group "${effectiveGroup}".`, 'model_not_available', 'api_error'),
      503,
    );
  }

  const isStream =
    Boolean(bodyObj.stream) ||
    (protocol === 'gemini_native' && Boolean(geminiAction?.startsWith('streamGenerateContent')));

  const estimatedInputTokens = estimatePayloadInputTokens(bodyObj);
  const reserveQuota =
    price.billing_type === 'per_call'
      ? Math.min(user.quota, Math.max(1, calculateFixedCallQuota(price.fixed_price_usd, groupRatio)))
      : Math.min(
          user.quota,
          Math.max(
            1,
            calculateTokenQuota({
              uncachedPromptTokens: estimatedInputTokens,
              completionTokens: 0,
              modelRatio: price.model_ratio,
              completionRatio: price.completion_ratio,
              cacheReadRatio: price.cache_read_ratio,
              groupRatio,
            }),
          ),
        );

  const reserveResult = await c.env.DB.prepare('UPDATE users SET quota = quota - ? WHERE id = ? AND quota >= ?')
    .bind(reserveQuota, user.id, reserveQuota)
    .run();

  if ((reserveResult.meta.changes || 0) === 0) {
    return c.json(
      buildErrorBody(protocol, 'Insufficient account quota.', 'insufficient_quota', 'insufficient_quota'),
      402,
    );
  }

  const maxAttempts = Math.min(3, candidates.length);
  let lastErrorStatus = 502;
  let lastErrorText = 'All upstream channels failed.';

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const channel = candidates[attempt];
    const apiKey = pickChannelApiKey(channel);
    if (!apiKey) continue;

    const upstreamModel = resolveUpstreamModel(channel, requestedModel);
    const plan = buildUpstreamPlan(
      protocol,
      channel,
      apiKey,
      upstreamModel,
      bodyObj,
      c.req.raw.headers,
      geminiAction,
    );

    const startedAt = Date.now();
    try {
      const upstreamRes = await fetch(plan.url, {
        method: 'POST',
        headers: plan.headers,
        body: plan.body,
      });

      if (!upstreamRes.ok) {
        lastErrorStatus = upstreamRes.status;
        lastErrorText = await readBoundedText(upstreamRes, 4096).catch(() => upstreamRes.statusText);
        if (channel.auto_ban === 1 && (upstreamRes.status === 401 || upstreamRes.status === 402)) {
          const nowSec = Math.floor(Date.now() / 1000);
          void runInBackground(
            c,
            c.env.DB.prepare('UPDATE channels SET status = 3, updated_at = ? WHERE id = ?')
              .bind(nowSec, channel.id)
              .run(),
          );
        }
        // Retry next channel on transient or auth failures
        if (upstreamRes.status >= 400 && attempt < maxAttempts - 1) {
          continue;
        }
        break;
      }

      // Binary audio pass-through
      if (protocol === 'openai_audio_speech') {
        const buf = await upstreamRes.arrayBuffer();
        const latencyMs = Date.now() - startedAt;
        const usage: ExtractedUsage = {
          uncachedPromptTokens: estimatePayloadInputTokens(bodyObj.input || ''),
          cachedReadTokens: 0,
          cacheCreationTokens: 0,
          completionTokens: 0,
        };
        const settleTask = settleConsumption(c, {
          user,
          token,
          channel,
          modelName: requestedModel,
          billingType: price.billing_type,
          modelRatio: price.model_ratio,
          completionRatio: price.completion_ratio,
          cacheReadRatio: price.cache_read_ratio,
          fixedPriceUsd: price.fixed_price_usd,
          groupRatio,
          reservedQuota: reserveQuota,
          usage,
          latencyMs,
          ttftMs: latencyMs,
          isStream: false,
          clientIp,
        });
        await runInBackground(c, settleTask);
        return new Response(buf, {
          status: 200,
          headers: {
            'content-type': upstreamRes.headers.get('content-type') || 'audio/mpeg',
            'x-one-lazzor-request-id': c.get('requestId'),
          },
        });
      }

      // Streaming response
      if (isStream && upstreamRes.body) {
        let outputStream: ReadableStream<Uint8Array> = upstreamRes.body;
        if (plan.mode === 'openai_to_anthropic') {
          outputStream = outputStream.pipeThrough(createAnthropicToOpenaiStreamTransformer(requestedModel));
        } else if (plan.mode === 'anthropic_to_openai') {
          outputStream = outputStream.pipeThrough(createOpenaiToAnthropicStreamTransformer(requestedModel));
        } else if (plan.mode === 'openai_to_gemini') {
          outputStream = outputStream.pipeThrough(createGeminiToOpenaiStreamTransformer(requestedModel));
        }

        const tracker = new SseUsageTracker();
        const decoder = new TextDecoder();
        let ttftMs = 0;

        let settleResolve!: () => void;
        const settleDone = new Promise<void>((resolve) => {
          settleResolve = resolve;
        });
        void runInBackground(c, settleDone);

        const meteringTransform = new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, controller) {
            if (ttftMs === 0) ttftMs = Date.now() - startedAt;
            tracker.feedChunk(decoder.decode(chunk, { stream: true }));
            controller.enqueue(chunk);
          },
          async flush() {
            try {
              const latencyMs = Date.now() - startedAt;
              const usage = tracker.finalize(estimatedInputTokens);
              await settleConsumption(c, {
                user,
                token,
                channel,
                modelName: requestedModel,
                billingType: price.billing_type,
                modelRatio: price.model_ratio,
                completionRatio: price.completion_ratio,
                cacheReadRatio: price.cache_read_ratio,
                fixedPriceUsd: price.fixed_price_usd,
                groupRatio,
                reservedQuota: reserveQuota,
                usage,
                latencyMs,
                ttftMs: ttftMs || latencyMs,
                isStream: true,
                clientIp,
              });
            } finally {
              settleResolve();
            }
          },
        });

        const meteredStream = outputStream.pipeThrough(meteringTransform);
        return new Response(meteredStream, {
          status: 200,
          headers: {
            'content-type': 'text/event-stream; charset=utf-8',
            'cache-control': 'no-cache, no-transform',
            connection: 'keep-alive',
            'x-one-lazzor-request-id': c.get('requestId'),
          },
        });
      }

      // Non-streaming JSON response
      const rawJson = (await upstreamRes.json()) as Record<string, unknown>;
      const latencyMs = Date.now() - startedAt;

      let responseJson = rawJson;
      if (plan.mode === 'openai_to_anthropic') {
        responseJson = anthropicResponseToOpenaiChat(rawJson, requestedModel);
      } else if (plan.mode === 'anthropic_to_openai') {
        responseJson = openaiChatResponseToAnthropic(rawJson, requestedModel);
      } else if (plan.mode === 'openai_to_gemini') {
        responseJson = geminiResponseToOpenaiChat(rawJson, requestedModel);
      } else if (plan.mode === 'responses_to_chat') {
        responseJson = openaiChatResponseToResponses(rawJson, requestedModel);
      }

      const usage =
        extractUsageFromJson(rawJson) ||
        extractUsageFromJson(responseJson) || {
          uncachedPromptTokens: estimatedInputTokens,
          cachedReadTokens: 0,
          cacheCreationTokens: 0,
          completionTokens: estimatePayloadInputTokens(responseJson),
        };

      const settleTask = settleConsumption(c, {
        user,
        token,
        channel,
        modelName: requestedModel,
        billingType: price.billing_type,
        modelRatio: price.model_ratio,
        completionRatio: price.completion_ratio,
        cacheReadRatio: price.cache_read_ratio,
        fixedPriceUsd: price.fixed_price_usd,
        groupRatio,
        reservedQuota: reserveQuota,
        usage,
        latencyMs,
        ttftMs: latencyMs,
        isStream: false,
        clientIp,
      });
      await runInBackground(c, settleTask);

      return c.json(responseJson, 200, {
        'x-one-lazzor-request-id': c.get('requestId'),
      });
    } catch (err) {
      lastErrorStatus = 502;
      lastErrorText = err instanceof Error ? err.message : 'Upstream network failure';
    }
  }

  // Refund reserved quota & log error when all candidate channels fail
  const nowSec = Math.floor(Date.now() / 1000);
  const refundTask = c.env.DB.batch([
    c.env.DB.prepare('UPDATE users SET quota = quota + ? WHERE id = ?').bind(reserveQuota, user.id),
    c.env.DB.prepare(
      `INSERT INTO logs (
         user_id, username, token_id, token_name, channel_id, channel_name,
         type, model_name, quota, client_ip, request_id, content, created_at
       ) VALUES (?, ?, ?, ?, NULL, '', 5, ?, 0, ?, ?, ?, ?)`,
    ).bind(
      user.id,
      user.username,
      token.id,
      token.name,
      requestedModel,
      clientIp,
      c.get('requestId'),
      `Upstream ${lastErrorStatus}: ${lastErrorText.slice(0, 300)}`,
      nowSec,
    ),
  ]);
  await runInBackground(c, refundTask);

  // Forward upstream JSON error cleanly if parseable
  try {
    const parsedErr = JSON.parse(lastErrorText);
    if (parsedErr && typeof parsedErr === 'object') {
      return c.json(parsedErr, lastErrorStatus as 400 | 401 | 403 | 429 | 500 | 502 | 503);
    }
  } catch {
    // Plain text upstream error
  }
  return c.json(
    buildErrorBody(protocol, lastErrorText.slice(0, 500), 'upstream_error', 'api_error'),
    (lastErrorStatus >= 400 && lastErrorStatus < 600 ? lastErrorStatus : 502) as 400 | 401 | 403 | 429 | 500 | 502 | 503,
  );
}
