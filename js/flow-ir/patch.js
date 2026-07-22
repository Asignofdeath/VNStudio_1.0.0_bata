/**
 * Flow IR patch — 修改分支节点规则/默认出口/route 目标，以及节点创建与连线（v1.3）。
 * 使用语义引用与入A/出B 标签，不要求 AI 传 connId。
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

  if (!BranchCore || !Resolve || !FlowGraphCore) {
    throw new Error("FlowIrPatch requires BranchCore, FlowIrResolve and FlowGraphCore");
  }

  const api = factory(BranchCore, Resolve, FlowGraphCore);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.FlowIrPatch = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (BranchCore, Resolve, FlowGraphCore) {
  "use strict";

  const { START_REF, END_REF, buildNodeIndex } = Resolve;

  const SUPPORTED_OPS = new Set([
    "add_node",
    "connect",
    "disconnect",
    "add_rule",
    "update_rule",
    "delete_rule",
    "set_default",
    "clear_default",
    "set_route_target",
  ]);

  const INPUT_CONFIG_OPS = new Set([
    "add_rule",
    "update_rule",
    "delete_rule",
    "set_default",
    "clear_default",
  ]);

  function cloneGraph(graph) {
    return JSON.parse(JSON.stringify(graph));
  }

  /** 入A / 出B → 0-based 下标 */
  function parseTagIndex(tag, prefix) {
    const text = String(tag || "").trim();
    const re = prefix === "入" ? /^入([A-Z])$/ : /^出([A-Z])$/;
    const match = text.match(re);
    if (!match) {
      throw new Error(`无效标签: ${text}（期望 ${prefix}A、${prefix}B …）`);
    }
    return match[1].charCodeAt(0) - 65;
  }

  function findBranchNode(nodes, branchRef) {
    const ref = String(branchRef || "").trim();
    if (!ref) throw new Error("缺少 branch");

    let title = ref;
    if (ref.startsWith("branch:")) {
      title = ref.slice("branch:".length).trim();
    }

    const matches = (nodes || []).filter(
      (n) =>
        BranchCore.isBranchNode(n) &&
        String(n.title || "").trim() === title,
    );

    if (!matches.length) {
      throw new Error(`找不到分支节点: ${ref}`);
    }
    if (matches.length > 1) {
      throw new Error(`分支标题重复，无法定位: ${title}`);
    }
    return matches[0];
  }

  function resolveRefToNodeId(ref, nodes, byScript) {
    const r = String(ref || "").trim();
    if (!r) throw new Error("缺少目标 ref");

    if (r === START_REF || r === END_REF) return r;

    if (r.startsWith("branch:")) {
      return findBranchNode(nodes, r).id;
    }

    if (r.startsWith("sticky:")) {
      const nodeId = r.slice("sticky:".length);
      const node = (nodes || []).find((n) => String(n.id) === nodeId);
      if (!node) throw new Error(`找不到节点: ${r}`);
      return node.id;
    }

    const scriptIds = byScript.get(r);
    if (!scriptIds?.length) {
      throw new Error(`找不到剧本节点: ${r}`);
    }
    if (scriptIds.length > 1) {
      throw new Error(`章名「${r}」对应多个 script 节点，无法定位`);
    }
    return scriptIds[0];
  }

  function findInputConn(connections, branchNodeId, inputTag) {
    const index = parseTagIndex(inputTag, "入");
    const inputs = BranchCore.listBranchInputConns(connections, branchNodeId);
    if (index < 0 || index >= inputs.length) {
      throw new Error(`分支入线不存在: ${inputTag}`);
    }
    return inputs[index];
  }

  function findRouteConn(connections, branchNodeId, routeTag) {
    const index = parseTagIndex(routeTag, "出");
    const routes = BranchCore.listBranchRouteConns(connections, branchNodeId);
    if (index < 0 || index >= routes.length) {
      throw new Error(`分支出口不存在: ${routeTag}`);
    }
    return routes[index];
  }

  function resolveRouteConnId(connections, branchNodeId, routeTag) {
    return String(findRouteConn(connections, branchNodeId, routeTag).id);
  }

  function getInputConfig(node, connId) {
    return BranchCore.inputConfigFor(node, connId);
  }

  function saveInputConfig(node, connId, cfg) {
    BranchCore.setInputConfig(node, connId, cfg);
  }

  function findRuleIndex(rules, op) {
    if (op.ruleIndex != null && op.ruleIndex !== "") {
      const idx = Number(op.ruleIndex);
      if (!Number.isInteger(idx) || idx < 0 || idx >= rules.length) {
        throw new Error(`ruleIndex 越界: ${op.ruleIndex}`);
      }
      return idx;
    }

    const name = String(op.ruleName || "").trim();
    if (name) {
      const idx = rules.findIndex((r) => String(r.name || "").trim() === name);
      if (idx < 0) throw new Error(`找不到规则: ${name}`);
      return idx;
    }

    throw new Error("update_rule/delete_rule 需要 ruleIndex 或 ruleName");
  }

  function collectBranchErrors(node, connections, nodes, declaredVariableNames) {
    return BranchCore.validateBranchNode(
      node,
      connections,
      nodes,
      (n) => String(n?.config?.script ?? "").trim(),
      declaredVariableNames,
    ).filter((issue) => issue.level === "error");
  }

  /** 仅改 route 目标时，不阻断于入线规则未配全 */
  function collectBranchErrorsAfterPatch(node, connections, nodes, declaredVariableNames, opKinds) {
    const kinds = opKinds instanceof Set ? opKinds : new Set(opKinds || []);
    const needsInputValidation = [...kinds].some((k) => INPUT_CONFIG_OPS.has(k));
    if (needsInputValidation) {
      return collectBranchErrors(node, connections, nodes, declaredVariableNames);
    }

    const errors = [];
    if (!BranchCore.listBranchRouteConns(connections, node.id).length) {
      errors.push({ text: "分支节点尚无出口 route" });
    }
    if (!BranchCore.listBranchInputConns(connections, node.id).length) {
      errors.push({ text: "分支节点尚无入线" });
    }
    return errors;
  }

  function trackBranchOp(ctx, branchId, opName) {
    const id = String(branchId);
    if (!ctx.branchOpKinds.has(id)) {
      ctx.branchOpKinds.set(id, new Set());
    }
    ctx.branchOpKinds.get(id).add(opName);
  }

  function trackBranchNodeId(ctx, nodeId) {
    if (!nodeId) return;
    ctx.affectedBranchIds.add(String(nodeId));
  }

  function trackBranchRefsOnConnect(ctx, graph, fromNodeId, toNodeId) {
    const fromNode = (graph.nodes || []).find((n) => String(n.id) === String(fromNodeId));
    const toNode = (graph.nodes || []).find((n) => String(n.id) === String(toNodeId));
    if (BranchCore.isBranchNode(fromNode)) trackBranchNodeId(ctx, fromNode.id);
    if (BranchCore.isBranchNode(toNode)) trackBranchNodeId(ctx, toNode.id);
  }

  function applyGraphStructureOp(graph, op, ctx) {
    const opName = String(op?.op || "").trim();

    if (opName === "add_node") {
      const nodeType = String(op.nodeType || op.type || "").trim();
      if (nodeType === "script") {
        const script = String(op.script || op.ref || "").trim();
        if (!script) throw new Error("add_node(script) 需要 script 章名");
        return FlowGraphCore.addScriptNode(graph, {
          script,
          title: op.title,
          x: op.x,
          y: op.y,
        });
      }
      if (nodeType === "branch") {
        const title = String(op.title || "").trim();
        if (!title) throw new Error("add_node(branch) 需要 title");
        return FlowGraphCore.addBranchNode(graph, { title, x: op.x, y: op.y });
      }
      throw new Error(`不支持的 nodeType: ${nodeType || "(空)"}`);
    }

    if (opName === "connect" || opName === "disconnect") {
      const fromRef = op.from;
      const toRef = op.to;
      if (fromRef == null || fromRef === "") throw new Error(`${opName} 需要 from`);
      if (toRef == null || toRef === "") throw new Error(`${opName} 需要 to`);

      const fromNodeId = resolveRefToNodeId(fromRef, graph.nodes, ctx.byScript);
      const toNodeId = resolveRefToNodeId(toRef, graph.nodes, ctx.byScript);

      if (opName === "connect") {
        const connType = op.connType === "route" ? "route" : "normal";
        const next = FlowGraphCore.connectNodes(graph, {
          fromNodeId,
          toNodeId,
          connType,
          fromSide: op.fromSide,
          toSide: op.toSide,
        });
        trackBranchRefsOnConnect(ctx, next, fromNodeId, toNodeId);
        return next;
      }

      const next = FlowGraphCore.disconnectNodes(graph, {
        fromNodeId,
        toNodeId,
        connType: op.connType,
      });
      trackBranchRefsOnConnect(ctx, next, fromNodeId, toNodeId);
      return next;
    }

    return graph;
  }

  function applyOp(graph, op, ctx) {
    const opName = String(op?.op || "").trim();
    if (!SUPPORTED_OPS.has(opName)) {
      throw new Error(`不支持的 op: ${opName || "(空)"}`);
    }

    if (opName === "add_node" || opName === "connect" || opName === "disconnect") {
      const next = applyGraphStructureOp(graph, op, ctx);
      ctx.byScript = buildNodeIndex(next.nodes).byScript;
      return next;
    }

    const nodes = graph.nodes;
    const connections = graph.connections;
    const branch = findBranchNode(nodes, op.branch);
    trackBranchOp(ctx, branch.id, opName);
    ctx.affectedBranchIds.add(String(branch.id));

    if (opName === "set_route_target") {
      const routeTag = String(op.routeTag || op.toTag || "").trim();
      if (!routeTag) throw new Error("set_route_target 需要 routeTag");
      const targetRef = op.to ?? op.ref ?? op.target;
      if (targetRef == null || targetRef === "") throw new Error("set_route_target 需要 to");
      const routeConn = findRouteConn(connections, branch.id, routeTag);
      const toNodeId = resolveRefToNodeId(targetRef, nodes, ctx.byScript);
      routeConn.toNodeId = toNodeId;
      return;
    }

    const inputTag = String(op.inputTag || "").trim();
    if (!inputTag) {
      throw new Error(`${opName} 需要 inputTag`);
    }
    const inputConn = findInputConn(connections, branch.id, inputTag);
    const cfg = getInputConfig(branch, inputConn.id);

    if (opName === "add_rule") {
      const toTag = String(op.toTag || "").trim();
      if (!toTag) throw new Error("add_rule 需要 toTag");
      const outputConnId = resolveRouteConnId(connections, branch.id, toTag);
      const when = op.when;
      if (!when || typeof when !== "object") throw new Error("add_rule 需要 when");
      const rule = BranchCore.newRule(
        op.name || op.ruleName,
        when,
        undefined,
        outputConnId,
      );
      cfg.rules = [...(cfg.rules || []), rule];
      saveInputConfig(branch, inputConn.id, cfg);
      return;
    }

    if (opName === "update_rule") {
      const rules = [...(cfg.rules || [])];
      const idx = findRuleIndex(rules, op);
      const current = rules[idx];
      const toTag = op.toTag != null ? String(op.toTag).trim() : "";
      const outputConnId = toTag
        ? resolveRouteConnId(connections, branch.id, toTag)
        : String(current.outputConnId || "");

      rules[idx] = {
        ...current,
        name: op.name != null ? String(op.name) : current.name,
        when: op.when != null ? BranchCore.normalizeWhen(op.when) : current.when,
        outputConnId,
      };
      cfg.rules = rules;
      saveInputConfig(branch, inputConn.id, cfg);
      return;
    }

    if (opName === "delete_rule") {
      const rules = [...(cfg.rules || [])];
      const idx = findRuleIndex(rules, op);
      rules.splice(idx, 1);
      cfg.rules = rules;
      saveInputConfig(branch, inputConn.id, cfg);
      return;
    }

    if (opName === "set_default") {
      const toTag = String(op.toTag || "").trim();
      if (!toTag) throw new Error("set_default 需要 toTag");
      cfg.defaultOutputConnId = resolveRouteConnId(connections, branch.id, toTag);
      saveInputConfig(branch, inputConn.id, cfg);
      return;
    }

    if (opName === "clear_default") {
      cfg.defaultOutputConnId = "";
      saveInputConfig(branch, inputConn.id, cfg);
    }
  }

  /**
   * 对 flow 图应用 patch ops。
   * @param {object} graph flow.json 图
   * @param {object[]} ops patch 操作
   * @param {{ declaredVariableNames?: string[] }} [options]
   */
  function patchFlowGraph(graph, ops, options = {}) {
    if (!Array.isArray(ops) || !ops.length) {
      return { ok: false, error: "ops 不能为空", opIndex: null };
    }

    const declaredVariableNames = (options.declaredVariableNames || [])
      .map((n) => String(n).trim())
      .filter(Boolean);

    let next = FlowGraphCore.normalizeGraphPayload(cloneGraph(graph));
    const ctx = {
      affectedBranchIds: new Set(),
      branchOpKinds: new Map(),
      byScript: buildNodeIndex(next.nodes).byScript,
    };

    try {
      for (let i = 0; i < ops.length; i++) {
        try {
          const result = applyOp(next, ops[i], ctx);
          if (result && result.nodes) {
            next = result;
          }
        } catch (e) {
          return {
            ok: false,
            error: e.message || String(e),
            opIndex: i,
          };
        }
      }

      BranchCore.normalizeAllBranchNodes(next.nodes, next.connections);

      for (const branchId of ctx.affectedBranchIds) {
        const node = next.nodes.find((n) => String(n.id) === branchId);
        if (!node) continue;
        const kinds = ctx.branchOpKinds.get(branchId) || new Set();
        const needsBranchValidation = [...kinds].some(
          (k) => INPUT_CONFIG_OPS.has(k) || k === "set_route_target",
        );
        if (!needsBranchValidation) continue;

        const errors = collectBranchErrorsAfterPatch(
          node,
          next.connections,
          next.nodes,
          declaredVariableNames,
          kinds,
        );
        if (errors.length) {
          return {
            ok: false,
            error: `分支「${node.title || branchId}」: ${errors[0].text}`,
            opIndex: ops.length - 1,
          };
        }
      }

      next = FlowGraphCore.normalizeGraphPayload(next);
      return { ok: true, graph: next, opsApplied: ops.length };
    } catch (e) {
      return { ok: false, error: e.message || String(e), opIndex: null };
    }
  }

  return {
    patchFlowGraph,
    SUPPORTED_OPS,
    findBranchNode,
    resolveRefToNodeId,
    parseTagIndex,
  };
});
