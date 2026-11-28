import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from '../src/config.js';

interface CaseSpec {
  id: string;
  depth: 'simple' | 'standard' | 'complex' | 'followup';
}

interface PromptPair {
  question: string;
  system: string;
  user: string;
}

interface ModelResult {
  content: string;
  latencyMs: number;
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

const CASES: CaseSpec[] = [
  { id: '01-love-relationship', depth: 'standard' },
  { id: '02-reconciliation', depth: 'complex' },
  { id: '03-career', depth: 'standard' },
  { id: '04-single', depth: 'simple' },
  { id: '05-multi', depth: 'simple' },
  { id: '06-followup-direct', depth: 'followup' },
  { id: '07-followup-challenge', depth: 'followup' },
  { id: '08-mixed-celtic', depth: 'complex' },
];

const MAX_TOKENS: Record<CaseSpec['depth'], number> = {
  simple: 700,
  standard: 1200,
  complex: 1800,
  followup: 900,
};

const TEMPERATURE: Record<CaseSpec['depth'], number> = {
  simple: 0.7,
  standard: 0.7,
  complex: 0.65,
  followup: 0.65,
};

function parsePrompt(path: string): PromptPair {
  const raw = readFileSync(path, 'utf8');
  const question = /^- question: (.*)$/m.exec(raw)?.[1]?.trim() ?? '';
  const system = /## System\s+```text\s*\n([\s\S]*?)\n```/.exec(raw)?.[1]?.trim() ?? '';
  const user = /## User\s+```text\s*\n([\s\S]*?)\n```\s*$/.exec(raw)?.[1]?.trim() ?? '';
  if (!system || !user) throw new Error(`Cannot parse prompt: ${path}`);
  return { question, system, user };
}

async function callModel(system: string, user: string, depth: CaseSpec['depth']): Promise<ModelResult> {
  if (!config.deepseek.apiKey) throw new Error('DEEPSEEK_API_KEY is not configured');
  const body = {
    model: config.deepseek.model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    temperature: TEMPERATURE[depth],
    max_tokens: MAX_TOKENS[depth],
    stream: false,
  };

  let lastError = '';
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const started = Date.now();
    const response = await fetch(`${config.deepseek.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.deepseek.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(config.deepseek.timeoutMs),
    });
    const latencyMs = Date.now() - started;
    if (response.ok) {
      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
      };
      const content = payload.choices?.[0]?.message?.content?.trim() ?? '';
      if (!content) throw new Error('Model returned empty content');
      return {
        content,
        latencyMs,
        usage: {
          promptTokens: payload.usage?.prompt_tokens ?? 0,
          completionTokens: payload.usage?.completion_tokens ?? 0,
          totalTokens: payload.usage?.total_tokens ?? 0,
        },
      };
    }
    lastError = `${response.status} ${await response.text()}`;
    if (response.status !== 429 && response.status < 500) break;
    await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
  }
  throw new Error(`DeepSeek request failed: ${lastError}`);
}

function metric(text: string): Record<string, number | string> {
  const chars = text.replace(/\s/g, '').length;
  const sentences = text
    .split(/[。！？!?\n]+/)
    .map((value) => value.trim())
    .filter((value) => value.length > 8);
  const openings = new Map<string, number>();
  for (const sentence of sentences) {
    const opening = sentence.slice(0, 8);
    openings.set(opening, (openings.get(opening) ?? 0) + 1);
  }
  const repeatedOpening = [...openings.values()].filter((count) => count > 1).length;
  const gramCounts = new Map<string, number>();
  const clean = text.replace(/\s/g, '');
  for (let index = 0; index + 8 <= clean.length; index += 1) {
    const gram = clean.slice(index, index + 8);
    gramCounts.set(gram, (gramCounts.get(gram) ?? 0) + 1);
  }
  const repeatedGrams = [...gramCounts.values()].filter((count) => count > 1).length;
  return {
    chars,
    sentences: sentences.length,
    repeatedOpeningGroups: repeatedOpening,
    repeatedGramGroups: repeatedGrams,
    paragraphs: text.split(/\n{2,}/).filter(Boolean).length,
  };
}

const root = join(process.cwd(), 'docs', 'quality', 'model-output');
mkdirSync(join(root, 'before'), { recursive: true });
mkdirSync(join(root, 'after'), { recursive: true });
const summary: Array<Record<string, unknown>> = [];

for (const spec of CASES) {
  const before = parsePrompt(join(process.cwd(), 'docs', 'quality', 'before', `${spec.id}.md`));
  const after = parsePrompt(join(process.cwd(), 'docs', 'quality', 'after', `${spec.id}.md`));
  const beforeResult = await callModel(before.system, before.user, spec.depth);
  const afterResult = await callModel(after.system, after.user, spec.depth);

  const beforeMetric = metric(beforeResult.content);
  const afterMetric = metric(afterResult.content);
  const item = {
    id: spec.id,
    question: before.question,
    depth: spec.depth,
    before: {
      ...beforeMetric,
      latencyMs: beforeResult.latencyMs,
      usage: beforeResult.usage,
    },
    after: {
      ...afterMetric,
      latencyMs: afterResult.latencyMs,
      usage: afterResult.usage,
    },
    beforeContent: beforeResult.content,
    afterContent: afterResult.content,
  };
  summary.push(item);
  writeFileSync(join(root, 'before', `${spec.id}.md`), `# ${spec.id} — before\n\n${beforeResult.content}\n`, 'utf8');
  writeFileSync(join(root, 'after', `${spec.id}.md`), `# ${spec.id} — after\n\n${afterResult.content}\n`, 'utf8');
  console.log(
    JSON.stringify({
      id: spec.id,
      beforeChars: beforeMetric.chars,
      afterChars: afterMetric.chars,
      beforeUsage: beforeResult.usage,
      afterUsage: afterResult.usage,
    }),
  );
}

writeFileSync(join(root, 'summary.json'), JSON.stringify(summary, null, 2), 'utf8');
console.log(JSON.stringify({ ok: true, cases: summary.length, root }));
