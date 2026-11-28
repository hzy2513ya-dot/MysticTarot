(function () {
    'use strict';

    // ==================== 常量配置 ====================
    var CONFIG = {
        STORAGE_KEY: 'tarot_history',
        MAX_HISTORY: 50,
        REVERSE_PROBABILITY: 0.3,
        DEBOUNCE_DELAY: 300,
        CARD_ASPECT_RATIO: 2 / 3
    };

    function iconSvg(name) {
        var paths = {
            cards: '<rect x="6.5" y="3.5" width="11" height="16" rx="2"></rect><path d="m12 7.5 1.4 2.8 3.1.5-2.2 2.2.5 3.1-2.8-1.5-2.8 1.5.5-3.1-2.2-2.2 3.1-.5L12 7.5Z"></path>',
            spread: '<circle cx="12" cy="5" r="2"></circle><circle cx="6" cy="17" r="2"></circle><circle cx="18" cy="17" r="2"></circle><path d="m11 6.7-3.8 8.5M13 6.7l3.8 8.5M8 17h8"></path>',
            ai: '<rect x="4" y="7" width="16" height="11" rx="3"></rect><path d="M12 3v4M8 12h.01M16 12h.01M8.5 15h7"></path>',
            sparkle: '<path d="M12 3.5l1.6 5.1 5.2 1.6-5.2 1.6L12 17l-1.6-5.2-5.2-1.6 5.2-1.6L12 3.5Z"></path><path d="M19 16.5l.7 2.1 2.1.7-2.1.7-.7 2.1-.7-2.1-2.1-.7 2.1-.7.7-2.1Z"></path>',
            refresh: '<path d="M20 7v5h-5"></path><path d="M18.3 16a7 7 0 1 1 .7-8.3L20 12"></path>',
            share: '<path d="M12 15V3"></path><path d="m7.5 7.5 4.5-4.5 4.5 4.5"></path><path d="M5 13v6h14v-6"></path>',
            chat: '<path d="M5 5.5h14v10H9l-4 3v-13Z"></path><path d="M8.5 9h7M8.5 12h5"></path>',
            key: '<circle cx="8" cy="12" r="3.5"></circle><path d="M11.5 12H21M17 12v3M20 12v2"></path>',
            warning: '<path d="M12 3.5 21 20H3L12 3.5Z"></path><path d="M12 9v5M12 17h.01"></path>',
            check: '<path d="m5 12.5 4.2 4.2L19 7"></path>',
            save: '<path d="M5 4h12l2 2v14H5V4Z"></path><path d="M8 4v6h8V4M8 15h8"></path>',
            scroll: '<path d="M7 4h11v14.5a2.5 2.5 0 0 1-2.5 2.5H6"></path><path d="M7 4a2.5 2.5 0 0 0-2.5 2.5V17H7"></path><path d="M10 8h5M10 12h5M10 16h3"></path>',
            compass: '<circle cx="12" cy="12" r="8.5"></circle><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z"></path>',
            moon: '<path d="M19 15.5A8 8 0 0 1 8.5 5 8.3 8.3 0 1 0 19 15.5Z"></path>',
            info: '<circle cx="12" cy="12" r="8.5"></circle><path d="M12 10.5V16M12 8h.01"></path>'
        };
        return '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">' +
            (paths[name] || paths.cards) + '</svg>';
    }

    window.TarotUI = {
        icon: iconSvg,
        escapeHtml: escapeHtml
    };

    // ==================== 弹窗与键盘焦点管理 ====================
    var TarotModal = {
        _active: null,
        _previousFocus: null,
        _bodyOverflow: '',
        _scrollX: 0,
        _scrollY: 0,
        _focusableSelector: [
            'a[href]',
            'button:not([disabled])',
            'input:not([disabled])',
            'select:not([disabled])',
            'textarea:not([disabled])',
            '[tabindex]:not([tabindex="-1"])'
        ].join(','),

        _getDialog: function (overlay) {
            return overlay
                ? overlay.querySelector('[role="dialog"], .card-detail-modal, .ai-key-modal, .share-modal, .history-detail-modal, .onboarding-modal')
                : null;
        },

        _lockPage: function () {
            if (document.body.dataset.modalLock === 'true') return;
            this._scrollX = window.scrollX || window.pageXOffset || 0;
            this._scrollY = window.scrollY || window.pageYOffset || 0;
            this._bodyOverflow = document.body.style.overflow;
            document.body.dataset.modalLock = 'true';
            document.body.style.overflow = 'hidden';
        },

        _unlockPage: function () {
            if (document.body.dataset.modalLock !== 'true') return;
            var scrollX = this._scrollX;
            var scrollY = this._scrollY;
            var root = document.documentElement;
            var previousScrollBehavior = root.style.scrollBehavior;
            document.body.style.overflow = this._bodyOverflow;
            delete document.body.dataset.modalLock;
            root.style.scrollBehavior = 'auto';
            window.scrollTo(scrollX, scrollY);
            root.style.scrollBehavior = previousScrollBehavior;
        },

        focus: function (overlay) {
            if (!overlay) return;
            var dialog = this._getDialog(overlay);
            if (dialog) {
                dialog.setAttribute('role', 'dialog');
                dialog.setAttribute('aria-modal', 'true');
                if (!dialog.hasAttribute('tabindex')) dialog.setAttribute('tabindex', '-1');
            }
            var target = overlay.querySelector('[data-autofocus]') ||
                overlay.querySelector('[autofocus]') ||
                overlay.querySelector(this._focusableSelector) ||
                dialog;
            if (target) {
                window.requestAnimationFrame(function () {
                    target.focus({ preventScroll: true });
                });
            }
        },

        refresh: function (overlay) {
            if (!overlay) return;
            overlay.setAttribute('aria-hidden', 'false');
            this.focus(overlay);
        },

        open: function (overlay, options) {
            if (!overlay) return;
            var opts = options || {};
            if (this._active && this._active !== overlay) this.close(this._active);

            if (!overlay.dataset.modalBound) {
                var self = this;
                overlay.addEventListener('click', function (event) {
                    if (event.target === overlay) self.close(overlay);
                });
                overlay.dataset.modalBound = 'true';
            }

            this._active = overlay;
            this._previousFocus = document.activeElement;
            overlay.dataset.modalDismiss = opts.remove ? 'remove' : 'persist';
            overlay.inert = false;
            overlay.removeAttribute('inert');
            overlay.setAttribute('aria-hidden', 'false');
            overlay.classList.add('active');
            this._lockPage();
            this.focus(overlay);
        },

        close: function (overlay) {
            var target = overlay || this._active;
            if (!target) return;

            var shouldRemove = target.dataset.modalDismiss === 'remove';
            var wasActive = this._active === target;
            var previous = wasActive ? this._previousFocus : null;

            if (target.contains(document.activeElement)) {
                document.activeElement.blur();
                if (previous && previous.isConnected) {
                    previous.focus({ preventScroll: true });
                }
            }

            target.inert = true;
            target.setAttribute('inert', '');
            target.classList.remove('active');
            target.setAttribute('aria-hidden', 'true');

            if (wasActive) {
                this._active = null;
                this._unlockPage();
                this._previousFocus = null;
            }

            if (shouldRemove && target.isConnected) {
                window.setTimeout(function () {
                    if (target.isConnected) target.remove();
                }, 180);
            }
        },

        handleKeydown: function (event) {
            var overlay = this._active;
            if (!overlay || !overlay.isConnected) return;

            if (event.key === 'Escape') {
                event.preventDefault();
                this.close(overlay);
                return;
            }

            if (event.key !== 'Tab') return;
            var focusable = Array.prototype.filter.call(
                overlay.querySelectorAll(this._focusableSelector),
                function (element) {
                    return element.offsetWidth > 0 || element.offsetHeight > 0;
                }
            );
            if (focusable.length === 0) {
                event.preventDefault();
                var dialog = this._getDialog(overlay);
                if (dialog) dialog.focus({ preventScroll: true });
                return;
            }

            var first = focusable[0];
            var last = focusable[focusable.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        }
    };

    document.addEventListener('keydown', function (event) {
        TarotModal.handleKeydown(event);
    });

    window.TarotModal = TarotModal;

    // ==================== 花色定义 ====================
    var SUITS = {
        wands:    { name: '权杖', en: 'Wands',    element: '火', color: '#d8b46a', bg: '#451a03', symbol: '', icon: 'wand' },
        cups:     { name: '圣杯', en: 'Cups',     element: '水', color: '#d8b46a', bg: '#0c1929', symbol: '', icon: 'cup' },
        swords:   { name: '宝剑', en: 'Swords',   element: '风', color: '#d8b46a', bg: '#1a1030', symbol: '', icon: 'sword' },
        pentacles:{ name: '星币', en: 'Pentacles',element: '土', color: '#d8b46a', bg: '#052e16', symbol: '', icon: 'pentacle' }
    };

    var COURT_RANKS = ['侍从', '骑士', '皇后', '国王'];

    // ==================== 22张大阿卡纳数据模型 ====================
    var majorArcana = [
        { id: 0,  roman: '0',   name: '愚者',     meaning: '新的开始，天真冒险。放下顾虑，勇敢踏出第一步。',       reverse: '鲁莽冲动，逃避责任。三思而后行。',               element: '风', planet: '天王星', advice: '今天做一件从未尝试过的小事。' },
        { id: 1,  roman: 'I',   name: '魔术师',   meaning: '创造力爆发，资源齐聚。你拥有实现目标的所有条件。',     reverse: '欺骗操纵，才能被埋没。警惕花言巧语。',             element: '风', planet: '水星',   advice: '大胆说出你的想法。' },
        { id: 2,  roman: 'II',  name: '女祭司',   meaning: '安静内省，直觉指引。答案不在外界，在你心中。',         reverse: '压抑直觉，信息不透明。再等一等。',                 element: '水', planet: '月亮',   advice: '独处片刻，聆听内心。' },
        { id: 3,  roman: 'III', name: '皇后',     meaning: '丰盛孕育，温柔力量。爱与美围绕着你。',                 reverse: '过度依赖，缺乏自律。找回自己的重心。',             element: '土', planet: '金星',   advice: '照顾自己，享受生活的美好。' },
        { id: 4,  roman: 'IV',  name: '皇帝',     meaning: '秩序坚定，掌控局面。建立规则，脚踏实地。',             reverse: '专制固执，控制欲强。学会放手。',                   element: '火', planet: '火星',   advice: '做决定时依赖逻辑而非情绪。' },
        { id: 5,  roman: 'V',   name: '教皇',     meaning: '传统指引，精神导师。寻求帮助或遵循规则。',             reverse: '挑战权威，找到自己的路。',                         element: '土', planet: '木星',   advice: '向有经验的人请教。' },
        { id: 6,  roman: 'VI',  name: '恋人',     meaning: '选择与吸引，关系升温。重要的抉择带来成长。',           reverse: '分离矛盾，价值观冲突。',                           element: '风', planet: '水星',   advice: '相信你的心，而不是外界的期待。' },
        { id: 7,  roman: 'VII', name: '战车',     meaning: '意志力胜利，冲突化解。保持方向，别被干扰。',           reverse: '失控横冲直撞，先停一下。',                         element: '水', planet: '月亮',   advice: '今天不要轻易妥协。' },
        { id: 8,  roman: 'VIII',name: '力量',     meaning: '以柔克刚，驯服内在野兽。耐心比蛮力更有效。',           reverse: '软弱不安，找回内在力量。',                         element: '火', planet: '太阳',   advice: '用温柔的方式解决问题。' },
        { id: 9,  roman: 'IX',  name: '隐士',     meaning: '内省独处，寻找内在之光。暂时退隐思考。',               reverse: '孤独偏执，需要社交。',                             element: '土', planet: '天王星', advice: '给自己一段安静的时光。' },
        { id: 10, roman: 'X',   name: '命运之轮', meaning: '转折变化，因果循环。顺势而为。',                       reverse: '厄运反复，不再抗拒。',                             element: '火', planet: '木星',   advice: '接受改变，它会带来惊喜。' },
        { id: 11, roman: 'XI',  name: '正义',     meaning: '因果平衡，诚实公正。做出公平的决定。',                 reverse: '不公推卸责任，诚实面对。',                         element: '风', planet: '金星',   advice: '如实面对自己的内心。' },
        { id: 12, roman: 'XII', name: '倒吊人',   meaning: '牺牲视角，换位思考。暂时忍耐。',                       reverse: '挣扎无果，顺其自然。',                             element: '水', planet: '海王星', advice: '换个角度看问题。' },
        { id: 13, roman: 'XIII',name: '死神',     meaning: '结束新生，放下旧模式。旧的不去新的不来。',             reverse: '抗拒改变，拖延痛苦。',                             element: '水', planet: '冥王星', advice: '勇敢告别不再适合的事物。' },
        { id: 14, roman: 'XIV', name: '节制',     meaning: '平衡调和，中庸之道。寻找中间点。',                     reverse: '失衡极端，回归平和。',                             element: '火', planet: '木星',   advice: '找到生活节奏的平衡点。' },
        { id: 15, roman: 'XV',  name: '恶魔',     meaning: '束缚执念，物质沉迷。审视你的枷锁。',                   reverse: '挣脱解脱，自由将至。',                             element: '土', planet: '土星',   advice: '检查被什么困住了。' },
        { id: 16, roman: 'XVI', name: '高塔',     meaning: '突变冲击，旧有崩塌。重建的时刻。',                     reverse: '压制灾难，小心应对。',                             element: '火', planet: '火星',   advice: '接受变化，它带来新生。' },
        { id: 17, roman: 'XVII',name: '星星',     meaning: '希望疗愈，重拾信心。相信美好。',                       reverse: '失望消极，希望犹在。',                             element: '风', planet: '天王星', advice: '保持乐观，好事将近。' },
        { id: 18, roman: 'XVIII',name:'月亮',     meaning: '不安幻想，混乱迷惑。相信直觉。',                       reverse: '看清真相，不再恐惧。',                             element: '水', planet: '月亮',   advice: '你的直觉比你想的更准。' },
        { id: 19, roman: 'XIX', name: '太阳',     meaning: '成功喜悦，光明活力。一切顺利。',                       reverse: '推迟成功，保持积极。',                             element: '火', planet: '太阳',   advice: '拥抱生活中的小快乐。' },
        { id: 20, roman: 'XX',  name: '审判',     meaning: '重生觉醒，召唤回顾。做出重要决定。',                   reverse: '犹豫自责，原谅自己。',                             element: '水', planet: '冥王星', advice: '过去的选择成就了现在的你。' },
        { id: 21, roman: 'XXI', name: '世界',     meaning: '完成圆满，成就旅途。目标达成。',                       reverse: '功亏一篑，差最后一步。',                           element: '土', planet: '土星',   advice: '你已经准备好迎接新的开始。' }
    ];

    // ==================== 构建56张小阿卡纳 ====================
    function buildMinorArcana() {
        var cards = [];
        var suitKeys = ['wands', 'cups', 'swords', 'pentacles'];
        var id = 22;

        suitKeys.forEach(function (key) {
            var suit = SUITS[key];

            for (var num = 1; num <= 10; num++) {
                var numLabel = num === 1 ? 'Ace' : String(num);
                var meaningKey = num === 1 ? 'ace' : 'pip';
                cards.push({
                    id: id++,
                    type: 'minor',
                    suit: key,
                    suitName: suit.name,
                    number: num,
                    label: numLabel,
                    name: suit.name + ' ' + numLabel,
                    element: suit.element,
                    color: suit.color,
                    bg: suit.bg,
                    symbol: suit.symbol,
                    icon: suit.icon,
                    meaning: getMinorMeaning(key, num, false),
                    reverse: getMinorMeaning(key, num, true),
                    advice: getMinorAdvice(key, num),
                    planet: '',
                    roman: ''
                });
            }

            COURT_RANKS.forEach(function (rank, ri) {
                cards.push({
                    id: id++,
                    type: 'minor',
                    suit: key,
                    suitName: suit.name,
                    number: 11 + ri,
                    label: rank,
                    name: suit.name + ' ' + rank,
                    element: suit.element,
                    color: suit.color,
                    bg: suit.bg,
                    symbol: suit.symbol,
                    icon: suit.icon,
                    meaning: getCourtMeaning(key, rank, false),
                    reverse: getCourtMeaning(key, rank, true),
                    advice: getCourtAdvice(key, rank),
                    planet: '',
                    roman: ''
                });
            });
        });

        return cards;
    }

    function getMinorMeaning(suit, num, reversed) {
        var meanings = {
            wands: [
                '新的灵感与创造力迸发，勇敢开启新计划。',
                '规划未来，确立方向，保持远见。',
                '事业拓展，合作顺利，放眼远方。',
                '庆祝成就，稳固基础，享受成果。',
                '竞争与挑战，激发斗志，突破自我。',
                '胜利在望，获得认可，自信前行。',
                '坚守立场，捍卫信念，不畏压力。',
                '快速行动，消息传来，把握时机。',
                '疲惫防御，坚持到底，即将突破。',
                '负担过重，学会放下，寻求支持。'
            ],
            cups: [
                '情感丰盈，新的恋情或友谊萌芽。',
                '深度连接，灵魂伴侣，相互理解。',
                '欢聚庆祝，分享喜悦，友情升华。',
                '沉思内省，重新评估，寻找意义。',
                '遗憾失落，放下过去，向前看。',
                '怀旧回忆，纯真时光，重拾初心。',
                '幻想选择，脚踏实地，明确目标。',
                '离开寻找，追寻更高理想。',
                '愿望成真，满足幸福，感恩当下。',
                '家庭和谐，情感圆满，内心平静。'
            ],
            swords: [
                '清晰思维，真理浮现，果断决策。',
                '僵局抉择，聆听直觉，打破平衡。',
                '心碎悲伤，接受痛苦，开始疗愈。',
                '休息恢复，静心冥想，积蓄力量。',
                '冲突失败，吸取教训，放下骄傲。',
                '过渡前行，放下包袱，迎接平静。',
                '策略计谋，灵活应变，暗中行动。',
                '束缚限制，改变视角，寻求自由。',
                '焦虑噩梦，面对恐惧，寻求光明。',
                '终结结束，彻底放下，重新开始。'
            ],
            pentacles: [
                '物质机遇，新的投资或事业开端。',
                '平衡兼顾，灵活适应，管理资源。',
                '技能精进，团队合作，品质至上。',
                '节俭守财，控制支出，稳固安全。',
                '困境求助，接受援助，共渡难关。',
                '慷慨分享，给予收获，善有善报。',
                '耐心等待，长期投入，静待花开。',
                '勤奋专注，精益求精，技艺提升。',
                '自给自足，独立成就，享受果实。',
                '财富传承，家族繁荣，长久基业。'
            ]
        };

        var reversedMeanings = {
            wands: [
                '创意受阻，拖延犹豫，错失良机。',
                '方向迷失，计划混乱，重新规划。',
                '合作受阻，视野狭窄，回归当下。',
                '根基不稳，过度庆祝，乐极生悲。',
                '恶性竞争，内耗冲突，寻求和解。',
                '虚荣自负，不被认可，谦逊自省。',
                '放弃立场，失去信心，重新振作。',
                '行动迟缓，消息延误，耐心等待。',
                '精疲力竭，放弃边缘，寻求帮助。',
                '过度承担，不懂拒绝，学会说不。'
            ],
            cups: [
                '情感封闭，压抑感受，敞开心扉。',
                '关系失衡，沟通不畅，坦诚表达。',
                '过度放纵，社交疲惫，适度收敛。',
                '冷漠退缩，错失机会，重新参与。',
                '沉溺过去，无法释怀，寻求帮助。',
                '逃避现实，沉溺幻想，活在当下。',
                '迷失幻想，不切实际，回归现实。',
                '逃避问题，不敢面对，勇敢留下。',
                '贪心不足，不知满足，珍惜已有。',
                '家庭不和，情感疏离，主动沟通。'
            ],
            swords: [
                '思维混乱，真相被掩，保持清醒。',
                '错误抉择，信息不足，多方求证。',
                '过度悲伤，无法释怀，寻求支持。',
                '焦躁不安，无法休息，强制暂停。',
                '屈辱失败，一蹶不振，重新站起。',
                '沉溺过去，拒绝前行，放下执念。',
                '诡计暴露，失信于人，诚实面对。',
                '自我设限，恐惧自由，突破心墙。',
                '恐惧消散，噩梦结束，迎来曙光。',
                '无法终结，反复纠缠，彻底了断。'
            ],
            pentacles: [
                '错失机会，投资失利，谨慎评估。',
                '失衡混乱，管理不善，重新整理。',
                '敷衍了事，质量下降，精益求精。',
                '过度吝啬，恐惧失去，适度消费。',
                '拒绝帮助，孤立无援，敞开心扉。',
                '自私吝啬，不愿分享，学会给予。',
                '急功近利，缺乏耐心，放慢脚步。',
                '粗心大意，技艺退步，专注提升。',
                '依赖他人，缺乏独立，自力更生。',
                '家族纷争，遗产问题，公平处理。'
            ]
        };

        var idx = num - 1;
        return reversed ? reversedMeanings[suit][idx] : meanings[suit][idx];
    }

    function getMinorAdvice(suit, num) {
        var advices = {
            wands:    ['大胆开始新项目。', '写下你的长远目标。', '拓展你的社交圈。', '与亲友分享你的成就。', '迎接挑战，不要退缩。', '相信自己的能力。', '坚持你的原则。', '快速响应变化。', '适当休息，恢复精力。', '学会委派任务。'],
            cups:     ['敞开心扉迎接爱。', '珍惜重要的人。', '与朋友共度时光。', '给自己思考的空间。', '放下过去的遗憾。', '回忆美好时光。', '做出实际的选择。', '追寻内心的召唤。', '感恩生活中的美好。', '与家人共度时光。'],
            swords:   ['理清你的思路。', '做出艰难的决定。', '允许自己悲伤。', '给自己放个假。', '从失败中学习。', '放下不必要的负担。', '保持灵活应变。', '换个角度看问题。', '面对你的恐惧。', '结束该结束的事。'],
            pentacles:['抓住眼前的机遇。', '平衡工作与生活。', '专注提升技能。', '审视你的开支。', '不要害怕求助。', '分享你的资源。', '保持耐心等待。', '专注于细节。', '享受劳动的果实。', '为未来做规划。']
        };
        return advices[suit][num - 1];
    }

    function getCourtMeaning(suit, rank, reversed) {
        var courtMeanings = {
            wands:    { '侍从': ['探索热情，发现新兴趣。', '缺乏方向，三分钟热度。'], '骑士': ['冒险进取，追逐梦想。', '鲁莽冲动，半途而废。'], '皇后': ['自信魅力，温暖领导。', '控制欲强，嫉妒心重。'], '国王': ['远见领袖，激励他人。', '独裁专横，好高骛远。'] },
            cups:     { '侍从': ['直觉敏锐，创意涌现。', '情感幼稚，逃避现实。'], '骑士': ['浪漫追求，理想主义。', '情绪化，不切实际。'], '皇后': ['同理关怀，心灵疗愈。', '过度依赖，情绪绑架。'], '国王': ['情感成熟，宽容智慧。', '情感压抑，冷漠疏离。'] },
            swords:   { '侍从': ['求知若渴，善于沟通。', '八卦多嘴，言多必失。'], '骑士': ['果断行动，追求真理。', '冲动好斗，不计后果。'], '皇后': ['独立睿智，清晰判断。', '苛刻冷漠，孤芳自赏。'], '国王': ['权威公正，理性决策。', '冷酷无情，滥用权力。'] },
            pentacles: { '侍从': ['踏实学习，务实进取。', '懒散拖延，缺乏动力。'], '骑士': ['勤奋可靠，稳步前行。', '固执保守，不思变通。'], '皇后': ['滋养培育，务实关怀。', '物质至上，缺乏灵性。'], '国王': ['财富管理，稳健成功。', '贪婪吝啬，唯利是图。'] }
        };
        return reversed ? courtMeanings[suit][rank][1] : courtMeanings[suit][rank][0];
    }

    function getCourtAdvice(suit, rank) {
        var advices = {
            wands:    { '侍从': '尝试一件新事物。', '骑士': '勇敢追逐你的目标。', '皇后': '用热情感染身边的人。', '国王': '为团队指明方向。' },
            cups:     { '侍从': '相信你的直觉。', '骑士': '追随你的心。', '皇后': '关心身边人的感受。', '国王': '用智慧化解情绪。' },
            swords:   { '侍从': '多学习多思考。', '骑士': '果断采取行动。', '皇后': '保持独立思考。', '国王': '做出公正的判断。' },
            pentacles: { '侍从': '脚踏实地学习。', '骑士': '坚持你的计划。', '皇后': '照顾好自己的身体。', '国王': '稳健管理你的资源。' }
        };
        return advices[suit][rank];
    }

    var minorArcana = buildMinorArcana();

    // ==================== 完整78张牌组 ====================
    function getFullDeck() {
        return majorArcana.concat(minorArcana);
    }

    window.getFullDeck = getFullDeck;
    window.majorArcana = majorArcana;
    window.minorArcana = minorArcana;

    // ==================== SVG 卡面渲染引擎 ====================
    var CardRenderer = {
        _cache: {},

        renderMajor: function (card) {
            var color = '#d8b46a';
            var bg = '#17131f';

            return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 300" width="100%" height="100%">' +
                '<defs><linearGradient id="bg' + card.id + '" x1="0%" y1="0%" x2="100%" y2="100%">' +
                '<stop offset="0%" stop-color="' + bg + '"/><stop offset="100%" stop-color="#08070d"/>' +
                '</linearGradient></defs>' +
                '<rect width="200" height="300" rx="12" fill="url(#bg' + card.id + ')"/>' +
                '<rect x="8" y="8" width="184" height="284" rx="8" fill="none" stroke="' + color + '" stroke-width="1.5" opacity="0.6"/>' +
                '<rect x="14" y="14" width="172" height="272" rx="6" fill="none" stroke="' + color + '" stroke-width="0.5" opacity="0.3"/>' +
                '<text x="100" y="42" text-anchor="middle" fill="' + color + '" font-size="14" font-weight="bold" opacity="0.8">' + card.roman + '</text>' +
                '<path d="M100 112l11 32 32 11-32 11-11 32-11-32-32-11 32-11 11-32Z" fill="none" stroke="' + color + '" stroke-width="1.6" opacity="0.9"/>' +
                '<circle cx="100" cy="155" r="52" fill="none" stroke="' + color + '" stroke-width="0.8" opacity="0.3"/>' +
                '<circle cx="100" cy="155" r="62" fill="none" stroke="' + color + '" stroke-width="0.5" opacity="0.16"/>' +
                '<circle cx="100" cy="155" r="5" fill="' + color + '" opacity="0.75"/>' +
                '<text x="100" y="270" text-anchor="middle" fill="' + color + '" font-size="13" font-weight="bold">' + card.name + '</text>' +
                '</svg>';
        },

        renderMinor: function (card) {
            var color = card.color;
            var bg = card.bg;
            var symbols = this._buildSuitSymbols(card.icon, card.number, color);

            return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 300" width="100%" height="100%">' +
                '<defs><linearGradient id="bg' + card.id + '" x1="0%" y1="0%" x2="100%" y2="100%">' +
                '<stop offset="0%" stop-color="' + bg + '"/><stop offset="100%" stop-color="#08070d"/>' +
                '</linearGradient></defs>' +
                '<rect width="200" height="300" rx="12" fill="url(#bg' + card.id + ')"/>' +
                '<rect x="8" y="8" width="184" height="284" rx="8" fill="none" stroke="' + color + '" stroke-width="1.5" opacity="0.6"/>' +
                '<rect x="14" y="14" width="172" height="272" rx="6" fill="none" stroke="' + color + '" stroke-width="0.5" opacity="0.3"/>' +
                '<text x="100" y="40" text-anchor="middle" fill="' + color + '" font-size="13" font-weight="bold" opacity="0.8">' + card.label + '</text>' +
                symbols +
                '<text x="100" y="272" text-anchor="middle" fill="' + color + '" font-size="11" font-weight="bold">' + card.suitName + '</text>' +
                '</svg>';
        },

        _buildSuitSymbols: function (icon, number, color) {
            var paths = {
                wand:     '<rect x="-3" y="-20" width="6" height="40" rx="2" fill="' + color + '" opacity="0.9"/>' +
                          '<circle cx="0" cy="-20" r="5" fill="' + color + '" opacity="0.7"/>',
                cup:      '<path d="M-20 -14 L20 -14 L15 14 Q0 24 -15 14 Z" fill="none" stroke="' + color + '" stroke-width="2.5" opacity="0.9"/>' +
                          '<ellipse cx="0" cy="-14" rx="20" ry="5" fill="none" stroke="' + color + '" stroke-width="2" opacity="0.7"/>',
                sword:    '<line x1="0" y1="-16" x2="0" y2="16" stroke="' + color + '" stroke-width="2.5" opacity="0.9"/>' +
                          '<line x1="-14" y1="-4" x2="14" y2="-4" stroke="' + color + '" stroke-width="2" opacity="0.7"/>' +
                          '<line x1="0" y1="-16" x2="-14" y2="-4" stroke="' + color + '" stroke-width="1.5" opacity="0.6"/>' +
                          '<line x1="0" y1="-16" x2="14" y2="-4" stroke="' + color + '" stroke-width="1.5" opacity="0.6"/>',
                pentacle: '<circle cx="0" cy="0" r="16" fill="none" stroke="' + color + '" stroke-width="2.5" opacity="0.9"/>' +
                          '<circle cx="0" cy="0" r="4" fill="' + color + '" opacity="0.6"/>'
            };

            var symbolSvg = paths[icon] || paths.pentacle;
            var result = '';
            var positions;

            if (number <= 10) {
                positions = this._getPipPositions(number);
            } else {
                positions = this._getCourtPositions(number - 10);
            }

            positions.forEach(function (pos) {
                result += '<g transform="translate(' + pos.x + ', ' + pos.y + ') scale(0.9)">' + symbolSvg + '</g>';
            });

            return result;
        },

        _getPipPositions: function (num) {
            var cx = 100, cy = 155;
            var positions = {
                1:  [{ x: cx, y: cy }],
                2:  [{ x: cx, y: cy - 35 }, { x: cx, y: cy + 35 }],
                3:  [{ x: cx, y: cy - 40 }, { x: cx, y: cy }, { x: cx, y: cy + 40 }],
                4:  [{ x: cx - 25, y: cy - 35 }, { x: cx + 25, y: cy - 35 }, { x: cx - 25, y: cy + 35 }, { x: cx + 25, y: cy + 35 }],
                5:  [{ x: cx - 25, y: cy - 35 }, { x: cx + 25, y: cy - 35 }, { x: cx, y: cy }, { x: cx - 25, y: cy + 35 }, { x: cx + 25, y: cy + 35 }],
                6:  [{ x: cx - 25, y: cy - 40 }, { x: cx + 25, y: cy - 40 }, { x: cx - 25, y: cy }, { x: cx + 25, y: cy }, { x: cx - 25, y: cy + 40 }, { x: cx + 25, y: cy + 40 }],
                7:  [{ x: cx - 25, y: cy - 45 }, { x: cx + 25, y: cy - 45 }, { x: cx, y: cy - 15 }, { x: cx - 25, y: cy + 5 }, { x: cx + 25, y: cy + 5 }, { x: cx - 25, y: cy + 45 }, { x: cx + 25, y: cy + 45 }],
                8:  [{ x: cx - 25, y: cy - 45 }, { x: cx + 25, y: cy - 45 }, { x: cx - 25, y: cy - 15 }, { x: cx + 25, y: cy - 15 }, { x: cx - 25, y: cy + 15 }, { x: cx + 25, y: cy + 15 }, { x: cx - 25, y: cy + 45 }, { x: cx + 25, y: cy + 45 }],
                9:  [{ x: cx - 25, y: cy - 50 }, { x: cx + 25, y: cy - 50 }, { x: cx - 25, y: cy - 20 }, { x: cx + 25, y: cy - 20 }, { x: cx, y: cy }, { x: cx - 25, y: cy + 20 }, { x: cx + 25, y: cy + 20 }, { x: cx - 25, y: cy + 50 }, { x: cx + 25, y: cy + 50 }],
                10: [{ x: cx - 25, y: cy - 50 }, { x: cx + 25, y: cy - 50 }, { x: cx - 25, y: cy - 25 }, { x: cx + 25, y: cy - 25 }, { x: cx - 25, y: cy }, { x: cx + 25, y: cy }, { x: cx - 25, y: cy + 25 }, { x: cx + 25, y: cy + 25 }, { x: cx - 25, y: cy + 50 }, { x: cx + 25, y: cy + 50 }]
            };
            return positions[num] || positions[1];
        },

        _getCourtPositions: function (idx) {
            var cx = 100, cy = 155;
            return [{ x: cx, y: cy }];
        },

        render: function (card) {
            if (this._cache[card.id]) {
                return this._cache[card.id];
            }
            var svg = card.type === 'minor' ? this.renderMinor(card) : this.renderMajor(card);
            this._cache[card.id] = svg;
            return svg;
        },

        toDataUri: function (card) {
            var svg = this.render(card);
            var base64 = btoa(unescape(encodeURIComponent(svg)));
            return 'data:image/svg+xml;base64,' + base64;
        }
    };

    // ==================== 图案预加载器 ====================
    var TAROT_IMAGE_BASE = (function () {
        var fallback = (window.location.pathname.indexOf('/pages/') !== -1 ? '../' : '') + 'assets/tarot/rws/';
        try {
            if (document.currentScript && document.currentScript.src) {
                return new URL('assets/tarot/rws/', document.currentScript.src).href;
            }
        } catch (e) {}
        return fallback;
    })();

    var SUIT_IMAGE_PREFIXES = {
        wands: 'wa',
        cups: 'cu',
        swords: 'sw',
        pentacles: 'pe'
    };
    var RANK_IMAGE_CODES = ['', 'ac', '02', '03', '04', '05', '06', '07', '08', '09', '10', 'pa', 'kn', 'qu', 'ki'];

    function getCardImageUri(card) {
        if (!card) return '';
        if (!card.type || card.type === 'major') {
            var majorId = String(card.id);
            if (majorId.length < 2) majorId = '0' + majorId;
            return TAROT_IMAGE_BASE + 'ar' + majorId + '.jpg';
        }
        var prefix = SUIT_IMAGE_PREFIXES[card.suit] || 'pe';
        var rank = RANK_IMAGE_CODES[card.number] || 'ac';
        return TAROT_IMAGE_BASE + prefix + rank + '.jpg';
    }

    var ImagePreloader = {
        _loaded: {},
        _loading: false,
        _queue: [],
        _onComplete: null,
        _cardsById: null,

        preloadAll: function (onProgress) {
            var self = this;
            var deck = getFullDeck();
            var total = deck.length;
            var loaded = 0;

            deck.forEach(function (card) {
                var uri = getCardImageUri(card);
                var fallbackUri = CardRenderer.toDataUri(card);
                var img = new Image();
                img.onload = function () {
                    self._loaded[card.id] = uri;
                    loaded++;
                    if (onProgress) {
                        onProgress(loaded, total);
                    }
                };
                img.onerror = function () {
                    self._loaded[card.id] = fallbackUri;
                    loaded++;
                    if (onProgress) {
                        onProgress(loaded, total);
                    }
                };
                img.src = uri;
            });
        },

        getUri: function (card) {
            if (this._loaded[card.id]) {
                return this._loaded[card.id];
            }
            return getCardImageUri(card);
        },

        fallbackToSvg: function (img, cardId) {
            if (!img || img.getAttribute('data-card-fallback') === 'true') return;
            if (!this._cardsById) {
                this._cardsById = {};
                getFullDeck().forEach(function (card) {
                    ImagePreloader._cardsById[card.id] = card;
                });
            }
            var card = this._cardsById[cardId];
            if (!card) return;
            img.setAttribute('data-card-fallback', 'true');
            img.onerror = null;
            img.src = CardRenderer.toDataUri(card);
        }
    };

    window.ImagePreloader = ImagePreloader;
    window.CardRenderer = CardRenderer;
    window.getCardImageUri = getCardImageUri;

    // ==================== 结果页减法：一句核心 + 三条行动 + 一个问题 ====================
    var ReadingSummary = {
        _escape: function (value) {
            return String(value || '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        },

        _sentence: function (text, maxLength) {
            var value = String(text || '').replace(/\s+/g, ' ').trim();
            if (!value) return '';
            var match = value.match(/^(.+?[。！？!?])/);
            var sentence = match ? match[1] : value;
            var limit = maxLength || 96;
            if (sentence.length > limit) {
                sentence = sentence.slice(0, limit).replace(/[，、；：,;:\s]+$/, '') + '…';
            }
            return sentence;
        },

        _positionName: function (entry, index, total) {
            if (entry.position) return entry.position;
            if (total === 1) return '当下';
            if (index === 0) return '起点';
            if (index === total - 1) return '落点';
            return '过程';
        },

        _meaning: function (entry) {
            return entry.meaning || (entry.orientation === '逆位' ? entry.card.reverse : entry.card.meaning);
        },

        _storyCore: function (entries) {
            if (entries.length === 1) {
                return '此刻的核心是：' + this._sentence(this._meaning(entries[0]), 82);
            }

            var first = entries[0];
            var middle = entries[Math.floor((entries.length - 1) / 2)];
            var last = entries[entries.length - 1];
            var firstPos = this._positionName(first, 0, entries.length);
            var lastPos = this._positionName(last, entries.length - 1, entries.length);
            var core;

            if (entries.length === 2) {
                core = '故事从「' + firstPos + '」的' + first.card.name + '走向「' + lastPos + '」的' +
                    last.card.name + '，真正要看见的是：' + this._sentence(this._meaning(last), 72);
            } else {
                var middlePos = this._positionName(middle, Math.floor((entries.length - 1) / 2), entries.length);
                core = '故事从「' + firstPos + '」的' + first.card.name + '出发，经过「' + middlePos + '」的' +
                    middle.card.name + '，最终落在「' + lastPos + '」的' + last.card.name + '：' +
                    this._sentence(this._meaning(last), 72);
            }

            return core;
        },

        _contextAction: function (question) {
            var q = String(question || '');
            if (/工作|事业|职业|跳槽|公司|老板|同事|升职/.test(q)) {
                return '把问题改写成下周要验证的一个工作假设，只安排一项能获得真实反馈的行动。';
            }
            if (/爱|情|恋|婚|对象|TA|他|她|喜欢/.test(q)) {
                return '用一句不指责对方的话，直接说出你的需要和边界，再观察对方如何回应。';
            }
            if (/选择|决定|选|还是|或者|A|B/.test(q)) {
                return '给两个选项各写一个最坏后果，选择你更愿意承担的那个，并设 72 小时验证期。';
            }
            if (/成长|自己|人生|方向|目标|改变|未来/.test(q)) {
                return '把目标缩小到今天 15 分钟能完成的一步，完成后记录身体和情绪的真实反应。';
            }
            return '把这件事拆成“我能控制”和“我不能控制”两栏，接下来只处理第一栏。';
        },

        _question: function (entries, question) {
            var q = String(question || '');
            if (/工作|事业|职业|跳槽|公司|老板|同事|升职/.test(q)) {
                return '如果不追求“马上成功”，你下周最值得先验证的一个工作假设是什么？';
            }
            if (/爱|情|恋|婚|对象|TA|他|她|喜欢/.test(q)) {
                return '如果不猜测对方的心意，你真正需要被听见的那个需求是什么？';
            }
            if (/选择|决定|选|还是|或者|A|B/.test(q)) {
                return '放下“正确答案”的期待后，你更愿意为哪一个选择的后果负责？';
            }
            if (q) {
                return '回到你问的「' + this._sentence(q, 42) + '」：哪一件你能控制的小事，会让局面比昨天更清楚？';
            }
            if (entries.length === 1) {
                return '如果「' + entries[0].card.name + '」是在提醒你不要再回避一件事，那件事是什么？';
            }
            return '当你回看这组牌时，哪一处最像你一直不愿承认、却已经开始发生的答案？';
        },

        build: function (inputEntries, options) {
            var self = this;
            var opts = options || {};
            var entries = (inputEntries || []).map(function (entry) {
                var card = entry.card || entry;
                var orientation = entry.orientation || '正位';
                return {
                    card: card,
                    orientation: orientation,
                    meaning: entry.meaning || (orientation === '逆位' ? card.reverse : card.meaning),
                    position: entry.position || '',
                    positionDesc: entry.positionDesc || ''
                };
            }).filter(function (entry) {
                return entry.card;
            });

            if (entries.length === 0) {
                return {
                    core: '此刻没有足够的牌面信息，先回到一个你真正想问的问题。',
                    actions: [
                        '把问题写成一句不带答案预设的话。',
                        '选出你愿意为它行动的最小一步。',
                        '给自己十分钟安静思考，再重新抽牌。'
                    ],
                    question: '你现在最想弄清楚的，究竟是事实、感受，还是下一步？'
                };
            }

            var actions = [];
            var addAction = function (action) {
                var clean = self._sentence(action, 74);
                if (!clean) return;
                if (actions.indexOf(clean) === -1) actions.push(clean);
            };

            if (opts.actions && opts.actions.length) {
                opts.actions.forEach(addAction);
            }

            var picked = entries.length === 1
                ? [entries[0]]
                : [entries[0], entries[entries.length - 1]];
            picked.forEach(function (entry) {
                addAction(entry.card.advice);
            });

            addAction(this._contextAction(opts.question));
            addAction('为这件事设定一个今天就能完成的十分钟动作，并在完成后记录结果。');
            addAction('睡前用三句话复盘：发生了什么、我选择了什么、下次只改哪一步。');

            var core = opts.core ? this._sentence(opts.core, 100) : this._storyCore(entries);
            return {
                core: core,
                actions: actions.slice(0, 3),
                question: this._question(entries, opts.question)
            };
        },

        render: function (summary) {
            var actions = (summary.actions || []).map(function (action, index) {
                return '<li>' +
                    '<span class="summary-action-num">0' + (index + 1) + '</span>' +
                    '<p>' + ReadingSummary._escape(action) + '</p>' +
                '</li>';
            }).join('');

            return '<section class="reading-summary" aria-label="本次塔罗解读">' +
                '<div class="summary-core-block">' +
                    '<span class="summary-label">一句核心</span>' +
                    '<p class="summary-core">' + ReadingSummary._escape(summary.core) + '</p>' +
                '</div>' +
                '<div class="summary-actions-block">' +
                    '<span class="summary-label">三条可执行建议</span>' +
                    '<ol class="summary-actions">' + actions + '</ol>' +
                '</div>' +
                '<div class="summary-question-block">' +
                    '<span class="summary-label">留给你的一个问题</span>' +
                    '<p class="summary-question">' + ReadingSummary._escape(summary.question) + '</p>' +
                '</div>' +
            '</section>';
        }
    };

    window.ReadingSummary = ReadingSummary;

    // ==================== 随机抽取引擎 ====================
    // ==================== 历史记录持久化层 ====================
    var HistoryStore = {
        getAll: function () {
            try {
                var raw = localStorage.getItem(CONFIG.STORAGE_KEY);
                var parsed = raw ? JSON.parse(raw) : [];
                return Array.isArray(parsed) ? parsed : [];
            } catch (e) {
                return [];
            }
        },

        add: function (record) {
            var history = this.getAll();
            if (record && record.id != null) {
                history = history.filter(function (item) {
                    return !item || String(item.id) !== String(record.id);
                });
            }
            history.unshift(record);
            if (history.length > CONFIG.MAX_HISTORY) {
                history.length = CONFIG.MAX_HISTORY;
            }
            try {
                localStorage.setItem(CONFIG.STORAGE_KEY, JSON.stringify(history));
            } catch (e) {}
        },

        clear: function () {
            try {
                localStorage.removeItem(CONFIG.STORAGE_KEY);
            } catch (e) {}
        }
    };
    window.HistoryStore = HistoryStore;

    function buildHistoryRecord(card, orientation) {
        return {
            id: Date.now(),
            date: new Date().toLocaleString(),
            cardName: card.name,
            cardElement: card.element || '',
            cardPlanet: card.planet || '',
            orientation: orientation,
            meaning: orientation === '正位' ? card.meaning : card.reverse,
            meaningUpright: card.meaning || '',
            meaningReversed: card.reverse || '',
            advice: card.advice || '',
            cardId: card.id || 0
        };
    }

    // ==================== 工具函数 ====================
    function debounce(fn, delay) {
        var timer = null;
        return function () {
            var context = this;
            var args = arguments;
            clearTimeout(timer);
            timer = setTimeout(function () {
                fn.apply(context, args);
            }, delay);
        };
    }

    function determineOrientation() {
        return Math.random() < CONFIG.REVERSE_PROBABILITY ? '逆位' : '正位';
    }

    // ==================== 自主抽牌引擎 (DrawDeckEngine) ====================
    var DrawDeckEngine = {
        isAnimating: false,
        selectedCard: null,
        currentCards: [],
        drawnCards: [],
        domCache: {},
        mode: 'single',
        multiCount: 5,
        multiDrawn: [],
        // 扇形轮播参数
        fanOffset: 0,          // 当前旋转偏移（度数）
        fanAnglePerCard: 15,   // 每张牌间隔角度
        fanVisibleCount: 7,    // 可见牌数（奇数，中间为高亮）
        fanMaxAngle: 50,       // 扇形最大展开角度
        dragStartX: 0,
        dragStartOffset: 0,
        fanDragThreshold: 8,
        isDragging: false,
        hasDragged: false,
        availableCards: [],    // 当前可用牌（排除已选的）
        selectedCardsData: [], // 已选牌数据
        serverDrawToken: 0,
        serverDrawSessionId: null,
        serverDrawSession: null,
        serverDrawPromise: null,
        serverDrawReady: false,
        serverDrawFallback: false,
        serverReadingId: null,
        serverCompletePromise: null,

        initDomCache: function () {
            this.domCache.deck = document.getElementById('deck');
            this.domCache.drawHint = document.getElementById('drawHint');
            this.domCache.resultArea = document.getElementById('resultArea');
            this.domCache.drawnCardDisplay = document.getElementById('drawnCardDisplay');
            this.domCache.reshuffleBtn = document.getElementById('reshuffleBtn');
            this.domCache.deckModeSelect = document.getElementById('deckModeSelect');
            this.domCache.modeSingle = document.getElementById('modeSingle');
            this.domCache.modeMulti = document.getElementById('modeMulti');
            this.domCache.multiDrawConfig = document.getElementById('multiDrawConfig');
            this.domCache.multiDrawOptions = document.getElementById('multiDrawOptions');
            this.domCache.progressContainer = document.getElementById('progressContainer');
            this.domCache.progressCount = document.getElementById('progressCount');
            this.domCache.progressFill = document.getElementById('progressFill');
            this.domCache.progressCards = document.getElementById('progressCards');
            this.domCache.multiRevealArea = document.getElementById('multiRevealArea');
            this.domCache.revealAllBtn = document.getElementById('revealAllBtn');
            this.domCache.multiResultGrid = document.getElementById('multiResultGrid');
            this.domCache.deckNavLeft = document.getElementById('deckNavLeft');
            this.domCache.deckNavRight = document.getElementById('deckNavRight');
            this.domCache.selectedCardsDisplay = document.getElementById('selectedCardsDisplay');
            this.domCache.selectedCardsList = document.getElementById('selectedCardsList');
        },

        getDeck: function () {
            var mode = this.domCache.deckModeSelect ? this.domCache.deckModeSelect.value : 'major';
            return mode === 'full' ? getFullDeck() : majorArcana;
        },

        // 洗牌
        shuffleArray: function (arr) {
            var a = arr.slice();
            for (var i = a.length - 1; i > 0; i--) {
                var j = Math.floor(Math.random() * (i + 1));
                var t = a[i]; a[i] = a[j]; a[j] = t;
            }
            return a;
        },

        // 服务端抽牌会话：牌面与正逆位由后端生成，前端只负责展示与选择槽位。
        startServerDraw: function () {
            var self = this;
            self.serverDrawToken += 1;
            self.serverDrawSessionId = null;
            self.serverDrawSession = null;
            self.serverDrawReady = false;
            self.serverDrawFallback = false;
            self.serverReadingId = null;
            self.serverCompletePromise = null;

            if (!window.TarotApi || !window.TarotApi.createDrawSession) {
                self.serverDrawFallback = true;
                return null;
            }

            var token = self.serverDrawToken;
            var isSpread = !!(self._spreadMode && self._spreadSelf && self._spreadSelf.currentSpread);
            var request = {
                mode: isSpread ? 'spread' : self.mode,
                count: self.mode === 'multi' ? self.multiCount : undefined
            };
            if (isSpread) {
                request.spreadId = self._spreadSelf.currentSpread.id;
                request.count = self._spreadSelf.currentSpread.cardCount;
            }
            self.serverDrawPromise = window.TarotApi.createDrawSession(request).then(function (session) {
                if (token !== self.serverDrawToken) return null;
                self.serverDrawSession = session;
                self.serverDrawSessionId = session.id;
                self.serverDrawReady = true;
                self.serverDrawPromise = null;
                if (self.domCache.drawHint && !self.selectedCard && !self.isAnimating) {
                    self.domCache.drawHint.innerText = '左右滑动浏览牌堆，点击任意一张牌即可抽取';
                }
                return session;
            }).catch(function () {
                if (token !== self.serverDrawToken) return null;
                self.serverDrawFallback = true;
                self.serverDrawPromise = null;
                if (self.domCache.drawHint) {
                    self.domCache.drawHint.innerText = '服务端牌堆暂时不可用，已切换为本地抽牌';
                }
                return null;
            });
            return self.serverDrawPromise;
        },

        resolveServerCard: function (pick) {
            var deck = getFullDeck();
            for (var i = 0; i < deck.length; i++) {
                if (Number(deck[i].id) === Number(pick.cardId)) return deck[i];
            }
            return {
                id: pick.cardId,
                name: pick.name || '未知牌',
                type: 'major',
                suit: '',
                number: 0,
                meaning: pick.meaning || '',
                reverse: pick.meaning || '',
                advice: '',
                element: pick.element || '',
                planet: pick.planet || ''
            };
        },

        drawFromServer: function (cardData, cardElement) {
            var self = this;
            if (!self.serverDrawReady || !self.serverDrawSessionId) return false;

            self.isAnimating = true;
            if (self.domCache.drawHint) {
                self.domCache.drawHint.innerText = '正在从服务端牌堆抽取...';
            }

            var slotIndex = self.mode === 'multi'
                ? self.multiDrawn.length
                : (parseInt(cardElement.getAttribute('data-slot-index'), 10) || 0);

            window.TarotApi.pickDrawSlot(self.serverDrawSessionId, slotIndex).then(function (payload) {
                self.serverDrawPromise = null;
                var pick = payload.pick;
                self.serverDrawSession = payload.session;
                var resolved = self.resolveServerCard(pick);
                self.isAnimating = false;
                if (self.mode === 'multi') {
                    self.handleMultiDraw(resolved, cardElement, pick.orientation, pick);
                } else {
                    self.performSingleDraw(resolved, cardElement, pick.orientation, pick.meaning);
                }
            }).catch(function (error) {
                self.serverDrawPromise = null;
                self.serverDrawReady = false;
                self.serverDrawFallback = true;
                self.isAnimating = false;
                if (self.domCache.drawHint) {
                    self.domCache.drawHint.innerText = '服务端抽牌失败，已切换为本地抽牌';
                }
                if (self.mode === 'multi') {
                    self.handleMultiDraw(cardData, cardElement);
                } else {
                    self.performSingleDraw(cardData, cardElement);
                }
            });
            return true;
        },

        completeServerReading: function (question) {
            var self = this;
            if (self.serverReadingId) {
                return Promise.resolve({ id: self.serverReadingId });
            }
            if (!self.serverDrawSessionId || !self.serverDrawSession ||
                !self.serverDrawSession.picks ||
                self.serverDrawSession.picks.length < self.serverDrawSession.requiredPicks) {
                return Promise.resolve(null);
            }
            if (self.serverCompletePromise) return self.serverCompletePromise;
            self.serverCompletePromise = window.TarotApi.completeDrawSession(
                self.serverDrawSessionId,
                question || ''
            ).then(function (reading) {
                self.serverReadingId = reading.id;
                self.serverCompletePromise = null;
                return reading;
            }).catch(function () {
                self.serverCompletePromise = null;
                return null;
            });
            return self.serverCompletePromise;
        },

        createDeck: function () {
            var deck = this.domCache.deck;
            if (!deck) return;

            deck.innerHTML = '';
            this.currentCards = [];
            this.selectedCard = null;
            this.isAnimating = false;
            this.drawnCards = [];
            this.multiDrawn = [];
            this.selectedCardsData = [];
            SoundEngine.shuffle();

            var allCards = this.getDeck();
            this.availableCards = this.shuffleArray(allCards);
            this.startServerDraw();

            // 清空已选区
            if (this.domCache.selectedCardsList) {
                this.domCache.selectedCardsList.innerHTML = '';
            }
            if (this.domCache.selectedCardsDisplay) {
                this.domCache.selectedCardsDisplay.style.display = 'none';
            }

            // 初始偏移：让第5张牌（索引4）在中间
            var halfVisible = Math.floor(this.fanVisibleCount / 2);
            this.fanOffset = halfVisible * this.fanAnglePerCard;

            this.renderFan();
            this.bindFanEvents();

            if (this.domCache.drawHint) {
                this.domCache.drawHint.innerText = '左右滑动浏览牌堆，点击任意一张牌即可抽取';
            }
        },

        // 渲染扇形轮播
        renderFan: function () {
            var deck = this.domCache.deck;
            if (!deck) return;
            deck.innerHTML = '';
            this.currentCards = [];

            var cards = this.availableCards;
            var count = cards.length;
            if (count === 0) return;

            var halfVisible = Math.floor(this.fanVisibleCount / 2);
            var centerIdx = Math.round(this.fanOffset / this.fanAnglePerCard);

            var self = this;

            for (var vi = 0; vi < this.fanVisibleCount; vi++) {
                var cardIdx = centerIdx - halfVisible + vi;
                if (cardIdx < 0 || cardIdx >= count) continue;

                var cardData = cards[cardIdx];
                var relPos = vi - halfVisible; // -4, -3, -2, -1, 0, 1, 2, 3, 4
                var angle = relPos * this.fanAnglePerCard;
                var absAngle = Math.abs(angle);
                var maxA = halfVisible * this.fanAnglePerCard;
                var scale = 1 - (absAngle / maxA) * 0.35;
                var opacity = 1 - (absAngle / maxA) * 0.5;
                var translateY = absAngle * 1.5;
                var zIndex = 50 - Math.abs(relPos);

                var cardDiv = document.createElement('div');
                cardDiv.className = 'deck-card';
                cardDiv.setAttribute('data-card-idx', cardIdx);
                cardDiv.setAttribute('data-card-id', cardData.id);
                cardDiv.setAttribute('data-slot-index', vi);
                cardDiv.setAttribute('role', 'button');
                cardDiv.setAttribute('tabindex', '0');
                cardDiv.setAttribute('aria-label', '选择第 ' + (cardIdx + 1) + ' 张牌');
                
                // 中间牌特殊处理
                if (relPos === 0) {
                    cardDiv.style.transform = 'translateX(0) translateY(0) rotate(0deg) scale(1.1)';
                    cardDiv.style.opacity = 1;
                    cardDiv.style.zIndex = 100;
                    cardDiv.classList.add('fan-center');
                } else {
                    // 手机端按牌堆宽度收紧间距，避免最外侧牌被裁切。
                    var fanSpacing = Math.min(80, Math.max(44, Math.round(deck.clientWidth * 0.135)));
                    var translateX = relPos * fanSpacing;
                    cardDiv.style.transform = 'translateX(' + translateX + 'px) translateY(' + translateY + 'px) rotate(' + (angle * 0.5) + 'deg) scale(' + scale + ')';
                    cardDiv.style.opacity = Math.max(0.3, opacity);
                    cardDiv.style.zIndex = zIndex;
                }

                cardDiv.innerHTML =
                    '<div class="card-inner">' +
                        '<div class="card-back-face">' +
                            '<span class="card-number">' + (cardIdx + 1) + '</span>' +
                            '<span class="back-icon" aria-hidden="true"></span>' +
                            '<span class="back-label">TAROT</span>' +
                        '</div>' +
                        '<div class="card-front-face">' +
                            '<span class="front-placeholder" aria-hidden="true"></span>' +
                        '</div>' +
                    '</div>';

                var activateCard = (function (cData, cEl, cIdx) {
                    return function () {
                        if (self.isAnimating || self.selectedCard) return;
                        self.handleCardClick(cData, cEl);
                    };
                })(cardData, cardDiv, cardIdx);
                cardDiv._activateCard = activateCard;

                cardDiv.addEventListener('keydown', function (e) {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        e.stopPropagation();
                        this._activateCard();
                    }
                });

                deck.appendChild(cardDiv);
                this.currentCards.push({
                    element: cardDiv,
                    cardData: cardData,
                    index: cardIdx
                });
            }
        },

        // 绑定拖拽/滑动事件（只调用一次）
        bindFanEvents: function () {
            var deck = this.domCache.deck;
            var self = this;
            if (!deck) return;

            // 避免重复绑定
            if (this._eventsBound) return;
            this._eventsBound = true;

            var onStart = function (clientX, pointerId, pointerType) {
                self.isDragging = true;
                self.hasDragged = false;
                self._suppressClick = false;
                self.dragStartX = clientX;
                self.dragStartOffset = self.fanOffset;
                self._activePointerId = pointerId;
                self._activePointerType = pointerType;
            };

            var capturePointer = function (pointerId) {
                if (!deck.setPointerCapture) return;
                try { deck.setPointerCapture(pointerId); } catch (err) {}
            };

            var onMove = function (clientX, pointerId) {
                if (!self.isDragging || self._activePointerId !== pointerId) return;
                var dx = clientX - self.dragStartX;
                if (!self.hasDragged) {
                    var dragThreshold = self._activePointerType === 'mouse' ? 16 : self.fanDragThreshold;
                    if (Math.abs(dx) <= dragThreshold) return;
                    self.hasDragged = true;
                    // 鼠标单击不能提前捕获指针，否则 click 会重定向到牌堆。
                    if (self._activePointerType === 'mouse') {
                        capturePointer(pointerId);
                    }
                }
                var angleDelta = -dx * 0.3;
                self.fanOffset = self.dragStartOffset + angleDelta;
                // 限制范围
                var maxOffset = (self.availableCards.length - 1) * self.fanAnglePerCard;
                self.fanOffset = Math.max(0, Math.min(maxOffset, self.fanOffset));
                self.renderFan();
            };

            var onEnd = function (pointerId, pointerType, cancelled) {
                if (!self.isDragging || self._activePointerId !== pointerId) return;
                self.isDragging = false;
                self._activePointerId = null;

                if (!self.hasDragged) {
                    var pressedCard = self._pressedCard;
                    self._pressedCard = null;
                    if (!cancelled && pressedCard && pressedCard._activateCard) {
                        // 鼠标、触屏和触控笔统一在 pointerup 激活，避免浏览器合成 click 丢失。
                        self._suppressClick = true;
                        pressedCard._activateCard();
                    }
                    return;
                }

                self._pressedCard = null;

                // 吸附到最近的牌
                var snapIdx = Math.round(self.fanOffset / self.fanAnglePerCard);
                snapIdx = Math.max(0, Math.min(self.availableCards.length - 1, snapIdx));
                self.fanOffset = snapIdx * self.fanAnglePerCard;
                self.renderFan();
            };

            // 指针事件统一处理鼠标、触摸和触控笔。
            deck.addEventListener('pointerdown', function (e) {
                if (e.pointerType === 'mouse' && e.button !== 0) return;
                self._pressedCard = e.target.closest ? e.target.closest('.deck-card') : null;
                onStart(e.clientX, e.pointerId, e.pointerType);
                if (e.pointerType !== 'mouse') {
                    capturePointer(e.pointerId);
                }
            });
            deck.addEventListener('pointermove', function (e) {
                onMove(e.clientX, e.pointerId);
            });
            deck.addEventListener('pointerup', function (e) {
                onEnd(e.pointerId, e.pointerType, false);
            });
            deck.addEventListener('pointercancel', function (e) {
                onEnd(e.pointerId, e.pointerType, true);
            });
            deck.addEventListener('click', function (e) {
                if (self._suppressClick) {
                    self._suppressClick = false;
                    return;
                }
                if (self.hasDragged) return;
                var card = e.target.closest ? e.target.closest('.deck-card') : null;
                if (card && card._activateCard) card._activateCard();
            });

            // 箭头按钮
            if (this.domCache.deckNavLeft) {
                this.domCache.deckNavLeft.onclick = function () {
                    var curIdx = Math.round(self.fanOffset / self.fanAnglePerCard);
                    var newIdx = Math.max(0, curIdx - 1);
                    self.fanOffset = newIdx * self.fanAnglePerCard;
                    self.renderFan();
                };
            }
            if (this.domCache.deckNavRight) {
                this.domCache.deckNavRight.onclick = function () {
                    var curIdx = Math.round(self.fanOffset / self.fanAnglePerCard);
                    var newIdx = Math.min(self.availableCards.length - 1, curIdx + 1);
                    self.fanOffset = newIdx * self.fanAnglePerCard;
                    self.renderFan();
                };
            }
        },

        // 添加到已选展示区
        addSelectedCardDisplay: function (cardData, orientation) {
            if (!this.domCache.selectedCardsList) return;
            if (this.domCache.selectedCardsDisplay) {
                this.domCache.selectedCardsDisplay.style.display = '';
            }

            var item = document.createElement('div');
            item.className = 'selected-card-item';

            var uri = ImagePreloader.getUri(cardData);
            item.innerHTML =
                '<div class="selected-card-thumb">' +
                    '<img src="' + uri + '" alt="' + cardData.name + '" />' +
                '</div>' +
                '<div class="selected-card-info">' +
                    '<span class="card-num">#' + (this.selectedCardsData.length) + '</span>' +
                    '<span class="card-name">' + cardData.name + '</span>' +
                    '<span class="card-orientation">' + orientation + '</span>' +
                '</div>';

            this.domCache.selectedCardsList.appendChild(item);
        },

        handleCardClick: function (cardData, cardElement) {
            var self = this;
            if (self.isAnimating || self.selectedCard) return;

            if (self.mode === 'multi') {
                if (self.serverDrawReady && self.serverDrawSessionId) {
                    self.drawFromServer(cardData, cardElement);
                    return;
                }
                if (self.serverDrawPromise) {
                    if (self.domCache.drawHint) {
                        self.domCache.drawHint.innerText = '正在准备服务端牌堆，请稍候...';
                    }
                    return;
                }
                self.handleMultiDraw(cardData, cardElement);
                return;
            }

            if (self.serverDrawReady && self.serverDrawSessionId) {
                self.drawFromServer(cardData, cardElement);
                return;
            }
            if (self.serverDrawPromise) {
                if (self.domCache.drawHint) {
                    self.domCache.drawHint.innerText = '正在准备服务端牌堆，请稍候...';
                }
                return;
            }

            self.performSingleDraw(cardData, cardElement);
        },

        performSingleDraw: function (cardData, cardElement, resolvedOrientation, resolvedMeaning) {
            var self = this;
            if (self.isAnimating || self.selectedCard) return;

            self.isAnimating = true;
            self.selectedCard = cardData;

            if (self.domCache.drawHint) {
                self.domCache.drawHint.innerText = '正在揭示你的命运之牌...';
            }

            cardElement.classList.add('flipped');
            SoundEngine.flip();

            var uri = ImagePreloader.getUri(cardData);
            var frontFace = cardElement.querySelector('.card-front-face');
            if (frontFace) {
                frontFace.innerHTML = '<img src="' + uri + '" alt="' + cardData.name + '" class="card-face-img" ' +
                    'onerror="ImagePreloader.fallbackToSvg(this, ' + cardData.id + ')" />';
            }

            setTimeout(function () {
                var orientation = resolvedOrientation || determineOrientation();
                var meaning = resolvedMeaning || (orientation === '正位' ? cardData.meaning : cardData.reverse);

                self.selectedCardsData.push({ card: cardData, orientation: orientation });
                self.addSelectedCardDisplay(cardData, orientation);

                var historyRecord = buildHistoryRecord(cardData, orientation);
                HistoryStore.add(historyRecord);
                self.lastHistoryId = historyRecord.id;
                self.showDrawnCard(cardData, orientation);
                self.showResult(cardData, orientation, meaning);

                if (self.domCache.drawHint) {
                    self.domCache.drawHint.innerText =
                        '你抽中了「' + cardData.name + '」' + orientation + '，点击「重新洗牌」可以重新占卜';
                }
                self.isAnimating = false;
            }, 900);
        },

        handleMultiDraw: function (cardData, cardElement, resolvedOrientation, serverPick) {
            var self = this;
            if (self.isAnimating) return;

            self.isAnimating = true;

            if (self.multiDrawn.length === 0 && self.domCache.progressContainer) {
                self.domCache.progressContainer.classList.remove('hidden');
            }

            var orientation = resolvedOrientation || determineOrientation();
            var nextIndex = self.multiDrawn.length + 1;
            var drawnEntry = {
                card: cardData,
                orientation: orientation,
                position: serverPick && serverPick.position ? serverPick.position : ('第' + nextIndex + '张'),
                positionDesc: '本次连续抽取中的第' + nextIndex + '张牌',
                element: cardElement
            };
            self.multiDrawn.push(drawnEntry);
            self.selectedCardsData.push({ card: cardData, orientation: orientation });

            // 翻转动画
            cardElement.classList.add('flipped');
            SoundEngine.flip();

            var uri = ImagePreloader.getUri(cardData);
            var frontFace = cardElement.querySelector('.card-front-face');
            if (frontFace) {
                frontFace.innerHTML = '<img src="' + uri + '" alt="' + cardData.name + '" class="card-face-img" ' +
                    'onerror="ImagePreloader.fallbackToSvg(this, ' + cardData.id + ')" />';
            }

            setTimeout(function () {
                self.addSelectedCardDisplay(cardData, orientation);
                self.updateProgress();
                self.isAnimating = false;

                if (self.multiDrawn.length >= self.multiCount) {
                    self.onMultiDrawComplete();
                } else {
                    self.prepareNextDraw();
                }
            }, 600);
        },

        prepareNextDraw: function () {
            var self = this;
            if (self.domCache.drawHint) {
                var remaining = self.multiCount - self.multiDrawn.length;
                self.domCache.drawHint.innerText = '已抽取 ' + self.multiDrawn.length + ' 张，还需抽取 ' + remaining + ' 张。左右滑动继续选牌';
            }

            self.selectedCard = null;

            // 从可用牌中移除已选的
            var drawnIds = {};
            self.multiDrawn.forEach(function (entry) {
                if (entry.card && entry.card.id) {
                    drawnIds[entry.card.id] = true;
                }
            });

            self.availableCards = self.availableCards.filter(function (card) {
                return !drawnIds[card.id];
            });

            if (self.availableCards.length === 0) {
                if (self.domCache.drawHint) {
                    self.domCache.drawHint.innerText = '牌组已空，请重新洗牌';
                }
                return;
            }

            // 重置偏移
            self.fanOffset = 0;
            self.renderFan();
            self.bindFanEvents();
        },

        updateProgress: function () {
            var drawn = this.multiDrawn.length;
            var total = this.multiCount;
            var pct = Math.round((drawn / total) * 100);

            if (this.domCache.progressCount) {
                this.domCache.progressCount.textContent = drawn + ' / ' + total;
            }
            if (this.domCache.progressFill) {
                this.domCache.progressFill.style.width = pct + '%';
            }

            var dotsContainer = this.domCache.progressCards;
            if (dotsContainer) {
                dotsContainer.innerHTML = '';
                for (var i = 0; i < total; i++) {
                    var dot = document.createElement('div');
                    dot.className = 'progress-card-dot';
                    if (i < drawn) {
                        dot.classList.add('filled');
                    } else if (i === drawn) {
                        dot.classList.add('current');
                    }
                    dot.innerHTML = iconSvg('cards');
                    dotsContainer.appendChild(dot);
                }
            }
        },

        onMultiDrawComplete: function () {
            var self = this;

            if (self.domCache.drawHint) {
                self.domCache.drawHint.innerText = '所有卡牌已抽取完毕，点击「统一揭开」同步查看结果';
            }

            if (self.domCache.multiRevealArea) {
                self.domCache.multiRevealArea.classList.remove('hidden');
                self.domCache.multiRevealArea.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }

            if (self.domCache.progressContainer) {
                var allDots = self.domCache.progressCards.querySelectorAll('.progress-card-dot');
                allDots.forEach(function (d) {
                    d.classList.remove('current');
                    d.classList.add('filled');
                });
            }
        },

        revealAllCards: function () {
            var self = this;
            if (self.isAnimating) return;
            self.isAnimating = true;
            SoundEngine.reveal();

            if (self.domCache.multiRevealArea) {
                self.domCache.multiRevealArea.classList.add('hidden');
            }

            if (self.domCache.drawHint) {
                self.domCache.drawHint.innerText = '命运之牌正在揭开...';
            }

            var grid = self.domCache.multiResultGrid;
            if (!grid) return;

            grid.classList.remove('hidden');
            grid.innerHTML = '';

            var html = '';
            self.multiDrawn.forEach(function (entry, idx) {
                var card = entry.card;
                var orientation = entry.orientation;
                var uri = ImagePreloader.getUri(card);
                var revClass = orientation === '逆位' ? ' reversed' : '';
                var orientClass = orientation === '逆位' ? 'rev' : 'up';
                var orientSymbol = orientation === '逆位' ? '▼' : '▲';

                html += '<div class="multi-result-card' + revClass + '" data-index="' + idx + '" ' +
                    'role="button" tabindex="0" aria-label="查看' + card.name + '详细解读" ' +
                    'style="animation-delay:' + (idx * 0.12) + 's">' +
                    '<div class="result-card-inner">' +
                        '<div class="result-card-img">' +
                            '<img src="' + uri + '" alt="' + card.name + '" class="card-face-img" ' +
                            'onerror="ImagePreloader.fallbackToSvg(this, ' + card.id + ')" />' +
                        '</div>' +
                        '<div class="result-card-footer">' +
                            '<span class="rc-name">' + card.name + '</span>' +
                            '<span class="rc-orient ' + orientClass + '">' + orientSymbol + '</span>' +
                        '</div>' +
                    '</div>' +
                '</div>';
            });

            grid.innerHTML = html;

            var cardElements = grid.querySelectorAll('.multi-result-card');
            cardElements.forEach(function (el, idx) {
                setTimeout(function () {
                    el.classList.add('revealing');
                }, idx * 150);
            });

            var totalDelay = self.multiDrawn.length * 150 + 800;

            setTimeout(function () {
                self.showMultiResult();
                self.isAnimating = false;

                if (self.domCache.drawHint) {
                    self.domCache.drawHint.innerText = '占卜完成，共揭示 ' + self.multiDrawn.length + ' 张牌';
                }
            }, totalDelay);
        },

        showMultiResult: function () {
            var self = this;
            var ra = self.domCache.resultArea;
            if (!ra) return;

            var summary = ReadingSummary.build(self.multiDrawn);

            ra.classList.remove('hidden');
            ra.innerHTML =
                '<div class="multi-result-interp">' +
                    ReadingSummary.render(summary) +
                    '<p class="result-detail-hint">点击任意卡牌可查看牌面与牌位含义。</p>' +
                    '<div class="reading-actions">' +
                        '<button class="btn btn-draw-again" id="drawAgainFromDeck">' + iconSvg('refresh') + '<span>重新占卜</span></button>' +
                        '<button class="btn btn-ai" id="aiAnalyzeBtn">' + iconSvg('ai') + '<span>AI 深度解读</span></button>' +
                        '<button class="btn btn-share" id="shareBtn">' + iconSvg('share') + '<span>分享结果</span></button>' +
                    '</div>' +
                    '<div id="aiResultContainer"></div>' +
                '</div>';

            var againBtn = document.getElementById('drawAgainFromDeck');
            if (againBtn) {
                againBtn.onclick = function () { DrawDeckEngine.reset(); };
            }

            var aiBtn = document.getElementById('aiAnalyzeBtn');
            if (aiBtn) {
                aiBtn.onclick = function () {
                    var questionEl = document.getElementById('drawQuestion');
                    var question = questionEl ? String(questionEl.value || '').trim() : '';
                    var reading = {
                        spreadId: 'free-multi',
                        spreadName: '自由多抽',
                        question: question,
                        cards: self.multiDrawn.map(function (entry) {
                            return {
                                card: entry.card,
                                orientation: entry.orientation,
                                position: entry.position,
                                positionDesc: entry.positionDesc || ''
                            };
                        })
                    };
                    aiBtn.disabled = true;
                    var launch = function (serverReadingId) {
                        AIAnalyzer.trigger(self.multiDrawn, 'multi', 'aiResultContainer', '', {
                            question: question,
                            reading: reading,
                            serverReadingId: serverReadingId || null
                        });
                    };
                    if (self.completeServerReading) {
                        self.completeServerReading(question).then(function (serverReading) {
                            launch(serverReading && serverReading.id);
                        }).catch(function () {
                            aiBtn.disabled = false;
                            launch(null);
                        });
                    } else {
                        launch(null);
                    }
                };
            }

            var shareBtn = document.getElementById('shareBtn');
            if (shareBtn) {
                shareBtn.onclick = function () {
                    var cards = self.multiDrawn.map(function (e) {
                        return { card: e.card, orientation: e.orientation, position: e.position };
                    });
                    downloadShareCard({ date: new Date().toLocaleString(), cards: cards });
                };
            }

            ra.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

            var resultCards = document.querySelectorAll('.multi-result-card');
            resultCards.forEach(function (el) {
                var openDetail = function () {
                    var idx = parseInt(el.getAttribute('data-index'), 10);
                    self.openCardDetail(idx);
                };
                el.addEventListener('click', openDetail);
                el.addEventListener('keydown', function (event) {
                    if (event.key !== 'Enter' && event.key !== ' ') return;
                    event.preventDefault();
                    openDetail();
                });
            });
        },

        openCardDetail: function (index) {
            var entry = this.multiDrawn[index];
            if (!entry) return;

            var card = entry.card;
            var orientation = entry.orientation;
            var meaning = orientation === '正位' ? card.meaning : card.reverse;
            var uri = ImagePreloader.getUri(card);

            var overlay = document.createElement('div');
            overlay.className = 'card-detail-overlay active';
            overlay.id = 'tempCardDetail';
            overlay.innerHTML =
                '<div class="card-detail-modal">' +
                    '<button class="card-detail-close" aria-label="关闭" onclick="TarotModal.close(document.getElementById(\'tempCardDetail\'))">&times;</button>' +
                    '<div class="card-detail-img' + (orientation === '逆位' ? ' reversed' : '') + '">' +
                        '<img src="' + uri + '" alt="' + TarotUI.escapeHtml(card.name) + '" class="card-face-img" ' +
                        'onerror="ImagePreloader.fallbackToSvg(this, ' + card.id + ')" />' +
                    '</div>' +
                    '<div class="card-detail-info">' +
                        '<h3>' + TarotUI.escapeHtml(card.name) + ' <span class="' + (orientation === '逆位' ? 'reversed' : 'upright') + '">' +
                            orientation + '</span></h3>' +
                        (entry.position ? '<p class="card-detail-pos">牌位：' + TarotUI.escapeHtml(entry.position) + '</p>' : '') +
                        '<p class="card-detail-meaning">「' + TarotUI.escapeHtml(meaning) + '」</p>' +
                        '<p class="card-detail-advice">指引：' + TarotUI.escapeHtml(card.advice) + '</p>' +
                    '</div>' +
                '</div>';

            document.body.appendChild(overlay);
            TarotModal.open(overlay, { remove: true });
        },

        showDrawnCard: function (cardData, orientation) {
            var dd = this.domCache.drawnCardDisplay;
            if (!dd) return;

            var uri = ImagePreloader.getUri(cardData);
            var reversedClass = orientation === '逆位' ? ' reversed' : '';

            dd.innerHTML =
                '<div class="drawn-card' + reversedClass + '">' +
                    '<div class="card-img">' +
                        '<img src="' + uri + '" alt="' + cardData.name + '" class="card-face-img" ' +
                        'onerror="ImagePreloader.fallbackToSvg(this, ' + cardData.id + ')" />' +
                    '</div>' +
                    '<div class="card-name">' + cardData.name + '</div>' +
                '</div>';
        },

        showResult: function (cardData, orientation, meaning) {
            var ra = this.domCache.resultArea;
            if (!ra) return;

            var self = this;
            var cardInfo = {
                name: cardData.name,
                orientation: orientation,
                meaning: meaning,
                position: '当下',
                advice: cardData.advice,
                id: cardData.id || 0
            };
            var summary = ReadingSummary.build([{ card: cardData, orientation: orientation, meaning: meaning, position: '当下' }]);

            ra.classList.remove('hidden');
            ra.innerHTML =
                '<div class="result-content">' +
                    '<p class="result-card-kicker">' + cardData.name + ' · ' + orientation + '</p>' +
                    ReadingSummary.render(summary) +
                    '<div class="reading-actions">' +
                        '<button class="btn btn-draw-again" id="drawAgainFromDeck">' + iconSvg('refresh') + '<span>再抽一次</span></button>' +
                        '<button class="btn btn-ai" id="aiAnalyzeBtn">' + iconSvg('ai') + '<span>AI 深度解读</span></button>' +
                        '<button class="btn btn-share" id="shareBtn">' + iconSvg('share') + '<span>分享结果</span></button>' +
                    '</div>' +
                    '<div id="aiResultContainer"></div>' +
                '</div>';

            var againBtn = document.getElementById('drawAgainFromDeck');
            if (againBtn) {
                againBtn.onclick = function () { DrawDeckEngine.reset(); };
            }

            var aiBtn = document.getElementById('aiAnalyzeBtn');
            if (aiBtn) {
                aiBtn.onclick = function () {
                    var questionEl = document.getElementById('drawQuestion');
                    var question = questionEl ? String(questionEl.value || '').trim() : '';
                    var entry = {
                        card: cardData,
                        orientation: orientation,
                        meaning: meaning,
                        position: '当下'
                    };
                    var reading = {
                        spreadId: 'single',
                        spreadName: '单牌占卜',
                        question: question,
                        cards: [entry]
                    };
                    aiBtn.disabled = true;
                    var launch = function (serverReadingId) {
                        AIAnalyzer.trigger(entry, 'single', 'aiResultContainer', '', {
                            question: question,
                            reading: reading,
                            historyId: self.lastHistoryId,
                            serverReadingId: serverReadingId || null
                        });
                    };
                    if (self.completeServerReading) {
                        self.completeServerReading(question).then(function (serverReading) {
                            launch(serverReading && serverReading.id);
                        }).catch(function () {
                            aiBtn.disabled = false;
                            launch(null);
                        });
                    } else {
                        launch(null);
                    }
                };
            }

            var shareBtn = document.getElementById('shareBtn');
            if (shareBtn) {
                shareBtn.onclick = function () {
                    downloadShareCard({
                        date: new Date().toLocaleString(),
                        cards: [{ card: cardData, orientation: orientation, position: '当下' }]
                    });
                };
            }

            ra.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        },

        reshuffle: function () {
            var self = this;
            if (self.isAnimating) return;

            if (self.domCache.drawHint) {
                self.domCache.drawHint.innerText = '重新洗牌中...';
            }

            if (self.domCache.resultArea) self.domCache.resultArea.classList.add('hidden');
            if (self.domCache.drawnCardDisplay) self.domCache.drawnCardDisplay.innerHTML = '';
            if (self.domCache.multiResultGrid) {
                self.domCache.multiResultGrid.classList.add('hidden');
                self.domCache.multiResultGrid.innerHTML = '';
            }
            if (self.domCache.multiRevealArea) self.domCache.multiRevealArea.classList.add('hidden');
            if (self.domCache.progressContainer) self.domCache.progressContainer.classList.add('hidden');

            self.multiDrawn = [];
            self.createDeck();
        },

        reset: function () {
            var self = this;
            self.selectedCard = null;
            self.isAnimating = false;
            self.multiDrawn = [];

            if (self.domCache.resultArea) self.domCache.resultArea.classList.add('hidden');
            if (self.domCache.drawnCardDisplay) self.domCache.drawnCardDisplay.innerHTML = '';
            if (self.domCache.multiResultGrid) {
                self.domCache.multiResultGrid.classList.add('hidden');
                self.domCache.multiResultGrid.innerHTML = '';
            }
            if (self.domCache.multiRevealArea) self.domCache.multiRevealArea.classList.add('hidden');
            if (self.domCache.progressContainer) self.domCache.progressContainer.classList.add('hidden');

            self.createDeck();
        },

        switchMode: function (newMode) {
            var self = this;
            if (self.isAnimating) return;

            self.mode = newMode;
            self.reset();

            if (self.domCache.modeSingle) {
                self.domCache.modeSingle.classList.toggle('active', newMode === 'single');
            }
            if (self.domCache.modeMulti) {
                self.domCache.modeMulti.classList.toggle('active', newMode === 'multi');
            }
            if (self.domCache.multiDrawConfig) {
                self.domCache.multiDrawConfig.classList.toggle('hidden', newMode !== 'multi');
            }

            if (self.domCache.drawHint) {
                if (newMode === 'single') {
                    self.domCache.drawHint.innerText = '点击任意一张牌，选出你最有感应的一张';
                } else {
                    self.domCache.drawHint.innerText = '多抽模式：依次抽取 ' + self.multiCount + ' 张牌，最后统一揭开';
                }
            }

            if (self.domCache.pageTitle) {
                self.domCache.pageTitle.textContent = newMode === 'single' ? '选 一 张 牌' : '牌 阵 抽 牌';
            }
        },

        init: function () {
            this.initDomCache();
            if (!this.domCache.deck) return;

            var self = this;

            ImagePreloader.preloadAll(function (loaded, total) {
                if (loaded === total) {
                    self.createDeck();
                }
            });

            if (self.domCache.reshuffleBtn) {
                self.domCache.reshuffleBtn.onclick = function () { self.reshuffle(); };
            }
            if (self.domCache.deckModeSelect) {
                self.domCache.deckModeSelect.onchange = function () { self.reshuffle(); };
            }

            if (self.domCache.modeSingle) {
                self.domCache.modeSingle.onclick = function () { self.switchMode('single'); };
            }
            if (self.domCache.modeMulti) {
                self.domCache.modeMulti.onclick = function () { self.switchMode('multi'); };
            }

            if (self.domCache.multiDrawOptions) {
                var opts = self.domCache.multiDrawOptions.querySelectorAll('.multi-draw-opt');
                opts.forEach(function (opt) {
                    opt.addEventListener('click', function () {
                        opts.forEach(function (o) { o.classList.remove('active'); });
                        this.classList.add('active');
                        self.multiCount = parseInt(this.getAttribute('data-count')) || 5;
                        if (self.multiDrawn.length === 0) {
                            self.startServerDraw();
                        }
                        if (self.domCache.drawHint) {
                            self.domCache.drawHint.innerText = '多抽模式：依次抽取 ' + self.multiCount + ' 张牌，最后统一揭开';
                        }
                    });
                });
            }

            if (self.domCache.revealAllBtn) {
                self.domCache.revealAllBtn.onclick = function () { self.revealAllCards(); };
            }

            window.addEventListener('resize', debounce(function () {
                if (self.currentCards.length > 0 && !self.selectedCard && self.mode === 'single') {
                    self.renderFan();
                }
            }, CONFIG.DEBOUNCE_DELAY));
        }
    };

    window.DrawDeckEngine = DrawDeckEngine;

    // ==================== 首页初始化 ====================
    function initHomePage() {
        var featureCards = document.querySelectorAll('.feature-card');
        featureCards.forEach(function (card) {
            function navigate() {
                var url = card.getAttribute('data-url');
                if (url) {
                    window.location.href = url;
                }
            }
            card.addEventListener('click', navigate);
            card.addEventListener('keydown', function (e) {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    navigate();
                }
            });
        });
    }

    // ==================== 历史页面初始化 ====================
    function escapeHtml(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
            return {
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#39;'
            }[char];
        });
    }

    function isSpreadHistory(record) {
        return !!record && (record.type === 'spread' || Array.isArray(record.cards));
    }

    function renderHistoryList() {
        var historyList = document.getElementById('historyList');
        if (!historyList) return;

        var history = HistoryStore.getAll();

        if (history.length === 0) {
            historyList.innerHTML = '<div class="empty-history">' +
                iconSvg('moon') +
                '<p>暂无抽牌记录，开始你的第一次占卜吧</p>' +
            '</div>';
            return;
        }

        historyList.innerHTML = history.map(function (record, index) {
            if (isSpreadHistory(record)) {
                var cards = Array.isArray(record.cards) ? record.cards : [];
                var spreadCards = cards.map(function (entry) {
                    var position = entry.position ? entry.position + '：' : '';
                    return position + (entry.cardName || '未知牌') + ' ' + (entry.orientation || '');
                }).join(' · ');
                var spreadSummary = record.question
                    ? '问：' + record.question
                    : ((record.interpretation && record.interpretation.overall) || '牌阵占卜记录');

                return '<div class="history-item spread-history-item" onclick="showHistoryDetail(' + index + ')" ' +
                    'data-index="' + index + '" role="button" tabindex="0" aria-label="查看牌阵记录详情">' +
                    '<div class="date">' + escapeHtml(record.date) + '</div>' +
                    '<div class="card-name">' + iconSvg('spread') + escapeHtml(record.spreadName || '牌阵占卜') + '</div>' +
                    '<div class="history-cards">' + escapeHtml(spreadCards) + '</div>' +
                    '<div class="meaning">「' + escapeHtml(spreadSummary) + '」</div>' +
                '</div>';
            }

            var truncated = (record.meaning || '').length > 60
                ? record.meaning.substring(0, 60) + '...'
                : (record.meaning || '');
            return '<div class="history-item" onclick="showHistoryDetail(' + index + ')" ' +
                'data-index="' + index + '" role="button" tabindex="0" aria-label="查看抽牌记录详情">' +
                '<div class="date">' + escapeHtml(record.date) + '</div>' +
                '<div class="card-name">' + iconSvg('cards') + escapeHtml(record.cardName || '未知牌') + ' ' + escapeHtml(record.orientation || '') + '</div>' +
                '<div class="meaning">「' + escapeHtml(truncated) + '」</div>' +
                '<div class="history-advice">' + iconSvg('scroll') + '<span>' + escapeHtml(record.advice || '') + '</span></div>' +
            '</div>';
        }).join('');

        historyList.querySelectorAll('.history-item').forEach(function (item) {
            item.addEventListener('keydown', function (event) {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                window.showHistoryDetail(parseInt(item.getAttribute('data-index'), 10));
            });
        });
    }

    window.showHistoryDetail = function (index) {
        var history = HistoryStore.getAll();
        var record = history[index];
        if (!record) return;

        var old = document.getElementById('historyDetailOverlay');
        if (old) old.remove();

        var overlay = document.createElement('div');
        overlay.id = 'historyDetailOverlay';
        overlay.className = 'history-detail-overlay';

        var aiHtml = '';
        if (record.aiReading) {
            aiHtml += '<div class="detail-section"><div class="detail-label">AI 深度解读</div>' +
                '<div class="detail-text">' + escapeHtml(record.aiReading).replace(/\n/g, '<br>') + '</div></div>';
            if (Array.isArray(record.aiFollowups) && record.aiFollowups.length) {
                aiHtml += '<div class="detail-section"><div class="detail-label">后续追问</div>' +
                    '<div class="detail-text">' + record.aiFollowups.map(function (text) {
                        return escapeHtml(text).replace(/\n/g, '<br>');
                    }).join('<br><br>') + '</div></div>';
            }
        }

        if (isSpreadHistory(record)) {
            var cards = Array.isArray(record.cards) ? record.cards : [];
            var interpretation = record.interpretation || {};
            var cardHtml = cards.map(function (entry, cardIndex) {
                return '<div class="detail-section">' +
                    '<div class="detail-label">' + escapeHtml(entry.position || ('位置 ' + (cardIndex + 1))) + '</div>' +
                    '<div class="detail-text">' + escapeHtml(entry.cardName || '未知牌') + ' · ' +
                        escapeHtml(entry.orientation || '') + '<br>' + escapeHtml(entry.meaning || '') +
                    '</div>' +
                '</div>';
            }).join('');

            overlay.innerHTML =
                '<div class="history-detail-modal">' +
                    '<div class="history-detail-header">' +
                        '<h2>' + iconSvg('spread') + escapeHtml(record.spreadName || '牌阵占卜') + '</h2>' +
                        '<div class="detail-date">' + escapeHtml(record.date) + '</div>' +
                    '</div>' +
                    '<div class="history-detail-body">' +
                        (record.question ? '<div class="detail-section"><div class="detail-label">问题</div><div class="detail-text">' + escapeHtml(record.question) + '</div></div>' : '') +
                        cardHtml +
                        (interpretation.overall ? '<div class="detail-section"><div class="detail-label">综合解读</div><div class="detail-text">' + escapeHtml(interpretation.overall) + '</div></div>' : '') +
                        (interpretation.themedAdvice ? '<div class="detail-section"><div class="detail-label">建议</div><div class="detail-text">' + escapeHtml(interpretation.themedAdvice) + '</div></div>' : '') +
                        aiHtml +
                    '</div>' +
                    '<button class="history-detail-close" onclick="TarotModal.close(this.closest(\'.history-detail-overlay\'))">关闭</button>' +
                '</div>';
        } else {
            overlay.innerHTML =
                '<div class="history-detail-modal">' +
                    '<div class="history-detail-header">' +
                        '<h2>' + iconSvg('cards') + escapeHtml(record.cardName || '未知牌') + '</h2>' +
                        '<div class="detail-date">' + escapeHtml(record.date) + ' · ' + escapeHtml(record.orientation || '') + '</div>' +
                    '</div>' +
                    '<div class="history-detail-body">' +
                        '<div class="detail-section"><div class="detail-label">正位含义</div><div class="detail-text">' + escapeHtml(record.meaningUpright || record.meaning || '') + '</div></div>' +
                        '<div class="detail-section"><div class="detail-label">逆位含义</div><div class="detail-text">' + escapeHtml(record.meaningReversed || '') + '</div></div>' +
                        '<div class="detail-section"><div class="detail-label">建议</div><div class="detail-text">' + escapeHtml(record.advice || '') + '</div></div>' +
                        aiHtml +
                    '</div>' +
                    '<button class="history-detail-close" onclick="TarotModal.close(this.closest(\'.history-detail-overlay\'))">关闭</button>' +
                '</div>';
        }
        document.body.appendChild(overlay);
        TarotModal.open(overlay, { remove: true });
    };

    var cloudHistoryState = { items: [], cursor: null, loading: false };

    function formatCloudDate(value) {
        if (!value) return '';
        var date = new Date(value);
        if (isNaN(date.getTime())) return String(value);
        return date.toLocaleString('zh-CN', { hour12: false });
    }

    function renderCloudHistory() {
        var list = document.getElementById('cloudHistoryList');
        var section = document.getElementById('cloudHistorySection');
        var more = document.getElementById('cloudHistoryMore');
        if (!list || !section) return;

        if (!cloudHistoryState.items.length) {
            list.innerHTML = '<div class="empty-history"><p>云端还没有记录。完成一次带 AI 解读的占卜后，会自动保存到这里。</p></div>';
        } else {
            list.innerHTML = cloudHistoryState.items.map(function (item) {
                var title = item.kind === 'spread'
                    ? (item.spreadName || '牌阵占卜')
                    : (item.kind === 'multi' ? '自由多抽' : '单牌占卜');
                var label = item.question ? '问：' + item.question : '共 ' + item.cardCount + ' 张牌';
                return '<div class="history-item" onclick="showCloudHistoryDetail(\'' + escapeHtml(item.id) + '\')" ' +
                    'role="button" tabindex="0" aria-label="查看云端记录详情">' +
                    '<div class="date">' + escapeHtml(formatCloudDate(item.createdAt)) + '</div>' +
                    '<div class="card-name">' + iconSvg('spread') + escapeHtml(title) +
                        (item.hasAi ? ' · AI' : '') + '</div>' +
                    '<div class="history-cards">' + escapeHtml(item.firstCardName || '') + '</div>' +
                    '<div class="meaning">「' + escapeHtml(label) + '」</div>' +
                '</div>';
            }).join('');
        }
        if (more) more.hidden = !cloudHistoryState.cursor;
    }

    function loadCloudHistory(reset) {
        var section = document.getElementById('cloudHistorySection');
        var status = document.getElementById('cloudHistoryStatus');
        if (!section || !window.TarotApi) return;
        section.hidden = false;
        if (cloudHistoryState.loading) return;

        cloudHistoryState.loading = true;
        if (status) status.textContent = '正在加载云端记录…';
        if (reset) {
            cloudHistoryState.items = [];
            cloudHistoryState.cursor = null;
        }

        TarotApi.listReadings({
            limit: 10,
            cursor: cloudHistoryState.cursor
        }).then(function (page) {
            cloudHistoryState.items = cloudHistoryState.items.concat(page.items || []);
            cloudHistoryState.cursor = page.nextCursor || null;
            cloudHistoryState.loading = false;
            if (status) status.textContent = page.total ? '共 ' + page.total + ' 条云端记录' : '';
            renderCloudHistory();
        }).catch(function (error) {
            cloudHistoryState.loading = false;
            if (status) status.textContent = '云端记录暂时不可用：' + (error && error.message ? error.message : '请稍后再试');
        });
    }

    function buildCloudHistoryOverlay(data) {
        var reading = data.reading;
        var session = data.session;
        var messages = data.messages || [];
        var assistant = messages.filter(function (message) { return message.role === 'assistant'; }).pop();
        var cards = reading.cards || [];
        var cardHtml = cards.map(function (entry) {
            return '<div class="detail-section">' +
                '<div class="detail-label">' + escapeHtml(entry.positionName || ('位置 ' + (entry.positionIndex + 1))) + '</div>' +
                '<div class="detail-text">' + escapeHtml(entry.cardName || '未知牌') + ' · ' +
                    escapeHtml(entry.orientation || '') + '<br>' + escapeHtml(entry.meaning || '') +
                '</div>' +
            '</div>';
        }).join('');
        var aiHtml = '';
        if (session && (session.lastVerdict || assistant)) {
            aiHtml += '<div class="detail-section"><div class="detail-label">AI 解读</div>' +
                '<div class="detail-text">' + escapeHtml(assistant ? assistant.content : session.lastVerdict).replace(/\n/g, '<br>') + '</div></div>';
        }
        if (session && session.status === 'active') {
            aiHtml += '<div id="cloudFollowupContainer"></div>';
        }

        var overlay = document.createElement('div');
        overlay.id = 'historyDetailOverlay';
        overlay.className = 'history-detail-overlay';
        overlay.innerHTML =
            '<div class="history-detail-modal">' +
                '<div class="history-detail-header">' +
                    '<h2>' + iconSvg('spread') + escapeHtml(reading.spreadName || '占卜记录') + '</h2>' +
                    '<div class="detail-date">' + escapeHtml(formatCloudDate(reading.createdAt)) + '</div>' +
                '</div>' +
                '<div class="history-detail-body">' +
                    (reading.question ? '<div class="detail-section"><div class="detail-label">问题</div><div class="detail-text">' + escapeHtml(reading.question) + '</div></div>' : '') +
                    cardHtml + aiHtml +
                '</div>' +
                '<button class="history-detail-close" onclick="TarotModal.close(this.closest(\'.history-detail-overlay\'))">关闭</button>' +
            '</div>';
        document.body.appendChild(overlay);
        TarotModal.open(overlay, { remove: true });

        if (session && session.status === 'active' && window.AIAnalyzer && window.TarotSession) {
            var localCards = cards.map(function (entry, index) {
                return {
                    card: {
                        id: entry.cardId,
                        name: entry.cardName,
                        type: entry.cardType || 'major',
                        suit: entry.cardSuit || '',
                        number: entry.cardNumber || 0
                    },
                    orientation: entry.orientation || '正位',
                    position: entry.positionName || ('第 ' + (index + 1) + ' 张')
                };
            });
            var localReading = {
                spreadId: reading.spreadId,
                spreadName: reading.spreadName,
                question: reading.question || '',
                cards: localCards
            };
            var localSession = window.TarotSession.create(localReading, {
                id: session.id,
                depth: session.depth || 'followup'
            });
            localSession.lastVerdict = session.lastVerdict || '';
            window.TarotSession.save(localSession);
            window.AIAnalyzer._reading = localReading;
            window.AIAnalyzer._session = localSession;
            window.AIAnalyzer._serverReadingId = reading.id;
            window.AIAnalyzer._serverSessionId = session.id;
            window.AIAnalyzer.showFollowupUI('cloudFollowupContainer');
        }
    }

    window.showCloudHistoryDetail = function (id) {
        if (!window.TarotApi) return;
        TarotApi.getReadingDetail(id).then(function (detail) {
            var sessions = detail.aiSessions || [];
            if (!sessions.length) return { reading: detail.reading, session: null, messages: [] };
            return TarotApi.getAiSession(sessions[0].id).then(function (payload) {
                return { reading: detail.reading, session: payload.session, messages: payload.messages || [] };
            });
        }).then(buildCloudHistoryOverlay).catch(function (error) {
            alert('云端记录加载失败：' + (error && error.message ? error.message : '请稍后再试'));
        });
    };

    function initHistoryPage() {
        var clearBtn = document.getElementById('clearHistoryBtn');
        var refreshBtn = document.getElementById('refreshBtn');

        if (!clearBtn && !refreshBtn) return;

        renderHistoryList();
        loadCloudHistory(true);

        var moreBtn = document.getElementById('cloudHistoryMore');
        if (moreBtn) {
            moreBtn.onclick = function () { loadCloudHistory(false); };
        }

        if (clearBtn) {
            clearBtn.onclick = function () {
                if (!confirm('确定要清空所有历史记录吗？云端记录也会一并删除。')) return;
                HistoryStore.clear();
                renderHistoryList();
                if (window.TarotApi) {
                    TarotApi.clearReadings().then(function () {
                        loadCloudHistory(true);
                    }).catch(function () {
                        loadCloudHistory(true);
                    });
                }
            };
        }
        if (refreshBtn) {
            refreshBtn.onclick = function () {
                renderHistoryList();
                loadCloudHistory(true);
            };
        }
    }

    // ==================== AI 深度解读引擎 ====================
    var AIAnalyzer = {
        API_KEY_STORAGE: 'tarot_deepseek_key',
        API_URL: 'https://api.deepseek.com/chat/completions',
        API_MODEL: 'deepseek-chat',
        _conversationHistory: [],  // 多轮对话历史
        _lastContainerId: null,

        getKey: function () {
            try {
                return localStorage.getItem(this.API_KEY_STORAGE) || '';
            } catch (e) { return ''; }
        },

        setKey: function (key) {
            try {
                localStorage.setItem(this.API_KEY_STORAGE, key.trim());
            } catch (e) {}
        },

        isConfigured: function () {
            return this.getKey().length > 0;
        },

        buildPrompt: function (cards, mode) {
            var cardLines = '';
            if (mode === 'single') {
                var c = cards;
                cardLines = '抽到的牌：' + c.name + '（' + c.orientation + '）\n牌面含义：' + c.meaning;
                if (c.position) cardLines += '\n牌位：' + c.position;
                if (c.positionDesc) cardLines += '\n牌位说明：' + c.positionDesc;
            } else {
                cardLines = '共抽取 ' + cards.length + ' 张牌：\n';
                cards.forEach(function (entry, i) {
                    var c = entry.card;
                    var position = entry.position || c.position || ('第' + (i + 1) + '张');
                    var positionDesc = entry.positionDesc || c.positionDesc || '';
                    cardLines += (i + 1) + '. 牌位：' + position;
                    if (positionDesc) cardLines += '（' + positionDesc + '）';
                    cardLines += '\n   牌：' + c.name + '（' + entry.orientation + '）\n';
                    cardLines += '   含义：' + (entry.orientation === '逆位' ? c.reverse : c.meaning) + '\n';
                });
            }

            return '你是一位资深的塔罗牌解读师，精通78张塔罗牌的象征意义和占卜解读。请按每个牌位把整组牌讲成一个连贯、自然的故事，不要逐张报含义，也不要堆砌术语。\n\n' +
                '解读要求：\n1. 先用一句话点明故事主线\n2. 按牌位说明事情如何从起点发展到落点，让前后牌形成因果和情绪上的连接\n3. 只给三条具体、今天就能开始的行动建议\n4. 最后留下一个值得占卜者诚实回答的反问\n5. 语气温暖、克制、有洞察力，整体 250-450 字\n\n' + cardLines;
        },

        _localEntries: function (cards, mode) {
            var list = Array.isArray(cards) ? cards : [cards];

            return list.map(function (entry, index) {
                var card = entry && entry.card ? entry.card : entry;
                if (!card) return null;
                var orientation = entry.orientation || card.orientation || '正位';
                return {
                    card: card,
                    orientation: orientation,
                    meaning: entry.meaning || (orientation === '逆位' ? card.reverse : card.meaning),
                    position: entry.position || card.position || (mode === 'single' ? '当下' : '第 ' + (index + 1) + ' 张'),
                    positionDesc: entry.positionDesc || card.positionDesc || ''
                };
            }).filter(function (entry) {
                return Boolean(entry);
            });
        },

        _localQuestion: function (promptOverride) {
            var match = String(promptOverride || '').match(/(?:问题|占卜问题)[：:]\s*([^\n]+)/);
            return match ? match[1].trim() : '';
        },

        _localDeepLayer: function (entry, index, total) {
            var card = entry.card;
            var reversed = entry.orientation === '逆位';
            var stage = total === 1
                ? '当下'
                : (index === 0 ? '起点' : (index === total - 1 ? '落点' : '过程'));
            var elementText = card.element ? '这股' + card.element + '元素的能量' : '这张牌的能量';

            if (reversed) {
                return stage + '的' + elementText + '正在向内收紧，提醒你先辨认阻力来自恐惧、疲惫，还是尚未说清的边界。';
            }
            return stage + '的' + elementText + '已经有可用的现实抓手，重点是把它落到一个能被验证的具体动作。';
        },

        buildLocalReadingHtml: function (cards, mode, promptOverride, note) {
            var self = this;
            var entries = self._localEntries(cards, mode);
            if (!entries.length) {
                return '<p class="ai-error-msg">当前牌面信息不足，请重新抽牌后再试。</p>';
            }

            var question = self._localQuestion(promptOverride);
            var summary = ReadingSummary.build(entries, { question: question });
            var chapters = entries.map(function (entry, index) {
                var name = entry.card.name || '未知牌';
                var position = entry.position || ('第 ' + (index + 1) + ' 张');
                var advice = entry.card.advice || '把牌面的提醒转成一个今天可以完成的小动作。';
                return '<article class="ai-local-chapter">' +
                    '<div class="ai-local-chapter-head">' +
                        '<span class="ai-local-position">' + self.escapeHtml(position) + '</span>' +
                        '<h4>' + self.escapeHtml(name) +
                            '<span class="' + (entry.orientation === '逆位' ? 'is-reversed' : 'is-upright') + '">' +
                                self.escapeHtml(entry.orientation) +
                            '</span>' +
                        '</h4>' +
                    '</div>' +
                    '<dl class="ai-local-layers">' +
                        '<div><dt>牌面</dt><dd>' + self.escapeHtml(entry.meaning || '这张牌邀请你回到当下。') + '</dd></div>' +
                        '<div><dt>深层</dt><dd>' + self.escapeHtml(self._localDeepLayer(entry, index, entries.length)) + '</dd></div>' +
                        '<div><dt>行动</dt><dd>' + self.escapeHtml(advice) + '</dd></div>' +
                    '</dl>' +
                '</article>';
            }).join('');

            var actions = summary.actions.map(function (action, index) {
                return '<li><span>0' + (index + 1) + '</span><p>' + self.escapeHtml(action) + '</p></li>';
            }).join('');

            return '<div class="ai-analysis-section ai-local-reading">' +
                '<div class="ai-header">' +
                    iconSvg('sparkle') +
                    '<span>离线深度解读</span>' +
                    '<span class="ai-stream-status is-complete">无需 Key</span>' +
                '</div>' +
                '<div class="ai-local-body">' +
                    (note ? '<p class="ai-local-note">' + self.escapeHtml(note) + '</p>' : '') +
                    '<section class="ai-local-core" aria-label="故事主线">' +
                        '<span class="ai-local-label">故事主线</span>' +
                        '<p>' + self.escapeHtml(summary.core) + '</p>' +
                    '</section>' +
                    '<section class="ai-local-story" aria-label="按牌位解读">' + chapters + '</section>' +
                    '<section class="ai-local-action-block" aria-label="可执行建议">' +
                        '<span class="ai-local-label">三条可执行建议</span>' +
                        '<ol class="ai-local-actions">' + actions + '</ol>' +
                    '</section>' +
                    '<section class="ai-local-question" aria-label="反思问题">' +
                        '<span class="ai-local-label">留给你的问题</span>' +
                        '<p>' + self.escapeHtml(summary.question) + '</p>' +
                    '</section>' +
                    '<div class="ai-local-footer">' +
                        '<p>本次由本地 78 张牌义库生成。服务端 AI 暂不可用时可重新尝试，无需配置任何 Key。</p>' +
                        '<button type="button" class="btn btn-secondary btn-sm" id="aiLocalRetryBtn">' +
                            iconSvg('ai') + '<span>重新尝试 AI 解读</span>' +
                        '</button>' +
                    '</div>' +
                '</div>' +
            '</div>';
        },

        showLocalReading: function (containerId, cards, mode, promptOverride, note) {
            var container = document.getElementById(containerId);
            if (!container) return;
            var self = this;
            container.innerHTML = self.buildLocalReadingHtml(cards, mode, promptOverride, note);
            var retryBtn = document.getElementById('aiLocalRetryBtn');
            if (retryBtn) {
                retryBtn.onclick = function () {
                    self.trigger(cards, mode, containerId, promptOverride);
                };
            }
        },

        // ==================== 2.0 解读管线 ====================
        AI_PARAMS: {
            simple: { temperature: 0.7, max_tokens: 700 },
            standard: { temperature: 0.7, max_tokens: 1200 },
            complex: { temperature: 0.65, max_tokens: 1800 },
            followup: { temperature: 0.65, max_tokens: 900 }
        },
        _activeRequest: null,
        _session: null,
        _reading: null,
        _aiByHistoryId: {},
        _serverReadingId: null,
        _serverSessionId: null,
        _serverDepth: null,

        _normalizeReading: function (cards, mode, options) {
            var opts = options || {};
            var source = opts.reading || {};
            var question = String(opts.question || source.question || '').trim();
            if (!question && opts.promptOverride) {
                var match = String(opts.promptOverride).match(/(?:问题|占卜问题)[：:]\s*([^\n]+)/);
                if (match) question = match[1].trim();
            }
            var entries = source.cards && source.cards.length
                ? source.cards.map(function (entry) {
                    var card = entry && entry.card ? entry.card : entry;
                    return {
                        card: card,
                        orientation: entry.orientation || '正位',
                        meaning: entry.meaning || (entry.orientation === '逆位' ? card.reverse : card.meaning),
                        position: entry.position || card.position || '第' + (source.cards.indexOf(entry) + 1) + '张',
                        positionDesc: entry.positionDesc || '',
                        layer: entry.layer || ''
                    };
                })
                : this._localEntries(cards, mode);

            return {
                spreadId: source.spreadId || (mode === 'single' ? 'single' : mode),
                spreadName: source.spreadName || (mode === 'single' ? '单牌占卜' : (mode === 'multi' ? '自由多抽' : '牌阵占卜')),
                layoutType: source.layoutType || '',
                question: question,
                cards: entries,
                historyId: opts.historyId || source.historyId || null
            };
        },

        _composeReadingPrompt: function (reading, mode) {
            var questionAnalysis = window.TarotAnalysis
                ? window.TarotAnalysis.analyzeQuestion(reading.question, {
                    cardCount: reading.cards.length,
                    reversalCount: reading.cards.filter(function (entry) { return entry.orientation === '逆位'; }).length
                })
                : null;
            var spreadAnalysis = window.TarotAnalysis
                ? window.TarotAnalysis.analyzeSpread(reading)
                : null;
            return window.TarotPrompt.composeReading({
                mode: mode,
                reading: reading,
                questionAnalysis: questionAnalysis,
                spreadAnalysis: spreadAnalysis
            });
        },

        _paramsFor: function (depth) {
            return this.AI_PARAMS[depth] || this.AI_PARAMS.standard;
        },

        _streamRequest: function (messages, params, handlers) {
            var self = this;
            var apiKey = self.getKey();
            if (!apiKey) {
                handlers.onError({ type: 'auth', status: 401 });
                return null;
            }

            if (self._activeRequest) {
                try { self._activeRequest.abort(); } catch (e) {}
            }
            var controller = null;
            try {
                if (typeof AbortController !== 'undefined') controller = new AbortController();
            } catch (e) {}
            if (controller) self._activeRequest = controller;

            var requestOptions = {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': 'Bearer ' + apiKey
                },
                body: JSON.stringify({
                    model: self.API_MODEL,
                    messages: messages,
                    temperature: params.temperature,
                    max_tokens: params.max_tokens,
                    stream: true
                })
            };
            if (controller) requestOptions.signal = controller.signal;

            fetch(self.API_URL, requestOptions).then(function (response) {
                if (response.status === 401) {
                    self.setKey('');
                    self._activeRequest = null;
                    handlers.onError({ type: 'auth', status: 401 });
                    return;
                }
                if (!response.ok) {
                    response.text().then(function (txt) {
                        var msg = '请求失败（状态码：' + response.status + '）';
                        try {
                            var err = JSON.parse(txt);
                            msg = (err.error && err.error.message) || msg;
                        } catch (e) {}
                        self._activeRequest = null;
                        handlers.onError({ type: 'http', status: response.status, message: msg });
                    });
                    return;
                }
                if (!response.body || !response.body.getReader) {
                    self._activeRequest = null;
                    handlers.onError({ type: 'network' });
                    return;
                }

                var reader = response.body.getReader();
                var decoder = new TextDecoder();
                var buffer = '';
                var fullText = '';
                var usage = null;
                var finished = false;

                function finish() {
                    if (finished) return;
                    finished = true;
                    if (self._activeRequest === controller) self._activeRequest = null;
                    handlers.onDone(fullText, usage);
                }

                function read() {
                    reader.read().then(function (result) {
                        if (finished) return;
                        if (result.done) {
                            finish();
                            return;
                        }
                        var parsed = window.TarotSession.parseChunk(
                            buffer,
                            decoder.decode(result.value, { stream: true })
                        );
                        buffer = parsed.buffer;
                        parsed.events.forEach(function (event) {
                            if (finished) return;
                            if (event.type === 'done') {
                                finish();
                                return;
                            }
                            if (event.type !== 'data' || !event.payload) return;
                            if (event.payload.usage) usage = event.payload.usage;
                            var delta = event.payload.choices && event.payload.choices[0] &&
                                event.payload.choices[0].delta;
                            if (delta && delta.content) {
                                fullText += delta.content;
                                handlers.onDelta(fullText);
                            }
                        });
                        if (finished) return;
                        read();
                    }).catch(function (err) {
                        if (err && err.name === 'AbortError') return;
                        if (fullText) {
                            finish();
                        } else {
                            if (self._activeRequest === controller) self._activeRequest = null;
                            handlers.onError({ type: 'network', error: err });
                        }
                    });
                }
                read();
            }).catch(function (err) {
                if (err && err.name === 'AbortError') return;
                if (self._activeRequest === controller) self._activeRequest = null;
                handlers.onError({ type: 'network', error: err });
            });

            return controller;
        },

        _streamServer: function (sessionId, content, handlers) {
            var self = this;
            var callbacks = handlers || {};
            if (!window.TarotApi || !window.TarotApi.streamAi) {
                callbacks.onError({ type: 'network', message: '后端服务未加载' });
                return null;
            }
            if (self._activeRequest) {
                try { self._activeRequest.abort(); } catch (e) {}
            }
            var request = window.TarotApi.streamAi(sessionId, content, {
                onMeta: function (meta) {
                    self._serverDepth = meta.depth || self._serverDepth;
                },
                onDelta: callbacks.onDelta,
                onDone: function (fullText, payload) {
                    if (self._activeRequest === request) self._activeRequest = null;
                    if (callbacks.onDone) callbacks.onDone(fullText, payload);
                },
                onError: function (error) {
                    if (self._activeRequest === request) self._activeRequest = null;
                    if (callbacks.onError) callbacks.onError(error);
                }
            });
            self._activeRequest = request;
            return request;
        },

        _ensureServerReading: function (reading, options) {
            var self = this;
            var opts = options || {};
            if (self._serverReadingId) return Promise.resolve(self._serverReadingId);
            if (opts.serverReadingId) {
                self._serverReadingId = opts.serverReadingId;
                return Promise.resolve(self._serverReadingId);
            }
            if (!window.TarotApi || !window.TarotApi.createReading) {
                return Promise.reject(new Error('后端服务未加载'));
            }
            var kind = reading.spreadId === 'single'
                ? 'single'
                : (reading.spreadId === 'free-multi' ? 'multi' : 'spread');
            var cards = reading.cards.map(function (entry, index) {
                var card = entry.card || entry;
                return {
                    cardId: card.id,
                    orientation: entry.orientation || '正位',
                    positionIndex: index,
                    positionKey: entry.positionKey || '',
                    positionName: entry.position || ('第 ' + (index + 1) + ' 张'),
                    positionDesc: entry.positionDesc || ''
                };
            });
            var legacyId = opts.historyId != null
                ? 'web-history-' + opts.historyId
                : 'web-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
            return window.TarotApi.createReading({
                kind: kind,
                spreadId: reading.spreadId,
                question: reading.question || '',
                clientLegacyId: legacyId,
                cards: cards
            }).then(function (created) {
                self._serverReadingId = created.id;
                return created.id;
            });
        },

        _attachAiToHistory: function (reading, session, text) {
            var historyId = session.historyId || reading.historyId;
            var assistantTurns = session.turns.filter(function (turn) {
                return turn.role === 'assistant';
            }).map(function (turn) {
                return turn.content;
            });
            var payload = {
                aiReading: assistantTurns[0] || text,
                aiVerdict: session.lastVerdict || '',
                aiSessionId: session.id,
                aiUpdatedAt: new Date().toISOString(),
                aiFollowups: assistantTurns.slice(1)
            };
            if (historyId != null) this._aiByHistoryId[historyId] = payload;

            if (!window.HistoryStore || historyId == null) return;
            var history = window.HistoryStore.getAll();
            for (var i = 0; i < history.length; i++) {
                if (history[i] && String(history[i].id) === String(historyId)) {
                    history[i].aiReading = payload.aiReading;
                    history[i].aiVerdict = payload.aiVerdict;
                    history[i].aiSessionId = payload.aiSessionId;
                    history[i].aiUpdatedAt = payload.aiUpdatedAt;
                    history[i].aiFollowups = payload.aiFollowups;
                    window.HistoryStore.add(history[i]);
                    break;
                }
            }
        },

        getAiRecord: function (historyId) {
            return historyId != null ? (this._aiByHistoryId[historyId] || null) : null;
        },

        _finishReading: function (fullText, session, reading, containerId, payload, composed) {
            if (!fullText) {
                this.showLocalReading(
                    containerId,
                    reading.cards,
                    reading.cards.length === 1 ? 'single' : 'spread',
                    reading.question ? '问题：' + reading.question : '',
                    'AI 没有返回内容，已切换为离线深度解读。'
                );
                return;
            }
            if (!session || !window.TarotSession) {
                this.showFollowupUI(containerId);
                return;
            }
            var usage = payload && payload.usage ? payload.usage : null;
            var verdict = payload && payload.verdict ? payload.verdict : null;
            window.TarotSession.addTurn(session, 'assistant', fullText);
            if (verdict) {
                session.lastVerdict = verdict;
            } else {
                window.TarotSession.setVerdict(session, fullText);
            }
            var promptTokens = usage && (usage.promptTokens || usage.prompt_tokens)
                ? (usage.promptTokens || usage.prompt_tokens)
                : (composed && composed.meta ? composed.meta.estimatedTokens : 0);
            var completionTokens = usage && (usage.completionTokens || usage.completion_tokens)
                ? (usage.completionTokens || usage.completion_tokens)
                : window.TarotSession.estimate(fullText);
            window.TarotSession.setUsage(session, {
                prompt_tokens: promptTokens,
                completion_tokens: completionTokens,
                total_tokens: (usage && (usage.totalTokens || usage.total_tokens)) || (promptTokens + completionTokens)
            });
            window.TarotSession.save(session);
            this._attachAiToHistory(reading, session, fullText);
            this.showFollowupUI(containerId);
        },

        analyzeStream: function (cards, mode, containerId, promptOverride, options) {
            var self = this;
            var opts = options || {};
            var reading = self._normalizeReading(cards, mode, {
                question: opts.question,
                reading: opts.reading,
                promptOverride: promptOverride,
                historyId: opts.historyId
            });
            var depth = opts.depth || 'standard';

            self.showStreaming(containerId);
            self._lastContainerId = containerId;
            self._reading = reading;
            self._serverReadingId = opts.serverReadingId || null;
            self._serverSessionId = null;

            var contentEl = document.getElementById('aiStreamContent');
            var statusEl = document.getElementById('aiStreamStatus');
            if (statusEl) statusEl.textContent = '正在连接服务端...';

            if (!window.TarotApi) {
                self.showLocalReading(
                    containerId,
                    reading.cards,
                    reading.cards.length === 1 ? 'single' : 'spread',
                    reading.question ? '问题：' + reading.question : '',
                    '后端服务未加载，已使用离线深度解读。'
                );
                return;
            }

            var localSession = window.TarotSession
                ? window.TarotSession.create(reading, {
                    depth: depth,
                    historyId: opts.historyId || reading.historyId,
                    question: reading.question
                })
                : null;
            self._session = localSession;
            if (localSession && reading.question && window.TarotSession) {
                window.TarotSession.addTurn(localSession, 'user', reading.question);
                window.TarotSession.save(localSession);
            }

            self._ensureServerReading(reading, opts).then(function (readingId) {
                if (statusEl) statusEl.textContent = '正在准备解读...';
                return window.TarotApi.createAiSession(readingId, opts.depth || null);
            }).then(function (session) {
                self._serverSessionId = session.id;
                self._serverDepth = session.depth;
                if (statusEl) statusEl.textContent = 'AI 正在生成...';
                self._streamServer(session.id, '', {
                    onDelta: function (fullText) {
                        if (contentEl) {
                            contentEl.innerHTML = self.escapeHtml(fullText).replace(/\n/g, '<br>');
                            contentEl.scrollTop = contentEl.scrollHeight;
                        }
                    },
                    onDone: function (fullText, payload) {
                        if (statusEl) statusEl.textContent = '解读完成';
                        self._finishReading(fullText, localSession, reading, containerId, payload, null);
                    },
                    onError: function (err) {
                        var note = 'AI 服务暂时不可用，已自动切换为离线深度解读。';
                        if (err && err.type === 'aborted') {
                            note = '本次解读已取消，已切换为离线深度解读。';
                        } else if (err && err.message) {
                            note = err.message + '，已切换为离线深度解读。';
                        }
                        self.showLocalReading(
                            containerId,
                            reading.cards,
                            reading.cards.length === 1 ? 'single' : 'spread',
                            reading.question ? '问题：' + reading.question : '',
                            note
                        );
                    }
                });
            }).catch(function (error) {
                self.showLocalReading(
                    containerId,
                    reading.cards,
                    reading.cards.length === 1 ? 'single' : 'spread',
                    reading.question ? '问题：' + reading.question : '',
                    (error && error.message ? error.message : '服务端暂不可用') + '，已使用离线深度解读。'
                );
            });
        },

        // 兼容旧入口：AI 引擎模块缺失时仍可使用原来的流式解读
        _analyzeStreamLegacy: function (cards, mode, containerId, promptOverride) {
            var self = this;
            var apiKey = self.getKey();

            if (!apiKey) {
                self.showLocalReading(containerId, cards, mode, promptOverride);
                return;
            }

            self.showStreaming(containerId);
            self._lastContainerId = containerId;
            var contentEl = document.getElementById('aiStreamContent');
            var statusEl = document.getElementById('aiStreamStatus');
            var fullText = '';

            // 重置对话历史
            self._conversationHistory = [
                { role: 'system', content: '你是一位专业的塔罗牌占卜师，擅长用温暖、富有洞察力的语言解读牌面。' }
            ];

            var prompt = promptOverride || self.buildPrompt(cards, mode);
            self._conversationHistory.push({ role: 'user', content: prompt });

            fetch(self.API_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': 'Bearer ' + apiKey
                },
                body: JSON.stringify({
                    model: self.API_MODEL,
                    messages: self._conversationHistory,
                    temperature: 0.8,
                    max_tokens: 1024,
                    stream: true
                })
            }).then(function (response) {
                if (response.status === 401) {
                    self.setKey('');
                    self.showLocalReading(
                        containerId,
                        cards,
                        mode,
                        promptOverride,
                        '在线 AI 暂不可用，本次已自动切换为离线深度解读。'
                    );
                    return;
                }
                if (!response.ok) {
                    response.text().then(function (txt) {
                        var msg = '请求失败（状态码：' + response.status + '）';
                        try {
                            var err = JSON.parse(txt);
                            msg = (err.error && err.error.message) || msg;
                        } catch (e) {}
                        self.showLocalReading(
                            containerId,
                            cards,
                            mode,
                            promptOverride,
                            msg + '，已自动切换为离线深度解读。'
                        );
                    });
                    return;
                }

                if (statusEl) statusEl.textContent = 'AI 正在生成...';

                var reader = response.body.getReader();
                var decoder = new TextDecoder();
                var buffer = '';

                function read() {
                    reader.read().then(function (result) {
                        if (result.done) {
                            if (statusEl) statusEl.textContent = '解读完成';
                            // 保存 AI 回复到对话历史
                            if (fullText) {
                                self._conversationHistory.push({ role: 'assistant', content: fullText });
                                self.showFollowupUI(containerId);
                            }
                            return;
                        }

                        buffer += decoder.decode(result.value, { stream: true });
                        var lines = buffer.split('\n');
                        buffer = lines.pop() || '';

                        for (var i = 0; i < lines.length; i++) {
                            var line = lines[i].trim();
                            if (!line || !line.startsWith('data:')) continue;
                            var data = line.substring(5).trim();
                            if (data === '[DONE]') {
                                if (statusEl) statusEl.textContent = '解读完成';
                                if (fullText) {
                                    self._conversationHistory.push({ role: 'assistant', content: fullText });
                                    self.showFollowupUI(containerId);
                                }
                                return;
                            }
                            try {
                                var parsed = JSON.parse(data);
                                var delta = parsed.choices && parsed.choices[0] && parsed.choices[0].delta;
                                if (delta && delta.content) {
                                    fullText += delta.content;
                                    if (contentEl) {
                                        contentEl.innerHTML = self.escapeHtml(fullText).replace(/\n/g, '<br>');
                                        contentEl.scrollTop = contentEl.scrollHeight;
                                    }
                                }
                            } catch (e) {}
                        }

                        read();
                    }).catch(function (err) {
                        if (fullText) {
                            if (statusEl) statusEl.textContent = '解读完成';
                            self._conversationHistory.push({ role: 'assistant', content: fullText });
                            self.showFollowupUI(containerId);
                        } else {
                            self.showLocalReading(
                                containerId,
                                cards,
                                mode,
                                promptOverride,
                                'AI 服务暂时不可用，已自动切换为离线深度解读。'
                            );
                        }
                    });
                }

                read();
            }).catch(function () {
                self.showLocalReading(
                    containerId,
                    cards,
                    mode,
                    promptOverride,
                    'AI 服务暂时不可用，已自动切换为离线深度解读。'
                );
            });
        },

        // 显示追问 UI
        showFollowupUI: function (containerId) {
            var container = document.getElementById(containerId);
            if (!container) return;
            // 避免重复添加
            if (container.querySelector('.ai-followup')) return;

            var followupHtml =
                '<div class="ai-followup">' +
                    '<div class="ai-followup-divider"></div>' +
                    '<div class="ai-followup-label">' + iconSvg('chat') + '<span>对解读有疑问？继续向 AI 提问</span></div>' +
                    '<div class="ai-followup-input-wrap">' +
                        '<input type="text" id="aiFollowupInput" class="ai-followup-input" placeholder="例如：这张牌逆位对感情有什么影响？" />' +
                        '<button class="btn btn-ai" id="aiFollowupBtn">发送</button>' +
                    '</div>' +
                    '<div class="ai-followup-history" id="aiFollowupHistory"></div>' +
                '</div>';
            container.insertAdjacentHTML('beforeend', followupHtml);

            var self = this;
            var input = document.getElementById('aiFollowupInput');
            var btn = document.getElementById('aiFollowupBtn');

            function send() {
                var q = input.value.trim();
                if (!q) return;
                input.value = '';
                self.askFollowup(q, containerId);
            }

            btn.onclick = send;
            input.onkeydown = function (e) {
                if (e.key === 'Enter' || e.keyCode === 13) send();
            };
        },

        askFollowup: function (question, containerId) {
            var self = this;
            var q = String(question || '').trim();
            if (!q) return;
            if (!self._serverSessionId) {
                var offlineEl = document.getElementById('aiFollowupHistory');
                if (offlineEl) {
                    offlineEl.insertAdjacentHTML('beforeend',
                        '<div class="ai-chat-msg ai-chat-ai"><b>AI：</b> 当前是离线解读，暂时无法追问。请点击“重新生成”使用在线 AI 解读。</div>'
                    );
                }
                return;
            }
            if (self._activeRequest) {
                var waitEl = document.getElementById('aiFollowupHistory');
                if (waitEl) {
                    waitEl.insertAdjacentHTML('beforeend',
                        '<div class="ai-chat-msg ai-chat-ai"><b>AI：</b> 当前解读还在生成，请稍等完成后再追问。</div>'
                    );
                }
                return;
            }

            var historyEl = document.getElementById('aiFollowupHistory');
            if (!historyEl) return;

            historyEl.insertAdjacentHTML('beforeend',
                '<div class="ai-chat-msg ai-chat-user"><b>你：</b> ' + self.escapeHtml(q) + '</div>'
            );

            var replyId = 'aiReply_' + Date.now();
            historyEl.insertAdjacentHTML('beforeend',
                '<div class="ai-chat-msg ai-chat-ai" id="' + replyId + '"><b>AI：</b> <span class="ai-chat-typing">思考中...</span></div>'
            );
            historyEl.scrollTop = historyEl.scrollHeight;

            var session = self._session;
            if (session && window.TarotSession) {
                window.TarotSession.addTurn(session, 'user', q);
                window.TarotSession.save(session);
            }

            var replyEl = document.getElementById(replyId);
            self._streamServer(self._serverSessionId, q, {
                onDelta: function (fullText) {
                    if (replyEl) {
                        replyEl.innerHTML = '<b>AI：</b> ' + self.escapeHtml(fullText).replace(/\n/g, '<br>');
                        historyEl.scrollTop = historyEl.scrollHeight;
                    }
                },
                onDone: function (fullText, payload) {
                    if (!fullText) {
                        if (replyEl) replyEl.innerHTML = '<b>AI：</b> <span class="ai-chat-error">AI 没有返回内容，请重试</span>';
                        return;
                    }
                    if (session && window.TarotSession) {
                        window.TarotSession.addTurn(session, 'assistant', fullText);
                        if (payload && payload.verdict) {
                            session.lastVerdict = payload.verdict;
                        } else {
                            window.TarotSession.setVerdict(session, fullText);
                        }
                        var usage = payload && payload.usage ? payload.usage : null;
                        window.TarotSession.setUsage(session, {
                            prompt_tokens: (usage && (usage.promptTokens || usage.prompt_tokens)) || 0,
                            completion_tokens: (usage && (usage.completionTokens || usage.completion_tokens)) ||
                                window.TarotSession.estimate(fullText),
                            total_tokens: (usage && (usage.totalTokens || usage.total_tokens)) || 0
                        });
                        window.TarotSession.save(session);
                        self._attachAiToHistory(self._reading || session, session, fullText);
                    }
                },
                onError: function (err) {
                    if (replyEl) {
                        var msg = err && err.type === 'aborted'
                            ? '本次追问已取消'
                            : (err && err.message ? err.message : '请求失败，请稍后重试');
                        replyEl.innerHTML = '<b>AI：</b> <span class="ai-chat-error">' + self.escapeHtml(msg) + '</span>';
                    }
                }
            });
        },

        // 追问（旧实现，仅在 AI 引擎模块缺失时兜底）
        _legacyAskFollowup: function (question, containerId) {
            var self = this;
            var apiKey = self.getKey();
            if (!apiKey) {
                self.showKeyModal();
                return;
            }

            var historyEl = document.getElementById('aiFollowupHistory');
            if (!historyEl) return;

            // 显示用户问题
            historyEl.insertAdjacentHTML('beforeend',
                '<div class="ai-chat-msg ai-chat-user"><b>你：</b> ' + self.escapeHtml(question) + '</div>'
            );

            // 创建 AI 回复占位
            var replyId = 'aiReply_' + Date.now();
            historyEl.insertAdjacentHTML('beforeend',
                '<div class="ai-chat-msg ai-chat-ai" id="' + replyId + '"><b>AI：</b> <span class="ai-chat-typing">思考中...</span></div>'
            );
            historyEl.scrollTop = historyEl.scrollHeight;

            // 添加到对话历史
            self._conversationHistory.push({ role: 'user', content: question });

            fetch(self.API_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': 'Bearer ' + apiKey
                },
                body: JSON.stringify({
                    model: self.API_MODEL,
                    messages: self._conversationHistory,
                    temperature: 0.8,
                    max_tokens: 1024,
                    stream: true
                })
            }).then(function (response) {
                if (!response.ok) {
                    var replyEl = document.getElementById(replyId);
                    if (replyEl) replyEl.innerHTML = '<b>AI：</b> <span class="ai-chat-error">请求失败，请重试</span>';
                    return;
                }

                var reader = response.body.getReader();
                var decoder = new TextDecoder();
                var buffer = '';
                var fullText = '';
                var replyEl = document.getElementById(replyId);

                function read() {
                    reader.read().then(function (result) {
                        if (result.done) {
                            if (fullText) {
                                self._conversationHistory.push({ role: 'assistant', content: fullText });
                            }
                            return;
                        }
                        buffer += decoder.decode(result.value, { stream: true });
                        var lines = buffer.split('\n');
                        buffer = lines.pop() || '';
                        for (var i = 0; i < lines.length; i++) {
                            var line = lines[i].trim();
                            if (!line || !line.startsWith('data:')) continue;
                            var data = line.substring(5).trim();
                            if (data === '[DONE]') {
                                if (fullText) {
                                    self._conversationHistory.push({ role: 'assistant', content: fullText });
                                }
                                return;
                            }
                            try {
                                var parsed = JSON.parse(data);
                                var delta = parsed.choices && parsed.choices[0] && parsed.choices[0].delta;
                                if (delta && delta.content) {
                                    fullText += delta.content;
                                    if (replyEl) {
                                        replyEl.innerHTML = '<b>AI：</b> ' + self.escapeHtml(fullText).replace(/\n/g, '<br>');
                                        historyEl.scrollTop = historyEl.scrollHeight;
                                    }
                                }
                            } catch (e) {}
                        }
                        read();
                    }).catch(function () {
                        if (replyEl && !fullText) {
                            replyEl.innerHTML = '<b>AI：</b> <span class="ai-chat-error">网络错误</span>';
                        }
                    });
                }
                read();
            }).catch(function () {
                var replyEl = document.getElementById(replyId);
                if (replyEl) replyEl.innerHTML = '<b>AI：</b> <span class="ai-chat-error">网络连接失败</span>';
            });
        },

        escapeHtml: function (text) {
            var div = document.createElement('div');
            div.textContent = text;
            return div.innerHTML;
        },

        // 非流式解读（兼容旧版）
        analyze: function (cards, mode, onResult, onError) {
            var self = this;
            var apiKey = self.getKey();

            if (!apiKey) {
                if (onError) onError('AI 由服务端统一提供，请重新尝试');
                self.showKeyModal();
                return;
            }

            var prompt = self.buildPrompt(cards, mode);

            var xhr = new XMLHttpRequest();
            xhr.open('POST', self.API_URL, true);
            xhr.setRequestHeader('Content-Type', 'application/json');
            xhr.setRequestHeader('Authorization', 'Bearer ' + apiKey);
            xhr.timeout = 60000;

            xhr.onload = function () {
                if (xhr.status === 200) {
                    try {
                        var resp = JSON.parse(xhr.responseText);
                        var content = resp.choices && resp.choices[0] && resp.choices[0].message
                            ? resp.choices[0].message.content
                            : '未获取到解读内容';
                        if (onResult) onResult(content);
                    } catch (e) {
                        if (onError) onError('解析响应失败');
                    }
                } else if (xhr.status === 401) {
                    if (onError) onError('AI 服务认证失败，请联系管理员');
                    self.setKey('');
                } else {
                    var msg = '请求失败';
                    try {
                        var err = JSON.parse(xhr.responseText);
                        msg = err.error && err.error.message ? err.error.message : msg;
                    } catch (e) {}
                    if (onError) onError(msg + '（状态码：' + xhr.status + '）');
                }
            };

            xhr.onerror = function () {
                if (onError) onError('网络连接失败，请检查网络');
            };

            xhr.ontimeout = function () {
                if (onError) onError('请求超时，请重试');
            };

            xhr.send(JSON.stringify({
                model: self.API_MODEL,
                messages: [
                    { role: 'system', content: '你是一位专业的塔罗牌占卜师，擅长用温暖、富有洞察力的语言解读牌面。' },
                    { role: 'user', content: prompt }
                ],
                temperature: 0.8,
                max_tokens: 1024
            }));
        },

        showKeyModal: function () {
            var old = document.getElementById('aiKeyModal');
            if (old) old.remove();

            var overlay = document.createElement('div');
            overlay.id = 'aiKeyModal';
            overlay.className = 'ai-key-overlay';
            overlay.innerHTML =
                '<div class="ai-key-modal">' +
                    '<h3>' + iconSvg('ai') + '<span>AI 已由服务端统一提供</span></h3>' +
                    '<p class="ai-key-hint">无需配置任何 Key。关闭后可直接重新尝试解读；如仍失败，请稍后再试。</p>' +
                    '<div class="ai-key-btns">' +
                        '<button type="button" class="btn" id="aiKeyCancel">知道了</button>' +
                    '</div>' +
                '</div>';

            document.body.appendChild(overlay);
            TarotModal.open(overlay, { remove: true });
            document.getElementById('aiKeyCancel').onclick = function () {
                TarotModal.close(overlay);
            };
        },

        showLoading: function (containerId) {
            var container = document.getElementById(containerId);
            if (!container) return;
            container.innerHTML =
                '<div class="ai-analysis-section">' +
                    '<div class="ai-loading">' +
                        '<span class="ai-loading-icon" aria-hidden="true"></span>' +
                        '<p>AI 正在深度解读中...</p>' +
                        '<div class="ai-loading-dots"><span></span><span></span><span></span></div>' +
                    '</div>' +
                '</div>';
        },

        showStreaming: function (containerId) {
            var container = document.getElementById(containerId);
            if (!container) return;
            container.innerHTML =
                '<div class="ai-analysis-section">' +
                    '<div class="ai-header">' + iconSvg('ai') + '<span>AI 深度解读</span><span class="ai-stream-status" id="aiStreamStatus">连接中...</span></div>' +
                    '<div class="ai-content ai-streaming" id="aiStreamContent"></div>' +
                '</div>';
        },

        showResult: function (containerId, text) {
            var container = document.getElementById(containerId);
            if (!container) return;
            container.innerHTML =
                '<div class="ai-analysis-section">' +
                    '<div class="ai-header">' + iconSvg('ai') + '<span>AI 深度解读</span><span class="ai-stream-status is-complete">完成</span></div>' +
                    '<div class="ai-content">' + this.escapeHtml(text).replace(/\n/g, '<br>') + '</div>' +
                '</div>';
        },

        showError: function (containerId, msg) {
            var container = document.getElementById(containerId);
            if (!container) return;
            container.innerHTML =
                '<div class="ai-analysis-section ai-error">' +
                    '<div class="ai-header">' + iconSvg('warning') + '<span>解读失败</span></div>' +
                    '<p class="ai-error-msg">' + this.escapeHtml(msg) + '</p>' +
                '</div>';
        },

        _retryCallback: null,

        trigger: function (cards, mode, containerId, promptOverride, options) {
            var self = this;
            var opts = options || {};

            // 后端可用时统一走服务端 AI，浏览器不再持有 DeepSeek Key
            if (window.TarotApi) {
                self.analyzeStream(cards, mode, containerId, promptOverride, opts);
                return;
            }

            // 静态预览/后端不可用时保留离线深度解读
            if (!self.isConfigured()) {
                var reading = self._normalizeReading(cards, mode, {
                    question: opts.question,
                    reading: opts.reading,
                    promptOverride: promptOverride,
                    historyId: opts.historyId
                });
                self.showLocalReading(
                    containerId,
                    reading.cards,
                    reading.cards.length === 1 ? 'single' : 'spread',
                    reading.question ? '问题：' + reading.question : '',
                    ''
                );
                return;
            }

            // 兼容旧入口：模块缺失时回退原来的浏览器直连实现
            if (window.TarotPrompt && window.TarotSession && window.TarotAnalysis) {
                self.analyzeStream(cards, mode, containerId, promptOverride, opts);
                return;
            }
            self._analyzeStreamLegacy(cards, mode, containerId, promptOverride);
        }
    };

    window.AIAnalyzer = AIAnalyzer;

    // ==================== 音效引擎 ====================
    var SoundEngine = {
        _ctx: null,
        _unlocked: false,
        _unlockBound: false,

        unlock: function () {
            if (this._unlockBound) return;
            this._unlockBound = true;
            var self = this;
            var enable = function () { self._unlocked = true; };
            document.addEventListener('pointerdown', enable, { capture: true, once: true });
            document.addEventListener('keydown', enable, { capture: true, once: true });
        },

        _getCtx: function () {
            if (!this._unlocked) return null;
            if (!this._ctx) {
                try {
                    this._ctx = new (window.AudioContext || window.webkitAudioContext)();
                } catch (e) { return null; }
            }
            if (this._ctx.state === 'suspended') {
                this._ctx.resume();
            }
            return this._ctx;
        },

        // 翻牌音效 - 轻柔的卡片翻转声
        flip: function () {
            var ctx = this._getCtx();
            if (!ctx) return;
            var t = ctx.currentTime;
            var osc = ctx.createOscillator();
            var gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(800, t);
            osc.frequency.exponentialRampToValueAtTime(400, t + 0.08);
            gain.gain.setValueAtTime(0.08, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(t);
            osc.stop(t + 0.1);
        },

        // 揭示音效 - 神秘感
        reveal: function () {
            var ctx = this._getCtx();
            if (!ctx) return;
            var t = ctx.currentTime;
            var osc = ctx.createOscillator();
            var gain = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(300, t);
            osc.frequency.exponentialRampToValueAtTime(600, t + 0.3);
            osc.frequency.exponentialRampToValueAtTime(400, t + 0.6);
            gain.gain.setValueAtTime(0.06, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(t);
            osc.stop(t + 0.7);
        },

        // 洗牌音效
        shuffle: function () {
            var ctx = this._getCtx();
            if (!ctx) return;
            var t = ctx.currentTime;
            for (var i = 0; i < 5; i++) {
                var osc = ctx.createOscillator();
                var gain = ctx.createGain();
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(200 + Math.random() * 300, t + i * 0.04);
                gain.gain.setValueAtTime(0.04, t + i * 0.04);
                gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.04 + 0.05);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(t + i * 0.04);
                osc.stop(t + i * 0.04 + 0.05);
            }
        }
    };
    window.SoundEngine = SoundEngine;

    // ==================== 每日一抽 ====================
    function initDailyDraw() {
        var container = document.getElementById('dailyDraw');
        if (!container) return;

        var today = new Date().toLocaleDateString('zh-CN');
        var dateEl = document.getElementById('dailyDate');
        if (dateEl) dateEl.textContent = today;
        var stored = null;
        try {
            var raw = localStorage.getItem('tarot_daily');
            if (raw) {
                stored = JSON.parse(raw);
                if (stored.date !== today) stored = null;
            }
        } catch (e) { stored = null; }

        if (stored) {
            renderDailyCard(container, stored.card, stored.orientation);
            return;
        }

        if (window.TarotApi && TarotApi.getDailyDraw) {
            TarotApi.getDailyDraw().then(function (data) {
                var deck = majorArcana.concat(minorArcana);
                var card = null;
                for (var i = 0; i < deck.length; i += 1) {
                    if (deck[i].id === data.cardId) {
                        card = deck[i];
                        break;
                    }
                }
                if (!card) throw new Error('每日牌面缺失');
                var record = {
                    date: today,
                    card: card,
                    orientation: data.orientation,
                    meaning: data.orientation === '逆位' ? card.reverse : card.meaning
                };
                try {
                    localStorage.setItem('tarot_daily', JSON.stringify(record));
                } catch (e) {}
                renderDailyCard(container, card, data.orientation);
            }).catch(function () {
                drawLocalDaily(container, today);
            });
            return;
        }

        drawLocalDaily(container, today);
    }

    function drawLocalDaily(container, today) {
        var deck = majorArcana.concat(minorArcana);
        var card = deck[Math.floor(Math.random() * deck.length)];
        var orientation = Math.random() < 0.3 ? '逆位' : '正位';
        var meaning = orientation === '逆位' ? card.reverse : card.meaning;

        var record = { date: today, card: card, orientation: orientation, meaning: meaning };
        try {
            localStorage.setItem('tarot_daily', JSON.stringify(record));
        } catch (e) {}

        renderDailyCard(container, card, orientation);
    }

    function renderDailyCard(container, card, orientation) {
        var uri = ImagePreloader && ImagePreloader.getUri ? ImagePreloader.getUri(card) : '';
        var meaning = orientation === '逆位' ? card.reverse : card.meaning;
        container.innerHTML =
            '<div class="daily-card-inner">' +
                '<div class="daily-card-img">' +
                    (uri ? '<img src="' + uri + '" alt="' + card.name + '" onerror="ImagePreloader.fallbackToSvg(this, ' + card.id + ')" />' : '<span class="card-placeholder-lg" aria-hidden="true"></span>') +
                '</div>' +
                '<div class="daily-card-info">' +
                    '<h3>' + card.name + ' <span class="' + (orientation === '逆位' ? 'reversed' : 'upright') + '">' + orientation + '</span></h3>' +
                    '<p class="daily-meaning">' + meaning + '</p>' +
                    '<p class="daily-advice">' + iconSvg('scroll') + '<span>' + (card.advice || '') + '</span></p>' +
                '</div>' +
            '</div>';
    }

    // ==================== 月相运势 ====================
    function initMoonPhase() {
        var iconEl = document.getElementById('moonPhaseIcon');
        var nameEl = document.getElementById('moonPhaseName');
        var descEl = document.getElementById('moonPhaseDesc');
        if (!iconEl || !nameEl || !descEl) return;

        var phase = getMoonPhase();
        iconEl.className = 'moon-phase-icon ' + phase.className;
        iconEl.textContent = '';
        nameEl.textContent = phase.name;
        descEl.textContent = phase.desc;
    }

    function getMoonPhase() {
        // 新月日期：2026-06-23 (new moon)
        // 月相周期约29.53天
        var knownNewMoon = new Date(2026, 5, 23).getTime(); // 2026-06-23
        var now = new Date().getTime();
        var daysSinceNewMoon = (now - knownNewMoon) / (1000 * 60 * 60 * 24);
        var phase = (daysSinceNewMoon % 29.53 + 29.53) % 29.53;

        var phases = [
            { max: 1.0,  className: 'moon-phase-new', name: '新月', desc: '新的开始，设定意图，播下希望的种子' },
            { max: 7.0,  className: 'moon-phase-waxing-crescent', name: '蛾眉月', desc: '稳步前进，耐心培养，让想法慢慢成长' },
            { max: 8.5,  className: 'moon-phase-first-quarter', name: '上弦月', desc: '行动时刻，克服障碍，做出关键决定' },
            { max: 14.0, className: 'moon-phase-waxing-gibbous', name: '盈凸月', desc: '完善细节，调整方向，接近收获时刻' },
            { max: 15.5, className: 'moon-phase-full', name: '满月', desc: '能量巅峰，成果显现，感恩与释放' },
            { max: 22.0, className: 'moon-phase-waning-gibbous', name: '亏凸月', desc: '回馈分享，传递智慧，沉淀内省' },
            { max: 23.5, className: 'moon-phase-last-quarter', name: '下弦月', desc: '放手告别，清理旧物，让能量流动' },
            { max: 28.5, className: 'moon-phase-waning-crescent', name: '残月', desc: '深度休息，冥想充电，等待新生' },
            { max: 29.53, className: 'moon-phase-new', name: '新月', desc: '新的开始，设定意图，播下希望的种子' }
        ];

        for (var i = 0; i < phases.length; i++) {
            if (phase <= phases[i].max) {
                return phases[i];
            }
        }
        return phases[0];
    }

    // ==================== 分享卡片生成 ====================
    function loadShareImage(card) {
        return new Promise(function (resolve) {
            var image = new Image();
            var triedFallback = false;
            image.onload = function () { resolve(image); };
            image.onerror = function () {
                if (!triedFallback && card) {
                    triedFallback = true;
                    image.src = CardRenderer.toDataUri(card);
                    return;
                }
                resolve(null);
            };
            image.src = ImagePreloader.getUri(card);
        });
    }

    function drawShareCardArt(ctx, image, x, y, width, height, reversed) {
        ctx.save();
        ctx.fillStyle = '#12101b';
        ctx.fillRect(x, y, width, height);
        if (image) {
            ctx.translate(x + width / 2, y + height / 2);
            if (reversed) ctx.rotate(Math.PI);
            ctx.drawImage(image, -width / 2, -height / 2, width, height);
        }
        ctx.restore();
        ctx.strokeStyle = 'rgba(216,180,106,0.5)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
    }

    function generateShareCard(resultData) {
        var entries = (resultData.cards || []).map(function (entry, index) {
            var card = entry.card || entry;
            return {
                card: card,
                orientation: entry.orientation || '正位',
                position: entry.position || (index === 0 ? '起点' : ''),
                meaning: entry.orientation === '逆位' ? card.reverse : card.meaning
            };
        });

        return Promise.all(entries.map(function (entry) {
            return loadShareImage(entry.card);
        })).then(function (images) {
            var canvas = document.createElement('canvas');
            var scale = 2.4;
            var w = 600;
            var h = 800;
            canvas.width = Math.round(w * scale);
            canvas.height = Math.round(h * scale);
            var ctx = canvas.getContext('2d');
            ctx.scale(scale, scale);
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';

            var bgGrad = ctx.createLinearGradient(0, 0, 0, h);
            bgGrad.addColorStop(0, '#08070d');
            bgGrad.addColorStop(0.52, '#12101b');
            bgGrad.addColorStop(1, '#08070d');
            ctx.fillStyle = bgGrad;
            ctx.fillRect(0, 0, w, h);

            ctx.fillStyle = 'rgba(216,180,106,0.055)';
            for (var i = 0; i < 18; i++) {
                ctx.beginPath();
                ctx.arc(150 + (i * 73) % 430, 210 + (i * 107) % 470, 30 + (i % 4) * 16, 0, Math.PI * 2);
                ctx.fill();
            }

            ctx.textAlign = 'center';
            ctx.fillStyle = '#f5f0e6';
            ctx.font = '700 23px Georgia, serif';
            ctx.fillText('MYSTIC TAROT', w / 2, 54);
            ctx.fillStyle = '#d8b46a';
            ctx.font = '600 15px sans-serif';
            ctx.fillText('塔罗占卜结果', w / 2, 82);
            ctx.fillStyle = 'rgba(255,255,255,0.44)';
            ctx.font = '12px sans-serif';
            ctx.fillText(resultData.date || new Date().toLocaleString(), w / 2, 108);

            ctx.strokeStyle = 'rgba(216,180,106,0.26)';
            ctx.beginPath();
            ctx.moveTo(68, 132);
            ctx.lineTo(w - 68, 132);
            ctx.stroke();

            var visibleEntries = entries.slice(0, 3);
            var imageWidth = visibleEntries.length === 1 ? 156 : visibleEntries.length === 2 ? 122 : 104;
            var imageHeight = imageWidth * 5 / 3;
            var imageTop = visibleEntries.length === 1 ? 158 : 168;
            var gap = visibleEntries.length === 1 ? 0 : visibleEntries.length === 2 ? 38 : 24;
            var totalWidth = visibleEntries.length * imageWidth + Math.max(0, visibleEntries.length - 1) * gap;
            var startX = (w - totalWidth) / 2;

            visibleEntries.forEach(function (entry, index) {
                var x = startX + index * (imageWidth + gap);
                drawShareCardArt(ctx, images[index], x, imageTop, imageWidth, imageHeight, entry.orientation === '逆位');
                ctx.fillStyle = '#f5f0e6';
                ctx.font = '600 12px sans-serif';
                ctx.fillText(entry.card.name, x + imageWidth / 2, imageTop + imageHeight + 22);
                ctx.fillStyle = entry.orientation === '逆位' ? '#a85f55' : '#8fa27d';
                ctx.font = '11px sans-serif';
                ctx.fillText(entry.orientation, x + imageWidth / 2, imageTop + imageHeight + 39);
            });

            if (entries.length > visibleEntries.length) {
                ctx.fillStyle = 'rgba(255,255,255,0.44)';
                ctx.font = '11px sans-serif';
                ctx.fillText('另有 ' + (entries.length - visibleEntries.length) + ' 张牌已纳入本次解读', w / 2, 394);
            }

            var summary = ReadingSummary.build(entries, { question: resultData.question || '' });
            var summaryTop = visibleEntries.length === 1 ? 452 : 414;
            ctx.textAlign = 'left';
            ctx.fillStyle = 'rgba(216,180,106,0.72)';
            ctx.font = '700 10px sans-serif';
            ctx.fillText('一句核心', 60, summaryTop);
            ctx.fillStyle = '#f5f0e6';
            ctx.font = '600 16px Georgia, serif';
            var coreEnd = drawWrappedText(ctx, summary.core, 60, summaryTop + 28, w - 120, 25, 3);

            ctx.fillStyle = 'rgba(216,180,106,0.72)';
            ctx.font = '700 10px sans-serif';
            ctx.fillText('三条可执行建议', 60, coreEnd + 24);
            ctx.fillStyle = 'rgba(255,255,255,0.76)';
            ctx.font = '12px sans-serif';
            var actionY = coreEnd + 47;
            summary.actions.forEach(function (action, index) {
                ctx.fillStyle = '#d8b46a';
                ctx.fillText('0' + (index + 1), 60, actionY);
                ctx.fillStyle = 'rgba(255,255,255,0.76)';
                drawWrappedText(ctx, action, 88, actionY, w - 148, 17, 1);
                actionY += 27;
            });

            ctx.fillStyle = 'rgba(216,180,106,0.72)';
            ctx.font = '700 10px sans-serif';
            ctx.fillText('留给你的一个问题', 60, actionY + 8);
            ctx.fillStyle = '#e7c77e';
            ctx.font = 'italic 13px Georgia, serif';
            drawWrappedText(ctx, summary.question, 60, actionY + 31, w - 120, 19, 2);

            ctx.textAlign = 'center';
            ctx.fillStyle = 'rgba(255,255,255,0.3)';
            ctx.font = '11px sans-serif';
            ctx.fillText('以星为引，以牌为镜 · Mystic Tarot', w / 2, h - 26);
            return canvas;
        });
    }

    function wrapText(ctx, text, maxWidth) {
        var words = text.split('');
        var lines = [];
        var current = '';
        for (var i = 0; i < words.length; i++) {
            var test = current + words[i];
            if (ctx.measureText(test).width > maxWidth && current.length > 0) {
                lines.push(current);
                current = words[i];
            } else {
                current = test;
            }
        }
        if (current) lines.push(current);
        return lines;
    }

    function drawWrappedText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
        var lines = wrapText(ctx, text || '', maxWidth);
        if (maxLines && lines.length > maxLines) {
            lines = lines.slice(0, maxLines);
            if (lines[maxLines - 1].length > 1) {
                lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + '…';
            }
        }
        lines.forEach(function (line, index) {
            ctx.fillText(line, x, y + index * lineHeight);
        });
        return y + lines.length * lineHeight;
    }

    function showShareModal(resultData) {
        var old = document.getElementById('shareModal');
        if (old) old.remove();

        var overlay = document.createElement('div');
        overlay.id = 'shareModal';
        overlay.className = 'share-overlay';
        overlay.innerHTML =
            '<div class="share-modal">' +
                '<div class="share-header">' +
                    '<h3>占卜结果</h3>' +
                    '<button class="share-close" id="shareClose" aria-label="关闭">&times;</button>' +
                '</div>' +
                '<div class="share-img-wrap share-loading">正在整理牌面与解读…</div>' +
            '</div>';
        document.body.appendChild(overlay);
        TarotModal.open(overlay, { remove: true });
        document.getElementById('shareClose').onclick = function () { TarotModal.close(overlay); };

        generateShareCard(resultData).then(function (canvas) {
            var dataUrl = canvas.toDataURL('image/png');
            overlay.innerHTML =
                '<div class="share-modal">' +
                    '<div class="share-header">' +
                        '<h3>占卜结果</h3>' +
                        '<button class="share-close" id="shareClose" aria-label="关闭">&times;</button>' +
                    '</div>' +
                    '<div class="share-img-wrap">' +
                        '<img src="' + dataUrl + '" alt="占卜结果" class="share-img" />' +
                    '</div>' +
                    '<p class="share-hint">选择下方按钮分享或保存</p>' +
                    '<div class="share-btns">' +
                        '<button class="btn btn-share" id="shareToApp">分享</button>' +
                        '<button class="btn btn-secondary" id="shareDownload">保存到相册</button>' +
                        '<button class="btn btn-secondary" id="shareCancel">关闭</button>' +
                    '</div>' +
                '</div>';

            TarotModal.refresh(overlay);
            document.getElementById('shareClose').onclick = function () { TarotModal.close(overlay); };
            document.getElementById('shareCancel').onclick = function () { TarotModal.close(overlay); };

            document.getElementById('shareToApp').onclick = function () {
                var fileName = 'tarot-reading-' + Date.now() + '.png';
                if (window.Android && window.Android.shareImage) {
                    window.Android.shareImage(dataUrl, fileName);
                } else if (navigator.share) {
                    var blob = dataURLtoBlob(dataUrl);
                    var file = new File([blob], fileName, { type: 'image/png' });
                    navigator.share({ files: [file], title: '塔罗占卜结果', text: '我的塔罗占卜结果' });
                } else {
                    alert('当前设备不支持系统分享，请使用保存到相册');
                }
            };

            document.getElementById('shareDownload').onclick = function () {
                var fileName = 'tarot-reading-' + Date.now() + '.png';
                if (window.Android && window.Android.saveImage) {
                    window.Android.saveImage(dataUrl, fileName);
                } else {
                    var link = document.createElement('a');
                    link.download = fileName;
                    link.href = dataUrl;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                }
            };
        }).catch(function () {
            TarotModal.close(overlay);
            alert('生成分享卡片失败，请重试');
        });
    }

    function dataURLtoBlob(dataurl) {
        var arr = dataurl.split(',');
        var mime = arr[0].match(/:(.*?);/)[1];
        var bstr = atob(arr[1]);
        var n = bstr.length;
        var u8arr = new Uint8Array(n);
        while (n--) { u8arr[n] = bstr.charCodeAt(n); }
        return new Blob([u8arr], { type: mime });
    }

    function downloadShareCard(resultData) {
        showShareModal(resultData);
    }

    window.downloadShareCard = downloadShareCard;

    // ==================== 页面路由 ====================
    function initOnboarding() {
        try {
            if (localStorage.getItem('tarot_onboarding_done')) return;
        } catch (e) { return; }

        var overlay = document.createElement('div');
        overlay.id = 'onboardingOverlay';
        overlay.className = 'onboarding-overlay';
        var steps = [
            { icon: 'cards', title: '开始你的塔罗之旅', desc: '从牌堆中亲手抽取你的牌，让塔罗揭示命运指引' },
            { icon: 'spread', title: '多维度牌阵解读', desc: '选择经典牌阵，深度剖析你的困惑与方向' },
            { icon: 'ai', title: 'AI 深度解读', desc: '完成抽取后点击 AI 按钮，获得智能深度分析' }
        ];
        var html = '<div class="onboarding-modal">';
        html += '<h2>' + iconSvg('moon') + '<span>欢迎来到 Mystic Tarot</span></h2>';
        html += '<div class="onboarding-steps">';
        steps.forEach(function (s, i) {
            html += '<div class="onboarding-step" style="animation-delay:' + (i * 0.15) + 's">' +
                '<span class="onboarding-step-icon" aria-hidden="true">' + iconSvg(s.icon) + '</span>' +
                '<div><h4>' + s.title + '</h4><p>' + s.desc + '</p></div>' +
                '</div>';
        });
        html += '</div>';
        html += '<button class="btn btn-pink" id="onboardingStart">' + iconSvg('sparkle') + '<span>开始探索</span></button>';
        html += '</div>';
        overlay.innerHTML = html;
        document.body.appendChild(overlay);
        TarotModal.open(overlay, { remove: true });

        document.getElementById('onboardingStart').onclick = function () {
            overlay.classList.add('fade-out');
            setTimeout(function () { TarotModal.close(overlay); }, 400);
            try { localStorage.setItem('tarot_onboarding_done', '1'); } catch (e) {}
        };
    }

    function bootstrap() {
        SoundEngine.unlock();
        if (document.getElementById('deck')) {
            DrawDeckEngine.init();
        }
        if (document.querySelector('.feature-card')) {
            initHomePage();
            initDailyDraw();
            initMoonPhase();
            initOnboarding();
        }
        if (document.getElementById('historyList')) {
            initHistoryPage();
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bootstrap);
    } else {
        bootstrap();
    }
})();
