/*
 * TarotPrompt - 模块化 Prompt 组装（纯函数，无 DOM）
 * 结构：基础角色与规则 + 问题理解 + 牌阵结构 + 牌位牌面 + 牌间线索 + 输出契约
 * 只负责“怎么说”，不改变抽牌、不筛选牌、不决定正逆位。
 */
(function (global) {
    'use strict';

    var DOMAIN_LABEL = {
        love: '感情与亲密关系',
        career: '事业、工作与学业',
        decision: '选择与决策',
        growth: '个人成长与内在状态',
        general: '综合议题'
    };

    var INTENT_LABEL = {
        predict: '预测走向与可能性',
        understand: '理解原因与机制',
        decide: '在选项之间做决定',
        assess: '评估当前状态'
    };

    var DEPTH_LABEL = {
        simple: '简短直接',
        standard: '标准深度',
        complex: '深度分析'
    };

    var SYSTEM_PROMPT = [
        '你是一位资深塔罗解读师，同时具备严谨的分析能力。你不是在背诵牌义，而是在用牌面回答一个具体的人提出的具体问题。',
        '',
        '【底线规则】',
        '1. 只能解读本次给出的牌，不得新增、替换、重抽或改变任何一张牌的正逆位。牌面是既定事实。',
        '2. 塔罗是象征系统，不是事实数据库。不得把牌面包装成已知现实，不得断言第三方一定怎么想、一定会发生什么、具体时间或金额。',
        '3. 必须区分三种内容：牌面显示的倾向、你的推断、现实中无法确定的部分。三者不能混为一谈。',
        '4. 不得为了安慰用户而改变牌面倾向；也不得为了显得深刻而故意使用晦涩术语。',
        '5. 不得把上一轮 AI 的猜测当成已经证实的事实；用户追问时，允许重新审视并修正之前的解读。',
        '',
        '【解读方法】',
        '先理解问题真正问什么，再逐张结合牌位读牌，然后找牌与牌之间的支持、递进、矛盾与因果，最后给出一个有依据的核心判断。',
        '不要平均用力：对核心牌、结果牌、阻碍牌、与问题最相关的牌多写；对陪衬牌简短带过。',
        '如果牌面信息不足以支持一个判断，明确说出“这组牌无法确定什么”，而不是用空话填满。',
        '',
        '【表达要求】',
        '用自然、克制、有洞察力的中文，像一位诚实的咨询师在说话。',
        '禁止使用这些空泛表达作为结论：“可能会也可能不会”“未来充满无限可能”“具体还要看缘分”“顺其自然就好”“一切都会好起来的”。',
        '禁止每段用同一个开头，禁止复述用户原话，禁止把每张牌写成词典条目。',
        '明确判断不等于虚构确定性。用“更倾向于”“主要阻力在”“如果……那么……”“牌面无法确定……”这样的表达承担判断责任。'
    ].join('\n');

    var OUTPUT_CONTRACT = {
        simple: [
            '输出要求（简短直接，总长度约 180-350 字）：',
            '1. 先用 1-3 句直接回答核心问题，必须给出一个主要倾向，不要模棱两可。',
            '2. 再给 2-4 条牌面依据，每条都要引用具体牌名与牌位。',
            '3. 最后给 1 条今天或本周能开始的建议。',
            '不要逐张展开，不要使用固定小标题模板，不要写“综合来看”“命运正在转动”这类套话。'
        ].join('\n'),

        standard: [
            '输出要求（标准深度，总长度约 600-1000 字）：',
            '1. 核心判断：1-3 句明确倾向，并用一句话概括最强依据。',
            '2. 牌位分析：每张牌 1 段，必须结合它所在的牌位解释；同一张牌在不同牌位不能套用同一句话。',
            '3. 牌间关联：挑 2-4 组最重要的关系或矛盾，说明它们如何共同指向核心判断；不要强行关联所有牌。',
            '4. 综合建议：2-3 条具体行动，写清楚在什么条件下做、先做什么。',
            '标题可以有，但不要每次都使用完全相同的措辞；段落之间要有逻辑推进，不要重复同一层意思。'
        ].join('\n'),

        complex: [
            '输出要求（深度分析，总长度约 1000-1600 字）：',
            '1. 核心诊断：明确主倾向 + 最强证据 + 最大阻碍，开头就给判断，不要铺垫。',
            '2. 牌阵结构：大小牌比例、花色/元素集中或缺失、逆位比例、人物牌等，只写有解释力的事实，不要堆统计数字。',
            '3. 逐位解读：每张牌结合牌位、正逆位以及与其他牌的关系；重点牌多写，陪衬牌简短。',
            '4. 牌间关系与矛盾：至少 2 组，指出哪些牌互相支持、哪些互相拉扯，并说明哪一方更强。',
            '5. 趋势与变化条件：什么条件下判断会改变；哪些是牌面倾向，哪些是现实未知。',
            '6. 行动建议：3-4 条，按优先级排列，具体到可执行。',
            '7. 结语：一句克制、有分寸的话，不要空泛安慰。',
            '允许展开推理，但不要为了长度重复同一个判断；每一段都要提供新信息。'
        ].join('\n'),

        followup: [
            '输出要求（追问，总长度约 200-600 字）：',
            '1. 先直接回答本轮问题，1-3 句，给出明确倾向。',
            '2. 再给牌面依据，引用具体牌与牌位；如果本轮问题涉及之前没细看的牌，可以补看，但不要重新逐张解读全部牌。',
            '3. 最后说明这对原判断的影响：维持、修正还是补充，并说明为什么。',
            '不要把上一轮的推测当成事实；如果新问题暴露出原解读的漏洞，直接承认并修正。'
        ].join('\n')
    };

    function domainLabel(domain) {
        return DOMAIN_LABEL[domain] || DOMAIN_LABEL.general;
    }

    function intentLabel(intent) {
        return INTENT_LABEL[intent] || INTENT_LABEL.assess;
    }

    function depthLabel(depth) {
        return DEPTH_LABEL[depth] || DEPTH_LABEL.standard;
    }

    function joinList(list) {
        return (list || []).filter(Boolean).join('、');
    }

    function cardKnowledgeLine(entry, domain, domains, positionIndex, total) {
        var card = entry.card;
        var knowledge = global.TarotKnowledge && global.TarotKnowledge.getCard
            ? global.TarotKnowledge.getCard(card.id)
            : null;
        if (!knowledge) {
            return '牌义：' + (entry.orientation === '逆位' ? card.reverse : card.meaning);
        }

        var parts = [];
        parts.push('关键词：' + joinList(knowledge.keywords));

        var domainKey = domain;
        if (domain === 'decision') {
            domainKey = (domains && domains.indexOf('career') !== -1 && domains.indexOf('love') === -1)
                ? 'career'
                : (domains && domains.indexOf('love') !== -1 ? 'love' : 'growth');
        }
        if (domainKey === 'general' || domainKey === 'growth') {
            parts.push('内在：' + knowledge.inner);
        } else {
            parts.push(domainLabel(domainKey) + '：' + (knowledge[domainKey] || knowledge.inner));
        }

        parts.push('优势：' + knowledge.strength + '；阻碍：' + knowledge.block);

        var isKey = positionIndex === 0 || positionIndex === total - 1 ||
            entry.layer === 'outcome' || entry.layer === 'obstacle' || entry.layer === 'core';
        if (isKey || (global.TarotAnalysis && global.TarotAnalysis.isMajor(card))) {
            parts.push('象征：' + joinList((knowledge.symbols || []).slice(0, 3)));
        }
        return parts.join('｜');
    }

    function buildCardLockLine(spreadAnalysis, reading) {
        var entries = (spreadAnalysis && spreadAnalysis.entries) ||
            (global.TarotAnalysis ? global.TarotAnalysis.normalizeEntries(reading) : []);
        if (!entries.length) return '本次没有可用牌面。';
        return '本次只能使用以下 ' + entries.length + ' 张牌：' +
            entries.map(function (entry) {
                return entry.card.name + '（' + entry.orientation + '）';
            }).join('、') + '。';
    }

    function buildCardBlock(questionAnalysis, spreadAnalysis, reading) {
        var entries = (spreadAnalysis && spreadAnalysis.entries) ||
            (global.TarotAnalysis ? global.TarotAnalysis.normalizeEntries(reading) : []);
        var domain = questionAnalysis.domain;
        var domains = questionAnalysis.domains;
        var total = entries.length;
        var lines = [];

        entries.forEach(function (entry, index) {
            var card = entry.card;
            var typeText = '';
            if (global.TarotAnalysis && global.TarotAnalysis.isMajor(card)) {
                typeText = '大阿卡纳';
            } else {
                var suit = global.TarotKnowledge && global.TarotKnowledge.getSuit
                    ? global.TarotKnowledge.getSuit(card.suit)
                    : null;
                var number = global.TarotKnowledge && global.TarotKnowledge.getNumber
                    ? global.TarotKnowledge.getNumber(card.number)
                    : null;
                var court = global.TarotKnowledge && global.TarotKnowledge.getCourt
                    ? global.TarotKnowledge.getCourt(card.number)
                    : null;
                typeText = (suit ? suit.name + '／' + suit.element : '小阿卡纳');
                if (court) typeText += '／' + court.theme;
                else if (number) typeText += '／' + number.theme;
            }

            lines.push((index + 1) + '. 牌位「' + entry.position + '」' +
                (entry.positionDesc ? '（' + entry.positionDesc + '）' : '') + '｜' +
                card.name + ' ' + entry.orientation + '｜' + typeText);
            lines.push('   ' + cardKnowledgeLine(entry, domain, domains, index, total));
            var baseMeaning = entry.orientation === '逆位' ? card.reverse : card.meaning;
            if (baseMeaning) lines.push('   基础牌义：' + baseMeaning);
        });

        return lines.join('\n');
    }

    function buildQuestionBlock(questionAnalysis) {
        if (!questionAnalysis || questionAnalysis.isBlank) {
            return '用户没有提供具体问题。请根据牌阵本身给出当下最值得关注的倾向，并在开头说明“没有具体问题，以下按牌阵整体阅读”。';
        }
        var lines = [];
        lines.push('原问题：' + questionAnalysis.raw);
        lines.push('核心主题：' + domainLabel(questionAnalysis.domain));
        lines.push('提问意图：' + intentLabel(questionAnalysis.intent));
        lines.push('核心问题：' + questionAnalysis.coreQuestion);
        if (questionAnalysis.subQuestions.length > 1) {
            lines.push('次级问题：' + joinList(questionAnalysis.subQuestions.slice(1)));
        }
        if (questionAnalysis.timeHorizon) {
            lines.push('时间范围：' + questionAnalysis.timeHorizon);
        }
        lines.push('复杂度：' + depthLabel(questionAnalysis.complexity) +
            '（' + questionAnalysis.complexity + '）' +
            (questionAnalysis.wantsClearAnswer ? '；用户明确希望得到直接判断' : '') +
            (questionAnalysis.emotionalTone === 'distressed' ? '；用户情绪较重，先承接再判断，但不要改变牌面倾向' : ''));
        return lines.join('\n');
    }

    function buildStructureBlock(spreadAnalysis) {
        if (!spreadAnalysis) return '牌阵结构：无（单牌或未提供牌阵）。';
        var lines = [];
        if (global.TarotAnalysis) {
            lines.push(global.TarotAnalysis.summarizeForPrompt(spreadAnalysis));
        } else {
            lines.push('牌阵：' + spreadAnalysis.spreadName + '（共 ' + spreadAnalysis.total + ' 张）');
        }
        if (spreadAnalysis.outcome) {
            lines.push('结果位是「' + spreadAnalysis.outcome.name + ' ' + spreadAnalysis.outcome.orientation + '」' +
                (spreadAnalysis.outcome.isMajor ? '，为大阿卡纳，权重较高。' : '。'));
        }
        return lines.join('\n');
    }

    function buildPairBlock(spreadAnalysis) {
        if (!spreadAnalysis || !spreadAnalysis.pairs || !spreadAnalysis.pairs.length) {
            return '牌间线索：单牌或牌数不足，重点放在牌位与问题本身。';
        }
        var pairs = spreadAnalysis.pairs.filter(function (pair) {
            return pair.tension || pair.elementRelation === 'support' || pair.elementRelation === 'reinforce' ||
                pair.flags.length > 1;
        });
        if (!pairs.length) pairs = spreadAnalysis.pairs.slice(0, 4);
        pairs = pairs.slice(0, 8);
        var lines = ['候选牌间线索（按重要性筛选，不要全部使用，也不要为了凑故事强行关联）：'];
        pairs.forEach(function (pair, index) {
            lines.push((index + 1) + '. ' + pair.label + '：' + pair.cards[0] + '（' + pair.orientations[0] + '）与 ' +
                pair.cards[1] + '（' + pair.orientations[1] + '）｜' + pair.elementLabel +
                (pair.flags.length ? '｜' + pair.flags.join('；') : '') +
                (pair.tension ? '｜存在张力' : ''));
        });
        return lines.join('\n');
    }

    function buildConstraints() {
        return [
            '硬性约束：',
            '- 只能使用上面列出的牌与正逆位，不得新增、替换或改动。',
            '- 不得虚构用户没有提供的现实信息；不得断言第三方心理、第三方是否已有新对象。',
            '- 不得用“可能会也可能不会”“未来充满无限可能”“看缘分”作为结论。',
            '- 明确判断要给出牌面依据；不确定的地方要具体说明不确定什么。',
            '- 不要复述用户原话，不要每段用同一句开场，不要平均分配篇幅。'
        ].join('\n');
    }

    function composeReading(input) {
        var data = input || {};
        var reading = data.reading || { cards: data.cards || [], question: data.question || '' };
        var questionAnalysis = data.questionAnalysis ||
            (global.TarotAnalysis ? global.TarotAnalysis.analyzeQuestion(
                reading.question || data.question || '',
                { cardCount: (reading.cards || []).length }
            ) : null);
        var spreadAnalysis = data.spreadAnalysis ||
            (global.TarotAnalysis ? global.TarotAnalysis.analyzeSpread(reading) : null);
        var depth = (questionAnalysis && questionAnalysis.complexity) || 'standard';

        var user = [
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
            buildCardBlock(questionAnalysis || { domain: 'general', domains: [] }, spreadAnalysis, reading),
            '',
            '【牌间线索】',
            buildPairBlock(spreadAnalysis),
            '',
            '【输出契约】',
            OUTPUT_CONTRACT[depth] || OUTPUT_CONTRACT.standard,
            '',
            buildConstraints()
        ].join('\n');

        var estimated = global.TarotAnalysis
            ? global.TarotAnalysis.estimateTokens(SYSTEM_PROMPT + '\n' + user)
            : 0;

        return {
            system: SYSTEM_PROMPT,
            user: user,
            depth: depth,
            meta: {
                mode: data.mode || 'spread',
                question: questionAnalysis,
                spread: spreadAnalysis,
                estimatedTokens: estimated,
                promptVersion: '2.0'
            }
        };
    }

    function composeFollowup(context, question) {
        var ctx = context || {};
        var q = String(question || '').trim();
        var lines = ['【会话锚点】'];
        lines.push('原问题：' + (ctx.originalQuestion || '未提供'));
        lines.push('牌阵：' + (ctx.spreadName || '牌阵') + '（共 ' + (ctx.cards || []).length + ' 张）');
        if (ctx.cards && ctx.cards.length) {
            lines.push('牌面（固定不变）：');
            ctx.cards.forEach(function (entry, index) {
                lines.push((index + 1) + '. ' + entry.position + '｜' + entry.name + ' ' + entry.orientation);
            });
            lines.push('本次只能使用以下 ' + ctx.cards.length + ' 张牌：' +
                ctx.cards.map(function (entry) {
                    return entry.name + '（' + entry.orientation + '）';
                }).join('、') + '。');
        }
        if (ctx.lastVerdict) {
            lines.push('上一轮核心判断（可能不完整，可修正）：' + ctx.lastVerdict);
        }
        if (ctx.unresolved && ctx.unresolved.length) {
            lines.push('尚未确定的部分：' + ctx.unresolved.join('；'));
        }
        if (ctx.corrections && ctx.corrections.length) {
            lines.push('此前需要修正的地方：' + ctx.corrections.join('；'));
        }

        var turns = ctx.turns || [];
        if (turns.length) {
            lines.push('');
            lines.push('【最近对话】');
            turns.slice(-6).forEach(function (turn) {
                var role = turn.role === 'assistant' ? '解读师' : '用户';
                var text = String(turn.content || '').replace(/\s+/g, ' ').trim();
                if (text.length > 500) text = text.slice(0, 500) + '…';
                lines.push(role + '：' + text);
            });
        }

        lines.push('');
        lines.push('【本轮问题】');
        lines.push(q || '（用户没有输入内容，请指出需要更具体的问题。）');
        lines.push('');
        lines.push(OUTPUT_CONTRACT.followup);
        lines.push('');
        lines.push('提醒：本轮仍只能使用上面的固定牌面；不要重新抽牌，不要把上一轮推测当成事实。');

        var user = lines.join('\n');
        var estimated = global.TarotAnalysis
            ? global.TarotAnalysis.estimateTokens(SYSTEM_PROMPT + '\n' + user)
            : 0;

        return {
            system: SYSTEM_PROMPT,
            user: user,
            depth: 'followup',
            meta: { estimatedTokens: estimated, promptVersion: '2.0-followup' }
        };
    }

    global.TarotPrompt = {
        version: 2,
        SYSTEM_PROMPT: SYSTEM_PROMPT,
        OUTPUT_CONTRACT: OUTPUT_CONTRACT,
        composeReading: composeReading,
        composeFollowup: composeFollowup,
        domainLabel: domainLabel,
        intentLabel: intentLabel
    };
})(window);
