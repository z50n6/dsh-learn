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
| `agents/mermaid-maker.md` | 预设 `learn-mermaid` 的 persona | 正文逐字写入 `cordis.patch.yml` |
| `agents/svg-maker.md` | 预设 `learn-svg` 的 persona | 正文逐字 |
| `agents/researcher.md` | 预设 `learn-research` 的 persona | 正文逐字 |
| `extensions/quiz.ts` | `quiz` 工具 | 洗牌、"I don't know"、判分与回给模型的结果文案照抄 |
| `extensions/ask-user-question.ts` | DSH 自带的 `ask_user_question` | 不重造，直接挂平台的 `tool-ask-user` |
| `extensions/md-log.ts` | `/learn-log` · `/learn-unlog` | 同一种 Obsidian callout 块格式 |
| `extensions/visual-tools/` | `write/edit/render` × mermaid·svg | 同交互：写源 → 渲染 → 看一眼 → 发布到 `viz/` |
| 技能里的 `subagent(agent=…, task=…)` | 同名 `subagent` 工具 | 名字、参数、返回值形状照旧 |

只有一处新增文本：学习模式预设的三行 glue（进入学习模式、什么时候加载 `teach` / `visualize`）。DSH 不自动加载技能，这是操作指令，不承担教学法。

---

## 安装

插件是一个标准 DSH bundle（`package.json` 里的 `dsh.bundle.patch` 指向 `cordis.patch.yml`），安装即把四个预设推进 profile 的 composition。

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

## 四个预设

| 预设 | id | 用途 |
|---|---|---|
| **学习模式** | `learn` | 你要用的那个。提问即开始学：探底 → 计划 → 逐节点教 |
| 图（结构） | `learn-mermaid` | 依赖图、流程、时序、状态机、树 |
| 图（几何） | `learn-svg` | 坐标、数轴、向量、函数图像 |
| 查证 | `learn-research` | 对没把握的事实派它去查，回来给 `Summary / Findings / Sources / Gaps` 四段 |

后三个是**子代理预设**，不该直接选来聊天；教师在需要时用 `subagent` 派它们。

---

## 怎么用

选「学习模式」，然后正常提问。教师会照 `teach` 技能走：

1. **探底** —— 用 `quiz` 一题一题问（选项打乱、永远带 "I don't know"），答对加难，答错横着换角度，直到同时找到「答得上的」和「答不上的」。
2. **计划** —— 先把无条件为真的地基挑出来，给出散文式思路 + 一张 mermaid 依赖图，**等你点头**才开讲。
3. **逐节点教** —— 每个节点：给动机 → 给事实 → 挂回图里 → 一道题验证。基础节点也要过一遍题。

数学一律 LaTeX（`$f(x)$`、`$$…$$`），因为最终是给 Obsidian 读的。

---

## 「学习」标签页

会话顶部（对话 / 轨迹旁边）多一个 **学习** tab，把这一课摊开，不用往回滚聊天：

- **依赖图** —— 教师在计划阶段给出的那张 mermaid 依赖图。插件从对话里读出来，按依赖分列重画。卡片四态：**已通过**（quiz 答对过）、**在讲**、**要再讲**（答错或"不知道"）、未讲。顶部是目标、阶段（探边界 → 定计划 → 教学 → 已收口）与进度。
- **图** —— 这一课的每张图（缩略图 + brief 摘要）。
- **问答记录** —— 每道 quiz 的结果（✓ / ✗ / ?）与当时的作答。

**数据是推导出来的，不是让模型另写一份。** 这样标签页永远不会和对话打架：

| 来源 | 推导 |
|---|---|
| assistant 消息里的 ```mermaid``` 块 | 取最大的一张解析成依赖图；签名变化才重建（同一张图重说一遍不会清掉进度） |
| assistant 消息里的 `![[viz-….png]]` / `![](...)` | 收进「图」 |
| `quiz` 工具的作答结果 | 按图的拓扑序推进：答对 → 该节点「已通过」并前移；答错/不知道 → 「要再讲」，不前进；还没有图时（探底阶段）不推进 |
| 会话第一条 user 消息 | 作为目标显示（不臆造） |

宿主侧两条路由：`GET /dsh-learn/state?session=<id>`、`GET /dsh-learn/figure/<session>/<id>`；客户端两秒轮询一次。状态只存在内存里（进程重启即清），不落盘、不共享。

---

## 工具

| 工具 | 谁用 | 干什么 |
|---|---|---|
| `quiz` | 教师 | 评分选择题。作答前不外泄答案；结果回「对 / 错 / 不知道」+ 备注 + 解释 |
| `subagent` | 教师 | `agent` ∈ {`researcher`, `mermaid-maker`, `svg-maker`} + `task` 简报。回子代理的最终输出 |
| `ask_user_question` | 教师 | 平台自带。没有对错的问题（方向、偏好、要不要开讲）走它 |
| `write_mermaid` `edit_mermaid` `render_mermaid` | mermaid-maker | 写源 → 渲 PNG **看一眼** → 改 → `save_as` 发布到 `<cwd>/viz/` |
| `write_svg` `edit_svg` `render_svg` | svg-maker | 同上，手绘几何 |

`render_*` 不传 `save_as` 只回预览图（子代理用来自查）；传了才落到 `viz/viz-<slug>-<时间戳>.png`。

另外，教师的常规工具（bash / pwsh / fs / web / skill / todo / compaction）都按预设挂齐了——**DSH 的预设 `plugins` 是完整清单、不继承**，缺一个就会在会话里少一个工具。

## 命令

- `/learn-log <已存在的 .md>` —— 把这一课镜像进那个文件（Obsidian 直接读）。只记你问的、它讲的、以及 `quiz` / `ask_user_question` 的问答；bash、读写文件这些工具不进镜像，题目块永远不含答案。
- `/learn-unlog` —— 停止镜像。

---

## 结构

```
dsh-learn/
├── cordis.patch.yml      # 一条 insert：宿主行 + 四个预设（生成自上游 agents 原文）
├── client.js             # 学习标签页（浏览器端，单文件，无第三方依赖）
├── lib/
│   ├── index.js          # 宿主行：两条 HTTP 路由
│   ├── teach.js          # quiz / subagent / 技能注册 / 镜像 / tab 状态推导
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

纯 `node:assert`，无测试框架，五组：

| 组 | 覆盖 |
|---|---|
| `tests/run.mjs` | quiz 选项校验、洗牌、四种判分、结果文案、Obsidian callout 形状、技能原文特征 |
| `tests/graph.mjs` | mermaid 解析（标签/箭头/HTML 换行/子图跳过）、拓扑序、图注、图片引用 |
| `tests/harness.mjs` | 工具接线（`subagent` 派到哪个预设）、tab 状态推导（图/图注/答对推进/重说一遍不重置/目标取自用户消息） |
| `tests/mirror.mjs` | 镜像块与串行写盘 |
| `tests/state.mjs` | 会话状态（悬空边剪除、单 `now`、答题不改正在讲的节点） |

---

## 已知限制

- **不做历史回填**：`/learn-log` 从链接那一刻开始记。pi 的 `sessionManager` entry 链在 DSH 没有等价物。
- **标签页状态在内存**：DSH 没有给插件「每会话持久化」的公开接口，进程重启后标签页是空的（对话史还在，重说一次图就回来了）。
- **子代理工具名与平台同名**：`subagent` 沿用上游技能里的名字。学习模式预设没有挂平台的 delegation 组，所以不冲突；若将来同时挂，会撞名。
- **只服务可渲染的内容**：依赖图从 mermaid 源码重画（不是截图），所以图里的样式指令（`classDef` / `style`）会被忽略。

---

## License

MIT（本仓库代码与文档）。上游 `learn` 的技能与子代理文本随上游，未授权再分发，见文首「来源与授权」。
