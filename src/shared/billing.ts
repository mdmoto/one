export const QUOTA_PER_USD = 500_000;

export interface TokenBillingInput {
  uncachedPromptTokens: number;
  cachedReadTokens?: number;
  cacheCreationTokens?: number;
  completionTokens: number;
  modelRatio: number;
  completionRatio: number;
  cacheReadRatio?: number;
  groupRatio?: number;
}

/**
 * Converts USD per 1M input tokens into New-API compatible model_ratio.
 * Since 1 USD = 500,000 quota, 1M input tokens at model_ratio R costs 2 * R USD.
 */
export function modelRatioFromUsdPerMillion(usdPerMillion: number): number {
  if (!Number.isFinite(usdPerMillion) || usdPerMillion < 0) return 0;
  return Number((usdPerMillion / 2).toFixed(6));
}

export function usdPerMillionFromModelRatio(modelRatio: number): number {
  if (!Number.isFinite(modelRatio) || modelRatio < 0) return 0;
  return Number((modelRatio * 2).toFixed(4));
}

export function calculateTokenQuota(input: TokenBillingInput): number {
  const uncachedPrompt = Math.max(0, input.uncachedPromptTokens || 0);
  const cachedRead = Math.max(0, input.cachedReadTokens || 0);
  const cacheCreate = Math.max(0, input.cacheCreationTokens || 0);
  const completion = Math.max(0, input.completionTokens || 0);
  const modelRatio = Math.max(0, input.modelRatio);
  const completionRatio = Math.max(0, input.completionRatio);
  const cacheReadRatio = Math.max(0, input.cacheReadRatio ?? 0.1);
  const groupRatio = Math.max(0, input.groupRatio ?? 1.0);

  const totalTokens = uncachedPrompt + cachedRead + cacheCreate + completion;
  if (totalTokens === 0) return 0;

  const weightedUnits =
    uncachedPrompt +
    cachedRead * cacheReadRatio +
    cacheCreate * 1.25 +
    completion * completionRatio;

  const rawQuota = weightedUnits * modelRatio * groupRatio;
  if (rawQuota <= 0) return 0;
  return Math.max(1, Math.round(rawQuota));
}

export function calculateFixedCallQuota(
  fixedPriceUsd: number,
  groupRatio = 1.0,
  quotaPerUsd = QUOTA_PER_USD,
): number {
  if (fixedPriceUsd <= 0) return 0;
  return Math.max(1, Math.round(fixedPriceUsd * Math.max(0, groupRatio) * quotaPerUsd));
}

export function quotaToUsd(quota: number, quotaPerUsd = QUOTA_PER_USD): number {
  return quota / (quotaPerUsd || QUOTA_PER_USD);
}

export function usdToQuota(usd: number, quotaPerUsd = QUOTA_PER_USD): number {
  if (!Number.isFinite(usd) || usd <= 0) return 0;
  return Math.round(usd * (quotaPerUsd || QUOTA_PER_USD));
}

export function formatUsd(quota: number, quotaPerUsd = QUOTA_PER_USD): string {
  const usd = quotaToUsd(quota, quotaPerUsd);
  const abs = Math.abs(usd);
  if (abs === 0) return '$0.00';
  if (abs < 0.01) return `$${usd.toFixed(4)}`;
  return `$${usd.toFixed(2)}`;
}

export function formatCny(quota: number, cnyRate = 7.2, quotaPerUsd = QUOTA_PER_USD): string {
  const cny = quotaToUsd(quota, quotaPerUsd) * cnyRate;
  if (Math.abs(cny) > 0 && Math.abs(cny) < 0.01) return `¥${cny.toFixed(4)}`;
  return `¥${cny.toFixed(2)}`;
}
