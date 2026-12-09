import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { AppContext } from './env';
import { randomBytesHex } from './lib/crypto';
import { ensureSchemaReady } from './lib/schema-bootstrap';
import { requireApiToken } from './middleware/auth';
import { handleCountTokens, handleListModels, handleRelayRequest } from './relay/proxy';
import { adminRoutes } from './routes/admin';
import { authRoutes } from './routes/auth';
import { publicRoutes } from './routes/public';
import { userRoutes } from './routes/user';

export function createApp() {
  const app = new Hono<AppContext>();

  app.use('*', async (c, next) => {
    c.set('requestId', `req_${randomBytesHex(8)}`);
    const path = new URL(c.req.url).pathname;
    if (
      path === '/health' ||
      path.startsWith('/api/') ||
      path.startsWith('/v1/') ||
      path.startsWith('/v1beta/')
    ) {
      await ensureSchemaReady(c.env.DB);
    }
    await next();
  });

  app.use(
    '/v1/*',
    cors({
      origin: '*',
      allowMethods: ['GET', 'POST', 'OPTIONS'],
      allowHeaders: [
        'Content-Type',
        'Authorization',
        'x-api-key',
        'x-goog-api-key',
        'anthropic-version',
        'anthropic-beta',
      ],
    }),
  );

  app.use(
    '/v1beta/*',
    cors({
      origin: '*',
      allowMethods: ['GET', 'POST', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization', 'x-goog-api-key'],
    }),
  );

  app.get('/health', async (c) => {
    try {
      await c.env.DB.prepare('SELECT 1').first();
      return c.json({ ok: true, service: 'one-lazzor', domain: 'one.lazzor.com' });
    } catch (err) {
      return c.json(
        { ok: false, error: err instanceof Error ? err.message : 'Database unreachable' },
        500,
      );
    }
  });

  // Control plane APIs
  app.route('/api/public', publicRoutes);
  app.route('/api/auth', authRoutes);
  app.route('/api/user', userRoutes);
  app.route('/api/admin', adminRoutes);

  // Unified AI Gateway Endpoints
  app.use('/v1/*', requireApiToken);
  app.use('/v1beta/*', requireApiToken);

  app.get('/v1/models', handleListModels);
  app.post('/v1/chat/completions', (c) => handleRelayRequest(c, 'openai_chat'));
  app.post('/v1/responses', (c) => handleRelayRequest(c, 'openai_responses'));
  app.post('/v1/messages', (c) => handleRelayRequest(c, 'anthropic_messages'));
  app.post('/v1/messages/count_tokens', handleCountTokens);
  app.post('/v1/embeddings', (c) => handleRelayRequest(c, 'openai_embeddings'));
  app.post('/v1/images/generations', (c) => handleRelayRequest(c, 'openai_images'));
  app.post('/v1/audio/speech', (c) => handleRelayRequest(c, 'openai_audio_speech'));

  app.post('/v1beta/models/:modelAction', (c) => {
    const raw = c.req.param('modelAction') || '';
    const colonIdx = raw.indexOf(':');
    const modelName = colonIdx > 0 ? raw.slice(0, colonIdx) : raw;
    const baseAction = colonIdx > 0 ? raw.slice(colonIdx + 1) : 'generateContent';
    const alt = c.req.query('alt');
    const fullAction = alt ? `${baseAction}?alt=${alt}` : baseAction;
    return handleRelayRequest(c, 'gemini_native', modelName, fullAction);
  });

  // Unknown API or Relay routes return JSON 404
  app.all('/api/*', (c) => c.json({ error: { message: 'API route not found' } }, 404));
  app.all('/v1/*', (c) => c.json({ error: { message: 'Unsupported OpenAI/Anthropic relay endpoint' } }, 404));
  app.all('/v1beta/*', (c) => c.json({ error: { message: 'Unsupported Gemini relay endpoint' } }, 404));

  // Fallback to Cloudflare Static Assets (SPA)
  app.all('*', async (c) => {
    if (c.env.ASSETS) {
      return c.env.ASSETS.fetch(c.req.raw);
    }
    return c.text('One Lazzor API Gateway is running.', 200);
  });

  app.onError((err, c) => {
    console.error(
      JSON.stringify({
        message: 'Unhandled worker error',
        requestId: c.get('requestId'),
        error: err instanceof Error ? err.message : String(err),
      }),
    );
    return c.json(
      {
        error: {
          message: err instanceof Error ? err.message : 'Internal server error',
          request_id: c.get('requestId'),
        },
      },
      500,
    );
  });

  return app;
}

const app = createApp();
export default app;
