<div align="center">

<img src="assets/logo.svg" width="96" height="96" alt="AgentDeck" />

# AgentDeck

### 让 Antigravity 当主控大脑，把重活无缝派给你手里的 Codex 和免费池。

**写方案、查库、编译、验收交给 Antigravity，多文件改代码和独立代码盲审异步派给 Codex CLI、Magpie 或任意 OpenAI 兼容网关。**<br/>
实时看进度、红绿 Diff 一键单文件回滚、5 小时 / 7 天剩余额度一眼看清，付费订阅和免费模型池全部用满不浪费。

<p>
  <a href="https://github.com/BigBlueBaby/agent-deck/releases/latest"><img src="https://img.shields.io/github/v/release/BigBlueBaby/agent-deck?style=flat&color=18181b" alt="最新版本" /></a>
  <a href="https://github.com/BigBlueBaby/agent-deck/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/BigBlueBaby/agent-deck/ci.yml?label=CI&style=flat" alt="CI 状态" /></a>
  <a href="https://github.com/BigBlueBaby/agent-deck/stargazers"><img src="https://img.shields.io/github/stars/BigBlueBaby/agent-deck?style=flat&color=18181b" alt="GitHub Stars" /></a>
  <img src="https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-2563eb?style=flat" alt="全平台支持" />
  <img src="https://img.shields.io/badge/Node.js-%3E%3D22.5-16a34a?style=flat" alt="Node >= 22.5" />
  <a href="https://linux.do"><img src="https://img.shields.io/badge/LINUX%20DO-社区开源-f59e0b?style=flat&logo=linux&logoColor=white" alt="LINUX DO 社区" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/MIT-64748b?style=flat" alt="MIT 协议" /></a>
</p>

<p>
  <a href="README.md">English</a> ·
  <strong>简体中文</strong> ·
  <a href="#30-秒安装">快速安装</a> ·
  <a href="#装好后怎么用">怎么用</a> ·
  <a href="#核心功能">核心功能</a> ·
  <a href="#整体架构">整体架构</a> ·
  <a href="CHANGELOG.md">更新日志</a> ·
  <a href="https://github.com/BigBlueBaby/agent-deck/issues">反馈问题</a>
</p>

<br/>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/tasks-dark.png" />
  <img src="docs/screenshots/tasks-light.png" width="900" alt="AgentDeck 工单台：实时执行流、PR 风格红绿 Diff 与双端用量检查器" />
</picture>

</div>

---

## AgentDeck 适合你吗？

如果你平时主力用 **Google Antigravity** 干活，但手里同时开着 **ChatGPT / Codex 订阅**、跑着 **[Magpie](https://github.com/yetone/magpie)** 免费/多账号网关，或者有 **OpenRouter / DeepSeek / Ollama** 接口——平时总要来回切窗口复制代码，或者开了会员却白白放着过期——AgentDeck 就是把它们串成一条顺手流水线的本地插件：

- **自动分活，不抢小活**：单文件小改、查库、编译、Git 运维由 Antigravity 本地秒办；多文件开发、大段 SQL/代码重构、跨模型独立盲审才自动拆单派出去。
- **改了什么一目了然，改坏一键撤回**：每张工单实时显示执行步骤和红绿 Diff，不满意可以**只把单个文件恢复到执行前的快照**，不用 `git reset` 伤及无辜。
- **不挑订阅，也不绑死付费额度**：官方 Codex 账号（Plus / Pro / Team / API）、Magpie 免费/付费渠道、任意 OpenAI 兼容网关全部自由勾选；主通道额度用完还能自动兜底切到免费池。
- **开着面板不烧对话 Token**：所有界面刷新、看 Diff、回滚、查剩余额度都走 MCP `app-only` 本地通道，**零对话上下文消耗**。

> **坦诚说边界**：如果你只用 Antigravity 自己写代码，手里没有额外的 Codex 订阅、Magpie 或第三方模型 API，那你**不需要**装它。

---

## 30 秒安装

### 方式一：让 Antigravity 帮你一键安全装好（推荐）

直接把下面整段发给你的 Antigravity 对话框。它会先核对 Node.js 版本、跑完构建与冒烟测试再安装，**全程不覆盖你原有的配置和工单历史**：

```text
帮我安装 https://github.com/BigBlueBaby/agent-deck 的 AgentDeck 插件：
1. 先检查本机 Node.js（>= 22.5.0）和 git；不满足立即停止并告知升级方式。
2. 浅克隆仓库到临时目录，依次执行 `npm install`、`npm run build:ui` 和 `npm run test:smoke`；任一步失败立即停止并报告原因。
3. 执行 `npm run install:local` 安装到 `~/.gemini/config/plugins/agent-deck`（保留 `~/.gemini/antigravity/plugin_data/agent-deck` 下的已有配置与工单历史），清理临时目录。
4. 协同规则默认保留插件自带的 `rules/AGENTS.md`（启用自动生效，停用自动消失）。【如果我只想手动点名才触发，请改为手动按需模式。】
5. 若本机有 `agy` CLI，执行 `agy plugin validate ~/.gemini/config/plugins/agent-deck --strict` 校验，然后汇报安装路径与本机 `codex` CLI 检测结果。
```

> 后续升级无需重新克隆：直接在插件左下角点击版本号，弹出更新框后点 **「立即升级」** 即可自动完成下载（直连慢时自动切换加速镜像）、严格校验 SHA-256 并无损更新。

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

## 装好后怎么用

**1. 30 秒扫完本机通道**  
在 Antigravity 侧边栏打开 **AgentDeck**（或直接说一句「打开 AgentDeck」）→ 切到左侧第 3 个图标 **执行器与设置** → 点右上角 **一键扫描本机环境**，按需勾选你要启用的 Codex 官方账号、Magpie 模型或自定义供应商。

**2. 平时正常聊天就行（也能随时点名）**  
启用插件后，内置规则会自动判断何时拆单分流并弹出实时进度面板，回复末尾会附一行清晰的状态提示；你也可以随时直接点名：
- `用 AgentDeck 帮我重构 src/auth 下的 5 个文件，我要看实时 Diff`
- `用 AgentDeck 对当前未提交的代码做一次独立只读盲审，重点查安全与边界`
- `用 AgentDeck 的免费模型帮我给这几个工具文件补齐单元测试`

**3. 看执行脉络、Diff 验收或单文件回滚**  
执行器干活期间与完工后，你可以在「执行脉络」里沿着垂直时间轴一眼看穿每步进展、耗时节奏和交卷总结，随时看红绿 Diff，单个文件不满意直接点 **安全回滚** 瞬间还原，最后由 Antigravity 统一复核并结单。

---

## 核心功能

### 实时剩余额度与动态选模

切到 **策略与用量** 时自动拉取 Codex 官方实时剩余额度（5 小时 / 7 天双环仪表，支持一键切换「剩余 / 已用」并精确标出重置时刻）。调度策略提供三档直白选择：**性能优先（Burst）**、**均衡省流（Balanced）**、**仅免费通道（Free-Only）**；并结合 [Parallax](https://parallax.zzz.sd/) 公开评测只在你**实际启用的模型池**里挑性价比最高档位，主通道满额自动兜底免费池。

<p align="center">
  <img src="docs/screenshots/routing-light.png" width="880" alt="策略与用量：双环实时剩余额度、三档调度模式与 Parallax 选模矩阵" />
</p>

### 零困惑设置中心与插件内一键安全自更新

界面保持极简克制、无满屏问号侵占视觉，鼠标移入任意开关、协议或预设即可看到大白话实操解释。内建免限流 GitHub Releases 自动检测，发现新版时可在插件内**一键安全升级**——直连慢或失败时自动切换高速免费镜像，下载后严格比对 `SHA-256` 校验和并自动备份回滚，100% 保留原有配置与工单历史。

<table>
<tr>
<td width="50%">
  <img src="docs/screenshots/setup-light.png" alt="执行器与设置中心" />
</td>
<td width="50%">
  <img src="docs/screenshots/update-modal.png" alt="内置版本检查与更新日志弹框" />
</td>
</tr>
</table>

---

## 整体架构

底层按 **`Adapter（执行器） + Provider（供应商发现） + Guardrail（安全红线）`** 三层清晰解耦。接入 Claude Code、OpenCode、Aider 等新执行器只需继承 [`BaseAdapter`](src/adapters/base_adapter.mjs) 编写约 50 行代码，详见 [CONTRIBUTING.md](CONTRIBUTING.md)。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture-zh-dark.svg" />
    <img src="docs/assets/architecture-zh-light.svg" width="900" alt="AgentDeck 整体架构：Antigravity 主控端经 AgentDeck 本地 MCP 引擎与 BaseAdapter 路由到 Codex、Magpie 与任意 OpenAI 兼容网关，并通过零 Token app-only 通道驱动可视化工作台" />
  </picture>
</p>

---

## 常见问题

<details>
<summary><strong>没有 ChatGPT / Codex 付费订阅也能用吗？</strong></summary>

可以。在「执行器与设置」里关闭 **启用 Codex 官方账号通道**，只勾选 Magpie 免费渠道或添加任意 OpenAI 兼容网关（OpenRouter / DeepSeek / OneAPI / 本地 Ollama），配合 **仅免费通道** 或自定义模型即可完全独立运行。

</details>

<details>
<summary><strong>启用插件会修改我原来的全局规则文件吗？</strong></summary>

不会。AgentDeck 的协同分流规则完全封装在插件目录自身的 `rules/AGENTS.md` 内——启用插件自动生效，停用或卸载插件立刻干净消失，零残留。

</details>

<details>
<summary><strong>外部执行器改坏了代码或越界改了别的文件怎么办？</strong></summary>

每张工单都有 `allowedPaths` 路径白名单与改动前快照。一旦出现越界文件或疑似硬编码密钥，界面会标红告警；你可以直接在「改动」页对任意单个文件点击 **安全回滚** 恢复原状。

</details>

<details>
<summary><strong>隐私与 API Key 安全吗？</strong></summary>

100% 本地运行，无任何云端中转或遥测上报。所有配置与 SQLite 审计记录仅存于本机 `~/.gemini/antigravity/plugin_data/agent-deck/`，API Key 向界面返回时自动脱敏掩码。

</details>

---

## 更新日志与 Star 历史

- 完整版本记录（中文优先 + 英文对照）：[**CHANGELOG.md**](CHANGELOG.md) · [**GitHub Releases**](https://github.com/BigBlueBaby/agent-deck/releases)
- 如果 AgentDeck 帮你的订阅额度和开发效率物尽其用，欢迎点一颗 Star 见证它持续成长！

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
