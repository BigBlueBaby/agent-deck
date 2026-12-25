<div align="center">

<img src="assets/logo.svg?v=2.5.1" width="92" height="92" alt="AgentDeck 图标" />

# AgentDeck

### 让 Antigravity 当主控大脑，把重活无缝派给你手里的 Codex 和免费模型池

**写方案、查库、跑编译、把关验收交给 Antigravity；多文件开发、大段重构与独立代码盲审异步派给 Codex CLI、Magpie 或任意 OpenAI 兼容网关。**<br/>
实时看执行脉络、红绿 Diff 一键单文件回滚、5 小时 / 7 天剩余额度一眼看清——付费订阅和免费模型池全部用满不浪费。

<p>
  <a href="https://github.com/BigBlueBaby/agent-deck/releases/latest"><img src="https://img.shields.io/github/v/release/BigBlueBaby/agent-deck?style=flat&color=18181b" alt="最新版本" /></a>
  <a href="https://github.com/BigBlueBaby/agent-deck/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/BigBlueBaby/agent-deck/ci.yml?label=CI&style=flat" alt="CI 状态" /></a>
  <a href="https://github.com/BigBlueBaby/agent-deck/stargazers"><img src="https://img.shields.io/github/stars/BigBlueBaby/agent-deck?style=flat&color=18181b" alt="GitHub Stars" /></a>
  <img src="https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-2563eb?style=flat" alt="全平台支持" />
  <img src="https://img.shields.io/badge/Node.js-%3E%3D22.5-16a34a?style=flat" alt="Node >= 22.5" />
  <a href="https://linux.do/t/topic/3257388"><img src="https://img.shields.io/badge/LINUX%20DO-社区开源-f59e0b?style=flat&logo=linux&logoColor=white" alt="LINUX DO 社区讨论" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/MIT-64748b?style=flat" alt="MIT 开源协议" /></a>
</p>

<p>
  <strong>简体中文</strong> ·
  <a href="README.en.md">English</a> ·
  <a href="#30-秒安全安装">快速安装</a> ·
  <a href="#核心特色">核心特色</a> ·
  <a href="#装好后怎么用">3 步上手</a> ·
  <a href="#整体架构">整体架构</a> ·
  <a href="CHANGELOG.md">更新日志</a> ·
  <a href="https://github.com/BigBlueBaby/agent-deck/discussions">讨论区</a> ·
  <a href="https://github.com/BigBlueBaby/agent-deck/issues">反馈问题</a>
</p>

<br/>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/tasks-dark.png?v=2.5.1" />
  <img src="docs/screenshots/tasks-light.png?v=2.5.1" width="900" alt="AgentDeck 工单台主视图：实时执行动态、工单进度与双端用量检查器（亮/暗双主题自适应）" />
</picture>

</div>

---

## AgentDeck 解决什么痛点？

如果你平时主力用 **Google Antigravity** 写代码，同时手里还开着 **ChatGPT / Codex 订阅**、本地跑着 **[Magpie](https://github.com/yetone/magpie)** 多账号/免费网关，或者存着 **OpenRouter / DeepSeek / Ollama** 接口——平时要么来回切窗口复制粘贴，要么会员额度放着过期。

AgentDeck 作为长在 Antigravity 里的原生轻量插件，帮你把它们串成一条顺手流水线：

| 常见痛点 | AgentDeck 怎么解决 |
| :--- | :--- |
| 小改动不想折腾、大改动又想吃满外部额度 | **智能拆单分流**：单文件微调、查库、编译与 Git 运维留在 Antigravity 秒办；多文件改造、大段 SQL/重构与独立代码盲审自动拆单派给外部执行器 |
| 外部模型改了一堆文件，看不清也怕改坏 | **红绿 Diff + 单文件安全回滚**：每张工单实时展示改动和路径白名单告警，单个文件不满意一键恢复到改动前快照，绝不伤及无辜文件 |
| 聊天记录一长根本看不清执行器干到哪一步 | **全新「执行脉络」垂直时间轴**：自动识别派单、勘察、实现、自检、交卷总结和返工轮次，标出每步耗时增量，支持只看交卷总结和一键复制 |
| 不知道付费额度还剩多少、用完了还要手动切模型 | **双环实时剩余额度 + 自动兜底**：5 小时 / 7 天剩余额度与重置时刻一眼看清；支持性能优先、均衡省流、仅免费通道三档自动选模，主通道满额自动切免费池 |
| 开着侧边栏会不会一直消耗对话上下文？ | **零对话 Token 消耗**：所有进度轮询、看 Diff、单文件回滚与查剩余额度均走 MCP `app-only` 本地通道，不占主对话一分钱上下文 |

> **坦诚说边界**：如果你只用 Antigravity 自己写代码，手里没有额外的 Codex 订阅、Magpie 本地网关或第三方模型 API，那你**不需要**安装它。

---

## 30 秒安全安装

### 方式一：发一句话给 Antigravity 自动装好（推荐）

直接把下面整段发给你的 Antigravity 对话框。它会先核对 Node.js 版本、跑完构建与冒烟测试再安装，**全程不覆盖你原有的配置和工单历史**：

```text
帮我安装 https://github.com/BigBlueBaby/agent-deck 的 AgentDeck 插件：
1. 先检查本机 Node.js（>= 22.5.0）和 git；不满足立即停止并告知升级方式。
2. 浅克隆仓库到临时目录，依次执行 `npm install`、`npm run build:ui` 和 `npm run test:smoke`；任一步失败立即停止并报告原因。
3. 执行 `npm run install:local` 安装到 `~/.gemini/config/plugins/agent-deck`（保留 `~/.gemini/antigravity/plugin_data/agent-deck` 下的已有配置与工单历史），清理临时目录。
4. 协同规则默认保留插件自带的 `rules/AGENTS.md`（启用自动生效，停用自动消失）。【如果我只想手动点名才触发，请改为手动按需模式。】
5. 若本机有 `agy` CLI，执行 `agy plugin validate ~/.gemini/config/plugins/agent-deck --strict` 校验，然后汇报安装路径与本机 `codex` CLI 检测结果。
```

> **后续升级无需重装**：点插件左下角版本号 → 点 **「立即升级」** 即可在插件内一键完成下载（直连慢时自动切换免费加速镜像）、SHA-256 严格校验和无损覆盖安装。  
> **注意**：首次安装请走上面的克隆 + `npm install` 流程，不要直接把 GitHub Release 中的 `.tar.gz`（给插件内增量升级用的、不含 `node_modules`）当作首次安装包解压。

<details>
<summary><strong>方式二：手动命令行安装（开发者 / 贡献者）</strong></summary>

```bash
git clone https://github.com/BigBlueBaby/agent-deck.git
cd agent-deck
npm install
npm run build:ui
npm run install:local
```

</details>

---

## 核心特色

### 1. 运行中边改边看红绿 Diff + 单文件一键安全回滚

执行器改文件过程中即可在「改动」页**实时查看文件清单与自动热刷新的 PR 风格红绿差异**，越界文件或疑似密钥会立刻标红告警；执行完成后，哪一个文件改得不合心意，直接点 **安全回滚** 瞬间只还原这一个文件，无需 `git reset`。

<p align="center">
  <img src="docs/screenshots/diff-light.png?v=2.5.1" width="900" alt="PR 风格红绿 Diff 与单文件一键安全回滚" />
</p>

### 2. 全新「执行脉络」垂直时间轴

彻底告别千篇一律的流水账聊天。系统自动识别每条汇报的角色与阶段（**Antigravity 派单 → 接单勘察 → 代码实现 → 自检核对 → 高亮交卷总结 → 主控返工**），同步标注紧凑时刻与耗时增量（如 `+2m`、`+5m`），支持按轮次/仅看交卷总结快速筛选与单条一键复制。

<p align="center">
  <img src="docs/screenshots/timeline-light.png?v=2.5.1" width="900" alt="执行脉络垂直时间轴：清晰划分阶段、耗时增量与高亮交卷总结" />
</p>

### 3. 双环实时剩余额度 + 透明化 Parallax 选模与槽位锁定

切到 **策略与用量** 自动拉取 Codex 官方实时剩余额度（5 小时 / 7 天双环仪表，一键切换「剩余 / 已用」并精确标出重置时刻）。提供 **性能优先（Burst）**、**均衡省流（Balanced）**、**仅免费通道（Free-Only）** 三档策略：均衡模式下可直接自定义剩余额度降档阈值，右侧同步给出**派单前实时命中预览**（常规开发 / 复杂攻坚 L3 / 机械批处理）；下方 **Parallax 选模矩阵** 支持鼠标移入查看各槽位触发规则，并可直接在矩阵内按槽位锁定任意可用模型或恢复自动选型。底部历史消耗账本与工单明细同口径对齐，点任意轮次直达对应工单。

<p align="center">
  <img src="docs/screenshots/routing-light.png?v=2.5.1" width="900" alt="策略与用量：5 小时与 7 天双环实时剩余额度、三档调度模式与 Parallax 选模矩阵" />
</p>

### 4. 极简多渠道设置、Codex 账号只读诊断 + 插件内一键安全自更新

一键扫描本机 Codex CLI、Magpie 本地网关（按渠道自由勾选免费/付费模型）与 OpenRouter / DeepSeek / Ollama 等兼容网关；`Codex CLI` 卡片直接展示 **CODEX_HOME 来源、账号登录态与额度读取诊断**（全程纯只读，绝不回显凭据），异常时给出一句大白话排查建议。内建免限流版本检查，发现新版可在插件内直接一键升级——支持多镜像自动故障转移、SHA-256 严格校验与失败自动回滚。

<p align="center">
  <img src="docs/screenshots/setup-light.png?v=2.5.1" width="900" alt="执行器与设置中心：Codex CLI、Magpie 本地网关免费模型勾选与 OpenAI 兼容供应商" />
</p>

<p align="center">
  <img src="docs/screenshots/update-modal.png?v=2.5.1" width="900" alt="内置版本检查与插件内一键安全自更新进度条" />
</p>

---

## 装好后怎么用

1. **30 秒扫描本机通道**  
   打开 Antigravity 侧边栏里的 **AgentDeck**（或直接发一句「打开 AgentDeck」）→ 切到左侧第 3 个图标 **执行器与设置** → 点右上角 **一键扫描本机环境**，按需勾选你要启用的 Codex 官方账号、Magpie 模型或自定义网关。
2. **平时正常聊天即可（也能随时点名）**  
   启用插件后，内置规则会自动判断何时拆单分流、自动弹出实时进度面板，并在回复末尾附一行「协同状态」；你也可以随时直接点名：
   - `用 AgentDeck 帮我重构 src/auth 下的 5 个文件，我要看实时 Diff`
   - `用 AgentDeck 对当前未提交的代码做一次独立只读盲审，重点查安全与边界`
   - `用 AgentDeck 的免费模型帮我给这几个工具文件补齐单元测试`
3. **看脉络、审 Diff、一键回滚或验收结单**  
   在「执行脉络」里一眼掌握执行节奏，在「改动」页逐文件审 Diff 或单文件安全回滚，最后由 Antigravity 统一复核测试并验收结单。

---

## 整体架构

底层按 **`Adapter（执行器） + Provider（供应商发现） + Guardrail（安全红线）`** 三层解耦。接入 Claude Code、OpenCode、Aider 等新执行器只需继承 [`BaseAdapter`](src/adapters/base_adapter.mjs) 编写约 50 行代码，欢迎查看 [CONTRIBUTING.md](CONTRIBUTING.md)。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture-zh-dark.svg?v=2.5.1" />
    <img src="docs/assets/architecture-zh-light.svg?v=2.5.1" width="900" alt="AgentDeck 整体架构：Antigravity 主控端经 AgentDeck 本地 MCP 引擎与 BaseAdapter 路由到 Codex、Magpie 与任意 OpenAI 兼容网关，并通过零 Token app-only 通道驱动可视化工作台" />
  </picture>
</p>

---

## 常见问题

<details>
<summary><strong>装完感觉“没生效”或不确定为什么没派单，怎么 30 秒只读自检？</strong></summary>

1. 安装或升级后，先在 Antigravity 的 **Plugins → AgentDeck 右侧「⋮」先 Disable 再 Enable**（或重启 Antigravity），然后**新开一个对话**。
2. 直接给 Antigravity 发一句 **`检查 AgentDeck 插件状态`**，它会执行纯只读自检（不改文件、不建工单），逐项核对插件目录、协同规则是否生效、MCP 与 `deck_dispatch` 是否连通、Node 版本及已启用通道；也可以直接打开面板 **执行器与设置** 查看顶部的 **插件与 MCP** 自检状态。
3. 正常生效时，每次涉及代码的回复末尾都会附一行 `协同状态`，明确区分「已派单」「主控直接处理（如 ≤ 20 行微调）」「手动按需模式」或「MCP 不可用」。

</details>

<details>
<summary><strong>没有 ChatGPT / Codex 付费订阅也能用吗？</strong></summary>

可以。在「执行器与设置」里关闭 **启用 Codex 官方账号通道**，只勾选 Magpie 免费渠道或添加任意 OpenAI 兼容网关（OpenRouter / DeepSeek / OneAPI / 本地 Ollama），配合 **仅免费通道** 或自定义模型即可完全独立运行（当前底层通过 `codex exec` 驱动，本机需安装 `@openai/codex` CLI，无需登录官方账号）。

</details>

<details>
<summary><strong>启用插件会修改我原来的全局 Antigravity 规则吗？</strong></summary>

不会。AgentDeck 的协同分流规则完全封装在插件目录自身的 `rules/AGENTS.md` 内——启用插件自动生效，停用或卸载插件立刻干净消失，零全局残留。

</details>

<details>
<summary><strong>外部执行器改坏了代码或越界改了别的文件怎么办？</strong></summary>

每张工单都有 `allowedPaths` 路径白名单与改动前快照。一旦出现越界文件或疑似硬编码密钥，界面会立刻标红告警；你可以直接在「改动」页对任意单个文件点击 **安全回滚** 恢复原状。

</details>

<details>
<summary><strong>Windows 报错 <code>helper_sandbox_lock</code> / <code>.sandbox-bin</code> 拒绝访问怎么办？</strong></summary>

这是 Windows 下 OpenAI Codex CLI 自身的沙箱初始化权限锁死（常见于 Codex / ChatGPT 桌面端更新或提权沙箱初始化中断导致 `.sandbox-bin` 的 NTFS 权限异常），光重启 Antigravity 不会自愈。可通过以下任一安全方式解决（无需绕过沙箱边界）：

1. **推荐根治（修复 `.sandbox-bin` 权限）**：先关闭 Codex 桌面端及残留的 `codex.exe` / `node_repl.exe`，再**以管理员身份运行 PowerShell** 执行：
   ```powershell
   $dir = "$env:USERPROFILE\.codex\.sandbox-bin"
   $account = "$env:COMPUTERNAME\$env:USERNAME"
   takeown /F "$dir" /R /D Y
   icacls "$dir" /grant:r "$($account):(OI)(CI)F" /T
   ```
2. **快速切换为非提权沙箱**：在 `%USERPROFILE%\.codex\config.toml` 中添加：
   ```toml
   [windows]
   sandbox = "unelevated"
   ```

处理完后在普通终端运行 `codex exec --skip-git-repo-check -s workspace-write "只回复 ok"` 确认正常，然后**在 Antigravity 新开一个对话**再测派单。

</details>

<details>
<summary><strong>后台 Codex 调用外部 MCP 提示“需要审批（approval=never）”被拦截怎么办？</strong></summary>

AgentDeck 后台通过非交互模式（`codex exec -c approval_policy="never"`）运行，无法弹终端框人工点确认，因此 Codex 会出于安全拦截未预放行的外部 MCP 工具调用。有两种推荐做法：

1. **最推荐（更安全）**：查库、读文档、调外部接口等 MCP 操作优先由交互式主控 **Antigravity** 先完成，再把关键结果放进工单交给后台 Codex 专心改代码或做审查。
2. **确需后台 Codex 直接调某个可信只读 MCP**：在 `~/.codex/config.toml` 中为指定工具（或整个只读 MCP 服务）添加预放行配置（请勿对生产写/删工具开全局放行）：

```toml
# 方式一：仅放行单个只读工具（推荐）
[mcp_servers.your_mcp_name.tools.your_tool_name]
approval_mode = "approve"

# 方式二：整组可信只读 MCP 放行
[mcp_servers.your_mcp_name]
default_tools_approval_mode = "approve"
```

</details>

<details>
<summary><strong>隐私与 API Key 安全吗？</strong></summary>

100% 本地运行，无任何云端中转或遥测上报。所有配置与 SQLite 审计记录仅存于本机 `~/.gemini/antigravity/plugin_data/agent-deck/`，API Key 向界面返回时自动脱敏掩码，前端单文件零外链。

</details>

---

## 更新日志与 Star 历史

- 完整双语更新日志：[**CHANGELOG.md**](CHANGELOG.md) · [**GitHub Releases**](https://github.com/BigBlueBaby/agent-deck/releases)
- 社区交流与反馈：[**GitHub Discussions**](https://github.com/BigBlueBaby/agent-deck/discussions) · [**LINUX DO 开源讨论帖**](https://linux.do/t/topic/3257388) · [**GitHub Issues**](https://github.com/BigBlueBaby/agent-deck/issues)
- 如果 AgentDeck 帮你把订阅额度和免费池真正用起来了，欢迎点一颗 Star 见证它持续成长！

<p align="center">
  <a href="https://www.star-history.com/#BigBlueBaby/agent-deck&Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=BigBlueBaby/agent-deck&type=Date&theme=dark" />
      <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=BigBlueBaby/agent-deck&type=Date" />
      <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=BigBlueBaby/agent-deck&type=Date" width="840" />
    </picture>
  </a>
</p>

---

<p align="center">
  MIT License © 2026 <a href="https://github.com/BigBlueBaby">BigBlueBaby</a> & AgentDeck Contributors
</p>
