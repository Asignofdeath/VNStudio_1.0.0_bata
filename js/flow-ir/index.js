/**
 * 剧本导图 Flow IR 入口：flow.json + jumpMap → AI 可读结构。
 */
(function (root, factory) {
  const FlowGraphCore = (function () {
    if (typeof module === "object" && module.exports && typeof require === "function") {
      try {
        return require("../flow-graph-core.js");
      } catch {
        /* fall through */
      }
    }
    return typeof globalThis !== "undefined" ? globalThis.FlowGraphCore : null;
  })();

  const Normalize = (function () {
    if (typeof module === "object" && module.exports && typeof require === "function") {
      try {
        return require("./normalize.js");
      } catch {
        /* fall through */
      }
    }
    return typeof globalThis !== "undefined" ? globalThis.FlowIrNormalize : null;
  })();

  if (!FlowGraphCore || !Normalize) {
    throw new Error("FlowIr requires FlowGraphCore and FlowIrNormalize");
  }

  const api = factory({ FlowGraphCore, Normalize });
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.FlowIr = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (deps) {
  "use strict";

  const { FlowGraphCore, Normalize } = deps;

  /**
   * 从 flow 图与 jumpMap 构建 Flow IR。
   * @param {object} options
   */
  function buildFlowIr(options = {}) {
    const graph = FlowGraphCore.normalizeGraphPayload(options.graph);
    return Normalize.normalizeFlowGraph({
      graph,
      scripts: options.scripts,
      diskScripts: options.diskScripts,
      jumpMap: options.jumpMap,
      declaredVariableNames: options.declaredVariableNames,
    });
  }

  return {
    buildFlowIr,
    Normalize,
  };
});
