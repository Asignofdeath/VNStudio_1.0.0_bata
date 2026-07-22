/**
 * 剧本 IR 服务层 — 供 AI tools 调用，封装项目 meta 与写盘流程。
 */
const ScriptIr = require("../js/script-ir/index.js");
const {
  buildScriptCompileMeta,
  readScriptSource,
  compileScriptOnline,
  validateScriptOnline,
} = require("./project-core.js");

/**
 * 读取剧本 IR（只读）。
 * @param {{ folder: string, scriptName: string, stepFrom?: number, stepTo?: number }} options
 */
function readScriptIr({ folder, scriptName, stepFrom, stepTo }) {
  const name = String(scriptName || "").trim();
  if (!name) throw new Error("剧本名称不能为空");

  const src = readScriptSource(folder, name);
  if (!src.exists) {
    throw new Error(`缺少源文件 文本/${name}.script.txt`);
  }

  const meta = buildScriptCompileMeta(folder, name);
  const compiled = ScriptIr.compileToIr(src.text, meta);
  if (!compiled.ok) {
    const err = new Error(compiled.error);
    err.line = compiled.line;
    throw err;
  }

  let steps = compiled.ir.steps;
  const from = stepFrom != null ? Number(stepFrom) : 0;
  const to = stepTo != null ? Number(stepTo) : steps.length - 1;
  if (Number.isFinite(from) || Number.isFinite(to)) {
    steps = steps.filter((s) => s.index >= from && s.index <= to);
  }

  return {
    scriptName: name,
    stepCount: compiled.ir.stepCount,
    steps,
    patchableTypes: [...ScriptIr.Templates.PATCHABLE_TYPES],
    frozenBlockTypes: [...ScriptIr.Templates.FROZEN_BLOCK_TYPES],
  };
}

/**
 * 对剧本应用 IR patch 并写回源文件、编译。
 * @param {{ folder: string, scriptName: string, ops: object[] }} options
 */
function patchScriptAndSave({ folder, scriptName, ops }) {
  const name = String(scriptName || "").trim();
  if (!name) throw new Error("剧本名称不能为空");
  if (!Array.isArray(ops) || !ops.length) throw new Error("ops 不能为空");

  const src = readScriptSource(folder, name);
  if (!src.exists) {
    throw new Error(`缺少源文件 文本/${name}.script.txt`);
  }

  const meta = buildScriptCompileMeta(folder, name);
  const patched = ScriptIr.patchScriptText(src.text, meta, ops);
  if (!patched.ok) {
    const err = new Error(patched.error);
    if (patched.opIndex != null) err.opIndex = patched.opIndex;
    if (patched.line != null) err.line = patched.line;
    throw err;
  }

  const validation = validateScriptOnline({
    folder,
    scriptName: name,
    text: patched.text,
  });
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  const compileResult = compileScriptOnline({
    folder,
    scriptName: name,
    text: patched.text,
    saveSource: true,
  });

  return {
    scriptName: name,
    opsApplied: ops.length,
    steps: validation.steps,
    commands: validation.commands,
    compile: compileResult,
    ir: patched.ir,
  };
}

module.exports = {
  readScriptIr,
  patchScriptAndSave,
};
