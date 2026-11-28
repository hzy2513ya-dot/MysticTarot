import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { parseBody } from '../validation.js';
import { requireUser } from '../auth/middleware.js';
import { ApiError } from '../errors.js';
import type { AiDepth } from '../domain/types.js';

const createSessionSchema = z.object({
  depth: z.enum(['simple', 'standard', 'complex']).optional(),
});

const messageSchema = z.object({
  content: z.string().max(2000).optional().default(''),
});

function sessionResponse(session: {
  id: string;
  readingId: string;
  provider: string;
  model: string;
  depth: AiDepth;
  status: string;
  promptVersion: string;
  lastVerdict: string | null;
  createdAt: string;
  updatedAt: string;
}) {
  return {
    id: session.id,
    readingId: session.readingId,
    provider: session.provider,
    model: session.model,
    depth: session.depth,
    status: session.status,
    promptVersion: session.promptVersion,
    lastVerdict: session.lastVerdict,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
  };
}

export async function registerAiRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    '/api/v1/readings/:id/ai-sessions',
    { preHandler: requireUser },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = parseBody(createSessionSchema, request.body ?? {});
      const result = app.ctx.aiService.createOrResumeSession(request.user!.id, id, body.depth);
      return reply.code(result.resumed ? 200 : 201).send({
        session: sessionResponse(result.session),
        resumed: result.resumed,
      });
    },
  );

  app.get('/api/v1/ai-sessions/:id', { preHandler: requireUser }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const detail = app.ctx.aiService.getSessionDetail(request.user!.id, id);
    return reply.send({
      session: sessionResponse(detail.session),
      messages: detail.messages,
    });
  });

  app.post(
    '/api/v1/ai-sessions/:id/messages',
    { preHandler: requireUser },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = parseBody(messageSchema, request.body ?? {});
      const user = request.user!;
      app.ctx.aiService.getSession(user.id, id);

      reply.hijack();
      const raw = reply.raw;
      raw.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      raw.flushHeaders?.();

      const controller = new AbortController();
      request.raw.on('close', () => {
        if (!raw.writableEnded) controller.abort();
      });

      let started = false;
      try {
        await app.ctx.aiService.streamSession({
          userId: user.id,
          sessionId: id,
          content: body.content ?? '',
          clientSignal: controller.signal,
          write: (chunk) => {
            started = true;
            if (!raw.writableEnded) raw.write(chunk);
          },
        });
        if (!raw.writableEnded) raw.end();
      } catch (error) {
        const apiError = error instanceof ApiError ? error : null;
        if (!raw.writableEnded && !started) {
          raw.write(
            `data: ${JSON.stringify({
              type: 'error',
              code: apiError?.code ?? 'AI_STREAM_ERROR',
              message: apiError?.message ?? (error instanceof Error ? error.message : 'AI 生成失败'),
            })}\n\n`,
          );
        }
        if (!raw.writableEnded) raw.end();
      }
    },
  );

  app.post(
    '/api/v1/ai-sessions/:id/cancel',
    { preHandler: requireUser },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      app.ctx.aiService.getSession(request.user!.id, id);
      const cancelled = app.ctx.aiService.cancel(id);
      return reply.code(202).send({ cancelled });
    },
  );
}
