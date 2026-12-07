## 改动说明 / Summary

<!-- 用大白话说清：原来有什么问题或缺失 → 本次改成了什么样 -->
- **解决的问题 / Problem**：
- **改动内容 / Changes**：

## 定位与边界自查 / Scope Check

> 提交前请确认已了解项目的极简定位与 [AGENTS.md](AGENTS.md) 边界要求（不把插件做成重型桌面 IDE 或底层 CLI 的全量配置后台）。

- [ ] 本次改动符合 AgentDeck「轻量、专注、安全默认」的定位，未引入低频冗余开关或破坏已拍板体验
- [ ] 我已阅读并确认改动由本人逐行理解并实测（非未验证直接丢给 AI 生成的代码）
- [ ] 未包含个人路径、真实姓名、API Key、`.sqlite`、`.data/`、`test-screenshots/` 等本地文件

## 本地验证结果 / Verification

> 未运行的检查请如实保留未勾选状态并说明原因，不要省略。

- [ ] `npm run build:ui`
- [ ] `npm run test:smoke`
- [ ] `npm run test:ui`（如涉及界面或样式改动）
- [ ] `npm run validate`（如本机安装了 `agy` CLI）
- [ ] 回归测试已确认在旧代码下确实能复现失败（Red Check，适用于 Bug 修复）

**实测环境 / OS**：Windows / macOS / Linux（请保留实际环境）  
**界面截图 / Screenshots**（如涉及 UI 改动，请附亮/暗主题截图）：
