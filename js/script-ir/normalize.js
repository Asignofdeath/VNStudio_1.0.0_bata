/**
 * 编译产物 ↔ AI 友好 IR 互转：压平 sceneNote、附 step/cmd 索引、标记 frozen step。
 */
(function (root, factory) {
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

  if (!Templates) {
    throw new Error("ScriptIrNormalize requires ScriptIrTemplates");
  }

  const api = factory(Templates);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.ScriptIrNormalize = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Templates) {
  "use strict";

  function normalizeSceneNote(cmd) {
    const result = { type: "sceneNote", scene: "", time: "", notes: [] };
    for (const item of cmd.items || []) {
      const key = String(item.key || "").trim();
      const value = String(item.value ?? "").trim();
      if (item.fieldId === "scene" || key === "场景") {
        result.scene = value;
      } else if (item.fieldId === "time" || key === "时间") {
        result.time = value;
      } else if (key) {
        result.notes.push({ key, value });
      }
    }
    return result;
  }

  function denormalizeSceneNote(cmd) {
    const items = [];
    if (cmd.scene) {
      items.push({ key: "场景", value: cmd.scene, fieldId: "scene" });
    }
    if (cmd.time) {
      items.push({ key: "时间", value: cmd.time, fieldId: "time" });
    }
    for (const note of cmd.notes || []) {
      if (note?.key) {
        items.push({ key: note.key, value: String(note.value ?? "") });
      }
    }
    return {
      type: "sceneNote",
      items,
      display: {
        action: "open",
        location: cmd.scene || "",
        time: cmd.time || "",
      },
    };
  }

  function normalizeCommand(cmd) {
    if (!cmd || !cmd.type) return cmd;
    if (cmd.type === "sceneNote") return normalizeSceneNote(cmd);

    const { line, ...rest } = cmd;
    const normalized = { ...rest };

    if (cmd.type === "choice") {
      normalized.options = (cmd.options || []).map((opt) => ({
        label: opt.label,
        steps: normalizeSteps(opt.steps || []),
      }));
    } else if (cmd.type === "ifBlock") {
      normalized.branches = (cmd.branches || []).map((branch) => ({
        kind: branch.kind,
        ...(branch.expr != null ? { expr: branch.expr } : {}),
        steps: normalizeSteps(branch.steps || []),
      }));
    } else if (cmd.type === "loopBlock") {
      normalized.steps = normalizeSteps(cmd.steps || []);
    }

    return normalized;
  }

  function denormalizeCommand(cmd) {
    if (!cmd || !cmd.type) return cmd;
    if (cmd.type === "sceneNote") return denormalizeSceneNote(cmd);

    const { index, ...rest } = cmd;
    const denormalized = { ...rest };

    if (cmd.type === "choice") {
      denormalized.options = (cmd.options || []).map((opt) => ({
        label: opt.label,
        steps: denormalizeSteps(opt.steps || []),
      }));
    } else if (cmd.type === "ifBlock") {
      denormalized.branches = (cmd.branches || []).map((branch) => ({
        kind: branch.kind,
        ...(branch.expr != null ? { expr: branch.expr } : {}),
        steps: denormalizeSteps(branch.steps || []),
      }));
    } else if (cmd.type === "loopBlock") {
      denormalized.steps = denormalizeSteps(cmd.steps || []);
    }

    return denormalized;
  }

  function stepHasFrozenBlock(step) {
    return (step.commands || []).some((cmd) => Templates.isFrozenBlockType(cmd.type));
  }

  function normalizeStep(step, stepIndex) {
    const commands = (step.commands || []).map((cmd, cmdIndex) => ({
      index: cmdIndex,
      ...normalizeCommand(cmd),
    }));
    return {
      index: stepIndex,
      frozen: stepHasFrozenBlock(step),
      commands,
    };
  }

  function denormalizeStep(step) {
    return {
      commands: (step.commands || []).map((cmd) => denormalizeCommand(cmd)),
    };
  }

  function normalizeSteps(steps) {
    return (steps || []).map((step, i) => normalizeStep(step, i));
  }

  function denormalizeSteps(steps) {
    return (steps || []).map((step) => denormalizeStep(step));
  }

  /**
   * 将 compile 产物转为 AI 可读 IR。
   * @param {{ id?: string, title?: string, steps?: object[] }} script
   */
  function normalizeScript(script) {
    const steps = normalizeSteps(script?.steps || []);
    return {
      id: script?.id || "",
      title: script?.title || script?.id || "",
      stepCount: steps.length,
      steps,
    };
  }

  /**
   * 将 IR 转回 compile 产物形（供 emit 使用）。
   */
  function denormalizeScript(ir) {
    return {
      id: ir?.id || "",
      title: ir?.title || ir?.id || "",
      steps: denormalizeSteps(ir?.steps || []),
    };
  }

  return {
    normalizeSceneNote,
    denormalizeSceneNote,
    normalizeCommand,
    denormalizeCommand,
    stepHasFrozenBlock,
    normalizeStep,
    denormalizeStep,
    normalizeSteps,
    denormalizeSteps,
    normalizeScript,
    denormalizeScript,
  };
});
