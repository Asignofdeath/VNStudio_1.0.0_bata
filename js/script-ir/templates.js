/**
 * 剧本 IR 指令模板 — 从 commands.zh.json 推导默认槽位，供 patch 合并与校验。
 * 浏览器与 Node 共用（由 index.js 加载 ScriptCommands）。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.ScriptIrTemplates = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /** MVP 允许 patch 的 compileType */
  const PATCHABLE_TYPES = new Set([
    "sceneNote",
    "say",
    "bg",
    "bgm",
    "bgmStop",
    "wait",
    "spriteShow",
    "spriteChange",
    "spriteHide",
    "se",
    "varSet",
    "varAdd",
  ]);

  /** 含嵌套 steps 的块指令；所在 step 禁止 patch 内部 command */
  const FROZEN_BLOCK_TYPES = new Set(["choice", "ifBlock", "loopBlock"]);

  /**
   * 各 type 的默认 JSON 形与必填槽位。
   * 与 compile 产物字段对齐，sceneNote 使用 AI 友好扁平字段。
   */
  const COMMAND_SPECS = {
    sceneNote: {
      defaults: { type: "sceneNote", scene: "", time: "", notes: [] },
      required: [],
    },
    say: {
      defaults: { type: "say", speaker: "", text: "", voice: null },
      required: ["speaker", "text"],
    },
    bg: {
      defaults: { type: "bg", desc: "" },
      required: ["desc"],
    },
    bgm: {
      defaults: { type: "bgm", desc: "" },
      required: ["desc"],
    },
    bgmStop: {
      defaults: { type: "bgmStop" },
      required: [],
    },
    wait: {
      defaults: { type: "wait", seconds: 1 },
      required: ["seconds"],
    },
    spriteShow: {
      defaults: { type: "spriteShow", char: "", slot: "主位", expr: "普通" },
      required: ["char", "expr"],
    },
    spriteChange: {
      defaults: { type: "spriteChange", char: "", expr: "普通" },
      required: ["char", "expr"],
    },
    spriteHide: {
      defaults: { type: "spriteHide", char: "" },
      required: ["char"],
    },
    se: {
      defaults: { type: "se", desc: "" },
      required: ["desc"],
    },
    varSet: {
      defaults: { type: "varSet", name: "", value: 0 },
      required: ["name"],
    },
    varAdd: {
      defaults: { type: "varAdd", name: "", delta: 1 },
      required: ["name", "delta"],
    },
  };

  function getCommandTemplate(type) {
    const spec = COMMAND_SPECS[type];
    if (!spec) return null;
    return { ...spec.defaults };
  }

  function getRequiredFields(type) {
    return COMMAND_SPECS[type]?.required || [];
  }

  function isPatchableType(type) {
    return PATCHABLE_TYPES.has(type);
  }

  function isFrozenBlockType(type) {
    return FROZEN_BLOCK_TYPES.has(type);
  }

  /**
   * 合并模板与 AI 传入槽位，校验必填字段。
   * @returns {{ ok: true, command: object } | { ok: false, error: string }}
   */
  function mergeCommandTemplate(type, fields = {}) {
    if (!isPatchableType(type)) {
      return { ok: false, error: `指令 type "${type}" 暂不支持 patch` };
    }
    const template = getCommandTemplate(type);
    if (!template) {
      return { ok: false, error: `未知指令 type: ${type}` };
    }

    const command = { ...template, ...fields, type };
    const missing = getRequiredFields(type).filter((key) => {
      const val = command[key];
      return val == null || (typeof val === "string" && !val.trim());
    });
    if (missing.length) {
      return { ok: false, error: `指令 ${type} 缺少必填字段: ${missing.join("、")}` };
    }

    if (type === "wait") {
      const sec = Number(command.seconds);
      if (!Number.isFinite(sec) || sec <= 0) {
        return { ok: false, error: "wait.seconds 须为正数" };
      }
      command.seconds = sec;
    }

    return { ok: true, command };
  }

  return {
    PATCHABLE_TYPES,
    FROZEN_BLOCK_TYPES,
    COMMAND_SPECS,
    getCommandTemplate,
    getRequiredFields,
    isPatchableType,
    isFrozenBlockType,
    mergeCommandTemplate,
  };
});
