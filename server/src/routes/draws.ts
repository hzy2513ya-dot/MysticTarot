import { randomInt } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { parseBody } from '../validation.js';
import { badRequest, conflict, notFound } from '../errors.js';
import { requireUser } from '../auth/middleware.js';
import { getCard, getDeck, getSpread, requireSpread } from '../domain/data.js';
import type { DrawPick, DrawSlot, Orientation, ReadingCardInput } from '../domain/types.js';

const createSchema = z.object({
  mode: z.enum(['single', 'multi', 'spread']),
  spreadId: z.string().max(64).optional(),
  count: z.number().int().min(2).max(12).optional(),
});

const pickSchema = z.object({
  slotIndex: z.number().int().min(0).max(31),
});

const completeSchema = z.object({
  question: z.string().max(500).optional().default(''),
});

function shuffleDeck(): number[] {
  const deck = getDeck().map((card) => card.id);
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  return deck;
}

function randomOrientation(): Orientation {
  return randomInt(100) < 30 ? '逆位' : '正位';
}

function localDate(timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function publicPick(pick: DrawPick) {
  const card = getCard(pick.cardId);
  return {
    slotIndex: pick.slotIndex,
    cardId: pick.cardId,
    name: card?.name ?? '',
    orientation: pick.orientation,
    meaning: card ? (pick.orientation === '逆位' ? card.reverse : card.meaning) : '',
    element: card?.element ?? '',
    planet: card?.planet ?? '',
    positionIndex: pick.positionIndex,
    position: pick.positionName,
  };
}

function sessionResponse(session: {
  id: string;
  mode: string;
  spreadId: string;
  requiredPicks: number;
  picks: DrawPick[];
  slots: Array<{ slotIndex: number }>;
  status: string;
  expiresAt: string;
}) {
  const picked = new Set(session.picks.map((pick) => pick.slotIndex));
  return {
    id: session.id,
    mode: session.mode,
    spreadId: session.spreadId,
    requiredPicks: session.requiredPicks,
    status: session.status,
    expiresAt: session.expiresAt,
    picks: session.picks.map(publicPick),
    slots: session.slots.map((slot) => ({
      slotIndex: slot.slotIndex,
      picked: picked.has(slot.slotIndex),
    })),
  };
}

export async function registerDrawRoutes(app: FastifyInstance): Promise<void> {
  app.post('/api/v1/draw-sessions', { preHandler: requireUser }, async (request, reply) => {
    const body = parseBody(createSchema, request.body ?? {});
    let spreadId = body.spreadId ?? (body.mode === 'single' ? 'single' : 'free-multi');
    let requiredPicks = 1;
    let slotCount = 7;
    if (body.mode === 'spread') {
      if (!body.spreadId) throw badRequest('牌阵抽牌需要 spreadId');
      const spread = requireSpread(body.spreadId);
      requiredPicks = spread.cardCount;
      slotCount = Math.max(7, spread.cardCount);
    } else if (body.mode === 'multi') {
      requiredPicks = body.count ?? 5;
      slotCount = 12;
      spreadId = 'free-multi';
    }
    const deck = shuffleDeck().slice(0, slotCount);
    const slots: DrawSlot[] = deck.map((cardId, slotIndex) => ({
      slotIndex,
      cardId,
      orientation: randomOrientation(),
    }));
    const session = app.ctx.draws.create({
      userId: request.user!.id,
      spreadId,
      mode: body.mode,
      slots,
      requiredPicks,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    });
    return reply.code(201).send({
      session: sessionResponse(session),
    });
  });

  app.get('/api/v1/draw-sessions/:id', { preHandler: requireUser }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const session = app.ctx.draws.get(request.user!.id, id);
    if (!session) throw notFound('抽牌会话不存在');
    return reply.send({ session: sessionResponse(session) });
  });

  app.post('/api/v1/draw-sessions/:id/pick', { preHandler: requireUser }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = parseBody(pickSchema, request.body ?? {});
    const session = app.ctx.draws.get(request.user!.id, id);
    if (!session) throw notFound('抽牌会话不存在');
    if (session.status !== 'open') throw conflict('抽牌会话已结束');
    if (Date.parse(session.expiresAt) <= Date.now()) {
      app.ctx.draws.expire(request.user!.id, id);
      throw conflict('抽牌会话已过期，请重新开始');
    }
    if (session.picks.length >= session.requiredPicks) throw conflict('已经抽满所需牌数');
    if (session.picks.some((pick) => pick.slotIndex === body.slotIndex)) {
      throw conflict('这张牌已经抽取过了');
    }
    const slot = session.slots.find((item) => item.slotIndex === body.slotIndex);
    if (!slot) throw badRequest('牌位不存在');

    let positionName = `第 ${session.picks.length + 1} 张`;
    let positionKey = '';
    let positionDesc = '';
    let positionIndex = session.picks.length;
    if (session.mode === 'single') {
      positionName = '当下';
      positionKey = 'present';
      positionDesc = '此刻的状态与核心信息';
    } else if (session.mode === 'spread') {
      const spread = getSpread(session.spreadId);
      const position = spread?.positions[session.picks.length];
      if (position) {
        positionName = position.name;
        positionKey = position.key ?? '';
        positionDesc = position.description;
        positionIndex = session.picks.length;
      }
    }

    const pick: DrawPick = {
      slotIndex: slot.slotIndex,
      cardId: slot.cardId,
      orientation: slot.orientation,
      positionIndex,
      positionKey,
      positionName,
      pickedAt: new Date().toISOString(),
    };
    const picks = [...session.picks, pick];
    const updated = app.ctx.draws.updatePicks(request.user!.id, id, picks)!;
    return reply.send({
      pick: publicPick(pick),
      session: sessionResponse(updated),
      complete: picks.length >= updated.requiredPicks,
    });
  });

  app.post('/api/v1/draw-sessions/:id/complete', { preHandler: requireUser }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = parseBody(completeSchema, request.body ?? {});
    const session = app.ctx.draws.get(request.user!.id, id);
    if (!session) throw notFound('抽牌会话不存在');
    if (session.picks.length !== session.requiredPicks) {
      throw badRequest(`还需要抽取 ${session.requiredPicks - session.picks.length} 张牌`);
    }
    const legacyId = `draw-${session.id}`;
    const existing = app.ctx.readings.findByLegacyId(request.user!.id, legacyId);
    if (existing) {
      const reading = app.ctx.readings.get(request.user!.id, existing.id)!;
      return reply.send({ reading, replayed: true });
    }

    const spread = session.mode === 'spread' ? requireSpread(session.spreadId) : undefined;
    const cards: ReadingCardInput[] = session.picks.map((pick) => ({
      cardId: pick.cardId,
      orientation: pick.orientation,
      positionIndex: pick.positionIndex,
      positionKey: pick.positionKey,
      positionName: pick.positionName,
      positionDesc:
        spread?.positions[pick.positionIndex]?.description ?? '',
    }));
    const reading = app.ctx.readings.create(request.user!.id, {
      kind: session.mode,
      spreadId: session.spreadId,
      spreadName: spread?.name ?? (session.mode === 'single' ? '单牌占卜' : '自由多抽'),
      question: (body.question ?? '').trim(),
      clientLegacyId: legacyId,
      cards,
    });
    app.ctx.draws.complete(request.user!.id, id);
    return reply.code(201).send({ reading, replayed: false });
  });

  app.get('/api/v1/daily-draw', { preHandler: requireUser }, async (request, reply) => {
    const timezone = request.user!.timezone || 'Asia/Shanghai';
    const date = localDate(timezone);
    const existing = app.ctx.draws.getDaily(request.user!.id, date);
    if (existing) {
      const reading = app.ctx.readings.findByLegacyId(request.user!.id, `daily-${date}`);
      return reply.send({
        date,
        timezone,
        cardId: existing.card_id,
        orientation: existing.orientation,
        readingId: reading?.id ?? null,
        replayed: true,
      });
    }
    const card = getDeck()[randomInt(78)]!;
    const orientation = randomOrientation();
    app.ctx.draws.createDaily({
      userId: request.user!.id,
      localDate: date,
      timezone,
      cardId: card.id,
      orientation,
    });
    const reading = app.ctx.readings.create(request.user!.id, {
      kind: 'daily',
      spreadId: 'daily',
      spreadName: '每日一抽',
      question: '今日指引',
      clientLegacyId: `daily-${date}`,
      cards: [
        {
          cardId: card.id,
          orientation,
          positionIndex: 0,
          positionKey: 'today',
          positionName: '今日',
          positionDesc: '今天最值得注意的能量',
        },
      ],
    });
    return reply.code(201).send({
      date,
      timezone,
      cardId: card.id,
      orientation,
      readingId: reading.id,
      replayed: false,
    });
  });
}

