import type { FastifyReply } from 'fastify';
import type { AppConfig } from '../config.js';

export function setSessionCookie(
  reply: FastifyReply,
  config: AppConfig,
  token: string,
  ttlDays: number,
): void {
  reply.setCookie(config.cookieName, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: config.secureCookie,
    maxAge: ttlDays * 24 * 60 * 60,
  });
}

export function clearSessionCookie(reply: FastifyReply, config: AppConfig): void {
  reply.clearCookie(config.cookieName, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: config.secureCookie,
  });
}
