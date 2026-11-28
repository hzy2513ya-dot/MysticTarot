<div align="center">

<img src="tarot/pages/星空图.png" alt="Mystic Tarot" width="100%" />

# Mystic Tarot · 神秘塔罗

**AI 塔罗占卜平台**：78 张韦特塔罗 · 6 种经典牌阵 · 流式 AI 解读 · 账号与历史 · 管理后台

[功能](#功能) · [快速开始](#快速开始) · [配置](#配置) · [部署](#部署) · [项目结构](#项目结构) · [文档](#文档)

![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A524-5FA04E?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![Fastify](https://img.shields.io/badge/Fastify-5-000000?logo=fastify&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-node%3Asqlite-003B57?logo=sqlite&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-green)

</div>

> 塔罗解读仅供娱乐与自我反思，不构成医疗、法律、投资等专业建议。

## 简介

Mystic Tarot 是一个可自托管的 AI 塔罗占卜网站。前端是原生 HTML/CSS/JS 的星空主题界面，后端是 Fastify + TypeScript + SQLite，负责账号、占卜记录、抽牌会话，以及把 AI 请求代理到 DeepSeek（或使用内置的 Mock Provider）。

API Key 只保存在服务端，浏览器不接触密钥；所有占卜数据落在你自己的 SQLite 文件里，不依赖任何第三方后端。

## 功能

| 模块 | 说明 |
| --- | --- |
| 自由抽牌 | 单张 / 多张抽牌，服务端生成牌面，前端负责洗牌与揭示动画 |
| 经典牌阵 | 三张牌阵、凯尔特十字、六芒星、关系牌阵、二择一、黄道十二宫，共 6 种 |
| 每日一抽 | 每个用户每天一张，服务端记录并保证唯一 |
| AI 解读 | 服务端 SSE 流式输出，支持多轮追问；按问题复杂度选择解读深度 |
| 占卜历史 | 云端记录列表、牌面与 AI 全文回看，可直接继续追问 |
| 账号体系 | 邮箱注册 / 登录、Argon2id 密码哈希、HttpOnly Cookie 会话 |
| 管理后台 | 仪表盘、用户管理、占卜记录、AI 用量与成本、审计日志、系统状态 |
| 工程质量 | TypeScript strict、Zod 参数校验、`node:test` 单元 / API 测试、浏览器冒烟测试 |

AI 提供方支持两种模式：

- `mock`（默认）：不需要 Key，返回固定模板，适合本地开发和自动化测试；
- `deepseek`：调用 DeepSeek Chat API，需要配置 `DEEPSEEK_API_KEY`。

## 快速开始

### 环境要求

- **Node.js ≥ 24**（项目使用内置的 `node:sqlite`，低版本无法启动）
- **pnpm 10+**（仓库使用 pnpm lockfile v9）
- 浏览器冒烟测试（可选）需要 Windows + Edge

### 本地运行

```bash
git clone https://github.com/hzy2513ya-dot/MysticTarot.git
cd MysticTarot
pnpm install
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
pnpm dev
```

打开 <http://127.0.0.1:3000>。未登录会跳转到 `/login.html`，注册后进入首页。

默认使用 `AI_PROVIDER=mock`，无需任何密钥即可跑通注册、抽牌、解读、历史、后台的完整流程。Mock 的解读是固定模板，仅用于功能验证。

### 创建管理员

```bash
pnpm admin:create --email admin@example.com
```

不传 `--password` 时会生成一次性随机密码并打印到终端。创建后访问 <http://127.0.0.1:3000/admin/login>。

> 不要把管理员密码写进仓库、截图或公开聊天记录。

## 配置

所有配置通过环境变量或根目录 `.env` 提供，完整示例见 [`.env.example`](.env.example)。

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | 监听地址；局域网访问用 `0.0.0.0` |
| `PORT` | `3000` | 监听端口 |
| `APP_ORIGIN` | 空 | 对外访问源（如 `https://tarot.example.com`），用于 Origin/CSRF 校验 |
| `DB_PATH` | `data/mystictarot.db` | SQLite 数据库路径 |
| `AI_PROVIDER` | `mock` | `mock` 或 `deepseek` |
| `DEEPSEEK_API_KEY` | 空 | DeepSeek API Key，仅服务端读取 |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com` | API 地址，兼容 OpenAI 协议的服务可替换 |
| `DEEPSEEK_MODEL` | `deepseek-chat` | 模型名 |
| `DEEPSEEK_INPUT_PRICE_PER_MILLION` | `0` | 输入 Token 单价（USD / 百万），用于后台成本估算 |
| `DEEPSEEK_OUTPUT_PRICE_PER_MILLION` | `0` | 输出 Token 单价（USD / 百万） |
| `ALLOW_GUEST_CREATION` | `false` | 是否允许创建游客会话；生产环境应保持关闭 |
| `SECURE_COOKIE` | 生产环境自动 `true` | 会话 Cookie 是否仅走 HTTPS |
| `TRUST_PROXY` | `false` | 位于反向代理之后时设为 `true`，否则客户端 IP 不准确 |
| `SESSION_TTL_DAYS` | `30` | 登录会话有效期 |
| `RATE_LIMIT_MAX` / `RATE_LIMIT_WINDOW` | `180` / `1 minute` | 全局 API 限流 |

### 接入真实 DeepSeek

```env
AI_PROVIDER=deepseek
DEEPSEEK_API_KEY=sk-your-key-here
DEEPSEEK_MODEL=deepseek-chat
```

重启服务后，管理后台的「系统」页面应显示 `provider: deepseek`。如果页面解读仍是固定模板，先确认该页面显示的不是 `mock`。

## 常用命令

| 命令 | 作用 |
| --- | --- |
| `pnpm dev` | 开发模式（tsx watch，自动加载 `.env`） |
| `pnpm build` | 编译 TypeScript 并复制静态资源到 `dist/` |
| `pnpm start` | 运行构建产物 `dist/server/src/server.js` |
| `pnpm typecheck` | 仅做类型检查 |
| `pnpm test` | 单元 + API + 管理后台测试（`node:test`） |
| `pnpm test:unit` / `test:api` / `test:admin` | 分别运行对应测试 |
| `pnpm smoke` | 对已启动的服务做接口冒烟 |
| `pnpm test:browser` | 浏览器端到端冒烟（Windows + Edge，使用隔离数据库） |
| `pnpm migrate` | 执行数据库迁移 |
| `pnpm backup` / `pnpm restore` | 备份 / 恢复 SQLite 数据库 |
| `pnpm admin:create` | 创建或提升管理员账号 |

## 测试

```bash
pnpm typecheck
pnpm test
pnpm build
```

浏览器冒烟测试会启动一个独立实例（端口 `3100`、Mock Provider、独立的 `data/browser-test.db`），结束后自动清理，不会污染开发数据：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tests\run-browser-suite.ps1
```

该脚本依次运行认证、页面、抽牌、牌阵和管理后台五组冒烟。它只接受隔离实例，`tests/test-target.mjs` 会拒绝连接 `3000` 上的主库，避免误建测试账号。

## 部署

### 直接运行

```bash
pnpm install --frozen-lockfile
pnpm build
NODE_ENV=production node dist/server/src/server.js
```

生产模式下会话 Cookie 强制 `Secure`，因此**必须**通过 HTTPS 访问；本地 HTTP 调试请使用 `NODE_ENV=development`。

### 反向代理

推荐 Nginx / Caddy 终止 TLS 后转发到 `127.0.0.1:3000`，并设置：

```env
HOST=127.0.0.1
TRUST_PROXY=true
APP_ORIGIN=https://tarot.example.com
SECURE_COOKIE=true
```

### Windows 常驻运行

仓库根目录提供两个可选脚本：

- `start-server.cmd`：前台循环启动构建产物，日志写入 `logs/server.log`；
- `start-server.vbs`：无窗口启动，可把它的快捷方式放进 `shell:startup` 实现开机自启（脚本按自身所在目录定位项目）。

使用前请先执行 `pnpm build`，并确保 `node` 在 `PATH` 中。

### 数据与备份

运行时数据都在 `data/`（SQLite、WAL 文件），备份在 `backups/`。这些目录以及 `logs/`、`.env` 都不会进入版本库。迁移或升级前建议执行 `pnpm backup`。

## 项目结构

```
tarot/                前端页面、样式、牌面图片、牌阵与浏览器端 AI 模块
  pages/              抽牌、牌阵、结果、历史页面
  admin/              管理后台页面
  assets/tarot/rws/   78 张韦特塔罗牌面（公版，300px 宽）
server/
  src/app.ts          Fastify 组装、插件、错误处理、静态站点
  src/config.ts       环境变量与运行配置
  src/auth/           Argon2id、Cookie 会话、Origin/CSRF 校验
  src/routes/         auth、readings、ai、draws、sync、account、admin
  src/ai/             问题分析、Prompt、Provider、SSE 会话
  src/db/             node:sqlite 封装、迁移、仓储
  tests/              node:test 单元与 API 测试
  scripts/            migrate / backup / restore / smoke / admin 初始化
shared/               权威牌库（78 张）与牌阵定义（6 种）
tests/                浏览器冒烟测试与隔离测试工具
docs/                 架构、API、AI 质量报告
```

更多细节见 [架构说明](docs/ARCHITECTURE.md) 与 [API 文档](docs/API.md)。

## 安全

- 密码使用 Argon2id 哈希，会话 Token 在库中只保存 SHA-256；
- 会话 Cookie 为 `HttpOnly` + `SameSite=Lax`，生产环境强制 `Secure`；
- 全局校验 `Origin` / `Sec-Fetch-Site`，核心接口统一做用户归属校验；
- 登录、注册与 AI 接口有限流，管理后台操作写入审计日志；
- DeepSeek Key 仅存在于服务端环境变量，不会进入前端 bundle 或日志。

如果你发现安全问题，请按 [SECURITY.md](SECURITY.md) 私下报告，不要先开公开 issue。

## 隐私

占卜记录、账号信息和 AI 会话都存放在你部署的 SQLite 数据库中。当 `AI_PROVIDER=deepseek` 时，牌面、问题与追问内容会发送到你配置的 AI 服务商；使用第三方 API 前请自行评估其数据政策。

## 参与贡献

欢迎 issue 和 pull request。提交前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)，并确保 `pnpm typecheck` 与 `pnpm test` 通过。

## 许可证

本项目以 [MIT License](LICENSE) 开源。

塔罗牌面为 1909 年 Rider-Waite 插画的公版重制版，来源与处理方式见 [`tarot/assets/tarot/rws/README.md`](tarot/assets/tarot/rws/README.md)。

## 文档

- [架构说明](docs/ARCHITECTURE.md)
- [API 文档](docs/API.md)
- [AI 解读质量报告](docs/quality/REPORT.md)
- [贡献指南](CONTRIBUTING.md)
- [安全策略](SECURITY.md)
