import { Database, newId, nowIso } from '../database.js';
import type {
  AiDepth,
  AiMessageRecord,
  AiRole,
  AiSessionRecord,
  AiUsageRecord,
} from '../../domain/types.js';

interface AiSessionRow {
  id: string;
  user_id: string;
  reading_id: string;
  provider: string;
  model: string;
  depth: AiDepth;
  status: 'active' | 'completed' | 'cancelled' | 'failed';
  prompt_version: string;
  last_verdict: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

interface AiMessageRow {
  id: string;
  ai_session_id: string;
  sequence: number;
  role: AiRole;
  content: string;
  token_count: number | null;
  status: 'complete' | 'partial' | 'failed';
  created_at: string;
}

interface AiUsageRow {
  id: string;
  user_id: string;
  reading_id: string | null;
  ai_session_id: string | null;
  request_id: string;
  provider: string;
  model: string;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  estimated_cost: number;
  latency_ms: number;
  status: string;
  error_code: string | null;
  created_at: string;
}

function toSession(row: AiSessionRow): AiSessionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    readingId: row.reading_id,
    provider: row.provider,
    model: row.model,
    depth: row.depth,
    status: row.status,
    promptVersion: row.prompt_version,
    lastVerdict: row.last_verdict,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
  };
}

function toMessage(row: AiMessageRow): AiMessageRecord {
  return {
    id: row.id,
    aiSessionId: row.ai_session_id,
    sequence: row.sequence,
    role: row.role,
    content: row.content,
    tokenCount: row.token_count,
    status: row.status,
    createdAt: row.created_at,
  };
}

function toUsage(row: AiUsageRow): AiUsageRecord {
  return {
    id: row.id,
    userId: row.user_id,
    readingId: row.reading_id,
    aiSessionId: row.ai_session_id,
    requestId: row.request_id,
    provider: row.provider,
    model: row.model,
    promptTokens: row.prompt_tokens,
    completionTokens: row.completion_tokens,
    totalTokens: row.total_tokens,
    estimatedCost: row.estimated_cost,
    latencyMs: row.latency_ms,
    status: row.status,
    errorCode: row.error_code,
    createdAt: row.created_at,
  };
}

export interface CreateAiSessionInput {
  userId: string;
  readingId: string;
  provider: string;
  model: string;
  depth: AiDepth;
  promptVersion: string;
}

export class AiRepository {
  constructor(private readonly db: Database) {}

  createSession(input: CreateAiSessionInput): AiSessionRecord {
    const id = newId();
    const now = nowIso();
    this.db.transaction(() => {
      this.db.run(
        `UPDATE ai_sessions
         SET status = 'completed', completed_at = COALESCE(completed_at, ?), updated_at = ?
         WHERE reading_id = ? AND status = 'active'`,
        now,
        now,
        input.readingId,
      );
      this.db.run(
        `INSERT INTO ai_sessions
          (id, user_id, reading_id, provider, model, depth, status, prompt_version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
        id,
        input.userId,
        input.readingId,
        input.provider,
        input.model,
        input.depth,
        input.promptVersion,
        now,
        now,
      );
    });
    return this.getSession(input.userId, id)!;
  }

  getSession(userId: string, id: string): AiSessionRecord | undefined {
    const row = this.db.get<AiSessionRow>(
      'SELECT * FROM ai_sessions WHERE id = ? AND user_id = ?',
      id,
      userId,
    );
    return row ? toSession(row) : undefined;
  }

  getSessionForReading(userId: string, readingId: string): AiSessionRecord | undefined {
    const row = this.db.get<AiSessionRow>(
      `SELECT * FROM ai_sessions
       WHERE user_id = ? AND reading_id = ?
       ORDER BY (status = 'active') DESC, created_at DESC
       LIMIT 1`,
      userId,
      readingId,
    );
    return row ? toSession(row) : undefined;
  }

  listSessionsForReading(userId: string, readingId: string): AiSessionRecord[] {
    return this.db
      .all<AiSessionRow>(
        'SELECT * FROM ai_sessions WHERE user_id = ? AND reading_id = ? ORDER BY created_at ASC',
        userId,
        readingId,
      )
      .map(toSession);
  }

  listMessages(sessionId: string): AiMessageRecord[] {
    return this.db
      .all<AiMessageRow>(
        'SELECT * FROM ai_messages WHERE ai_session_id = ? ORDER BY sequence ASC',
        sessionId,
      )
      .map(toMessage);
  }

  getLastMessage(sessionId: string, role?: AiRole): AiMessageRecord | undefined {
    const row = role
      ? this.db.get<AiMessageRow>(
          'SELECT * FROM ai_messages WHERE ai_session_id = ? AND role = ? ORDER BY sequence DESC LIMIT 1',
          sessionId,
          role,
        )
      : this.db.get<AiMessageRow>(
          'SELECT * FROM ai_messages WHERE ai_session_id = ? ORDER BY sequence DESC LIMIT 1',
          sessionId,
        );
    return row ? toMessage(row) : undefined;
  }

  addMessage(
    sessionId: string,
    role: AiRole,
    content: string,
    status: 'complete' | 'partial' | 'failed' = 'complete',
    tokenCount: number | null = null,
  ): AiMessageRecord {
    const id = newId();
    const now = nowIso();
    const sequence = this.db.transaction(() => {
      const row = this.db.get<{ next: number }>(
        'SELECT COALESCE(MAX(sequence), 0) + 1 AS next FROM ai_messages WHERE ai_session_id = ?',
        sessionId,
      );
      const next = Number(row?.next ?? 1);
      this.db.run(
        `INSERT INTO ai_messages
          (id, ai_session_id, sequence, role, content, token_count, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        sessionId,
        next,
        role,
        content,
        tokenCount,
        status,
        now,
      );
      return next;
    });
    return {
      id,
      aiSessionId: sessionId,
      sequence,
      role,
      content,
      tokenCount,
      status,
      createdAt: now,
    };
  }

  setStatus(
    sessionId: string,
    status: 'active' | 'completed' | 'cancelled' | 'failed',
    lastVerdict?: string | null,
  ): void {
    const now = nowIso();
    this.db.run(
      `UPDATE ai_sessions
       SET status = ?, last_verdict = COALESCE(?, last_verdict), updated_at = ?,
           completed_at = CASE WHEN ? IN ('completed','cancelled','failed') THEN ? ELSE completed_at END
       WHERE id = ?`,
      status,
      lastVerdict ?? null,
      now,
      status,
      now,
      sessionId,
    );
  }

  setVerdict(sessionId: string, verdict: string | null): void {
    this.db.run(
      'UPDATE ai_sessions SET last_verdict = ?, updated_at = ? WHERE id = ?',
      verdict,
      nowIso(),
      sessionId,
    );
  }

  addUsage(input: Omit<AiUsageRecord, 'id' | 'createdAt'>): AiUsageRecord {
    const id = newId();
    const now = nowIso();
    this.db.run(
      `INSERT INTO ai_usage
        (id, user_id, reading_id, ai_session_id, request_id, provider, model,
         prompt_tokens, completion_tokens, total_tokens, estimated_cost, latency_ms,
         status, error_code, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      input.userId,
      input.readingId,
      input.aiSessionId,
      input.requestId,
      input.provider,
      input.model,
      input.promptTokens,
      input.completionTokens,
      input.totalTokens,
      input.estimatedCost,
      input.latencyMs,
      input.status,
      input.errorCode,
      now,
    );
    return { ...input, id, createdAt: now };
  }

  listUsage(userId: string, limit = 20): AiUsageRecord[] {
    return this.db
      .all<AiUsageRow>(
        'SELECT * FROM ai_usage WHERE user_id = ? ORDER BY created_at DESC LIMIT ?',
        userId,
        Math.max(1, Math.min(limit, 100)),
      )
      .map(toUsage);
  }

  usageSummary(userId: string): {
    requests: number;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    estimatedCost: number;
  } {
    const row = this.db.get<{
      requests: number;
      prompt_tokens: number;
      completion_tokens: number;
      total_tokens: number;
      estimated_cost: number;
    }>(
      `SELECT COUNT(*) AS requests,
              COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
              COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
              COALESCE(SUM(total_tokens), 0) AS total_tokens,
              COALESCE(SUM(estimated_cost), 0) AS estimated_cost
       FROM ai_usage WHERE user_id = ?`,
      userId,
    );
    return {
      requests: Number(row?.requests ?? 0),
      promptTokens: Number(row?.prompt_tokens ?? 0),
      completionTokens: Number(row?.completion_tokens ?? 0),
      totalTokens: Number(row?.total_tokens ?? 0),
      estimatedCost: Number(row?.estimated_cost ?? 0),
    };
  }

  deleteSessionsForReading(userId: string, readingId: string): void {
    this.db.run(
      'DELETE FROM ai_sessions WHERE user_id = ? AND reading_id = ?',
      userId,
      readingId,
    );
  }
}

export type { AiUsageRow };
