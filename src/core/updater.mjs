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

const DEFAULT_RELEASES_URL = "https://github.com/BigBlueBaby/agent-deck/releases.atom";
const FALLBACK_RELEASES_URL = "https://api.github.com/repos/BigBlueBaby/agent-deck/releases/latest";
const DEFAULT_RELEASE_PAGE = "https://github.com/BigBlueBaby/agent-deck/releases";
const UPDATE_TTL_MS = 6 * 3_600_000;
const FETCH_TIMEOUT_MS = 5_000;
const MAX_NOTES_CHARS = 8_000;

const cache = new Map();
const inFlight = new Map();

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
  const links = [...entry.matchAll(/<link\b([^>]*)\/?\s*>/gi)].map((match) =>
    Object.fromEntries([...match[1].matchAll(/([\w:-]+)\s*=\s*(["'])([\s\S]*?)\2/g)].map((attr) => [attr[1], decodeEntities(attr[3])])));
  const alternate = links.find((link) => link.rel === "alternate" && link.href) ?? links.find((link) => !link.rel && link.href);
  const tag = links.map((link) => link.href || "").find((href) => href.includes("/releases/tag/"))?.split("/releases/tag/")[1]?.split(/[?#]/)[0]
    ?? text("id").match(/(?:\/releases\/tag\/|\/|:)v?(\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?)$/)?.[1];
  let version;
  try { version = decodeURIComponent(tag || "").replace(/^v/i, ""); } catch { throw new Error("updateCheckFailed"); }
  const rawContent = content("content");
  const html = rawContent.includes("<![CDATA[") ? rawContent.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1") : decodeEntities(rawContent);
  return { tag_name: version, name: text("title").replace(/<[^>]*>/g, ""), published_at: text("updated"), html_url: alternate?.href, body: readableNotes(html) };
}

/** 自动识别 XML/JSON；Token 仅发给固定 GitHub API，不透传给 Atom 或自定义地址。 */
async function requestRelease(url, currentVersion) {
  const headers = { Accept: "application/atom+xml, application/vnd.github+json, application/json", "User-Agent": `AgentDeck/${currentVersion || "2.0.0"}` };
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (url === FALLBACK_RELEASES_URL && token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), redirect: "error" });
  if (!response.ok) {
    await response.body?.cancel?.();
    throw new Error([403, 429].includes(response.status) ? "updateCheckRateLimited" : "updateCheckFailed");
  }
  const body = (await response.text()).replace(/^\uFEFF/, "").trim();
  const isXml = body.startsWith("<") || !body.startsWith("{") && /(?:atom|xml)/i.test(response.headers.get("content-type") || "");
  const data = isXml ? parseAtom(body) : JSON.parse(body);
  if (!/^v?\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/i.test(data?.tag_name || "")) throw new Error("updateCheckFailed");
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
} = {}) {
  const now = Date.now();
  const cached = cache.get(releasesUrl);
  if (!force && cached && now < cached.expiresAt) {
    return getCachedUpdateStatus(currentVersion, releasesUrl);
  }
  if (inFlight.has(releasesUrl)) {
    const value = await inFlight.get(releasesUrl);
    return { ...value, currentVersion, hasUpdate: Boolean(value.latestVersion && compareVersions(value.latestVersion, currentVersion) > 0) };
  }

  const promise = (async () => {
    const checkedAt = new Date().toISOString();
    try {
      let data;
      try {
        data = await requestRelease(releasesUrl, currentVersion);
      } catch (error) {
        if (releasesUrl !== DEFAULT_RELEASES_URL) throw error;
        data = await requestRelease(FALLBACK_RELEASES_URL, currentVersion);
      }
      const latestVersion = String(data?.tag_name || "").trim().replace(/^v/i, "");
      const hasUpdate = Boolean(latestVersion && compareVersions(latestVersion, currentVersion) > 0);
      const value = {
        currentVersion,
        latestVersion,
        hasUpdate,
        releaseName: String(data?.name || (latestVersion ? `AgentDeck v${latestVersion}` : "")).slice(0, 200),
        releaseNotes: String(data?.body || "").slice(0, MAX_NOTES_CHARS),
        publishedAt: String(data?.published_at || ""),
        releaseUrl: typeof data?.html_url === "string" && /^https?:\/\//i.test(data.html_url)
          ? data.html_url
          : DEFAULT_RELEASE_PAGE,
        checkedAt,
        error: "",
      };
      cache.set(releasesUrl, { value, expiresAt: Date.now() + UPDATE_TTL_MS });
      return value;
    } catch (error) {
      return {
        ...getCachedUpdateStatus(currentVersion, releasesUrl),
        currentVersion,
        checkedAt,
        error: error.message === "updateCheckRateLimited" ? "updateCheckRateLimited" : "updateCheckFailed",
      };
    } finally {
      if (inFlight.get(releasesUrl) === promise) inFlight.delete(releasesUrl);
    }
  })();

  inFlight.set(releasesUrl, promise);
  return promise;
}
