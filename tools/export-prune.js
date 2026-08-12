/**
 * 导出资源裁剪 — 按剧本/配置引用剔除未使用资产（第二期 2.6）
 *
 * 在 protect 之前执行，扫描 data/js 剧本、ui.json、动画/效果/转场/玩法登记册，
 * 删除未被引用的 assets/ 文件与模块子目录，并回写精简后的 JSON 清单。
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const ResourceCore = require("../js/resource-core.js");
const AnimationCore = require("../js/animation-core.js");
const ScreenEffectCore = require("../js/screen-effect-core.js");
const TransitionCore = require("../js/transition-core.js");
const ExtensionCore = require("../js/extension-core.js");
const SkeletalBackend = require("../js/skeletal-backend.js");

function readJsonFile(file) {
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function writeJsonFile(file, data) {
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function toPosixRel(outDir, filePath) {
  return path.relative(outDir, filePath).replace(/\\/g, "/");
}

function walkFiles(dir, onFile) {
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) walkFiles(full, onFile);
    else onFile(full);
  }
}

function addAssetPath(set, value) {
  const p = String(value || "").trim().replace(/\\/g, "/");
  if (!p || !p.startsWith("assets/") || p.includes("..")) return;
  set.add(p);
}

/** 递归收集 JSON 内所有 assets/ 路径字符串 */
function collectAssetPathsFromValue(value, set) {
  if (typeof value === "string") {
    if (value.startsWith("assets/")) addAssetPath(set, value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectAssetPathsFromValue(item, set);
    return;
  }
  if (value && typeof value === "object") {
    for (const v of Object.values(value)) collectAssetPathsFromValue(v, set);
  }
}

function loadChapterScript(outDir, chapterId) {
  const jsonPath = path.join(outDir, "data", `${chapterId}.json`);
  if (fs.existsSync(jsonPath)) return readJsonFile(jsonPath);

  const jsPath = path.join(outDir, "js", `${chapterId}.js`);
  if (!fs.existsSync(jsPath)) return null;

  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(jsPath, "utf8"), ctx, { timeout: 5000 });
  return ctx.window[chapterId] || null;
}

function visitCommands(commands, visitor) {
  for (const cmd of commands || []) {
    if (!cmd || typeof cmd !== "object") continue;
    visitor(cmd);
    if (cmd.type === "choice" && Array.isArray(cmd.options)) {
      for (const opt of cmd.options) {
        for (const step of opt.steps || []) visitCommands(step.commands, visitor);
      }
    }
    if (cmd.type === "ifBlock" && Array.isArray(cmd.branches)) {
      for (const branch of cmd.branches) {
        for (const step of branch.steps || []) visitCommands(step.commands, visitor);
      }
    }
    if (cmd.type === "loopBlock" && Array.isArray(cmd.steps)) {
      for (const step of cmd.steps) visitCommands(step.commands, visitor);
    }
  }
}

function collectScriptRefs(script, refs) {
  for (const step of script?.steps || []) {
    visitCommands(step.commands, (cmd) => {
      addAssetPath(refs.assetFiles, cmd.assetFile);
      addAssetPath(refs.assetFiles, cmd.voiceFile);

      if (cmd.spine?.character) refs.spineCharacters.add(String(cmd.spine.character).trim());
      if (cmd.spine?.skeleton) addAssetPath(refs.assetFiles, cmd.spine.skeleton);
      if (cmd.spine?.atlas) addAssetPath(refs.assetFiles, cmd.spine.atlas);

      if (cmd.dragonBones?.character) {
        refs.dragonBonesCharacters.add(String(cmd.dragonBones.character).trim());
      }
      if (cmd.dragonBones?.skeleton) addAssetPath(refs.assetFiles, cmd.dragonBones.skeleton);
      if (cmd.dragonBones?.textureJson) addAssetPath(refs.assetFiles, cmd.dragonBones.textureJson);
      if (cmd.dragonBones?.textureImage) {
        addAssetPath(refs.assetFiles, cmd.dragonBones.textureImage);
      }

      if (cmd.type === "animationPlay" || cmd.type === "uiAnimationPlay") {
        const id = String(cmd.animId || "").trim();
        if (id) refs.animationIds.add(id);
      }
      if (cmd.type === "effect") {
        const id = String(cmd.effectId || "").trim();
        if (id) refs.effectIds.add(id);
      }
      if (cmd.type === "bg") {
        const id = String(cmd.transitionId || "").trim();
        if (id) refs.transitionIds.add(id);
        if (Array.isArray(cmd.layers)) {
          for (const layer of cmd.layers) {
            addAssetPath(refs.assetFiles, layer?.assetFile);
          }
        }
        const groupName = String(cmd.desc || "").trim();
        if (groupName) refs.backgroundGroupNames.add(groupName);
      }
      if (
        cmd.type === "playEmbed" ||
        cmd.type === "playEmbedStart" ||
        cmd.type === "playEmbedEnd"
      ) {
        const id = String(cmd.playId || "").trim();
        if (id) refs.playIds.add(id);
      }
    });
  }
}

function resolveAssetId(registry, assetId, assetFiles) {
  const id = String(assetId || "").trim();
  if (!id) return;
  for (const img of registry.images || []) {
    if (img.id === id) addAssetPath(assetFiles, img.file);
  }
  for (const sp of registry.sprites || []) {
    if (sp.id === id) addAssetPath(assetFiles, sp.file);
  }
  for (const aud of registry.audio || []) {
    if (aud.id === id) addAssetPath(assetFiles, aud.file);
  }
}

function expandSpineCharacterDirs(outDir, registry, spineCharacters, assetFiles) {
  for (const character of spineCharacters) {
    const entry = (registry.spineCharacters || []).find((c) => c.character === character);
    if (!entry) continue;
    addAssetPath(assetFiles, entry.skeleton);
    addAssetPath(assetFiles, entry.atlas);
    const atlasDir = path.posix.dirname(entry.atlas || entry.skeleton || "assets/spine");
    const absDir = path.join(outDir, atlasDir.replace(/\//g, path.sep));
    walkFiles(absDir, (file) => addAssetPath(assetFiles, toPosixRel(outDir, file)));
  }
}

function expandDragonBonesCharacterDirs(outDir, registry, dragonBonesCharacters, assetFiles) {
  for (const character of dragonBonesCharacters) {
    const entry = (registry.dragonBonesCharacters || []).find((c) => c.character === character);
    if (!entry) continue;
    addAssetPath(assetFiles, entry.skeleton);
    addAssetPath(assetFiles, entry.textureJson);
    addAssetPath(assetFiles, entry.textureImage);
    const basePath = entry.skeleton || entry.textureJson || "assets/dragonbones";
    const atlasDir = path.posix.dirname(basePath);
    const absDir = path.join(outDir, atlasDir.replace(/\//g, path.sep));
    walkFiles(absDir, (file) => addAssetPath(assetFiles, toPosixRel(outDir, file)));
  }
}

function expandModuleJsonAssets(outDir, relDir, moduleId, jsonFileName, assetFiles, registry) {
  const jsonPath = path.join(outDir, relDir, moduleId, jsonFileName);
  const raw = readJsonFile(jsonPath);
  if (!raw) return;
  collectAssetPathsFromValue(raw, assetFiles);
  if (registry) {
    const walkIds = (value) => {
      if (Array.isArray(value)) {
        for (const item of value) walkIds(item);
        return;
      }
      if (value && typeof value === "object") {
        if (value.assetId) resolveAssetId(registry, value.assetId, assetFiles);
        for (const v of Object.values(value)) walkIds(v);
      }
    };
    walkIds(raw);
  }
}

function trimResourcesJson(
  outDir,
  registry,
  assetFiles,
  spineCharacters,
  dragonBonesCharacters,
  backgroundGroupNames,
) {
  const bgNames = backgroundGroupNames instanceof Set ? backgroundGroupNames : new Set();

  const backgroundGroups = (registry.backgroundGroups || []).filter((g) => {
    if (bgNames.has(g.name)) return true;
    return (g.layers || []).some((layer) => {
      const img = (registry.images || []).find((item) => item.name === layer.assetName);
      return img && assetFiles.has(img.file);
    });
  });

  for (const g of backgroundGroups) {
    for (const layer of g.layers || []) {
      const img = (registry.images || []).find((item) => item.name === layer.assetName);
      if (img?.file) addAssetPath(assetFiles, img.file);
    }
  }

  const sprites = (registry.sprites || []).filter((sp) => assetFiles.has(sp.file));
  const images = (registry.images || []).filter((img) => assetFiles.has(img.file));
  const audio = (registry.audio || []).filter((aud) => assetFiles.has(aud.file));
  const videos = (registry.videos || []).filter((v) => assetFiles.has(v.file));
  const spineCharactersOut = (registry.spineCharacters || []).filter((sc) =>
    spineCharacters.has(sc.character),
  );
  const dragonBonesCharactersOut = (registry.dragonBonesCharacters || []).filter((dc) =>
    dragonBonesCharacters.has(dc.character),
  );
  const next = {
    version: registry.version,
    sprites,
    images,
    videos,
    audio,
    spineCharacters: spineCharactersOut,
    dragonBonesCharacters: dragonBonesCharactersOut,
    backgroundGroups,
    resourceGroups: registry.resourceGroups || {},
  };
  writeJsonFile(path.join(outDir, "resources.json"), next);
  return ResourceCore.normalizeRegistry(next);
}

/**
 * 按工程 skeletalBackend 剔除未用骨骼 vendor，并清理 game.html 脚本引用。
 */
function pruneSkeletalVendor(outDir, backend) {
  const normalized = SkeletalBackend.normalizeSkeletalBackend(backend);
  const removed = [];
  const gameHtmlPath = path.join(outDir, "game.html");
  let html = fs.existsSync(gameHtmlPath) ? fs.readFileSync(gameHtmlPath, "utf8") : "";

  function rmTree(rel) {
    const full = path.join(outDir, rel);
    if (!fs.existsSync(full)) return;
    fs.rmSync(full, { recursive: true, force: true });
    removed.push(rel);
  }

  if (normalized === "spine") {
    rmTree("js/vendor/dragonbones");
    html = html.replace(/\s*<script\s+src="js\/vendor\/dragonbones\/[^"]+"><\/script>/gi, "");
  } else {
    rmTree("js/vendor/spine-3.8");
    html = html.replace(/\s*<script\s+src="js\/vendor\/spine-3\.8\/[^"]+"><\/script>/gi, "");
  }

  if (html && fs.existsSync(gameHtmlPath)) {
    html = html.replace(/\n{3,}/g, "\n\n");
    fs.writeFileSync(gameHtmlPath, html, "utf8");
  }

  return { backend: normalized, removed };
}

function pruneAssetFiles(outDir, keepFiles) {
  const assetsRoot = path.join(outDir, "assets");
  if (!fs.existsSync(assetsRoot)) return { removed: 0, kept: 0 };

  let removed = 0;
  walkFiles(assetsRoot, (file) => {
    const rel = toPosixRel(outDir, file);
    if (rel.endsWith("/.gitkeep")) return;
    if (!keepFiles.has(rel)) {
      fs.unlinkSync(file);
      removed += 1;
    }
  });

  // 自底向上清理空目录
  const pruneEmptyDirs = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      if (fs.statSync(full).isDirectory()) pruneEmptyDirs(full);
    }
    if (dir !== assetsRoot && fs.readdirSync(dir).length === 0) {
      fs.rmdirSync(dir);
    }
  };
  pruneEmptyDirs(assetsRoot);

  return { removed, kept: keepFiles.size };
}

function pruneCatalog(outDir, dirName, listKey, keepIds) {
  const root = path.join(outDir, dirName);
  if (!fs.existsSync(root)) return { removed: 0, kept: 0 };

  const indexPath = path.join(root, "index.json");
  const index = readJsonFile(indexPath);
  let removed = 0;

  if (index && Array.isArray(index[listKey])) {
    index[listKey] = index[listKey].filter((item) => keepIds.has(item.id));
    writeJsonFile(indexPath, index);
  }

  for (const name of fs.readdirSync(root)) {
    if (name === "index.json") continue;
    const full = path.join(root, name);
    if (fs.statSync(full).isDirectory() && !keepIds.has(name)) {
      fs.rmSync(full, { recursive: true, force: true });
      removed += 1;
    }
  }

  return { removed, kept: keepIds.size };
}

/** 从导出包读取扩展 manifest（新格式优先，回退 play-manifest.json） */
function readExportExtensionManifest(outDir) {
  const extPath = path.join(outDir, "extensions", "manifest.json");
  if (fs.existsSync(extPath)) {
    return ExtensionCore.normalizeManifest(readJsonFile(extPath));
  }
  const legacyPath = path.join(outDir, "play-manifest.json");
  if (fs.existsSync(legacyPath)) {
    return ExtensionCore.fromLegacyPlayManifest(readJsonFile(legacyPath));
  }
  return ExtensionCore.defaultManifest();
}

function prunePlay(outDir, keepPlayIds) {
  const manifest = readExportExtensionManifest(outDir);
  const keptPlays = ExtensionCore.listByType(manifest, "play").filter((p) =>
    keepPlayIds.has(p.id),
  );
  const keepDirs = new Set();
  for (const play of keptPlays) {
    const entry = String(play.entry || "").replace(/\\/g, "/");
    const m = entry.match(/^play\/([^/]+)/);
    if (m) keepDirs.add(m[1]);
  }

  const extPath = path.join(outDir, "extensions", "manifest.json");
  const legacyPath = path.join(outDir, "play-manifest.json");
  const nextManifest = {
    ...manifest,
    extensions: [
      ...(manifest.extensions || []).filter((ext) => ext.type !== "play"),
      ...keptPlays,
    ],
  };
  if (fs.existsSync(extPath)) {
    writeJsonFile(extPath, nextManifest);
  } else if (fs.existsSync(legacyPath)) {
    writeJsonFile(legacyPath, ExtensionCore.toLegacyPlayManifest(nextManifest));
  }

  const playRoot = path.join(outDir, "play");
  let removed = 0;
  if (!fs.existsSync(playRoot)) return { removed: 0, kept: keepDirs.size };

  for (const name of fs.readdirSync(playRoot)) {
    const full = path.join(playRoot, name);
    if (fs.statSync(full).isDirectory() && !keepDirs.has(name)) {
      fs.rmSync(full, { recursive: true, force: true });
      removed += 1;
    }
  }
  return { removed, kept: keepDirs.size };
}

/**
 * 裁剪导出包内未引用资源
 * @param {string} outDir 导出包根目录
 * @param {{ scriptNames?: string[] }} plan
 */
function pruneExportAssets(outDir, plan = {}) {
  const scriptNames = Array.isArray(plan.scriptNames) ? plan.scriptNames.filter(Boolean) : [];
  const registry = ResourceCore.normalizeRegistry(readJsonFile(path.join(outDir, "resources.json")));
  const project = readJsonFile(path.join(outDir, "project.json")) || {};
  const backend = SkeletalBackend.inferSkeletalBackend(project, registry);

  const refs = {
    assetFiles: new Set(),
    animationIds: new Set(),
    effectIds: new Set(),
    transitionIds: new Set(),
    playIds: new Set(),
    spineCharacters: new Set(),
    dragonBonesCharacters: new Set(),
    backgroundGroupNames: new Set(),
  };

  for (const chapterId of scriptNames) {
    const script = loadChapterScript(outDir, chapterId);
    if (script) collectScriptRefs(script, refs);
  }

  // 工程互斥：非当前后端的骨骼登记不保留
  if (backend === "spine") {
    refs.dragonBonesCharacters.clear();
  } else {
    refs.spineCharacters.clear();
  }

  const ui = readJsonFile(path.join(outDir, "ui.json"));
  if (ui) collectAssetPathsFromValue(ui, refs.assetFiles);

  // 发行图标 / 启动 LOGO 视频仅存在于 publish.json，裁剪时需显式保留
  const publish = readJsonFile(path.join(outDir, "publish.json"));
  if (publish?.icon) addAssetPath(refs.assetFiles, publish.icon);
  if (publish?.splash?.videoFile) addAssetPath(refs.assetFiles, publish.splash.videoFile);

  expandSpineCharacterDirs(outDir, registry, refs.spineCharacters, refs.assetFiles);
  expandDragonBonesCharacterDirs(outDir, registry, refs.dragonBonesCharacters, refs.assetFiles);

  for (const animId of refs.animationIds) {
    expandModuleJsonAssets(
      outDir,
      "animations",
      animId,
      AnimationCore.ANIMATION_FILE,
      refs.assetFiles,
      registry,
    );
  }
  for (const effectId of refs.effectIds) {
    expandModuleJsonAssets(
      outDir,
      "screen-effects",
      effectId,
      ScreenEffectCore.EFFECT_FILE,
      refs.assetFiles,
      registry,
    );
  }
  for (const transitionId of refs.transitionIds) {
    expandModuleJsonAssets(
      outDir,
      "transitions",
      transitionId,
      TransitionCore.TRANSITION_FILE,
      refs.assetFiles,
      registry,
    );
  }

  trimResourcesJson(
    outDir,
    registry,
    refs.assetFiles,
    refs.spineCharacters,
    refs.dragonBonesCharacters,
    refs.backgroundGroupNames,
  );

  const assets = pruneAssetFiles(outDir, refs.assetFiles);
  const animations = pruneCatalog(outDir, "animations", "animations", refs.animationIds);
  const screenEffects = pruneCatalog(outDir, "screen-effects", "effects", refs.effectIds);
  const transitions = pruneCatalog(outDir, "transitions", "transitions", refs.transitionIds);
  const play = prunePlay(outDir, refs.playIds);
  const skeletalVendor = pruneSkeletalVendor(outDir, backend);

  return {
    assetFiles: refs.assetFiles.size,
    animationIds: refs.animationIds.size,
    effectIds: refs.effectIds.size,
    transitionIds: refs.transitionIds.size,
    playIds: refs.playIds.size,
    spineCharacters: refs.spineCharacters.size,
    dragonBonesCharacters: refs.dragonBonesCharacters.size,
    skeletalBackend: skeletalVendor.backend,
    removedSkeletalVendor: skeletalVendor.removed,
    removedAssets: assets.removed,
    removedAnimations: animations.removed,
    removedEffects: screenEffects.removed,
    removedTransitions: transitions.removed,
    removedPlays: play.removed,
    totalRemoved:
      assets.removed +
      animations.removed +
      screenEffects.removed +
      transitions.removed +
      play.removed +
      skeletalVendor.removed.length,
  };
}

module.exports = {
  pruneExportAssets,
  pruneSkeletalVendor,
  collectScriptRefs,
  collectAssetPathsFromValue,
  loadChapterScript,
};
