import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { assertIsolatedTestBase, resolveTestBase } from './test-target.mjs';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const BASE = resolveTestBase();
assertIsolatedTestBase(BASE);
const PORT = 9336;
const profile = mkdtempSync(join(tmpdir(), 'tarot-auth-edge-'));
const edge = spawn(EDGE, [
  '--headless=new', '--no-sandbox', '--disable-gpu',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  'about:blank'
], { stdio: 'ignore' });

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

async function waitJson(path, attempts = 50) {
  for (let i = 0; i < attempts; i++) {
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}${path}`, { method: 'PUT' });
      if (response.ok) return response.json();
    } catch {}
    await sleep(200);
  }
  throw new Error('edge debug endpoint not ready');
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (!message.id || !this.pending.has(message.id)) return;
      const pending = this.pending.get(message.id);
      this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(message.error.message));
      else pending.resolve(message.result);
    };
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  close() { this.ws.close(); }
}

const target = await waitJson('/json/new?about:blank');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
const cdp = new Cdp(ws);
await cdp.send('Page.enable');
await cdp.send('Runtime.enable');
await cdp.send('Network.enable');

const lines = [];
function pass(name, detail) { lines.push('PASS ' + name + (detail ? ' :: ' + detail : '')); }
function fail(name, detail) { lines.push('FAIL ' + name + (detail ? ' :: ' + detail : '')); }

async function evaluate(expression, awaitPromise = true) {
  const result = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || 'evaluate exception');
  }
  return result.result ? result.result.value : undefined;
}

async function waitExpr(expression, timeout, label) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    try {
      if (await evaluate(expression, false)) return true;
    } catch {}
    await sleep(150);
  }
  throw new Error('timeout: ' + label);
}

async function navigate(path) {
  await cdp.send('Page.navigate', { url: BASE + path });
  await sleep(500);
  await waitExpr('document.readyState === "complete"', 10000, 'document ready ' + path);
}

async function waitPath(fragment, timeout, label) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const value = await evaluate('location.pathname + location.search', false);
    if (String(value).includes(fragment)) return value;
    await sleep(150);
  }
  throw new Error('timeout: ' + (label || fragment));
}

async function fillLogin(email, password) {
  await waitExpr('window.__tarotLoginReady && document.getElementById("loginForm")', 10000, 'login form');
  await evaluate(`(() => {
    document.getElementById('loginEmail').value = ${JSON.stringify(email)};
    document.getElementById('loginPassword').value = ${JSON.stringify(password)};
    document.getElementById('loginForm').requestSubmit();
    return true;
  })()`, false);
}

async function fillRegister(email, password) {
  await waitExpr('window.__tarotLoginReady && document.getElementById("registerForm")', 10000, 'register form');
  await evaluate(`(() => {
    document.getElementById('registerEmail').value = ${JSON.stringify(email)};
    document.getElementById('registerPassword').value = ${JSON.stringify(password)};
    document.getElementById('registerConfirm').value = ${JSON.stringify(password)};
    document.getElementById('registerPassword').dispatchEvent(new Event('input'));
    document.getElementById('registerForm').requestSubmit();
    return true;
  })()`, false);
}

const stamp = Date.now();
const account = { email: `ui-auth-${stamp}@example.com`, password: 'AuthPass1234' };
let adminEmail = process.env.ADMIN_EMAIL || 'admin@local.test';
let adminPassword = process.env.ADMIN_PASSWORD || 'TarotAdmin!2026';

try {
  await navigate('/index.html');
  const homepagePath = await waitPath('/login.html', 10000, 'homepage redirect');
  pass('unauthenticated homepage redirects to login', homepagePath);

  await navigate('/pages/history.html');
  const historyPath = await waitPath('/login.html', 10000, 'history redirect');
  pass('unauthenticated history redirects to login', historyPath);

  const anonymousDraw = await fetch(BASE + '/api/v1/draw-sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ mode: 'single' }),
  });
  if (anonymousDraw.status !== 401) throw new Error('anonymous draw expected 401, got ' + anonymousDraw.status);
  pass('anonymous draw API returns 401', String(anonymousDraw.status));

  await navigate('/login.html?mode=register');
  await waitExpr('document.getElementById("registerForm") && !document.getElementById("registerPanel").hidden', 10000, 'register panel');
  await fillRegister(account.email, account.password);
  await waitPath('/index.html', 20000, 'register redirect');
  await waitExpr('window.TarotAuth && TarotAuth.user && TarotAuth.user.email === ' + JSON.stringify(account.email), 10000, 'registered session');
  pass('register new account and enter site', account.email);

  const duplicate = await evaluate(`fetch('/api/v1/auth/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: ${JSON.stringify(account.email)}, password: 'AuthPass1234' })
  }).then((response) => response.status)`, true);
  if (duplicate !== 409) throw new Error('duplicate register expected 409, got ' + duplicate);
  pass('duplicate email registration fails', String(duplicate));

  await evaluate('window.TarotAuth.logout()', true);
  await waitPath('/login.html', 10000, 'logout redirect');
  await fillLogin(account.email, 'WrongPass123');
  await waitExpr('document.getElementById("loginError").textContent.length > 0', 10000, 'wrong password error');
  const wrongError = await evaluate('document.getElementById("loginError").textContent');
  if (!/密码|不正确|失败/.test(wrongError)) throw new Error('wrong password message missing: ' + wrongError);
  pass('wrong password is rejected', wrongError);

  await fillLogin(account.email, account.password);
  await waitPath('/index.html', 20000, 'login redirect');
  await waitExpr('window.TarotAuth && TarotAuth.user', 10000, 'logged in session');
  pass('correct password login succeeds', account.email);

  await cdp.send('Page.reload');
  await sleep(700);
  await waitExpr('window.TarotAuth && TarotAuth.user && TarotAuth.user.email === ' + JSON.stringify(account.email), 15000, 'refreshed session');
  pass('session survives page refresh', account.email);

  await waitExpr('document.querySelector(".user-center-email") && document.querySelector(".user-center-email").textContent === ' + JSON.stringify(account.email), 10000, 'user center email');
  pass('user center shows current email', account.email);

  await navigate('/pages/draw.html');
  await waitExpr('window.DrawDeckEngine && DrawDeckEngine.serverDrawReady', 20000, 'draw engine');
  await evaluate(`document.querySelector('.deck-card')._activateCard()`, false);
  await waitExpr('DrawDeckEngine.selectedCard && !DrawDeckEngine.isAnimating', 20000, 'single draw');
  pass('authenticated user can draw a card');

  await evaluate(`document.getElementById('aiAnalyzeBtn').click()`, false);
  await waitExpr('window.AIAnalyzer && AIAnalyzer._serverSessionId', 30000, 'AI session');
  pass('authenticated user can create AI session', await evaluate('AIAnalyzer._serverSessionId'));

  await waitExpr('document.getElementById("aiFollowupInput")', 30000, 'AI followup input');
  await evaluate(`AIAnalyzer.askFollowup('那我接下来应该怎么做？')`, false);
  await waitExpr(`(() => {
    const el = document.querySelector('#aiFollowupHistory .ai-chat-ai');
    return !!(el && !el.querySelector('.ai-chat-typing') && el.innerText.length > 40);
  })()`, 30000, 'AI followup');
  pass('authenticated user can follow up with AI');

  await navigate('/pages/history.html');
  await waitPath('/pages/history.html', 10000, 'history page');
  await waitExpr('window.TarotAuth && TarotAuth.user', 10000, 'history session');
  pass('authenticated user can open history');

  await cdp.send('Network.deleteCookies', { name: 'mt_session', url: BASE });
  await navigate('/pages/draw.html');
  await waitPath('/login.html', 10000, 'expired session redirect');
  pass('expired or missing session redirects to login');

  await fillLogin(account.email, account.password);
  await waitPath('/pages/draw.html', 20000, 'relogin redirect');
  await waitExpr('window.TarotAuth && TarotAuth.user', 10000, 'relogin session');
  await waitExpr('document.querySelector(".user-center-trigger")', 10000, 'user center trigger');
  await evaluate(`(() => {
    document.querySelector('.user-center-trigger').click();
    document.querySelector('.user-center-logout').click();
    return true;
  })()`, false);
  await waitPath('/login.html', 10000, 'final logout redirect');
  const afterLogout = await evaluate(`fetch('/api/v1/draw-sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ mode: 'single' })
  }).then((response) => response.status)`, true);
  if (afterLogout !== 401) throw new Error('after logout expected 401, got ' + afterLogout);
  pass('logout makes core features unavailable', String(afterLogout));

  const adminLogin = await fetch(BASE + '/api/v1/admin/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: adminEmail, password: adminPassword }),
  });
  if (adminLogin.status !== 200) throw new Error('admin login expected 200, got ' + adminLogin.status);
  pass('admin login remains available', String(adminLogin.status));

  const guestResponse = await fetch(BASE + '/api/v1/auth/guest', { method: 'POST' });
  if (guestResponse.status !== 410) throw new Error('guest endpoint expected 410, got ' + guestResponse.status);
  const noGuestHelper = await evaluate('typeof window.TarotApi.ensureGuest');
  if (noGuestHelper !== 'undefined') throw new Error('ensureGuest still exported');
  pass('no automatic guest registration', '410 / no ensureGuest');

  const storage = await evaluate(`JSON.stringify(Object.keys(localStorage))`);
  if (/session|token|password/i.test(storage)) throw new Error('sensitive value in localStorage: ' + storage);
  pass('no session token or password in localStorage');

  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await navigate('/login.html?mode=register');
  await waitExpr('document.getElementById("registerPanel") && !document.getElementById("registerPanel").hidden', 10000, 'mobile register form');
  const mobile = await evaluate(`(() => {
    const panel = document.querySelector('.auth-panel').getBoundingClientRect();
    return {
      viewport: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      panelWidth: panel.width,
      visible: panel.width > 0 && panel.height > 0
    };
  })()`);
  if (!mobile.visible || mobile.panelWidth > mobile.viewport || mobile.scrollWidth > mobile.viewport + 1) {
    throw new Error('mobile layout overflow: ' + JSON.stringify(mobile));
  }
  pass('mobile login and register layout fits viewport', JSON.stringify(mobile));
} catch (error) {
  let diagnostic = '';
  try {
    diagnostic = await evaluate(`JSON.stringify({
      path: location.pathname,
      session: window.AIAnalyzer && AIAnalyzer._serverSessionId,
      active: !!(window.AIAnalyzer && AIAnalyzer._activeRequest),
      followup: !!document.getElementById('aiFollowupInput'),
      chatCount: document.querySelectorAll('.ai-chat-msg').length,
      errorText: (document.getElementById('aiFollowupHistory') || {}).innerText || ''
    })`);
  } catch {}
  fail('auth smoke', (error && error.message ? error.message : String(error)) + (diagnostic ? ' | ' + diagnostic : ''));
} finally {
  console.log(lines.join('\n'));
  cdp.close();
  edge.kill();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
}
if (lines.some((line) => line.startsWith('FAIL'))) process.exitCode = 1;
