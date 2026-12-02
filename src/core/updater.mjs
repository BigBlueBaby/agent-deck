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

const DEFAULT_RELEASES_URL = "https://api.github.com/repos/BigBlueBaby/agent-deck/releases/latest";
const DEFAULT_RELEASE_PAGE = "https://github.com/BigBlueBaby/agent-deck/releases";
const UPDATE_TTL_MS = 6 * 3_600_000;
const FETCH_TIMEOUT_MS = 5_000;
const MAX_NOTES_CHARS = 8_000;

const cache = new Map();
const inFlight = new Map();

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
  if (!force && inFlight.has(releasesUrl)) {
    return inFlight.get(releasesUrl);
  }

  const promise = (async () => {
    const checkedAt = new Date().toISOString();
    try {
      const res = await fetch(releasesUrl, {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": `AgentDeck/${currentVersion || "2.0.0"}`,
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!res.ok) {
        await res.body?.cancel?.();
        const errStatus = {
          ...(cached?.value || emptyStatus(currentVersion)),
          currentVersion,
          checkedAt,
          error: `GitHub HTTP ${res.status}`,
        };
        return errStatus;
      }
      const data = await res.json();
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
    } catch {
      return {
        ...(cached?.value || emptyStatus(currentVersion)),
        currentVersion,
        checkedAt,
        error: "updateCheckFailed",
      };
    } finally {
      if (inFlight.get(releasesUrl) === promise) inFlight.delete(releasesUrl);
    }
  })();

  inFlight.set(releasesUrl, promise);
  return promise;
}
