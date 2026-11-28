# AI 解读质量专项：审计、改造与对比

更新时间：2026-11-15

## 1. 结论先说

这次质量问题不是单一原因造成的，审计后确认至少有三层：

1. **审计时 3000 端口实际运行的是 Mock Provider，不是 DeepSeek。**
   - 当时 `/api/v1/admin/system` 返回 `provider: "mock", model: "mock"`，没有 `.env`，也没有 `DEEPSEEK_API_KEY`。
   - `MockProvider` 只从 Prompt 中抽取牌位、牌名、正逆位，然后输出固定的“这张牌在这个位置上，重点不是重复牌义……”模板。
   - 因此当时页面上的“AI 解读”无论怎么改 Prompt，都不会变成真正的模型输出。**这是线上模板化观感的第一根因。**
   - 现已按用户要求把共享 DeepSeek Key 配置在服务端 `.env`，所有登录用户统一使用；浏览器不会接触 Key。3000 服务已重启为 `provider=deepseek`，真实 API smoke 与 8 类输出对比均已跑通。
2. **原 Prompt 对“每张牌必须独立成立”缺少硬约束。**
   - 每张牌只给关键词、一个领域字段、优势/阻碍和一句很短的牌义。
   - 没有要求说明“这张牌在此牌位、此问题下的具体表现”，模型很容易写成通用段落再填牌名。
3. **原追问上下文只带牌名，不带牌义。**
   - 追问 Prompt 只列出牌位、牌名、正逆位，模型无法重新解释某张牌的具体机制，只能重复上一轮结论或分析用户措辞。

本次改造同时解决第 1、2、3 层：Provider 已切到真实 DeepSeek，Prompt 结构与追问上下文已重写，并用同一组牌面/问题做了真实前后输出对比。

## 2. 改造内容

### 2.1 新增 78 张牌的“解读焦点”

新增 `shared/card-focus.json`，每张牌一句独有的解读焦点，用来强制模型区分不同牌的机制，而不是只靠“积极/消极”“压力/资源”这类通用词。

示例：

- 恋人：在吸引与价值排序之间做选择；要看想要什么，和愿意为之放弃什么是否一致。
- 战车：把冲突收束成一个方向，靠纪律推进；要看速度背后有没有失控，或有没有把对方当成必须攻下的目标。
- 圣杯 6：旧人或旧时光被重新唤起；要看怀旧是温柔，还是美化过去。
- 星币国王：用资源、经验和长期规划掌控局面；要看成功是否只剩数字。

数据加载：

- `server/src/domain/types.ts`：`Card.focus`。
- `server/src/domain/data.ts`：读取 `CARD_FOCUS_PATH`，要求 78 个 key，缺一即启动失败。
- `server/src/config.ts`：`cardFocusPath`，默认 `shared/card-focus.json`。
- `.env.example`：新增 `CARD_FOCUS_PATH`。

### 2.2 System Prompt

`server/src/ai/prompt.ts` 的 `SYSTEM_PROMPT` 新增三组硬要求：

- **每张牌必须独立成立**：核心机制、牌位表现、如何改变对问题的回答；禁止同一套解释句换牌名。
- **整体推演**：谁在推动、谁在拖住、谁是条件、谁是结果；冲突在争什么；条件变化时判断如何变化。
- **追问**：第一段直接回答；用户质疑时先复述上一轮核心判断和证据；不分析用户心理；只解释相关牌。

同时保留原有底线：不新增/替换牌、不虚构第三方心理、区分牌面倾向与推断、不把上一轮猜测当事实。

### 2.3 输出契约

- simple：直接回答 + 2-4 条牌面依据 + 一条可执行建议。
- standard：覆盖核心判断、逐牌具体表现、2-4 组牌间关系、行动建议、解读边界；**不再使用固定编号小标题**。
- complex：覆盖核心诊断、结构、逐牌独有表现、至少 2 组关系、趋势条件、行动建议、边界；**明确禁止固定七段式编号和固定“核心判断/牌位分析/综合建议”标题**。
- followup：第一段直接回答；只引用 1-3 张相关牌；说明维持/修正/补充；质疑场景先复述判断与证据。

### 2.4 每张牌的 Prompt 数据

`buildCardBlock` 现在给每张牌：

- 牌位、牌名、正逆位、类型；
- 解读焦点；
- 关键词、核心牌义、逆位、建议；
- 情感、事业、人际、内在；
- 优势、阻碍、关键牌象征；
- 基础牌义。

并在逐牌区开头只写一次“逐牌要求”，不再对每张牌重复同一句任务说明，避免 Prompt 本身制造模板感。

### 2.5 牌间推演

`buildPairBlock` 在候选牌对之后增加“推理任务”：

- 这组是支持、冲突、递进还是因果；
- 哪张牌先发生、哪张牌在回应；
- 它如何改变核心判断；
- 不允许只复述元素关系。

### 2.6 追问上下文

`FollowupContext` 从“只有牌名/正逆位”升级为完整牌面：

- 牌位、牌名、正逆位、类型；
- 解读焦点、关键词、核心牌义、逆位、建议；
- 情感、事业、人际、内在；
- 优势、阻碍、象征。

追问 Prompt 新增：

- 本轮问题锚点；
- 强制回答顺序；
- 质疑/听不懂场景的处理规则；
- 只解释 1-3 张相关牌；
- 牌面无法回答时直接说明；
- 最近对话每条截断从 500 字降为 350 字，减少上一轮长文带偏。

### 2.7 DeepSeek 参数

审计了 `server/src/ai/deepseek.ts`：当前是 `stream:true`、`stream_options.include_usage`，没有 frequency/presence penalty。

本次**没有继续盲调温度或惩罚参数**。原因：

- 先用真实 Key 跑同一组 8 类 case 做 A/B，确认 Prompt 改动本身是否有效；
- 温度/惩罚对中文长文的影响需要更大样本，不能凭一次输出下结论；
- 当前保留 simple/standard 0.7、complex/followup 0.65，与改造前一致，避免把 Prompt 效果和参数变化混在一起。

真实输出显示没有出现明显复读，暂不增加 `frequency_penalty`；若后续多用户样本出现复读，再用同一组 case 做参数 A/B。

## 3. 8 类 Prompt 前后对比

审计脚本：`server/scripts/quality-audit.ts`

```powershell
node $pnpm exec tsx server/scripts/quality-audit.ts before
node $pnpm exec tsx server/scripts/quality-audit.ts after
```

输出：

- `docs/quality/before/`：改造前 8 个完整 Prompt；
- `docs/quality/after/`：改造后 8 个完整 Prompt。

| 案例 | 字符（前→后） | token（前→后） | 牌义覆盖（前→后） | 逐牌任务 | 牌间推演 | 追问直接回答 |
|---|---:|---:|---:|---|---|---|
| 感情关系 | 2514→3947 | 1424→2240 | 53/73→73/73 | 否→是 | 是→是 | 是 |
| 复合可能 | 2655→4065 | 1499→2304 | 47/70→67/70 | 否→是 | 是→是 | 是 |
| 事业发展 | 2070→3224 | 1174→1836 | 29/44→41/44 | 否→是 | 是→是 | 是 |
| 单牌 | 1450→2161 | 829→1237 | 11/15→15/15 | 否→是 | 否→否 | 是 |
| 多牌 | 1916→3019 | 1087→1718 | 30/42→42/42 | 否→是 | 否→是 | 是 |
| 追问“不懂吗” | 1362→3452 | 788→1956 | 4/73→73/73 | 不适用 | 不适用 | 是→是 |
| 追问质疑 | 1378→3500 | 798→1985 | 4/73→73/73 | 不适用 | 不适用 | 是→是 |
| 正逆位混合凯尔特 | 3466→5684 | 1941→3205 | 89/143→129/143 | 否→是 | 是→是 | 是 |

解读：

- 首轮每牌覆盖明显提高，尤其是单牌、多牌、感情案例；
- 追问从 4/73 提高到 73/73，因为现在带入完整牌义与焦点，不再只有牌名；
- 复杂牌阵 token 从 1941 增至 3205，仍远低于 DeepSeek 上下文上限，但成本会上升；
- `genericPhraseCount` 不适合作为质量指标：它统计的是 Prompt 文本中的固定词，包含牌义参考字段；新增完整牌义后该数字会上升，不代表输出更空泛。

## 4. 测试与验证

已运行：

- `node $pnpm typecheck`：PASS
- `node $pnpm test`：31 pass（unit 7 + API 11 + admin 13）
- `server/scripts/quality-audit.ts after`：8 个 case 全部生成
- `server/scripts/quality-model-compare.ts`：真实 DeepSeek 16 次调用、8 组前后输出全部生成
- `server/scripts/smoke.ts`：真实 DeepSeek 流式请求 PASS（meta provider=deepseek、promptVersion=2.1-server）
- `shared/card-focus.json`：78 个 key，78 张牌 focus 唯一

新增/更新的单元断言：

- 78 张牌均有 focus，且 78 条互不重复；
- `analyzeQuestion` 返回 `focusTerms`，最多 6 条；
- 首轮 Prompt 包含解读焦点、核心牌义、逐牌要求；
- 追问 Prompt 包含完整牌义与“第一段直接回答”“不要心理分析用户”；
- `promptVersion` 为 `2.1-server` / `2.1-server-followup`。

## 5. 真实模型前后输出对比

服务端已配置共享 DeepSeek Key（`provider=deepseek`、`model=deepseek-chat`）。使用 `server/scripts/quality-model-compare.ts` 把 `docs/quality/before/` 与 `docs/quality/after/` 的 8 组 Prompt 分别发给真实模型；同一组牌面、同一问题、同一温度/最大 token，只改变 Prompt 版本。

- 原始输出：`docs/quality/model-output/before/`、`docs/quality/model-output/after/`
- 指标：`docs/quality/model-output/summary.json`
- 共 16 次调用，Token 合计 42,427（before 17,490 / after 24,937）
- 所有输出均为非流式、单次生成，未做人工润色

| 案例 | 输出字符（前→后） | 输出 token（前→后） | 重复开头组（前→后） |
|---|---:|---:|---:|
| 感情关系 | 1712→1474 | 2792→3559 | 0→0 |
| 复合可能 | 2314→2198 | 3234→4088 | 0→0 |
| 事业发展 | 1319→1452 | 2208→2987 | 1→0 |
| 单牌 | 267→331 | 1112→1613 | 0→0 |
| 多牌 | 386→478 | 1516→2296 | 0→0 |
| 追问“不懂吗” | 566→646 | 1244→2648 | 0→0 |
| 追问质疑 | 492→558 | 1202→2612 | 0→0 |
| 正逆位混合凯尔特 | 2813→1993 | 4182→5134 | 0→0 |

人工对照后的结论：

- **最大变化不是字数，是“先回答”与“每牌独立机制”。** 改造后的感情案例直接给出“复合有情感基础，但牌面不支持他会主动”，并用战车逆位的“推进意志散掉”作为核心证据；旧版同样分析战车，但更接近标准牌位段落。
- **追问提升最明显。** “不懂吗”案例中，旧版第一段仍在解释“我上一轮说得太绕”，新版第一段直接重申核心判断，再只取战车、宝剑八、圣杯二三张牌解释依据；质疑案例也先复述原判断与证据，没有转去分析用户心理。
- **复杂牌阵不再靠固定小标题撑长度。** 凯尔特案例从 2813 字降到 1993 字，但仍覆盖皇帝、宝剑八、星币五、权杖六、圣杯三、星币八、宝剑皇后、权杖十、太阳、审判十张牌，并给出“审判逆位导致决定延后”的核心判断；删掉的是重复的章节套话，不是牌面分析。
- **单牌/多牌变长但仍是短解读。** 267→331、386→478 字，符合 simple 档 180-350 字附近的契约，没有为了“显得深入”硬灌字数。
- **并非所有指标都单调变好。** 02/03/06 的 8 字重复组略增，主要是反复出现“圣杯6逆位”“审判逆位”等牌名，不是模板句；`genericPhraseCount` 也不适合作为质量指标，因为它统计 Prompt 中的参考字段。
- **旧版 Prompt 在真实模型下并不差。** 因此不能把过去页面上的模板感全部归因于 Prompt；Mock Provider 才是当时的第一根因。新版的价值是减少固定章节、强化追问直接性、让每张牌的独有机制更难被忽略。

局限：这是 8 个固定样本的单次生成，不是统计意义上的质量评估；同一 Prompt 重跑仍会有措辞波动。要判断真实用户满意度，还需要线上样本、追问多轮和人工盲评。

## 6. 仍未解决的问题

1. 真实 DeepSeek 已用单次 smoke 和 8 类输出验证；尚未做多用户并发、长对话漂移和真实账单核对。
2. 复杂牌阵 Prompt token 增加约 60%-70%，真实输出 token 也高于旧版；需要观察生产账单与延迟。
3. `MockProvider` 仍是固定模板；无 Key 或显式 `AI_PROVIDER=mock` 时，用户看到的仍是模板文案。
4. `frequency_penalty` / 温度未做参数 A/B；当前保留旧参数，只验证 Prompt 改动。
5. 78 张牌的 `shared/cards.json` 原字段仍很短；本次新增 focus 补足“独特性”，但没有重写全部 78 张牌的长牌义，避免破坏现有数据与前端。
6. 未做真实长对话（4 轮以上）上下文漂移测试。

## 7. 修改文件

- `shared/card-focus.json`（新增，78 条）
- `server/src/domain/types.ts`
- `server/src/domain/data.ts`
- `server/src/config.ts`
- `server/src/ai/analysis.ts`
- `server/src/ai/prompt.ts`
- `server/scripts/quality-audit.ts`
- `server/scripts/quality-model-compare.ts`
- `server/tests/unit.test.ts`
- `.env.example`
- `README.md`
- `docs/quality/before/`、`docs/quality/after/`（审计产物）
- `docs/quality/model-output/`（真实模型前后输出与 summary.json）
