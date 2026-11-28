import type { AppConfig } from '../config.js';
import { conflict, unauthorized } from '../errors.js';
import type { Database } from '../db/database.js';
import {
  AuthSessionsRepository,
  UsersRepository,
} from '../db/repositories/users.js';
import type { AuthSessionRecord, UserRecord } from '../domain/types.js';
import { hashPassword, verifyPassword, validatePassword } from './passwords.js';
import { createSessionToken, hashToken, hashUserAgent } from './tokens.js';

export interface AuthResult {
  user: UserRecord;
  session: AuthSessionRecord;
  token: string;
  ttlDays: number;
}

export interface AuthenticatedRequest {
  user: UserRecord;
  session: AuthSessionRecord;
}

export function isValidTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export class AuthService {
  private readonly users: UsersRepository;
  private readonly sessions: AuthSessionsRepository;

  constructor(
    private readonly db: Database,
    private readonly config: AppConfig,
  ) {
    this.users = new UsersRepository(db);
    this.sessions = new AuthSessionsRepository(db);
  }

  private ttlFor(user: UserRecord): number {
    return user.accountType === 'guest' ? this.config.guestTtlDays : this.config.sessionTtlDays;
  }

  private issue(user: UserRecord, userAgent: string | undefined): AuthResult {
    const token = createSessionToken();
    const ttlDays = this.ttlFor(user);
    const session = this.sessions.create(
      user.id,
      hashToken(token),
      ttlDays,
      hashUserAgent(userAgent),
    );
    return { user, session, token, ttlDays };
  }

  createGuest(timezone: string, userAgent: string | undefined): AuthResult {
    const tz = isValidTimezone(timezone) ? timezone : 'Asia/Shanghai';
    const user = this.users.createGuest(tz);
    return this.issue(user, userAgent);
  }

  async register(
    email: string,
    password: string,
    timezone: string,
    currentUser: UserRecord | undefined,
    userAgent: string | undefined,
  ): Promise<AuthResult> {
    const normalizedEmail = normalizeEmail(email);
    const passwordError = validatePassword(password);
    if (passwordError) throw conflict(passwordError);
    const existing = this.users.findByEmail(normalizedEmail);
    if (existing) throw conflict('该邮箱已注册');
    if (currentUser?.accountType === 'registered') {
      throw conflict('当前账号已是注册账号');
    }

    const passwordHash = await hashPassword(password);
    const tz = isValidTimezone(timezone) ? timezone : currentUser?.timezone ?? 'Asia/Shanghai';

    if (currentUser?.accountType === 'guest') {
      const upgraded = this.db.transaction(() => {
        const user = this.users.upgradeGuest(currentUser.id, normalizedEmail, passwordHash);
        if (!user) throw conflict('当前游客账号无法升级');
        this.sessions.revokeAllForUser(currentUser.id);
        this.users.touchLogin(currentUser.id);
        return user;
      });
      return this.issue(upgraded, userAgent);
    }

    const user = this.users.createRegistered(normalizedEmail, passwordHash, tz);
    return this.issue(user, userAgent);
  }

  async login(
    email: string,
    password: string,
    userAgent: string | undefined,
  ): Promise<AuthResult> {
    const user = this.users.findByEmail(normalizeEmail(email));
    if (!user) throw unauthorized('邮箱或密码不正确');
    if (user.status !== 'active') throw unauthorized('账号已被停用');
    const passwordHash = this.users.getPasswordHash(user.id);
    if (!passwordHash || !(await verifyPassword(passwordHash, password))) {
      throw unauthorized('邮箱或密码不正确');
    }
    this.users.touchLogin(user.id);
    return this.issue(user, userAgent);
  }

  authenticate(token: string): AuthenticatedRequest | undefined {
    const found = this.sessions.findValidByTokenHash(hashToken(token));
    if (!found) return undefined;
    const lastSeen = Date.parse(found.session.lastSeenAt);
    if (!Number.isFinite(lastSeen) || Date.now() - lastSeen > 5 * 60 * 1000) {
      this.sessions.touch(found.session.id);
    }
    return found;
  }

  logout(sessionId: string): void {
    this.sessions.revoke(sessionId);
  }

  getUser(userId: string): UserRecord | undefined {
    return this.users.findById(userId);
  }

  updateTimezone(userId: string, timezone: string): void {
    if (!isValidTimezone(timezone)) throw conflict('无效的时区');
    this.users.updateTimezone(userId, timezone);
  }
}
