import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { config } from '../config.js';
import type { Card, Spread } from './types.js';

const cardSchema = z.object({
  id: z.number().int().min(0).max(77),
  name: z.string().min(1),
  type: z.enum(['major', 'minor']),
  suit: z.string().optional().default(''),
  suitName: z.string().optional().default(''),
  number: z.number().int().min(0).max(21),
  roman: z.string().optional().default(''),
  label: z.string().optional().default(''),
  element: z.string().optional().default(''),
  planet: z.string().optional().default(''),
  meaning: z.string().min(1),
  reverse: z.string().min(1),
  advice: z.string().optional().default(''),
  keywords: z.array(z.string()).default([]),
  love: z.string().optional().default(''),
  career: z.string().optional().default(''),
  social: z.string().optional().default(''),
  inner: z.string().optional().default(''),
  strength: z.string().optional().default(''),
  block: z.string().optional().default(''),
  symbols: z.array(z.string()).default([]),
  focus: z.string().optional().default(''),
});

const spreadSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  en: z.string().optional().default(''),
  category: z.string().optional().default(''),
  cardCount: z.number().int().min(1).max(24),
  layoutType: z.string().optional().default('linear'),
  description: z.string().optional().default(''),
  positions: z
    .array(
      z.object({
        key: z.string().optional(),
        name: z.string().min(1),
        description: z.string().optional().default(''),
        layer: z.string().optional().default(''),
        x: z.number().optional(),
        y: z.number().optional(),
      }),
    )
    .min(1),
});

let cardCache: Card[] | null = null;
let cardById: Map<number, Card> | null = null;
let spreadCache: Spread[] | null = null;

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function getDeck(): Card[] {
  if (cardCache) return cardCache;
  const result = z.array(cardSchema).safeParse(readJson(config.cardDataPath));
  if (!result.success) {
    throw new Error(`Invalid card data: ${result.error.message}`);
  }
  const focusResult = z.record(z.string(), z.string().min(1)).safeParse(readJson(config.cardFocusPath));
  if (!focusResult.success) {
    throw new Error(`Invalid card focus data: ${focusResult.error.message}`);
  }
  const focusById = focusResult.data;
  const cards = result.data.map((card) => {
    const focus = focusById[String(card.id)] ?? '';
    if (!focus) throw new Error(`Missing focus text for card ${card.id} (${card.name})`);
    return {
      ...card,
      suit: card.suit || null,
      suitName: card.suitName || null,
      focus,
    };
  }) as Card[];
  if (cards.length !== 78) throw new Error(`Expected 78 cards, got ${cards.length}`);
  if (new Set(cards.map((card) => card.id)).size !== 78) {
    throw new Error('Card ids are not unique');
  }
  if (Object.keys(focusById).length !== 78) {
    throw new Error(`Expected focus text for 78 cards, got ${Object.keys(focusById).length}`);
  }
  cardCache = cards;
  cardById = new Map(cards.map((card) => [card.id, card]));
  return cards;
}

export function getCard(id: number): Card | undefined {
  if (!cardById) getDeck();
  return cardById?.get(id);
}

export function requireCard(id: number): Card {
  const card = getCard(id);
  if (!card) throw new Error(`Unknown card id: ${id}`);
  return card;
}

export function getSpreads(): Spread[] {
  if (spreadCache) return spreadCache;
  const result = z.array(spreadSchema).safeParse(readJson(config.spreadDataPath));
  if (!result.success) {
    throw new Error(`Invalid spread data: ${result.error.message}`);
  }
  const spreads = result.data as Spread[];
  for (const spread of spreads) {
    if (spread.cardCount !== spread.positions.length) {
      throw new Error(`Spread ${spread.id} cardCount does not match positions`);
    }
  }
  spreadCache = spreads;
  return spreads;
}

export function getSpread(id: string): Spread | undefined {
  return getSpreads().find((spread) => spread.id === id);
}

export function requireSpread(id: string): Spread {
  const spread = getSpread(id);
  if (!spread) throw new Error(`Unknown spread id: ${id}`);
  return spread;
}

export function deckSummary() {
  const cards = getDeck();
  return {
    total: cards.length,
    majors: cards.filter((card) => card.type === 'major').length,
    minors: cards.filter((card) => card.type === 'minor').length,
    spreads: getSpreads().length,
  };
}
