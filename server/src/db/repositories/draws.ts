import { Database, newId, nowIso } from '../database.js';
import type {
  DrawPick,
  DrawSessionRecord,
  DrawSlot,
  Orientation,
} from '../../domain/types.js';

interface DrawRow {
  id: string;
  user_id: string;
  spread_id: string;
  mode: 'single' | 'multi' | 'spread';
  slots_json: string;
  picks_json: string;
  required_picks: number;
  status: 'open' | 'completed' | 'expired';
  expires_at: string;
  created_at: string;
  updated_at: string;
}

interface DailyRow {
  id: string;
  user_id: string;
  local_date: string;
  timezone: string;
  card_id: number;
  orientation: Orientation;
  created_at: string;
}

function toDraw(row: DrawRow): DrawSessionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    spreadId: row.spread_id,
    mode: row.mode,
    slots: JSON.parse(row.slots_json) as DrawSlot[],
    picks: JSON.parse(row.picks_json) as DrawPick[],
    requiredPicks: Number(row.required_picks),
    status: row.status,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class DrawsRepository {
  constructor(private readonly db: Database) {}

  create(input: {
    userId: string;
    spreadId: string;
    mode: 'single' | 'multi' | 'spread';
    slots: DrawSlot[];
    requiredPicks: number;
    expiresAt: string;
  }): DrawSessionRecord {
    const id = newId();
    const now = nowIso();
    this.db.run(
      `INSERT INTO draw_sessions
        (id, user_id, spread_id, mode, slots_json, picks_json, required_picks, status, expires_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, '[]', ?, 'open', ?, ?, ?)`,
      id,
      input.userId,
      input.spreadId,
      input.mode,
      JSON.stringify(input.slots),
      input.requiredPicks,
      input.expiresAt,
      now,
      now,
    );
    return this.get(input.userId, id)!;
  }

  get(userId: string, id: string): DrawSessionRecord | undefined {
    const row = this.db.get<DrawRow>(
      'SELECT * FROM draw_sessions WHERE id = ? AND user_id = ?',
      id,
      userId,
    );
    return row ? toDraw(row) : undefined;
  }

  updatePicks(userId: string, id: string, picks: DrawPick[]): DrawSessionRecord | undefined {
    this.db.run(
      'UPDATE draw_sessions SET picks_json = ?, updated_at = ? WHERE id = ? AND user_id = ?',
      JSON.stringify(picks),
      nowIso(),
      id,
      userId,
    );
    return this.get(userId, id);
  }

  complete(userId: string, id: string): void {
    this.db.run(
      "UPDATE draw_sessions SET status = 'completed', updated_at = ? WHERE id = ? AND user_id = ?",
      nowIso(),
      id,
      userId,
    );
  }

  expire(userId: string, id: string): void {
    this.db.run(
      "UPDATE draw_sessions SET status = 'expired', updated_at = ? WHERE id = ? AND user_id = ?",
      nowIso(),
      id,
      userId,
    );
  }

  findActive(userId: string, spreadId: string): DrawSessionRecord | undefined {
    const row = this.db.get<DrawRow>(
      `SELECT * FROM draw_sessions
       WHERE user_id = ? AND spread_id = ? AND status = 'open' AND expires_at > ?
       ORDER BY created_at DESC LIMIT 1`,
      userId,
      spreadId,
      nowIso(),
    );
    return row ? toDraw(row) : undefined;
  }

  getDaily(userId: string, localDate: string): DailyRow | undefined {
    return this.db.get<DailyRow>(
      'SELECT * FROM daily_draws WHERE user_id = ? AND local_date = ?',
      userId,
      localDate,
    );
  }

  createDaily(input: {
    userId: string;
    localDate: string;
    timezone: string;
    cardId: number;
    orientation: Orientation;
  }): DailyRow {
    const id = newId();
    const now = nowIso();
    this.db.run(
      `INSERT OR IGNORE INTO daily_draws
        (id, user_id, local_date, timezone, card_id, orientation, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      id,
      input.userId,
      input.localDate,
      input.timezone,
      input.cardId,
      input.orientation,
      now,
    );
    return this.getDaily(input.userId, input.localDate)!;
  }

  listDaily(userId: string, limit = 30): DailyRow[] {
    return this.db.all<DailyRow>(
      'SELECT * FROM daily_draws WHERE user_id = ? ORDER BY local_date DESC LIMIT ?',
      userId,
      Math.max(1, Math.min(limit, 100)),
    );
  }

  deleteDaily(userId: string, localDate: string): boolean {
    return (
      this.db.run(
        'DELETE FROM daily_draws WHERE user_id = ? AND local_date = ?',
        userId,
        localDate,
      ).changes > 0
    );
  }
}

export type { DailyRow };

