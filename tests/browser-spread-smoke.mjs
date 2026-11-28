import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { registerTestUser, installBrowserSession } from './browser-session.mjs';
import { assertIsolatedTestBase } from './test-target.mjs';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const BASE = process.argv[2] || 'http://127.0.0.1:3100';
assertIsolatedTestBase(BASE);
const PAGE = BASE + '/pages/spread.html';
const PORT = 9335;
const profile = mkdtempSync(join(tmpdir(), 'tarot-spread-edge-'));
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
    const spread = 'relationship';
    await waitFor(() => window.TarotSpreads && window.TarotSpreads.SpreadEngine && window.DrawDeckEngine, 20000, 'engines');
    const SE = window.TarotSpreads.SpreadEngine;
    const option = await waitFor(() => document.querySelector('[data-spread-id="' + spread + '"]'), 10000, 'spread option');
    option.click();
    await waitFor(() => SE.currentSpread && SE.currentSpread.id === spread, 5000, 'spread selected');
    document.getElementById('spreadQuestion').value = '我和前任还有复合的可能吗？';
    document.getElementById('spreadDrawBtn').click();
    await waitFor(() => DrawDeckEngine._spreadMode && DrawDeckEngine.serverDrawReady && DrawDeckEngine.serverDrawSession, 20000, 'spread session');
    const required = DrawDeckEngine.serverDrawSession.requiredPicks;
    if (required !== 5) throw new Error('required picks ' + required);
    pass('spread session required 5', DrawDeckEngine.serverDrawSessionId);

    for (let i = 0; i < 5; i++) {
      await waitFor(() => !DrawDeckEngine.isAnimating, 5000, 'spread idle ' + i);
      const card = document.querySelector('#spreadDeck .deck-card');
      if (!card) throw new Error('spread deck card missing at ' + i);
      card._activateCard();
      await waitFor(() => !DrawDeckEngine.isAnimating, 20000, 'spread draw ' + i);
    }
    if (DrawDeckEngine.multiDrawn.length !== 5) throw new Error('spread drawn ' + DrawDeckEngine.multiDrawn.length);
    const picks = DrawDeckEngine.serverDrawSession.picks;
    if (picks.length !== 5) throw new Error('spread server picks ' + picks.length);
    if (new Set(picks.map((p) => p.cardId)).size !== 5) throw new Error('spread duplicate cards');
    pass('spread server picks unique', picks.map((p) => p.position).join(' / '));

    await waitFor(() => !document.getElementById('spreadRevealArea').classList.contains('hidden'), 8000, 'spread reveal');
    document.getElementById('spreadRevealBtn').click();
    await waitFor(() => SE.currentResult && SE.currentResult.cards && SE.currentResult.cards.length === 5, 20000, 'spread result');
    pass('spread result built');
    await waitFor(() => document.getElementById('spreadAiBtn'), 5000, 'spread ai btn');
    document.getElementById('spreadAiBtn').click();
    await waitFor(() => AIAnalyzer._serverReadingId, 30000, 'spread ai reading');
    if (String(DrawDeckEngine.serverReadingId) !== String(AIAnalyzer._serverReadingId)) {
      throw new Error('spread reading reuse mismatch ' + DrawDeckEngine.serverReadingId + ' vs ' + AIAnalyzer._serverReadingId);
    }
    pass('spread reading reused for AI', AIAnalyzer._serverReadingId);
    const detail = await TarotApi.getReadingDetail(AIAnalyzer._serverReadingId);
    if (detail.reading.spreadId !== spread) throw new Error('spread id mismatch ' + detail.reading.spreadId);
    if (!detail.reading.cards || detail.reading.cards.length !== 5) throw new Error('spread reading cards ' + (detail.reading.cards || []).length);
    const positions = detail.reading.cards.map((c) => c.position);
    if (positions.some((p) => !p)) throw new Error('spread reading positions missing: ' + positions.join(','));
    pass('spread reading positions', positions.join(' / '));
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



