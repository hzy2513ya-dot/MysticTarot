import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';

let app: FastifyInstance;
let cookie = '';

function sessionCookie(response: { headers: Record<string, unknown> }): string {
  const raw = response.headers['set-cookie'];
  const value = Array.isArray(raw) ? raw[0] : raw;
  assert.equal(typeof value, 'string');
  return String(value).split(';')[0]!;
}

let userSequence = 0;

async function registered(prefix = 'user'): Promise<{ cookie: string; userId: string; email: string }> {
  const email = `${prefix}-${++userSequence}-${Date.now()}@example.com`;
  const result = await app.ctx.auth.register(email, 'UserPass123', 'Asia/Shanghai', undefined, 'test-agent');
  return {
    cookie: `${app.ctx.config.cookieName}=${result.token}`,
    userId: result.user.id,
    email,
  };
}

async function createReading(cookieValue: string, question = '我和前任还有复合的可能吗？') {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/readings',
    headers: { cookie: cookieValue },
    payload: {
      kind: 'spread',
      spreadId: 'relationship',
      question,
      cards: [
        { cardId: 0, orientation: '正位' },
        { cardId: 1, orientation: '逆位' },
        { cardId: 2, orientation: '正位' },
        { cardId: 3, orientation: '逆位' },
        { cardId: 4, orientation: '正位' },
      ],
    },
  });
  assert.equal(response.statusCode, 201, response.body);
  return response.json() as { reading: { id: string } };
}

before(async () => {
  app = await buildApp({ dbPath: ':memory:', logger: false, serveStatic: false, aiProvider: 'mock' });
  await app.ready();
});

after(async () => {
  await app.close();
});

test('guest session and auth isolation', async () => {
  const first = await registered();
  const second = await registered();
  cookie = first.cookie;

  const created = await createReading(first.cookie);
  const own = await app.inject({
    method: 'GET',
    url: `/api/v1/readings/${created.reading.id}`,
    headers: { cookie: first.cookie },
  });
  assert.equal(own.statusCode, 200);

  const other = await app.inject({
    method: 'GET',
    url: `/api/v1/readings/${created.reading.id}`,
    headers: { cookie: second.cookie },
  });
  assert.equal(other.statusCode, 404);

  const anonymous = await app.inject({
    method: 'GET',
    url: `/api/v1/readings/${created.reading.id}`,
  });
  assert.equal(anonymous.statusCode, 401);
});

test('register, duplicate email, login and logout maintain a real session', async () => {
  const email = `auth-${Date.now()}@example.com`;
  const register = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email, password: 'UserPass123' },
  });
  assert.equal(register.statusCode, 201, register.body);
  const cookie = sessionCookie(register);

  const duplicate = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email, password: 'UserPass123' },
  });
  assert.equal(duplicate.statusCode, 409);

  const wrong = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email, password: 'WrongPass123' },
  });
  assert.equal(wrong.statusCode, 401);

  const login = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email, password: 'UserPass123' },
  });
  assert.equal(login.statusCode, 200, login.body);
  const loginCookie = sessionCookie(login);

  const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie: loginCookie } });
  assert.equal(me.statusCode, 200);
  assert.equal((me.json() as { authenticated: boolean }).authenticated, true);

  const logout = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/logout',
    headers: { cookie: loginCookie },
  });
  assert.equal(logout.statusCode, 204);

  const after = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie: loginCookie } });
  assert.equal(after.statusCode, 200);
  assert.equal((after.json() as { authenticated: boolean }).authenticated, false);

  const core = await app.inject({ method: 'GET', url: '/api/v1/draw-sessions/whatever' });
  assert.equal(core.statusCode, 401);
});

test('readings create, list and import idempotency', async () => {
  const user = await registered();
  const created = await createReading(user.cookie, '未来三个月我的事业发展如何？');

  const list = await app.inject({
    method: 'GET',
    url: '/api/v1/readings?limit=10',
    headers: { cookie: user.cookie },
  });
  assert.equal(list.statusCode, 200);
  const page = list.json() as { items: Array<{ id: string; cardCount: number }> };
  assert.equal(page.items[0]?.id, created.reading.id);
  assert.equal(page.items[0]?.cardCount, 5);

  const legacy = {
    readings: [
      {
        legacyId: 'legacy-1',
        kind: 'single',
        question: '她还会想起我吗？',
        cards: [{ cardId: 6, orientation: '正位' }],
      },
    ],
  };
  const first = await app.inject({
    method: 'POST',
    url: '/api/v1/sync/import-legacy',
    headers: { cookie: user.cookie },
    payload: legacy,
  });
  assert.equal(first.statusCode, 200, first.body);
  assert.equal((first.json() as { imported: number }).imported, 1);

  const second = await app.inject({
    method: 'POST',
    url: '/api/v1/sync/import-legacy',
    headers: { cookie: user.cookie },
    payload: legacy,
  });
  assert.equal(second.statusCode, 200);
  assert.equal((second.json() as { skipped: number }).skipped, 1);
});

test('AI session streams first turn, followup and usage', async () => {
  const user = await registered();
  const created = await createReading(user.cookie);

  const sessionResponse = await app.inject({
    method: 'POST',
    url: `/api/v1/readings/${created.reading.id}/ai-sessions`,
    headers: { cookie: user.cookie },
    payload: {},
  });
  assert.equal(sessionResponse.statusCode, 201, sessionResponse.body);
  const session = (sessionResponse.json() as { session: { id: string; depth: string } }).session;
  assert.ok(['simple', 'standard', 'complex'].includes(session.depth));

  const first = await app.inject({
    method: 'POST',
    url: `/api/v1/ai-sessions/${session.id}/messages`,
    headers: { cookie: user.cookie },
    payload: {},
  });
  assert.equal(first.statusCode, 200);
  assert.match(first.headers['content-type'] as string, /text\/event-stream/);
  assert.match(first.body, /"type":"meta"/);
  assert.match(first.body, /"type":"done"/);
  assert.match(first.body, /data: \[DONE\]/);

  const followup = await app.inject({
    method: 'POST',
    url: `/api/v1/ai-sessions/${session.id}/messages`,
    headers: { cookie: user.cookie },
    payload: { content: '她是不是已经喜欢上别人了？' },
  });
  assert.equal(followup.statusCode, 200);
  assert.match(followup.body, /"type":"done"/);

  const detail = await app.inject({
    method: 'GET',
    url: `/api/v1/ai-sessions/${session.id}`,
    headers: { cookie: user.cookie },
  });
  assert.equal(detail.statusCode, 200);
  const body = detail.json() as { messages: Array<{ role: string }>; session: { lastVerdict: string | null } };
  assert.equal(body.messages.filter((message) => message.role === 'assistant').length, 2);
  assert.ok(body.session.lastVerdict);

  const usage = await app.inject({
    method: 'GET',
    url: '/api/v1/account/usage',
    headers: { cookie: user.cookie },
  });
  assert.equal(usage.statusCode, 200);
  const usageBody = usage.json() as { summary: { requests: number }; items: Array<{ status: string }> };
  assert.equal(usageBody.summary.requests, 2);
  assert.ok(usageBody.items.every((item) => item.status === 'success'));
});

test('AI session rejects empty followup without leaking an active lock', async () => {
  const user = await registered();
  const created = await createReading(user.cookie);
  const createdSession = await app.inject({
    method: 'POST',
    url: `/api/v1/readings/${created.reading.id}/ai-sessions`,
    headers: { cookie: user.cookie },
    payload: { depth: 'simple' },
  });
  const session = (createdSession.json() as { session: { id: string } }).session;

  const first = await app.inject({
    method: 'POST',
    url: `/api/v1/ai-sessions/${session.id}/messages`,
    headers: { cookie: user.cookie },
    payload: {},
  });
  assert.equal(first.statusCode, 200);

  const empty = await app.inject({
    method: 'POST',
    url: `/api/v1/ai-sessions/${session.id}/messages`,
    headers: { cookie: user.cookie },
    payload: {},
  });
  assert.equal(empty.statusCode, 200);
  assert.match(empty.body, /CONFLICT/);

  const valid = await app.inject({
    method: 'POST',
    url: `/api/v1/ai-sessions/${session.id}/messages`,
    headers: { cookie: user.cookie },
    payload: { content: '那我还应该坚持吗？' },
  });
  assert.equal(valid.statusCode, 200);
  assert.match(valid.body, /"type":"done"/);
});

test('draw session requires picks and completes into a reading', async () => {
  const user = await registered();
  const created = await app.inject({
    method: 'POST',
    url: '/api/v1/draw-sessions',
    headers: { cookie: user.cookie },
    payload: { mode: 'multi', count: 3 },
  });
  assert.equal(created.statusCode, 201, created.body);
  const session = (created.json() as { session: { id: string; slots: Array<{ index: number; picked: boolean }> } }).session;
  assert.equal(session.slots.length, 12);
  assert.ok(session.slots.every((slot) => slot.picked === false));

  for (const index of [0, 1, 2]) {
    const picked = await app.inject({
      method: 'POST',
      url: `/api/v1/draw-sessions/${session.id}/pick`,
      headers: { cookie: user.cookie },
      payload: { slotIndex: index },
    });
    assert.equal(picked.statusCode, 200, picked.body);
  }

  const complete = await app.inject({
    method: 'POST',
    url: `/api/v1/draw-sessions/${session.id}/complete`,
    headers: { cookie: user.cookie },
    payload: { question: '最近三个月的工作方向' },
  });
  assert.equal(complete.statusCode, 201, complete.body);
  const reading = (complete.json() as { reading: { id: string; cards: unknown[] } }).reading;
  assert.equal(reading.cards.length, 3);
});

test('guest creation is disabled and guest sessions cannot use core APIs', async () => {
  const blocked = await app.inject({ method: 'POST', url: '/api/v1/auth/guest', payload: {} });
  assert.equal(blocked.statusCode, 410);
  assert.equal((blocked.json() as { error: { code: string } }).error.code, 'GUEST_DISABLED');

  const legacy = app.ctx.auth.createGuest('Asia/Shanghai', 'test-agent');
  const legacyCookie = `${app.ctx.config.cookieName}=${legacy.token}`;
  const readings = await app.inject({
    method: 'GET',
    url: '/api/v1/readings',
    headers: { cookie: legacyCookie },
  });
  assert.equal(readings.statusCode, 403);
  assert.match(readings.body, /游客模式已关闭/);
});

test('legacy guest can register and keep existing readings', async () => {
  const legacy = app.ctx.auth.createGuest('Asia/Shanghai', 'test-agent');
  const legacyCookie = `${app.ctx.config.cookieName}=${legacy.token}`;
  const created = app.ctx.readings.create(legacy.user.id, {
    kind: 'spread',
    spreadId: 'relationship',
    spreadName: '关系牌阵',
    question: '旧游客的历史记录会保留吗？',
    cards: [
      { cardId: 0, orientation: '正位', positionIndex: 0, positionKey: 'you', positionName: '你' },
      { cardId: 1, orientation: '逆位', positionIndex: 1, positionKey: 'other', positionName: '对方' },
      { cardId: 2, orientation: '正位', positionIndex: 2, positionKey: 'relationship', positionName: '关系' },
    ],
  });

  const upgraded = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    headers: { cookie: legacyCookie },
    payload: { email: `upgrade-${Date.now()}@example.com`, password: 'Tarot1234' },
  });
  assert.equal(upgraded.statusCode, 201, upgraded.body);
  const nextCookie = sessionCookie(upgraded);

  const detail = await app.inject({
    method: 'GET',
    url: `/api/v1/readings/${created.id}`,
    headers: { cookie: nextCookie },
  });
  assert.equal(detail.statusCode, 200);
  assert.equal((detail.json() as { reading: { id: string } }).reading.id, created.id);

  const oldCookie = await app.inject({
    method: 'GET',
    url: '/api/v1/auth/me',
    headers: { cookie: legacyCookie },
  });
  assert.equal(oldCookie.statusCode, 200);
  assert.equal((oldCookie.json() as { authenticated: boolean }).authenticated, false);
});

test('daily draw is idempotent per local date and creates a reading', async () => {
  const user = await registered();
  const first = await app.inject({
    method: 'GET',
    url: '/api/v1/daily-draw',
    headers: { cookie: user.cookie },
  });
  assert.equal(first.statusCode, 201, first.body);
  const firstBody = first.json() as {
    date: string;
    cardId: number;
    readingId: string;
    replayed: boolean;
  };
  assert.equal(firstBody.replayed, false);
  assert.ok(firstBody.cardId >= 0 && firstBody.cardId < 78);

  const second = await app.inject({
    method: 'GET',
    url: '/api/v1/daily-draw',
    headers: { cookie: user.cookie },
  });
  assert.equal(second.statusCode, 200);
  const secondBody = second.json() as { readingId: string; replayed: boolean };
  assert.equal(secondBody.replayed, true);
  assert.equal(secondBody.readingId, firstBody.readingId);

  const reading = await app.inject({
    method: 'GET',
    url: `/api/v1/readings/${firstBody.readingId}`,
    headers: { cookie: user.cookie },
  });
  assert.equal(reading.statusCode, 200);
  assert.equal((reading.json() as { reading: { kind: string } }).reading.kind, 'daily');
});

test('account export includes user, readings and usage without the session token', async () => {
  const user = await registered();
  await createReading(user.cookie);
  const exported = await app.inject({
    method: 'GET',
    url: '/api/v1/account/export',
    headers: { cookie: user.cookie },
  });
  assert.equal(exported.statusCode, 200);
  assert.match(String(exported.headers['content-disposition']), /attachment/);
  const body = exported.json() as {
    user: { id: string };
    readings: unknown[];
    aiSessions: unknown[];
    dailyDraws: unknown[];
    usage: unknown[];
  };
  assert.equal(body.user.id, user.userId);
  assert.ok(body.readings.length >= 1);
  assert.ok(Array.isArray(body.aiSessions));
  assert.ok(Array.isArray(body.dailyDraws));
  assert.ok(Array.isArray(body.usage));
  assert.equal(JSON.stringify(body).includes('token'), false);
});

test('cross-site origin is rejected before auth', async () => {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/guest',
    headers: {
      origin: 'https://evil.example',
      'sec-fetch-site': 'cross-site',
      'content-type': 'application/json',
    },
    payload: {},
  });
  assert.equal(response.statusCode, 403);
});
