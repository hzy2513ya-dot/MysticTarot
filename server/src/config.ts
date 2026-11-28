import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

function int(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function bool(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(raw.toLowerCase());
}

const nodeEnv = process.env.NODE_ENV ?? 'development';
const isProduction = nodeEnv === 'production';

export const config = Object.freeze({
  nodeEnv,
  isProduction,
  host: process.env.HOST ?? '127.0.0.1',
  port: int('PORT', 3000),
  appOrigin: process.env.APP_ORIGIN ?? '',
  initialAdminEmail: (process.env.INITIAL_ADMIN_EMAIL ?? '').trim().toLowerCase(),
  dbPath: resolve(process.env.DB_PATH ?? 'data/mystictarot.db'),
  dataDir: resolve(process.env.DATA_DIR ?? 'data'),
  backupDir: resolve(process.env.BACKUP_DIR ?? 'backups'),
  cookieName: process.env.SESSION_COOKIE_NAME ?? 'mt_session',
  sessionTtlDays: int('SESSION_TTL_DAYS', 30),
  guestTtlDays: int('GUEST_TTL_DAYS', 30),
  secureCookie: isProduction || bool('SECURE_COOKIE', false),
  trustProxy: bool('TRUST_PROXY', false),
  // Guest sessions are legacy-only. Production must create accounts through register/login.
  allowGuestCreation: bool('ALLOW_GUEST_CREATION', false),
  rateLimitMax: int('RATE_LIMIT_MAX', 180),
  rateLimitWindow: process.env.RATE_LIMIT_WINDOW ?? '1 minute',
  aiProvider: (process.env.AI_PROVIDER ?? 'mock').toLowerCase() as 'mock' | 'deepseek',
  deepseek: Object.freeze({
    apiKey: process.env.DEEPSEEK_API_KEY ?? '',
    baseUrl: (process.env.DEEPSEEK_BASE_URL ?? 'https://api.deepseek.com').replace(/\/+$/, ''),
    model: process.env.DEEPSEEK_MODEL ?? 'deepseek-chat',
    timeoutMs: int('DEEPSEEK_TIMEOUT_MS', 120_000),
    inputPricePerMillion: Number(process.env.DEEPSEEK_INPUT_PRICE_PER_MILLION ?? 0) || 0,
    outputPricePerMillion: Number(process.env.DEEPSEEK_OUTPUT_PRICE_PER_MILLION ?? 0) || 0,
  }),
  ai: Object.freeze({
    maxQuestionChars: int('MAX_QUESTION_CHARS', 500),
    maxFollowupChars: int('MAX_FOLLOWUP_CHARS', 500),
    maxSessionsPerReading: int('MAX_AI_SESSIONS_PER_READING', 3),
    maxMessagesPerSession: int('MAX_AI_MESSAGES_PER_SESSION', 40),
  }),
  cardDataPath: resolve(process.env.CARD_DATA_PATH ?? 'shared/cards.json'),
  cardFocusPath: resolve(process.env.CARD_FOCUS_PATH ?? 'shared/card-focus.json'),
  spreadDataPath: resolve(process.env.SPREAD_DATA_PATH ?? 'shared/spreads.json'),
  staticRoot: resolve(process.env.STATIC_ROOT ?? 'tarot'),
});

export type AppConfig = typeof config;

if (config.aiProvider === 'deepseek' && !config.deepseek.apiKey) {
  throw new Error('AI_PROVIDER=deepseek requires DEEPSEEK_API_KEY');
}
