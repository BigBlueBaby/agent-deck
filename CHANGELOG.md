# 更新日志 / Changelog

本文档记录 **AgentDeck** 的版本变更（中文优先，附英文对照），遵循 [Semantic Versioning](https://semver.org/) 语义化版本规范。

---

## [v2.5.1] - 2026-12-09

### 中文更新说明

#### 🔧 修复与体验升级
- **修复上游网关失败原因被吞（关联 #2，感谢 @yewwung）**：执行器不再把所有上游报错笼统吞成“Codex 报告执行异常/轮次失败”；新增双层脱敏失败归因分类，按 `HTTP 404`（提示改 `chat_completions`）、`HTTP 400 / xhigh`（提示调低思考强度）、`401/403`、`429`、模型名不识别或连接超时输出大白话排查建议，并保留写入工单结论（严防任何密钥泄露）。
- **插件生效只读自检（关联 #2）**：复用无参 `deck_status()` 与看板「执行器运行时」顶部新增紧凑 **插件与 MCP** 状态行，10 秒核验 MCP 连通、Node 版本、规则自动/手动模式与已启用通道（零副作用、不建工单）；新增 `检查 AgentDeck 插件状态` 快捷自检口令。
- **路由原因透明化 & 工单筛选防误解**：聊天底部「协同状态」强制带出真实 `routingReason` 并明确区分「已派单 / 主控直接处理 / 手动按需 / MCP 不可用」；工单台筛选为空时提示全部工单总数并支持一键「查看全部工单」；双语文档补充 GitHub Discussions 讨论区入口与首次安装提醒。

### English Release Notes

#### 🔧 Fixes & Improvements
- **Actionable Redacted Upstream Failure Diagnostics (addresses #2, thanks @yewwung)**: Stopped swallowing upstream errors into generic turn-failed messages; added double-redacted failure classification for `HTTP 404` (`chat_completions` hint), `HTTP 400 / xhigh` effort rejection, `401/403`, `429`, unknown model IDs, and timeouts — surfacing the latest actionable hint in the timeline and task outcome with zero secret leakage.
- **Read-Only Plugin Health Self-Check (addresses #2)**: Added zero-side-effect `pluginHealth` to parameterless `deck_status()`, snapshots, and a compact **Plugin & MCP** row in **Agents & Setup** (verifying MCP, Node `>= 22.5`, auto/manual rules, and enabled channels without creating tasks).
- **Clearer Status Footer, One-Click Filter Reset & Community Links**: The collaboration footer now always prints the real `routingReason` and distinguishes dispatched vs direct vs manual-only vs MCP errors; empty task filters now display the total task count with a 1-click **Show all tasks** button; added GitHub Discussions links and first-time install notes.

---

## [v2.5.0] - 2026-12-08

### 中文更新说明

#### ✨ 新功能与体验升级
- **任务级强模型指定与槽位级手动锁定（关联 #1，感谢 @yewwung）**：对话明确要求旗舰/指定模型时直接透传不强切 `auto`；性能模式 `L3` 任务优先旗舰档；选模矩阵每行内嵌下拉框，随时锁定任意可用模型或切回 Parallax 自动选模。
- **路由透明化、实时命中预览与可调均衡阈值**：模式卡新增 **当前派单命中预览**（常规 / L3 / 机械），矩阵标注 `当前生效` 槽位；3 个模式与 5 个槽位补齐双语悬停解释；均衡模式支持自定义 5h/7d 剩余降档阈值（默认 25% / 10%，设 `0` 关闭），选模依据直接写出真实触发窗口与剩余比例，并修复无免费池时的报错回落。
- **清晰通道归属与 Codex 官方账号只读诊断（关联 #1）**：检查器、矩阵与状态行直观展示「Codex 官方账号 / Magpie 免费或付费 / 自定义网关」；扫描后直接显示 `CODEX_HOME` 来源、账号登录态、额度读取状态与大白话排查建议（全程只读，零凭据泄露）。
- **升级生效指引优化**：升级完成后明确提示在 Plugins 菜单中先 Disable 再 Enable（或重启 Antigravity）生效。

### English Release Notes

#### ✨ New Features & Improvements
- **Flagship Routing & Per-Slot Model Pinning (addresses #1, thanks @yewwung)**: Explicit flagship/model/provider requests pass straight through without forcing `auto`; Burst `L3` tasks prefer Flagship; inline matrix dropdowns let you pin any slot or return to Automatic (Parallax).
- **Transparent Routing Preview, Hover Tips & Adjustable Balanced Thresholds**: Live **Next-Task Routing Preview** in the Mode card + **Active** badge in the matrix; plain-language hover tips on all 3 modes and 5 slots; configurable Balanced remaining-quota thresholds (default `25%` / `10%`, `0` to disable), exact window/percentage rationales, and safe Economy fallback when no free pool is configured.
- **Clear Channel Attribution & Read-Only Codex Diagnostics (addresses #1)**: Human-readable channel labels everywhere plus read-only `CODEX_HOME` source, sign-in state, quota status, and actionable hints on scan (zero token/key exposure).
- **Clearer Post-Upgrade Reload Prompt**: Points directly to `Plugins → AgentDeck "⋮" → Disable → Enable` (or restarting Antigravity).

---

## [v2.4.3] - 2026-12-08

### 中文更新说明

#### 🔧 修复与体验升级
- **支持任务运行中实时查看文件改动与红绿 Diff（边改边看）**：
  - 修复此前工单执行期间动态已提示“记录文件变更”、但顶部「改动」页签一直显示 `0` 直到整轮结束才出现的问题；
  - 现在写任务首次改动文件就会立即出现在「改动」列表，后续高频改动自动合并节流并按文件哈希复用未变文件的 Diff，既实时又不卡顿；
  - 同轮内同一文件被反复修改时保留稳定行 ID，你已展开查看的 Diff 不会跳合收起，而是自动热刷新为最新代码差异；运行中继续锁定「安全回滚」按钮，等进入待验收再开放单文件回滚。
- **跨平台三端 CI 守门**：
  - 修复 macOS 临时目录软链接在冒烟测试中的路径比对问题，上线 Ubuntu / macOS / Windows 三平台自动化 CI 校验。

### English Release Notes

#### 🔧 Fixes & Improvements
- **Live File Changes & Hot-Refreshing Diffs While Running**:
  - Fixed the issue where the **Changes** tab stayed at `0` until a run finished even after file-change events appeared in the activity feed.
  - File changes now appear immediately during write runs (throttled and hash-cached so unchanged files skip redundant diffs).
  - Stable row IDs keep expanded file rows open when the same file is edited again, automatically hot-refreshing the Diff view while keeping single-file rollback safely locked until review.
- **Cross-Platform 3-OS CI Coverage**:
  - Fixed macOS `/var -> /private/var` temp-path matching in smoke tests and enabled automated Ubuntu, macOS, and Windows CI checks.

---

## [v2.4.2] - 2026-12-07

### 中文更新说明

#### 🔧 体验优化与文档升级
- **外部 MCP 分工补强与后台审批拦截大白话提示**：
  - 优化内置协同规则，明确查库、读文档、拉取外部 MCP 数据优先由主控 Antigravity 先行完成并写入工单，避免后台非交互 Codex 撞上审批拦截；
  - 当后台执行器调用外部 MCP 触发审批拦截时，工单动态会直接给出清晰的大白话原因和两种处理方式，并在中英文 README 常见问题中补齐配置示例。
- **GitHub 主页全面升级（默认中文 + 中英独立 2x 高清特色截图）**：
  - 仓库主页默认切换为简体中文，英文说明独立维护在 `README.en.md`；
  - 新增独立双语 2x Retina 截图生成器，中英文文档分别配齐 7 张纯对应语种的高清展示图（含红绿 Diff 单文件回滚、执行脉络、双环实时额度与升级进度条），并加入防缓存参数确保线上即时生效。

### English Release Notes

#### 🔧 Usability & Documentation Improvements
- **Clearer External MCP Split & Non-Interactive Approval Guidance**:
  - Updated built-in orchestration rules so Antigravity fetches external MCP data before dispatching work orders, preventing background non-interactive Codex (`approval_policy="never"`) from hitting approval blocks.
  - Added plain-language timeline diagnostics when a background MCP tool call is blocked by approval policy, plus concise FAQ steps in both READMEs.
- **Upgraded Bilingual README & 2x Retina Showcase Screenshots**:
  - Set `README.md` to Simplified Chinese by default with a dedicated `README.en.md` for English readers.
  - Added a dedicated bilingual 2x Retina showcase screenshot generator with separate Chinese and English screenshot sets (including PR-style diff rollback, Execution Timeline, live dual-ring quotas, and update progress) plus cache-busting query params.

---

## [v2.4.1] - 2026-12-02

### 中文更新说明

#### 🔧 修复与优化
- **彻底修复 Windows 下插件内一键升级提示「升级文件写入失败」的问题**：
  - 此前升级时采用整目录重命名方式替换文件，在 Windows 运行态下容易被插件目录监视器拦截报错；现改为文件级安全备份与逐文件写入（遇到瞬时占用自动短暂重试），并自动保留最近 3 份备份，失败仍可完整还原。
- **重做更新弹框的升级进度条与提示文案**：
  - 替换掉生硬的默认细进度条，改为圆角平滑进度条与流光等待动画，实时用大白话展示当前步骤（正在检查校验 → 正在下载更新与进度 → 正在写入文件 → 升级完成），按钮排布也更清爽对齐。
- **整理并精简历史更新日志文案**：全面改为普通人一眼看懂的大白话说明。

### English Release Notes

#### 🔧 Fixed & Improved
- **Fixed Windows in-plugin upgrade failure ("Failed to write update files")**:
  - Replaced top-level directory renaming (which could hit Windows `EPERM` locks while the host watches plugin folders) with file-level backup, safe per-file writes with brief lock retries, automatic rollback on error, and pruning to the 3 most recent backups.
- **Redesigned Update Progress Bar & Clearer Status Copy**:
  - Replaced the raw browser progress bar with a smooth custom rounded progress track, clear plain-language step text, and cleaner modal action alignment.
- **Cleaner Plain-Language Changelogs**: Simplified release notes across recent versions for readability.

---

## [v2.4.0] - 2026-12-02

### 中文更新说明

#### ✨ 新增与升级
- **全新「执行脉络」视图（取代旧版对话页，移除无用的底部人工批注框）**：
  - 改为整齐的左对齐垂直时间轴，一眼看清执行器干活的全过程；
  - 自动区分不同步骤类型，不再满屏重复「执行器 汇报 · 第 1 轮」：派单说明默认折叠为 2 行摘要，中途进展标出「接单勘察 / 代码实现 / 自检核对」，每轮结尾高亮展示「交卷总结」，返工与验收结单也各有清晰标识；
  - 每步自动标出耗时增量（如 `+2m`、`+4m`），支持按轮次或「仅看交卷总结」筛选，鼠标移入可一键复制单条内容。
- **重新设计高对比度图标**：改为亮钴蓝底 + 粗轮廓纯白双层甲板，在插件侧栏缩小到 18px 时也能清晰辨认，亮色和深色主题下都一眼醒目。
- **界面去噪与更实用的悬停提示**：
  - 去掉全站密密麻麻的 `?` 小问号圆圈；普通文字按钮不再弹出与按钮文字重复的无意义提示；
  - 把真正有用的大白话说明直接挂在对应开关和选项上，界面干净清爽，鼠标移上去才显示。

#### 🔧 修复
- **修复「历史消耗账本」排序倒置与数据对不上的问题**：
  - 修复最近轮次把最新日期排到最下面的排序错误；
  - 统一了工单右侧检查器、最近轮次明细和按模型汇总三处的 `5 小时 / 7 天` 消耗统计（跨窗口重置也能正确记账，未采集到时统一显示 `—` 而不虚构为 `0%`）；
  - 点击「最近轮次」里的任意工单标题，现在可以直接跳转到工单台查看详情。

### English Release Notes

#### ✨ Added & Improved
- **New Execution Timeline View (Replacing Legacy Chat & Removing Unused Note Input)**:
  - Left-aligned vertical timeline that clearly labels each step (**Dispatch** collapsed to 2 lines, **Discovery / Implementation / Verification**, highlighted **Round Summary**, **Feedback**, and **Acceptance**);
  - Shows relative elapsed offsets (`+2m`, `+4m`), round & summary filter pills, and 1-click copy per item.
- **High-Contrast 18px-Sharp Icon**: Bold white layered deck on vibrant cobalt so the icon stays crisp even at 18px in both light and dark plugin sidebars.
- **Cleaner Interface & Useful Hover Tips**: Removed cluttered `?` circles and redundant button tooltips; concise plain-language explanations appear only on hover directly from each control.

#### 🔧 Fixed
- **Fixed Usage Ledger Ordering, Consistency & Navigation**: Fixed inverted ordering in Recent Runs, aligned `5h / 7d` quota reporting across Inspector / Recent Runs / Model Summary (including window resets), and made Recent Runs task titles clickable to open the work order directly.

---

## [v2.3.0] - 2026-12-02

### 中文更新说明

#### ✨ 新增功能
- **插件内一键安全升级与多镜像自动加速**：
  - 发现新版本后，直接在更新弹框点击「立即升级」即可完成下载、校验和原地覆盖安装，不用再手动克隆代码或敲命令；
  - 支持「智能切换 / 仅直连 GitHub / 优先加速镜像」与自定义镜像地址，直连慢或断流时自动切到国内可用免费加速镜像；
  - 每次发版附带预构建升级包与 `SHA256SUMS.txt` 校验文件，下载后严格核对校验和，异常立即拒收并换源；升级前自动备份，100% 保留原有配置、API Key、工单历史与手动模式习惯。

#### 🔧 修复
- **修复更新弹框内「复制一键升级指令」剪贴板为空的 Bug**：修复模态弹框打开时降级复制无法选中文本的问题，并在受限环境下自动展开已全选的只读命令框兜底。

### English Release Notes

#### ✨ Added
- **1-Click In-Plugin Self-Upgrade with Auto Mirror Fallback**:
  - Upgrade directly inside the update modal with automatic fallback to fast GitHub mirrors when direct access is slow;
  - Every release ships a prebuilt bundle + `SHA256SUMS.txt` with strict SHA-256 verification, automatic backup/rollback, and full preservation of local settings, history, and manual-mode preferences.

#### 🔧 Fixed
- **Fixed empty clipboard when clicking "Copy Upgrade Prompt" inside the Update Modal**, plus an inline auto-selected fallback box if clipboard writes are restricted.

---

## [v2.2.0] - 2026-12-02

### 中文更新说明

#### 🔧 修复
- **解决检查更新报 `GitHub HTTP 403` 的问题**：改用不受每小时 60 次 IP 限流影响的 GitHub Releases 订阅源作为主通道，失败再自动回退常规接口，共享代理环境下也能稳定检测新版本。

#### ✨ 升级
- **全新浅色/深色界面视觉与设置页整理**：更换为深墨黑 + 航空钴蓝克制配色，复选框全部升级为滑动胶囊开关；重构「执行安全红线与偏好」卡片，空白自定义红线默认折叠收起，减少视觉干扰。
- **双环实时剩余额度仪表**：在「策略与用量」页用双环图表直观展示 5 小时与 7 天剩余额度及精确重置时间。
- **重写双语 README 与矢量架构图**：用自适应亮/暗的清晰矢量图替换容易裁剪中文的旧图，文案改为通俗易懂的介绍。

### English Release Notes

#### 🔧 Fixed
- **Fixed `GitHub HTTP 403` rate-limit errors during update checks** by using the rate-limit-free GitHub Releases Atom feed as the primary channel with automatic API fallback.

#### ✨ Improved
- **Refreshed Light/Dark Visual System & Cleaner Settings**: New obsidian-ink & cobalt theme, animated toggle switches, cleaner Guardrails & Preferences layout with collapsible custom rules, dual SVG ring quota gauges, handcrafted dark/light SVG architecture diagrams, and simplified bilingual READMEs.

---

## [v2.1.0] - 2026-12-02

### 中文更新说明

#### ✨ 新增功能
- **内置版本检查与更新日志弹框**：版本号统一自动同步，每 6 小时后台静默检测新版本，发现新版时在左下角亮起提示点并弹出更新说明。
- **Codex 官方实时剩余额度**：默认展示剩余百分比（支持一键切换「剩余 / 已用」），同步显示精确重置时间，切到「策略与用量」页自动刷新最新额度。
- **更灵活的混合任务分流与满额自动兜底**：按任务规模自动判断是否派单，主通道额度用尽时自动切换到免费模型池避免报错。

#### 🔧 修复
- 修复 `codex-cli 0.172+` 在使用 Magpie 本地网关或自定义网关时任务提前退出的兼容问题；
- 修复旧版数据库迁移缺少字段导致的重连循环，并彻底解除对特定套餐与编码规范的绑定。

### English Release Notes

#### ✨ Added
- **Built-in Update Checker & Release Notes Modal**: Single-source versioning, quiet 6-hour background update checks, and an in-app changelog modal.
- **Live Codex Remaining Quotas**: Defaults to remaining percentage with a 1-click Remaining / Used toggle, exact reset clock, and live refresh on tab switch.
- **Smarter Hybrid Dispatch & 100% Quota Failover**: Automatically splits coding/review work and falls back to free channels when primary quota hits 100%.

#### 🔧 Fixed
- Fixed `codex-cli 0.172+` gateway model catalog compatibility, legacy SQLite migration reconnect loops, and removed all plan/style lock-in.

---

## [v2.0.0] - 2026-11-27

### 中文更新说明
- **AgentDeck 首个开源正式版发布**：支持工单台、策略与用量、执行器与设置三视图解耦布局、PR 风格红绿 Diff 与单文件回滚、零对话 Token 看板刷新、Codex / Magpie 本地网关 / 任意 OpenAI 兼容网关接入与中英双语界面。

### English Release Notes
- **Initial Open-Source Release of AgentDeck v2.0**: Decoupled 3-view workbench (Tasks / Routing & Quotas / Agents & Setup), PR-style diff review with single-file rollback, zero-token dashboard refresh, Codex / Magpie / OpenAI-compatible gateway support, and bilingual UI.
