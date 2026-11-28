import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import { estimateTokens } from './analysis.js';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ProviderUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface StreamCallbacks {
  onDelta: (text: string) => void;
  onUsage?: (usage: ProviderUsage) => void;
}

export interface StreamResult {
  text: string;
  usage: ProviderUsage;
  latencyMs: number;
  model: string;
  provider: string;
}

export interface AIProvider {
  readonly name: string;
  readonly model: string;
  streamChat(
    messages: ChatMessage[],
    options: {
      temperature: number;
      maxTokens: number;
      signal: AbortSignal;
      callbacks: StreamCallbacks;
    },
  ): Promise<StreamResult>;
}

export class UpstreamError extends Error {
  constructor(
    message: string,
    readonly statusCode = 502,
    readonly code = 'AI_UPSTREAM_ERROR',
  ) {
    super(message);
    this.name = 'UpstreamError';
  }
}

export function providerName(): string {
  return config.aiProvider;
}

export function providerModel(): string {
  return config.aiProvider === 'deepseek' ? config.deepseek.model : 'mock-tarot-v1';
}

export function estimateUsage(prompt: string, completion: string): ProviderUsage {
  const promptTokens = estimateTokens(prompt);
  const completionTokens = estimateTokens(completion);
  return {
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
  };
}

export function requestId(): string {
  return randomUUID();
}
