import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/auth/passwords.js';

let app: FastifyInstance;
let adminId = '';
let adminCookie = '';

function sessionCookie(response: { headers: Record<string, unknown> }): string {
  const raw = response.headers['set-cookie'];
  const value = Array.isArray(raw) ? raw[0] : raw;
  assert.equal(typeof value, 'string');
  return String(value).split(';')[0]!;
}

async function register(email: string, password = 'UserPass123'): Promise<{ cookie: string; userId: string }> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email, password },
  });
  assert.equal(response.statusCode, 201, response.body);
  const body = response.json() as { user: { id: string } };
  return { cookie: sessionCookie(response), userId: body.user.id };
}

async function guest(): Promise<{ cookie: string; userId: string }> {
  const legacy = app.ctx.auth.createGuest('Asia/Shanghai', 'admin-test-agent');
  return {
    cookie: `${app.ctx.config.cookieName}=${legacy.token}`,
    userId: legacy.user.id,
  };
}

async function createReading(cookie: string, question = '这段关系会怎么发展？'): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/readings',
    headers: { cookie },
    payload: {
      kind: 'spread',
      spreadId: 'three_card',
      question,
      cards: [
        { cardId: 0, orientation: '正位' },
        { cardId: 1, orientation: '逆位' },
        { cardId: 2, orientation: '正位' },
      ],
    },
  });
  assert.equal(response.statusCode, 201, response.body);
  return (response.json() as { reading: { id: string } }).reading.id;
}

async function adminLogin(email = 'admin@example.com', password = 'AdminPass123') {
  return app.inject({
    method: 'POST',
    url: '/api/v1/admin/auth/login',
    payload: { email, password },
  });
}

before(async () => {
  app = await buildApp({ dbPath: ':memory:', logger: false, serveStatic: false, aiProvider: 'mock' });
  await app.ready();
  const user = app.ctx.users.createRegistered('admin@example.com', await hashPassword('AdminPass123'), 'Asia/Shanghai');
  app.ctx.users.setRole(user.id, 'admin');
  adminId = user.id;
});

after(async () => {
  await app.close();
});

test('admin login succeeds and returns role without exposing secrets', async () => {
  const response = await adminLogin();
  assert.equal(response.statusCode, 200, response.body);
  const body = response.json() as { user: { id: string; role: string; email: string; passwordHash?: string } };
  assert.equal(body.user.id, adminId);
  assert.equal(body.user.role, 'admin');
  assert.equal(body.user.email, 'admin@example.com');
  assert.equal(body.user.passwordHash, undefined);
  adminCookie = sessionCookie(response);

  const me = await app.inject({ method: 'GET', url: '/api/v1/admin/auth/me', headers: { cookie: adminCookie } });
  assert.equal(me.statusCode, 200);
  assert.equal((me.json() as { user: { role: string } }).user.role, 'admin');

  const dashboard = await app.inject({ method: 'GET', url: '/api/v1/admin/dashboard', headers: { cookie: adminCookie } });
  assert.equal(dashboard.statusCode, 200);
  assert.match(String(dashboard.headers['cache-control']), /no-store/);
  assert.match(String(dashboard.headers['x-robots-tag']), /noindex/);
});

test('admin endpoints reject anonymous and ordinary users', async () => {
  const anonymous = await app.inject({ method: 'GET', url: '/api/v1/admin/dashboard' });
  assert.equal(anonymous.statusCode, 401);

  const ordinary = await register('ordinary-guest-check@example.com');
  const guestResponse = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/dashboard',
    headers: { cookie: ordinary.cookie },
  });
  assert.equal(guestResponse.statusCode, 403);

  const registered = await register('ordinary@example.com');
  const userResponse = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/users',
    headers: { cookie: registered.cookie },
  });
  assert.equal(userResponse.statusCode, 403);
});

test('non-admin cannot log into the admin console and keeps no admin session', async () => {
  const user = await register('not-admin@example.com');
  const response = await adminLogin('not-admin@example.com', 'UserPass123');
  assert.equal(response.statusCode, 403, response.body);
  assert.equal(response.headers['set-cookie'], undefined);

  const me = await app.inject({ method: 'GET', url: '/api/v1/admin/auth/me', headers: { cookie: user.cookie } });
  assert.equal(me.statusCode, 403);
});

test('failed admin password login is audited and issues no cookie', async () => {
  const failed = await adminLogin('admin@example.com', 'WrongPass123');
  assert.equal(failed.statusCode, 401, failed.body);
  assert.equal(failed.headers['set-cookie'], undefined);

  const login = await adminLogin();
  const cookie = sessionCookie(login);
  const audit = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/audit-logs?action=admin.login&result=failure&limit=50',
    headers: { cookie },
  });
  assert.equal(audit.statusCode, 200);
  const body = audit.json() as { items: Array<{ summary: string; adminUserId: string | null }> };
  assert.ok(body.items.some((item) => item.adminUserId === null && item.summary.includes('管理员登录失败')));
});

test('guest accounts cannot become admins', async () => {
  const visitor = await guest();
  const promote = await app.inject({
    method: 'PATCH',
    url: `/api/v1/admin/users/${visitor.userId}/role`,
    headers: { cookie: adminCookie },
    payload: { role: 'admin' },
  });
  assert.equal(promote.statusCode, 409, promote.body);

  // Defense in depth: even a role edited directly in the database cannot make a guest session an admin.
  app.ctx.users.setRole(visitor.userId, 'admin');
  const dashboard = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/dashboard',
    headers: { cookie: visitor.cookie },
  });
  assert.equal(dashboard.statusCode, 403, dashboard.body);
});

test('disabling a user revokes live sessions and enabling restores login', async () => {
  const user = await register('disabled@example.com');
  const beforeMe = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie: user.cookie } });
  assert.equal((beforeMe.json() as { authenticated: boolean }).authenticated, true);

  const disable = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/users/${user.userId}/disable`,
    headers: { cookie: adminCookie },
  });
  assert.equal(disable.statusCode, 200, disable.body);
  assert.equal((disable.json() as { user: { status: string } }).user.status, 'disabled');

  const afterMe = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie: user.cookie } });
  assert.equal((afterMe.json() as { authenticated: boolean }).authenticated, false);

  const login = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email: 'disabled@example.com', password: 'UserPass123' },
  });
  assert.equal(login.statusCode, 401);

  const enable = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/users/${user.userId}/enable`,
    headers: { cookie: adminCookie },
  });
  assert.equal(enable.statusCode, 200);
  assert.equal((enable.json() as { user: { status: string } }).user.status, 'active');

  const relogin = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email: 'disabled@example.com', password: 'UserPass123' },
  });
  assert.equal(relogin.statusCode, 200);
});

test('self and last-admin protections are enforced', async () => {
  const selfDisable = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/users/${adminId}/disable`,
    headers: { cookie: adminCookie },
  });
  assert.equal(selfDisable.statusCode, 409);

  const selfDelete = await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/users/${adminId}`,
    headers: { cookie: adminCookie },
  });
  assert.equal(selfDelete.statusCode, 409);

  const selfDemote = await app.inject({
    method: 'PATCH',
    url: `/api/v1/admin/users/${adminId}/role`,
    headers: { cookie: adminCookie },
    payload: { role: 'user' },
  });
  assert.equal(selfDemote.statusCode, 409);
});

test('deleting a user cascades readings and revokes access', async () => {
  const user = await register('delete-me@example.com');
  const readingId = await createReading(user.cookie, '会被级联删除的记录');

  const detail = await app.inject({
    method: 'GET',
    url: `/api/v1/admin/readings/${readingId}`,
    headers: { cookie: adminCookie },
  });
  assert.equal(detail.statusCode, 200);

  const deleted = await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/users/${user.userId}`,
    headers: { cookie: adminCookie },
  });
  assert.equal(deleted.statusCode, 204);

  const after = await app.inject({
    method: 'GET',
    url: `/api/v1/admin/readings/${readingId}`,
    headers: { cookie: adminCookie },
  });
  assert.equal(after.statusCode, 404);

  const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie: user.cookie } });
  assert.equal((me.json() as { authenticated: boolean }).authenticated, false);
});

test('reading soft delete is visible with includeDeleted and audited', async () => {
  const user = await register('reading-soft-delete@example.com');
  const readingId = await createReading(user.cookie, '需要管理员软删除的记录');

  const remove = await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/readings/${readingId}`,
    headers: { cookie: adminCookie },
  });
  assert.equal(remove.statusCode, 204);

  const hidden = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/readings?q=' + encodeURIComponent('需要管理员软删除'),
    headers: { cookie: adminCookie },
  });
  assert.equal((hidden.json() as { total: number }).total, 0);

  const visible = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/readings?includeDeleted=true&q=' + encodeURIComponent('需要管理员软删除'),
    headers: { cookie: adminCookie },
  });
  const page = visible.json() as { total: number; items: Array<{ id: string; deletedAt: string | null }> };
  assert.equal(page.total, 1);
  assert.equal(page.items[0]?.id, readingId);
  assert.equal(typeof page.items[0]?.deletedAt, 'string');

  const detail = await app.inject({
    method: 'GET',
    url: `/api/v1/admin/readings/${readingId}`,
    headers: { cookie: adminCookie },
  });
  assert.equal(detail.statusCode, 200);

  const audit = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/audit-logs?action=reading.delete&limit=10',
    headers: { cookie: adminCookie },
  });
  assert.equal(audit.statusCode, 200);
  const logs = audit.json() as { items: Array<{ action: string; targetId: string }> };
  assert.ok(logs.items.some((item) => item.action === 'reading.delete' && item.targetId === readingId));
});

test('dashboard and usage aggregate real rows without inventing cost', async () => {
  const user = await register('dashboard-usage@example.com');
  const readingId = await createReading(user.cookie, '用于统计的记录');
  const base = {
    userId: user.userId,
    readingId,
    aiSessionId: null,
    provider: 'mock',
    model: 'mock-admin-test',
    estimatedCost: 0,
    latencyMs: 12,
    status: 'success',
    errorCode: null,
  } as const;
  app.ctx.ai.addUsage({
    ...base,
    requestId: randomUUID(),
    promptTokens: 100,
    completionTokens: 40,
    totalTokens: 140,
  });
  app.ctx.ai.addUsage({
    ...base,
    requestId: randomUUID(),
    promptTokens: 120,
    completionTokens: 60,
    totalTokens: 180,
  });

  const dashboard = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/dashboard',
    headers: { cookie: adminCookie },
  });
  assert.equal(dashboard.statusCode, 200);
  const stats = dashboard.json() as {
    users: { total: number };
    readings: { total: number; trend: unknown[] };
    ai: { requests: number; totalTokens: number; trend: unknown[] };
    cost: { status: string; currency: string };
  };
  assert.ok(stats.users.total >= 2);
  assert.ok(stats.readings.total >= 1);
  assert.ok(stats.ai.requests >= 2);
  assert.ok(stats.ai.totalTokens >= 320);
  assert.equal(stats.readings.trend.length, 7);
  assert.equal(stats.ai.trend.length, 7);
  assert.equal(stats.cost.status, 'unknown');
  assert.equal(stats.cost.currency, 'USD');

  const usage = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/ai-usage?model=mock-admin-test&limit=10',
    headers: { cookie: adminCookie },
  });
  assert.equal(usage.statusCode, 200);
  const usageBody = usage.json() as {
    summary: { requests: number; totalTokens: number; costStatus: string };
    items: Array<{ model: string; promptTokens: number; totalTokens: number }>;
    models: Array<{ model: string }>;
  };
  assert.equal(usageBody.summary.requests, 2);
  assert.equal(usageBody.summary.totalTokens, 320);
  assert.equal(usageBody.summary.costStatus, 'unknown');
  assert.equal(usageBody.items.length, 2);
  assert.ok(usageBody.models.some((item) => item.model === 'mock-admin-test'));
});

test('audit log records admin login, user changes and is filterable', async () => {
  const response = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/audit-logs?limit=50',
    headers: { cookie: adminCookie },
  });
  assert.equal(response.statusCode, 200);
  const body = response.json() as {
    total: number;
    items: Array<{ action: string; result: string; adminEmail: string | null }>;
  };
  assert.ok(body.items.some((item) => item.action === 'admin.login' && item.result === 'success'));
  assert.ok(body.items.some((item) => item.action === 'user.disable'));
  assert.ok(body.items.some((item) => item.action === 'user.enable'));
  assert.ok(body.items.some((item) => item.action === 'user.delete'));
  assert.ok(body.items.some((item) => item.adminEmail === 'admin@example.com'));
  assert.ok(body.items.some((item) => item.adminEmail === null || item.adminEmail === 'not-admin@example.com'));

  const failures = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/audit-logs?action=admin.login&result=success&limit=10',
    headers: { cookie: adminCookie },
  });
  const failureBody = failures.json() as { items: Array<{ action: string; result: string }> };
  assert.ok(failureBody.items.length >= 1);
  assert.ok(failureBody.items.every((item) => item.action === 'admin.login' && item.result === 'success'));
});

test('admin login rate limit returns 429 with a stable error code', async () => {
  const rateApp = await buildApp({ dbPath: ':memory:', logger: false, serveStatic: false, aiProvider: 'mock' });
  await rateApp.ready();
  try {
    for (let attempt = 1; attempt <= 11; attempt += 1) {
      const response = await rateApp.inject({
        method: 'POST',
        url: '/api/v1/admin/auth/login',
        payload: { email: 'nobody@example.com', password: 'WrongPass123' },
      });
      if (attempt <= 10) {
        assert.equal(response.statusCode, 401, `attempt ${attempt}: ${response.body}`);
      } else {
        assert.equal(response.statusCode, 429, response.body);
        const body = response.json() as { error: { code: string } };
        assert.equal(body.error.code, 'RATE_LIMITED');
      }
    }
  } finally {
    await rateApp.close();
  }
});

test('logout revokes the admin session and clears the cookie', async () => {
  const login = await adminLogin();
  const cookie = sessionCookie(login);
  const logout = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/auth/logout',
    headers: { cookie },
  });
  assert.equal(logout.statusCode, 204);
  assert.match(String(logout.headers['set-cookie']), /Max-Age=0/);

  const me = await app.inject({ method: 'GET', url: '/api/v1/admin/auth/me', headers: { cookie } });
  assert.equal(me.statusCode, 401);
});
