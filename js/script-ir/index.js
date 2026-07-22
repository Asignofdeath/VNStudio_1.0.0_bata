/**
 * 剧本 IR 管线入口：compile → normalize → patch → emit。
 * 供 AI tools 与测试共用。
 */
(function (root, factory) {
  const ScriptCommands = (function () {
    if (typeof module === "object" && module.exports && typeof require === "function") {
      try {
        return require("../script-commands.js");
      } catch {
        /* fall through */
      }
    }
    return typeof globalThis !== "undefined" ? globalThis.ScriptCommands : null;
  })();

  const ScriptCompiler = (function () {
    if (typeof module === "object" && module.exports && typeof require === "function") {
      try {
        return require("../compile-core.js");
      } catch {
        /* fall through */
      }
    }
    return typeof globalThis !== "undefined" ? globalThis.ScriptCompiler : null;
  })();

  const Templates = (function () {
    if (typeof module === "object" && module.exports && typeof require === "function") {
      try {
        return require("./templates.js");
      } catch {
        /* fall through */
      }
    }
    return typeof globalThis !== "undefined" ? globalThis.ScriptIrTemplates : null;
  })();

  const Normalize = (function () {
    if (typeof module === "object" && module.exports && typeof require === "function") {
      try {
        return require("./normalize.js");
      } catch {
        /* fall through */
      }
    }
    return typeof globalThis !== "undefined" ? globalThis.ScriptIrNormalize : null;
  })();

  const Emit = (function () {
    if (typeof module === "object" && module.exports && typeof require === "function") {
      try {
        return require("./emit.js");
      } catch {
        /* fall through */
      }
    }
    return typeof globalThis !== "undefined" ? globalThis.ScriptIrEmit : null;
  })();

  const Patch = (function () {
    if (typeof module === "object" && module.exports && typeof require === "function") {
      try {
        return require("./patch.js");
      } catch {
        /* fall through */
      }
    }
    return typeof globalThis !== "undefined" ? globalThis.ScriptIrPatch : null;
  })();

  if (!ScriptCommands || !ScriptCompiler || !Templates || !Normalize || !Emit || !Patch) {
    throw new Error("ScriptIr requires ScriptCommands, ScriptCompiler, and script-ir submodules");
  }

  const api = factory({
    ScriptCommands,
    ScriptCompiler,
    Templates,
    Normalize,
    Emit,
    Patch,
  });

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.ScriptIr = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (deps) {
  "use strict";

  const { ScriptCommands, ScriptCompiler, Templates, Normalize, Emit, Patch } = deps;

  /**
   * 编译剧本文本并得到 AI 友好 IR。
   * @returns {{ ok: true, ir: object } | { ok: false, error: string, line?: number }}
   */
  function compileToIr(text, meta, locale) {
    const prevLocale = ScriptCommands.getActiveLocale?.();
    if (locale) ScriptCommands.setActiveLocale(locale);

    try {
      const result = ScriptCompiler.compileSafe(text, meta);
      if (!result.ok) {
        return { ok: false, error: result.error, line: result.line ?? null };
      }
      const ir = Normalize.normalizeScript(result.script);
      return { ok: true, ir, script: result.script };
    } finally {
      if (locale && prevLocale != null) ScriptCommands.setActiveLocale(prevLocale);
    }
  }

  /** IR → 剧本文本（自动去除 index/frozen 等 AI 视图字段） */
  function irToText(ir, locale) {
    const script = Normalize.denormalizeScript(ir);
    return Emit.emitScriptText(script, locale || ScriptCommands.DEFAULT_LOCALE);
  }

  /** 对 IR 应用 patch */
  function patchIr(ir, ops) {
    return Patch.applyPatch(ir, ops);
  }

  /**
   * 完整管线：文本 + patch → 新文本。
   */
  function patchScriptText(text, meta, ops, locale) {
    const compiled = compileToIr(text, meta, locale);
    if (!compiled.ok) return compiled;

    const patched = patchIr(compiled.ir, ops);
    if (!patched.ok) return patched;

    const newText = irToText(patched.ir, locale);
    return { ok: true, text: newText, ir: patched.ir };
  }

  /**
   * 提取 IR 用于语义比对（忽略 line、index、frozen）。
   */
  function semanticFingerprint(ir) {
    const steps = (ir?.steps || []).map((step) =>
      (step.commands || []).map((cmd) => {
        const { index, line, frozen, ...rest } = cmd;
        return JSON.stringify(rest);
      }),
    );
    return JSON.stringify(steps);
  }

  return {
    Templates,
    Normalize,
    Emit,
    Patch,
    compileToIr,
    irToText,
    patchIr,
    patchScriptText,
    semanticFingerprint,
  };
});
