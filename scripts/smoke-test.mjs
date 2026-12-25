/**
 * AgentDeck v2.0 后端与协议自动化回归套件。
 * 覆盖：
 * 1. 单文件看板 HTML 体量与无外链 CSP 校验；
 * 2. 配置持久化、敏感 API Key 严格掩码脱敏（绝不回显明文）；
 * 3. read-only 零扫描、重型目录过滤、通用安全密钥告警与单文件安全回滚；
 * 4. Burst / Balanced / Free-Only 三模式动态路由；
 * 5. 真实 Stdio MCP Server 握手、19 个工具清单、200 KB 帧预算与安全自更新。
 *
 * @author BigBlueBaby & AgentDeck Contributors
 * @since 2026-11-27
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { buildDefaultConfig, loadConfig, saveConfig, sanitizeConfigForClient } from "../src/core/config_store.mjs";
import { DeckDb } from "../src/core/db.mjs";
import { CodexAdapter, DeckRunner, isWindowsSandboxLockFailure, providerSecrets, summarizeCodexFailure } from "../src/adapters/codex_adapter.mjs";
import { captureBaseline, collectChangesAfterRun, revertSingleFileChange } from "../src/core/git_snapshot.mjs";
import { previewRoutingMatrix, resolveRoutingDecision } from "../src/core/router.mjs";
import { buildFallbackPolicy } from "../src/core/model_policy.mjs";
import { createTarGz, extractTarGz } from "../src/core/tar_bundle.mjs";
import { buildCandidateUrls, checkForUpdates, compareVersions, getCachedUpdateStatus, getInstallState, installUpdate, normalizeMirrorPrefix, readPackageVersion } from "../src/core/updater.mjs";
import { buildPluginHealth } from "../src/server.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const windowsSandboxLockHint = 'Windows Codex 沙箱目录权限被拒绝（.sandbox-bin）：请以管理员运行 PowerShell 修复 ~/.codex/.sandbox-bin 权限，或在 ~/.codex/config.toml 设置 [windows] sandbox = "unelevated" 后新开对话重试';

/**
 * 验证沙箱失败的固定分类优先于 HTTP 提示，公开事件不得携带用户路径或凭据。
 * @author BigBlueBaby & AgentDeck Contributors
 * @since 2026-12-10
 */
function testWindowsSandboxFailureEvents() {
  const adapter = new CodexAdapter();
  const privatePath = "C:/Users/fixture-sandbox-user/.codex/.sandbox-bin";
  const secret = "sk-fixture-sandbox-secret";
  const bearer = "fixture-bearer-secret";
  // 1. 两种 JSON 事件、所有固定特征和大小写均应映射到同一静态提示。
  const messages = ["helper_sandbox_lock", "helper_sandbox_lock_failed", "SetNamedSecurityInfoW sandbox failed: 5",
    ...["Access Denied", "access is denied", "permission denied", "拒绝访问", "os error 5", "failed: 5"]
      .map((reason) => `.sandbox-bin ${reason}`), "SANDBOX-BIN ACCESS IS DENIED"];
  for (const diagnostic of messages) {
    assert.equal(isWindowsSandboxLockFailure(diagnostic), true);
    const message = `${diagnostic} ${privatePath} ${secret} Bearer ${bearer}`;
    assert.equal(isWindowsSandboxLockFailure(message), true);
    for (const type of ["error", "turn.failed"]) {
      for (const evt of [{ type, message, status: 404 }, { type, error: { message, status: 400, code: "xhigh" } }]) {
        assert.equal(summarizeCodexFailure(evt), windowsSandboxLockHint);
        const event = adapter.parseEvent(evt);
        assert.deepEqual(event, { type, summary: windowsSandboxLockHint });
        for (const hidden of [diagnostic, privatePath, "fixture-sandbox-user", secret, "sk-", bearer, "Bearer"]) {
          // 固定提示本身允许提及 .sandbox-bin，但不含原始诊断句或用户数据。
          assert.ok(!JSON.stringify(event).includes(hidden), "沙箱公开事件不得泄露诊断原文或凭据");
        }
      }
    }
  }
  // 2. 普通权限错误、普通沙箱消息和空值不得误判为目录权限失败。
  for (const text of [null, undefined, "", "Access denied", ".sandbox-bin ready", "SetNamedSecurityInfoW failed: 5"]) {
    assert.equal(isWindowsSandboxLockFailure(text), false);
  }
}

/**
 * 用真实临时 Node CLI 验证 stderr 跨块匹配、静态输出及已有具体摘要的优先级。
 * @author BigBlueBaby & AgentDeck Contributors
 * @since 2026-12-10
 */
async function testWindowsSandboxStderr(tmpBase) {
  const cli = path.join(tmpBase, "sandbox-failure-cli.mjs");
  const privatePath = "C:/Users/fixture-stderr-user/.codex/.sandbox-bin";
  const secret = "sk-fixture-stderr-secret";
  const bearer = "fixture-stderr-bearer";
  const privateDiagnostic = `${privatePath} Bearer ${bearer} ${secret}`;
  const auth = "上游认证失败（HTTP 401/403）：请检查该供应商的 API Key 或账号登录态";
  // 1. 分段输出覆盖跨 chunk 和大块块首；无关 stderr 不产生摘要。
  const cases = [
    { chunks: [`${privateDiagnostic} helper_sandbox_`, "lock_failed"], expected: windowsSandboxLockHint },
    { chunks: [`.sandbox-bin Access is denied ${privateDiagnostic}${"x".repeat(9000)}`], expected: windowsSandboxLockHint },
    { chunks: [`unrelated stderr ${secret}`], expected: "" },
    { chunks: [`helper_sandbox_lock_failed ${privateDiagnostic}`], stdout: { type: "error", status: 401 }, expected: auth },
  ];
  for (const { chunks, stdout, expected } of cases) {
    fs.writeFileSync(cli, `
      const chunks = ${JSON.stringify(chunks)};
      const event = ${JSON.stringify(stdout ?? null)};
      process.stdin.resume();
      process.stdin.on("end", async () => {
        if (event) process.stdout.write(JSON.stringify(event) + "\\n");
        for (const chunk of chunks) {
          await new Promise((resolve) => process.stderr.write(chunk, resolve));
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        process.exitCode = 1;
      });
    `, "utf8");
    const adapter = new CodexAdapter();
    adapter.detect = async () => ({ available: true, isJsEntry: true, executablePath: cli, codexHome: tmpBase });
    const events = [];
    const outcome = await adapter.run({ title: "沙箱目录权限回归", provider: "codex-plus", model: "fixture-model",
      repoPath: tmpBase, sandbox: "workspace-write", allowedPaths: [], currentRound: 1, maxRounds: 1 }, "test", false,
      { onEvent: (event) => events.push(event) });
    // 2. 严格比较整个 outcome 与公开事件，防止新增字段夹带原始 stderr。
    assert.deepEqual(outcome, { code: 1, signal: null, processError: undefined, turnFailed: false, failureSummary: expected });
    assert.deepEqual(events, stdout ? [{ type: "error", summary: auth }] : []);
    for (const hidden of [privatePath, "fixture-stderr-user", secret, "sk-", bearer, "Bearer", "helper_sandbox_lock_failed", "unrelated stderr"]) {
      assert.ok(!JSON.stringify({ outcome, events }).includes(hidden), "stderr 不得进入 outcome 或公开事件");
    }
  }
}

/**
 * 验证 MCP 审批拦截使用固定提示，正常工具事件与轮次失败判定保持原口径。
 * @author BigBlueBaby & AgentDeck Contributors
 * @since 2026-12-07
 */
function testCodexMcpApprovalEvents() {
  const adapter = new CodexAdapter();
  const secret = "test-only-mcp-secret";
  const privateArgument = "private-query-argument";
  const privateResponse = "private-response-body";
  const item = { type: "mcp_tool_call", arguments: { query: privateArgument, token: secret },
    result: { content: privateResponse } };

  // 1. 正常开始、结束及普通工具失败不改变事件类型，也不输出工具内容。
  for (const [type, completed] of [["item.started", false], ["item.completed", true]]) {
    assert.deepEqual(adapter.parseEvent({ type, item }), {
      type: "mcp_tool_call", toolCall: completed, summary: `工具调用${completed ? "结束" : "开始"}`,
    });
  }
  assert.equal(adapter.parseEvent({ type: "item.updated", item }), null);
  assert.equal(adapter.parseEvent({ type: "item.completed", item: { ...item, error: { message: "timeout" } } }).type, "mcp_tool_call");
  assert.equal(adapter.parseEvent({ type: "item.completed", item: { ...item,
    arguments: { query: "requires approval" }, result: { content: "approval=never" } } }).type, "mcp_tool_call");

  // 2. 多种诊断形状只生成同一固定提示，原始错误、参数和响应均不进入公开事件。
  let fixedSummary;
  for (const diagnostic of [
    { error: { message: `MCP requires approval: ${secret}` } },
    { message: `MCP approval_policy=never: ${secret}` },
    { status: `declined ${secret}` },
    { error: `MCP approval=never: ${secret}` },
    { status: "requires_approval" },
  ]) {
    const event = adapter.parseEvent({ type: "item.completed", item: { ...item, ...diagnostic } });
    assert.equal(event.type, "warning");
    assert.equal(event.toolCall, true);
    assert.match(event.summary, /外部 MCP 工具因后台非交互审批策略被拦截/);
    assert.match(event.summary, /Antigravity 主控先拉取外部数据再派单/);
    assert.ok(event.summary.includes('~/.codex/config.toml 中为可信只读工具设置 approval_mode = "approve"'));
    fixedSummary ??= event.summary;
    assert.deepEqual(event, { type: "warning", toolCall: true, summary: fixedSummary });
    for (const hidden of [secret, privateArgument, privateResponse]) assert.ok(!JSON.stringify(event).includes(hidden));
  }

  // 3. 即使同时带有上游认证错误，审批拦截仍优先，并保留原来的事件类型。
  for (const type of ["turn.failed", "error"]) {
    const event = adapter.parseEvent({ type, error: { status: 401, message: `MCP requires approval ${secret}` },
      arguments: item.arguments, result: item.result }, [secret]);
    assert.deepEqual(event, { type: type === "turn.failed" ? type : "warning", summary: fixedSummary });
  }
}

/**
 * 验证上游失败的分类、默认提示和双层脱敏，以及两种 Codex 失败事件的公开输出。
 * @author BigBlueBaby & AgentDeck Contributors
 * @since 2026-12-09
 */
function testCodexFailureSummaries() {
  const adapter = new CodexAdapter();
  const responses = "网关不支持 Responses 协议（HTTP 404）：请在「执行器与设置」将该供应商接口协议改为 chat_completions 后重试";
  const effort = "上游网关不支持当前思考强度（如 xhigh）：请在「执行器与设置」将默认思考强度调低为 high/medium 或留空";
  const auth = "上游认证失败（HTTP 401/403）：请检查该供应商的 API Key 或账号登录态";
  const rate = "触发上游限流或配额耗尽（HTTP 429）：请稍后重试或切换其他可用通道";
  const model = "上游网关无法识别当前模型 ID：请在设置中核对模型名称是否与网关目录一致";

  // 1. 覆盖结构化错误字段和包在消息中的状态码，两种失败事件应给出同样的分类提示。
  const cases = [
    [{ error: { message: "unexpected status 404 Not Found, url: https://test.invalid/v1/responses" } }, responses],
    [{ message: "Cannot POST /v1/responses" }, responses],
    [{ message: "/v1/responses endpoint is not supported" }, responses],
    [{ status: 404 }, responses],
    [{ error: { status: 400, message: "unsupported xhigh" } }, effort],
    [{ message: "HTTP 400: unsupported reasoning_effort xhigh, url: https://test.invalid/v1/responses" }, effort],
    [{ error: { status: "400 Bad Request", code: "reasoning.effort" } }, effort],
    [{ error: { status: 401 } }, auth],
    [{ message: "HTTP 403 Forbidden" }, auth],
    [{ error: { code: "invalid_api_key" } }, auth],
    [{ message: "Unauthorized" }, auth],
    [{ status: "429" }, rate],
    [{ message: "rate limit reached" }, rate],
    [{ error: { code: "insufficient_quota" } }, rate],
    [{ error: { code: "model_not_found" } }, model],
    [{ message: "model demo does not exist" }, model],
    [{ message: "invalid model" }, model],
    [{ error: { status: 502, message: "timeout" } }, "上游网关连接异常或超时（HTTP 502）：请检查网关地址与网络连通性"],
    [{ message: "HTTP 503" }, "上游网关连接异常或超时（HTTP 503）：请检查网关地址与网络连通性"],
    [{ message: "timeout" }, "上游网关连接异常或超时（请求超时）：请检查网关地址与网络连通性"],
    [{ error: { code: "ECONNREFUSED" } }, "上游网关连接异常或超时（连接被拒绝）：请检查网关地址与网络连通性"],
    [{ message: "stream disconnected" }, "上游网关连接异常或超时（响应流断开）：请检查网关地址与网络连通性"],
  ];
  for (const [evt, summary] of cases) {
    assert.equal(summarizeCodexFailure(evt), summary);
    for (const type of ["turn.failed", "error"]) {
      assert.deepEqual(adapter.parseEvent({ type, ...evt }), { type, summary });
    }
  }

  // 2. 使用脱敏后的消息作为通用详情，并限制长度；空消息只显示原有文案。
  const detail = "未识别错误".repeat(40);
  const ignored = { arguments: { message: "HTTP 404" }, result: { error: { code: "invalid_api_key" } } };
  for (const [type, prefix] of [["turn.failed", "Codex 轮次失败"], ["error", "Codex 报告执行异常"]]) {
    const options = { isTurnFailed: type === "turn.failed" };
    const evt = { type, error: { message: " \n " }, ...ignored };
    for (const [message, summary] of [[detail, `${prefix}：${detail.slice(0, 160)}`], [" \n ", prefix]]) {
      assert.equal(summarizeCodexFailure({ ...evt, message }, options), summary);
      assert.deepEqual(adapter.parseEvent({ ...evt, message }), { type, summary });
    }
  }

  // 3. 使用通用错误验证脱敏结果，防止固定分类提示掩盖泄露；同时覆盖已知凭据的 URL 编码形式。
  const providerKey = "fixture provider/+key";
  const bearerKeyPart = "fixture-key-part";
  const secrets = providerSecrets({ providers: { magpie: { apiKey: bearerKeyPart }, custom: [{ apiKey: providerKey }] } });
  const encodedKey = encodeURIComponent(providerKey);
  const bearerTail = "bearer+/token==";
  const bearerToken = `test.${bearerKeyPart}.${bearerTail}`;
  const skKey = "sk-secret";
  const privateUser = "fixture-user";
  const privatePassword = "fixture%40pass";
  const evt = { type: "turn.failed", message: "备用说明", error: {
    message: `网关返回未知错误\n\t ${skKey} Bearer\r\n ${bearerToken} https://${privateUser}:${privatePassword}@test.invalid/ ${providerKey} ${encodedKey}`,
  } };
  const summary = "Codex 轮次失败：网关返回未知错误 •••• Bearer •••• https://test.invalid/ •••• ••••";
  assert.equal(summarizeCodexFailure(evt, { isTurnFailed: true, secrets }), summary);
  const event = adapter.parseEvent(evt, secrets);
  assert.deepEqual(event, { type: "turn.failed", summary });
  for (const hidden of [skKey, bearerToken, bearerKeyPart, bearerTail, privateUser, privatePassword, providerKey, encodedKey]) {
    assert.ok(!JSON.stringify(event).includes(hidden), "公开失败事件不得包含凭据原文");
  }
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * 验证实时扫描不遍历目录，新增文件缓存可复用且恢复原样会移除缓存。
 * @author BigBlueBaby & AgentDeck Contributors
 * @since 2026-12-08
 */
function testIncrementalDiffCache(tmpBase) {
  const repoPath = path.join(tmpBase, "cache-repo");
  fs.mkdirSync(repoPath);
  const file = path.join(repoPath, "new.js");
  const baseline = { readOnly: false, isGit: false, files: {} };
  const cache = new Map();
  const readdir = fs.readdirSync;
  try {
    // 1. 未上报的新文件不会由实时扫描发现；只读采集连文件元数据也不检查。
    fs.readdirSync = () => { throw new Error("实时采集不应遍历目录"); };
    fs.writeFileSync(file, "export const fresh = 1;\n");
    assert.deepEqual(collectChangesAfterRun(repoPath, baseline, [], [], {}, { cache, skipScopeScan: true }), []);
    const first = collectChangesAfterRun(repoPath, baseline, [], ["new.js"], {}, { cache, skipScopeScan: true });
    assert.equal(first[0].preExists, false);
    assert.equal(first[0].addedLines, 1);
    const again = collectChangesAfterRun(repoPath, baseline, [], [], {}, { cache, skipScopeScan: true });
    assert.equal(again[0], first[0], "哈希相同时直接复用同一 Diff 记录");
    assert.deepEqual(collectChangesAfterRun(repoPath, { ...baseline, readOnly: true }, [], [], {}, { cache }), []);
    // 2. 新文件删除后不再有本轮变动，缓存也必须清理。
    fs.unlinkSync(file);
    assert.deepEqual(collectChangesAfterRun(repoPath, baseline, [], [], {}, { cache, skipScopeScan: true }), []);
    assert.equal(cache.size, 0);
  } finally {
    fs.readdirSync = readdir;
  }
}

/**
 * 模拟 worker 两次改同一文件并新增文件，验证运行中入库、脱敏与最终稳定 ID。
 * @author BigBlueBaby & AgentDeck Contributors
 * @since 2026-12-08
 */
async function testLiveFileChanges(tmpBase) {
  const repoPath = path.join(tmpBase, "live-repo");
  fs.mkdirSync(path.join(repoPath, "src"), { recursive: true });
  const file = path.join(repoPath, "src/app.js");
  const added = path.join(repoPath, "src/new.js");
  fs.writeFileSync(file, "export const value = 0;\n");
  const config = buildDefaultConfig();
  const secret = "live-provider-secret-only-for-test";
  config.providers.magpie.apiKey = secret;
  const db = new DeckDb(path.join(tmpBase, "live-data"));
  let firstId;
  let addedId;
  let latestTimestamp;
  try {
    const task = db.createTask({ title: "实时文件改动回归", repoPath, allowedPaths: ["src"], provider: "magpie" });
    const adapter = { run: async (_task, _brief, _resume, { onEvent }) => {
      // 1. 首拍无需等 worker 退出即可读到内容与 Diff。
      fs.writeFileSync(file, `export const value = 1;\n// ${secret}\n`);
      onEvent({ type: "file_change", files: ["src/app.js"], summary: "第一次修改" });
      assert.equal(db.getTask(task.id).status, "running");
      const first = db.listFileChanges(task.id, 1)[0];
      assert.ok(first, "worker 运行中应立即入库");
      firstId = first.id;
      assert.equal(first.addedLines, 2);
      assert.match(db.getFileChangeById(firstId).diffText, /\+export const value = 1/);
      assert.ok(!db.getFileChangeById(firstId).diffText.includes(secret), "实时 Diff 必须脱敏");

      // 2. 突发事件合并后更新原行；新增文件仍以不存在为回滚基线。
      fs.writeFileSync(file, "export const value = 2;\nexport const extra = true;\nexport const third = 3;\n");
      fs.writeFileSync(added, "export const fresh = true;\n");
      onEvent({ type: "file_change", files: ["src/app.js"], summary: "第二次修改" });
      onEvent({ type: "tool", files: ["src/new.js"], summary: "新增文件" });
      for (let attempt = 0; attempt < 60; attempt++) {
        const rows = db.listFileChanges(task.id, 1);
        if (rows.length === 2 && rows.find((row) => row.id === firstId)?.addedLines === 3) break;
        await sleep(50);
      }
      assert.equal(db.getTask(task.id).status, "running");
      const rows = db.listFileChanges(task.id, 1);
      assert.equal(rows.length, 2);
      const second = rows.find((row) => row.filePath === "src/app.js");
      assert.equal(second.id, firstId);
      assert.equal(second.addedLines, 3);
      assert.notEqual(second.createdAt, first.createdAt);
      latestTimestamp = second.createdAt;
      assert.match(db.getFileChangeById(firstId).diffText, /\+export const value = 2/);
      assert.ok(!db.getFileChangeById(firstId).diffText.includes("+export const value = 1"));
      const newFile = rows.find((row) => row.filePath === "src/new.js");
      addedId = newFile.id;
      assert.equal(newFile.preExists, false);
      assert.equal(newFile.changeType, "added");
      assert.match(db.getFileChangeById(addedId).diffText, /\+export const fresh/);
      onEvent({ type: "turn.completed", usage: { inputTokens: 1 }, summary: "完成" });
      // 退出前留一个待合并事件，最终采集必须负责兜底并清除定时器。
      onEvent({ type: "file_change", files: ["src/app.js"], summary: "结束前同步" });
      return { code: 0 };
    } };
    const runner = new DeckRunner({ db, adapter, getConfig: () => config, getPolicy: () => ({}) });
    await runner.execute(task, "test", false, config, {}, null, new AbortController().signal);

    // 3. 最终保存不重建 ID、不刷新未变化时间戳，且保存最终文件指纹。
    const finished = db.getTask(task.id);
    assert.equal(finished.status, "reviewing", finished.lastError);
    assert.deepEqual(db.listFileChanges(task.id, 1).map((row) => row.id), [firstId, addedId]);
    assert.equal(db.getFileChangeById(firstId).createdAt, latestTimestamp);
    assert.equal(db.getTaskBaseline(task.id).afterHashes[1]["src/app.js"],
      createHash("sha256").update(fs.readFileSync(file)).digest("hex"));
    const unchanged = db.listFileChanges(task.id, 1).map((row) => db.getFileChangeById(row.id));
    db.saveFileChanges(task.id, 1, unchanged);
    assert.equal(db.getFileChangeById(firstId).createdAt, latestTimestamp);
    db.saveFileChanges(task.id, 1, unchanged.filter((row) => row.id === firstId));
    assert.equal(db.getFileChangeById(addedId), null, "只删除不再有改动的路径");
    assert.equal(db.listFileChanges(task.id, 1)[0].id, firstId);
  } finally {
    db.close();
  }
}

/** 模拟旧库中普通 id 列，验证新记录空 id 与真实零消耗的兼容行为。 */
function testLegacyUsageLedger(tmpBase, repoPath) {
  const dataDir = path.join(tmpBase, "legacy-usage");
  fs.mkdirSync(dataDir);
  const legacy = new DatabaseSync(path.join(dataDir, "workbench.sqlite"));
  try {
    legacy.exec(`
      CREATE TABLE usage_ledger (
        id INTEGER, task_id TEXT NOT NULL, round INTEGER, engine TEXT, profile TEXT, model TEXT,
        input_tokens INTEGER, cached_input_tokens INTEGER, output_tokens INTEGER, reasoning_tokens INTEGER,
        duration_ms INTEGER, created_at TEXT NOT NULL
      )
    `);
  } finally {
    legacy.close();
  }
  const db = new DeckDb(dataDir);
  try {
    // 1. 旧记录带 id，新写入同一时刻的两行没有 id。
    const taskId = "legacy-task";
    db.createTask({ id: taskId, title: "Legacy usage", repoPath, status: "done" });
    db.db.prepare("INSERT INTO usage_ledger (id, task_id, round, engine, profile, model, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(42, taskId, 1, "magpie", "free", "free-model", "2026-11-30T00:00:00.000Z");
    db.addUsage({ taskId, round: 2, engine: "magpie", profile: "free", model: "free-model" });
    db.addUsage({ taskId, round: 3, model: "measured-model", primaryQuotaDelta: 7, secondaryQuotaDelta: 0 });
    db.db.prepare("UPDATE usage_ledger SET created_at = ? WHERE task_id = ? AND round > ?")
      .run("2026-12-01T00:00:00.000Z", taskId, 1);

    // 2. 总览与工单明细互为升降序，未观测的两窗口保留 null。
    const { recent, byModelEffort } = db.getUsageSummary();
    assert.deepEqual(recent.map(({ id, round, taskTitle }) => [id, round, taskTitle]), [
      [null, 3, "Legacy usage"], [null, 2, "Legacy usage"], [42, 1, "Legacy usage"],
    ]);
    assert.deepEqual(db.listUsageByTask(taskId).map(({ round }) => round), [1, 2, 3]);
    const missing = byModelEffort.find(({ model }) => model === "free-model");
    const measured = byModelEffort.find(({ model }) => model === "measured-model");
    assert.deepEqual([missing.primaryQuotaDelta, missing.secondaryQuotaDelta], [null, null]);
    assert.deepEqual([measured.primaryQuotaDelta, measured.secondaryQuotaDelta], [7, 0]);
  } finally {
    db.close();
  }
}

/** 重算测试 tar 首条记录的头校验和，使篡改后的条目到达实际路径和类型校验。 */
function editTarHeader(bundle, edit) {
  const tar = gunzipSync(bundle);
  const header = tar.subarray(0, 512);
  edit(header);
  header.fill(32, 148, 156);
  const sum = header.reduce((total, byte) => total + byte, 0);
  header.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148, "ascii");
  return gzipSync(tar);
}

/** 通过真实回环 HTTP 检查超时容灾、摘要验证、安装回滚、数据和源码保护。 */
async function testSelfUpdate(tmpBase, atom) {
  const source = path.join(tmpBase, "release-fixture");
  const appRoot = path.join(tmpBase, "installed-plugin");
  const dataDir = path.join(appRoot, "plugin_data");
  const currentVersion = "2.2.0";
  const targetVersion = "2.3.0";
  const assetName = `agent-deck-v${targetVersion}.tar.gz`;
  const bundleFile = path.join(tmpBase, assetName);
  const longPath = `src/${"长目录".repeat(10)}/${"长文件".repeat(8)}.txt`;
  const files = {
    "package.json": JSON.stringify({ version: targetVersion }),
    "plugin.json": JSON.stringify({ version: targetVersion }),
    "assets/new.txt": "new-asset",
    "rules/AGENTS.md": "automatic",
    "src/server.mjs": "new-server",
    "dist/workbench.html": "new-ui",
    [longPath]: "中文长路径",
  };
  const writeFiles = (root, entries) => {
    for (const [name, value] of Object.entries(entries)) {
      const file = path.join(root, name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, value);
    }
  };

  // 1. 生成标准包，检查 UTF-8 prefix、路径穿越、非法链接、文件数和体积边界。
  writeFiles(source, files);
  createTarGz(source, ["package.json", "plugin.json", "assets", "rules", "src", "dist"], bundleFile);
  const bundle = fs.readFileSync(bundleFile);
  const extracted = path.join(tmpBase, "extracted-bundle");
  extractTarGz(bundle, extracted);
  assert.equal(fs.readFileSync(path.join(extracted, longPath), "utf8"), files[longPath]);
  for (const unsafe of ["../evil", "..\\evil", "C:/evil", "/evil", "src/evil:stream"]) {
    const traversal = editTarHeader(bundle, (header) => {
      header.fill(0, 0, 100);
      header.write(unsafe, 0, 100, "utf8");
    });
    assert.throws(() => extractTarGz(traversal, extracted), /Unsafe tar entry path/);
  }
  for (const type of ["1", "2"]) {
    assert.throws(() => extractTarGz(editTarHeader(bundle, (head) => head.write(type, 156)), extracted), /Unsupported tar entry type/);
  }
  assert.throws(() => extractTarGz(bundle, extracted, { maxFiles: 1 }), /limit|larger/i);
  assert.throws(() => extractTarGz(bundle, extracted, { maxBytes: 20 }), /Tar byte limit/);
  assert.ok(!fs.existsSync(path.join(tmpBase, "evil")));

  // 2. 直连 Atom 响应头超时，镜像返回 Atom。包直连 503，首个镜像返回篡改后的 gzip。
  const tampered = Buffer.from(bundle);
  tampered[tampered.length - 1] ^= 1;
  const sha = createHash("sha256").update(bundle).digest("hex");
  const manifest = `${sha}  ${assetName}\n`;
  const hits = [];
  let assetMissing = false;
  let allTampered = false;
  const loopback = http.createServer((req, res) => {
    const url = req.url;
    hits.push(url);
    if (url === "/releases.atom") return; // 让客户端的首包超时生效。
    if (url.endsWith("/releases.atom")) return res.end(atom);
    if (url === "/SHA256SUMS.txt") {
      res.statusCode = assetMissing ? 404 : 200;
      return res.end(assetMissing ? "" : manifest);
    }
    if (url === `/${assetName}`) {
      res.statusCode = 503;
      return res.end();
    }
    if (url.startsWith("/first/")) return res.end(tampered);
    if (url.startsWith("/second/")) return res.end(allTampered ? "<html>mirror error</html>" : bundle);
    res.writeHead(404).end();
  });
  await new Promise((resolve) => loopback.listen(0, "127.0.0.1", resolve));
  try {
    const base = `http://127.0.0.1:${loopback.address().port}`;
    const mirrors = [`${base}/first/`, `${base}/second/`];
    const releasesUrl = `${base}/releases.atom`;
    assert.equal(normalizeMirrorPrefix(`${base}/first`), mirrors[0]);
    for (const invalid of ["http://example.com", "https://user:pass@mirror.test", "https://mirror.test/?x", "https://mirror.test/#"]) {
      assert.equal(normalizeMirrorPrefix(invalid), "");
      assert.throws(() => saveConfig(undefined, { ui: { customUpdateMirror: invalid } }), /updateMirrorInvalid/);
    }
    assert.deepEqual(buildCandidateUrls(releasesUrl, { mirrorMode: "direct", mirrors }).map((item) => item.source), ["direct"]);
    assert.deepEqual(buildCandidateUrls(releasesUrl, { mirrorMode: "mirror", mirrors, customMirror: mirrors[1] }).map((item) => item.source), [mirrors[1], mirrors[0], "direct"]);
    assert.deepEqual(buildCandidateUrls(releasesUrl, { mirrors, customMirror: mirrors[1] }).map((item) => item.source), [mirrors[1], "direct", mirrors[0]]);
    const status = await checkForUpdates({ currentVersion, releasesUrl, mirrors });
    assert.equal(status.viaSource, mirrors[0]);
    assert.equal(status.assetName, "agent-deck-v2.9.1.tar.gz");
    assert.deepEqual(hits.splice(0), ["/releases.atom", `/first/${releasesUrl}`]);

    // 3. 并发调用复用状态，安装成功后逐项核对保留文件及持久备份。
    const oldFiles = {
      "package.json": JSON.stringify({ version: currentVersion }),
      "src/server.mjs": "old-server", "src/obsolete.mjs": "obsolete", "dist/workbench.html": "old-ui", "node_modules/example/index.js": "dependency",
      "plugin_data/config.json": "config", "plugin_data/workbench.sqlite": "sqlite", "plugin_data/snapshots/one": "snapshot",
    };
    writeFiles(appRoot, oldFiles);
    saveConfig(dataDir, { ui: { updateMirrorMode: "mirror", customUpdateMirror: `${base}/first` } });
    assert.equal(loadConfig(dataDir).ui.updateMirrorMode, "mirror");
    assert.equal(loadConfig(dataDir).ui.customUpdateMirror, mirrors[0]);
    const preservedConfig = fs.readFileSync(path.join(dataDir, "config.json"));
    const phases = [];
    const options = {
      appRoot, dataDir, currentVersion, targetVersion, mirrors, downloadUrl: `${base}/${assetName}`,
      checksumUrl: `${base}/SHA256SUMS.txt`, onProgress: (state) => phases.push(state),
    };
    // Windows 上子进程的 cwd 会持有 src 目录句柄，直到升级完毕才释放。
    const holder = spawn(process.execPath, ["-e", "process.send('ready'); setInterval(() => {}, 1000)"], {
      cwd: path.join(appRoot, "src"), stdio: ["ignore", "ignore", "ignore", "ipc"], windowsHide: true,
    });
    let completed;
    try {
      await once(holder, "message");
      const install = installUpdate(options);
      assert.equal(getInstallState().phase, "downloading");
      assert.equal((await installUpdate(options)).phase, "downloading");
      completed = await install;
      assert.equal(holder.exitCode, null, "目录占用进程必须在整个升级期间存活");
      assert.equal(completed.phase, "done", "真实目录占用期间仍须无 EPERM 完成更新");
      assert.equal(fs.readFileSync(path.join(appRoot, "src/server.mjs"), "utf8"), "new-server");
      assert.ok(!fs.existsSync(path.join(appRoot, "src/obsolete.mjs")), "删除废弃文件但保留受监视目录");
    } finally {
      if (holder.exitCode === null && holder.signalCode === null) {
        const exited = once(holder, "exit");
        holder.kill();
        await exited;
      }
    }
    assert.equal(completed.phase, "done");
    assert.equal(completed.viaSource, mirrors[1]);
    assert.equal(completed.installedVersion, targetVersion);
    assert.equal(completed.sha256Short, sha.slice(0, 12));
    assert.equal(completed.requiresReload, true);
    assert.deepEqual(hits.splice(0), ["/SHA256SUMS.txt", `/${assetName}`, `/first/${options.downloadUrl}`, `/second/${options.downloadUrl}`]);
    assert.ok(phases.some((state) => state.phase === "verifying" && state.viaSource === mirrors[0]));
    assert.ok(phases.some((state) => state.phase === "installing"));
    assert.ok(phases.some((state) => state.phase === "downloading" && state.receivedBytes > 0));
    assert.equal(fs.readFileSync(path.join(appRoot, "src/server.mjs"), "utf8"), "new-server");
    assert.ok(!fs.existsSync(path.join(appRoot, "rules/AGENTS.md")), "手动模式不得恢复规则文件");
    assert.deepEqual(fs.readFileSync(path.join(dataDir, "config.json")), preservedConfig);
    for (const name of ["plugin_data/workbench.sqlite", "plugin_data/snapshots/one", "node_modules/example/index.js"]) {
      assert.equal(fs.readFileSync(path.join(appRoot, name), "utf8"), oldFiles[name]);
    }
    const updates = path.join(dataDir, "updates");
    const backups = fs.readdirSync(updates);
    assert.equal(backups.length, 1, "安装后仅保留旧文件备份");
    assert.equal(fs.readFileSync(path.join(updates, backups[0], "src/server.mjs"), "utf8"), "old-server");
    assert.equal(fs.readFileSync(path.join(updates, backups[0], "src/obsolete.mjs"), "utf8"), "obsolete");

    // 连续更新均保留最新备份，较早备份按名称中的生成时间裁剪。
    const firstBackup = backups[0];
    const expectedBackups = [firstBackup];
    for (let round = 0; round < 3; round++) {
      await sleep(2);
      assert.equal((await installUpdate(options)).phase, "done");
      const retained = fs.readdirSync(updates).filter((name) => name.startsWith("backup-"));
      const newest = retained.find((name) => !expectedBackups.includes(name));
      assert.ok(newest, "每次安装应生成独立备份");
      expectedBackups.push(newest);
      assert.deepEqual(retained.sort(), expectedBackups.slice(-3).sort(), "始终只保留最新三份备份");
    }
    hits.length = 0;

    // 4. 模拟全部源被污染、旧 Release 缺资产，以及写入半途失败后的完整恢复。
    allTampered = true;
    assert.equal((await installUpdate(options)).error, "updateChecksumMismatch");
    allTampered = false;
    assetMissing = true;
    assert.equal((await installUpdate(options)).error, "updateAssetNotAvailable");
    assetMissing = false;
    writeFiles(appRoot, { "dist/workbench.html": "keep-ui", "src/server.mjs": "keep-server", "rules/AGENTS.md": "keep-mode" });
    fs.unlinkSync(path.join(appRoot, "assets/new.txt"));
    const copyFile = fs.copyFileSync;
    const realServerPath = path.join(fs.realpathSync(appRoot), "src/server.mjs");
    fs.copyFileSync = (from, to, ...args) => {
      if ((to === path.join(appRoot, "src/server.mjs") || to === realServerPath) && from.includes(`${path.sep}staging-`)) {
        fs.writeFileSync(to, "partial-write");
        throw new Error("simulated disk write failure");
      }
      return copyFile(from, to, ...args);
    };
    try {
      assert.equal((await installUpdate(options)).error, "updateInstallFailed");
    } finally {
      fs.copyFileSync = copyFile;
    }
    assert.equal(fs.readFileSync(path.join(appRoot, "dist/workbench.html"), "utf8"), "keep-ui");
    assert.equal(fs.readFileSync(path.join(appRoot, "src/server.mjs"), "utf8"), "keep-server");
    assert.equal(fs.readFileSync(path.join(appRoot, "rules/AGENTS.md"), "utf8"), "keep-mode");
    assert.ok(!fs.existsSync(path.join(appRoot, "assets/new.txt")), "回滚时删除本次新增的文件");
    assert.ok(!fs.readdirSync(updates).some((name) => name.startsWith("staging-")));

    // 5. 镜像同时修改清单和安装包时，必须凭 GitHub 独立摘要拒绝伪造清单。
    const official = {
      ...options, downloadUrl: `https://github.com/BigBlueBaby/agent-deck/releases/download/v${targetVersion}/${assetName}`,
      checksumUrl: `https://github.com/BigBlueBaby/agent-deck/releases/download/v${targetVersion}/SHA256SUMS.txt`,
    };
    const forged = `${createHash("sha256").update(tampered).digest("hex")}  ${assetName}\n`;
    const originalFetch = globalThis.fetch;
    let apiReachable = false;
    const seen = [];
    globalThis.fetch = async (url) => {
      seen.push(url);
      if ([official.downloadUrl, official.checksumUrl].includes(url)) return new Response("", { status: 503 });
      if (url === `https://api.github.com/repos/BigBlueBaby/agent-deck/releases/tags/v${targetVersion}`) {
        return apiReachable ? Response.json({ assets: [{ name: assetName, digest: `sha256:${sha}`, browser_download_url: official.downloadUrl }] })
          : new Response("", { status: 503 });
      }
      if (url === mirrors[0] + official.checksumUrl) return new Response(forged);
      if (url === mirrors[1] + official.checksumUrl) return new Response(manifest);
      if (url === mirrors[0] + official.downloadUrl) return new Response(tampered);
      if (url === mirrors[1] + official.downloadUrl) return new Response(bundle);
      return new Response("", { status: 404 });
    };
    try {
      assert.equal((await installUpdate(official)).error, "updateChecksumUnavailable");
      assert.ok(!seen.some((url) => url.startsWith(mirrors[0])), "没有独立摘要时不能信任镜像清单");
      apiReachable = true;
      assert.equal((await installUpdate(official)).viaSource, mirrors[1]);
      assert.equal(getInstallState().phase, "done");
      assert.ok(seen.includes(mirrors[0] + official.checksumUrl) && seen.includes(mirrors[1] + official.checksumUrl));
    } finally {
      globalThis.fetch = originalFetch;
    }
    fs.mkdirSync(path.join(appRoot, ".git"));
    hits.length = 0;
    assert.equal((await installUpdate(options)).error, "updateInGitRepoBlocked");
    assert.equal(hits.length, 0, "应在任何安装网络请求前保护源码仓库");
  } finally {
    loopback.closeAllConnections();
    await new Promise((resolve) => loopback.close(resolve));
  }
}

/**
 * 使用隔离目录与内存配额响应验证账号诊断；测试凭据不得出现在任何返回 JSON 中。
 * @author BigBlueBaby & AgentDeck Contributors
 * @since 2026-12-08
 */
async function testCodexDiagnostics(tmpBase) {
  const { detectCodexRuntime } = await import("../src/providers/codex_plus.mjs");
  const { detectAllProviders } = await import("../src/providers/openai_compat.mjs");
  const { diagnoseCodexQuota } = await import("../src/core/telemetry.mjs");
  const originalFetch = globalThis.fetch;
  const savedKey = process.env.OPENAI_API_KEY;
  const secrets = ["diagnostic-access-secret", "diagnostic-refresh-secret", "diagnostic-id-secret", "diagnostic-key-secret", "private@example.invalid"];
  const cli = path.join(tmpBase, "diagnostic-cli.mjs");
  fs.writeFileSync(cli, 'console.log("codex-cli 0.0.0-test");', "utf8");
  const safe = (value) => {
    const json = JSON.stringify(value);
    for (const secret of [...secrets, savedKey].filter(Boolean)) assert.ok(!json.includes(secret), "诊断不得泄露凭据或邮箱");
    assert.ok(!/access_token|refresh_token|id_token|OPENAI_API_KEY/.test(json), "诊断不得返回认证字段");
  };
  try {
    // 1. 隔离环境变量与网络，覆盖四种登录状态及实时读取状态。
    delete process.env.OPENAI_API_KEY;
    globalThis.fetch = async () => new Response(JSON.stringify({ plan_type: "plus", rate_limit: {
      primary_window: { used_percent: 12, limit_window_seconds: 18000, reset_at: Math.floor(Date.now() / 1000) + 3600 },
    } }), { headers: { "Content-Type": "application/json" } });
    const samples = [
      ["chatgpt", JSON.stringify({ tokens: { access_token: secrets[0], refresh_token: secrets[1], id_token: secrets[2] }, email: secrets[4] }), "", "ok"],
      ["api_key", JSON.stringify({ OPENAI_API_KEY: secrets[3] }), "api_key_no_quota", "api_key_only"],
      ["missing", null, "auth_missing", "no_auth"],
      ["invalid", "{broken", "auth_invalid", "no_auth"],
    ];
    for (const [status, contents, issueCode, liveStatus] of samples) {
      const codexHome = path.join(tmpBase, `diagnostic-${status}`);
      fs.mkdirSync(codexHome);
      if (contents != null) fs.writeFileSync(path.join(codexHome, "auth.json"), contents, "utf8");
      const config = { runtimes: { codex: { executablePath: cli, codexHome }, claude: { executablePath: path.join(tmpBase, "missing-claude") } },
        providers: { codexPlus: { enabled: true }, magpie: { enabled: false }, custom: [] } };
      const runtime = await detectCodexRuntime(config);
      assert.equal(runtime.authStatus, status);
      assert.equal(runtime.codexHomeSource, "config");
      assert.equal(runtime.modelsCount, runtime.models.length);
      safe(runtime);
      const environment = await detectAllProviders(config);
      assert.equal(environment.codex.diagnostics.issueCode, issueCode);
      assert.equal(environment.codex.diagnostics.liveStatus, liveStatus);
      assert.equal(environment.codex.diagnostics.readyForOfficialAccount, status === "chatgpt");
      assert.equal(environment.codex.diagnostics.quotaSource, status === "chatgpt" ? "live" : "none");
      safe(environment);
      safe(await diagnoseCodexQuota(config));
      if (status === "chatgpt") {
        assert.equal(environment.codex.diagnostics.planType, "plus");
      }
      // 2. 官方开关和 CLI 缺失优先级不能被已有登录或缓存掩盖。
      const disabled = { ...config, providers: { ...config.providers, codexPlus: { enabled: false } } };
      const disabledResult = await detectAllProviders(disabled);
      assert.equal(disabledResult.codex.diagnostics.issueCode, "official_disabled");
      assert.equal(disabledResult.codex.diagnostics.liveStatus, "disabled");
      safe(disabledResult);
      if (status === "missing") {
        process.env.OPENAI_API_KEY = secrets[3];
        const envRuntime = await detectCodexRuntime(config);
        assert.equal(envRuntime.authStatus, "api_key");
        safe(envRuntime);
        delete process.env.OPENAI_API_KEY;
      }
    }
    const unavailable = await detectAllProviders({ runtimes: { codex: { enabled: false, codexHome: path.join(tmpBase, "absent-home") },
      claude: { executablePath: path.join(tmpBase, "missing-claude") } }, providers: { codexPlus: { enabled: false }, magpie: { enabled: false } } });
    assert.equal(unavailable.codex.diagnostics.issueCode, "cli_missing");
    safe(unavailable);
    // 3. 数据目录缺失、网络不可用与历史日志回退分别给出真实状态。
    const absentConfig = { runtimes: { codex: { executablePath: cli, codexHome: path.join(tmpBase, "absent-home") },
      claude: { executablePath: path.join(tmpBase, "missing-claude") } }, providers: { magpie: { enabled: false } } };
    assert.equal((await detectAllProviders(absentConfig)).codex.diagnostics.issueCode, "home_missing");
    const offlineHome = path.join(tmpBase, "diagnostic-offline");
    fs.mkdirSync(offlineHome);
    fs.writeFileSync(path.join(offlineHome, "auth.json"), JSON.stringify({ tokens: { access_token: secrets[0] } }), "utf8");
    const offlineConfig = { ...absentConfig, runtimes: { ...absentConfig.runtimes, codex: { executablePath: cli, codexHome: offlineHome } } };
    globalThis.fetch = async () => new Response(null, { status: 503 });
    const offline = await detectAllProviders(offlineConfig);
    assert.equal(offline.codex.diagnostics.issueCode, "quota_unavailable");
    assert.equal(offline.codex.diagnostics.liveStatus, "unavailable");
    safe(offline);
    const sessions = path.join(offlineHome, "sessions");
    fs.mkdirSync(sessions);
    fs.writeFileSync(path.join(sessions, "rollout-diagnostic.jsonl"), JSON.stringify({ timestamp: new Date().toISOString(),
      type: "event_msg", payload: { type: "token_count", rate_limits: { plan_type: "plus",
        primary: { used_percent: 12, window_minutes: 300, resets_at: Math.floor(Date.now() / 1000) + 3600 } } } }) + "\n", "utf8");
    const { readLatestCodexQuota } = await import("../src/core/telemetry.mjs");
    readLatestCodexQuota(offlineConfig, { force: true });
    const fallback = await diagnoseCodexQuota(offlineConfig);
    assert.equal(fallback.quotaSource, "rollout");
    assert.equal(fallback.liveStatus, "unavailable");
    safe(fallback);
  } finally {
    globalThis.fetch = originalFetch;
    if (savedKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = savedKey;
  }
}

async function main() {
  testCodexMcpApprovalEvents();
  testCodexFailureSummaries();
  testWindowsSandboxFailureEvents();
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "agent-deck-smoke-"));
  const tmpData = path.join(tmpBase, "data");
  const tmpRepo = path.join(tmpBase, "repo");
  fs.mkdirSync(tmpRepo, { recursive: true });
  let client = null;

  try {
    await testWindowsSandboxStderr(tmpBase);
    await testCodexDiagnostics(tmpBase);
    // 1. 看板 HTML 单文件与无外链 CSP 校验
    const htmlPath = path.join(ROOT, "dist", "workbench.html");
    assert.ok(fs.existsSync(htmlPath), "dist/workbench.html 不存在，请先运行 npm run build:ui");
    const html = fs.readFileSync(htmlPath, "utf8");
    assert.ok(html.includes("AgentDeck"), "看板 HTML 应包含 AgentDeck 品牌标识");
    assert.ok(!/<script[^>]+src=/i.test(html), "看板 HTML 不可包含外部 script 引用");
    assert.ok(!/<link[^>]+rel=["']stylesheet["']/i.test(html), "看板 HTML 不可包含外部 stylesheet 引用");
    assert.ok(Buffer.byteLength(html, "utf8") < 2 * 1024 * 1024, "看板 HTML 超出 2 MiB 上限");
    console.log("[PASS 1/5] 单文件看板 HTML 体积与无外链 CSP 校验通过");

    // 2. 配置持久化与 API Key 严格脱敏
    const secretVal = "sk-test-super-secret-token-1234567890";
    const magpieSecret = "magpie-test-health-key";
    const accountEmail = "plugin-health@example.invalid";
    const customGatewayUrl = "https://example.com/v1";
    saveConfig(tmpData, {
      ui: { locale: "en", sidebarWidth: 310 },
      routing: { quotaMode: "burst" },
      providers: {
        magpie: { apiKey: magpieSecret },
        custom: [
          { id: "my_gw", name: "My Gateway", baseUrl: customGatewayUrl, apiKey: secretVal, wireApi: "chat_completions", models: ["demo-1"], isFree: true, enabled: true },
        ],
      },
    });
    const loaded = loadConfig(tmpData);
    assert.equal(loaded.ui.sidebarWidth, 310);
    assert.equal(loaded.providers.custom[0].apiKey, secretVal);
    const sanitized = sanitizeConfigForClient(loaded);
    assert.ok(!JSON.stringify(sanitized).includes(secretVal), "sanitizeConfigForClient 绝不可回显真实 API Key");
    assert.equal(sanitized.providers.custom[0].hasApiKey, true);
    // 掩码回传不应覆盖原真实密钥
    saveConfig(tmpData, { providers: { custom: [{ ...sanitized.providers.custom[0], name: accountEmail }] } });
    assert.equal(loadConfig(tmpData).providers.custom[0].apiKey, secretVal);
    console.log("[PASS 2/5] 配置持久化、掩码保护与密钥零泄露校验通过");

    // 3. 快照、越界告警、密钥防泄露检测与单文件回滚
    const srcFile = path.join(tmpRepo, "src", "app.js");
    fs.mkdirSync(path.dirname(srcFile), { recursive: true });
    fs.writeFileSync(srcFile, "export const x = 1;\n", "utf8");
    const roBase = captureBaseline(tmpRepo, ["src"], { sandbox: "read-only" });
    assert.equal(roBase.readOnly, true);
    assert.equal(Object.keys(roBase.files).length, 0);

    const snapDir = path.join(tmpData, "snapshots", "t1");
    const rwBase = captureBaseline(tmpRepo, ["src"], { sandbox: "workspace-write", snapshotDir: snapDir });
    fs.writeFileSync(srcFile, "export const x = 2;\n", "utf8");
    const changes = collectChangesAfterRun(tmpRepo, rwBase, ["src"], ["src/app.js"], { activePreset: "generic" });
    assert.equal(changes.length, 1);
    assert.equal(changes[0].addedLines, 1);
    assert.equal(changes[0].removedLines, 1);
    const rev = revertSingleFileChange(tmpRepo, changes[0]);
    assert.equal(rev.ok, true);
    assert.equal(fs.readFileSync(srcFile, "utf8"), "export const x = 1;\n");
    testIncrementalDiffCache(tmpBase);
    await testLiveFileChanges(tmpBase);
    console.log("[PASS 3/5] read-only 零扫盘、外置快照、精准行统计与单文件回滚校验通过");

    // 4. 三模式动态路由决策（Burst / Balanced / Free-Only + 纯自定义网关无官方账号场景）
    const baseCfg = {
      ...buildDefaultConfig(),
      providers: {
        ...buildDefaultConfig().providers,
        magpie: { ...buildDefaultConfig().providers.magpie, selectedModels: ["auto/deepseek-v4.1-flash"] },
      },
    };
    const policy = {
      ...buildFallbackPolicy(),
      slots: {
        ...buildFallbackPolicy().slots,
        freeFast: {
          provider: "magpie",
          model: "auto/deepseek-v4.1-flash",
          reasoningEffort: "max",
          isFreeChannel: true,
        },
      },
      eligibleModels: [
        { provider: "codex-plus", model: "gpt-6.2-astra", efforts: ["high", "xhigh"], isFreeChannel: false },
        { provider: "codex-plus", model: "gpt-6.2-sol", efforts: ["medium", "high", "xhigh"], isFreeChannel: false },
        { provider: "magpie", model: "auto/deepseek-v4.1-flash", efforts: ["max"], isFreeChannel: true },
      ],
    };
    const qRedline = { primary: { usedPercent: 93, resetsAt: Date.now() + 180 * 60000 }, secondary: { usedPercent: 95, resetsAt: Date.now() + 86400000 } };
    const qHealthy = { primary: { usedPercent: 40, resetsAt: Date.now() + 180 * 60000 }, secondary: { usedPercent: 35, resetsAt: Date.now() + 86400000 } };

    const dBurst = resolveRoutingDecision(
      { profile: "auto", tier: "L2", taskKind: "implement" },
      { config: { ...baseCfg, routing: { ...baseCfg.routing, quotaMode: "burst" } }, quota: qRedline, policy },
    );
    assert.equal(dBurst.provider, "codex-plus");
    assert.equal(dBurst.model, "gpt-6.2-sol");
    assert.equal(dBurst.reasoningEffort, "high");
    assert.equal(dBurst.channelKind, "codex-official");
    // 显式强模型别名和 L3 性能模式都使用旗舰槽位，不依赖临近额度重置。
    for (const params of [{ profile: "flagship" }, { profile: "strong" },
      { profile: "auto", tier: "L3", taskKind: "implement" }, { profile: "auto", tier: "L3", taskKind: "mechanical" }]) {
      const decision = resolveRoutingDecision(params, {
        config: { ...baseCfg, routing: { quotaMode: "burst" } }, quota: qHealthy, policy,
      });
      assert.equal(decision.model, policy.slots.plusFlagship.model);
      assert.equal(decision.reasoningEffort, policy.slots.plusFlagship.reasoningEffort);
    }

    // 性能模式在主通道额度已 100% 耗尽时自动兜底到免费池，避免直撞 429 报错
    const qExhausted = { primary: { usedPercent: 100, resetsAt: Date.now() + 180 * 60000 }, secondary: { usedPercent: 71, resetsAt: Date.now() + 86400000 } };
    const dBurstExhausted = resolveRoutingDecision(
      { profile: "auto", tier: "L2", taskKind: "implement" },
      { config: { ...baseCfg, routing: { ...baseCfg.routing, quotaMode: "burst" } }, quota: qExhausted, policy },
    );
    assert.equal(dBurstExhausted.provider, "magpie");
    assert.equal(dBurstExhausted.isFreeChannel, true);
    assert.equal(dBurstExhausted.channelKind, "magpie-free");
    assert.equal(resolveRoutingDecision({ tier: "L3" }, {
      config: { ...baseCfg, routing: { quotaMode: "burst" } }, quota: qExhausted, policy,
    }).channelKind, "magpie-free");

    const dBalRedline = resolveRoutingDecision(
      { profile: "auto", tier: "L2", taskKind: "implement" },
      { config: { ...baseCfg, routing: { ...baseCfg.routing, quotaMode: "balanced" } }, quota: qRedline, policy },
    );
    assert.equal(dBalRedline.provider, "magpie");
    assert.equal(dBalRedline.isFreeChannel, true);

    // 阈值保存后按两窗口剩余比例生效；35% 剩余不再过早降档。
    saveConfig(tmpData, { routing: { balancedThresholds: { ecoRemainingPercent: 25, freeRemainingPercent: 10 } } });
    const balancedConfig = { ...baseCfg, routing: { ...loadConfig(tmpData).routing, quotaMode: "balanced" } };
    const fixedNow = Date.now();
    const quotaLeft = (five, seven, minutes = 180) => ({
      primary: { usedPercent: 100 - five, resetsAt: fixedNow + minutes * 60_000 },
      secondary: { usedPercent: 100 - seven, resetsAt: fixedNow + 86_400_000 },
    });
    const route = (quota, overrides = {}, params = { tier: "L2" }) => resolveRoutingDecision(params,
      { config: balancedConfig, policy, quota, now: fixedNow, ...overrides });
    const weeklyLow = route(quotaLeft(65, 15));
    assert.equal(weeklyLow.slot, "plusEco");
    assert.match(weeklyLow.routingReason, /7d 剩余 15%（≤ 25%/);
    assert.equal(route(quotaLeft(35, 60)).slot, "plusPrimary");
    assert.equal(route(quotaLeft(25, 60)).slot, "plusEco");
    assert.equal(route(quotaLeft(10, 60)).slot, "freeFast");
    assert.match(route(quotaLeft(8, 60)).routingReason, /5h 剩余 8%（≤ 10%/);
    saveConfig(tmpData, { routing: { balancedThresholds: { ecoRemainingPercent: 20, freeRemainingPercent: 5 } } });
    assert.deepEqual(loadConfig(tmpData).routing.balancedThresholds, { ecoRemainingPercent: 20, freeRemainingPercent: 5 });
    const customThresholdConfig = { ...balancedConfig, routing: { ...balancedConfig.routing,
      balancedThresholds: loadConfig(tmpData).routing.balancedThresholds } };
    assert.equal(route(quotaLeft(23, 60), { config: customThresholdConfig }).slot, "plusPrimary");
    saveConfig(tmpData, { routing: { balancedThresholds: { ecoRemainingPercent: 0, freeRemainingPercent: 10 } } });
    const ecoOffConfig = { ...balancedConfig, routing: { ...balancedConfig.routing,
      balancedThresholds: loadConfig(tmpData).routing.balancedThresholds } };
    assert.equal(route(quotaLeft(65, 15), { config: ecoOffConfig }).slot, "plusPrimary");
    assert.equal(route(quotaLeft(8, 60), { config: ecoOffConfig }).slot, "freeFast");
    const allOffConfig = { ...balancedConfig, routing: { ...balancedConfig.routing,
      balancedThresholds: { ecoRemainingPercent: 0, freeRemainingPercent: 0 } } };
    assert.equal(route(quotaLeft(8, 60), { config: allOffConfig }).slot, "plusPrimary");
    saveConfig(tmpData, { routing: { balancedThresholds: { ecoRemainingPercent: 20, freeRemainingPercent: 40 } } });
    assert.deepEqual(loadConfig(tmpData).routing.balancedThresholds, { ecoRemainingPercent: 20, freeRemainingPercent: 20 });
    // 缺失或停用的免费池都不能使均衡机械任务和低额度任务抛错。
    const noFreePolicy = { ...policy, slots: { ...policy.slots, freeFast: null } };
    for (const params of [{ tier: "L2" }, { tier: "L1", taskKind: "mechanical" }]) {
      const fallback = route(quotaLeft(8, 60), { policy: noFreePolicy }, params);
      assert.equal(fallback.slot, "plusEco");
      assert.match(fallback.routingReason, /无可用免费池/);
    }
    const disabledFreeConfig = { ...balancedConfig, providers: { ...balancedConfig.providers,
      magpie: { ...balancedConfig.providers.magpie, enabled: false } } };
    assert.equal(route(quotaLeft(8, 60), { config: disabledFreeConfig }).slot, "plusEco");
    assert.equal(route(quotaLeft(65, 60), {}, { tier: "L3" }).slot, "plusFlagship");
    assert.equal(route(quotaLeft(50, 60), {}, { tier: "L3" }).slot, "plusPrimary");
    assert.equal(route(quotaLeft(65, 40), {}, { tier: "L3" }).slot, "plusPrimary");
    assert.equal(route(quotaLeft(65, 60, 90)).slot, "plusBoost");
    assert.equal(route(quotaLeft(65, 60, 90), {}, { tier: "L3" }).slot, "plusFlagship");
    assert.equal(route(null, {}, { tier: "L3" }).slot, "plusPrimary");
    assert.equal(route(quotaLeft(0, 60, -1)).slot, "plusPrimary", "已重置的观测不触发降档");
    const previews = previewRoutingMatrix({ config: balancedConfig, quota: quotaLeft(65, 60), policy, now: fixedNow });
    assert.deepEqual(previews.map(({ key, slot }) => [key, slot]), [
      ["standard", "plusPrimary"], ["complex", "plusFlagship"], ["mechanical", "freeFast"],
    ]);
    for (const [index, params] of [{ tier: "L2" }, { tier: "L3" }, { tier: "L1", taskKind: "mechanical" }].entries()) {
      const decision = route(quotaLeft(65, 60), {}, params);
      for (const field of ["slot", "model", "reasoningEffort", "provider", "channelKind"]) assert.equal(previews[index][field], decision[field]);
      assert.equal(previews[index].reason, decision.routingReason);
      assert.ok(!Object.hasOwn(previews[index], "providerConfig"));
    }
    assert.ok(previewRoutingMatrix({ config: { ...balancedConfig, routing: { quotaMode: "free_only" } },
      quota: null, policy: noFreePolicy, now: fixedNow }).every((row) => row.unavailable && row.reason));

    const dFreeOnly = resolveRoutingDecision(
      { profile: "auto", tier: "L2", taskKind: "implement" },
      { config: { ...baseCfg, routing: { ...baseCfg.routing, quotaMode: "free_only" } }, quota: qHealthy, policy },
    );
    assert.equal(dFreeOnly.isFreeChannel, true);

    // 验证纯 OpenAI 兼容自定义网关用户（关闭官方 Codex 账号）仍可自动路由
    const customOnlyCfg = {
      ...buildDefaultConfig(),
      providers: {
        codexPlus: { enabled: false },
        magpie: { ...buildDefaultConfig().providers.magpie, enabled: false, selectedModels: [] },
        custom: [{ id: "openrouter_1", name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", apiKey: "sk-demo", wireApi: "chat_completions", models: ["deepseek/deepseek-v4"], defaultEffort: "high", isFree: false, enabled: true }],
      },
    };
    const { computeDynamicPolicy } = await import("../src/core/model_policy.mjs");
    // 以持久配置驱动槽位重算：锁定后走指定模型，清空后与原自动策略一致。
    const inventory = { codex: { models: policy.eligibleModels.filter((entry) => entry.provider === "codex-plus")
      .map((entry) => ({ slug: entry.model, efforts: entry.efforts })) } };
    const automaticPolicy = computeDynamicPolicy(null, inventory, baseCfg, null);
    saveConfig(tmpData, { routing: { slotOverrides: { plusPrimary: "codex-plus:gpt-6.2-astra xhigh" } } });
    const lockedCfg = { ...baseCfg, routing: { quotaMode: "burst", slotOverrides: loadConfig(tmpData).routing.slotOverrides } };
    const lockedPolicy = computeDynamicPolicy(null, inventory, lockedCfg, automaticPolicy);
    assert.equal(lockedPolicy.slots.plusPrimary.reason, "用户锁定");
    const locked = resolveRoutingDecision({ tier: "L2" }, { config: lockedCfg, quota: qHealthy, policy: lockedPolicy });
    assert.equal(locked.model, "gpt-6.2-astra");
    assert.equal(locked.reasoningEffort, "xhigh");
    assert.ok(locked.routingReason.includes("用户锁定"));
    saveConfig(tmpData, { routing: { slotOverrides: { plusPrimary: "" } } });
    lockedCfg.routing.slotOverrides = loadConfig(tmpData).routing.slotOverrides;
    const restoredPolicy = computeDynamicPolicy(null, inventory, lockedCfg, lockedPolicy);
    assert.deepEqual(restoredPolicy.slots.plusPrimary, automaticPolicy.slots.plusPrimary);
    const invalidLock = computeDynamicPolicy(null, inventory, { ...baseCfg,
      routing: { slotOverrides: { freeFast: "codex-plus:gpt-6.2-astra high" } } }, null);
    assert.ok(invalidLock.invalidOverrides.includes("freeFast"), "免费槽位不能锁定官方付费模型");
    const customPolicy = computeDynamicPolicy(null, { codex: { models: [] }, magpie: null, custom: [] }, customOnlyCfg, null);
    assert.equal(customPolicy.slots.plusPrimary?.provider, "openrouter_1");
    assert.equal(customPolicy.slots.plusPrimary?.model, "deepseek/deepseek-v4");
    const dCustomOnly = resolveRoutingDecision({ profile: "auto", tier: "L2", taskKind: "implement" }, { config: customOnlyCfg, quota: null, policy: customPolicy });
    assert.equal(dCustomOnly.provider, "openrouter_1");
    assert.equal(dCustomOnly.channelKind, "custom-api");
    const customFreeCfg = { ...customOnlyCfg, providers: { ...customOnlyCfg.providers,
      custom: customOnlyCfg.providers.custom.map((provider) => ({ ...provider, isFree: true })) } };
    const customFreePolicy = computeDynamicPolicy(null, {}, customFreeCfg, null);
    assert.equal(resolveRoutingDecision({ tier: "L2" }, { config: customFreeCfg, quota: qHealthy, policy: customFreePolicy }).channelKind, "custom-free");
    const paidMagpieCfg = { ...baseCfg, providers: { ...baseCfg.providers,
      magpie: { ...baseCfg.providers.magpie, selectedModels: ["group/gpt-6.2-sol"] } } };
    assert.equal(resolveRoutingDecision({ provider: "magpie", model: "group/gpt-6.2-sol", reasoningEffort: "high" }, {
      config: paidMagpieCfg, quota: qHealthy, policy: { ...policy, eligibleModels: [
        ...policy.eligibleModels, { provider: "magpie", model: "group/gpt-6.2-sol", efforts: ["high"], isFreeChannel: false },
      ] },
    }).channelKind, "magpie-paid");
    console.log("[PASS 4/5] Burst / Balanced / Free-Only 及纯自定义网关无官方账号路由校验通过");

    // 5. 真实 MCP Stdio Server 全套工具与帧预算回归
    testLegacyUsageLedger(tmpBase, tmpRepo);
    const db = new DeckDb(tmpData);
    db.createTask({ id: "t_demo", title: "Demo Task", repoPath: tmpRepo, status: "done", model: "gpt-6.2-sol", reasoningEffort: "high" });
    db.close();

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [path.join(ROOT, "src", "server.mjs"), `--data-dir=${tmpData}`],
    });
    client = new Client({ name: "agent-deck-smoke", version: "2.0.0" });
    await client.connect(transport);

    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    for (const req of [
      "deck_open", "deck_dispatch", "deck_status", "deck_read_result", "deck_feedback", "deck_close",
      "ui_get_snapshot", "ui_get_file_diff", "ui_revert_file", "ui_cancel_task", "ui_resume_task",
      "ui_add_human_note", "ui_sync_model_policy", "ui_set_quota_mode", "ui_detect_environment",
      "ui_save_config", "ui_test_provider", "ui_check_update", "ui_install_update",
    ]) {
      assert.ok(names.includes(req), `缺少必需工具：${req}`);
    }
    assert.equal(tools.length, 19);
    assert.deepEqual(tools.find((tool) => tool.name === "ui_install_update")._meta?.ui?.visibility, ["app"]);

    // 无参自检返回固定字段，保留既有工单列表，并验证所有配置标识和凭据均隔离。
    assert.equal(tools.find((tool) => tool.name === "deck_status").annotations?.readOnlyHint, true);
    const statusRes = await client.callTool({ name: "deck_status" });
    assert.ok(!statusRes.isError);
    const { tasks, pluginHealth } = JSON.parse(statusRes.content[0].text);
    assert.deepEqual(tasks.map((task) => task.id), ["t_demo"]);
    assert.deepEqual(pluginHealth, {
      version: readPackageVersion(ROOT), mcpConnected: true, dispatchAvailable: true,
      nodeVersion: process.versions.node, nodeSupported: true, rulesPresent: true, rulesMode: "auto",
      dataDirReady: true, readyChannels: ["codex-plus", "magpie", "custom"], issueCode: "",
    });
    const statusJson = JSON.stringify(statusRes);
    for (const privateValue of [secretVal, magpieSecret, accountEmail, customGatewayUrl, "my_gw"]) {
      assert.ok(!statusJson.includes(privateValue), "插件自检仅可返回通道类别，不可返回配置或凭据");
    }

    // 用隔离目录覆盖规则缺失和手动按需，确认自检不会创建数据目录或数据库。
    const appRoot = path.join(tmpBase, "health-plugin");
    const dataDir = path.join(appRoot, "data");
    const config = { providers: { codexPlus: { enabled: false }, magpie: { enabled: false }, custom: [{ enabled: false }] } };
    const healthInput = { appRoot, dataDir, config };
    const missingRules = buildPluginHealth(healthInput);
    assert.equal(missingRules.rulesPresent, false);
    assert.equal(missingRules.rulesMode, "missing");
    assert.equal(missingRules.issueCode, "rules_missing");
    assert.equal(missingRules.dataDirReady, false);
    fs.mkdirSync(path.join(appRoot, "rules"), { recursive: true });
    fs.writeFileSync(path.join(appRoot, "rules", "AGENTS.md"), "# 手动按需模式\n", "utf8");
    const manualRules = buildPluginHealth(healthInput);
    assert.equal(manualRules.rulesPresent, true);
    assert.equal(manualRules.rulesMode, "manual");
    assert.equal(manualRules.issueCode, "no_provider_enabled");
    assert.deepEqual(manualRules.readyChannels, []);
    assert.equal(fs.existsSync(dataDir), false);

    const htmlRes = await client.readResource({ uri: "ui://agent-deck/app.html" });
    assert.equal(htmlRes.contents[0].mimeType, "text/html;profile=mcp-app");
    assert.ok(htmlRes.contents[0].text.includes("AgentDeck"));

    const openRes = await client.callTool({ name: "deck_open", arguments: {} });
    assert.ok(!openRes.isError);
    assert.ok(!JSON.stringify(openRes).includes(secretVal), "deck_open 绝不可泄露自定义网关明文 API Key");
    assert.ok(!JSON.stringify(openRes).includes("baseline"), "deck_open 绝不可包含 baseline");
    assert.deepEqual(openRes.structuredContent.pluginHealth, pluginHealth);
    assert.equal(openRes.structuredContent.updateInstall.phase, "idle");
    assert.deepEqual(openRes.structuredContent.routingPreview.map((row) => row.key), ["standard", "complex", "mechanical"]);
    const thresholdRes = await client.callTool({ name: "ui_save_config", arguments: {
      patch: { routing: { balancedThresholds: { ecoRemainingPercent: 30, freeRemainingPercent: 12 } } },
    } });
    assert.ok(!thresholdRes.isError);
    assert.deepEqual(thresholdRes.structuredContent.config.routing.balancedThresholds, { ecoRemainingPercent: 30, freeRemainingPercent: 12 });
    for (const balancedThresholds of [{ ecoRemainingPercent: -1 }, { freeRemainingPercent: 81 },
      { ecoRemainingPercent: 2.5 }, { freeRemainingPercent: "10" }, { unknown: 1 }]) {
      const invalid = await client.callTool({ name: "ui_save_config", arguments: { patch: { routing: { balancedThresholds } } } });
      assert.ok(invalid.isError, "阈值 Schema 必须拒绝越界、小数、字符串和未知字段");
    }

    const modeRes = await client.callTool({ name: "ui_set_quota_mode", arguments: { mode: "free_only" } });
    assert.ok(!modeRes.isError);
    assert.equal(modeRes.structuredContent.config.routing.quotaMode, "free_only");

    // 5b. 验证 Magpie 代理转发的 Codex 配额采集与过期窗口自动识别
    const fakeCodexHome = path.join(tmpBase, "codex-home");
    const fakeRolloutDir = path.join(fakeCodexHome, "sessions", "2026", "11", "27");
    fs.mkdirSync(fakeRolloutDir, { recursive: true });
    const pastSec = Math.floor((Date.now() - 600_000) / 1000);
    const futureSec = Math.floor((Date.now() + 86_400_000) / 1000);
    fs.writeFileSync(
      path.join(fakeRolloutDir, "rollout-2026-11-27T11-00-00-01a21b16-eae1-7811-ba70-d0c29bec038a.jsonl"),
      [
        JSON.stringify({ type: "session_meta", payload: { model_provider: "magpie" } }),
        JSON.stringify({
          timestamp: new Date().toISOString(),
          type: "event_msg",
          payload: {
            type: "token_count",
            rate_limits: {
              limit_id: "codex",
              plan_type: "plus",
              primary: { used_percent: 90, window_minutes: 300, resets_at: pastSec },
              secondary: { used_percent: 14, window_minutes: 10080, resets_at: futureSec },
            },
          },
        }),
      ].join("\n"),
      "utf8",
    );
    const { readLatestCodexQuota, getLatestCodexQuota, readCodexThreadTelemetry } = await import("../src/core/telemetry.mjs");
    const qSample = readLatestCodexQuota({ runtimes: { codex: { codexHome: fakeCodexHome } } }, { force: true });
    assert.ok(qSample, "应识别 Magpie 透传的 Codex 官方配额");
    assert.equal(qSample.primary.usedPercent, 90);
    assert.equal(qSample.primary.expired, true, "超过 resets_at 的 5h 窗口应标记 expired=true");
    assert.equal(qSample.secondary.usedPercent, 14);
    assert.equal(qSample.secondary.expired, false);

    // 同一线程跨过 5h 重置，7d 仍在原窗口。两个窗口的样本分开上报。
    const resetThread = "01a21b16-eae1-7811-ba70-d0c29bec038b";
    const quotaEvents = [
      { primary: { used_percent: 89, resets_at: pastSec } },
      { secondary: { used_percent: 14, resets_at: futureSec } },
      { primary: { used_percent: 4, resets_at: pastSec + 18_000 } },
      { secondary: { used_percent: 17, resets_at: futureSec } },
    ].map((rate_limits) => JSON.stringify({ type: "event_msg", payload: { type: "token_count", rate_limits } }));
    fs.writeFileSync(path.join(fakeRolloutDir, `rollout-reset-${resetThread}.jsonl`), quotaEvents.join("\n"), "utf8");
    const resetTelemetry = readCodexThreadTelemetry(resetThread, { runtimes: { codex: { codexHome: fakeCodexHome } } }, { fresh: true });
    assert.deepEqual([resetTelemetry.primaryDelta, resetTelemetry.secondaryDelta], [4, 3]);

    // 5c. 验证实时配额接口优先查询与 forceLive 立即更新（使用本地回环模拟服务，绝不依赖外网）
    let liveHits = 0;
    const mockUsageServer = http.createServer((req, res) => {
      liveHits += 1;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        plan_type: "pro",
        rate_limit: {
          primary_window: { used_percent: liveHits === 1 ? 12 : 15, limit_window_seconds: 18000, reset_at: futureSec },
          secondary_window: { used_percent: 17, limit_window_seconds: 604800, reset_at: futureSec },
        },
      }));
    });
    await new Promise((r) => mockUsageServer.listen(0, "127.0.0.1", r));
    try {
      const { port } = mockUsageServer.address();
      fs.writeFileSync(path.join(fakeCodexHome, "auth.json"), JSON.stringify({ tokens: { access_token: "demo_tok", account_id: "acct_demo" } }), "utf8");
      const mockUrl = `http://127.0.0.1:${port}/wham/usage`;
      const qLive1 = await getLatestCodexQuota({ runtimes: { codex: { codexHome: fakeCodexHome } } }, { usageUrl: mockUrl });
      assert.equal(qLive1.source, "live");
      assert.equal(qLive1.planType, "pro");
      assert.equal(qLive1.primary.usedPercent, 12);
      const qCached = await getLatestCodexQuota({ runtimes: { codex: { codexHome: fakeCodexHome } } }, { usageUrl: mockUrl });
      assert.equal(qCached.primary.usedPercent, 12, "60s 缓存期内常规轮询不应重复请求实时接口");
      const qForced = await getLatestCodexQuota({ runtimes: { codex: { codexHome: fakeCodexHome } } }, { forceLive: true, usageUrl: mockUrl });
      assert.equal(qForced.primary.usedPercent, 15, "forceLive=true（点击刷新）必须强制拉取最新实时配额");
      assert.equal(liveHits, 2);
    } finally {
      mockUsageServer.close();
    }

    // 5d. 验证动态版本号比较与 GitHub Releases 自动/手动更新检查
    assert.equal(compareVersions("v2.1.0", "2.0.0"), 1);
    assert.equal(compareVersions("2.1.0", "2.1.0"), 0);
    assert.equal(compareVersions("2.1.0-beta.1", "2.1.0"), -1);
    assert.ok(/^\d+\.\d+\.\d+/.test(readPackageVersion(ROOT)));
    let relHits = 0;
    const mockReleaseServer = http.createServer((req, res) => {
      relHits += 1;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        tag_name: "v2.9.0",
        name: "AgentDeck v2.9.0",
        body: "## 中文更新说明\n- 新增更新弹框与双语日志",
        published_at: new Date().toISOString(),
        html_url: "https://github.com/BigBlueBaby/agent-deck/releases/tag/v2.9.0",
      }));
    });
    await new Promise((r) => mockReleaseServer.listen(0, "127.0.0.1", r));
    try {
      const { port } = mockReleaseServer.address();
      const relUrl = `http://127.0.0.1:${port}/releases/latest`;
      const u1 = await checkForUpdates({ currentVersion: "2.1.0", releasesUrl: relUrl });
      assert.equal(u1.hasUpdate, true);
      assert.equal(u1.latestVersion, "2.9.0");
      assert.ok(u1.releaseNotes.includes("新增更新弹框"));
      await checkForUpdates({ currentVersion: "2.1.0", releasesUrl: relUrl });
      assert.equal(relHits, 1, "6h 缓存期内不应重复请求 GitHub Releases");
      await checkForUpdates({ currentVersion: "2.1.0", force: true, releasesUrl: relUrl });
      assert.equal(relHits, 2, "force=true 应强制重新请求 GitHub Releases");
    } finally {
      mockReleaseServer.close();
    }

    // 1. 使用内存响应隔离公网，覆盖 Atom、环境覆盖、API 回退和凭据边界。
    const atomUrl = "https://github.com/BigBlueBaby/agent-deck/releases.atom";
    const apiUrl = "https://api.github.com/repos/BigBlueBaby/agent-deck/releases/latest";
    const atom = `<?xml version="1.0"?><feed><entry><id>tag:github.com:release/v2.9.1</id><title>AgentDeck &amp; Precision</title><updated>2026-12-02T08:00:00Z</updated><link href="https://github.com/BigBlueBaby/agent-deck/releases/tag/v2.9.1" rel="alternate"/><content type="html">&lt;h2&gt;更新说明&lt;/h2&gt;&lt;p&gt;清晰 &amp;amp; 安全&lt;br/&gt;下一行&lt;/p&gt;&lt;ul&gt;&lt;li&gt;&lt;strong&gt;蓝色&lt;/strong&gt; &lt;code&gt;Codex&lt;/code&gt;&lt;/li&gt;&lt;/ul&gt;</content></entry></feed>`;
    const originalFetch = globalThis.fetch;
    const savedReleaseEnv = process.env.AGENT_DECK_RELEASES_URL;
    const savedGithubToken = process.env.GITHUB_TOKEN;
    const savedGhToken = process.env.GH_TOKEN;
    const requests = [];
    const restoreEnv = (key, value) => value === undefined ? delete process.env[key] : process.env[key] = value;
    try {
      process.env.GITHUB_TOKEN = "test-only-token";
      delete process.env.GH_TOKEN;
      globalThis.fetch = async (url, options) => {
        requests.push({ url, headers: options.headers });
        return new Response(atom, { headers: { "Content-Type": "application/atom+xml" } });
      };
      const atomStatus = await checkForUpdates({ currentVersion: "2.1.0", force: true, releasesUrl: atomUrl });
      assert.equal(atomStatus.latestVersion, "2.9.1");
      assert.equal(atomStatus.releaseName, "AgentDeck & Precision");
      assert.equal(atomStatus.publishedAt, "2026-12-02T08:00:00Z");
      assert.equal(atomStatus.releaseUrl, "https://github.com/BigBlueBaby/agent-deck/releases/tag/v2.9.1");
      assert.ok(atomStatus.releaseNotes.includes("## 更新说明"));
      assert.ok(atomStatus.releaseNotes.includes("清晰 & 安全\n下一行"));
      assert.ok(atomStatus.releaseNotes.includes("- **蓝色** `Codex`"));
      assert.ok(!/<\/?(?:p|li|code|strong)\b/.test(atomStatus.releaseNotes));
      assert.equal(requests.length, 1, "Atom 成功不得请求 API");
      assert.equal(requests[0].headers.Authorization, undefined);

      process.env.AGENT_DECK_RELEASES_URL = "http://127.0.0.1/releases.atom";
      const overridden = await checkForUpdates({ currentVersion: "2.1.0", force: true });
      assert.equal(overridden.latestVersion, "2.9.1", "环境覆盖支持 Atom");
      assert.equal(requests.at(-1).url, process.env.AGENT_DECK_RELEASES_URL);
      assert.equal(requests.at(-1).headers.Authorization, undefined);
      globalThis.fetch = async () => new Response(atom, { headers: { "Content-Type": "text/plain" } });
      assert.equal((await checkForUpdates({ force: true, releasesUrl: "http://127.0.0.1/sniff" })).latestVersion, "2.9.1");
      const idAtom = `<feed><entry><id>tag:github.com:release/v2.9.3</id><title><![CDATA[指挥台]]></title><link rel='alternate' href='https://github.com/BigBlueBaby/agent-deck/releases'/><content type='html'><![CDATA[<h1>日志</h1><p>${"说明".repeat(4500)}</p><script>doNotKeep()</script>]]></content></entry></feed>`;
      globalThis.fetch = async () => new Response(idAtom);
      const idStatus = await checkForUpdates({ force: true, releasesUrl: "http://127.0.0.1/id" });
      assert.equal(idStatus.latestVersion, "2.9.3", "缺少 tag 链接时从 id 解析版本");
      assert.equal(idStatus.releaseName, "指挥台");
      assert.equal(idStatus.releaseNotes.length, 8000, "CDATA 日志限制 8000 字符");
      assert.ok(!idStatus.releaseNotes.includes("doNotKeep"));
      let ttlHits = 0;
      globalThis.fetch = async () => { ttlHits += 1; return new Response(atom); };
      const ttlUrl = "http://127.0.0.1/ttl";
      await checkForUpdates({ force: true, releasesUrl: ttlUrl });
      const realNow = Date.now;
      const startTime = realNow();
      try {
        Date.now = () => startTime + 6 * 3_600_000 - 1000;
        await checkForUpdates({ releasesUrl: ttlUrl });
        assert.equal(ttlHits, 1, "6h 之前使用缓存");
        Date.now = () => startTime + 6 * 3_600_000 + 1000;
        await checkForUpdates({ releasesUrl: ttlUrl });
        assert.equal(ttlHits, 2, "6h 过期后重新请求");
      } finally { Date.now = realNow; }

      // 2. Atom 限流、空 feed 均回退；并发强刷共用请求，但按调用方版本计算。
      for (const primaryStatus of [403, 200]) {
        requests.length = 0;
        globalThis.fetch = async (url, options) => {
          requests.push({ url, headers: options.headers });
          if (url === atomUrl) return new Response(primaryStatus === 200 ? "<feed/>" : "", { status: primaryStatus });
          return new Response(JSON.stringify({ tag_name: "v2.9.2", body: "API 回退" }), { headers: { "Content-Type": "application/json" } });
        };
        const [older, newer] = await Promise.all([
          checkForUpdates({ currentVersion: "2.1.0", force: true, releasesUrl: atomUrl, mirrorMode: "direct" }),
          checkForUpdates({ currentVersion: "3.0.0", force: true, releasesUrl: atomUrl, mirrorMode: "direct" }),
        ]);
        assert.equal(older.latestVersion, "2.9.2");
        assert.equal(older.hasUpdate, true);
        assert.equal(newer.hasUpdate, false);
        assert.deepEqual(requests.map((request) => request.url), [atomUrl, apiUrl]);
        assert.equal(requests[0].headers.Authorization, undefined);
        assert.equal(requests[1].headers.Authorization, "Bearer test-only-token");
      }
      delete process.env.GITHUB_TOKEN;
      process.env.GH_TOKEN = "test-only-gh-token";
      requests.length = 0;
      globalThis.fetch = async (url, options) => {
        requests.push({ url, headers: options.headers });
        return new Response("", { status: 429 });
      };
      const limited = await checkForUpdates({ currentVersion: "2.1.0", force: true, releasesUrl: atomUrl, mirrorMode: "direct" });
      assert.equal(limited.error, "updateCheckRateLimited");
      assert.equal(limited.latestVersion, "2.9.2", "失败保留最后成功结果");
      assert.equal(requests[1].headers.Authorization, "Bearer test-only-gh-token");
      assert.equal(getCachedUpdateStatus("3.0.0", atomUrl).hasUpdate, false);
      requests.length = 0;
      await checkForUpdates({ force: true, releasesUrl: "http://127.0.0.1/limited" });
      assert.equal(requests.length, 1, "自定义源失败不得意外请求公网回退");
      assert.equal(requests[0].headers.Authorization, undefined);
      globalThis.fetch = async () => { throw new Error("network unavailable"); };
      assert.equal((await checkForUpdates({ force: true, releasesUrl: "http://127.0.0.1/offline" })).error, "updateCheckFailed");
    } finally {
      globalThis.fetch = originalFetch;
      restoreEnv("AGENT_DECK_RELEASES_URL", savedReleaseEnv);
      restoreEnv("GITHUB_TOKEN", savedGithubToken);
      restoreEnv("GH_TOKEN", savedGhToken);
    }

    await testSelfUpdate(tmpBase, atom);
    console.log("[PASS 5/5] MCP Stdio 握手、19 个工具、脱敏隔离、实时配额与安全自更新验收通过");
    await client.close();
    client = null;
  } finally {
    if (client) {
      try { await client.close(); } catch {}
    }
    await sleep(150);
    try { fs.rmSync(tmpBase, { recursive: true, force: true, maxRetries: 4, retryDelay: 150 }); } catch {}
  }
}

main().catch((err) => {
  console.error("[FAIL SMOKE]", err);
  process.exit(1);
});
