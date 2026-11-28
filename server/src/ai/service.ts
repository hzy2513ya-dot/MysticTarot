import { config } from '../config.js';
import { conflict, notFound } from '../errors.js';
import { getSpread, requireCard } from '../domain/data.js';
import type { AiDepth, AiSessionRecord, ReadingDetail } from '../domain/types.js';
import type { AiRepository } from '../db/repositories/ai.js';
import type { ReadingsRepository } from '../db/repositories/readings.js';
import { analyzeQuestion, type ReadingForAnalysis } from './analysis.js';
import { createProvider } from './index.js';
import {
  composeFollowupPrompt,
  composeReadingPrompt,
  followupContextFrom,
  type ComposedPrompt,
} from './prompt.js';
import type { AIProvider, ChatMessage, ProviderUsage } from './provider.js';

const AI_PARAMS: Record<AiDepth | 'followup', { temperature: number; maxTokens: number }> = {
  simple: { temperature: 0.7, maxTokens: 700 },
  standard: { temperature: 0.7, maxTokens: 1200 },
  complex: { temperature: 0.65, maxTokens: 1800 },
  followup: { temperature: 0.65, maxTokens: 900 },
};

export interface SessionStreamInput {
  userId: string;
  sessionId: string;
  content: string;
  clientSignal: AbortSignal;
  write: (chunk: string) => void;
}

export interface SessionStreamResult {
  sessionId: string;
  messageId: string;
  usage: ProviderUsage;
  verdict: string | null;
  text: string;
}

function readingForAnalysis(reading: ReadingDetail): ReadingForAnalysis {
  const spread = getSpread(reading.spreadId);
  return {
    spreadId: reading.spreadId,
    spreadName: reading.spreadName,
    layoutType: spread?.layoutType ?? '',
    question: reading.question,
    cards: reading.cards.map((item) => {
      const position = spread?.positions[item.positionIndex];
      return {
        card: requireCard(item.cardId),
        orientation: item.orientation,
        position: item.positionName,
        positionDesc: item.positionDesc,
        layer: position?.layer ?? '',
      };
    }),
  };
}

export function extractVerdict(text: string): string | null {
  const match = text.match(/(?:核心判断|核心诊断|判断)[：:]\s*([^\n]{2,220})/);
  if (match?.[1]) return match[1].trim();
  const first = text
    .split(/\n+/)
    .map((line) => line.replace(/^[#*\-\d.\s]+/, '').trim())
    .find((line) => line.length >= 12);
  return first ? first.slice(0, 220) : null;
}

function estimateCost(usage: ProviderUsage, provider: string): number {
  if (provider !== 'deepseek') return 0;
  return (
    (usage.promptTokens / 1_000_000) * config.deepseek.inputPricePerMillion +
    (usage.completionTokens / 1_000_000) * config.deepseek.outputPricePerMillion
  );
}

function sseData(data: unknown): string {
  return `data: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`;
}

export class AiService {
  private readonly provider: AIProvider;
  private readonly activeControllers = new Map<string, AbortController>();

  constructor(
    private readonly ai: AiRepository,
    private readonly readings: ReadingsRepository,
    provider: AIProvider = createProvider(),
  ) {
    this.provider = provider;
  }

  createOrResumeSession(
    userId: string,
    readingId: string,
    requestedDepth?: AiDepth,
  ): { session: AiSessionRecord; resumed: boolean } {
    const reading = this.getReading(userId, readingId);
    const existing = this.ai.getSessionForReading(userId, readingId);
    if (existing?.status === 'active') {
      return { session: existing, resumed: true };
    }
    const sessions = this.ai.listSessionsForReading(userId, readingId);
    if (sessions.length >= config.ai.maxSessionsPerReading) {
      throw conflict(`每个解读最多创建 ${config.ai.maxSessionsPerReading} 个 AI 会话`);
    }
    const analysis = analyzeQuestion(reading.question, {
      cardCount: reading.cards.length,
      reversalCount: reading.cards.filter((card) => card.orientation === '逆位').length,
    });
    const depth = requestedDepth ?? analysis.complexity;
    const session = this.ai.createSession({
      userId,
      readingId,
      provider: this.provider.name,
      model: this.provider.model,
      depth,
      promptVersion: '2.1-server',
    });
    return { session, resumed: false };
  }

  getSession(userId: string, sessionId: string): AiSessionRecord {
    const session = this.ai.getSession(userId, sessionId);
    if (!session) throw notFound('AI 会话不存在');
    return session;
  }

  getSessionDetail(userId: string, sessionId: string) {
    const session = this.getSession(userId, sessionId);
    const messages = this.ai
      .listMessages(sessionId)
      .filter((message) => message.role !== 'system')
      .map((message) => ({
        id: message.id,
        role: message.role,
        content: message.content,
        status: message.status,
        createdAt: message.createdAt,
      }));
    return { session, messages };
  }

  cancel(sessionId: string): boolean {
    const controller = this.activeControllers.get(sessionId);
    if (!controller) return false;
    controller.abort();
    return true;
  }

  async streamSession(input: SessionStreamInput): Promise<SessionStreamResult> {
    const session = this.getSession(input.userId, input.sessionId);
    if (session.status !== 'active') throw conflict('该 AI 会话已结束，请新建会话');
    if (this.activeControllers.has(input.sessionId)) throw conflict('该会话正在生成中，请稍候');

    const reading = this.getReading(input.userId, session.readingId);
    const existingMessages = this.ai.listMessages(input.sessionId);
    if (existingMessages.length + 2 > config.ai.maxMessagesPerSession) {
      throw conflict('该会话消息数已达上限，请新建会话');
    }

    const controller = new AbortController();
    const signal = AbortSignal.any([input.clientSignal, controller.signal]);
    const started = Date.now();
    const requestId = `${input.sessionId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const assistantCount = existingMessages.filter((message) => message.role === 'assistant').length;
    const content = input.content.trim();

    let prompt: ComposedPrompt;
    let displayUser: string;
    if (assistantCount === 0) {
      const effectiveReading = reading.question.trim() || !content ? reading : { ...reading, question: content };
      prompt = composeReadingPrompt(readingForAnalysis(effectiveReading));
      displayUser = effectiveReading.question.trim() || '（未提供具体问题）';
    } else {
      if (!content) throw conflict('请输入追问内容');
      if (content.length > config.ai.maxFollowupChars) {
        throw conflict(`追问不能超过 ${config.ai.maxFollowupChars} 字`);
      }
      const recent = existingMessages
        .filter((message) => message.role !== 'system')
        .slice(-8)
        .map((message) => ({ role: message.role, content: message.content }));
      prompt = composeFollowupPrompt(
        followupContextFrom(readingForAnalysis(reading), session.lastVerdict, recent),
        content,
      );
      displayUser = content;
    }

    const messages: ChatMessage[] = [
      { role: 'system', content: prompt.system },
      { role: 'user', content: prompt.user },
    ];
    const params = AI_PARAMS[prompt.depth === 'followup' ? 'followup' : prompt.depth];
    let text = '';
    let usage: ProviderUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };

    this.activeControllers.set(input.sessionId, controller);
    try {
      input.write(
        sseData({
          type: 'meta',
          sessionId: session.id,
          requestId,
          depth: prompt.depth,
          estimatedPromptTokens: prompt.estimatedTokens,
          provider: this.provider.name,
          model: this.provider.model,
          promptVersion: prompt.promptVersion,
        }),
      );

      const result = await this.provider.streamChat(messages, {
        temperature: params.temperature,
        maxTokens: params.maxTokens,
        signal,
        callbacks: {
          onDelta: (delta) => {
            text += delta;
            input.write(sseData({ choices: [{ index: 0, delta: { content: delta } }] }));
          },
          onUsage: (next) => {
            usage = next;
          },
        },
      });
      usage = result.usage;
      text = result.text || text;

      const userMessage = this.ai.addMessage(session.id, 'user', displayUser);
      const verdict = extractVerdict(text);
      const assistantMessage = this.ai.addMessage(session.id, 'assistant', text);
      if (verdict) this.ai.setVerdict(session.id, verdict);
      const cost = estimateCost(usage, this.provider.name);
      this.ai.addUsage({
        userId: input.userId,
        readingId: reading.id,
        aiSessionId: session.id,
        requestId,
        provider: this.provider.name,
        model: this.provider.model,
        promptTokens: usage.promptTokens,
        completionTokens: usage.completionTokens,
        totalTokens: usage.totalTokens,
        estimatedCost: cost,
        latencyMs: Date.now() - started,
        status: 'success',
        errorCode: null,
      });
      if (existingMessages.length + 2 >= config.ai.maxMessagesPerSession) {
        this.ai.setStatus(session.id, 'completed', verdict);
      }
      input.write(
        sseData({
          type: 'done',
          sessionId: session.id,
          userMessageId: userMessage.id,
          messageId: assistantMessage.id,
          verdict,
          usage,
          cost,
        }),
      );
      input.write('data: [DONE]\n\n');
      return {
        sessionId: session.id,
        messageId: assistantMessage.id,
        usage,
        verdict,
        text,
      };
    } catch (error) {
      const aborted = signal.aborted;
      const message = aborted
        ? '生成已取消'
        : error instanceof Error
          ? error.message
          : 'AI 生成失败，请重试';
      this.ai.addUsage({
        userId: input.userId,
        readingId: reading.id,
        aiSessionId: session.id,
        requestId,
        provider: this.provider.name,
        model: this.provider.model,
        promptTokens: usage.promptTokens,
        completionTokens: usage.completionTokens,
        totalTokens: usage.totalTokens,
        estimatedCost: 0,
        latencyMs: Date.now() - started,
        status: aborted ? 'cancelled' : 'error',
        errorCode: aborted ? 'CANCELLED' : 'AI_ERROR',
      });
      input.write(
        sseData({
          type: aborted ? 'aborted' : 'error',
          code: aborted ? 'CANCELLED' : 'AI_ERROR',
          message,
        }),
      );
      if (!aborted) input.write('data: [DONE]\n\n');
      throw error;
    } finally {
      this.activeControllers.delete(input.sessionId);
    }
  }

  private getReading(userId: string, readingId: string): ReadingDetail {
    const reading = this.readings.get(userId, readingId);
    if (!reading) throw notFound('解读记录不存在');
    return reading;
  }
}
