/**
 * 剧本指令注册表（多语言 surface 语法 → 稳定 compileType）
 * 浏览器需先加载 js/locales/locales-bundle.js
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.ScriptCommands = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const LOCALE_PREF_KEY = "vn_script_locale";
  const SUPPORTED_LOCALES = ["zh", "en", "ja"];
  const DEFAULT_LOCALE = "zh";
  const COLON_CLASS = "[：:]";

  function loadLocaleData() {
    if (typeof require === "function") {
      try {
        return {
          zh: require("./locales/commands.zh.json"),
          en: require("./locales/commands.en.json"),
          ja: require("./locales/commands.ja.json"),
        };
      } catch {
        /* fall through */
      }
    }
    const g = typeof globalThis !== "undefined" ? globalThis : {};
    if (g.ScriptCommandsLocales) return g.ScriptCommandsLocales;
    throw new Error("ScriptCommands: locale data not loaded (missing locales-bundle.js?)");
  }

  const LOCALE_DATA = loadLocaleData();
  let activeLocale = DEFAULT_LOCALE;

  function escapeRegex(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function readStoredLocale() {
    try {
      const stored = localStorage.getItem(LOCALE_PREF_KEY);
      if (stored && SUPPORTED_LOCALES.includes(stored)) return stored;
    } catch {
      /* ignore */
    }
    return DEFAULT_LOCALE;
  }

  if (typeof localStorage !== "undefined") {
    activeLocale = readStoredLocale();
  }

  function getLocalePack(locale) {
    const pack = LOCALE_DATA[locale];
    if (!pack) throw new Error(`ScriptCommands: unknown locale "${locale}"`);
    return pack;
  }

  function collectAllTags(selector) {
    const tags = new Set();
    for (const loc of SUPPORTED_LOCALES) {
      const pack = LOCALE_DATA[loc];
      for (const tag of selector(pack) || []) {
        if (tag) tags.add(tag);
      }
    }
    return [...tags];
  }

  function collectCommandTags(compileType) {
    return collectAllTags((pack) =>
      (pack.commands || [])
        .filter((c) => c.compileType === compileType)
        .flatMap((c) => c.tags || []),
    );
  }

  function collectSceneFieldTags(fieldId) {
    return collectAllTags((pack) => {
      const field = pack.scene?.fields?.[fieldId];
      return field?.tags || [];
    });
  }

  function getSceneFieldTags(fieldId) {
    return collectSceneFieldTags(fieldId);
  }

  function getExpressionLabels() {
    return collectAllTags((pack) => pack.sublabels?.expression?.tags || []);
  }

  function getScoreVarLabels() {
    return collectAllTags((pack) => pack.sublabels?.scoreVar?.tags || []);
  }

  function getExtensionArgsLabels() {
    return collectAllTags((pack) => pack.sublabels?.extensionArgs?.tags || []);
  }

  function getVoiceLabels() {
    return collectAllTags((pack) => pack.sublabels?.voice?.tags || []);
  }

  function getLegacySlotLabels() {
    const left = collectAllTags((pack) => [pack.sublabels?.legacySlots?.left].filter(Boolean));
    const right = collectAllTags((pack) => [pack.sublabels?.legacySlots?.right].filter(Boolean));
    return { left, right };
  }

  function getChoiceOpenTags() {
    return collectAllTags((pack) => [pack.choice?.openTag].filter(Boolean));
  }

  function getChoiceCloseLine() {
    return LOCALE_DATA.zh?.choice?.closeLine || "]";
  }

  function getChoiceOptionPrefix() {
    return LOCALE_DATA.zh?.choice?.optionPrefix || "-";
  }

  function getSceneBorder() {
    const border = LOCALE_DATA.zh?.scene?.border || {};
    const len = border.length || 39;
    const ch = border.char || "═";
    return ch.repeat(len);
  }

  function getChoiceLimits() {
    const choice = LOCALE_DATA.zh?.choice || {};
    return {
      min: choice.minOptions ?? 1,
      max: choice.maxOptions ?? 8,
    };
  }

  function getIfBlockOpenTags() {
    return collectAllTags((pack) => [pack.ifBlock?.openTag].filter(Boolean));
  }

  function getIfBlockCloseLine() {
    return LOCALE_DATA.zh?.ifBlock?.closeLine || getChoiceCloseLine();
  }

  function getIfBlockBranchPrefix() {
    return LOCALE_DATA.zh?.ifBlock?.branchPrefix || getChoiceOptionPrefix();
  }

  function getIfBlockElifTags() {
    return collectAllTags((pack) => [pack.ifBlock?.elifTag].filter(Boolean));
  }

  function getIfBlockElseTags() {
    return collectAllTags((pack) => [pack.ifBlock?.elseTag].filter(Boolean));
  }

  function ifBlockHints(locale = activeLocale) {
    const pack = getLocalePack(locale);
    const block = pack.ifBlock || {};
    const prefix = block.branchPrefix || "-";
    const elifTag = block.elifTag || "否则判断";
    const elseTag = block.elseTag || "否则";
    const colon = locale === "en" ? ":" : "：";
    return {
      openTag: block.openTag || "判断",
      prefix,
      elifPrefix: `${prefix} ${elifTag}${colon}`,
      elsePrefix: `${prefix} ${elseTag}`,
      close: block.closeLine || "]",
    };
  }

  function getLoopBlockOpenTags() {
    return collectAllTags((pack) => [pack.loopBlock?.openTag].filter(Boolean));
  }

  function getLoopBlockCloseLine() {
    return LOCALE_DATA.zh?.loopBlock?.closeLine || getIfBlockCloseLine();
  }

  function getLoopBlockCountSuffixes() {
    return collectAllTags((pack) => [pack.loopBlock?.countSuffix].filter(Boolean));
  }

  function getLoopBlockMaxIterations() {
    const n = Number(LOCALE_DATA.zh?.loopBlock?.maxIterations);
    return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 1000;
  }

  function loopBlockHints(locale = activeLocale) {
    const pack = getLocalePack(locale);
    const block = pack.loopBlock || {};
    return {
      openTag: block.openTag || "循环",
      close: block.closeLine || "]",
      countSuffix: block.countSuffix || "次",
    };
  }

  function parseLoopCountSpec(spec) {
    const text = String(spec || "").trim();
    if (!text) return null;
    for (const suffix of getLoopBlockCountSuffixes()) {
      const re = new RegExp(`^(\\d+)\\s*${escapeRegex(suffix)}$`, "i");
      const m = text.match(re);
      if (m) {
        const count = parseInt(m[1], 10);
        return Number.isFinite(count) && count > 0 ? count : -1;
      }
    }
    return null;
  }

  function buildChoiceOpenPrefixes() {
    return getChoiceOpenTags().map((tag) => `[${tag}`);
  }

  function buildBracketTagEntries() {
    const entries = [];
    for (const loc of SUPPORTED_LOCALES) {
      const pack = LOCALE_DATA[loc];
      for (const cmd of pack.commands || []) {
        for (const tag of cmd.tags || []) {
          entries.push({ ...cmd, tag, locale: loc });
        }
      }
    }
    entries.sort((a, b) => b.tag.length - a.tag.length);
    return entries;
  }

  const BRACKET_TAG_ENTRIES = buildBracketTagEntries();
  const CHOICE_OPEN_PREFIXES = buildChoiceOpenPrefixes();
  const IF_BLOCK_OPEN_PREFIXES = getIfBlockOpenTags().map((tag) => `[${tag}`);
  const LOOP_BLOCK_OPEN_PREFIXES = getLoopBlockOpenTags().map((tag) => `[${tag}`);
  const EXPR_LABELS = getExpressionLabels();
  // EXPR_LABELS 仍用于补全/导出；立绘指令已改为位置参数，不再匹配「表情：」标签
  const SCORE_VAR_LABELS = getScoreVarLabels();
  const SCORE_VAR_LABEL_PATTERN = SCORE_VAR_LABELS.map(escapeRegex).join("|");
  const EXTENSION_ARGS_LABELS = getExtensionArgsLabels();
  const EXTENSION_ARGS_LABEL_PATTERN = EXTENSION_ARGS_LABELS.map(escapeRegex).join("|");
  const VOICE_LABELS = getVoiceLabels();
  const VOICE_LABEL_PATTERN = VOICE_LABELS.map(escapeRegex).join("|");
  const LEGACY_SLOTS = getLegacySlotLabels();
  const LEGACY_SLOT_PATTERN = [...LEGACY_SLOTS.left, ...LEGACY_SLOTS.right]
    .map(escapeRegex)
    .join("|");

  function getSceneBorderLength() {
    return LOCALE_DATA.zh?.scene?.border?.length || 39;
  }

  function sceneFieldRegex(fieldId) {
    const tags = collectSceneFieldTags(fieldId);
    if (!tags.length) return null;
    const tagPart = tags.map(escapeRegex).join("|");
    return new RegExp(`^(${tagPart})${COLON_CLASS}\\s*(.*)$`);
  }

  const SCENE_FIELD_REGEX = {
    scene: sceneFieldRegex("scene"),
    time: sceneFieldRegex("time"),
  };

  function getActiveLocale() {
    return activeLocale;
  }

  function setActiveLocale(locale) {
    if (!SUPPORTED_LOCALES.includes(locale)) {
      throw new Error(`ScriptCommands: unsupported locale "${locale}"`);
    }
    activeLocale = locale;
    try {
      localStorage.setItem(LOCALE_PREF_KEY, locale);
    } catch {
      /* ignore */
    }
  }

  function getSceneFieldTag(fieldId, locale = activeLocale) {
    const pack = getLocalePack(locale);
    const tag = pack.scene?.fields?.[fieldId]?.tags?.[0];
    const colon = locale === "en" ? ":" : "：";
    return tag ? `${tag}${colon}` : fieldId;
  }

  function formatMessage(template, vars) {
    return String(template).replace(/\{(\w+)\}/g, (_, key) =>
      vars[key] != null ? String(vars[key]) : `{${key}}`,
    );
  }

  function formatCompilerMessage(key, vars = {}, locale = activeLocale) {
    const pack = getLocalePack(locale);
    const template =
      pack.compiler?.messages?.[key] ||
      LOCALE_DATA[DEFAULT_LOCALE]?.compiler?.messages?.[key] ||
      key;
    return formatMessage(template, vars);
  }

  function getCompilerPosition(name, locale = activeLocale) {
    const pack = getLocalePack(locale);
    return (
      pack.compiler?.positions?.[name] ||
      LOCALE_DATA[DEFAULT_LOCALE]?.compiler?.positions?.[name] ||
      name
    );
  }

  function getCompilerListSeparator(locale = activeLocale) {
    return getLocalePack(locale).compiler?.listSeparator ?? "、";
  }

  function getSceneAllowedFieldsText(locale = activeLocale) {
    const pack = getLocalePack(locale);
    const fields = pack.scene?.fields || {};
    const colon = locale === "en" ? ":" : "：";
    return ["scene", "time"]
      .map((id) => fields[id]?.tags?.[0])
      .filter(Boolean)
      .map((tag) => `${tag}${colon}`)
      .join("/ ");
  }

  function getCompilerSyntax(key, locale = activeLocale) {
    const pack = getLocalePack(locale);
    return (
      pack.compiler?.syntax?.[key] ||
      LOCALE_DATA[DEFAULT_LOCALE]?.compiler?.syntax?.[key] ||
      key
    );
  }

  function getEditorHint(key, vars = {}, locale = activeLocale) {
    const pack = getLocalePack(locale);
    const template =
      pack.compiler?.syntax?.[key] ||
      LOCALE_DATA[DEFAULT_LOCALE]?.compiler?.syntax?.[key] ||
      "";
    return template ? formatMessage(template, vars) : "";
  }

  function getCompilerLineExtractPatterns() {
    const seen = new Set();
    const patterns = [];
    for (const loc of SUPPORTED_LOCALES) {
      const messages = LOCALE_DATA[loc]?.compiler?.messages || {};
      for (const template of Object.values(messages)) {
        if (!String(template).includes("{line}")) continue;
        const escaped = String(template)
          .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
          .replace("\\{line\\}", "(.+)");
        const source = `${escaped}$`;
        if (seen.has(source)) continue;
        seen.add(source);
        patterns.push(new RegExp(source));
      }
    }
    patterns.push(/:\s*(.+)$/);
    return patterns;
  }

  function resolveDeprecatedMessage(item, locale = activeLocale) {
    const tags = item?.tags || [];
    const pack = getLocalePack(locale);
    for (const dep of pack.deprecated || []) {
      if ((dep.tags || []).some((t) => tags.includes(t))) return dep.message;
    }
    return item?.message || "";
  }

  function getBracketCommands(locale = activeLocale) {
    const pack = getLocalePack(locale);
    return (pack.commands || []).map((cmd) => ({
      id: cmd.id,
      label: cmd.label,
      match: cmd.tags?.[0] || cmd.id,
      template: cmd.template || cmd.insertTemplate || "",
      hint: cmd.hint || "",
      example: cmd.example || "",
    }));
  }

  function getSceneFields(locale = activeLocale) {
    const pack = getLocalePack(locale);
    const fields = pack.scene?.fields || {};
    const blockHint = pack.scene?.blockHint || "";
    return Object.values(fields).map((field) => ({
      id: field.id,
      label: field.label,
      match: `${field.tags?.[0] || ""}：`,
      template: `${field.tags?.[0] || ""}：`,
      hint: field.hint || blockHint,
      example: field.example || "",
    }));
  }

  function isChoiceStartLine(line) {
    const norm = String(line).trim().replace(/［/g, "[").replace(/］/g, "]");
    return CHOICE_OPEN_PREFIXES.some((prefix) => norm.startsWith(prefix));
  }

  function isChoiceEndLine(line) {
    return String(line).trim().replace(/［/g, "[").replace(/］/g, "]") === getChoiceCloseLine();
  }

  function isChoiceOpenUnclosed(line) {
    return isChoiceStartLine(line);
  }

  function matchChoiceOpen(line) {
    const norm = String(line).trim().replace(/［/g, "[").replace(/］/g, "]");
    for (const prefix of CHOICE_OPEN_PREFIXES) {
      if (norm.startsWith(prefix)) {
        const openTag = prefix.slice(1);
        const re = new RegExp(`^\\[${escapeRegex(openTag)}${COLON_CLASS}\\s*(.*)$`);
        const m = norm.match(re);
        return { openTag, prompt: m ? m[1].trim() : "" };
      }
    }
    return null;
  }

  function matchInvalidChoicePrefix(norm) {
    const invalidPrefixes = ["[选择", "[选项", "[选择结束", "[Choice ", "[Choices "];
    for (const prefix of CHOICE_OPEN_PREFIXES) {
      const tag = prefix.slice(1);
      invalidPrefixes.push(`[${tag.slice(0, Math.max(1, tag.length - 1))}`);
    }
    for (const bad of invalidPrefixes) {
      if (norm.startsWith(bad) && !isChoiceStartLine(norm)) return true;
    }
    if (norm.startsWith("[选择") && !isChoiceStartLine(norm)) return true;
    if (norm.startsWith("[选项")) return true;
    if (norm.startsWith("[选择结束")) return true;
    return false;
  }

  function isIfBlockStartLine(line) {
    const norm = String(line).trim().replace(/［/g, "[").replace(/］/g, "]");
    return IF_BLOCK_OPEN_PREFIXES.some((prefix) => norm.startsWith(prefix));
  }

  function isIfBlockEndLine(line) {
    return String(line).trim().replace(/［/g, "[").replace(/］/g, "]") === getIfBlockCloseLine();
  }

  function matchIfBlockOpen(line) {
    const norm = String(line).trim().replace(/［/g, "[").replace(/］/g, "]");
    for (const prefix of IF_BLOCK_OPEN_PREFIXES) {
      if (norm.startsWith(prefix)) {
        const openTag = prefix.slice(1);
        const re = new RegExp(`^\\[${escapeRegex(openTag)}${COLON_CLASS}\\s*(.*)$`);
        const m = norm.match(re);
        return { openTag, expr: m ? m[1].trim() : "" };
      }
    }
    return null;
  }

  function matchIfBranchLine(line) {
    const norm = String(line).trim().replace(/［/g, "[").replace(/］/g, "]");
    const branchPrefix = getIfBlockBranchPrefix();
    const prefixRe = new RegExp(`^${escapeRegex(branchPrefix)}\\s+`);

    for (const elifTag of getIfBlockElifTags()) {
      const re = new RegExp(
        `^${escapeRegex(branchPrefix)}\\s*${escapeRegex(elifTag)}${COLON_CLASS}\\s*(.+)$`,
      );
      const m = norm.match(re);
      if (m) return { kind: "elif", expr: m[1].trim() };
    }

    for (const elseTag of getIfBlockElseTags()) {
      const re = new RegExp(`^${escapeRegex(branchPrefix)}\\s*${escapeRegex(elseTag)}\\s*$`);
      if (re.test(norm)) return { kind: "else", expr: null };
      const badElse = new RegExp(
        `^${escapeRegex(branchPrefix)}\\s*${escapeRegex(elseTag)}${COLON_CLASS}\\s*(.+)$`,
      );
      if (badElse.test(norm)) return { kind: "else", expr: "", invalidElseExpr: true };
    }

    if (prefixRe.test(norm)) return null;
    return null;
  }

  function matchInvalidIfBlockPrefix(norm) {
    const invalidPrefixes = ["[判断", "[如果", "[If ", "[条件"];
    for (const prefix of IF_BLOCK_OPEN_PREFIXES) {
      const tag = prefix.slice(1);
      invalidPrefixes.push(`[${tag.slice(0, Math.max(1, tag.length - 1))}`);
    }
    for (const bad of invalidPrefixes) {
      if (norm.startsWith(bad) && !isIfBlockStartLine(norm)) return true;
    }
    if (norm.startsWith("[如果") && !isIfBlockStartLine(norm)) return true;
    return false;
  }

  function isLoopBlockStartLine(line) {
    const norm = String(line).trim().replace(/［/g, "[").replace(/］/g, "]");
    return LOOP_BLOCK_OPEN_PREFIXES.some((prefix) => norm.startsWith(prefix));
  }

  function isLoopBlockEndLine(line) {
    return String(line).trim().replace(/［/g, "[").replace(/］/g, "]") === getLoopBlockCloseLine();
  }

  function matchLoopBlockOpen(line) {
    const norm = String(line).trim().replace(/［/g, "[").replace(/］/g, "]");
    for (const prefix of LOOP_BLOCK_OPEN_PREFIXES) {
      if (norm.startsWith(prefix)) {
        const openTag = prefix.slice(1);
        const re = new RegExp(`^\\[${escapeRegex(openTag)}${COLON_CLASS}\\s*(.*)$`);
        const m = norm.match(re);
        return { openTag, spec: m ? m[1].trim() : "" };
      }
    }
    return null;
  }

  function matchInvalidLoopBlockPrefix(norm) {
    const invalidPrefixes = ["[循环", "[Loop ", "[ループ"];
    for (const prefix of LOOP_BLOCK_OPEN_PREFIXES) {
      const tag = prefix.slice(1);
      invalidPrefixes.push(`[${tag.slice(0, Math.max(1, tag.length - 1))}`);
    }
    for (const bad of invalidPrefixes) {
      if (norm.startsWith(bad) && !isLoopBlockStartLine(norm)) return true;
    }
    return false;
  }

  function findDeclaredVariable(name, variables) {
    const key = String(name || "").trim();
    if (!key) return null;
    for (const item of Array.isArray(variables) ? variables : []) {
      const vName = String(item?.name ?? item).trim();
      if (vName === key) return item;
    }
    return null;
  }

  function parseVarBool(valueStr) {
    const raw = String(valueStr ?? "").trim().toLowerCase();
    if (raw === "true" || raw === "1" || raw === "是" || raw === "真") return true;
    if (raw === "false" || raw === "0" || raw === "否" || raw === "假") return false;
    return null;
  }

  function parseVarAssignment(compileType, norm, tag, lineNo, fail, ctx) {
    const arg = extractBracketArg(norm, tag);
    if (!arg) fail(formatCompilerMessage("varAssignParseFail", { line: norm }), lineNo);

    let name;
    let valueStr;
    const eqMatch = arg.match(/^(.+?)\s*=\s*(.+)$/);
    if (eqMatch) {
      name = eqMatch[1].trim();
      valueStr = eqMatch[2].trim();
    } else {
      const parts = arg.split(/\s+/);
      if (parts.length < 2) fail(formatCompilerMessage("varAssignParseFail", { line: norm }), lineNo);
      name = parts[0].trim();
      valueStr = parts.slice(1).join(" ").trim();
    }
    if (!name) fail(formatCompilerMessage("varAssignParseFail", { line: norm }), lineNo);

    const declaredVars = Array.isArray(ctx.variables) ? ctx.variables : [];
    const varDef = findDeclaredVariable(name, declaredVars);
    if (!varDef) {
      fail(formatCompilerMessage("varNameUnknown", { name }), lineNo);
    }
    const varType = String(varDef?.type || "").trim();

    if (compileType === "varAdd") {
      if (varType !== "int" && varType !== "double") {
        fail(formatCompilerMessage("varAddTypeInvalid", { name, type: varType || "?" }), lineNo);
      }
      const delta = Number(valueStr);
      if (!Number.isFinite(delta)) {
        fail(formatCompilerMessage("varValueInvalid", { name, value: valueStr }), lineNo);
      }
      return {
        type: "varAdd",
        name,
        delta: varType === "int" ? Math.trunc(delta) : delta,
      };
    }

    if (varType !== "bool" && varType !== "int" && varType !== "double") {
      fail(formatCompilerMessage("varSetTypeInvalid", { name, type: varType || "?" }), lineNo);
    }

    let value;
    if (!varType) {
      const boolVal = parseVarBool(valueStr);
      if (boolVal !== null) return { type: "varSet", name, value: boolVal };
      const n = Number(valueStr);
      if (!Number.isFinite(n)) {
        fail(formatCompilerMessage("varValueInvalid", { name, value: valueStr }), lineNo);
      }
      return { type: "varSet", name, value: n };
    }
    if (varType === "bool") {
      value = parseVarBool(valueStr);
      if (value === null) {
        fail(formatCompilerMessage("varValueInvalid", { name, value: valueStr }), lineNo);
      }
    } else if (varType === "int") {
      const n = Number(valueStr);
      if (!Number.isFinite(n)) {
        fail(formatCompilerMessage("varValueInvalid", { name, value: valueStr }), lineNo);
      }
      value = Math.trunc(n);
    } else {
      const n = Number(valueStr);
      if (!Number.isFinite(n)) {
        fail(formatCompilerMessage("varValueInvalid", { name, value: valueStr }), lineNo);
      }
      value = n;
    }

    return { type: "varSet", name, value };
  }

  function matchSceneLine(line) {
    const results = [];
    for (const [fieldId, re] of Object.entries(SCENE_FIELD_REGEX)) {
      if (!re) continue;
      const m = line.match(re);
      if (m) results.push({ fieldId, value: m[2].trim(), tag: m[1] });
    }
    return results;
  }

  function parseSceneNoteLine(line) {
    const norm = String(line)
      .trim()
      .replace(/^\uFEFF/, "")
      .replace(/［/g, "[")
      .replace(/］/g, "]");
    const m = norm.match(/^(.+?)[：:]\s*(.*)$/);
    if (!m) return null;
    const key = m[1].trim();
    if (!key) return null;
    return { key, value: m[2].trim() };
  }

  function findSceneFieldMeta(key, locale = activeLocale) {
    const pack = getLocalePack(locale);
    const fields = pack.scene?.fields || {};
    for (const field of Object.values(fields)) {
      for (const tag of field.tags || []) {
        if (tag === key) return field;
      }
    }
    return null;
  }

  function findBracketEntryByPrefix(norm) {
    for (const entry of BRACKET_TAG_ENTRIES) {
      if (norm.startsWith(`[${entry.tag}`)) return entry;
    }
    return null;
  }

  function extractBracketArg(line, tag) {
    const re = new RegExp(`^\\[${escapeRegex(tag)}${COLON_CLASS}\\s*(.+)\\]$`);
    const m = line.match(re);
    return m ? m[1].trim() : null;
  }

  function parseSpriteShow(line, lineNo, fail, ctx) {
    // — 后位置参数：表情 [UI动画名] [阻塞 时长 循环 停末帧]；动画名可用 - 跳过
    const showTags = collectCommandTags("spriteShow");
    const tagPart = showTags.map(escapeRegex).join("|");
    const re = new RegExp(
      `^\\[(${tagPart})${COLON_CLASS}\\s*(.+)\\s*—\\s*(.+)\\]$`,
    );
    const base = line.match(re);
    if (!base) fail(formatCompilerMessage("spriteShowParseFail", { line }), lineNo);

    let head = base[2].trim();
    const restTokens = base[3].trim().split(/\s+/).filter(Boolean);
    const expr = restTokens[0] || "";
    if (!expr) fail(formatCompilerMessage("spriteShowParseFail", { line }), lineNo);

    let char = head;
    let slot = null;

    const atMatch = head.match(/^(.+?)\s+@(.+)$/);
    if (atMatch) {
      char = atMatch[1].trim();
      slot = atMatch[2].trim();
    } else {
      const legacyRe = new RegExp(`^(.+?)\\s+(${LEGACY_SLOT_PATTERN})$`);
      const legacyMatch = head.match(legacyRe);
      if (legacyMatch) {
        char = legacyMatch[1].trim();
        slot = legacyMatch[2];
      }
    }

    const cmd = { type: "spriteShow", char, expr };
    if (slot) cmd.slot = slot;
    attachOptionalUiAnim(cmd, restTokens.slice(1).join(" "), lineNo, fail, ctx || {}, {
      preferredLayerId: preferredSpriteLayerId(ctx || {}, char),
      layerIdPrefix: "sprite-layer:",
    });
    return cmd;
  }

  function parseSpriteChange(line, lineNo, fail, ctx) {
    // — 后位置参数同立绘出现（无点位）：表情 [动画…] 
    const changeTags = collectCommandTags("spriteChange");
    const tagPart = changeTags.map(escapeRegex).join("|");
    const re = new RegExp(
      `^\\[(${tagPart})${COLON_CLASS}\\s*(.+?)\\s*—\\s*(.+)\\]$`,
    );
    const m = line.match(re);
    if (!m) fail(formatCompilerMessage("spriteChangeParseFail", { line }), lineNo);

    const char = m[2].trim();
    const restTokens = m[3].trim().split(/\s+/).filter(Boolean);
    const expr = restTokens[0] || "";
    if (!expr) fail(formatCompilerMessage("spriteChangeParseFail", { line }), lineNo);

    const cmd = { type: "spriteChange", char, expr };
    attachOptionalUiAnim(cmd, restTokens.slice(1).join(" "), lineNo, fail, ctx || {}, {
      preferredLayerId: preferredSpriteLayerId(ctx || {}, char),
      layerIdPrefix: "sprite-layer:",
    });
    return cmd;
  }

  function parseSpriteHide(norm, tag, lineNo, fail, ctx) {
    const arg = extractBracketArg(norm, tag);
    if (arg == null) fail(formatCompilerMessage("bracketParseFail", { tag, line: norm }), lineNo);
    const dash = getEmDash();
    const dashRe = new RegExp(`\\s*${escapeRegex(dash)}\\s*`);
    const parts = String(arg).trim().split(dashRe);
    const char = (parts[0] || "").trim();
    if (!char) fail(formatCompilerMessage("argNameEmpty", { tag }), lineNo);
    const animTail = parts.slice(1).join(dash).trim();
    const cmd = { type: "spriteHide", char };
    attachOptionalUiAnim(cmd, animTail, lineNo, fail, ctx || {}, {
      preferredLayerId: preferredSpriteLayerId(ctx || {}, char),
      layerIdPrefix: "sprite-layer:",
    });
    return cmd;
  }

  function parseImageShowHide(compileType, norm, tag, lineNo, fail, ctx) {
    const arg = extractBracketArg(norm, tag);
    if (arg == null) fail(formatCompilerMessage("bracketParseFail", { tag, line: norm }), lineNo);
    const dash = getEmDash();
    const dashRe = new RegExp(`\\s*${escapeRegex(dash)}\\s*`);
    const parts = String(arg).trim().split(dashRe);
    const desc = (parts[0] || "").trim();
    if (!desc) fail(formatCompilerMessage("argNameEmpty", { tag }), lineNo);
    const animTail = parts.slice(1).join(dash).trim();
    const cmd = { type: compileType, desc };
    attachOptionalUiAnim(cmd, animTail, lineNo, fail, ctx || {}, {
      preferredLayerId: preferredImageLayerId(ctx || {}, desc),
      layerIdPrefix: "image-layer:",
    });
    return cmd;
  }

  function parseWait(line, lineNo, fail) {
    const waitTags = collectCommandTags("wait");
    for (const tag of waitTags) {
      const re = new RegExp(`^\\[${escapeRegex(tag)}\\s*(\\d+)s\\]$`);
      const m = line.match(re);
      if (m) return { type: "wait", seconds: Number(m[1]) };
    }
    const generic = line.match(/^\[[^\]]+(\d+)s\]$/);
    if (generic && waitTags.some((tag) => line.startsWith(`[${tag}`))) {
      fail(formatCompilerMessage("waitParseFail", { line }), lineNo);
    }
    return null;
  }

  function parsePlayCommand(compileType, norm, lineNo, fail, ctx) {
    const playTags = collectCommandTags(compileType);
    const tagPart = playTags.map(escapeRegex).join("|");
    const scoreVarPart = SCORE_VAR_LABEL_PATTERN || "分数变量";
    const withVarRe = new RegExp(
      `^\\[(${tagPart})${COLON_CLASS}\\s*(.+?)\\s*—\\s*(?:${scoreVarPart})${COLON_CLASS}\\s*(.+?)\\]$`,
    );
    const simpleRe = new RegExp(`^\\[(${tagPart})${COLON_CLASS}\\s*(.+?)\\]$`);

    const typeByCompile = {
      playEmbed: "playEmbed",
      playEmbedStart: "playEmbedStart",
      playEmbedEnd: "playEmbedEnd",
    };
    const cmdType = typeByCompile[compileType];
    if (!cmdType) return null;

    let playId = "";
    let scoreVar = "";
    const withVar = norm.match(withVarRe);
    if (withVar) {
      playId = withVar[2].trim();
      scoreVar = withVar[3].trim();
    } else {
      const simple = norm.match(simpleRe);
      if (!simple) {
        fail(formatCompilerMessage("playEmbedParseFail", { line: norm }), lineNo);
      }
      playId = simple[2].trim();
    }

    if (!playId) {
      fail(formatCompilerMessage("argNameEmpty", { tag: playTags[0] || "玩法" }), lineNo);
    }

    const known = ctx.knownPlays || [];
    if (known.length && !known.includes(playId)) {
      fail(
        formatCompilerMessage("playEmbedUnknown", {
          playId,
          known: known.join(getCompilerListSeparator()),
        }),
        lineNo,
      );
    }

    const cmd = { type: cmdType, playId };
    if (scoreVar) {
      const declaredVars = Array.isArray(ctx.variables) ? ctx.variables : [];
      const varDef = findDeclaredVariable(scoreVar, declaredVars);
      if (!varDef) {
        fail(formatCompilerMessage("varNameUnknown", { name: scoreVar }), lineNo);
      }
      const scoreType = String(varDef?.type || "").trim();
      if (scoreType !== "int" && scoreType !== "double") {
        fail(
          formatCompilerMessage("varAddTypeInvalid", { name: scoreVar, type: scoreType || "?" }),
          lineNo,
        );
      }
      cmd.scoreVar = scoreVar;
    }
    return cmd;
  }

  function parsePlayEmbed(norm, lineNo, fail, ctx) {
    return parsePlayCommand("playEmbed", norm, lineNo, fail, ctx);
  }

  function parseExtensionCall(norm, lineNo, fail, ctx) {
    const tags = collectCommandTags("extensionCall");
    const tagPart = tags.map(escapeRegex).join("|");
    const argsLabelPart = EXTENSION_ARGS_LABEL_PATTERN || "参数";
    const withArgsRe = new RegExp(
      `^\\[(${tagPart})${COLON_CLASS}\\s*(.+?)\\s*—\\s*(?:${argsLabelPart})${COLON_CLASS}\\s*(.+?)\\]$`,
    );
    const simpleRe = new RegExp(`^\\[(${tagPart})${COLON_CLASS}\\s*(.+?)\\]$`);

    let commandId = "";
    let args = "";
    const withArgs = norm.match(withArgsRe);
    if (withArgs) {
      commandId = withArgs[2].trim();
      args = withArgs[3].trim();
    } else {
      const simple = norm.match(simpleRe);
      if (!simple) {
        fail(formatCompilerMessage("extensionCallParseFail", { line: norm }), lineNo);
      }
      commandId = simple[2].trim();
    }

    if (!commandId) {
      fail(formatCompilerMessage("argNameEmpty", { tag: tags[0] || "扩展" }), lineNo);
    }

    const known = ctx.knownExtensionCommands || [];
    if (known.length && !known.includes(commandId)) {
      fail(
        formatCompilerMessage("extensionCallUnknown", {
          commandId,
          known: known.join(getCompilerListSeparator()),
        }),
        lineNo,
      );
    }

    const cmd = { type: "extensionCall", commandId };
    if (args) cmd.args = args;
    return cmd;
  }

  function getEffectParamLabels(locale = activeLocale) {
    const pack = getLocalePack(locale);
    return {
      intensity: pack.sublabels?.effectIntensity?.tags || ["强度"],
      duration: pack.sublabels?.effectDuration?.tags || ["时长"],
      clear: pack.sublabels?.effectClear?.tags || ["关闭"],
    };
  }

  function isEffectClearName(name, locale = activeLocale) {
    const labels = getEffectParamLabels(locale);
    const trimmed = String(name || "").trim();
    return labels.clear.some((tag) => tag === trimmed);
  }

  function parseEffectNumberToken(token, slotLabel, lineNo, fail) {
    const trimmed = String(token || "").trim();
    if (!trimmed || trimmed === "-") return null;
    const match = trimmed.match(/^(\d+(?:\.\d+)?)(?:s)?$/i);
    if (!match) {
      fail(
        formatCompilerMessage("effectParamInvalid", {
          token: trimmed,
          slot: slotLabel,
          expected: slotLabel === "强度" ? "0~1 数值" : "秒数（如 0.6 或 0.6s）",
        }),
        lineNo,
      );
    }
    const value = Number(match[1]);
    if (!Number.isFinite(value) || value < 0) {
      fail(
        formatCompilerMessage("effectParamInvalid", {
          token: trimmed,
          slot: slotLabel,
          expected: slotLabel === "强度" ? "0~1 数值" : "秒数（如 0.6 或 0.6s）",
        }),
        lineNo,
      );
    }
    return value;
  }

  function parseEffectParams(paramStr, lineNo, fail) {
    const labels = getEffectParamLabels();
    const result = { intensity: null, duration: null };
    const parts = String(paramStr || "")
      .trim()
      .split(/\s*—\s*/)
      .map((part) => part.trim())
      .filter(Boolean);

    for (const part of parts) {
      let matched = false;

      for (const tag of labels.intensity) {
        const re = new RegExp(`^${escapeRegex(tag)}(?:${COLON_CLASS})?\\s*(.+)$`);
        const match = part.match(re);
        if (!match) continue;
        const value = parseEffectNumberToken(match[1], "强度", lineNo, fail);
        if (value != null && (value < 0 || value > 1)) {
          fail(
            formatCompilerMessage("effectParamInvalid", {
              token: match[1],
              slot: "强度",
              expected: "0~1 数值",
            }),
            lineNo,
          );
        }
        result.intensity = value;
        matched = true;
        break;
      }
      if (matched) continue;

      for (const tag of labels.duration) {
        const re = new RegExp(`^${escapeRegex(tag)}(?:${COLON_CLASS})?\\s*(.+)$`);
        const match = part.match(re);
        if (!match) continue;
        result.duration = parseEffectNumberToken(match[1], "时长", lineNo, fail);
        matched = true;
        break;
      }
      if (matched) continue;

      fail(formatCompilerMessage("effectParamUnknown", { token: part }), lineNo);
    }

    return result;
  }

  function parseEffect(norm, lineNo, fail, ctx) {
    const pack = getLocalePack(activeLocale);
    const cmdDef = (pack.commands || []).find((c) => c.compileType === "effect");
    const tags = cmdDef?.tags || ["画面效果"];
    const tag = tags.find((t) => norm.startsWith(`[${t}`));
    if (!tag) {
      fail(formatCompilerMessage("bracketParseFail", { tag: tags[0] || "画面效果", line: norm }), lineNo);
    }

    const tagEsc = escapeRegex(tag);
    const lineRe = new RegExp(`^\\[${tagEsc}${COLON_CLASS}\\s*(.+)\\]$`);
    const match = norm.match(lineRe);
    if (!match) {
      fail(formatCompilerMessage("effectParseFail", { line: norm }), lineNo);
    }

    const body = match[1].trim();
    if (!body) fail(formatCompilerMessage("argNameEmpty", { tag }), lineNo);

    const dashIndex = body.search(/\s*—\s*/);
    const name = (dashIndex >= 0 ? body.slice(0, dashIndex) : body).trim();
    const paramStr = dashIndex >= 0 ? body.slice(dashIndex).replace(/^\s*—\s*/, "") : "";
    if (!name) fail(formatCompilerMessage("argNameEmpty", { tag }), lineNo);

    const { intensity, duration } = parseEffectParams(paramStr, lineNo, fail);

    if (isEffectClearName(name)) {
      const cmd = { type: "effect", desc: name, clear: true };
      if (duration != null) cmd.duration = duration;
      return cmd;
    }

    const known = ctx.knownScreenEffects || [];
    const entry = known.find((item) => item.name === name);
    if (known.length && !entry) {
      fail(
        formatCompilerMessage("effectUnknown", {
          name,
          known: known.map((item) => item.name).join(getCompilerListSeparator()),
        }),
        lineNo,
      );
    }

    const cmd = { type: "effect", desc: name, effectId: entry?.id || "" };
    if (intensity != null) cmd.intensity = intensity;
    if (duration != null) cmd.duration = duration;
    return cmd;
  }

  /** 背景参数：转场名，或「转场名 0.6s」 */
  function parseBgDurationToken(token, lineNo, fail) {
    const match = String(token || "").trim().match(/^(\d+(?:\.\d+)?)\s*s$/i);
    if (!match) {
      fail(formatCompilerMessage("bgDurationInvalid", { token: String(token || "").trim() }), lineNo);
    }
    return Number(match[1]);
  }

  function parseBgParams(paramStr, lineNo, fail) {
    const raw = String(paramStr || "").trim();
    if (!raw) return { transition: null, duration: null };

    if (/^\d+(?:\.\d+)?\s*s$/i.test(raw)) {
      fail(formatCompilerMessage("bgDurationWithoutTransition", {}), lineNo);
    }

    const withDuration = raw.match(/^(.+?)\s+(\d+(?:\.\d+)?\s*s)\s*$/i);
    if (withDuration) {
      const transition = withDuration[1].trim();
      if (!transition) {
        fail(formatCompilerMessage("bgTransitionEmpty", {}), lineNo);
      }
      const duration = parseBgDurationToken(withDuration[2], lineNo, fail);
      return { transition, duration };
    }

    return { transition: raw, duration: null };
  }

  function parseBg(norm, lineNo, fail, ctx) {
    const pack = getLocalePack(activeLocale);
    const cmdDef = (pack.commands || []).find((c) => c.compileType === "bg");
    const tags = cmdDef?.tags || ["背景"];
    const tag = tags.find((t) => norm.startsWith(`[${t}`));
    if (!tag) {
      fail(formatCompilerMessage("bracketParseFail", { tag: tags[0] || "背景", line: norm }), lineNo);
    }

    const tagEsc = escapeRegex(tag);
    const lineRe = new RegExp(`^\\[${tagEsc}${COLON_CLASS}\\s*(.+)\\]$`);
    const match = norm.match(lineRe);
    if (!match) {
      fail(formatCompilerMessage("bracketParseFail", { tag, line: norm }), lineNo);
    }

    const body = match[1].trim();
    if (!body) fail(formatCompilerMessage("argNameEmpty", { tag }), lineNo);

    const dashIndex = body.search(/\s*—\s*/);
    const name = (dashIndex >= 0 ? body.slice(0, dashIndex) : body).trim();
    const paramStr = dashIndex >= 0 ? body.slice(dashIndex).replace(/^\s*—\s*/, "") : "";
    if (!name) fail(formatCompilerMessage("argNameEmpty", { tag }), lineNo);

    const { transition, duration } = parseBgParams(paramStr, lineNo, fail);
    const cmd = { type: "bg", desc: name };

    if (transition) {
      const known = ctx.knownTransitions || [];
      const entry = known.find((item) => item.name === transition);
      if (known.length && !entry) {
        fail(
          formatCompilerMessage("transitionUnknown", {
            name: transition,
            known: known.map((item) => item.name).join(getCompilerListSeparator()),
          }),
          lineNo,
        );
      }
      cmd.transition = transition;
      cmd.transitionId = entry?.id || "";
    }
    if (duration != null) cmd.transitionDuration = duration;
    return cmd;
  }

  /**
   * [视频播放：名称 — @vid_main true false]
   * ` — ` 后为位置参数（可省略，用 `-` 占位）：@层id、阻塞、循环；默认主视频层、阻塞、不循环。
   */
  function parseVideo(norm, lineNo, fail, ctx) {
    const pack = getLocalePack(activeLocale);
    const cmdDef = (pack.commands || []).find((c) => c.compileType === "video");
    const tags = cmdDef?.tags || ["视频播放"];
    const tag = tags.find((t) => norm.startsWith(`[${t}`));
    if (!tag) {
      fail(formatCompilerMessage("bracketParseFail", { tag: tags[0] || "视频播放", line: norm }), lineNo);
    }

    const tagEsc = escapeRegex(tag);
    const lineRe = new RegExp(`^\\[${tagEsc}${COLON_CLASS}\\s*(.+)\\]$`);
    const match = norm.match(lineRe);
    if (!match) {
      fail(formatCompilerMessage("videoPlayParseFail", { line: norm }), lineNo);
    }

    const body = match[1].trim();
    if (!body) fail(formatCompilerMessage("argNameEmpty", { tag }), lineNo);

    const dashIndex = body.search(/\s*—\s*/);
    const name = (dashIndex >= 0 ? body.slice(0, dashIndex) : body).trim();
    const paramStr = dashIndex >= 0 ? body.slice(dashIndex).replace(/^\s*—\s*/, "") : "";
    if (!name) fail(formatCompilerMessage("argNameEmpty", { tag }), lineNo);

    const cmd = {
      type: "video",
      desc: name,
      layerId: "",
      blocking: true,
      loop: false,
    };

    const tokens = String(paramStr || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    // 位置 1：@层id（与图层指令一致）
    if (tokens[0] !== undefined && tokens[0] !== "-") {
      const layerTok = tokens[0];
      if (!layerTok.startsWith("@")) {
        fail(
          formatCompilerMessage("videoPlayTokenInvalid", {
            token: layerTok,
            slot: "1",
            expected: "@层id（如 @vid_main）或 -",
          }),
          lineNo,
        );
      }
      const layerId = layerTok.slice(1).trim();
      if (!layerId) {
        fail(
          formatCompilerMessage("videoPlayTokenInvalid", {
            token: layerTok,
            slot: "1",
            expected: "@层id（如 @vid_main）或 -",
          }),
          lineNo,
        );
      }
      cmd.layerId = layerId;
    }

    // 位置 2：阻塞
    if (tokens[1] !== undefined && tokens[1] !== "-") {
      const lower = String(tokens[1]).trim().toLowerCase();
      if (lower === "true") cmd.blocking = true;
      else if (lower === "false") cmd.blocking = false;
      else {
        fail(
          formatCompilerMessage("videoPlayTokenInvalid", {
            token: tokens[1],
            slot: "2",
            expected: "true / false 或 -",
          }),
          lineNo,
        );
      }
    }

    // 位置 3：循环
    if (tokens[2] !== undefined && tokens[2] !== "-") {
      const lower = String(tokens[2]).trim().toLowerCase();
      if (lower === "true") cmd.loop = true;
      else if (lower === "false") cmd.loop = false;
      else {
        fail(
          formatCompilerMessage("videoPlayTokenInvalid", {
            token: tokens[2],
            slot: "3",
            expected: "true / false 或 -",
          }),
          lineNo,
        );
      }
    }

    return cmd;
  }

  /** [视频停止：vid_main] — 参数为层 id；空则停全部 */
  function parseVideoStop(norm, lineNo, fail) {
    const pack = getLocalePack(activeLocale);
    const cmdDef = (pack.commands || []).find((c) => c.compileType === "videoStop");
    const tags = cmdDef?.tags || ["视频停止"];
    const tag = tags.find((t) => norm.startsWith(`[${t}`));
    if (!tag) {
      fail(formatCompilerMessage("bracketParseFail", { tag: tags[0] || "视频停止", line: norm }), lineNo);
    }

    const arg = extractBracketArg(norm, tag);
    if (arg == null) {
      fail(formatCompilerMessage("bracketParseFail", { tag, line: norm }), lineNo);
    }
    return { type: "videoStop", layerId: String(arg || "").trim(), desc: String(arg || "").trim() };
  }

  function parseAnimationBoolToken(token, slotLabel, lineNo, fail) {
    const lower = String(token).trim().toLowerCase();
    if (lower === "true") return true;
    if (lower === "false") return false;
    fail(
      formatCompilerMessage("animationPlayTokenInvalid", {
        token,
        slot: slotLabel,
        expected: "true / false",
      }),
      lineNo,
    );
    return false;
  }

  function parseAnimationDurationToken(token, slotLabel, lineNo, fail) {
    const trimmed = String(token).trim();
    if (!trimmed || trimmed === "-") return null;
    const match = trimmed.match(/^(\d+(?:\.\d+)?)s$/i);
    if (!match) {
      fail(
        formatCompilerMessage("animationPlayTokenInvalid", {
          token: trimmed,
          slot: slotLabel,
          expected: "Ns（如 3s）",
        }),
        lineNo,
      );
    }
    const seconds = Number(match[1]);
    if (!Number.isFinite(seconds) || seconds <= 0) {
      fail(
        formatCompilerMessage("animationPlayTokenInvalid", {
          token: trimmed,
          slot: slotLabel,
          expected: "Ns（如 3s）",
        }),
        lineNo,
      );
    }
    return seconds;
  }

  function parseAnimationPlayParams(paramStr, lineNo, fail) {
    const slotDefs = [
      { key: "blocking", label: "1", parse: parseAnimationBoolToken, defaultValue: true },
      { key: "duration", label: "2", parse: parseAnimationDurationToken, defaultValue: null },
      { key: "loop", label: "3", parse: parseAnimationBoolToken, defaultValue: false },
      { key: "holdLastFrame", label: "4", parse: parseAnimationBoolToken, defaultValue: false },
    ];

    const result = {
      blocking: true,
      duration: null,
      loop: false,
      holdLastFrame: false,
    };

    const tokens = String(paramStr || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    for (let i = 0; i < slotDefs.length; i++) {
      const def = slotDefs[i];
      if (i >= tokens.length) break;
      const token = tokens[i];
      if (token === "-") continue;
      result[def.key] = def.parse(token, def.label, lineNo, fail);
    }

    return result;
  }

  const UI_ANIMATION_KIND = "uiLayer";

  function getEmDash() {
    const pack = getLocalePack(activeLocale);
    return pack?.punctuation?.emDash || "—";
  }

  /** 按图层取 UI 动画；layerIdPrefix 如 sprite-layer: / image-layer: */
  function findUiAnimEntries(ctx, animName, opts = {}) {
    const name = String(animName || "").trim();
    if (!name) return [];
    const prefix = opts.layerIdPrefix ? String(opts.layerIdPrefix) : "";
    const layerId = opts.layerId ? String(opts.layerId).trim() : "";
    return (ctx.knownAnimations || []).filter((item) => {
      if (item.kind !== UI_ANIMATION_KIND) return false;
      if (item.name !== name) return false;
      if (item.targetScreenId && item.targetScreenId !== "game") return false;
      const tid = String(item.targetLayerId || "");
      if (layerId && tid !== layerId) return false;
      if (prefix && !tid.startsWith(prefix)) return false;
      return true;
    });
  }

  /**
   * 解析「动画名 [阻塞 时长 循环 停末帧]」并挂到指令上。
   * opts.preferredLayerId / layerIdPrefix 用于缩小候选。
   */
  function attachOptionalUiAnim(cmd, animTail, lineNo, fail, ctx, opts = {}) {
    const raw = String(animTail || "").trim();
    if (!raw) return cmd;

    const tokens = raw.split(/\s+/).filter(Boolean);
    const animName = tokens[0] || "";
    // `-` 占位：跳过动画，仍允许后面写阻塞/时长等（与动画指令一致）
    if (!animName || animName === "-") return cmd;
    const paramStr = tokens.slice(1).join(" ");
    const params = parseAnimationPlayParams(paramStr, lineNo, fail);

    let candidates = [];
    if (opts.preferredLayerId) {
      candidates = findUiAnimEntries(ctx, animName, { layerId: opts.preferredLayerId });
    }
    if (!candidates.length && opts.layerIdPrefix) {
      candidates = findUiAnimEntries(ctx, animName, {
        layerIdPrefix: opts.layerIdPrefix,
      });
    }
    if (!candidates.length) {
      candidates = findUiAnimEntries(ctx, animName, {});
    }

    const known = ctx.knownAnimations || [];
    const anyUi = known.some((i) => i.kind === UI_ANIMATION_KIND);
    if (anyUi && !candidates.length) {
      fail(
        formatCompilerMessage("attachedUiAnimUnknown", {
          name: animName,
          known: known
            .filter((i) => i.kind === UI_ANIMATION_KIND)
            .map((i) => i.name)
            .filter((v, i, a) => a.indexOf(v) === i)
            .join(getCompilerListSeparator()),
        }),
        lineNo,
      );
    }
    if (candidates.length > 1) {
      const layers = candidates.map((c) => c.targetLayerId).join(getCompilerListSeparator());
      fail(
        formatCompilerMessage("attachedUiAnimAmbiguous", {
          name: animName,
          layers,
        }),
        lineNo,
      );
    }

    const entry = candidates[0] || null;
    cmd.uiAnimName = animName;
    cmd.uiAnimId = entry?.id || "";
    cmd.uiAnimLayerId = entry?.targetLayerId || opts.preferredLayerId || "";
    cmd.uiAnimBlocking = params.blocking;
    cmd.uiAnimLoop = params.loop;
    cmd.uiAnimDuration = params.duration;
    cmd.uiAnimHoldLastFrame = params.holdLastFrame;
    return cmd;
  }

  function preferredSpriteLayerId(ctx, character) {
    const ch = String(character || "").trim();
    if (!ch) return "";
    const layers = ctx.knownLayers || [];
    // 图层显示名常为「立绘：角色·表情」或含角色名；优先 id 前缀匹配角色绑定层需运行时
    const hits = layers.filter(
      (item) =>
        String(item.id || "").startsWith("sprite-layer:") &&
        String(item.name || "").includes(ch),
    );
    if (hits.length === 1) return hits[0].id;
    return "";
  }

  function preferredImageLayerId(ctx, assetName) {
    const name = String(assetName || "").trim();
    if (!name) return "";
    const layers = ctx.knownLayers || [];
    const hits = layers.filter((item) => {
      if (!String(item.id || "").startsWith("image-layer:")) return false;
      const label = String(item.name || "");
      return label === name || label.endsWith(name) || label.includes(name);
    });
    if (hits.length === 1) return hits[0].id;
    // 精确：标签常为「图片：装饰框」
    const exact = layers.find(
      (item) =>
        String(item.id || "").startsWith("image-layer:") &&
        (String(item.name || "") === name ||
          String(item.name || "").endsWith(`：${name}`) ||
          String(item.name || "").endsWith(`:${name}`)),
    );
    return exact?.id || "";
  }

  function fullscreenAnimations(ctx) {
    return (ctx.knownAnimations || []).filter(
      (item) => !item.kind || item.kind === "fullscreen",
    );
  }

  function sceneCameraAnimations(ctx) {
    return (ctx.knownAnimations || []).filter(
      (item) => item.kind === "sceneCamera",
    );
  }

  function uiAnimationsForLayer(ctx, layerId) {
    const id = String(layerId || "").trim();
    return (ctx.knownAnimations || []).filter(
      (item) =>
        item.kind === UI_ANIMATION_KIND &&
        item.targetLayerId === id &&
        (!item.targetScreenId || item.targetScreenId === "game"),
    );
  }

  function resolveUiAnimationTarget(body, lineNo, fail, ctx, unknownKey) {
    const layerMatch = String(body || "").trim().match(/^@(\S+)\s+(.+)$/);
    if (!layerMatch) {
      fail(formatCompilerMessage("uiAnimationPlayParseFail", { line: body }), lineNo);
    }
    const layerName = layerMatch[1].trim();
    const animName = layerMatch[2].trim();
    if (!layerName || !animName) {
      fail(formatCompilerMessage("uiAnimationPlayParseFail", { line: body }), lineNo);
    }

    const knownLayers = ctx.knownLayers || [];
    const layerHits = knownLayers.filter((item) => item.name === layerName);
    if (knownLayers.length && !layerHits.length) {
      fail(
        formatCompilerMessage("layerUnknown", {
          name: layerName,
          known: knownLayers.map((item) => item.name).join(getCompilerListSeparator()),
        }),
        lineNo,
      );
    }
    if (layerHits.length > 1) {
      fail(formatCompilerMessage("layerNameAmbiguous", { name: layerName }), lineNo);
    }
    const layerId = layerHits[0]?.id || "";

    const candidates = uiAnimationsForLayer(ctx, layerId);
    const entry = candidates.find((item) => item.name === animName);
    if (candidates.length && !entry) {
      fail(
        formatCompilerMessage(unknownKey || "uiAnimationPlayUnknown", {
          name: animName,
          layer: layerName,
          known: candidates.map((item) => item.name).join(getCompilerListSeparator()),
        }),
        lineNo,
      );
    }
    if (entry && entry.targetLayerId && layerId && entry.targetLayerId !== layerId) {
      fail(
        formatCompilerMessage("uiAnimationLayerMismatch", {
          name: animName,
          layer: layerName,
        }),
        lineNo,
      );
    }

    return {
      layerName,
      layerId,
      animName,
      entry,
    };
  }

  function parseUiAnimationPlay(norm, lineNo, fail, ctx) {
    const pack = getLocalePack(activeLocale);
    const cmdDef = (pack.commands || []).find((c) => c.compileType === "uiAnimationPlay");
    const tags = cmdDef?.tags || ["UI动画播放"];
    const tag = tags.find((t) => norm.startsWith(`[${t}`));
    if (!tag) {
      fail(formatCompilerMessage("bracketParseFail", { tag: tags[0] || "UI动画播放", line: norm }), lineNo);
    }

    const tagEsc = escapeRegex(tag);
    const lineRe = new RegExp(`^\\[${tagEsc}${COLON_CLASS}\\s*(.+)\\]$`);
    const match = norm.match(lineRe);
    if (!match) {
      fail(formatCompilerMessage("uiAnimationPlayParseFail", { line: norm }), lineNo);
    }

    const body = match[1].trim();
    if (!body) fail(formatCompilerMessage("argNameEmpty", { tag }), lineNo);

    const dashIndex = body.search(/\s*—\s*/);
    const head = (dashIndex >= 0 ? body.slice(0, dashIndex) : body).trim();
    const paramStr = dashIndex >= 0 ? body.slice(dashIndex).replace(/^\s*—\s*/, "") : "";
    const { layerName, layerId, animName, entry } = resolveUiAnimationTarget(head, lineNo, fail, ctx);

    const { blocking, loop, duration, holdLastFrame } = parseAnimationPlayParams(
      paramStr,
      lineNo,
      fail,
    );

    const cmd = {
      type: "uiAnimationPlay",
      desc: animName,
      layerName,
      layerId,
      animId: entry?.id || "",
      blocking,
    };
    if (duration != null) cmd.duration = duration;
    if (loop) cmd.loop = true;
    if (holdLastFrame) cmd.holdLastFrame = true;
    return cmd;
  }

  function parseUiAnimationStop(norm, lineNo, fail, ctx) {
    const pack = getLocalePack(activeLocale);
    const cmdDef = (pack.commands || []).find((c) => c.compileType === "uiAnimationStop");
    const tags = cmdDef?.tags || ["UI动画停止"];
    const tag = tags.find((t) => norm.startsWith(`[${t}`));
    if (!tag) {
      fail(formatCompilerMessage("bracketParseFail", { tag: tags[0] || "UI动画停止", line: norm }), lineNo);
    }

    const tagEsc = escapeRegex(tag);
    const lineRe = new RegExp(`^\\[${tagEsc}${COLON_CLASS}\\s*(.+)\\]$`);
    const match = norm.match(lineRe);
    if (!match) {
      fail(formatCompilerMessage("uiAnimationPlayParseFail", { line: norm }), lineNo);
    }

    const body = match[1].trim();
    if (!body) fail(formatCompilerMessage("argNameEmpty", { tag }), lineNo);
    const { layerName, layerId, animName, entry } = resolveUiAnimationTarget(
      body,
      lineNo,
      fail,
      ctx,
      "uiAnimationStopUnknown",
    );
    return {
      type: "uiAnimationStop",
      desc: animName,
      layerName,
      layerId,
      animId: entry?.id || "",
    };
  }

  function parseAnimationPlay(norm, lineNo, fail, ctx) {
    const pack = getLocalePack(activeLocale);
    const cmdDef = (pack.commands || []).find((c) => c.compileType === "animationPlay");
    const tags = cmdDef?.tags || ["动画播放"];
    const tag = tags.find((t) => norm.startsWith(`[${t}`));
    if (!tag) {
      fail(formatCompilerMessage("bracketParseFail", { tag: tags[0] || "动画播放", line: norm }), lineNo);
    }

    const tagEsc = escapeRegex(tag);
    const lineRe = new RegExp(`^\\[${tagEsc}${COLON_CLASS}\\s*(.+)\\]$`);
    const match = norm.match(lineRe);
    if (!match) {
      fail(formatCompilerMessage("animationPlayParseFail", { line: norm }), lineNo);
    }

    const body = match[1].trim();
    if (!body) fail(formatCompilerMessage("argNameEmpty", { tag }), lineNo);

    const dashIndex = body.search(/\s*—\s*/);
    const name = (dashIndex >= 0 ? body.slice(0, dashIndex) : body).trim();
    const paramStr = dashIndex >= 0 ? body.slice(dashIndex).replace(/^\s*—\s*/, "") : "";

    if (!name) fail(formatCompilerMessage("argNameEmpty", { tag }), lineNo);

    const { blocking, loop, duration, holdLastFrame } = parseAnimationPlayParams(
      paramStr,
      lineNo,
      fail,
    );

    const known = fullscreenAnimations(ctx);
    const entry = known.find((item) => item.name === name);
    if (known.length && !entry) {
      fail(
        formatCompilerMessage("animationPlayUnknown", {
          name,
          known: known.map((item) => item.name).join(getCompilerListSeparator()),
        }),
        lineNo,
      );
    }

    const cmd = { type: "animationPlay", desc: name, animId: entry?.id || "", blocking };
    if (duration != null) cmd.duration = duration;
    if (loop) cmd.loop = true;
    if (holdLastFrame) cmd.holdLastFrame = true;
    return cmd;
  }

  function resolveAnimationEntry(name, lineNo, fail, ctx, unknownKey) {
    const trimmed = String(name || "").trim();
    if (!trimmed) {
      fail(formatCompilerMessage("argNameEmpty", { tag: "动画" }), lineNo);
    }
    const known = ctx.knownAnimations || [];
    const entry = known.find((item) => item.name === trimmed);
    if (known.length && !entry) {
      fail(
        formatCompilerMessage(unknownKey || "animationPlayUnknown", {
          name: trimmed,
          known: known.map((item) => item.name).join(getCompilerListSeparator()),
        }),
        lineNo,
      );
    }
    return { name: trimmed, entry };
  }

  function parseAnimationStop(norm, lineNo, fail, ctx) {
    const pack = getLocalePack(activeLocale);
    const cmdDef = (pack.commands || []).find((c) => c.compileType === "animationStop");
    const tags = cmdDef?.tags || ["动画停止"];
    const tag = tags.find((t) => norm.startsWith(`[${t}`));
    if (!tag) {
      fail(formatCompilerMessage("bracketParseFail", { tag: tags[0] || "动画停止", line: norm }), lineNo);
    }
    const arg = extractBracketArg(norm, tag);
    if (!arg) fail(formatCompilerMessage("argNameEmpty", { tag }), lineNo);
    const { name, entry } = resolveAnimationEntry(arg, lineNo, fail, ctx, "animationStopUnknown");
    return { type: "animationStop", desc: name, animId: entry?.id || "" };
  }

  function parseSceneCameraPlay(norm, lineNo, fail, ctx) {
    const pack = getLocalePack(activeLocale);
    const cmdDef = (pack.commands || []).find((c) => c.compileType === "sceneCameraPlay");
    const tags = cmdDef?.tags || ["镜头动画播放"];
    const tag = tags.find((t) => norm.startsWith(`[${t}`));
    if (!tag) {
      fail(formatCompilerMessage("bracketParseFail", { tag: tags[0] || "镜头动画播放", line: norm }), lineNo);
    }

    const tagEsc = escapeRegex(tag);
    const lineRe = new RegExp(`^\\[${tagEsc}${COLON_CLASS}\\s*(.+)\\]$`);
    const match = norm.match(lineRe);
    if (!match) {
      fail(formatCompilerMessage("sceneCameraPlayParseFail", { line: norm }), lineNo);
    }

    const body = match[1].trim();
    if (!body) fail(formatCompilerMessage("argNameEmpty", { tag }), lineNo);

    const dashIndex = body.search(/\s*—\s*/);
    const name = (dashIndex >= 0 ? body.slice(0, dashIndex) : body).trim();
    const paramStr = dashIndex >= 0 ? body.slice(dashIndex).replace(/^\s*—\s*/, "") : "";

    if (!name) fail(formatCompilerMessage("argNameEmpty", { tag }), lineNo);

    const { blocking, loop, duration, holdLastFrame } = parseAnimationPlayParams(
      paramStr,
      lineNo,
      fail,
    );

    const known = sceneCameraAnimations(ctx);
    const entry = known.find((item) => item.name === name);
    if (known.length && !entry) {
      fail(
        formatCompilerMessage("sceneCameraPlayUnknown", {
          name,
          known: known.map((item) => item.name).join(getCompilerListSeparator()),
        }),
        lineNo,
      );
    }

    // 第 5 槽：fromCurrent（从当前镜头姿态接戏）
    let fromCurrent = false;
    const extraTokens = String(paramStr || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (extraTokens.length >= 5) {
      const token = extraTokens[4];
      if (token !== "-") {
        fromCurrent = parseAnimationBoolToken(token, "5", lineNo, fail);
      }
    }

    const cmd = { type: "sceneCameraPlay", desc: name, animId: entry?.id || "", blocking };
    if (duration != null) cmd.duration = duration;
    if (loop) cmd.loop = true;
    if (holdLastFrame) cmd.holdLastFrame = true;
    if (fromCurrent) cmd.fromCurrent = true;
    return cmd;
  }

  function parseSceneCameraStop(norm, lineNo, fail, ctx) {
    const pack = getLocalePack(activeLocale);
    const cmdDef = (pack.commands || []).find((c) => c.compileType === "sceneCameraStop");
    const tags = cmdDef?.tags || ["镜头动画停止"];
    const tag = tags.find((t) => norm.startsWith(`[${t}`));
    if (!tag) {
      fail(formatCompilerMessage("bracketParseFail", { tag: tags[0] || "镜头动画停止", line: norm }), lineNo);
    }
    const arg = extractBracketArg(norm, tag);
    if (!arg) fail(formatCompilerMessage("argNameEmpty", { tag }), lineNo);
    const known = sceneCameraAnimations(ctx);
    const entry = known.find((item) => item.name === arg);
    if (known.length && !entry) {
      fail(
        formatCompilerMessage("sceneCameraStopUnknown", {
          name: arg,
          known: known.map((item) => item.name).join(getCompilerListSeparator()),
        }),
        lineNo,
      );
    }
    return { type: "sceneCameraStop", desc: arg, animId: entry?.id || "" };
  }

  function parseParallaxSet(norm, lineNo, fail) {
    const pack = getLocalePack(activeLocale);
    const cmdDef = (pack.commands || []).find((c) => c.compileType === "parallaxSet");
    const tags = cmdDef?.tags || ["视差"];
    const tag = tags.find((t) => norm.startsWith(`[${t}`));
    if (!tag) {
      fail(formatCompilerMessage("bracketParseFail", { tag: tags[0] || "视差", line: norm }), lineNo);
    }
    const arg = extractBracketArg(norm, tag);
    if (!arg) fail(formatCompilerMessage("argNameEmpty", { tag }), lineNo);
    const token = String(arg).trim();
    const onWords = new Set(
      (cmdDef?.onValues || ["开", "开启", "on", "true", "1"]).map((s) => String(s).toLowerCase()),
    );
    const offWords = new Set(
      (cmdDef?.offValues || ["关", "关闭", "off", "false", "0"]).map((s) => String(s).toLowerCase()),
    );
    const lower = token.toLowerCase();
    let enabled = null;
    if (onWords.has(lower) || onWords.has(token)) enabled = true;
    else if (offWords.has(lower) || offWords.has(token)) enabled = false;
    if (enabled == null) {
      fail(formatCompilerMessage("parallaxSetParseFail", { line: norm }), lineNo);
    }
    return { type: "parallaxSet", enabled };
  }

  function parseLayerCommand(compileType, norm, lineNo, fail, ctx) {
    const pack = getLocalePack(activeLocale);
    const cmdDef = (pack.commands || []).find((c) => c.compileType === compileType);
    const tags = cmdDef?.tags || (compileType === "layerHide" ? ["图层隐藏"] : ["图层显示"]);
    const tag = tags.find((t) => norm.startsWith(`[${t}`));
    if (!tag) {
      fail(formatCompilerMessage("bracketParseFail", { tag: tags[0] || "图层", line: norm }), lineNo);
    }

    const arg = extractBracketArg(norm, tag);
    if (!arg) fail(formatCompilerMessage("argNameEmpty", { tag }), lineNo);

    const known = ctx.knownLayers || [];
    const matches = known.filter((item) => item.name === arg);
    if (known.length && !matches.length) {
      fail(
        formatCompilerMessage("layerUnknown", {
          name: arg,
          known: known.map((item) => item.name).join(getCompilerListSeparator()),
        }),
        lineNo,
      );
    }
    if (matches.length > 1) {
      fail(formatCompilerMessage("layerNameAmbiguous", { name: arg }), lineNo);
    }

    return { type: compileType, desc: arg, layerId: matches[0]?.id || "" };
  }

  function parseDialogueOptionalFields(tail) {
    const result = {};
    const parts = String(tail || "")
      .split(/\s*—\s*/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (!parts.length) return result;

    const voicePattern = new RegExp(
      `^(?:${VOICE_LABEL_PATTERN})${COLON_CLASS}\\s*(.+)$`,
    );

    for (const part of parts) {
      const voiceMatch = part.match(voicePattern);
      if (voiceMatch) {
        result.voice = voiceMatch[1].trim();
      }
    }
    return result;
  }

  function buildSayCommand(speaker, text, tail) {
    const cmd = { type: "say", speaker, text };
    const optional = parseDialogueOptionalFields(tail);
    if (optional.voice) cmd.voice = optional.voice;
    return cmd;
  }

  function parseDialogue(line) {
    const norm = String(line).trim();
    const curly = norm.match(/^(.+?)[：:]\s*「(.+?)」\s*(.*)$/s);
    if (curly) {
      return buildSayCommand(curly[1].trim(), curly[2].trim(), curly[3]);
    }
    const straight = norm.match(/^(.+?):\s*"(.+?)"\s*(.*)$/s);
    if (straight) {
      return buildSayCommand(straight[1].trim(), straight[2].trim(), straight[3]);
    }
    return null;
  }

  function matchDeprecated(norm) {
    for (const loc of SUPPORTED_LOCALES) {
      for (const item of LOCALE_DATA[loc].deprecated || []) {
        for (const tag of item.tags || []) {
          if (item.partialMatch) {
            if (norm.startsWith(`[${tag}`)) return item;
          } else if (norm.startsWith(`[${tag}`)) {
            return item;
          }
        }
      }
    }
    return null;
  }

  function parseBracketLine(line, ctx, fail) {
    const norm = line.trim().replace(/［/g, "[").replace(/］/g, "]");
    const lineNo = ctx.lineNo;

    const entry = findBracketEntryByPrefix(norm);
    if (!entry) {
      // 须在废弃语法检测之前：如「钥匙」partialMatch 会误伤 [钥匙获得/移除：]
      const deprecated = matchDeprecated(norm);
      if (deprecated) fail(resolveDeprecatedMessage(deprecated), lineNo);
      return null;
    }

    const { compileType, tag } = entry;

    if (compileType === "bgmStop") {
      if (
        norm === `[${tag}]` ||
        norm === `[${tag}：]` ||
        norm === `[${tag}:]`
      ) {
        return { type: "bgmStop" };
      }
    }

    if (compileType === "bgm") {
      const arg = extractBracketArg(norm, tag);
      if (arg != null) return { type: "bgm", desc: arg };
    }

    if (compileType === "spriteShow") {
      return parseSpriteShow(norm, lineNo, fail, ctx);
    }

    if (compileType === "spriteChange") {
      return parseSpriteChange(norm, lineNo, fail, ctx);
    }

    if (compileType === "wait") {
      const cmd = parseWait(norm, lineNo, fail);
      if (cmd) return cmd;
      fail(formatCompilerMessage("waitParseFail", { line: norm }), lineNo);
    }

    if (compileType === "jumpChapter") {
      const chapter = extractBracketArg(norm, tag);
      if (!chapter) fail(formatCompilerMessage("argNameEmpty", { tag }), lineNo);
      const known = ctx.knownScripts || [];
      if (known.length && !known.includes(chapter)) {
        fail(
          formatCompilerMessage("jumpChapterUnknown", {
            chapter,
            known: known.join(getCompilerListSeparator()),
          }),
          lineNo,
        );
      }
      return { type: "jumpChapter", chapter };
    }

    if (compileType === "playEmbed") {
      return parsePlayEmbed(norm, lineNo, fail, ctx);
    }

    if (compileType === "extensionCall") {
      return parseExtensionCall(norm, lineNo, fail, ctx);
    }

    if (compileType === "effect") {
      return parseEffect(norm, lineNo, fail, ctx);
    }

    if (compileType === "bg") {
      return parseBg(norm, lineNo, fail, ctx);
    }

    if (compileType === "video") {
      return parseVideo(norm, lineNo, fail, ctx);
    }

    if (compileType === "videoStop") {
      return parseVideoStop(norm, lineNo, fail);
    }

    if (compileType === "animationPlay") {
      return parseAnimationPlay(norm, lineNo, fail, ctx);
    }

    if (compileType === "animationStop") {
      return parseAnimationStop(norm, lineNo, fail, ctx);
    }

    if (compileType === "uiAnimationPlay") {
      return parseUiAnimationPlay(norm, lineNo, fail, ctx);
    }

    if (compileType === "uiAnimationStop") {
      return parseUiAnimationStop(norm, lineNo, fail, ctx);
    }

    if (compileType === "sceneCameraPlay") {
      return parseSceneCameraPlay(norm, lineNo, fail, ctx);
    }

    if (compileType === "sceneCameraStop") {
      return parseSceneCameraStop(norm, lineNo, fail, ctx);
    }

    if (compileType === "parallaxSet") {
      return parseParallaxSet(norm, lineNo, fail);
    }

    if (compileType === "layerHide" || compileType === "layerShow") {
      return parseLayerCommand(compileType, norm, lineNo, fail, ctx);
    }

    if (compileType === "playEmbedStart" || compileType === "playEmbedEnd") {
      return parsePlayCommand(compileType, norm, lineNo, fail, ctx);
    }

    if (compileType === "keySet" || compileType === "keyRemove") {
      const key = extractBracketArg(norm, tag);
      if (!key) fail(formatCompilerMessage("keyNameEmpty"), lineNo);
      if (!/^[\w\u4e00-\u9fff][\w\u4e00-\u9fff\-]*$/.test(key)) {
        fail(formatCompilerMessage("keyNameInvalid", { key }), lineNo);
      }
      // 与 varSet/varAdd 一致：项目已声明变量时，钥匙名须在变量表中且类型为 key
      const declaredVars = Array.isArray(ctx.variables) ? ctx.variables : [];
      const varDef = findDeclaredVariable(key, declaredVars);
      if (!varDef) {
        fail(formatCompilerMessage("varNameUnknown", { name: key }), lineNo);
      }
      const varType = String(varDef?.type || "").trim();
      if (varType !== "key") {
        fail(formatCompilerMessage("keyNameTypeInvalid", { name: key, type: varType || "?" }), lineNo);
      }
      return { type: compileType, key };
    }

    if (compileType === "loopBreak") {
      if (
        norm === `[${tag}]` ||
        norm === `[${tag}：]` ||
        norm === `[${tag}:]`
      ) {
        return { type: "loopBreak" };
      }
    }

    if (compileType === "varSet" || compileType === "varAdd") {
      return parseVarAssignment(compileType, norm, tag, lineNo, fail, ctx);
    }

    if (compileType === "bgmStop" && norm.startsWith(`[${tag}`)) {
      return { type: "bgmStop" };
    }

    const argTypes = new Set([
      "imageShow",
      "imageHide",
      "spriteHide",
      "se",
      "seStop",
    ]);
    if (argTypes.has(compileType)) {
      if (compileType === "spriteHide") {
        return parseSpriteHide(norm, tag, lineNo, fail, ctx);
      }
      if (compileType === "imageShow" || compileType === "imageHide") {
        return parseImageShowHide(compileType, norm, tag, lineNo, fail, ctx);
      }
      const arg = extractBracketArg(norm, tag);
      if (arg == null) fail(formatCompilerMessage("bracketParseFail", { tag, line: norm }), lineNo);
      if (compileType === "seStop") return { type: "seStop", target: arg };
      if (compileType === "se") return { type: "se", desc: arg };
    }

    fail(formatCompilerMessage("bracketParseFail", { tag, line: norm }), lineNo);
    return null;
  }

  function fillTemplate(template, ctx) {
    return String(template)
      .replace(/\{\{scriptName\}\}/g, ctx.scriptName || "")
      .replace(/\{\{scriptA\}\}/g, ctx.scriptA || "")
      .replace(/\{\{scriptB\}\}/g, ctx.scriptB || "")
      .replace(/\{character\}/g, ctx.character || "角色名")
      .replace(/\{expression\}/g, ctx.expression || "普通")
      .replace(/\{chapter\}/g, ctx.chapter || "")
      .replace(/\{speaker\}/g, ctx.speaker || "角色名")
      .replace(/\{text\}/g, ctx.text || "")
      .replace(/\{sceneCamera\}/g, ctx.sceneCamera || "镜头动画名");
  }

  function getInsertTemplates(locale = activeLocale, ctx = {}) {
    const pack = getLocalePack(locale);
    const scene = pack.scene?.insertTemplates || {};
    const dialogue = pack.dialogue || {};
    const choice = pack.choice || {};
    const commands = Object.fromEntries((pack.commands || []).map((c) => [c.id, c]));

    const character = ctx.character || "";
    const expression = ctx.expression || "";
    const scriptA = ctx.scriptA || "剧本名";
    const scriptB = ctx.scriptB || "剧本名";
    const chapter = ctx.chapter || "";

    const sayTpl = dialogue.insertTemplate || `${character}：「」`;
    const sayFilled = fillTemplate(sayTpl, { ...ctx, speaker: character });

    return {
      scene: scene.scene || "",
      step: "\n",
      say: () => sayFilled,
      spriteShow: () =>
        fillTemplate(
          commands.spriteShow?.insertTemplate || commands.spriteShow?.template || "",
          { character, expression },
        ),
      spriteChange: () =>
        fillTemplate(
          commands.spriteChange?.insertTemplate || commands.spriteChange?.template || "",
          { character, expression },
        ),
      spriteHide: () =>
        fillTemplate(commands.spriteHide?.insertTemplate || commands.spriteHide?.template || "", {
          character,
        }),
      bg: commands.bg?.template || "[背景：]",
      imageShow: commands.imageShow?.template || "[图片打开：]",
      imageHide: commands.imageHide?.template || "[图片关闭：]",
      video: commands.video?.template || "[视频播放：]",
      videoStop: commands.videoStop?.template || "[视频停止：]",
      animationPlay: commands.animationPlay?.insertTemplate || commands.animationPlay?.template || "[动画播放：]",
      animationStop: commands.animationStop?.template || "[动画停止：]",
      uiAnimationPlay: commands.uiAnimationPlay?.insertTemplate || commands.uiAnimationPlay?.template || "[UI动画播放：]",
      uiAnimationStop: commands.uiAnimationStop?.insertTemplate || commands.uiAnimationStop?.template || "[UI动画停止：]",
      sceneCameraPlay: () =>
        fillTemplate(
          commands.sceneCameraPlay?.insertTemplate ||
            commands.sceneCameraPlay?.template ||
            "[镜头动画播放：]",
          ctx,
        ),
      sceneCameraStop: () =>
        fillTemplate(
          commands.sceneCameraStop?.insertTemplate ||
            commands.sceneCameraStop?.template ||
            "[镜头动画停止：]",
          ctx,
        ),
      layerHide: commands.layerHide?.template || "[图层隐藏：]",
      layerShow: commands.layerShow?.template || "[图层显示：]",
      bgm: commands.bgm?.template || "[BGM：]",
      bgmStop: commands.bgmStop?.template || "[BGM关闭]",
      se: commands.se?.template || "[音效：]",
      seStop: commands.seStop?.template || "[音效停止：]",
      wait: commands.wait?.template || "[停顿1s]",
      effect: commands.effect?.template || "[画面效果：]",
      choice: () =>
        fillTemplate(choice.insertTemplate || "", { scriptA, scriptB }),
      ifBlock: () => fillTemplate(pack.ifBlock?.insertTemplate || pack.ifBlock?.template || "", {}),
      loopBlock: () => fillTemplate(pack.loopBlock?.insertTemplate || pack.loopBlock?.template || "", {}),
      loopBreak: commands.loopBreak?.template || "[跳出循环]",
      varSet: commands.varSet?.template || "[变量赋值：]",
      varAdd: commands.varAdd?.template || "[变量增加：]",
      jumpScript: () =>
        fillTemplate(commands.jumpChapter?.insertTemplate || commands.jumpChapter?.template || "", {
          chapter,
        }),
      keySet: commands.keySet?.template || "[钥匙获得：]",
      keyRemove: commands.keyRemove?.template || "[钥匙移除：]",
    };
  }

  function newScriptTemplate(scriptName, locale = activeLocale) {
    const pack = getLocalePack(locale);
    const tpl = pack.scene?.insertTemplates?.newScript || "";
    return fillTemplate(tpl, { scriptName });
  }

  function analyzeBracketLine(line, locale = activeLocale) {
    const t = String(line).trim();
    const pack = getLocalePack(locale);
    const commands = pack.commands || [];

    for (const cmd of commands) {
      for (const tag of cmd.tags || []) {
        if (!t.startsWith(`[${tag}`)) continue;

        if (cmd.compileType === "bgmStop") {
          const ok = t === `[${tag}]` || t === `[${tag}：]` || t === `[${tag}:]`;
          return row(cmd, ok ? "ok" : "warn");
        }
        if (cmd.compileType === "loopBreak") {
          const ok = t === `[${tag}]` || t === `[${tag}：]` || t === `[${tag}:]`;
          return row(cmd, ok ? "ok" : "warn");
        }
        if (cmd.compileType === "wait") {
          const re = new RegExp(`^\\[${escapeRegex(tag)}\\s*(\\d+)s\\]$`);
          return row(cmd, re.test(t) ? "ok" : "warn");
        }
        if (cmd.compileType === "animationPlay") {
          const modeLabels = (pack.sublabels?.animationMode?.tags || ["模式"])
            .map(escapeRegex)
            .join("|");
          const okRe = new RegExp(
            `^\\[${escapeRegex(tag)}${COLON_CLASS}.+(?:\\s*—\\s*(?:${modeLabels})${COLON_CLASS}.+)?\\]$`,
          );
          return row(cmd, okRe.test(t) ? "ok" : "warn");
        }
        if (cmd.compileType === "effect") {
          const okRe = new RegExp(`^\\[${escapeRegex(tag)}${COLON_CLASS}.+\\]$`);
          return row(cmd, okRe.test(t) ? "ok" : "warn");
        }
        if (cmd.structured) {
          // 立绘出现/切换：— 后为表情等位置参数（不再使用「表情：」标签）
          const tagEsc = escapeRegex(tag);
          const okRe = new RegExp(`^\\[${tagEsc}${COLON_CLASS}.+\\s*—\\s*\\S+.*\\]$`);
          return row(cmd, okRe.test(t) ? "ok" : "warn");
        }
        if (cmd.hasArg !== false) {
          const re = new RegExp(`^\\[${escapeRegex(tag)}${COLON_CLASS}.+\\]$`);
          return row(cmd, re.test(t) ? "ok" : "warn");
        }
        return row(cmd, "ok");
      }
    }

    if (matchInvalidChoicePrefix(t)) {
      const choice = pack.choice || {};
      return {
        kind: "choice-invalid",
        label: "无效选择语法",
        hint: `请使用 [${choice.openTag || "选择项"}：提示语 / ${choice.optionPrefix || "-"} 选项 / ${choice.closeLine || "]"}]`,
        template: `[${choice.openTag || "选择项"}：]`,
        example: choice.example || "",
        status: "error",
      };
    }

    if (matchInvalidIfBlockPrefix(t)) {
      const hints = ifBlockHints(locale);
      return {
        kind: "ifBlock-invalid",
        label: "无效判断语法",
        hint: `请使用 [${hints.openTag}：条件 / ${hints.elifPrefix} 条件 / ${hints.elsePrefix} / ${hints.close}]`,
        template: `[${hints.openTag}：]`,
        example: pack.ifBlock?.example || "",
        status: "error",
      };
    }

    if (matchInvalidLoopBlockPrefix(t)) {
      const hints = loopBlockHints(locale);
      return {
        kind: "loopBlock-invalid",
        label: "无效循环语法",
        hint: `请使用 [${hints.openTag}：条件 / ${hints.openTag}：N ${hints.countSuffix} / ${hints.close}]`,
        template: `[${hints.openTag}：]`,
        example: pack.loopBlock?.example || "",
        status: "error",
      };
    }

    if (t.startsWith("[")) {
      return {
        kind: "bracket-partial",
        label: "方括号指令",
        hint: "输入指令名或按 Ctrl+Space 查看补全列表",
        template: "[",
        example: commands[0]?.example || "[BGM：]",
        status: "info",
      };
    }
    return null;

    function row(cmd, status) {
      return {
        kind: cmd.id,
        label: cmd.label,
        hint: cmd.hint || "",
        template: cmd.template || "",
        example: cmd.example || "",
        status,
      };
    }
  }

  function analyzeDialogueLine(line, locale = activeLocale) {
    const pack = getLocalePack(locale);
    const t = String(line).trim();
    const parsed = parseDialogue(t);
    const label = pack.dialogue?.label || "台词";
    const example = pack.dialogue?.example || "";
    const template = pack.dialogue?.insertTemplate || "角色名：「」";

    if (parsed) {
      return { kind: "say", label, hint: "角色对白", template, example, status: "ok" };
    }

    const partial = t.match(/^(.+?)[：:]\s*(.*)$/);
    if (partial) {
      const speaker = partial[1].trim();
      const qOpen = pack.dialogue?.quoteOpen || "「";
      const qClose = pack.dialogue?.quoteClose || "」";
      const filled = fillTemplate(template, { speaker, text: "" });
      return {
        kind: "say-partial",
        label,
        hint: locale === "en" ? 'Dialogue must use straight quotes "' : `对白需用引号 ${qOpen}${qClose} 包裹`,
        template: filled,
        example: fillTemplate(example ? `${speaker} example` : template, { speaker }),
        status: "warn",
      };
    }

    return {
      kind: "say",
      label,
      hint: pack.dialogue?.hint || "格式：角色名：「对白」",
      template,
      example,
      status: "info",
    };
  }

  function sceneFieldPrefixPattern(locale = activeLocale) {
    const pack = getLocalePack(locale);
    const tags = Object.values(pack.scene?.fields || {}).flatMap((f) => f.tags || []);
    return tags.map(escapeRegex).join("|");
  }

  function getJumpOpenPattern() {
    const tags = collectCommandTags("jumpChapter");
    return tags.map(escapeRegex).join("|");
  }

  function getSpriteShowOpenPattern() {
    return collectCommandTags("spriteShow").map(escapeRegex).join("|");
  }

  function getSpriteChangeOpenPattern() {
    return collectCommandTags("spriteChange").map(escapeRegex).join("|");
  }

  function getSpriteHideOpenPattern() {
    return collectCommandTags("spriteHide").map(escapeRegex).join("|");
  }

  return {
    LOCALE_DATA,
    SUPPORTED_LOCALES,
    DEFAULT_LOCALE,
    LOCALE_PREF_KEY,
    getActiveLocale,
    setActiveLocale,
    getLocalePack,
    getSceneBorder,
    getSceneBorderLength,
    getChoiceLimits,
    getChoiceCloseLine,
    getChoiceOptionPrefix,
    getChoiceOpenTags,
    getIfBlockOpenTags,
    getIfBlockCloseLine,
    getIfBlockBranchPrefix,
    getIfBlockElifTags,
    getIfBlockElseTags,
    ifBlockHints,
    getLoopBlockOpenTags,
    getLoopBlockCloseLine,
    getLoopBlockCountSuffixes,
    getLoopBlockMaxIterations,
    loopBlockHints,
    parseLoopCountSpec,
    getSceneFieldTag,
    getSceneFieldTags,
    formatCompilerMessage,
    getCompilerPosition,
    getCompilerListSeparator,
    getSceneAllowedFieldsText,
    getCompilerSyntax,
    getEditorHint,
    getCompilerLineExtractPatterns,
    resolveDeprecatedMessage,
    getBracketCommands,
    getSceneFields,
    getInsertTemplates,
    newScriptTemplate,
    isChoiceStartLine,
    isChoiceEndLine,
    isChoiceOpenUnclosed,
    matchChoiceOpen,
    matchInvalidChoicePrefix,
    isIfBlockStartLine,
    isIfBlockEndLine,
    matchIfBlockOpen,
    matchIfBranchLine,
    matchInvalidIfBlockPrefix,
    isLoopBlockStartLine,
    isLoopBlockEndLine,
    matchLoopBlockOpen,
    matchInvalidLoopBlockPrefix,
    matchSceneLine,
    parseSceneNoteLine,
    findSceneFieldMeta,
    parseBracketLine,
    parseDialogue,
    analyzeBracketLine,
    analyzeDialogueLine,
    getExpressionLabels,
    getJumpOpenPattern,
    getSpriteShowOpenPattern,
    getSpriteChangeOpenPattern,
    getSpriteHideOpenPattern,
    sceneFieldPrefixPattern,
    collectCommandTags,
    CHOICE_OPEN_PREFIXES,
    IF_BLOCK_OPEN_PREFIXES,
    LOOP_BLOCK_OPEN_PREFIXES,
    EXPR_LABELS,
  };
});
