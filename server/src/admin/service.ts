import type { AppConfig } from '../config.js';
import type { Database } from '../db/database.js';
import {
  AuthSessionsRepository,
  UsersRepository,
} from '../db/repositories/users.js';
import { AdminRepository, type AuditInput } from '../db/repositories/admin.js';
import type { AuthService, AuthResult } from '../auth/auth-service.js';
import type { UserRecord, UserRole } from '../domain/types.js';
import { conflict, forbidden, notFound } from '../errors.js';

export interface AdminActor {
  user: UserRecord;
  sessionId: string;
  ip: string | null;
}

export interface BootstrapResult {
  promoted: boolean;
  email: string;
  reason: string;
}

export interface CostEstimate {
  estimatedCost: number;
  costStatus: 'estimated' | 'unknown';
  currency: 'USD';
  inputPricePerMillion: number;
  outputPricePerMillion: number;
}

export function estimateCost(
  promptTokens: number,
  completionTokens: number,
  inputPricePerMillion: number,
  outputPricePerMillion: number,
): number {
  if (inputPricePerMillion <= 0 && outputPricePerMillion <= 0) return 0;
  const raw =
    (Math.max(0, promptTokens) / 1_000_000) * inputPricePerMillion +
    (Math.max(0, completionTokens) / 1_000_000) * outputPricePerMillion;
  return Math.round(raw * 1_000_000) / 1_000_000;
}

export class AdminService {
  readonly repo: AdminRepository;
  private readonly users: UsersRepository;
  private readonly sessions: AuthSessionsRepository;

  constructor(
    private readonly db: Database,
    private readonly config: AppConfig,
    private readonly auth: AuthService,
  ) {
    this.repo = new AdminRepository(db);
    this.users = new UsersRepository(db);
    this.sessions = new AuthSessionsRepository(db);
  }

  costEstimate(promptTokens = 0, completionTokens = 0): CostEstimate {
    const input = this.config.deepseek.inputPricePerMillion;
    const output = this.config.deepseek.outputPricePerMillion;
    return {
      estimatedCost: estimateCost(promptTokens, completionTokens, input, output),
      costStatus: input > 0 || output > 0 ? 'estimated' : 'unknown',
      currency: 'USD',
      inputPricePerMillion: input,
      outputPricePerMillion: output,
    };
  }

  bootstrapInitialAdmin(): BootstrapResult {
    const email = this.config.initialAdminEmail;
    if (!email) return { promoted: false, email: '', reason: 'INITIAL_ADMIN_EMAIL not set' };
    const user = this.users.findByEmail(email);
    if (!user) {
      return { promoted: false, email, reason: 'user not found; run the admin:create command first' };
    }
    if (user.accountType !== 'registered') {
      return { promoted: false, email, reason: 'user is a guest; run the admin:create command to create a password' };
    }
    if (user.role === 'admin') return { promoted: false, email, reason: 'already admin' };
    this.users.setRole(user.id, 'admin');
    this.audit({
      adminUserId: user.id,
      action: 'admin.bootstrap',
      targetType: 'user',
      targetId: user.id,
      result: 'success',
      ip: null,
      summary: `启动时按 INITIAL_ADMIN_EMAIL 提升管理员 ${email}`,
    });
    return { promoted: true, email, reason: 'promoted to admin' };
  }

  async login(email: string, password: string, userAgent: string | undefined, ip: string | null): Promise<AuthResult> {
    let result: AuthResult;
    try {
      result = await this.auth.login(email, password, userAgent);
    } catch (error) {
      this.audit({
        adminUserId: null,
        action: 'admin.login',
        targetType: 'admin_session',
        targetId: '',
        result: 'failure',
        ip,
        summary: `管理员登录失败：${email}`,
      });
      throw error;
    }
    if (result.user.role !== 'admin') {
      this.auth.logout(result.session.id);
      this.audit({
        adminUserId: result.user.id,
        action: 'admin.login',
        targetType: 'admin_session',
        targetId: result.session.id,
        result: 'failure',
        ip,
        summary: '非管理员账号尝试登录后台',
      });
      throw forbidden('该账号没有管理员权限');
    }
    this.audit({
      adminUserId: result.user.id,
      action: 'admin.login',
      targetType: 'admin_session',
      targetId: result.session.id,
      result: 'success',
      ip,
      summary: '管理员登录成功',
    });
    return result;
  }

  logout(actor: AdminActor): void {
    this.audit({
      adminUserId: actor.user.id,
      action: 'admin.logout',
      targetType: 'admin_session',
      targetId: actor.sessionId,
      result: 'success',
      ip: actor.ip,
      summary: '管理员主动退出',
    });
    if (actor.user.id) {
      this.sessions.revoke(actor.sessionId);
    }
  }

  disableUser(actor: AdminActor, targetId: string): UserRecord {
    const target = this.users.findById(targetId);
    if (!target) throw notFound('用户不存在');
    if (target.id === actor.user.id) throw conflict('不能停用当前登录的管理员账号');
    if (target.role === 'admin' && this.users.countAdmins() <= 1) {
      throw conflict('不能停用最后一个管理员');
    }
    this.db.transaction(() => {
      this.users.setStatus(target.id, 'disabled');
      this.sessions.revokeAllForUser(target.id);
    });
    this.audit({
      adminUserId: actor.user.id,
      action: 'user.disable',
      targetType: 'user',
      targetId: target.id,
      result: 'success',
      ip: actor.ip,
      summary: `停用用户 ${target.email ?? target.id}`,
    });
    return this.users.findById(target.id)!;
  }

  enableUser(actor: AdminActor, targetId: string): UserRecord {
    const target = this.users.findById(targetId);
    if (!target) throw notFound('用户不存在');
    this.users.setStatus(target.id, 'active');
    this.audit({
      adminUserId: actor.user.id,
      action: 'user.enable',
      targetType: 'user',
      targetId: target.id,
      result: 'success',
      ip: actor.ip,
      summary: `恢复用户 ${target.email ?? target.id}`,
    });
    return this.users.findById(target.id)!;
  }

  deleteUser(actor: AdminActor, targetId: string): void {
    const target = this.users.findById(targetId);
    if (!target) throw notFound('用户不存在');
    if (target.id === actor.user.id) throw conflict('不能删除当前登录的管理员账号');
    if (target.role === 'admin' && this.users.countAdmins() <= 1) {
      throw conflict('不能删除最后一个管理员');
    }
    this.db.transaction(() => {
      this.users.delete(target.id);
    });
    this.audit({
      adminUserId: actor.user.id,
      action: 'user.delete',
      targetType: 'user',
      targetId: target.id,
      result: 'success',
      ip: actor.ip,
      summary: `删除用户 ${target.email ?? target.id}`,
    });
  }

  setRole(actor: AdminActor, targetId: string, role: UserRole): UserRecord {
    const target = this.users.findById(targetId);
    if (!target) throw notFound('用户不存在');
    if (target.id === actor.user.id) throw conflict('不能修改当前登录管理员的角色');
    if (role === 'admin' && target.accountType !== 'registered') {
      throw conflict('只有已注册账号可以设为管理员');
    }
    if (target.role === 'admin' && role === 'user' && this.users.countAdmins() <= 1) {
      throw conflict('不能移除最后一个管理员');
    }
    this.users.setRole(target.id, role);
    this.audit({
      adminUserId: actor.user.id,
      action: 'admin.role_change',
      targetType: 'user',
      targetId: target.id,
      result: 'success',
      ip: actor.ip,
      summary: `将用户 ${target.email ?? target.id} 的角色改为 ${role}`,
    });
    return this.users.findById(target.id)!;
  }

  deleteReading(actor: AdminActor, readingId: string): void {
    const reading = this.repo.getReading(readingId);
    if (!reading) throw notFound('占卜记录不存在');
    this.repo.softDeleteReading(readingId);
    this.audit({
      adminUserId: actor.user.id,
      action: 'reading.delete',
      targetType: 'reading',
      targetId: readingId,
      result: 'success',
      ip: actor.ip,
      summary: `软删除占卜记录 ${readingId}`,
    });
  }

  audit(input: AuditInput): void {
    this.repo.audit(input);
  }
}
