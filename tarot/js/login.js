(function (global) {
    'use strict';

    var params = new URLSearchParams(global.location.search);
    var next = sanitizeNext(params.get('next'));
    var reason = params.get('reason') || '';
    var loginPanel = document.getElementById('loginPanel');
    var registerPanel = document.getElementById('registerPanel');
    var tabLogin = document.getElementById('tabLogin');
    var tabRegister = document.getElementById('tabRegister');
    var notice = document.getElementById('authNotice');
    var loginError = document.getElementById('loginError');
    var registerError = document.getElementById('registerError');
    var loginBtn = document.getElementById('loginBtn');
    var registerBtn = document.getElementById('registerBtn');

    function sanitizeNext(value) {
        if (!value || value.charAt(0) !== '/' || value.charAt(1) === '/') return '/index.html';
        if (value.indexOf('/login') === 0 || value.indexOf('/register') === 0) return '/index.html';
        return value;
    }

    function setNotice(text) {
        if (!notice) return;
        notice.textContent = text || '';
        notice.hidden = !text;
    }

    function switchMode(mode, updateUrl) {
        var registering = mode === 'register';
        loginPanel.hidden = registering;
        registerPanel.hidden = !registering;
        tabLogin.classList.toggle('is-active', !registering);
        tabRegister.classList.toggle('is-active', registering);
        tabLogin.setAttribute('aria-selected', registering ? 'false' : 'true');
        tabRegister.setAttribute('aria-selected', registering ? 'true' : 'false');
        loginError.textContent = '';
        registerError.textContent = '';
        if (updateUrl) {
            var url = new URL(global.location.href);
            if (registering) url.searchParams.set('mode', 'register');
            else url.searchParams.delete('mode');
            global.history.replaceState(null, '', url.pathname + url.search + url.hash);
        }
        var first = registering ? document.getElementById('registerEmail') : document.getElementById('loginEmail');
        if (first) first.focus();
    }

    function setLoading(button, loading) {
        button.disabled = loading;
        var label = button.querySelector('.auth-submit-label');
        if (!label) return;
        if (!button.getAttribute('data-label')) button.setAttribute('data-label', label.textContent);
        label.textContent = loading ? '请稍候…' : button.getAttribute('data-label');
        var spinner = button.querySelector('.auth-spinner');
        if (loading && !spinner) {
            spinner = document.createElement('span');
            spinner.className = 'auth-spinner';
            spinner.setAttribute('aria-hidden', 'true');
            button.insertBefore(spinner, label);
        } else if (!loading && spinner) {
            spinner.remove();
        }
    }

    function friendlyError(error) {
        if (!error) return '请求失败，请稍后再试';
        if (error.status === 401) return '邮箱或密码不正确';
        if (error.status === 409) return error.message || '该邮箱已注册';
        if (error.status === 429) return '尝试次数过多，请稍后再试';
        if (error.status === 403) return error.message || '请求被拒绝';
        return error.message || '网络异常，请稍后再试';
    }

    function validateEmail(value) {
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    }

    function passwordScore(value) {
        var score = 0;
        if (value.length >= 8) score++;
        if (/[A-Za-z]/.test(value) && /[0-9]/.test(value)) score++;
        if (/[^A-Za-z0-9]/.test(value) || value.length >= 12) score++;
        if (value.length >= 14 && /[^A-Za-z0-9]/.test(value)) score++;
        return Math.min(score, 4);
    }

    function updateStrength() {
        var value = document.getElementById('registerPassword').value;
        var bars = document.querySelectorAll('.auth-strength-bar');
        var score = passwordScore(value);
        var labels = ['未输入', '较弱', '一般', '良好', '很强'];
        for (var i = 0; i < bars.length; i++) {
            bars[i].classList.toggle('is-on', i < score);
        }
        document.getElementById('strengthText').textContent = value ? labels[score] : labels[0];
    }

    function redirectAfterAuth() {
        global.location.replace(next || '/index.html');
    }

    document.getElementById('loginForm').addEventListener('submit', function (event) {
        event.preventDefault();
        loginError.textContent = '';
        var email = document.getElementById('loginEmail').value.trim();
        var password = document.getElementById('loginPassword').value;
        if (!validateEmail(email)) {
            loginError.textContent = '请输入有效的邮箱地址';
            return;
        }
        if (!password) {
            loginError.textContent = '请输入密码';
            return;
        }
        setLoading(loginBtn, true);
        global.TarotApi.login(email, password).then(function () {
            redirectAfterAuth();
        }).catch(function (error) {
            loginError.textContent = friendlyError(error);
            setLoading(loginBtn, false);
        });
    });

    document.getElementById('registerForm').addEventListener('submit', function (event) {
        event.preventDefault();
        registerError.textContent = '';
        var email = document.getElementById('registerEmail').value.trim();
        var password = document.getElementById('registerPassword').value;
        var confirm = document.getElementById('registerConfirm').value;
        if (!validateEmail(email)) {
            registerError.textContent = '请输入有效的邮箱地址';
            return;
        }
        if (password.length < 8) {
            registerError.textContent = '密码至少需要 8 位';
            return;
        }
        if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
            registerError.textContent = '密码需要同时包含字母和数字';
            return;
        }
        if (password !== confirm) {
            registerError.textContent = '两次输入的密码不一致';
            return;
        }
        setLoading(registerBtn, true);
        global.TarotApi.register(email, password, 'Asia/Shanghai').then(function () {
            redirectAfterAuth();
        }).catch(function (error) {
            registerError.textContent = friendlyError(error);
            setLoading(registerBtn, false);
        });
    });

    document.getElementById('tabLogin').addEventListener('click', function () { switchMode('login', true); });
    document.getElementById('tabRegister').addEventListener('click', function () { switchMode('register', true); });
    document.getElementById('toRegister').addEventListener('click', function () { switchMode('register', true); });
    document.getElementById('toLogin').addEventListener('click', function () { switchMode('login', true); });
    document.getElementById('registerPassword').addEventListener('input', updateStrength);

    var eyes = document.querySelectorAll('.auth-eye');
    for (var i = 0; i < eyes.length; i++) {
        eyes[i].addEventListener('click', function () {
            var input = document.getElementById(this.getAttribute('data-target'));
            if (!input) return;
            var showing = input.type === 'text';
            input.type = showing ? 'password' : 'text';
            this.textContent = showing ? '显示' : '隐藏';
            this.setAttribute('aria-label', showing ? '显示密码' : '隐藏密码');
        });
    }

    if (reason === 'expired') setNotice('登录状态已过期，请重新登录。');
    else if (reason === 'guest') setNotice('旧游客模式已关闭。注册新账号可继续使用，原游客数据会保留在数据库中。');
    else if (reason === 'offline') setNotice('暂时无法连接服务器，请检查服务是否已启动。');

    var startMode = params.get('mode') === 'register' ? 'register' : 'login';
    switchMode(startMode, false);

    global.TarotApi.getMe().then(function (payload) {
        if (payload && payload.authenticated) {
            redirectAfterAuth();
            return;
        }
        if (payload && payload.guest) {
            setNotice('检测到旧游客会话。请注册邮箱账号，注册后会自动保留当前浏览器中的游客数据。');
            switchMode('register', true);
        }
    }).catch(function () {});

    global.__tarotLoginReady = true;
})(window);
