import type { ChannelItem, ModelPriceItem } from '../../shared/types';

export function parseCsvList(raw: string): string[] {
  return raw
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function parseModelMapping(raw: string): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string' && v.trim()) {
          out[k.trim()] = v.trim();
        }
      }
      return out;
    }
  } catch {
    // Ignore invalid JSON mapping
  }
  return {};
}

export function channelSupportsModel(channel: ChannelItem, requestedModel: string): boolean {
  const mapping = parseModelMapping(channel.model_mapping);
  if (mapping[requestedModel]) return true;

  const models = parseCsvList(channel.models);
  if (models.includes('*') || models.includes(requestedModel)) return true;

  // Strip vendor prefix like "openai/gpt-4o" -> "gpt-4o" when channel only lists base name
  const slashIdx = requestedModel.indexOf('/');
  if (slashIdx > 0) {
    const unprefixed = requestedModel.slice(slashIdx + 1);
    if (models.includes(unprefixed)) return true;
  }

  return false;
}

export function resolveUpstreamModel(channel: ChannelItem, requestedModel: string): string {
  const mapping = parseModelMapping(channel.model_mapping);
  if (mapping[requestedModel]) return mapping[requestedModel];
  return requestedModel;
}

export function pickChannelApiKey(channel: ChannelItem): string {
  const keys = channel.api_key
    .split(/[\n,]+/)
    .map((k) => k.trim())
    .filter(Boolean);
  if (keys.length === 0) return '';
  if (keys.length === 1) return keys[0];
  const idx = Math.floor(Math.random() * keys.length);
  return keys[idx];
}

function weightedShuffle<T extends { weight: number }>(items: T[]): T[] {
  const pool = [...items];
  const result: T[] = [];
  while (pool.length > 0) {
    const totalWeight = pool.reduce((sum, item) => sum + Math.max(1, item.weight || 1), 0);
    let ticket = Math.random() * totalWeight;
    let chosenIdx = pool.length - 1;
    for (let i = 0; i < pool.length; i += 1) {
      ticket -= Math.max(1, pool[i].weight || 1);
      if (ticket <= 0) {
        chosenIdx = i;
        break;
      }
    }
    result.push(pool[chosenIdx]);
    pool.splice(chosenIdx, 1);
  }
  return result;
}

export async function selectCandidateChannels(
  db: D1Database,
  requestedModel: string,
  userGroup: string,
): Promise<ChannelItem[]> {
  const { results } = await db
    .prepare(
      `SELECT id, name, type, base_url, api_key, models, model_mapping, groups,
              priority, weight, status, auto_ban, used_quota, response_time_ms,
              test_time, header_override, created_at, updated_at
       FROM channels
       WHERE status = 1
       ORDER BY priority DESC, id ASC`,
    )
    .all<ChannelItem>();

  const eligible = results.filter((ch) => {
    const allowedGroups = parseCsvList(ch.groups);
    if (allowedGroups.length > 0 && !allowedGroups.includes(userGroup) && !allowedGroups.includes('*')) {
      return false;
    }
    return channelSupportsModel(ch, requestedModel);
  });

  // Group by priority DESC, then weighted-shuffle inside each priority tier
  const tiers = new Map<number, ChannelItem[]>();
  for (const ch of eligible) {
    const list = tiers.get(ch.priority) || [];
    list.push(ch);
    tiers.set(ch.priority, list);
  }

  const orderedPriorities = Array.from(tiers.keys()).sort((a, b) => b - a);
  const finalCandidates: ChannelItem[] = [];
  for (const p of orderedPriorities) {
    finalCandidates.push(...weightedShuffle(tiers.get(p)!));
  }
  return finalCandidates;
}

export async function resolveModelPrice(
  db: D1Database,
  requestedModel: string,
): Promise<Pick<ModelPriceItem, 'billing_type' | 'model_ratio' | 'completion_ratio' | 'cache_read_ratio' | 'fixed_price_usd'>> {
  const exact = await db
    .prepare(
      `SELECT billing_type, model_ratio, completion_ratio, cache_read_ratio, fixed_price_usd
       FROM model_prices WHERE model_name = ? AND enabled = 1`,
    )
    .bind(requestedModel)
    .first<ModelPriceItem>();
  if (exact) return exact;

  // Match versioned model suffix like claude-sonnet-4-6-20260101 -> claude-sonnet-4-6
  const stripped = requestedModel.replace(/-\d{8}$/, '');
  if (stripped !== requestedModel) {
    const prefixMatch = await db
      .prepare(
        `SELECT billing_type, model_ratio, completion_ratio, cache_read_ratio, fixed_price_usd
         FROM model_prices WHERE model_name = ? AND enabled = 1`,
      )
      .bind(stripped)
      .first<ModelPriceItem>();
    if (prefixMatch) return prefixMatch;
  }

  // Safe default fallback ratio ($2.00 / $4.00 per 1M tokens)
  return {
    billing_type: 'token',
    model_ratio: 1.0,
    completion_ratio: 2.0,
    cache_read_ratio: 0.1,
    fixed_price_usd: 0,
  };
}

export async function resolveGroupRatio(db: D1Database, groupName: string): Promise<number> {
  const row = await db
    .prepare('SELECT ratio FROM user_groups WHERE name = ?')
    .bind(groupName)
    .first<{ ratio: number }>();
  return row ? Math.max(0.01, Number(row.ratio)) : 1.0;
}

export function defaultBaseUrlForType(type: ChannelItem['type']): string {
  switch (type) {
    case 'openai':
      return 'https://api.openai.com';
    case 'anthropic':
      return 'https://api.anthropic.com';
    case 'gemini':
      return 'https://generativelanguage.googleapis.com';
    case 'deepseek':
      return 'https://api.deepseek.com';
    case 'openrouter':
      return 'https://openrouter.ai/api';
    default:
      return 'https://api.openai.com';
  }
}

export function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}
