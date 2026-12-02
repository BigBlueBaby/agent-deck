# AgentDeck 仓库工程与发版规范

本文档定义 `agent-deck` 仓库的长期架构、安全、审美与发版质量红线，所有贡献者与 AI 协作均须严格遵守。

## 1. 分层与可扩展架构边界

- `src/core/`：无 UI 依赖的核心业务模块（SQLite 状态机、配置与密钥保护、路由选模、实时配额、更新检查、安全红线）。
- `src/adapters/`：可插拔执行器适配器，一律继承 `BaseAdapter`，禁止将特定 CLI 的兼容细节泄露到 `server.mjs` 或 UI。
- `src/providers/`：供应商扫描发现（Magpie / 自定义 OpenAI 兼容网关）与本地协议桥接。
- `src/ui/`：纯原生零框架单文件前端，严格遵守 `styles/tokens.css` → `components/` → `views/` → `main.mjs` 分层，打包产物 `dist/workbench.html` 必须保持 **零外部 CDN / 字体 / 图片外链（严格 CSP）**。
- `rules/AGENTS.md`：仅面向最终用户的插件协同分流规则，不得混入本仓库开发规范或私有环境路径。

## 2. 安全、体验与审美底线

- **零密钥泄露**：所有 API Key 仅存本地配置目录，向 UI 返回时必须掩码，不得写入日志、Diff 快照或 Git。
- **人话优先、零困惑配置**：新增的任何设置项、开关或模式，必须在 `src/ui/i18n.mjs` 同步提供中英双语的简明副标题或悬停提示气泡（Tooltip），不堆砌无解释的术语。
- **响应式与零横滚**：任何 UI 改动都必须在 `440px`（侧边栏）、`1024px`（中屏）、`1440px`（全屏）三档视口下严格保证 `scrollWidth <= clientWidth`，同时验证亮色与深色主题及 `prefers-reduced-motion`。
- **更新机制免限流**：在线检查更新禁止单点依赖受 60 次/小时 IP 限流的未认证 `api.github.com`，必须保留免限流通道（如 `releases.atom`）与优雅降级。

## 3. 每次推送与发版的强制 6 步质量门禁

1. **规范语义化版本号**：按变更性质合理递增 SemVer（修 Bug 升 `patch`、新功能/体验升级升 `minor`、破坏性改动升 `major`），运行 `npm run release -- <x.y.z>` 同步 `package.json` 与 `plugin.json`。
2. **中英双语变更日志**：在 `CHANGELOG.md` 顶部补充本版本变更（**中文优先 + 完整英文对照**）。
3. **四重自动化验证**：在本地运行（测试回环需设置 `NO_PROXY=127.0.0.1,localhost`）：
   - `npm run build:ui`
   - `npm run test:smoke`
   - `npm run test:ui`
   - `npm run validate`
4. **逐图视觉验收**：凡涉及 UI 或文档配图改动，必须肉眼审验 `test-screenshots/` 生成的真实浏览器截图，确认对齐、对比度、动效与无截断后再刷新 `docs/screenshots/`。
5. **规范 GitHub Release 与 CI 闭环**：推送后通过 `gh release create v<x.y.z>` 发布双语 Release，确认 GitHub Actions CI 全绿，并实测在线检查更新无报错。
6. **本机同步**：执行 `npm run install:local` 同步到本机 Antigravity 插件目录，禁止将 `.sqlite`、`.data`、`test-screenshots/` 等临时产物提交入库。
