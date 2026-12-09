import { bindings, defineConfig } from 'cf/config';
import * as entrypoint from './src/worker/index.ts' with { type: 'cf-worker' };

export default defineConfig({
  worker: {
    name: 'one-lazzor',
    compatibilityDate: '2026-12-09',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint,
    observability: {
      enabled: true,
      logs: { enabled: true, headSamplingRate: 1 },
      traces: { enabled: true, headSamplingRate: 0.1 },
    },
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*', '/v1/*', '/v1beta/*', '/health'],
    },
    domains: ['one.lazzor.com'],
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({ id: 'e2a53626-15ca-4304-bda2-bb50e038de11', name: 'one_lazzor_db' }),
      CACHE_KV: bindings.kv({ id: 'e4325489b7b64fafa6ac13338308274a' }),
    },
  },
});
