import { assertIsolatedTestBase, resolveTestBase } from './test-target.mjs';

const BASE = resolveTestBase();
assertIsolatedTestBase(BASE);

async function req(path, options = {}) {
  const headers = { 'content-type': 'application/json', ...(options.headers || {}) };
  const response = await fetch(BASE + path, { ...options, headers });
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!response.ok) throw new Error(`${path} ${response.status}: ${text}`);
  return { response, body };
}

const stamp = Date.now();
const account = await req('/api/v1/auth/register', {
  method: 'POST',
  body: JSON.stringify({ email: `seed-admin-${stamp}@example.com`, password: 'SeedPass123' }),
});
const cookie = account.response.headers.getSetCookie().map((item) => item.split(';')[0]).join('; ');
console.log('registered', account.body.user.id);

const reading = await req('/api/v1/readings', {
  method: 'POST',
  headers: { cookie },
  body: JSON.stringify({
    kind: 'spread',
    spreadId: 'three_card',
    question: '我和 TA 的关系接下来会怎么发展？',
    cards: [
      { cardId: 0, orientation: '正位' },
      { cardId: 1, orientation: '逆位' },
      { cardId: 10, orientation: '正位' },
    ],
  }),
});
console.log('reading', reading.body.reading.id);

const session = await req(`/api/v1/readings/${reading.body.reading.id}/ai-sessions`, {
  method: 'POST',
  headers: { cookie },
  body: '{}',
});
console.log('session', session.body.session.id, session.body.session.depth);

const stream = await fetch(`${BASE}/api/v1/ai-sessions/${session.body.session.id}/messages`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', cookie },
  body: JSON.stringify({ content: '' }),
});
console.log('stream status', stream.status);
const streamText = await stream.text();
console.log('stream bytes', streamText.length, streamText.includes('event: done') || streamText.includes('"type":"done"'));

const follow = await fetch(`${BASE}/api/v1/ai-sessions/${session.body.session.id}/messages`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', cookie },
  body: JSON.stringify({ content: '那我接下来应该怎么做？' }),
});
const followText = await follow.text();
console.log('followup', follow.status, followText.length);
