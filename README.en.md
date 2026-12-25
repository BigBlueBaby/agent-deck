<div align="center">

<img src="assets/logo.svg?v=2.5.1" width="92" height="92" alt="AgentDeck Logo" />

# AgentDeck

### Let Antigravity lead. Dispatch heavy coding & blind reviews to Codex and your free model pools.

**Antigravity plans, queries databases, builds, and verifies — while Codex CLI, Magpie, or any OpenAI-compatible gateway runs multi-file edits and independent audits asynchronously.**<br/>
Follow every milestone on a structured timeline, review PR-style diffs with 1-click single-file rollback, and monitor live 5h/7d remaining quotas so no subscription or free pool goes to waste.

<p>
  <a href="https://github.com/BigBlueBaby/agent-deck/releases/latest"><img src="https://img.shields.io/github/v/release/BigBlueBaby/agent-deck?style=flat&color=18181b" alt="Latest Release" /></a>
  <a href="https://github.com/BigBlueBaby/agent-deck/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/BigBlueBaby/agent-deck/ci.yml?label=CI&style=flat" alt="CI Status" /></a>
  <a href="https://github.com/BigBlueBaby/agent-deck/stargazers"><img src="https://img.shields.io/github/stars/BigBlueBaby/agent-deck?style=flat&color=18181b" alt="GitHub Stars" /></a>
  <img src="https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-2563eb?style=flat" alt="Cross Platform" />
  <img src="https://img.shields.io/badge/Node.js-%3E%3D22.5-16a34a?style=flat" alt="Node >= 22.5" />
  <a href="https://linux.do/t/topic/3257388"><img src="https://img.shields.io/badge/LINUX%20DO-Community-f59e0b?style=flat&logo=linux&logoColor=white" alt="LINUX DO Community" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/MIT-64748b?style=flat" alt="MIT License" /></a>
</p>

<p>
  <a href="README.md">简体中文</a> ·
  <strong>English</strong> ·
  <a href="#install-in-30-seconds">Quick Install</a> ·
  <a href="#highlights">Highlights</a> ·
  <a href="#how-it-works-in-daily-chat">3-Step Usage</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="https://github.com/BigBlueBaby/agent-deck/discussions">Discussions</a> ·
  <a href="https://github.com/BigBlueBaby/agent-deck/issues">Issues</a>
</p>

<br/>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/en/tasks-dark.png?v=2.5.1" />
  <img src="docs/screenshots/en/tasks-light.png?v=2.5.1" width="900" alt="AgentDeck Tasks Workbench: live activity stream, progress tracker, and dual-agent telemetry (Light & Dark adaptive)" />
</picture>

</div>

---

## Why AgentDeck?

If you use **Google Antigravity** as your daily IDE while also paying for a **ChatGPT / Codex subscription**, running **[Magpie](https://github.com/yetone/magpie)** for free/multi-account gateways, or holding **OpenRouter / DeepSeek / Ollama** endpoints — AgentDeck unites them inside Antigravity with zero window switching:

| Daily friction | How AgentDeck solves it |
| :--- | :--- |
| Small edits should stay instant, while big refactors waste idle subscriptions | **Value-driven auto-dispatch**: Quick tweaks, DB queries, builds, and Git stay instant in Antigravity; multi-file edits, heavy refactors, and blind reviews dispatch asynchronously |
| External workers edit multiple files and you worry about bad changes | **PR-style diffs + 1-click single-file rollback**: Inspect color-coded diffs with path allowlist warnings and restore any single file to its pre-run snapshot — no destructive `git reset` |
| Long worker chats make it hard to tell what actually happened | **Structured Execution Timeline**: Automatically labels Dispatch, Inspection, Implementation, Self-Check, highlighted Round Summary, and Follow-up steps with elapsed offsets (`+2m`) |
| Hard to track remaining 5h/7d quotas or switch when a plan runs out | **Dual-ring live quotas & auto-failover**: Live 5h/7d remaining rings with reset times, Burst / Balanced / Free-Only modes, and automatic failover to free pools |
| Will keeping a live dashboard open burn my chat context tokens? | **Zero chat-token overhead**: Polling, diffs, rollbacks, and quota refreshes travel strictly over MCP `app-only` local channels |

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

> **Effortless future upgrades**: Click the version badge in the bottom-left corner and hit **Upgrade Now** — automatic fast mirror fallback, strict SHA-256 verification, and zero data loss.  
> **Note**: For first-time installation, always use the clone + `npm install` flow above rather than extracting the GitHub Release `.tar.gz` archive (which omits `node_modules` for lightweight in-plugin upgrades).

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

## Highlights

### 1. Live PR-Style Diff Review & 1-Click Single-File Rollback

Watch modified files and **live hot-refreshing color-coded diffs while a worker is still running**, complete with path allowlist and secret-leak warnings. Once the round finishes, click **Revert file** on any individual file to restore its pre-run snapshot instantly without touching the rest of your working tree.

<p align="center">
  <img src="docs/screenshots/en/diff-light.png?v=2.5.1" width="900" alt="PR-style diff viewer with 1-click single-file safe rollback" />
</p>

### 2. Structured Execution Timeline

Track every worker step on a clean vertical timeline instead of noisy chat bubbles. AgentDeck automatically identifies **Dispatch, Inspection, Implementation, Self-Check, highlighted Round Summary, and Follow-up** stages with elapsed offsets (`+2m`, `+5m`), quick filters, and 1-click copy.

<p align="center">
  <img src="docs/screenshots/en/timeline-light.png?v=2.5.1" width="900" alt="Structured Execution Timeline showing milestone stages, elapsed offsets, and highlighted summaries" />
</p>

### 3. Live Dual-Ring Quotas, Transparent Routing Preview & Per-Slot Pinning

Opening **Routing & Quotas** refreshes your live Codex 5h & 7d remaining quotas (dual SVG rings with a 1-click **Remaining / Used** toggle and exact reset clocks). Switch between **Burst**, **Balanced** (with inline configurable remaining-quota downgrade thresholds), and **Free-Only** while seeing a live **Next-Task Routing Preview** (Standard, Complex L3, Routine) before you dispatch. Hover any mode or slot in the **Parallax Model Matrix** for plain-language rules, or pin individual slots to a specific model & effort while keeping automatic fallback intact.

<p align="center">
  <img src="docs/screenshots/en/routing-light.png?v=2.5.1" width="900" alt="Routing & Quotas: dual SVG remaining quota rings, 3 routing modes, and Parallax matrix" />
</p>

### 4. Multi-Provider Setup, Read-Only Codex Diagnostics & 1-Click Self-Upgrade

Scan local Codex CLI, Magpie gateways (pick free/paid models per provider), and any OpenAI-compatible endpoint in one click. The **Codex CLI** card displays read-only **CODEX_HOME source, account sign-in status, and quota reading diagnostics** (zero token/key exposure) with a clear troubleshooting hint whenever something is misconfigured. Rate-limit-free update checks let you upgrade right inside the plugin with automatic mirror failover, strict SHA-256 verification, and automatic rollback on write failure.

<p align="center">
  <img src="docs/screenshots/en/setup-light.png?v=2.5.1" width="900" alt="Agents & Setup: Codex CLI, Magpie local gateway model picker, and OpenAI-compatible providers" />
</p>

<p align="center">
  <img src="docs/screenshots/en/update-modal.png?v=2.5.1" width="900" alt="Built-in update checker and 1-click in-plugin self-upgrade progress bar" />
</p>

---

## How it works in daily chat

1. **Scan your local engines (30s)**  
   Open **AgentDeck** in Antigravity (or say `"Open AgentDeck"`), switch to **Agents & Setup**, click **Scan local environment**, and toggle the Codex account, Magpie models, or custom gateways you want to use.
2. **Chat normally — or invoke explicitly anytime**  
   With the plugin enabled, Antigravity automatically splits heavy coding/review tasks, pops open the live workbench, and appends a 1-line status footer. You can also ask directly:
   - `"Use AgentDeck to refactor these 5 files in src/auth and show me live diffs"`
   - `"Run an independent read-only security audit on my uncommitted changes via AgentDeck"`
   - `"Use AgentDeck's free channel to add unit tests for src/utils"`
3. **Trace the Timeline, review diffs & close cleanly**  
   Follow progress on the **Timeline**, inspect diffs or revert any individual file in one click, and let Antigravity run final checks and close the work order cleanly.

---

## Architecture

Cleanly decoupled into **`Adapter` + `Provider` + `Guardrail`** layers. Adding a new CLI runner (Claude Code, OpenCode, Aider) takes ~50 lines by extending [`BaseAdapter`](src/adapters/base_adapter.mjs) — see [CONTRIBUTING.md](CONTRIBUTING.md).

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture-en-dark.svg?v=2.5.1" />
    <img src="docs/assets/architecture-en-light.svg?v=2.5.1" width="900" alt="AgentDeck Architecture: Antigravity orchestrates through AgentDeck local MCP server and BaseAdapter to Codex, Magpie, and OpenAI-compatible gateways while driving the zero-token MCP App UI" />
  </picture>
</p>

---

## FAQ

<details>
<summary><strong>How do I verify whether AgentDeck is active in 30 seconds (read-only)?</strong></summary>

1. After installing or upgrading, open **Plugins → AgentDeck "⋮" → Disable → Enable** (or restart Antigravity) and start a **new chat**.
2. Ask Antigravity **`Check AgentDeck plugin status`** — it runs a strictly read-only check (no file edits, no work orders) covering plugin rules, MCP & `deck_dispatch`, Node (`>= 22.5`), SQLite, and enabled channels. You can also view the compact **Plugin & MCP** status right at the top of **Agents & Setup**.
3. When active, coding/review replies end with a 1-line status footer distinguishing **Dispatched**, **Direct (handled by Antigravity)**, **Manual-only mode**, and **MCP unavailable**.

</details>

<details>
<summary><strong>Can I use AgentDeck without a paid ChatGPT / Codex subscription?</strong></summary>

Yes. Turn off **Enable official Codex account** in **Agents & Setup**, select Magpie free models or add any OpenAI-compatible gateway (OpenRouter, DeepSeek, OneAPI, local Ollama), and switch to **Free-Only** or your preferred mode. (`@openai/codex` CLI is still used locally as the execution runner — no paid login required.)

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
<summary><strong>Windows fails with <code>helper_sandbox_lock</code> / <code>.sandbox-bin</code> Access Denied — how do I fix it?</strong></summary>

This is a known OpenAI Codex CLI Windows sandbox initialization issue where the NTFS ACL/ownership on `%USERPROFILE%\.codex\.sandbox-bin` gets locked (for example after an interrupted app update), so restarting Antigravity alone will not clear it. Two safe fixes that preserve workspace sandboxing:

1. **Recommended (repair `.sandbox-bin` permissions)**: Close any Codex desktop app and lingering `codex.exe` / `node_repl.exe` processes, then run **PowerShell as Administrator**:
   ```powershell
   $dir = "$env:USERPROFILE\.codex\.sandbox-bin"
   $account = "$env:COMPUTERNAME\$env:USERNAME"
   takeown /F "$dir" /R /D Y
   icacls "$dir" /grant:r "$($account):(OI)(CI)F" /T
   ```
2. **Quick fallback (switch to unelevated Windows sandbox)**: Add this to `%USERPROFILE%\.codex\config.toml`:
   ```toml
   [windows]
   sandbox = "unelevated"
   ```

Verify with `codex exec --skip-git-repo-check -s workspace-write "reply ok only"` in a regular terminal, then start a **fresh Antigravity chat** to test dispatching again.

</details>

<details>
<summary><strong>Why did a background Codex worker get blocked calling an external MCP tool ("requires approval" / <code>approval=never</code>)?</strong></summary>

AgentDeck launches background workers non-interactively (`codex exec -c approval_policy="never"`), so Codex safely blocks external MCP tools that require interactive confirmation. Two clean solutions:

1. **Recommended**: Let interactive **Antigravity** fetch external MCP data (databases, docs, APIs) first and pass the verified summary in the work-order brief, keeping background workers focused on scoped code edits and reviews.
2. **If a background worker must call a trusted read-only MCP tool directly**: Pre-approve that specific tool (or read-only server) in `~/.codex/config.toml` (avoid blanket approval on write/delete production tools):

```toml
# Option 1: Pre-approve a single trusted tool (recommended)
[mcp_servers.your_mcp_name.tools.your_tool_name]
approval_mode = "approve"

# Option 2: Pre-approve an entire trusted read-only MCP server
[mcp_servers.your_mcp_name]
default_tools_approval_mode = "approve"
```

</details>

<details>
<summary><strong>Where are my API keys and history stored?</strong></summary>

100% locally under `~/.gemini/antigravity/plugin_data/agent-deck/` with zero cloud telemetry. Keys are masked before ever reaching the UI, and the bundled frontend makes zero external requests.

</details>

---

## Changelog & Star History

- Full bilingual release history: [**CHANGELOG.md**](CHANGELOG.md) · [**GitHub Releases**](https://github.com/BigBlueBaby/agent-deck/releases)
- Community & feedback: [**GitHub Discussions**](https://github.com/BigBlueBaby/agent-deck/discussions) · [**LINUX DO Thread**](https://linux.do/t/topic/3257388) · [**GitHub Issues**](https://github.com/BigBlueBaby/agent-deck/issues)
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
