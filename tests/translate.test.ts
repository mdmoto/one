import { describe, expect, it } from 'vitest';
import {
  anthropicResponseToOpenaiChat,
  anthropicToOpenaiChatRequest,
  createAnthropicToOpenaiStreamTransformer,
  createOpenaiToAnthropicStreamTransformer,
  openaiChatResponseToAnthropic,
  openaiChatToAnthropicRequest,
} from '../src/worker/relay/translate';

async function readStreamText(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let out = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    out += decoder.decode(value, { stream: true });
  }
  return out;
}

describe('protocol translation', () => {
  it('converts OpenAI Chat request to Anthropic Messages request with system & tools', () => {
    const converted = openaiChatToAnthropicRequest(
      {
        model: 'claude-sonnet-4-6',
        messages: [
          { role: 'system', content: 'Be concise.' },
          { role: 'user', content: 'Check weather in Chiang Mai' },
        ],
        max_tokens: 1024,
        tools: [
          {
            type: 'function',
            function: {
              name: 'get_weather',
              description: 'Get weather',
              parameters: { type: 'object', properties: { city: { type: 'string' } } },
            },
          },
        ],
      },
      'claude-sonnet-4-6',
    );

    expect(converted.system).toBe('Be concise.');
    expect(converted.max_tokens).toBe(1024);
    expect(converted.messages).toEqual([{ role: 'user', content: 'Check weather in Chiang Mai' }]);
    expect(Array.isArray(converted.tools)).toBe(true);
  });

  it('converts Anthropic Claude Code request to OpenAI Chat request and response back', () => {
    const req = anthropicToOpenaiChatRequest(
      {
        model: 'claude-sonnet-4-6',
        system: [{ type: 'text', text: 'System rule' }],
        messages: [{ role: 'user', content: [{ type: 'text', text: 'Hello' }] }],
        stream: true,
        max_tokens: 512,
      },
      'gpt-5',
    );

    expect(req.model).toBe('gpt-5');
    expect(req.stream_options).toEqual({ include_usage: true });
    expect(req.messages).toEqual([
      { role: 'system', content: 'System rule' },
      { role: 'user', content: 'Hello' },
    ]);

    const back = openaiChatResponseToAnthropic(
      {
        id: 'chatcmpl-123',
        choices: [{ message: { role: 'assistant', content: 'Hi there' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 15, completion_tokens: 5 },
      },
      'claude-sonnet-4-6',
    );
    expect(back.type).toBe('message');
    expect(back.stop_reason).toBe('end_turn');
    expect(back.content).toEqual([{ type: 'text', text: 'Hi there' }]);
  });

  it('converts Anthropic JSON response to OpenAI Chat JSON', () => {
    const out = anthropicResponseToOpenaiChat(
      {
        id: 'msg_1',
        content: [{ type: 'text', text: 'Pong' }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 10, cache_read_input_tokens: 5, output_tokens: 2 },
      },
      'claude-sonnet-4-6',
    );
    expect((out.choices as Array<{ message: { content: string } }>)[0].message.content).toBe('Pong');
    expect((out.usage as { prompt_tokens: number }).prompt_tokens).toBe(15);
  });

  it('transforms Anthropic SSE stream to OpenAI SSE stream', async () => {
    const encoder = new TextEncoder();
    const src = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":10}}}\n\n' +
              'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Hello"}}\n\n' +
              'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":3}}\n\n' +
              'event: message_stop\ndata: {"type":"message_stop"}\n\n',
          ),
        );
        controller.close();
      },
    });

    const output = await readStreamText(src.pipeThrough(createAnthropicToOpenaiStreamTransformer('claude-sonnet-4-6')));
    expect(output).toContain('"content":"Hello"');
    expect(output).toContain('"completion_tokens":3');
    expect(output).toContain('data: [DONE]');
  });

  it('transforms OpenAI SSE stream to Anthropic SSE stream for Claude Code', async () => {
    const encoder = new TextEncoder();
    const src = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"role":"assistant","content":"Hi "}}]}\n\n' +
              'data: {"choices":[{"delta":{"content":"Claude"},"finish_reason":"stop"}],"usage":{"prompt_tokens":12,"completion_tokens":4}}\n\n' +
              'data: [DONE]\n\n',
          ),
        );
        controller.close();
      },
    });

    const output = await readStreamText(src.pipeThrough(createOpenaiToAnthropicStreamTransformer('claude-sonnet-4-6')));
    expect(output).toContain('event: message_start');
    expect(output).toContain('event: content_block_start');
    expect(output).toContain('"text":"Hi "');
    expect(output).toContain('"text":"Claude"');
    expect(output).toContain('event: message_delta');
    expect(output).toContain('event: message_stop');
  });
});
