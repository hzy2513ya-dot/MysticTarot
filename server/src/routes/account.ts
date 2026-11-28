import type { FastifyInstance } from 'fastify';
import { requireUser } from '../auth/middleware.js';

export async function registerAccountRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/v1/account/export', { preHandler: requireUser }, async (request, reply) => {
    const userId = request.user!.id;
    const readings = app.ctx.readings.listAllForExport(userId);
    const sessions = readings.flatMap((reading) =>
      app.ctx.ai.listSessionsForReading(userId, reading.id).map((session) => ({
        ...session,
        messages: app.ctx.ai.listMessages(session.id),
      })),
    );
    const dailyDraws = app.ctx.draws.listDaily(userId, 100).map((draw) => ({
      date: draw.local_date,
      timezone: draw.timezone,
      cardId: draw.card_id,
      orientation: draw.orientation,
      createdAt: draw.created_at,
    }));
    return reply
      .header('Content-Disposition', 'attachment; filename="mystic-tarot-export.json"')
      .send({
        exportedAt: new Date().toISOString(),
        user: {
          id: request.user!.id,
          accountType: request.user!.accountType,
          email: request.user!.email,
          timezone: request.user!.timezone,
          createdAt: request.user!.createdAt,
        },
        readings,
        aiSessions: sessions,
        dailyDraws,
        usage: app.ctx.ai.listUsage(userId, 100),
      });
  });

  app.get('/api/v1/account/usage', { preHandler: requireUser }, async (request, reply) => {
    return reply.send({
      summary: app.ctx.ai.usageSummary(request.user!.id),
      items: app.ctx.ai.listUsage(request.user!.id, 50),
    });
  });
}
