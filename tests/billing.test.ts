import { describe, expect, it } from 'vitest';
import {
  QUOTA_PER_USD,
  calculateFixedCallQuota,
  calculateTokenQuota,
  formatCny,
  formatUsd,
  modelRatioFromUsdPerMillion,
  usdPerMillionFromModelRatio,
} from '../src/shared/billing';
import { SseUsageTracker, estimateTextTokens, extractUsageFromJson } from '../src/worker/relay/tokens-estimate';

describe('billing math', () => {
  it('converts USD per 1M tokens to New-API model_ratio and back', () => {
    const ratio = modelRatioFromUsdPerMillion(3.0);
    expect(ratio).toBe(1.5);
    expect(usdPerMillionFromModelRatio(ratio)).toBe(3.0);
  });

  it('calculates token quota with completion, cache read, cache creation, and group ratio', () => {
    // 1M uncached input tokens @ $3/M (ratio=1.5) = $3.00 = 1,500,000 quota
    const inputOnly = calculateTokenQuota({
      uncachedPromptTokens: 1_000_000,
      completionTokens: 0,
      modelRatio: 1.5,
      completionRatio: 5.0,
      groupRatio: 1.0,
    });
    expect(inputOnly).toBe(3 * QUOTA_PER_USD);

    // 1M output tokens @ $15/M (ratio=1.5, completion=5.0) = $15.00 = 7,500,000 quota
    const outputOnly = calculateTokenQuota({
      uncachedPromptTokens: 0,
      completionTokens: 1_000_000,
      modelRatio: 1.5,
      completionRatio: 5.0,
      groupRatio: 1.0,
    });
    expect(outputOnly).toBe(15 * QUOTA_PER_USD);

    // Cached read at 10% + SVIP 0.7x group ratio
    const cachedVip = calculateTokenQuota({
      uncachedPromptTokens: 0,
      cachedReadTokens: 1_000_000,
      completionTokens: 0,
      modelRatio: 1.5,
      completionRatio: 5.0,
      cacheReadRatio: 0.1,
      groupRatio: 0.7,
    });
    expect(cachedVip).toBe(Math.round(0.3 * 0.7 * QUOTA_PER_USD));
  });

  it('calculates per-call fixed quota and currency formatting', () => {
    expect(calculateFixedCallQuota(0.04, 1.0)).toBe(20_000);
    expect(formatUsd(500_000)).toBe('$1.00');
    expect(formatUsd(250)).toBe('$0.0005');
    expect(formatCny(500_000, 7.2)).toBe('¥7.20');
  });
});

describe('token estimation and usage extraction', () => {
  it('estimates English and CJK text tokens sensibly', () => {
    expect(estimateTextTokens('Hello world')).toBeGreaterThanOrEqual(2);
    expect(estimateTextTokens('你好世界，欢迎使用商业中转站')).toBeGreaterThan(10);
  });

  it('extracts OpenAI Chat, Responses, Anthropic, and Gemini usage formats', () => {
    expect(
      extractUsageFromJson({
        usage: {
          prompt_tokens: 120,
          completion_tokens: 45,
          prompt_tokens_details: { cached_tokens: 20 },
        },
      }),
    ).toEqual({
      uncachedPromptTokens: 100,
      cachedReadTokens: 20,
      cacheCreationTokens: 0,
      completionTokens: 45,
    });

    expect(
      extractUsageFromJson({
        usage: {
          input_tokens: 80,
          cache_read_input_tokens: 200,
          cache_creation_input_tokens: 50,
          output_tokens: 30,
        },
      }),
    ).toEqual({
      uncachedPromptTokens: 80,
      cachedReadTokens: 200,
      cacheCreationTokens: 50,
      completionTokens: 30,
    });

    expect(
      extractUsageFromJson({
        usageMetadata: {
          promptTokenCount: 150,
          cachedContentTokenCount: 50,
          candidatesTokenCount: 40,
        },
      }),
    ).toEqual({
      uncachedPromptTokens: 100,
      cachedReadTokens: 50,
      cacheCreationTokens: 0,
      completionTokens: 40,
    });
  });

  it('tracks Anthropic and OpenAI SSE streaming usage across chunks', () => {
    const tracker = new SseUsageTracker();
    tracker.feedChunk(
      'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":32,"cache_read_input_tokens":100}}}\n\n',
    );
    tracker.feedChunk(
      'event: message_delta\ndata: {"type":"message_delta","usage":{"output_tokens":18}}\n\n',
    );
    expect(tracker.finalize(10)).toEqual({
      uncachedPromptTokens: 32,
      cachedReadTokens: 100,
      cacheCreationTokens: 0,
      completionTokens: 18,
    });
  });
});
