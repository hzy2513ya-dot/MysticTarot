import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';

const app = await buildApp({ dbPath: ':memory:', logger: false, serveStatic: false });
try {
  await app.ready();

  const health = await app.inject({ method: 'GET', url: '/api/v1/health' });
  assert.equal(health.statusCode, 200);

  const account = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email: `smoke-${Date.now()}@example.com`, password: 'SmokePass123' },
  });
  assert.equal(account.statusCode, 201, account.body);
  const rawCookie = account.headers['set-cookie'];
  const cookie = String(Array.isArray(rawCookie) ? rawCookie[0] : rawCookie).split(';')[0]!;
  assert.ok(cookie.startsWith('mt_session='));

  const created = await app.inject({
    method: 'POST',
    url: '/api/v1/readings',
    headers: { cookie },
    payload: {
      kind: 'spread',
      spreadId: 'three_card',
      question: '这次升级是否稳定？',
      cards: [
        { cardId: 0, orientation: '正位' },
        { cardId: 1, orientation: '逆位' },
        { cardId: 2, orientation: '正位' },
      ],
    },
  });
  assert.equal(created.statusCode, 201, created.body);
  const readingId = (created.json() as { reading: { id: string } }).reading.id;

  const session = await app.inject({
    method: 'POST',
    url: `/api/v1/readings/${readingId}/ai-sessions`,
    headers: { cookie },
    payload: {},
  });
  assert.equal(session.statusCode, 201, session.body);
  const sessionId = (session.json() as { session: { id: string } }).session.id;

  const stream = await app.inject({
    method: 'POST',
    url: `/api/v1/ai-sessions/${sessionId}/messages`,
    headers: { cookie },
    payload: {},
  });
  assert.equal(stream.statusCode, 200);
  assert.match(stream.body, /"type":"meta"/);
  assert.match(stream.body, /"promptVersion":"2.1-server"/);
  assert.match(stream.body, /"provider":"(mock|deepseek)"/);
  assert.match(stream.body, /\[DONE\]/);

  const detail = await app.inject({
    method: 'GET',
    url: `/api/v1/readings/${readingId}`,
    headers: { cookie },
  });
  assert.equal(detail.statusCode, 200);
  assert.equal((detail.json() as { reading: { cards: unknown[] } }).reading.cards.length, 3);

  console.log(JSON.stringify({ ok: true, readingId, sessionId, bytes: stream.body.length }));
} finally {
  await app.close();
}
