import { Database, newId, nowIso } from '../database.js';
import { requireCard } from '../../domain/data.js';
import type {
  ReadingCardInput,
  ReadingCardRecord,
  ReadingDetail,
  ReadingKind,
  ReadingRecord,
  ReadingSummary,
} from '../../domain/types.js';

interface ReadingRow {
  id: string;
  user_id: string;
  client_legacy_id: string | null;
  kind: ReadingKind;
  spread_id: string;
  spread_name: string;
  question: string;
  interpretation: string | null;
  status: 'draft' | 'completed' | 'deleted';
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface ReadingCardRow {
  id: string;
  reading_id: string;
  position_index: number;
  position_key: string;
  position_name: string;
  position_desc: string;
  card_id: number;
  card_name_snapshot: string;
  orientation: '正位' | '逆位';
  meaning_snapshot: string;
  element_snapshot: string;
  planet_snapshot: string;
}

function toReading(row: ReadingRow): ReadingRecord {
  return {
    id: row.id,
    userId: row.user_id,
    clientLegacyId: row.client_legacy_id,
    kind: row.kind,
    spreadId: row.spread_id,
    spreadName: row.spread_name,
    question: row.question,
    interpretation: row.interpretation,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

function toCard(row: ReadingCardRow): ReadingCardRecord {
  return {
    id: row.id,
    readingId: row.reading_id,
    positionIndex: row.position_index,
    positionKey: row.position_key,
    positionName: row.position_name,
    positionDesc: row.position_desc,
    cardId: row.card_id,
    cardName: row.card_name_snapshot,
    orientation: row.orientation,
    meaning: row.meaning_snapshot,
    element: row.element_snapshot,
    planet: row.planet_snapshot,
  };
}

export interface CreateReadingInput {
  kind: ReadingKind;
  spreadId: string;
  spreadName: string;
  question: string;
  interpretation?: string | null;
  clientLegacyId?: string | null;
  cards: ReadingCardInput[];
  createdAt?: string;
}

export interface ListReadingsOptions {
  limit?: number;
  cursor?: string | null;
  includeDeleted?: boolean;
}

export interface ReadingPage {
  items: ReadingSummary[];
  nextCursor: string | null;
  total: number;
}

function encodeCursor(createdAt: string, id: string): string {
  return Buffer.from(JSON.stringify({ createdAt, id }), 'utf8').toString('base64url');
}

function decodeCursor(cursor: string): { createdAt: string; id: string } | null {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as {
      createdAt?: unknown;
      id?: unknown;
    };
    if (typeof parsed.createdAt !== 'string' || typeof parsed.id !== 'string') return null;
    return { createdAt: parsed.createdAt, id: parsed.id };
  } catch {
    return null;
  }
}

export class ReadingsRepository {
  constructor(private readonly db: Database) {}

  create(userId: string, input: CreateReadingInput): ReadingDetail {
    const id = newId();
    const now = nowIso();
    const createdAt = input.createdAt && !Number.isNaN(Date.parse(input.createdAt)) ? new Date(input.createdAt).toISOString() : now;
    this.db.transaction(() => {
      this.db.run(
        `INSERT INTO readings
          (id, user_id, client_legacy_id, kind, spread_id, spread_name, question, interpretation, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?)`,
        id,
        userId,
        input.clientLegacyId ?? null,
        input.kind,
        input.spreadId,
        input.spreadName,
        input.question,
        input.interpretation ?? null,
        createdAt,
        createdAt,
      );
      for (const entry of input.cards) {
        const card = requireCard(entry.cardId);
        this.db.run(
          `INSERT INTO reading_cards
            (id, reading_id, position_index, position_key, position_name, position_desc,
             card_id, card_name_snapshot, orientation, meaning_snapshot, element_snapshot, planet_snapshot)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          newId(),
          id,
          entry.positionIndex,
          entry.positionKey ?? '',
          entry.positionName,
          entry.positionDesc ?? '',
          entry.cardId,
          card.name,
          entry.orientation,
          entry.orientation === '逆位' ? card.reverse : card.meaning,
          card.element,
          card.planet,
        );
      }
    });
    return this.get(userId, id)!;
  }

  get(userId: string, id: string): ReadingDetail | undefined {
    const row = this.db.get<ReadingRow>(
      'SELECT * FROM readings WHERE id = ? AND user_id = ? AND status != ?',
      id,
      userId,
      'deleted',
    );
    if (!row) return undefined;
    const cards = this.db
      .all<ReadingCardRow>(
        'SELECT * FROM reading_cards WHERE reading_id = ? ORDER BY position_index ASC',
        id,
      )
      .map(toCard);
    return { ...toReading(row), cards };
  }

  getIncludingDeleted(userId: string, id: string): ReadingDetail | undefined {
    const row = this.db.get<ReadingRow>(
      'SELECT * FROM readings WHERE id = ? AND user_id = ?',
      id,
      userId,
    );
    if (!row) return undefined;
    const cards = this.db
      .all<ReadingCardRow>(
        'SELECT * FROM reading_cards WHERE reading_id = ? ORDER BY position_index ASC',
        id,
      )
      .map(toCard);
    return { ...toReading(row), cards };
  }

  findByLegacyId(userId: string, legacyId: string): ReadingRecord | undefined {
    const row = this.db.get<ReadingRow>(
      'SELECT * FROM readings WHERE user_id = ? AND client_legacy_id = ?',
      userId,
      legacyId,
    );
    return row ? toReading(row) : undefined;
  }

  list(userId: string, options: ListReadingsOptions = {}): ReadingPage {
    const limit = Math.max(1, Math.min(options.limit ?? 20, 50));
    const cursor = options.cursor ? decodeCursor(options.cursor) : null;
    const includeDeleted = options.includeDeleted === true;
    const clauses = ['r.user_id = ?'];
    const params: Array<string | number> = [userId];
    if (!includeDeleted) {
      clauses.push("r.status != 'deleted'");
    }
    if (cursor) {
      clauses.push('(r.created_at < ? OR (r.created_at = ? AND r.id < ?))');
      params.push(cursor.createdAt, cursor.createdAt, cursor.id);
    }
    const rows = this.db.all<
      ReadingRow & { card_count: number; first_card_name: string | null; has_ai: number }
    >(
      `SELECT r.*,
              (SELECT COUNT(*) FROM reading_cards c WHERE c.reading_id = r.id) AS card_count,
              (SELECT c.card_name_snapshot FROM reading_cards c WHERE c.reading_id = r.id ORDER BY c.position_index LIMIT 1) AS first_card_name,
              EXISTS (SELECT 1 FROM ai_sessions a WHERE a.reading_id = r.id AND a.status IN ('active','completed')) AS has_ai
       FROM readings r
       WHERE ${clauses.join(' AND ')}
       ORDER BY r.created_at DESC, r.id DESC
       LIMIT ?`,
      ...params,
      limit + 1,
    );
    const hasMore = rows.length > limit;
    const items = rows.slice(0, limit).map((row) => ({
      ...toReading(row),
      cardCount: Number(row.card_count),
      firstCardName: row.first_card_name,
      hasAi: Boolean(row.has_ai),
    }));
    const last = items.at(-1);
    const total = this.count(userId, includeDeleted);
    return {
      items,
      nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null,
      total,
    };
  }

  listAllForExport(userId: string): ReadingDetail[] {
    const rows = this.db.all<ReadingRow>(
      'SELECT * FROM readings WHERE user_id = ? ORDER BY created_at ASC',
      userId,
    );
    return rows.map((row) => {
      const cards = this.db
        .all<ReadingCardRow>(
          'SELECT * FROM reading_cards WHERE reading_id = ? ORDER BY position_index ASC',
          row.id,
        )
        .map(toCard);
      return { ...toReading(row), cards };
    });
  }

  count(userId: string, includeDeleted = false): number {
    const row = this.db.get<{ count: number }>(
      `SELECT COUNT(*) AS count FROM readings WHERE user_id = ?${includeDeleted ? '' : " AND status != 'deleted'"}`,
      userId,
    );
    return Number(row?.count ?? 0);
  }

  updateInterpretation(userId: string, id: string, text: string): void {
    this.db.run(
      'UPDATE readings SET interpretation = ?, updated_at = ? WHERE id = ? AND user_id = ?',
      text,
      nowIso(),
      id,
      userId,
    );
  }

  softDelete(userId: string, id: string): boolean {
    const now = nowIso();
    return (
      this.db.run(
        "UPDATE readings SET status = 'deleted', deleted_at = ?, updated_at = ? WHERE id = ? AND user_id = ? AND status != 'deleted'",
        now,
        now,
        id,
        userId,
      ).changes > 0
    );
  }

  clear(userId: string): number {
    const now = nowIso();
    return this.db.run(
      "UPDATE readings SET status = 'deleted', deleted_at = ?, updated_at = ? WHERE user_id = ? AND status != 'deleted'",
      now,
      now,
      userId,
    ).changes;
  }

  setStatus(userId: string, id: string, status: 'draft' | 'completed'): void {
    this.db.run(
      'UPDATE readings SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?',
      status,
      nowIso(),
      id,
      userId,
    );
  }
}
