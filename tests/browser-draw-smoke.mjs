import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { registerTestUser, installBrowserSession } from './browser-session.mjs';
import { assertIsolatedTestBase } from './test-target.mjs';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const BASE = process.argv[2] || 'http://127.0.0.1:3100';
assertIsolatedTestBase(BASE);
const PAGE = BASE + '/pages/draw.html';
const PORT = 9334;
const profile = mkdtempSync(join(tmpdir(), 'tarot-draw-edge-'));
const edge = spawn(EDGE, [
  '--headless=new', '--no-sandbox', '--disable-gpu',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  'about:blank'
], { stdio: 'ignore' });

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function waitJson(path, attempts = 50) {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}${path}`, { method: 'PUT' });
      if (res.ok) return res.json();
    } catch (e) {}
    await sleep(200);
  }
  throw new Error('edge debug endpoint not ready');
}

class Cdp {
  constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map(); }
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
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && cdp.pending.has(msg.id)) {
    const p = cdp.pending.get(msg.id);
    cdp.pending.delete(msg.id);
    if (msg.error) p.reject(new Error(msg.error.message));
    else p.resolve(msg.result);
  }
};
await cdp.send('Runtime.enable');
const account = await registerTestUser(BASE);
await installBrowserSession(cdp, BASE, account);
await cdp.send('Page.enable');
await cdp.send('Page.navigate', { url: PAGE });
await sleep(900);

const expression = `(async () => {
  const lines = [];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeout, label) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      try { const v = fn(); if (v) return v; } catch (e) {}
      await sleep(150);
    }
    throw new Error('timeout: ' + (label || 'condition'));
  }
  function pass(name, extra) { lines.push('PASS ' + name + (extra ? ' :: ' + extra : '')); }
  try {
    await waitFor(() => window.DrawDeckEngine && DrawDeckEngine.serverDrawReady, 20000, 'server draw ready');
    pass('server draw ready', DrawDeckEngine.serverDrawSessionId);

    const firstCard = document.querySelector('.deck-card');
    await waitFor(() => firstCard, 5000, 'deck card');
    firstCard._activateCard();
    await waitFor(() => !DrawDeckEngine.isAnimating && DrawDeckEngine.selectedCard, 15000, 'single draw');
    const pick = DrawDeckEngine.serverDrawSession.picks[0];
    const local = DrawDeckEngine.selectedCardsData[0];
    if (!pick || !local) throw new Error('single pick missing');
    if (pick.cardId !== local.card.id) throw new Error('single card mismatch ' + pick.cardId + ' vs ' + local.card.id);
    if (pick.orientation !== local.orientation) throw new Error('single orientation mismatch');
    pass('single server card matches UI', local.card.name + ' ' + local.orientation);
    await waitFor(() => document.querySelector('#resultArea .result-card-kicker'), 8000, 'single result');

    document.getElementById('drawQuestion').value = '这次抽牌能说明什么？';
    document.getElementById('aiAnalyzeBtn').click();
    await waitFor(() => AIAnalyzer._serverReadingId, 30000, 'single ai reading');
    if (String(DrawDeckEngine.serverReadingId) !== String(AIAnalyzer._serverReadingId)) {
      throw new Error('reading reuse mismatch ' + DrawDeckEngine.serverReadingId + ' vs ' + AIAnalyzer._serverReadingId);
    }
    pass('single reading reused for AI', AIAnalyzer._serverReadingId);
    const detail = await TarotApi.getReadingDetail(AIAnalyzer._serverReadingId);
    if (!detail.reading.cards || detail.reading.cards[0].cardId !== pick.cardId) {
      throw new Error('server reading card mismatch');
    }
    pass('server reading card matches pick', detail.reading.cards[0].name);

    document.getElementById('modeMulti').click();
    await waitFor(() => DrawDeckEngine.mode === 'multi' && DrawDeckEngine.serverDrawReady, 20000, 'multi session');
    document.querySelector('.multi-draw-opt[data-count="3"]').click();
    await waitFor(() => DrawDeckEngine.serverDrawSession && DrawDeckEngine.serverDrawSession.requiredPicks === 3, 20000, 'multi required 3');
    pass('multi session required 3', DrawDeckEngine.serverDrawSessionId);

    for (let i = 0; i < 3; i++) {
      await waitFor(() => !DrawDeckEngine.isAnimating, 5000, 'multi idle ' + i);
      const card = document.querySelector('.deck-card');
      if (!card) throw new Error('multi deck card missing at ' + i);
      card._activateCard();
      await waitFor(() => !DrawDeckEngine.isAnimating, 20000, 'multi draw ' + i);
    }
    if (DrawDeckEngine.multiDrawn.length !== 3) throw new Error('multi drawn count ' + DrawDeckEngine.multiDrawn.length);
    const multiPicks = DrawDeckEngine.serverDrawSession.picks;
    if (multiPicks.length !== 3) throw new Error('multi server picks ' + multiPicks.length);
    const ids = multiPicks.map((p) => p.cardId);
    if (new Set(ids).size !== 3) throw new Error('multi duplicate cards');
    pass('multi server picks unique', ids.join(','));

    await waitFor(() => !document.getElementById('multiRevealArea').classList.contains('hidden'), 8000, 'reveal area');
    document.getElementById('revealAllBtn').click();
    await waitFor(() => document.querySelector('#resultArea .multi-result-interp'), 15000, 'multi result');
    document.getElementById('drawQuestion').value = '这三张牌合起来说明什么？';
    document.getElementById('aiAnalyzeBtn').click();
    await waitFor(() => DrawDeckEngine.serverReadingId && AIAnalyzer._serverReadingId, 30000, 'multi ai reading');
    if (String(DrawDeckEngine.serverReadingId) !== String(AIAnalyzer._serverReadingId)) {
      throw new Error('multi reading reuse mismatch');
    }
    pass('multi reading reused for AI', AIAnalyzer._serverReadingId);
  } catch (error) {
    lines.push('FAIL ' + (error && error.message ? error.message : error));
  }
  return lines.join('\\n');
})()`;

let text = '';
try {
  const out = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true
  });
  if (out.exceptionDetails) {
    text = 'FAIL exception :: ' + (out.exceptionDetails.text || JSON.stringify(out.exceptionDetails));
  } else {
    text = out.result && out.result.value ? out.result.value : '';
  }
} finally {
  console.log(text);
  cdp.close();
  edge.kill();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
}
if (!/PASS/.test(text) || /FAIL/.test(text)) process.exitCode = 1;

