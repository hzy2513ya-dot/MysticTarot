import type { AuthSessionRecord, UserRecord } from '../domain/types.js';

declare module 'fastify' {
  interface FastifyRequest {
    user: UserRecord | null;
    authSession: AuthSessionRecord | null;
  }
}
