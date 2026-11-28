import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { parseBody } from '../validation.js';
import { badRequest } from '../errors.js';
import { clearSessionCookie, setSessionCookie } from '../auth/cookies.js';
import { requireSession } from '../auth/middleware.js';

const timezoneSchema = z.string().min(1).max(64);

const guestSchema = z.object({
  timezone: timezoneSchema.optional(),
});

const registerSchema = z.object({
  email: z.string().email('邮箱格式不正确').max(254),
  password: z.string().min(8, '密码至少 8 位').max(128),
  timezone: timezoneSchema.optional(),
});

const loginSchema = z.object({
  email: z.string().email('邮箱格式不正确').max(254),
  password: z.string().min(1).max(128),
});

const timezoneBodySchema = z.object({
  timezone: timezoneSchema,
});

function publicUser(user: {
  id: string;
  accountType: string;
  email: string | null;
  timezone: string;
  role: string;
  createdAt: string;
}) {
  return {
    id: user.id,
    accountType: user.accountType,
    email: user.email,
    timezone: user.timezone,
    role: user.role,
    createdAt: user.createdAt,
  };
}

export async function registerAuthRoutes(app: FastifyInstance): Promise<void> {
  app.post('/api/v1/auth/guest', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request, reply) => {
    // Guest creation is kept only as an explicit legacy/test switch. It is off by default.
    if (!app.ctx.config.allowGuestCreation) {
      return reply.code(410).send({
        error: {
          code: 'GUEST_DISABLED',
          message: '游客模式已关闭，请先注册或登录',
          requestId: request.id,
        },
      });
    }
    if (request.user) {
      const readingCount = app.ctx.readings.count(request.user.id);
      return reply.send({ user: publicUser(request.user), created: false, readingCount });
    }
    const body = parseBody(guestSchema, request.body ?? {});
    const timezone = body.timezone ?? 'Asia/Shanghai';
    const result = app.ctx.auth.createGuest(timezone, request.headers['user-agent']);
    setSessionCookie(reply, app.ctx.config, result.token, result.ttlDays);
    return reply.code(201).send({
      user: publicUser(result.user),
      created: true,
      readingCount: 0,
    });
  });

  app.post('/api/v1/auth/register', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    const body = parseBody(registerSchema, request.body ?? {});
    const result = await app.ctx.auth.register(
      body.email,
      body.password,
      body.timezone ?? request.user?.timezone ?? 'Asia/Shanghai',
      request.user ?? undefined,
      request.headers['user-agent'],
    );
    setSessionCookie(reply, app.ctx.config, result.token, result.ttlDays);
    return reply.code(201).send({
      user: publicUser(result.user),
      upgraded: Boolean(request.user && request.user.accountType === 'guest'),
    });
  });

  app.post('/api/v1/auth/login', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    const body = parseBody(loginSchema, request.body ?? {});
    const result = await app.ctx.auth.login(body.email, body.password, request.headers['user-agent']);
    setSessionCookie(reply, app.ctx.config, result.token, result.ttlDays);
    return reply.send({ user: publicUser(result.user) });
  });

  app.post('/api/v1/auth/logout', async (request, reply) => {
    if (request.authSession) app.ctx.auth.logout(request.authSession.id);
    clearSessionCookie(reply, app.ctx.config);
    return reply.code(204).send();
  });

  app.post('/api/v1/auth/upgrade', { preHandler: requireSession }, async (request, reply) => {
    if (request.user!.accountType !== 'guest') throw badRequest('当前账号无需升级');
    const body = parseBody(registerSchema, request.body ?? {});
    const result = await app.ctx.auth.register(
      body.email,
      body.password,
      body.timezone ?? request.user!.timezone,
      request.user!,
      request.headers['user-agent'],
    );
    setSessionCookie(reply, app.ctx.config, result.token, result.ttlDays);
    return reply.send({ user: publicUser(result.user), upgraded: true });
  });

  app.get('/api/v1/auth/me', async (request, reply) => {
    if (!request.user) {
      return reply.send({ authenticated: false, guest: false, user: null, readingCount: 0 });
    }
    const registered = request.user.accountType === 'registered';
    return reply.send({
      authenticated: registered,
      guest: !registered,
      user: publicUser(request.user),
      readingCount: app.ctx.readings.count(request.user.id),
    });
  });

  app.patch('/api/v1/auth/me', { preHandler: requireSession }, async (request, reply) => {
    const body = parseBody(timezoneBodySchema, request.body ?? {});
    app.ctx.auth.updateTimezone(request.user!.id, body.timezone);
    const user = app.ctx.auth.getUser(request.user!.id)!;
    return reply.send({ user: publicUser(user) });
  });
}
