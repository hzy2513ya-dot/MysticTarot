import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { config, type AppConfig } from './config.js';
import { Database } from './db/database.js';
import { AppContext } from './context.js';
import { ApiError, errorBody } from './errors.js';
import { assertSameOrigin, registerAuth } from './auth/middleware.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerReadingRoutes } from './routes/readings.js';
import { registerSyncRoutes } from './routes/sync.js';
import { registerAccountRoutes } from './routes/account.js';
import { registerDrawRoutes } from './routes/draws.js';
import { registerAiRoutes } from './routes/ai.js';
import { registerAdminRoutes } from './routes/admin.js';

export interface BuildAppOptions {
  dbPath?: string;
  logger?: boolean;
  serveStatic?: boolean;
  allowGuestCreation?: boolean;
  aiProvider?: 'mock' | 'deepseek';
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const runtimeConfig: AppConfig = {
    ...config,
    allowGuestCreation: options.allowGuestCreation ?? config.allowGuestCreation,
    aiProvider: options.aiProvider ?? config.aiProvider,
  };
  const app = Fastify({
    logger: options.logger ?? true,
    trustProxy: runtimeConfig.trustProxy,
    bodyLimit: 2 * 1024 * 1024,
  });

  const db = new Database(options.dbPath ?? runtimeConfig.dbPath);
  const ctx = new AppContext(db, runtimeConfig);
  app.decorate('ctx', ctx);

  const bootstrap = ctx.admin.bootstrapInitialAdmin();
  if (bootstrap.promoted) {
    app.log.warn({ email: bootstrap.email }, 'INITIAL_ADMIN_EMAIL promoted to admin');
  } else if (runtimeConfig.initialAdminEmail && bootstrap.reason !== 'already admin') {
    app.log.warn({ email: bootstrap.email, reason: bootstrap.reason }, 'INITIAL_ADMIN_EMAIL not applied');
  }

  await app.register(cookie);
  await app.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  });
  await app.register(rateLimit, {
    global: true,
    max: runtimeConfig.rateLimitMax,
    timeWindow: runtimeConfig.rateLimitWindow,
    // Static pages, images and other assets must not consume the API request budget.
    allowList: (request) => !request.url.startsWith('/api/'),
    errorResponseBuilder: () => ({
      error: {
        code: 'RATE_LIMITED',
        message: '请求过于频繁，请稍后再试',
      },
    }),
  });

  registerAuth(app, ctx.auth, runtimeConfig);

  app.addHook('onRequest', async (request) => {
    assertSameOrigin(request, runtimeConfig);
  });

  app.addHook('onSend', async (request, reply, payload) => {
    if (request.url === '/admin' || request.url.startsWith('/admin/') || request.url.startsWith('/api/v1/admin/')) {
      reply.header('cache-control', 'no-store, no-cache, must-revalidate');
      reply.header('pragma', 'no-cache');
      reply.header('x-robots-tag', 'noindex, nofollow');
      reply.header('referrer-policy', 'no-referrer');
    }
    return payload;
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ApiError) {
      return reply.code(error.statusCode).send(errorBody(error, request.id));
    }
    const maybeCode = (error as { code?: string }).code;
    const nestedCode = (error as { error?: { code?: string } }).error?.code;
    if (
      maybeCode === 'RATE_LIMITED' ||
      nestedCode === 'RATE_LIMITED' ||
      (error as { statusCode?: number }).statusCode === 429
    ) {
      return reply.code(429).send({
        error: {
          code: 'RATE_LIMITED',
          message: '请求过于频繁，请稍后再试',
          requestId: request.id,
        },
      });
    }
    if (typeof maybeCode === 'string' && maybeCode.startsWith('SQLITE_CONSTRAINT')) {
      return reply.code(409).send({
        error: {
          code: 'CONFLICT',
          message: '数据冲突，请检查后重试',
          requestId: request.id,
        },
      });
    }
    request.log.error({ err: error }, 'unhandled request error');
    return reply.code(500).send({
      error: {
        code: 'INTERNAL_ERROR',
        message: '服务器暂时无法处理该请求',
        requestId: request.id,
      },
    });
  });

  const health = async () => ({
    ok: true,
    service: 'mystic-tarot',
    time: new Date().toISOString(),
  });
  app.get('/api/v1/health', health);
  app.get('/health', health);

  await app.register(registerAuthRoutes);
  await app.register(registerReadingRoutes);
  await app.register(registerSyncRoutes);
  await app.register(registerAccountRoutes);
  await app.register(registerDrawRoutes);
  await app.register(registerAiRoutes);
  await app.register(registerAdminRoutes);

  if (options.serveStatic !== false) {
    await app.register(fastifyStatic, {
      root: runtimeConfig.staticRoot,
      prefix: '/',
      index: ['index.html'],
    });
  }

  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith('/api/')) {
      return reply.code(404).send({
        error: { code: 'NOT_FOUND', message: '接口不存在', requestId: request.id },
      });
    }
    return reply.code(404).send({ error: { code: 'NOT_FOUND', message: '页面不存在' } });
  });

  app.addHook('onClose', async () => {
    db.close();
  });

  return app;
}
