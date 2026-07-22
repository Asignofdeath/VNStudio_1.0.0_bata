/**
 * 游戏变量数据模型 — 浏览器 + Node 共用
 *
 * 四种类型（type 字段，不可混用）：
 *   key    — Key 系统（中文：钥匙），剧本 [钥匙获得/移除] 读写
 *   bool   — 布尔变量，与 Key 无关
 *   int    — 整数
 *   double — 浮点
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.VariableCore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const VARIABLE_TYPES = {
    key: {
      id: "key",
      labelEn: "Key",
      labelZh: "钥匙",
      description: "Key 系统（钥匙），由剧本 [钥匙获得/移除] 读写（持有/未持有）",
    },
    bool: {
      id: "bool",
      labelEn: "bool",
      labelZh: "布尔",
      description: "布尔变量 true / false，与 Key 系统无关",
    },
    int: {
      id: "int",
      labelEn: "int",
      labelZh: "整数",
      description: "整数值，如金钱、次数",
    },
    double: {
      id: "double",
      labelEn: "double",
      labelZh: "浮点",
      description: "浮点数值，如好感度",
    },
  };

  const VAR_TEXT_ZH = {
    "types.key": "钥匙",
    "types.bool": "布尔",
    "types.int": "整数",
    "types.double": "浮点",
    "defaults.keyHeld": "持有",
    "defaults.keyNotHeld": "未持有",
    "defaults.boolTrue": "真",
    "defaults.boolFalse": "假",
    "validation.nameRequired": "变量名不能为空",
    "validation.nameInvalid":
      "变量名仅允许字母、数字、中文、下划线、连字符，且不能以连字符开头",
    "validation.nameExists": "变量「{name}」已存在",
    "validation.invalidNumber": "初始值必须是有效数字",
  };

  function varText(key, vars) {
    if (typeof StudioLocale !== "undefined") {
      const text = StudioLocale.getText(`variables.${key}`, vars);
      if (text) return text;
    }
    let text = VAR_TEXT_ZH[key] || "";
    if (vars && text) {
      for (const [k, v] of Object.entries(vars)) {
        text = text.replace(new RegExp(`\\{${k}\\}`, "g"), String(v ?? ""));
      }
    }
    return text;
  }

  function isKeyCommandType(type) {
    return type === "keySet" || type === "keyRemove";
  }

  function readVariableName(raw) {
    if (!raw || typeof raw !== "object") return "";
    return String(raw.name ?? "").trim();
  }

  function isValidVariableName(name) {
    const n = String(name || "").trim();
    return /^[\w\u4e00-\u9fff][\w\u4e00-\u9fff\-]*$/.test(n);
  }

  function newVariableId() {
    return `var_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function coerceBoolDefault(raw) {
    if (raw === true || raw === "true" || raw === 1 || raw === "1") return true;
    if (raw === false || raw === "false" || raw === 0 || raw === "0") return false;
    return false;
  }

  function coerceDefault(type, raw) {
    if (type === "bool") return coerceBoolDefault(raw);
    if (type === "int") {
      const n = Number(raw);
      return Number.isFinite(n) ? Math.trunc(n) : 0;
    }
    if (type === "double") {
      const n = Number(raw);
      return Number.isFinite(n) ? n : 0;
    }
    return undefined;
  }

  function normalizeVariable(raw) {
    if (!raw || typeof raw !== "object") return null;
    const name = readVariableName(raw);
    if (!name) return null;
    const type = String(raw.type || "key").trim();
    if (!VARIABLE_TYPES[type]) return null;
    const out = {
      id: String(raw.id || newVariableId()),
      name,
      type,
      note: String(raw.note ?? ""),
    };
    if (type === "bool" || type === "int" || type === "double") {
      out.default = coerceDefault(type, raw.default);
    }
    if (type === "key") {
      out.default = coerceBoolDefault(raw.default);
    }
    return out;
  }

  function normalizeVariableList(list) {
    const out = [];
    const seen = new Set();
    for (const item of Array.isArray(list) ? list : []) {
      const v = normalizeVariable(item);
      if (!v || seen.has(v.name)) continue;
      seen.add(v.name);
      out.push(v);
    }
    out.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
    return out;
  }

  function collectKeyNames(steps) {
    const names = new Set();
    function walk(stepList) {
      for (const step of stepList || []) {
        for (const cmd of step.commands || []) {
          if (isKeyCommandType(cmd.type) && cmd.key) {
            const k = String(cmd.key).trim();
            if (k) names.add(k);
          }
          if (cmd.type === "choice" && Array.isArray(cmd.options)) {
            for (const opt of cmd.options) walk(opt.steps || []);
          }
          if (cmd.type === "ifBlock" && Array.isArray(cmd.branches)) {
            for (const branch of cmd.branches) walk(branch.steps || []);
          }
        }
      }
    }
    walk(steps);
    return [...names].filter(Boolean);
  }

  function variableNameError(variable, allVariables) {
    const name = String(variable?.name ?? "").trim();
    if (!name) return varText("validation.nameRequired");
    if (!isValidVariableName(name)) {
      return varText("validation.nameInvalid");
    }
    const dup = (allVariables || []).some(
      (v) => v.id !== variable.id && String(v.name).trim() === name,
    );
    if (dup) return varText("validation.nameExists", { name });
    if (variable.type === "int" || variable.type === "double") {
      const d = variable.default;
      if (d !== undefined && !Number.isFinite(Number(d))) {
        return varText("validation.invalidNumber");
      }
    }
    return null;
  }

  function typeMeta(type) {
    return VARIABLE_TYPES[type] || null;
  }

  /** 面板展示用类型名（浏览器端随 StudioLocale 切换） */
  function typeDisplay(type) {
    const meta = typeMeta(type);
    if (!meta) return type;
    return varText(`types.${type}`) || meta.labelZh;
  }

  function typeLabel(type) {
    return typeDisplay(type);
  }

  function formatDefault(variable) {
    const type = variable?.type;
    if (type === "key") {
      return variable.default ? varText("defaults.keyHeld") : varText("defaults.keyNotHeld");
    }
    if (type === "bool") {
      return variable.default ? varText("defaults.boolTrue") : varText("defaults.boolFalse");
    }
    if (type === "int" || type === "double") {
      return variable.default ?? 0;
    }
    return "—";
  }

  function hasDefaultValue() {
    return true;
  }

  return {
    VARIABLE_TYPES,
    readVariableName,
    isValidVariableName,
    isValidKeyName: isValidVariableName,
    newVariableId,
    normalizeVariable,
    normalizeVariableList,
    collectKeyNames,
    variableNameError,
    typeMeta,
    typeDisplay,
    typeLabel,
    formatDefault,
    coerceDefault,
    coerceBoolDefault,
    hasDefaultValue,
  };
});
