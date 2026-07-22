/**
 * 项目扩展（extensions/manifest + play/ + ui.json.playScreens）校验与摘要。
 * 供 AI tool validate_extensions 与 read_project_summary 复用。
 */
const fs = require("fs");
const path = require("path");

const ExtensionCore = require("../js/extension-core.js");
const UICore = require("../js/ui-core.js");
const { resolveProjectDir, readExtensionManifest, readProjectVariables, readUi, listScriptSourceNames } = require("./project-core.js");

const PLAY_REF_RE = /\[(?:玩法|玩法开始|玩法结束)[：:]\s*([a-z][a-z0-9-]*)/g;
const EXT_REF_RE = /\[扩展[：:]\s*([a-z][a-z0-9-]*)/g;

/**
 * 从 manifest 构建 AI 可读的扩展摘要。
 * @param {string} folder 项目 folder
 */
function buildExtensionsSummary(folder) {
  const manifest = readExtensionManifest(folder);
  const plays = ExtensionCore.listByType(manifest, "play").map((ext) => ({
    id: ext.id,
    name: ext.name,
    entry: ext.entry,
    resultVars: ext.resultVars || [],
    uiKit: ext.uiKit !== false,
  }));
  const scripts = ExtensionCore.listByType(manifest, "script").map((ext) => ({
    id: ext.id,
    name: ext.name,
    entry: ext.entry,
    commands: ext.commands || [],
  }));
  const commands = ExtensionCore.listByType(manifest, "command").map((ext) => ({
    id: ext.id,
    name: ext.name,
  }));
  const hud = ExtensionCore.listByType(manifest, "hud").map((ext) => ({
    id: ext.id,
    name: ext.name,
    action: ext.action,
    label: ext.label,
  }));

  let playScreenIds = [];
  try {
    const ui = UICore.normalizeUi(readUi(folder).ui);
    playScreenIds = Object.keys(ui.playScreens || {}).filter((id) => /^[a-z][a-z0-9-]*$/.test(id));
  } catch {
    /* ignore */
  }

  return {
    plays,
    scripts,
    commands,
    hud,
    playScreenIds,
    extensionCommandIds: ExtensionCore.listExtensionCommandIds(manifest),
  };
}

/**
 * 扫描剧本源文件中的玩法 / 扩展指令引用。
 * @param {string} folder
 */
function scanScriptExtensionRefsForFolder(folder) {
  const gameRoot = resolveProjectDir(folder);
  const playIds = new Set();
  const extensionIds = new Set();
  const refs = [];

  for (const scriptName of listScriptSourceNames(gameRoot)) {
    let text = "";
    try {
      const file = path.join(gameRoot, "文本", `${scriptName}.script.txt`);
      if (!fs.existsSync(file)) continue;
      text = fs.readFileSync(file, "utf8");
    } catch {
      continue;
    }

    for (const re of [PLAY_REF_RE, EXT_REF_RE]) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(text)) !== null) {
        const id = m[1];
        const line = text.slice(0, m.index).split("\n").length;
        if (re === PLAY_REF_RE) {
          playIds.add(id);
          refs.push({ scriptName, line, kind: "play", id });
        } else {
          extensionIds.add(id);
          refs.push({ scriptName, line, kind: "extension", id });
        }
      }
    }
  }

  return { playIds, extensionIds, refs };
}

/**
 * 校验扩展配置（只读，不写盘）。
 * @param {{ folder: string }} options
 */
function validateExtensionsOnline({ folder }) {
  const gameRoot = resolveProjectDir(folder);
  const errors = [];
  const warnings = [];

  const pushError = (code, message, extra = {}) => {
    errors.push({ code, message, ...extra });
  };
  const pushWarning = (code, message, extra = {}) => {
    warnings.push({ code, message, ...extra });
  };

  const manifestPath = path.join(gameRoot, "extensions", "manifest.json");
  const legacyPath = path.join(gameRoot, "play-manifest.json");
  let rawManifest = null;

  if (fs.existsSync(manifestPath)) {
    try {
      rawManifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    } catch (e) {
      pushError("manifest_parse", `extensions/manifest.json 解析失败: ${e.message}`, { path: "extensions/manifest.json" });
    }
  } else if (fs.existsSync(legacyPath)) {
    pushWarning("manifest_legacy", "仍使用 play-manifest.json，建议迁移到 extensions/manifest.json", { path: "play-manifest.json" });
  }

  const manifest = readExtensionManifest(folder);
  const rawExtensions = Array.isArray(rawManifest?.extensions) ? rawManifest.extensions : null;

  if (rawExtensions) {
    const seenIds = new Set();
    for (let i = 0; i < rawExtensions.length; i++) {
      const raw = rawExtensions[i];
      const rawId = String(raw?.id ?? "").trim();
      if (rawId) {
        if (seenIds.has(rawId)) {
          pushError("duplicate_id", `扩展 id 重复: ${rawId}`, { path: `extensions[${i}].id`, id: rawId });
        }
        seenIds.add(rawId);
      }
      const normalized = ExtensionCore.normalizeExtension(raw);
      if (!normalized) {
        pushError("ext_invalid", `扩展条目无效或被忽略（检查 id/type/entry）`, {
          path: `extensions[${i}]`,
          id: rawId || undefined,
        });
      }
    }
  }

  const variableNames = new Set(
    readProjectVariables(folder).map((v) => String(v.name || "").trim()).filter(Boolean),
  );

  let ui = null;
  let playScreenIds = new Set();
  try {
    ui = UICore.normalizeUi(readUi(folder).ui);
    playScreenIds = new Set(Object.keys(ui.playScreens || {}));
  } catch (e) {
    pushWarning("ui_read", `ui.json 读取或规范化失败: ${e.message}`, { path: "ui.json" });
  }

  const playIds = new Set();
  const scriptCommandIds = new Set();

  for (const ext of manifest.extensions || []) {
    if (ext.type === ExtensionCore.EXTENSION_TYPES.PLAY) {
      playIds.add(ext.id);
      const entryPath = path.join(gameRoot, ext.entry);
      if (!fs.existsSync(entryPath)) {
        pushError("play_entry_missing", `玩法入口文件不存在: ${ext.entry}`, { id: ext.id, path: ext.entry });
      }
      for (const varName of ext.resultVars || []) {
        if (!variableNames.has(varName)) {
          pushError("result_var_undeclared", `玩法 ${ext.id} 的 resultVar「${varName}」未在 project.json.variables 声明`, {
            id: ext.id,
            variable: varName,
          });
        }
      }
      if (ext.uiKit !== false) {
        if (ui && !playScreenIds.has(ext.id)) {
          pushError("play_screen_missing", `uiKit 玩法 ${ext.id} 缺少 ui.json.playScreens.${ext.id}（可打开界面编辑器同步或调用 UICore.syncPlayScreens）`, {
            id: ext.id,
            path: `ui.json.playScreens.${ext.id}`,
          });
        }
      }
    }

    if (ext.type === ExtensionCore.EXTENSION_TYPES.SCRIPT) {
      const entryPath = path.join(gameRoot, ext.entry);
      if (!fs.existsSync(entryPath)) {
        pushError("script_entry_missing", `script 扩展入口不存在: ${ext.entry}`, { id: ext.id, path: ext.entry });
      }
      for (const cmdId of ext.commands || []) {
        scriptCommandIds.add(cmdId);
      }
    }

    if (ext.type === ExtensionCore.EXTENSION_TYPES.COMMAND) {
      if (!scriptCommandIds.has(ext.id)) {
        pushWarning("command_unbound", `type:command「${ext.id}」未在任何 script 扩展的 commands 中声明`, { id: ext.id });
      }
    }

    if (ext.type === ExtensionCore.EXTENSION_TYPES.HUD) {
      if (!ext.action) {
        pushError("hud_action_missing", `HUD 扩展 ${ext.id} 缺少 action`, { id: ext.id });
      }
    }
  }

  if (ui) {
    for (const playId of playScreenIds) {
      if (!playIds.has(playId)) {
        pushWarning("play_screen_orphan", `ui.json.playScreens.${playId} 在 manifest 中无对应 play 登记`, {
          id: playId,
          path: `ui.json.playScreens.${playId}`,
        });
      }
    }
  }

  const knownPlays = ExtensionCore.listPlayIds(manifest);
  const knownCommands = ExtensionCore.listExtensionCommandIds(manifest);
  const { playIds: refPlays, extensionIds: refExtensions, refs: scriptRefs } =
    scanScriptExtensionRefsForFolder(folder);

  for (const playId of refPlays) {
    if (knownPlays.length && !knownPlays.includes(playId)) {
      const hit = scriptRefs.find((r) => r.kind === "play" && r.id === playId);
      pushError("script_unknown_play", `剧本引用了未登记的玩法: ${playId}`, {
        id: playId,
        scriptName: hit?.scriptName,
        line: hit?.line,
      });
    }
  }

  for (const cmdId of refExtensions) {
    if (knownCommands.length && !knownCommands.includes(cmdId)) {
      const hit = scriptRefs.find((r) => r.kind === "extension" && r.id === cmdId);
      pushError("script_unknown_extension", `剧本引用了未登记的扩展指令: ${cmdId}`, {
        id: cmdId,
        scriptName: hit?.scriptName,
        line: hit?.line,
      });
    }
  }

  const summary = buildExtensionsSummary(folder);

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    summary,
    scriptRefs: scriptRefs.slice(0, 50),
    dryRun: true,
  };
}

module.exports = {
  buildExtensionsSummary,
  validateExtensionsOnline,
};
