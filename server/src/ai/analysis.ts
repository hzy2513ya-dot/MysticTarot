import type { AiDepth, Card, Orientation } from '../domain/types.js';

export interface AnalysisEntry {
  index: number;
  card: Card;
  orientation: Orientation;
  position: string;
  positionDesc: string;
  layer: string;
  isReversed: boolean;
}

export interface QuestionAnalysis {
  raw: string;
  normalized: string;
  domain: string;
  domains: string[];
  domainScores: Record<string, number>;
  intent: string;
  timeHorizon: string;
  coreQuestion: string;
  subQuestions: string[];
  focusTerms: string[];
  complexity: AiDepth;
  depth: AiDepth;
  emotionalTone: string;
  wantsClearAnswer: boolean;
  isBinary: boolean;
  isBlank: boolean;
  score: number;
}

export interface SpreadPair {
  from: string;
  to: string;
  label: string;
  kind: string;
  cards: [string, string];
  orientations: [Orientation, Orientation];
  elementRelation: string;
  elementLabel: string;
  flags: string[];
  tension: boolean;
}

export interface SpreadAnalysis {
  spreadId: string;
  spreadName: string;
  layoutType: string;
  total: number;
  entries: AnalysisEntry[];
  majors: number;
  minors: number;
  reversed: number;
  upright: number;
  suits: Record<string, number>;
  elements: Record<string, number>;
  numbers: number[];
  courts: number;
  layers: Record<string, number>;
  dominantSuit: string | null;
  dominantElement: string | null;
  missingSuits: string[];
  missingElements: string[];
  sequences: number[][];
  repeats: Array<{ number: number; count: number }>;
  pairs: SpreadPair[];
  tensions: SpreadPair[];
  notable: string[];
  outcome: { name: string; orientation: Orientation; isMajor: boolean } | null;
}

const ELEMENT_RELATIONS: Record<string, { type: string; label: string }> = {
  火火: { type: 'reinforce', label: '同元素强化' },
  火水: { type: 'conflict', label: '火水相激' },
  火风: { type: 'support', label: '风助火势' },
  火土: { type: 'support', label: '火生土' },
  水火: { type: 'conflict', label: '水火相激' },
  水水: { type: 'reinforce', label: '同元素强化' },
  水风: { type: 'neutral', label: '情感与思维交织' },
  水土: { type: 'support', label: '水润土' },
  风火: { type: 'support', label: '风助火势' },
  风水: { type: 'neutral', label: '理性与感性交织' },
  风风: { type: 'reinforce', label: '同元素强化' },
  风土: { type: 'conflict', label: '风土相斥' },
  土火: { type: 'support', label: '火生土' },
  土水: { type: 'support', label: '土纳水' },
  土风: { type: 'conflict', label: '土风相斥' },
  土土: { type: 'reinforce', label: '同元素强化' },
};

const SPREAD_PAIRS: Record<string, Array<[number, number, string]>> = {
  three_card: [
    [0, 1, '过去→现在'],
    [1, 2, '现在→未来'],
    [0, 2, '过去→未来'],
  ],
  relationship: [
    [0, 1, '你×对方'],
    [2, 3, '关系×阻碍'],
    [3, 4, '阻碍→结果'],
    [2, 4, '关系→结果'],
    [0, 2, '你×关系'],
    [1, 2, '对方×关系'],
  ],
  celtic_cross: [
    [0, 1, '现状×阻碍'],
    [0, 2, '现状×根源'],
    [0, 3, '现状×过去'],
    [1, 5, '阻碍×未来'],
    [4, 9, '目标×结果'],
    [6, 7, '自我×环境'],
    [8, 9, '希望×结果'],
    [4, 5, '目标×未来'],
    [5, 9, '未来×结果'],
  ],
  hexagram: [
    [0, 1, '过去→现在'],
    [1, 2, '现在→未来'],
    [3, 4, '原因×环境'],
    [5, 6, '对策→结果'],
    [0, 2, '过去→未来'],
    [3, 5, '原因→对策'],
  ],
  two_choices: [
    [1, 2, '路径A→结果A'],
    [3, 4, '路径B→结果B'],
    [2, 4, '结果A×结果B'],
    [0, 1, '现状→路径A'],
    [0, 3, '现状→路径B'],
  ],
  zodiac: [
    [0, 6, '自我↔合作'],
    [1, 7, '财富↔蜕变'],
    [2, 8, '沟通↔探索'],
    [3, 9, '家庭↔事业'],
    [4, 10, '创造↔社交'],
    [5, 11, '健康↔潜意识'],
  ],
};

const DOMAIN_WORDS: Record<string, string[]> = {
  love: [
    '前任', '复合', '恋爱', '爱情', '感情', '婚姻', '结婚', '离婚', '暧昧', '分手',
    '出轨', '新欢', '表白', '暗恋', '喜欢', '心动', '伴侣', '对象', '对方',
    '男友', '女友', '老公', '老婆', '关系', '亲密', '约会', '异地',
    '想起', '想我', '在乎', '联系', '回来', '找我', '还爱', '爱我', '心里', '惦记',
  ],
  career: [
    '工作', '事业', '职业', '跳槽', '公司', '老板', '同事', '升职', '创业',
    '项目', '面试', 'offer', '薪资', '收入', '客户', '合作', '团队', '业务',
    '学业', '考试', '考研', '论文', '毕业',
  ],
  decision: [
    '该不该', '要不要', '选哪', '选择', '还是', '或者', '继续', '放弃',
    '留下', '离开', '值得', '纠结', '决定',
  ],
  growth: [
    '自己', '人生', '方向', '目标', '改变', '成长', '意义', '状态',
    '内心', '为什么', '怎么走', '下一步',
  ],
};

const TIME_PATTERNS = [
  /未来\s*([一二三四五六七八九十\d]+)\s*(天|周|个?月|年)/,
  /(今年|明年|本月|下个月|下周|最近|近期|三个月|半年|一年)/,
  /(\d+)\s*(天|周|个月|月|年)/,
];

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .trim();
}

function countMatches(text: string, words: string[]): number {
  let count = 0;
  for (const word of words) if (text.includes(word)) count += 1;
  return count;
}

function detectDomains(text: string): {
  primary: string;
  all: string[];
  scores: Record<string, number>;
} {
  let loveScore = countMatches(text, DOMAIN_WORDS.love!);
  if (
    loveScore === 0 &&
    /(他|她|对方|那个人|前任)/.test(text) &&
    /(想起|想我|在乎|联系|回来|找我|还爱|爱我|喜欢|复合|分手|新欢|暧昧|约会)/.test(text)
  ) {
    loveScore = 1;
  }
  const scores = {
    love: loveScore,
    career: countMatches(text, DOMAIN_WORDS.career!),
    decision: countMatches(text, DOMAIN_WORDS.decision!),
    growth: countMatches(text, DOMAIN_WORDS.growth!),
  };
  const ordered = Object.keys(scores)
    .sort((a, b) => scores[b as keyof typeof scores] - scores[a as keyof typeof scores])
    .filter((key) => scores[key as keyof typeof scores] > 0);
  return { primary: ordered[0] ?? 'general', all: ordered, scores };
}

function detectIntent(text: string): string {
  if (/(该不该|要不要|选哪|如何选择|怎么办|还是.*好)/.test(text)) return 'decide';
  if (/(会不会|能不能|有没有|是否|还会|还爱|多久|什么时候|未来|趋势|结果|可能性|几率)/.test(text)) {
    return 'predict';
  }
  if (/(为什么|怎么会|原因|是什么|意味着|到底怎么)/.test(text)) return 'understand';
  return 'assess';
}

function detectTimeHorizon(text: string): string {
  for (const pattern of TIME_PATTERNS) {
    const match = text.match(pattern);
    if (match) return `${match[1] ?? ''}${match[2] ?? ''}`;
  }
  return '';
}

const FOCUS_STOP_WORDS = new Set([
  '我们',
  '你们',
  '他们',
  '现在',
  '然后',
  '但是',
  '因为',
  '所以',
  '如果',
  '这个',
  '那个',
  '一个',
  '一下',
  '到底',
  '究竟',
  '什么',
  '怎么',
  '为什么',
  '可以',
  '有没有',
  '会不会',
  '能不能',
  '要不要',
  '该不该',
  '是不是',
  '还有',
  '已经',
  '可能',
  '真的',
]);

function extractFocusTerms(raw: string): string[] {
  const chunks = raw
    .split(/[，。！？；、,.!?;\n\r]+/)
    .map((part) =>
      part
        .replace(/^(请问|想问|我想问|想问问|想知道|想问一下|麻烦问一下)/, '')
        .replace(/^(我和|我跟|我比|我的|我)/, '')
        .trim(),
    )
    .filter(Boolean);
  const terms: string[] = [];
  for (const chunk of chunks) {
    let value = chunk;
    if (value.length > 24) value = value.slice(0, 24);
    if (value.length < 2 || FOCUS_STOP_WORDS.has(value)) continue;
    if (/^(他|她|它|你|我)$/.test(value)) continue;
    if (!terms.includes(value)) terms.push(value);
    if (terms.length >= 6) break;
  }
  return terms;
}

function splitSubQuestions(text: string): string[] {
  let parts = text
    .split(/[？?；;]/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length <= 1) {
    const clauses = text
      .split(/[，,]/)
      .map((part) => part.trim())
      .filter((part) => /(吗|呢|是否|会不会|能不能|有没有|如何|为什么|多少|多久)/.test(part));
    if (clauses.length > 1) parts = clauses;
  }
  const seen = new Set<string>();
  return parts
    .filter((part) => {
      if (part.length < 2 || seen.has(part)) return false;
      seen.add(part);
      return true;
    })
    .slice(0, 4);
}

export function analyzeQuestion(
  question: unknown,
  options: { cardCount?: number; reversalCount?: number } = {},
): QuestionAnalysis {
  const raw = normalizeText(question);
  const text = raw.toLowerCase();
  const domains = detectDomains(raw);
  const intent = detectIntent(raw);
  const timeHorizon = detectTimeHorizon(raw);
  const subQuestions = splitSubQuestions(raw);
  const focusTerms = extractFocusTerms(raw);
  const cardCount = Number(options.cardCount) || 0;
  const reversalCount = Number(options.reversalCount) || 0;

  let score = 0;
  if (cardCount >= 7) score += 3;
  else if (cardCount >= 5) score += 1;
  if (subQuestions.length >= 2) score += 2;
  if (subQuestions.length >= 3) score += 1;
  if (raw.length > 40) score += 1;
  if (raw.length > 80) score += 1;
  if (domains.all.length >= 2) score += 1;
  if (cardCount > 0 && reversalCount >= Math.ceil(cardCount / 2)) score += 1;
  if (/(到底|究竟|明确|实话|直接|已经|是不是|还有没有|几率|可能性)/.test(raw)) score += 1;

  let complexity: AiDepth = 'standard';
  if (cardCount <= 3 && score <= 1) complexity = 'simple';
  if (score >= 4 || cardCount >= 7) complexity = 'complex';
  if (cardCount === 0 && score <= 1) complexity = 'simple';

  let emotionalTone = 'neutral';
  if (/(难受|痛苦|焦虑|害怕|崩溃|纠结|失望|伤心|孤独|不安)/.test(raw)) emotionalTone = 'distressed';
  else if (/(希望|期待|开心|想复合|还爱|舍不得)/.test(raw)) emotionalTone = 'hopeful';

  return {
    raw,
    normalized: text,
    domain: domains.primary,
    domains: domains.all,
    domainScores: domains.scores,
    intent,
    timeHorizon,
    coreQuestion: subQuestions[0] ?? raw,
    subQuestions: subQuestions.length ? subQuestions : raw ? [raw] : [],
    focusTerms,
    complexity,
    depth: complexity,
    emotionalTone,
    wantsClearAnswer: /(到底|究竟|明确|实话|直接|已经|是不是|还有没有|几率|可能性)/.test(raw),
    isBinary: /(会不会|能不能|有没有|是否|还有没有)/.test(raw),
    isBlank: raw.length === 0,
    score,
  };
}

export function isMajor(card: Card | null | undefined): boolean {
  return !!card && card.type === 'major';
}

export function isMinor(card: Card | null | undefined): boolean {
  return !!card && card.type === 'minor';
}

export function cardElement(card: Card | null | undefined): string {
  return card?.element ?? '';
}

export function elementRelation(a: string, b: string): { type: string; label: string } {
  if (!a || !b) return { type: 'neutral', label: '元素信息不足' };
  return ELEMENT_RELATIONS[a + b] ?? ELEMENT_RELATIONS[b + a] ?? {
    type: 'neutral',
    label: '两种能量各自运作',
  };
}

function countBy<T>(list: T[], keyFn: (item: T) => string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of list) {
    const key = keyFn(item);
    if (!key) continue;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

function dominant(counts: Record<string, number>): string | null {
  let max = 0;
  let key = '';
  for (const [item, count] of Object.entries(counts)) {
    if (count > max) {
      max = count;
      key = item;
    }
  }
  return key || null;
}

function findSequences(numbers: number[]): number[][] {
  const sorted = [...numbers].sort((a, b) => a - b);
  const runs: number[][] = [];
  let current: number[] = [];
  for (const num of sorted) {
    if (!current.length || num === current[current.length - 1]! + 1) {
      current.push(num);
    } else if (!current.includes(num)) {
      if (current.length >= 3) runs.push([...current]);
      current = [num];
    }
  }
  if (current.length >= 3) runs.push([...current]);
  return runs;
}

function findRepeats(numbers: number[]): Array<{ number: number; count: number }> {
  const counts: Record<number, number> = {};
  for (const num of numbers) counts[num] = (counts[num] ?? 0) + 1;
  return Object.entries(counts)
    .filter(([, count]) => count > 1)
    .map(([num, count]) => ({ number: Number(num), count }));
}

function buildPairs(entries: AnalysisEntry[], spreadId: string): SpreadPair[] {
  const config = SPREAD_PAIRS[spreadId] ?? [];
  const seen = new Set<string>();
  const pairs: SpreadPair[] = [];
  const push = (a: AnalysisEntry, b: AnalysisEntry, label: string, kind: string) => {
    const relation = elementRelation(cardElement(a.card), cardElement(b.card));
    const flags: string[] = [];
    if (a.orientation === b.orientation) {
      flags.push(a.orientation === '逆位' ? '双方都逆位，阻力可能叠加' : '双方都正位，能量可能互相强化');
    } else {
      flags.push('一正一逆，方向不一致');
    }
    if (isMajor(a.card) && isMajor(b.card)) flags.push('两张都是大牌，议题权重高');
    else if (isMajor(a.card) || isMajor(b.card)) flags.push('一大一小，深层议题与具体事务交织');
    if (isMinor(a.card) && isMinor(b.card) && a.card.suit === b.card.suit) {
      flags.push('同一花色，主题集中');
    }
    if (isMinor(a.card) && isMinor(b.card) && a.card.number === b.card.number) {
      flags.push('同一数字，同一课题在不同层面重复');
    }
    if (a.card.id === b.card.id) flags.push('重复牌面');
    pairs.push({
      from: a.position,
      to: b.position,
      label,
      kind,
      cards: [a.card.name, b.card.name],
      orientations: [a.orientation, b.orientation],
      elementRelation: relation.type,
      elementLabel: relation.label,
      flags,
      tension: relation.type === 'conflict' || (a.orientation !== b.orientation && relation.type !== 'support'),
    });
  };

  for (const [aIndex, bIndex, label] of config) {
    const a = entries[aIndex];
    const b = entries[bIndex];
    if (!a || !b) continue;
    const key = `${aIndex}-${bIndex}`;
    if (seen.has(key)) continue;
    seen.add(key);
    push(a, b, label, 'position');
  }
  for (let i = 0; i < entries.length - 1; i += 1) {
    const key = `${i}-${i + 1}`;
    if (seen.has(key)) continue;
    seen.add(key);
    push(entries[i]!, entries[i + 1]!, `相邻：${entries[i]!.position}→${entries[i + 1]!.position}`, 'adjacent');
  }
  return pairs;
}

export interface ReadingForAnalysis {
  spreadId: string;
  spreadName: string;
  layoutType?: string;
  question?: string;
  cards: Array<{
    card: Card;
    orientation: Orientation;
    position: string;
    positionDesc?: string;
    layer?: string;
  }>;
}

export function analyzeSpread(reading: ReadingForAnalysis): SpreadAnalysis {
  const entries: AnalysisEntry[] = reading.cards.map((entry, index) => ({
    index,
    card: entry.card,
    orientation: entry.orientation,
    position: entry.position,
    positionDesc: entry.positionDesc ?? '',
    layer: entry.layer ?? '',
    isReversed: entry.orientation === '逆位',
  }));
  const total = entries.length;
  const majors = entries.filter((entry) => isMajor(entry.card));
  const minors = entries.filter((entry) => isMinor(entry.card));
  const reversed = entries.filter((entry) => entry.isReversed);
  const suits = countBy(minors, (entry) => entry.card.suit ?? '');
  const suitNames = ['wands', 'cups', 'swords', 'pentacles'];
  const elements = countBy(entries, (entry) => cardElement(entry.card));
  const numbers = minors
    .map((entry) => Number(entry.card.number) || 0)
    .filter((num) => num >= 1 && num <= 10);
  const courts = minors.filter((entry) => Number(entry.card.number) >= 11);
  const layers = countBy(entries, (entry) => entry.layer);
  const pairs = buildPairs(entries, reading.spreadId);
  const sequences = findSequences(numbers);
  const repeats = findRepeats(numbers);
  const missingSuits = suitNames.filter((suit) => !suits[suit]);
  const missingElements = ['火', '水', '风', '土'].filter((el) => !elements[el]);
  const outcome = entries[total - 1] ?? null;

  const notable: string[] = [];
  if (total > 0) {
    const majorPct = Math.round((majors.length / total) * 100);
    if (majorPct >= 50) notable.push(`大阿卡纳占 ${majorPct}%，议题权重高，不只是日常小事`);
    else if (majorPct === 0) notable.push('全部是小阿卡纳，议题更偏具体事务与可操作层面');
    const revPct = Math.round((reversed.length / total) * 100);
    if (revPct >= 50) notable.push(`逆位占 ${revPct}%，整体处于调整、内省或受阻状态`);
    else if (revPct === 0) notable.push('没有逆位，能量表达相对直接');
    const domSuit = dominant(suits);
    if (domSuit) notable.push(`主导花色：${domSuit}（${suits[domSuit]} 张）`);
    const domEl = dominant(elements);
    if (domEl) notable.push(`主导元素：${domEl}（${elements[domEl]} 张）`);
    if (missingSuits.length && total >= 2) notable.push(`缺失花色：${missingSuits.join('、')}`);
    if (courts.length) notable.push(`人物牌 ${courts.length} 张，可能涉及具体的人或角色`);
    if (repeats.length) notable.push(`重复数字：${repeats.map((r) => `${r.number}×${r.count}`).join('、')}`);
    if (sequences.length) notable.push(`连续数字：${sequences.map((s) => s.join('→')).join('、')}`);
    if (outcome) {
      notable.push(
        `结果位：${outcome.card.name}（${outcome.orientation}）${isMajor(outcome.card) ? '，是大牌' : ''}`,
      );
    }
  }

  return {
    spreadId: reading.spreadId,
    spreadName: reading.spreadName,
    layoutType: reading.layoutType ?? '',
    total,
    entries,
    majors: majors.length,
    minors: minors.length,
    reversed: reversed.length,
    upright: total - reversed.length,
    suits,
    elements,
    numbers,
    courts: courts.length,
    layers,
    dominantSuit: dominant(suits),
    dominantElement: dominant(elements),
    missingSuits,
    missingElements,
    sequences,
    repeats,
    pairs,
    tensions: pairs.filter((pair) => pair.tension),
    notable,
    outcome: outcome
      ? { name: outcome.card.name, orientation: outcome.orientation, isMajor: isMajor(outcome.card) }
      : null,
  };
}

export function estimateTokens(text: string): number {
  if (!text) return 0;
  const chinese = (text.match(/[\u4e00-\u9fa5]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z0-9_]+/g) ?? []).length;
  const rest = text.length - chinese;
  return Math.ceil(chinese / 1.6 + latin * 1.2 + rest / 3.2);
}

export function summarizeForPrompt(analysis: SpreadAnalysis): string {
  const lines: string[] = [];
  lines.push(`牌阵：${analysis.spreadName}（共 ${analysis.total} 张）`);
  if (analysis.majors || analysis.minors) {
    lines.push(
      `大阿卡纳 ${analysis.majors} 张，小阿卡纳 ${analysis.minors} 张；逆位 ${analysis.reversed} 张，正位 ${analysis.upright} 张。`,
    );
  }
  if (analysis.notable.length) lines.push(`${analysis.notable.join('；')}。`);
  return lines.join('\n');
}
