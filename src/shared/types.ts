export type UserRole = 'root' | 'admin' | 'user';

export interface PublicUser {
  id: number;
  username: string;
  email: string | null;
  display_name: string;
  role: UserRole;
  status: number;
  user_group: string;
  quota: number;
  used_quota: number;
  request_count: number;
  aff_code: string | null;
  aff_quota: number;
  avatar_url: string;
  created_at: number;
}

export interface ApiTokenItem {
  id: number;
  user_id: number;
  key: string;
  name: string;
  status: number;
  remain_quota: number;
  used_quota: number;
  unlimited_quota: number;
  expired_time: number;
  model_limits_enabled: number;
  model_limits: string;
  subnet: string;
  group_name: string;
  created_at: number;
  accessed_at: number;
}

export type ChannelType =
  | 'openai'
  | 'anthropic'
  | 'gemini'
  | 'deepseek'
  | 'azure'
  | 'openrouter'
  | 'openai_compatible';

export interface ChannelItem {
  id: number;
  name: string;
  type: ChannelType;
  base_url: string;
  api_key: string;
  models: string;
  model_mapping: string;
  groups: string;
  priority: number;
  weight: number;
  status: number;
  auto_ban: number;
  used_quota: number;
  response_time_ms: number;
  test_time: number;
  header_override: string;
  created_at: number;
  updated_at: number;
}

export interface ModelPriceItem {
  id: number;
  model_name: string;
  provider: string;
  billing_type: 'token' | 'per_call';
  model_ratio: number;
  completion_ratio: number;
  cache_read_ratio: number;
  fixed_price_usd: number;
  context_length: number;
  description: string;
  tags: string;
  enabled: number;
  sort_order: number;
}

export interface UserGroupItem {
  name: string;
  display_name: string;
  ratio: number;
  description: string;
  sort_order: number;
}

export interface RedemptionItem {
  id: number;
  code: string;
  name: string;
  quota: number;
  status: number;
  created_by: number;
  used_by: number | null;
  expired_at: number;
  created_at: number;
  used_at: number | null;
}

export interface LogItem {
  id: number;
  user_id: number;
  username: string;
  token_id: number | null;
  token_name: string;
  channel_id: number | null;
  channel_name: string;
  type: number;
  model_name: string;
  prompt_tokens: number;
  completion_tokens: number;
  cached_tokens: number;
  quota: number;
  latency_ms: number;
  ttft_ms: number;
  is_stream: number;
  client_ip: string;
  request_id: string;
  content: string;
  created_at: number;
}

export interface PublicSiteConfig {
  site_name: string;
  site_subtitle: string;
  announcement: string;
  register_enabled: boolean;
  email_register_enabled: boolean;
  github_oauth_enabled: boolean;
  google_oauth_enabled: boolean;
  turnstile_enabled: boolean;
  turnstile_site_key: string;
  new_user_quota: number;
  inviter_reward_quota: number;
  invitee_reward_quota: number;
  aff_commission_rate: number;
  quota_per_unit: number;
  cny_exchange_rate: number;
  support_contact: string;
  primary_domain: string;
  needs_setup: boolean;
}
