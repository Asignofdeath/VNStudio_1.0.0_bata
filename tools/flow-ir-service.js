/**
 * Flow IR 服务层 — 供 AI tools 读取项目剧本导图语义结构。
 */
const FlowIr = require("../js/flow-ir/index.js");
const {
  resolveProjectDir,
  readFlowGraph,
  writeFlowGraph,
  buildFlowSummary,
  listScriptSourceNames,
  readProjectJson,
  readProjectVariables,
} = require("./project-core.js");

function mergeScriptNames(...groups) {
  const names = new Set();
  for (const group of groups) {
    for (const item of group || []) {
      const s = String(item).trim();
      if (s) names.add(s);
    }
  }
  return [...names].sort((a, b) => a.localeCompare(b, "zh-CN"));
}

/**
 * 读取项目 Flow IR（只读）。
 * @param {{ folder: string, includeWarnings?: boolean }} options
 */
function readFlowIr({ folder, includeWarnings = true }) {
  const gameRoot = resolveProjectDir(folder);
  const { graph, exists } = readFlowGraph(folder);
  const summary = buildFlowSummary(folder);

  let projScripts = [];
  try {
    const proj = readProjectJson(folder);
    projScripts = Array.isArray(proj?.scripts) ? proj.scripts : [];
  } catch {
    projScripts = [];
  }

  const diskScripts = listScriptSourceNames(gameRoot);
  const scripts = mergeScriptNames(summary.scripts, diskScripts, projScripts);

  let declaredVariableNames = [];
  try {
    declaredVariableNames = readProjectVariables(folder).map((v) => v.name).filter(Boolean);
  } catch {
    declaredVariableNames = [];
  }

  const ir = FlowIr.buildFlowIr({
    graph,
    scripts,
    diskScripts,
    jumpMap: summary.jumpMap,
    declaredVariableNames,
  });

  const result = {
    exists,
    ...ir,
  };

  if (!includeWarnings) {
    delete result.warnings;
  }

  return result;
}

/**
 * 对 flow.json 应用分支 patch 并写盘。
 * @param {{ folder: string, ops: object[] }} options
 */
function patchFlowAndSave({ folder, ops }) {
  if (!Array.isArray(ops) || !ops.length) {
    throw new Error("ops 不能为空");
  }

  const { graph } = readFlowGraph(folder);
  const FlowIrPatch = require("../js/flow-ir/patch.js");

  let declaredVariableNames = [];
  try {
    declaredVariableNames = readProjectVariables(folder).map((v) => v.name).filter(Boolean);
  } catch {
    declaredVariableNames = [];
  }

  const patched = FlowIrPatch.patchFlowGraph(graph, ops, { declaredVariableNames });
  if (!patched.ok) {
    const err = new Error(patched.error);
    if (patched.opIndex != null) err.opIndex = patched.opIndex;
    throw err;
  }

  writeFlowGraph(folder, patched.graph);

  const ir = readFlowIr({ folder, includeWarnings: true });
  return {
    opsApplied: patched.opsApplied,
    branches: ir.branches,
    warnings: ir.warnings,
  };
}

module.exports = {
  readFlowIr,
  patchFlowAndSave,
};
