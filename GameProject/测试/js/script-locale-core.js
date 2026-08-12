/**
 * 剧本文案多语言：.script.lan.txt 解析、可译点扫描、运行时替换
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.ScriptLocale = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const SCRIPT_LAN_VERSION = 1;
  const CONTENT_LOCALES = ["zh", "en", "ja", "ru"];
  const TRANSLATION_LOCALES = ["zh", "en", "ja", "ru"];
  const MASTER_EDITOR_LOCALE = "master";
  const DEFAULT_PLAYER_LOCALE = "zh";
  const REF_HEADER_RE = /^\[L(\d+)\/([^\]]+)\]$/;

  function resolveScriptCommands() {
    if (typeof ScriptCommands !== "undefined") return ScriptCommands;
    if (typeof require === "function") {
      try {
        return require("./script-commands.js");
      } catch {
        return null;
      }
    }
    return null;
  }

  function resolveCompileCore() {
    if (typeof ScriptCompiler !== "undefined" && ScriptCompiler.buildSceneNoteDisplay) {
      return ScriptCompiler;
    }
    if (typeof require === "function") {
      try {
        return require("./compile-core.js");
      } catch {
        return null;
      }
    }
    return null;
  }

  function trimStr(v) {
    return String(v ?? "").trim();
  }

  function makeRef(line, field) {
    return `L${line}/${field}`;
  }

  function parseRef(ref) {
    const m = String(ref).match(/^L(\d+)\/(.+)$/);
    if (!m) return null;
    return { line: Number(m[1]), field: m[2] };
  }

  function scriptLanFileName(scriptName, locale) {
    return `${String(scriptName).trim()}.${String(locale).trim()}.script.lan.txt`;
  }

  function scriptLanRelPath(scriptName, locale) {
    return `文本/${scriptLanFileName(scriptName, locale)}`;
  }

  function scriptI18nCacheFileName(scriptName, locale) {
    return `${String(scriptName).trim()}.i18n.${String(locale).trim()}.json`;
  }

  function resolveSceneFieldId(key) {
    const SC = resolveScriptCommands();
    if (!SC) return "note";
    const sceneTags = new Set(SC.getSceneFieldTags("scene"));
    const timeTags = new Set(SC.getSceneFieldTags("time"));
    if (sceneTags.has(key)) return "scene";
    if (timeTags.has(key)) return "time";
    return "note";
  }

  function sceneFieldRefKey(fieldId) {
    if (fieldId === "scene" || fieldId === "time") return fieldId;
    return "note";
  }

  function walkCommandsDeep(steps, visitor) {
    function walkCmd(cmd) {
      if (!cmd) return;
      visitor(cmd);
      if (cmd.type === "choice" && Array.isArray(cmd.options)) {
        for (const opt of cmd.options) {
          for (const nested of opt.steps || []) {
            for (const nestedCmd of nested.commands || []) walkCmd(nestedCmd);
          }
        }
      }
      if (cmd.type === "ifBlock" && Array.isArray(cmd.branches)) {
        for (const branch of cmd.branches) {
          for (const nested of branch.steps || []) {
            for (const nestedCmd of nested.commands || []) walkCmd(nestedCmd);
          }
        }
      }
      if (cmd.type === "loopBlock" && Array.isArray(cmd.steps)) {
        for (const nested of cmd.steps) {
          for (const nestedCmd of nested.commands || []) walkCmd(nestedCmd);
        }
      }
    }

    for (const step of steps || []) {
      for (const cmd of step.commands || []) walkCmd(cmd);
    }
  }

  function rebuildSceneNoteDisplay(items) {
    const compile = resolveCompileCore();
    if (compile?.buildSceneNoteDisplay) {
      return compile.buildSceneNoteDisplay(items);
    }
    const sceneTags = new Set(resolveScriptCommands()?.getSceneFieldTags("scene") || ["场景"]);
    const timeTags = new Set(resolveScriptCommands()?.getSceneFieldTags("time") || ["时间"]);
    let location = "";
    let time = "";
    for (const item of items || []) {
      const key = trimStr(item?.key);
      const value = trimStr(item?.value);
      if (!key) continue;
      if (sceneTags.has(key) && value) location = value;
      else if (timeTags.has(key) && value) time = value;
    }
    if (!location && !time) return null;
    return { action: "open", location, time };
  }

  function escapeRegexForLocale(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function locateTranslatableRange(line, site) {
    const SC = resolveScriptCommands();
    const parsed = parseRef(site.ref);
    const field = parsed?.field || "";

    if (field === "say") {
      let m = line.match(/^(.+?)([：:]\s*「)([\s\S]*?)(」[\s\S]*)$/);
      if (m) {
        const start = m[1].length + m[2].length;
        return { start, end: start + m[3].length };
      }
      m = line.match(/^(.+?)(:\s*")([\s\S]*?)("[\s\S]*)$/);
      if (m) {
        const start = m[1].length + m[2].length;
        return { start, end: start + m[3].length };
      }
      return null;
    }

    if (field === "choice.prompt") {
      if (!SC) return null;
      const open = SC.matchChoiceOpen(line.trim());
      if (!open) return null;
      if (open.prompt) {
        const idx = line.indexOf(open.prompt);
        if (idx >= 0) return { start: idx, end: idx + open.prompt.length };
      }
      const norm = line.trim().replace(/［/g, "[").replace(/］/g, "]");
      const m = norm.match(/^(\[[^\]]+?[：:]\s*)(.*)$/);
      if (m) {
        const lead = m[1];
        const idx = line.indexOf(lead);
        const start = idx >= 0 ? idx + lead.length : lead.length;
        return { start, end: line.length };
      }
      return null;
    }

    if (field === "choice.label") {
      const prefix = SC?.getChoiceOptionPrefix?.() || "-";
      const m = line.match(new RegExp(`^(${escapeRegexForLocale(prefix)}\\s*)(.+)$`));
      if (m) {
        const start = m[1].length;
        return { start, end: line.length };
      }
      return null;
    }

    if (field === "scene" || field === "time" || field === "note") {
      const parsedLine = SC?.parseSceneNoteLine?.(line.trim());
      if (!parsedLine) return null;
      if (parsedLine.value) {
        const idx = line.indexOf(parsedLine.value);
        if (idx >= 0) return { start: idx, end: idx + parsedLine.value.length };
      }
      const m = line.match(/^(.+?[：:]\s*)(.*)$/);
      if (m) {
        const start = m[1].length;
        return { start, end: line.length };
      }
      return null;
    }

    return null;
  }

  function scanTranslatableRanges(masterText, sites) {
    const lines = String(masterText ?? "").split("\n");
    return (sites || []).map((site) => {
      const line = lines[site.line - 1];
      if (line == null) return { ...site, range: null, invalid: true };
      const range = locateTranslatableRange(line, site);
      if (!range) return { ...site, range: null, invalid: true };
      return { ...site, range, invalid: false };
    });
  }

  function entriesForLanSave(sites, entries) {
    const entryMap = entries instanceof Map ? entries : new Map(Object.entries(entries || {}));
    const out = new Map();
    for (const site of sites || []) {
      const val = entryMap.get(site.ref);
      const text = String(val ?? "");
      if (!trimStr(text) || text === String(site.default ?? "")) {
        out.set(site.ref, "");
      } else {
        out.set(site.ref, text);
      }
    }
    return out;
  }

  function scanTranslatableSites(script) {
    const sites = [];
    const seen = new Set();

    function add(ref, kind, defaultText, line) {
      if (seen.has(ref)) return;
      seen.add(ref);
      sites.push({
        ref,
        kind,
        default: String(defaultText ?? ""),
        line,
      });
    }

    walkCommandsDeep(script?.steps, (cmd) => {
      if (cmd.type === "say" && cmd.line != null) {
        add(makeRef(cmd.line, "say"), "say", cmd.text, cmd.line);
      }
      if (cmd.type === "choice") {
        if (cmd.line != null && trimStr(cmd.prompt)) {
          add(makeRef(cmd.line, "choice.prompt"), "choice.prompt", cmd.prompt, cmd.line);
        }
        for (const opt of cmd.options || []) {
          if (opt.line != null) {
            add(makeRef(opt.line, "choice.label"), "choice.label", opt.label, opt.line);
          }
        }
      }
      if (cmd.type === "sceneNote" && Array.isArray(cmd.items)) {
        for (const item of cmd.items) {
          if (item.line == null) continue;
          const fieldId = item.fieldId || resolveSceneFieldId(item.key);
          const refKey = sceneFieldRefKey(fieldId);
          if (trimStr(item.value)) {
            add(makeRef(item.line, refKey), `sceneNote.${refKey}`, item.value, item.line);
          }
        }
      }
    });

    return sites.sort((a, b) => a.line - b.line || a.ref.localeCompare(b.ref));
  }

  function structuralFingerprint(script) {
    const tokens = [];
    walkCommandsDeep(script?.steps, (cmd) => {
      if (!cmd?.type) return;
      if (cmd.type === "choice") {
        tokens.push(`choice@${cmd.line}:${(cmd.options || []).length}`);
        return;
      }
      if (cmd.type === "ifBlock") {
        tokens.push(`ifBlock@${cmd.line}:${(cmd.branches || []).length}`);
        return;
      }
      if (cmd.type === "loopBlock") {
        tokens.push(`loopBlock@${cmd.line}`);
        return;
      }
      if (cmd.line != null) {
        tokens.push(`${cmd.type}@${cmd.line}`);
      } else {
        tokens.push(cmd.type);
      }
    });
    tokens.unshift(`steps:${(script?.steps || []).length}`);
    return hashString(tokens.join("|"));
  }

  function hashString(input) {
    let h = 5381;
    const s = String(input);
    for (let i = 0; i < s.length; i++) {
      h = (h * 33) ^ s.charCodeAt(i);
    }
    return (h >>> 0).toString(16).padStart(8, "0");
  }

  function parseScriptLanFile(text) {
    const lines = String(text ?? "").replace(/^\uFEFF/, "").split(/\r?\n/);
    const meta = {
      version: SCRIPT_LAN_VERSION,
      scriptId: "",
      locale: "",
      baseHash: "",
    };
    const entries = new Map();
    let currentRef = null;
    let body = [];

    function flush() {
      if (!currentRef) return;
      entries.set(currentRef, body.join("\n").replace(/\s+$/, ""));
      currentRef = null;
      body = [];
    }

    for (const raw of lines) {
      const line = raw.trimEnd();
      const trimmed = line.trim();
      if (!trimmed) {
        if (currentRef) body.push("");
        continue;
      }
      if (trimmed.startsWith("#")) {
        flush();
        const bodyText = trimmed.slice(1).trim();
        const m = bodyText.match(/^([a-zA-Z-]+)\s*:\s*(.*)$/);
        if (m) {
          const key = m[1].toLowerCase();
          const value = m[2].trim();
          if (key === "script") meta.scriptId = value;
          else if (key === "locale") meta.locale = value;
          else if (key === "base-hash") meta.baseHash = value;
        }
        continue;
      }
      const header = trimmed.match(REF_HEADER_RE);
      if (header) {
        flush();
        currentRef = makeRef(Number(header[1]), header[2]);
        continue;
      }
      if (currentRef) {
        body.push(line);
      }
    }
    flush();
    return { ...meta, entries };
  }

  function serializeScriptLanFile(meta, entries) {
    const out = [];
    out.push(`# script: ${meta.scriptId || ""}`);
    out.push(`# locale: ${meta.locale || ""}`);
    if (meta.baseHash) out.push(`# base-hash: ${meta.baseHash}`);
    out.push("");

    const refs = entries instanceof Map ? [...entries.keys()] : Object.keys(entries || {});
    refs.sort((a, b) => {
      const pa = parseRef(a);
      const pb = parseRef(b);
      if (!pa || !pb) return String(a).localeCompare(String(b));
      return pa.line - pb.line || pa.field.localeCompare(pb.field);
    });

    for (const ref of refs) {
      const value = entries instanceof Map ? entries.get(ref) : entries[ref];
      out.push(`[${ref}]`);
      out.push(String(value ?? ""));
      out.push("");
    }
    return out.join("\n").replace(/\n+$/, "") + "\n";
  }

  function entriesToObject(entries) {
    if (!entries) return {};
    if (entries instanceof Map) return Object.fromEntries(entries);
    return { ...entries };
  }

  function validateLanEntries(sites, entries) {
    const validRefs = new Set((sites || []).map((s) => s.ref));
    const entryMap = entries instanceof Map ? entries : new Map(Object.entries(entries || {}));
    const unknownRefs = [];
    const missingRefs = [];

    for (const ref of entryMap.keys()) {
      if (!validRefs.has(ref)) unknownRefs.push(ref);
    }
    for (const site of sites || []) {
      if (!entryMap.has(site.ref)) missingRefs.push(site.ref);
    }

    return {
      ok: unknownRefs.length === 0,
      unknownRefs,
      missingRefs,
    };
  }

  function buildScriptLanSkeleton(scriptId, locale, sites, baseHash) {
    const entries = new Map();
    for (const site of sites || []) {
      entries.set(site.ref, "");
    }
    return serializeScriptLanFile(
      { scriptId, locale, baseHash: baseHash || "" },
      entries,
    );
  }

  function cloneScript(script) {
    return JSON.parse(JSON.stringify(script));
  }

  function applyText(entries, ref, current) {
    if (!entries) return current;
    const map = entries instanceof Map ? entries : new Map(Object.entries(entries));
    if (!map.has(ref)) return current;
    const next = map.get(ref);
    if (next == null || trimStr(next) === "") return current;
    return next;
  }

  function applyToCommand(cmd, entries) {
    if (!cmd) return;
    if (cmd.type === "say" && cmd.line != null) {
      const next = applyText(entries, makeRef(cmd.line, "say"), cmd.text);
      if (next != null) cmd.text = next;
    }
    if (cmd.type === "choice") {
      if (cmd.line != null) {
        const nextPrompt = applyText(entries, makeRef(cmd.line, "choice.prompt"), cmd.prompt);
        if (nextPrompt != null) cmd.prompt = nextPrompt;
      }
      for (const opt of cmd.options || []) {
        if (opt.line == null) continue;
        const nextLabel = applyText(entries, makeRef(opt.line, "choice.label"), opt.label);
        if (nextLabel != null) opt.label = nextLabel;
      }
    }
    if (cmd.type === "sceneNote" && Array.isArray(cmd.items)) {
      for (const item of cmd.items) {
        if (item.line == null) continue;
        const fieldId = item.fieldId || resolveSceneFieldId(item.key);
        const refKey = sceneFieldRefKey(fieldId);
        const nextValue = applyText(entries, makeRef(item.line, refKey), item.value);
        if (nextValue != null) item.value = nextValue;
      }
      const display = rebuildSceneNoteDisplay(cmd.items);
      if (display) cmd.display = display;
      else delete cmd.display;
    }
  }

  function resolvePlayerLocale(locale) {
    const loc = trimStr(locale);
    return CONTENT_LOCALES.includes(loc) ? loc : DEFAULT_PLAYER_LOCALE;
  }

  function isLanLocale(locale) {
    return CONTENT_LOCALES.includes(trimStr(locale));
  }

  function applyScriptLocale(script, entries, locale) {
    if (!entries) return script;
    resolvePlayerLocale(locale);
    const out = cloneScript(script);
    walkCommandsDeep(out.steps, (cmd) => applyToCommand(cmd, entries));
    return out;
  }

  function normalizeI18nCache(scriptId, locale, baseHash, entries) {
    return {
      version: SCRIPT_LAN_VERSION,
      scriptId,
      locale,
      baseHash,
      entries: entriesToObject(entries),
    };
  }

  return {
    SCRIPT_LAN_VERSION,
    CONTENT_LOCALES,
    TRANSLATION_LOCALES,
    MASTER_EDITOR_LOCALE,
    DEFAULT_PLAYER_LOCALE,
    resolvePlayerLocale,
    isLanLocale,
    makeRef,
    parseRef,
    scriptLanFileName,
    scriptLanRelPath,
    scriptI18nCacheFileName,
    scanTranslatableSites,
    locateTranslatableRange,
    scanTranslatableRanges,
    entriesForLanSave,
    structuralFingerprint,
    parseScriptLanFile,
    serializeScriptLanFile,
    validateLanEntries,
    buildScriptLanSkeleton,
    applyScriptLocale,
    normalizeI18nCache,
    entriesToObject,
  };
});
