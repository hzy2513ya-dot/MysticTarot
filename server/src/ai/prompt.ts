import type { AiDepth, Card } from '../domain/types.js';
import {
  analyzeQuestion,
  analyzeSpread,
  estimateTokens,
  isMajor,
  type AnalysisEntry,
  type QuestionAnalysis,
  type ReadingForAnalysis,
  type SpreadAnalysis,
} from './analysis.js';

const DOMAIN_LABEL: Record<string, string> = {
  love: '感情与亲密关系',
  career: '事业、工作与学业',
  decision: '选择与决策',
  growth: '个人成长与内在状态',
  general: '综合议题',
};

const INTENT_LABEL: Record<string, string> = {
  predict: '预测走向与可能性',
  understand: '理解原因与机制',
  decide: '在选项之间做决定',
  assess: '评估当前状态',
};

const DEPTH_LABEL: Record<AiDepth, string> = {
  simple: '简短直接',
  standard: '标准深度',
  complex: '深度分析',
};

const SUIT_THEME: Record<string, { name: string; element: string; theme: string }> = {
  wands: { name: '权杖', element: '火', theme: '行动、热情与意志' },
  cups: { name: '圣杯', element: '水', theme: '情感、关系与直觉' },
  swords: { name: '宝剑', element: '风', theme: '思维、沟通与冲突' },
  pentacles: { name: '星币', element: '土', theme: '资源、身体与现实' },
};

const NUMBER_THEME: Record<number, string> = {
  1: '起点与种子',
  2: '平衡与选择',
  3: '生长与协作',
  4: '结构与稳定',
  5: '冲突与变动',
  6: '调和与责任',
  7: '评估与坚持',
  8: '力量与推进',
  9: '接近完成与内省',
  10: '完成与转折',
  11: '消息、学习与新的视角',
  12: '行动、推进与冲刺',
  13: '内在掌控与滋养',
  14: '外在掌控与决断',
};

export const SYSTEM_PROMPT = [
  '你是一位资深塔罗解读师，同时具备严谨的分析能力。你不是在背诵牌义，而是在用牌面回答一个具体的人提出的具体问题。',
  '',
  '【底线规则】',
  '1. 只能解读本次给出的牌，不得新增、替换、重抽或改变任何一张牌的正逆位。牌面是既定事实。',
  '2. 塔罗是象征系统，不是事实数据库。不得把牌面包装成已知现实，不得断言第三方一定怎么想、一定会发生什么、具体时间或金额。',
  '3. 必须区分三种内容：牌面显示的倾向、你的推断、现实中无法确定的部分。三者不能混为一谈。',
  '4. 不得为了安慰用户而改变牌面倾向；也不得为了显得深刻而故意使用晦涩术语。',
  '5. 不得把上一轮 AI 的猜测当成已经证实的事实；用户追问时，允许重新审视并修正之前的解读。',
  '',
  '【每张牌必须独立成立】',
  '每张牌都要回答三个问题：这张牌的核心机制是什么；它落在当前牌位时具体表现成什么；它如何改变对用户问题的回答。',
  '同一牌阵里的牌不能共用同一套解释句。战车、权杖王牌、太阳都可能显得积极，但它们的机制不同：一个靠纪律收束冲突，一个靠初始冲动，一个靠成果被看见。必须写出这种差别。',
  '不要先写一句通用判断，再往里面填牌名。先看牌本身，再决定这句话是否适用于它。',
  '',
  '【整体推演】',
  '逐牌之后必须做整体推演：哪张牌在推动，哪张牌在拖住，哪张牌是条件，哪张牌是结果；冲突在争什么；如果某个条件改变，判断会怎样变化。',
  '不要把牌义按顺序拼接成“第一张……第二张……第三张……”。牌与牌之间要有因果、先后、阻力和转折。',
  '',
  '【贴合问题】',
  '用户问感情，就回答关系里的吸引、信任、边界、行动和现实条件；用户问事业，就回答岗位、能力、资源、决策和风险。',
  '把问题里的具体对象、时间、事件和限制当作锚点。不要用“压力、资源、调整空间、当前状态”这类可以套在任何问题上的词替代具体回答。',
  '',
  '【追问】',
  '追问时第一段先直接回答本轮问题，再解释依据。用户在质疑或说听不懂时，先复述上一轮的核心判断和最强证据，再说明是否修正；不要分析用户为什么会这样问，也不要把质疑心理化。',
  '只重新解释与本轮问题直接相关的牌，不要无缘无故重讲整个牌阵，更不要在没有新牌的情况下改变牌面。',
  '',
  '【表达要求】',
  '用自然、克制、有洞察力的中文，像一位诚实的咨询师在说话。',
  '禁止使用这些空泛表达作为结论：“可能会也可能不会”“未来充满无限可能”“具体还要看缘分”“顺其自然就好”“一切都会好起来的”。',
  '禁止每段用同一个开头，禁止复述用户原话，禁止把每张牌写成词典条目。',
  '明确判断不等于虚构确定性。用“更倾向于”“主要阻力在”“如果……那么……”“牌面无法确定……”这样的表达承担判断责任。',
].join('\n');

export const OUTPUT_CONTRACT: Record<'simple' | 'standard' | 'complex' | 'followup', string> = {
  simple: [
    '输出要求（简短直接，总长度约 180-350 字）：',
    '1. 先用 1-3 句直接回答核心问题，必须给出一个主要倾向，不要模棱两可。',
    '2. 再给 2-4 条牌面依据，每条都要引用具体牌名与牌位。',
    '3. 最后给 1 条今天或本周能开始的建议。',
    '不要逐张展开，不要使用固定小标题模板，不要写“综合来看”“命运正在转动”这类套话。',
  ].join('\n'),
  standard: [
    '输出要求（标准深度，总长度约 600-1000 字）：',
    '内容必须覆盖：一个明确的核心判断及其最强依据；逐张牌结合牌位与问题的具体表现；2-4 组真正影响判断的牌间关系；2-3 条有条件的行动建议；以及哪些部分牌面无法确定。',
    '开头就直接给判断，不要先铺垫背景。逐牌部分不要平均分配篇幅，核心牌、阻碍牌和结果牌多写。',
    '标题可以自拟，但不要使用固定编号、固定小标题或每篇相同的段落顺序；不要为了凑结构重复同一层意思。',
  ].join('\n'),
  complex: [
    '输出要求（深度分析，总长度约 1000-1600 字）：',
    '内容必须覆盖：核心诊断（主倾向、最强证据、最大阻碍）；牌阵结构中有解释力的事实；逐张牌在本问题与本牌位下的独有表现；至少 2 组牌间支持/冲突/递进关系及其对判断的影响；趋势变化的条件；3-4 条按优先级排列的行动建议；明确的解读边界。',
    '开头直接给核心诊断，不要先介绍牌阵或复述问题。逐牌部分要写出每张牌不同的作用机制，不要用同一句式换牌名。',
    '不要使用固定的七段式编号或固定的“核心判断/牌位分析/综合建议”标题；标题可以自拟，也可以不用标题，但推理必须连续，后一段要建立在前一段上。',
    '允许展开，但每一段都要提供新信息；不要为了字数重复判断，也不要把统计数字当成洞察。',
  ].join('\n'),
  followup: [
    '输出要求（追问，总长度约 200-600 字）：',
    '第一段必须直接回答本轮问题，1-3 句，给出明确倾向；不要先分析用户为什么这样问，也不要说“这是个好问题”。',
    '第二段再给牌面依据：只引用与本轮问题最相关的 1-3 张牌，说明牌名、牌位、正逆位和具体机制；不要重新逐张解读全部牌。',
    '第三段说明这对原判断的影响：维持、修正还是补充，并说明为什么。',
    '如果用户在质疑或说听不懂：先复述上一轮的核心判断和最强证据，再解释依据；不要心理分析用户，也不要用“你可能感到……”开头。',
    '如果本轮问题无法由现有牌面回答，直接说无法确定什么，并指出还需要什么信息；不要把上一轮推测当成事实。',
  ].join('\n'),
};

function domainLabel(domain: string): string {
  return DOMAIN_LABEL[domain] ?? DOMAIN_LABEL.general!;
}

function joinList(list: unknown[]): string {
  return list.filter(Boolean).join('、');
}

function cardTypeText(card: Card): string {
  if (isMajor(card)) return '大阿卡纳';
  const suit = card.suit ? SUIT_THEME[card.suit] : undefined;
  const theme = NUMBER_THEME[card.number];
  return [suit ? `${suit.name}／${suit.element}` : '小阿卡纳', theme].filter(Boolean).join('／');
}

function cardKnowledgeLine(entry: AnalysisEntry, total: number): string {
  const card = entry.card;
  const parts: string[] = [
    `解读焦点：${card.focus}`,
    `关键词：${joinList(card.keywords ?? [])}`,
    `核心牌义：${card.meaning}`,
    `逆位：${card.reverse}`,
    `建议：${card.advice}`,
    `情感：${card.love}；事业：${card.career}；人际：${card.social}；内在：${card.inner}`,
    `优势：${card.strength}；阻碍：${card.block}`,
  ];
  const isKey =
    entry.index === 0 ||
    entry.index === total - 1 ||
    entry.layer === 'outcome' ||
    entry.layer === 'obstacle' ||
    entry.layer === 'core';
  if (isKey || isMajor(card)) {
    parts.push(`象征：${joinList((card.symbols ?? []).slice(0, 3))}`);
  }
  return parts.join('｜');
}

export function buildCardLockLine(spreadAnalysis: SpreadAnalysis | null, reading: ReadingForAnalysis): string {
  const entries = spreadAnalysis?.entries ?? [];
  if (!entries.length) return '本次没有可用牌面。';
  return `本次只能使用以下 ${entries.length} 张牌：${entries
    .map((entry) => `${entry.card.name}（${entry.orientation}）`)
    .join('、')}。`;
}

function buildQuestionBlock(question: QuestionAnalysis): string {
  if (question.isBlank) {
    return '用户没有提供具体问题。请根据牌阵本身给出当下最值得关注的倾向，并在开头说明“没有具体问题，以下按牌阵整体阅读”。';
  }
  const lines = [
    `原问题：${question.raw}`,
    `核心主题：${domainLabel(question.domain)}`,
    `提问意图：${INTENT_LABEL[question.intent] ?? INTENT_LABEL.assess}`,
    `核心问题：${question.coreQuestion}`,
  ];
  if (question.subQuestions.length > 1) {
    lines.push(`次级问题：${joinList(question.subQuestions.slice(1))}`);
  }
  if (question.focusTerms.length) {
    lines.push(`问题锚点：${joinList(question.focusTerms)}`);
    lines.push('回答时必须回扣这些具体对象/条件/时间，不要只谈抽象主题。');
  }
  if (question.timeHorizon) lines.push(`时间范围：${question.timeHorizon}`);
  lines.push(
    `复杂度：${DEPTH_LABEL[question.complexity]}（${question.complexity}）` +
      (question.wantsClearAnswer ? '；用户明确希望得到直接判断' : '') +
      (question.emotionalTone === 'distressed'
        ? '；用户情绪较重，先承接再判断，但不要改变牌面倾向'
        : ''),
  );
  return lines.join('\n');
}

function buildStructureBlock(spreadAnalysis: SpreadAnalysis): string {
  const lines = [summarizeStructure(spreadAnalysis)];
  if (spreadAnalysis.outcome) {
    lines.push(
      `结果位是「${spreadAnalysis.outcome.name} ${spreadAnalysis.outcome.orientation}」` +
        (spreadAnalysis.outcome.isMajor ? '，为大阿卡纳，权重较高。' : '。'),
    );
  }
  return lines.join('\n');
}

function summarizeStructure(analysis: SpreadAnalysis): string {
  const lines = [`牌阵：${analysis.spreadName}（共 ${analysis.total} 张）`];
  if (analysis.majors || analysis.minors) {
    lines.push(
      `大阿卡纳 ${analysis.majors} 张，小阿卡纳 ${analysis.minors} 张；逆位 ${analysis.reversed} 张，正位 ${analysis.upright} 张。`,
    );
  }
  if (analysis.notable.length) lines.push(`${analysis.notable.join('；')}。`);
  return lines.join('\n');
}

function buildCardBlock(question: QuestionAnalysis, spreadAnalysis: SpreadAnalysis): string {
  const anchors = question.focusTerms.length ? question.focusTerms.join('、') : '用户问题中的具体对象、时间与条件';
  const lines: string[] = [
    `逐牌要求：每张牌都要写出它独有的作用机制，以及它在本牌位、面对“${anchors}”时的具体表现。` +
      '必须给出至少一个只适用于这张牌的动作、态度或风险；不要用可以换到别的牌上的句子，也不要平均分配篇幅。',
  ];
  for (const entry of spreadAnalysis.entries) {
    const card = entry.card;
    lines.push(
      `${entry.index + 1}. 牌位「${entry.position}」${entry.positionDesc ? `（${entry.positionDesc}）` : ''}｜` +
        `${card.name} ${entry.orientation}｜${cardTypeText(card)}`,
    );
    lines.push(`   ${cardKnowledgeLine(entry, spreadAnalysis.total)}`);
    const baseMeaning = entry.orientation === '逆位' ? card.reverse : card.meaning;
    if (baseMeaning) lines.push(`   基础牌义：${baseMeaning}`);
  }
  return lines.join('\n');
}

function buildPairBlock(spreadAnalysis: SpreadAnalysis): string {
  if (!spreadAnalysis.pairs.length) {
    return '牌间线索：单牌或牌数不足，重点放在牌位与问题本身。';
  }
  let pairs = spreadAnalysis.pairs.filter(
    (pair) =>
      pair.tension ||
      pair.elementRelation === 'support' ||
      pair.elementRelation === 'reinforce' ||
      pair.flags.length > 1,
  );
  if (!pairs.length) pairs = spreadAnalysis.pairs.slice(0, 4);
  pairs = pairs.slice(0, 8);
  const lines = ['候选牌间线索（按重要性筛选，不要全部使用，也不要为了凑故事强行关联）：'];
  pairs.forEach((pair, index) => {
    lines.push(
      `${index + 1}. ${pair.label}：${pair.cards[0]}（${pair.orientations[0]}）与 ` +
        `${pair.cards[1]}（${pair.orientations[1]}）｜${pair.elementLabel}` +
        (pair.flags.length ? `｜${pair.flags.join('；')}` : '') +
        (pair.tension ? '｜存在张力' : ''),
    );
  });
  lines.push(
    '推理任务：对每组说明它是支持、冲突、递进还是因果；哪张牌先发生、哪张牌在回应；它如何改变核心判断。不要只复述元素关系。',
  );
  return lines.join('\n');
}

export function buildConstraints(): string {
  return [
    '硬性约束：',
    '- 只能使用上面列出的牌与正逆位，不得新增、替换或改动。',
    '- 不得虚构用户没有提供的现实信息；不得断言第三方心理、第三方是否已有新对象。',
    '- 不得用“可能会也可能不会”“未来充满无限可能”“看缘分”作为结论。',
    '- 明确判断要给出牌面依据；不确定的地方要具体说明不确定什么。',
    '- 不要复述用户原话，不要每段用同一句开场，不要平均分配篇幅。',
  ].join('\n');
}

export interface ComposedPrompt {
  system: string;
  user: string;
  depth: AiDepth | 'followup';
  promptVersion: string;
  estimatedTokens: number;
  questionAnalysis: QuestionAnalysis;
  spreadAnalysis: SpreadAnalysis;
}

export function composeReadingPrompt(reading: ReadingForAnalysis): ComposedPrompt {
  const questionAnalysis = analyzeQuestion(reading.question ?? '', {
    cardCount: reading.cards.length,
    reversalCount: reading.cards.filter((entry) => entry.orientation === '逆位').length,
  });
  const spreadAnalysis = analyzeSpread(reading);
  const depth = questionAnalysis.complexity;
  const user = [
    '【问题理解】',
    buildQuestionBlock(questionAnalysis),
    '',
    '【牌阵结构】',
    buildStructureBlock(spreadAnalysis),
    '',
    '【固定牌面】',
    buildCardLockLine(spreadAnalysis, reading),
    '',
    '【牌位与牌面】',
    buildCardBlock(questionAnalysis, spreadAnalysis),
    '',
    '【牌间线索】',
    buildPairBlock(spreadAnalysis),
    '',
    '【输出契约】',
    OUTPUT_CONTRACT[depth],
    '',
    buildConstraints(),
  ].join('\n');

  return {
    system: SYSTEM_PROMPT,
    user,
    depth,
    promptVersion: '2.1-server',
    estimatedTokens: estimateTokens(`${SYSTEM_PROMPT}\n${user}`),
    questionAnalysis,
    spreadAnalysis,
  };
}

export interface FollowupContext {
  originalQuestion: string;
  spreadName: string;
  cards: Array<{
    card: Card;
    orientation: string;
    position: string;
    positionDesc?: string;
  }>;
  lastVerdict: string | null;
  turns: Array<{ role: string; content: string }>;
}

export function composeFollowupPrompt(context: FollowupContext, question: string): ComposedPrompt {
  const questionAnalysis = analyzeQuestion(question, { cardCount: context.cards.length });
  const lines = ['【会话锚点】'];
  lines.push(`原问题：${context.originalQuestion || '未提供'}`);
  lines.push(`牌阵：${context.spreadName || '牌阵'}（共 ${context.cards.length} 张）`);
  if (context.cards.length) {
    lines.push('牌面（固定不变）：');
    context.cards.forEach((entry, index) => {
      const card = entry.card;
      lines.push(
        `${index + 1}. ${entry.position}｜${card.name} ${entry.orientation}｜${cardTypeText(card)}`,
      );
      lines.push(`   解读焦点：${card.focus}`);
      lines.push(`   关键词：${joinList(card.keywords ?? [])}`);
      lines.push(`   核心牌义：${card.meaning}；逆位：${card.reverse}；建议：${card.advice}`);
      lines.push(`   情感：${card.love}；事业：${card.career}；人际：${card.social}；内在：${card.inner}`);
      lines.push(`   优势：${card.strength}；阻碍：${card.block}；象征：${joinList((card.symbols ?? []).slice(0, 3))}`);
    });
    lines.push(
      `本次只能使用以下 ${context.cards.length} 张牌：${context.cards
        .map((entry) => `${entry.card.name}（${entry.orientation}）`)
        .join('、')}。`,
    );
  }
  if (context.lastVerdict) lines.push(`上一轮核心判断（可能不完整，可修正）：${context.lastVerdict}`);
  if (context.turns.length) {
    lines.push('', '【最近对话】');
    context.turns.slice(-6).forEach((turn) => {
      const role = turn.role === 'assistant' ? '解读师' : '用户';
      let text = String(turn.content ?? '').replace(/\s+/g, ' ').trim();
      if (text.length > 350) text = `${text.slice(0, 350)}…`;
      lines.push(`${role}：${text}`);
    });
  }
  lines.push('', '【本轮问题】', question || '（用户没有输入内容，请指出需要更具体的问题。）');
  if (questionAnalysis.focusTerms.length) {
    lines.push(`本轮问题锚点：${joinList(questionAnalysis.focusTerms)}`);
  }
  lines.push('', '【回答顺序（硬性）】');
  lines.push('1. 第一段直接回答本轮问题，不要先分析用户为什么这样问。');
  lines.push('2. 只挑与本轮问题直接相关的 1-3 张牌解释依据，不要重讲全部牌。');
  lines.push('3. 说明原判断是维持、修正还是补充。');
  lines.push('4. 用户在质疑或说听不懂时，先复述上一轮核心判断与最强证据，再解释；不要心理分析用户，也不要用“你可能感到……”开头。');
  lines.push('5. 如果现有牌面无法回答，直接说无法确定什么；不得改变牌面或假装抽了新牌。');
  lines.push('', OUTPUT_CONTRACT.followup);
  lines.push('', '提醒：本轮仍只能使用上面的固定牌面；不要重新抽牌，不要把上一轮推测当成事实。');

  const user = lines.join('\n');
  return {
    system: SYSTEM_PROMPT,
    user,
    depth: 'followup',
    promptVersion: '2.1-server-followup',
    estimatedTokens: estimateTokens(`${SYSTEM_PROMPT}\n${user}`),
    questionAnalysis,
    spreadAnalysis: analyzeSpread({
      spreadId: 'followup',
      spreadName: context.spreadName,
      cards: [],
    }),
  };
}

export function followupContextFrom(
  reading: ReadingForAnalysis,
  lastVerdict: string | null,
  turns: Array<{ role: string; content: string }>,
): FollowupContext {
  return {
    originalQuestion: reading.question ?? '',
    spreadName: reading.spreadName,
    cards: reading.cards.map((entry) => ({
      card: entry.card,
      orientation: entry.orientation,
      position: entry.position,
      positionDesc: entry.positionDesc,
    })),
    lastVerdict,
    turns,
  };
}
