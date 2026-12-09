import { Hono } from 'hono';
import type { ModelPriceItem, UserGroupItem } from '../../shared/types';
import type { AppContext } from '../env';
import { getPublicSiteConfig } from '../lib/options';
import { channelSupportsModel } from '../relay/router';
import type { ChannelItem } from '../../shared/types';

export const publicRoutes = new Hono<AppContext>();

publicRoutes.get('/config', async (c) => {
  const config = await getPublicSiteConfig(c.env);
  return c.json(config);
});

publicRoutes.get('/models', async (c) => {
  const [{ results: models }, { results: groups }, { results: channels }] = await Promise.all([
    c.env.DB.prepare(
      `SELECT id, model_name, provider, billing_type, model_ratio, completion_ratio,
              cache_read_ratio, fixed_price_usd, context_length, description, tags, enabled, sort_order
       FROM model_prices
       WHERE enabled = 1
       ORDER BY sort_order ASC, id ASC`,
    ).all<ModelPriceItem>(),
    c.env.DB.prepare(
      'SELECT name, display_name, ratio, description, sort_order FROM user_groups ORDER BY sort_order ASC',
    ).all<UserGroupItem>(),
    c.env.DB.prepare(
      'SELECT id, models, model_mapping, groups FROM channels WHERE status = 1',
    ).all<ChannelItem>(),
  ]);

  const enriched = models.map((m) => {
    const activeChannels = channels.filter((ch) => channelSupportsModel(ch, m.model_name));
    return {
      ...m,
      available: activeChannels.length > 0,
      channel_count: activeChannels.length,
    };
  });

  return c.json({ models: enriched, groups });
});
