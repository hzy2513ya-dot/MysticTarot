import { Database, newId, nowIso, type SqlParam } from '../database.js';
import type { UserRole } from '../../domain/types.js';

export interface AdminUserRow {
  id: string;
  accountType: string;
  email: string | null;
  timezone: string;
  status: 'active' | 'disabled';
  role: UserRole;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

export interface AdminUserListRow extends AdminUserRow {
  readingCount: number;
  aiRequests: number;
  lastActiveAt: string | null;
}

export interface AdminReadingRow {
  id: string;
  userId: string;
  userEmail: string | null;
  kind: string;
  spreadId: string;
  spreadName: string;
  question: string;
  interpretation: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  cardCount: number;
  aiSessionCount: number;
}

export interface AdminAiUsageRow {
  id: string;
  userId: string;
  userEmail: string | null;
  readingId: string | null;
  aiSessionId: string | null;
  requestId: string;
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCost: number;
  latencyMs: number;
  status: string;
  errorCode: string | null;
  createdAt: string;
}

export interface AdminAuditRow {
  id: string;
  adminUserId: string | null;
  adminEmail: string | null;
  action: string;
  targetType: string;
  targetId: string;
  result: 'success' | 'failure';
  ip: string | null;
  summary: string;
  createdAt: string;
}

interface UserDbRow {
  id: string;
  account_type: string;
  email: string | null;
  timezone: string;
  status: 'active' | 'disabled';
  role: UserRole;
  created_at: string;
  updated_at: string;
  last_login_at: string | null;
  reading_count?: number;
  ai_requests?: number;
  last_active_at?: string | null;
}

interface ReadingDbRow {
  id: string;
  user_id: string;
  user_email: string | null;
  kind: string;
  spread_id: string;
  spread_name: string;
  question: string;
  interpretation: string | null;
  status: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  card_count: number;
  ai_session_count: number;
}

interface CardDbRow {
  id: string;
  reading_id: string;
  position_index: number;
  position_key: string;
  position_name: string;
  position_desc: string;
  card_id: number;
  card_name_snapshot: string;
  orientation: string;
  meaning_snapshot: string;
  element_snapshot: string;
  planet_snapshot: string;
}

interface AiSessionDbRow {
  id: string;
  reading_id: string;
  provider: string;
  model: string;
  depth: string;
  status: string;
  prompt_version: string;
  last_verdict: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

interface AiMessageDbRow {
  id: string;
  ai_session_id: string;
  sequence: number;
  role: string;
  content: string;
  token_count: number | null;
  status: string;
  created_at: string;
}

interface UsageDbRow {
  id: string;
  user_id: string;
  user_email: string | null;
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

interface AuditDbRow {
  id: string;
  admin_user_id: string | null;
  admin_email: string | null;
  action: string;
  target_type: string;
  target_id: string;
  result: 'success' | 'failure';
  ip: string | null;
  summary: string;
  created_at: string;
}

export interface AdminUserListOptions {
  limit: number;
  page: number;
  q: string;
  accountType: string;
  role: string;
  status: string;
  sort: 'newest' | 'oldest';
}

export interface AdminReadingListOptions {
  limit: number;
  page: number;
  q: string;
  userId: string;
  spreadId: string;
  kind: string;
  from: string;
  to: string;
  includeDeleted: boolean;
}

export interface AdminUsageListOptions {
  limit: number;
  page: number;
  userId: string;
  model: string;
  status: string;
  from: string;
  to: string;
}

export interface AdminAuditListOptions {
  limit: number;
  page: number;
  action: string;
  adminUserId: string;
  targetType: string;
  result: string;
}

export interface AuditInput {
  adminUserId: string | null;
  action: string;
  targetType: string;
  targetId: string;
  result: 'success' | 'failure';
  ip: string | null;
  summary: string;
}

function toUser(row: UserDbRow): AdminUserRow {
  return {
    id: row.id,
    accountType: row.account_type,
    email: row.email,
    timezone: row.timezone,
    status: row.status,
    role: row.role,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastLoginAt: row.last_login_at,
  };
}

function toReading(row: ReadingDbRow): AdminReadingRow {
  return {
    id: row.id,
    userId: row.user_id,
    userEmail: row.user_email,
    kind: row.kind,
    spreadId: row.spread_id,
    spreadName: row.spread_name,
    question: row.question,
    interpretation: row.interpretation,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    cardCount: Number(row.card_count),
    aiSessionCount: Number(row.ai_session_count),
  };
}

function toUsage(row: UsageDbRow): AdminAiUsageRow {
  return {
    id: row.id,
    userId: row.user_id,
    userEmail: row.user_email,
    readingId: row.reading_id,
    aiSessionId: row.ai_session_id,
    requestId: row.request_id,
    provider: row.provider,
    model: row.model,
    promptTokens: Number(row.prompt_tokens),
    completionTokens: Number(row.completion_tokens),
    totalTokens: Number(row.total_tokens),
    estimatedCost: Number(row.estimated_cost),
    latencyMs: Number(row.latency_ms),
    status: row.status,
    errorCode: row.error_code,
    createdAt: row.created_at,
  };
}

function toAudit(row: AuditDbRow): AdminAuditRow {
  return {
    id: row.id,
    adminUserId: row.admin_user_id,
    adminEmail: row.admin_email,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    result: row.result,
    ip: row.ip,
    summary: row.summary,
    createdAt: row.created_at,
  };
}

function dateKeys(days: number): string[] {
  const keys: string[] = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
    keys.push(d.toISOString().slice(0, 10));
  }
  return keys;
}

export class AdminRepository {
  constructor(private readonly db: Database) {}

  audit(input: AuditInput): void {
    this.db.run(
      `INSERT INTO admin_audit_logs
        (id, admin_user_id, action, target_type, target_id, result, ip, summary, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      newId(),
      input.adminUserId,
      input.action,
      input.targetType,
      input.targetId,
      input.result,
      input.ip,
      input.summary,
      nowIso(),
    );
  }

  listAudit(options: AdminAuditListOptions): { items: AdminAuditRow[]; total: number } {
    const where: string[] = [];
    const params: SqlParam[] = [];
    if (options.action) {
      where.push('a.action = ?');
      params.push(options.action);
    }
    if (options.adminUserId) {
      where.push('a.admin_user_id = ?');
      params.push(options.adminUserId);
    }
    if (options.targetType) {
      where.push('a.target_type = ?');
      params.push(options.targetType);
    }
    if (options.result) {
      where.push('a.result = ?');
      params.push(options.result);
    }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = Number(
      this.db.get<{ count: number }>(`SELECT COUNT(*) AS count FROM admin_audit_logs a ${clause}`, ...params)?.count ?? 0,
    );
    const rows = this.db.all<AuditDbRow>(
      `SELECT a.*, u.email AS admin_email
       FROM admin_audit_logs a
       LEFT JOIN users u ON u.id = a.admin_user_id
       ${clause}
       ORDER BY a.created_at DESC, a.id DESC
       LIMIT ? OFFSET ?`,
      ...params,
      options.limit,
      (options.page - 1) * options.limit,
    );
    return { items: rows.map(toAudit), total };
  }

  listUsers(options: AdminUserListOptions): { items: AdminUserListRow[]; total: number } {
    const where: string[] = [];
    const params: SqlParam[] = [];
    if (options.q) {
      where.push('(u.email LIKE ? OR u.id LIKE ?)');
      const like = `%${options.q}%`;
      params.push(like, like);
    }
    if (options.accountType) {
      where.push('u.account_type = ?');
      params.push(options.accountType);
    }
    if (options.role) {
      where.push('u.role = ?');
      params.push(options.role);
    }
    if (options.status) {
      where.push('u.status = ?');
      params.push(options.status);
    }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = Number(
      this.db.get<{ count: number }>(`SELECT COUNT(*) AS count FROM users u ${clause}`, ...params)?.count ?? 0,
    );
    const order = options.sort === 'oldest' ? 'ASC' : 'DESC';
    const rows = this.db.all<UserDbRow>(
      `SELECT u.*,
              (SELECT COUNT(*) FROM readings r WHERE r.user_id = u.id AND r.status != 'deleted') AS reading_count,
              (SELECT COUNT(*) FROM ai_usage a WHERE a.user_id = u.id) AS ai_requests,
              (SELECT MAX(s.last_seen_at) FROM auth_sessions s WHERE s.user_id = u.id) AS last_active_at
       FROM users u
       ${clause}
       ORDER BY u.created_at ${order}, u.id ${order}
       LIMIT ? OFFSET ?`,
      ...params,
      options.limit,
      (options.page - 1) * options.limit,
    );
    return {
      items: rows.map((row) => ({
        ...toUser(row),
        readingCount: Number(row.reading_count ?? 0),
        aiRequests: Number(row.ai_requests ?? 0),
        lastActiveAt: row.last_active_at ?? null,
      })),
      total,
    };
  }

  getUser(id: string): AdminUserListRow | undefined {
    const row = this.db.get<UserDbRow>(
      `SELECT u.*,
              (SELECT COUNT(*) FROM readings r WHERE r.user_id = u.id AND r.status != 'deleted') AS reading_count,
              (SELECT COUNT(*) FROM ai_usage a WHERE a.user_id = u.id) AS ai_requests,
              (SELECT MAX(s.last_seen_at) FROM auth_sessions s WHERE s.user_id = u.id) AS last_active_at
       FROM users u WHERE u.id = ?`,
      id,
    );
    return row
      ? {
          ...toUser(row),
          readingCount: Number(row.reading_count ?? 0),
          aiRequests: Number(row.ai_requests ?? 0),
          lastActiveAt: row.last_active_at ?? null,
        }
      : undefined;
  }

  getUserReadings(userId: string, limit = 10): AdminReadingRow[] {
    return this.db
      .all<ReadingDbRow>(
        `SELECT r.*, u.email AS user_email,
                (SELECT COUNT(*) FROM reading_cards c WHERE c.reading_id = r.id) AS card_count,
                (SELECT COUNT(*) FROM ai_sessions a WHERE a.reading_id = r.id) AS ai_session_count
         FROM readings r JOIN users u ON u.id = r.user_id
         WHERE r.user_id = ? AND r.status != 'deleted'
         ORDER BY r.created_at DESC LIMIT ?`,
        userId,
        limit,
      )
      .map(toReading);
  }

  getUserAiSummary(userId: string): {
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
      `SELECT COUNT(DISTINCT request_id) AS requests,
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

  countActiveSessions(userId: string): number {
    const row = this.db.get<{ count: number }>(
      "SELECT COUNT(*) AS count FROM auth_sessions WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?",
      userId,
      nowIso(),
    );
    return Number(row?.count ?? 0);
  }

  listReadings(options: AdminReadingListOptions): { items: AdminReadingRow[]; total: number } {
    const where: string[] = [];
    const params: SqlParam[] = [];
    if (!options.includeDeleted) where.push("r.status != 'deleted'");
    if (options.q) {
      where.push('(r.question LIKE ? OR r.id LIKE ? OR u.email LIKE ?)');
      const like = `%${options.q}%`;
      params.push(like, like, like);
    }
    if (options.userId) {
      where.push('r.user_id = ?');
      params.push(options.userId);
    }
    if (options.spreadId) {
      where.push('r.spread_id = ?');
      params.push(options.spreadId);
    }
    if (options.kind) {
      where.push('r.kind = ?');
      params.push(options.kind);
    }
    if (options.from) {
      where.push('r.created_at >= ?');
      params.push(options.from);
    }
    if (options.to) {
      where.push('r.created_at <= ?');
      params.push(options.to);
    }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = Number(
      this.db.get<{ count: number }>(
        `SELECT COUNT(*) AS count FROM readings r JOIN users u ON u.id = r.user_id ${clause}`,
        ...params,
      )?.count ?? 0,
    );
    const rows = this.db.all<ReadingDbRow>(
      `SELECT r.*, u.email AS user_email,
              (SELECT COUNT(*) FROM reading_cards c WHERE c.reading_id = r.id) AS card_count,
              (SELECT COUNT(*) FROM ai_sessions a WHERE a.reading_id = r.id) AS ai_session_count
       FROM readings r JOIN users u ON u.id = r.user_id
       ${clause}
       ORDER BY r.created_at DESC, r.id DESC
       LIMIT ? OFFSET ?`,
      ...params,
      options.limit,
      (options.page - 1) * options.limit,
    );
    return { items: rows.map(toReading), total };
  }

  getReading(id: string): { reading: AdminReadingRow; cards: CardDbRow[]; aiSessions: Array<AiSessionDbRow & { messages: AiMessageDbRow[] }> } | undefined {
    const row = this.db.get<ReadingDbRow>(
      `SELECT r.*, u.email AS user_email,
              (SELECT COUNT(*) FROM reading_cards c WHERE c.reading_id = r.id) AS card_count,
              (SELECT COUNT(*) FROM ai_sessions a WHERE a.reading_id = r.id) AS ai_session_count
       FROM readings r JOIN users u ON u.id = r.user_id
       WHERE r.id = ?`,
      id,
    );
    if (!row) return undefined;
    const cards = this.db.all<CardDbRow>(
      'SELECT * FROM reading_cards WHERE reading_id = ? ORDER BY position_index ASC',
      id,
    );
    const sessions = this.db.all<AiSessionDbRow>(
      'SELECT * FROM ai_sessions WHERE reading_id = ? ORDER BY created_at ASC',
      id,
    );
    return {
      reading: toReading(row),
      cards,
      aiSessions: sessions.map((session) => ({
        ...session,
        messages: this.db.all<AiMessageDbRow>(
          'SELECT * FROM ai_messages WHERE ai_session_id = ? ORDER BY sequence ASC',
          session.id,
        ),
      })),
    };
  }

  softDeleteReading(id: string): boolean {
    const now = nowIso();
    return (
      this.db.run(
        "UPDATE readings SET status = 'deleted', deleted_at = ?, updated_at = ? WHERE id = ? AND status != 'deleted'",
        now,
        now,
        id,
      ).changes > 0
    );
  }

  listUsage(options: AdminUsageListOptions): {
    items: AdminAiUsageRow[];
    total: number;
    summary: {
      requests: number;
      promptTokens: number;
      completionTokens: number;
      totalTokens: number;
      estimatedCost: number;
      success: number;
      failed: number;
      cancelled: number;
    };
  } {
    const where: string[] = [];
    const params: SqlParam[] = [];
    if (options.userId) {
      where.push('a.user_id = ?');
      params.push(options.userId);
    }
    if (options.model) {
      where.push('a.model = ?');
      params.push(options.model);
    }
    if (options.status) {
      where.push('a.status = ?');
      params.push(options.status);
    }
    if (options.from) {
      where.push('a.created_at >= ?');
      params.push(options.from);
    }
    if (options.to) {
      where.push('a.created_at <= ?');
      params.push(options.to);
    }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const summaryRow = this.db.get<{
      requests: number;
      prompt_tokens: number;
      completion_tokens: number;
      total_tokens: number;
      estimated_cost: number;
      success: number;
      failed: number;
      cancelled: number;
    }>(
      `SELECT COUNT(DISTINCT a.request_id) AS requests,
              COALESCE(SUM(a.prompt_tokens), 0) AS prompt_tokens,
              COALESCE(SUM(a.completion_tokens), 0) AS completion_tokens,
              COALESCE(SUM(a.total_tokens), 0) AS total_tokens,
              COALESCE(SUM(a.estimated_cost), 0) AS estimated_cost,
              COALESCE(SUM(CASE WHEN a.status = 'success' THEN 1 ELSE 0 END), 0) AS success,
              COALESCE(SUM(CASE WHEN a.status = 'error' THEN 1 ELSE 0 END), 0) AS failed,
              COALESCE(SUM(CASE WHEN a.status = 'cancelled' THEN 1 ELSE 0 END), 0) AS cancelled
       FROM ai_usage a ${clause}`,
      ...params,
    );
    const rows = this.db.all<UsageDbRow>(
      `SELECT a.*, u.email AS user_email
       FROM ai_usage a LEFT JOIN users u ON u.id = a.user_id
       ${clause}
       ORDER BY a.created_at DESC, a.id DESC
       LIMIT ? OFFSET ?`,
      ...params,
      options.limit,
      (options.page - 1) * options.limit,
    );
    return {
      items: rows.map(toUsage),
      total: Number(summaryRow?.requests ?? 0),
      summary: {
        requests: Number(summaryRow?.requests ?? 0),
        promptTokens: Number(summaryRow?.prompt_tokens ?? 0),
        completionTokens: Number(summaryRow?.completion_tokens ?? 0),
        totalTokens: Number(summaryRow?.total_tokens ?? 0),
        estimatedCost: Number(summaryRow?.estimated_cost ?? 0),
        success: Number(summaryRow?.success ?? 0),
        failed: Number(summaryRow?.failed ?? 0),
        cancelled: Number(summaryRow?.cancelled ?? 0),
      },
    };
  }

  listModels(): Array<{ model: string; provider: string; requests: number; tokens: number; cost: number }> {
    return this.db
      .all<{ model: string; provider: string; requests: number; tokens: number; cost: number }>(
        `SELECT model, provider, COUNT(DISTINCT request_id) AS requests,
                COALESCE(SUM(total_tokens), 0) AS tokens, COALESCE(SUM(estimated_cost), 0) AS cost
         FROM ai_usage GROUP BY model, provider ORDER BY requests DESC`,
      )
      .map((row) => ({
        model: row.model,
        provider: row.provider,
        requests: Number(row.requests),
        tokens: Number(row.tokens),
        cost: Number(row.cost),
      }));
  }

  dashboard(): {
    users: {
      total: number;
      registered: number;
      guests: number;
      admins: number;
      disabled: number;
      today: number;
      trend: Array<{ date: string; count: number }>;
    };
    readings: {
      total: number;
      today: number;
      spreads: Array<{ spreadId: string; spreadName: string; count: number }>;
      trend: Array<{ date: string; count: number }>;
    };
    ai: {
      requests: number;
      today: number;
      success: number;
      failed: number;
      cancelled: number;
      promptTokens: number;
      completionTokens: number;
      totalTokens: number;
      todayPromptTokens: number;
      todayCompletionTokens: number;
      trend: Array<{
        date: string;
        requests: number;
        success: number;
        failed: number;
        tokens: number;
        promptTokens: number;
        completionTokens: number;
      }>;
    };
    cost: { total: number; today: number; last7Days: number; trend: Array<{ date: string; cost: number }> };
  } {
    const days = dateKeys(7);
    const start = `${days[0]}T00:00:00.000Z`;
    const today = days[days.length - 1]!;

    const userCounts = this.db.get<{
      total: number;
      registered: number;
      guests: number;
      admins: number;
      disabled: number;
      today: number;
    }>(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN account_type = 'registered' THEN 1 ELSE 0 END), 0) AS registered,
              COALESCE(SUM(CASE WHEN account_type = 'guest' THEN 1 ELSE 0 END), 0) AS guests,
              COALESCE(SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END), 0) AS admins,
              COALESCE(SUM(CASE WHEN status = 'disabled' THEN 1 ELSE 0 END), 0) AS disabled,
              COALESCE(SUM(CASE WHEN substr(created_at, 1, 10) = ? THEN 1 ELSE 0 END), 0) AS today
       FROM users`,
      today,
    );
    const userTrendRows = this.db.all<{ day: string; count: number }>(
      "SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS count FROM users WHERE created_at >= ? GROUP BY day",
      start,
    );

    const readingCounts = this.db.get<{ total: number; today: number }>(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN substr(created_at, 1, 10) = ? THEN 1 ELSE 0 END), 0) AS today
       FROM readings WHERE status != 'deleted'`,
      today,
    );
    const readingTrendRows = this.db.all<{ day: string; count: number }>(
      "SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS count FROM readings WHERE status != 'deleted' AND created_at >= ? GROUP BY day",
      start,
    );
    const spreads = this.db
      .all<{ spread_id: string; spread_name: string; count: number }>(
        `SELECT spread_id, spread_name, COUNT(*) AS count
         FROM readings WHERE status != 'deleted'
         GROUP BY spread_id, spread_name ORDER BY count DESC`,
      )
      .map((row) => ({ spreadId: row.spread_id, spreadName: row.spread_name, count: Number(row.count) }));

    const usageCounts = this.db.get<{
      requests: number;
      today: number;
      success: number;
      failed: number;
      cancelled: number;
      prompt_tokens: number;
      completion_tokens: number;
      total_tokens: number;
      today_prompt_tokens: number;
      today_completion_tokens: number;
    }>(
      `SELECT COUNT(DISTINCT request_id) AS requests,
              COALESCE(SUM(CASE WHEN substr(created_at, 1, 10) = ? THEN 1 ELSE 0 END), 0) AS today,
              COALESCE(SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END), 0) AS success,
              COALESCE(SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END), 0) AS failed,
              COALESCE(SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END), 0) AS cancelled,
              COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
              COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
              COALESCE(SUM(total_tokens), 0) AS total_tokens,
              COALESCE(SUM(CASE WHEN substr(created_at, 1, 10) = ? THEN prompt_tokens ELSE 0 END), 0) AS today_prompt_tokens,
              COALESCE(SUM(CASE WHEN substr(created_at, 1, 10) = ? THEN completion_tokens ELSE 0 END), 0) AS today_completion_tokens
       FROM ai_usage`,
      today,
      today,
      today,
    );
    const aiTrendRows = this.db.all<{
      day: string;
      requests: number;
      success: number;
      failed: number;
      tokens: number;
      prompt_tokens: number;
      completion_tokens: number;
    }>(
      `SELECT substr(created_at, 1, 10) AS day,
              COUNT(DISTINCT request_id) AS requests,
              COALESCE(SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END), 0) AS success,
              COALESCE(SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END), 0) AS failed,
              COALESCE(SUM(total_tokens), 0) AS tokens,
              COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
              COALESCE(SUM(completion_tokens), 0) AS completion_tokens
       FROM ai_usage WHERE created_at >= ? GROUP BY day`,
      start,
    );
    const costRows = this.db.all<{ day: string; cost: number }>(
      "SELECT substr(created_at, 1, 10) AS day, COALESCE(SUM(estimated_cost), 0) AS cost FROM ai_usage WHERE created_at >= ? GROUP BY day",
      start,
    );
    const costTotal = Number(
      this.db.get<{ cost: number }>('SELECT COALESCE(SUM(estimated_cost), 0) AS cost FROM ai_usage')?.cost ?? 0,
    );
    const costToday = Number(
      this.db.get<{ cost: number }>(
        'SELECT COALESCE(SUM(estimated_cost), 0) AS cost FROM ai_usage WHERE substr(created_at, 1, 10) = ?',
        today,
      )?.cost ?? 0,
    );

    const mapCount = <T extends { day: string }>(rows: T[]) => new Map(rows.map((row) => [row.day, row]));
    const userTrend = mapCount(userTrendRows);
    const readingTrend = mapCount(readingTrendRows);
    const aiTrend = mapCount(aiTrendRows);
    const costTrend = mapCount(costRows);

    return {
      users: {
        total: Number(userCounts?.total ?? 0),
        registered: Number(userCounts?.registered ?? 0),
        guests: Number(userCounts?.guests ?? 0),
        admins: Number(userCounts?.admins ?? 0),
        disabled: Number(userCounts?.disabled ?? 0),
        today: Number(userCounts?.today ?? 0),
        trend: days.map((date) => ({ date, count: Number(userTrend.get(date)?.count ?? 0) })),
      },
      readings: {
        total: Number(readingCounts?.total ?? 0),
        today: Number(readingCounts?.today ?? 0),
        spreads,
        trend: days.map((date) => ({ date, count: Number(readingTrend.get(date)?.count ?? 0) })),
      },
      ai: {
        requests: Number(usageCounts?.requests ?? 0),
        today: Number(usageCounts?.today ?? 0),
        success: Number(usageCounts?.success ?? 0),
        failed: Number(usageCounts?.failed ?? 0),
        cancelled: Number(usageCounts?.cancelled ?? 0),
        promptTokens: Number(usageCounts?.prompt_tokens ?? 0),
        completionTokens: Number(usageCounts?.completion_tokens ?? 0),
        totalTokens: Number(usageCounts?.total_tokens ?? 0),
        todayPromptTokens: Number(usageCounts?.today_prompt_tokens ?? 0),
        todayCompletionTokens: Number(usageCounts?.today_completion_tokens ?? 0),
        trend: days.map((date) => {
          const row = aiTrend.get(date);
          return {
            date,
            requests: Number(row?.requests ?? 0),
            success: Number(row?.success ?? 0),
            failed: Number(row?.failed ?? 0),
            tokens: Number(row?.tokens ?? 0),
            promptTokens: Number(row?.prompt_tokens ?? 0),
            completionTokens: Number(row?.completion_tokens ?? 0),
          };
        }),
      },
      cost: {
        total: costTotal,
        today: costToday,
        last7Days: days.reduce((sum, date) => sum + Number(costTrend.get(date)?.cost ?? 0), 0),
        trend: days.map((date) => ({ date, cost: Number(costTrend.get(date)?.cost ?? 0) })),
      },
    };
  }
}
