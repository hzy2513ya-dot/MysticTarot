# 贡献指南

感谢你愿意改进 Mystic Tarot。本文说明本地开发、提交规范和 PR 要求。

## 开发环境

- Node.js ≥ 24、pnpm 10+
- Windows（可选）：Edge，用于浏览器冒烟测试

```bash
pnpm install
cp .env.example .env
pnpm dev
```

服务启动在 <http://127.0.0.1:3000>，默认 `AI_PROVIDER=mock`，不需要任何 API Key。

## 代码约定

- TypeScript strict，不使用 `any` 绕过类型检查；
- 请求参数一律用 Zod 校验，错误通过统一错误结构返回；
- 前端保持零构建、原生 ES Module，不引入打包器；
- 数据库变更写入 `server/src/db/migrations/`，不要手改已有迁移；
- 新增接口需同步更新 `docs/API.md`，架构变化更新 `docs/ARCHITECTURE.md`。

## 分支与提交

- 从 `main` 切出功能分支：`feat/xxx`、`fix/xxx`、`docs/xxx`；
- 提交信息使用简短祈使句，建议 `type: summary`（如 `feat: add daily draw history`）；
- 一个 PR 只做一件事，避免混入格式化或无关重构。

## 提交前检查

```bash
pnpm typecheck
pnpm test
pnpm build
```

涉及页面、抽牌、牌阵或后台的改动，额外运行：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tests\run-browser-suite.ps1
```

## 不要提交

- `.env`、`data/`、`backups/`、`logs/`、任何 SQLite 文件或 API Key；
- 本机绝对路径、主机名、内网 IP、个人邮箱等环境信息；
- 构建产物 `dist/` 与 `node_modules/`。

这些内容已在 `.gitignore` 中排除；提交前可用 `git status` 与 `git diff --cached` 复核。

## Pull Request

PR 描述请包含：

1. 改动目的与行为变化；
2. 复现步骤或截图（UI 改动）；
3. 已运行的检查项；
4. 是否涉及数据库迁移、配置项或安全边界。

维护者可能会要求补充测试或拆分提交。请保持讨论就事论事，尊重不同经验背景的参与者。
