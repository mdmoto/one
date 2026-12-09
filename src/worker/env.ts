import type { ApiTokenItem, PublicUser } from '../shared/types';

export interface Env {
  DB: D1Database;
  CACHE_KV?: KVNamespace;
  ASSETS?: Fetcher;
  SESSION_SECRET?: string;
  ADMIN_INIT_SECRET?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
}

export interface AuthSession {
  userId: number;
  role: string;
}

export interface Variables {
  requestId: string;
  authUser?: PublicUser;
  apiToken?: ApiTokenItem;
  tokenUser?: PublicUser;
}

export type AppContext = {
  Bindings: Env;
  Variables: Variables;
};
