<div align="center">

<img src="assets/logo.svg" width="96" height="96" alt="AgentDeck" />

# AgentDeck

### Let Antigravity lead. Dispatch heavy coding & blind reviews to Codex and your free model pools.

**Antigravity plans, queries databases, builds, and reviews — while Codex CLI, Magpie, or any OpenAI-compatible gateway runs multi-file edits and independent audits asynchronously.**<br/>
Watch live progress, inspect PR-style diffs with 1-click single-file rollback, track live 5h/7d remaining quotas, and make every subscription & free pool count.

<p>
  <a href="https://github.com/BigBlueBaby/agent-deck/releases/latest"><img src="https://img.shields.io/github/v/release/BigBlueBaby/agent-deck?style=flat&color=18181b" alt="Latest Release" /></a>
  <a href="https://github.com/BigBlueBaby/agent-deck/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/BigBlueBaby/agent-deck/ci.yml?label=CI&style=flat" alt="CI Status" /></a>
  <a href="https://github.com/BigBlueBaby/agent-deck/stargazers"><img src="https://img.shields.io/github/stars/BigBlueBaby/agent-deck?style=flat&color=18181b" alt="GitHub Stars" /></a>
  <img src="https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-2563eb?style=flat" alt="Cross Platform" />
  <img src="https://img.shields.io/badge/Node.js-%3E%3D22.5-16a34a?style=flat" alt="Node >= 22.5" />
  <a href="https://linux.do"><img src="https://img.shields.io/badge/LINUX%20DO-Community-f59e0b?style=flat&logo=linux&logoColor=white" alt="LINUX DO Community" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/MIT-64748b?style=flat" alt="MIT License" /></a>
</p>

<p>
  <strong>English</strong> ·
  <a href="README.zh-CN.md">简体中文</a> ·
  <a href="#install-in-30-seconds">Quick Install</a> ·
  <a href="#how-it-works-in-daily-chat">Usage</a> ·
  <a href="#highlights">Highlights</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="https://github.com/BigBlueBaby/agent-deck/issues">Issues</a>
</p>

<br/>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/tasks-dark.png" />
  <img src="docs/screenshots/tasks-light.png" width="900" alt="AgentDeck Tasks Workbench: live activity stream, PR-style diff review, and dual-agent telemetry" />
</picture>

</div>

---

## Is AgentDeck for you?

If you use **Google Antigravity** as your daily IDE while also paying for a **ChatGPT / Codex plan**, running **[Magpie](https://github.com/yetone/magpie)** for free/multi-account gateways, or holding **OpenRouter / DeepSeek / Ollama** endpoints — AgentDeck connects them into one seamless local workflow:

- **Smart work split**: Small single-file tweaks, DB queries, builds, and Git ops stay instant inside Antigravity. Multi-file refactors, heavy SQL/logic edits, and independent cross-model audits dispatch cleanly to external workers.
- **Visual diff & 1-file rollback**: Every work order streams live steps and PR-style diffs. Don't like one edited file? Restore just that single file to its pre-run snapshot in one click — no destructive `git reset`.
- **Zero lock-in to any subscription**: Mix official Codex accounts (Plus / Pro / Team / API), Magpie free/paid channels, or any OpenAI-compatible gateway. When your primary quota hits 100%, AgentDeck can fail over automatically to free channels.
- **Zero chat-token overhead**: Dashboard polling, diff loading, rollback, and live quota checks all travel over MCP `app-only` channels — burning **zero** conversation context tokens.

> **Honest scope**: If you only use Antigravity by itself and have no Codex subscription, Magpie gateway, or extra API keys, you don't need AgentDeck.

---

## Install in 30 seconds

### Option A · One-Prompt Safe Install (Recommended)

Paste this directly into your **Google Antigravity** chat. Your agent verifies prerequisites, builds and smoke-tests everything first, and installs cleanly without touching your existing config or history:

```text
Please install the AgentDeck plugin from https://github.com/BigBlueBaby/agent-deck:
1. Verify local Node.js (>= 22.5.0) and git first; if missing, stop and tell me how to upgrade.
2. Shallow-clone the repo into a temp directory and run `npm install`, `npm run build:ui`, and `npm run test:smoke`; stop immediately if any step fails.
3. Run `npm run install:local` to install into `~/.gemini/config/plugins/agent-deck` (preserving existing config and SQLite history under `~/.gemini/antigravity/plugin_data/agent-deck`), then delete the temp directory.
4. Keep the bundled `rules/AGENTS.md` for smart auto-dispatch (active while enabled, cleanly gone when disabled). [If I prefer manual on-demand dispatch only, switch it to manual mode.]
5. If `agy` CLI is available, run `agy plugin validate ~/.gemini/config/plugins/agent-deck --strict` and report the install path and detected `codex` CLI status.
```

> Future upgrades happen right inside the plugin: click the version pill in the bottom-left corner and hit **Upgrade Now** — with automatic mirror fallback when GitHub is slow, strict SHA-256 verification, and zero data loss.

<details>
<summary><strong>Option B · Manual CLI Install (Developers / Contributors)</strong></summary>

```bash
git clone https://github.com/BigBlueBaby/agent-deck.git
cd agent-deck
npm install
npm run build:ui
npm run install:local
```

</details>

---

## How it works in daily chat

**1. Scan your local engines (30s)**  
Open **AgentDeck** in Antigravity (or say `"Open AgentDeck"`), switch to **Agents & Setup**, click **Scan local environment**, and toggle the Codex account, Magpie models, or custom gateways you want to use.

**2. Chat normally — or invoke explicitly anytime**  
With the plugin enabled, Antigravity automatically splits heavy coding/review tasks, pops open the live AgentDeck workbench, and appends a 1-line status footer. You can also ask directly:
- `"Use AgentDeck to refactor these 5 files in src/auth and show me live diffs"`
- `"Run an independent read-only security audit on my uncommitted changes via AgentDeck"`
- `"Use AgentDeck's free channel to add unit tests for src/utils"`

**3. Follow the Execution Timeline, inspect diffs & close cleanly**  
Trace every worker milestone, elapsed offset, and highlighted round summary on the vertical **Timeline**, review color-coded diffs, revert any individual file in one click, and let Antigravity verify tests and close the work order cleanly.

---

## Highlights

### Live Remaining Quotas & Dynamic Routing

Opening **Routing & Quotas** refreshes your live Codex 5h & 7d remaining quotas (dual SVG ring gauges with a 1-click **Remaining / Used** toggle and exact reset clocks). Pick between **Burst**, **Balanced**, and **Free-Only** modes — powered by [Parallax](https://parallax.zzz.sd/) Pareto scoring intersected strictly with your enabled models.

<p align="center">
  <img src="docs/screenshots/routing-light.png" width="880" alt="Routing & Quotas: dual SVG remaining quota rings, 3 modes, and Parallax matrix" />
</p>

### Clutter-Free Hover Guidance & 1-Click In-Plugin Self-Upgrade

Clean, minimal settings with zero intrusive `?` badges — simply hover any toggle, protocol choice, or preset for practical plain-language advice. Built-in rate-limit-free update checks let you **upgrade directly inside the plugin in one click** — automatically falling back to fast GitHub mirrors when direct access is slow, enforcing strict `SHA-256` verification, and preserving all local configs and SQLite history.

<table>
<tr>
<td width="50%">
  <img src="docs/screenshots/setup-light.png" alt="Agents & Setup" />
</td>
<td width="50%">
  <img src="docs/screenshots/update-modal.png" alt="Built-in Update Checker Modal" />
</td>
</tr>
</table>

---

## Architecture

Cleanly decoupled into **`Adapter` + `Provider` + `Guardrail`** layers. Adding a new CLI runner (Claude Code, OpenCode, Aider) takes ~50 lines by extending [`BaseAdapter`](src/adapters/base_adapter.mjs) — see [CONTRIBUTING.md](CONTRIBUTING.md).

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture-en-dark.svg" />
    <img src="docs/assets/architecture-en-light.svg" width="900" alt="AgentDeck Architecture: Antigravity orchestrates through AgentDeck local MCP server and BaseAdapter to Codex, Magpie, and OpenAI-compatible gateways while driving the zero-token MCP App UI" />
  </picture>
</p>

---

## FAQ

<details>
<summary><strong>Can I use AgentDeck without a paid ChatGPT / Codex subscription?</strong></summary>

Yes. Turn off **Enable official Codex account** in **Agents & Setup**, select Magpie free models or add any OpenAI-compatible gateway (OpenRouter, DeepSeek, OneAPI, local Ollama), and switch to **Free-Only** or your preferred mode.

</details>

<details>
<summary><strong>Does it modify my global Antigravity rules?</strong></summary>

No. Routing rules live strictly inside the plugin's own `rules/AGENTS.md` — active while AgentDeck is enabled, cleanly gone the moment you disable or uninstall it.

</details>

<details>
<summary><strong>What if a worker edits the wrong file?</strong></summary>

Every work order enforces `allowedPaths` allowlists and captures pre-run snapshots. Flagged out-of-scope edits or potential secret leaks are highlighted immediately, and any single file can be restored with **Revert file**.

</details>

<details>
<summary><strong>Where are my API keys and history stored?</strong></summary>

100% locally under `~/.gemini/antigravity/plugin_data/agent-deck/` with zero cloud telemetry. Keys are masked before ever reaching the UI.

</details>

---

## Changelog & Star History

- Full bilingual release history: [**CHANGELOG.md**](CHANGELOG.md) · [**GitHub Releases**](https://github.com/BigBlueBaby/agent-deck/releases)
- If AgentDeck helps you get more out of your subscriptions and agent workflow, a Star means a lot!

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
