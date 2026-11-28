import assert from 'node:assert/strict';
import test from 'node:test';
import { getDeck, getSpreads, getCard } from '../src/domain/data.js';
import { analyzeQuestion, analyzeSpread } from '../src/ai/analysis.js';
import { composeFollowupPrompt, composeReadingPrompt, followupContextFrom } from '../src/ai/prompt.js';
import { extractVerdict } from '../src/ai/service.js';
import { Database } from '../src/db/database.js';

test('authoritative deck has 78 unique cards and 6 spreads', () => {
  const deck = getDeck();
  assert.equal(deck.length, 78);
  assert.equal(new Set(deck.map((card) => card.id)).size, 78);
  assert.equal(deck.filter((card) => card.type === 'major').length, 22);
  assert.equal(deck.filter((card) => card.type === 'minor').length, 56);
  const spreads = getSpreads();
  assert.equal(spreads.length, 6);
  for (const spread of spreads) {
    assert.equal(spread.positions.length, spread.cardCount, spread.id);
  }
  assert.ok(deck.every((card) => card.focus && card.focus.length >= 12));
  assert.equal(new Set(deck.map((card) => card.focus)).size, 78);
});

test('question analysis routes domains and complexity', () => {
  const simple = analyzeQuestion('她还会想起我吗？', { cardCount: 1, reversalCount: 0 });
  assert.equal(simple.domain, 'love');
  assert.equal(simple.complexity, 'simple');

  const career = analyzeQuestion('未来三个月我的事业发展如何？', { cardCount: 3, reversalCount: 1 });
  assert.equal(career.domain, 'career');
  assert.equal(career.timeHorizon, '三个月');

  const complex = analyzeQuestion('我和前任还有机会复合吗？她是否已经倾向于新人？', {
    cardCount: 7,
    reversalCount: 3,
  });
  assert.equal(complex.domain, 'love');
  assert.ok(complex.subQuestions.length >= 1);
  assert.equal(complex.complexity, 'complex');
  assert.ok(complex.focusTerms.some((term) => term.includes('复合')));
  assert.ok(complex.focusTerms.some((term) => term.includes('新人')));
  assert.ok(complex.focusTerms.length <= 6);
});

test('spread analysis counts structure and finds pairs', () => {
  const ids = [0, 1, 2];
  const reading = {
    spreadId: 'three_card',
    spreadName: '三张牌',
    layoutType: 'linear',
    question: '我们的关系会怎么发展？',
    cards: ids.map((id, index) => ({
      card: getCard(id)!,
      orientation: index === 1 ? ('逆位' as const) : ('正位' as const),
      position: ['过去', '现在', '未来'][index],
      positionDesc: '',
      layer: '',
    })),
  };
  const analysis = analyzeSpread(reading);
  assert.equal(analysis.total, 3);
  assert.equal(analysis.reversed, 1);
  assert.equal(analysis.upright, 2);
  assert.ok(analysis.entries.every((entry) => entry.card));
});

test('reading prompt locks the exact drawn cards and keeps output depth', () => {
  const reading = {
    spreadId: 'three_card',
    spreadName: '三张牌',
    layoutType: 'linear',
    question: '我和前任还有复合的可能吗？',
    cards: [0, 1, 2].map((id, index) => ({
      card: getCard(id)!,
      orientation: '正位' as const,
      position: ['过去', '现在', '未来'][index],
      positionDesc: '',
      layer: '',
    })),
  };
  const analysis = analyzeQuestion(reading.question, { cardCount: 3, reversalCount: 0 });
  const composed = composeReadingPrompt(reading);
  assert.equal(composed.depth, 'simple');
  assert.match(composed.user, /本次只能使用以下 3 张牌：/);
  assert.match(composed.user, new RegExp(getCard(0)!.name));
  assert.match(composed.system, /不得/);
  assert.equal(composed.promptVersion, '2.1-server');
  assert.match(composed.user, /解读焦点：/);
  assert.match(composed.user, /核心牌义：/);
  assert.match(composed.user, /逐牌要求：每张牌都要写出它独有的作用机制/);
  assert.ok(analysis.domain === 'love');
});

test('followup prompt keeps the same cards and prior verdict', () => {
  const reading = {
    spreadId: 'three_card',
    spreadName: '三张牌',
    layoutType: 'linear',
    question: '我和前任还有复合的可能吗？',
    cards: [0, 1, 2].map((id, index) => ({
      card: getCard(id)!,
      orientation: '正位' as const,
      position: ['过去', '现在', '未来'][index],
      positionDesc: '',
      layer: '',
    })),
  };
  const context = followupContextFrom(reading, '核心判断：有复合窗口，但需要先解决沟通问题。', [
    { role: 'user', content: '她是不是喜欢别人了？' },
    { role: 'assistant', content: '牌面没有给出新人的确定信息。' },
  ]);
  const composed = composeFollowupPrompt(context, '如果她有新人，我还应该坚持吗？');
  assert.equal(composed.depth, 'followup');
  assert.match(composed.user, /本次只能使用以下 3 张牌：/);
  assert.match(composed.user, /有复合窗口/);
  assert.equal(composed.promptVersion, '2.1-server-followup');
  assert.match(composed.user, /解读焦点：/);
  assert.match(composed.user, /第一段直接回答本轮问题/);
  assert.match(composed.user, /不要心理分析用户/);
});

test('verdict extraction prefers explicit judgement', () => {
  assert.equal(extractVerdict('核心判断：关系有修复空间。\n\n依据……'), '关系有修复空间。');
  assert.equal(extractVerdict('第一段是足够长的普通结论文本。\n第二段'), '第一段是足够长的普通结论文本。');
});

test('migration creates core tables in an empty database', () => {
  const db = new Database(':memory:');
  try {
    const tables = db
      .all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .map((row) => row.name);
    for (const table of [
      'users',
      'auth_sessions',
      'readings',
      'reading_cards',
      'ai_sessions',
      'ai_messages',
      'ai_usage',
      'draw_sessions',
      'daily_draws',
      'idempotency_keys',
    ]) {
      assert.ok(tables.includes(table), table);
    }
  } finally {
    db.close();
  }
});
