import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { parseBody } from '../validation.js';
import { badRequest, notFound } from '../errors.js';
import { requireUser } from '../auth/middleware.js';
import { getSpread, requireSpread } from '../domain/data.js';
import type { Orientation, ReadingCardInput, ReadingKind } from '../domain/types.js';

const orientationSchema = z.enum(['正位', '逆位']);
const kindSchema = z.enum(['single', 'multi', 'spread', 'daily']);

const cardInputSchema = z.object({
  cardId: z.number().int().min(0).max(77),
  orientation: orientationSchema.default('正位'),
  positionIndex: z.number().int().min(0).max(23).optional(),
  positionKey: z.string().max(64).optional(),
  positionName: z.string().max(64).optional(),
  positionDesc: z.string().max(500).optional(),
});

type CardInput = {
  cardId: number;
  orientation: Orientation;
  positionIndex?: number;
  positionKey?: string;
  positionName?: string;
  positionDesc?: string;
};

const createReadingSchema = z.object({
  kind: kindSchema,
  spreadId: z.string().min(1).max(64),
  spreadName: z.string().max(80).optional(),
  question: z.string().max(500).optional().default(''),
  interpretation: z.string().max(20_000).optional(),
  clientLegacyId: z.string().max(128).optional(),
  createdAt: z.string().datetime().optional(),
  cards: z.array(cardInputSchema).min(1).max(24),
});

function buildCards(
  kind: ReadingKind,
  spreadId: string,
  rawCards: CardInput[],
): { spreadName: string; cards: ReadingCardInput[] } {
  const seen = new Set<number>();
  for (const card of rawCards) {
    if (seen.has(card.cardId)) throw badRequest('同一牌阵不能重复抽取同一张牌');
    seen.add(card.cardId);
  }

  if (kind === 'spread') {
    const spread = requireSpread(spreadId);
    if (rawCards.length !== spread.cardCount) {
      throw badRequest(`该牌阵需要 ${spread.cardCount} 张牌`);
    }
    return {
      spreadName: spread.name,
      cards: rawCards.map((card, index) => {
        const position = spread.positions[index]!;
        return {
          cardId: card.cardId,
          orientation: card.orientation,
          positionIndex: index,
          positionKey: card.positionKey ?? position.key ?? '',
          positionName: card.positionName ?? position.name,
          positionDesc: card.positionDesc ?? position.description,
        };
      }),
    };
  }

  if (kind === 'single' && rawCards.length !== 1) throw badRequest('单抽只能有一张牌');
  if (kind === 'multi' && (rawCards.length < 2 || rawCards.length > 12)) {
    throw badRequest('多抽需要 2 到 12 张牌');
  }

  return {
    spreadName: kind === 'single' ? '单牌占卜' : '自由多抽',
    cards: rawCards.map((card, index) => ({
      cardId: card.cardId,
      orientation: card.orientation,
      positionIndex: card.positionIndex ?? index,
      positionKey: card.positionKey ?? '',
      positionName: card.positionName ?? `第 ${index + 1} 张`,
      positionDesc: card.positionDesc ?? '',
    })),
  };
}

function toReadingResponse(reading: {
  id: string;
  kind: string;
  spreadId: string;
  spreadName: string;
  question: string;
  interpretation: string | null;
  createdAt: string;
  updatedAt: string;
  clientLegacyId: string | null;
  cards: Array<{
    positionIndex: number;
    positionKey: string;
    positionName: string;
    positionDesc: string;
    cardId: number;
    cardName: string;
    orientation: Orientation;
    meaning: string;
    element: string;
    planet: string;
  }>;
}) {
  return {
    id: reading.id,
    kind: reading.kind,
    spreadId: reading.spreadId,
    spreadName: reading.spreadName,
    question: reading.question,
    interpretation: reading.interpretation,
    createdAt: reading.createdAt,
    updatedAt: reading.updatedAt,
    clientLegacyId: reading.clientLegacyId,
    cards: reading.cards.map((card) => ({
      cardId: card.cardId,
      name: card.cardName,
      orientation: card.orientation,
      meaning: card.meaning,
      element: card.element,
      planet: card.planet,
      positionIndex: card.positionIndex,
      positionKey: card.positionKey,
      position: card.positionName,
      positionDesc: card.positionDesc,
    })),
  };
}

export async function registerReadingRoutes(app: FastifyInstance): Promise<void> {
  app.post('/api/v1/readings', { preHandler: requireUser }, async (request, reply) => {
    const body = parseBody(createReadingSchema, request.body ?? {});
    if (body.clientLegacyId) {
      const existing = app.ctx.readings.findByLegacyId(request.user!.id, body.clientLegacyId);
      if (existing) {
        const detail = app.ctx.readings.get(request.user!.id, existing.id);
        if (detail) return reply.code(200).send({ reading: toReadingResponse(detail) });
      }
    }
    if (body.spreadId !== 'single' && body.spreadId !== 'free-multi' && !getSpread(body.spreadId)) {
      throw badRequest('未知的牌阵');
    }
    const built = buildCards(body.kind, body.spreadId, body.cards as CardInput[]);
    const reading = app.ctx.readings.create(request.user!.id, {
      kind: body.kind,
      spreadId: body.spreadId,
      spreadName: built.spreadName,
      question: (body.question ?? '').trim(),
      interpretation: body.interpretation ?? null,
      clientLegacyId: body.clientLegacyId ?? null,
      cards: built.cards,
      createdAt: body.createdAt,
    });
    return reply.code(201).send({ reading: toReadingResponse(reading) });
  });

  app.get('/api/v1/readings', { preHandler: requireUser }, async (request, reply) => {
    const query = request.query as { limit?: string; cursor?: string; includeDeleted?: string };
    const limit = query.limit ? Number.parseInt(query.limit, 10) : 20;
    if (!Number.isFinite(limit) || limit < 1 || limit > 50) throw badRequest('limit 必须在 1-50 之间');
    const page = app.ctx.readings.list(request.user!.id, {
      limit,
      cursor: query.cursor ?? null,
      includeDeleted: query.includeDeleted === 'true',
    });
    return reply.send({
      items: page.items.map((item) => ({
        id: item.id,
        kind: item.kind,
        spreadId: item.spreadId,
        spreadName: item.spreadName,
        question: item.question,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        cardCount: item.cardCount,
        firstCardName: item.firstCardName,
        hasAi: item.hasAi,
        interpretation: item.interpretation,
      })),
      nextCursor: page.nextCursor,
      total: page.total,
    });
  });

  app.get('/api/v1/readings/:id', { preHandler: requireUser }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const reading = app.ctx.readings.get(request.user!.id, id);
    if (!reading) throw notFound('解读记录不存在');
    const aiSessions = app.ctx.ai.listSessionsForReading(request.user!.id, id).map((session) => ({
      id: session.id,
      depth: session.depth,
      status: session.status,
      lastVerdict: session.lastVerdict,
      createdAt: session.createdAt,
      messageCount: app.ctx.ai.listMessages(session.id).length,
    }));
    return reply.send({ reading: toReadingResponse(reading), aiSessions });
  });

  app.delete('/api/v1/readings/:id', { preHandler: requireUser }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const deleted = app.ctx.readings.softDelete(request.user!.id, id);
    if (!deleted) throw notFound('解读记录不存在');
    return reply.code(204).send();
  });

  app.delete('/api/v1/readings', { preHandler: requireUser }, async (request, reply) => {
    const count = app.ctx.readings.clear(request.user!.id);
    return reply.send({ deleted: count });
  });

  app.get('/api/v1/readings/:id/ai-sessions', { preHandler: requireUser }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const reading = app.ctx.readings.get(request.user!.id, id);
    if (!reading) throw notFound('解读记录不存在');
    return reply.send({
      items: app.ctx.ai.listSessionsForReading(request.user!.id, id).map((session) => ({
        ...session,
        messages: app.ctx.ai.listMessages(session.id),
      })),
    });
  });
}

