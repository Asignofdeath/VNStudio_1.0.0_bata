/**
 * 导出保护阶段 — L1 JS 压缩（第二期 2.2）
 *
 * 对导出包 js/ 下脚本逐文件 minify，保持多 script 标签加载顺序不变。
 * 跳过 vendor（如 Spine）与 play/（Godot 导出在独立目录，不在此处理）。
 */
const fs = require("fs");
const path = require("path");
const esbuild = require("esbuild");

/** 相对导出包根目录的路径前缀；命中则跳过压缩 */
const MINIFY_SKIP_PREFIXES = [
  "js/vendor/",
];

function walkFiles(dir, onFile) {
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) walkFiles(full, onFile);
    else onFile(full);
  }
}

function toPosixRel(outDir, filePath) {
  return path.relative(outDir, filePath).replace(/\\/g, "/");
}

/** 判断导出包内的 .js 是否应参与压缩 */
function shouldMinifyJs(relativePath) {
  const norm = String(relativePath || "").replace(/\\/g, "/");
  if (!norm.startsWith("js/") || !norm.endsWith(".js")) return false;
  return !MINIFY_SKIP_PREFIXES.some(
    (prefix) => norm.startsWith(prefix) || norm === prefix.replace(/\/$/, ""),
  );
}

/**
 * 压缩导出目录中的运行时 JS
 * @param {string} outDir 导出包根目录
 * @returns {Promise<{ minified: number, skipped: number, bytesBefore: number, bytesAfter: number }>}
 */
async function minifyExportJs(outDir) {
  const jsRoot = path.join(outDir, "js");
  if (!fs.existsSync(jsRoot)) {
    return { minified: 0, skipped: 0, bytesBefore: 0, bytesAfter: 0 };
  }

  const targets = [];
  let skipped = 0;

  walkFiles(jsRoot, (file) => {
    if (!file.endsWith(".js")) return;
    const rel = toPosixRel(outDir, file);
    if (shouldMinifyJs(rel)) targets.push(file);
    else skipped += 1;
  });

  let minified = 0;
  let bytesBefore = 0;
  let bytesAfter = 0;

  for (const file of targets) {
    const source = fs.readFileSync(file, "utf8");
    bytesBefore += Buffer.byteLength(source, "utf8");
    try {
      const result = await esbuild.transform(source, {
        loader: "js",
        minify: true,
        target: "es2020",
        legalComments: "none",
      });
      fs.writeFileSync(file, result.code, "utf8");
      bytesAfter += Buffer.byteLength(result.code, "utf8");
      minified += 1;
    } catch (err) {
      const rel = toPosixRel(outDir, file);
      throw new Error(`JS 压缩失败 (${rel}): ${err.message}`);
    }
  }

  return { minified, skipped, bytesBefore, bytesAfter };
}

module.exports = {
  MINIFY_SKIP_PREFIXES,
  walkFiles,
  toPosixRel,
  shouldMinifyJs,
  minifyExportJs,
};
