import { randomBytesHex } from '../lib/crypto';

type JsonRecord = Record<string, unknown>;

function mapFinishReasonToAnthropic(reason: string | null | undefined): string {
  switch (reason) {
    case 'length':
      return 'max_tokens';
    case 'tool_calls':
    case 'function_call':
      return 'tool_use';
    default:
      return 'end_turn';
  }
}

function mapStopReasonToOpenai(reason: string | null | undefined): string {
  switch (reason) {
    case 'max_tokens':
      return 'length';
    case 'tool_use':
      return 'tool_calls';
    default:
      return 'stop';
  }
}

function extractTextFromContent(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((part) => {
      if (typeof part === 'string') return part;
      if (part && typeof part === 'object' && (part as JsonRecord).type === 'text') {
        return String((part as JsonRecord).text || '');
      }
      return '';
    })
    .join('');
}

function convertOpenaiImagePartToAnthropic(part: JsonRecord): JsonRecord | null {
  const imageUrlObj = part.image_url as JsonRecord | string | undefined;
  const url = typeof imageUrlObj === 'string' ? imageUrlObj : String(imageUrlObj?.url || '');
  if (!url) return null;
  const dataMatch = url.match(/^data:([^;]+);base64,(.+)$/);
  if (dataMatch) {
    return {
      type: 'image',
      source: {
        type: 'base64',
        media_type: dataMatch[1],
        data: dataMatch[2],
      },
    };
  }
  return {
    type: 'image',
    source: { type: 'url', url },
  };
}

export function openaiChatToAnthropicRequest(body: JsonRecord, targetModel: string): JsonRecord {
  const rawMessages = Array.isArray(body.messages) ? (body.messages as JsonRecord[]) : [];
  const systemParts: string[] = [];
  const messages: JsonRecord[] = [];

  for (const msg of rawMessages) {
    const role = String(msg.role || 'user');
    if (role === 'system' || role === 'developer') {
      const text = extractTextFromContent(msg.content);
      if (text) systemParts.push(text);
      continue;
    }

    if (role === 'tool') {
      const block = {
        type: 'tool_result',
        tool_use_id: String(msg.tool_call_id || 'tool_0'),
        content: typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content ?? ''),
      };
      const prev = messages[messages.length - 1];
      if (prev && prev.role === 'user' && Array.isArray(prev.content)) {
        (prev.content as JsonRecord[]).push(block);
      } else {
        messages.push({ role: 'user', content: [block] });
      }
      continue;
    }

    if (role === 'assistant') {
      const blocks: JsonRecord[] = [];
      const text = extractTextFromContent(msg.content);
      if (text) blocks.push({ type: 'text', text });

      if (Array.isArray(msg.tool_calls)) {
        for (const tc of msg.tool_calls as JsonRecord[]) {
          const fn = (tc.function || {}) as JsonRecord;
          let parsedInput: unknown = {};
          if (typeof fn.arguments === 'string' && fn.arguments.trim()) {
            try {
              parsedInput = JSON.parse(fn.arguments);
            } catch {
              parsedInput = { raw: fn.arguments };
            }
          }
          blocks.push({
            type: 'tool_use',
            id: String(tc.id || `toolu_${randomBytesHex(8)}`),
            name: String(fn.name || 'tool'),
            input: parsedInput,
          });
        }
      }
      messages.push({
        role: 'assistant',
        content: blocks.length > 0 ? blocks : [{ type: 'text', text: '' }],
      });
      continue;
    }

    // user role
    if (Array.isArray(msg.content)) {
      const blocks: JsonRecord[] = [];
      for (const part of msg.content as JsonRecord[]) {
        if (part.type === 'text') {
          blocks.push({ type: 'text', text: String(part.text || '') });
        } else if (part.type === 'image_url') {
          const converted = convertOpenaiImagePartToAnthropic(part);
          if (converted) blocks.push(converted);
        }
      }
      messages.push({ role: 'user', content: blocks.length > 0 ? blocks : '' });
    } else {
      messages.push({ role: 'user', content: String(msg.content ?? '') });
    }
  }

  const out: JsonRecord = {
    model: targetModel,
    messages,
    max_tokens: Number(body.max_completion_tokens || body.max_tokens || 4096),
  };

  if (systemParts.length > 0) out.system = systemParts.join('\n\n');
  if (body.temperature !== undefined) out.temperature = body.temperature;
  if (body.top_p !== undefined) out.top_p = body.top_p;
  if (body.stream !== undefined) out.stream = Boolean(body.stream);
  if (body.stop !== undefined) {
    out.stop_sequences = Array.isArray(body.stop) ? body.stop : [String(body.stop)];
  }

  if (Array.isArray(body.tools) && body.tools.length > 0) {
    out.tools = (body.tools as JsonRecord[]).map((tool) => {
      const fn = (tool.function || tool) as JsonRecord;
      return {
        name: String(fn.name || ''),
        description: fn.description ? String(fn.description) : undefined,
        input_schema: fn.parameters || { type: 'object', properties: {} },
      };
    });
  }

  if (body.tool_choice !== undefined) {
    if (body.tool_choice === 'auto') out.tool_choice = { type: 'auto' };
    else if (body.tool_choice === 'required') out.tool_choice = { type: 'any' };
    else if (typeof body.tool_choice === 'object' && body.tool_choice !== null) {
      const fn = (body.tool_choice as JsonRecord).function as JsonRecord | undefined;
      if (fn?.name) out.tool_choice = { type: 'tool', name: String(fn.name) };
    }
  }

  return out;
}

export function anthropicResponseToOpenaiChat(json: JsonRecord, requestModel: string): JsonRecord {
  const blocks = Array.isArray(json.content) ? (json.content as JsonRecord[]) : [];
  const textParts: string[] = [];
  const reasoningParts: string[] = [];
  const toolCalls: JsonRecord[] = [];

  for (const block of blocks) {
    if (block.type === 'text') {
      textParts.push(String(block.text || ''));
    } else if (block.type === 'thinking') {
      reasoningParts.push(String(block.thinking || ''));
    } else if (block.type === 'tool_use') {
      toolCalls.push({
        id: String(block.id || `call_${randomBytesHex(8)}`),
        type: 'function',
        function: {
          name: String(block.name || ''),
          arguments: JSON.stringify(block.input ?? {}),
        },
      });
    }
  }

  const usage = (json.usage || {}) as JsonRecord;
  const inputTokens = Number(usage.input_tokens || 0);
  const cacheRead = Number(usage.cache_read_input_tokens || 0);
  const cacheCreate = Number(usage.cache_creation_input_tokens || 0);
  const outputTokens = Number(usage.output_tokens || 0);
  const promptTotal = inputTokens + cacheRead + cacheCreate;

  const message: JsonRecord = {
    role: 'assistant',
    content: textParts.length > 0 ? textParts.join('') : toolCalls.length > 0 ? null : '',
  };
  if (reasoningParts.length > 0) message.reasoning_content = reasoningParts.join('');
  if (toolCalls.length > 0) message.tool_calls = toolCalls;

  return {
    id: String(json.id || `chatcmpl-${randomBytesHex(12)}`),
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model: requestModel,
    choices: [
      {
        index: 0,
        message,
        finish_reason: mapStopReasonToOpenai(json.stop_reason as string | undefined),
      },
    ],
    usage: {
      prompt_tokens: promptTotal,
      completion_tokens: outputTokens,
      total_tokens: promptTotal + outputTokens,
      prompt_tokens_details: { cached_tokens: cacheRead },
    },
  };
}

export function anthropicToOpenaiChatRequest(body: JsonRecord, targetModel: string): JsonRecord {
  const messages: JsonRecord[] = [];

  if (typeof body.system === 'string' && body.system) {
    messages.push({ role: 'system', content: body.system });
  } else if (Array.isArray(body.system)) {
    const sysText = extractTextFromContent(body.system);
    if (sysText) messages.push({ role: 'system', content: sysText });
  }

  const rawMessages = Array.isArray(body.messages) ? (body.messages as JsonRecord[]) : [];
  for (const msg of rawMessages) {
    const role = String(msg.role || 'user');
    if (typeof msg.content === 'string') {
      messages.push({ role, content: msg.content });
      continue;
    }

    if (!Array.isArray(msg.content)) continue;

    if (role === 'assistant') {
      const textParts: string[] = [];
      const toolCalls: JsonRecord[] = [];
      for (const block of msg.content as JsonRecord[]) {
        if (block.type === 'text') {
          textParts.push(String(block.text || ''));
        } else if (block.type === 'tool_use') {
          toolCalls.push({
            id: String(block.id || `call_${randomBytesHex(8)}`),
            type: 'function',
            function: {
              name: String(block.name || ''),
              arguments: JSON.stringify(block.input ?? {}),
            },
          });
        }
      }
      const assistantMsg: JsonRecord = {
        role: 'assistant',
        content: textParts.join('') || (toolCalls.length > 0 ? null : ''),
      };
      if (toolCalls.length > 0) assistantMsg.tool_calls = toolCalls;
      messages.push(assistantMsg);
      continue;
    }

    // user role: tool_result blocks become separate tool messages, rest stay in user message
    const userContentParts: JsonRecord[] = [];
    for (const block of msg.content as JsonRecord[]) {
      if (block.type === 'tool_result') {
        if (userContentParts.length > 0) {
          messages.push({ role: 'user', content: [...userContentParts] });
          userContentParts.length = 0;
        }
        messages.push({
          role: 'tool',
          tool_call_id: String(block.tool_use_id || 'tool_0'),
          content: typeof block.content === 'string' ? block.content : extractTextFromContent(block.content) || JSON.stringify(block.content ?? ''),
        });
      } else if (block.type === 'text') {
        userContentParts.push({ type: 'text', text: String(block.text || '') });
      } else if (block.type === 'image' && block.source && typeof block.source === 'object') {
        const src = block.source as JsonRecord;
        const url =
          src.type === 'base64'
            ? `data:${String(src.media_type || 'image/png')};base64,${String(src.data || '')}`
            : String(src.url || '');
        if (url) {
          userContentParts.push({ type: 'image_url', image_url: { url } });
        }
      }
    }
    if (userContentParts.length > 0) {
      messages.push({
        role: 'user',
        content:
          userContentParts.length === 1 && userContentParts[0].type === 'text'
            ? userContentParts[0].text
            : userContentParts,
      });
    }
  }

  const out: JsonRecord = {
    model: targetModel,
    messages,
  };
  if (body.max_tokens !== undefined) out.max_tokens = Number(body.max_tokens);
  if (body.temperature !== undefined) out.temperature = body.temperature;
  if (body.top_p !== undefined) out.top_p = body.top_p;
  if (body.stop_sequences !== undefined) out.stop = body.stop_sequences;
  if (body.stream !== undefined) {
    out.stream = Boolean(body.stream);
    if (out.stream) out.stream_options = { include_usage: true };
  }

  if (Array.isArray(body.tools) && body.tools.length > 0) {
    out.tools = (body.tools as JsonRecord[]).map((t) => ({
      type: 'function',
      function: {
        name: String(t.name || ''),
        description: t.description ? String(t.description) : undefined,
        parameters: t.input_schema || { type: 'object', properties: {} },
      },
    }));
  }

  if (body.tool_choice && typeof body.tool_choice === 'object') {
    const tc = body.tool_choice as JsonRecord;
    if (tc.type === 'auto') out.tool_choice = 'auto';
    else if (tc.type === 'any') out.tool_choice = 'required';
    else if (tc.type === 'tool' && tc.name) {
      out.tool_choice = { type: 'function', function: { name: String(tc.name) } };
    }
  }

  return out;
}

export function openaiChatResponseToAnthropic(json: JsonRecord, requestModel: string): JsonRecord {
  const choices = Array.isArray(json.choices) ? (json.choices as JsonRecord[]) : [];
  const first = choices[0] || {};
  const msg = (first.message || {}) as JsonRecord;
  const content: JsonRecord[] = [];

  if (typeof msg.reasoning_content === 'string' && msg.reasoning_content) {
    content.push({ type: 'thinking', thinking: msg.reasoning_content });
  }
  if (typeof msg.content === 'string' && msg.content) {
    content.push({ type: 'text', text: msg.content });
  }
  if (Array.isArray(msg.tool_calls)) {
    for (const tc of msg.tool_calls as JsonRecord[]) {
      const fn = (tc.function || {}) as JsonRecord;
      let input: unknown = {};
      if (typeof fn.arguments === 'string' && fn.arguments.trim()) {
        try {
          input = JSON.parse(fn.arguments);
        } catch {
          input = { raw: fn.arguments };
        }
      }
      content.push({
        type: 'tool_use',
        id: String(tc.id || `toolu_${randomBytesHex(8)}`),
        name: String(fn.name || ''),
        input,
      });
    }
  }

  const usage = (json.usage || {}) as JsonRecord;
  const promptTotal = Number(usage.prompt_tokens || 0);
  const cached = Number((usage.prompt_tokens_details as JsonRecord | undefined)?.cached_tokens || 0);

  return {
    id: String(json.id || `msg_${randomBytesHex(12)}`),
    type: 'message',
    role: 'assistant',
    model: requestModel,
    content: content.length > 0 ? content : [{ type: 'text', text: '' }],
    stop_reason: mapFinishReasonToAnthropic(first.finish_reason as string | undefined),
    stop_sequence: null,
    usage: {
      input_tokens: Math.max(0, promptTotal - cached),
      cache_read_input_tokens: cached,
      output_tokens: Number(usage.completion_tokens || 0),
    },
  };
}

export function openaiChatToGeminiRequest(body: JsonRecord): JsonRecord {
  const rawMessages = Array.isArray(body.messages) ? (body.messages as JsonRecord[]) : [];
  const systemParts: string[] = [];
  const contents: JsonRecord[] = [];

  for (const msg of rawMessages) {
    const role = String(msg.role || 'user');
    if (role === 'system' || role === 'developer') {
      const text = extractTextFromContent(msg.content);
      if (text) systemParts.push(text);
      continue;
    }

    const geminiRole = role === 'assistant' ? 'model' : 'user';
    const parts: JsonRecord[] = [];
    if (typeof msg.content === 'string') {
      parts.push({ text: msg.content });
    } else if (Array.isArray(msg.content)) {
      for (const p of msg.content as JsonRecord[]) {
        if (p.type === 'text') parts.push({ text: String(p.text || '') });
        else if (p.type === 'image_url') {
          const urlObj = p.image_url as JsonRecord | string | undefined;
          const url = typeof urlObj === 'string' ? urlObj : String(urlObj?.url || '');
          const match = url.match(/^data:([^;]+);base64,(.+)$/);
          if (match) {
            parts.push({ inlineData: { mimeType: match[1], data: match[2] } });
          }
        }
      }
    }
    if (parts.length > 0) contents.push({ role: geminiRole, parts });
  }

  const out: JsonRecord = { contents };
  if (systemParts.length > 0) {
    out.systemInstruction = { parts: [{ text: systemParts.join('\n\n') }] };
  }

  const generationConfig: JsonRecord = {};
  if (body.temperature !== undefined) generationConfig.temperature = body.temperature;
  if (body.top_p !== undefined) generationConfig.topP = body.top_p;
  if (body.max_completion_tokens !== undefined || body.max_tokens !== undefined) {
    generationConfig.maxOutputTokens = Number(body.max_completion_tokens || body.max_tokens);
  }
  if (body.stop !== undefined) {
    generationConfig.stopSequences = Array.isArray(body.stop) ? body.stop : [String(body.stop)];
  }
  if (Object.keys(generationConfig).length > 0) {
    out.generationConfig = generationConfig;
  }
  return out;
}

export function geminiResponseToOpenaiChat(json: JsonRecord, requestModel: string): JsonRecord {
  const candidates = Array.isArray(json.candidates) ? (json.candidates as JsonRecord[]) : [];
  const first = candidates[0] || {};
  const contentObj = (first.content || {}) as JsonRecord;
  const parts = Array.isArray(contentObj.parts) ? (contentObj.parts as JsonRecord[]) : [];
  const text = parts.map((p) => String(p.text || '')).join('');

  const um = (json.usageMetadata || {}) as JsonRecord;
  const promptTokens = Number(um.promptTokenCount || 0);
  const cachedTokens = Number(um.cachedContentTokenCount || 0);
  const completionTokens = Number(um.candidatesTokenCount || 0) + Number(um.thoughtsTokenCount || 0);

  return {
    id: `chatcmpl-${randomBytesHex(12)}`,
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model: requestModel,
    choices: [
      {
        index: 0,
        message: { role: 'assistant', content: text },
        finish_reason: first.finishReason === 'MAX_TOKENS' ? 'length' : 'stop',
      },
    ],
    usage: {
      prompt_tokens: promptTokens,
      completion_tokens: completionTokens,
      total_tokens: promptTokens + completionTokens,
      prompt_tokens_details: { cached_tokens: cachedTokens },
    },
  };
}

export function openaiResponsesToChatRequest(body: JsonRecord, targetModel: string): JsonRecord {
  const messages: JsonRecord[] = [];
  if (typeof body.instructions === 'string' && body.instructions) {
    messages.push({ role: 'system', content: body.instructions });
  }
  if (typeof body.input === 'string') {
    messages.push({ role: 'user', content: body.input });
  } else if (Array.isArray(body.input)) {
    for (const item of body.input as JsonRecord[]) {
      if (item.role) {
        messages.push({
          role: item.role,
          content: extractTextFromContent(item.content) || item.content || '',
        });
      }
    }
  }
  const out: JsonRecord = { model: targetModel, messages };
  if (body.temperature !== undefined) out.temperature = body.temperature;
  if (body.max_output_tokens !== undefined) out.max_tokens = body.max_output_tokens;
  if (body.stream !== undefined) {
    out.stream = Boolean(body.stream);
    if (out.stream) out.stream_options = { include_usage: true };
  }
  return out;
}

export function openaiChatResponseToResponses(json: JsonRecord, requestModel: string): JsonRecord {
  const choices = Array.isArray(json.choices) ? (json.choices as JsonRecord[]) : [];
  const msg = ((choices[0] || {}).message || {}) as JsonRecord;
  const text = typeof msg.content === 'string' ? msg.content : '';
  const usage = (json.usage || {}) as JsonRecord;
  const promptTokens = Number(usage.prompt_tokens || 0);
  const completionTokens = Number(usage.completion_tokens || 0);

  return {
    id: `resp_${randomBytesHex(12)}`,
    object: 'response',
    created_at: Math.floor(Date.now() / 1000),
    status: 'completed',
    model: requestModel,
    output: [
      {
        id: `msg_${randomBytesHex(10)}`,
        type: 'message',
        role: 'assistant',
        status: 'completed',
        content: [{ type: 'output_text', text, annotations: [] }],
      },
    ],
    output_text: text,
    usage: {
      input_tokens: promptTokens,
      output_tokens: completionTokens,
      total_tokens: promptTokens + completionTokens,
    },
  };
}

function createSseLineTransform(
  onDataEvent: (eventName: string | null, dataStr: string, emit: (chunk: string) => void) => void,
  onFlush?: (emit: (chunk: string) => void) => void,
): TransformStream<Uint8Array, Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = '';
  let currentEvent: string | null = null;

  return new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      const emit = (text: string) => controller.enqueue(encoder.encode(text));

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) {
          currentEvent = null;
          continue;
        }
        if (line.startsWith('event:')) {
          currentEvent = line.slice(6).trim();
          continue;
        }
        if (line.startsWith('data:')) {
          onDataEvent(currentEvent, line.slice(5).trim(), emit);
        }
      }
    },
    flush(controller) {
      const emit = (text: string) => controller.enqueue(encoder.encode(text));
      if (buffer.trim().startsWith('data:')) {
        onDataEvent(currentEvent, buffer.trim().slice(5).trim(), emit);
      }
      if (onFlush) onFlush(emit);
    },
  });
}

export function createAnthropicToOpenaiStreamTransformer(requestModel: string): TransformStream<Uint8Array, Uint8Array> {
  const msgId = `chatcmpl-${randomBytesHex(12)}`;
  const created = Math.floor(Date.now() / 1000);
  let inputTokens = 0;
  let cachedReadTokens = 0;
  let outputTokens = 0;
  let toolIndex = -1;
  let sentDone = false;

  const makeChunk = (delta: JsonRecord, finishReason: string | null = null, usage?: JsonRecord) => {
    const payload: JsonRecord = {
      id: msgId,
      object: 'chat.completion.chunk',
      created,
      model: requestModel,
      choices: [{ index: 0, delta, finish_reason: finishReason }],
    };
    if (usage) payload.usage = usage;
    return `data: ${JSON.stringify(payload)}\n\n`;
  };

  return createSseLineTransform(
    (_event, dataStr, emit) => {
      if (!dataStr) return;
      try {
        const evt = JSON.parse(dataStr) as JsonRecord;
        const type = String(evt.type || '');
        if (type === 'message_start') {
          const message = (evt.message || {}) as JsonRecord;
          const usage = (message.usage || {}) as JsonRecord;
          inputTokens = Number(usage.input_tokens || 0);
          cachedReadTokens = Number(usage.cache_read_input_tokens || 0);
          emit(makeChunk({ role: 'assistant' }));
        } else if (type === 'content_block_start') {
          const block = (evt.content_block || {}) as JsonRecord;
          if (block.type === 'tool_use') {
            toolIndex += 1;
            emit(
              makeChunk({
                tool_calls: [
                  {
                    index: toolIndex,
                    id: String(block.id || `call_${randomBytesHex(8)}`),
                    type: 'function',
                    function: { name: String(block.name || ''), arguments: '' },
                  },
                ],
              }),
            );
          }
        } else if (type === 'content_block_delta') {
          const delta = (evt.delta || {}) as JsonRecord;
          if (delta.type === 'text_delta') {
            emit(makeChunk({ content: String(delta.text || '') }));
          } else if (delta.type === 'thinking_delta') {
            emit(makeChunk({ reasoning_content: String(delta.thinking || '') }));
          } else if (delta.type === 'input_json_delta') {
            emit(
              makeChunk({
                tool_calls: [
                  {
                    index: Math.max(0, toolIndex),
                    function: { arguments: String(delta.partial_json || '') },
                  },
                ],
              }),
            );
          }
        } else if (type === 'message_delta') {
          const delta = (evt.delta || {}) as JsonRecord;
          const usage = (evt.usage || {}) as JsonRecord;
          outputTokens = Number(usage.output_tokens || outputTokens);
          const finishReason = mapStopReasonToOpenai(delta.stop_reason as string | undefined);
          const promptTotal = inputTokens + cachedReadTokens;
          emit(
            makeChunk({}, finishReason, {
              prompt_tokens: promptTotal,
              completion_tokens: outputTokens,
              total_tokens: promptTotal + outputTokens,
              prompt_tokens_details: { cached_tokens: cachedReadTokens },
            }),
          );
        } else if (type === 'message_stop') {
          sentDone = true;
          emit('data: [DONE]\n\n');
        }
      } catch {
        // Ignore malformed event
      }
    },
    (emit) => {
      if (!sentDone) emit('data: [DONE]\n\n');
    },
  );
}

export function createOpenaiToAnthropicStreamTransformer(requestModel: string): TransformStream<Uint8Array, Uint8Array> {
  const msgId = `msg_${randomBytesHex(12)}`;
  let started = false;
  let textBlockOpen = false;
  let nextBlockIndex = 0;
  let activeTextBlockIdx = -1;
  const toolBlockIndices = new Map<number, number>();
  let stopReason = 'end_turn';
  let inputTokens = 0;
  let cachedTokens = 0;
  let outputTokens = 0;
  let finished = false;

  const emitEvent = (emit: (chunk: string) => void, event: string, data: JsonRecord) => {
    emit(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  const ensureMessageStart = (emit: (chunk: string) => void) => {
    if (started) return;
    started = true;
    emitEvent(emit, 'message_start', {
      type: 'message_start',
      message: {
        id: msgId,
        type: 'message',
        role: 'assistant',
        model: requestModel,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 0, output_tokens: 0 },
      },
    });
  };

  const closeTextBlock = (emit: (chunk: string) => void) => {
    if (!textBlockOpen) return;
    emitEvent(emit, 'content_block_stop', {
      type: 'content_block_stop',
      index: activeTextBlockIdx,
    });
    textBlockOpen = false;
  };

  const closeAllAndFinish = (emit: (chunk: string) => void) => {
    if (finished) return;
    finished = true;
    ensureMessageStart(emit);
    closeTextBlock(emit);
    for (const idx of toolBlockIndices.values()) {
      emitEvent(emit, 'content_block_stop', { type: 'content_block_stop', index: idx });
    }
    emitEvent(emit, 'message_delta', {
      type: 'message_delta',
      delta: { stop_reason: stopReason, stop_sequence: null },
      usage: {
        input_tokens: Math.max(0, inputTokens - cachedTokens),
        cache_read_input_tokens: cachedTokens,
        output_tokens: outputTokens,
      },
    });
    emitEvent(emit, 'message_stop', { type: 'message_stop' });
  };

  return createSseLineTransform(
    (_event, dataStr, emit) => {
      if (!dataStr) return;
      if (dataStr === '[DONE]') {
        closeAllAndFinish(emit);
        return;
      }
      try {
        const chunk = JSON.parse(dataStr) as JsonRecord;
        const usage = chunk.usage as JsonRecord | undefined;
        if (usage) {
          inputTokens = Number(usage.prompt_tokens || inputTokens);
          outputTokens = Number(usage.completion_tokens || outputTokens);
          cachedTokens = Number((usage.prompt_tokens_details as JsonRecord | undefined)?.cached_tokens || cachedTokens);
        }

        const choices = Array.isArray(chunk.choices) ? (chunk.choices as JsonRecord[]) : [];
        const choice = choices[0];
        if (!choice) return;

        ensureMessageStart(emit);
        const delta = (choice.delta || {}) as JsonRecord;

        if (typeof delta.content === 'string' && delta.content.length > 0) {
          if (!textBlockOpen) {
            activeTextBlockIdx = nextBlockIndex++;
            textBlockOpen = true;
            emitEvent(emit, 'content_block_start', {
              type: 'content_block_start',
              index: activeTextBlockIdx,
              content_block: { type: 'text', text: '' },
            });
          }
          emitEvent(emit, 'content_block_delta', {
            type: 'content_block_delta',
            index: activeTextBlockIdx,
            delta: { type: 'text_delta', text: delta.content },
          });
        }

        if (Array.isArray(delta.tool_calls)) {
          closeTextBlock(emit);
          for (const tc of delta.tool_calls as JsonRecord[]) {
            const tcIdx = Number(tc.index ?? 0);
            const fn = (tc.function || {}) as JsonRecord;
            if (!toolBlockIndices.has(tcIdx)) {
              const blockIdx = nextBlockIndex++;
              toolBlockIndices.set(tcIdx, blockIdx);
              emitEvent(emit, 'content_block_start', {
                type: 'content_block_start',
                index: blockIdx,
                content_block: {
                  type: 'tool_use',
                  id: String(tc.id || `toolu_${randomBytesHex(8)}`),
                  name: String(fn.name || 'tool'),
                  input: {},
                },
              });
            }
            if (typeof fn.arguments === 'string' && fn.arguments.length > 0) {
              emitEvent(emit, 'content_block_delta', {
                type: 'content_block_delta',
                index: toolBlockIndices.get(tcIdx)!,
                delta: { type: 'input_json_delta', partial_json: fn.arguments },
              });
            }
          }
        }

        if (typeof choice.finish_reason === 'string' && choice.finish_reason) {
          stopReason = mapFinishReasonToAnthropic(choice.finish_reason);
        }
      } catch {
        // Ignore malformed JSON chunk
      }
    },
    (emit) => {
      closeAllAndFinish(emit);
    },
  );
}

export function createGeminiToOpenaiStreamTransformer(requestModel: string): TransformStream<Uint8Array, Uint8Array> {
  const msgId = `chatcmpl-${randomBytesHex(12)}`;
  const created = Math.floor(Date.now() / 1000);
  let sentRole = false;
  let sentDone = false;

  return createSseLineTransform(
    (_event, dataStr, emit) => {
      if (!dataStr || dataStr === '[DONE]') return;
      try {
        const json = JSON.parse(dataStr) as JsonRecord;
        const candidates = Array.isArray(json.candidates) ? (json.candidates as JsonRecord[]) : [];
        const first = candidates[0] || {};
        const contentObj = (first.content || {}) as JsonRecord;
        const parts = Array.isArray(contentObj.parts) ? (contentObj.parts as JsonRecord[]) : [];
        const text = parts.map((p) => String(p.text || '')).join('');

        const delta: JsonRecord = {};
        if (!sentRole) {
          delta.role = 'assistant';
          sentRole = true;
        }
        if (text) delta.content = text;

        const um = json.usageMetadata as JsonRecord | undefined;
        let usage: JsonRecord | undefined;
        if (um) {
          const promptTokens = Number(um.promptTokenCount || 0);
          const completionTokens = Number(um.candidatesTokenCount || 0) + Number(um.thoughtsTokenCount || 0);
          const cached = Number(um.cachedContentTokenCount || 0);
          usage = {
            prompt_tokens: promptTokens,
            completion_tokens: completionTokens,
            total_tokens: promptTokens + completionTokens,
            prompt_tokens_details: { cached_tokens: cached },
          };
        }

        const finishReason = first.finishReason === 'STOP' ? 'stop' : first.finishReason === 'MAX_TOKENS' ? 'length' : null;
        const chunkPayload: JsonRecord = {
          id: msgId,
          object: 'chat.completion.chunk',
          created,
          model: requestModel,
          choices: [{ index: 0, delta, finish_reason: finishReason }],
        };
        if (usage) chunkPayload.usage = usage;
        emit(`data: ${JSON.stringify(chunkPayload)}\n\n`);
      } catch {
        // Ignore
      }
    },
    (emit) => {
      if (!sentDone) {
        sentDone = true;
        emit('data: [DONE]\n\n');
      }
    },
  );
}
