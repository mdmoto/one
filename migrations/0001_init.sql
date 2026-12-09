-- One Lazzor Commercial AI API Gateway Schema (Cloudflare D1 / SQLite)
-- Quota convention: 500,000 quota units = $1.00 USD

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  email TEXT UNIQUE,
  password_hash TEXT,
  display_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'user', -- 'root' | 'admin' | 'user'
  status INTEGER NOT NULL DEFAULT 1, -- 1 = active, 2 = disabled
  user_group TEXT NOT NULL DEFAULT 'default',
  quota INTEGER NOT NULL DEFAULT 0,
  used_quota INTEGER NOT NULL DEFAULT 0,
  request_count INTEGER NOT NULL DEFAULT 0,
  aff_code TEXT UNIQUE,
  inviter_id INTEGER,
  aff_quota INTEGER NOT NULL DEFAULT 0,
  github_id TEXT UNIQUE,
  google_id TEXT UNIQUE,
  avatar_url TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_aff_code ON users(aff_code);

CREATE TABLE IF NOT EXISTS tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  status INTEGER NOT NULL DEFAULT 1, -- 1 = enabled, 2 = disabled, 3 = expired, 4 = exhausted
  remain_quota INTEGER NOT NULL DEFAULT 0,
  used_quota INTEGER NOT NULL DEFAULT 0,
  unlimited_quota INTEGER NOT NULL DEFAULT 1,
  expired_time INTEGER NOT NULL DEFAULT -1, -- unix seconds, -1 = never
  model_limits_enabled INTEGER NOT NULL DEFAULT 0,
  model_limits TEXT NOT NULL DEFAULT '',
  subnet TEXT NOT NULL DEFAULT '',
  group_name TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  accessed_at INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_tokens_key ON tokens(key);
CREATE INDEX IF NOT EXISTS idx_tokens_user_id ON tokens(user_id);

CREATE TABLE IF NOT EXISTS channels (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  type TEXT NOT NULL, -- 'openai' | 'anthropic' | 'gemini' | 'deepseek' | 'azure' | 'openrouter' | 'openai_compatible'
  base_url TEXT NOT NULL,
  api_key TEXT NOT NULL,
  models TEXT NOT NULL DEFAULT '',
  model_mapping TEXT NOT NULL DEFAULT '{}',
  groups TEXT NOT NULL DEFAULT 'default',
  priority INTEGER NOT NULL DEFAULT 0,
  weight INTEGER NOT NULL DEFAULT 100,
  status INTEGER NOT NULL DEFAULT 1, -- 1 = enabled, 2 = manual disabled, 3 = auto disabled
  auto_ban INTEGER NOT NULL DEFAULT 1,
  used_quota INTEGER NOT NULL DEFAULT 0,
  response_time_ms INTEGER NOT NULL DEFAULT 0,
  test_time INTEGER NOT NULL DEFAULT 0,
  header_override TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_channels_status_priority ON channels(status, priority DESC);

CREATE TABLE IF NOT EXISTS model_prices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  model_name TEXT NOT NULL UNIQUE,
  provider TEXT NOT NULL,
  billing_type TEXT NOT NULL DEFAULT 'token', -- 'token' | 'per_call'
  model_ratio REAL NOT NULL DEFAULT 1.0,
  completion_ratio REAL NOT NULL DEFAULT 2.0,
  cache_read_ratio REAL NOT NULL DEFAULT 0.1,
  fixed_price_usd REAL NOT NULL DEFAULT 0,
  context_length INTEGER NOT NULL DEFAULT 128000,
  description TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 100
);

CREATE INDEX IF NOT EXISTS idx_model_prices_enabled ON model_prices(enabled, sort_order ASC);

CREATE TABLE IF NOT EXISTS user_groups (
  name TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  ratio REAL NOT NULL DEFAULT 1.0,
  description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS redemptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  quota INTEGER NOT NULL,
  status INTEGER NOT NULL DEFAULT 1, -- 1 = unused, 2 = used, 3 = voided
  created_by INTEGER NOT NULL,
  used_by INTEGER,
  expired_at INTEGER NOT NULL DEFAULT -1,
  created_at INTEGER NOT NULL,
  used_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_redemptions_code ON redemptions(code);
CREATE INDEX IF NOT EXISTS idx_redemptions_status ON redemptions(status, created_at DESC);

CREATE TABLE IF NOT EXISTS logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  username TEXT NOT NULL,
  token_id INTEGER,
  token_name TEXT NOT NULL DEFAULT '',
  channel_id INTEGER,
  channel_name TEXT NOT NULL DEFAULT '',
  type INTEGER NOT NULL, -- 1 = topup, 2 = consume, 3 = manage, 4 = system, 5 = error
  model_name TEXT NOT NULL DEFAULT '',
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  cached_tokens INTEGER NOT NULL DEFAULT 0,
  quota INTEGER NOT NULL DEFAULT 0,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  ttft_ms INTEGER NOT NULL DEFAULT 0,
  is_stream INTEGER NOT NULL DEFAULT 0,
  client_ip TEXT NOT NULL DEFAULT '',
  request_id TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_logs_user_created ON logs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_logs_type_created ON logs(type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_logs_created ON logs(created_at DESC);

CREATE TABLE IF NOT EXISTS options (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
