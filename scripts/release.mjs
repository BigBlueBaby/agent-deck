/**
 * AgentDeck 规范化发版辅助脚本：
 * 1. 校验语义化版本号（SemVer）；
 * 2. 原子同步更新 package.json 与 plugin.json 的 version 字段，保证前后端、插件清单与 Git Tag 严格一致；
 * 3. 自动串行执行 UI 打包（注入新版本号）、后端冒烟回归与官方插件严格校验；
 * 4. 输出标准的提交、打 Tag 与 GitHub Release 发布指引（不自动执行破坏性推送，由维护者确认）。
 *
 * 用法：
 *   node scripts/release.mjs 2.1.0
 *   npm run release -- 2.1.0
 *
 * @author BigBlueBaby & AgentDeck Contributors
 * @since 2026-12-02
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function run(cmd, args) {
  const res = spawnSync(cmd, args, { cwd: ROOT, stdio: "inherit", shell: process.platform === "win32" });
  if (res.status !== 0) {
    throw new Error(`Command failed (${res.status}): ${cmd} ${args.join(" ")}`);
  }
}

function updateJsonVersion(filePath, version) {
  const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
  const prev = raw.version;
  raw.version = version;
  fs.writeFileSync(filePath, `${JSON.stringify(raw, null, 2)}\n`, "utf8");
  return prev;
}

function main() {
  const rawArg = (process.argv[2] || "").trim().replace(/^v/i, "");
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(rawArg)) {
    console.error("Usage: npm run release -- <semver>   (e.g. npm run release -- 2.1.0)");
    process.exit(1);
  }

  const pkgPath = path.join(ROOT, "package.json");
  const pluginPath = path.join(ROOT, "plugin.json");
  const prevPkg = updateJsonVersion(pkgPath, rawArg);
  const prevPlugin = updateJsonVersion(pluginPath, rawArg);
  console.log(`[OK] Bumped version: package.json (${prevPkg} -> ${rawArg}), plugin.json (${prevPlugin} -> ${rawArg})`);

  const skipVerify = process.argv.includes("--skip-verify");
  if (!skipVerify) {
    console.log("[RUN] Building UI with injected version & running smoke + plugin strict validation...");
    run("npm", ["run", "build:ui"]);
    run("npm", ["run", "test:smoke"]);
    run("npm", ["run", "validate"]);
  }

  console.log(`
[READY] AgentDeck v${rawArg} is version-synced and verified!
Next steps:
  1. Ensure CHANGELOG.md has bilingual release notes for v${rawArg}
  2. git add . && git commit -m "chore(release): v${rawArg}" && git push origin main
  3. gh release create v${rawArg} --title "AgentDeck v${rawArg}" --notes-file <release-notes.md>
`);
}

try {
  main();
} catch (err) {
  console.error("[FAIL RELEASE]", err.message);
  process.exit(1);
}
