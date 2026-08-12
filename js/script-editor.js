(function () {
  "use strict";

  const params = new URLSearchParams(location.search);
  let game = null;
  let gameId = "default";

  const els = {
    btnBack: document.getElementById("btn-back"),
    pageTitle: document.getElementById("page-title"),
    currentFilename: document.getElementById("current-filename"),
    scriptList: document.getElementById("script-list"),
    editor: document.getElementById("editor"),
    editorWrap: document.getElementById("editor-wrap"),
    editorHighlight: document.getElementById("editor-highlight"),
    lanSurface: document.getElementById("lan-surface"),
    lineNumbers: document.getElementById("line-numbers"),
    errorHighlight: document.getElementById("editor-error-highlight"),
    statusStats: document.getElementById("status-stats"),
    statusDraft: document.getElementById("status-draft"),
    btnImport: document.getElementById("btn-import"),
    btnExport: document.getElementById("btn-export"),
    btnRun: document.getElementById("btn-run"),
    debugOrigin: document.getElementById("debug-origin"),
    btnReloadDisk: document.getElementById("btn-reload-disk"),
    btnSaveDisk: document.getElementById("btn-save-disk"),
    btnUndo: document.getElementById("btn-undo"),
    btnRedo: document.getElementById("btn-redo"),
    btnNewScript: document.getElementById("btn-new-script"),
    contentLocale: document.getElementById("content-locale"),
    btnLanSkeleton: document.getElementById("btn-lan-skeleton"),
    lanHint: document.getElementById("lan-hint"),
    toolbar: document.getElementById("toolbar"),
    fileImport: document.getElementById("file-import"),
    selChar: document.getElementById("sel-char"),
    selExpr: document.getElementById("sel-expr"),
    btnAddChar: document.getElementById("btn-add-char"),
    btnRemoveChar: document.getElementById("btn-remove-char"),
    btnAddExpr: document.getElementById("btn-add-expr"),
    btnRemoveExpr: document.getElementById("btn-remove-expr"),
  };

  function t(key, vars) {
    if (typeof StudioLocale === "undefined") return "";
    const path = key.startsWith("scriptEditor.") ? key : `scriptEditor.${key}`;
    return StudioLocale.getText(path, vars);
  }

  function localeTimeTag() {
    const locale = typeof StudioLocale !== "undefined" ? StudioLocale.getActiveLocale() : "zh";
    if (locale === "en") return "en-US";
    if (locale === "ja") return "ja-JP";
    return "zh-CN";
  }

  function localeListSeparator() {
    const locale = typeof StudioLocale !== "undefined" ? StudioLocale.getActiveLocale() : "zh";
    return locale === "en" ? "; " : "；";
  }

  const state = {
    scripts: [],
    defaultScripts: [],
    characters: [],
    expressions: [],
    current: null,
    contentLocale: "master",
    dirty: false,
    unsavedOnDisk: new Set(),
    unsavedLanOnDisk: new Set(),
    saveTimer: null,
    validateTimer: null,
    errorLine: null,
    debugLine: null,
    resources: null,
    variables: [],
    gameLayers: [],
    uiAnimations: [],
    sceneCameraAnimations: [],
    screenEffects: [],
    transitions: [],
    lanSites: [],
    lanRanges: [],
  };

  let lanEditor = null;

  const histories = {};
  const HISTORY_MAX = 50;
  const HISTORY_DEBOUNCE_MS = 400;

  let autocomplete = null;
  let resourceHighlighter = null;
  let mentionsIndex = {};
  let mentionsPopoverEl = null;

  async function loadProjectUiLayers() {
    state.gameLayers = [];
    state.uiAnimations = [];
    state.sceneCameraAnimations = [];
    state.screenEffects = [];
    state.transitions = [];
    const folder = projectFolder();
    if (!folder) return;

    try {
      if (await ProjectLoader.isServerMode()) {
        const data = await ProjectLoader.getUi(folder);
        if (data?.ui && typeof UICore !== "undefined") {
          state.gameLayers = UICore.listScriptGameLayers(UICore.normalizeUi(data.ui)).filter(
            (item) => typeof AnimationCore !== "undefined" && AnimationCore.isUiAnimatableLayerId(item.id),
          );
        }
        const anim = await ProjectLoader.getAnimationOverview(folder);
        const index = anim?.index;
        if (index?.animations) {
          state.uiAnimations = index.animations.filter(
            (item) =>
              item.kind === "uiLayer" &&
              (!item.targetScreenId || item.targetScreenId === "game"),
          );
          state.sceneCameraAnimations = index.animations.filter(
            (item) => item.kind === "sceneCamera",
          );
        }
        const effectOverview = await ProjectLoader.getScreenEffectOverview(folder);
        if (typeof ScreenEffectCore !== "undefined") {
          state.screenEffects = ScreenEffectCore.listEntriesForCompile(effectOverview?.index);
        } else if (effectOverview?.index?.effects) {
          state.screenEffects = effectOverview.index.effects.map((item) => ({
            id: item.id,
            name: item.name,
            kinds: Array.isArray(item.kinds) ? item.kinds : [],
          }));
        }
        const transitionOverview = await ProjectLoader.getTransitionOverview(folder);
        if (typeof TransitionCore !== "undefined") {
          state.transitions = TransitionCore.listEntriesForCompile(transitionOverview?.index);
        } else if (transitionOverview?.index?.transitions) {
          state.transitions = transitionOverview.index.transitions.map((item) => ({
            id: item.id,
            name: item.name,
            type: item.type,
          }));
        }
        return;
      }
      const uiRes = await fetch(`${GameStore.gameRoot(game)}/ui.json`);
      if (uiRes.ok && typeof UICore !== "undefined") {
        state.gameLayers = UICore.listScriptGameLayers(UICore.normalizeUi(await uiRes.json())).filter(
          (item) => typeof AnimationCore !== "undefined" && AnimationCore.isUiAnimatableLayerId(item.id),
        );
      }
      const animRes = await fetch(`${GameStore.gameRoot(game)}/animations/index.json`);
      if (animRes.ok) {
        const index = await animRes.json();
        state.uiAnimations = (index.animations || []).filter(
          (item) =>
            item.kind === "uiLayer" &&
            (!item.targetScreenId || item.targetScreenId === "game"),
        );
        state.sceneCameraAnimations = (index.animations || []).filter(
          (item) => item.kind === "sceneCamera",
        );
      }
      const effectRes = await fetch(
        `${GameStore.gameRoot(game)}/${ScreenEffectCore?.SCREEN_EFFECTS_DIR || "screen-effects"}/${ScreenEffectCore?.INDEX_FILE || "index.json"}`,
      );
      if (effectRes.ok) {
        const effectIndex = await effectRes.json();
        if (typeof ScreenEffectCore !== "undefined") {
          state.screenEffects = ScreenEffectCore.listEntriesForCompile(effectIndex);
        } else {
          state.screenEffects = (effectIndex.effects || []).map((item) => ({
            id: item.id,
            name: item.name,
            kinds: Array.isArray(item.kinds) ? item.kinds : [],
          }));
        }
      } else if (typeof ScreenEffectCore !== "undefined") {
        state.screenEffects = ScreenEffectCore.listEntriesForCompile(ScreenEffectCore.defaultIndex());
      }
      const transitionRes = await fetch(
        `${GameStore.gameRoot(game)}/${TransitionCore?.TRANSITIONS_DIR || "transitions"}/${TransitionCore?.INDEX_FILE || "index.json"}`,
      );
      if (transitionRes.ok) {
        const transitionIndex = await transitionRes.json();
        if (typeof TransitionCore !== "undefined") {
          state.transitions = TransitionCore.listEntriesForCompile(transitionIndex);
        } else {
          state.transitions = (transitionIndex.transitions || []).map((item) => ({
            id: item.id,
            name: item.name,
            type: item.type,
          }));
        }
      } else if (typeof TransitionCore !== "undefined") {
        state.transitions = TransitionCore.listEntriesForCompile(TransitionCore.defaultIndex());
      }
    } catch (e) {
      console.warn("[script-editor] 加载 UI 图层/动画/画面效果失败:", e);
    }
  }

  function buildCompileMeta(name) {
    return {
      ...ScriptCompiler.metaFromName(name),
      scripts: state.scripts,
      screenEffects: state.screenEffects,
      transitions: state.transitions,
      // 与 compileScriptOnline 一致：实时校验也对照 project.json 变量表
      variables: state.variables,
    };
  }

  async function loadProjectVariables() {
    state.variables = [];
    const folder = projectFolder();
    if (!folder || typeof ProjectLoader === "undefined") return;
    try {
      const data = await ProjectLoader.getVariables(folder);
      const list = Array.isArray(data?.variables) ? data.variables : [];
      state.variables =
        typeof VariableCore !== "undefined" && VariableCore.normalizeVariableList
          ? VariableCore.normalizeVariableList(list)
          : list;
    } catch {
      state.variables = [];
    }
  }

  async function loadProjectResources() {
    state.resources =
      typeof ResourceCore !== "undefined" && ResourceCore.defaultRegistry
        ? ResourceCore.defaultRegistry()
        : { version: 1, sprites: [], images: [], audio: [] };

    const folder = projectFolder();
    try {
      if (folder && typeof ProjectLoader !== "undefined") {
        if (await ProjectLoader.isServerMode()) {
          const data = await ProjectLoader.getResources(folder);
          if (data?.resources) state.resources = data.resources;
        } else {
          const res = await fetch(projectUrl("resources.json"));
          if (res.ok) state.resources = await res.json();
        }
      }
    } catch {
      /* ignore */
    }

    if (typeof ResourceCore !== "undefined" && ResourceCore.normalizeRegistry) {
      state.resources = ResourceCore.normalizeRegistry(state.resources);
    }
  }

  function updateResourceHighlight() {
    resourceHighlighter?.update();
  }

  function projectFolder() {
    return GameStore.gameFolder(game);
  }

  function projectRoot() {
    return game ? GameStore.gameRoot(game) : ".";
  }

  function projectUrl(subpath) {
    const root = projectRoot();
    const p = subpath.replace(/^\//, "");
    return root === "." ? p : `${root}/${p}`;
  }

  async function loadDefaultScripts() {
    try {
      const res = await fetch(projectUrl("project.json"));
      if (res.ok) {
        const proj = await res.json();
        if (Array.isArray(proj.scripts) && proj.scripts.length) return proj.scripts;
      }
    } catch { /* file:// or missing */ }
    try {
      const res = await fetch(projectUrl("js/scripts-manifest.js"));
      if (res.ok) {
        const text = await res.text();
        const m = text.match(/VN_SCRIPTS_MANIFEST\s*=\s*(\[[^\]]*\])/);
        if (m) {
          const list = JSON.parse(m[1]);
          if (Array.isArray(list) && list.length) return list;
        }
      }
    } catch { /* ignore */ }
    return [];
  }

  function loadScriptList(defaultScripts) {
    try {
      const raw = localStorage.getItem(listKey());
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) return parsed;
      }
    } catch { /* ignore */ }
    return [...defaultScripts];
  }

  function listKey() {
    return `vn_scripts_list_${gameId}`;
  }

  function draftKey(name) {
    return `vn_script_draft_${gameId}_${name}`;
  }

  function draftLanKey(name, locale) {
    return `vn_script_lan_draft_${gameId}_${name}_${locale}`;
  }

  function masterEditorLocale() {
    return ScriptLocale?.MASTER_EDITOR_LOCALE || "master";
  }

  function activeContentLocale() {
    const master = masterEditorLocale();
    const loc = String(state.contentLocale || master).trim();
    if (loc === master) return master;
    if (typeof ScriptLocale !== "undefined" && ScriptLocale.CONTENT_LOCALES.includes(loc)) {
      return loc;
    }
    return master;
  }

  function isContentLanMode() {
    return activeContentLocale() !== masterEditorLocale();
  }

  function isMasterEditorMode() {
    return !isContentLanMode();
  }

  function activeHistory() {
    return getHistory(state.current, activeContentLocale());
  }

  async function resolveMasterScriptText(name) {
    const n = name || state.current;
    if (!n) return "";
    if (n === state.current && isMasterEditorMode()) return getEditor().value;
    const draft = localStorage.getItem(draftKey(n));
    if (draft != null) return draft;
    const disk = await ScriptFlowSync.readDiskScript(game, projectFolder(), n);
    return disk.text ?? "";
  }

  function buildLanFileText(name, locale) {
    if (typeof ScriptLocale === "undefined") return "";
    const scriptName = name || state.current;
    const loc = locale || activeContentLocale();
    const masterText = lanEditor?.getMasterText?.() || state.lanMasterText || "";
    const meta = buildCompileMeta(scriptName);
    const compiled = ScriptCompiler.compileSafe(masterText, meta);
    if (!compiled.ok) return "";
    const sites = state.lanSites.length
      ? state.lanSites
      : ScriptLocale.scanTranslatableSites(compiled.script);
    const entries = lanEditor?.getEntries?.() || new Map();
    const saveEntries = ScriptLocale.entriesForLanSave(sites, entries);
    const baseHash = ScriptLocale.structuralFingerprint(compiled.script);
    return ScriptLocale.serializeScriptLanFile(
      { scriptId: scriptName, locale: loc, baseHash },
      saveEntries,
    );
  }

  async function loadLanEditorView(name, locale, resolved) {
    const loc = locale || activeContentLocale();
    const masterText = await resolveMasterScriptText(name);
    state.lanMasterText = masterText;
    const lanResolved = resolved ?? (await resolveLanScriptContent(name, loc));
    const lanParsed = ScriptLocale.parseScriptLanFile(lanResolved.text || "");
    const meta = buildCompileMeta(name);
    const compiled = ScriptCompiler.compileSafe(masterText, meta);
    const sites = compiled.ok ? ScriptLocale.scanTranslatableSites(compiled.script) : [];
    const ranges = compiled.ok ? ScriptLocale.scanTranslatableRanges(masterText, sites) : [];
    state.lanSites = sites;
    state.lanRanges = ranges;
    if (!lanEditor && typeof ScriptLanEditor !== "undefined" && els.lanSurface) {
      lanEditor = ScriptLanEditor.createLanEditor({ surfaceEl: els.lanSurface });
      lanEditor.setOnChange(() => {
        onLanEdit();
      });
    }
    lanEditor?.setContent({
      master: masterText,
      rangeList: ranges,
      entryMap: lanParsed.entries,
    });
    getEditor().value = masterText;
    return {
      text: buildLanFileText(name, loc),
      hint: lanResolved.hint,
      source: lanResolved.source,
    };
  }

  function onLanEdit(opts = {}) {
    updateLineNumbers();
    scheduleValidate();
    if (!opts.skipHistory) scheduleHistoryPush();
    scheduleSave();
  }

  function historyStorageKey(name, locale) {
    const n = name || state.current;
    const loc = locale ?? activeContentLocale();
    return loc === masterEditorLocale() ? n : `${n}@${loc}`;
  }

  function lanUnsavedKey(name, locale) {
    return `${name}:${locale ?? activeContentLocale()}`;
  }

  function normalizeTextForCompare(text) {
    return String(text ?? "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  }

  function textsEqualForSave(a, b) {
    return normalizeTextForCompare(a) === normalizeTextForCompare(b);
  }

  /** 列表小点：主本未写入，或当前正在编辑的译本未写入 */
  function isScriptListUnsaved(name) {
    if (!name) return false;
    if (state.unsavedOnDisk.has(name)) return true;
    if (name === state.current && isContentLanMode()) {
      return isScriptLanUnsynced(name, activeContentLocale());
    }
    return false;
  }

  /** 离开页面：主本有未写入，或当前译本模式有未写入 */
  function hasLeaveUnsavedWork() {
    if (state.dirty) return true;
    if (state.unsavedOnDisk.size > 0) return true;
    if (isContentLanMode() && state.current) {
      return isScriptLanUnsynced(state.current, activeContentLocale());
    }
    return false;
  }

  function currentFilenameLabel(name, locale) {
    const n = name || state.current || "";
    const loc = locale ?? activeContentLocale();
    if (!n) return "";
    if (loc === masterEditorLocale()) return `${n}.script.txt`;
    if (typeof ScriptLocale !== "undefined") {
      return ScriptLocale.scriptLanFileName(n, loc);
    }
    return `${n}.${loc}.script.lan.txt`;
  }

  function getMasterScriptTextSync(name) {
    const n = name || state.current;
    if (!n) return "";
    if (n === state.current && isMasterEditorMode()) return getEditor().value;
    const draft = localStorage.getItem(draftKey(n));
    if (draft != null) return draft;
    return "";
  }

  async function readDiskLanScript(name, locale) {
    const loc = locale ?? activeContentLocale();
    const folder = projectFolder();
    if (folder && typeof ProjectLoader !== "undefined") {
      try {
        if (await ProjectLoader.isServerMode()) {
          const result = await ProjectLoader.getScriptLan(folder, name, loc);
          if (result?.exists && result.text != null) {
            return { text: result.text, mtimeMs: result.mtimeMs ?? null };
          }
          return { text: null, mtimeMs: null };
        }
      } catch {
        /* fall through */
      }
    }
    const root = game?.root || (folder ? `GameProject/${folder}` : null);
    if (!root || typeof ScriptLocale === "undefined") return { text: null, mtimeMs: null };
    try {
      const file = ScriptLocale.scriptLanFileName(name, loc);
      const url = `${root}/文本/${encodeURIComponent(file)}?t=${Date.now()}`;
      const res = await fetch(url);
      if (!res.ok) return { text: null, mtimeMs: null };
      const text = await res.text();
      const lm = res.headers.get("Last-Modified");
      return { text, mtimeMs: lm ? Date.parse(lm) || null : null };
    } catch {
      return { text: null, mtimeMs: null };
    }
  }

  async function resolveLanScriptContent(name, locale) {
    const loc = locale ?? activeContentLocale();
    const draft = localStorage.getItem(draftLanKey(name, loc));
    const disk = await readDiskLanScript(name, loc);
    if (disk.text == null) {
      if (draft !== null && draft !== "") {
        return { text: draft, source: "draft", hint: t("flowHints.draftNoDisk") };
      }
      return { text: "", source: "empty", hint: t("lan.skeletonTitle") };
    }
    if (draft === null || draft === "") {
      return { text: disk.text, source: "disk", hint: t("flowHints.fromDisk") };
    }
    if (textsEqualForSave(draft, disk.text)) {
      return { text: disk.text, source: "disk", hint: t("flowHints.synced") };
    }
    return { text: draft, source: "draft", hint: t("flowHints.draftUnsynced") };
  }

  function compiledKey(name) {
    return `vn_compiled_${gameId}_${name}`;
  }

  function charsKey() {
    return `vn_chars_${gameId}`;
  }

  function exprsKey() {
    return `vn_exprs_${gameId}`;
  }

  async function loadProjectAssets() {
    state.characters = [];
    state.expressions = [];
    try {
      const res = await fetch(projectUrl("project.json"));
      if (res.ok) {
        const proj = await res.json();
        if (Array.isArray(proj.characters)) state.characters = [...proj.characters];
        if (Array.isArray(proj.expressions)) state.expressions = [...proj.expressions];
        return;
      }
    } catch { /* file:// or missing */ }
    try {
      const rawChars = localStorage.getItem(charsKey());
      if (rawChars) {
        const parsed = JSON.parse(rawChars);
        if (Array.isArray(parsed)) state.characters = parsed;
      }
    } catch { /* ignore */ }
    try {
      const rawExprs = localStorage.getItem(exprsKey());
      if (rawExprs) {
        const parsed = JSON.parse(rawExprs);
        if (Array.isArray(parsed)) state.expressions = parsed;
      }
    } catch { /* ignore */ }
  }

  function saveCharsLocal() {
    localStorage.setItem(charsKey(), JSON.stringify(state.characters));
  }

  function saveExprsLocal() {
    localStorage.setItem(exprsKey(), JSON.stringify(state.expressions));
  }

  function renderCharSelect() {
    const sel = els.selChar;
    const prev = sel.value;
    sel.innerHTML = "";

    if (state.characters.length === 0) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = t("charGroup.noCharYet");
      opt.disabled = true;
      opt.selected = true;
      sel.appendChild(opt);
      return;
    }

    for (const ch of state.characters) {
      const opt = document.createElement("option");
      opt.value = ch;
      opt.textContent = ch;
      sel.appendChild(opt);
    }
    if (prev && state.characters.includes(prev)) sel.value = prev;
  }

  async function addCharacter() {
    const name = prompt(t("messages.promptCharName"));
    if (name == null) return;
    const trimmed = String(name).trim();
    if (!trimmed) {
      alert(t("messages.charNameRequired"));
      return;
    }
    if (state.characters.includes(trimmed)) {
      alert(t("messages.charExists"));
      return;
    }

    if ((await ProjectLoader.isServerMode()) && projectFolder()) {
      try {
        const out = await ProjectLoader.addCharacter(projectFolder(), trimmed);
        state.characters = out.characters || [...state.characters, trimmed];
      } catch (e) {
        alert(e.message);
        return;
      }
    } else {
      state.characters.push(trimmed);
      saveCharsLocal();
    }

    renderCharSelect();
    els.selChar.value = trimmed;
  }

  async function removeCharacter() {
    const name = String(els.selChar.value || "").trim();
    if (!name) {
      alert(t("messages.needChar"));
      return;
    }
    if (!confirm(t("messages.removeCharConfirm", { name }))) return;

    if ((await ProjectLoader.isServerMode()) && projectFolder()) {
      try {
        const out = await ProjectLoader.removeCharacter(projectFolder(), name);
        state.characters = out.characters || state.characters.filter((c) => c !== name);
      } catch (e) {
        alert(e.message);
        return;
      }
    } else {
      state.characters = state.characters.filter((c) => c !== name);
      saveCharsLocal();
    }

    renderCharSelect();
    if (state.characters.length) {
      els.selChar.value = state.characters[0];
    }
  }

  function renderExprSelect() {
    const sel = els.selExpr;
    const prev = sel.value;
    sel.innerHTML = "";

    if (state.expressions.length === 0) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = t("charGroup.noExprYet");
      opt.disabled = true;
      opt.selected = true;
      sel.appendChild(opt);
      return;
    }

    for (const ex of state.expressions) {
      const opt = document.createElement("option");
      opt.value = ex;
      opt.textContent = ex;
      sel.appendChild(opt);
    }
    if (prev && state.expressions.includes(prev)) sel.value = prev;
  }

  async function addExpression() {
    const name = prompt(t("messages.promptExprName"));
    if (name == null) return;
    const trimmed = String(name).trim();
    if (!trimmed) {
      alert(t("messages.exprNameRequired"));
      return;
    }
    if (state.expressions.includes(trimmed)) {
      alert(t("messages.exprExists"));
      return;
    }

    if ((await ProjectLoader.isServerMode()) && projectFolder()) {
      try {
        const out = await ProjectLoader.addExpression(projectFolder(), trimmed);
        state.expressions = out.expressions || [...state.expressions, trimmed];
      } catch (e) {
        alert(e.message);
        return;
      }
    } else {
      state.expressions.push(trimmed);
      saveExprsLocal();
    }

    renderExprSelect();
    els.selExpr.value = trimmed;
  }

  async function removeExpression() {
    const name = String(els.selExpr.value || "").trim();
    if (!name) {
      alert(t("messages.needExpr"));
      return;
    }
    if (!confirm(t("messages.removeExprConfirm", { name }))) return;

    if ((await ProjectLoader.isServerMode()) && projectFolder()) {
      try {
        const out = await ProjectLoader.removeExpression(projectFolder(), name);
        state.expressions = out.expressions || state.expressions.filter((ex) => ex !== name);
      } catch (e) {
        alert(e.message);
        return;
      }
    } else {
      state.expressions = state.expressions.filter((ex) => ex !== name);
      saveExprsLocal();
    }

    renderExprSelect();
    if (state.expressions.length) {
      els.selExpr.value = state.expressions[0];
    }
  }

  function needsCharacter(key) {
    return key === "say" || key === "sprite-show" || key === "sprite-change" || key === "sprite-hide";
  }

  function needsExpression(key) {
    return key === "sprite-show" || key === "sprite-change";
  }

  function saveScriptList() {
    ScriptFlowSync.writeScriptList(gameId, state.scripts);
    if (projectFolder()) {
      ScriptFlowSync.persistScriptList(projectFolder(), state.scripts).catch((e) => {
        console.warn("[script-editor] 同步剧本列表失败:", e);
      });
    }
  }

  function escapeHtml(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function closeMentionsPopover() {
    mentionsPopoverEl?.remove();
    mentionsPopoverEl = null;
  }

  function navigateToMention(m) {
    if (!m || typeof WritingBacklinks === "undefined") return;
    closeMentionsPopover();
    if (typeof GameStore !== "undefined") GameStore.setNavGame(game);
    location.href = WritingBacklinks.buildMentionUrl(gameId, m);
  }

  function mentionItemLabel(m) {
    return m.title || `${m.bookTitle} › ${m.chapterTitle}`;
  }

  function openMentionsPopover(mentions, anchorEl) {
    closeMentionsPopover();
    if (!mentions?.length) return;
    if (mentions.length === 1) {
      navigateToMention(mentions[0]);
      return;
    }

    const pop = document.createElement("div");
    pop.className = "se-mentions-popover";
    pop.innerHTML = `
      <div class="se-mentions-head">${escapeHtml(t("mentions.panelTitle"))}</div>
      <ul class="se-mentions-list">
        ${mentions
          .map(
            (m, i) => `<li>
              <button type="button" class="se-mentions-item" data-idx="${i}">
                <span class="se-mentions-item-title">${escapeHtml(mentionItemLabel(m))}</span>
                <span class="se-mentions-item-sub">${escapeHtml(`${m.bookTitle} › ${m.chapterTitle}`)}</span>
              </button>
            </li>`,
          )
          .join("")}
      </ul>
    `;
    document.body.appendChild(pop);
    mentionsPopoverEl = pop;

    pop.querySelectorAll(".se-mentions-item").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        navigateToMention(mentions[Number(btn.dataset.idx)]);
      });
    });

    const rect = anchorEl.getBoundingClientRect();
    pop.style.left = `${Math.min(rect.left, window.innerWidth - pop.offsetWidth - 8)}px`;
    pop.style.top = `${rect.bottom + 4}px`;
    requestAnimationFrame(() => {
      const popRect = pop.getBoundingClientRect();
      if (popRect.bottom > window.innerHeight - 8) {
        pop.style.top = `${Math.max(8, rect.top - popRect.height - 4)}px`;
      }
      if (popRect.right > window.innerWidth - 8) {
        pop.style.left = `${Math.max(8, window.innerWidth - popRect.width - 8)}px`;
      }
    });
  }

  function getScriptMentions(scriptName) {
    return mentionsIndex[scriptName] || { file: [], lines: {} };
  }

  async function refreshAllMentions() {
    if (typeof WritingBacklinks === "undefined") {
      mentionsIndex = {};
      renderScriptList();
      updateLineNumbers();
      return;
    }
    try {
      mentionsIndex = await WritingBacklinks.findAllScriptMentions(projectFolder());
    } catch (e) {
      console.warn("[script-editor] 扫描笔记提及失败:", e);
      mentionsIndex = {};
    }
    renderScriptList();
    updateLineNumbers();
  }

  function bindMentionsUi() {
    document.addEventListener("click", (e) => {
      if (!mentionsPopoverEl) return;
      if (e.target.closest(".se-mentions-popover")) return;
      closeMentionsPopover();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeMentionsPopover();
    });
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime || "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const INSERT_KEY_MAP = {
    scene: "scene",
    step: "step",
    say: "say",
    "sprite-show": "spriteShow",
    "sprite-change": "spriteChange",
    "sprite-hide": "spriteHide",
    bg: "bg",
    "image-show": "imageShow",
    "image-hide": "imageHide",
    video: "video",
    "video-stop": "videoStop",
    bgm: "bgm",
    "bgm-stop": "bgmStop",
    se: "se",
    "se-stop": "seStop",
    wait: "wait",
    effect: "effect",
    "animation-play": "animationPlay",
    "animation-stop": "animationStop",
    "ui-animation-play": "uiAnimationPlay",
    "ui-animation-stop": "uiAnimationStop",
    "scene-camera-play": "sceneCameraPlay",
    "scene-camera-stop": "sceneCameraStop",
    "layer-hide": "layerHide",
    "layer-show": "layerShow",
    choice: "choice",
    "if-block": "ifBlock",
    "loop-block": "loopBlock",
    "loop-break": "loopBreak",
    "var-set": "varSet",
    "var-add": "varAdd",
    "key-set": "keySet",
    "key-remove": "keyRemove",
    "jump-script": "jumpScript",
  };

  function resolveInsertTemplate(key) {
    const tplKey = INSERT_KEY_MAP[key] || key;
    const tpl = getTemplates()[tplKey];
    if (tpl == null) return "";
    return typeof tpl === "function" ? tpl() : tpl;
  }

  function buildInsertContext() {
    const others = state.scripts.filter((s) => s !== state.current);
    return {
      character: els.selChar.value,
      expression: els.selExpr.value,
      sceneCamera: state.sceneCameraAnimations[0]?.name || "",
      scriptA: others[0] || state.scripts[0] || "剧本名",
      scriptB: others[1] || others[0] || state.scripts[0] || "剧本名",
      chapter: state.scripts.find((s) => s !== state.current) || state.scripts[0] || "",
    };
  }

  function getTemplates() {
    if (typeof ScriptCommands === "undefined") return {};
    syncScriptLocale();
    return ScriptCommands.getInsertTemplates(ScriptCommands.getActiveLocale(), buildInsertContext());
  }

  function syncScriptLocale() {
    if (typeof ScriptCommands === "undefined") return;
    if (typeof StudioLocale !== "undefined") {
      StudioLocale.syncActiveLocale();
      ScriptCommands.setActiveLocale(StudioLocale.getActiveLocale());
      return;
    }
    try {
      const stored = localStorage.getItem("vn_script_locale");
      if (stored && ScriptCommands.SUPPORTED_LOCALES?.includes(stored)) {
        ScriptCommands.setActiveLocale(stored);
      }
    } catch {
      /* ignore */
    }
  }

  function applyEditorLabels() {
    if (typeof StudioLocale === "undefined") return;
    StudioLocale.syncActiveLocale();
    syncScriptLocale();
    StudioLocale.applyDomLabels();

    const toolbar = StudioLocale.getScriptEditorToolbar();
    const dropdownSuffix = " ▾";

    document.querySelectorAll("[data-toolbar-key]").forEach((el) => {
      const key = el.dataset.toolbarKey;
      const label = toolbar[key];
      if (!label) return;
      el.textContent = el.hasAttribute("data-toolbar-dropdown")
        ? `${label}${dropdownSuffix}`
        : label;
    });

    if (game) {
      document.title = t("pageTitle", { name: game.name });
      els.pageTitle.textContent = t("pageTitle", { name: game.name });
    } else {
      document.title = t("documentTitle");
    }

    updateServerActionButtons().catch(() => {});
    renderCharSelect();
    renderExprSelect();
    renderScriptList();
    updateContentLocaleUi();
  }

  function applyToolbarLabels() {
    applyEditorLabels();
  }

  function bindLocaleSync() {
    window.addEventListener("storage", (e) => {
      if (e.key !== "vn_script_locale") return;
      applyEditorLabels();
      autocomplete?.updateHintBar();
      if (state.current) {
        validate();
        updateRangeHint();
      }
    });
  }

  function newScriptTemplate(name) {
    syncScriptLocale();
    if (typeof ScriptCommands !== "undefined") {
      return ScriptCommands.newScriptTemplate(name, ScriptCommands.getActiveLocale());
    }
    return `═══════════════════════════════════════
场景：${name}
时间：
═══════════════════════════════════════

`;
  }

  function getEditor() {
    return els.editor;
  }

  function getHistory(name, locale) {
    const key = historyStorageKey(name, locale);
    if (!histories[key]) {
      histories[key] = {
        stack: [],
        pointer: -1,
        isOperation: false,
        debounceTimer: null,
      };
    }
    return histories[key];
  }

  function captureSnapshot() {
    if (isContentLanMode()) {
      return {
        value: buildLanFileText(),
        start: 0,
        end: 0,
      };
    }
    const ta = getEditor();
    return {
      value: ta.value,
      start: ta.selectionStart,
      end: ta.selectionEnd,
    };
  }

  function updateUndoRedoButtons() {
    if (!state.current) {
      els.btnUndo.disabled = true;
      els.btnRedo.disabled = true;
      return;
    }
    const h = activeHistory();
    els.btnUndo.disabled = h.pointer <= 0;
    els.btnRedo.disabled = h.pointer >= h.stack.length - 1;
  }

  function initHistory(name, content, locale) {
    const h = getHistory(name, locale ?? activeContentLocale());
    clearTimeout(h.debounceTimer);
    h.debounceTimer = null;
    h.isOperation = true;
    h.stack = [{ value: content, start: 0, end: 0 }];
    h.pointer = 0;
    h.isOperation = false;
    updateUndoRedoButtons();
  }

  function pushHistoryNow() {
    if (!state.current) return;
    const h = activeHistory();
    if (h.isOperation) return;

    clearTimeout(h.debounceTimer);
    h.debounceTimer = null;

    const snap = captureSnapshot();
    const top = h.stack[h.pointer];
    if (
      top &&
      top.value === snap.value &&
      top.start === snap.start &&
      top.end === snap.end
    ) {
      return;
    }

    if (h.pointer < h.stack.length - 1) {
      h.stack = h.stack.slice(0, h.pointer + 1);
    }

    h.stack.push(snap);
    if (h.stack.length > HISTORY_MAX) {
      h.stack.shift();
    } else {
      h.pointer++;
    }
    updateUndoRedoButtons();
  }

  function scheduleHistoryPush() {
    if (!state.current) return;
    const h = activeHistory();
    if (h.isOperation) return;
    clearTimeout(h.debounceTimer);
    h.debounceTimer = setTimeout(() => pushHistoryNow(), HISTORY_DEBOUNCE_MS);
  }

  function flushHistory() {
    const h = activeHistory();
    if (h.debounceTimer) {
      clearTimeout(h.debounceTimer);
      h.debounceTimer = null;
      pushHistoryNow();
    }
  }

  async function applySnapshot(snap) {
    const h = activeHistory();
    h.isOperation = true;
    if (isContentLanMode()) {
      const parsed = ScriptLocale.parseScriptLanFile(snap.value);
      lanEditor?.setContent({
        master: state.lanMasterText || lanEditor.getMasterText(),
        rangeList: state.lanRanges,
        entryMap: parsed.entries,
      });
      getEditor().value = state.lanMasterText || "";
    } else {
      const ta = getEditor();
      ta.value = snap.value;
      const len = snap.value.length;
      ta.selectionStart = Math.min(snap.start, len);
      ta.selectionEnd = Math.min(snap.end, len);
      updateResourceHighlight();
      autocomplete?.close();
      autocomplete?.updateHintBar();
    }
    h.isOperation = false;
    updateLineNumbers();
    scheduleValidate();
    scheduleSave();
    updateUndoRedoButtons();
  }

  function undo() {
    if (!state.current) return;
    flushHistory();
    const h = activeHistory();
    if (h.pointer <= 0) return;
    h.pointer--;
    applySnapshot(h.stack[h.pointer]);
    if (isContentLanMode()) {
      els.lanSurface?.focus();
    } else {
      getEditor().focus();
    }
  }

  function redo() {
    if (!state.current) return;
    const h = activeHistory();
    if (h.pointer >= h.stack.length - 1) return;
    h.pointer++;
    applySnapshot(h.stack[h.pointer]);
    if (isContentLanMode()) {
      els.lanSurface?.focus();
    } else {
      getEditor().focus();
    }
  }

  function getInsertAtNewLine() {
    const ta = getEditor();
    const pos = ta.selectionStart;
    const text = ta.value;
    const lineStart = text.lastIndexOf("\n", pos - 1) + 1;
    const lineEnd = text.indexOf("\n", pos);
    const lineEndPos = lineEnd === -1 ? text.length : lineEnd;
    const currentLine = text.slice(lineStart, lineEndPos);

    if (currentLine.trim() === "") {
      return { pos, prefix: "" };
    }
    return { pos: lineEndPos, prefix: "\n" };
  }

  function insertAtDocumentEnd(text) {
    pushHistoryNow();
    const ta = getEditor();
    let value = ta.value.replace(/\r\n/g, "\n");
    if (value.length && !/\n$/.test(value)) value += "\n";
    if (value.length && !/\n\n$/.test(value)) value += "\n";
    ta.value = value + text;
    ta.selectionStart = ta.selectionEnd = ta.value.length;
    ta.focus();
    onEdit();
    validate();
  }

  function insertText(text, ensureNewLine = false) {
    pushHistoryNow();
    const ta = getEditor();
    let start = ta.selectionStart;
    let end = ta.selectionEnd;

    if (ensureNewLine) {
      const at = getInsertAtNewLine();
      start = end = at.pos;
      text = at.prefix + text;
    }

    const before = ta.value.slice(0, start);
    const after = ta.value.slice(end);
    ta.value = before + text + after;
    const pos = start + text.length;
    ta.selectionStart = ta.selectionEnd = pos;
    ta.focus();
    onEdit();
  }

  function insertWithCursor(text, cursorOffsetFromEnd, ensureNewLine = false) {
    pushHistoryNow();
    const ta = getEditor();
    let start = ta.selectionStart;
    let end = ta.selectionEnd;

    if (ensureNewLine) {
      const at = getInsertAtNewLine();
      start = end = at.pos;
      text = at.prefix + text;
    }

    const before = ta.value.slice(0, start);
    const after = ta.value.slice(end);
    ta.value = before + text + after;
    const pos = start + text.length - (cursorOffsetFromEnd || 0);
    ta.selectionStart = ta.selectionEnd = pos;
    ta.focus();
    onEdit();
  }

  function getEditorLineHeight() {
    const style = getComputedStyle(els.editor);
    return parseFloat(style.lineHeight) || 21;
  }

  function jumpToLine(lineNo) {
    if (!lineNo || lineNo < 1) return;
    if (isContentLanMode() && els.lanSurface) {
      const lineEl = els.lanSurface.querySelector(`.se-lan-line[data-line="${lineNo}"]`);
      if (!lineEl) return;
      lineEl.scrollIntoView({ block: "center" });
      const editable = lineEl.querySelector(".se-lan-editable");
      if (editable) editable.focus();
      return;
    }
    const editor = getEditor();
    const lines = editor.value.split("\n");
    if (lineNo > lines.length) return;

    let pos = 0;
    for (let i = 0; i < lineNo - 1; i++) pos += lines[i].length + 1;
    const lineLen = lines[lineNo - 1].length;

    editor.focus();
    editor.setSelectionRange(pos, pos + lineLen);

    const lineHeight = getEditorLineHeight();
    const paddingTop = parseFloat(getComputedStyle(editor).paddingTop) || 14;
    editor.scrollTop = Math.max(0, paddingTop + (lineNo - 1) * lineHeight - editor.clientHeight / 3);
    updateErrorHighlight();
  }

  function updateErrorHighlight() {
    const overlay = els.errorHighlight;
    if (!overlay) return;

    if (!state.errorLine) {
      overlay.hidden = true;
      return;
    }

    const editor = els.editor;
    const lineHeight = getEditorLineHeight();
    const paddingTop = parseFloat(getComputedStyle(editor).paddingTop) || 14;

    overlay.hidden = false;
    overlay.style.top = `${paddingTop + (state.errorLine - 1) * lineHeight - editor.scrollTop}px`;
    overlay.style.height = `${lineHeight}px`;
  }

  function setErrorLine(lineNo) {
    state.errorLine = lineNo && lineNo > 0 ? lineNo : null;
    updateLineNumbers();
    updateErrorHighlight();
  }

  function resolveErrorLine(text, result) {
    return ScriptSyntax.locateErrorLine(text, result.error, result.line);
  }

  function setDebugLine(lineNo) {
    state.debugLine = lineNo && lineNo > 0 ? lineNo : null;
    updateLineNumbers();
    if (state.debugLine) jumpToLine(state.debugLine);
  }

  function updateLineNumbers() {
    const sourceText = isContentLanMode()
      ? state.lanMasterText || lanEditor?.getMasterText?.() || ""
      : getEditor().value;
    const lines = sourceText.split("\n").length;
    const errLine = state.errorLine;
    const debugLine = state.debugLine;
    const range = state.current
      ? ScriptDebug.loadRange(gameId, state.current)
      : { start: null, end: null };
    const scriptLines = state.current ? getScriptMentions(state.current).lines : {};
    const parts = [];
    for (let i = 1; i <= lines; i++) {
      let cls = "se-ln";
      if (i === errLine) cls += " se-ln--err";
      else if (i === debugLine) cls += " se-ln--debug";
      if (range.start === i) cls += " se-ln--bp-start";
      if (range.end === i) cls += " se-ln--bp-end";
      const lineMentions = scriptLines[i] || [];
      if (lineMentions.length) cls += " se-ln--mention";
      const mentionBtn =
        lineMentions.length > 0
          ? `<button type="button" class="se-ln-mention-btn" data-line="${i}" title="${escapeHtml(t("mentions.lineHint", { count: lineMentions.length }))}">${lineMentions.length}</button>`
          : "";
      parts.push(
        `<span class="${cls}" data-line="${i}"><span class="se-ln-num">${i}</span>${mentionBtn}</span>`,
      );
    }
    els.lineNumbers.innerHTML = parts.join("");
    const scrollTop = isContentLanMode()
      ? els.lanSurface?.scrollTop || 0
      : getEditor().scrollTop;
    els.lineNumbers.scrollTop = scrollTop;
  }

  function bindBreakpointGutter() {
    els.lineNumbers.addEventListener("click", (event) => {
      const mentionBtn = event.target.closest(".se-ln-mention-btn");
      if (mentionBtn) {
        event.preventDefault();
        event.stopPropagation();
        const line = Number(mentionBtn.dataset.line);
        const list = state.current ? getScriptMentions(state.current).lines[line] || [] : [];
        openMentionsPopover(list, mentionBtn);
        return;
      }
      const target = event.target.closest(".se-ln");
      if (!target || !state.current) return;
      const line = Number(target.dataset.line);
      if (!Number.isInteger(line) || line <= 0) return;
      if (event.shiftKey) {
        ScriptDebug.setEnd(gameId, state.current, line);
      } else {
        ScriptDebug.setStart(gameId, state.current, line);
      }
      updateLineNumbers();
      updateRangeHint();
    });
  }

  function updateRangeHint() {
    if (!state.current) return;
    const range = ScriptDebug.loadRange(gameId, state.current);
    if (ScriptDebug.hasRange(range)) {
      els.statusDraft.textContent = t("status.debugRange", { start: range.start, end: range.end });
      els.statusDraft.className = "";
    }
  }

  async function updateFlowWarnings(result) {
    if (!result?.ok || !result?.script?.steps || !projectFolder() || !state.current) return;
    try {
      const graph = await ScriptFlowSync.loadFlow(gameId, projectFolder());
      const jumps = ScriptCompiler.collectJumpTargets(result.script.steps);
      const warnings = ScriptFlowSync.checkJumpWarnings(
        state.current,
        jumps,
        graph,
      );
      if (warnings.length) {
        els.statusDraft.textContent = `⚠ ${warnings.join(localeListSeparator())}`;
        els.statusDraft.className = "se-status-warn";
      } else if (!state.dirty) {
        els.statusDraft.className = "";
      }
    } catch { /* ignore */ }
  }

  function validate(opts = {}) {
    syncScriptLocale();
    if (isContentLanMode()) {
      return validateLanContent(opts);
    }
    const text = getEditor().value;
    const meta = buildCompileMeta(state.current);
    const result = ScriptCompiler.compileSafe(text, meta);

    if (result.ok) {
      setErrorLine(null);
      els.statusStats.className = "se-status-ok";
      els.statusStats.textContent = t("status.compileOk", {
        steps: result.steps,
        commands: result.commands,
      });
      els.statusStats.title = "";
      els.btnRun.disabled = false;
      autocomplete?.updateHintBar();
      updateFlowWarnings(result);
      return result;
    }

    const line = resolveErrorLine(text, result);
    setErrorLine(line);

    els.statusStats.className = "se-status-err";
    const lineHint = line ? t("status.lineHint", { line }) : "";
    els.statusStats.textContent = t("status.compileErr", { error: result.error, lineHint });
    els.statusStats.title = line ? t("status.jumpToError") : "";
    els.btnRun.disabled = true;
    autocomplete?.showErrorHint(result.error, line);

    if (opts.jumpToError && line) jumpToLine(line);
    return result;
  }

  function validateLanContent(opts = {}) {
    if (typeof ScriptLocale === "undefined") {
      els.statusStats.className = "se-status-err";
      els.statusStats.textContent = t("compiler.notLoadedDetail");
      els.btnRun.disabled = true;
      return { ok: false };
    }

    const masterText = getMasterScriptTextSync(state.current);
    if (!String(masterText).trim()) {
      setErrorLine(null);
      els.statusStats.className = "se-status-err";
      els.statusStats.textContent = t("lan.validateMasterMissing");
      els.btnRun.disabled = true;
      return { ok: false };
    }

    const meta = buildCompileMeta(state.current);
    const compiled = ScriptCompiler.compileSafe(masterText, meta);
    if (!compiled.ok) {
      const line = resolveErrorLine(masterText, compiled);
      setErrorLine(line);
      els.statusStats.className = "se-status-err";
      const lineHint = line ? t("status.lineHint", { line }) : "";
      els.statusStats.textContent = t("lan.validateMasterErr", {
        error: compiled.error,
      }) + lineHint;
      els.btnRun.disabled = true;
      return compiled;
    }

    const sites = ScriptLocale.scanTranslatableSites(compiled.script);
    if (!sites.length) {
      setErrorLine(null);
      els.statusStats.className = "se-status-warn";
      els.statusStats.textContent = t("lan.noSites");
      els.btnRun.disabled = false;
      return { ok: true, sites: [] };
    }

    const parsed = ScriptLocale.parseScriptLanFile(buildLanFileText());
    const validation = ScriptLocale.validateLanEntries(sites, parsed.entries);
    const filled = sites.filter((site) => {
      const val = parsed.entries.get(site.ref);
      return val != null && String(val).trim() !== "";
    }).length;

    if (!validation.ok) {
      els.statusStats.className = "se-status-err";
      els.statusStats.textContent = t("lan.validateWarn", {
        missing: validation.missingRefs.length,
        unknown: validation.unknownRefs.join(", ") || "—",
      });
      els.btnRun.disabled = true;
      return { ok: false, validation };
    }

    setErrorLine(null);
    els.statusStats.className = validation.missingRefs.length ? "se-status-warn" : "se-status-ok";
    els.statusStats.textContent =
      validation.missingRefs.length > 0
        ? t("lan.validateWarn", {
            missing: validation.missingRefs.length,
            unknown: "—",
          })
        : t("lan.validateOk", { filled, total: sites.length });
    els.btnRun.disabled = false;
    return { ok: true, sites, validation, filled };
  }

  function scheduleValidate() {
    clearTimeout(state.validateTimer);
    validate();
    state.validateTimer = setTimeout(validate, 200);
  }

  async function persistLanToDisk(text, scriptName, locale) {
    const name = scriptName || state.current;
    const loc = locale || activeContentLocale();
    const folder = projectFolder();
    if (!name || !folder || !loc || !ScriptLocale?.isLanLocale(loc) || typeof ProjectLoader === "undefined") {
      return null;
    }
    const server = await ProjectLoader.isServerMode();
    if (!server) return null;
    await ProjectLoader.saveScriptLan(folder, name, loc, text);
    return ProjectLoader.getScriptLan(folder, name, loc);
  }

  async function persistScriptToDisk(text, scriptName) {
    const name = scriptName || state.current;
    const folder = projectFolder();
    if (!name || !folder || typeof ProjectLoader === "undefined") return null;
    const server = await ProjectLoader.isServerMode();
    if (!server) return null;
    await ProjectLoader.saveScriptSource(folder, name, text);
    let result = null;
    try {
      result = await ProjectLoader.getScriptSource(folder, name);
    } catch {
      result = null;
    }
    if (result?.exists) {
      ScriptFlowSync.writeDraftMeta(gameId, name, {
        savedAt: Date.now(),
        diskMtime: result.mtimeMs ?? null,
      });
      return result;
    }
    // 写入已成功，读回校验失败时仍视为已保存，避免小点卡死
    ScriptFlowSync.writeDraftMeta(gameId, name, {
      savedAt: Date.now(),
      diskMtime: null,
    });
    return { exists: true, ok: true, text };
  }

  async function updateServerActionButtons() {
    const folder = projectFolder();
    const hasScript = Boolean(state.current);
    let server = false;
    try {
      server = typeof ProjectLoader !== "undefined" && (await ProjectLoader.isServerMode());
    } catch { /* ignore */ }

    if (els.btnSaveDisk) {
      els.btnSaveDisk.disabled = !hasScript || !folder;
      if (!hasScript) {
        els.btnSaveDisk.title = t("saveDisk.noScript");
      } else if (!folder) {
        els.btnSaveDisk.title = t("saveDisk.noFolder");
      } else if (!server) {
        els.btnSaveDisk.title = t("saveDisk.noServer", { origin: location.origin });
      } else if (isContentLanMode()) {
        els.btnSaveDisk.title = t("lan.saveTitle", {
          folder,
          name: state.current,
          locale: activeContentLocale(),
        });
      } else {
        els.btnSaveDisk.title = t("saveDisk.saveTitle", {
          folder,
          name: state.current,
        });
      }
    }
    if (els.btnReloadDisk) {
      els.btnReloadDisk.disabled = !hasScript;
    }
    if (els.btnLanSkeleton) {
      els.btnLanSkeleton.hidden = !hasScript || !isContentLanMode();
    }
  }

  function markScriptUnsaved(name, locale) {
    const scriptName = name || state.current;
    if (!scriptName) return;
    const loc = locale ?? activeContentLocale();
    if (loc === masterEditorLocale()) {
      state.unsavedOnDisk.add(scriptName);
    } else {
      state.unsavedLanOnDisk.add(lanUnsavedKey(scriptName, loc));
    }
    renderScriptList();
  }

  function markScriptSaved(name, locale) {
    const scriptName = name || state.current;
    if (!scriptName) return;
    const loc = locale ?? activeContentLocale();
    if (loc === masterEditorLocale()) {
      state.unsavedOnDisk.delete(scriptName);
    } else {
      state.unsavedLanOnDisk.delete(lanUnsavedKey(scriptName, loc));
    }
    renderScriptList();
  }

  function isScriptLanUnsynced(name, locale) {
    return state.unsavedLanOnDisk.has(lanUnsavedKey(name, locale));
  }

  function isAnyScriptUnsynced(name) {
    if (state.unsavedOnDisk.has(name)) return true;
    for (const loc of ScriptLocale?.CONTENT_LOCALES || ["zh", "en", "ja"]) {
      if (state.unsavedLanOnDisk.has(lanUnsavedKey(name, loc))) return true;
    }
    return false;
  }

  async function getScriptTextForCompare(name) {
    if (name === state.current) return getEditor().value;
    const draft = localStorage.getItem(draftKey(name));
    if (draft !== null) return draft;
    const disk = await ScriptFlowSync.readDiskScript(game, projectFolder(), name);
    return disk.text ?? "";
  }

  async function isScriptUnsyncedFromDisk(name) {
    const master = masterEditorLocale();
    const loc = name === state.current ? activeContentLocale() : master;
    if (loc !== master) {
      const text =
        name === state.current && activeContentLocale() === loc
          ? buildLanFileText(name, loc)
          : (localStorage.getItem(draftLanKey(name, loc)) ??
            (await readDiskLanScript(name, loc)).text ??
            "");
      const disk = await readDiskLanScript(name, loc);
      if (disk.text == null) return Boolean(String(text).trim());
      return !textsEqualForSave(text, disk.text);
    }
    const text = await getScriptTextForCompare(name);
    const disk = await ScriptFlowSync.readDiskScript(game, projectFolder(), name);
    if (disk.text == null) return Boolean(String(text).trim());
    return !textsEqualForSave(text, disk.text);
  }

  function saveDraft() {
    if (!state.current) return;
    if (isContentLanMode()) {
      const text = buildLanFileText();
      localStorage.setItem(draftLanKey(state.current, activeContentLocale()), text);
    } else {
      const text = getEditor().value;
      localStorage.setItem(draftKey(state.current), text);
    }
    state.dirty = false;
    const now = new Date().toLocaleTimeString(localeTimeTag(), { hour: "2-digit", minute: "2-digit" });
    const unsaved = isContentLanMode()
      ? isScriptLanUnsynced(state.current, activeContentLocale())
      : state.unsavedOnDisk.has(state.current);
    const unsavedHint = unsaved ? t("status.unsavedSuffix") : "";
    els.statusDraft.textContent = t("status.draftSaved", { time: now, unsaved: unsavedHint });
    els.statusDraft.className = unsaved ? "se-status-warn" : "";
  }

  /** 离开当前编辑上下文前：取消 debounce 并立即写入 localStorage 草稿 */
  function flushDraftNow() {
    clearTimeout(state.saveTimer);
    state.saveTimer = null;
    if (state.current) saveDraft();
  }

  async function saveToDisk() {
    if (!state.current) return;
    clearTimeout(state.saveTimer);
    state.saveTimer = null;

    const loc = activeContentLocale();
    const master = masterEditorLocale();
    const text = isContentLanMode() ? buildLanFileText() : getEditor().value;

    // 草稿与即将写入磁盘的内容保持一致，避免保存后比较再次标脏
    if (isContentLanMode()) {
      localStorage.setItem(draftLanKey(state.current, loc), text);
    } else {
      localStorage.setItem(draftKey(state.current), text);
    }
    state.dirty = false;

    if (els.btnSaveDisk) els.btnSaveDisk.disabled = true;
    try {
      if (!(await ProjectLoader.isServerMode())) {
        alert(t("saveDisk.serverRequired", { origin: location.origin }));
        return;
      }
      const folder = projectFolder();
      if (!folder) {
        alert(t("saveDisk.noFolderAlert"));
        return;
      }

      if (isContentLanMode()) {
        const result = await persistLanToDisk(text, state.current, loc);
        if (!result?.exists && result?.ok !== true) {
          throw new Error(t("saveDisk.writeVerifyFailed"));
        }
        markScriptSaved(state.current, loc);
        els.statusDraft.textContent = t("status.savedToDisk", {
          path: `${projectRoot()}/文本/${currentFilenameLabel(state.current, loc)}`,
        });
      } else {
        const result = await persistScriptToDisk(text);
        if (!result?.exists && result?.ok !== true) {
          throw new Error(t("saveDisk.writeVerifyFailed"));
        }
        markScriptSaved(state.current, master);
        els.statusDraft.textContent = t("status.savedToDisk", {
          path: `${projectRoot()}/文本/${state.current}.script.txt`,
        });
      }
      state.dirty = false;
      els.statusDraft.className = "";
      renderScriptList();
    } catch (e) {
      els.statusDraft.textContent = t("status.saveFailed", { message: e.message });
      els.statusDraft.className = "se-status-err";
    } finally {
      await updateServerActionButtons();
    }
  }

  async function refreshUnsavedStatus(name) {
    if (!name) return;

    const masterText =
      name === state.current && !isContentLanMode()
        ? getEditor().value
        : (localStorage.getItem(draftKey(name)) ??
          (await ScriptFlowSync.readDiskScript(game, projectFolder(), name)).text ??
          "");
    const masterDisk = await ScriptFlowSync.readDiskScript(game, projectFolder(), name);
    if (masterDisk.text == null) {
      if (String(masterText).trim()) markScriptUnsaved(name, masterEditorLocale());
      else markScriptSaved(name, masterEditorLocale());
    } else if (!textsEqualForSave(masterText, masterDisk.text)) {
      markScriptUnsaved(name, masterEditorLocale());
    } else {
      markScriptSaved(name, masterEditorLocale());
    }

    for (const loc of ScriptLocale?.CONTENT_LOCALES || ["zh", "en", "ja"]) {
      let lanText;
      if (name === state.current && activeContentLocale() === loc) {
        // 编辑中用重序列化内容；未改动时优先 localStorage（打开时多为磁盘原文），避免格式差误标脏
        lanText = state.dirty
          ? buildLanFileText(name, loc)
          : (localStorage.getItem(draftLanKey(name, loc)) ?? buildLanFileText(name, loc));
      } else {
        lanText =
          localStorage.getItem(draftLanKey(name, loc)) ??
          (await readDiskLanScript(name, loc)).text ??
          "";
      }
      const lanDisk = await readDiskLanScript(name, loc);
      if (lanDisk.text == null) {
        if (String(lanText).trim()) markScriptUnsaved(name, loc);
        else markScriptSaved(name, loc);
      } else if (!textsEqualForSave(lanText, lanDisk.text)) {
        markScriptUnsaved(name, loc);
      } else {
        markScriptSaved(name, loc);
      }
    }
  }

  async function refreshAllUnsavedStatus() {
    for (const name of state.scripts) {
      await refreshUnsavedStatus(name);
    }
    renderScriptList();
  }

  function scheduleSave() {
    state.dirty = true;
    markScriptUnsaved(state.current);
    els.statusDraft.textContent = t("status.editing");
    els.statusDraft.className = "se-status-warn";
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(saveDraft, 600);
  }

  function onEdit(opts = {}) {
    updateLineNumbers();
    scheduleValidate();
    if (!isContentLanMode()) {
      updateResourceHighlight();
    }
    if (!opts.skipHistory) scheduleHistoryPush();
    scheduleSave();
  }

  function renderScriptList() {
    els.scriptList.innerHTML = "";
    state.scripts.forEach((name) => {
      const li = document.createElement("li");
      li.className = `se-script-item${name === state.current ? " active" : ""}`;
      li.dataset.script = name;

      const fileMentions = getScriptMentions(name).file;
      if (fileMentions.length) {
        const badge = document.createElement("button");
        badge.type = "button";
        badge.className = "se-script-mention-badge";
        badge.textContent = String(fileMentions.length);
        badge.title = t("mentions.fileHint", { count: fileMentions.length });
        badge.addEventListener("click", (e) => {
          e.stopPropagation();
          openMentionsPopover(fileMentions, badge);
        });
        li.appendChild(badge);
      } else if (isScriptListUnsaved(name)) {
        const dot = document.createElement("span");
        dot.className = "se-script-unsaved-dot";
        dot.title = t("status.unsavedDot");
        li.appendChild(dot);
      }

      const label = document.createElement("span");
      label.className = "se-script-label";
      label.textContent = name;
      li.appendChild(label);

      if (fileMentions.length && isScriptListUnsaved(name)) {
        const dot = document.createElement("span");
        dot.className = "se-script-unsaved-dot se-script-unsaved-dot--after";
        dot.title = t("status.unsavedDot");
        li.appendChild(dot);
      }

      li.addEventListener("click", () => {
        closeMentionsPopover();
        closeScriptContextMenu();
        switchScript(name);
      });
      li.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        showScriptContextMenu(e.clientX, e.clientY, name);
      });
      els.scriptList.appendChild(li);
    });
  }

  function uniqueCopyName(base) {
    let candidate = `${base}${t("copySuffix")}`;
    let i = 2;
    while (state.scripts.includes(candidate)) {
      candidate = `${base}${t("copySuffix")}${i}`;
      i++;
    }
    return candidate;
  }

  async function renameScript(oldName, newName) {
    const trimmed = newName.trim();
    if (!trimmed || trimmed === oldName) return false;
    if (state.scripts.includes(trimmed)) {
      alert(t("messages.nameExists"));
      return false;
    }

    const idx = state.scripts.indexOf(oldName);
    if (idx === -1) return false;

    if (state.current === oldName) flushDraftNow();

    try {
      await ScriptFlowSync.onScriptRenamed(gameId, projectFolder(), oldName, trimmed);
      state.scripts = await ScriptFlowSync.loadScriptRegistry(gameId, game);
      ScriptFlowSync.writeScriptList(gameId, state.scripts);

      const draft = localStorage.getItem(draftKey(oldName));
      if (draft !== null) {
        localStorage.setItem(draftKey(trimmed), draft);
        localStorage.removeItem(draftKey(oldName));
      }

      const compiled = localStorage.getItem(compiledKey(oldName));
      if (compiled !== null) {
        localStorage.setItem(compiledKey(trimmed), compiled);
        localStorage.removeItem(compiledKey(oldName));
      }

      if (histories[oldName]) {
        histories[trimmed] = histories[oldName];
        delete histories[oldName];
      }
      for (const loc of ScriptLocale?.CONTENT_LOCALES || ["zh", "en", "ja"]) {
        const histKey = `${oldName}@${loc}`;
        const nextHistKey = `${trimmed}@${loc}`;
        if (histories[histKey]) {
          histories[nextHistKey] = histories[histKey];
          delete histories[histKey];
        }
        const lanDraft = localStorage.getItem(draftLanKey(oldName, loc));
        if (lanDraft !== null) {
          localStorage.setItem(draftLanKey(trimmed, loc), lanDraft);
          localStorage.removeItem(draftLanKey(oldName, loc));
        }
        const unsavedKey = lanUnsavedKey(oldName, loc);
        if (state.unsavedLanOnDisk.has(unsavedKey)) {
          state.unsavedLanOnDisk.delete(unsavedKey);
          state.unsavedLanOnDisk.add(lanUnsavedKey(trimmed, loc));
        }
      }

      if (state.current === oldName) {
        state.current = trimmed;
        els.currentFilename.textContent = currentFilenameLabel(trimmed);
      }

      if (state.unsavedOnDisk.has(oldName)) {
        state.unsavedOnDisk.delete(oldName);
        state.unsavedOnDisk.add(trimmed);
      }

      renderScriptList();
      return true;
    } catch (e) {
      alert(t("messages.renameFailed", { message: e.message }));
      return false;
    }
  }

  function promptRenameScript(name) {
    const next = prompt(t("messages.promptRename"), name);
    if (next === null) return;
    renameScript(name, next);
  }

  async function duplicateScript(name) {
    if (state.current === name) flushDraftNow();

    let content = localStorage.getItem(draftKey(name));
    if (content === null) {
      const resolved = await ScriptFlowSync.resolveScriptContent(
        gameId,
        projectFolder(),
        game,
        name,
      );
      content = resolved.text;
    }

    const newName = uniqueCopyName(name);
    try {
      await ScriptFlowSync.onScriptCreated(gameId, projectFolder(), newName, content);
      state.scripts = await ScriptFlowSync.loadScriptRegistry(gameId, game);
      saveScriptList();
      localStorage.setItem(draftKey(newName), content);
      switchScript(newName);
    } catch (e) {
      alert(t("messages.duplicateFailed", { message: e.message }));
    }
  }

  async function deleteScript(name) {
    if (state.scripts.length <= 1) {
      alert(t("messages.keepOneScript"));
      return;
    }
    if (!confirm(t("messages.deleteConfirm", { name }))) {
      return;
    }

    if (state.current === name) flushDraftNow();

    try {
      await ScriptFlowSync.onScriptDeleted(gameId, projectFolder(), name);
      state.scripts = await ScriptFlowSync.loadScriptRegistry(gameId, game);
      saveScriptList();
      localStorage.removeItem(draftKey(name));
      localStorage.removeItem(compiledKey(name));
      state.unsavedOnDisk.delete(name);
      delete histories[name];
      for (const loc of ScriptLocale?.CONTENT_LOCALES || ["zh", "en", "ja"]) {
        localStorage.removeItem(draftLanKey(name, loc));
        state.unsavedLanOnDisk.delete(lanUnsavedKey(name, loc));
        delete histories[`${name}@${loc}`];
      }

      if (state.current === name) {
        switchScript(state.scripts[0]);
      } else {
        renderScriptList();
      }
    } catch (e) {
      alert(t("messages.deleteFailed", { message: e.message }));
    }
  }

  let scriptContextMenu = null;
  let scriptContextTarget = null;

  function closeScriptContextMenu() {
    if (scriptContextMenu) {
      scriptContextMenu.remove();
      scriptContextMenu = null;
      scriptContextTarget = null;
    }
  }

  function showScriptContextMenu(x, y, name) {
    closeScriptContextMenu();
    closeAllDropdowns();
    scriptContextTarget = name;

    const canDelete = state.scripts.length > 1;
    const menu = document.createElement("div");
    menu.className = "se-context-menu";
    menu.innerHTML = `
      <div class="se-context-label">${escapeHtml(name)}</div>
      <button type="button" class="se-context-item" data-action="rename">${escapeHtml(t("contextMenu.rename"))}</button>
      <button type="button" class="se-context-item" data-action="duplicate">${escapeHtml(t("contextMenu.duplicate"))}</button>
      <div class="se-context-divider"></div>
      <button type="button" class="se-context-item se-context-item--danger${canDelete ? "" : " se-context-item--disabled"}" data-action="delete"${canDelete ? "" : " disabled"}>${escapeHtml(t("contextMenu.delete"))}</button>
    `;

    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;

    menu.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn || btn.disabled) return;
      const action = btn.dataset.action;
      const target = scriptContextTarget;
      closeScriptContextMenu();

      if (action === "rename") promptRenameScript(target);
      else if (action === "duplicate") duplicateScript(target);
      else if (action === "delete") deleteScript(target);
    });

    document.body.appendChild(menu);
    scriptContextMenu = menu;

    const rect = menu.getBoundingClientRect();
    if (rect.right > window.innerWidth) {
      menu.style.left = `${Math.max(8, x - rect.width)}px`;
    }
    if (rect.bottom > window.innerHeight) {
      menu.style.top = `${Math.max(8, y - rect.height)}px`;
    }
  }

  function bindScriptContextMenu() {
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".se-context-menu")) closeScriptContextMenu();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeScriptContextMenu();
    });
    window.addEventListener("resize", closeScriptContextMenu);
    els.scriptList.addEventListener("scroll", closeScriptContextMenu);
  }

  async function reloadFromDisk() {
    if (!state.current) return;
    const loc = activeContentLocale();
    const master = masterEditorLocale();
    const confirmMsg =
      loc === master
        ? t("messages.reloadConfirm", { name: state.current })
        : t("lan.reloadConfirm", { name: state.current, locale: loc });
    if (!confirm(confirmMsg)) {
      return;
    }
    if (loc === master) {
      localStorage.removeItem(draftKey(state.current));
      ScriptFlowSync.clearDraftMeta(gameId, state.current);
    } else {
      localStorage.removeItem(draftLanKey(state.current, loc));
    }
    state.dirty = false;
    await openScriptFromDisk(state.current);
    await refreshUnsavedStatus(state.current);
  }

  function updateContentLocaleUi() {
    const lan = isContentLanMode();
    if (els.toolbar) {
      els.toolbar.classList.toggle("se-toolbar--lan-mode", lan);
    }
    if (els.editorWrap) {
      els.editorWrap.classList.toggle("se-editor-wrap--lan-mode", lan);
    }
    if (els.lanSurface) {
      els.lanSurface.hidden = !lan;
    }
    if (els.lanHint) {
      els.lanHint.hidden = false;
      els.lanHint.textContent = lan ? t("contentLocale.lanMode") : t("contentLocale.masterMode");
    }
    if (els.editor) {
      els.editor.placeholder = lan ? "" : t("editorPlaceholder");
      els.editor.readOnly = lan;
    }
    if (els.syntaxBar) {
      els.syntaxBar.hidden = lan;
    }
    if (els.contentLocale) {
      els.contentLocale.value = activeContentLocale();
    }
    if (!lan) {
      updateResourceHighlight();
    }
    updateServerActionButtons().catch(() => {});
  }

  async function switchContentLocale(nextLocale) {
    const master = masterEditorLocale();
    const loc = String(nextLocale ?? master).trim();
    const valid =
      loc === master ||
      (typeof ScriptLocale !== "undefined" && ScriptLocale.CONTENT_LOCALES.includes(loc));
    if (!valid) return;
    if (loc === activeContentLocale()) return;
    flushDraftNow();
    state.contentLocale = loc;
    if (state.current) {
      await openScriptFromDisk(state.current);
      state.dirty = false;
    } else {
      updateContentLocaleUi();
    }
  }

  async function generateLanSkeleton() {
    if (!state.current || !isContentLanMode()) return;
    const folder = projectFolder();
    const loc = activeContentLocale();
    if (!folder) {
      alert(t("saveDisk.noFolderAlert"));
      return;
    }
    try {
      if (!(await ProjectLoader.isServerMode())) {
        alert(t("saveDisk.serverRequired", { origin: location.origin }));
        return;
      }
      await ProjectLoader.buildScriptLanSkeleton(folder, state.current, loc);
      localStorage.removeItem(draftLanKey(state.current, loc));
      await openScriptFromDisk(state.current);
      els.statusDraft.textContent = t("lan.skeletonOk");
      els.statusDraft.className = "";
    } catch (e) {
      alert(t("lan.skeletonFailed", { message: e.message }));
    }
  }

  async function openScriptFromDisk(name) {
    state.current = name;
    state.debugLine = null;
    const loc = activeContentLocale();
    els.currentFilename.textContent = currentFilenameLabel(name, loc);

    let resolved;
    let content;
    if (loc === masterEditorLocale()) {
      resolved = await ScriptFlowSync.resolveScriptContent(
        gameId,
        projectFolder(),
        game,
        name,
      );
      content = resolved.text;
      localStorage.setItem(draftKey(name), content);
      // 从磁盘载入时记录 mtime，供 resolveScriptContent 检测外部修改
      if (resolved.source === "disk" || resolved.overwriteDraft) {
        const disk = await ScriptFlowSync.readDiskScript(game, projectFolder(), name);
        ScriptFlowSync.writeDraftMeta(gameId, name, {
          savedAt: Date.now(),
          diskMtime: disk.mtimeMs ?? null,
        });
      }
    } else {
      resolved = await resolveLanScriptContent(name, loc);
      const loaded = await loadLanEditorView(name, loc, resolved);
      content = loaded.text;
      // 从磁盘打开时用磁盘原文作草稿，避免重序列化格式差导致永远「未写入」
      const draftSeed =
        (resolved.source === "disk" || resolved.overwriteDraft) && resolved.text != null
          ? resolved.text
          : content;
      localStorage.setItem(draftLanKey(name, loc), draftSeed);
    }

    if (!isContentLanMode()) {
      getEditor().value = content;
    }

    const h = getHistory(name, loc);
    const top = h.stack[h.pointer];
    if (!top || top.value !== content) {
      initHistory(name, content, loc);
    } else {
      updateUndoRedoButtons();
    }

    renderScriptList();
    updateLineNumbers();
    validate();
    if (!isContentLanMode()) {
      updateResourceHighlight();
      autocomplete?.updateHintBar();
    }
    els.statusDraft.textContent = resolved.hint || "";
    updateContentLocaleUi();
    updateRangeHint();
    await updateServerActionButtons();
    await refreshUnsavedStatus(name);
    updateLineNumbers();
  }

  async function switchScript(name) {
    if (name === state.current) return;
    flushDraftNow();
    await openScriptFromDisk(name);
    state.dirty = false;
  }

  async function newScript() {
    const name = prompt(t("messages.promptNewScript"));
    if (!name || !name.trim()) return;
    const trimmed = name.trim();
    if (state.scripts.includes(trimmed)) {
      alert(t("messages.scriptExists"));
      return;
    }
    try {
      await ScriptFlowSync.onScriptCreated(gameId, projectFolder(), trimmed);
      state.scripts = await ScriptFlowSync.loadScriptRegistry(gameId, game);
      saveScriptList();
      switchScript(trimmed);
    } catch (e) {
      alert(t("messages.createFailed", { message: e.message }));
    }
  }

  function exportScript() {
    if (!state.current) return;
    saveDraft();
    const content = isContentLanMode() ? buildLanFileText() : getEditor().value;
    downloadFile(currentFilenameLabel(state.current), content);
  }

  function importScript(file) {
    const reader = new FileReader();
    reader.onload = () => {
      const text = reader.result;
      getEditor().value = text;
      initHistory(state.current, text);
      onEdit({ skipHistory: true });
      saveDraft();
    };
    reader.readAsText(file, "UTF-8");
  }

  function saveDebugPrefs() {
    ScriptDebug.savePrefs({
      debugOrigin: els.debugOrigin?.value === "chapter" ? "chapter" : "game",
    });
  }

  function loadDebugPrefs() {
    const prefs = ScriptDebug.loadPrefs();
    if (els.debugOrigin) {
      els.debugOrigin.value = prefs.debugOrigin === "chapter" ? "chapter" : "game";
    }
  }

  function bindDebugPrefs() {
    loadDebugPrefs();
    els.debugOrigin?.addEventListener("change", saveDebugPrefs);
  }

  async function getScriptTextForCompile(name) {
    // 当前打开的剧本以编辑器内容为准（含译本模式下只读展示的主本）
    if (name === state.current) return getEditor().value;
    const draft = localStorage.getItem(draftKey(name));
    if (draft != null) return draft;
    const resolved = await ScriptFlowSync.resolveScriptContent(
      gameId,
      projectFolder(),
      game,
      name,
    );
    return resolved.text ?? "";
  }

  async function flushLanDraftsToDisk(folder) {
    if (!folder || typeof ProjectLoader === "undefined") return;
    const locales = ScriptLocale?.CONTENT_LOCALES || ["zh", "en", "ja"];
    for (const name of state.scripts) {
      for (const loc of locales) {
        const draft = localStorage.getItem(draftLanKey(name, loc));
        if (draft == null) continue;
        const disk = await readDiskLanScript(name, loc);
        if (disk.text === draft) continue;
        await ProjectLoader.saveScriptLan(folder, name, loc, draft);
      }
    }
  }

  async function flushAllScriptSourcesToDisk() {
    const folder = projectFolder();
    if (!folder) throw new Error(t("messages.invalidProjectPath"));
    flushDraftNow();
    for (const name of state.scripts) {
      const text = await getScriptTextForCompile(name);
      await ProjectLoader.saveScriptSource(folder, name, text);
      const result = await ProjectLoader.getScriptSource(folder, name);
      if (result?.exists) {
        ScriptFlowSync.writeDraftMeta(gameId, name, {
          savedAt: Date.now(),
          diskMtime: result.mtimeMs ?? null,
        });
      }
    }
    await flushLanDraftsToDisk(folder);
    await ScriptFlowSync.persistScriptList(folder, state.scripts);
    await refreshAllUnsavedStatus();
  }

  async function compileAllScriptsClient() {
    const scripts = [...state.scripts];
    if (!scripts.length) throw new Error(t("messages.emptyScriptList"));

    const failures = [];
    const successes = [];

    for (const name of scripts) {
      const text = await getScriptTextForCompile(name);
      const meta = buildCompileMeta(name);
      const compiled = ScriptCompiler.compileSafe(text, meta);
      if (!compiled.ok) {
        failures.push({
          name,
          error: compiled.error,
          line: resolveErrorLine(text, compiled),
        });
        continue;
      }
      const json = JSON.stringify(compiled.script, null, 2);
      const js = ScriptCompiler.toJsModule(compiled.script);
      localStorage.setItem(compiledKey(name), JSON.stringify({ json, js }));
      successes.push({
        name,
        steps: compiled.steps,
        commands: compiled.commands,
        script: compiled.script,
      });
    }

    if (failures.length) {
      const err = new Error(
        failures.map((f) => `「${f.name}」: ${f.error}`).join("\n"),
      );
      err.failures = failures;
      throw err;
    }

    return successes;
  }

  async function handleCompileFailures(e) {
    els.statusStats.className = "se-status-err";
    els.statusStats.textContent = t("status.compileFailed");
    els.statusDraft.textContent = t("status.partialCompileFailed");
    const failures = e.failures || [];
    if (failures.length) {
      alert(
        t("messages.compileFailedList", {
          list: failures.map((f) => `「${f.name}」: ${f.error}`).join("\n"),
        }),
      );
      const first = failures[0];
      if (first.name && first.name !== state.current) {
        await switchScript(first.name);
        if (first.line) jumpToLine(first.line);
        validate({ jumpToError: true });
      }
      return;
    }
    alert(e.message || t("messages.compileFailedGeneric"));
  }

  function openDebugRunTarget(range) {
    const origin = els.debugOrigin?.value === "chapter" ? "chapter" : "game";
    ScriptDebug.openDebugPlayer({
      game,
      chapterId: state.current,
      startLine: range.start,
      endLine: range.end,
      debugOrigin: origin,
    });
    const originLabel = origin === "chapter" ? t("debug.originChapter") : t("debug.originGame");
    els.statusDraft.textContent = t("status.debugOriginRange", {
      origin: originLabel,
      start: range.start,
      end: range.end,
    });
  }

  async function runScript() {
    const result = validate({ jumpToError: true });
    if (!result.ok) return;

    flushDraftNow();

    try {
      await ScriptFlowSync.syncFlowJumps(gameId, projectFolder(), state.scripts, game);
    } catch (e) {
      console.warn("[script-flow-sync] 同步 jump 连线失败:", e);
    }

    const openPreview = () => {
      const q = `?chapter=${encodeURIComponent(state.current)}&preview=1&game=${encodeURIComponent(gameId)}`;
      window.open(`${GameStore.gamePage(game, "game.html")}${q}`, "_blank");
    };

    const range = ScriptDebug.loadRange(gameId, state.current);
    const openRunTarget = () => {
      if (ScriptDebug.hasRange(range)) {
        const err = ScriptDebug.validateRange(range);
        if (err) {
          alert(err);
          return;
        }
        openDebugRunTarget(range);
        return;
      }
      openPreview();
    };

    if (!(await ProjectLoader.isServerMode()) || !projectFolder()) {
      alert(t("saveDisk.serverRequired", { origin: location.origin }));
      return;
    }

    els.btnRun.disabled = true;
    try {
      // 运行前将全部草稿写入磁盘，编译与预览均以磁盘文件为准
      await flushAllScriptSourcesToDisk();
      const out = await ProjectLoader.compileAll(projectFolder(), state.scripts);
      if (Array.isArray(out.scripts)) {
        state.scripts = out.scripts;
        saveScriptList();
      }
      const n = out.results?.length ?? state.scripts.length;
      els.statusStats.className = "se-status-ok";
      els.statusStats.textContent = t("status.compiledN", { count: n });
      els.statusDraft.textContent = t("status.compilingOpen", { count: n });
      updateFlowWarnings(result);
      openRunTarget();
    } catch (e) {
      await handleCompileFailures(e);
    } finally {
      els.btnRun.disabled = false;
    }
  }

  function bindToolbar() {
    document.querySelectorAll("[data-insert]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.insert;
        if (needsCharacter(key) && !els.selChar.value) {
          alert(t("messages.needChar"));
          return;
        }
        if (needsExpression(key) && !els.selExpr.value) {
          alert(t("messages.needExpr"));
          return;
        }
        const text = resolveInsertTemplate(key);
        if (key === "say") {
          insertWithCursor(text, 1, true);
        } else if (key === "bg" || key === "bgm" || key === "bgm-stop" || key === "se" || key === "se-stop" || key === "effect" || key === "image-show" || key === "image-hide" || key === "video" || key === "video-stop" || key === "animation-play" || key === "animation-stop" || key === "ui-animation-play" || key === "ui-animation-stop" || key === "scene-camera-play" || key === "scene-camera-stop" || key === "layer-hide" || key === "layer-show") {
          insertWithCursor(text, 1, true);
        } else if (key === "jump-script") {
          insertWithCursor(text, 1, true);
        } else if (key === "choice" || key === "if-block" || key === "loop-block") {
          insertAtDocumentEnd(text);
        } else if (key === "scene") {
          insertText(text, true);
        } else {
          insertText(text + (text.endsWith("\n") ? "" : "\n"), true);
        }
        closeAllDropdowns();
      });
    });
  }

  function closeAllDropdowns() {
    document.querySelectorAll(".se-dropdown.open").forEach((root) => {
      root.classList.remove("open");
      const menu = root.querySelector(".se-dropdown-menu");
      if (menu) menu.hidden = true;
    });
  }

  function bindDropdowns() {
    document.querySelectorAll(".se-dropdown").forEach((root) => {
      const btn = root.querySelector(".se-dropdown-trigger");
      const menu = root.querySelector(".se-dropdown-menu");
      if (!btn || !menu) return;

      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const wasOpen = root.classList.contains("open");
        closeAllDropdowns();
        if (!wasOpen) {
          root.classList.add("open");
          menu.hidden = false;
        }
      });
    });

    document.addEventListener("click", () => closeAllDropdowns());
  }

  const MIN_COMPILER_VERSION = 14;

  function ensureCompilerReady() {
    const v = ScriptCompiler?.COMPILER_VERSION;
    if (typeof v !== "number" || v < MIN_COMPILER_VERSION) {
      els.statusStats.className = "se-status-err";
      const detail =
        typeof v === "number"
          ? t("compiler.versionDetail", { current: v, required: MIN_COMPILER_VERSION })
          : t("compiler.notLoadedDetail");
      els.statusStats.textContent = t("compiler.notLoaded", { detail });
      els.btnRun.disabled = true;
      return false;
    }
    return true;
  }

  function bindContentLocale() {
    els.contentLocale?.addEventListener("change", () => {
      switchContentLocale(els.contentLocale.value);
    });
    els.btnLanSkeleton?.addEventListener("click", () => {
      generateLanSkeleton();
    });
    updateContentLocaleUi();
  }

  async function init() {
    if (!ensureCompilerReady()) return;

    game = GameStore.resolveGame(params.get("game"));
    if (game?.id) {
      const latest = GameStore.findGame(game.id);
      if (latest) game = { ...game, ...latest };
    }
    gameId = game?.id || "default";

    if (!game) {
      document.body.innerHTML =
        `<p style="padding:20px;color:#8a9aaa">${t("messages.gameNotFound")}</p>`;
      applyEditorLabels();
      return;
    }

    GameStore.setNavGame(game);
    els.btnBack.href = `game-hub.html?game=${encodeURIComponent(gameId)}`;
    if (typeof WritingReturn !== "undefined") {
      WritingReturn.bindModuleBackButton(els.btnBack, gameId);
    }
    applyEditorLabels();

    const defaults = await ScriptFlowSync.loadDefaultScripts(game);
    state.defaultScripts = defaults;
    state.scripts = await ScriptFlowSync.loadScriptRegistry(gameId, game);
    const reconciled = await ScriptFlowSync.reconcile(gameId, projectFolder(), state.scripts, game);
    state.scripts = reconciled.scripts;
    ScriptFlowSync.writeScriptList(gameId, state.scripts);

    await loadProjectAssets();
    await loadProjectResources();
    await loadProjectVariables();
    await loadProjectUiLayers();
    renderCharSelect();
    renderExprSelect();

    if (typeof ScriptResourceHighlight !== "undefined" && els.editorHighlight) {
      resourceHighlighter = ScriptResourceHighlight.createResourceHighlighter({
        editor: els.editor,
        highlightEl: els.editorHighlight,
        getRegistry: async () => {
          await loadProjectResources();
          return state.resources;
        },
      });
      await resourceHighlighter.refreshRegistry();
    }

    autocomplete = createScriptAutocomplete(els.editor, {
      getChars: () => state.characters,
      getExprs: () => state.expressions,
      getScripts: () => state.scripts,
      getLayers: () => state.gameLayers,
      getUiAnimations: () => state.uiAnimations,
      getSceneCameraAnimations: () => state.sceneCameraAnimations,
      getScreenEffects: () => state.screenEffects,
      onApply: () => onEdit(),
    });
    autocomplete.bind();

    bindMentionsUi();

    els.editor.addEventListener("input", () => onEdit());
    els.editor.addEventListener("scroll", () => {
      if (isContentLanMode()) return;
      els.lineNumbers.scrollTop = els.editor.scrollTop;
      updateErrorHighlight();
      resourceHighlighter?.syncScroll();
    });
    els.lanSurface?.addEventListener("scroll", () => {
      if (!isContentLanMode()) return;
      els.lineNumbers.scrollTop = els.lanSurface.scrollTop;
    });
    function isModKey(e) {
      return !!(e.ctrlKey || e.metaKey);
    }
    function isSaveChord(e) {
      if (!isModKey(e) || e.altKey) return false;
      const key = String(e.key || "").toLowerCase();
      return key === "s" || e.code === "KeyS";
    }
    function isUndoChord(e) {
      if (!isModKey(e) || e.altKey || e.shiftKey) return false;
      const key = String(e.key || "").toLowerCase();
      return key === "z" || e.code === "KeyZ";
    }
    function isRedoChord(e) {
      if (!isModKey(e) || e.altKey) return false;
      const key = String(e.key || "").toLowerCase();
      if (key === "y" || e.code === "KeyY") return true;
      return e.shiftKey && (key === "z" || e.code === "KeyZ");
    }
    // 捕获阶段拦截，避免焦点不在 textarea 时浏览器弹出「保存网页」
    document.addEventListener(
      "keydown",
      (e) => {
        if (!isSaveChord(e)) return;
        e.preventDefault();
        e.stopPropagation();
        saveToDisk();
      },
      true,
    );
    els.lanSurface?.addEventListener("keydown", (e) => {
      if (!isContentLanMode()) return;
      if (isSaveChord(e)) {
        e.preventDefault();
        saveToDisk();
        return;
      }
      if (isUndoChord(e)) {
        e.preventDefault();
        undo();
        return;
      }
      if (isRedoChord(e)) {
        e.preventDefault();
        redo();
      }
    });
    els.editor.addEventListener("keydown", (e) => {
      if (!isContentLanMode() && autocomplete?.handleKeydown(e)) return;
      if (isSaveChord(e)) {
        e.preventDefault();
        saveToDisk();
        return;
      }
      if (isUndoChord(e)) {
        e.preventDefault();
        undo();
        return;
      }
      if (isRedoChord(e)) {
        e.preventDefault();
        redo();
      }
    });

    els.btnUndo.addEventListener("click", undo);
    els.btnRedo.addEventListener("click", redo);
    els.btnNewScript.addEventListener("click", newScript);
    els.btnExport.addEventListener("click", exportScript);
    els.btnRun.addEventListener("click", runScript);
    els.statusStats.addEventListener("click", () => {
      if (state.errorLine) jumpToLine(state.errorLine);
    });
    els.btnSaveDisk?.addEventListener("click", saveToDisk);
    els.btnReloadDisk?.addEventListener("click", reloadFromDisk);
    els.btnImport.addEventListener("click", () => els.fileImport.click());
    els.fileImport.addEventListener("change", (e) => {
      const f = e.target.files?.[0];
      if (f) importScript(f);
      e.target.value = "";
    });

    bindToolbar();
    bindDropdowns();
    bindLocaleSync();
    bindContentLocale();
    applyEditorLabels();
    bindScriptContextMenu();
    els.btnAddChar.addEventListener("click", addCharacter);
    els.btnRemoveChar?.addEventListener("click", removeCharacter);
    els.btnAddExpr.addEventListener("click", addExpression);
    els.btnRemoveExpr?.addEventListener("click", removeExpression);

    bindDebugPrefs();
    bindBreakpointGutter();
    document.addEventListener("visibilitychange", async () => {
      if (document.visibilityState !== "visible") return;
      await resourceHighlighter?.refreshRegistry();
      updateResourceHighlight();
      await refreshAllMentions();
    });
    ScriptDebug.bindEditorChannel({
      pause: (msg) => {
        if (msg.gameId && msg.gameId !== gameId) return;
        if (msg.script && state.current && msg.script !== state.current) return;
        setDebugLine(msg.line ?? null);
      },
      resume: (msg) => {
        if (msg.gameId && msg.gameId !== gameId) return;
        if (msg.script && state.current && msg.script !== state.current) return;
        setDebugLine(null);
      },
    });

    await refreshAllMentions();

    const initial = params.get("script") || state.scripts[0];
    await switchScript(state.scripts.includes(initial) ? initial : state.scripts[0]);
    const lineParam = Number(params.get("line"));
    if (Number.isInteger(lineParam) && lineParam > 0) {
      jumpToLine(lineParam);
    }
    await refreshAllUnsavedStatus();
    await updateServerActionButtons();

    if (typeof StudioModuleTabs !== "undefined") {
      StudioModuleTabs.setUnsavedChecker(() => hasLeaveUnsavedWork());
    }
  }

  async function bootstrap() {
    const diskGames = await ProjectLoader.loadFromGameProject();
    if (diskGames.length) {
      const merged = ProjectLoader.mergeWithStored(diskGames, GameStore.loadRegistry());
      GameStore.saveRegistry(merged);
    }
    await init();
    window.setInterval(() => {
      updateServerActionButtons().catch(() => {});
    }, 3000);
  }

  bootstrap();
})();
