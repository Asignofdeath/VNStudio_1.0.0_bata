/**
 * 合并剧本 jumpMap 与导图 jump 边，生成一致性 warnings。
 */
(function (root, factory) {
  const Resolve = (function () {
    if (typeof module === "object" && module.exports && typeof require === "function") {
      try {
        return require("./resolve.js");
      } catch {
        /* fall through */
      }
    }
    return typeof globalThis !== "undefined" ? globalThis.FlowIrResolve : null;
  })();

  if (!Resolve) {
    throw new Error("FlowIrWarnings requires FlowIrResolve");
  }

  const api = factory(Resolve);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.FlowIrWarnings = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Resolve) {
  "use strict";

  function jumpKey(from, to) {
    return `${from}→${to}`;
  }

  /**
   * @param {object} options
   * @param {string[]} options.scripts 项目章列表（合并后）
   * @param {string[]} options.diskScripts 磁盘上有源文件的章
   * @param {Set<string>} options.graphScripts 导图 script 节点绑定的章名
   * @param {Map<string, Set<string>>} options.byScript duplicate check
   * @param {object} options.jumpMap 剧本编译 jumpMap
   * @param {object[]} options.jumpEdges 图上 kind=jump 的边 { from, to }
   */
  function buildWarnings(options) {
    const warnings = [];
    const {
      scripts = [],
      diskScripts = [],
      graphScripts,
      byScript,
      jumpMap = {},
      jumpEdges = [],
    } = options;

    const graphSet = graphScripts instanceof Set ? graphScripts : new Set(graphScripts || []);
    const diskSet = new Set(diskScripts);

    for (const script of scripts) {
      if (!graphSet.has(script)) {
        warnings.push({ code: "scriptNotOnGraph", script });
      }
    }

    for (const script of graphSet) {
      if (!diskSet.has(script)) {
        warnings.push({ code: "graphScriptWithoutSource", script });
      }
    }

    if (byScript) {
      for (const [script, nodeIds] of byScript.entries()) {
        if (nodeIds.length > 1) {
          warnings.push({
            code: "duplicateScriptNode",
            script,
            nodeIds: [...nodeIds],
          });
        }
      }
    }

    const graphJumpKeys = new Set(
      jumpEdges.map((e) => jumpKey(e.from, e.to)),
    );

    for (const [fromScript, targets] of Object.entries(jumpMap)) {
      const from = String(fromScript).trim();
      for (const to of targets || []) {
        const toName = String(to).trim();
        if (!from || !toName) continue;
        if (!graphJumpKeys.has(jumpKey(from, toName))) {
          warnings.push({
            code: "jumpInScriptNotOnGraph",
            from,
            to: toName,
          });
        }
      }
    }

    for (const edge of jumpEdges) {
      const targets = jumpMap[edge.from] || [];
      const listed = targets.map((t) => String(t).trim()).includes(edge.to);
      if (!listed) {
        warnings.push({
          code: "jumpOnGraphNotInScript",
          from: edge.from,
          to: edge.to,
        });
      }
    }

    return warnings;
  }

  return {
    buildWarnings,
  };
});
