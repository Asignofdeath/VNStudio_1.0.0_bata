/**

 * VN Studio 源码只读沙箱 — 供 AI 查阅引擎/编辑器实现，禁止写入。

 * 路径相对于 Studio 根目录；GameProject 等目录不可访问（项目文件走 project-files）。

 */

const fs = require("fs");

const path = require("path");

const { STUDIO_ROOT } = require("./project-core.js");

const { MAX_READ_BYTES, isAllowedTextRelPath } = require("./project-files.js");



/** 禁止进入的顶层目录（相对 Studio 根） */

const BLOCKED_TOP_DIRS = new Set([

  "GameProject",

  "node_modules",

  "vendor",

  "exports",

  ".git",

  ".cursor",

]);



function normalizeRelPath(relPath) {

  return String(relPath ?? "")

    .replace(/\\/g, "/")

    .replace(/^\/+/, "")

    .replace(/\/+$/, "");

}



function isWithinRoot(root, abs) {

  const normRoot = path.resolve(root);

  const normAbs = path.resolve(abs);

  if (normAbs === normRoot) return true;

  return normAbs.startsWith(normRoot + path.sep);

}



function basenameOfRel(relPath) {

  const rel = normalizeRelPath(relPath);

  const idx = rel.lastIndexOf("/");

  return idx === -1 ? rel : rel.slice(idx + 1);

}



function assertNotBlockedRel(rel) {

  const normalized = normalizeRelPath(rel);

  if (!normalized) return;

  const first = normalized.split("/")[0];

  if (BLOCKED_TOP_DIRS.has(first)) {

    throw new Error(`不允许访问 Studio 目录: ${first}/`);

  }

}



/**

 * 解析 Studio 内相对路径。

 * @returns {{ root: string, abs: string, rel: string }}

 */

function resolveStudioRelPath(relPath) {

  const root = path.resolve(STUDIO_ROOT);

  const rel = normalizeRelPath(relPath);



  if (rel.split("/").some((seg) => seg === "..")) {

    throw new Error("路径非法");

  }

  assertNotBlockedRel(rel);



  const abs = path.resolve(root, rel || ".");

  if (!isWithinRoot(root, abs)) {

    throw new Error("路径超出 Studio 范围");

  }



  return { root, abs, rel };

}



function assertAllowedStudioRead(relPath) {

  if (!isAllowedTextRelPath(relPath)) {

    throw new Error(`不允许的文件类型: ${basenameOfRel(relPath) || relPath}`);

  }

}



function isBlockedEntryName(name) {

  return BLOCKED_TOP_DIRS.has(name);

}



/**

 * 列出 Studio 根下某目录的一层子项（非递归）。

 */

function listStudioFiles(relPath = "") {

  const { abs, rel } = resolveStudioRelPath(relPath);



  if (!fs.existsSync(abs)) {

    throw new Error(rel ? `目录不存在: ${rel}` : "Studio 路径不存在");

  }

  if (!fs.statSync(abs).isDirectory()) {

    throw new Error(`不是目录: ${rel || "."}`);

  }



  const entries = fs

    .readdirSync(abs, { withFileTypes: true })

    .filter((ent) => !isBlockedEntryName(ent.name))

    .map((ent) => {

      const childRel = rel ? `${rel}/${ent.name}` : ent.name;

      if (ent.isDirectory()) {

        return { name: ent.name, type: "directory", path: childRel.replace(/\\/g, "/") };

      }

      if (ent.isFile()) {

        const stat = fs.statSync(path.join(abs, ent.name));

        return {

          name: ent.name,

          type: "file",

          path: childRel.replace(/\\/g, "/"),

          size: stat.size,

        };

      }

      return null;

    })

    .filter(Boolean)

    .sort((a, b) => {

      if (a.type !== b.type) return a.type === "directory" ? -1 : 1;

      return a.name.localeCompare(b.name, "zh-CN");

    });



  return { path: rel, entries, readOnly: true };

}



/**

 * 读取 Studio 内文本文件（只读）。

 */

function readStudioFile(relPath) {

  const rel = normalizeRelPath(relPath);

  if (!rel) throw new Error("缺少 path");

  assertAllowedStudioRead(rel);



  const { abs } = resolveStudioRelPath(rel);

  if (!fs.existsSync(abs)) {

    const err = new Error(`文件不存在: ${rel}`);

    err.code = "ENOENT";

    throw err;

  }

  if (!fs.statSync(abs).isFile()) {

    throw new Error(`不是文件: ${rel}`);

  }



  const size = fs.statSync(abs).size;

  if (size > MAX_READ_BYTES) {

    const err = new Error(`文件过大（>${MAX_READ_BYTES} 字节）`);

    err.code = "ETOOLARGE";

    throw err;

  }



  const content = fs.readFileSync(abs, "utf8");

  return { path: rel, content, encoding: "utf8", size, readOnly: true };

}



module.exports = {

  BLOCKED_TOP_DIRS,

  listStudioFiles,

  readStudioFile,

};


