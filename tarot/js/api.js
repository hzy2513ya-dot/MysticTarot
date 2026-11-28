(function (global) {
    'use strict';

    var API_BASE = '/api/v1';

    function ApiError(status, code, message) {
        this.name = 'ApiError';
        this.status = status;
        this.code = code;
        this.message = message;
    }
    ApiError.prototype = Object.create(Error.prototype);
    ApiError.prototype.constructor = ApiError;

    function notifyUnauthorized() {
        if (global.TarotAuth && typeof global.TarotAuth.handleUnauthorized === 'function') {
            global.TarotAuth.handleUnauthorized();
        } else if (typeof global.dispatchEvent === 'function') {
            global.dispatchEvent(new CustomEvent('tarot:unauthorized'));
        }
    }

    function request(path, options) {
        var opts = options || {};
        var headers = {
            'Accept': 'application/json'
        };
        if (opts.body !== undefined) headers['Content-Type'] = 'application/json';

        return fetch(API_BASE + path, {
            method: opts.method || 'GET',
            credentials: 'same-origin',
            headers: headers,
            body: opts.body === undefined ? undefined : JSON.stringify(opts.body)
        }).then(function (response) {
            return response.text().then(function (text) {
                var payload = null;
                if (text) {
                    try { payload = JSON.parse(text); } catch (e) {}
                }
                if (response.ok) return payload;
                var message = (payload && payload.error && payload.error.message) ||
                    (payload && payload.message) ||
                    ('请求失败（' + response.status + '）');
                if (response.status === 401 && !opts.suppressAuthRedirect) notifyUnauthorized();
                throw new ApiError(
                    response.status,
                    (payload && payload.error && payload.error.code) || 'HTTP_ERROR',
                    message
                );
            });
        });
    }

    function getMe() {
        return request('/auth/me', { method: 'GET', suppressAuthRedirect: true });
    }

    function login(email, password) {
        return request('/auth/login', {
            method: 'POST',
            body: { email: email, password: password },
            suppressAuthRedirect: true
        });
    }

    function register(email, password, timezone) {
        return request('/auth/register', {
            method: 'POST',
            body: { email: email, password: password, timezone: timezone },
            suppressAuthRedirect: true
        });
    }

    function logout() {
        return request('/auth/logout', { method: 'POST', suppressAuthRedirect: true });
    }

    function createReading(input) {
        return Promise.resolve().then(function () {
            return request('/readings', { method: 'POST', body: input });
        }).then(function (payload) {
            return payload.reading;
        });
    }

    function createAiSession(readingId, depth) {
        return Promise.resolve().then(function () {
            return request('/readings/' + encodeURIComponent(readingId) + '/ai-sessions', {
                method: 'POST',
                body: depth ? { depth: depth } : {}
            });
        }).then(function (payload) {
            return payload.session;
        });
    }

    function getDailyDraw() {
        return Promise.resolve().then(function () {
            return request('/daily-draw', { method: 'GET' });
        });
    }

    function streamAi(sessionId, content, handlers) {
        var callbacks = handlers || {};
        var controller = null;
        try {
            if (typeof AbortController !== 'undefined') controller = new AbortController();
        } catch (e) {}
        var finished = false;
        var fullText = '';

        function finish(payload) {
            if (finished) return;
            finished = true;
            if (callbacks.onDone) callbacks.onDone(fullText, payload || null);
        }

        function fail(error) {
            if (finished) return;
            finished = true;
            if (callbacks.onError) callbacks.onError(error);
        }

        fetch(API_BASE + '/ai-sessions/' + encodeURIComponent(sessionId) + '/messages', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                'Accept': 'text/event-stream',
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ content: content || '' }),
            signal: controller ? controller.signal : undefined
        }).then(function (response) {
            if (!response.ok) {
                if (response.status === 401) notifyUnauthorized();
                return response.text().then(function (text) {
                    var message = '请求失败（' + response.status + '）';
                    try {
                        var parsed = JSON.parse(text);
                        message = (parsed.error && parsed.error.message) || message;
                    } catch (e) {}
                    fail({ type: 'http', status: response.status, message: message });
                });
            }
            if (!response.body || !response.body.getReader) {
                fail({ type: 'network' });
                return;
            }

            var reader = response.body.getReader();
            var decoder = new TextDecoder();
            var buffer = '';

            function read() {
                reader.read().then(function (result) {
                    if (finished) return;
                    if (result.done) {
                        finish(null);
                        return;
                    }
                    var chunk = decoder.decode(result.value, { stream: true });
                    var parsed = global.TarotSession && global.TarotSession.parseChunk
                        ? global.TarotSession.parseChunk(buffer, chunk)
                        : null;
                    var events;
                    if (parsed) {
                        buffer = parsed.buffer;
                        events = parsed.events;
                    } else {
                        buffer += chunk;
                        var lines = buffer.split('\n');
                        buffer = lines.pop() || '';
                        events = lines.filter(function (line) {
                            return line.indexOf('data:') === 0;
                        }).map(function (line) {
                            return { type: 'data', payload: JSON.parse(line.slice(5).trim()) };
                        });
                    }

                    for (var i = 0; i < events.length; i++) {
                        var event = events[i];
                        if (event.type === 'done') {
                            finish(null);
                            return;
                        }
                        if (event.type !== 'data' || !event.payload) continue;
                        var data = event.payload;
                        if (data.type === 'meta') {
                            if (callbacks.onMeta) callbacks.onMeta(data);
                            continue;
                        }
                        if (data.type === 'done') {
                            finish(data);
                            return;
                        }
                        if (data.type === 'error') {
                            fail({ type: 'http', message: data.message, code: data.code });
                            return;
                        }
                        if (data.type === 'aborted') {
                            fail({ type: 'aborted', message: data.message });
                            return;
                        }
                        var delta = data.choices && data.choices[0] && data.choices[0].delta;
                        if (delta && delta.content) {
                            fullText += delta.content;
                            if (callbacks.onDelta) callbacks.onDelta(fullText);
                        }
                    }
                    if (!finished) read();
                }).catch(function (error) {
                    if (error && error.name === 'AbortError') return;
                    fail({ type: 'network', error: error });
                });
            }
            read();
        }).catch(function (error) {
            if (error && error.name === 'AbortError') return;
            fail({ type: 'network', error: error });
        });

        return {
            abort: function () {
                if (controller) controller.abort();
            }
        };
    }

    function listReadings(query) {
        var params = [];
        if (query && query.limit) params.push('limit=' + encodeURIComponent(query.limit));
        if (query && query.cursor) params.push('cursor=' + encodeURIComponent(query.cursor));
        var suffix = params.length ? '?' + params.join('&') : '';
        return Promise.resolve().then(function () {
            return request('/readings' + suffix, { method: 'GET' });
        });
    }

    function getReading(id) {
        return Promise.resolve().then(function () {
            return request('/readings/' + encodeURIComponent(id), { method: 'GET' });
        }).then(function (payload) { return payload.reading; });
    }

    function getReadingDetail(id) {
        return Promise.resolve().then(function () {
            return request('/readings/' + encodeURIComponent(id), { method: 'GET' });
        });
    }

    function getAiSession(id) {
        return Promise.resolve().then(function () {
            return request('/ai-sessions/' + encodeURIComponent(id), { method: 'GET' });
        });
    }

    function deleteReading(id) {
        return Promise.resolve().then(function () {
            return request('/readings/' + encodeURIComponent(id), { method: 'DELETE' });
        });
    }

    function clearReadings() {
        return Promise.resolve().then(function () {
            return request('/readings', { method: 'DELETE' });
        });
    }

    function importLegacy(readings) {
        return Promise.resolve().then(function () {
            return request('/sync/import-legacy', {
                method: 'POST',
                body: { readings: readings }
            });
        });
    }

    function createDrawSession(options) {
        var body = options || {};
        return Promise.resolve().then(function () {
            return request('/draw-sessions', { method: 'POST', body: body });
        }).then(function (payload) {
            return payload.session;
        });
    }

    function pickDrawSlot(sessionId, slotIndex) {
        return Promise.resolve().then(function () {
            return request('/draw-sessions/' + encodeURIComponent(sessionId) + '/pick', {
                method: 'POST',
                body: { slotIndex: slotIndex }
            });
        });
    }

    function completeDrawSession(sessionId, question) {
        return Promise.resolve().then(function () {
            return request('/draw-sessions/' + encodeURIComponent(sessionId) + '/complete', {
                method: 'POST',
                body: { question: question || '' }
            });
        }).then(function (payload) {
            return payload.reading;
        });
    }

    global.TarotApi = {
        ApiError: ApiError,
        getMe: getMe,
        login: login,
        register: register,
        logout: logout,
        createReading: createReading,
        createAiSession: createAiSession,
        createDrawSession: createDrawSession,
        pickDrawSlot: pickDrawSlot,
        completeDrawSession: completeDrawSession,
        getDailyDraw: getDailyDraw,
        streamAi: streamAi,
        listReadings: listReadings,
        getReading: getReading,
        getReadingDetail: getReadingDetail,
        getAiSession: getAiSession,
        deleteReading: deleteReading,
        clearReadings: clearReadings,
        importLegacy: importLegacy,
        request: request
    };
})(window);
