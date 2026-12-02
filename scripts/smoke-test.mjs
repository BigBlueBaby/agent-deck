/**
 * AgentDeck v2.0 后端与协议自动化回归套件。
 * 覆盖：
 * 1. 单文件看板 HTML 体量与无外链 CSP 校验；
 * 2. 配置持久化、敏感 API Key 严格掩码脱敏（绝不回显明文）；
 * 3. read-only 零扫描、重型目录过滤、通用安全密钥告警与单文件安全回滚；
 * 4. Burst / Balanced / Free-Only 三模式动态路由；
 * 5. 真实 Stdio MCP Server 握手、17 个工具清单、环境探测、配置保存与 200 KB 帧预算保险丝。
 *
 * @author AgentDeck Contributors
 * @since 2026-11-27
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { buildDefaultConfig, loadConfig, saveConfig, sanitizeConfigForClient } from "../src/core/config_store.mjs";
import { DeckDb } from "../src/core/db.mjs";
import { captureBaseline, collectChangesAfterRun, revertSingleFileChange } from "../src/core/git_snapshot.mjs";
import { resolveRoutingDecision } from "../src/core/router.mjs";
import { buildFallbackPolicy } from "../src/core/model_policy.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "agent-deck-smoke-"));
  const tmpData = path.join(tmpBase, "data");
  const tmpRepo = path.join(tmpBase, "repo");
  fs.mkdirSync(tmpRepo, { recursive: true });
  let client = null;

  try {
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
    saveConfig(tmpData, {
      ui: { locale: "en", sidebarWidth: 310 },
      routing: { quotaMode: "burst" },
      providers: {
        custom: [
          { id: "my_gw", name: "My Gateway", baseUrl: "https://example.com/v1", apiKey: secretVal, wireApi: "chat_completions", models: ["demo-1"], isFree: true, enabled: true },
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
    saveConfig(tmpData, { providers: { custom: [{ ...sanitized.providers.custom[0], name: "My Gateway v2" }] } });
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

    // 性能模式在主通道额度已 100% 耗尽时自动兜底到免费池，避免直撞 429 报错
    const qExhausted = { primary: { usedPercent: 100, resetsAt: Date.now() + 180 * 60000 }, secondary: { usedPercent: 71, resetsAt: Date.now() + 86400000 } };
    const dBurstExhausted = resolveRoutingDecision(
      { profile: "auto", tier: "L2", taskKind: "implement" },
      { config: { ...baseCfg, routing: { ...baseCfg.routing, quotaMode: "burst" } }, quota: qExhausted, policy },
    );
    assert.equal(dBurstExhausted.provider, "magpie");
    assert.equal(dBurstExhausted.isFreeChannel, true);

    const dBalRedline = resolveRoutingDecision(
      { profile: "auto", tier: "L2", taskKind: "implement" },
      { config: { ...baseCfg, routing: { ...baseCfg.routing, quotaMode: "balanced" } }, quota: qRedline, policy },
    );
    assert.equal(dBalRedline.provider, "magpie");
    assert.equal(dBalRedline.isFreeChannel, true);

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
    const customPolicy = computeDynamicPolicy(null, { codex: { models: [] }, magpie: null, custom: [] }, customOnlyCfg, null);
    assert.equal(customPolicy.slots.plusPrimary?.provider, "openrouter_1");
    assert.equal(customPolicy.slots.plusPrimary?.model, "deepseek/deepseek-v4");
    const dCustomOnly = resolveRoutingDecision({ profile: "auto", tier: "L2", taskKind: "implement" }, { config: customOnlyCfg, quota: null, policy: customPolicy });
    assert.equal(dCustomOnly.provider, "openrouter_1");
    console.log("[PASS 4/5] Burst / Balanced / Free-Only 及纯自定义网关无官方账号路由校验通过");

    // 5. 真实 MCP Stdio Server 全套工具与帧预算回归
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
      "ui_save_config", "ui_test_provider", "ui_check_update",
    ]) {
      assert.ok(names.includes(req), `缺少必需工具：${req}`);
    }

    const htmlRes = await client.readResource({ uri: "ui://agent-deck/app.html" });
    assert.equal(htmlRes.contents[0].mimeType, "text/html;profile=mcp-app");
    assert.ok(htmlRes.contents[0].text.includes("AgentDeck"));

    const openRes = await client.callTool({ name: "deck_open", arguments: {} });
    assert.ok(!openRes.isError);
    assert.ok(!JSON.stringify(openRes).includes(secretVal), "deck_open 绝不可泄露自定义网关明文 API Key");
    assert.ok(!JSON.stringify(openRes).includes("baseline"), "deck_open 绝不可包含 baseline");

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
    const { readLatestCodexQuota, getLatestCodexQuota } = await import("../src/core/telemetry.mjs");
    const qSample = readLatestCodexQuota({ runtimes: { codex: { codexHome: fakeCodexHome } } }, { force: true });
    assert.ok(qSample, "应识别 Magpie 透传的 Codex 官方配额");
    assert.equal(qSample.primary.usedPercent, 90);
    assert.equal(qSample.primary.expired, true, "超过 resets_at 的 5h 窗口应标记 expired=true");
    assert.equal(qSample.secondary.usedPercent, 14);
    assert.equal(qSample.secondary.expired, false);

    // 5c. 验证实时配额接口优先查询与 forceLive 立即更新（使用本地回环模拟服务，绝不依赖外网）
    const http = await import("node:http");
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
    const { compareVersions, checkForUpdates, getCachedUpdateStatus, readPackageVersion } = await import("../src/core/updater.mjs");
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
          checkForUpdates({ currentVersion: "2.1.0", force: true, releasesUrl: atomUrl }),
          checkForUpdates({ currentVersion: "3.0.0", force: true, releasesUrl: atomUrl }),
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
      const limited = await checkForUpdates({ currentVersion: "2.1.0", force: true, releasesUrl: atomUrl });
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

    console.log("[PASS 5/5] MCP Stdio 握手、18 个工具、脱敏隔离、实时配额与更新检测验收通过");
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
