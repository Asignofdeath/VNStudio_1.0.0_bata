/**
 * Branch 节点：配置 schema、钥匙条件求值、config 清理
 * 浏览器 + Node 共用
 */
(function (root, factory) {
  let BranchExpr = root.BranchExpr;
  if (!BranchExpr && typeof module === "object" && module.exports) {
    try {
      BranchExpr = require("./branch-expr.js");
    } catch (_) {
      BranchExpr = null;
    }
  }
  const api = factory(BranchExpr);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.BranchCore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (BranchExpr) {
  "use strict";

  const Expr = BranchExpr || {
    normalizeExpression(src) {
      return String(src || "").replace(/\s+/g, " ").trim();
    },
    validateExpression() {
      return { ok: false, error: "BranchExpr 未加载" };
    },
    evalExpression() {
      return false;
    },
  };

  function flowText(key, vars) {
    if (typeof StudioLocale !== "undefined") {
      const text = StudioLocale.getText(`flow.${key}`, vars);
      if (text) return text;
    }
    const zh = {
      "targets.unknown": "未知",
      "targets.script": "剧本",
      "targets.branch": "分支",
      "targets.end": "结束",
      "badges.script": "剧本",
      "badges.cascade": "级联",
      "branchTag.out": "出{letter}",
      "branchTag.outUnknown": "出?",
      "whenLabels.notHas": "未持有",
      "whenLabels.has": "持有",
      "whenLabels.exprEmpty": "未填写表达式",
      "whenLabels.exprPrefix": "表达式：",
      "whenLabels.logicAny": "任一",
      "whenLabels.logicAll": "全部",
      "whenLabels.logicOr": " 或 ",
      "whenLabels.logicAnd": " 且 ",
      "whenLabels.noKeys": "未配置钥匙",
      "keyModes.has": "持有",
      "keyModes.hasAny": "持有任一",
      "keyModes.hasAll": "持有全部",
      "keyModes.notHas": "未持有",
      "messages.unnamedRule": "未命名规则",
      "messages.newRule": "新规则",
      "validation.noRoutes": "尚无出口路线，请拖紫色直线连到剧本/分支/结束",
      "validation.noInputs": "尚无入线，请用普通连线或 route 连入本节点",
      "validation.ruleNoKey": "规则「{rule}」未选择钥匙",
      "validation.ruleUndeclaredVar": "规则「{rule}」的变量「{name}」未在变量表声明",
      "validation.ruleMultiKeyMode": "规则「{rule}」含多把钥匙，请使用多钥匙模式",
      "validation.ruleExprEmpty": "规则「{rule}」表达式为空",
      "validation.ruleExprError": "规则「{rule}」表达式错误：{error}",
      "validation.ruleUnknownVar": "规则「{rule}」引用了未声明变量「{name}」",
      "validation.ruleLogicEmpty": "规则「{rule}」组合条件为空",
      "validation.logicPath": "组合",
      "validation.inputNoRules": "入{letter}（{source}）无有效规则且无默认出口",
      "validation.inputNoDefault": "入{letter}（{source}）未设默认出口，规则都不满足时将无法跳转",
      "validation.ruleNoOut": "规则「{rule}」未选择出口",
      "validation.ruleDuplicate": "规则「{rule}」与前面规则条件重复",
    };
    const template = zh[key] || "";
    if (!vars) return template;
    return template.replace(/\{(\w+)\}/g, (_, k) => (vars[k] == null ? "" : String(vars[k])));
  }

  function branchOutTagText(index) {
    const letter = String.fromCharCode(65 + index);
    return flowText("branchTag.out", { letter });
  }

  const KEY_MODES = {
    has: { id: "has", label: "持有" },
    hasAny: { id: "hasAny", label: "持有任一" },
    hasAll: { id: "hasAll", label: "持有全部" },
    notHas: { id: "notHas", label: "未持有" },
  };

  const SINGLE_KEY_MODE_OPTIONS = [
    { id: "has", label: "持有" },
    { id: "notHas", label: "未持有" },
  ];

  const MULTI_KEY_MODE_OPTIONS = [
    { id: "hasAny", label: "持有任一" },
    { id: "hasAll", label: "持有全部" },
    { id: "notHas", label: "均未持有" },
  ];

  const MAX_KEY_NAMES_PER_RULE = 16;
  const MAX_LOGIC_ITEMS = 16;
  const MAX_LOGIC_DEPTH = 4;

  const WHEN_KINDS = {
    key: { id: "key", label: "钥匙" },
    expr: { id: "expr", label: "表达式" },
    logic: { id: "logic", label: "组合" },
  };

  /** 级联分支最大求值层数（防环） */
  const BRANCH_CASCADE_MAX = 8;

  function newRuleId() {
    return `rule_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function connectionType(conn) {
    return conn?.type || "normal";
  }

  function isBranchNode(node) {
    return node?.type === "branch";
  }

  function isRouteConnection(conn) {
    return connectionType(conn) === "route";
  }

  function isNormalConnection(conn) {
    return connectionType(conn) === "normal";
  }

  function defaultInputConfig() {
    return { rules: [], defaultOutputConnId: "" };
  }

  function defaultBranchConfig() {
    return { inputs: {} };
  }

  /** 连入分支节点的所有入线：normal（剧本）+ route（上游分支级联） */
  function listBranchInputConns(connections, branchNodeId) {
    const id = String(branchNodeId);
    const all = (connections || []).filter(
      (c) =>
        String(c.toNodeId) === id &&
        (isNormalConnection(c) || isRouteConnection(c)),
    );
    const normal = all.filter((c) => isNormalConnection(c));
    const route = all.filter((c) => isRouteConnection(c));
    return [...normal, ...route];
  }

  function listBranchRouteConns(connections, branchNodeId) {
    const id = String(branchNodeId);
    return (connections || []).filter(
      (c) => String(c.fromNodeId) === id && isRouteConnection(c),
    );
  }

  function routeConnIds(connections, branchNodeId) {
    return new Set(listBranchRouteConns(connections, branchNodeId).map((c) => String(c.id)));
  }

  function inputConnIds(connections, branchNodeId) {
    return new Set(listBranchInputConns(connections, branchNodeId).map((c) => String(c.id)));
  }

  function normalizeKeyNames(names) {
    const list = Array.isArray(names)
      ? names.map((n) => String(n).trim()).filter(Boolean)
      : [];
    const unique = [];
    for (const name of list) {
      if (!unique.includes(name)) unique.push(name);
    }
    return unique.slice(0, MAX_KEY_NAMES_PER_RULE);
  }

  function modeOptionsForNameCount(nameCount) {
    return nameCount > 1 ? MULTI_KEY_MODE_OPTIONS : SINGLE_KEY_MODE_OPTIONS;
  }

  function normalizeModeForNames(mode, names) {
    const count = normalizeKeyNames(names).length;
    const m = KEY_MODES[mode] ? mode : "has";
    if (count <= 1) {
      if (m === "hasAny" || m === "hasAll") return "has";
      if (m === "notHas") return "notHas";
      return "has";
    }
    if (m === "has") return "hasAny";
    if (m === "hasAny" || m === "hasAll" || m === "notHas") return m;
    return "hasAny";
  }

  function defaultKeyWhen() {
    return { kind: "key", mode: "has", names: [""] };
  }

  function defaultExprWhen() {
    return { kind: "expr", expression: "" };
  }

  function defaultLogicWhen(op = "and") {
    return { kind: "logic", op: op === "or" ? "or" : "and", items: [defaultKeyWhen()] };
  }

  function normalizeKeyWhen(when) {
    const names = normalizeKeyNames(when?.names);
    if (!names.length) {
      const mode = normalizeModeForNames(when?.mode, []);
      return { kind: "key", mode, names: [""] };
    }
    const mode = normalizeModeForNames(when?.mode, names);
    return { kind: "key", mode, names };
  }

  function normalizeWhen(when, depth = 0) {
    if (!when || typeof when !== "object") return defaultKeyWhen();
    const kind = String(when.kind || "key").trim();

    if (kind === "expr") {
      return {
        kind: "expr",
        expression: Expr.normalizeExpression(when.expression),
      };
    }

    if (kind === "logic") {
      if (depth >= MAX_LOGIC_DEPTH) return defaultKeyWhen();
      const op = when.op === "or" ? "or" : "and";
      const rawItems = Array.isArray(when.items) ? when.items : [];
      const items = rawItems
        .slice(0, MAX_LOGIC_ITEMS)
        .map((item) => normalizeWhen(item, depth + 1));
      return {
        kind: "logic",
        op,
        items: items.length ? items : [defaultKeyWhen()],
      };
    }

    return normalizeKeyWhen(when);
  }

  function normalizeEvalState(stateOrKeys) {
    if (stateOrKeys && typeof stateOrKeys === "object") {
      if ("keys" in stateOrKeys || "vars" in stateOrKeys) {
        return {
          keys: stateOrKeys.keys && typeof stateOrKeys.keys === "object" ? stateOrKeys.keys : {},
          vars: stateOrKeys.vars && typeof stateOrKeys.vars === "object" ? stateOrKeys.vars : {},
        };
      }
      return { keys: stateOrKeys, vars: {} };
    }
    return { keys: {}, vars: {} };
  }

  function buildEvalContext(stateOrKeys) {
    const state = normalizeEvalState(stateOrKeys);
    return { keys: state.keys, vars: state.vars };
  }

  function keyHeld(keys, name) {
    return !!(keys && typeof keys === "object" && keys[name]);
  }

  function isWhenValid(when, declaredNames) {
    const w = normalizeWhen(when);
    if (w.kind === "key") {
      return normalizeKeyNames(w.names).length > 0;
    }
    if (w.kind === "expr") {
      return Expr.validateExpression(w.expression, declaredNames).ok;
    }
    if (w.kind === "logic") {
      return w.items.length > 0 && w.items.every((item) => isWhenValid(item, declaredNames));
    }
    return false;
  }

  function whenSignature(when) {
    const w = normalizeWhen(when);
    if (w.kind === "expr") {
      return `expr:${w.expression}`;
    }
    if (w.kind === "logic") {
      const parts = w.items.map((item) => whenSignature(item)).sort().join("|");
      return `logic:${w.op}:${parts}`;
    }
    const names = [...w.names].sort().join(",");
    return `key:${w.mode}:${names}`;
  }

  function modeLabelForWhen(when) {
    const w = normalizeWhen(when);
    if (w.kind !== "key") return "";
    const count = w.names.filter(Boolean).length;
    if (count <= 1) {
      return w.mode === "notHas" ? flowText("whenLabels.notHas") : flowText("whenLabels.has");
    }
    const opt = MULTI_KEY_MODE_OPTIONS.find((o) => o.id === w.mode);
    return (opt && flowText(`keyModes.${opt.id}`)) || opt?.label || w.mode;
  }

  function formatWhenLabel(when) {
    const w = normalizeWhen(when);
    if (w.kind === "expr") {
      const text = w.expression || flowText("whenLabels.exprEmpty");
      const prefix = flowText("whenLabels.exprPrefix");
      return text.length > 48 ? `${prefix}${text.slice(0, 45)}…` : `${prefix}${text}`;
    }
    if (w.kind === "logic") {
      const opLabel = w.op === "or" ? flowText("whenLabels.logicAny") : flowText("whenLabels.logicAll");
      const parts = w.items.map((item) => formatWhenLabel(item));
      return `${opLabel}(${parts.join(w.op === "or" ? flowText("whenLabels.logicOr") : flowText("whenLabels.logicAnd"))})`;
    }
    const names = w.names.filter(Boolean);
    if (!names.length) return flowText("whenLabels.noKeys");
    const modeLabel = modeLabelForWhen(when);
    const nameLabel = names.length > 1 ? names.join("、") : names[0];
    return `${modeLabel}：${nameLabel}`;
  }

  function normalizeRule(rule, validRouteIds) {
    const r = rule && typeof rule === "object" ? rule : {};
    const outputConnId = String(r.outputConnId || "").trim();
    return {
      id: String(r.id || newRuleId()),
      name: String(r.name || "").trim() || flowText("messages.unnamedRule"),
      when: normalizeWhen(r.when),
      outputConnId: validRouteIds.has(outputConnId) ? outputConnId : "",
    };
  }

  function normalizeInputConfig(raw, validRouteIds) {
    const cfg = raw && typeof raw === "object" ? raw : {};
    const rules = Array.isArray(cfg.rules)
      ? cfg.rules.map((r) => normalizeRule(r, validRouteIds))
      : [];
    const defaultOutputConnId = String(cfg.defaultOutputConnId || "").trim();
    return {
      rules,
      defaultOutputConnId: validRouteIds.has(defaultOutputConnId) ? defaultOutputConnId : "",
    };
  }

  /** 按当前连线事实修剪 branch.config.inputs */
  function normalizeBranchConfig(node, connections) {
    if (!isBranchNode(node)) return node;
    if (!node.config || typeof node.config !== "object") node.config = {};
    const routes = routeConnIds(connections, node.id);
    const inputs = inputConnIds(connections, node.id);
    const nextInputs = {};

    for (const connId of inputs) {
      const prev = node.config.inputs?.[connId];
      nextInputs[connId] = normalizeInputConfig(prev, routes);
    }

    node.config.inputs = nextInputs;
    return node;
  }

  function normalizeAllBranchNodes(nodes, connections) {
    for (const node of nodes || []) {
      if (isBranchNode(node)) normalizeBranchConfig(node, connections);
    }
    return nodes;
  }

  function pruneBranchConfigsAfterConnectionRemoved(nodes, removedConnId, connections) {
    const rid = String(removedConnId);
    for (const node of nodes || []) {
      if (!isBranchNode(node)) continue;
      normalizeBranchConfig(node, connections);
      for (const inputId of Object.keys(node.config.inputs || {})) {
        const cfg = node.config.inputs[inputId];
        cfg.rules = (cfg.rules || []).filter((r) => String(r.outputConnId) !== rid);
        if (String(cfg.defaultOutputConnId) === rid) {
          cfg.defaultOutputConnId = "";
        }
      }
    }
  }

  function evalKeyWhen(keys, when) {
    const w = normalizeKeyWhen(when);
    const names = w.names.filter(Boolean);
    if (!names.length) return false;

    const held = names.map((name) => keyHeld(keys, name));
    switch (w.mode) {
      case "has":
      case "hasAny":
        return held.some(Boolean);
      case "hasAll":
        return held.every(Boolean);
      case "notHas":
        return held.every((v) => !v);
      default:
        return false;
    }
  }

  function evalWhen(stateOrKeys, when) {
    const w = normalizeWhen(when);
    const ctx = buildEvalContext(stateOrKeys);
    if (w.kind === "key") return evalKeyWhen(ctx.keys, w);
    if (w.kind === "expr") return Expr.evalExpression(w.expression, ctx);
    if (w.kind === "logic") {
      if (!w.items.length) return false;
      if (w.op === "or") {
        return w.items.some((item) => evalWhen(stateOrKeys, item));
      }
      return w.items.every((item) => evalWhen(stateOrKeys, item));
    }
    return false;
  }

  /** 对单条入线配置求值，返回 route 连线 id 或空字符串 */
  function evaluateInputConfig(inputConfig, stateOrKeys) {
    const cfg = inputConfig && typeof inputConfig === "object" ? inputConfig : defaultInputConfig();
    for (const rule of cfg.rules || []) {
      const outId = String(rule.outputConnId || "").trim();
      if (!outId) continue;
      if (evalWhen(stateOrKeys, rule.when)) return outId;
    }
    return String(cfg.defaultOutputConnId || "").trim();
  }

  function evaluateBranch(node, prevConnId, stateOrKeys, connections) {
    if (!isBranchNode(node)) return "";
    const inputCfg = node.config?.inputs?.[String(prevConnId)];
    if (!inputCfg) return "";
    const routeId = evaluateInputConfig(inputCfg, stateOrKeys);
    if (!routeId) return "";
    if (Array.isArray(connections) && connections.length) {
      const routes = routeConnIds(connections, node.id);
      if (!routes.has(routeId)) return "";
    }
    return routeId;
  }

  function newRule(name, whenOrKeyNames, mode, outputConnId) {
    let when = defaultKeyWhen();
    if (whenOrKeyNames && typeof whenOrKeyNames === "object" && whenOrKeyNames.kind) {
      when = normalizeWhen(whenOrKeyNames);
    } else {
      const names = Array.isArray(whenOrKeyNames)
        ? normalizeKeyNames(whenOrKeyNames)
        : normalizeKeyNames([whenOrKeyNames]);
      when = {
        kind: "key",
        mode: mode || "has",
        names: names.length ? names : [""],
      };
    }
    return {
      id: newRuleId(),
      name: name || flowText("messages.newRule"),
      when,
      outputConnId: String(outputConnId || ""),
    };
  }

  function inputConfigFor(node, connId) {
    if (!node?.config?.inputs) return defaultInputConfig();
    return node.config.inputs[String(connId)] || defaultInputConfig();
  }

  function setInputConfig(node, connId, inputConfig) {
    if (!node.config || typeof node.config !== "object") node.config = defaultBranchConfig();
    if (!node.config.inputs || typeof node.config.inputs !== "object") {
      node.config.inputs = {};
    }
    node.config.inputs[String(connId)] = inputConfig;
    return node;
  }

  function branchLetter(index) {
    return String.fromCharCode(65 + index);
  }

  function routeOutTag(connections, branchNodeId, routeConnId) {
    const routes = listBranchRouteConns(connections, branchNodeId);
    const idx = routes.findIndex((c) => String(c.id) === String(routeConnId));
    return idx >= 0 ? branchOutTagText(idx) : flowText("branchTag.outUnknown");
  }

  function nodeDisplayName(node, scriptBinding) {
    if (!node) return flowText("targets.unknown");
    if (node.type === "script" && scriptBinding) {
      return scriptBinding(node) || node.title || flowText("targets.script");
    }
    return node.title || node.type || node.id;
  }

  /** 入线来源描述（面板用） */
  function describeBranchInputConn(conn, nodes, connections, scriptBinding) {
    const from = (nodes || []).find((n) => String(n.id) === String(conn.fromNodeId));
    if (isNormalConnection(conn)) {
      return {
        kind: "script",
        text: nodeDisplayName(from, scriptBinding),
        badge: flowText("badges.script"),
      };
    }
    if (isRouteConnection(conn) && isBranchNode(from)) {
      const outTag = routeOutTag(connections, from.id, conn.id);
      return {
        kind: "cascade",
        text: `${nodeDisplayName(from, scriptBinding)}·${outTag}`,
        badge: flowText("badges.cascade"),
      };
    }
    return {
      kind: "other",
      text: nodeDisplayName(from, scriptBinding),
      badge: "",
    };
  }

  function targetLabelForRoute(routeConn, nodes, scriptBinding) {
    const to = (nodes || []).find((n) => String(n.id) === String(routeConn.toNodeId));
    if (!to) return String(routeConn.toNodeId);
    if (to.type === "script" && scriptBinding) return scriptBinding(to) || to.title || flowText("targets.script");
    if (isBranchNode(to)) return to.title || flowText("targets.branch");
    if (to.type === "end" || to.id === "__end__") return flowText("targets.end");
    return to.title || to.type || to.id;
  }

  /** 编辑器校验：返回 { level: "error"|"warn", text }[] */
  function validateBranchNode(node, connections, nodes, scriptBinding, declaredVariableNames) {
    if (!isBranchNode(node)) return [];

    const warnings = [];
    const routes = listBranchRouteConns(connections, node.id);
    const inputs = listBranchInputConns(connections, node.id);
    const declared = new Set(
      (declaredVariableNames || []).map((n) => String(n).trim()).filter(Boolean),
    );

    if (!routes.length) {
      warnings.push({ level: "error", text: flowText("validation.noRoutes") });
    }
    if (!inputs.length) {
      warnings.push({ level: "error", text: flowText("validation.noInputs") });
    }

    function validateWhen(when, ruleLabel, path) {
      const w = normalizeWhen(when);
      const prefix = path ? `${ruleLabel} · ${path}` : ruleLabel;

      if (w.kind === "key") {
        const names = w.names.filter(Boolean);
        if (!names.length) {
          warnings.push({ level: "warn", text: flowText("validation.ruleNoKey", { rule: prefix }) });
          return;
        }
        for (const key of names) {
          if (!declared.has(key)) {
            warnings.push({
              level: "warn",
              text: flowText("validation.ruleUndeclaredVar", { rule: prefix, name: key }),
            });
          }
        }
        if (names.length > 1 && w.mode === "has") {
          warnings.push({
            level: "warn",
            text: flowText("validation.ruleMultiKeyMode", { rule: prefix }),
          });
        }
        return;
      }

      if (w.kind === "expr") {
        if (!w.expression) {
          warnings.push({ level: "warn", text: flowText("validation.ruleExprEmpty", { rule: prefix }) });
          return;
        }
        const check = Expr.validateExpression(w.expression, [...declared]);
        if (!check.ok) {
          warnings.push({
            level: "warn",
            text: flowText("validation.ruleExprError", { rule: prefix, error: check.error }),
          });
        } else if (check.unknown?.length) {
          for (const name of check.unknown) {
            warnings.push({
              level: "warn",
              text: flowText("validation.ruleUnknownVar", { rule: prefix, name }),
            });
          }
        }
        return;
      }

      if (w.kind === "logic") {
        if (!w.items.length) {
          warnings.push({ level: "warn", text: flowText("validation.ruleLogicEmpty", { rule: prefix }) });
          return;
        }
        w.items.forEach((item, idx) => {
          validateWhen(item, ruleLabel, `${path || flowText("validation.logicPath")}#${idx + 1}`);
        });
      }
    }

    inputs.forEach((conn, index) => {
      const letter = branchLetter(index);
      const src = describeBranchInputConn(conn, nodes, connections, scriptBinding);
      const cfg = inputConfigFor(node, conn.id);
      const defaultOut = String(cfg.defaultOutputConnId || "").trim();
      const validRules = (cfg.rules || []).filter((rule) => {
        const out = String(rule.outputConnId || "").trim();
        return isWhenValid(rule.when, [...declared]) && out;
      });

      if (!defaultOut && !validRules.length) {
        warnings.push({
          level: "error",
          text: flowText("validation.inputNoRules", { letter, source: src.text }),
        });
      } else if (!defaultOut && validRules.length) {
        warnings.push({
          level: "warn",
          text: flowText("validation.inputNoDefault", { letter, source: src.text }),
        });
      }

      const seen = new Set();
      (cfg.rules || []).forEach((rule) => {
        const out = String(rule.outputConnId || "").trim();
        const label = String(rule.name || flowText("messages.unnamedRule")).trim();

        validateWhen(rule.when, label, "");

        if (!out) {
          warnings.push({ level: "warn", text: flowText("validation.ruleNoOut", { rule: label }) });
        }

        const sig = `${whenSignature(rule.when)}->${out}`;
        if (isWhenValid(rule.when, [...declared]) && out) {
          if (seen.has(sig)) {
            warnings.push({ level: "warn", text: flowText("validation.ruleDuplicate", { rule: label }) });
          }
          seen.add(sig);
        }
      });
    });

    return warnings;
  }

  return {
    WHEN_KINDS,
    KEY_MODES,
    SINGLE_KEY_MODE_OPTIONS,
    MULTI_KEY_MODE_OPTIONS,
    modeOptionsForNameCount,
    modeLabelForWhen,
    MAX_KEY_NAMES_PER_RULE,
    MAX_LOGIC_ITEMS,
    MAX_LOGIC_DEPTH,
    BRANCH_CASCADE_MAX,
    newRuleId,
    connectionType,
    isBranchNode,
    isRouteConnection,
    isNormalConnection,
    defaultInputConfig,
    defaultBranchConfig,
    defaultKeyWhen,
    defaultExprWhen,
    defaultLogicWhen,
    listBranchInputConns,
    listBranchRouteConns,
    branchLetter,
    routeOutTag,
    describeBranchInputConn,
    normalizeWhen,
    normalizeKeyNames,
    normalizeEvalState,
    buildEvalContext,
    isWhenValid,
    whenSignature,
    formatWhenLabel,
    normalizeBranchConfig,
    normalizeAllBranchNodes,
    pruneBranchConfigsAfterConnectionRemoved,
    evalKeyWhen,
    evalWhen,
    evaluateInputConfig,
    evaluateBranch,
    newRule,
    inputConfigFor,
    setInputConfig,
    targetLabelForRoute,
    validateBranchNode,
  };
});
