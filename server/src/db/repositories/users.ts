import { Database, addDaysIso, newId, nowIso } from '../database.js';
import type { AccountType, AuthSessionRecord, UserRecord, UserRole } from '../../domain/types.js';

interface UserRow {
  id: string;
  account_type: AccountType;
  email: string | null;
  timezone: string;
  status: 'active' | 'disabled';
  role: UserRole;
  created_at: string;
  updated_at: string;
  last_login_at: string | null;
}

interface SessionRow {
  id: string;
  user_id: string;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
  last_seen_at: string;
}

function toUser(row: UserRow): UserRecord {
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

function toSession(row: SessionRow): AuthSessionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
  };
}

export class UsersRepository {
  constructor(private readonly db: Database) {}

  createGuest(timezone: string): UserRecord {
    const now = nowIso();
    const id = newId();
    this.db.run(
      `INSERT INTO users (id, account_type, timezone, status, created_at, updated_at)
       VALUES (?, 'guest', ?, 'active', ?, ?)`,
      id,
      timezone,
      now,
      now,
    );
    return {
      id,
      accountType: 'guest',
      email: null,
      timezone,
      status: 'active',
      role: 'user',
      createdAt: now,
      updatedAt: now,
      lastLoginAt: null,
    };
  }

  createRegistered(email: string, passwordHash: string, timezone: string): UserRecord {
    const now = nowIso();
    const id = newId();
    this.db.run(
      `INSERT INTO users (id, account_type, email, password_hash, timezone, status, created_at, updated_at)
       VALUES (?, 'registered', ?, ?, ?, 'active', ?, ?)`,
      id,
      email.toLowerCase(),
      passwordHash,
      timezone,
      now,
      now,
    );
    return {
      id,
      accountType: 'registered',
      email: email.toLowerCase(),
      timezone,
      status: 'active',
      role: 'user',
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
    };
  }

  findById(id: string): UserRecord | undefined {
    const row = this.db.get<UserRow>('SELECT * FROM users WHERE id = ?', id);
    return row ? toUser(row) : undefined;
  }

  findByEmail(email: string): UserRecord | undefined {
    const row = this.db.get<UserRow>('SELECT * FROM users WHERE email = ? COLLATE NOCASE', email);
    return row ? toUser(row) : undefined;
  }

  getPasswordHash(id: string): string | null {
    const row = this.db.get<{ password_hash: string | null }>(
      'SELECT password_hash FROM users WHERE id = ?',
      id,
    );
    return row?.password_hash ?? null;
  }

  upgradeGuest(id: string, email: string, passwordHash: string): UserRecord | undefined {
    const now = nowIso();
    const result = this.db.run(
      `UPDATE users
       SET account_type = 'registered', email = ?, password_hash = ?, updated_at = ?
       WHERE id = ? AND account_type = 'guest'`,
      email.toLowerCase(),
      passwordHash,
      now,
      id,
    );
    if (result.changes === 0) return undefined;
    return this.findById(id);
  }

  touchLogin(id: string): void {
    this.db.run('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?', nowIso(), nowIso(), id);
  }

  updateTimezone(id: string, timezone: string): void {
    this.db.run('UPDATE users SET timezone = ?, updated_at = ? WHERE id = ?', timezone, nowIso(), id);
  }

  setRole(id: string, role: UserRole): void {
    this.db.run('UPDATE users SET role = ?, updated_at = ? WHERE id = ?', role, nowIso(), id);
  }

  setPasswordHash(id: string, passwordHash: string): void {
    this.db.run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', passwordHash, nowIso(), id);
  }

  setStatus(id: string, status: 'active' | 'disabled'): void {
    this.db.run('UPDATE users SET status = ?, updated_at = ? WHERE id = ?', status, nowIso(), id);
  }

  delete(id: string): boolean {
    return this.db.run('DELETE FROM users WHERE id = ?', id).changes > 0;
  }

  countAdmins(): number {
    const row = this.db.get<{ count: number }>("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'");
    return Number(row?.count ?? 0);
  }
}

export class AuthSessionsRepository {
  constructor(private readonly db: Database) {}

  create(userId: string, tokenHash: string, ttlDays: number, userAgentHash: string | null): AuthSessionRecord {
    const id = newId();
    const now = nowIso();
    const expiresAt = addDaysIso(ttlDays);
    this.db.run(
      `INSERT INTO auth_sessions (id, user_id, token_hash, expires_at, created_at, last_seen_at, user_agent_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      id,
      userId,
      tokenHash,
      expiresAt,
      now,
      now,
      userAgentHash,
    );
    return {
      id,
      userId,
      expiresAt,
      revokedAt: null,
      createdAt: now,
      lastSeenAt: now,
    };
  }

  findValidByTokenHash(tokenHash: string): { session: AuthSessionRecord; user: UserRecord } | undefined {
    const row = this.db.get<
      SessionRow & {
        user_id: string;
        account_type: AccountType;
        email: string | null;
        timezone: string;
        status: 'active' | 'disabled';
        role: UserRole;
        user_created_at: string;
        user_updated_at: string;
        last_login_at: string | null;
      }
    >(
      `SELECT s.id, s.user_id, s.expires_at, s.revoked_at, s.created_at, s.last_seen_at,
              u.account_type, u.email, u.timezone, u.status, u.role,
              u.created_at AS user_created_at, u.updated_at AS user_updated_at, u.last_login_at
       FROM auth_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?
         AND s.revoked_at IS NULL
         AND s.expires_at > ?
         AND u.status = 'active'`,
      tokenHash,
      nowIso(),
    );
    if (!row) return undefined;
    return {
      session: toSession(row),
      user: {
        id: row.user_id,
        accountType: row.account_type,
        email: row.email,
        timezone: row.timezone,
        status: row.status,
        role: row.role,
        createdAt: row.user_created_at,
        updatedAt: row.user_updated_at,
        lastLoginAt: row.last_login_at,
      },
    };
  }

  touch(id: string): void {
    this.db.run('UPDATE auth_sessions SET last_seen_at = ? WHERE id = ?', nowIso(), id);
  }

  revoke(id: string): void {
    this.db.run(
      'UPDATE auth_sessions SET revoked_at = ?, last_seen_at = ? WHERE id = ? AND revoked_at IS NULL',
      nowIso(),
      nowIso(),
      id,
    );
  }

  revokeAllForUser(userId: string): void {
    this.db.run(
      'UPDATE auth_sessions SET revoked_at = ?, last_seen_at = ? WHERE user_id = ? AND revoked_at IS NULL',
      nowIso(),
      nowIso(),
      userId,
    );
  }

  deleteExpired(before = nowIso()): number {
    return this.db.run('DELETE FROM auth_sessions WHERE expires_at <= ?', before).changes;
  }
}
