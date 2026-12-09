import { bindings, defineConfig } from 'cf/config';
import * as entrypoint from './src/worker/index.ts' with { type: 'cf-worker' };

export default defineConfig({
  worker: {
    name: 'one-lazzor',
    compatibilityDate: '2026-01-15',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint,
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*', '/v1/*', '/v1beta/*', '/health'],
    },
    domains: ['one.lazzor.com'],
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({ name: 'one_lazzor_db' }),
      CACHE_KV: bindings.kv(),
    },
  },
});
