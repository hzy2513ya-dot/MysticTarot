export type Orientation = '正位' | '逆位';
export type AccountType = 'guest' | 'registered';
export type UserRole = 'user' | 'admin';
export type ReadingKind = 'single' | 'multi' | 'spread' | 'daily';
export type AiDepth = 'simple' | 'standard' | 'complex';
export type AiRole = 'system' | 'user' | 'assistant';

export interface Card {
  id: number;
  name: string;
  type: 'major' | 'minor';
  suit: string | null;
  suitName: string | null;
  number: number;
  roman: string;
  label: string;
  element: string;
  planet: string;
  meaning: string;
  reverse: string;
  advice: string;
  keywords: string[];
  love: string;
  career: string;
  social: string;
  inner: string;
  strength: string;
  block: string;
  symbols: string[];
  focus: string;
}

export interface SpreadPosition {
  key?: string;
  name: string;
  description: string;
  layer: string;
  x?: number;
  y?: number;
}

export interface Spread {
  id: string;
  name: string;
  en: string;
  category: string;
  cardCount: number;
  layoutType: string;
  description: string;
  positions: SpreadPosition[];
}

export interface UserRecord {
  id: string;
  accountType: AccountType;
  email: string | null;
  timezone: string;
  status: 'active' | 'disabled';
  role: UserRole;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

export interface AuthSessionRecord {
  id: string;
  userId: string;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
  lastSeenAt: string;
}

export interface ReadingCardInput {
  cardId: number;
  orientation: Orientation;
  positionKey?: string;
  positionName: string;
  positionDesc?: string;
  positionIndex: number;
}

export interface ReadingCardRecord extends ReadingCardInput {
  id: string;
  readingId: string;
  positionKey: string;
  positionDesc: string;
  cardName: string;
  meaning: string;
  element: string;
  planet: string;
}

export interface ReadingRecord {
  id: string;
  userId: string;
  clientLegacyId: string | null;
  kind: ReadingKind;
  spreadId: string;
  spreadName: string;
  question: string;
  interpretation: string | null;
  status: 'draft' | 'completed' | 'deleted';
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface ReadingDetail extends ReadingRecord {
  cards: ReadingCardRecord[];
}

export interface ReadingSummary extends ReadingRecord {
  cardCount: number;
  firstCardName: string | null;
  hasAi: boolean;
}

export interface AiSessionRecord {
  id: string;
  userId: string;
  readingId: string;
  provider: string;
  model: string;
  depth: AiDepth;
  status: 'active' | 'completed' | 'cancelled' | 'failed';
  promptVersion: string;
  lastVerdict: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface AiMessageRecord {
  id: string;
  aiSessionId: string;
  sequence: number;
  role: AiRole;
  content: string;
  tokenCount: number | null;
  status: 'complete' | 'partial' | 'failed';
  createdAt: string;
}

export interface AiUsageRecord {
  id: string;
  userId: string;
  readingId: string | null;
  aiSessionId: string | null;
  requestId: string;
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCost: number;
  latencyMs: number;
  status: string;
  errorCode: string | null;
  createdAt: string;
}

export interface DrawSessionRecord {
  id: string;
  userId: string;
  spreadId: string;
  mode: 'single' | 'multi' | 'spread';
  slots: DrawSlot[];
  picks: DrawPick[];
  requiredPicks: number;
  status: 'open' | 'completed' | 'expired';
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface DrawSlot {
  slotIndex: number;
  cardId: number;
  orientation: Orientation;
}

export interface DrawPick {
  slotIndex: number;
  cardId: number;
  orientation: Orientation;
  positionIndex: number;
  positionKey?: string;
  positionName: string;
  pickedAt: string;
}

export interface LegacyReadingInput {
  id?: string;
  date?: string;
  kind?: ReadingKind;
  spreadId?: string;
  spreadName?: string;
  question?: string;
  aiReading?: string;
  aiVerdict?: string;
  aiFollowups?: string[];
  cards?: LegacyCardInput[];
  [key: string]: unknown;
}

export interface LegacyCardInput {
  id?: number | string;
  cardId?: number | string;
  cardName?: string;
  name?: string;
  orientation?: string;
  meaning?: string;
  position?: string;
  positionName?: string;
  positionDesc?: string;
  [key: string]: unknown;
}

export interface QuestionAnalysis {
  raw: string;
  normalized: string;
  domain: string;
  domains: string[];
  domainScores: Record<string, number>;
  intent: string;
  timeHorizon: string;
  coreQuestion: string;
  subQuestions: string[];
  complexity: AiDepth;
  depth: AiDepth;
  emotionalTone: string;
  wantsClearAnswer: boolean;
  isBinary: boolean;
  isBlank: boolean;
  score: number;
}

export interface SpreadAnalysis {
  spreadId: string;
  spreadName: string;
  layoutType: string;
  total: number;
  entries: Array<{
    index: number;
    card: Card;
    orientation: Orientation;
    position: string;
    positionDesc: string;
    meaning: string;
    layer: string;
  }>;
  majors: number;
  minors: number;
  reversed: number;
  upright: number;
  suits: Record<string, number>;
  elements: Record<string, number>;
  numbers: Record<string, number>;
  courts: Record<string, number>;
  layers: Record<string, number>;
  dominantSuit: string | null;
  dominantElement: string | null;
  missingSuits: string[];
  missingElements: string[];
  sequences: Array<{ suit: string; numbers: number[] }>;
  repeats: Array<{ number: number; cards: string[] }>;
  pairs: Array<{ from: number; to: number; relation: string; reason: string }>;
  tensions: Array<{ a: number; b: number; reason: string }>;
  notable: string[];
  outcome: string;
}
