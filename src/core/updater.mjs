/**
 * AgentDeck 版本号单源读取与 GitHub Releases 自动/手动检查更新引擎。
 * 特性：
 * 1. 版本号唯一来源于 package.json，彻底消除硬编码；
 * 2. 默认 6 小时内存缓存 + 并发单飞去重（single-flight），后台非阻塞拉取，绝不拖慢看板首屏；
 * 3. 支持 force=true 手动立即检查，支持 AGENT_DECK_RELEASES_URL 覆盖以便离线/本地回环回归测试；
 * 4. 网络不可达或限流时优雅降级返回可读状态，永不抛出未捕获异常。
 *
 * @author BigBlueBaby & AgentDeck Contributors
 * @since 2026-12-02
 */
import fs from "node:fs";
import path from "node:path";
import { createHash, timingSafeEqual } from "node:crypto";
import { setImmediate as yieldToIO, setTimeout as delay } from "node:timers/promises";
import { extractTarGz } from "./tar_bundle.mjs";

const DEFAULT_RELEASES_URL = "https://github.com/BigBlueBaby/agent-deck/releases.atom";
const RELEASES_API = "https://api.github.com/repos/BigBlueBaby/agent-deck/releases";
const FALLBACK_RELEASES_URL = `${RELEASES_API}/latest`;
const DEFAULT_RELEASE_PAGE = "https://github.com/BigBlueBaby/agent-deck/releases";
const UPDATE_TTL_MS = 6 * 3_600_000;
const MAX_NOTES_CHARS = 8_000;
const MAX_BUNDLE_BYTES = 25 * 1024 * 1024;
const VERSION_PATTERN = /^v?\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/i;
const RELEASE_ENTRIES = new Set([
  // 同时识别新旧英文/中文文档路径，使旧中文副本进入备份和废弃文件清理流程。
  "plugin.json", "mcp_config.json", "package.json", "LICENSE", "README.md", "README.en.md", "README.zh-CN.md", "CHANGELOG.md",
  "assets", "rules", "skills", "src", "dist", "scripts",
]);
const RELEASE_ENTRIES_FOLDED = new Set([...RELEASE_ENTRIES].map((entry) => entry.toLowerCase()));
const PROTECTED_ENTRIES = new Set([".git", ".data", "node_modules", "plugin_data", "test-screenshots"]);

export const DEFAULT_MIRRORS = Object.freeze([
  "https://gh-proxy.com/", "https://edgeone.gh-proxy.org/", "https://hk.gh-proxy.org/",
  "https://gh-proxy.org/", "https://cdn.gh-proxy.org/",
]);
const GITHUB_ASSET_ORIGINS = new Set([
  "https://release-assets.githubusercontent.com", "https://objects.githubusercontent.com",
  "https://github-releases.githubusercontent.com",
]);
const MIRROR_ORIGINS = new Set(DEFAULT_MIRRORS.map((prefix) => new URL(prefix).origin));

const cache = new Map();
const inFlight = new Map();
let installState = { phase: "idle" };
let installing;

/** 镜像前缀允许 HTTPS 和回环测试 HTTP，拒绝凭据、查询、片段和反斜杠。 */
export function normalizeMirrorPrefix(raw) {
  const input = typeof raw === "string" ? raw.trim() : "";
  if (input.length > 512 || !/^https?:\/\/[^/]/i.test(input) || /[\\?#\s\x00-\x1f\x7f]/.test(input)
      || input.split("/")[2].includes("@")) return "";
  try {
    const url = new URL(input);
    if (url.protocol === "http:" && !["127.0.0.1", "localhost"].includes(url.hostname)) return "";
    const prefix = url.href.endsWith("/") ? url.href : `${url.href}/`;
    return prefix.length <= 512 ? prefix : "";
  } catch {
    return "";
  }
}

/** 按用户设置排列来源，去除重复前缀并保留每个候选实际使用的通道。 */
export function buildCandidateUrls(targetUrl, { mirrorMode = "auto", customMirror = "", mirrors = DEFAULT_MIRRORS } = {}) {
  const direct = { source: "direct", url: targetUrl };
  if (mirrorMode === "direct") return [direct];
  const custom = normalizeMirrorPrefix(customMirror);
  const proxy = (source) => ({ source, url: `${source}${targetUrl}` });
  const defaults = [...new Set(mirrors.map(normalizeMirrorPrefix).filter((prefix) => prefix && prefix !== custom))].map(proxy);
  const preferred = custom ? [proxy(custom)] : [];
  return mirrorMode === "mirror" ? [...preferred, ...defaults, direct] : [...preferred, direct, ...defaults];
}

/** 从 Release tag 生成固定官方仓库的资产地址，避免镜像元数据改写下载锚点。 */
function releaseAssets(version, tag = `v${version}`) {
  const assetName = `agent-deck-v${version}.tar.gz`;
  const base = `${DEFAULT_RELEASE_PAGE}/download/${encodeURIComponent(tag)}`;
  return { assetName, downloadUrl: `${base}/${encodeURIComponent(assetName)}`, checksumUrl: `${base}/SHA256SUMS.txt` };
}

/** 解码 XML 和常见 HTML 实体，不执行发布说明中的任何标记。 */
function decodeEntities(text) {
  const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…" };
  return String(text).replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, name) => {
    if (name[0] !== "#") return entities[name.toLowerCase()] ?? entity;
    const code = name[1].toLowerCase() === "x" ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : "�";
  });
}

/** 将 Atom HTML 说明还原为 Markdown，保留段落、列表与强调，最多 8000 字符。 */
function readableNotes(html) {
  return decodeEntities(html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<h([1-4])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, level, text) => `\n\n${"#".repeat(Number(level))} ${text}\n\n`)
    .replace(/<li\b[^>]*>/gi, "\n- ").replace(/<\/li>/gi, "\n")
    .replace(/<\/?(?:p|ul|ol|div|pre)\b[^>]*>/gi, "\n\n")
    .replace(/<br\b[^>]*\/?\s*>/gi, "\n")
    .replace(/<\/?(?:strong|b)\b[^>]*>/gi, "**")
    .replace(/<\/?code\b[^>]*>/gi, "`")
    .replace(/<[^>]*>/g, ""))
    .replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX_NOTES_CHARS);
}

/** 从首条 Atom 发布记录提取 tag、时间及说明；无 entry 或版本无效时交给 API 回退。 */
function parseAtom(xml) {
  const entry = xml.match(/<entry\b[^>]*>([\s\S]*?)<\/entry>/i)?.[1];
  if (!entry) throw new Error("updateCheckFailed");
  const content = (name) => entry.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)<\\/${name}>`, "i"))?.[1] ?? "";
  const text = (name) => decodeEntities(content(name).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1"));
  const links = [...entry.matchAll(/<link\b[^>]*\bhref\s*=\s*(["'])([\s\S]*?)\1/gi)].map((match) => decodeEntities(match[2]));
  const tag = links.find((href) => href.includes("/releases/tag/"))?.split("/releases/tag/")[1]?.split(/[?#]/)[0]
    ?? text("id").match(/(?:\/releases\/tag\/|\/|:)(v?\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?)$/)?.[1];
  const rawTag = decodeURIComponent(tag || "");
  const rawContent = content("content");
  const html = rawContent.includes("<![CDATA[") ? rawContent.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1") : decodeEntities(rawContent);
  return { tag_name: rawTag, name: text("title").replace(/<[^>]*>/g, ""), published_at: text("updated"), body: readableNotes(html) };
}

/** 仅官方 GitHub API 请求可携带令牌，API 响应禁止重定向。 */
function githubApiHeaders(currentVersion, authenticated) {
  const headers = { Accept: "application/atom+xml, application/vnd.github+json, application/json", "User-Agent": `AgentDeck/${currentVersion || "2.0.0"}` };
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (authenticated && token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

/** 资产重定向限于同源、内置镜像或 GitHub 官方资产域名；阻止凭据和降级跳转。 */
function redirectAllowed(previous, next, source) {
  if (next.username || next.password || next.hash) return false;
  if (previous.origin === next.origin) return true;
  if (source !== "direct") return next.origin === "https://github.com" || GITHUB_ASSET_ORIGINS.has(next.origin) || MIRROR_ORIGINS.has(next.origin);
  return previous.origin === "https://github.com" && GITHUB_ASSET_ORIGINS.has(next.origin);
}

/** 分别限制响应头与正文等待时间，流式限制正文大小；最多跟随四次资产跳转。 */
async function requestBytes({ source, url }, { headers, maxBytes, redirects = false, onChunk } = {}) {
  const controller = new AbortController();
  let timer = setTimeout(() => controller.abort(), source === "direct" ? 4500 : 6000);
  let reader;
  try {
    let response;
    for (let hop = 0; ; hop++) {
      response = await fetch(url, { headers, signal: controller.signal, redirect: redirects ? "manual" : "error" });
      const location = response.headers.get("location");
      if (!redirects || ![301, 302, 303, 307, 308].includes(response.status) || !location) break;
      await response.body?.cancel();
      const next = new URL(location, url);
      if (hop === 4 || !redirectAllowed(new URL(url), next, source)) throw new Error("updateDownloadFailed");
      url = next.href;
    }
    if (response.status !== 200) {
      await response.body?.cancel();
      throw Object.assign(new Error("Update HTTP error"), { status: response.status });
    }
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(), 10_000);
    const totalBytes = Number(response.headers.get("content-length")) || 0;
    if (totalBytes > maxBytes) throw new Error("updateDownloadTooLarge");
    reader = response.body?.getReader();
    const chunks = [];
    let received = 0;
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > maxBytes) throw new Error("updateDownloadTooLarge");
      chunks.push(value);
      onChunk?.(value, received, response.headers.has("content-encoding") ? 0 : totalBytes);
    }
    return Buffer.concat(chunks, received);
  } finally {
    clearTimeout(timer);
    controller.abort();
    reader?.releaseLock();
  }
}

/** 识别 Atom 和 JSON，代理的错误页面与无效版本交由下一个来源处理。 */
async function requestRelease(candidate, currentVersion) {
  const headers = githubApiHeaders(currentVersion, candidate.url === FALLBACK_RELEASES_URL);
  const buffer = await requestBytes(candidate, { headers, maxBytes: 2 * 1024 * 1024, redirects: candidate.source !== "direct" });
  const body = buffer.toString("utf8").trim();
  const data = body.startsWith("<") ? parseAtom(body) : JSON.parse(body);
  if (!VERSION_PATTERN.test(data?.tag_name || "")) throw new Error("updateCheckFailed");
  return data;
}

/** 从仓库根目录 package.json 读取真实语义化版本号。 */
export function readPackageVersion(rootDir) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
    const ver = String(pkg?.version || "").trim().replace(/^v/i, "");
    return ver || "2.0.0";
  } catch {
    return "2.0.0";
  }
}

/** 比较两个 SemVer 版本号（a > b 返回 1，a < b 返回 -1，相等返回 0）。 */
export function compareVersions(a, b) {
  const parse = (raw) => {
    const clean = String(raw || "").trim().replace(/^v/i, "");
    const [core, pre = ""] = clean.split("-", 2);
    const nums = core.split(".").map((n) => Number.parseInt(n, 10) || 0);
    return { major: nums[0] || 0, minor: nums[1] || 0, patch: nums[2] || 0, pre };
  };
  const va = parse(a);
  const vb = parse(b);
  for (const k of ["major", "minor", "patch"]) {
    if (va[k] !== vb[k]) return va[k] > vb[k] ? 1 : -1;
  }
  if (va.pre === vb.pre) return 0;
  if (!va.pre) return 1;
  if (!vb.pre) return -1;
  return va.pre > vb.pre ? 1 : -1;
}

function emptyStatus(currentVersion, error = "") {
  return {
    currentVersion,
    latestVersion: "",
    hasUpdate: false,
    releaseName: "",
    releaseNotes: "",
    publishedAt: "",
    releaseUrl: DEFAULT_RELEASE_PAGE,
    assetName: "",
    downloadUrl: "",
    checksumUrl: "",
    viaSource: "",
    checkedAt: "",
    error,
  };
}

/** 同步读取最近一次已缓存的更新检查结果（零网络阻塞，供 snapshot() 秒级返回）。 */
export function getCachedUpdateStatus(currentVersion, releasesUrl = process.env.AGENT_DECK_RELEASES_URL || DEFAULT_RELEASES_URL) {
  const entry = cache.get(releasesUrl);
  if (!entry?.value) return emptyStatus(currentVersion);
  const latest = entry.value.latestVersion;
  return {
    ...entry.value,
    currentVersion,
    hasUpdate: Boolean(latest && compareVersions(latest, currentVersion) > 0),
  };
}

/** 请求 GitHub Releases 最新正式版本；6h 内默认复用缓存，force=true 强制重新联网检查。 */
export async function checkForUpdates({
  currentVersion,
  force = false,
  releasesUrl = process.env.AGENT_DECK_RELEASES_URL || DEFAULT_RELEASES_URL,
  mirrorMode,
  customMirror,
  mirrors = releasesUrl === DEFAULT_RELEASES_URL ? DEFAULT_MIRRORS : [],
} = {}) {
  const now = Date.now();
  const cached = cache.get(releasesUrl);
  if (!force && cached && now < cached.expiresAt) {
    return getCachedUpdateStatus(currentVersion, releasesUrl);
  }
  const candidates = buildCandidateUrls(releasesUrl, { mirrorMode, customMirror, mirrors });
  if (releasesUrl === DEFAULT_RELEASES_URL) candidates.push({ source: "direct", url: FALLBACK_RELEASES_URL });
  const flightKey = JSON.stringify(candidates);
  if (inFlight.has(flightKey)) {
    const value = await inFlight.get(flightKey);
    return { ...value, currentVersion, hasUpdate: Boolean(value.latestVersion && compareVersions(value.latestVersion, currentVersion) > 0) };
  }

  const promise = (async () => {
    const checkedAt = new Date().toISOString();
    let rateLimited = false;
    for (const candidate of candidates) {
      try {
        const data = await requestRelease(candidate, currentVersion);
        const latestVersion = data.tag_name.replace(/^v/i, "");
        const value = {
          currentVersion,
          latestVersion,
          hasUpdate: compareVersions(latestVersion, currentVersion) > 0,
          releaseName: String(data.name || `AgentDeck v${latestVersion}`).slice(0, 200),
          releaseNotes: String(data.body || "").slice(0, MAX_NOTES_CHARS),
          publishedAt: String(data.published_at || ""),
          releaseUrl: `${DEFAULT_RELEASE_PAGE}/tag/${encodeURIComponent(data.tag_name)}`,
          ...releaseAssets(latestVersion, data.tag_name),
          viaSource: candidate.source,
          checkedAt,
          error: "",
        };
        cache.set(releasesUrl, { value, expiresAt: Date.now() + UPDATE_TTL_MS });
        return value;
      } catch (error) {
        rateLimited ||= [403, 429].includes(error.status);
      }
    }
    return {
      ...getCachedUpdateStatus(currentVersion, releasesUrl), checkedAt,
      error: rateLimited ? "updateCheckRateLimited" : "updateCheckFailed",
    };
  })();

  inFlight.set(flightKey, promise);
  try {
    return await promise;
  } finally {
    inFlight.delete(flightKey);
  }
}

/** 从标准 SHA256SUMS 清单读取唯一与目标资产同名的记录。 */
function manifestDigest(bytes, assetName) {
  const hashes = bytes.toString("utf8").trim().split(/\r?\n/).flatMap((line) => {
    const match = /^([a-f\d]{64}) [ *](.+)$/i.exec(line);
    return match?.[2] === assetName ? [Buffer.from(match[1], "hex")] : [];
  });
  if (hashes.length !== 1) throw new Error("updateAssetNotAvailable");
  return hashes[0];
}

/** 直接读取 GitHub 的已上传资产摘要，给镜像返回的校验清单提供独立信任来源。 */
async function officialAssetDigest(downloadUrl, assetName, version) {
  const url = new URL(downloadUrl);
  const tag = decodeURIComponent(url.pathname.split("/").at(-2) || "");
  if (downloadUrl !== releaseAssets(version, tag).downloadUrl || tag.replace(/^v/i, "") !== version) return null;
  const apiUrl = `${RELEASES_API}/tags/${encodeURIComponent(tag)}`;
  try {
    const bytes = await requestBytes({ source: "direct", url: apiUrl }, {
      headers: githubApiHeaders(version, true), maxBytes: 2 * 1024 * 1024,
    });
    const assets = JSON.parse(bytes.toString("utf8")).assets;
    const asset = assets?.find((item) => item.name === assetName && item.browser_download_url === downloadUrl);
    const match = /^sha256:([a-f\d]{64})$/i.exec(asset?.digest || "");
    return match ? Buffer.from(match[1], "hex") : null;
  } catch {
    return null;
  }
}

/** 优先直连取得预期摘要，切换镜像时要求其清单与 GitHub API 独立返回的摘要一致。 */
async function expectedDigest(downloadUrl, checksumUrl, assetName, version, options) {
  const candidates = buildCandidateUrls(checksumUrl, options);
  const direct = candidates.find(({ source }) => source === "direct");
  const read = async (candidate) => manifestDigest(
    await requestBytes(candidate, { maxBytes: 64 * 1024, redirects: true }), assetName,
  );
  let assetMissing = false;
  try {
    return await read(direct);
  } catch (error) {
    assetMissing = error.status === 404 || error.message === "updateAssetNotAvailable";
  }
  if (candidates.length > 1) {
    const trusted = await officialAssetDigest(downloadUrl, assetName, version);
    if (trusted) {
      for (const candidate of candidates.filter(({ source }) => source !== "direct")) {
        try {
          const digest = await read(candidate);
          if (timingSafeEqual(trusted, digest)) return digest;
        } catch {
          // 单个镜像缺少清单或网络失败，继续尝试下一候选。
        }
      }
    }
  }
  throw new Error(assetMissing ? "updateAssetNotAvailable" : "updateChecksumUnavailable");
}

/** 每个候选独立计算 SHA-256，下载进度以该候选实际收到的字节数为准。 */
async function downloadVerified(downloadUrl, digest, options, report) {
  let lastError = "updateAssetNotAvailable";
  let integrityFailed = false;
  for (const candidate of buildCandidateUrls(downloadUrl, options)) {
    const viaSource = candidate.source;
    report({ phase: "downloading", viaSource, receivedBytes: 0, totalBytes: 0 });
    const hash = createHash("sha256");
    try {
      const bytes = await requestBytes(candidate, {
        maxBytes: MAX_BUNDLE_BYTES,
        redirects: true,
        onChunk(chunk, receivedBytes, totalBytes) {
          hash.update(chunk);
          report({ receivedBytes, totalBytes });
        },
      });
      report({ phase: "verifying" });
      await yieldToIO();
      const actual = hash.digest();
      if (bytes[0] !== 0x1f || bytes[1] !== 0x8b || !timingSafeEqual(actual, digest)) {
        integrityFailed = true;
        continue;
      }
      return { bytes, viaSource, sha256Short: actual.toString("hex").slice(0, 12) };
    } catch (error) {
      if (error.status !== 404) {
        lastError = error.message === "updateDownloadTooLarge" ? error.message : "updateDownloadFailed";
      }
    }
  }
  throw new Error(integrityFailed ? "updateChecksumMismatch" : lastError);
}

/** 校验应用的必需文件与发版版本，拦截不属于安装包的顶层条目和保留目录。 */
function validateStaging(staging, version) {
  for (const entry of fs.readdirSync(staging)) {
    if (!RELEASE_ENTRIES.has(entry)) throw new Error("updateInvalidBundle");
  }
  for (const entry of fs.readdirSync(staging, { recursive: true })) {
    if (entry.split(/[\\/]/).some((part) => PROTECTED_ENTRIES.has(part.toLowerCase()))) throw new Error("updateInvalidBundle");
  }
  for (const entry of ["plugin.json", "package.json", "src/server.mjs", "dist/workbench.html"]) {
    if (!fs.lstatSync(path.join(staging, entry), { throwIfNoEntry: false })?.isFile()) throw new Error("updateInvalidBundle");
  }
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(staging, "package.json"), "utf8"));
    const plugin = JSON.parse(fs.readFileSync(path.join(staging, "plugin.json"), "utf8"));
    if (manifest.version === version && plugin && typeof plugin === "object" && !Array.isArray(plugin)) return;
  } catch {
    // 统一报告安装包无效，避免向界面回显归档内容。
  }
  throw new Error("updateInvalidBundle");
}

/** 判断数据路径与插件替换范围是否重叠，包含指向其他磁盘或目录的链接入口。 */
function updatesOverlap(root, updates) {
  const relative = path.relative(root, updates);
  const top = relative.split(path.sep)[0].toLowerCase();
  const appFromUpdates = path.relative(updates, root);
  return !relative
    || (!path.isAbsolute(relative) && RELEASE_ENTRIES_FOLDED.has(top))
    || (!path.isAbsolute(appFromUpdates) && appFromUpdates.split(path.sep)[0] !== "..");
}

/** 确保更新工作目录位于业务数据根且不与将覆盖的插件目录重叠。 */
function prepareUpdatesDir(appRoot, root, dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const dataRoot = fs.realpathSync(dataDir);
  const updates = path.join(dataRoot, "updates");
  const configured = path.resolve(dataDir, "updates");
  if (updatesOverlap(root, updates) || updatesOverlap(appRoot, configured) || updatesOverlap(root, configured)) {
    throw new Error("updateInstallFailed");
  }
  if (!fs.lstatSync(updates, { throwIfNoEntry: false })) fs.mkdirSync(updates);
  if (!fs.lstatSync(updates).isDirectory()) throw new Error("updateInstallFailed");
  return updates;
}

/** 枚举受管普通文件，拒绝链接与特殊文件，避免覆盖插件目录之外的对象。
 * @author BigBlueBaby & AgentDeck Contributors
 * @since 2026-12-02
 */
function releaseFiles(root) {
  const files = [];
  const visit = (relative) => {
    const stat = fs.lstatSync(path.join(root, relative), { throwIfNoEntry: false });
    if (!stat) return;
    if (stat.isFile()) files.push(relative);
    else if (stat.isDirectory()) {
      for (const name of fs.readdirSync(path.join(root, relative)).sort()) visit(path.join(relative, name));
    } else throw new Error("updateInstallFailed");
  };
  for (const name of RELEASE_ENTRIES) visit(name);
  return files;
}

/** 文件瞬时占用时最多退避重试三次，其他错误立即交给事务回滚。
 * @author BigBlueBaby & AgentDeck Contributors
 * @since 2026-12-02
 */
async function copyFileWithRetry(from, to) {
  const backoffs = [80, 160, 320];
  for (let attempt = 0; ; attempt++) {
    try { fs.copyFileSync(from, to); return; }
    catch (error) {
      if (!["EBUSY", "EPERM", "EACCES"].includes(error.code) || attempt >= backoffs.length) throw error;
      await delay(backoffs[attempt]);
    }
  }
}

/** 保留最近三份持久备份；只清理更新目录内的普通备份目录。
 * @author BigBlueBaby & AgentDeck Contributors
 * @since 2026-12-02
 */
function pruneBackups(updates, report) {
  try {
    const backups = fs.readdirSync(updates, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && /^backup-.+-\d+$/.test(entry.name))
      .map((entry) => ({ name: entry.name, time: Number(entry.name.slice(entry.name.lastIndexOf("-") + 1)) }))
      .sort((a, b) => b.time - a.time || b.name.localeCompare(a.name));
    for (const entry of backups.slice(3)) {
      try { fs.rmSync(path.join(updates, entry.name), { recursive: true, force: true }); }
      catch { report({ cleanupWarning: "updateCleanupFailed" }); }
    }
  } catch { report({ cleanupWarning: "updateCleanupFailed" }); }
}

/** 完整备份后逐文件发布，保留运行期目录句柄；写入失败则逆序恢复文件。
 * @author BigBlueBaby & AgentDeck Contributors
 * @since 2026-12-02
 */
async function replaceRelease(root, staging, backup, report, checkGit) {
  const modified = [];
  try {
    // 1. 收集新旧文件并完整备份，备份失败时尚未修改任何现有文件。
    const staged = releaseFiles(staging);
    const existing = releaseFiles(root);
    const previous = new Set(existing);
    const incoming = new Set(staged);
    fs.mkdirSync(backup);
    for (const relative of existing) {
      const saved = path.join(backup, relative);
      fs.mkdirSync(path.dirname(saved), { recursive: true });
      await copyFileWithRetry(path.join(root, relative), saved);
    }
    // 2. 写入前再次保护源码目录；先登记文件，覆盖途中失败也必须还原。
    checkGit(root);
    for (const relative of staged) {
      const live = path.join(root, relative);
      fs.mkdirSync(path.dirname(live), { recursive: true });
      modified.push({ relative, existed: previous.has(relative) });
      await copyFileWithRetry(path.join(staging, relative), live);
    }
    // 3. 仅清理新版已移除的普通文件，保留目录和所有非受管数据。
    for (const relative of existing.filter((name) => !incoming.has(name))) {
      try { fs.unlinkSync(path.join(root, relative)); }
      catch { report({ cleanupWarning: "updateCleanupFailed" }); }
    }
  } catch (error) {
    // 4. 每个已尝试覆盖的文件均恢复，单个恢复失败不能阻止其他文件还原。
    let rollbackFailed = false;
    for (const item of modified.reverse()) {
      try {
        const live = path.join(root, item.relative);
        if (item.existed) await copyFileWithRetry(path.join(backup, item.relative), live);
        else if (fs.lstatSync(live, { throwIfNoEntry: false })?.isFile()) fs.unlinkSync(live);
      } catch { rollbackFailed = true; }
    }
    if (error.message === "updateInGitRepoBlocked") throw error;
    throw new Error(rollbackFailed ? "updateRollbackFailed" : "updateInstallFailed", { cause: error });
  }
  // 5. 只有发布成功才裁剪备份，失败现场的恢复凭据始终保留。
  pruneBackups(path.dirname(backup), report);
}

/** 返回独立快照，前端轮询可读取当前下载、校验或安装结果。 */
export function getInstallState() {
  return { ...installState };
}

/** 下载、校验并替换本机插件。重复请求返回正在运行的任务状态。 */
export function installUpdate(options) {
  if (installing) return Promise.resolve(getInstallState());
  const { appRoot, dataDir, currentVersion, targetVersion, downloadUrl, checksumUrl, allowInGitRepo = false, onProgress } = options;
  installState = { phase: "downloading", targetVersion, receivedBytes: 0, totalBytes: 0 };
  const report = (patch) => {
    installState = { ...installState, ...patch };
    try { onProgress?.(getInstallState()); } catch { /* 进度订阅方异常不影响文件事务。 */ }
  };
  const gitGuard = (root) => {
    if (!allowInGitRepo && fs.lstatSync(path.join(root, ".git"), { throwIfNoEntry: false })) {
      throw new Error("updateInGitRepoBlocked");
    }
  };

  // 1. 在开始下载前占用单飞锁，执行版本和源码保护检查。
  installing = Promise.resolve().then(async () => {
    let staging;
    let stageOwned = false;
    try {
      const root = fs.realpathSync(appRoot);
      gitGuard(root);
      if (typeof targetVersion !== "string" || !VERSION_PATTERN.test(currentVersion || "") || !VERSION_PATTERN.test(targetVersion)
          || /^v/i.test(targetVersion) || compareVersions(targetVersion, currentVersion) <= 0) {
        throw new Error("updateNoTarget");
      }
      if (!downloadUrl || !checksumUrl) throw new Error("updateAssetNotAvailable");
      const assetName = releaseAssets(targetVersion).assetName;
      const expected = await expectedDigest(downloadUrl, checksumUrl, assetName, targetVersion, options);
      const { bytes, viaSource, sha256Short } = await downloadVerified(downloadUrl, expected, options, report);

      // 2. 完整解包并验证布局，仅在安装包符合预期后才准备替换文件。
      report({ phase: "installing" });
      gitGuard(root);
      const updates = prepareUpdatesDir(appRoot, root, dataDir);
      staging = path.join(updates, `staging-${targetVersion}`);
      fs.mkdirSync(staging);
      stageOwned = true;
      try { extractTarGz(bytes, staging); } catch (error) { throw new Error("updateInvalidBundle", { cause: error }); }
      validateStaging(staging, targetVersion);
      const stagedRule = path.join(staging, "rules", "AGENTS.md");
      if (!fs.existsSync(path.join(root, "rules", "AGENTS.md")) && fs.existsSync(stagedRule)) {
        fs.unlinkSync(stagedRule);
      }

      // 3. 替换插件条目，仅在写入成功后提示重载；业务数据和依赖不参与替换。
      const backup = path.join(updates, `backup-${currentVersion}-${Date.now()}`);
      await replaceRelease(root, staging, backup, report, gitGuard);
      report({ phase: "done", installedVersion: targetVersion, viaSource, sha256Short, requiresReload: true, finishedAt: new Date().toISOString() });
    } catch (error) {
      const code = /^update[A-Z][a-zA-Z]+$/.test(error.message) ? error.message : "updateInstallFailed";
      report({ phase: "error", error: code, finishedAt: new Date().toISOString() });
    } finally {
      if (stageOwned) {
        try {
          fs.rmSync(staging, { recursive: true, force: true, maxRetries: 2 });
        } catch {
          report({ cleanupWarning: "updateCleanupFailed" });
        }
      }
      installing = undefined;
    }
    return getInstallState();
  });
  return installing;
}
