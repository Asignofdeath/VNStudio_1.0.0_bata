/**
 * 导出保护阶段 — L2 JS 混淆（第二期 2.3）
 *
 * 仅混淆编译后的章节剧本（js/<章节名>.js），不碰运行时引擎与 vendor。
 * 混淆在 minify 之后执行；需保持 window[章节名] 全局挂载供 game.js 读取。
 */
const fs = require("fs");
const path = require("path");
const JavaScriptObfuscator = require("javascript-obfuscator");
const { walkFiles, toPosixRel } = require("./export-protect.js");

/** 混淆强度：偏保守，避免破坏多 script 全局约定 */
const OBFUSCATOR_OPTIONS = {
  compact: true,
  renameGlobals: false,
  controlFlowFlattening: false,
  deadCodeInjection: false,
  debugProtection: false,
  selfDefending: false,
  stringArray: true,
  stringArrayThreshold: 0.75,
  identifierNamesGenerator: "hexadecimal",
  unicodeEscapeSequence: false,
};

/**
 * 判断是否为应混淆的章节剧本文件
 * @param {string} relativePath 相对导出包根目录
 * @param {string[]} scriptNames project.json 中的剧本名列表
 */
function shouldObfuscateJs(relativePath, scriptNames) {
  const norm = String(relativePath || "").replace(/\\/g, "/");
  if (!norm.startsWith("js/") || !norm.endsWith(".js")) return false;
  const base = path.posix.basename(norm, ".js");
  const names = Array.isArray(scriptNames) ? scriptNames : [];
  return names.includes(base);
}

/**
 * 选择性混淆导出包中的章节 JS
 * @param {string} outDir 导出包根目录
 * @param {string[]} scriptNames 章节名列表
 */
function obfuscateExportJs(outDir, scriptNames) {
  const jsRoot = path.join(outDir, "js");
  if (!fs.existsSync(jsRoot)) {
    return { obfuscated: 0, skipped: 0, targets: [] };
  }

  const names = Array.isArray(scriptNames) ? scriptNames.filter(Boolean) : [];
  const targets = [];
  let skipped = 0;

  walkFiles(jsRoot, (file) => {
    if (!file.endsWith(".js")) return;
    const rel = toPosixRel(outDir, file);
    if (shouldObfuscateJs(rel, names)) targets.push(file);
    else skipped += 1;
  });

  const obfuscatedPaths = [];

  for (const file of targets) {
    const source = fs.readFileSync(file, "utf8");
    const scriptId = path.basename(file, ".js");
    try {
      const result = JavaScriptObfuscator.obfuscate(source, OBFUSCATOR_OPTIONS);
      const code = result.getObfuscatedCode();
      fs.writeFileSync(file, code, "utf8");
      obfuscatedPaths.push(toPosixRel(outDir, file));
      assertObfuscatedChapterRunnable(code, scriptId);
    } catch (err) {
      const rel = toPosixRel(outDir, file);
      throw new Error(`JS 混淆失败 (${rel}): ${err.message}`);
    }
  }

  return {
    obfuscated: obfuscatedPaths.length,
    skipped,
    targets: obfuscatedPaths,
  };
}

/** 回归：混淆后须仍能通过 window[章节名] 挂载剧本数据 */
function assertObfuscatedChapterRunnable(code, scriptId) {
  const vm = require("vm");
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(code, ctx, { timeout: 5000 });
  if (!ctx.window[scriptId] || !Array.isArray(ctx.window[scriptId].steps)) {
    throw new Error(`混淆后无法读取 window[${scriptId}] 剧本数据`);
  }
}

module.exports = {
  OBFUSCATOR_OPTIONS,
  shouldObfuscateJs,
  obfuscateExportJs,
  assertObfuscatedChapterRunnable,
};
