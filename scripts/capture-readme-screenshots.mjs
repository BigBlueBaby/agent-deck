/**
 * 在本地 MCP App 宿主中渲染已构建的工作台，生成双语 README 的 2x PNG。
 * 截图场景使用独立工单和用量样例，所有宿主响应均来自内存。
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { listGuardrailPresets } from "../src/guardrails/presets.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const appPath = "/dist/workbench.html";
const outputRoot = path.join(root, "docs", "screenshots");
// 尺寸以 CSS 像素计，实际 PNG 的宽高均由 CDP 放大两倍。
const frame = { width: 1360, minHeight: 840, gutter: 28, titleHeight: 38, scale: 2 };
const locales = { zh: "zh-CN", en: "en" };
const scenes = [
  { name: "tasks-light", view: "tasks" },
  { name: "tasks-dark", view: "tasks", theme: "dark" },
  { name: "diff-light", view: "tasks", tab: "changes" },
  { name: "timeline-light", view: "tasks", tab: "conversation" },
  { name: "routing-light", view: "routing" },
  { name: "setup-light", view: "setup" },
  { name: "update-modal", view: "tasks", update: true },
];

// v2.4.1 的 Windows 更新修复实录，节选替换循环以便在一屏内读完整段。
const updaterDiff = [
  "@@ -467,9 +517,7 @@ async function replaceRelease(root, staging, backup, report, checkGit) {",
  "     checkGit(root);",
  "-    for (const item of entries) {",
  "-      if (fs.lstatSync(item.saved, { throwIfNoEntry: false })) {",
  "-        fs.renameSync(item.live, item.original);",
  "-        item.moved = true;",
  "-      }",
  "-      fs.renameSync(item.incoming, item.live);",
  "-      item.published = true;",
  "+    for (const relative of staged) {",
  "+      const live = path.join(root, relative);",
  "+      fs.mkdirSync(path.dirname(live), { recursive: true });",
  "+      modified.push({ relative, existed: previous.has(relative) });",
  "+      await copyFileWithRetry(path.join(staging, relative), live);",
  "     }",
].join("\n");

const copy = {
  "zh-CN": {
    title: "修复 Windows 下插件更新失败",
    otherTitles: ["核对工单与用量账本的额度口径", "优化深色模式下的更新提示"],
    conclusion: "升级改为逐个文件写入。已验证目录被占用时也能升级，写入失败可恢复到原版本。",
    accepted: "验收通过。Windows 宿主保持运行时，可以完成升级，原配置和工单记录均完整保留。",
    brief: "复现 Windows 保持宿主运行时的更新故障，验证新的写入方式能保留配置与工单。\n\n只修改更新器。升级失败后应能继续使用原版本。",
    survey: "定位到宿主仍持有插件目录句柄，替换整个目录时会被 Windows 拒绝。",
    implement: "实现逐文件备份与写入，为短暂占用增加重试。",
    check: "验证插件目录保持打开时仍能更新，原有配置与工单记录可继续读取。",
    first: "目录占用时升级已可完成，逐文件备份就绪，等待验收。",
    feedback: "请补测写入到一半的情况，确认已覆盖的文件也能恢复。",
    second: "已模拟中途写入失败，确认已覆盖文件恢复，新写入文件清理完成。",
    events: ["启动 Codex 执行器，开始检查更新流程。", "定位到更新器的目录替换步骤。", "更新 `src/core/updater.mjs`，支持逐文件备份和写入。", "目录占用场景通过，升级后可正常读取本地配置。", "恢复检查通过，原版本可继续运行。", "第 2 轮已提交，等待验收。"],
    routingReason: "均衡模式 · Parallax 选模",
    policyReasons: ["复杂任务优先", "能力与用量均衡", "疑难问题补强", "轻量任务节省额度", "命中免费池"],
    mirror: "加速镜像",
  },
  en: {
    title: "Fix plugin updates on Windows",
    otherTitles: ["Align task and ledger usage totals", "Improve dark-mode update notices"],
    conclusion: "Updates now write one file at a time. Tested with the plugin folder open and verified recovery after a write failure.",
    accepted: "Accepted. The update completes while the Windows host is running, and settings and task history remain intact.",
    brief: "Reproduce the Windows update issue while the host is running and confirm that both settings and tasks survive.\n\nLimit changes to the updater. The original version must still work after a failed update.",
    survey: "Found an open directory handle in the host. Windows was blocking the directory swap.",
    implement: "Implemented per-file backup and writes, with brief retries for locked files.",
    check: "Verified the update while the plugin folder was open. Settings and task history remained readable.",
    first: "The update now completes with the directory open. Per-file backups are ready for review.",
    feedback: "Please force a write error mid-update and check that overwritten files are restored.",
    second: "Forced a mid-update write error, confirmed overwritten files were restored, and checked that new files were removed.",
    events: ["Started Codex and opened the update flow.", "Located the directory swap in the updater.", "Updated `src/core/updater.mjs` to back up and write files individually.", "Passed the open-folder check and read back the original settings.", "Verified recovery. The previous version starts normally.", "Submitted round 2 for review."],
    routingReason: "Balanced mode · Parallax selection",
    policyReasons: ["Complex work", "Balanced quality and usage", "Extra reasoning when needed", "Lower usage for light work", "Available on the free channel"],
    mirror: "a download mirror",
  },
};

/** 读取发版日志中的当前版本与上一条已发布版本，按语言截取真实说明。 */
function readRelease(version) {
  const changelog = fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf8").replaceAll("\r\n", "\n");
  const headings = [...changelog.matchAll(/^## \[v([^\]]+)\] - (\d{4}-\d{2}-\d{2})[ \t]*$/gm)];
  const index = headings.findIndex((entry) => entry[1] === version);
  assert.ok(index >= 0 && headings[index + 1], `CHANGELOG.md 缺少 v${version} 或其上一版本的记录`);
  const current = headings[index];
  const previous = headings[index + 1];
  const section = changelog.slice(current.index + current[0].length, previous.index).replace(/\n---\s*$/, "");
  const notes = section.match(/^### 中文更新说明\s*\n([\s\S]*?)^### English Release Notes\s*\n([\s\S]*)$/m);
  assert.ok(notes?.[1].trim() && notes[2].trim(), `CHANGELOG.md 缺少 v${version} 的中英文说明`);
  return { previousVersion: previous[1], publishedAt: current[2], notes: { "zh-CN": notes[1].trim(), en: notes[2].trim() } };
}

/** 构造本地协议用的示例工单。执行脉络展示已验收状态，改动页展示允许回滚的待验收状态。 */
function buildDemo(locale, scene, version, release) {
  const words = copy[locale];
  const now = Date.now();
  const at = (minutesAgo) => new Date(now - minutesAgo * 60_000).toISOString();
  const accepted = scene.tab === "conversation";
  const task = {
    id: "windows-update", title: words.title, status: accepted ? "done" : "reviewing",
    tier: "L2", adapter: "codex", provider: "codex-plus", model: "gpt-6.2-sol", reasoningEffort: "high",
    taskKind: "implement", sandbox: "workspace-write", repoPath: "/workspace/agent-deck", branchName: "fix/windows-update",
    currentRound: 2, maxRounds: 2, routingReason: words.routingReason, lastSummary: accepted ? words.accepted : words.conclusion,
    createdAt: at(23), updatedAt: at(1), finishedAt: accepted ? at(1) : "",
  };
  // 先派单，再记录第 1 轮进展、返工反馈和第 2 轮交卷。验收节点由生产 UI 根据工单状态生成。
  const messages = [
    [1, "orchestrator", "brief", words.brief, 23],
    [1, "worker", "message", words.survey, 21],
    [1, "worker", "message", words.implement, 17],
    [1, "worker", "message", words.check, 13],
    [1, "worker", "message", words.first, 12],
    [2, "orchestrator", "feedback", words.feedback, 9],
    [2, "worker", "message", words.second, 3],
  ].map(([round, sender, kind, content, time], index) => ({ id: index + 1, round, sender, kind, content, createdAt: at(time) }));
  const events = ["spawn", "agent_message", "file_change", "agent_message", "agent_message", "turn.completed"]
    .map((eventType, index) => ({
      id: index + 1, round: index < 4 ? 1 : 2, eventType, summary: words.events[index], createdAt: at([22, 21, 17, 13, 4, 3][index]),
    }));
  // 行数、右侧检查器和账本统一使用同一份 Diff 与用量数据。
  const filePath = "src/core/updater.mjs";
  const fileChange = {
    id: "updater", filePath, round: 1, changeType: "modified", hasSnapshot: true, preExists: true,
    warnings: [], outOfScope: false, localOnlyArtifact: false, reverted: false,
    addedLines: updaterDiff.split("\n+").length - 1, removedLines: updaterDiff.split("\n-").length - 1,
  };
  const usage = {
    model: task.model, reasoningEffort: task.reasoningEffort, engine: task.provider,
    inputTokens: 186_400, cachedInputTokens: 152_000, outputTokens: 6_480, primaryQuotaDelta: 6, secondaryQuotaDelta: 2,
  };
  const recent = [
    { round: 2, createdAt: at(3), inputTokens: 60_400, cachedInputTokens: 48_000, outputTokens: 2_080, primaryQuotaDelta: 2, secondaryQuotaDelta: 1 },
    { round: 1, createdAt: at(12), inputTokens: 126_000, cachedInputTokens: 104_000, outputTokens: 4_400, primaryQuotaDelta: 4, secondaryQuotaDelta: 1 },
  ].map((run) => ({ ...usage, taskId: task.id, taskTitle: task.title, ...run }));
  const magpieModel = "auto/deepseek-v4.1-flash";
  const slots = [
    ["plusFlagship", "gpt-6.2-astra", "high", 60.1, 2.07, 20.1],
    ["plusPrimary", task.model, "high", 54.9, 0.56, 12.3],
    ["plusBoost", task.model, "xhigh", 55.7, 0.65, 39.8],
    ["plusEco", task.model, "medium", 52.7, 0.41, 3.9],
    ["freeFast", magpieModel, "max", 32.6, 0, 1.3],
  ].map(([key, model, reasoningEffort, intelligence, costPerTask, latency], index) => [key, {
    model, reasoningEffort, intelligence, costPerTask, latency, reason: words.policyReasons[index],
    provider: key === "freeFast" ? "magpie" : task.provider, isFreeChannel: key === "freeFast",
  }]);
  const magpieUrl = "http://127.0.0.1:3425/v1";
  const snapshot = {
    // 更新弹框的左侧版本来自宿主已安装版本，其他画面直接使用 package.json 版本。
    appVersion: scene.update ? release.previousVersion : version,
    pluginHealth: {
      version, mcpConnected: true, dispatchAvailable: true, nodeVersion: "22.14.0", nodeSupported: true,
      rulesPresent: true, rulesMode: "auto", dataDirReady: true,
      readyChannels: ["codex-plus", "magpie", "custom"], issueCode: "",
    },
    generatedAt: at(0), selectedTaskId: task.id, selectedTask: task,
    tasks: [task, ...words.otherTitles.map((title, index) => ({
      id: `review-${index + 1}`, title, status: "done", model: index ? magpieModel : task.model,
      updatedAt: at(95 + index * 65),
    }))],
    messages, events, fileChanges: [fileChange],
    selectedTaskMetrics: {
      antigravity: { model: "Gemini", turns: 8, toolCalls: 21, inputTokens: 70_200, cachedInputTokens: 52_900, outputTokens: 7_100 },
      codex: {
        model: task.model, turns: 12, toolCalls: 28, inputTokens: usage.inputTokens, cachedInputTokens: usage.cachedInputTokens,
        outputTokens: usage.outputTokens, primaryDelta: usage.primaryQuotaDelta, secondaryDelta: usage.secondaryQuotaDelta,
      },
    },
    // 宿主上报的是已使用百分比，工作台默认展示剩余值。
    quotaOverview: {
      codex: {
        planType: "plus", source: "live", capturedAt: at(0),
        primary: { usedPercent: 26, windowMinutes: 300, resetsAt: Math.floor(now / 1000) + 12_600 },
        secondary: { usedPercent: 14, windowMinutes: 10080, resetsAt: Math.floor(now / 1000) + 432_000 },
      },
      antigravity: {
        primary: { windowMinutes: 300, tasks: 3, inputTokens: 192_500, outputTokens: 18_400 },
        secondary: { windowMinutes: 10080, tasks: 11, inputTokens: 740_800, outputTokens: 68_200 },
      },
    },
    usage: {
      byModelEffort: [{ ...usage, runs: recent.length }],
      recent,
    },
    modelPolicy: {
      source: "parallax", syncedAt: at(4), slots: Object.fromEntries(slots),
      eligibleModels: [
        { provider: "codex-plus", model: "gpt-6.2-astra", efforts: ["high", "xhigh"], isFreeChannel: false },
        { provider: "codex-plus", model: task.model, efforts: ["medium", "high", "xhigh"], isFreeChannel: false },
        { provider: "magpie", model: magpieModel, efforts: ["max"], isFreeChannel: true },
      ],
    },
    routingPreview: [
      { key: "standard", slot: "plusPrimary", model: task.model, reasoningEffort: "high", provider: "codex-plus", channelKind: "codex-official", reason: "均衡模式默认选型 · plusPrimary" },
      { key: "complex", slot: "plusFlagship", model: "gpt-6.2-astra", reasoningEffort: "high", provider: "codex-plus", channelKind: "codex-official", reason: "复杂任务且配额宽裕（5h 剩余 > 50%，7d 剩余 > 40%） · plusFlagship" },
      { key: "mechanical", slot: "freeFast", model: magpieModel, reasoningEffort: "max", provider: "magpie", channelKind: "magpie-free", reason: "机械任务优先免费 · freeFast" },
    ],
    config: {
      ui: { locale, sidebarWidth: 248, quotaDisplayMode: "remaining", autoCheckUpdates: !scene.update },
      routing: {
        quotaMode: "balanced", activeAdapter: "codex",
        balancedThresholds: { ecoRemainingPercent: 25, freeRemainingPercent: 10 },
        slotOverrides: { plusFlagship: "", plusPrimary: "", plusBoost: "", plusEco: "", freeFast: "" },
      },
      runtimes: { codex: { enabled: true, executablePath: "", codexHome: "" } },
      providers: {
        codexPlus: { enabled: true },
        magpie: { enabled: true, baseUrl: magpieUrl, selectedModels: [magpieModel] },
        custom: [{
          id: "openrouter", name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", wireApi: "chat_completions",
          models: ["deepseek/deepseek-v4"], defaultEffort: "high", enabled: true,
        }],
      },
      guardrails: { activePreset: "generic", customRules: [], disableNestedSubagents: true },
    },
    guardrailPresets: listGuardrailPresets(),
  };
  const environmentStatus = {
    codex: {
      available: true, version: "0.171.0", executablePath: "/usr/local/bin/codex", codexHome: "/workspace/.codex",
      codexHomeSource: "default", authStatus: "chatgpt", modelsCount: 2,
      diagnostics: {
        officialEnabled: true, codexHomeSource: "default", authStatus: "chatgpt",
        quotaSource: "live", planType: "plus", liveStatus: "ok", readyForOfficialAccount: true, issueCode: "",
      },
    },
    claude: { available: false },
    magpie: {
      reachable: true, baseUrl: magpieUrl, totalModels: 3, nextCursor: null,
      groups: [
        { owner: "workbuddy", isFreeOwner: true, models: [
          { id: magpieModel, displayName: "DeepSeek V4.1 Flash", ctx: 1_000_000, efforts: ["max"] },
          { id: "workbuddy/kimi-k3.1-pro", displayName: "Kimi K3.1 Pro", ctx: 1_000_000, efforts: ["high", "max"] },
        ] },
        { owner: "codex", isFreeOwner: false, models: [
          { id: "codex/gpt-6.2-sol", displayName: "GPT-6.2 Sol", ctx: 500_000, efforts: ["medium", "high"], consumesCodexPlus: true },
        ] },
      ],
    },
    custom: [{ id: "openrouter", reachable: true, latencyMs: 112, modelCount: 24 }],
  };
  const updateStatus = {
    currentVersion: release.previousVersion, latestVersion: version, hasUpdate: true, checkedAt: at(0),
    releaseNotes: release.notes[locale], publishedAt: release.publishedAt,
    releaseUrl: `https://github.com/BigBlueBaby/agent-deck/releases/tag/v${version}`,
  };
  return {
    snapshot, environmentStatus, updateStatus,
    diff: { id: fileChange.id, filePath, diffText: updaterDiff },
    download: { phase: "downloading", targetVersion: version, viaSource: words.mirror, receivedBytes: 348_160, totalBytes: 512_000 },
  };
}

/** 浏览器内的宿主入口。握手、首屏、Diff、环境扫描和更新演示均使用工作台的真实 JSON-RPC 协议。 */
function connectDemoHost(appUrl, theme, demo) {
  const iframe = document.getElementById("app-frame");
  const { snapshot, diff, environmentStatus, updateStatus, download } = demo;
  const send = (payload) => iframe.contentWindow.postMessage({ jsonrpc: "2.0", ...payload }, location.origin);
  const tools = {
    ui_get_snapshot: () => snapshot,
    ui_get_file_diff: ({ changeId }) => changeId === diff.id ? diff : null,
    ui_detect_environment: () => ({ ...snapshot, environmentStatus }),
    ui_check_update: () => {
      snapshot.updateStatus = updateStatus;
      return snapshot;
    },
    // 固定到 68%，以便轮询期间仍能捕获同一个下载阶段。
    ui_install_update: ({ targetVersion }) => {
      if (targetVersion !== snapshot.updateStatus?.latestVersion) return null;
      snapshot.updateInstall = download;
      return snapshot;
    },
  };
  window.addEventListener("message", (event) => {
    const msg = event.data;
    if (event.source !== iframe.contentWindow || event.origin !== location.origin || msg?.jsonrpc !== "2.0") return;
    if (msg.method === "ui/initialize") {
      send({ id: msg.id, result: {
        protocolVersion: msg.params.protocolVersion,
        hostInfo: { name: "AgentDeck README", version: "1.0.0" },
        hostCapabilities: { serverTools: {} },
        hostContext: { theme, displayMode: "inline", styles: { variables: {} } },
      } });
    } else if (msg.method === "ui/notifications/initialized") {
      send({ method: "ui/notifications/tool-result", params: { structuredContent: snapshot } });
    } else if (msg.method === "tools/call") {
      const name = msg.params.name;
      const data = Object.hasOwn(tools, name) ? tools[name](msg.params.arguments ?? {}) : null;
      if (data) send({ id: msg.id, result: { structuredContent: data, content: [] } });
      else send({ id: msg.id, error: { code: -32602, message: `Unsupported README action: ${name}` } });
    }
  });
  iframe.src = appUrl;
}

/** 外部画布只负责渐变、窗口和版本标题，iframe 原样加载本地构建产物。 */
function studioHtml(locale, scene, version, demo) {
  const theme = scene.theme ?? "light";
  const payload = JSON.stringify([appPath, theme, demo]).replaceAll("<", "\\u003c");
  return `<!doctype html>
<html lang="${locale}" data-studio-theme="${theme}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>AgentDeck · v${version}</title>
<style>
  * { box-sizing: border-box; }
  html {
    --canvas: radial-gradient(ellipse at 12% 0%, #f7faff 0%, transparent 64%), linear-gradient(142deg, #e9eef6, #cbd8ea);
    --bar: #f7f9fc; --ink: #39495e; --edge: #a2b4cf69; --line: #dbe3ee; --dot: #b5c2d3;
    --shadow: 0 10px 24px #253c6629, 0 2px 5px #253c6620;
    font: 600 12px/1 "Segoe UI", system-ui, sans-serif;
    background: var(--canvas);
  }
  html[data-studio-theme="dark"] {
    --canvas: radial-gradient(ellipse at 14% 0%, #29354a 0%, transparent 60%), linear-gradient(142deg, #1a202c, #0e1015);
    --bar: #1b202b; --ink: #c4cedf; --edge: #445064; --line: #30394b; --dot: #566985;
    --shadow: 0 10px 24px #05070ca6, 0 2px 5px #05070c80;
  }
  body { margin: 0; padding: ${frame.gutter}px; overflow: hidden; }
  .studio-window { border: 1px solid var(--edge); border-radius: 14px; overflow: hidden; box-shadow: var(--shadow); background: var(--bar); }
  .studio-title { position: relative; display: grid; place-items: center; height: ${frame.titleHeight}px; color: var(--ink); border-bottom: 1px solid var(--line); }
  .studio-title::before { content: ""; position: absolute; left: 14px; width: 7px; height: 7px; border-radius: 50%; background: var(--dot); box-shadow: 12px 0 var(--dot), 24px 0 var(--dot); }
  iframe { display: block; width: ${frame.width}px; height: ${frame.minHeight}px; border: 0; }
</style>
</head>
<body>
<main class="studio-window">
  <header class="studio-title">AgentDeck · v${version}</header>
  <iframe id="app-frame" title="AgentDeck" sandbox="allow-scripts allow-same-origin allow-forms"></iframe>
</main>
<script>(${connectDemoHost.toString()})(...${payload});</script>
</body>
</html>`;
}

/** 优先使用指定浏览器，其次查找系统安装或 PATH 中的 Chrome、Edge 及 Chromium。 */
function findBrowser() {
  const configured = process.env.CHROME_PATH || process.env.EDGE_PATH;
  if (configured) {
    assert.ok(fs.statSync(configured, { throwIfNoEntry: false })?.isFile(), `浏览器文件不存在：${configured}`);
    return path.resolve(configured);
  }
  const candidates = process.platform === "win32"
    ? [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA].filter(Boolean)
      .flatMap((dir) => ["Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe"].map((exe) => path.join(dir, exe)))
    : ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"];
  const executables = process.platform === "win32" ? ["chrome.exe", "msedge.exe"] : ["google-chrome", "microsoft-edge", "chromium", "chromium-browser"];
  for (const dir of (process.env.PATH ?? "").split(path.delimiter).filter(Boolean)) {
    candidates.push(...executables.map((exe) => path.join(dir, exe)));
  }
  const executable = candidates.find((file) => fs.statSync(file, { throwIfNoEntry: false })?.isFile());
  assert.ok(executable, "未找到 Chrome 或 Edge。可用 CHROME_PATH 或 EDGE_PATH 指定浏览器路径");
  return executable;
}

/** 等待真实就绪条件。每个等待点超时都会带上当前操作名。 */
async function waitFor(label, probe, timeout = 12_000) {
  const deadline = Date.now() + timeout;
  do {
    const result = await probe();
    if (result) return result;
    await delay(100);
  } while (Date.now() < deadline);
  throw new Error(`等待超时：${label}`);
}

/** 使用 Chrome 写入的临时调试端口获取当前标签页，避免并发运行时争抢固定端口。 */
async function browserTarget(profileDir, browser, getLaunchError) {
  const activePort = path.join(profileDir, "DevToolsActivePort");
  return waitFor("Chrome / Edge 调试标签页", async () => {
    if (getLaunchError()) throw getLaunchError();
    if (browser.exitCode !== null || browser.signalCode !== null) throw new Error("无头浏览器已提前退出");
    if (!fs.existsSync(activePort)) return null;
    const port = fs.readFileSync(activePort, "utf8").split(/\r?\n/)[0];
    if (!/^\d+$/.test(port)) return null;
    const response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2000) })
      .catch(() => null);
    if (!response?.ok) return null;
    const targets = await response.json();
    return targets.find((target) => target.type === "page")?.webSocketDebuggerUrl;
  });
}

/** CDP 命令按编号配对，每条命令独立超时，页面运行异常留给截图前核对。 */
class CdpClient {
  constructor(url) {
    this.socket = new WebSocket(url);
    this.ready = once(this.socket, "open", { signal: AbortSignal.timeout(5000) });
    this.pending = new Map();
    this.nextId = 0;
    this.exceptions = [];
    this.socket.addEventListener("message", ({ data }) => {
      const message = JSON.parse(data);
      const pending = this.pending.get(message.id);
      if (pending) {
        if (message.error) pending.reject(new Error(message.error.message));
        else pending.resolve(message.result);
      } else if (message.method === "Runtime.exceptionThrown") {
        this.exceptions.push(message.params.exceptionDetails);
      }
    });
    this.socket.addEventListener("close", () => {
      for (const pending of this.pending.values()) pending.reject(new Error("CDP 连接已关闭"));
    });
  }

  async send(method, params = {}) {
    await this.ready;
    const id = ++this.nextId;
    let timer;
    try {
      return await new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`CDP 超时：${method}`)), 8000);
        this.pending.set(id, { resolve, reject });
        this.socket.send(JSON.stringify({ id, method, params }));
      });
    } finally {
      clearTimeout(timer);
      this.pending.delete(id);
    }
  }
}

/** 在当前画布和真实 iframe 里读取 DOM，不访问宿主的私有页面状态。 */
async function evaluate(cdp, fn, ...args) {
  const { result, exceptionDetails } = await cdp.send("Runtime.evaluate", {
    expression: `(${fn.toString()})(...${JSON.stringify(args)})`,
    returnByValue: true, awaitPromise: true,
  });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
  return result.value;
}

/** 点击实际页面控件，页面选择器变化时指出缺失的控件。 */
async function click(cdp, selector) {
  await evaluate(cdp, (query) => {
    const button = document.getElementById("app-frame").contentDocument.querySelector(query);
    if (!button || button.disabled) throw new Error(`控件不可用：${query}`);
    button.click();
  }, selector);
}

/** 等待页面的特征元素出现，避免截图落在载入、折叠或未切换状态。 */
async function waitForSelectors(cdp, ...selectors) {
  await waitFor(selectors.join(", "), () => evaluate(cdp, (queries) => {
    const doc = document.getElementById("app-frame")?.contentDocument;
    return queries.every((query) => {
      const element = doc?.querySelector(query);
      return Boolean(element?.getBoundingClientRect().height);
    });
  }, selectors));
}

/** 以 2x 像素密度设置外层视口，保留 28px 画布、标题栏及两侧窗口边框。 */
async function setViewport(cdp, appHeight) {
  const width = frame.width + 2 * frame.gutter + 2;
  const height = appHeight + 2 * frame.gutter + frame.titleHeight + 2;
  await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: frame.scale, mobile: false });
  return { width, height };
}

/** 打开生产 UI 的页签、目录或弹框，等待每张图所需的可见内容。 */
async function openScene(cdp, scene, version, previousVersion) {
  await click(cdp, `[data-action="view"][data-id="${scene.view}"]`);
  if (scene.tab) await click(cdp, `[data-action="tab"][data-id="${scene.tab}"]`);

  if (scene.tab === "changes") {
    await click(cdp, 'details[data-change="updater"] > summary');
    await waitForSelectors(cdp, 'details[data-change="updater"][open] .diff-line.add',
      'details[data-change="updater"][open] .diff-line.del', '[data-action="revert"]:enabled');
  } else if (scene.tab === "conversation") {
    await waitForSelectors(cdp, ".timeline-brief:not([open])", ".phase-timelineSurvey", ".phase-timelineImplement",
      ".phase-timelineCheck", ".timeline-node.is-feedback", ".timeline-node.is-accepted");
    assert.equal(await evaluate(cdp, () =>
      document.getElementById("app-frame").contentDocument.querySelectorAll(".timeline-node.is-final").length), 2);
  } else if (scene.view === "routing") {
    await waitForSelectors(cdp, '.quota-ring[aria-valuenow="74"]', '.quota-ring[aria-valuenow="86"]', ".matrix-table tbody tr");
    assert.equal(await evaluate(cdp, () =>
      document.getElementById("app-frame").contentDocument.querySelectorAll(".mode-options button").length), 3);
  } else if (scene.view === "setup") {
    await click(cdp, '[data-action="scan"]');
    await waitForSelectors(cdp, ".runtimes-card .success-badge", ".magpie-card .success-badge", ".provider-row .probe-result");
    await click(cdp, '.model-group[data-disclosure="catalog:workbuddy"] > summary');
    await waitForSelectors(cdp, '.model-group[open] [data-model="auto/deepseek-v4.1-flash"]:checked');
  } else if (scene.update) {
    await click(cdp, '[data-action="open-update"]');
    await waitForSelectors(cdp, 'dialog[open] .update-notes', '[data-update-action="install-update"]:enabled');
    assert.deepEqual(await evaluate(cdp, () =>
      [...document.getElementById("app-frame").contentDocument.querySelectorAll("dialog[open] .version-chip")]
        .map((node) => node.textContent)), [`v${previousVersion}`, `v${version}`]);
    await click(cdp, '[data-update-action="install-update"]');
    await waitForSelectors(cdp, '[data-install-phase="downloading"] .update-progress-track[aria-valuenow="68"]');
  } else {
    await waitForSelectors(cdp, ".outcome", ".events .event-row", ".inspector-wide .metric-side:nth-of-type(2)");
    assert.equal(await evaluate(cdp, () =>
      document.getElementById("app-frame").contentDocument.querySelectorAll(".progress > li").length), 4);
  }
}

/** 压住宿主提示层并回到顶部，按实测内容高度扩展画布，保证最后一张卡也在视口内。 */
async function arrangeScene(cdp) {
  const extraHeight = await evaluate(cdp, async () => {
    const iframe = document.getElementById("app-frame");
    const doc = iframe.contentDocument;
    const style = doc.createElement("style");
    // 语言切换键本身为双语，展示图中的界面文案只呈现当前语言。
    style.textContent = '.toasts, #deck-tooltip, [data-action="language"] { display: none !important; }';
    doc.head.append(style);
    doc.querySelector(".toasts")?.replaceChildren();
    doc.activeElement?.blur();
    for (const element of doc.querySelectorAll("[data-scroll-key], .update-notes")) element.scrollTop = 0;
    await doc.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const main = doc.querySelector(".view-scroll");
    return Math.max(0, main.scrollHeight - main.clientHeight);
  });
  const appHeight = frame.minHeight + (extraHeight ? extraHeight + 8 : 0);
  await evaluate(cdp, (height) => { document.getElementById("app-frame").style.height = `${height}px`; }, appHeight);
  const viewport = await setViewport(cdp, appHeight);
  const layout = await evaluate(cdp, async () => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const doc = document.getElementById("app-frame").contentDocument;
    return [...doc.querySelectorAll(".view-scroll, .diff, dialog[open] .update-notes")]
      .filter((element) => element.scrollTop || element.scrollHeight > element.clientHeight + 1
        || element.scrollWidth > element.clientWidth + 1)
      .map((element) => element.className);
  });
  assert.deepEqual(layout, [], `截图内容被截断：${layout.join(", ")}`);
  return viewport;
}

/** 导航到一张图的独立宿主页，验收语言、主题、完整布局和 PNG 的实际像素尺寸。 */
async function capture(cdp, url, locale, scene, version, release) {
  await setViewport(cdp, frame.minHeight);
  const { errorText } = await cdp.send("Page.navigate", { url });
  if (errorText) throw new Error(errorText);
  await waitFor(`${locale} ${scene.name} 工作台连接`, async () => {
    try {
      return await evaluate(cdp, (expectedUrl, language, theme) => {
        if (location.href !== expectedUrl) return false;
        const doc = document.getElementById("app-frame")?.contentDocument;
        return doc?.documentElement?.lang === language && doc.documentElement.dataset.theme === theme
          && !doc.querySelector(".connection") && Boolean(doc.querySelector(".task-header h1"));
      }, url, locale, scene.theme ?? "light");
    } catch (error) {
      // 导航提交后旧执行上下文可能刚销毁，只对切页时的这一类错误继续等待。
      if (/execution context was destroyed|cannot find (?:default execution )?context/i.test(error.message)) return false;
      throw error;
    }
  });
  await openScene(cdp, scene, version, release.previousVersion);
  const { width, height } = await arrangeScene(cdp);
  assert.equal(cdp.exceptions.length, 0, JSON.stringify(cdp.exceptions));
  const { data } = await cdp.send("Page.captureScreenshot", { format: "png", fromSurface: true });
  const image = Buffer.from(data, "base64");
  assert.equal(image.toString("ascii", 12, 16), "IHDR");
  assert.equal(image.readUInt32BE(16), width * frame.scale);
  assert.equal(image.readUInt32BE(20), height * frame.scale);
  return image;
}

/** 启动只监听本机的临时宿主。全部画面通过核对后再写入对应 README 目录。 */
async function main() {
  const args = process.argv.slice(2);
  const localeFlag = args[0]?.match(/^--locale=(zh|en|all)$/);
  assert.ok(args.length === 0 || args.length === 1 && localeFlag, "用法：npm run capture:readme -- --locale=zh|en|all");
  const selected = localeFlag?.[1] ?? "all";
  const { version } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  assert.match(version, /^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/);
  const release = readRelease(version);
  const appFile = path.join(root, "dist", "workbench.html");
  assert.ok(fs.existsSync(appFile), "缺少 dist/workbench.html，请先运行 npm run build:ui");
  const html = fs.readFileSync(appFile, "utf8");
  const executable = findBrowser();

  // 1. 在内存准备独立的场景页面，服务只应答已登记的页面和本地工作台产物。
  const pages = new Map([[appPath, html]]);
  const jobs = [];
  for (const [key, locale] of Object.entries(locales)) {
    if (selected !== "all" && selected !== key) continue;
    for (const scene of scenes) {
      const route = `/${key}/${scene.name}`;
      const directory = key === "en" ? path.join(outputRoot, "en") : outputRoot;
      pages.set(route, studioHtml(locale, scene, version, buildDemo(locale, scene, version, release)));
      jobs.push({ route, locale, scene, directory, file: path.join(directory, `${scene.name}.png`) });
    }
  }
  const server = http.createServer((req, res) => {
    const page = pages.get(req.url);
    res.writeHead(page ? 200 : 404, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    res.end(page);
  });
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "agentdeck-readme-"));
  let browser;
  let browserClosed;
  let cdp;
  try {
    // 2. 使用隔离的临时浏览器配置，在浏览器渲染完成后逐张捕获。
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const origin = `http://127.0.0.1:${server.address().port}`;
    browser = spawn(executable, [
      "--headless=new", "--disable-background-networking", "--no-first-run", "--no-default-browser-check",
      "--no-proxy-server", "--remote-debugging-port=0", `--user-data-dir=${profileDir}`, "about:blank",
    ], { stdio: "ignore", windowsHide: true });
    let launchError;
    browser.on("error", (error) => { launchError = error; });
    browserClosed = new Promise((resolve) => browser.once("close", resolve));
    cdp = new CdpClient(await browserTarget(profileDir, browser, () => launchError));
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    for (const job of jobs) {
      try {
        job.image = await capture(cdp, origin + job.route, job.locale, job.scene, version, release);
      } catch (error) {
        throw new Error(`${job.route} 截图失败：${error.message}`, { cause: error });
      }
    }
    // 3. 截图均通过就绪、布局与像素核对后再替换 README 展示图片。
    for (const job of jobs) {
      fs.mkdirSync(job.directory, { recursive: true });
      fs.writeFileSync(job.file, job.image);
      console.log(path.relative(root, job.file));
    }
  } finally {
    cdp?.socket.close();
    if (browser && browser.exitCode === null && browser.signalCode === null) browser.kill();
    if (browserClosed) await Promise.race([browserClosed, delay(2000, undefined, { ref: false })]);
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
    // 清理本次运行独占的浏览器缓存，Windows 下为短暂锁定保留重试时间。
    try { fs.rmSync(profileDir, { recursive: true, maxRetries: 3, retryDelay: 150 }); }
    catch (error) { console.warn(`临时浏览器目录清理失败：${error.message}`); }
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
