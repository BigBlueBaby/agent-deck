import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTarGz } from "../src/core/tar_bundle.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
/** 插件发布包与严格校验共用的运行时白名单（排除仓库开发文档 AGENTS.md 等非发布文件）。 */
export const RELEASE_ENTRIES = [
  "plugin.json", "mcp_config.json", "package.json", "LICENSE", "README.md", "CHANGELOG.md",
  "assets", "rules", "skills", "src", "dist/workbench.html", "scripts/install-local.mjs",
];

/** 读取发版版本，打包插件运行文件，并生成 GitHub Release 使用的 SHA-256 校验清单。 */
export function packRelease() {
  // 1. 核对版本及已构建的工作台，再创建产物目录。
  const { version } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  if (!/^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(version)) throw new Error("package.json 版本号无效");
  if (!fs.existsSync(path.join(root, "dist", "workbench.html"))) throw new Error("缺少 dist/workbench.html，请先运行 npm run build:ui");
  const assets = path.join(root, "release-assets");
  fs.mkdirSync(assets, { recursive: true });

  // 2. 仅打包运行所需文件，并以实际归档字节计算摘要。
  const name = `agent-deck-v${version}.tar.gz`;
  const bundle = path.join(assets, name);
  const manifest = path.join(assets, "SHA256SUMS.txt");
  createTarGz(root, RELEASE_ENTRIES, bundle, { exclude: [".git", ".data", "test-screenshots", "node_modules", "plugin_data"] });
  const bytes = fs.readFileSync(bundle);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  fs.writeFileSync(manifest, `${sha256}  ${name}\n`);
  console.log(`${bundle} (${bytes.length} bytes)\nSHA-256: ${sha256}\n${manifest}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  packRelease();
}
