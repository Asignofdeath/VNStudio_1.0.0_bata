#!/usr/bin/env node
/**
 * VN Studio 剧本编译器（输出到游戏项目目录）
 * 用法：
 *   node tools/compile.js <游戏项目路径>
 *   node tools/compile.js <游戏项目路径> 文本/开场.script.txt
 */

const fs = require("fs");
const path = require("path");
const { compile, metaFromFilename } = require("../js/compile-core.js");
const {
  reconcileProjectScripts,
  syncFlowJumps,
} = require("./project-core.js");

function resolveGameRoot(arg) {
  if (arg && !arg.endsWith(".txt")) {
    return path.resolve(arg);
  }
  return path.resolve(__dirname, "..", "GameProject", "代号A");
}

function main() {
  const args = process.argv.slice(2);
  let gameRoot = resolveGameRoot(args[0]);
  let fileArgs = args;

  if (args.length > 0 && args[0].endsWith(".txt")) {
    gameRoot = resolveGameRoot(null);
    fileArgs = args;
  } else if (args.length > 0) {
    fileArgs = args.slice(1);
  } else {
    fileArgs = [];
  }

  const TEXT_DIR = path.join(gameRoot, "文本");
  const DATA_DIR = path.join(gameRoot, "data");
  const JS_DIR = path.join(gameRoot, "js");

  function writeOutputs(script, meta) {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(JS_DIR)) fs.mkdirSync(JS_DIR, { recursive: true });

    const jsonPath = path.join(DATA_DIR, `${meta.id}.json`);
    const jsPath = path.join(JS_DIR, `${meta.id}.js`);
    const json = JSON.stringify(script, null, 2);

    fs.writeFileSync(jsonPath, json + "\n", "utf8");
    fs.writeFileSync(jsPath, `window[${JSON.stringify(meta.id)}]=${json};\n`, "utf8");

    return { jsonPath, jsPath };
  }

  function compileFile(filePath) {
    const abs = path.resolve(filePath);
    const text = fs.readFileSync(abs, "utf8");
    const meta = metaFromFilename(abs);
    const script = compile(text, meta);
    const out = writeOutputs(script, meta);

    console.log(`✓ ${path.basename(abs)} → ${path.relative(gameRoot, out.jsonPath)}`);
    console.log(`  ${script.steps.length} 步，${script.steps.reduce((n, s) => n + s.commands.length, 0)} 条指令`);
    return script;
  }

  if (!fs.existsSync(gameRoot)) {
    console.error(`✗ 游戏项目不存在: ${gameRoot}`);
    process.exit(1);
  }

  console.log(`游戏项目: ${gameRoot}`);

  if (fileArgs.length > 0) {
    for (const arg of fileArgs) {
      const p = path.isAbsolute(arg) ? arg : path.join(gameRoot, arg);
      if (!fs.existsSync(p)) {
        console.error(`✗ 文件不存在: ${p}`);
        process.exit(1);
      }
      compileFile(p);
    }
    const folder = path.basename(gameRoot);
    try {
      const scripts = reconcileProjectScripts(folder);
      syncFlowJumps(folder);
      console.log(`✓ 已同步剧本列表 (${scripts.length} 个) 与导图跳转连线`);
    } catch (e) {
      console.warn(`⚠ 同步剧本列表/导图失败: ${e.message}`);
    }
    return;
  }

  if (!fs.existsSync(TEXT_DIR)) {
    console.error(`✗ 目录不存在: ${TEXT_DIR}`);
    process.exit(1);
  }

  const files = fs
    .readdirSync(TEXT_DIR)
    .filter((f) => f.endsWith(".txt") && f.includes(".script"))
    .map((f) => path.join(TEXT_DIR, f));

  if (files.length === 0) {
    console.error("✗ 未找到脚本（文本/*.script.txt）");
    process.exit(1);
  }

  for (const f of files) compileFile(f);

  const folder = path.basename(gameRoot);
  try {
    const scripts = reconcileProjectScripts(folder);
    syncFlowJumps(folder);
    console.log(`✓ 已同步剧本列表 (${scripts.length} 个) 与导图跳转连线`);
  } catch (e) {
    console.warn(`⚠ 同步剧本列表/导图失败: ${e.message}`);
  }
}

try {
  main();
} catch (err) {
  console.error(`✗ 编译失败: ${err.message}`);
  process.exit(1);
}
