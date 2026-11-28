import { config } from '../config.js';
import {
  UpstreamError,
  estimateUsage,
  type AIProvider,
  type ChatMessage,
  type ProviderUsage,
  type StreamCallbacks,
  type StreamResult,
} from './provider.js';

interface DeepSeekChunk {
  id?: string;
  choices?: Array<{
    index?: number;
    delta?: { content?: string | null; reasoning_content?: string | null };
    finish_reason?: string | null;
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  } | null;
}

export class DeepSeekProvider implements AIProvider {
  readonly name = 'deepseek';
  readonly model = config.deepseek.model;

  async streamChat(
    messages: ChatMessage[],
    options: {
      temperature: number;
      maxTokens: number;
      signal: AbortSignal;
      callbacks: StreamCallbacks;
    },
  ): Promise<StreamResult> {
    const started = Date.now();
    const timeout = AbortSignal.timeout(config.deepseek.timeoutMs);
    const signal = AbortSignal.any([options.signal, timeout]);
    let response: Response;
    try {
      response = await fetch(`${config.deepseek.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.deepseek.apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify({
          model: this.model,
          messages,
          temperature: options.temperature,
          max_tokens: options.maxTokens,
          stream: true,
          stream_options: { include_usage: true },
        }),
        signal,
      });
    } catch (error) {
      if (options.signal.aborted) throw error;
      if (timeout.aborted) throw new UpstreamError('AI 服务响应超时，请稍后重试', 504, 'AI_TIMEOUT');
      throw new UpstreamError('无法连接 AI 服务，请稍后重试', 502, 'AI_NETWORK');
    }

    if (!response.ok) {
      const detail = (await response.text().catch(() => '')).slice(0, 500);
      const status = response.status === 401 || response.status === 403 ? 502 : 502;
      throw new UpstreamError(
        `AI 服务返回错误（${response.status}）${detail ? `：${detail}` : ''}`,
        status,
        'AI_UPSTREAM_HTTP',
      );
    }
    if (!response.body) throw new UpstreamError('AI 服务没有返回内容', 502, 'AI_EMPTY');

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let text = '';
    let usage: ProviderUsage | null = null;

    const handleEvent = (payload: string): boolean => {
      if (payload === '[DONE]') return true;
      let chunk: DeepSeekChunk;
      try {
        chunk = JSON.parse(payload) as DeepSeekChunk;
      } catch {
        return false;
      }
      if (chunk.usage) {
        usage = {
          promptTokens: Number(chunk.usage.prompt_tokens ?? 0),
          completionTokens: Number(chunk.usage.completion_tokens ?? 0),
          totalTokens: Number(chunk.usage.total_tokens ?? 0),
        };
        options.callbacks.onUsage?.(usage);
      }
      const delta = chunk.choices?.[0]?.delta?.content;
      if (delta) {
        text += delta;
        options.callbacks.onDelta(delta);
      }
      return false;
    };

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let boundary = buffer.indexOf('\n\n');
        while (boundary !== -1) {
          const rawEvent = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          const dataLines = rawEvent
            .split('\n')
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trim());
          for (const data of dataLines) {
            if (handleEvent(data)) {
              await reader.cancel().catch(() => undefined);
              break;
            }
          }
          boundary = buffer.indexOf('\n\n');
        }
      }
      if (buffer.trim()) {
        const tail = buffer
          .split('\n')
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trim());
        for (const data of tail) handleEvent(data);
      }
    } catch (error) {
      if (options.signal.aborted) throw error;
      if (timeout.aborted) throw new UpstreamError('AI 服务响应超时，请稍后重试', 504, 'AI_TIMEOUT');
      throw new UpstreamError('AI 流式响应中断，请重试', 502, 'AI_STREAM_INTERRUPTED');
    } finally {
      reader.releaseLock();
    }

    if (!text.trim()) throw new UpstreamError('AI 没有生成有效内容，请重试', 502, 'AI_EMPTY');
    return {
      text,
      usage: usage ?? estimateUsage(messages.map((message) => message.content).join('\n'), text),
      latencyMs: Date.now() - started,
      model: this.model,
      provider: this.name,
    };
  }
}
