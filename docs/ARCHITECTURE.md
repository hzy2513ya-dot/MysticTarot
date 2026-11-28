# Mystic Tarot 架构说明

## 1. 运行形态

项目从“纯静态塔罗页面 + 浏览器直连 DeepSeek”升级为“Fastify 服务端 + 同源静态前端 + 服务端 AI 代理”。

```
Browser (tarot/)
  ├─ /api/v1/*  ───────────────►  Fastify (server/src)
  │                                  ├─ auth / cookie session
  │                                  ├─ readings / draw sessions
  │                                  ├─ AI sessions / SSE proxy
  │                                  └─ SQLite (data/mystictarot.db)
  └─ 静态页面与图片 ◄────────── @fastify/static (root=tarot)
```

- 浏览器不再持有 DeepSeek API Key；Key 只从服务端 `DEEPSEEK_API_KEY` 读取。
- 浏览器与 API 同源，使用 `HttpOnly` + `SameSite=Lax` 会话 Cookie。
- `AI_PROVIDER=mock` 是默认值，用于本地/测试；生产设置为 `deepseek` 并提供 Key。

## 2. 目录

| 路径 | 用途 |
| --- | --- |
| `tarot/` | 原有前端页面、样式、图片、牌阵与 AI Prompt 模块 |
| `tarot/js/api.js` | 浏览器端 API 客户端，包含登录态、reading、AI SSE、历史、每日一抽 |
| `tarot/js/auth-guard.js` | 核心页面认证守卫、用户中心注入、401 跳转 |
| `tarot/login.html` / `tarot/js/login.js` | 客户端登录/注册页与表单逻辑 |
| `server/src/app.ts` | Fastify 组装、插件、错误处理、静态站点 |
| `server/src/config.ts` | 环境变量与运行配置 |
| `server/src/db/` | `node:sqlite` 封装、迁移、repositories |
| `server/src/auth/` | Argon2id、Cookie 会话、Origin/CSRF 校验 |
| `server/src/routes/` | auth、readings、AI、draw、sync、account、admin 路由 |
| `server/src/admin/` | 管理员服务：初始化、登录、用户/记录操作、审计、成本估算 |
| `server/src/db/repositories/admin.ts` | 管理后台查询与审计仓储 |
| `tarot/admin/` | 管理后台登录页、仪表盘、用户/占卜/AI/审计/系统页面 |
| `server/src/ai/` | 问题分析、Prompt、Provider、AI 会话与 SSE 服务 |
| `shared/cards.json` | 78 张权威牌库（含领域知识） |
| `shared/spreads.json` | 6 个权威牌阵及牌位 |
| `server/tests/` | node:test 单元与 API 测试 |
| `server/scripts/` | migrate、backup、restore、smoke、构建资源复制 |

## 3. 数据库

SQLite 使用 WAL、`foreign_keys=ON`、`busy_timeout=5000`。核心表：

- `users`：注册用户（含历史游客数据）、邮箱唯一、时区；客户端默认不再创建新游客。
- `auth_sessions`：只保存 token 的 SHA-256，不保存明文 token。
- `readings` / `reading_cards`：一次占卜及牌面快照；`client_legacy_id` 每用户唯一，用于幂等导入。
- `ai_sessions` / `ai_messages` / `ai_usage`：AI 会话、消息、token 与成本。
- `draw_sessions`：服务端抽牌会话，`slots_json` 保存未揭示牌面，`picks_json` 保存已抽结果。
- `daily_draws`：按用户 + 本地日期唯一。
- `idempotency_keys`：预留的请求幂等键。
- `admin_audit_logs`：管理员操作审计（管理员、动作、对象、结果、IP、摘要、时间）。

`users.role` 为 `user` / `admin`，默认 `user`；管理员只能通过服务端命令或 `INITIAL_ADMIN_EMAIL` 初始化。

迁移文件位于 `server/src/db/migrations/`。构建时 `server/scripts/copy-assets.mjs` 会复制到 `dist/`。

## 4. 鉴权与安全

- 强制登录：客户端不再调用 `/auth/guest`；`ALLOW_GUEST_CREATION=false` 时该接口返回 410 `GUEST_DISABLED`。核心 API 的 `requireUser` 只放行 `accountType='registered'` 的活跃会话，未登录 401，游客 403。
- 旧数据兼容：历史游客 cookie 可在 `/login.html` 切换到注册，服务端 `/auth/register` 把同一 `user.id` 升级为 registered 并保留 readings；旧游客 session 撤销。`/auth/upgrade` 仅使用 `requireSession`，供兼容流程使用。
- 密码：Argon2id（memory 19456 KiB、time 2、parallelism 1），至少 8 位且包含字母和数字。
- Cookie：`HttpOnly`、`SameSite=Lax`、生产 `Secure`；会话默认 30 天；前端不把密码或 token 放进 localStorage。
- Origin/CSRF：全局 `onRequest` 拒绝跨站 `Sec-Fetch-Site` 和不匹配的 `Origin`；无 Origin 的 CLI 请求放行。`APP_ORIGIN` 留空时按同主机放行。
- 授权：所有 reading/AI/draw 查询都带 `user_id` 条件；跨用户访问返回 404。
- 限流：全局 180/min（只统计 `/api/` 请求，静态页面与图片不占用配额）；登录/注册 10/min。超限统一返回 429 `RATE_LIMITED`。
- API Key 不会进入前端 bundle、日志或导出文件。

## 5. 管理后台

- 入口：`/admin`；登录：`/admin/login`；页面由 `tarot/admin/` 提供。
- 初始化：`pnpm admin:create` 创建/提升管理员；也可用 `INITIAL_ADMIN_EMAIL` 在启动时提升已存在的注册账号。
- 认证：复用主站 Cookie 会话；`requireAdmin` 校验 `role='admin'`、`status='active'` 且账号为 `registered`（游客即使被错误提权也不能进入后台）。
- 授权：`/api/v1/admin/*` 除登录外全部需要管理员；普通用户 403，未登录 401。
- 安全约束：禁止停用/删除/降级自己；禁止移除/停用/删除最后一个管理员；用户删除事务级联。
- 审计：登录（含失败）/退出、用户禁用/恢复/删除、角色变更、reading 删除写入 `admin_audit_logs`。
- 响应头：`/admin` 页面与管理 API 返回 `no-store`、`noindex`、`no-referrer`，避免后台内容被缓存或索引。
- 统计：仪表盘与 AI 使用页基于真实 `readings`、`ai_usage` 聚合；成本按 `DEEPSEEK_*_PRICE_PER_MILLION` 估算，未配置时显示未知。
- 系统页只返回运行状态，不返回数据库路径、环境变量或 API Key。

## 6. AI 链路

1. 页面由 `auth-guard.js` 校验 `/auth/me`，仅 registered 用户可进入；`TarotApi` 不再自动创建游客。
2. `POST /readings` 保存牌面（AI 解读前）。
3. `POST /readings/:id/ai-sessions` 创建或恢复 active 会话，按问题复杂度选 simple/standard/complex。
4. `POST /ai-sessions/:id/messages`：
   - 服务端组装 system + user Prompt；
   - 调用 DeepSeek 或 Mock；
   - 以 OpenAI 兼容 SSE 返回 `delta`，并发送 `meta` / `done` / `error` / `aborted`；
   - 完成后写入 messages、verdict、usage。
5. 追问使用固定牌面 + 最近 8 条消息 + lastVerdict；不会把上一轮猜测当作事实。

Prompt 模块保留原有“象征不等于事实”“不得改牌/增牌”“明确判断但保留未知”等约束；服务端版本标记为 `2.1-server`。2.1 版本为 78 张牌引入 `shared/card-focus.json` 的独有解读焦点，把每张牌的核心牌义、逆位、建议、情感/事业/人际/内在、优势/阻碍与象征完整送入 Prompt；逐牌要求“独有机制 + 本牌位具体表现”，追问改为完整牌面上下文并要求第一段直接回答。8 类 Prompt 前后审计见 `docs/quality/REPORT.md`。

## 7. 前端接入状态

- 首页、抽牌、牌阵、结果、历史五个页面均引入 `auth-guard.js`；未登录或游客跳转 `/login.html`，登录后回到 `next`，401 由 `TarotApi` 统一跳登录。
- 登录/注册页支持双 Tab、显示密码、密码强度、错误/loading、移动端布局；已登录访问登录页直接回站内。
- 单抽/多抽/牌阵的 AI 解读已改为服务端 SSE。
- 历史页新增“云端记录”区域，读取 `/api/v1/readings` 并展示详情与 AI 文本；打开云端记录后可直接继续追问；本机 localStorage 记录仍保留。
- 每日一抽优先使用 `/api/v1/daily-draw`，服务端不可用时回退本地。
- 单抽/多抽/牌阵牌面已由服务端 `draw-sessions` 生成，前端只选择槽位并揭示；AI 复用 `complete` 生成的 reading。服务端不可用时回退本地抽牌；服务端牌池固定 78 张。

## 8. 运行与运维

```powershell
pnpm install
pnpm typecheck
pnpm test
pnpm exec tsx server/scripts/smoke.ts
pnpm build
pnpm start
```

浏览器回归（需服务已启动）：

```powershell
node tests/browser-auth-smoke.mjs http://127.0.0.1:3000
node tests/browser-page-smoke.mjs http://127.0.0.1:3000
node tests/browser-draw-smoke.mjs http://127.0.0.1:3000
node tests/browser-spread-smoke.mjs http://127.0.0.1:3000
```

初始化管理员：

```powershell
pnpm admin:create --email admin@example.com
```

生产环境至少需要：

```
NODE_ENV=production
APP_ORIGIN=https://your-domain.example
SECURE_COOKIE=true
ALLOW_GUEST_CREATION=false
AI_PROVIDER=deepseek
DEEPSEEK_API_KEY=...
```

备份/恢复：

```powershell
pnpm backup
$env:DB_PATH='data/restore-test.db'; $env:CONFIRM_RESTORE='yes'
pnpm restore backups/mystictarot-<stamp>.db
```

恢复前必须停止服务并移除目标库的 `-wal` / `-shm`；脚本会在覆盖非空库前要求 `CONFIRM_RESTORE=yes`。
