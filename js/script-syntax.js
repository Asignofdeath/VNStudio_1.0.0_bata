/**
 * 剧本语法分析与补全（与 compile-core / script-commands 规则对齐）
 */
(function (root, factory) {
  root.ScriptSyntax = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const ScriptCommands = (function () {
    if (typeof module === "object" && module.exports && typeof require === "function") {
      try {
        return require("./script-commands.js");
      } catch {
        /* fall through */
      }
    }
    return typeof globalThis !== "undefined" ? globalThis.ScriptCommands : null;
  })();

  if (!ScriptCommands) {
    throw new Error("ScriptSyntax requires ScriptCommands");
  }

  function refreshCommandTables() {
    const locale = ScriptCommands.getActiveLocale();
    return {
      BRACKET_COMMANDS: ScriptCommands.getBracketCommands(locale),
      SCENE_FIELDS: ScriptCommands.getSceneFields(locale),
    };
  }

  let tables = refreshCommandTables();
  const SCENE_BORDER = ScriptCommands.getSceneBorder();

  function hint(key, vars) {
    return ScriptCommands.getEditorHint(key, vars);
  }

  function getLineAtCursor(text, cursor) {
    const safe = Math.max(0, Math.min(cursor, text.length));
    const before = text.slice(0, safe);
    const lineStart = before.lastIndexOf("\n") + 1;
    const nextNl = text.indexOf("\n", safe);
    const lineEnd = nextNl === -1 ? text.length : nextNl;
    const line = text.slice(lineStart, lineEnd);
    return {
      line,
      lineStart,
      lineEnd,
      col: safe - lineStart,
      lineIndex: before.split("\n").length - 1,
    };
  }

  function isInSceneBlock(text, lineIndex) {
    const lines = text.split("\n");
    let inBlock = false;
    for (let i = 0; i <= lineIndex && i < lines.length; i++) {
      if (/^═+$/.test(lines[i].trim())) inBlock = !inBlock;
    }
    return inBlock;
  }

  function findIfBlockAt(text, lineIndex) {
    const lines = text.split("\n");
    let start = -1;
    for (let i = lineIndex; i >= 0; i--) {
      const t = lines[i].trim();
      if (ScriptCommands.isIfBlockStartLine(t)) {
        start = i;
        break;
      }
      if (t === ScriptCommands.getIfBlockCloseLine() && i < lineIndex) return null;
    }
    if (start === -1) return null;

    for (let i = start + 1; i < lines.length; i++) {
      if (lines[i].trim() === ScriptCommands.getIfBlockCloseLine()) {
        return lineIndex <= i ? { start, end: i } : null;
      }
    }
    return lineIndex > start ? { start, end: -1 } : null;
  }

  function findLoopBlockAt(text, lineIndex) {
    const lines = text.split("\n");
    let start = -1;
    for (let i = lineIndex; i >= 0; i--) {
      const t = lines[i].trim();
      if (ScriptCommands.isLoopBlockStartLine(t)) {
        start = i;
        break;
      }
      if (t === ScriptCommands.getLoopBlockCloseLine() && i < lineIndex) return null;
    }
    if (start === -1) return null;

    for (let i = start + 1; i < lines.length; i++) {
      if (lines[i].trim() === ScriptCommands.getLoopBlockCloseLine()) {
        return lineIndex <= i ? { start, end: i } : null;
      }
    }
    return lineIndex > start ? { start, end: -1 } : null;
  }

  function findChoiceBlockAt(text, lineIndex) {
    const lines = text.split("\n");
    let start = -1;
    for (let i = lineIndex; i >= 0; i--) {
      const t = lines[i].trim();
      if (ScriptCommands.isChoiceStartLine(t)) {
        start = i;
        break;
      }
      if (t === ScriptCommands.getChoiceCloseLine() && i < lineIndex) return null;
    }
    if (start === -1) return null;

    for (let i = start + 1; i < lines.length; i++) {
      if (lines[i].trim() === ScriptCommands.getChoiceCloseLine()) {
        return lineIndex <= i ? { start, end: i } : null;
      }
    }
    return lineIndex > start ? { start, end: -1 } : null;
  }

  function lineLooksComplete(line) {
    const t = line.trim();
    if (!t) return true;
    if (/^═+$/.test(t)) return true;

    const scenePrefix = ScriptCommands.sceneFieldPrefixPattern();
    if (scenePrefix && new RegExp(`^(${scenePrefix})[：:]`).test(t)) return true;

    const waitTags = ScriptCommands.collectCommandTags("wait");
    for (const tag of waitTags) {
      if (new RegExp(`^\\[${tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\d+s\\]$`).test(t)) {
        return true;
      }
    }

    const keyTags = [
      ...ScriptCommands.collectCommandTags("keySet"),
      ...ScriptCommands.collectCommandTags("keyRemove"),
    ];
    for (const tag of keyTags) {
      const esc = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`^\\[${esc}[：:].+\\]$`).test(t)) return true;
    }

    const jumpTags = ScriptCommands.collectCommandTags("jumpChapter");
    for (const tag of jumpTags) {
      const esc = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`^\\[${esc}[：:].+\\]$`).test(t)) return true;
    }

    if (t === ScriptCommands.getChoiceCloseLine()) return true;
    if (ScriptCommands.matchIfBranchLine(t)) return true;
    const optPrefix = ScriptCommands.getChoiceOptionPrefix();
    if (new RegExp(`^${optPrefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*.+`).test(t)) {
      return true;
    }
    if (ScriptCommands.isChoiceStartLine(t)) return false;
    if (ScriptCommands.isIfBlockStartLine(t)) return false;
    if (ScriptCommands.isLoopBlockStartLine(t)) return false;
    if (/^[：:]/.test(t)) return false;

    try {
      if (typeof ScriptCompiler !== "undefined") {
        ScriptCompiler.compile("\n" + t + "\n", { id: "x", title: "x" });
        return true;
      }
    } catch {
      /* fall through */
    }
    return false;
  }

  function analyzeBracketLine(line) {
    return ScriptCommands.analyzeBracketLine(line, ScriptCommands.getActiveLocale());
  }

  function analyzeDialogue(line) {
    return ScriptCommands.analyzeDialogueLine(line, ScriptCommands.getActiveLocale());
  }

  function analyzeContext(text, cursor) {
    const { line, lineIndex } = getLineAtCursor(text, cursor);
    const trimmed = line.trim();
    const locale = ScriptCommands.getActiveLocale();
    const pack = ScriptCommands.getLocalePack(locale);

    if (!trimmed) {
      return {
        kind: "empty",
        label: pack.editor?.toolbar?.step || "",
        hint: hint("emptyHint"),
        template: null,
        example: null,
        status: "info",
      };
    }

    if (/^═+$/.test(trimmed)) {
      const borderLen = ScriptCommands.getSceneBorderLength();
      const ok = trimmed === SCENE_BORDER;
      return {
        kind: "scene-border",
        label: hint("sceneBorderLabel"),
        hint: ok
          ? hint("sceneBorderHintOk")
          : hint("sceneBorderHintWrongLength", { length: borderLen }),
        template: SCENE_BORDER,
        example: SCENE_BORDER,
        status: ok ? "info" : "error",
      };
    }

    if (isInSceneBlock(text, lineIndex)) {
      const parsed = ScriptCommands.parseSceneNoteLine(trimmed);
      if (parsed) {
        const meta = ScriptCommands.findSceneFieldMeta(parsed.key);
        return {
          kind: meta?.id || "scene-note-item",
          label: meta?.label || hint("sceneNoteItemLabel"),
          hint: meta?.hint || hint("sceneNoteItemHint"),
          template: `${parsed.key}：`,
          example: meta?.example || hint("sceneNoteItemExample"),
          status: "ok",
        };
      }
      return {
        kind: "scene-invalid",
        label: hint("sceneInvalidLabel"),
        hint: hint("sceneInvalidHint"),
        template: "项目：",
        example: hint("sceneNoteItemExample"),
        status: "error",
      };
    }

    const ifBlock = findIfBlockAt(text, lineIndex);
    if (ifBlock) {
      if (ifBlock.start === lineIndex) {
        const bracket = analyzeBracketLine(line);
        if (bracket) return bracket;
      }
      if (trimmed === ScriptCommands.getIfBlockCloseLine()) {
        return {
          kind: "ifBlock-close",
          label: ScriptCommands.getCompilerSyntax("ifBlockCloseLabel"),
          hint: ScriptCommands.getCompilerSyntax("ifBlockCloseHint"),
          template: ScriptCommands.getIfBlockCloseLine(),
          example: ScriptCommands.getIfBlockCloseLine(),
          status: "ok",
        };
      }
      const branchMatch = ScriptCommands.matchIfBranchLine(trimmed);
      if (branchMatch?.kind === "elif") {
        const ok = Boolean(branchMatch.expr);
        return {
          kind: "ifBlock-elif",
          label: hint("ifBlockElifLabel"),
          hint: ok ? hint("ifBlockElifHintOk") : hint("ifBlockElifHintEmpty"),
          template: ScriptCommands.ifBlockHints().elifPrefix,
          example: hint("ifBlockElifExample"),
          status: ok ? "ok" : "warn",
        };
      }
      if (branchMatch?.kind === "else") {
        return {
          kind: "ifBlock-else",
          label: hint("ifBlockElseLabel"),
          hint: hint("ifBlockElseHint"),
          template: ScriptCommands.ifBlockHints().elsePrefix,
          example: hint("ifBlockElseExample"),
          status: branchMatch.invalidElseExpr ? "error" : "ok",
        };
      }
    }

    const loopBlock = findLoopBlockAt(text, lineIndex);
    if (loopBlock) {
      if (loopBlock.start === lineIndex) {
        const bracket = analyzeBracketLine(line);
        if (bracket) return bracket;
      }
      if (trimmed === ScriptCommands.getLoopBlockCloseLine()) {
        return {
          kind: "loopBlock-close",
          label: ScriptCommands.getCompilerSyntax("loopBlockCloseLabel"),
          hint: ScriptCommands.getCompilerSyntax("loopBlockCloseHint"),
          template: ScriptCommands.getLoopBlockCloseLine(),
          example: ScriptCommands.getLoopBlockCloseLine(),
          status: "ok",
        };
      }
    }

    const choiceBlock = findChoiceBlockAt(text, lineIndex);
    if (choiceBlock) {
      if (choiceBlock.start === lineIndex) {
        const bracket = analyzeBracketLine(line);
        if (bracket) return bracket;
      }
      if (trimmed === ScriptCommands.getChoiceCloseLine()) {
        return {
          kind: "choice-close",
          label: ScriptCommands.getCompilerSyntax("choiceCloseLabel"),
          hint: ScriptCommands.getCompilerSyntax("choiceCloseHint"),
          template: ScriptCommands.getChoiceCloseLine(),
          example: ScriptCommands.getChoiceCloseLine(),
          status: "ok",
        };
      }
      const optPrefix = ScriptCommands.getChoiceOptionPrefix();
      if (new RegExp(`^${optPrefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*`).test(trimmed)) {
        const ok = new RegExp(`^${optPrefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*.+`).test(trimmed);
        return {
          kind: "choice-option",
          label: hint("choiceOptionLabel"),
          hint: ok ? hint("choiceOptionHintOk") : hint("choiceOptionHintEmpty"),
          template: `${optPrefix} `,
          example: hint("choiceOptionExample"),
          status: ok ? "ok" : "warn",
        };
      }
    }

    if (/^\s+\S/.test(line)) {
      return {
        kind: "continuation",
        label: hint("continuationLabel"),
        hint: hint("continuationHint"),
        template: null,
        example: hint("continuationExample"),
        status: "info",
      };
    }

    const bracket = analyzeBracketLine(line);
    if (bracket) return bracket;

    if (/[：:]/.test(trimmed) || /"/.test(trimmed)) {
      return analyzeDialogue(line);
    }

    if (trimmed.startsWith("[")) {
      return analyzeBracketLine(line);
    }

    const dlg = pack.dialogue || {};
    return {
      kind: "unknown",
      label: hint("unknownLabel"),
      hint: hint("unknownHint"),
      template: dlg.insertTemplate || null,
      example: dlg.example || dlg.template || "",
      status: "error",
    };
  }

  function matchPartial(partial, target) {
    return target.toLowerCase().startsWith(partial.toLowerCase());
  }

  function buildCompletionItem(label, insert, hint, replaceStart, replaceEnd, detail) {
    return { label, insert, hint, replaceStart, replaceEnd, detail: detail || insert };
  }

  function getCompletions(text, cursor, options = {}) {
    tables = refreshCommandTables();
    const { BRACKET_COMMANDS, SCENE_FIELDS } = tables;

    const chars = options.chars ?? [];
    const exprs = options.exprs ?? [];
    const scripts = options.scripts ?? [];
    const layers = options.layers ?? [];
    const uiAnimations = options.uiAnimations ?? [];
    const sceneCameraAnimations = options.sceneCameraAnimations ?? [];
    const screenEffects = options.screenEffects ?? [];
    const { line, lineStart, col } = getLineAtCursor(text, cursor);
    const before = line.slice(0, col);
    const items = [];
    const locale = ScriptCommands.getActiveLocale();
    const pack = ScriptCommands.getLocalePack(locale);
    const exprLabel = pack.sublabels?.expression?.tags?.[0] || "表情";
    const colon = locale === "en" ? ":" : "：";

    const bracketMatch = before.match(/\[([^\]]*)$/);
    if (bracketMatch) {
      const partial = bracketMatch[1];
      const replaceStart = lineStart + before.lastIndexOf("[");
      for (const cmd of BRACKET_COMMANDS) {
        if (!partial || matchPartial(partial, cmd.match)) {
          items.push(
            buildCompletionItem(cmd.label, cmd.template, cmd.hint, replaceStart, cursor, cmd.example),
          );
        }
      }
      return items;
    }

    if (isInSceneBlock(text, getLineAtCursor(text, cursor).lineIndex)) {
      const wordMatch = before.match(/(?:^|\s)(\S*)$/);
      if (wordMatch) {
        const partial = wordMatch[1];
        const replaceStart = lineStart + before.length - partial.length;
        for (const field of SCENE_FIELDS) {
          if (!partial || matchPartial(partial, field.match)) {
            items.push(
              buildCompletionItem(field.label, field.template, field.hint, replaceStart, cursor, field.example),
            );
          }
        }
      }
      return items;
    }

    const spriteShowPat = ScriptCommands.getSpriteShowOpenPattern();
    const spriteChangePat = ScriptCommands.getSpriteChangeOpenPattern();
    const spriteLine = line.match(new RegExp(`^\\[(?:${spriteShowPat}|${spriteChangePat})[：:](.*?)$`));
    const colonIdx = Math.max(line.indexOf("："), line.indexOf(":"));
    if (spriteLine && colonIdx >= 0 && col > colonIdx + 1) {
      const inner = spriteLine[1];
      const head = line.match(new RegExp(`^\\[(?:${spriteShowPat}|${spriteChangePat})[：:]`));
      const headLen = head ? head[0].length : 0;
      const isShow = new RegExp(`^\\[(?:${spriteShowPat})[：:]`).test(line);

      // — 前：补全角色名
      if (!inner.includes("—")) {
        const partial = inner.trim();
        const replaceStart = lineStart + headLen;
        for (const ch of chars) {
          if (!partial || ch.includes(partial) || matchPartial(partial, ch)) {
            const defaultExpr = exprs[0] || "";
            const defaultSlot = pack.commands?.find((c) => c.id === "spriteShow")?.fields?.slot?.default || "主位";
            const insert = isShow
              ? `${ch} @${defaultSlot} — ${defaultExpr}]`
              : `${ch} — ${defaultExpr}]`;
            items.push(buildCompletionItem(ch, insert, hint("completionCharacterName"), replaceStart, cursor, insert));
          }
        }
        return items;
      }

      // — 后位置参数：第 1 词=表情，第 2 词=UI 动画（可用 -）
      const dashInLine = line.indexOf("—");
      const beforeCursorInAfter = before.slice(dashInLine + 1);
      const tokensBeforeCursor = beforeCursorInAfter.trim().split(/\s+/).filter(Boolean);
      const endsWithSpace = /\s$/.test(beforeCursorInAfter);
      const tokenIndex = endsWithSpace ? tokensBeforeCursor.length : Math.max(0, tokensBeforeCursor.length - 1);
      const partialToken = endsWithSpace ? "" : tokensBeforeCursor[tokensBeforeCursor.length - 1] || "";

      if (tokenIndex === 0) {
        // 正在写表情名
        const replaceStart = endsWithSpace
          ? lineStart + before.length
          : lineStart + dashInLine + 1 + beforeCursorInAfter.lastIndexOf(partialToken);
        for (const ex of exprs) {
          if (!partialToken || matchPartial(partialToken, ex) || ex.includes(partialToken)) {
            items.push(buildCompletionItem(ex, `${ex}]`, exprLabel, replaceStart, cursor, ex));
          }
        }
        return items;
      }

      if (tokenIndex === 1) {
        // 正在写 UI 动画名
        const replaceStart = endsWithSpace
          ? lineStart + before.length
          : lineStart + before.length - partialToken.length;
        const spriteAnims = uiAnimations.filter((a) => String(a.targetLayerId || "").startsWith("sprite-layer:"));
        const animList = spriteAnims.length ? spriteAnims : uiAnimations;
        if (!partialToken || partialToken === "-" || "-".startsWith(partialToken)) {
          items.push(buildCompletionItem("-", "- ", hint("completionUiAnimationName"), replaceStart, cursor, "-"));
        }
        for (const anim of animList) {
          if (!partialToken || anim.name.includes(partialToken) || matchPartial(partialToken, anim.name)) {
            items.push(
              buildCompletionItem(
                anim.name,
                `${anim.name}]`,
                hint("completionUiAnimationName"),
                replaceStart,
                cursor,
                anim.name,
              ),
            );
          }
        }
        return items;
      }
    }

    const hidePat = ScriptCommands.getSpriteHideOpenPattern();
    const hideMatch = line.match(new RegExp(`^\\[(?:${hidePat})[：:](.*)$`));
    if (hideMatch) {
      const partial = hideMatch[1].replace(/\]$/, "").trim();
      const hideTag = pack.commands?.find((c) => c.id === "spriteHide")?.tags?.[0] || "立绘消失";
      const replaceStart = lineStart + `[${hideTag}${colon}`.length;
      for (const ch of chars) {
        if (!partial || ch.includes(partial) || matchPartial(partial, ch)) {
          items.push(
            buildCompletionItem(ch, ch + "]", hint("completionCharacterName"), replaceStart, cursor, `[${hideTag}${colon}${ch}]`),
          );
        }
      }
      return items;
    }

    const jumpPat = ScriptCommands.getJumpOpenPattern();
    const jumpMatch = line.match(new RegExp(`^\\[(?:${jumpPat})[：:](.*)$`));
    if (jumpMatch) {
      const partial = jumpMatch[1].replace(/\]$/, "").trim();
      const jumpTag = pack.commands?.find((c) => c.id === "jumpChapter")?.tags?.[0] || "跳转剧本";
      const head = line.match(new RegExp(`^\\[(?:${jumpPat})[：:]`));
      const replaceStart = lineStart + (head ? head[0].length : 0);
      for (const name of scripts) {
        if (!partial || name.includes(partial) || matchPartial(partial, name)) {
          items.push(
            buildCompletionItem(
              name,
              name + "]",
              hint("completionScriptName"),
              replaceStart,
              cursor,
              `[${jumpTag}${colon}${name}]`,
            ),
          );
        }
      }
      return items;
    }

    const effectCmd = pack.commands?.find((c) => c.id === "effect");
    const effectTags = (effectCmd?.tags || ["画面效果"]).map(escapeRegex).join("|");
    const effectMatch = line.match(new RegExp(`^\\[(?:${effectTags})[：:](.*)$`));
    if (effectMatch) {
      const inner = effectMatch[1].replace(/\]$/, "").trim();
      const effectTag = effectCmd?.tags?.[0] || "画面效果";
      const head = line.match(new RegExp(`^\\[(?:${effectTags})[：:]`));
      const replaceStart = lineStart + (head ? head[0].length : 0);
      const dashIndex = inner.search(/\s*—\s*/);
      const partial = (dashIndex >= 0 ? inner.slice(0, dashIndex) : inner).trim();
      const clearNames = pack.sublabels?.effectClear?.tags || ["关闭"];

      if (!partial || clearNames.some((tag) => tag.startsWith(partial) || partial.startsWith(tag))) {
        for (const tag of clearNames) {
          if (!partial || tag.includes(partial) || matchPartial(partial, tag)) {
            items.push(
              buildCompletionItem(
                tag,
                `${tag}]`,
                hint("completionScreenEffectName"),
                replaceStart,
                cursor,
                `[${effectTag}${colon}${tag}]`,
              ),
            );
          }
        }
      }

      for (const effect of screenEffects) {
        if (!partial || effect.name.includes(partial) || matchPartial(partial, effect.name)) {
          items.push(
            buildCompletionItem(
              effect.name,
              `${effect.name}]`,
              hint("completionScreenEffectName"),
              replaceStart,
              cursor,
              `[${effectTag}${colon}${effect.name}]`,
            ),
          );
        }
      }
      return items;
    }

    const uiPlayCmd = pack.commands?.find((c) => c.id === "uiAnimationPlay");
    const uiPlayTags = (uiPlayCmd?.tags || ["UI动画播放"]).map(escapeRegex).join("|");
    const uiPlayMatch = line.match(new RegExp(`^\\[(?:${uiPlayTags})[：:](.*)$`));
    if (uiPlayMatch) {
      const inner = uiPlayMatch[1];
      const head = line.match(new RegExp(`^\\[(?:${uiPlayTags})[：:]`));
      const replaceStart = lineStart + (head ? head[0].length : 0);
      const uiTag = uiPlayCmd?.tags?.[0] || "UI动画播放";

      if (!inner.includes("@")) {
        for (const layer of layers) {
          const insert = `@${layer.name} `;
          items.push(
            buildCompletionItem(
              layer.name,
              insert,
              hint("completionLayerName"),
              replaceStart,
              cursor,
              `[${uiTag}${colon}@${layer.name} ]`,
            ),
          );
        }
        return items;
      }

      const layerPrefix = inner.match(/^@(\S*)$/);
      if (layerPrefix) {
        const partial = layerPrefix[1] || "";
        for (const layer of layers) {
          if (!partial || layer.name.includes(partial) || matchPartial(partial, layer.name)) {
            const insert = `@${layer.name} `;
            items.push(
              buildCompletionItem(
                layer.name,
                insert,
                hint("completionLayerName"),
                replaceStart,
                cursor,
                `[${uiTag}${colon}@${layer.name} ]`,
              ),
            );
          }
        }
        return items;
      }

      const animPrefix = inner.match(/^@(\S+)\s+(.*)$/);
      if (animPrefix) {
        const layerName = animPrefix[1].trim();
        const partial = animPrefix[2].replace(/\]$/, "").trim();
        const layer = layers.find((item) => item.name === layerName);
        const anims = layer
          ? uiAnimations.filter((item) => item.targetLayerId === layer.id)
          : [];
        for (const anim of anims) {
          if (!partial || anim.name.includes(partial) || matchPartial(partial, anim.name)) {
            const insert = `@${layerName} ${anim.name}]`;
            items.push(
              buildCompletionItem(
                anim.name,
                insert,
                hint("completionUiAnimationName"),
                replaceStart,
                cursor,
                `[${uiTag}${colon}@${layerName} ${anim.name}]`,
              ),
            );
          }
        }
        return items;
      }
    }

    const sceneCameraPlayCmd = pack.commands?.find((c) => c.id === "sceneCameraPlay");
    const sceneCameraPlayTags = (sceneCameraPlayCmd?.tags || ["镜头动画播放"]).map(escapeRegex).join("|");
    const sceneCameraPlayMatch = line.match(new RegExp(`^\\[(?:${sceneCameraPlayTags})[：:](.*)$`));
    if (sceneCameraPlayMatch) {
      const inner = sceneCameraPlayMatch[1].replace(/\]$/, "").trim();
      const dashIndex = inner.search(/\s*—\s*/);
      const partial = (dashIndex >= 0 ? inner.slice(0, dashIndex) : inner).trim();
      const head = line.match(new RegExp(`^\\[(?:${sceneCameraPlayTags})[：:]`));
      const replaceStart = lineStart + (head ? head[0].length : 0);
      const playTag = sceneCameraPlayCmd?.tags?.[0] || "镜头动画播放";
      for (const anim of sceneCameraAnimations) {
        if (!partial || anim.name.includes(partial) || matchPartial(partial, anim.name)) {
          const insert = `${anim.name}]`;
          items.push(
            buildCompletionItem(
              anim.name,
              insert,
              hint("completionSceneCameraName"),
              replaceStart,
              cursor,
              `[${playTag}${colon}${anim.name}]`,
            ),
          );
        }
      }
      return items;
    }

    const sceneCameraStopCmd = pack.commands?.find((c) => c.id === "sceneCameraStop");
    const sceneCameraStopTags = (sceneCameraStopCmd?.tags || ["镜头动画停止"]).map(escapeRegex).join("|");
    const sceneCameraStopMatch = line.match(new RegExp(`^\\[(?:${sceneCameraStopTags})[：:](.*)$`));
    if (sceneCameraStopMatch) {
      const partial = sceneCameraStopMatch[1].replace(/\]$/, "").trim();
      const head = line.match(new RegExp(`^\\[(?:${sceneCameraStopTags})[：:]`));
      const replaceStart = lineStart + (head ? head[0].length : 0);
      const stopTag = sceneCameraStopCmd?.tags?.[0] || "镜头动画停止";
      for (const anim of sceneCameraAnimations) {
        if (!partial || anim.name.includes(partial) || matchPartial(partial, anim.name)) {
          const insert = `${anim.name}]`;
          items.push(
            buildCompletionItem(
              anim.name,
              insert,
              hint("completionSceneCameraName"),
              replaceStart,
              cursor,
              `[${stopTag}${colon}${anim.name}]`,
            ),
          );
        }
      }
      return items;
    }

    const quoteOpen = pack.dialogue?.quoteOpen || "「";
    const quoteClose = pack.dialogue?.quoteClose || "」";
    const sayMatch =
      locale === "en"
        ? before.match(/^(.+?):\s*"([^"]*)$/)
        : before.match(new RegExp(`^(.+?)[：:]\\s*${quoteOpen.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^${quoteClose.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}]*)$`));
    if (sayMatch) {
      return items;
    }

    const speakerMatch = before.match(/^([^\[：:「」"]*)$/);
    if (speakerMatch && !before.includes("[")) {
      const partial = speakerMatch[1].trim();
      if (partial.length > 0) {
        const replaceStart = lineStart;
        const tpl = pack.dialogue?.insertTemplate || `${partial}${colon}${quoteOpen}${quoteClose}`;
        for (const ch of chars) {
          if (ch.includes(partial) || matchPartial(partial, ch)) {
            const insert = fillDialogueInsert(tpl, ch, pack.dialogue);
            items.push(buildCompletionItem(ch, insert, hint("completionDialogue"), replaceStart, cursor, insert));
          }
        }
      }
    }

    if (before.trim() === "" || before.endsWith("\n")) {
      for (const cmd of BRACKET_COMMANDS.slice(0, 6)) {
        items.push(buildCompletionItem(cmd.label, cmd.template, cmd.hint, cursor, cursor, cmd.example));
      }
    }

    return items;
  }

  function fillDialogueInsert(template, speaker, dialogue) {
    const colon = ScriptCommands.getActiveLocale() === "en" ? ":" : "：";
    const qo = dialogue?.quoteOpen || "「";
    const qc = dialogue?.quoteClose || "」";
    if (template.includes("{speaker}")) {
      return template.replace("{speaker}", speaker).replace("{text}", "");
    }
    return `${speaker}${colon}${qo}${qc}`;
  }

  function extractErrorLine(errorMsg) {
    if (!errorMsg) return null;
    for (const re of ScriptCommands.getCompilerLineExtractPatterns()) {
      const m = String(errorMsg).match(re);
      if (m) return m[1].trim();
    }
    return null;
  }

  function locateErrorLine(text, errorMsg, explicitLine) {
    if (explicitLine != null && explicitLine > 0) return explicitLine;
    if (!errorMsg) return null;

    const rawLines = String(text || "").replace(/\r\n/g, "\n").split("\n");
    const patterns = ScriptCommands.getCompilerLineExtractPatterns();

    for (const re of patterns) {
      const m = String(errorMsg).match(re);
      if (!m) continue;
      const fragment = m[1].trim();
      if (!fragment) continue;
      for (let i = 0; i < rawLines.length; i++) {
        if (rawLines[i].trim() === fragment) return i + 1;
      }
      for (let i = 0; i < rawLines.length; i++) {
        const trimmed = rawLines[i].trim();
        if (trimmed && (trimmed.includes(fragment) || fragment.includes(trimmed))) {
          return i + 1;
        }
      }
    }
    return null;
  }

  function hintForErrorLine(line) {
    const ctx = analyzeContext(line + "\n", line.length);
    if (ctx.status === "error" || ctx.status === "warn") return ctx;
    return {
      kind: "error",
      label: ScriptCommands.getCompilerSyntax("compileErrorLabel"),
      hint: ScriptCommands.getCompilerSyntax("compileErrorHint"),
      template: ctx.template,
      example: ctx.example,
      status: "error",
    };
  }

  return {
    get BRACKET_COMMANDS() {
      return refreshCommandTables().BRACKET_COMMANDS;
    },
    get SCENE_FIELDS() {
      return refreshCommandTables().SCENE_FIELDS;
    },
    refreshCommandTables,
    analyzeContext,
    getCompletions,
    getLineAtCursor,
    lineLooksComplete,
    extractErrorLine,
    locateErrorLine,
    hintForErrorLine,
  };
});
