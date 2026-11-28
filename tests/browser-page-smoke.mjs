import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { registerTestUser, installBrowserSession } from './browser-session.mjs';
import { assertIsolatedTestBase, resolveTestBase } from './test-target.mjs';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const BASE = resolveTestBase();
assertIsolatedTestBase(BASE);
const PORT = 9337;
const profile = mkdtempSync(join(tmpdir(), 'tarot-pages-edge-'));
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
const account = await registerTestUser(BASE);
await installBrowserSession(cdp, BASE, account);

async function evaluate(expression) {
  const result = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || 'evaluate exception');
  return result.result ? result.result.value : undefined;
}

async function waitFor(expression, timeout, label) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    try {
      if (await evaluate(expression)) return;
    } catch {}
    await sleep(150);
  }
  throw new Error('timeout: ' + label);
}

const pages = [
  { name: 'home', path: '/index.html', ids: ['dailyDraw', 'starryBg'] },
  { name: 'draw', path: '/pages/draw.html', ids: ['drawQuestion', 'modeSingle', 'deckContainer'] },
  { name: 'spread', path: '/pages/spread.html', ids: ['spreadAiBtn', 'aiResultContainer'] },
  { name: 'spread-result', path: '/pages/spread-result.html', ids: ['aiResultContainer', 'resultSaveBtn'] },
  { name: 'history', path: '/pages/history.html', ids: ['clearHistoryBtn', 'refreshBtn'] },
];

const lines = [];
try {
  for (const page of pages) {
    await cdp.send('Page.navigate', { url: BASE + page.path });
    await sleep(600);
    await waitFor('document.readyState === "complete"', 10000, page.name + ' ready');
    if (!String(await evaluate('location.pathname')).endsWith(page.path)) {
      throw new Error(page.name + ' redirected to ' + await evaluate('location.pathname'));
    }
    for (const id of page.ids) {
      await waitFor(`!!document.getElementById(${JSON.stringify(id)})`, 10000, page.name + ' #' + id);
    }
    lines.push('PASS ' + page.name);
  }
} catch (error) {
  lines.push('FAIL ' + (error && error.message ? error.message : String(error)));
} finally {
  console.log(lines.join('\n'));
  cdp.close();
  edge.kill();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
}
if (lines.some((line) => line.startsWith('FAIL'))) process.exitCode = 1;
