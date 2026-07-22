/**
 * flow.json 分支节点 → AI 可读 branches IR（v1.1）。
 * 复用 BranchCore 归一化/标签/校验，输出语义引用而非 connId。
 */
(function (root, factory) {
  const BranchCore = (function () {
    if (typeof module === "object" && module.exports && typeof require === "function") {
      try {
        return require("../branch-core.js");
      } catch {
        /* fall through */
      }
    }
    return typeof globalThis !== "undefined" ? globalThis.BranchCore : null;
  })();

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

  if (!BranchCore || !Resolve) {
    throw new Error("FlowIrBranches requires BranchCore and FlowIrResolve");
  }

  const api = factory(BranchCore, Resolve);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.FlowIrBranches = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (BranchCore, Resolve) {
  "use strict";

  const { refFromNodeId, resolveNodeRef } = Resolve;

  /** 与 flow-graph-core.scriptBinding 一致 */
  function scriptBinding(node) {
    return String(node?.config?.script ?? "").trim();
  }

  function inputTag(index) {
    return `入${BranchCore.branchLetter(index)}`;
  }

  function routeTag(index) {
    return `出${BranchCore.branchLetter(index)}`;
  }

  /** 构建 route 连线 id → { tag, conn } 索引 */
  function buildRouteIndex(connections, branchNodeId) {
    const routes = BranchCore.listBranchRouteConns(connections, branchNodeId);
    const byConnId = new Map();
    routes.forEach((conn, index) => {
      byConnId.set(String(conn.id), { tag: routeTag(index), conn, index });
    });
    return { routes, byConnId };
  }

  /** route 出口 → 语义目标 { tag, ref } */
  function normalizeRouteTarget(routeConnId, byConnId, byId) {
    const entry = byConnId.get(String(routeConnId || "").trim());
    if (!entry) return null;
    return {
      tag: entry.tag,
      ref: refFromNodeId(entry.conn.toNodeId, byId),
    };
  }

  /** 入线来源：script / cascade / other */
  function normalizeInputFrom(conn, nodes, connections, byId) {
    const fromNode = (nodes || []).find((n) => String(n.id) === String(conn.fromNodeId));

    if (BranchCore.isNormalConnection(conn)) {
      const resolved = fromNode ? resolveNodeRef(fromNode) : null;
      return {
        kind: "script",
        ref: resolved?.ref ?? refFromNodeId(conn.fromNodeId, byId),
      };
    }

    if (BranchCore.isRouteConnection(conn) && fromNode && BranchCore.isBranchNode(fromNode)) {
      return {
        kind: "cascade",
        ref: refFromNodeId(fromNode.id, byId),
        fromTag: BranchCore.routeOutTag(connections, fromNode.id, conn.id),
      };
    }

    return {
      kind: "other",
      ref: refFromNodeId(conn.fromNodeId, byId),
    };
  }

  /** 深拷贝 when AST，避免 IR 输出被后续 mutate */
  function cloneWhen(when) {
    return JSON.parse(JSON.stringify(BranchCore.normalizeWhen(when)));
  }

  function normalizeBranchNode(node, nodes, connections, byId) {
    const branchRef = refFromNodeId(node.id, byId);
    const title = String(node.title || "").trim() || "未命名分支";
    const { routes, byConnId } = buildRouteIndex(connections, node.id);

    const routeList = routes.map((conn, index) => ({
      tag: routeTag(index),
      ref: refFromNodeId(conn.toNodeId, byId),
    }));

    const inputConns = BranchCore.listBranchInputConns(connections, node.id);
    const inputs = inputConns.map((conn, index) => {
      const cfg = BranchCore.inputConfigFor(node, conn.id);
      const rules = (cfg.rules || []).map((rule) => {
        const to = normalizeRouteTarget(rule.outputConnId, byConnId, byId);
        return {
          name: String(rule.name || "").trim() || "未命名规则",
          when: cloneWhen(rule.when),
          whenLabel: BranchCore.formatWhenLabel(rule.when),
          to,
        };
      });

      return {
        tag: inputTag(index),
        from: normalizeInputFrom(conn, nodes, connections, byId),
        rules,
        defaultTo: normalizeRouteTarget(cfg.defaultOutputConnId, byConnId, byId),
      };
    });

    return {
      ref: branchRef,
      title,
      routes: routeList,
      inputs,
    };
  }

  /**
   * 将 BranchCore.validateBranchNode 结果转为 Flow IR warnings。
   */
  function buildBranchWarnings(nodes, connections, declaredVariableNames, byId) {
    const warnings = [];
    const declared = (declaredVariableNames || [])
      .map((n) => String(n).trim())
      .filter(Boolean);

    for (const node of nodes || []) {
      if (!BranchCore.isBranchNode(node)) continue;
      const branchRef = refFromNodeId(node.id, byId);
      const issues = BranchCore.validateBranchNode(
        node,
        connections,
        nodes,
        scriptBinding,
        declared,
      );
      for (const issue of issues) {
        warnings.push({
          code: "branchValidation",
          level: issue.level,
          branch: branchRef,
          text: issue.text,
        });
      }
    }

    return warnings;
  }

  /**
   * 展开所有分支节点为 AI 可读 IR。
   * @param {object} options
   * @param {object[]} options.nodes
   * @param {object[]} options.connections
   * @param {Map} options.byId resolve 索引
   * @param {string[]} [options.declaredVariableNames] project.json 已声明变量名
   */
  function normalizeBranches(options = {}) {
    const nodes = options.nodes || [];
    const connections = options.connections || [];
    const byId = options.byId;
    const declaredVariableNames = options.declaredVariableNames || [];

    // 与编辑器一致：按连线事实修剪 config.inputs
    BranchCore.normalizeAllBranchNodes(nodes, connections);

    const branches = [];
    for (const node of nodes) {
      if (!BranchCore.isBranchNode(node)) continue;
      branches.push(normalizeBranchNode(node, nodes, connections, byId));
    }

    branches.sort((a, b) => a.ref.localeCompare(b.ref, "zh-CN"));

    const branchWarnings = buildBranchWarnings(
      nodes,
      connections,
      declaredVariableNames,
      byId,
    );

    return { branches, branchWarnings };
  }

  return {
    normalizeBranches,
    buildBranchWarnings,
    normalizeBranchNode,
  };
});
