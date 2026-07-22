/**
 * 剧本编译核心（浏览器 + Node 共用）
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.ScriptCompiler = api;
  }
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
    throw new Error("ScriptCompiler requires ScriptCommands (load script-commands.js first)");
  }

  const COMPILER_VERSION = 15;
  const SCENE_BORDER = ScriptCommands.getSceneBorder();
  const { min: CHOICE_OPTION_MIN, max: CHOICE_OPTION_MAX } = ScriptCommands.getChoiceLimits();

  function msg(key, vars) {
    return ScriptCommands.formatCompilerMessage(key, vars);
  }

  function pos(name) {
    return ScriptCommands.getCompilerPosition(name);
  }

  function choiceHints() {
    const pack = ScriptCommands.getLocalePack(ScriptCommands.getActiveLocale());
    const choice = pack.choice || {};
    return {
      openTag: choice.openTag || "选择项",
      prefix: choice.optionPrefix || "-",
      close: choice.closeLine || "]",
    };
  }

  function ifBlockHints() {
    return ScriptCommands.ifBlockHints(ScriptCommands.getActiveLocale());
  }

  function loopBlockHints() {
    return ScriptCommands.loopBlockHints(ScriptCommands.getActiveLocale());
  }

  const BranchExpr = (function () {
    if (typeof module === "object" && module.exports && typeof require === "function") {
      try {
        return require("./branch-expr.js");
      } catch {
        /* fall through */
      }
    }
    return typeof globalThis !== "undefined" ? globalThis.BranchExpr : null;
  })();

  function validateIfExpr(expr, lineNo, compileCtx) {
    if (!BranchExpr?.validateExpression) return expr;
    const declared = Array.isArray(compileCtx?.variables)
      ? compileCtx.variables.map((v) => String(v?.name ?? v).trim()).filter(Boolean)
      : [];
    const check = BranchExpr.validateExpression(expr, declared);
    if (!check.ok) {
      fail(msg("ifBlockExprInvalid", { error: check.error || expr }), lineNo);
    }
    if (Array.isArray(check.unknown)) {
      for (const name of check.unknown) {
        fail(msg("ifBlockUnknownVar", { name }), lineNo);
      }
    }
    return BranchExpr.normalizeExpression ? BranchExpr.normalizeExpression(expr) : expr;
  }

  function validateLoopExpr(expr, lineNo, compileCtx) {
    if (!BranchExpr?.validateExpression) return expr;
    const declared = Array.isArray(compileCtx?.variables)
      ? compileCtx.variables.map((v) => String(v?.name ?? v).trim()).filter(Boolean)
      : [];
    const check = BranchExpr.validateExpression(expr, declared);
    if (!check.ok) {
      fail(msg("loopBlockExprInvalid", { error: check.error || expr }), lineNo);
    }
    if (Array.isArray(check.unknown)) {
      for (const name of check.unknown) {
        fail(msg("loopBlockUnknownVar", { name }), lineNo);
      }
    }
    return BranchExpr.normalizeExpression ? BranchExpr.normalizeExpression(expr) : expr;
  }

  function walkNestedSteps(steps, visitor) {
    for (const step of steps || []) {
      for (const cmd of step.commands || []) {
        visitor(cmd);
        if (cmd.type === "choice" && Array.isArray(cmd.options)) {
          for (const opt of cmd.options) walkNestedSteps(opt.steps, visitor);
        }
        if (cmd.type === "ifBlock" && Array.isArray(cmd.branches)) {
          for (const branch of cmd.branches) walkNestedSteps(branch.steps, visitor);
        }
        if (cmd.type === "loopBlock" && Array.isArray(cmd.steps)) {
          walkNestedSteps(cmd.steps, visitor);
        }
      }
    }
  }

  function metaFromName(name) {
    const base = String(name).replace(/\.script\.txt$/i, "").replace(/\.script$/, "");
    return { id: base, title: base };
  }

  function metaFromFilename(filename) {
    const base = filename.replace(/^.*[/\\]/, "").replace(/\.txt$/i, "").replace(/\.script$/, "");
    return metaFromName(base);
  }

  function textOf(entry) {
    return typeof entry === "string" ? entry : entry.text;
  }

  function lineOf(entry, fallback = 1) {
    return typeof entry === "string" ? fallback : entry.line ?? fallback;
  }

  function normalizeText(line) {
    return String(textOf(line))
      .replace(/^\uFEFF/, "")
      .trim()
      .replace(/［/g, "[")
      .replace(/］/g, "]");
  }

  function fail(message, line) {
    const err = new Error(message);
    if (line != null) err.line = line;
    throw err;
  }

  function mergeLines(raw) {
    const lines = raw.replace(/\r\n/g, "\n").split("\n");
    const merged = [];
    let buf = "";
    let bufStartLine = 1;

    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i];
      const lineNo = i + 1;
      const trimmed = rawLine.trim();
      const isContinuation = /^\s+\S/.test(rawLine);

      if (isContinuation && buf) {
        buf += trimmed;
        continue;
      }

      if (buf) {
        merged.push({ text: buf, line: bufStartLine });
        buf = "";
      }

      if (!trimmed) {
        merged.push({ text: "", line: lineNo });
      } else {
        buf = trimmed;
        bufStartLine = lineNo;
      }
    }

    if (buf) merged.push({ text: buf, line: bufStartLine });
    return merged;
  }

  function isSceneBorderLine(line) {
    return line === SCENE_BORDER;
  }

  function assertSceneBorderLine(entry, position) {
    const line = textOf(entry);
    const lineNo = lineOf(entry);
    if (isSceneBorderLine(line)) return;
    if (/^═+$/.test(line)) {
      fail(msg("sceneBorderWrongLength", { length: SCENE_BORDER.length, position: pos(position), line }), lineNo);
    }
    fail(msg("sceneBorderInvalid", { position: pos(position), line }), lineNo);
  }

  function resolveSceneItemFieldId(key) {
    const sceneTags = new Set(ScriptCommands.getSceneFieldTags("scene"));
    const timeTags = new Set(ScriptCommands.getSceneFieldTags("time"));
    if (sceneTags.has(key)) return "scene";
    if (timeTags.has(key)) return "time";
    return "note";
  }

  function buildSceneNoteDisplay(items) {
    const sceneTags = new Set(ScriptCommands.getSceneFieldTags("scene"));
    const timeTags = new Set(ScriptCommands.getSceneFieldTags("time"));

    let location = "";
    let time = "";

    for (const item of items || []) {
      const key = String(item?.key ?? "").trim();
      const value = String(item?.value ?? "").trim();
      if (!key) continue;
      if (sceneTags.has(key) && value) {
        location = value;
      } else if (timeTags.has(key) && value) {
        time = value;
      }
    }

    if (!location && !time) return null;
    return { action: "open", location, time };
  }

  function parseSceneBlock(lines) {
    const startLine = lines.length ? lineOf(lines[0]) : 1;
    if (lines.length < 3) {
      fail(msg("sceneNoteIncomplete"), startLine);
    }

    assertSceneBorderLine(lines[0], "start");
    assertSceneBorderLine(lines[lines.length - 1], "end");

    const borderCount = lines.filter((entry) => /^═+$/.test(textOf(entry))).length;
    if (borderCount !== 2) {
      fail(msg("sceneBorderCount", { count: borderCount }), startLine);
    }

    const inner = lines.slice(1, -1);
    for (const entry of inner) {
      const line = textOf(entry);
      if (/^═+$/.test(line)) {
        fail(msg("sceneBorderInside", { line }), lineOf(entry));
      }
    }

    const items = [];
    for (const entry of inner) {
      const line = textOf(entry);
      if (!line) continue;
      const parsed = ScriptCommands.parseSceneNoteLine(line);
      if (!parsed) {
        fail(msg("sceneNoteLineInvalid", { line }), lineOf(entry));
      }
      items.push({
        ...parsed,
        line: lineOf(entry),
        fieldId: resolveSceneItemFieldId(parsed.key),
      });
    }

    if (!items.length) {
      fail(msg("sceneNoteEmpty"), startLine);
    }

    const cmd = {
      type: "sceneNote",
      items,
      line: startLine,
    };
    const display = buildSceneNoteDisplay(items);
    if (display) cmd.display = display;

    return {
      commands: [cmd],
    };
  }

  function assertBracketClosed(entry) {
    const line = normalizeText(entry);
    if (ScriptCommands.isChoiceOpenUnclosed(line)) return;
    if (line.startsWith("[") && !line.endsWith("]")) {
      fail(msg("bracketUnclosed", { line: textOf(entry) }), lineOf(entry));
    }
  }

  function isChoiceStartLine(line) {
    return ScriptCommands.isChoiceStartLine(line);
  }

  function isChoiceEndLine(line) {
    return ScriptCommands.isChoiceEndLine(line);
  }

  function isIfBlockStartLine(line) {
    return ScriptCommands.isIfBlockStartLine(line);
  }

  function isIfBlockEndLine(line) {
    return ScriptCommands.isIfBlockEndLine(line);
  }

  function isLoopBlockStartLine(line) {
    return ScriptCommands.isLoopBlockStartLine(line);
  }

  function isLoopBlockEndLine(line) {
    return ScriptCommands.isLoopBlockEndLine(line);
  }

  function splitLinesIntoStepGroups(lines) {
    const groups = [];
    let buf = [];
    for (const entry of lines) {
      if (!textOf(entry)) {
        if (buf.length) {
          groups.push(buf);
          buf = [];
        }
        continue;
      }
      buf.push(entry);
    }
    if (buf.length) groups.push(buf);
    return groups;
  }

  function compileLinesToSteps(lines, compileCtx) {
    const ctx = {
      inChoiceBody: true,
      knownScripts: compileCtx?.knownScripts || [],
      knownPlays: compileCtx?.knownPlays || [],
      knownExtensionCommands: compileCtx?.knownExtensionCommands || [],
      knownAnimations: compileCtx?.knownAnimations || [],
      knownScreenEffects: compileCtx?.knownScreenEffects || [],
      knownTransitions: compileCtx?.knownTransitions || [],
      knownLayers: compileCtx?.knownLayers || [],
      variables: compileCtx?.variables || [],
    };
    return splitLinesIntoStepGroups(lines).map((group) => ({
      commands: group.map((entry) =>
        withSourceLine(parseLine(entry, ctx), lineOf(entry)),
      ),
    }));
  }

  function parseChoiceBlock(lines, compileCtx) {
    const startLine = lines.length ? lineOf(lines[0]) : 1;
    if (!lines.length || !isChoiceStartLine(textOf(lines[0]))) {
      fail(msg("choiceMustStart", { openTag: choiceHints().openTag }), startLine);
    }
    if (!isChoiceEndLine(textOf(lines[lines.length - 1]))) {
      fail(msg("choiceMustEnd"), startLine);
    }

    const open = ScriptCommands.matchChoiceOpen(normalizeText(lines[0]));
    if (!open) fail(msg("choiceOpenParseFail", { line: textOf(lines[0]) }), startLine);
    const prompt = open.prompt;

    const options = [];
    let currentOption = null;
    const optionPrefix = ScriptCommands.getChoiceOptionPrefix();

    for (let i = 1; i < lines.length - 1; i++) {
      const entry = lines[i];
      const line = textOf(entry);
      const lineNo = lineOf(entry);
      const optMatch = line.match(new RegExp(`^${escapeRegex(optionPrefix)}\\s*(.+)$`));
      if (optMatch) {
        if (currentOption) options.push(currentOption);
        const label = optMatch[1].trim();
        if (!label) fail(msg("choiceOptionEmpty"), lineNo);
        currentOption = { label, line: lineNo, bodyLines: [] };
        continue;
      }
      if (!currentOption) {
        fail(msg("choiceOptionPrefixRequired", { prefix: optionPrefix, line }), lineNo);
      }
      currentOption.bodyLines.push(entry);
    }

    if (currentOption) options.push(currentOption);

    if (options.length < CHOICE_OPTION_MIN) {
      fail(msg("choiceOptionMin", { min: CHOICE_OPTION_MIN, prefix: optionPrefix }), startLine);
    }
    if (options.length > CHOICE_OPTION_MAX) {
      fail(
        msg("choiceOptionMax", { max: CHOICE_OPTION_MAX, count: options.length }),
        startLine,
      );
    }

    return {
      commands: [
        {
          type: "choice",
          prompt,
          line: startLine,
          options: options.map((opt) => ({
            label: opt.label,
            line: opt.line,
            steps: compileLinesToSteps(opt.bodyLines, compileCtx),
          })),
        },
      ],
    };
  }

  function parseIfBlock(lines, compileCtx) {
    const startLine = lines.length ? lineOf(lines[0]) : 1;
    const hints = ifBlockHints();
    if (!lines.length || !isIfBlockStartLine(textOf(lines[0]))) {
      fail(msg("ifBlockMustStart", { openTag: hints.openTag }), startLine);
    }
    if (!isIfBlockEndLine(textOf(lines[lines.length - 1]))) {
      fail(msg("ifBlockMustEnd"), startLine);
    }

    const open = ScriptCommands.matchIfBlockOpen(normalizeText(lines[0]));
    if (!open) fail(msg("ifBlockOpenParseFail", { line: textOf(lines[0]) }), startLine);
    if (!open.expr) fail(msg("ifBlockExprRequired"), startLine);

    const branches = [];
    let currentBranch = {
      kind: "if",
      expr: validateIfExpr(open.expr, startLine, compileCtx),
      bodyLines: [],
    };
    let seenElse = false;

    for (let i = 1; i < lines.length - 1; i++) {
      const entry = lines[i];
      const line = textOf(entry);
      const lineNo = lineOf(entry);
      const branchMatch = ScriptCommands.matchIfBranchLine(line);

      if (branchMatch) {
        if (seenElse) fail(msg("ifBlockBranchAfterElse"), lineNo);
        if (branchMatch.invalidElseExpr) fail(msg("ifBlockElseNoExpr"), lineNo);
        if (branchMatch.kind === "elif" && !branchMatch.expr) {
          fail(msg("ifBlockElifExprRequired"), lineNo);
        }
        if (currentBranch) branches.push(currentBranch);
        currentBranch = {
          kind: branchMatch.kind,
          expr:
            branchMatch.kind === "else"
              ? null
              : validateIfExpr(branchMatch.expr, lineNo, compileCtx),
          bodyLines: [],
        };
        if (branchMatch.kind === "else") seenElse = true;
        continue;
      }

      currentBranch.bodyLines.push(entry);
    }

    if (currentBranch) branches.push(currentBranch);

    return {
      commands: [
        {
          type: "ifBlock",
          line: startLine,
          branches: branches.map((branch) => ({
            kind: branch.kind,
            ...(branch.expr != null ? { expr: branch.expr } : {}),
            steps: compileLinesToSteps(branch.bodyLines, compileCtx),
          })),
        },
      ],
    };
  }

  function parseLoopBlock(lines, compileCtx) {
    const startLine = lines.length ? lineOf(lines[0]) : 1;
    const hints = loopBlockHints();
    if (!lines.length || !isLoopBlockStartLine(textOf(lines[0]))) {
      fail(msg("loopBlockMustStart", { openTag: hints.openTag }), startLine);
    }
    if (!isLoopBlockEndLine(textOf(lines[lines.length - 1]))) {
      fail(msg("loopBlockMustEnd"), startLine);
    }

    const open = ScriptCommands.matchLoopBlockOpen(normalizeText(lines[0]));
    if (!open) fail(msg("loopBlockOpenParseFail", { line: textOf(lines[0]) }), startLine);
    if (!open.spec) fail(msg("loopBlockConditionRequired"), startLine);

    const count = ScriptCommands.parseLoopCountSpec(open.spec);
    let mode;
    let expr;
    let countValue;

    if (count !== null) {
      if (count < 1) fail(msg("loopBlockCountInvalid"), startLine);
      mode = "count";
      countValue = count;
    } else {
      mode = "while";
      expr = validateLoopExpr(open.spec, startLine, compileCtx);
    }

    const bodyLines = [];
    for (let i = 1; i < lines.length - 1; i++) {
      bodyLines.push(lines[i]);
    }

    return {
      commands: [
        {
          type: "loopBlock",
          line: startLine,
          mode,
          ...(mode === "count" ? { count: countValue } : { expr }),
          maxIterations: ScriptCommands.getLoopBlockMaxIterations(),
          steps: compileLinesToSteps(bodyLines, compileCtx),
        },
      ],
    };
  }

  function escapeRegex(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function isKeyCommandType(type) {
    return type === "keySet" || type === "keyRemove";
  }

  function withSourceLine(cmd, lineNo) {
    if (cmd && lineNo != null) cmd.line = lineNo;
    return cmd;
  }

  function parseLine(entry, ctx = {}) {
    const line = textOf(entry);
    const norm = normalizeText(entry);
    const lineNo = lineOf(entry);

    if (/^═+$/.test(line)) {
      if (isSceneBorderLine(line)) {
        fail(msg("sceneBorderInStep", { line }), lineNo);
      }
      fail(msg("sceneBorderInvalidInStep", { length: SCENE_BORDER.length, line }), lineNo);
    }

    if (isChoiceStartLine(norm)) {
      const { openTag } = choiceHints();
      fail(msg("choiceStandaloneBlock", { openTag }), lineNo);
    }
    if (ScriptCommands.matchInvalidChoicePrefix(norm)) {
      const { openTag, prefix, close } = choiceHints();
      fail(msg("choiceInvalidSyntax", { openTag, prefix, close }), lineNo);
    }
    if (isIfBlockStartLine(norm)) {
      const { openTag } = ifBlockHints();
      fail(msg("ifBlockStandaloneBlock", { openTag }), lineNo);
    }
    if (ScriptCommands.matchInvalidIfBlockPrefix(norm)) {
      const hints = ifBlockHints();
      fail(
        msg("ifBlockInvalidSyntax", {
          openTag: hints.openTag,
          elifPrefix: hints.elifPrefix,
          elsePrefix: hints.elsePrefix,
          close: hints.close,
        }),
        lineNo,
      );
    }
    if (isLoopBlockStartLine(norm)) {
      const { openTag } = loopBlockHints();
      fail(msg("loopBlockStandaloneBlock", { openTag }), lineNo);
    }
    if (ScriptCommands.matchInvalidLoopBlockPrefix(norm)) {
      const hints = loopBlockHints();
      fail(
        msg("loopBlockInvalidSyntax", {
          openTag: hints.openTag,
          close: hints.close,
        }),
        lineNo,
      );
    }

    if (norm.startsWith("[")) {
      assertBracketClosed(entry);
      const cmd = ScriptCommands.parseBracketLine(norm, { ...ctx, lineNo }, fail);
      if (cmd) return cmd;
    }

    const say = ScriptCommands.parseDialogue(line);
    if (say) return say;

    fail(msg("lineUnrecognized", { line }), lineNo);
  }

  function splitIntoBlocks(merged) {
    const blocks = [];
    let i = 0;

    while (i < merged.length) {
      const entry = merged[i];
      const line = textOf(entry);

      if (!line) {
        i++;
        continue;
      }

      if (/^═+$/.test(line)) {
        const sceneLines = [entry];
        i++;
        while (i < merged.length && !/^═+$/.test(textOf(merged[i]))) {
          sceneLines.push(merged[i]);
          i++;
        }
        if (i < merged.length && /^═+$/.test(textOf(merged[i]))) {
          sceneLines.push(merged[i]);
          i++;
        }
        blocks.push({ kind: "scene", lines: sceneLines });
        continue;
      }

      if (isChoiceStartLine(line)) {
        const choiceLines = [entry];
        const startLine = lineOf(entry);
        i++;
        while (i < merged.length) {
          if (!textOf(merged[i])) {
            i++;
            continue;
          }
          choiceLines.push(merged[i]);
          if (isChoiceEndLine(textOf(merged[i]))) {
            i++;
            break;
          }
          i++;
        }
        if (!isChoiceEndLine(textOf(choiceLines[choiceLines.length - 1]))) {
          fail(msg("choiceUnclosed"), startLine);
        }
        blocks.push({ kind: "choice", lines: choiceLines });
        continue;
      }

      if (isIfBlockStartLine(line)) {
        const ifLines = [entry];
        const startLine = lineOf(entry);
        i++;
        while (i < merged.length) {
          if (!textOf(merged[i])) {
            i++;
            continue;
          }
          ifLines.push(merged[i]);
          if (isIfBlockEndLine(textOf(merged[i]))) {
            i++;
            break;
          }
          i++;
        }
        if (!isIfBlockEndLine(textOf(ifLines[ifLines.length - 1]))) {
          fail(msg("ifBlockUnclosed"), startLine);
        }
        blocks.push({ kind: "ifBlock", lines: ifLines });
        continue;
      }

      if (isLoopBlockStartLine(line)) {
        const loopLines = [entry];
        const startLine = lineOf(entry);
        i++;
        while (i < merged.length) {
          if (!textOf(merged[i])) {
            i++;
            continue;
          }
          loopLines.push(merged[i]);
          if (isLoopBlockEndLine(textOf(merged[i]))) {
            i++;
            break;
          }
          i++;
        }
        if (!isLoopBlockEndLine(textOf(loopLines[loopLines.length - 1]))) {
          fail(msg("loopBlockUnclosed"), startLine);
        }
        blocks.push({ kind: "loopBlock", lines: loopLines });
        continue;
      }

      const stepLines = [];
      while (i < merged.length && textOf(merged[i])) {
        const stepLine = textOf(merged[i]);
        if (
          isChoiceStartLine(stepLine) ||
          isIfBlockStartLine(stepLine) ||
          isLoopBlockStartLine(stepLine) ||
          /^═+$/.test(stepLine)
        ) {
          break;
        }
        stepLines.push(merged[i]);
        i++;
      }
      if (stepLines.length) {
        blocks.push({ kind: "step", lines: stepLines });
      }
    }

    return blocks;
  }

  function countCommandsInSteps(steps) {
    let total = 0;
    walkNestedSteps(steps, () => {
      total++;
    });
    return total;
  }

  function collectJumpTargets(steps) {
    const targets = new Set();
    walkNestedSteps(steps, (cmd) => {
      if (cmd.type === "jumpChapter" && cmd.chapter) {
        targets.add(String(cmd.chapter).trim());
      }
    });
    return [...targets].filter(Boolean);
  }

  function collectKeyNames(steps) {
    const keys = new Set();
    walkNestedSteps(steps, (cmd) => {
      if (isKeyCommandType(cmd.type) && cmd.key) {
        keys.add(String(cmd.key).trim());
      }
    });
    return [...keys].filter(Boolean);
  }

  function compile(text, meta) {
    const merged = mergeLines(text);
    const blocks = splitIntoBlocks(merged);
    const steps = [];
    const compileCtx = {
      knownScripts: Array.isArray(meta?.scripts) ? meta.scripts : [],
      knownPlays: Array.isArray(meta?.plays) ? meta.plays : [],
      knownExtensionCommands: Array.isArray(meta?.extensionCommands)
        ? meta.extensionCommands
        : [],
      knownAnimations: Array.isArray(meta?.animations) ? meta.animations : [],
      knownScreenEffects: Array.isArray(meta?.screenEffects) ? meta.screenEffects : [],
      knownTransitions: Array.isArray(meta?.transitions) ? meta.transitions : [],
      knownLayers: Array.isArray(meta?.layers) ? meta.layers : [],
      variables: Array.isArray(meta?.variables) ? meta.variables : [],
    };

    for (const block of blocks) {
      if (block.kind === "scene") {
        steps.push(parseSceneBlock(block.lines));
        continue;
      }
      if (block.kind === "choice") {
        steps.push(parseChoiceBlock(block.lines, compileCtx));
        continue;
      }
      if (block.kind === "ifBlock") {
        steps.push(parseIfBlock(block.lines, compileCtx));
        continue;
      }
      if (block.kind === "loopBlock") {
        steps.push(parseLoopBlock(block.lines, compileCtx));
        continue;
      }

      const commands = [];
      for (const entry of block.lines) {
        commands.push(
          withSourceLine(parseLine(entry, compileCtx), lineOf(entry)),
        );
      }
      steps.push({ commands });
    }

    return { id: meta.id, title: meta.title, steps };
  }

  function compileSafe(text, meta) {
    try {
      const script = compile(text, meta);
      const commands = countCommandsInSteps(script.steps);
      return { ok: true, script, steps: script.steps.length, commands };
    } catch (e) {
      return { ok: false, error: e.message, line: e.line ?? null };
    }
  }

  function collectStepSourceLines(step) {
    const lines = [];
    function walk(cmd) {
      if (!cmd) return;
      if (cmd.line != null) lines.push(cmd.line);
      if (cmd.type === "choice" && Array.isArray(cmd.options)) {
        for (const opt of cmd.options) {
          for (const nested of opt.steps || []) {
            for (const nestedCmd of nested.commands || []) walk(nestedCmd);
          }
        }
      }
      if (cmd.type === "ifBlock" && Array.isArray(cmd.branches)) {
        for (const branch of cmd.branches) {
          for (const nested of branch.steps || []) {
            for (const nestedCmd of nested.commands || []) walk(nestedCmd);
          }
        }
      }
      if (cmd.type === "loopBlock" && Array.isArray(cmd.steps)) {
        for (const nested of cmd.steps) {
          for (const nestedCmd of nested.commands || []) walk(nestedCmd);
        }
      }
    }
    for (const cmd of step?.commands || []) walk(cmd);
    return lines;
  }

  function toJsModule(script) {
    const json = JSON.stringify(script, null, 2);
    return `window[${JSON.stringify(script.id)}]=${json};\n`;
  }

  return {
    COMPILER_VERSION,
    SCENE_BORDER,
    CHOICE_OPTION_MIN,
    CHOICE_OPTION_MAX,
    metaFromName,
    metaFromFilename,
    mergeLines,
    compile,
    compileSafe,
    collectJumpTargets,
    collectKeyNames,
    collectStepSourceLines,
    withSourceLine,
    toJsModule,
    buildSceneNoteDisplay,
    resolveSceneItemFieldId,
  };
});
