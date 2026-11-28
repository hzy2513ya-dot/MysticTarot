import {
  estimateUsage,
  type AIProvider,
  type ChatMessage,
  type StreamCallbacks,
  type StreamResult,
} from './provider.js';

interface MockCard {
  position: string;
  name: string;
  orientation: string;
}

function extractCards(prompt: string): MockCard[] {
  const cards: MockCard[] = [];
  const pattern = /牌位「([^」]+)」[^｜\n]*｜([^｜\n]+?)\s*(正位|逆位)｜/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(prompt)) !== null) {
    cards.push({ position: match[1]!, name: match[2]!.trim(), orientation: match[3]! });
  }
  return cards;
}

function extractQuestion(prompt: string): string {
  const match = prompt.match(/原问题：([^\n]+)/);
  return match?.[1]?.trim() ?? '';
}

function extractFollowup(prompt: string): string {
  const match = prompt.match(/【本轮问题】\n([^\n]+)/);
  return match?.[1]?.trim() ?? '';
}

function buildMockText(prompt: string): string {
  const cards = extractCards(prompt);
  const question = extractQuestion(prompt);
  const followup = extractFollowup(prompt);
  const cardText = cards.map((card) => `${card.position}的${card.name}${card.orientation}`).join('、');

  if (followup && !followup.startsWith('（用户没有')) {
    return [
      `先直接回答：从这组固定牌面看，你追问的“${followup}”更倾向于需要先处理现实中的不确定，而不是立刻得到一个确定答案。`,
      `牌面依据：${cardText || '本组牌面'}里，结果位与阻碍位的信息并不完全一致，说明关系或局势仍在变化中。`,
      `对原判断的影响：维持原来的主倾向，但把“对方已经做出选择”修正为“对方的态度还没有稳定到可以确认”。这是牌面倾向，不是事实断言。`,
      '建议：先观察一次具体行动，而不是继续用更多问题替代现实反馈。',
    ].join('\n\n');
  }

  const head = question
    ? `核心判断：关于“${question}”，这组牌更倾向于“有机会，但需要先解决当前的结构性问题”，而不是单纯靠等待。`
    : '核心判断：这组牌更倾向于“先调整当前状态，再谈结果”，眼下最值得关注的是阻力位而不是结果位。';

  const detail = cards.length
    ? cards
        .slice(0, 5)
        .map(
          (card, index) =>
            `${index + 1}. ${card.position}的${card.name}${card.orientation}：这张牌在这个位置上，重点不是重复牌义，而是说明该位置正在承受的压力或可用的资源。`,
        )
        .join('\n')
    : '1. 当前牌阵信息有限，无法支持更细的逐位判断。';

  return [
    head,
    '',
    '牌面依据：',
    detail,
    '',
    cards.length > 1
      ? `牌间关系：${cards[0]!.name}与${cards[cards.length - 1]!.name}之间，一个在描述当前状态，一个在指向结果，方向并不完全一致，说明局势还有调整空间。`
      : '牌间关系：单牌信息集中，重点看它与问题本身的对应关系。',
    '',
    '现实边界：牌面能说明倾向，但不能确定对方的具体想法或某个时间点一定会发生什么。',
    '',
    '建议：先把注意力放在一个可以验证的具体行动上，再根据反馈调整判断。',
  ].join('\n');
}

export class MockProvider implements AIProvider {
  readonly name = 'mock';
  readonly model = 'mock-tarot-v1';

  async streamChat(
    messages: ChatMessage[],
    options: {
      temperature: number;
      maxTokens: number;
      signal: AbortSignal;
      callbacks: StreamCallbacks;
    },
  ): Promise<StreamResult> {
    const started = Date.now();
    const prompt = messages.map((message) => message.content).join('\n');
    const text = buildMockText(prompt);
    const chunks = text.match(/[\s\S]{1,24}/g) ?? [text];
    for (const chunk of chunks) {
      if (options.signal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      options.callbacks.onDelta(chunk);
      await new Promise((resolve) => setTimeout(resolve, 2));
    }
    const usage = estimateUsage(prompt, text);
    options.callbacks.onUsage?.(usage);
    return {
      text,
      usage,
      latencyMs: Date.now() - started,
      model: this.model,
      provider: this.name,
    };
  }
}
