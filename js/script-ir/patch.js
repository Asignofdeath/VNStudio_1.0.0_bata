/**
 * 对剧本 IR 应用增删改操作（patch）。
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

  if (!Templates || !Normalize) {
    throw new Error("ScriptIrPatch requires ScriptIrTemplates and ScriptIrNormalize");
  }

  const api = factory(Templates, Normalize);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.ScriptIrPatch = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Templates, Normalize) {
  "use strict";

  function reindexSteps(steps) {
    return steps.map((step, stepIndex) => ({
      ...step,
      index: stepIndex,
      commands: (step.commands || []).map((cmd, cmdIndex) => ({
        ...cmd,
        index: cmdIndex,
      })),
    }));
  }

  function assertStepIndex(steps, stepIndex, opName) {
    if (!Number.isInteger(stepIndex) || stepIndex < 0 || stepIndex >= steps.length) {
      return { ok: false, error: `${opName}: step 索引 ${stepIndex} 越界（共 ${steps.length} 步）` };
    }
    return { ok: true };
  }

  function assertNotFrozen(step, opName) {
    if (step.frozen) {
      return {
        ok: false,
        error: `${opName}: step ${step.index} 含选择/判断/循环块，暂不支持修改其内部指令`,
      };
    }
    return { ok: true };
  }

  function applyUpdate(steps, op) {
    const stepIndex = op.step;
    const cmdIndex = op.cmd;
    const checkStep = assertStepIndex(steps, stepIndex, "update");
    if (!checkStep.ok) return checkStep;

    const step = steps[stepIndex];
    const frozenCheck = assertNotFrozen(step, "update");
    if (!frozenCheck.ok) return frozenCheck;

    if (!Number.isInteger(cmdIndex) || cmdIndex < 0 || cmdIndex >= step.commands.length) {
      return {
        ok: false,
        error: `update: cmd 索引 ${cmdIndex} 越界（step ${stepIndex} 共 ${step.commands.length} 条指令）`,
      };
    }

    const existing = step.commands[cmdIndex];
    if (!Templates.isPatchableType(existing.type)) {
      return { ok: false, error: `update: 指令 type=${existing.type} 不可 patch` };
    }

    const merged = Templates.mergeCommandTemplate(existing.type, {
      ...existing,
      ...op.fields,
      type: existing.type,
    });
    if (!merged.ok) return merged;

    step.commands[cmdIndex] = { index: cmdIndex, ...merged.command };
    return { ok: true };
  }

  function applyDelete(steps, op) {
    const stepIndex = op.step;
    const cmdIndex = op.cmd;
    const checkStep = assertStepIndex(steps, stepIndex, "delete");
    if (!checkStep.ok) return checkStep;

    const step = steps[stepIndex];
    const frozenCheck = assertNotFrozen(step, "delete");
    if (!frozenCheck.ok) return frozenCheck;

    if (!Number.isInteger(cmdIndex) || cmdIndex < 0 || cmdIndex >= step.commands.length) {
      return {
        ok: false,
        error: `delete: cmd 索引 ${cmdIndex} 越界（step ${stepIndex} 共 ${step.commands.length} 条指令）`,
      };
    }

    const existing = step.commands[cmdIndex];
    if (!Templates.isPatchableType(existing.type)) {
      return { ok: false, error: `delete: 指令 type=${existing.type} 不可 patch` };
    }

    step.commands.splice(cmdIndex, 1);
    if (!step.commands.length) {
      steps.splice(stepIndex, 1);
    }
    return { ok: true };
  }

  function applyInsert(steps, op) {
    const stepIndex = op.step;
    const checkStep = assertStepIndex(steps, stepIndex, "insert");
    if (!checkStep.ok) return checkStep;

    const step = steps[stepIndex];
    const frozenCheck = assertNotFrozen(step, "insert");
    if (!frozenCheck.ok) return frozenCheck;

    const type = op.command?.type || op.type;
    const fields = op.command || op.fields || {};
    const merged = Templates.mergeCommandTemplate(type, fields);
    if (!merged.ok) return merged;

    let cmdIndex = op.cmd;
    if (cmdIndex == null) cmdIndex = step.commands.length;
    if (!Number.isInteger(cmdIndex) || cmdIndex < 0 || cmdIndex > step.commands.length) {
      return { ok: false, error: `insert: cmd 索引 ${cmdIndex} 越界` };
    }

    step.commands.splice(cmdIndex, 0, { index: cmdIndex, ...merged.command });
    return { ok: true };
  }

  function applyInsertStep(steps, op) {
    const commands = [];
    for (const raw of op.commands || []) {
      const merged = Templates.mergeCommandTemplate(raw.type, raw);
      if (!merged.ok) return merged;
      commands.push({ ...merged.command });
    }
    if (!commands.length) {
      return { ok: false, error: "insert_step: commands 不能为空" };
    }

    const newStep = {
      frozen: false,
      commands: commands.map((cmd, i) => ({ index: i, ...cmd })),
    };

    let insertAt;
    if (op.after != null) {
      if (!Number.isInteger(op.after) || op.after < -1 || op.after >= steps.length) {
        return { ok: false, error: `insert_step: after 索引 ${op.after} 越界` };
      }
      insertAt = op.after + 1;
    } else if (op.before != null) {
      if (!Number.isInteger(op.before) || op.before < 0 || op.before > steps.length) {
        return { ok: false, error: `insert_step: before 索引 ${op.before} 越界` };
      }
      insertAt = op.before;
    } else {
      insertAt = steps.length;
    }

    steps.splice(insertAt, 0, newStep);
    return { ok: true };
  }

  /**
   * 对 normalize 后的 IR 应用 patch 操作列表。
   * @param {object} ir
   * @param {object[]} ops
   * @returns {{ ok: true, ir: object } | { ok: false, error: string, opIndex?: number }}
   */
  function applyPatch(ir, ops) {
    if (!ir || !Array.isArray(ir.steps)) {
      return { ok: false, error: "无效的 IR：缺少 steps" };
    }
    if (!Array.isArray(ops) || !ops.length) {
      return { ok: false, error: "ops 不能为空" };
    }

    const steps = ir.steps.map((step) => ({
      ...step,
      commands: (step.commands || []).map((cmd) => ({ ...cmd })),
    }));

    for (let i = 0; i < ops.length; i++) {
      const op = ops[i];
      const name = op?.op;
      let result;

      switch (name) {
        case "update":
          result = applyUpdate(steps, op);
          break;
        case "delete":
          result = applyDelete(steps, op);
          break;
        case "insert":
          result = applyInsert(steps, op);
          break;
        case "insert_step":
          result = applyInsertStep(steps, op);
          break;
        default:
          result = { ok: false, error: `未知 op: ${name}` };
      }

      if (!result.ok) {
        return { ok: false, error: result.error, opIndex: i };
      }
    }

    const nextIr = {
      ...ir,
      steps: reindexSteps(steps),
      stepCount: steps.length,
    };

    for (const step of nextIr.steps) {
      step.frozen = Normalize.stepHasFrozenBlock({ commands: step.commands });
    }

    return { ok: true, ir: nextIr };
  }

  return {
    applyPatch,
  };
});
