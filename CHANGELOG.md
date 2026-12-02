# 更新日志 / Changelog

本文档记录 **AgentDeck** 的所有重要版本变更（中文优先，附完整英文对照），遵循 [Semantic Versioning](https://semver.org/) 语义化版本规范。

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
