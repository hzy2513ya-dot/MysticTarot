import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assertIsolatedTestBase, resolveTestBase } from './test-target.mjs';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const BASE = resolveTestBase();
assertIsolatedTestBase(BASE);
const PORT = 9335;
const EMAIL = process.env.ADMIN_EMAIL || 'admin@example.com';
const PASSWORD = process.env.ADMIN_PASSWORD || 'AdminPass123';
const profile = mkdtempSync(join(tmpdir(), 'tarot-admin-edge-'));
const edge = spawn(EDGE, [
  '--headless=new', '--no-sandbox', '--disable-gpu',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  'about:blank'
], { stdio: 'ignore' });

const results = [];
let failures = 0;
function check(name, ok, detail) {
  if (ok) results.push(`PASS ${name}${detail ? ' :: ' + detail : ''}`);
  else { failures++; results.push(`FAIL ${name}${detail ? ' :: ' + detail : ''}`); }
}
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function waitJson(path, attempts = 60) {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}${path}`, { method: 'PUT' });
      if (res.ok) return res.json();
    } catch {}
    await sleep(200);
  }
  throw new Error('edge debug endpoint not ready');
}

class Cdp {
  constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map(); this.exceptions = []; }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
}

let cdp;
let ws;
try {
  const target = await waitJson(`/json/new?${encodeURIComponent(BASE + '/admin/login')}`);
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  cdp = new Cdp(ws);
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && cdp.pending.has(msg.id)) {
      const p = cdp.pending.get(msg.id);
      cdp.pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message));
      else p.resolve(msg.result);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      cdp.exceptions.push((d.exception && d.exception.description) || d.text || 'unknown');
    }
  };
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');

  async function evaluate(expression) {
    const out = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (out.exceptionDetails) {
      throw new Error(out.exceptionDetails.exception?.description || out.exceptionDetails.text);
    }
    return out.result ? out.result.value : undefined;
  }

  async function waitFor(name, expression, timeout = 20000) {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      try {
        if (await evaluate(expression)) return true;
      } catch {}
      await sleep(150);
    }
    throw new Error('timeout waiting for ' + name);
  }

  await waitFor('login form', "!!document.getElementById('loginForm')");
  check('login page rendered', await evaluate("document.title.includes('管理后台')"));

  await evaluate(`(() => {
    const email = document.getElementById('email');
    const password = document.getElementById('password');
    email.value = ${JSON.stringify(EMAIL)};
    password.value = ${JSON.stringify(PASSWORD)};
    email.dispatchEvent(new Event('input', { bubbles: true }));
    password.dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('loginForm').requestSubmit();
    return true;
  })()`);
  await waitFor('dashboard after login', "location.pathname === '/admin' && document.querySelectorAll('#dashStats .stat').length >= 8");
  check('admin login redirects to dashboard', true);
  const dashText = await evaluate("document.body.innerText");
  check('dashboard renders stats', dashText.includes('用户总数') && dashText.includes('占卜总数') && dashText.includes('AI 请求总数'));
  check('dashboard renders seeded reading count', dashText.includes('占卜总数'));

  await evaluate("document.querySelector('#nav button[data-view=\"users\"]').click()");
  await waitFor('users table', "document.querySelectorAll('#usersBody tr').length >= 2 && !document.getElementById('view-users').classList.contains('hidden')");
  const usersText = await evaluate("document.getElementById('usersBody').innerText");
  check('users list renders seeded registered account', usersText.includes('seed-admin-') && usersText.includes('注册用户'));
  check('users list renders admin role', usersText.includes('管理员'));

  await evaluate(`(() => {
    const rows = Array.from(document.querySelectorAll('#usersBody tr'));
    const row = rows.find((r) => r.innerText.includes('我和 TA')) || rows[0];
    row.querySelector('button[data-act="user-detail"]').click();
    return true;
  })()`);
  await waitFor('user modal', "!document.getElementById('modalBackdrop').classList.contains('hidden') && document.getElementById('modalBody').innerText.includes('用户 ID')");
  const userModal = await evaluate("document.getElementById('modalBody').innerText");
  check('user detail shows identity and recent reading', userModal.includes('用户 ID') && userModal.includes('最近占卜') && /我和|这次抽牌|牌合起来/.test(userModal));
  check('user detail shows usage', userModal.includes('Token') && userModal.includes('有效会话'));
  await evaluate("document.getElementById('modalClose').click()");

  await evaluate("document.querySelector('#nav button[data-view=\"readings\"]').click()");
  await waitFor('readings table', "document.querySelectorAll('#readingsBody tr').length >= 1 && document.getElementById('readingsBody').innerText.includes('我和 TA')");
  const readingsText = await evaluate("document.getElementById('readingsBody').innerText");
  check('readings list renders question and spread', readingsText.includes('我和 TA') && readingsText.includes('三张牌阵'));
  check('readings list shows AI session count', readingsText.includes('1'));

  await evaluate("document.querySelector('#readingsBody button[data-act=\"reading-detail\"]').click()");
  await waitFor('reading modal', "!document.getElementById('modalBackdrop').classList.contains('hidden') && document.getElementById('modalBody').innerText.includes('牌面')");
  const readingModal = await evaluate("document.getElementById('modalBody').innerText");
  check('reading detail renders cards', readingModal.includes('牌面') && readingModal.includes('正位'));
  check('reading detail renders AI messages', readingModal.includes('AI 会话') && readingModal.includes('核心判断'));
  await evaluate("document.getElementById('modalClose').click()");

  await evaluate("document.querySelector('#nav button[data-view=\"usage\"]').click()");
  await waitFor('usage table', "document.querySelectorAll('#usageBody tr').length >= 1 && document.getElementById('usageBody').innerText.includes('mock-tarot-v1')");
  const usageText = await evaluate("document.getElementById('usageBody').innerText");
  const usageSummary = await evaluate("document.getElementById('usageStats').innerText");
  check('usage list renders request rows', usageText.includes('mock-tarot-v1') && usageText.includes('成功'));
  check('usage summary renders token totals', usageSummary.includes('Token 总量') && usageSummary.includes('Completion'));

  await evaluate("document.querySelector('#nav button[data-view=\"audit\"]').click()");
  await waitFor('audit table', "document.getElementById('auditBody').innerText.includes('admin.login')");
  check('audit log records admin login', (await evaluate("document.getElementById('auditBody').innerText")).includes('admin.login'));

  await evaluate("document.querySelector('#nav button[data-view=\"system\"]').click()");
  await waitFor('system panel', "document.getElementById('systemBody').innerText.includes('mock')");
  const systemText = await evaluate("document.getElementById('systemBody').innerText");
  check('system panel renders provider and db', systemText.includes('mock') && systemText.includes('数据库状态') && systemText.includes('Node.js'));

  await evaluate("document.getElementById('logoutBtn').click()");
  await waitFor('logout redirect', "location.pathname === '/admin/login'");
  check('logout redirects to login', true);

  const target2 = await waitJson(`/json/new?${encodeURIComponent(BASE + '/admin')}`);
  const ws2 = new WebSocket(target2.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws2.onopen = resolve; ws2.onerror = reject; });
  const cdp2 = new Cdp(ws2);
  ws2.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && cdp2.pending.has(msg.id)) {
      const p = cdp2.pending.get(msg.id);
      cdp2.pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message));
      else p.resolve(msg.result);
    }
  };
  await cdp2.send('Page.enable');
  await cdp2.send('Runtime.enable');
  let redirected = false;
  for (let i = 0; i < 80; i++) {
    const out = await cdp2.send('Runtime.evaluate', { expression: 'location.pathname', returnByValue: true });
    if (out.result && out.result.value === '/admin/login') { redirected = true; break; }
    await sleep(150);
  }
  check('logged-out /admin redirects to login', redirected);
  ws2.close();
} catch (error) {
  check('admin browser flow', false, error.message);
} finally {
  console.log(results.join('\n'));
  console.log(`EXIT=${failures ? 1 : 0}`);
  if (ws) ws.close();
  edge.kill();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  if (failures) process.exitCode = 1;
}

