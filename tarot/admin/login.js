(function () {
  'use strict';

  var form = document.getElementById('loginForm');
  var errorEl = document.getElementById('loginError');
  var button = document.getElementById('loginBtn');

  function setError(message) {
    errorEl.textContent = message || '';
  }

  async function checkExisting() {
    try {
      var response = await fetch('/api/v1/admin/auth/me', {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      if (response.ok) {
        window.location.replace('/admin');
      }
    } catch {
      /* 未登录或网络不可用时保持登录页 */
    }
  }

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    setError('');
    button.disabled = true;
    button.textContent = '登录中…';

    try {
      var response = await fetch('/api/v1/admin/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          email: document.getElementById('email').value.trim(),
          password: document.getElementById('password').value,
        }),
      });
      var payload = await response.json().catch(function () {
        return {};
      });
      if (!response.ok) {
        var message = payload && payload.error && payload.error.message;
        throw new Error(message || '登录失败，请检查邮箱和密码');
      }
      window.location.replace('/admin');
    } catch (error) {
      setError(error && error.message ? error.message : '登录失败，请稍后重试');
      button.disabled = false;
      button.textContent = '登录';
    }
  });

  checkExisting();
})();
