import fs from "node:fs";
import path from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";

const BLOCK = 512;
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/** 统一归档分隔符，以 Windows 和 Unix 都安全的文件名作为解包边界。 */
function entryPath(raw) {
  const name = raw.replaceAll("\\", "/").replace(/\/$/, "");
  const parts = name.split("/");
  if (parts.some((part) => !part || part === "." || part === ".." || /[<>:"|?*\x00-\x1f]|[. ]$/.test(part)
      || /^(?:con|conin\$|conout\$|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?: *\.|$)/i.test(part))) {
    throw new Error("Unsafe tar entry path");
  }
  return name;
}

/** 以 USTAR 的 ASCII 八进制格式写入长度、权限和校验和等数字字段。 */
function writeOctal(header, offset, width, value) {
  const octal = value.toString(8);
  if (octal.length >= width) throw new Error("USTAR numeric field overflow");
  header.write(octal.padStart(width - 1, "0"), offset, "ascii");
}

/** 校验数字字段的完整内容，拒绝扩展编码和不安全的数值。 */
function readOctal(header, offset, width) {
  const field = header.toString("latin1", offset, offset + width);
  if (!/^ *[0-7]+[\0 ]*$/.test(field)) throw new Error("Invalid USTAR numeric field");
  return Number.parseInt(field, 8);
}

/** 计算 POSIX 头校验和，校验和字段本身按空格计入。 */
function headerChecksum(header) {
  return header.reduce((sum, byte, index) => sum + (index >= 148 && index < 156 ? 32 : byte), 0);
}

/** 按 UTF-8 字节拆分 name/prefix，避免截断多字节文件名。 */
function makeHeader(name, stat) {
  const header = Buffer.alloc(BLOCK);
  let prefix = "";
  if (Buffer.byteLength(name) > 100) {
    for (let split = name.lastIndexOf("/"); split > 0; split = name.lastIndexOf("/", split - 1)) {
      if (Buffer.byteLength(name.slice(0, split)) <= 155 && Buffer.byteLength(name.slice(split + 1)) <= 100) {
        prefix = name.slice(0, split);
        name = name.slice(split + 1);
        break;
      }
    }
    if (!prefix) throw new Error("Path exceeds USTAR name and prefix limits");
  }
  header.write(name, 0, 100, "utf8");
  header.write(prefix, 345, 155, "utf8");
  writeOctal(header, 100, 8, stat.mode & 0o777);
  writeOctal(header, 108, 8, 0);
  writeOctal(header, 116, 8, 0);
  writeOctal(header, 124, 12, stat.isDirectory() ? 0 : stat.size);
  writeOctal(header, 136, 12, Math.max(0, Math.floor(stat.mtimeMs / 1000)));
  header[156] = stat.isDirectory() ? 53 : 48;
  header.write("ustar\0" + "00", 257, "ascii");
  writeOctal(header, 148, 7, headerChecksum(header));
  header[155] = 32;
  return header;
}

/** 遍历相对路径并打包普通文件与目录；exclude 按任意层级的条目名排除。 */
export function createTarGz(baseDir, relEntries, outFile, { exclude = [] } = {}) {
  const root = fs.realpathSync(baseDir);
  const blocks = [];
  const visited = new Set();
  const excluded = new Set(exclude);

  // 1. 校验源路径及其父目录，拒绝跟随归档输入中的链接。
  function append(name) {
    if (name.split("/").some((part) => excluded.has(part)) || visited.has(name)) return;
    const source = path.join(root, name);
    const stat = fs.lstatSync(source);
    if ((!stat.isDirectory() && !stat.isFile()) || fs.realpathSync(source) !== source) {
      throw new Error("Tar input must be a regular file or directory inside the source root");
    }
    visited.add(name);
    blocks.push(makeHeader(name, stat));
    if (stat.isDirectory()) {
      for (const child of fs.readdirSync(source).sort()) {
        if (child.includes("\\")) throw new Error("Unsafe tar entry path");
        append(entryPath(`${name}/${child}`));
      }
    } else {
      const data = fs.readFileSync(source);
      if (data.length !== stat.size) throw new Error("Tar input changed while packing");
      blocks.push(data, Buffer.alloc((BLOCK - data.length % BLOCK) % BLOCK));
    }
  }

  // 2. 写入两块结束标记并压缩为单个发版资产。
  for (const entry of relEntries) append(entryPath(entry));
  blocks.push(Buffer.alloc(2 * BLOCK));
  fs.writeFileSync(outFile, gzipSync(Buffer.concat(blocks)));
}

/** 读取定宽 UTF-8 路径字段，拒绝 NUL 之后夹带的非零字节。 */
function readName(header, start, width) {
  const field = header.subarray(start, start + width);
  const end = field.indexOf(0);
  if (end !== -1 && field.subarray(end).some(Boolean)) throw new Error("Invalid USTAR path field");
  return decoder.decode(end === -1 ? field : field.subarray(0, end));
}

/** 确保目标目录真实存在，拒绝穿过解包目标中已存在的链接或普通文件。 */
function ensureDirectory(dir, recursive = false) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive });
  if (!fs.lstatSync(dir).isDirectory()) throw new Error("Unsafe tar destination directory");
}

/** 限制解压后的数据和条目数，先验证全包，再向指定目录独占写入文件。 */
export function extractTarGz(tarGzBuffer, destDir, { maxBytes = 25 * 1024 * 1024, maxFiles = 500 } = {}) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0 || !Number.isSafeInteger(maxFiles) || maxFiles < 0) {
    throw new Error("Invalid tar limits");
  }

  // 1. 限制 gzip 展开大小，额外预算仅用于头、补齐块及标准 tar 结束填充。
  const tar = gunzipSync(tarGzBuffer, { maxOutputLength: maxBytes + 2 * BLOCK * maxFiles + 20 * BLOCK });
  const entries = [];
  const paths = new Map();
  let offset = 0;
  let bytes = 0;
  while (offset + BLOCK <= tar.length) {
    const header = tar.subarray(offset, offset + BLOCK);
    if (!header.some(Boolean)) break;
    if (entries.length >= maxFiles) throw new Error("Tar entry limit exceeded");
    if (header.toString("ascii", 257, 265) !== "ustar\0" + "00" || readOctal(header, 148, 8) !== headerChecksum(header)) {
      throw new Error("Invalid USTAR header");
    }
    const type = header[156];
    const isDirectory = type === 53;
    if (!isDirectory && type !== 48 && type !== 0) throw new Error("Unsupported tar entry type");
    const name = readName(header, 0, 100);
    const prefix = readName(header, 345, 155);
    if (!name || /^[\\/]/.test(name)) throw new Error("Unsafe tar entry path");
    const relative = entryPath(prefix ? `${prefix}/${name}` : name);
    const size = readOctal(header, 124, 12);
    const start = offset + BLOCK;
    offset = start + Math.ceil(size / BLOCK) * BLOCK;
    bytes += size;
    if (bytes > maxBytes) throw new Error("Tar byte limit exceeded");
    if (offset > tar.length || (isDirectory && size !== 0)) throw new Error("Invalid USTAR entry size");

    // 2. 记录隐式父目录，防止大小写别名、重复条目与文件/目录冲突。
    const parts = relative.split("/");
    for (let i = 1; i <= parts.length; i++) {
      const part = parts.slice(0, i).join("/");
      const key = part.toLowerCase();
      const existing = paths.get(key);
      const explicit = i === parts.length;
      const directory = !explicit || isDirectory;
      if (existing && (existing.part !== part || !existing.directory || !directory || (existing.explicit && explicit))) {
        throw new Error("Conflicting tar entry paths");
      }
      if (!existing || explicit) paths.set(key, { part, directory, explicit });
    }
    entries.push({ parts, isDirectory, data: tar.subarray(start, start + size), mode: readOctal(header, 100, 8) & 0o777 });
  }
  if (tar.length % BLOCK || tar.length - offset < 2 * BLOCK || tar.subarray(offset).some(Boolean)) {
    throw new Error("Invalid USTAR end marker");
  }

  // 3. 逐层检查落盘目录，文件以 wx 写入，避免覆盖现有文件或打开现有链接。
  const root = path.resolve(destDir);
  ensureDirectory(root, true);
  for (const { parts, isDirectory, data, mode } of entries) {
    let parent = root;
    for (const part of parts.slice(0, isDirectory ? parts.length : -1)) {
      parent = path.join(parent, part);
      ensureDirectory(parent);
    }
    if (!isDirectory) fs.writeFileSync(path.join(parent, parts.at(-1)), data, { flag: "wx", mode });
  }
}
