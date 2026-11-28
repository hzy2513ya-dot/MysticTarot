(function (global) {
    'use strict';

    var state = {
        user: null,
        ready: null,
        redirecting: false
    };

    function isAuthPage() {
        return /\/login(?:\.html)?$/i.test(global.location.pathname) ||
            /\/register(?:\.html)?$/i.test(global.location.pathname);
    }

    function safeNext() {
        var next = global.location.pathname + global.location.search + global.location.hash;
        if (!next || next.indexOf('/login') === 0 || next.indexOf('/register') === 0) return '/index.html';
        return next;
    }

    function redirectToLogin(reason) {
        if (state.redirecting || isAuthPage()) return;
        state.redirecting = true;
        var target = '/login.html?next=' + encodeURIComponent(safeNext());
        if (reason) target += '&reason=' + encodeURIComponent(reason);
        global.location.replace(target);
    }

    function handleUnauthorized() {
        state.user = null;
        redirectToLogin('expired');
    }

    function readMe() {
        return fetch('/api/v1/auth/me', {
            method: 'GET',
            credentials: 'same-origin',
            headers: { 'Accept': 'application/json' }
        }).then(function (response) {
            return response.json().catch(function () { return {}; });
        }).then(function (payload) {
            if (payload && payload.authenticated && payload.user &&
                payload.user.accountType === 'registered') {
                state.user = payload.user;
                return payload;
            }
            if (payload && payload.guest) {
                try { sessionStorage.setItem('tarot_legacy_guest', '1'); } catch (e) {}
                redirectToLogin('guest');
                return null;
            }
            redirectToLogin('auth');
            return null;
        }).catch(function () {
            redirectToLogin('offline');
            return null;
        });
    }

    function formatDate(value) {
        if (!value) return '—';
        var date = new Date(value);
        if (isNaN(date.getTime())) return '—';
        try {
            return date.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
        } catch (e) {
            return date.toISOString().slice(0, 10);
        }
    }

    function mountUserCenter(user) {
        if (!user) return;
        var host = document.querySelector('.nav-links') || document.querySelector('.back-link');
        if (!host || host.querySelector('.user-center')) return;

        var wrap = document.createElement('div');
        wrap.className = 'user-center';
        wrap.innerHTML =
            '<button type="button" class="user-center-trigger" aria-haspopup="true" aria-expanded="false">' +
                '<span class="user-center-avatar" aria-hidden="true">✦</span>' +
                '<span class="user-center-email"></span>' +
            '</button>' +
            '<div class="user-center-panel" hidden>' +
                '<div class="user-center-heading">账户中心</div>' +
                '<div class="user-center-email-full"></div>' +
                '<div class="user-center-since"></div>' +
                '<button type="button" class="user-center-logout">退出登录</button>' +
            '</div>';

        var trigger = wrap.querySelector('.user-center-trigger');
        var panel = wrap.querySelector('.user-center-panel');
        var email = wrap.querySelector('.user-center-email');
        var fullEmail = wrap.querySelector('.user-center-email-full');
        var since = wrap.querySelector('.user-center-since');

        email.textContent = user.email || '我的账户';
        fullEmail.textContent = user.email || '';
        since.textContent = '注册于 ' + formatDate(user.createdAt);

        function close() {
            panel.hidden = true;
            trigger.setAttribute('aria-expanded', 'false');
        }

        trigger.addEventListener('click', function (event) {
            event.stopPropagation();
            var next = panel.hidden;
            panel.hidden = !next;
            trigger.setAttribute('aria-expanded', next ? 'true' : 'false');
        });

        panel.addEventListener('click', function (event) { event.stopPropagation(); });
        document.addEventListener('click', close);
        document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape') close();
        });

        wrap.querySelector('.user-center-logout').addEventListener('click', function () {
            state.logout();
        });

        host.appendChild(wrap);
    }

    function logout() {
        var finish = function () {
            state.user = null;
            try {
                Object.keys(sessionStorage).forEach(function (key) {
                    if (key.indexOf('tarot_reading_session_') === 0) sessionStorage.removeItem(key);
                });
                sessionStorage.removeItem('tarot_spread_result');
            } catch (e) {}
            global.location.replace('/login.html');
        };
        var client = global.TarotApi;
        if (client && typeof client.logout === 'function') {
            client.logout().then(finish, finish);
        } else {
            fetch('/api/v1/auth/logout', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Accept': 'application/json' }
            }).then(finish, finish);
        }
    }

    state.logout = logout;
    state.handleUnauthorized = handleUnauthorized;

    if (global.document && global.document.documentElement) {
        global.document.documentElement.classList.add('auth-checking');
    }

    state.ready = readMe().then(function (payload) {
        if (!payload) return null;
        if (global.document && global.document.documentElement) {
            global.document.documentElement.classList.remove('auth-checking');
            global.document.documentElement.classList.add('auth-ready');
        }
        var init = function () {
            mountUserCenter(state.user);
            global.document.dispatchEvent(new CustomEvent('tarot:auth-ready', { detail: payload }));
        };
        if (global.document.readyState === 'loading') {
            global.document.addEventListener('DOMContentLoaded', init);
        } else {
            init();
        }
        return payload;
    });

    global.addEventListener('tarot:unauthorized', handleUnauthorized);
    global.TarotAuth = state;
})(window);
