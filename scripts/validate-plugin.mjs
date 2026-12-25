/**
 * 按正式发布包白名单暂存插件运行时文件并执行 `agy plugin validate --strict`。
 *
 * <p>原因：源码仓库根目录保留面向开发者的 `AGENTS.md`（不随插件发布），
 * 直接对仓库根目录运行 `agy plugin validate . --strict` 会触发“根 AGENTS.md 未加载”误告警；
 * 对实际发布白名单目录做严格校验，既能保证用户安装到的插件 0 告警通过，又不会将开发规范误放入 `rules/`。</p>
 *
 * @author BigBlueBaby & AgentDeck Contributors
 * @since 2026-12-25
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { RELEASE_ENTRIES } from "./pack-release.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const EXCLUDED_NAMES = new Set([".git", ".data", "test-screenshots", "node_modules", "plugin_data"]);

/**
 * 暂存发布白名单条目到临时目录并执行严格插件校验。
 */
function validatePlugin() {
  // 1. 校验单文件看板产物已构建
  const workbenchPath = path.join(root, "dist", "workbench.html");
  if (!fs.existsSync(workbenchPath)) {
    console.error("缺少 dist/workbench.html，请先运行 npm run build:ui");
    process.exit(1);
  }

  // 2. 按 pack-release 同一份白名单复制到临时目录
  const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-deck-validate-"));
  try {
    for (const relPath of RELEASE_ENTRIES) {
      const src = path.join(root, relPath);
      if (!fs.existsSync(src)) {
        throw new Error(`发布白名单条目缺失: ${relPath}`);
      }
      const dest = path.join(stageDir, relPath);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.cpSync(src, dest, {
        recursive: true,
        filter: (itemPath) => !EXCLUDED_NAMES.has(path.basename(itemPath)),
      });
    }

    // 3. 调用 agy plugin validate --strict 校验实际发布目录
    const result = spawnSync("agy", ["plugin", "validate", stageDir, "--strict"], {
      stdio: "inherit",
    });
    if (result.error) {
      console.error(`执行 agy plugin validate 失败: ${result.error.message}`);
      process.exit(1);
    }
    process.exit(result.status ?? 1);
  } finally {
    fs.rmSync(stageDir, { recursive: true, force: true });
  }
}

validatePlugin();
