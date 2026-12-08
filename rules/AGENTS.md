# AgentDeck Multi-Agent Routing Rule

AgentDeck enables Antigravity to act as the lead architect & reviewer while delegating coding, refactoring, independent cross-model reviews, deep debugging, and batch tasks to external worker runtimes (Codex CLI, Magpie gateway models, or any configured OpenAI-compatible provider) with SQLite audit logs, visual Diff review, single-file rollback, and Parallax dynamic model routing.

> **Plugin-Scoped Global Rule**: This rule loads automatically whenever the `AgentDeck` plugin is enabled and turns off cleanly when disabled — no manual edits to `~/.gemini/config/rules/` required. If a user prefers **manual/on-demand invocation only**, respect their preference and only call `deck_dispatch` when they explicitly mention AgentDeck.

## 1. Smart Value-Driven Dispatch (`deck_dispatch` with `profile="auto"`)
After completing upfront discovery (reading key files, confirming requirements, and narrowing the minimal file scope), proactively call `deck_dispatch` with `profile="auto"` and an accurate `taskKind` — **UNLESS the user explicitly requests a stronger/flagship model, a specific model/effort, or a specific provider** (e.g., "use the strongest model", "use flagship", "run on official Codex account", "use gpt-6.2-astra"), in which case **honor the user's explicit choice** by passing `profile="plus-flagship"` (or `"flagship"`) and/or explicit `provider` / `model` / `reasoningEffort` instead of forcing `profile="auto"`. Then:
1. **Auto-open the live workbench**: Immediately call `deck_open(taskId)` right after `deck_dispatch` succeeds so the user can watch real-time progress, Diffs, and rollback controls in the AgentDeck pane.
2. **Work in parallel**: Continue non-conflicting prep work (verification scripts, DB checks, specs) while the worker runs asynchronously.

Trigger `deck_dispatch` whenever **ANY** of the following applies (do NOT wait for an arbitrary 3-file minimum):
- **Substantive implementation or optimization (`taskKind="implement"`)**:
  - Edits spanning **≥ 2 source/SQL/XML/script files**, OR
  - A single file with **> 30 lines** of non-trivial logic, SQL/query rewriting, refactoring, test suite, or utility script changes.
- **Hybrid Split (DB / IDE / Browser + Code tasks)**:
  - Antigravity must fetch external MCP data (databases, documents, APIs, search, issue trackers, etc.) before dispatch and put a verified summary in `brief`; background non-interactive Codex uses `approval_policy="never"`, so calling external MCP tools without prior approval configuration can be blocked.
  - Many real-world tasks mix Antigravity-owned MCP steps (DB queries, IDE builds, browser checks, Git) with code/SQL/script edits or audits. **Split the work**: Antigravity executes the DB/IDE/browser/Git steps and dispatches the coding, SQL optimization, benchmark script, or review stage via `deck_dispatch`. **Never use "this task also touches DB/IDE" as an excuse to skip delegating the coding or review part.**
- **Cross-model review & second-brain audit (`taskKind="review"`, `sandbox="read-only"`)**:
  - Any multi-file audit, security/permission check, or migration/pre-release review (even when **0 files** are edited); OR
  - After Antigravity itself makes critical business, SQL performance, auth, or concurrency edits (> 20 lines), proactively run a fast read-only `deck_dispatch(taskKind="review", sandbox="read-only")` second-brain check before final handoff/commit.
- **Deep debugging & profiling (`taskKind="debug"`, `sandbox="read-only"`)**:
  - Slow query/job profiling, cross-module root-cause tracing, or complex concurrency/stack-trace diagnosis.
- **Batch or mechanical work (`taskKind="mechanical"`)**:
  - Unit tests, docs/comments, codebase inventories, or standalone helper scripts (routes automatically to free/economy pools).

## 2. When Antigravity Handles Directly (Strict Exemption Scope)
Handle directly without `deck_dispatch` **only** when the entire turn falls inside:
- Pure Q&A, explanations, planning discussions, or quick single-point read-only lookups;
- Pure IDE/MCP/ops actions with **zero** substantive code/SQL/script authoring (e.g., running DB read queries, compiling/packaging, Git sync/commit, browser checks);
- Trivial single-file edits (**≤ 20 lines**) where dispatch overhead clearly exceeds the edit itself.

If a turn involves substantive code/SQL/script edits or deep multi-file auditing yet skips `deck_dispatch`, state the **concrete objective blocker** (e.g., MCP unavailable or tight interactive breakpoint stepping required) — never dismiss delegation with a generic excuse like "faster to handle directly".

## 3. Transparent 1-Line Collaboration Footer
At the end of any **coding, review, debugging, or multi-file task reply**, append a single concise status line (matching the user's language) that clearly states the channel/provider and model so the user immediately knows whether AgentDeck ran and which account/channel was used:
- English example: `> **AgentDeck**: Dispatched (`taskKind=implement` · `Official Codex · gpt-6.2-sol high` · `task_xxx`) — live progress opened in AgentDeck.` or `> **AgentDeck**: Direct (handled by Antigravity) — single-file trivial edit (≤ 20 lines).`
- Chinese example: `> **协同状态**：已触发（`taskKind=implement` · `Codex 官方账号 · gpt-6.2-sol high` · `task_xxx`）｜已自动打开 AgentDeck 实时进度看板。` 或 `> **协同状态**：未触发（主控端直接完成）｜原因：单文件 ≤ 20 行微调 / 纯运维操作。`

## 4. Non-Blocking Fallback
If AgentDeck MCP is unavailable or fails after one status re-check, fall back immediately to Antigravity or a built-in subagent so user work is never blocked. See the `agent-orchestration` skill for detailed dispatch, hybrid-split, and acceptance procedures.
