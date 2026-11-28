import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { notFound } from '../errors.js';
import { requireAdmin } from '../auth/middleware.js';
import { clearSessionCookie, setSessionCookie } from '../auth/cookies.js';
import { parseBody, parseDateRange, parseParams, parseQuery } from '../validation.js';
import { estimateCost, type AdminActor } from '../admin/service.js';

const pageSchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const loginSchema = z.object({
  email: z.string().email('邮箱格式不正确').max(254),
  password: z.string().min(1).max(128),
});

const usersQuerySchema = pageSchema.extend({
  q: z.string().max(120).default(''),
  accountType: z.enum(['', 'guest', 'registered']).default(''),
  role: z.enum(['', 'user', 'admin']).default(''),
  status: z.enum(['', 'active', 'disabled']).default(''),
  sort: z.enum(['newest', 'oldest']).default('newest'),
});

const readingsQuerySchema = pageSchema.extend({
  q: z.string().max(200).default(''),
  userId: z.string().max(64).default(''),
  spreadId: z.string().max(64).default(''),
  kind: z.enum(['', 'single', 'multi', 'spread', 'daily']).default(''),
  from: z.string().max(10).default(''),
  to: z.string().max(10).default(''),
  includeDeleted: z.enum(['', 'true', 'false']).default('false'),
});

const usageQuerySchema = pageSchema.extend({
  userId: z.string().max(64).default(''),
  model: z.string().max(80).default(''),
  status: z.enum(['', 'success', 'error', 'cancelled']).default(''),
  from: z.string().max(10).default(''),
  to: z.string().max(10).default(''),
});

const auditQuerySchema = pageSchema.extend({
  action: z.string().max(80).default(''),
  adminUserId: z.string().max(64).default(''),
  targetType: z.string().max(40).default(''),
  result: z.enum(['', 'success', 'failure']).default(''),
});

const roleSchema = z.object({ role: z.enum(['user', 'admin']) });
const idParamsSchema = z.object({ id: z.string().min(1).max(64) });

function adminUser(user: {
  id: string;
  accountType: string;
  email: string | null;
  role: string;
  status: string;
}) {
  return {
    id: user.id,
    accountType: user.accountType,
    email: user.email,
    role: user.role,
    status: user.status,
  };
}

function actor(request: FastifyRequest): AdminActor {
  return {
    user: request.user!,
    sessionId: request.authSession!.id,
    ip: request.ip || null,
  };
}

function sendAdminPage(reply: FastifyReply, root: string, file: string): FastifyReply {
  try {
    const html = readFileSync(join(root, 'admin', file), 'utf8');
    return reply.type('text/html; charset=utf-8').send(html);
  } catch {
    return reply.code(404).send({ error: { code: 'NOT_FOUND', message: '管理页面不存在' } });
  }
}

export async function registerAdminRoutes(app: FastifyInstance): Promise<void> {
  const config = app.ctx.config;

  app.get('/admin', async (_request, reply) => sendAdminPage(reply, config.staticRoot, 'index.html'));
  app.get('/admin/', async (_request, reply) => sendAdminPage(reply, config.staticRoot, 'index.html'));
  app.get('/admin/login', async (_request, reply) => sendAdminPage(reply, config.staticRoot, 'login.html'));
  app.get('/admin/login/', async (_request, reply) => sendAdminPage(reply, config.staticRoot, 'login.html'));

  app.post(
    '/api/v1/admin/auth/login',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const body = parseBody(loginSchema, request.body ?? {});
      const result = await app.ctx.admin.login(
        body.email,
        body.password,
        request.headers['user-agent'],
        request.ip || null,
      );
      setSessionCookie(reply, config, result.token, result.ttlDays);
      return reply.send({ user: adminUser(result.user) });
    },
  );

  app.post('/api/v1/admin/auth/logout', { preHandler: requireAdmin }, async (request, reply) => {
    app.ctx.admin.logout(actor(request));
    clearSessionCookie(reply, config);
    return reply.code(204).send();
  });

  app.get('/api/v1/admin/auth/me', { preHandler: requireAdmin }, async (request, reply) => {
    return reply.send({ authenticated: true, user: adminUser(request.user!) });
  });

  app.get('/api/v1/admin/dashboard', { preHandler: requireAdmin }, async (_request, reply) => {
    const stats = app.ctx.admin.repo.dashboard();
    const pricing = app.ctx.admin.costEstimate();
    const cachedTotal = stats.cost.total;
    const cachedToday = stats.cost.today;
    const cachedLast7 = stats.cost.last7Days;
    const costTotal =
      pricing.costStatus === 'estimated'
        ? estimateCost(stats.ai.promptTokens, stats.ai.completionTokens, pricing.inputPricePerMillion, pricing.outputPricePerMillion)
        : cachedTotal;
    const costToday =
      pricing.costStatus === 'estimated'
        ? estimateCost(
            stats.ai.todayPromptTokens,
            stats.ai.todayCompletionTokens,
            pricing.inputPricePerMillion,
            pricing.outputPricePerMillion,
          )
        : cachedToday;
    const costLast7 =
      pricing.costStatus === 'estimated'
        ? stats.ai.trend.reduce(
            (sum, day) =>
              sum +
              estimateCost(day.promptTokens, day.completionTokens, pricing.inputPricePerMillion, pricing.outputPricePerMillion),
            0,
          )
        : cachedLast7;
    return reply.send({
      ...stats,
      cost: {
        total: costTotal,
        today: costToday,
        last7Days: costLast7,
        trend:
          pricing.costStatus === 'estimated'
            ? stats.ai.trend.map((day) => ({
                date: day.date,
                cost: estimateCost(
                  day.promptTokens,
                  day.completionTokens,
                  pricing.inputPricePerMillion,
                  pricing.outputPricePerMillion,
                ),
              }))
            : stats.cost.trend,
        currency: pricing.currency,
        status: pricing.costStatus,
        inputPricePerMillion: pricing.inputPricePerMillion,
        outputPricePerMillion: pricing.outputPricePerMillion,
      },
      generatedAt: new Date().toISOString(),
    });
  });

  app.get('/api/v1/admin/users', { preHandler: requireAdmin }, async (request, reply) => {
    const query = parseQuery(usersQuerySchema, request.query);
    const result = app.ctx.admin.repo.listUsers(query);
    return reply.send({
      ...result,
      page: query.page,
      limit: query.limit,
      hasMore: query.page * query.limit < result.total,
    });
  });

  app.get('/api/v1/admin/users/:id', { preHandler: requireAdmin }, async (request, reply) => {
    const { id } = parseParams(idParamsSchema, request.params);
    const user = app.ctx.admin.repo.getUser(id);
    if (!user) throw notFound('用户不存在');
    return reply.send({
      user,
      ai: app.ctx.admin.repo.getUserAiSummary(id),
      activeSessions: app.ctx.admin.repo.countActiveSessions(id),
      recentReadings: app.ctx.admin.repo.getUserReadings(id, 10),
    });
  });

  app.post('/api/v1/admin/users/:id/disable', { preHandler: requireAdmin }, async (request, reply) => {
    const { id } = parseParams(idParamsSchema, request.params);
    return reply.send({ user: adminUser(app.ctx.admin.disableUser(actor(request), id)) });
  });

  app.post('/api/v1/admin/users/:id/enable', { preHandler: requireAdmin }, async (request, reply) => {
    const { id } = parseParams(idParamsSchema, request.params);
    return reply.send({ user: adminUser(app.ctx.admin.enableUser(actor(request), id)) });
  });

  app.delete('/api/v1/admin/users/:id', { preHandler: requireAdmin }, async (request, reply) => {
    const { id } = parseParams(idParamsSchema, request.params);
    app.ctx.admin.deleteUser(actor(request), id);
    return reply.code(204).send();
  });

  app.patch('/api/v1/admin/users/:id/role', { preHandler: requireAdmin }, async (request, reply) => {
    const { id } = parseParams(idParamsSchema, request.params);
    const body = parseBody(roleSchema, request.body ?? {});
    return reply.send({ user: adminUser(app.ctx.admin.setRole(actor(request), id, body.role)) });
  });

  app.get('/api/v1/admin/readings', { preHandler: requireAdmin }, async (request, reply) => {
    const query = parseQuery(readingsQuerySchema, request.query);
    const range = parseDateRange(query.from, query.to);
    const result = app.ctx.admin.repo.listReadings({
      limit: query.limit,
      page: query.page,
      q: query.q,
      userId: query.userId,
      spreadId: query.spreadId,
      kind: query.kind,
      from: range.from,
      to: range.to,
      includeDeleted: query.includeDeleted === 'true',
    });
    return reply.send({
      ...result,
      page: query.page,
      limit: query.limit,
      hasMore: query.page * query.limit < result.total,
    });
  });

  app.get('/api/v1/admin/readings/:id', { preHandler: requireAdmin }, async (request, reply) => {
    const { id } = parseParams(idParamsSchema, request.params);
    const detail = app.ctx.admin.repo.getReading(id);
    if (!detail) throw notFound('占卜记录不存在');
    return reply.send(detail);
  });

  app.delete('/api/v1/admin/readings/:id', { preHandler: requireAdmin }, async (request, reply) => {
    const { id } = parseParams(idParamsSchema, request.params);
    app.ctx.admin.deleteReading(actor(request), id);
    return reply.code(204).send();
  });

  app.get('/api/v1/admin/ai-usage', { preHandler: requireAdmin }, async (request, reply) => {
    const query = parseQuery(usageQuerySchema, request.query);
    const range = parseDateRange(query.from, query.to);
    const result = app.ctx.admin.repo.listUsage({
      limit: query.limit,
      page: query.page,
      userId: query.userId,
      model: query.model,
      status: query.status,
      from: range.from,
      to: range.to,
    });
    const pricing = app.ctx.admin.costEstimate();
    const items = result.items.map((item) => {
      const estimated = app.ctx.admin.costEstimate(item.promptTokens, item.completionTokens);
      return { ...item, estimatedCost: estimated.estimatedCost };
    });
    const summary = {
      ...result.summary,
      estimatedCost:
        pricing.costStatus === 'estimated'
          ? estimateCost(
              result.summary.promptTokens,
              result.summary.completionTokens,
              pricing.inputPricePerMillion,
              pricing.outputPricePerMillion,
            )
          : result.summary.estimatedCost,
      costStatus: pricing.costStatus,
      currency: pricing.currency,
    };
    return reply.send({
      items,
      summary,
      total: result.total,
      page: query.page,
      limit: query.limit,
      hasMore: query.page * query.limit < result.total,
      models: app.ctx.admin.repo.listModels(),
    });
  });

  app.get('/api/v1/admin/audit-logs', { preHandler: requireAdmin }, async (request, reply) => {
    const query = parseQuery(auditQuerySchema, request.query);
    const result = app.ctx.admin.repo.listAudit(query);
    return reply.send({
      ...result,
      page: query.page,
      limit: query.limit,
      hasMore: query.page * query.limit < result.total,
    });
  });

  app.get('/api/v1/admin/system', { preHandler: requireAdmin }, async (_request, reply) => {
    let dbStatus = 'ok';
    try {
      app.ctx.db.get('SELECT 1 AS ok');
    } catch {
      dbStatus = 'error';
    }
    let dbSizeBytes: number | null = null;
    try {
      if (config.dbPath !== ':memory:') dbSizeBytes = statSync(config.dbPath).size;
    } catch {
      dbSizeBytes = null;
    }
    const pricing = app.ctx.admin.costEstimate();
    return reply.send({
      ok: dbStatus === 'ok',
      uptimeSeconds: Math.round(process.uptime()),
      nodeVersion: process.version,
      provider: config.aiProvider,
      model: config.aiProvider === 'deepseek' ? config.deepseek.model : 'mock',
      database: { status: dbStatus, sizeBytes: dbSizeBytes },
      pricing: {
        status: pricing.costStatus,
        currency: pricing.currency,
        inputPricePerMillion: pricing.inputPricePerMillion,
        outputPricePerMillion: pricing.outputPricePerMillion,
      },
      rateLimit: { max: config.rateLimitMax, window: config.rateLimitWindow },
      time: new Date().toISOString(),
    });
  });
}
