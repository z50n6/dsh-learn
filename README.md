# dsh-learn

把 [amosblomqvist/learn](https://github.com/amosblomqvist/learn) 那套 **pi** 项目级教学配置移植到 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)：一个可安装的插件，提供一个 **学习模式** 预设、两个教学技能、三个子代理、一组会话内工具与一个 **学习** 标签页。

> A DeepSeek Harness plugin that ports the `pi` teaching setup from
> [amosblomqvist/learn](https://github.com/amosblomqvist/learn) into a selectable
> **Learning mode** preset — with graded quizzes, diagram subagents, an Obsidian
> mirror, and a live "Learn" tab beside Chat and Trajectory.
>
> The teaching doctrine, the two skills, and the three subagent prompts are
> upstream text, byte for byte. This repository only supplies the platform
> adaptation and the interface.

| | |
|---|---|
| 形态 | DSH bundle + 浏览器端插件（`dsh.bundle.patch` / `dsh.client`） |
| 预设 | `learn`「学习模式」，选择器中唯一新增项 |
| 依赖 | DSH 需支持客户端插件（在 `0.3.0-rc.1` 上验证；包声明 `dsh.engines.dsh = >=0.3.0-rc.1 <0.4.0-0`，宿主启动前按此范围准入）；测试需 Node ≥ 22 |
| 测试 | `npm test` — 11 组 `node:assert`，无框架 |
| 许可 | 代码 MIT；上游技能与提示词随上游（未授权再分发） |

**目录**：[起源与授权](#起源与授权) · [安装](#安装) · [快速开始](#快速开始) · [工作原理](#工作原理) · [工具与命令](#工具与命令) · [学习标签页](#学习标签页) · [作用域](#作用域只在学习模式里存在) · [渲染依赖](#渲染依赖) · [测试](#测试) · [故障排查](#故障排查) · [已知限制](#已知限制) · [目录结构](#目录结构)

---

## 起源与授权

- **上游**：<https://github.com/amosblomqvist/learn> — 作者 Amos Blomqvist（YouTube [@EeroAlvar](https://www.youtube.com/@EeroAlvar)，视频 [How I Use AI to Learn Things](https://www.youtube.com/watch?v=kzcI5F4tGiU)）
- **pi 本体**：<https://github.com/earendil-works/pi>
- **同源姊妹仓库**：[z50n6/pi-learn-windows](https://github.com/z50n6/pi-learn-windows) — 同一套配置的 **Windows `.pi` 工作区**（pi 平台）。本插件是它在 DSH 上的对应物：那边的 `skills/`、`agents/` 是同一份原文，这边换成 DSH 的预设、工具与标签页。

上游 README 自述为作者自用、*shared as-is*，**仓库内没有 LICENSE 文件**，按默认规则保留所有权利。因此：

- `skills/**/SKILL.md` 与 `agents/*.md` 是**逐字搬运**，设计归原作者；
- 本仓库不主张对原始教学设计的版权，也不代原作者授权 —— 再分发或商用请先取得原作者许可；
- 其余部分（宿主/客户端代码、设计稿、测试）为 MIT，逐字清单见 [`NOTICE`](NOTICE)。

逐字性可验证：`npm run check:verbatim` 按 [`verbatim.json`](verbatim.json) 的 sha256 核对，改一个字即失败。

---

## 安装

标准 DSH bundle：`package.json` 的 `dsh.bundle.patch` 指向 `cordis.patch.yml`，安装即向 profile 的 composition 插入一个预设。

**方式一 · 插件管理**（桌面端）

安装本地目录。要改源码即时生效就用 `link:`：

```text
link:D:/agent/tools/dsh-plugins/dsh-learn
```

`file:` 是**拷贝**语义，改源码需要重装。

**方式二 · 手工写入 profile**

编辑 `%USERPROFILE%\.dsh\profiles\<profile>\package.json`：

```json
{
  "dependencies": { "dsh-learn": "link:D:/agent/tools/dsh-plugins/dsh-learn" },
  "dsh": { "profile": { "bundles": ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "dsh-learn"] } }
}
```

随后在插件管理里重载 composition。若开关返回 `restart-required`，重启 DSH 才生效。

---

## 快速开始

1. 新建会话，在输入框旁的预设里选 **学习模式**（预设一旦开过轮次就会被锁定，换预设请新建会话）。
2. 直接提问，例如「为什么 TCP 会重传？」。
3. 教师照 `teach` 技能走三步：**探底**（一题一题用 `quiz` 找你的理解边缘）→ **计划**（给思路 + 一张 mermaid 依赖图，等你点头）→ **逐节点教**（动机 → 事实 → 挂回图里 → 一题验证）。
4. 会话顶部出现 **学习** 标签页：依赖路径、这一课的图、问答记录。

数学一律 LaTeX（`$f(x)$`、`$$…$$`），因为产物默认给 Obsidian 读。

---

## 工作原理

`learn` 的核心不是提示词模板，而是三件事：**先摸清理解边缘**、**把知识组织成依赖图**、**让每个节点由你自己推出来**。上游用 skill + 三个 extension + 三个 subagent 实现，这里一一对应：

| learn 原件 | 本插件 | 保真方式 |
|---|---|---|
| `skills/teach/SKILL.md` | `teach` 技能 | 逐字节一致 |
| `skills/visualize/SKILL.md` | `visualize` 技能 | 逐字节一致 |
| `agents/mermaid-maker.md` | `subagent({agent:"mermaid-maker"})` 的人设 | 原文放在 `agents/`，派单时去掉 pi 的 frontmatter，原样置于任务之前 |
| `agents/svg-maker.md` | `subagent({agent:"svg-maker"})` | 同上 |
| `agents/researcher.md` | `subagent({agent:"researcher"})` | 同上 |
| `extensions/quiz.ts` | `quiz` 工具 | 洗牌、`I don't know`、判分规则、回给模型的文案逐字照抄 |
| `extensions/ask-user-question.ts` | 平台自带 `ask_user_question` + `learn_ask` | 不重造单选/多选交互；`learn_ask` 供无评分提问 |
| `extensions/md-log.ts` | `/learn-log` · `/learn-unlog` | 同一套 Obsidian callout 块格式 |
| `extensions/visual-tools/` | `write_/edit_/render_` × mermaid·svg | 同交互：写源 → 渲染 → 看一眼 → 发布到 `viz/` |
| 技能里的 `subagent(agent=…, task=…)` | 同名 `subagent` 工具 | 名字、参数、`RESULT:` 交回格式照旧 |

唯一新增的文本是预设的三行 glue（进入学习模式、何时加载 `teach` / `visualize`）。DSH 不会自动加载技能，这属于操作指令，不承担教学法。

### 一次教学的数据流

```text
教师 (学习模式预设)
  ├─ quiz / learn_ask ──▶ userQuestions.ask(wait: callId)
  │                          ├─▶ 对话流里的工具卡
  │                          └─▶ /dsh-learn/pending ─▶ 输入框上方的弹窗
  │                       答案从任一侧返回，另一侧关闭（同一次调用）
  ├─ subagent ──────────▶ 继承本预设的子代理（人设 + task）
  │                          └─ write_* → render_* → viz/*.png ─▶ 「图」
  └─ /learn-log ────────▶ Obsidian callout 块，串行追加

会话事件 ─▶ tab 状态推导（lib/state.js，内存）
              mermaid 依赖图 → 节点/边 → 竖向路径
              ![[viz-…]] / ![](…) → 「图」
              quiz 结果 → 按拓扑序推进节点状态
              首条 user 消息 → 目标
           ─▶ GET /dsh-learn/state ─▶ client.js（2 秒轮询）──▶ 「学习」标签页
```

**标签页的数据是推导出来的，不是让模型另写一份**，所以它不会和对话打架：

| 来源 | 推导 |
|---|---|
| assistant 消息里的 ` ```mermaid ` 块 | 取最大的一张解析为依赖图；签名变化才重建（同一张图重说一遍不清进度） |
| assistant 消息里的 `![[viz-….png]]` / `![](...)` | 收进「图」 |
| `quiz` 的作答结果 | 按图的拓扑序推进：答对 → 该节点「已通过」并前移；答错/不知道 → 「要再讲」不前进；还没有图时（探底阶段）不推进 |
| 会话首条 user 消息 | 作为目标显示，不臆造 |

---

## 工具与命令

| 工具 | 使用者 | 行为 |
|---|---|---|
| `quiz` | 教师 | 评分选择题：`question`、`options[{label,value?,description?}]`(≥2)、`correctAnswer`（按 value）、`explanation`、`multiSelect?`、`shuffle?`。作答前不外泄答案；结果含对/错/不知道、备注与解释；题目同时出现在弹窗 |
| `learn_ask` | 教师 | 无评分提问（目标、分叉、想深挖哪块）。`options?` 可选，留空即自由回答 |
| `subagent` | 教师 | `agent` ∈ {`researcher`,`mermaid-maker`,`svg-maker`} + `task` 简报，返回子代理最终输出 |
| `ask_user_question` | 教师 | 平台自带；方向、偏好、是否开讲这类无对错问题 |
| `write_mermaid` `edit_mermaid` `render_mermaid` | mermaid-maker | 写源 → 渲 PNG → **看一眼** → 改 → `save_as` 发布 |
| `write_svg` `edit_svg` `render_svg` | svg-maker | 同上，手绘几何 |

`render_*` 不传 `save_as` 只回预览（子代理自查用，图片以 image 块回给模型）；传了才落到 `<cwd>/viz/viz-<slug>-<时间戳>.png`。

| 命令 | 行为 |
|---|---|
| `/learn-log <路径>` | 把这一课镜像进该文件，Obsidian 直接读；文件不存在（连同父目录）会**自动创建**。只记你问的、它讲的、以及 `quiz` / `learn_ask` 的问答；bash、文件读写不进镜像；题目块永远不含答案 |
| `/learn-unlog` | 停止镜像 |

| 路由（宿主） | 说明 |
|---|---|
| `GET /dsh-learn/state?session=<id>` | 该会话的学习状态 + 预设；非学习会话 404 |
| `GET /dsh-learn/figure/<session>/<id>` | 图片字节（`image/png`），按白名单取 |
| `GET /dsh-learn/pending?session=<id>` | 还在等答案的题目（最多 3 道，不含正确答案） |
| `POST /dsh-learn/answer` | `{session, callId, selected, custom?}`，与工具卡共用同一次调用 |

### 渲染层

pi 是 TUI，渲染层就是两个函数：调用行怎么画、结果怎么画。网页端要拆成两半：

| pi | 这里 | 说明 |
|---|---|---|
| `renderResult`（quiz） | `answerCard()` → 工具结果正文 + 客户端卡片 | 逐项 `✓` / `✗`，未选留两空格；`I don't know` 只标正确项、不出 `✗`；空行后 `Correct!` / `Incorrect` / `I don't know`，再 `Note:` 与解释 |
| `renderResult`（ask） | `askCard()` | `✓ 2. move on` / `✓ Other: …` / `✓ (empty response)` |
| `renderCall` | `client.js` 的 `tool.call.toolview` 行 | `quiz <问题> (N options)`；`ask_user_question <问题>` + `Options: a, b, Other` |
| 中止 / 无 UI | `cancelled` / `unavailable` 状态 | `User cancelled the quiz`、`quiz requires interactive mode UI` —— pi 把这两种当状态而非失败，这里同样不抛错 |

网页端**不消费** `presentCall` / `presentResult`（`@deepseek-ai/dsh-tools` 的文档明确说只给 host-local 消费者），所以调用行只能在客户端注册。这两行是自绘的（没有内建行的展开/耗时/图标），因为内建 `ToolRow` 不向插件导出。

---

## 学习标签页

会话顶部（对话 / 轨迹旁）多一个 **学习** tab，把这一课摊开，不用往回滚：

- **依赖路径** —— 计划阶段那张 mermaid 依赖图，按依赖排成竖向路径：走过的节点是实心节点（**已通过** / **在讲** / **要再讲**），未讲的压成虚线一行，边上的标签就是教师写的「为什么下一步是这个」。顶部是目标、阶段与进度。
- **图** —— 每张图 232×130 缩略图 + 摘要 + `SVG` / `Mermaid` 角标。
- **问答记录** —— 每道题的结果（✓ / ✗ / ?）与当时的作答。

**答题用弹窗。** 教师出题时，问题除了进对话流，还会出现在输入框上方的覆盖层（`conversation.composer.dock`）：选项、可选的自由作答、提交。弹窗与工具卡回答的是**同一次调用** —— 哪边先答，另一边关闭，不会出现两份答案。

标签页状态存在宿主内存（进程重启即清，对话史不受影响）；不落盘、不共享。

---

## 作用域：只在「学习模式」里存在

插件的每一部分都绑在预设上，别的预设或未选学习模式的会话里一概不出现：

| 东西 | 为什么不会漏 |
|---|---|
| `quiz` / `learn_ask` / `subagent`、`/learn-log`、两个技能、六个画图工具 | 由 `cordis.patch.yml` 的 `dsh-learn/teach`、`dsh-learn/visual-tools` 两行注册；只在学习模式预设活跃时执行 |
| 「学习」标签页 | tab 条是应用级的（`conversation.view` 没有 per-session 显隐），所以插件**默认不挂**；会话标题栏里一个不渲染的探针轮询宿主，只有该会话确实跑学习模式才挂上，换会话即撤 |
| 四条 HTTP 路由 | 全局注册（浏览器需要 URL），但每次请求都核对会话预设，非学习模式一律 `404 {"error":"this session does not run 学习模式"}` |

`tests/routes.mjs` 与 `tests/tab.mjs` 覆盖这三条：非学习会话、未开始的会话、以及「状态被写脏」的会话都拒绝。

---

## 渲染依赖

| 类型 | 需要 | 说明 |
|---|---|---|
| mermaid | `mmdc`（`npm i -g @mermaid-js/mermaid-cli`）+ Chrome | Chrome 不在默认位置时设 `LEARN_CHROME=<chrome.exe 绝对路径>`；Windows 下 `mmdc` 是 `.cmd`，调用走 shell |
| svg | ImageMagick `magick`（退路 `rsvg-convert`） | |

缺可执行文件时工具直接报错并附 stderr 末尾，不会静默产出空图。

---

## 测试

```bash
npm test               # 11 组
npm run check:verbatim # 只核对上游原文
```

| 组 | 覆盖 |
|---|---|
| `tests/run.mjs` | quiz 选项校验、洗牌、四种判分、结果文案、Obsidian callout、客户端调用行 |
| `tests/graph.mjs` | mermaid 解析（标签/箭头/HTML 换行/子图跳过/边标签）、拓扑序、图注、图片引用 |
| `tests/harness.mjs` | 工具接线（`subagent` 继承预设、人设前置、frontmatter 已剥）、tab 推导（图/图注/答对推进/重说不重置/目标取自用户消息） |
| `tests/mirror.mjs` | 镜像块形状与串行写盘 |
| `tests/state.mjs` | 会话状态（悬空边剪除、单一 `now`、答题不改正在讲的节点、预设登记） |
| `tests/pending.mjs` | 待答题目：按会话列出、答一次即消解、重复作答被拒且不落到服务 |
| `tests/routes.mjs` | 路由闸门（非学习 404、缺参 400、错方法 405）与图片字节流 |
| `tests/tab.mjs` | 对话 → 浏览器的完整形状；含「header 说 standard、事件说 learn」的回归用例 |
| `tests/inject.mjs` | 每个 `apply` 模块读的 `ctx.<prop>` 都在其 `inject` 里声明（Cordis 服务属性不加 inject 会抛） |
| `tests/visual.mjs` | 两个画图 kind 各自保留草稿、编辑的三种报错、`mmdc`/`magick` 真渲染并回 image 块 |
| `tests/verbatim.mjs` | 五个原文文件按 `verbatim.json` 的 sha256 核对 |

---

## 故障排查

| 现象 | 原因与处置 |
|---|---|
| 点选预设没反应、chip 弹回原值 | 会话已经开过轮次，DSH 会锁定预设（`agent-preset/locked`）。新建会话再选 |
| 预设卡片上写 `cannot get property "tools" without inject` | 插件模块声明了 `apply` 却没在自己的 `inject` 里列出 `tools`。本仓库由 `tests/inject.mjs` 兜住 |
| 选了学习模式，却没有「学习」tab | 起一次新对话即可；旧会话的 header 记的是创建时的预设，判定以运行时 Agent 与选择事件为准（`tests/tab.mjs`） |
| 改了代码没变化 | `link:` 装法也要重启宿主才会重新 import；插件管理返回 `restart-required` 时只能重启 |
| 画图工具报 `mmdc` 找不到 Chrome | 设 `LEARN_CHROME`，或确认 `C:\Program Files\Google\Chrome\Application\chrome.exe` 存在 |
| `/learn-log` 报 `is a directory` | 给的是目录；换成 `.md` 路径，文件与父目录会自动创建 |

---

## 已知限制

- **回填取决于宿主**：`/learn-log` 会尝试把已有对话一次写入（读 `sessions` 的 entry 列表），读不到就只从链接那一刻开始记，不报错。
- **链接状态在内存**：pi 会把链接写进 session entry，DSH 没有等价的插件写入通道，重启后需重新 `/learn-log`。
- **标签页状态在内存**：DSH 未向插件开放「每会话持久化」；重启后标签页为空，重说一次依赖图即可恢复。
- **子代理不再有独立预设**：DSH 的预设名单没有隐藏位，每个注册项都会出现在选择器里，因此子代理改为继承本预设，人设由 `subagent` 送入。代价是子代理工具集由本预设决定（画图工具必须挂在这里）。
- **依赖图是重画的**：从 mermaid 源码重建，图里的样式指令（`classDef` / `style`）会被忽略。
- **预设不继承**：DSH 的预设 `plugins` 是完整清单，新增预设必须把要用的工具都列全。

---

## 目录结构

```text
dsh-learn/
├── cordis.patch.yml       # 一条 insert：宿主行 + 一个预设
├── client.js              # 浏览器端：学习 tab、弹窗、两条工具行（无第三方依赖）
├── agents/                # 上游三个人设，逐字节相同
├── skills/{teach,visualize}/SKILL.md
├── verbatim.json          # 上述文件的 sha256
├── lib/
│   ├── index.js           # 宿主行：四条 HTTP 路由、预设判定
│   ├── teach.js           # quiz / learn_ask / subagent / 技能 / 镜像 / tab 推导
│   ├── pending.js         # 等答案的题目（弹窗与工具卡共用一次调用）
│   ├── graph.js           # mermaid 依赖图解析（纯函数）
│   ├── state.js           # 每会话状态（内存）
│   ├── mdlog.js           # Obsidian callout 格式化
│   ├── render.js          # mmdc / magick 调用与 publish
│   └── visual-tools.js    # 六个画图工具
├── tests/                 # 11 组 node:assert
└── design/learn-map.html  # 标签页设计稿（含 DSH 外壳，可单独打开）
```

`design/` 是静态设计稿，`client.js` 是它落到真实插件的版本；两者分开，便于先看效果再改实现。

---

## License

代码与文档 MIT，见 [`LICENSE`](LICENSE) 与 [`NOTICE`](NOTICE)。上游 `learn` 的技能与子代理文本随上游，未授权再分发 —— 见[起源与授权](#起源与授权)。
