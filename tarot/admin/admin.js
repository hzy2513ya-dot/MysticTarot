(function () {
  'use strict';

  var state = {
    me: null,
    view: 'dashboard',
    pages: { users: 1, readings: 1, usage: 1, audit: 1 },
    totals: { users: 0, readings: 0, usage: 0, audit: 0 },
    spreads: [],
    spreadsLoaded: false,
  };

  var VIEW_TITLES = {
    dashboard: '仪表盘',
    users: '用户管理',
    readings: '占卜记录',
    usage: 'AI 使用统计',
    audit: '操作审计',
    system: '系统状态',
  };

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function num(value) {
    return Number(value || 0).toLocaleString('zh-CN');
  }

  function money(value, status) {
    if (status === 'unknown') return '未知';
    var n = Number(value || 0);
    return '$' + n.toFixed(n > 0 && n < 1 ? 6 : 2);
  }

  function fmtDate(value) {
    if (!value) return '—';
    var date = new Date(value);
    if (Number.isNaN(date.getTime())) return esc(value);
    return date.toLocaleString('zh-CN', { hour12: false });
  }

  function dayLabel(value) {
    return String(value || '').slice(5);
  }

  function pill(text, tone) {
    return '<span class="pill ' + (tone || '') + '">' + esc(text) + '</span>';
  }

  function rolePill(role) {
    return role === 'admin' ? pill('管理员', 'gold') : pill('普通用户');
  }

  function statusPill(status) {
    return status === 'disabled' ? pill('已禁用', 'red') : pill('正常', 'green');
  }

  function toast(message, isError) {
    var el = $('#toast');
    el.textContent = message;
    el.className = 'toast' + (isError ? ' error' : '');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () {
      el.classList.add('hidden');
    }, 3200);
    el.classList.remove('hidden');
  }

  async function api(path, options) {
    var opts = options || {};
    var init = {
      method: opts.method || 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    };
    if (opts.body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }
    var response = await fetch('/api/v1' + path, init);
    if (response.status === 204) return null;
    var payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        if (state.me) {
          window.location.replace('/admin/login');
        }
      }
      var message = payload && payload.error && payload.error.message;
      throw new Error(message || '请求失败（' + response.status + '）');
    }
    return payload;
  }

  function openModal(title, bodyHtml) {
    $('#modalTitle').textContent = title;
    $('#modalBody').innerHTML = bodyHtml;
    $('#modalBackdrop').classList.remove('hidden');
  }

  function closeModal() {
    $('#modalBackdrop').classList.add('hidden');
    $('#modalBody').innerHTML = '';
  }

  function renderBars(el, items, valueKey, cls, labelKey) {
    var values = items.map(function (item) {
      return Number(item[valueKey] || 0);
    });
    var max = Math.max.apply(null, values.concat([1]));
    el.innerHTML = items
      .map(function (item) {
        var value = Number(item[valueKey] || 0);
        var height = Math.max(2, Math.round((value / max) * 100));
        return (
          '<div class="bar-col" title="' +
          esc(value) +
          '">' +
          '<div class="bar-value">' +
          esc(num(value)) +
          '</div>' +
          '<div class="bar ' +
          esc(cls || '') +
          '" style="height:' +
          height +
          '%"></div>' +
          '<div class="bar-label">' +
          esc(dayLabel(item[labelKey || 'date'])) +
          '</div>' +
          '</div>'
        );
      })
      .join('');
  }

  function renderGroupedBars(el, items, series) {
    var max = 1;
    items.forEach(function (item) {
      series.forEach(function (s) {
        max = Math.max(max, Number(item[s.key] || 0));
      });
    });
    el.innerHTML = items
      .map(function (item) {
        var bars = series
          .map(function (s) {
            var value = Number(item[s.key] || 0);
            var height = Math.max(2, Math.round((value / max) * 100));
            return (
              '<div class="bar ' +
              esc(s.cls || '') +
              '" title="' +
              esc(s.label + ' ' + num(value)) +
              '" style="height:' +
              height +
              '%"></div>'
            );
          })
          .join('');
        return (
          '<div class="bar-col" title="' +
          esc(dayLabel(item.date)) +
          '">' +
          '<div class="bar-value">' +
          esc(num(item.requests)) +
          '</div><div class="bar-group">' +
          bars +
          '</div><div class="bar-label">' +
          esc(dayLabel(item.date)) +
          '</div></div>'
        );
      })
      .join('');
  }

  function renderPager(prefix, page, total, hasMore) {
    var info = $('#' + prefix + 'PageInfo');
    if (info) info.textContent = '第 ' + page + ' 页 · 共 ' + num(total) + ' 条';
    var prev = $('#' + prefix + 'Prev');
    var next = $('#' + prefix + 'Next');
    if (prev) prev.disabled = page <= 1;
    if (next) next.disabled = !hasMore;
  }

  function tableLoading(id, cols) {
    var body = $('#' + id);
    if (body) body.innerHTML = '<tr><td colspan="' + cols + '" class="loading">加载中…</td></tr>';
  }

  function tableEmpty(id, cols, text) {
    var body = $('#' + id);
    if (body) body.innerHTML = '<tr><td colspan="' + cols + '" class="empty">' + esc(text) + '</td></tr>';
  }

  function showView(view, skipHash) {
    if (!VIEW_TITLES[view]) view = 'dashboard';
    state.view = view;
    var navButtons = document.querySelectorAll('#nav button');
    for (var i = 0; i < navButtons.length; i++) {
      navButtons[i].classList.toggle('active', navButtons[i].getAttribute('data-view') === view);
    }
    var sections = document.querySelectorAll('.content > section');
    for (var j = 0; j < sections.length; j++) {
      sections[j].classList.toggle('hidden', sections[j].id !== 'view-' + view);
    }
    $('#pageTitle').textContent = VIEW_TITLES[view];
    if (!skipHash && window.location.hash !== '#' + view) {
      history.replaceState(null, '', '#' + view);
    }
    if (view === 'dashboard') loadDashboard();
    if (view === 'users') loadUsers(1);
    if (view === 'readings') loadReadings(1);
    if (view === 'usage') loadUsage(1);
    if (view === 'audit') loadAudit(1);
    if (view === 'system') loadSystem();
  }

  function fillSpreadSelect() {
    var select = $('#readingSpread');
    if (!select) return;
    var current = select.value;
    var options = ['<option value="">全部牌阵</option>'];
    state.spreads.forEach(function (spread) {
      options.push('<option value="' + esc(spread.spreadId) + '">' + esc(spread.spreadName) + '</option>');
    });
    select.innerHTML = options.join('');
    select.value = current;
  }

  async function ensureSpreads() {
    if (state.spreadsLoaded) return;
    try {
      var data = await api('/admin/dashboard');
      state.spreads = data.readings.spreads || [];
      state.spreadsLoaded = true;
      fillSpreadSelect();
    } catch {
      /* 仪表盘不可用时由当前页面自行报错 */
    }
  }

  async function loadDashboard() {
    try {
      var data = await api('/admin/dashboard');
      state.spreads = data.readings.spreads || [];
      state.spreadsLoaded = true;
      fillSpreadSelect();
      var u = data.users;
      var r = data.readings;
      var a = data.ai;
      var c = data.cost;
      var cards = [
        { label: '用户总数', value: num(u.total), sub: '注册 ' + num(u.registered) + ' · 游客 ' + num(u.guests) },
        { label: '今日新增用户', value: num(u.today), sub: '管理员 ' + num(u.admins) + ' · 禁用 ' + num(u.disabled) },
        { label: '占卜总数', value: num(r.total), sub: '今日 ' + num(r.today) + ' 次' },
        { label: 'AI 请求总数', value: num(a.requests), sub: '今日 ' + num(a.today) + ' 次' },
        { label: 'Token 总消耗', value: num(a.totalTokens), sub: 'Prompt ' + num(a.promptTokens) + ' · Completion ' + num(a.completionTokens) },
        { label: '成功 / 失败', value: num(a.success) + ' / ' + num(a.failed), sub: '取消 ' + num(a.cancelled) },
        { label: '累计估算成本', value: money(c.total, c.status), sub: c.status === 'estimated' ? '按配置定价估算' : '未配置模型定价' },
        { label: '今日估算成本', value: money(c.today, c.status), sub: '近 7 天 ' + money(c.last7Days, c.status) },
      ];
      $('#dashStats').innerHTML = cards
        .map(function (card) {
          return (
            '<div class="stat"><div class="label">' +
            esc(card.label) +
            '</div><div class="value">' +
            esc(card.value) +
            '</div><div class="sub">' +
            esc(card.sub) +
            '</div></div>'
          );
        })
        .join('');

      renderBars($('#userTrend'), u.trend, 'count', '');
      renderBars($('#readingTrend'), r.trend, 'count', 'green');

      var spreadMax = Math.max.apply(
        null,
        [1].concat(r.spreads.map(function (item) { return Number(item.count || 0); })),
      );
      $('#spreadChart').innerHTML = r.spreads.length
        ? r.spreads
            .map(function (item) {
              var pct = Math.max(2, Math.round((Number(item.count || 0) / spreadMax) * 100));
              return (
                '<div class="chart-row"><span class="muted">' +
                esc(item.spreadName || item.spreadId) +
                '</span><span class="chart-track"><span class="chart-fill" style="width:' +
                pct +
                '%"></span></span><span class="muted nowrap">' +
                num(item.count) +
                '</span></div>'
              );
            })
            .join('')
        : '<div class="muted">暂无数据</div>';

      $('#aiSummary').innerHTML =
        '<dl class="kv">' +
        '<dt>请求 / 成功 / 失败</dt><dd>' + num(a.requests) + ' / ' + num(a.success) + ' / ' + num(a.failed) + '</dd>' +
        '<dt>Token 总量</dt><dd>' + num(a.totalTokens) + '</dd>' +
        '<dt>今日 Token</dt><dd>' + num(a.todayPromptTokens + a.todayCompletionTokens) + '</dd>' +
        '<dt>累计估算成本</dt><dd>' + money(c.total, c.status) + '</dd>' +
        '<dt>近 7 天估算成本</dt><dd>' + money(c.last7Days, c.status) + '</dd>' +
        '<dt>成本状态</dt><dd>' + (c.status === 'estimated' ? '估算（非 DeepSeek 账单）' : '未知（未配置定价）') + '</dd>' +
        '</dl>';

      renderGroupedBars($('#aiTrend'), a.trend, [
        { key: 'requests', cls: '', label: '请求' },
        { key: 'failed', cls: 'red', label: '失败' },
      ]);
      $('#dashboardTime').textContent = '更新于 ' + fmtDate(data.generatedAt);
    } catch (error) {
      toast(error.message || '仪表盘加载失败', true);
    }
  }

  function userQuery(page) {
    var params = new URLSearchParams();
    params.set('page', page);
    params.set('limit', '20');
    params.set('q', $('#userQ').value.trim());
    params.set('accountType', $('#userAccountType').value);
    params.set('role', $('#userRole').value);
    params.set('status', $('#userStatus').value);
    params.set('sort', $('#userSort').value);
    return params;
  }

  async function loadUsers(page) {
    state.pages.users = page;
    tableLoading('usersBody', 8);
    try {
      var data = await api('/admin/users?' + userQuery(page).toString());
      state.totals.users = data.total;
      if (!data.items.length) {
        tableEmpty('usersBody', 8, '没有匹配的用户');
      } else {
        $('#usersBody').innerHTML = data.items
          .map(function (user) {
            return (
              '<tr><td><div class="mono">' +
              esc(user.id) +
              '</div><div>' +
              esc(user.email || '游客未绑定邮箱') +
              '</div></td><td>' +
              (user.accountType === 'guest' ? '游客' : '注册用户') +
              '<br>' +
              rolePill(user.role) +
              '</td><td>' +
              statusPill(user.status) +
              '</td><td class="nowrap">' +
              fmtDate(user.createdAt) +
              '</td><td class="nowrap">' +
              fmtDate(user.lastActiveAt) +
              '</td><td>' +
              num(user.readingCount) +
              '</td><td>' +
              num(user.aiRequests) +
              '</td><td><button class="btn" type="button" data-act="user-detail" data-id="' +
              esc(user.id) +
              '">详情</button></td></tr>'
            );
          })
          .join('');
      }
      renderPager('users', page, data.total, data.hasMore);
    } catch (error) {
      tableEmpty('usersBody', 8, error.message || '加载失败');
    }
  }

  async function openUser(id) {
    try {
      var data = await api('/admin/users/' + encodeURIComponent(id));
      var user = data.user;
      var ai = data.ai || {};
      var isSelf = state.me && state.me.id === user.id;
      var readings = data.recentReadings || [];
      var actions = [
        '<button class="btn" type="button" data-act="user-' + (user.status === 'disabled' ? 'enable' : 'disable') + '" data-id="' + esc(user.id) + '">' + (user.status === 'disabled' ? '恢复用户' : '禁用用户') + '</button>',
        '<button class="btn" type="button" data-act="user-role" data-id="' + esc(user.id) + '" data-role="' + (user.role === 'admin' ? 'user' : 'admin') + '"' + ((isSelf || user.accountType === 'guest') ? ' disabled title="游客账号不能设为管理员"' : '') + '>' + (user.role === 'admin' ? '取消管理员' : '设为管理员') + '</button>',
        '<button class="btn danger" type="button" data-act="user-delete" data-id="' + esc(user.id) + '"' + (isSelf ? ' disabled' : '') + '>删除用户</button>',
      ];
      var body =
        '<dl class="kv">' +
        '<dt>用户 ID</dt><dd class="mono">' + esc(user.id) + '</dd>' +
        '<dt>邮箱</dt><dd>' + esc(user.email || '未绑定') + '</dd>' +
        '<dt>类型 / 角色</dt><dd>' + (user.accountType === 'guest' ? '游客' : '注册用户') + ' · ' + rolePill(user.role) + '</dd>' +
        '<dt>状态</dt><dd>' + statusPill(user.status) + '</dd>' +
        '<dt>注册时间</dt><dd>' + fmtDate(user.createdAt) + '</dd>' +
        '<dt>最近登录</dt><dd>' + fmtDate(user.lastLoginAt) + '</dd>' +
        '<dt>最近活跃</dt><dd>' + fmtDate(user.lastActiveAt) + '</dd>' +
        '<dt>时区</dt><dd>' + esc(user.timezone) + '</dd>' +
        '<dt>占卜 / AI 请求</dt><dd>' + num(user.readingCount) + ' / ' + num(ai.requests) + '</dd>' +
        '<dt>Token / 估算成本</dt><dd>' + num(ai.totalTokens) + ' · ' + money(ai.estimatedCost) + '</dd>' +
        '<dt>有效会话</dt><dd>' + num(data.activeSessions) + '</dd>' +
        '</dl>' +
        '<div class="actions">' + actions.join('') + '</div>' +
        '<h4 style="margin:6px 0 0;">最近占卜</h4>' +
        (readings.length
          ? '<div class="table-wrap"><table><thead><tr><th>时间</th><th>牌阵</th><th>问题</th><th>状态</th><th></th></tr></thead><tbody>' +
            readings
              .map(function (reading) {
                return (
                  '<tr><td class="nowrap">' +
                  fmtDate(reading.createdAt) +
                  '</td><td>' +
                  esc(reading.spreadName) +
                  '</td><td>' +
                  esc(reading.question || '—') +
                  '</td><td>' +
                  esc(reading.status) +
                  '</td><td><button class="btn" type="button" data-act="reading-detail" data-id="' +
                  esc(reading.id) +
                  '">查看</button></td></tr>'
                );
              })
              .join('') +
            '</tbody></table></div>'
          : '<div class="muted">暂无占卜记录</div>');
      openModal('用户详情', body);
    } catch (error) {
      toast(error.message || '用户详情加载失败', true);
    }
  }

  function readingQuery(page) {
    var params = new URLSearchParams();
    params.set('page', page);
    params.set('limit', '20');
    params.set('q', $('#readingQ').value.trim());
    params.set('spreadId', $('#readingSpread').value);
    params.set('kind', $('#readingKind').value);
    params.set('from', $('#readingFrom').value);
    params.set('to', $('#readingTo').value);
    params.set('includeDeleted', $('#readingDeleted').checked ? 'true' : 'false');
    return params;
  }

  async function loadReadings(page) {
    state.pages.readings = page;
    tableLoading('readingsBody', 8);
    await ensureSpreads();
    try {
      var data = await api('/admin/readings?' + readingQuery(page).toString());
      state.totals.readings = data.total;
      if (!data.items.length) {
        tableEmpty('readingsBody', 8, '没有匹配的占卜记录');
      } else {
        $('#readingsBody').innerHTML = data.items
          .map(function (reading) {
            return (
              '<tr><td class="nowrap">' +
              fmtDate(reading.createdAt) +
              '</td><td>' +
              esc(reading.userEmail || reading.userId) +
              '</td><td>' +
              esc(reading.kind) +
              '<br><span class="muted">' +
              esc(reading.spreadName) +
              '</span></td><td>' +
              esc(reading.question || '—') +
              '</td><td>' +
              num(reading.cardCount) +
              '</td><td>' +
              num(reading.aiSessionCount) +
              '</td><td>' +
              (reading.deletedAt ? pill('已删除', 'red') : pill(reading.status, 'green')) +
              '</td><td><button class="btn" type="button" data-act="reading-detail" data-id="' +
              esc(reading.id) +
              '">详情</button></td></tr>'
            );
          })
          .join('');
      }
      renderPager('readings', page, data.total, data.hasMore);
    } catch (error) {
      tableEmpty('readingsBody', 8, error.message || '加载失败');
    }
  }

  function cardMini(card) {
    var name = card.card_name_snapshot || card.cardNameSnapshot || '';
    var position = card.position_name || card.positionName || '';
    var orientation = card.orientation || '';
    var meaning = card.meaning_snapshot || card.meaningSnapshot || '';
    return (
      '<div class="mini-card"><div class="pos">' +
      esc(position) +
      '</div><div class="name">' +
      esc(name) +
      '</div><div class="ori">' +
      esc(orientation === '逆位' || orientation === 'reversed' ? '逆位' : '正位') +
      '</div><div class="muted" style="margin-top:6px;font-size:12px;">' +
      esc(meaning) +
      '</div></div>'
    );
  }

  async function openReading(id) {
    try {
      var data = await api('/admin/readings/' + encodeURIComponent(id));
      var reading = data.reading;
      var cards = data.cards || [];
      var sessions = data.aiSessions || [];
      var body =
        '<dl class="kv">' +
        '<dt>Reading ID</dt><dd class="mono">' + esc(reading.id) + '</dd>' +
        '<dt>用户</dt><dd>' + esc(reading.userEmail || reading.userId) + '</dd>' +
        '<dt>类型 / 牌阵</dt><dd>' + esc(reading.kind) + ' · ' + esc(reading.spreadName) + '</dd>' +
        '<dt>问题</dt><dd>' + esc(reading.question || '—') + '</dd>' +
        '<dt>状态</dt><dd>' + esc(reading.status) + (reading.deletedAt ? ' · ' + fmtDate(reading.deletedAt) : '') + '</dd>' +
        '<dt>创建时间</dt><dd>' + fmtDate(reading.createdAt) + '</dd>' +
        '</dl>' +
        '<div class="actions"><button class="btn danger" type="button" data-act="reading-delete" data-id="' + esc(reading.id) + '">删除记录</button></div>' +
        '<h4 style="margin:6px 0 0;">牌面</h4>' +
        '<div class="card-grid">' + cards.map(cardMini).join('') + '</div>' +
        '<h4 style="margin:6px 0 0;">AI 会话</h4>' +
        (sessions.length
          ? sessions
              .map(function (session, index) {
                return (
                  '<details' + (index === 0 ? ' open' : '') + '><summary>' +
                  esc(session.depth || '会话') +
                  ' · ' +
                  esc(session.status || '') +
                  ' · ' +
                  fmtDate(session.created_at || session.createdAt) +
                  '</summary><div style="display:grid;gap:8px;margin-top:10px;">' +
                  (session.messages || [])
                    .map(function (message) {
                      return '<div class="message ' + esc(message.role) + '">' + esc(message.content) + '</div>';
                    })
                    .join('') +
                  '</div></details>'
                );
              })
              .join('')
          : '<div class="muted">暂无 AI 会话</div>');
      openModal('占卜记录详情', body);
    } catch (error) {
      toast(error.message || '占卜记录加载失败', true);
    }
  }

  function usageQuery(page) {
    var params = new URLSearchParams();
    params.set('page', page);
    params.set('limit', '20');
    params.set('userId', $('#usageUserId').value.trim());
    params.set('model', $('#usageModel').value);
    params.set('status', $('#usageStatus').value);
    params.set('from', $('#usageFrom').value);
    params.set('to', $('#usageTo').value);
    return params;
  }

  async function loadUsage(page) {
    state.pages.usage = page;
    tableLoading('usageBody', 10);
    try {
      var data = await api('/admin/ai-usage?' + usageQuery(page).toString());
      var modelSelect = $('#usageModel');
      var currentModel = modelSelect.value;
      var modelOptions = ['<option value="">全部模型</option>'];
      (data.models || []).forEach(function (model) {
        var name = model && model.model ? model.model : String(model || '');
        if (!name) return;
        modelOptions.push('<option value="' + esc(name) + '">' + esc(name) + '</option>');
      });
      modelSelect.innerHTML = modelOptions.join('');
      modelSelect.value = currentModel;

      var summary = data.summary || {};
      var cards = [
        { label: '请求数', value: num(summary.requests), sub: '按 request_id 去重' },
        { label: 'Token 总量', value: num(summary.totalTokens), sub: 'Prompt ' + num(summary.promptTokens) },
        { label: 'Completion', value: num(summary.completionTokens), sub: '输出 Token' },
        { label: '成功 / 失败', value: num(summary.success) + ' / ' + num(summary.failed), sub: '取消 ' + num(summary.cancelled) },
        { label: '估算成本', value: money(summary.estimatedCost, summary.costStatus), sub: summary.costStatus === 'estimated' ? '按配置定价估算' : '未配置模型定价' },
        { label: '币种', value: summary.currency || 'USD', sub: '不是 DeepSeek 实际账单' },
      ];
      $('#usageStats').innerHTML = cards
        .map(function (card) {
          return '<div class="stat"><div class="label">' + esc(card.label) + '</div><div class="value">' + esc(card.value) + '</div><div class="sub">' + esc(card.sub) + '</div></div>';
        })
        .join('');

      if (!data.items.length) {
        tableEmpty('usageBody', 10, '没有匹配的 AI 请求');
      } else {
        $('#usageBody').innerHTML = data.items
          .map(function (item) {
            return (
              '<tr><td class="nowrap">' +
              fmtDate(item.createdAt) +
              '</td><td>' +
              esc(item.userEmail || item.userId) +
              '</td><td>' +
              esc(item.model) +
              '</td><td>' +
              (item.status === 'success' ? pill('成功', 'green') : item.status === 'cancelled' ? pill('已取消', 'amber') : pill('失败', 'red')) +
              '</td><td>' +
              num(item.promptTokens) +
              '</td><td>' +
              num(item.completionTokens) +
              '</td><td>' +
              num(item.totalTokens) +
              '</td><td>' +
              num(item.latencyMs) +
              ' ms</td><td>' +
              money(item.estimatedCost, summary.costStatus) +
              '</td><td class="muted">' +
              esc(item.errorCode || '—') +
              '</td></tr>'
            );
          })
          .join('');
      }
      renderPager('usage', page, data.total, data.hasMore);
    } catch (error) {
      tableEmpty('usageBody', 10, error.message || '加载失败');
    }
  }

  function auditQuery(page) {
    var params = new URLSearchParams();
    params.set('page', page);
    params.set('limit', '20');
    params.set('action', $('#auditAction').value.trim());
    params.set('targetType', $('#auditTargetType').value.trim());
    params.set('result', $('#auditResult').value);
    return params;
  }

  async function loadAudit(page) {
    state.pages.audit = page;
    tableLoading('auditBody', 7);
    try {
      var data = await api('/admin/audit-logs?' + auditQuery(page).toString());
      if (!data.items.length) {
        tableEmpty('auditBody', 7, '暂无审计记录');
      } else {
        $('#auditBody').innerHTML = data.items
          .map(function (item) {
            return (
              '<tr><td class="nowrap">' +
              fmtDate(item.createdAt) +
              '</td><td>' +
              esc(item.adminEmail || item.adminUserId || '系统') +
              '</td><td class="mono">' +
              esc(item.action) +
              '</td><td>' +
              esc(item.targetType) +
              ' · <span class="mono">' +
              esc(item.targetId) +
              '</span></td><td>' +
              (item.result === 'success' ? pill('成功', 'green') : pill('失败', 'red')) +
              '</td><td class="mono">' +
              esc(item.ip || '—') +
              '</td><td>' +
              esc(item.summary) +
              '</td></tr>'
            );
          })
          .join('');
      }
      renderPager('audit', page, data.total, data.hasMore);
    } catch (error) {
      tableEmpty('auditBody', 7, error.message || '加载失败');
    }
  }

  async function loadSystem() {
    var body = $('#systemBody');
    body.innerHTML = '<div class="loading">加载中…</div>';
    try {
      var data = await api('/admin/system');
      var items = [
        ['服务状态', data.ok ? '正常' : '异常'],
        ['AI Provider', data.provider],
        ['AI 模型', data.model],
        ['数据库状态', data.database.status],
        ['数据库文件大小', data.database.sizeBytes == null ? '未知（内存库）' : (data.database.sizeBytes / 1024 / 1024).toFixed(2) + ' MB'],
        ['服务运行时间', Math.floor(data.uptimeSeconds / 3600) + ' 小时 ' + Math.floor((data.uptimeSeconds % 3600) / 60) + ' 分钟'],
        ['Node.js', data.nodeVersion],
        ['成本定价状态', data.pricing.status === 'estimated' ? '已配置（估算）' : '未配置（未知）'],
        ['限流', data.rateLimit.max + ' 次 / ' + data.rateLimit.window],
        ['服务器时间', fmtDate(data.time)],
      ];
      body.innerHTML = items
        .map(function (item) {
          return '<div class="system-item"><span>' + esc(item[0]) + '</span><span>' + esc(item[1]) + '</span></div>';
        })
        .join('');
    } catch (error) {
      body.innerHTML = '<div class="empty">' + esc(error.message || '系统状态加载失败') + '</div>';
    }
  }

  async function performUserAction(action, id, role) {
    var labels = {
      disable: '禁用这个用户？该用户现有会话会立即失效。',
      enable: '恢复这个用户？',
      delete: '删除这个用户及其占卜、AI 会话数据？此操作不可撤销。',
      role: role === 'admin' ? '将该用户提升为管理员？' : '取消该用户的管理员权限？',
    };
    if (!window.confirm(labels[action] || '确认操作？')) return;
    try {
      if (action === 'disable') await api('/admin/users/' + encodeURIComponent(id) + '/disable', { method: 'POST' });
      if (action === 'enable') await api('/admin/users/' + encodeURIComponent(id) + '/enable', { method: 'POST' });
      if (action === 'delete') await api('/admin/users/' + encodeURIComponent(id), { method: 'DELETE' });
      if (action === 'role') await api('/admin/users/' + encodeURIComponent(id) + '/role', { method: 'PATCH', body: { role: role } });
      toast('操作完成');
      closeModal();
      loadUsers(state.pages.users);
      if (state.view === 'dashboard') loadDashboard();
    } catch (error) {
      toast(error.message || '操作失败', true);
    }
  }

  async function performReadingDelete(id) {
    if (!window.confirm('删除这条占卜记录？将使用软删除，可在“含已删除”中查看。')) return;
    try {
      await api('/admin/readings/' + encodeURIComponent(id), { method: 'DELETE' });
      toast('占卜记录已删除');
      closeModal();
      loadReadings(state.pages.readings);
      if (state.view === 'dashboard') loadDashboard();
    } catch (error) {
      toast(error.message || '删除失败', true);
    }
  }

  function bindEvents() {
    $('#nav').addEventListener('click', function (event) {
      var button = event.target.closest('button[data-view]');
      if (button) showView(button.getAttribute('data-view'));
    });

    $('#logoutBtn').addEventListener('click', async function () {
      try {
        await api('/admin/auth/logout', { method: 'POST' });
      } catch {
        /* 即使请求失败也回到登录页 */
      }
      window.location.replace('/admin/login');
    });

    $('#userFilters').addEventListener('submit', function (event) {
      event.preventDefault();
      loadUsers(1);
    });
    $('#readingFilters').addEventListener('submit', function (event) {
      event.preventDefault();
      loadReadings(1);
    });
    $('#usageFilters').addEventListener('submit', function (event) {
      event.preventDefault();
      loadUsage(1);
    });
    $('#auditFilters').addEventListener('submit', function (event) {
      event.preventDefault();
      loadAudit(1);
    });

    $('#userReset').addEventListener('click', function () {
      $('#userQ').value = '';
      $('#userAccountType').value = '';
      $('#userRole').value = '';
      $('#userStatus').value = '';
      $('#userSort').value = 'newest';
      loadUsers(1);
    });
    $('#readingReset').addEventListener('click', function () {
      $('#readingQ').value = '';
      $('#readingSpread').value = '';
      $('#readingKind').value = '';
      $('#readingFrom').value = '';
      $('#readingTo').value = '';
      $('#readingDeleted').checked = false;
      loadReadings(1);
    });
    $('#usageReset').addEventListener('click', function () {
      $('#usageUserId').value = '';
      $('#usageModel').value = '';
      $('#usageStatus').value = '';
      $('#usageFrom').value = '';
      $('#usageTo').value = '';
      loadUsage(1);
    });
    $('#auditReset').addEventListener('click', function () {
      $('#auditAction').value = '';
      $('#auditTargetType').value = '';
      $('#auditResult').value = '';
      loadAudit(1);
    });

    $('#usersPrev').addEventListener('click', function () {
      if (state.pages.users > 1) loadUsers(state.pages.users - 1);
    });
    $('#usersNext').addEventListener('click', function () {
      loadUsers(state.pages.users + 1);
    });
    $('#readingsPrev').addEventListener('click', function () {
      if (state.pages.readings > 1) loadReadings(state.pages.readings - 1);
    });
    $('#readingsNext').addEventListener('click', function () {
      loadReadings(state.pages.readings + 1);
    });
    $('#usagePrev').addEventListener('click', function () {
      if (state.pages.usage > 1) loadUsage(state.pages.usage - 1);
    });
    $('#usageNext').addEventListener('click', function () {
      loadUsage(state.pages.usage + 1);
    });
    $('#auditPrev').addEventListener('click', function () {
      if (state.pages.audit > 1) loadAudit(state.pages.audit - 1);
    });
    $('#auditNext').addEventListener('click', function () {
      loadAudit(state.pages.audit + 1);
    });

    $('#modalClose').addEventListener('click', closeModal);
    $('#modalBackdrop').addEventListener('click', function (event) {
      if (event.target === $('#modalBackdrop')) closeModal();
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') closeModal();
    });

    document.addEventListener('click', function (event) {
      var target = event.target.closest('[data-act]');
      if (!target) return;
      var act = target.getAttribute('data-act');
      var id = target.getAttribute('data-id');
      if (act === 'user-detail') openUser(id);
      if (act === 'user-disable' || act === 'user-enable' || act === 'user-delete') {
        performUserAction(act.replace('user-', ''), id);
      }
      if (act === 'user-role') performUserAction('role', id, target.getAttribute('data-role'));
      if (act === 'reading-detail') openReading(id);
      if (act === 'reading-delete') performReadingDelete(id);
    });

    window.addEventListener('hashchange', function () {
      var view = window.location.hash.replace('#', '');
      if (view && VIEW_TITLES[view]) showView(view, true);
    });
  }

  async function boot() {
    try {
      var me = await api('/admin/auth/me');
      state.me = me.user;
      $('#topAdmin').textContent = state.me.email || '管理员';
      $('#sideAdmin').textContent = state.me.email || '管理员';
    } catch {
      window.location.replace('/admin/login');
      return;
    }
    bindEvents();
    var initial = window.location.hash.replace('#', '');
    showView(VIEW_TITLES[initial] ? initial : 'dashboard', true);
  }

  boot();
})();
