import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getSpread, requireCard } from '../src/domain/data.js';
import type { Card, Orientation } from '../src/domain/types.js';
import {
  composeFollowupPrompt,
  composeReadingPrompt,
  followupContextFrom,
} from '../src/ai/prompt.js';

interface CardSpec {
  id: number;
  orientation: Orientation;
}

interface CaseSpec {
  id: string;
  title: string;
  spreadId: string;
  question: string;
  cards: CardSpec[];
}

const CASES: CaseSpec[] = [
  {
    id: '01-love-relationship',
    title: '感情关系牌阵',
    spreadId: 'relationship',
    question: '我和他断联一个月了，还有复合的可能吗？他会不会主动联系我？',
    cards: [
      { id: 6, orientation: '正位' },
      { id: 7, orientation: '逆位' },
      { id: 37, orientation: '正位' },
      { id: 57, orientation: '正位' },
      { id: 73, orientation: '逆位' },
    ],
  },
  {
    id: '02-reconciliation',
    title: '复合可能性牌阵',
    spreadId: 'relationship',
    question: '我们分手三个月，他说做朋友，我想知道他心里还有没有我，还有没有可能重新开始？',
    cards: [
      { id: 13, orientation: '正位' },
      { id: 41, orientation: '逆位' },
      { id: 40, orientation: '正位' },
      { id: 52, orientation: '正位' },
      { id: 19, orientation: '正位' },
    ],
  },
  {
    id: '03-career',
    title: '事业发展牌阵',
    spreadId: 'three_card',
    question: '我该不该在三个月内辞职转行做产品经理？现在的工作稳定但没有成长。',
    cards: [
      { id: 22, orientation: '正位' },
      { id: 71, orientation: '逆位' },
      { id: 4, orientation: '正位' },
    ],
  },
  {
    id: '04-single',
    title: '单牌解读',
    spreadId: 'single',
    question: '他心里还有我吗？',
    cards: [{ id: 41, orientation: '逆位' }],
  },
  {
    id: '05-multi',
    title: '多牌组合解读',
    spreadId: 'free-multi',
    question: '我该怎么走出这段关系？',
    cards: [
      { id: 13, orientation: '正位' },
      { id: 17, orientation: '正位' },
      { id: 39, orientation: '正位' },
    ],
  },
  {
    id: '06-followup-direct',
    title: '用户追问：不懂吗',
    spreadId: 'relationship',
    question: '不懂吗？',
    cards: [
      { id: 6, orientation: '正位' },
      { id: 7, orientation: '逆位' },
      { id: 37, orientation: '正位' },
      { id: 57, orientation: '正位' },
      { id: 73, orientation: '逆位' },
    ],
  },
  {
    id: '07-followup-challenge',
    title: '用户质疑判断',
    spreadId: 'relationship',
    question: '你凭什么说他不会主动？你是不是在套模板？',
    cards: [
      { id: 6, orientation: '正位' },
      { id: 7, orientation: '逆位' },
      { id: 37, orientation: '正位' },
      { id: 57, orientation: '正位' },
      { id: 73, orientation: '逆位' },
    ],
  },
  {
    id: '08-mixed-celtic',
    title: '正逆位混合牌阵',
    spreadId: 'celtic_cross',
    question: '今年能升职吗？团队里有个资历比我浅的同事也被考虑了。',
    cards: [
      { id: 4, orientation: '正位' },
      { id: 57, orientation: '逆位' },
      { id: 68, orientation: '正位' },
      { id: 27, orientation: '逆位' },
      { id: 38, orientation: '正位' },
      { id: 71, orientation: '正位' },
      { id: 62, orientation: '正位' },
      { id: 31, orientation: '逆位' },
      { id: 19, orientation: '正位' },
      { id: 20, orientation: '逆位' },
    ],
  },
];

const SPREAD_NAMES: Record<string, string> = {
  single: '单牌占卜',
  'free-multi': '自由多抽',
};

function buildReading(spec: CaseSpec) {
  const spread = getSpread(spec.spreadId);
  const cards = spec.cards.map((item, index) => {
    const card = requireCard(item.id) as Card;
    const position = spread?.positions[index];
    return {
      card,
      orientation: item.orientation,
      position: position?.name ?? (spec.spreadId === 'single' ? '当下' : `第 ${index + 1} 张`),
      positionDesc: position?.description ?? '',
      layer: position?.layer ?? '',
    };
  });
  return {
    spreadId: spec.spreadId,
    spreadName: spread?.name ?? SPREAD_NAMES[spec.spreadId] ?? spec.spreadId,
    layoutType: spread?.layoutType ?? '',
    question: spec.question,
    cards,
  };
}

function countOccurrences(text: string, phrases: string[]): number {
  let count = 0;
  for (const phrase of phrases) {
    let index = text.indexOf(phrase);
    while (index !== -1) {
      count += 1;
      index = text.indexOf(phrase, index + phrase.length);
    }
  }
  return count;
}

function metrics(prompt: { system: string; user: string; depth: string; promptVersion: string; estimatedTokens: number }, spec: CaseSpec) {
  const text = `${prompt.system}\n${prompt.user}`;
  const generic = [
    '当前状态',
    '调整空间',
    '压力',
    '资源',
    '可能会也可能不会',
    '未来充满无限可能',
    '需要关注',
    '根据现实情况',
    '这说明事情正在发生变化',
    '同时也要注意',
  ];
  const uniqueTokens = new Set<string>();
  for (const item of spec.cards) {
    const card = requireCard(item.id) as Card;
    for (const value of [
      card.meaning,
      card.reverse,
      card.advice,
      card.inner,
      card.strength,
      card.block,
      card.love,
      card.career,
      ...(card.keywords ?? []),
      ...(card.symbols ?? []),
    ]) {
      if (value && value.length >= 2) uniqueTokens.add(value);
    }
  }
  let covered = 0;
  for (const token of uniqueTokens) if (text.includes(token)) covered += 1;
  const questionTerms = spec.question
    .split(/[，。！？；、\s]+/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 2);
  const questionCovered = questionTerms.filter((part) => text.includes(part)).length;
  return {
    chars: text.length,
    estimatedTokens: prompt.estimatedTokens,
    depth: prompt.depth,
    promptVersion: prompt.promptVersion,
    cardKnowledgeCoverage: `${covered}/${uniqueTokens.size}`,
    questionTermCoverage: `${questionCovered}/${questionTerms.length}`,
    genericPhraseCount: countOccurrences(text, generic),
    hasPerCardTask: /本牌任务|独有机制|只适用于这张牌/.test(text),
    hasPairReasoning: /推理任务|如何改变核心判断|谁先发生|冲突.*还是.*因果/.test(text),
    followupDirectFirst: /第一段.*直接回答|先直接回答|首先直接回答/.test(text),
  };
}

const root = join(process.cwd(), 'docs', 'quality', process.argv[2] ?? 'before');
mkdirSync(root, { recursive: true });
const summary: Array<Record<string, unknown>> = [];

for (const spec of CASES) {
  const reading = buildReading(spec);
  let prompt;
  if (spec.id.startsWith('06-') || spec.id.startsWith('07-')) {
    const context = followupContextFrom(
      reading,
      '牌面更倾向于仍有连接，但对方目前被现实或自尊卡住，主动联系的可能性中等偏低；复合需要先恢复一次低压力、可验证的互动。',
      [
        { role: 'user', content: '我和他断联一个月了，还有复合的可能吗？他会不会主动联系我？' },
        {
          role: 'assistant',
          content:
            '核心判断：有连接，但他现在更可能停在观望而不是主动推进。恋人在“关系”位说明你仍然看重这段连接；战车逆位在“对方”位，说明他不是没有意愿，而是行动被自尊、现实安排或对冲突的回避卡住。圣杯二正位说明双方并非完全没有互信基础；宝剑八正位则指出真正的阻碍是“谁先动谁就输”的想象。星币十逆位提醒，现实层面的稳定感还没有恢复。',
        },
        { role: 'user', content: '不懂吗？' },
      ],
    );
    prompt = composeFollowupPrompt(context, spec.question);
  } else {
    prompt = composeReadingPrompt(reading);
  }
  const item = { id: spec.id, title: spec.title, question: spec.question, ...metrics(prompt, spec) };
  summary.push(item);
  const file = [
    `# ${spec.title}`,
    '',
    `- case: ${spec.id}`,
    `- spread: ${reading.spreadName} (${spec.spreadId})`,
    `- question: ${spec.question}`,
    `- promptVersion: ${prompt.promptVersion}`,
    `- depth: ${prompt.depth}`,
    `- estimatedTokens: ${prompt.estimatedTokens}`,
    '',
    '## System',
    '',
    '```text',
    prompt.system,
    '```',
    '',
    '## User',
    '',
    '```text',
    prompt.user,
    '```',
    '',
  ].join('\n');
  writeFileSync(join(root, `${spec.id}.md`), file, 'utf8');
}

writeFileSync(join(root, 'summary.json'), JSON.stringify(summary, null, 2), 'utf8');
console.log(JSON.stringify(summary, null, 2));
