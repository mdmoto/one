const DDL_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    email TEXT UNIQUE,
    password_hash TEXT,
    display_name TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'user',
    status INTEGER NOT NULL DEFAULT 1,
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
  )`,
  'CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)',
  'CREATE INDEX IF NOT EXISTS idx_users_aff_code ON users(aff_code)',
  `CREATE TABLE IF NOT EXISTS tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    key TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    status INTEGER NOT NULL DEFAULT 1,
    remain_quota INTEGER NOT NULL DEFAULT 0,
    used_quota INTEGER NOT NULL DEFAULT 0,
    unlimited_quota INTEGER NOT NULL DEFAULT 1,
    expired_time INTEGER NOT NULL DEFAULT -1,
    model_limits_enabled INTEGER NOT NULL DEFAULT 0,
    model_limits TEXT NOT NULL DEFAULT '',
    subnet TEXT NOT NULL DEFAULT '',
    group_name TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    accessed_at INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  'CREATE INDEX IF NOT EXISTS idx_tokens_key ON tokens(key)',
  'CREATE INDEX IF NOT EXISTS idx_tokens_user_id ON tokens(user_id)',
  `CREATE TABLE IF NOT EXISTS channels (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    base_url TEXT NOT NULL,
    api_key TEXT NOT NULL,
    models TEXT NOT NULL DEFAULT '',
    model_mapping TEXT NOT NULL DEFAULT '{}',
    groups TEXT NOT NULL DEFAULT 'default',
    priority INTEGER NOT NULL DEFAULT 0,
    weight INTEGER NOT NULL DEFAULT 100,
    status INTEGER NOT NULL DEFAULT 1,
    auto_ban INTEGER NOT NULL DEFAULT 1,
    used_quota INTEGER NOT NULL DEFAULT 0,
    response_time_ms INTEGER NOT NULL DEFAULT 0,
    test_time INTEGER NOT NULL DEFAULT 0,
    header_override TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS idx_channels_status_priority ON channels(status, priority DESC)',
  `CREATE TABLE IF NOT EXISTS model_prices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    model_name TEXT NOT NULL UNIQUE,
    provider TEXT NOT NULL,
    billing_type TEXT NOT NULL DEFAULT 'token',
    model_ratio REAL NOT NULL DEFAULT 1.0,
    completion_ratio REAL NOT NULL DEFAULT 2.0,
    cache_read_ratio REAL NOT NULL DEFAULT 0.1,
    fixed_price_usd REAL NOT NULL DEFAULT 0,
    context_length INTEGER NOT NULL DEFAULT 128000,
    description TEXT NOT NULL DEFAULT '',
    tags TEXT NOT NULL DEFAULT '',
    enabled INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 100
  )`,
  'CREATE INDEX IF NOT EXISTS idx_model_prices_enabled ON model_prices(enabled, sort_order ASC)',
  `CREATE TABLE IF NOT EXISTS user_groups (
    name TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    ratio REAL NOT NULL DEFAULT 1.0,
    description TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS redemptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    quota INTEGER NOT NULL,
    status INTEGER NOT NULL DEFAULT 1,
    created_by INTEGER NOT NULL,
    used_by INTEGER,
    expired_at INTEGER NOT NULL DEFAULT -1,
    created_at INTEGER NOT NULL,
    used_at INTEGER
  )`,
  'CREATE INDEX IF NOT EXISTS idx_redemptions_code ON redemptions(code)',
  'CREATE INDEX IF NOT EXISTS idx_redemptions_status ON redemptions(status, created_at DESC)',
  `CREATE TABLE IF NOT EXISTS logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    username TEXT NOT NULL,
    token_id INTEGER,
    token_name TEXT NOT NULL DEFAULT '',
    channel_id INTEGER,
    channel_name TEXT NOT NULL DEFAULT '',
    type INTEGER NOT NULL,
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
  )`,
  'CREATE INDEX IF NOT EXISTS idx_logs_user_created ON logs(user_id, created_at DESC)',
  'CREATE INDEX IF NOT EXISTS idx_logs_type_created ON logs(type, created_at DESC)',
  'CREATE INDEX IF NOT EXISTS idx_logs_created ON logs(created_at DESC)',
  `CREATE TABLE IF NOT EXISTS options (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
];

const SEED_STATEMENTS = [
  `INSERT OR IGNORE INTO user_groups (name, display_name, ratio, description, sort_order) VALUES
    ('default', '标准用户', 1.0, '默认标准按量计费分组', 1),
    ('vip', 'VIP 会员', 0.85, '享受全站模型 85 折优惠费率', 2),
    ('svip', 'SVIP 尊享', 0.70, '高频商业用户专享 7 折与优先通道', 3),
    ('enterprise', '企业定制', 0.60, '大客户专属 6 折费率与独享高并发通道', 4)`,
  `INSERT OR IGNORE INTO options (key, value, updated_at) VALUES
    ('site_name', 'One Lazzor', strftime('%s','now')),
    ('site_subtitle', '商业级统一大模型 API 网关 · 全球边缘加速', strftime('%s','now')),
    ('announcement', 'One Lazzor 正式上线！全面支持 OpenAI / Anthropic Claude / Google Gemini / DeepSeek 统一接入，原生兼容 Claude Code 与 Codex CLI。', strftime('%s','now')),
    ('register_enabled', '1', strftime('%s','now')),
    ('email_register_enabled', '1', strftime('%s','now')),
    ('github_oauth_enabled', '0', strftime('%s','now')),
    ('google_oauth_enabled', '0', strftime('%s','now')),
    ('turnstile_enabled', '0', strftime('%s','now')),
    ('new_user_quota', '100000', strftime('%s','now')),
    ('inviter_reward_quota', '250000', strftime('%s','now')),
    ('invitee_reward_quota', '100000', strftime('%s','now')),
    ('aff_commission_rate', '0.10', strftime('%s','now')),
    ('quota_per_unit', '500000', strftime('%s','now')),
    ('cny_exchange_rate', '7.20', strftime('%s','now')),
    ('support_contact', 'cmai@lazzor.com', strftime('%s','now')),
    ('primary_domain', 'https://one.lazzor.com', strftime('%s','now'))`,
  `INSERT OR IGNORE INTO model_prices (model_name, provider, billing_type, model_ratio, completion_ratio, cache_read_ratio, fixed_price_usd, context_length, description, tags, enabled, sort_order) VALUES
    ('claude-opus-4-6', 'Anthropic', 'token', 7.5, 5.0, 0.1, 0, 200000, 'Anthropic 旗舰推理与编程模型，Claude Code 顶配推荐', 'code,reasoning,tools,vision', 1, 10),
    ('claude-sonnet-4-6', 'Anthropic', 'token', 1.5, 5.0, 0.1, 0, 200000, '编程、Agent 与长上下文主力均衡模型', 'code,reasoning,tools,vision', 1, 20),
    ('claude-haiku-4-5', 'Anthropic', 'token', 0.4, 5.0, 0.1, 0, 200000, '极速低成本 Claude 模型，适合高频轻量任务', 'chat,tools,vision', 1, 30),
    ('gpt-5', 'OpenAI', 'token', 0.625, 8.0, 0.1, 0, 400000, 'OpenAI 新一代通用与代码主力模型，支持 Responses API', 'code,reasoning,tools,vision', 1, 40),
    ('gpt-5-mini', 'OpenAI', 'token', 0.125, 8.0, 0.1, 0, 400000, '高性价比 GPT-5 轻量高速版本', 'chat,tools,vision', 1, 50),
    ('gpt-4o', 'OpenAI', 'token', 1.25, 4.0, 0.5, 0, 128000, '经典多模态全能模型', 'chat,vision,tools', 1, 60),
    ('gpt-4o-mini', 'OpenAI', 'token', 0.075, 4.0, 0.5, 0, 128000, '超低价高并发日常对话模型', 'chat,vision,tools', 1, 70),
    ('o3', 'OpenAI', 'token', 1.0, 4.0, 0.25, 0, 200000, '深度数学、科学及架构级推理模型', 'reasoning,code,tools', 1, 80),
    ('o4-mini', 'OpenAI', 'token', 0.55, 4.0, 0.25, 0, 200000, '快速数学与代码推理模型', 'reasoning,code,tools', 1, 90),
    ('gemini-2.5-pro', 'Google', 'token', 0.625, 8.0, 0.25, 0, 1000000, '百万上下文多模态旗舰模型', 'reasoning,code,vision,tools', 1, 100),
    ('gemini-2.5-flash', 'Google', 'token', 0.075, 4.0, 0.25, 0, 1000000, '百万上下文高吞吐极速模型', 'chat,vision,tools', 1, 110),
    ('deepseek-chat', 'DeepSeek', 'token', 0.135, 4.0, 0.25, 0, 64000, 'DeepSeek-V3 高性价比中文与编程对话模型', 'chat,code,tools', 1, 120),
    ('deepseek-reasoner', 'DeepSeek', 'token', 0.275, 4.0, 0.25, 0, 64000, 'DeepSeek-R1 深度思维链推理模型', 'reasoning,code', 1, 130),
    ('grok-3', 'xAI', 'token', 1.5, 5.0, 0.25, 0, 131072, 'xAI 实时知识与推理旗舰模型', 'chat,reasoning,tools', 1, 140),
    ('text-embedding-3-small', 'OpenAI', 'token', 0.01, 1.0, 1.0, 0, 8191, '轻量级向量检索嵌入模型', 'embedding', 1, 150),
    ('text-embedding-3-large', 'OpenAI', 'token', 0.065, 1.0, 1.0, 0, 8191, '高精度语义检索嵌入模型', 'embedding', 1, 160),
    ('gpt-image-1', 'OpenAI', 'per_call', 1.0, 1.0, 1.0, 0.04, 32000, '新一代文生图与图像编辑模型（按次计费）', 'image', 1, 170)`,
];

const initializedDbs = new WeakSet<D1Database>();
const inFlight = new WeakMap<D1Database, Promise<void>>();

/**
 * Ensures tables and default commercial catalog exist on fresh D1 instances
 * (even if deployed directly via Git integration before running `d1 migrations apply`).
 */
export async function ensureSchemaReady(db: D1Database): Promise<void> {
  if (initializedDbs.has(db)) return;

  const existingPromise = inFlight.get(db);
  if (existingPromise) return existingPromise;

  const task = (async () => {
    try {
      await db.prepare('SELECT 1 FROM options LIMIT 1').first();
      initializedDbs.add(db);
      return;
    } catch {
      // Fresh D1 without tables yet -> initialize schema & seeds idempotently
    }

    const statements = [...DDL_STATEMENTS, ...SEED_STATEMENTS].map((sql) => db.prepare(sql));
    await db.batch(statements);
    initializedDbs.add(db);
  })().finally(() => {
    inFlight.delete(db);
  });

  inFlight.set(db, task);
  return task;
}
