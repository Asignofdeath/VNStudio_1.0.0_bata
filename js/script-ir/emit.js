/**
 * 编译 IR → 剧本文本（.script.txt）确定性发射器。
 * 标签与格式以 commands.zh.json（locale pack）为准。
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

  if (!ScriptCommands) {
    throw new Error("ScriptIrEmit requires ScriptCommands");
  }

  const api = factory(ScriptCommands);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.ScriptIrEmit = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (ScriptCommands) {
  "use strict";

  const EM_DASH = "—";
  const COLON = "：";

  function getPack(locale) {
    return ScriptCommands.getLocalePack(locale || ScriptCommands.DEFAULT_LOCALE || "zh");
  }

  function findBracketCommand(pack, compileType) {
    return (pack.commands || []).find((c) => c.compileType === compileType);
  }

  function primaryTag(cmdDef) {
    return cmdDef?.tags?.[0] || cmdDef?.openTag || "";
  }

  function formatSeconds(seconds) {
    const n = Number(seconds);
    if (!Number.isFinite(n)) return "1";
    if (Number.isInteger(n)) return String(n);
    return String(n);
  }

  function emitSay(cmd, pack) {
    const dlg = pack.dialogue || {};
    const open = dlg.quoteOpen || "「";
    const close = dlg.quoteClose || "」";
    let line = `${cmd.speaker}${COLON}${open}${cmd.text}${close}`;
    if (cmd.voice) {
      const voiceTag = pack.sublabels?.voice?.tags?.[0] || "语音";
      line += ` ${EM_DASH} ${voiceTag}${COLON}${cmd.voice}`;
    }
    return line;
  }

  function emitBracketArg(tag, arg) {
    return `[${tag}${COLON}${arg}]`;
  }

  function emitBracketNoArg(tag) {
    return `[${tag}]`;
  }

  function emitSceneNote(cmd, pack) {
    const scene = pack.scene || {};
    const border = scene.border || { char: "═", length: 39 };
    const line = String(border.char || "═").repeat(border.length || 39);
    const rows = [];

    if (cmd.items?.length) {
      for (const item of cmd.items) {
        rows.push(`${item.key}${COLON}${item.value}`);
      }
    } else {
      const sceneTag = scene.fields?.scene?.tags?.[0] || "场景";
      const timeTag = scene.fields?.time?.tags?.[0] || "时间";
      if (cmd.scene != null || cmd.time != null) {
        if (cmd.scene) rows.push(`${sceneTag}${COLON}${cmd.scene}`);
        if (cmd.time) rows.push(`${timeTag}${COLON}${cmd.time}`);
      }
      for (const note of cmd.notes || []) {
        if (note?.key) rows.push(`${note.key}${COLON}${note.value ?? ""}`);
      }
    }

    return [line, ...rows, line].join("\n");
  }

  function emitWait(cmd, pack) {
    const def = findBracketCommand(pack, "wait");
    const tag = primaryTag(def) || "停顿";
    return `[${tag}${formatSeconds(cmd.seconds)}s]`;
  }

  function emitSpriteShow(cmd, pack) {
    const def = findBracketCommand(pack, "spriteShow");
    const tag = primaryTag(def) || "立绘出现";
    const slot = cmd.slot || "主位";
    let arg = `${cmd.char} @${slot} ${EM_DASH} ${cmd.expr}`;
    if (cmd.uiAnimName) arg += ` ${cmd.uiAnimName}`;
    return `[${tag}${COLON}${arg}]`;
  }

  function emitSpriteChange(cmd, pack) {
    const def = findBracketCommand(pack, "spriteChange");
    const tag = primaryTag(def) || "立绘切换";
    let arg = `${cmd.char} ${EM_DASH} ${cmd.expr}`;
    if (cmd.uiAnimName) arg += ` ${cmd.uiAnimName}`;
    return `[${tag}${COLON}${arg}]`;
  }

  function emitVarSet(cmd, pack) {
    const tag = primaryTag(findBracketCommand(pack, "varSet")) || "变量赋值";
    return emitBracketArg(tag, `${cmd.name} = ${cmd.value}`);
  }

  function emitVarAdd(cmd, pack) {
    const tag = primaryTag(findBracketCommand(pack, "varAdd")) || "变量增加";
    return emitBracketArg(tag, `${cmd.name} ${cmd.delta}`);
  }

  function emitChoice(cmd, pack, emitStepsFn) {
    const choice = pack.choice || {};
    const openTag = choice.openTag || "选择项";
    const prefix = choice.optionPrefix || "-";
    const close = choice.closeLine || "]";
    const lines = [`[${openTag}${COLON}${cmd.prompt}`];

    for (const opt of cmd.options || []) {
      lines.push(`${prefix} ${opt.label}`);
      const body = emitStepsFn(opt.steps || [], { inline: true });
      if (body) lines.push(body);
    }
    lines.push(close);
    return lines.join("\n");
  }

  function emitIfBlock(cmd, pack, emitStepsFn) {
    const block = pack.ifBlock || {};
    const openTag = block.openTag || "判断";
    const prefix = block.branchPrefix || "-";
    const elifTag = block.elifTag || "否则判断";
    const elseTag = block.elseTag || "否则";
    const close = block.closeLine || "]";
    const lines = [];

    const branches = cmd.branches || [];
    if (!branches.length) {
      lines.push(`[${openTag}${COLON}]`);
      lines.push(close);
      return lines.join("\n");
    }

    const first = branches[0];
    lines.push(`[${openTag}${COLON}${first.expr || ""}`);
    const firstBody = emitStepsFn(first.steps || [], { inline: true });
    if (firstBody) lines.push(firstBody);

    for (let i = 1; i < branches.length; i++) {
      const branch = branches[i];
      if (branch.kind === "else") {
        lines.push(`${prefix} ${elseTag}`);
      } else {
        lines.push(`${prefix} ${elifTag}${COLON}${branch.expr || ""}`);
      }
      const body = emitStepsFn(branch.steps || [], { inline: true });
      if (body) lines.push(body);
    }

    lines.push(close);
    return lines.join("\n");
  }

  function emitLoopBlock(cmd, pack, emitStepsFn) {
    const block = pack.loopBlock || {};
    const openTag = block.openTag || "循环";
    const close = block.closeLine || "]";
    const suffix = block.countSuffix || "次";
    let condition = "";
    if (cmd.mode === "count" || cmd.count != null) {
      condition = `${cmd.count} ${suffix}`.trim();
    } else if (cmd.expr) {
      condition = cmd.expr;
    }

    const lines = [`[${openTag}${COLON}${condition}`];
    const body = emitStepsFn(cmd.steps || [], { inline: true });
    if (body) lines.push(body);
    lines.push(close);
    return lines.join("\n");
  }

  function emitCommand(cmd, locale) {
    const pack = getPack(locale);
    const type = cmd.type;

    if (type === "sceneNote") return emitSceneNote(cmd, pack);
    if (type === "say") return emitSay(cmd, pack);
    if (type === "wait") return emitWait(cmd, pack);
    if (type === "spriteShow") return emitSpriteShow(cmd, pack);
    if (type === "spriteChange") return emitSpriteChange(cmd, pack);
    if (type === "varSet") return emitVarSet(cmd, pack);
    if (type === "varAdd") return emitVarAdd(cmd, pack);
    if (type === "bgmStop") {
      return emitBracketNoArg(primaryTag(findBracketCommand(pack, "bgmStop")) || "BGM关闭");
    }
    if (type === "loopBreak") {
      return emitBracketNoArg(primaryTag(findBracketCommand(pack, "loopBreak")) || "跳出循环");
    }

    const simpleArgTypes = {
      bg: "desc",
      bgm: "desc",
      se: "desc",
      seStop: "target",
      imageShow: "desc",
      imageHide: "desc",
      spriteHide: "char",
      jumpChapter: "chapter",
      keySet: "name",
      keyRemove: "name",
      layerShow: "layerId",
      layerHide: "layerId",
      effect: "name",
    };

    if (simpleArgTypes[type]) {
      const field = simpleArgTypes[type];
      const tag = primaryTag(findBracketCommand(pack, type));
      const val = cmd[field] ?? cmd.desc ?? cmd.name ?? cmd.chapter ?? cmd.layerId ?? "";
      if (!tag) throw new Error(`emit: 未找到指令标签 type=${type}`);
      return emitBracketArg(tag, val);
    }

    if (type === "choice") {
      return emitChoice(cmd, pack, (steps, opts) => emitSteps(steps, locale, opts));
    }
    if (type === "ifBlock") {
      return emitIfBlock(cmd, pack, (steps, opts) => emitSteps(steps, locale, opts));
    }
    if (type === "loopBlock") {
      return emitLoopBlock(cmd, pack, (steps, opts) => emitSteps(steps, locale, opts));
    }

    throw new Error(`emit: 暂不支持的指令 type=${type}`);
  }

  /**
   * 发射步骤序列。
   * @param {object[]} steps
   * @param {string} [locale]
   * @param {{ inline?: boolean }} [opts] inline=true 时不加步骤间空行（用于块内嵌套）
   */
  function emitSteps(steps, locale, opts = {}) {
    const parts = [];
    for (const step of steps || []) {
      const lines = [];
      for (const cmd of step.commands || []) {
        lines.push(emitCommand(cmd, locale));
      }
      if (lines.length) parts.push(lines.join("\n"));
    }
    const sep = opts.inline ? "\n" : "\n\n";
    return parts.join(sep);
  }

  /**
   * 将 compile 产物发射为剧本文本。
   * @param {{ id?: string, title?: string, steps?: object[] }} script
   * @param {string} [locale]
   */
  function emitScriptText(script, locale) {
    const body = emitSteps(script?.steps || [], locale);
    return body ? `${body}\n` : "";
  }

  return {
    emitCommand,
    emitSteps,
    emitScriptText,
  };
});
