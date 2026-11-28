/*
 * TarotAnalysis - 问题理解与牌阵结构分析（纯函数，无 DOM）
 * 目标：把“用户问题 + 抽牌结果 + 牌阵位置”转成结构化事实，
 * 供 Prompt 层使用；本层不做最终解读，也不改变任何抽牌结果。
 */
(function (global) {
    'use strict';

    var ELEMENT_RELATIONS = {
        '火火': { type: 'reinforce', label: '同元素强化' },
        '火水': { type: 'conflict', label: '火水相激' },
        '火风': { type: 'support', label: '风助火势' },
        '火土': { type: 'support', label: '火生土' },
        '水火': { type: 'conflict', label: '水火相激' },
        '水水': { type: 'reinforce', label: '同元素强化' },
        '水风': { type: 'neutral', label: '情感与思维交织' },
        '水土': { type: 'support', label: '水润土' },
        '风火': { type: 'support', label: '风助火势' },
        '风水': { type: 'neutral', label: '理性与感性交织' },
        '风风': { type: 'reinforce', label: '同元素强化' },
        '风土': { type: 'conflict', label: '风土相斥' },
        '土火': { type: 'support', label: '火生土' },
        '土水': { type: 'support', label: '土纳水' },
        '土风': { type: 'conflict', label: '土风相斥' },
        '土土': { type: 'reinforce', label: '同元素强化' }
    };

    var SPREAD_PAIRS = {
        three_card: [
            [0, 1, '过去→现在'], [1, 2, '现在→未来'], [0, 2, '过去→未来']
        ],
        relationship: [
            [0, 1, '你×对方'], [2, 3, '关系×阻碍'], [3, 4, '阻碍→结果'],
            [2, 4, '关系→结果'], [0, 2, '你×关系'], [1, 2, '对方×关系']
        ],
        celtic_cross: [
            [0, 1, '现状×阻碍'], [0, 2, '现状×根源'], [0, 3, '现状×过去'],
            [1, 5, '阻碍×未来'], [4, 9, '目标×结果'], [6, 7, '自我×环境'],
            [8, 9, '希望×结果'], [4, 5, '目标×未来'], [5, 9, '未来×结果']
        ],
        hexagram: [
            [0, 1, '过去→现在'], [1, 2, '现在→未来'], [3, 4, '原因×环境'],
            [5, 6, '对策→结果'], [0, 2, '过去→未来'], [3, 5, '原因→对策']
        ],
        two_choices: [
            [1, 2, '路径A→结果A'], [3, 4, '路径B→结果B'], [2, 4, '结果A×结果B'],
            [0, 1, '现状→路径A'], [0, 3, '现状→路径B']
        ],
        zodiac: [
            [0, 6, '自我↔合作'], [1, 7, '财富↔蜕变'], [2, 8, '沟通↔探索'],
            [3, 9, '家庭↔事业'], [4, 10, '创造↔社交'], [5, 11, '健康↔潜意识']
        ]
    };

    var DOMAIN_WORDS = {
        love: ['前任', '复合', '恋爱', '爱情', '感情', '婚姻', '结婚', '离婚', '暧昧', '分手',
            '出轨', '新欢', '表白', '暗恋', '喜欢', '心动', '伴侣', '对象', '对方',
            '男友', '女友', '老公', '老婆', '关系', '亲密', '约会', '异地',
            '想起', '想我', '在乎', '联系', '回来', '找我', '还爱', '爱我', '心里', '惦记'],
        career: ['工作', '事业', '职业', '跳槽', '公司', '老板', '同事', '升职', '创业',
            '项目', '面试', 'offer', '薪资', '收入', '客户', '合作', '团队', '业务',
            '学业', '考试', '考研', '论文', '毕业', '面试'],
        decision: ['该不该', '要不要', '选哪', '选择', '还是', '或者', '继续', '放弃',
            '留下', '离开', '值得', '纠结', '决定'],
        growth: ['自己', '人生', '方向', '目标', '改变', '成长', '意义', '状态',
            '内心', '为什么', '怎么走', '下一步']
    };

    var TIME_PATTERNS = [
        /未来\s*([一二三四五六七八九十\d]+)\s*(天|周|个?月|年)/,
        /(今年|明年|本月|下个月|下周|最近|近期|三个月|半年|一年)/,
        /(\d+)\s*(天|周|个月|月|年)/
    ];

    function normalizeText(value) {
        return String(value == null ? '' : value)
            .replace(/\s+/g, ' ')
            .replace(/[“”]/g, '"')
            .replace(/[‘’]/g, "'")
            .trim();
    }

    function countMatches(text, words) {
        var count = 0;
        words.forEach(function (word) {
            if (text.indexOf(word) !== -1) count++;
        });
        return count;
    }

    function detectDomains(text) {
        var loveScore = countMatches(text, DOMAIN_WORDS.love);
        // 仅有“他/她/对方”时不能直接判定为感情，但配合关系性动词可以。
        if (loveScore === 0 && /(他|她|对方|那个人|前任)/.test(text) &&
            /(想起|想我|在乎|联系|回来|找我|还爱|爱我|喜欢|复合|分手|新欢|暧昧|约会)/.test(text)) {
            loveScore = 1;
        }
        var scores = {
            love: loveScore,
            career: countMatches(text, DOMAIN_WORDS.career),
            decision: countMatches(text, DOMAIN_WORDS.decision),
            growth: countMatches(text, DOMAIN_WORDS.growth)
        };
        var ordered = Object.keys(scores).sort(function (a, b) {
            return scores[b] - scores[a];
        }).filter(function (key) {
            return scores[key] > 0;
        });
        return { primary: ordered[0] || 'general', all: ordered, scores: scores };
    }

    function detectIntent(text) {
        if (/(该不该|要不要|选哪|如何选择|怎么办|还是.*好)/.test(text)) return 'decide';
        if (/(会不会|能不能|有没有|是否|还会|还爱|多久|什么时候|未来|趋势|结果|可能性|几率)/.test(text)) return 'predict';
        if (/(为什么|怎么会|原因|是什么|意味着|到底怎么)/.test(text)) return 'understand';
        if (/(怎么样|如何|状态|发展|走向)/.test(text)) return 'assess';
        return 'assess';
    }

    function detectTimeHorizon(text) {
        for (var i = 0; i < TIME_PATTERNS.length; i++) {
            var match = text.match(TIME_PATTERNS[i]);
            if (match) return match[1] + (match[2] || '');
        }
        return '';
    }

    function splitSubQuestions(text) {
        var parts = text.split(/[？?；;]/).map(function (part) {
            return part.trim();
        }).filter(Boolean);
        if (parts.length <= 1) {
            var clauses = text.split(/[，,]/).map(function (part) {
                return part.trim();
            }).filter(function (part) {
                return /(吗|呢|是否|会不会|能不能|有没有|如何|为什么|多少|多久)/.test(part);
            });
            if (clauses.length > 1) parts = clauses;
        }
        var seen = {};
        return parts.filter(function (part) {
            if (part.length < 2 || seen[part]) return false;
            seen[part] = true;
            return true;
        }).slice(0, 4);
    }

    function analyzeQuestion(question, options) {
        var opts = options || {};
        var raw = normalizeText(question);
        var text = raw.toLowerCase();
        var domains = detectDomains(raw);
        var intent = detectIntent(raw);
        var timeHorizon = detectTimeHorizon(raw);
        var subQuestions = splitSubQuestions(raw);
        var cardCount = Number(opts.cardCount) || 0;
        var reversalCount = Number(opts.reversalCount) || 0;

        var score = 0;
        if (cardCount >= 7) score += 3;
        else if (cardCount >= 5) score += 1;
        if (subQuestions.length >= 2) score += 2;
        if (subQuestions.length >= 3) score += 1;
        if (raw.length > 40) score += 1;
        if (raw.length > 80) score += 1;
        if (domains.all.length >= 2) score += 1;
        if (reversalCount >= Math.ceil(cardCount / 2) && cardCount > 0) score += 1;
        if (/(到底|究竟|明确|实话|直接|已经|是不是|还有没有|几率|可能性)/.test(raw)) score += 1;

        var complexity = 'standard';
        if (cardCount <= 3 && score <= 1) complexity = 'simple';
        if (score >= 4 || cardCount >= 7) complexity = 'complex';
        if (cardCount === 0 && score <= 1) complexity = 'simple';

        var emotionalTone = 'neutral';
        if (/(难受|痛苦|焦虑|害怕|崩溃|纠结|失望|伤心|孤独|不安)/.test(raw)) emotionalTone = 'distressed';
        else if (/(希望|期待|开心|想复合|还爱|舍不得)/.test(raw)) emotionalTone = 'hopeful';

        return {
            raw: raw,
            normalized: text,
            domain: domains.primary,
            domains: domains.all,
            domainScores: domains.scores,
            intent: intent,
            timeHorizon: timeHorizon,
            coreQuestion: subQuestions[0] || raw,
            subQuestions: subQuestions.length ? subQuestions : (raw ? [raw] : []),
            complexity: complexity,
            depth: complexity,
            emotionalTone: emotionalTone,
            wantsClearAnswer: /(到底|究竟|明确|实话|直接|已经|是不是|还有没有|几率|可能性)/.test(raw),
            isBinary: /(会不会|能不能|有没有|是否|还有没有)/.test(raw),
            isBlank: raw.length === 0,
            score: score
        };
    }

    function isMajor(card) {
        return !!card && (!card.type || card.type === 'major');
    }

    function isMinor(card) {
        return !!card && card.type === 'minor';
    }

    function cardElement(card) {
        return (card && card.element) ? card.element : '';
    }

    function elementRelation(a, b) {
        if (!a || !b) return { type: 'neutral', label: '元素信息不足' };
        return ELEMENT_RELATIONS[a + b] || ELEMENT_RELATIONS[b + a] ||
            { type: 'neutral', label: '两种能量各自运作' };
    }

    function normalizeEntries(reading) {
        var cards = (reading && reading.cards) || [];
        var positions = (reading && reading.spreadDef && reading.spreadDef.positions) || [];
        return cards.map(function (entry, index) {
            var card = entry && entry.card ? entry.card : entry;
            var position = positions[index] || {};
            var positionName = entry && entry.position
                ? entry.position
                : (position.name || (cards.length === 1 ? '当下' : '第' + (index + 1) + '张'));
            return {
                index: index,
                card: card,
                orientation: (entry && entry.orientation) || '正位',
                position: positionName,
                positionDesc: (entry && entry.positionDesc) || position.description || '',
                layer: (entry && entry.layer) || position.layer || '',
                isReversed: (entry && entry.orientation) === '逆位'
            };
        }).filter(function (entry) {
            return !!entry.card;
        });
    }

    function countBy(list, keyFn) {
        var counts = {};
        list.forEach(function (item) {
            var key = keyFn(item);
            if (!key) return;
            counts[key] = (counts[key] || 0) + 1;
        });
        return counts;
    }

    function dominant(counts) {
        var max = 0;
        var key = '';
        Object.keys(counts).forEach(function (item) {
            if (counts[item] > max) {
                max = counts[item];
                key = item;
            }
        });
        return key || null;
    }

    function findSequences(numbers) {
        var sorted = numbers.slice().sort(function (a, b) { return a - b; });
        var runs = [];
        var current = [];
        sorted.forEach(function (num) {
            if (!current.length || num === current[current.length - 1] + 1) {
                current.push(num);
            } else if (current.indexOf(num) === -1) {
                if (current.length >= 3) runs.push(current.slice());
                current = [num];
            }
        });
        if (current.length >= 3) runs.push(current.slice());
        return runs;
    }

    function findRepeats(numbers) {
        var counts = {};
        var repeats = [];
        numbers.forEach(function (num) {
            counts[num] = (counts[num] || 0) + 1;
        });
        Object.keys(counts).forEach(function (num) {
            if (counts[num] > 1) repeats.push({ number: Number(num), count: counts[num] });
        });
        return repeats;
    }

    function buildPairs(entries, spreadId) {
        var config = SPREAD_PAIRS[spreadId] || [];
        var seen = {};
        var pairs = [];
        config.forEach(function (item) {
            var a = entries[item[0]];
            var b = entries[item[1]];
            if (!a || !b) return;
            var key = item[0] + '-' + item[1];
            if (seen[key]) return;
            seen[key] = true;
            pairs.push(buildPair(a, b, item[2], 'position'));
        });
        for (var i = 0; i < entries.length - 1; i++) {
            var key2 = i + '-' + (i + 1);
            if (seen[key2]) continue;
            seen[key2] = true;
            pairs.push(buildPair(entries[i], entries[i + 1], '相邻：' + entries[i].position + '→' + entries[i + 1].position, 'adjacent'));
        }
        return pairs;
    }

    function buildPair(a, b, label, kind) {
        var relation = elementRelation(cardElement(a.card), cardElement(b.card));
        var flags = [];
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
        if (a.card && b.card && a.card.id === b.card.id) flags.push('重复牌面');
        return {
            from: a.position,
            to: b.position,
            label: label,
            kind: kind,
            cards: [a.card.name, b.card.name],
            orientations: [a.orientation, b.orientation],
            elementRelation: relation.type,
            elementLabel: relation.label,
            flags: flags,
            tension: relation.type === 'conflict' || (a.orientation !== b.orientation && relation.type !== 'support')
        };
    }

    function analyzeSpread(reading) {
        var entries = normalizeEntries(reading);
        var spreadDef = (reading && reading.spreadDef) || {};
        var spreadId = (reading && reading.spreadId) || spreadDef.id || 'custom';
        var total = entries.length;
        var majors = entries.filter(function (e) { return isMajor(e.card); });
        var minors = entries.filter(function (e) { return isMinor(e.card); });
        var reversed = entries.filter(function (e) { return e.isReversed; });
        var suits = countBy(minors, function (e) { return e.card.suit; });
        var suitNames = ['wands', 'cups', 'swords', 'pentacles'];
        var elements = countBy(entries, function (e) { return cardElement(e.card); });
        var numbers = minors.map(function (e) { return Number(e.card.number) || 0; }).filter(function (n) { return n >= 1 && n <= 10; });
        var courts = minors.filter(function (e) { return Number(e.card.number) >= 11; });
        var layers = countBy(entries, function (e) { return e.layer; });
        var pairs = buildPairs(entries, spreadId);
        var sequences = findSequences(numbers);
        var repeats = findRepeats(numbers);

        var missingSuits = suitNames.filter(function (suit) { return !suits[suit]; });
        var missingElements = ['火', '水', '风', '土'].filter(function (el) { return !elements[el]; });
        var outcome = entries[total - 1] || null;

        var notable = [];
        if (total > 0) {
            var majorPct = Math.round(majors.length / total * 100);
            if (majorPct >= 50) notable.push('大阿卡纳占 ' + majorPct + '%，议题权重高，不只是日常小事');
            else if (majorPct === 0) notable.push('全部是小阿卡纳，议题更偏具体事务与可操作层面');
            var revPct = Math.round(reversed.length / total * 100);
            if (revPct >= 50) notable.push('逆位占 ' + revPct + '%，整体处于调整、内省或受阻状态');
            else if (revPct === 0) notable.push('没有逆位，能量表达相对直接');
            var domSuit = dominant(suits);
            if (domSuit) notable.push('主导花色：' + domSuit + '（' + suits[domSuit] + ' 张）');
            var domEl = dominant(elements);
            if (domEl) notable.push('主导元素：' + domEl + '（' + elements[domEl] + ' 张）');
            if (missingSuits.length && total >= 2) notable.push('缺失花色：' + missingSuits.join('、'));
            if (courts.length) notable.push('人物牌 ' + courts.length + ' 张，可能涉及具体的人或角色');
            if (repeats.length) {
                notable.push('重复数字：' + repeats.map(function (r) { return r.number + '×' + r.count; }).join('、'));
            }
            if (sequences.length) {
                notable.push('连续数字：' + sequences.map(function (s) { return s.join('→'); }).join('、'));
            }
            if (outcome) {
                notable.push('结果位：' + outcome.card.name + '（' + outcome.orientation + '）' +
                    (isMajor(outcome.card) ? '，是大牌' : ''));
            }
        }

        return {
            spreadId: spreadId,
            spreadName: (reading && reading.spreadName) || spreadDef.name || '牌阵',
            layoutType: spreadDef.layoutType || '',
            total: total,
            entries: entries,
            majors: majors.length,
            minors: minors.length,
            reversed: reversed.length,
            upright: total - reversed.length,
            suits: suits,
            elements: elements,
            numbers: numbers,
            courts: courts.length,
            layers: layers,
            dominantSuit: dominant(suits),
            dominantElement: dominant(elements),
            missingSuits: missingSuits,
            missingElements: missingElements,
            sequences: sequences,
            repeats: repeats,
            pairs: pairs,
            tensions: pairs.filter(function (pair) { return pair.tension; }),
            notable: notable,
            outcome: outcome ? { name: outcome.card.name, orientation: outcome.orientation, isMajor: isMajor(outcome.card) } : null
        };
    }

    function estimateTokens(text) {
        var value = String(text || '');
        if (!value) return 0;
        var chinese = (value.match(/[\u4e00-\u9fa5]/g) || []).length;
        var latin = (value.match(/[A-Za-z0-9_]+/g) || []).length;
        var rest = value.length - chinese;
        return Math.ceil(chinese / 1.6 + latin * 1.2 + rest / 3.2);
    }

    function summarizeForPrompt(analysis) {
        if (!analysis) return '';
        var lines = [];
        lines.push('牌阵：' + analysis.spreadName + '（共 ' + analysis.total + ' 张）');
        if (analysis.majors || analysis.minors) {
            lines.push('大阿卡纳 ' + analysis.majors + ' 张，小阿卡纳 ' + analysis.minors + ' 张；逆位 ' +
                analysis.reversed + ' 张，正位 ' + analysis.upright + ' 张。');
        }
        if (analysis.notable.length) {
            lines.push(analysis.notable.join('；') + '。');
        }
        return lines.join('\n');
    }

    global.TarotAnalysis = {
        version: 1,
        analyzeQuestion: analyzeQuestion,
        analyzeSpread: analyzeSpread,
        normalizeEntries: normalizeEntries,
        buildPairs: buildPairs,
        elementRelation: elementRelation,
        estimateTokens: estimateTokens,
        summarizeForPrompt: summarizeForPrompt,
        isMajor: isMajor,
        isMinor: isMinor,
        _spreadPairs: SPREAD_PAIRS
    };
})(window);
