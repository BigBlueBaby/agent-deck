# 参与贡献 / Contributing to AgentDeck

欢迎为 **AgentDeck** 提交 Bug 修复、新执行器适配器（如 Claude Code / OpenCode / Aider）、供应商发现模块、安全预设或双语体验改进！

---

## 一、提交 PR 前请先了解我们的产品边界

为了保证 AgentDeck 始终**轻量、专注、好上手**，所有功能提案与 PR 均需符合 [AGENTS.md](AGENTS.md) 中的定位与四道准入阀门，并避开 [LESSONS.md](LESSONS.md) 中的历史踩坑：

- **我们专注做好**：Antigravity 主控协同 → 智能拆单 → 实时执行脉络 → 红绿 Diff 与单文件安全回滚 → 双端额度与动态选模 → 插件内一键安全自更新。
- **我们明确不做（Non-Goals）**：不做独立桌面 IDE / 手机远程 App / 云端中继；不做 Codex `config.toml` 的全量图形化配置后台；不做多账号代理网关；不引入绕过沙箱或审批的危险开关；不把私有编码规范硬编码进开源插件。
- **拒绝未实测的“AI 盲投 PR”**：欢迎使用 AI 辅助开发，但提交前请务必本人阅读每一行改动并在本地实跑验证。

---

## 二、目录结构 / Project Architecture

```text
src/
├── core/         # 配置存储、SQLite 账本、Git 快照回滚、Parallax 策略、路由与安全自更新
├── adapters/     # 可插拔执行器运行时（继承 BaseAdapter）
├── providers/    # 执行器与网关自动发现（Codex CLI、Magpie、OpenAI 兼容网关）
├── guardrails/   # 语言无关的执行安全红线预设
└── ui/           # 零外部运行依赖的 MCP App 模块化前端（esbuild 单文件打包）
```

---

## 三、接入新的执行器适配器 / Adding a New Agent Adapter

1. 新建 `src/adapters/<your_agent>_adapter.mjs` 并继承 [`BaseAdapter`](src/adapters/base_adapter.mjs)。
2. 实现标准生命周期钩子：
   - `detect(config)`：跨平台探测 CLI 可执行文件与能力。
   - `buildArgs(task, decision, isResume)`：构造非交互流式命令行参数。
   - `parseEvent(rawLine)`：将厂商输出归一化为 AgentDeck 事件（注意不要把原始工具参数、响应正文或密钥透传到时间轴）。
3. 在 `src/core/router.mjs` 注册适配器，并在 `src/providers/` 补齐探测入口。
4. 在 `scripts/smoke-test.mjs` 补充回归测试（修 Bug 时建议确认回退旧代码测试确实会失败）。

---

## 四、本地验证清单 / Local Validation Checklist

提 PR 前请在本地执行（Windows / 本地代理环境建议加 `NO_PROXY=127.0.0.1,localhost`）：

```bash
npm run build:ui
npm run test:smoke
npm run test:ui       # 如改动界面或样式
npm run validate      # 如本机已安装 agy CLI
```

- 如本次 PR 改动了界面、图标或核心交互展示，可运行 `npm run capture:readme` 核对中英 2x 截图效果。
- 请保持 PR 聚焦、最小 Diff，严禁在 `src/ui/` 引入外部 CDN/字体外链，也严禁提交个人路径、真实姓名、API Key、`.sqlite`、`.data/`、`test-screenshots/` 或 `release-assets/`。
- 所有提交推送后将自动触发 GitHub Actions **Windows / macOS / Linux 三平台 CI** 校验。
