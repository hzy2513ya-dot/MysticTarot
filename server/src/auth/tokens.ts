import { createHash, randomBytes } from 'node:crypto';

export function createSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function hashUserAgent(userAgent: string | undefined): string | null {
  if (!userAgent) return null;
  return createHash('sha256').update(userAgent, 'utf8').digest('hex').slice(0, 32);
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return createHash('sha256').update(left).digest().equals(createHash('sha256').update(right).digest());
}
