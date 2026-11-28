import { config } from '../config.js';
import { DeepSeekProvider } from './deepseek.js';
import { MockProvider } from './mock.js';
import type { AIProvider } from './provider.js';

export function createProvider(provider: 'mock' | 'deepseek' = config.aiProvider): AIProvider {
  return provider === 'deepseek' ? new DeepSeekProvider() : new MockProvider();
}

export type { AIProvider, ChatMessage, ProviderUsage, StreamResult } from './provider.js';
