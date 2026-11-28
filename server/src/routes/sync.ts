import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { parseBody } from '../validation.js';
import { badRequest } from '../errors.js';
import { requireUser } from '../auth/middleware.js';
import { getDeck, getSpread } from '../domain/data.js';
import type { Orientation, ReadingCardInput, ReadingKind } from '../domain/types.js';

const idLike = z.union([z.number(), z.string()]);

const legacyCardSchema = z.object({
  id: idLike.optional(),
  cardId: idLike.optional(),
  cardName: z.string().optional(),
  name: z.string().optional(),
  orientation: z.string().optional(),
  meaning: z.string().optional(),
  position: z.string().optional(),
  positionName: z.string().optional(),
  positionDesc: z.string().optional(),
});

const legacyReadingSchema = z.object({
  id: z.union([z.number(), z.string()]).optional(),
  date: z.string().optional(),
  kind: z.enum(['single', 'multi', 'spread', 'daily']).optional(),
  spreadId: z.string().optional(),
  spreadName: z.string().optional(),
  question: z.string().max(500).optional(),
  aiReading: z.string().max(20_000).optional(),
  aiVerdict: z.string().max(2000).optional(),
  aiFollowups: z.array(z.string().max(20_000)).max(20).optional(),
  cards: z.array(legacyCardSchema).max(24).optional(),
});

const importSchema = z.object({
  source: z.string().max(64).optional(),
  dryRun: z.boolean().optional().default(false),
  readings: z.array(legacyReadingSchema).max(500),
});

function resolveCard(raw: z.infer<typeof legacyCardSchema>) {
  const idValue = raw.cardId ?? raw.id;
  if (idValue !== undefined) {
    const numeric = typeof idValue === 'number' ? idValue : Number(idValue);
    if (Number.isInteger(numeric)) {
      const card = getDeck().find((item) => item.id === numeric);
      if (card) return card;
    }
  }
  const name = raw.cardName ?? raw.name;
  if (name) {
    const card = getDeck().find((item) => item.name === name);
    if (card) return card;
  }
  return undefined;
}

function normalizeOrientation(value: string | undefined): Orientation {
  return value && value.includes('逆') ? '逆位' : '正位';
}

function stableLegacyId(input: z.infer<typeof legacyReadingSchema>, index: number): string {
  if (input.id !== undefined) return String(input.id).slice(0, 128);
  const hash = createHash('sha256').update(JSON.stringify(input)).digest('hex').slice(0, 24);
  return `legacy-${hash}-${index}`;
}

function extractVerdict(text: string | undefined): string | null {
  if (!text) return null;
  const match = text.match(/(?:核心判断|核心诊断|判断)\s*[：:]\s*([^\n]+)/);
  if (match?.[1]) return match[1].trim().slice(0, 220);
  const first = text.split(/\n+/).find((line) => line.trim());
  return first ? first.trim().slice(0, 220) : null;
}

export async function registerSyncRoutes(app: FastifyInstance): Promise<void> {
  app.post('/api/v1/sync/import-legacy', { preHandler: requireUser }, async (request, reply) => {
    const body = parseBody(importSchema, request.body ?? {});
    const userId = request.user!.id;
    const imported: string[] = [];
    const skipped: string[] = [];
    const errors: Array<{ index: number; id: string; message: string }> = [];

    for (let index = 0; index < body.readings.length; index += 1) {
      const raw = body.readings[index]!;
      const legacyId = stableLegacyId(raw, index);
      try {
        if (app.ctx.readings.findByLegacyId(userId, legacyId)) {
          skipped.push(legacyId);
          continue;
        }
        if (!raw.cards || raw.cards.length === 0) {
          throw badRequest('历史记录缺少牌面数据');
        }
        const resolved = raw.cards.map((entry) => {
          const card = resolveCard(entry);
          if (!card) throw badRequest('历史记录包含无法识别的牌');
          return { entry, card };
        });
        const unique = new Set(resolved.map((item) => item.card.id));
        if (unique.size !== resolved.length) throw badRequest('历史记录包含重复牌');

        const spread = raw.spreadId ? getSpread(raw.spreadId) : undefined;
        const kind: ReadingKind =
          raw.kind ??
          (spread ? 'spread' : resolved.length === 1 ? 'single' : 'multi');
        const spreadId = spread?.id ?? raw.spreadId ?? (kind === 'single' ? 'single' : 'free-multi');
        const spreadName = spread?.name ?? raw.spreadName ?? (kind === 'single' ? '单牌占卜' : '自由多抽');
        const cards: ReadingCardInput[] = resolved.map(({ entry, card }, cardIndex) => {
          const position = spread?.positions[cardIndex];
          return {
            cardId: card.id,
            orientation: normalizeOrientation(entry.orientation),
            positionIndex: cardIndex,
            positionKey: '',
            positionName:
              entry.positionName ??
              entry.position ??
              position?.name ??
              `第 ${cardIndex + 1} 张`,
            positionDesc: entry.positionDesc ?? position?.description ?? '',
          };
        });

        if (body.dryRun) {
          imported.push(legacyId);
          continue;
        }

        const reading = app.ctx.readings.create(userId, {
          kind,
          spreadId,
          spreadName,
          question: raw.question?.trim() ?? '',
          interpretation: raw.aiReading ?? null,
          clientLegacyId: legacyId,
          cards,
          createdAt: raw.date,
        });

        if (raw.aiReading || raw.aiVerdict || raw.aiFollowups?.length) {
          const session = app.ctx.ai.createSession({
            userId,
            readingId: reading.id,
            provider: 'legacy',
            model: 'legacy-import',
            depth: 'standard',
            promptVersion: 'legacy-1',
          });
          if (raw.question) app.ctx.ai.addMessage(session.id, 'user', raw.question);
          if (raw.aiReading) app.ctx.ai.addMessage(session.id, 'assistant', raw.aiReading);
          for (const followup of raw.aiFollowups ?? []) {
            app.ctx.ai.addMessage(session.id, 'assistant', followup);
          }
          app.ctx.ai.setStatus(
            session.id,
            'completed',
            raw.aiVerdict ?? extractVerdict(raw.aiReading),
          );
        }
        imported.push(reading.id);
      } catch (error) {
        errors.push({
          index,
          id: legacyId,
          message: error instanceof Error ? error.message : '导入失败',
        });
      }
    }

    return reply.send({
      imported: body.dryRun ? 0 : imported.length,
      wouldImport: imported.length,
      skipped: skipped.length,
      failed: errors.length,
      importedIds: imported,
      skippedIds: skipped,
      errors,
    });
  });
}
