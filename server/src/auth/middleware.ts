import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { AppConfig } from '../config.js';
import { forbidden, unauthorized } from '../errors.js';
import type { AuthService } from './auth-service.js';

export function registerAuth(app: FastifyInstance, auth: AuthService, config: AppConfig): void {
  app.decorateRequest('user', null);
  app.decorateRequest('authSession', null);

  app.addHook('onRequest', async (request: FastifyRequest) => {
    const token = request.cookies?.[config.cookieName];
    if (!token) return;
    const found = auth.authenticate(token);
    if (!found) return;
    request.user = found.user;
    request.authSession = found.session;
  });
}

export async function requireUser(
  request: FastifyRequest,
  _reply: FastifyReply,
): Promise<void> {
  if (!request.user) throw unauthorized();
  if (request.user.accountType !== 'registered') {
    throw forbidden('游客模式已关闭，请先注册或登录');
  }
}

// Only used by the legacy guest-upgrade route. Core business APIs must use requireUser.
export async function requireSession(
  request: FastifyRequest,
  _reply: FastifyReply,
): Promise<void> {
  if (!request.user) throw unauthorized();
}

export async function requireAdmin(
  request: FastifyRequest,
  _reply: FastifyReply,
): Promise<void> {
  if (!request.user) throw unauthorized();
  if (request.user.status !== 'active') throw forbidden('管理员账号已被停用');
  if (request.user.accountType !== 'registered' || request.user.role !== 'admin') {
    throw forbidden('需要管理员权限');
  }
}

export function assertSameOrigin(request: FastifyRequest, config: AppConfig): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return;
  const origin = request.headers.origin;
  const site = request.headers['sec-fetch-site'];
  if (site === 'cross-site') throw forbidden('跨站请求被拒绝');
  if (!origin) return;
  if (origin === 'null') throw forbidden('跨站请求被拒绝');
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    throw forbidden('无效的来源');
  }
  const expectedHost = config.appOrigin ? new URL(config.appOrigin).host : request.headers.host;
  if (!expectedHost) throw forbidden('无法确认请求来源');
  if (parsed.host !== expectedHost) throw forbidden('跨站请求被拒绝');
  if (config.isProduction && parsed.protocol !== 'https:') {
    throw forbidden('生产环境要求 HTTPS');
  }
}
