# dsh-learn

把 [amosblomqvist/learn](https://github.com/amosblomqvist/learn) 那套 **pi** 项目级教学配置搬进 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)，做成一个可安装的 DSH 插件：一个可选的 **学习模式** 预设，配套三个画图/查证子代理、两个技能、以及会话顶部的 **学习** 标签页。

> A DeepSeek Harness plugin that ports the `pi` teaching setup from
> [amosblomqvist/learn](https://github.com/amosblomqvist/learn) into a selectable
> **Learning mode** agent preset, with quiz grading, diagram subagents, and a
> live "Learn" tab beside Chat and Trajectory.
>
> 教学法、技能正文、子代理人设均为上游原文；本仓库只做平台适配与界面。

---

## 来源与授权（先读这段）

- **上游仓库**：<https://github.com/amosblomqvist/learn>
- **作者**：Amos Blomqvist（YouTube [@EeroAlvar](https://www.youtube.com/@EeroAlvar)，视频 [How I Use AI to Learn Things](https://www.youtube.com/watch?v=kzcI5F4tGiU)）
- **pi 本体**：<https://github.com/earendil-works/pi>
- **同源姊妹仓库**：**<https://github.com/z50n6/pi-learn-windows>** —— 同一套上游配置的 **Windows 适配版 `.pi` 工作区**（pi 平台）。本插件是它在 **DeepSeek Harness** 上的对应物：那边的 `skills/`、`agents/` 是同一份原文，这边改成 DSH 的预设、工具与标签页。

上游 README 自述为作者自用、`shared as-is`，**仓库内没有 LICENSE 文件**，按默认规则即保留所有权利。因此：

- `skills/teach/SKILL.md`、`skills/visualize/SKILL.md` 与三个子代理提示词是**逐字搬运**（sha256 与上游一致），它们的设计与文字归原作者。
- 本仓库**不主张对原始教学设计的任何版权**，也不代原作者授权。想再分发或商用，请先联系原作者取得许可。
- 本仓库其余部分（DSH 适配代码、设计稿、测试）为 MIT，逐字清单见 [`NOTICE`](NOTICE)。

---

## 这是什么

`learn` 的核心不是提示词模板，而是三件事：**先摸清你的理解边缘**、**把知识组织成依赖图**、**让每个节点都由你自己推出来**。这套东西在 pi 里由 skill + 三个 extension + 三个子 agent 组成。本插件把同样的流程搬到 DSH：

| learn 原件 | 插件里的对应 | 保真方式 |
|---|---|---|
| `skills/teach/SKILL.md` | `teach` 技能（原路径搬迁） | 与上游逐字节一致 |
| `skills/visualize/SKILL.md` | `visualize` 技能 | 与上游逐字节一致 |
| `agents/mermaid-maker.md` | `subagent({agent: "mermaid-maker"})` 的人设 | 文件逐字放在 `agents/`，运行时去掉 pi 的 frontmatter 作为任务开头 |
| `agents/svg-maker.md` | `subagent({agent: "svg-maker"})` 的人设 | 同上 |
| `agents/researcher.md` | `subagent({agent: "researcher"})` 的人设 | 同上 |
| `extensions/quiz.ts` | `quiz` 工具 | 洗牌、"I don't know"、判分与回给模型的结果文案照抄 |
| `extensions/ask-user-question.ts` | DSH 自带的 `ask_user_question` | 不重造，直接挂平台的 `tool-ask-user` |
| `extensions/md-log.ts` | `/learn-log` · `/learn-unlog` | 同一种 Obsidian callout 块格式 |
| `extensions/visual-tools/` | `write/edit/render` × mermaid·svg | 同交互：写源 → 渲染 → 看一眼 → 发布到 `viz/` |
| 技能里的 `subagent(agent=…, task=…)` | 同名 `subagent` 工具 | 名字、参数、返回值形状照旧 |

只有一处新增文本：学习模式预设的三行 glue（进入学习模式、什么时候加载 `teach` / `visualize`）。DSH 不自动加载技能，这是操作指令，不承担教学法。

**逐字是可验证的**：`npm run check:verbatim` 按 [`verbatim.json`](verbatim.json) 里的 sha256 核对 `skills/**` 与 `agents/**`，改一个字就红。

---

## 安装

插件是一个标准 DSH bundle（`package.json` 里的 `dsh.bundle.patch` 指向 `cordis.patch.yml`），安装即把**一个**预设（学习模式）推进 profile 的 composition。

**方式一：桌面端的插件管理**

在插件管理里安装本地目录。想要改源码即时生效就用 `link:`：

```
link:D:/tools/dsh-plugins/dsh-learn
```

`file:` 是拷贝，改源码要重装才会生效。

**方式二：手工写进 profile**

profile 的 `package.json`（Windows 在 `%USERPROFILE%\.dsh\profiles\<profile>\`）：

```json
{
  "dependencies": { "dsh-learn": "link:D:/tools/dsh-plugins/dsh-learn" },
  "dsh": { "profile": { "bundles": ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "dsh-learn"] } }
}
```

改完重载 composition（插件管理里关掉再打开即可）。

环境依赖见文末「渲染依赖」。

---

## 一个预设

| 预设 | id | 用途 |
|---|---|---|
| 学习模式 | `learn` | 选它开始教学：`teach` / `visualize` 技能 + `quiz` / `subagent` 工具 + 会话顶部「学习」标签页 |

**只有这一个**。三个子代理（researcher / mermaid-maker / svg-maker）不再各占一个预设：DSH 的预设名单没有隐藏位，每个注册的预设都会出现在选择器里，所以子代理改为**继承学习模式预设**，`subagent` 工具把 `agents/<name>.md` 的正文原样放到任务前面再派单。能力不减——人设、工具（画图的 `write_*` / `edit_*` / `render_*`）、`RESULT:` 交回格式都和上游一样，只是选择器里干净了。

## 怎么用

选「学习模式」，然后正常提问。教师会照 `teach` 技能走：

1. **探底** —— 用 `quiz` 一题一题问（选项打乱、永远带 "I don't know"），答对加难，答错横着换角度，直到同时找到「答得上的」和「答不上的」。
2. **计划** —— 先把无条件为真的地基挑出来，给出散文式思路 + 一张 mermaid 依赖图，**等你点头**才开讲。
3. **逐节点教** —— 每个节点：给动机 → 给事实 → 挂回图里 → 一道题验证。基础节点也要过一遍题。

数学一律 LaTeX（`$f(x)$`、`$$…$$`），因为最终是给 Obsidian 读的。

### 只在「学习模式」里存在

这个插件的每一部分都绑在预设上，**别的预设、没选学习模式的会话里一概不出现**：

| 东西 | 为什么不会漏出去 |
|---|---|
| `quiz` / `subagent` 工具、`/learn-log` 命令、两个技能 | 由 `cordis.patch.yml` 里 `dsh-learn/teach` 那一行注册；那一行只挂在学习模式预设里，预设不活跃时它根本不执行 |
| 画图工具 `write_mermaid` / `render_svg` … | 同上，`dsh-learn/visual-tools` 行 |
| 会话顶部的「学习」标签页 | 标签条是应用级的，所以插件**默认不挂**；会话标题栏里一个不渲染的探针每秒查一次宿主，只有这个会话确实跑学习模式（或已有学习数据）时才把 tab 挂上去，换会话就撤下 |
| 两条 HTTP 路由 | 全局注册（浏览器要 URL 才拿得到数据），但每次请求都核对会话的预设，非学习模式一律 `404 {"error":"this session does not run 学习模式"}` |

验证脚本：`tests/routes.mjs` 覆盖上面最后一行——非学习模式会话、未开始的会话、以及「状态被别处写脏」的会话，全部拒绝。

---

## 「学习」标签页

**只在「学习模式」的会话里出现**：tab 条本身是应用级的（`conversation.view` 没有 per-session 显隐），所以插件在会话标题栏放了一个不渲染任何东西的探针，读 `/dsh-learn/state` 拿到这个会话的预设，只有 `preset === "learn"`（或已经有学习数据）时才把 tab 挂上；换个普通会话聊天，它就不在。

会话顶部（对话 / 轨迹旁边）多一个 **学习** tab，把这一课摊开，不用往回滚聊天：

- **依赖路径** —— 教师在计划阶段给出的那张 mermaid 依赖图。插件从对话里读出来，按依赖排成一条竖向路径：走过的节点是实心节点（**已通过** / **在讲** / **要再讲**），没讲的压成虚线一行，边上的标签就是教师写的「为什么下一步是这个」。顶部是目标、阶段（探边界 → 定计划 → 教学 → 已收口）与进度。
- **图** —— 这一课的每张图（232×130 缩略图 + 摘要 + `SVG` / `Mermaid` 角标）。
- **问答记录** —— 每道 quiz 的结果（✓ / ✗ / ?）与当时的作答。

**答题用弹窗，不用往回翻。** 教师出题时，问题除了进对话流，还会出现在一个覆盖在输入框上方的弹窗里（`conversation.composer.dock`）：选项按钮、可选的「写一句自己的说法」、提交。弹窗和工具卡回答的是**同一次调用**——哪边先答，另一边就关闭，不会出现两份答案。没选项的开放式提问（`learn_ask`）用同一个弹窗。

**数据是推导出来的，不是让模型另写一份。** 这样标签页永远不会和对话打架：

| 来源 | 推导 |
|---|---|
| assistant 消息里的 ```mermaid``` 块 | 取最大的一张解析成依赖图；签名变化才重建（同一张图重说一遍不会清掉进度） |
| assistant 消息里的 `![[viz-….png]]` / `![](...)` | 收进「图」 |
| `quiz` 工具的作答结果 | 按图的拓扑序推进：答对 → 该节点「已通过」并前移；答错/不知道 → 「要再讲」，不前进；还没有图时（探底阶段）不推进 |
| 会话第一条 user 消息 | 作为目标显示（不臆造） |

宿主侧四条路由：`GET /dsh-learn/state?session=<id>`、`GET /dsh-learn/figure/<session>/<id>`、`GET /dsh-learn/pending?session=<id>`（还有哪道题等着答）、`POST /dsh-learn/answer`（`{session, callId, selected, custom?}`）；客户端两秒轮询一次。状态只存在内存里（进程重启即清），不落盘、不共享。

---

## 工具

| 工具 | 谁用 | 干什么 |
|---|---|---|
| `quiz` | 教师 | 评分选择题。作答前不外泄答案；结果回「对 / 错 / 不知道」+ 备注 + 解释；题目同时在弹窗里出现 |
| `learn_ask` | 教师 | 没有对错的提问（目标、分叉、想深挖哪块）。选项可选，留空就是要自由回答 |
| `subagent` | 教师 | `agent` ∈ {`researcher`, `mermaid-maker`, `svg-maker`} + `task` 简报。回子代理的最终输出 |
| `ask_user_question` | 教师 | 平台自带。没有对错的问题（方向、偏好、要不要开讲）走它 |
| `write_mermaid` `edit_mermaid` `render_mermaid` | mermaid-maker | 写源 → 渲 PNG **看一眼** → 改 → `save_as` 发布到 `<cwd>/viz/` |
| `write_svg` `edit_svg` `render_svg` | svg-maker | 同上，手绘几何 |

`render_*` 不传 `save_as` 只回预览图（子代理用来自查）；传了才落到 `viz/viz-<slug>-<时间戳>.png`。

### 渲染层（pi 的 `renderCall` / `renderResult`）

pi 是 TUI，它的渲染层就是两个函数：调用行怎么画、结果怎么画。搬到网页端要拆成两半：

| pi | 这里 | 说明 |
|---|---|---|
| `renderResult`（quiz） | `answerCard()` → 工具结果正文 | 逐项 `✓` / `✗`，未选留两空格；`I don't know` 只标正确项、不出 `✗`；空行后 `Correct!` / `Incorrect` / `I don't know`，再 `Note:` 与解释。**逐字一致** |
| `renderResult`（ask） | `askCard()` → 工具结果正文 | `✓ 2. move on` / `✓ Other: …` / `✓ (empty response)` |
| `renderCall` | 客户端 `tool.call.toolview` 行 | `quiz <问题> [multi-select] (N options)`；`ask_user_question <问题>` + `Options: a, b, Other` |
| 中止 / 无 UI | 工具结果的 `cancelled` / `unavailable` | `User cancelled the quiz`、`quiz requires interactive mode UI` —— pi 把这两种当状态，不是工具失败，这里同样不抛错 |

网页端**不消费** `presentCall` / `presentResult`（`@deepseek-ai/dsh-tools` 的 README 明说只给 host-local 消费者），所以调用行必须在客户端注册：`client.js` 为 `quiz` 与 `learn_ask` 各注册一行，按 wire tool name 命中。这两行是自绘的（没有 DSH 内建行的展开/耗时/图标），因为内建 `ToolRow` 不对插件导出。

另外，教师的常规工具（bash / pwsh / fs / web / skill / todo / compaction）都按预设挂齐了——**DSH 的预设 `plugins` 是完整清单、不继承**，缺一个就会在会话里少一个工具。

## 命令

- `/learn-log <已存在的 .md>` —— 把这一课镜像进那个文件（Obsidian 直接读）。只记你问的、它讲的、以及 `quiz` / `ask_user_question` 的问答；bash、读写文件这些工具不进镜像，题目块永远不含答案。
- `/learn-unlog` —— 停止镜像。

---

## 结构

```
dsh-learn/
├── cordis.patch.yml      # 一条 insert：宿主行 + 一个预设
├── agents/               # 上游三个人设文件，逐字节相同（verbatim.json 核）
├── verbatim.json         # 上述文件的 sha256
├── client.js             # 学习标签页（浏览器端，单文件，无第三方依赖）
├── lib/
│   ├── index.js          # 宿主行：两条 HTTP 路由
│   ├── teach.js          # quiz / learn_ask / subagent / 技能注册 / 镜像 / tab 状态推导
│   ├── pending.js        # 还在等答案的题目（弹窗与工具卡共用一次调用）
│   ├── graph.js          # mermaid 依赖图解析（纯函数）
│   ├── state.js          # 每会话状态（内存）
│   ├── mdlog.js          # Obsidian callout 格式化
│   ├── render.js         # mmdc / magick 调用与 publish
│   └── visual-tools.js   # 六个画图工具
├── skills/{teach,visualize}/SKILL.md   # 上游原文
├── tests/                # 五组纯 assert，无第三方框架
└── design/learn-view.html             # 标签页设计稿（可单独打开看）
```

设计稿与实现是分开的两份：`design/` 里是静态 HTML（含 DSH 外壳，可 `preview_page` 打开），`client.js` 是它 1:1 落地到真实插件的版本。

---

## 渲染依赖

| 类型 | 依赖 |
|---|---|
| mermaid | `mmdc`（`npm i -g @mermaid-js/mermaid-cli`）+ Chrome。Chrome 不在默认位置时设 `LEARN_CHROME=<chrome.exe 绝对路径>` |
| svg | ImageMagick `magick`（退路：`rsvg-convert`） |

找不到可执行文件时工具会直接报错并带上 stderr 末尾，不会静默出一张空图。Windows 上 `mmdc` 是 `.cmd`，调用走 shell，不需要额外配置。

---

## 测试

```bash
npm test
```

纯 `node:assert`，无测试框架，十一组：

| 组 | 覆盖 |
|---|---|
| `tests/run.mjs` | quiz 选项校验、洗牌、四种判分、结果文案、Obsidian callout 形状、技能原文特征 |
| `tests/graph.mjs` | mermaid 解析（标签/箭头/HTML 换行/子图跳过）、拓扑序、图注、图片引用 |
| `tests/harness.mjs` | 工具接线（`subagent` 继承本预设、人设正文在任务前、frontmatter 已剥）、tab 状态推导（图/图注/答对推进/重说一遍不重置/目标取自用户消息） |
| `tests/mirror.mjs` | 镜像块与串行写盘 |
| `tests/state.mjs` | 会话状态（悬空边剪除、单 `now`、答题不改正在讲的节点、预设登记） |
| `tests/pending.mjs` | 待答题目：按会话列出、答一次即消解、第二份答案被拒且不落到服务 |
| `tests/routes.mjs` | 四条路由的闸门（非学习会话 404、缺参 400、错方法 405）与图的字节流 |
| `tests/tab.mjs` | 从对话到浏览器：用户消息 → 目标，mermaid → 节点/边，图引用 → 画廊，quiz → 问答记录，并核对路由吐出的形状 |
| `tests/inject.mjs` | 每个 `apply` 模块读的 `ctx.<prop>` 都在它的 `inject` 里声明（Cordis 的服务属性不加 inject 会抛） |
| `tests/visual.mjs` | 两个画图 kind 各自保留草稿、编辑的三种报错、`magick` / `mmdc` 真渲染并回 image 块 |
| `tests/verbatim.mjs` | 五个原文文件按 `verbatim.json` 的 sha256 核对（`npm run check:verbatim`） |

---

## 已知限制

- **回填取决于宿主**：`/learn-log` 会试着把已有对话一次写进去，读的是 `sessions` 服务上的 entry 列表；读不到就只从链接那一刻开始记（不报错）。
- **链接不跨进程**：链接状态存在内存里（按会话 id）。pi 会把它写进 session entry，DSH 没有等价的插件可写通道，重启后要重新 `/learn-log`。
- **标签页状态在内存**：DSH 没有给插件「每会话持久化」的公开接口，进程重启后标签页是空的（对话史还在，重说一次图就回来了）。
- **子代理工具名与平台同名**：`subagent` 沿用上游技能里的名字。学习模式预设没有挂平台的 delegation 组，所以不冲突；若将来同时挂，会撞名。
- **子代理不再有独立预设**：它们继承学习模式，人设由 `subagent` 送进去。代价是子代理的工具集由本预设决定（画图工具必须挂在预设里），收益是选择器只剩一项。
- **只服务可渲染的内容**：依赖图从 mermaid 源码重画（不是截图），所以图里的样式指令（`classDef` / `style`）会被忽略。

---

## License

MIT（本仓库代码与文档）。上游 `learn` 的技能与子代理文本随上游，未授权再分发，见文首「来源与授权」。
