import { assertIsolatedTestBase } from './test-target.mjs';

export async function registerTestUser(base) {
  assertIsolatedTestBase(base);
  const stamp = Date.now() + '-' + Math.random().toString(36).slice(2, 8);
  const email = `browser-${stamp}@example.com`;
  const response = await fetch(base + '/api/v1/auth/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'BrowserPass123', timezone: 'Asia/Shanghai' }),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`register failed ${response.status}: ${text}`);
  const raw = response.headers.getSetCookie()[0];
  if (!raw) throw new Error('register returned no session cookie');
  const pair = raw.split(';')[0];
  const index = pair.indexOf('=');
  return {
    email,
    name: pair.slice(0, index),
    value: pair.slice(index + 1),
  };
}

export async function installBrowserSession(cdp, base, session) {
  await cdp.send('Network.enable');
  await cdp.send('Network.setCookie', {
    name: session.name,
    value: session.value,
    url: base,
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
  });
}
