# 更新日志 / Changelog

本文档记录 **AgentDeck** 的所有重要版本变更（中文优先，附完整英文对照），遵循 [Semantic Versioning](https://semver.org/) 语义化版本规范。

---

## [v2.4.0] - 2026-12-02

### 中文更新说明

#### ✨ 核心体验亮点升级
- **全新「执行脉络（Timeline）」亮点视图（取代旧版对话与冗余人工批注）**：
  - 移除无用且占空间的底部「人工批注」输入框，将对话页彻底重塑为 **左对齐垂直时间轴**；
  - 智能区分每条消息的角色与执行阶段，彻底告别满屏千篇一律的「执行器 汇报 · 第 1 轮」：自动识别 **Antigravity 派单（默认 2 行折叠预览）**、**接单勘察 / 方案梳理 / 代码实现 / 自检核对**、**第 N 轮交卷总结（高亮展开）**、**主控返工** 与 **主控验收结单**；
  - 每步自动标注紧凑时刻与 **相对耗时增量（如 `+2m`、`+16m`）**，顶部支持按轮次/仅看交卷总结快速筛选，每张卡片支持悬停一键复制单条结论。
- **高对比度品牌图标升级（18px 小尺寸锐利清晰）**：
  - 重绘 `assets/logo.svg` 与侧栏矢量徽标为高对比度 **航空钴蓝 + 纯白双层甲板** 造型，彻底解决在 Antigravity 插件栏缩小至 18px 时深色重叠模糊的问题，亮/暗主题均一眼辨识。
- **Magpie 级克制清爽交互（去满屏 `?` 问号 + 杜绝重复废话提示）**：
  - 移除全站侵占视觉空间的 `?` 问号圆圈；普通文字按钮不再弹出与按钮文字一模一样的无意义提示；
  - 将真正有增量价值的**大白话实操解释**直接挂载到控件与设置行上，界面极致干净，鼠标移入才优雅浮现。

#### 🔧 数据一致性与导航修复
- **彻底修复历史消耗账本与工单双端用量不一致与排序倒置**：
  - 修复旧库迁移后 `usage_ledger.id IS NULL` 导致「最近轮次」把 12 月最新记录排在 11 月旧记录下面的倒置 Bug（改为严格按 `created_at DESC, rowid DESC` 排序）；
  - 修复跨 5h/7d 额度窗口重置时增量丢失成 `—`、而汇总账本用 `COALESCE(..., 0)` 虚构为 `0%` 的统计矛盾；工单检查器自动合并 rollout 遥测与账本记录，三处口径 100% 统一；
  - **历史消耗账本支持点击直跳工单**：点击「最近轮次」中的任意工单名称即可直接跳转至工单台并定位该工单。

---

### English Release Notes

#### ✨ Highlights
- **New Execution Timeline View (Replacing Legacy Chat & Unused Human Note Form)**:
  - Removed the unused bottom human-note form and redesigned the tab into a clean **left-aligned vertical timeline**;
  - Intelligently labels every milestone instead of repeating generic "Worker Report · Round 1": **Antigravity Dispatch** (compact 2-line collapsible preview), **Discovery / Planning / Implementation / Verification**, highlighted **Round Summary**, **Lead Feedback**, and **Final Acceptance**;
  - Displays compact timestamps, **relative elapsed offsets (`+2m`, `+16m`)**, quick round/summary filter pills, and 1-click per-card copy.
- **High-Contrast 18px-Sharp Brand Icon**:
  - Redesigned `assets/logo.svg` and inline brand mark with bold pure-white layered deck geometry on luminous cobalt — crisp and unmistakable at 18px in both light and dark Antigravity plugin sidebars.
- **Clutter-Free Hover Explanations (Zero `?` Icons, Zero Redundant Tooltips)**:
  - Removed all intrusive `?` badges and eliminated tooltips that merely repeated visible button/label text; plain-language guidance now appears cleanly on hover directly from each control.

#### 🔧 Fixes
- **Usage Ledger Consistency, Ordering & Click-to-Open Navigation**:
  - Fixed inverted sorting in Recent Runs on migrated SQLite databases (`id IS NULL`) by ordering strictly by `created_at DESC, rowid DESC`;
  - Fixed `5h / 7d` quota discrepancies across window resets and removed artificial `COALESCE(..., 0)` zeros in model summaries so Inspector, Recent Runs, and Model Summaries always agree 100%;
  - Made every task title in **Recent Runs** clickable to jump straight to that work order in **Tasks**.

---

## [v2.3.0] - 2026-12-02

### 中文更新说明

#### ✨ 新增功能
- **插件内一键安全自更新（参考 Magpie 体验 + 多镜像智能容灾 + 严格 SHA-256 校验）**：
  - 发现新版本后，点击更新弹框主按钮 **「立即升级到 vX.Y.Z」** 即可直接在插件内自动完成下载、校验、解压与无损替换，无需手动克隆或敲命令；
  - **智能多镜像加速切换**：支持 `智能切换（推荐）` / `仅直连 GitHub` / `优先加速镜像` 三档通道及自定义镜像前缀；直连 GitHub 超时或失败时自动切换到内置高速免费镜像池（`gh-proxy.com` / `edgeone.gh-proxy.org` / `hk.gh-proxy.org` / `gh-proxy.org` / `cdn.gh-proxy.org`），Atom 更新检查也同样支持自动镜像容灾；
  - **端到端防篡改与原子回滚**：每个 Release 附带纯 Node 打包的预构建增量包 `agent-deck-vX.Y.Z.tar.gz` 与 `SHA256SUMS.txt`；无论从直连还是镜像下载，均用 `SHA-256` 严格校验，哈希不匹配立即拒收并切换下一源；安装前自动备份旧文件、失败自动回滚，100% 保留 `plugin_data` 个人配置、SQLite 工单历史、`node_modules` 及用户手动规则选择，并对 `.git` 源码仓库开启防误覆盖保护。
- **新增零外部依赖发版打包引擎**：新增 `src/core/tar_bundle.mjs`（纯 Node POSIX USTAR 打包/安全解压，严格防御路径穿越与符号链接）与 `npm run pack:release`。

#### 🔧 修复
- **修复更新弹框内「复制一键升级指令」剪贴板为空的 Bug**：解决原生模态 `<dialog>` 打开后 `document.body` 处于 `inert` 状态导致降级 `<textarea>` 无法选中的问题（挂载到当前活动 `dialog[open]` top-layer 内），并在极端受限宿主下提供可一键全选的只读命令框兜底。

---

### English Release Notes

#### ✨ Added
- **1-Click In-Plugin Self-Upgrade (Multi-Mirror Failover + Strict SHA-256 Verification)**:
  - Upgrade directly inside the AgentDeck update modal with **Upgrade to vX.Y.Z** — zero manual git cloning or shell commands required;
  - **Smart Multi-Mirror Acceleration**: Supports `Auto (Direct → Mirrors)`, `Direct GitHub Only`, `Mirrors First`, and custom mirror prefixes; automatically fails over to fast public GitHub release mirrors when direct access stalls or fails (for both release checks and bundle downloads);
  - **Tamper-Proof & Atomic Rollback**: Every release ships a prebuilt `agent-deck-vX.Y.Z.tar.gz` + `SHA256SUMS.txt`. Downloads from any source are strictly verified with `SHA-256` (mismatched/tampered payloads are rejected immediately and retried via the next mirror), backed up before swapping with automatic rollback on I/O failure, while 100% preserving `plugin_data`, SQLite history, `node_modules`, and user manual-rule preferences (plus `.git` dev-repo protection).
- **Zero-Dependency Tarball Packager**: Added pure-Node `src/core/tar_bundle.mjs` (path-traversal & symlink safe) and `npm run pack:release`.

#### 🔧 Fixed
- **Fixed empty clipboard when clicking "Copy Upgrade Prompt" inside the Update Modal**: Appends the fallback `<textarea>` inside the active top-layer `dialog[open]` instead of inert `document.body`, plus an inline auto-selected fallback box if the host blocks clipboard writes completely.

---

## [v2.2.0] - 2026-12-02

### 中文更新说明

#### 🔧 关键故障修复
- **彻底根治「检查更新」`GitHub HTTP 403` 限流故障**：
  - 将检查更新默认主通道切换为免 REST API 限流的 **`releases.atom`**（不再受共享代理 IP 每小时 60 次 `api.github.com` 限流影响），内置轻量零依赖 Atom XML 解析器与 HTML→Markdown 更新日志转换；
  - 主通道失败时自动回退 GitHub JSON API（自动兼容环境中的 `GITHUB_TOKEN` / `GH_TOKEN` 且零落盘泄露），限流或离线时返回清晰的中文提示而非冰冷状态码。

#### ✨ 界面美学、交互与文档全面焕新
- **全新「精工指挥台（Precision Command Deck）」设计系统**：
  - 彻底告别旧版紫色按钮，升级为亮色 **温润画布 + 深墨黑主控 + 航空钴蓝焦点**、深色 **深空黑曜石 + 冷静电光蓝** 的克制高级视觉；
  - 统一原创 **「分层指挥甲板」品牌徽标**（README Logo 与插件侧栏/顶栏矢量图标保持一致）；
  - 加入顺滑克制的微动效：全站复选框升级为 **带弹簧阻尼过渡的滑动胶囊开关**、运行态呼吸灯、毛玻璃模糊更新弹框、完整遵守 `prefers-reduced-motion`。
- **全量设置项悬停解释气泡与「执行安全红线与偏好」重构**：
  - 所有关键开关、协议（`Responses` vs `Chat Completions`）、路径、三档调度模式与安全预设均配备 **大白话副标题 + 防溢出自定义 `?` 悬停气泡提示**；
  - 重构设置页「执行安全红线与偏好」：紧凑清爽的安全预设卡片（细则收入悬停提示）、空白默认折叠的自定义红线行、左右对齐的现代化偏好行。
- **策略与用量页升级双环 SVG 实时剩余额度仪表**：
  - Codex 5 小时 / 7 天配额升级为带平滑描边动画的 **双环 SVG 剩余额度仪表**，保留一键「剩余 / 已用」切换与精确重置时刻。
- **手绘双主题 SVG 架构图与通俗极简双语 README**：
  - 用 4 张自适应亮/暗的精致手绘矢量 SVG 架构图取代在 GitHub 上容易截断中文的 Mermaid 图；
  - 重写中英双语 README（10 秒首屏看懂、坦诚说明适用边界、30 秒一键安全安装）并固化仓库级 `AGENTS.md` 工程与发版门禁规范。

---

### English Release Notes

#### 🔧 Key Fix
- **Eliminated `GitHub HTTP 403` Rate-Limit Errors in Update Checker**:
  - Switched primary update discovery to GitHub's rate-limit-free **`releases.atom`** feed (immune to shared-proxy 60 req/hr REST API limits) with a zero-dependency XML parser and HTML-to-Markdown release notes converter;
  - Automatic fallback to the GitHub Releases JSON API (honoring optional `GITHUB_TOKEN` / `GH_TOKEN` env vars without persistence) and clear localized error messages.

#### ✨ Visual Redesign, Tooltips & Documentation Overhaul
- **Precision Command Deck Design System**:
  - Replaced legacy purple styling with a restrained obsidian-ink & aviation-cobalt light theme and deep-graphite & electric-blue dark theme;
  - Unified custom **Layered Command Deck** brand emblem across `assets/logo.svg` and inline UI icons;
  - Upgraded checkboxes to spring-animated **Toggle Switches**, added frosted-glass modal transitions, running status pulses, and full `prefers-reduced-motion` support.
- **Plain-Language Hover Tooltips & Redesigned Guardrails & Preferences**:
  - Added viewport-clamped `?` hover tooltips and plain-language descriptions for every toggle, API protocol, path override, routing mode, and safety preset;
  - Streamlined **Execution Guardrails & Preferences** with compact preset cards, auto-collapsed empty custom rules, and cleanly aligned preference rows.
- **Dual SVG Ring Quota Gauges**:
  - Upgraded 5h & 7d Codex quotas on **Routing & Quotas** to smooth animated SVG ring gauges with 1-click **Remaining / Used** toggle and exact reset clocks.
- **Handcrafted Dark/Light SVG Architecture Diagrams & Human-Friendly READMEs**:
  - Replaced clipped Mermaid charts with 4 crisp dark/light vector SVG architecture diagrams (ZH/EN), rewrote both READMEs for instant clarity, and added repo-level `AGENTS.md` release governance.

---

## [v2.1.0] - 2026-12-02

### 中文更新说明

#### ✨ 新增功能
- **动态版本号与内置更新检查体系**（参考 Magpie 轻量化体验）：
  - 侧栏与服务端统一从 `package.json` 动态注入真实版本号，彻底告别硬编码版本号；
  - 内置 **GitHub Releases 自动检查更新**（每 6 小时后台静默检测，零阻塞打开面板），发现新版本时在左下角版本徽章亮起提示点并自动弹出更新提示框（支持忽略当前版本、不再重复打扰）；
  - 更新弹框完整展示 **版本号对比（`v2.0.0 → v2.1.0`）**、发布日期、**Markdown 渲染更新日志**、**一键复制安全升级指令** 与 GitHub Release 跳转；
  - 「执行器与设置」新增 **版本与更新** 卡片，支持随时点击 **检查更新**、**查看更新日志** 及开关自动检测。
- **Codex 官方实时剩余额度与 Magpie 风格展示**：
  - 接入与 Codex CLI / Magpie 同源的官方只读实时配额查询（60 秒自动更新），切到「策略与用量」页签或点击刷新按钮立即强制实时查询；
  - 默认展示 **剩余额度**（支持右上角胶囊一键切换「剩余 / 已用」并持久化），同步显示精确重置时刻，窗口过期自动归零提示；
  - 修复超 512 MB 超大 rollout 日志导致读取崩溃与代理透传 `rate_limits` 漏读问题。
- **更智能的混合任务拆段分流与满额自动兜底**：
  - 升级插件内置 `rules/AGENTS.md`：按任务含金量智能触发（≥ 2 文件 / 单文件 > 30 行核心逻辑或 SQL / 独立只读盲审），明确**混合任务拆段协同**（DB/IDE 留主控端，编码/重写/盲审拆单派发），派单后自动弹出 AgentDeck 看板并在回复末尾附 1 行协同状态；
  - `Burst` 性能模式新增 **100% 满额自动免费兜底**，主通道耗尽时自动切至免费高速池避免直撞 429 限流。
- **规范化发版工程**：新增 `scripts/release.mjs` 统一版本号联动脚本、双语 `CHANGELOG.md` 与 README Star History 增长曲线。

#### 🔧 优化与修复
- 修复 `codex-cli 0.172+` 移除 `apply_patch_tool_type="function"` 导致 Magpie / 自定义网关任务提前退出的兼容问题（升级为 `"freeform"` 并优先复用 `magpie-models.json`）；
- 修复从旧版迁移 SQLite 时 `file_changes.pre_content_b64` 缺列导致的重连循环，并隔离前端首屏业务报错与断连重试；
- 清除全部套餐绑定与私有编码规范，支持任意订阅/纯 API/纯自定义网关与 Magpie 免费池独立运行。

---

### English Release Notes

#### ✨ Added
- **Dynamic Versioning & Built-in Update Checker (Magpie-inspired)**:
  - Single-source versioning injected automatically from `package.json` into both MCP server and bundled UI (no more hardcoded version strings);
  - Non-blocking background **GitHub Releases update detection** (6h TTL) with an update indicator dot on the clickable version pill and an automatic **Update Modal** (`current → latest`, release date, rendered Markdown changelog, **1-click Copy Safe Upgrade Prompt**, GitHub Release link, and Skip Version);
  - Added a **Version & Updates** card under **Agents & Setup** with manual **Check for Updates**, **View Release Notes**, and **Auto-check** toggle.
- **Real-Time Codex Remaining Quota & Magpie-Style Toggle**:
  - Live read-only quota queries matching Codex CLI / Magpie (60s auto-refresh, forced live refresh on opening **Routing & Quotas** or clicking Refresh);
  - Defaults to **Remaining** quota with a 1-click persisted **Remaining / Used** pill toggle, exact reset clock, expired-window auto-reset, and fast tail-slice fallback supporting >1 GB rollout logs & proxy-forwarded `rate_limits`.
- **Smarter Hybrid-Split Routing & 100% Exhaustion Failover**:
  - Upgraded bundled `rules/AGENTS.md` with hybrid-split dispatch (≥ 2 files / > 30-line logic or SQL / automatic second-brain read-only reviews), live pane auto-open, and 1-line transparent status footer;
  - `Burst` mode now automatically fails over to the free pool when primary quota reaches 100%, preventing 429 failures.
- **Release Engineering**: Added `scripts/release.mjs`, bilingual `CHANGELOG.md`, and GitHub Star History chart in READMEs.

#### 🔧 Fixed
- Fixed `codex-cli 0.172+` gateway model catalog compatibility (`apply_patch_tool_type: "freeform"` + auto-reusing `magpie-models.json`), resolving exit-code-1 failures on Magpie and custom OpenAI-compatible gateways;
- Fixed legacy SQLite `file_changes.pre_content_b64` migration & separated initial snapshot business errors from reconnect loops;
- Removed all plan-specific (`Plus`/`Pro`) and opinionated coding-rule coupling so any provider/subscription mix works out of the box.

---

## [v2.0.0] - 2026-11-27

### 中文更新说明
- **AgentDeck v2.0 首个开源正式版发布**：面向 Google Antigravity 的开源多 Agent 编排与可视化验收工作台；
- 三视图解耦极简 UI（工单台 / 策略与用量 / 执行器与设置）、可拖拽调宽零横滚侧栏、PR 风格红绿 Diff 与单文件快照回滚、0 Token `app-only` 刷新；
- 插件化 `BaseAdapter` + `CodexAdapter` + 本地 `Chat Completions ↔ Responses` 协议桥、Magpie 全渠道扫描勾选、任意 OpenAI 兼容网关与 Parallax 动态帕累托选模；
- 简体中文 / English 双语界面切换与「智能体一键安全安装指令」。

### English Release Notes
- **Initial Open-Source Release of AgentDeck v2.0**: Multi-agent orchestration & visual review workbench for Google Antigravity;
- Decoupled 3-view UI (Tasks / Routing & Quotas / Agents & Setup), resizable zero-overflow sidebar, PR-style Diff with single-file snapshot rollback, and zero-token `app-only` dashboard refresh;
- Extensible `BaseAdapter` + `CodexAdapter` + local `Chat Completions ↔ Responses` bridge, Magpie multi-channel discovery, custom OpenAI-compatible gateways, Parallax dynamic routing, bilingual UI, and One-Prompt Safe Install.
