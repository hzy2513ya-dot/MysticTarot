/*
 * TarotSession - 阅读会话、追问上下文、历史裁剪与 SSE 解析
 * 会话只保存在当前标签页的 sessionStorage；不写入 localStorage，
 * 避免把 AI 全文和用户问题长期留在设备上。
 */
(function (global) {
    'use strict';

    var PREFIX = 'tarot_reading_session_';
    var MAX_TURNS = 24;

    function now() {
        return new Date().toISOString();
    }

    function safeString(value) {
        return String(value == null ? '' : value);
    }

    function estimate(text) {
        return global.TarotAnalysis && global.TarotAnalysis.estimateTokens
            ? global.TarotAnalysis.estimateTokens(text)
            : Math.ceil(safeString(text).length / 1.6);
    }

    function create(reading, options) {
        var opts = options || {};
        var cards = (reading && reading.cards) || [];
        var positions = (reading && reading.spreadDef && reading.spreadDef.positions) || [];
        var normalized = cards.map(function (entry, index) {
            var card = entry && entry.card ? entry.card : entry;
            var position = positions[index] || {};
            return {
                id: card.id,
                name: card.name,
                orientation: (entry && entry.orientation) || '正位',
                position: (entry && entry.position) || position.name || (cards.length === 1 ? '当下' : '第' + (index + 1) + '张'),
                type: card.type || 'major',
                suit: card.suit || '',
                number: card.number || 0
            };
        });

        return {
            id: opts.id || ('reading_' + Date.now() + '_' + Math.floor(Math.random() * 1000)),
            createdAt: now(),
            updatedAt: now(),
            originalQuestion: safeString((reading && reading.question) || opts.question || ''),
            spreadId: (reading && reading.spreadId) || (reading && reading.spreadDef && reading.spreadDef.id) || 'single',
            spreadName: (reading && reading.spreadName) || (reading && reading.spreadDef && reading.spreadDef.name) || '占卜',
            cards: normalized,
            depth: opts.depth || 'standard',
            turns: [],
            lastVerdict: '',
            unresolved: [],
            corrections: [],
            historyId: opts.historyId || null,
            usage: null
        };
    }

    function key(id) {
        return PREFIX + id;
    }

    function save(session) {
        if (!session || !session.id) return false;
        try {
            session.updatedAt = now();
            sessionStorage.setItem(key(session.id), JSON.stringify(session));
            return true;
        } catch (e) {
            return false;
        }
    }

    function load(id) {
        if (!id) return null;
        try {
            var raw = sessionStorage.getItem(key(id));
            return raw ? JSON.parse(raw) : null;
        } catch (e) {
            return null;
        }
    }

    function clear(id) {
        try {
            sessionStorage.removeItem(key(id));
        } catch (e) {}
    }

    function addTurn(session, role, content) {
        if (!session) return session;
        var text = safeString(content).trim();
        if (!text) return session;
        session.turns.push({ role: role, content: text, at: now() });
        if (session.turns.length > MAX_TURNS) {
            session.turns = session.turns.slice(-MAX_TURNS);
        }
        session.updatedAt = now();
        return session;
    }

    function extractVerdict(text) {
        var value = safeString(text).replace(/\r\n/g, '\n').trim();
        if (!value) return '';
        var labeled = value.match(/(?:核心判断|核心诊断|判断)[：:]\s*([\s\S]{1,320}?)(?:\n\s*\n|\n(?=[【#0-9一二三四五六七八九十])|$)/);
        var result = '';
        if (labeled) {
            result = labeled[1];
        } else {
            var firstPara = value.split(/\n\s*\n/)[0] || value;
            result = firstPara;
        }
        result = result.replace(/^[#>*\-\s]+/, '')
            .replace(/\*\*/g, '')
            .replace(/\s+/g, ' ')
            .trim();
        if (result.length > 220) {
            var cut = result.slice(0, 220);
            var lastStop = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('！'), cut.lastIndexOf('？'));
            result = lastStop > 60 ? cut.slice(0, lastStop + 1) : cut + '…';
        }
        return result;
    }

    function setVerdict(session, text) {
        if (!session) return session;
        var verdict = extractVerdict(text);
        if (verdict) session.lastVerdict = verdict;
        return session;
    }

    function setUsage(session, usage) {
        if (!session || !usage) return session;
        session.usage = {
            promptTokens: usage.prompt_tokens || 0,
            completionTokens: usage.completion_tokens || 0,
            totalTokens: usage.total_tokens || 0
        };
        return session;
    }

    function compact(session, maxTokens) {
        if (!session) {
            return { originalQuestion: '', spreadName: '', cards: [], lastVerdict: '', unresolved: [], corrections: [], turns: [] };
        }
        var budget = Number(maxTokens) || 1800;
        var base = {
            originalQuestion: session.originalQuestion,
            spreadName: session.spreadName,
            cards: session.cards,
            lastVerdict: session.lastVerdict,
            unresolved: session.unresolved,
            corrections: session.corrections,
            turns: []
        };
        var used = estimate([
            base.originalQuestion,
            base.spreadName,
            base.lastVerdict,
            (base.unresolved || []).join(''),
            (base.corrections || []).join(''),
            (base.cards || []).map(function (c) { return c.name + c.orientation + c.position; }).join('')
        ].join('\n'));

        var turns = session.turns.slice();
        var picked = [];
        for (var i = turns.length - 1; i >= 0; i--) {
            var turn = turns[i];
            var cost = estimate(turn.content) + 8;
            if (picked.length >= 2 && used + cost > budget) break;
            picked.unshift(turn);
            used += cost;
        }
        base.turns = picked;
        return base;
    }

    function parseChunk(buffer, chunk) {
        var next = safeString(buffer) + safeString(chunk);
        var lines = next.split('\n');
        var rest = lines.pop() || '';
        var events = [];
        var done = false;

        lines.forEach(function (line) {
            var trimmed = line.replace(/\r$/, '').trim();
            if (!trimmed) return;
            if (trimmed.indexOf('data:') !== 0) return;
            var data = trimmed.slice(5).trim();
            if (!data) return;
            if (data === '[DONE]') {
                done = true;
                events.push({ type: 'done' });
                return;
            }
            try {
                events.push({ type: 'data', payload: JSON.parse(data) });
            } catch (e) {
                events.push({ type: 'malformed', raw: data });
            }
        });

        return { buffer: rest, events: events, done: done };
    }

    global.TarotSession = {
        version: 1,
        create: create,
        save: save,
        load: load,
        clear: clear,
        addTurn: addTurn,
        extractVerdict: extractVerdict,
        setVerdict: setVerdict,
        setUsage: setUsage,
        compact: compact,
        parseChunk: parseChunk,
        estimate: estimate
    };
})(window);
