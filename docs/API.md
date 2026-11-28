# Mystic Tarot API v1

所有接口前缀 `/api/v1`，JSON 请求/响应，认证使用 `mt_session` HttpOnly Cookie。错误格式：

```json
{ "error": { "code": "BAD_REQUEST", "message": "…", "requestId": "…" } }
```

常见状态码：`400` 参数错误、`401` 未登录、`403` Origin 校验失败/非管理员/游客访问核心接口、`404` 不存在或无权访问、`409` 状态冲突、`410` 游客创建已关闭、`429` 限流、`502` AI 上游错误。

## 认证

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/auth/guest` | 默认关闭，返回 410 `GUEST_DISABLED`；仅显式开启 `ALLOW_GUEST_CREATION` 时可用。 |
| POST | `/auth/register` | 注册；当前游客会被就地升级并保留数据，旧会话撤销。密码至少 8 位且含字母和数字。201 |
| POST | `/auth/login` | 邮箱密码登录。200 |
| POST | `/auth/logout` | 撤销当前会话并清 Cookie。204 |
| POST | `/auth/upgrade` | 历史游客升级；使用 `requireSession`，供兼容流程。200 |
| GET | `/auth/me` | 未登录：`{authenticated:false,guest:false,user:null,readingCount:0}`；游客：`authenticated:false,guest:true`；注册用户：`authenticated:true`。200 |
| PATCH | `/auth/me` | 更新时区，body `{ "timezone": "Asia/Shanghai" }`。200 |

注册 body：

```json
{ "email": "user@example.com", "password": "Tarot1234" }
```

除 `/auth/*`、健康检查和管理端接口外，所有核心接口（readings、AI、draw-sessions、daily-draw、account、sync）都要求已登录的 registered 用户：未登录 401，游客 403 `FORBIDDEN`（文案“游客模式已关闭，请先注册或登录”）。客户端由 `tarot/js/auth-guard.js` 统一做页面守卫。

## 管理后台

管理页面：`GET /admin`、`GET /admin/login`（HTML）。管理 API 前缀 `/api/v1/admin`，除登录外均要求 `role='admin'`、账号有效且为已注册账号；未登录 401、非管理员/游客 403。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/admin/auth/login` | 管理员邮箱密码登录；非管理员拒绝。限流 10/min |
| POST | `/admin/auth/logout` | 退出并撤销当前管理员会话。204 |
| GET | `/admin/auth/me` | 当前管理员。 |
| GET | `/admin/dashboard` | 用户/占卜/AI/成本统计与 7 天趋势。 |
| GET | `/admin/users` | 用户列表；`q`、`accountType`、`role`、`status`、`sort`、`page`、`limit`。 |
| GET | `/admin/users/:id` | 用户详情、最近 readings 与 AI 摘要。 |
| POST | `/admin/users/:id/disable` | 禁用用户并撤销其全部会话。 |
| POST | `/admin/users/:id/enable` | 恢复用户。 |
| DELETE | `/admin/users/:id` | 删除用户；事务级联。 |
| PATCH | `/admin/users/:id/role` | body `{ "role": "user"\|"admin" }`。 |
| GET | `/admin/readings` | 占卜记录列表；`q`、`userId`、`spreadId`、`kind`、`from`、`to`、`includeDeleted`。 |
| GET | `/admin/readings/:id` | 详情：牌面、AI 会话与消息。 |
| DELETE | `/admin/readings/:id` | 软删除记录。 |
| GET | `/admin/ai-usage` | AI 使用明细与汇总；`userId`、`model`、`status`、`from`、`to`。 |
| GET | `/admin/audit-logs` | 审计日志；`action`、`adminUserId`、`targetType`、`result`。 |
| GET | `/admin/system` | 运行时间、Node、Provider/模型、DB 大小、定价状态、限流。 |

管理后台错误示例：

```json
{ "error": { "code": "FORBIDDEN", "message": "需要管理员权限", "requestId": "…" } }
```

管理员登录超过 10 次/分钟返回 `429`，错误码 `RATE_LIMITED`。静态页面与图片不计入 API 限流。

管理员操作会写入 `admin_audit_logs`；`GET /admin/dashboard` 和 `GET /admin/ai-usage` 的成本为按环境变量定价计算的估算值，未配置价格时 `costStatus` 为 `unknown`。

## 解读记录

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/readings` | 创建记录；支持 `clientLegacyId` 幂等。201/200 |
| GET | `/readings?limit=20&cursor=...` | 分页列表，`limit` 1–50。 |
| GET | `/readings/:id` | 详情，含牌面与 AI 会话摘要。 |
| DELETE | `/readings/:id` | 软删除。204 |
| DELETE | `/readings` | 清空当前用户记录。200 |

创建 body：

```json
{
  "kind": "spread",
  "spreadId": "relationship",
  "question": "我和前任还有复合的可能吗？",
  "clientLegacyId": "web-history-abc",
  "cards": [
    { "cardId": 0, "orientation": "正位" },
    { "cardId": 1, "orientation": "逆位" }
  ]
}
```

`kind` 为 `single` / `multi` / `spread` / `daily`。牌阵张数必须与 `shared/spreads.json` 一致；同一 reading 不允许重复 `cardId`。

## AI 会话与 SSE

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/readings/:id/ai-sessions` | 创建或恢复 active 会话；body 可带 `depth`。201/200 |
| GET | `/ai-sessions/:id` | 会话与消息（过滤 system）。 |
| POST | `/ai-sessions/:id/messages` | 发送首轮/追问，返回 SSE。 |
| POST | `/ai-sessions/:id/cancel` | 取消正在生成的流。202 |

首轮 body 可为 `{}`；追问 body：

```json
{ "content": "她是不是已经喜欢上别人了？" }
```

SSE 事件顺序：

```
data: {"type":"meta","sessionId":"...","depth":"complex","estimatedPromptTokens":1500,"provider":"deepseek","model":"deepseek-chat","promptVersion":"2.1-server"}

data: {"choices":[{"index":0,"delta":{"content":"这组牌的核心…"}}]}

data: {"type":"done","sessionId":"...","verdict":"…","usage":{"promptTokens":1500,"completionTokens":700,"totalTokens":2200}}

data: [DONE]
```

错误/取消：

```
data: {"type":"error","code":"AI_STREAM_ERROR","message":"…"}
data: {"type":"aborted","code":"CANCELLED","message":"生成已取消"}
```

同一会话同一时刻只允许一个流；消息总数上限 40；每个 reading 默认最多 3 个 AI 会话。

## 抽牌与每日一抽

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/draw-sessions` | 创建服务端抽牌会话，body `{mode,spreadId?,count?}`。201 |
| GET | `/draw-sessions/:id` | 查询会话与已抽结果。 |
| POST | `/draw-sessions/:id/pick` | 抽某个槽位，body `{slotIndex}`。 |
| POST | `/draw-sessions/:id/complete` | 抽满后生成 reading，body `{question?}`。201 |
| GET | `/daily-draw` | 按用户时区每日一抽；首次 201，重复 200。 |

创建响应只返回槽位是否已抽，不返回未抽牌面：

```json
{
  "session": {
    "id": "…",
    "mode": "multi",
    "requiredPicks": 3,
    "picks": [],
    "slots": [{ "slotIndex": 0, "picked": false }]
  }
}
```

`pick` 响应：

```json
{
  "pick": {
    "slotIndex": 0,
    "cardId": 17,
    "name": "星星",
    "orientation": "正位",
    "meaning": "…",
    "positionIndex": 0,
    "position": "第 1 张"
  },
  "complete": false
}
```

## 导入、导出与用量

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/sync/import-legacy` | 导入旧 localStorage 历史，最多 500 条；支持 `dryRun`。 |
| GET | `/account/export` | 导出用户、readings、AI 会话、每日一抽、usage。`attachment`。 |
| GET | `/account/usage` | token/成本汇总与最近 50 条。 |

导入 body：

```json
{
  "dryRun": false,
  "readings": [
    {
      "legacyId": "legacy-1",
      "kind": "single",
      "question": "她还会想起我吗？",
      "cards": [{ "cardId": 6, "orientation": "正位" }],
      "aiReading": "…",
      "aiVerdict": "…",
      "aiFollowups": ["…"]
    }
  ]
}
```

导入按 `legacyId` 或内容哈希幂等；重复项计入 `skipped`。

## 健康检查

`GET /health` 与 `GET /api/v1/health` 返回 `{ "ok": true }`，可用于容器探针。
