export interface ExtractedUsage {
  uncachedPromptTokens: number;
  cachedReadTokens: number;
  cacheCreationTokens: number;
  completionTokens: number;
}

/**
 * Lightweight token estimator for pre-flight checks, count_tokens, and streaming fallback
 * without requiring heavy WASM/tiktoken inside Cloudflare Worker CPU limits.
 */
export function estimateTextTokens(text: string): number {
  if (!text) return 0;
  let cjkCount = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0x3400 && code <= 0x4dbf) ||
      (code >= 0x3040 && code <= 0x30ff) ||
      (code >= 0xac00 && code <= 0xd7af)
    ) {
      cjkCount += 1;
    }
  }
  const nonCjkCount = text.length - cjkCount;
  return Math.max(1, Math.ceil(cjkCount * 1.45 + nonCjkCount / 3.8));
}

export function estimatePayloadInputTokens(body: unknown): number {
  if (!body || typeof body !== 'object') return 1;
  try {
    const serialized = JSON.stringify(body);
    return Math.max(4, estimateTextTokens(serialized));
  } catch {
    return 16;
  }
}

export function extractUsageFromJson(data: unknown): ExtractedUsage | null {
  if (!data || typeof data !== 'object') return null;
  const obj = data as Record<string, unknown>;

  // Gemini usageMetadata
  if (obj.usageMetadata && typeof obj.usageMetadata === 'object') {
    const um = obj.usageMetadata as Record<string, unknown>;
    const promptTotal = Number(um.promptTokenCount || 0);
    const cached = Number(um.cachedContentTokenCount || 0);
    const completion = Number(um.candidatesTokenCount || 0) + Number(um.thoughtsTokenCount || 0);
    return {
      uncachedPromptTokens: Math.max(0, promptTotal - cached),
      cachedReadTokens: cached,
      cacheCreationTokens: 0,
      completionTokens: Math.max(0, completion),
    };
  }

  const usageObj = (obj.usage || (obj.response as Record<string, unknown> | undefined)?.usage) as
    | Record<string, unknown>
    | undefined;
  if (!usageObj || typeof usageObj !== 'object') return null;

  // Anthropic Messages usage: input_tokens is uncached; cache_read_input_tokens & cache_creation_input_tokens are separate
  // Also handles Anthropic message_delta where usage only contains output_tokens
  if (
    'cache_read_input_tokens' in usageObj ||
    'cache_creation_input_tokens' in usageObj ||
    (('input_tokens' in usageObj || 'output_tokens' in usageObj) && !('input_tokens_details' in usageObj))
  ) {
    const input = Number(usageObj.input_tokens || 0);
    const output = Number(usageObj.output_tokens || 0);
    const cacheRead = Number(usageObj.cache_read_input_tokens || 0);
    const cacheCreate = Number(usageObj.cache_creation_input_tokens || 0);
    return {
      uncachedPromptTokens: Math.max(0, input),
      cachedReadTokens: Math.max(0, cacheRead),
      cacheCreationTokens: Math.max(0, cacheCreate),
      completionTokens: Math.max(0, output),
    };
  }

  // OpenAI Responses API usage: input_tokens includes cached_tokens inside input_tokens_details
  if ('input_tokens' in usageObj) {
    const inputTotal = Number(usageObj.input_tokens || 0);
    const output = Number(usageObj.output_tokens || 0);
    const details = usageObj.input_tokens_details as Record<string, unknown> | undefined;
    const cached = Number(details?.cached_tokens || 0);
    return {
      uncachedPromptTokens: Math.max(0, inputTotal - cached),
      cachedReadTokens: Math.max(0, cached),
      cacheCreationTokens: 0,
      completionTokens: Math.max(0, output),
    };
  }

  // OpenAI Chat Completions usage: prompt_tokens includes cached_tokens inside prompt_tokens_details
  const promptTotal = Number(usageObj.prompt_tokens || 0);
  const completion = Number(usageObj.completion_tokens || 0);
  const promptDetails = usageObj.prompt_tokens_details as Record<string, unknown> | undefined;
  const cached = Number(promptDetails?.cached_tokens || 0);
  return {
    uncachedPromptTokens: Math.max(0, promptTotal - cached),
    cachedReadTokens: Math.max(0, cached),
    cacheCreationTokens: 0,
    completionTokens: Math.max(0, completion),
  };
}

export class SseUsageTracker {
  private uncachedPromptTokens = 0;
  private cachedReadTokens = 0;
  private cacheCreationTokens = 0;
  private completionTokens = 0;
  private hasExplicitUsage = false;
  private fallbackTextLength = 0;
  private buffer = '';

  feedChunk(textChunk: string): void {
    this.fallbackTextLength += textChunk.length;
    this.buffer += textChunk;
    const lines = this.buffer.split('\n');
    this.buffer = lines.pop() || '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;

      try {
        const parsed = JSON.parse(payload) as Record<string, unknown>;
        this.consumeParsedEvent(parsed);
      } catch {
        // Ignore non-JSON heartbeat lines
      }
    }
  }

  private consumeParsedEvent(parsed: Record<string, unknown>): void {
    // Anthropic message_start carries initial input usage
    if (parsed.type === 'message_start' && parsed.message && typeof parsed.message === 'object') {
      const extracted = extractUsageFromJson(parsed.message);
      if (extracted) {
        this.hasExplicitUsage = true;
        this.uncachedPromptTokens = Math.max(this.uncachedPromptTokens, extracted.uncachedPromptTokens);
        this.cachedReadTokens = Math.max(this.cachedReadTokens, extracted.cachedReadTokens);
        this.cacheCreationTokens = Math.max(this.cacheCreationTokens, extracted.cacheCreationTokens);
      }
      return;
    }

    // Anthropic message_delta carries final output_tokens
    if (parsed.type === 'message_delta' && parsed.usage && typeof parsed.usage === 'object') {
      const extracted = extractUsageFromJson({ usage: parsed.usage });
      if (extracted) {
        this.hasExplicitUsage = true;
        this.completionTokens = Math.max(this.completionTokens, extracted.completionTokens);
      }
      return;
    }

    // OpenAI Responses API response.completed / OpenAI Chat chunk / Gemini stream chunk
    const extracted = extractUsageFromJson(parsed);
    if (extracted) {
      this.hasExplicitUsage = true;
      if (extracted.uncachedPromptTokens > 0) this.uncachedPromptTokens = extracted.uncachedPromptTokens;
      if (extracted.cachedReadTokens > 0) this.cachedReadTokens = extracted.cachedReadTokens;
      if (extracted.cacheCreationTokens > 0) this.cacheCreationTokens = extracted.cacheCreationTokens;
      if (extracted.completionTokens > 0) this.completionTokens = extracted.completionTokens;
    }
  }

  finalize(estimatedPromptTokens: number): ExtractedUsage {
    if (this.buffer.trim()) {
      this.feedChunk('\n');
    }
    if (this.hasExplicitUsage) {
      return {
        uncachedPromptTokens: this.uncachedPromptTokens || estimatedPromptTokens,
        cachedReadTokens: this.cachedReadTokens,
        cacheCreationTokens: this.cacheCreationTokens,
        completionTokens: this.completionTokens,
      };
    }

    const estimatedCompletion =
      this.fallbackTextLength > 0 ? Math.max(1, Math.round(this.fallbackTextLength / 16)) : 0;
    return {
      uncachedPromptTokens: estimatedPromptTokens,
      cachedReadTokens: 0,
      cacheCreationTokens: 0,
      completionTokens: estimatedCompletion,
    };
  }
}
