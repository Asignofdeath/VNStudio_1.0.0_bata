/**
 * 游戏项目创建与扫描（Node 共用）
 */
const fs = require("fs");
const path = require("path");
const {
  compile,
  compileSafe,
  metaFromName,
  metaFromFilename,
  collectJumpTargets,
} = require("../js/compile-core.js");
const FlowGraphCore = require("../js/flow-graph-core.js");
const VariableCore = require("../js/variable-core.js");
const ResourceCore = require("../js/resource-core.js");
const SpineCore = require("../js/spine-core.js");
const DragonBonesCore = require("../js/dragonbones-core.js");
const ExtensionCore = require("../js/extension-core.js");
const UICore = require("../js/ui-core.js");
const AnimationCore = require("../js/animation-core.js");
const ScreenEffectCore = require("../js/screen-effect-core.js");
const TransitionCore = require("../js/transition-core.js");
const WritingCore = require("../js/writing-core.js");
const ScriptLocale = require("../js/script-locale-core.js");

const STUDIO_ROOT = path.resolve(__dirname, "..");
const GAMEPROJECT = path.join(STUDIO_ROOT, "GameProject");
const TEMPLATE_DIR = path.join(GAMEPROJECT, "_template");
const SCENE_BORDER = "═══════════════════════════════════════";

function ensureGameProjectDir() {
  if (!fs.existsSync(GAMEPROJECT)) fs.mkdirSync(GAMEPROJECT, { recursive: true });
}

function isValidProjectFolder(name) {
  return name && !name.startsWith("_") && !name.startsWith(".");
}

function readProjectJson(folder) {
  const file = path.join(GAMEPROJECT, folder, "project.json");
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function toGameEntry(folder, proj) {
  const scripts = Array.isArray(proj.scripts) ? proj.scripts : [];
  let publishIcon = "";
  try {
    publishIcon = require("./publish-core.js").readPublishIconPath(folder);
  } catch {
    publishIcon = "";
  }
  return {
    id: proj.id || `game_${folder}`,
    name: proj.name || folder,
    tagline: proj.tagline || "",
    description: proj.description || "",
    version: proj.version || "0.1.0",
    scriptCount: scripts.length,
    lastEdited: proj.lastEdited || "",
    root: `GameProject/${folder}`,
    folder,
    fromDisk: true,
    publishIcon,
  };
}

function scanProjects() {
  ensureGameProjectDir();
  const entries = fs.readdirSync(GAMEPROJECT, { withFileTypes: true });
  const games = [];

  for (const ent of entries) {
    if (!ent.isDirectory() || !isValidProjectFolder(ent.name)) continue;
    const proj = readProjectJson(ent.name);
    if (!proj) continue;
    games.push(toGameEntry(ent.name, proj));
  }

  games.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
  return games;
}

function copyDirRecursive(src, dest, replaceInText) {
  fs.mkdirSync(dest, { recursive: true });
  for (const name of fs.readdirSync(src)) {
    const srcPath = path.join(src, name);
    const destPath = path.join(dest, name);
    const stat = fs.statSync(srcPath);
    if (stat.isDirectory()) {
      copyDirRecursive(srcPath, destPath, replaceInText);
      continue;
    }
    if (replaceInText && /\.(html|js|json|txt|css|bat)$/i.test(name)) {
      let text = fs.readFileSync(srcPath, "utf8");
      for (const [key, val] of Object.entries(replaceInText)) {
        text = text.split(key).join(val ?? "");
      }
      fs.writeFileSync(destPath, text, "utf8");
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function createProject({ name, tagline = "", description = "" }) {
  const trimmed = String(name || "").trim();
  if (!trimmed) throw new Error("游戏名称不能为空");
  if (/[<>:"/\\|?*]/.test(trimmed)) throw new Error("名称不能包含特殊字符 \\ / : * ? \" < > |");

  ensureGameProjectDir();
  if (!fs.existsSync(TEMPLATE_DIR)) {
    throw new Error("缺少项目模板 GameProject/_template");
  }

  const dest = path.join(GAMEPROJECT, trimmed);
  if (fs.existsSync(dest)) throw new Error(`项目已存在: ${trimmed}`);

  const id = `game_${Date.now()}`;
  const today = new Date().toLocaleDateString("zh-CN");
  const vars = {
    "{{GAME_NAME}}": trimmed,
    "{{TAGLINE}}": tagline || "副标题",
    "{{DESCRIPTION}}": description || "",
    "{{VERSION}}": "0.1.0",
  };

  copyDirRecursive(TEMPLATE_DIR, dest, vars);

  const project = {
    id,
    name: trimmed,
    tagline,
    description,
    version: "0.1.0",
    // 不预置默认剧本；首个剧本由作者新建，开局由导图 Start 出边决定
    scripts: [],
    characters: [],
    expressions: [],
    variables: [],
    // 骨骼后端互斥：spine | dragonBones（默认面向独立开发者的免费链）
    skeletalBackend: "dragonBones",
    lastEdited: today,
  };
  fs.writeFileSync(
    path.join(dest, "project.json"),
    JSON.stringify(project, null, 2) + "\n",
    "utf8"
  );

  fs.writeFileSync(
    path.join(dest, "js", "scripts-manifest.js"),
    "window.VN_SCRIPTS_MANIFEST = [];\n",
    "utf8"
  );

  return toGameEntry(trimmed, project);
}

function resolveProjectDir(folder) {
  const name = String(folder || "").trim();
  if (!isValidProjectFolder(name)) throw new Error("无效的项目文件夹");
  const dir = path.join(GAMEPROJECT, name);
  if (!fs.existsSync(dir)) throw new Error(`项目不存在: ${name}`);
  return dir;
}

function ensureAssetDirs(gameRoot) {
  for (const dir of Object.values(ResourceCore.ASSET_DIRS)) {
    const full = path.join(gameRoot, dir);
    if (!fs.existsSync(full)) fs.mkdirSync(full, { recursive: true });
  }
}

function readResources(folder) {
  const gameRoot = resolveProjectDir(folder);
  ensureAssetDirs(gameRoot);
  const file = path.join(gameRoot, "resources.json");
  if (!fs.existsSync(file)) {
    const empty = ResourceCore.defaultRegistry();
    writeResources(folder, empty);
    return empty;
  }
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return ResourceCore.normalizeRegistry(data);
  } catch (e) {
    throw new Error(`resources.json 解析失败: ${e.message}`);
  }
}

function writeResources(folder, registry) {
  const gameRoot = resolveProjectDir(folder);
  ensureAssetDirs(gameRoot);
  const normalized = ResourceCore.normalizeRegistry(registry);
  const file = path.join(gameRoot, "resources.json");
  fs.writeFileSync(file, JSON.stringify(normalized, null, 2) + "\n", "utf8");
  return { ok: true, path: "resources.json", resources: normalized };
}

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

function sanitizeUploadFileName(fileName) {
  const base = path.basename(String(fileName || "").trim());
  if (!base || base === "." || base === "..") throw new Error("无效文件名");
  const cleaned = base.replace(/[^\w.\-\u4e00-\u9fff]/g, "_");
  if (!cleaned) throw new Error("无效文件名");
  return cleaned;
}

function upsertSpriteEntry(resources, entry) {
  const normalized = ResourceCore.normalizeSprite(entry);
  if (!normalized) throw new Error("无效立绘条目");
  const idx = resources.sprites.findIndex(
    (s) => s.character === normalized.character && s.expression === normalized.expression,
  );
  if (idx >= 0) {
    normalized.id = resources.sprites[idx].id;
    normalized.groupId = normalized.groupId || resources.sprites[idx].groupId || "";
    resources.sprites[idx] = normalized;
  } else {
    resources.sprites.push(normalized);
  }
  return normalized;
}

function upsertImageEntry(resources, entry) {
  const normalized = ResourceCore.normalizeImage(entry);
  if (!normalized) throw new Error("无效图片条目");
  const idx = resources.images.findIndex((img) => img.name === normalized.name);
  if (idx >= 0) {
    normalized.id = resources.images[idx].id;
    normalized.groupId = normalized.groupId || resources.images[idx].groupId || "";
    resources.images[idx] = normalized;
  } else {
    resources.images.push(normalized);
  }
  return normalized;
}

function upsertAudioEntry(resources, entry) {
  const normalized = ResourceCore.normalizeAudio(entry);
  if (!normalized) throw new Error("无效音频条目");
  const idx = resources.audio.findIndex(
    (a) => a.kind === normalized.kind && a.name === normalized.name,
  );
  if (idx >= 0) {
    normalized.id = resources.audio[idx].id;
    normalized.groupId = normalized.groupId || resources.audio[idx].groupId || "";
    resources.audio[idx] = normalized;
  } else {
    resources.audio.push(normalized);
  }
  return normalized;
}

function upsertVideoEntry(resources, entry) {
  const normalized = ResourceCore.normalizeVideo(entry);
  if (!normalized) throw new Error("无效视频条目");
  const idx = resources.videos.findIndex((v) => v.name === normalized.name);
  if (idx >= 0) {
    normalized.id = resources.videos[idx].id;
    normalized.groupId = normalized.groupId || resources.videos[idx].groupId || "";
    resources.videos[idx] = normalized;
  } else {
    resources.videos.push(normalized);
  }
  return normalized;
}

/** 从上传路径或 payload 中识别 skeleton / atlas */
function detectSpineAssetPaths(relPaths, payload, existing) {
  let skeleton = null;
  let atlas = null;
  for (const rel of relPaths) {
    const lower = String(rel || "").toLowerCase();
    const ext = lower.slice(lower.lastIndexOf("."));
    if (SpineCore.SPINE_SKELETON_EXTS.has(ext) && !skeleton) skeleton = rel;
    if (lower.endsWith(".atlas") && !atlas) atlas = rel;
  }
  const skelIn = String(payload?.skeleton || "").trim().replace(/\\/g, "/");
  const atlasIn = String(payload?.atlas || "").trim().replace(/\\/g, "/");
  if (skelIn.startsWith("assets/")) skeleton = skelIn;
  if (atlasIn.startsWith("assets/")) atlas = atlasIn;
  if (!skeleton && existing?.skeleton) skeleton = existing.skeleton;
  if (!atlas && existing?.atlas) atlas = existing.atlas;
  return { skeleton, atlas };
}

/** 合并表情 → 动画映射（上传或仅更新元数据时共用） */
function buildSpineExpressions(raw, existingExpressions) {
  const out = { ...(existingExpressions || {}) };
  if (Array.isArray(raw)) {
    for (const row of raw) {
      const expression = String(row?.expression || "").trim();
      const animation = String(row?.animation || "").trim();
      if (!expression || !animation) continue;
      out[expression] = {
        animation,
        loop: row.loop !== false,
        mixDuration: Number.isFinite(Number(row.mixDuration)) ? Number(row.mixDuration) : 0.2,
      };
    }
    return out;
  }
  if (raw && typeof raw === "object") {
    for (const [key, value] of Object.entries(raw)) {
      const expression = String(key || "").trim();
      if (!expression) continue;
      const animation = typeof value === "string"
        ? value.trim()
        : String(value?.animation || "").trim();
      if (!animation) continue;
      out[expression] = {
        animation,
        loop: value?.loop !== false,
        mixDuration: Number.isFinite(Number(value?.mixDuration)) ? Number(value.mixDuration) : 0.2,
      };
    }
  }
  return out;
}

function upsertSpineCharacterEntry(resources, entry) {
  const normalized = SpineCore.normalizeSpineCharacter(entry);
  if (!normalized) throw new Error("无效 Spine 角色条目（需角色名、skeleton、atlas）");
  const idx = resources.spineCharacters.findIndex(
    (item) => item.character === normalized.character,
  );
  if (idx >= 0) {
    normalized.id = resources.spineCharacters[idx].id;
    normalized.groupId = normalized.groupId || resources.spineCharacters[idx].groupId || "";
    resources.spineCharacters[idx] = normalized;
  } else {
    resources.spineCharacters.push(normalized);
  }
  return normalized;
}

/** 从上传路径或 payload 中识别 skeleton / textureJson / textureImage */
function detectDragonBonesAssetPaths(relPaths, payload, existing) {
  let skeleton = null;
  let textureJson = null;
  let textureImage = null;
  const otherJson = [];
  const images = [];

  for (const rel of relPaths) {
    const lower = String(rel || "").toLowerCase();
    const ext = lower.slice(lower.lastIndexOf("."));
    if (lower.endsWith("_ske.json") || lower.endsWith("_ske.dbbin") || ext === ".dbbin") {
      if (!skeleton) skeleton = rel;
      continue;
    }
    if (lower.endsWith("_tex.json")) {
      if (!textureJson) textureJson = rel;
      continue;
    }
    if (ext === ".json") {
      otherJson.push(rel);
      continue;
    }
    if ([".png", ".jpg", ".jpeg", ".webp"].includes(ext)) {
      images.push(rel);
    }
  }

  for (const rel of otherJson) {
    const lower = String(rel || "").toLowerCase();
    if (lower.includes("_tex") || lower.includes("texture")) {
      if (!textureJson) textureJson = rel;
    } else if (!skeleton) {
      skeleton = rel;
    } else if (!textureJson) {
      textureJson = rel;
    }
  }

  const texImg =
    images.find((p) => /_tex\.(png|jpe?g|webp)$/i.test(p)) ||
    images.find((p) => /tex\.(png|jpe?g|webp)$/i.test(p)) ||
    images[0];
  if (texImg) textureImage = texImg;

  const skelIn = String(payload?.skeleton || "").trim().replace(/\\/g, "/");
  const texJsonIn = String(payload?.textureJson || payload?.atlas || "")
    .trim()
    .replace(/\\/g, "/");
  const texImgIn = String(payload?.textureImage || payload?.texture || "")
    .trim()
    .replace(/\\/g, "/");
  if (skelIn.startsWith("assets/")) skeleton = skelIn;
  if (texJsonIn.startsWith("assets/")) textureJson = texJsonIn;
  if (texImgIn.startsWith("assets/")) textureImage = texImgIn;
  if (!skeleton && existing?.skeleton) skeleton = existing.skeleton;
  if (!textureJson && existing?.textureJson) textureJson = existing.textureJson;
  if (!textureImage && existing?.textureImage) textureImage = existing.textureImage;
  return { skeleton, textureJson, textureImage };
}

function upsertDragonBonesCharacterEntry(resources, entry) {
  if (!Array.isArray(resources.dragonBonesCharacters)) {
    resources.dragonBonesCharacters = [];
  }
  const normalized = DragonBonesCore.normalizeDragonBonesCharacter(entry);
  if (!normalized) {
    throw new Error("无效 DragonBones 角色条目（需角色名、skeleton）");
  }
  if (!normalized.textureJson || !normalized.textureImage) {
    throw new Error("缺少 textureJson 或 textureImage（请上传 _tex.json 与贴图）");
  }
  const idx = resources.dragonBonesCharacters.findIndex(
    (item) => item.character === normalized.character,
  );
  if (idx >= 0) {
    normalized.id = resources.dragonBonesCharacters[idx].id;
    normalized.groupId =
      normalized.groupId || resources.dragonBonesCharacters[idx].groupId || "";
    resources.dragonBonesCharacters[idx] = normalized;
  } else {
    resources.dragonBonesCharacters.push(normalized);
  }
  return normalized;
}

function uploadResource(payload) {
  const folder = String(payload?.folder || "").trim();
  const kind = String(payload?.kind || "").trim();
  const displayName = String(payload?.name || "").trim();
  const fileName = sanitizeUploadFileName(payload?.fileName);
  const base64 = String(payload?.base64 || "").trim();
  const isSkeletal = kind === "spine" || kind === "dragonBones";
  const multiFiles = Array.isArray(payload?.files) ? payload.files : [];
  const hasMultiFiles = multiFiles.some((f) => String(f?.base64 || "").trim());

  if (!folder) throw new Error("缺少 folder");
  // 骨骼：多文件在 files[]，或仅更新映射时可不带文件；其它类型仍要求单文件 base64
  if (!isSkeletal && !base64) throw new Error("缺少文件数据");
  if (isSkeletal && !base64 && !hasMultiFiles) {
    // 允许无文件：后续分支校验角色是否已存在
  }

  let buf = Buffer.alloc(0);
  if (base64) {
    buf = Buffer.from(base64, "base64");
    if (!buf.length) throw new Error("文件为空");
    if (buf.length > MAX_UPLOAD_BYTES) throw new Error("文件超过 15MB 上限");
  }

  const gameRoot = resolveProjectDir(folder);
  ensureAssetDirs(gameRoot);
  const resources = readResources(folder);
  let relPath = "";

  if (kind === "sprite") {
    const character = String(payload?.character || "").trim();
    const expression = String(payload?.expression || "").trim();
    if (!character || !expression) throw new Error("缺少角色或表情");
    const spriteDir = path.join(gameRoot, ResourceCore.ASSET_DIRS.sprite, character);
    fs.mkdirSync(spriteDir, { recursive: true });
    relPath = `${ResourceCore.ASSET_DIRS.sprite}/${character}/${fileName}`.replace(/\\/g, "/");
    fs.writeFileSync(path.join(gameRoot, relPath), buf);
    upsertSpriteEntry(resources, {
      character,
      expression,
      file: relPath,
      note: payload?.note || "",
    });
  } else if (kind === "image") {
    if (!displayName) throw new Error("缺少图片名称");
    relPath = `${ResourceCore.ASSET_DIRS.img}/${fileName}`.replace(/\\/g, "/");
    fs.writeFileSync(path.join(gameRoot, relPath), buf);
    upsertImageEntry(resources, {
      name: displayName,
      file: relPath,
      note: payload?.note || "",
    });
  } else if (kind === "bgm" || kind === "se" || kind === "voice") {
    if (!displayName) throw new Error("缺少音频名称");
    const sub =
      kind === "bgm"
        ? ResourceCore.ASSET_DIRS.bgm
        : kind === "se"
          ? ResourceCore.ASSET_DIRS.se
          : ResourceCore.ASSET_DIRS.voice;
    relPath = `${sub}/${fileName}`.replace(/\\/g, "/");
    fs.writeFileSync(path.join(gameRoot, relPath), buf);
    upsertAudioEntry(resources, {
      name: displayName,
      kind,
      file: relPath,
      loop: payload?.loop ?? kind === "bgm",
      note: payload?.note || "",
    });
  } else if (kind === "video") {
    if (!displayName) throw new Error("缺少视频名称");
    const videoDir = path.join(gameRoot, ResourceCore.ASSET_DIRS.video);
    fs.mkdirSync(videoDir, { recursive: true });
    relPath = `${ResourceCore.ASSET_DIRS.video}/${fileName}`.replace(/\\/g, "/");
    fs.writeFileSync(path.join(gameRoot, relPath), buf);
    upsertVideoEntry(resources, {
      name: displayName,
      file: relPath,
      loop: payload?.loop === true,
      note: payload?.note || "",
    });
  } else if (kind === "spine") {
    const character = String(payload?.character || "").trim();
    if (!character) throw new Error("缺少角色名");

    const existing = resources.spineCharacters.find((item) => item.character === character);
    const uploadedPaths = [];
    const fileEntries = Array.isArray(payload?.files) ? payload.files : [];
    if (payload?.fileName && payload?.base64) {
      fileEntries.push({ fileName: payload.fileName, base64: payload.base64 });
    }
    if (!existing && !fileEntries.length) {
      throw new Error("请上传 Spine 导出文件（.json/.skel、.atlas、贴图）");
    }

    const spineDir = path.join(gameRoot, ResourceCore.ASSET_DIRS.spine, character);
    let totalBytes = 0;
    for (const fileEntry of fileEntries) {
      const entryName = sanitizeUploadFileName(fileEntry?.fileName);
      const entryBase64 = String(fileEntry?.base64 || "").trim();
      if (!entryBase64) continue;
      const buf = Buffer.from(entryBase64, "base64");
      if (!buf.length) continue;
      totalBytes += buf.length;
      if (totalBytes > MAX_UPLOAD_BYTES) throw new Error("文件超过 15MB 上限");
      fs.mkdirSync(spineDir, { recursive: true });
      const rel = `${ResourceCore.ASSET_DIRS.spine}/${character}/${entryName}`.replace(/\\/g, "/");
      fs.writeFileSync(path.join(gameRoot, rel), buf);
      uploadedPaths.push(rel);
    }

    const { skeleton, atlas } = detectSpineAssetPaths(uploadedPaths, payload, existing);
    if (!skeleton || !atlas) {
      throw new Error("缺少 skeleton 或 atlas（请上传 .json/.skel 与 .atlas）");
    }

    const expressions = buildSpineExpressions(
      payload?.expressions,
      existing?.expressions,
    );
    const defaultAnimation = String(
      payload?.defaultAnimation ?? existing?.defaultAnimation ?? "",
    ).trim();

    if (!defaultAnimation && !Object.keys(expressions).length) {
      throw new Error("请填写默认动画或至少一条表情映射");
    }

    upsertSpineCharacterEntry(resources, {
      id: existing?.id,
      character,
      skeleton,
      atlas,
      defaultAnimation,
      expressions,
      premultipliedAlpha: payload?.premultipliedAlpha ?? existing?.premultipliedAlpha,
      scale: payload?.scale ?? existing?.scale,
      note: payload?.note ?? existing?.note ?? "",
    });
    relPath = skeleton;
  } else if (kind === "dragonBones") {
    const character = String(payload?.character || "").trim();
    if (!character) throw new Error("缺少角色名");

    if (!Array.isArray(resources.dragonBonesCharacters)) {
      resources.dragonBonesCharacters = [];
    }
    const existing = resources.dragonBonesCharacters.find(
      (item) => item.character === character,
    );
    const uploadedPaths = [];
    const fileEntries = Array.isArray(payload?.files) ? payload.files : [];
    if (payload?.fileName && payload?.base64) {
      fileEntries.push({ fileName: payload.fileName, base64: payload.base64 });
    }
    if (!existing && !fileEntries.length) {
      throw new Error("请上传 DragonBones 导出文件（_ske.json/_tex.json/贴图）");
    }

    const dbDir = path.join(gameRoot, ResourceCore.ASSET_DIRS.dragonBones, character);
    let totalBytes = 0;
    for (const fileEntry of fileEntries) {
      const entryName = sanitizeUploadFileName(fileEntry?.fileName);
      const entryBase64 = String(fileEntry?.base64 || "").trim();
      if (!entryBase64) continue;
      const fileBuf = Buffer.from(entryBase64, "base64");
      if (!fileBuf.length) continue;
      totalBytes += fileBuf.length;
      if (totalBytes > MAX_UPLOAD_BYTES) throw new Error("文件超过 15MB 上限");
      fs.mkdirSync(dbDir, { recursive: true });
      const rel = `${ResourceCore.ASSET_DIRS.dragonBones}/${character}/${entryName}`.replace(
        /\\/g,
        "/",
      );
      fs.writeFileSync(path.join(gameRoot, rel), fileBuf);
      uploadedPaths.push(rel);
    }

    const { skeleton, textureJson, textureImage } = detectDragonBonesAssetPaths(
      uploadedPaths,
      payload,
      existing,
    );
    if (!skeleton || !textureJson || !textureImage) {
      throw new Error("缺少 skeleton / textureJson / textureImage（请上传 _ske、_tex.json 与贴图）");
    }

    const expressions = buildSpineExpressions(
      payload?.expressions,
      existing?.expressions,
    );
    const defaultAnimation = String(
      payload?.defaultAnimation ?? existing?.defaultAnimation ?? "",
    ).trim();

    if (!defaultAnimation && !Object.keys(expressions).length) {
      throw new Error("请填写默认动画或至少一条表情映射");
    }

    upsertDragonBonesCharacterEntry(resources, {
      id: existing?.id,
      character,
      skeleton,
      textureJson,
      textureImage,
      armature: payload?.armature ?? existing?.armature ?? "",
      defaultAnimation,
      expressions,
      scale: payload?.scale ?? existing?.scale,
      note: payload?.note ?? existing?.note ?? "",
    });
    relPath = skeleton;
  } else {
    throw new Error(`未知资源类型: ${kind}`);
  }

  const result = writeResources(folder, resources);
  return { ...result, uploaded: relPath };
}

function deleteResource(payload) {
  const folder = String(payload?.folder || "").trim();
  const kind = String(payload?.kind || "").trim();
  const id = String(payload?.id || "").trim();
  const removeFile = payload?.removeFile !== false;

  if (!folder || !kind || !id) throw new Error("缺少 folder、kind 或 id");

  const gameRoot = resolveProjectDir(folder);
  const resources = readResources(folder);
  let removed = null;

  if (kind === "sprite") {
    const idx = resources.sprites.findIndex((s) => s.id === id);
    if (idx === -1) throw new Error("资源不存在");
    removed = resources.sprites.splice(idx, 1)[0];
  } else if (kind === "image") {
    const idx = resources.images.findIndex((img) => img.id === id);
    if (idx === -1) throw new Error("资源不存在");
    removed = resources.images.splice(idx, 1)[0];
  } else if (kind === "video") {
    const idx = resources.videos.findIndex((v) => v.id === id);
    if (idx === -1) throw new Error("资源不存在");
    removed = resources.videos.splice(idx, 1)[0];
  } else if (kind === "bgm" || kind === "se" || kind === "voice") {
    const idx = resources.audio.findIndex((a) => a.id === id);
    if (idx === -1) throw new Error("资源不存在");
    removed = resources.audio.splice(idx, 1)[0];
  } else if (kind === "spine") {
    const idx = resources.spineCharacters.findIndex((item) => item.id === id);
    if (idx === -1) throw new Error("资源不存在");
    removed = resources.spineCharacters.splice(idx, 1)[0];
    if (removeFile && removed?.character) {
      const dir = path.join(gameRoot, ResourceCore.ASSET_DIRS.spine, removed.character);
      if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    }
  } else if (kind === "dragonBones") {
    if (!Array.isArray(resources.dragonBonesCharacters)) {
      resources.dragonBonesCharacters = [];
    }
    const idx = resources.dragonBonesCharacters.findIndex((item) => item.id === id);
    if (idx === -1) throw new Error("资源不存在");
    removed = resources.dragonBonesCharacters.splice(idx, 1)[0];
    if (removeFile && removed?.character) {
      const dir = path.join(
        gameRoot,
        ResourceCore.ASSET_DIRS.dragonBones,
        removed.character,
      );
      if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    }
  } else if (kind === "bgGroup" || kind === "backgroundGroup") {
    const idx = resources.backgroundGroups.findIndex((g) => g.id === id || g.name === id);
    if (idx === -1) throw new Error("资源不存在");
    removed = resources.backgroundGroups.splice(idx, 1)[0];
    // 背景组只引用 images[]，不删磁盘文件
  } else {
    throw new Error(`未知资源类型: ${kind}`);
  }

  if (removeFile && removed?.file) {
    const abs = path.join(gameRoot, removed.file);
    if (fs.existsSync(abs)) fs.unlinkSync(abs);
  }

  return writeResources(folder, resources);
}

function ensureUiAssetDir(gameRoot) {
  const dir = path.join(gameRoot, "assets", "ui");
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function readUi(folder) {
  const gameRoot = resolveProjectDir(folder);
  ensureUiAssetDir(gameRoot);
  const file = path.join(gameRoot, "ui.json");
  if (!fs.existsSync(file)) {
    const empty = UICore.defaultUi();
    writeUi(folder, empty);
    return empty;
  }
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return UICore.normalizeUi(data);
  } catch (e) {
    throw new Error(`ui.json 解析失败: ${e.message}`);
  }
}

function writeUi(folder, ui) {
  const gameRoot = resolveProjectDir(folder);
  ensureUiAssetDir(gameRoot);
  const normalized = UICore.normalizeUi(ui);
  const file = path.join(gameRoot, "ui.json");
  fs.writeFileSync(file, JSON.stringify(normalized, null, 2) + "\n", "utf8");
  return { ok: true, path: "ui.json", ui: normalized };
}

function animationsRoot(folder) {
  return path.join(resolveProjectDir(folder), AnimationCore.ANIMATIONS_DIR);
}

function animationIndexFile(folder) {
  return path.join(animationsRoot(folder), AnimationCore.INDEX_FILE);
}

function animationDir(folder, animId) {
  const id = String(animId || "").trim();
  if (!id) throw new Error("缺少 animId");
  return path.join(animationsRoot(folder), id);
}

function readAnimationIndex(folder) {
  resolveProjectDir(folder);
  const file = animationIndexFile(folder);
  if (!fs.existsSync(file)) {
    return { index: AnimationCore.defaultIndex(), exists: false };
  }
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return { index: AnimationCore.normalizeIndex(data), exists: true };
  } catch (e) {
    throw new Error(`animations/index.json 解析失败: ${e.message}`);
  }
}

function writeAnimationIndex(folder, index) {
  const gameRoot = resolveProjectDir(folder);
  const dir = path.join(gameRoot, AnimationCore.ANIMATIONS_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const normalized = AnimationCore.normalizeIndex(index);
  fs.writeFileSync(
    animationIndexFile(folder),
    JSON.stringify(normalized, null, 2) + "\n",
    "utf8",
  );
  touchProjectLastEdited(folder);
  return { ok: true, index: normalized };
}

function readAnimationFile(folder, animId) {
  const id = String(animId || "").trim();
  if (!id) throw new Error("缺少 animId");
  resolveProjectDir(folder);
  const file = path.join(animationDir(folder, id), AnimationCore.ANIMATION_FILE);
  if (!fs.existsSync(file)) {
    return { animation: AnimationCore.defaultAnimation(), exists: false };
  }
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return {
      animation: AnimationCore.normalizeAnimation(data),
      exists: true,
    };
  } catch (e) {
    throw new Error(`动画 ${id} 解析失败: ${e.message}`);
  }
}

function writeAnimationFile(folder, animId, animation) {
  const id = String(animId || "").trim();
  if (!id) throw new Error("缺少 animId");
  const root = animationDir(folder, id);
  fs.mkdirSync(root, { recursive: true });
  const normalized = AnimationCore.normalizeAnimation(animation);
  fs.writeFileSync(
    path.join(root, AnimationCore.ANIMATION_FILE),
    JSON.stringify(normalized, null, 2) + "\n",
    "utf8",
  );
  const { index } = readAnimationIndex(folder);
  const entry = AnimationCore.findIndexEntry(index, id);
  if (entry) {
    entry.lastEdited = AnimationCore.todayStr();
    writeAnimationIndex(folder, index);
  } else {
    touchProjectLastEdited(folder);
  }
  return {
    ok: true,
    path: `${AnimationCore.ANIMATIONS_DIR}/${id}/${AnimationCore.ANIMATION_FILE}`,
    animation: normalized,
  };
}

function createAnimation(folder, nameOrOptions) {
  const opts =
    typeof nameOrOptions === "string"
      ? { name: nameOrOptions }
      : (nameOrOptions && typeof nameOrOptions === "object" ? nameOrOptions : {});
  const name = String(opts.name || "").trim();
  if (!name) throw new Error("动画名称不能为空");

  const kind =
    opts.kind === AnimationCore.ANIMATION_KIND_SCENE_CAMERA
      ? AnimationCore.ANIMATION_KIND_SCENE_CAMERA
      : opts.kind === AnimationCore.ANIMATION_KIND_UI_LAYER
        ? AnimationCore.ANIMATION_KIND_UI_LAYER
        : AnimationCore.ANIMATION_KIND_FULLSCREEN;

  const entry = AnimationCore.defaultIndexEntry(name);
  entry.kind = kind;

  let animation;
  if (kind === AnimationCore.ANIMATION_KIND_SCENE_CAMERA) {
    animation = AnimationCore.defaultSceneCameraAnimation();
  } else if (kind === AnimationCore.ANIMATION_KIND_UI_LAYER) {
    const targetLayerId = String(opts.targetLayerId || "").trim();
    const targetScreenId = AnimationCore.resolveUiLayerScreenId(
      opts.targetScreenId || AnimationCore.DEFAULT_UI_LAYER_SCREEN_ID,
    );
    if (!targetLayerId) throw new Error("UI 图层动画需要 targetLayerId");
    // readUi 直接返回 ui 对象（不是 { ui }）
    const ui = readUi(folder);
    if (!AnimationCore.isUiLayerAnimatable(targetLayerId, targetScreenId, ui)) {
      throw new Error(`暂不支持对该图层制作 UI 动画: ${targetScreenId}/${targetLayerId}`);
    }
    const initial = AnimationCore.buildUiLayerInitialState(ui, targetLayerId, targetScreenId);
    entry.targetLayerId = targetLayerId;
    entry.targetScreenId = targetScreenId;
    animation = AnimationCore.defaultUiLayerAnimation(targetLayerId, initial, targetScreenId);
  } else {
    animation = AnimationCore.defaultAnimation();
  }

  fs.mkdirSync(animationDir(folder, entry.id), { recursive: true });
  writeAnimationFile(folder, entry.id, animation);
  const { index } = readAnimationIndex(folder);
  index.animations.push(entry);
  index.activeAnimationId = entry.id;
  writeAnimationIndex(folder, index);
  return { entry, animation };
}

function renameAnimation(folder, animId, newName) {
  const id = String(animId || "").trim();
  const trimmed = String(newName || "").trim();
  if (!id) throw new Error("缺少 animId");
  if (!trimmed) throw new Error("动画名称不能为空");
  const { index } = readAnimationIndex(folder);
  const entry = AnimationCore.findIndexEntry(index, id);
  if (!entry) throw new Error("动画不存在");
  entry.name = trimmed;
  entry.lastEdited = AnimationCore.todayStr();
  writeAnimationIndex(folder, index);
  return { entry };
}

function deleteAnimation(folder, animId) {
  const id = String(animId || "").trim();
  if (!id) throw new Error("缺少 animId");
  const { index } = readAnimationIndex(folder);
  if (!AnimationCore.findIndexEntry(index, id)) throw new Error("动画不存在");
  index.animations = index.animations.filter((item) => item.id !== id);
  if (index.activeAnimationId === id) {
    index.activeAnimationId = index.animations[0]?.id || null;
  }
  writeAnimationIndex(folder, index);
  const dir = animationDir(folder, id);
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return { ok: true, activeAnimationId: index.activeAnimationId };
}

function getAnimationOverview(folder, animId) {
  const { index, exists } = readAnimationIndex(folder);
  const activeId = animId || index.activeAnimationId || null;
  let animation = null;
  let animationExists = false;
  if (activeId) {
    const result = readAnimationFile(folder, activeId);
    animation = result.animation;
    animationExists = result.exists;
  }
  return {
    index,
    exists,
    animation,
    activeAnimationId: activeId,
    animationExists,
  };
}

function listAnimationEntriesForCompile(folder) {
  const { index } = readAnimationIndex(folder);
  return (index.animations || []).map((item) => ({
    id: item.id,
    name: item.name,
    kind: item.kind || AnimationCore.ANIMATION_KIND_FULLSCREEN,
    targetLayerId: item.targetLayerId || "",
    targetScreenId: item.targetScreenId || AnimationCore.DEFAULT_UI_LAYER_SCREEN_ID,
  }));
}

function screenEffectsRoot(folder) {
  return path.join(resolveProjectDir(folder), ScreenEffectCore.SCREEN_EFFECTS_DIR);
}

function screenEffectIndexFile(folder) {
  return path.join(screenEffectsRoot(folder), ScreenEffectCore.INDEX_FILE);
}

function screenEffectDir(folder, effectId) {
  const id = String(effectId || "").trim();
  if (!id) throw new Error("缺少 effectId");
  return path.join(screenEffectsRoot(folder), id);
}

function readScreenEffectIndex(folder) {
  resolveProjectDir(folder);
  const file = screenEffectIndexFile(folder);
  if (!fs.existsSync(file)) {
    return { index: ScreenEffectCore.defaultIndex(), exists: false };
  }
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return { index: ScreenEffectCore.normalizeIndex(data), exists: true };
  } catch (e) {
    throw new Error(`screen-effects/index.json 解析失败: ${e.message}`);
  }
}

function writeScreenEffectIndex(folder, index) {
  const gameRoot = resolveProjectDir(folder);
  const dir = path.join(gameRoot, ScreenEffectCore.SCREEN_EFFECTS_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const normalized = ScreenEffectCore.normalizeIndex(index);
  fs.writeFileSync(
    screenEffectIndexFile(folder),
    JSON.stringify(normalized, null, 2) + "\n",
    "utf8",
  );
  touchProjectLastEdited(folder);
  return { ok: true, index: normalized };
}

function readScreenEffectFile(folder, effectId) {
  const id = String(effectId || "").trim();
  if (!id) throw new Error("缺少 effectId");
  resolveProjectDir(folder);
  const file = path.join(screenEffectDir(folder, id), ScreenEffectCore.EFFECT_FILE);
  if (!fs.existsSync(file)) {
    return { effect: ScreenEffectCore.defaultEffect(), exists: false };
  }
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return {
      effect: ScreenEffectCore.normalizeEffect(data),
      exists: true,
    };
  } catch (e) {
    throw new Error(`画面效果 ${id} 解析失败: ${e.message}`);
  }
}

function writeScreenEffectFile(folder, effectId, effect) {
  const id = String(effectId || "").trim();
  if (!id) throw new Error("缺少 effectId");
  const root = screenEffectDir(folder, id);
  fs.mkdirSync(root, { recursive: true });
  const normalized = ScreenEffectCore.normalizeEffect(effect);
  fs.writeFileSync(
    path.join(root, ScreenEffectCore.EFFECT_FILE),
    JSON.stringify(normalized, null, 2) + "\n",
    "utf8",
  );
  const { index } = readScreenEffectIndex(folder);
  const entry = ScreenEffectCore.findIndexEntry(index, id);
  if (entry) {
    ScreenEffectCore.syncIndexEntryKinds(entry, normalized);
    entry.lastEdited = ScreenEffectCore.todayStr();
    writeScreenEffectIndex(folder, index);
  } else {
    touchProjectLastEdited(folder);
  }
  return {
    ok: true,
    path: `${ScreenEffectCore.SCREEN_EFFECTS_DIR}/${id}/${ScreenEffectCore.EFFECT_FILE}`,
    effect: normalized,
  };
}

function createScreenEffect(folder, nameOrOptions) {
  const opts =
    typeof nameOrOptions === "string"
      ? { name: nameOrOptions }
      : (nameOrOptions && typeof nameOrOptions === "object" ? nameOrOptions : {});
  const name = String(opts.name || "").trim();
  if (!name) throw new Error("画面效果名称不能为空");

  const presetId = String(opts.presetId || "").trim();
  const effect = presetId
    ? ScreenEffectCore.effectFromPreset(presetId)
    : ScreenEffectCore.defaultEffect();
  const entry = ScreenEffectCore.defaultIndexEntry(name, effect);

  fs.mkdirSync(screenEffectDir(folder, entry.id), { recursive: true });
  writeScreenEffectFile(folder, entry.id, effect);
  const { index } = readScreenEffectIndex(folder);
  index.effects.push(entry);
  index.activeEffectId = entry.id;
  writeScreenEffectIndex(folder, index);
  return { entry, effect };
}

function renameScreenEffect(folder, effectId, newName) {
  const id = String(effectId || "").trim();
  const trimmed = String(newName || "").trim();
  if (!id) throw new Error("缺少 effectId");
  if (!trimmed) throw new Error("画面效果名称不能为空");
  const { index } = readScreenEffectIndex(folder);
  const entry = ScreenEffectCore.findIndexEntry(index, id);
  if (!entry) throw new Error("画面效果不存在");
  entry.name = trimmed;
  entry.lastEdited = ScreenEffectCore.todayStr();
  writeScreenEffectIndex(folder, index);
  return { entry };
}

function deleteScreenEffect(folder, effectId) {
  const id = String(effectId || "").trim();
  if (!id) throw new Error("缺少 effectId");
  const { index } = readScreenEffectIndex(folder);
  if (!ScreenEffectCore.findIndexEntry(index, id)) throw new Error("画面效果不存在");
  index.effects = index.effects.filter((item) => item.id !== id);
  if (index.activeEffectId === id) {
    index.activeEffectId = index.effects[0]?.id || null;
  }
  writeScreenEffectIndex(folder, index);
  const dir = screenEffectDir(folder, id);
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return { ok: true, activeEffectId: index.activeEffectId };
}

function getScreenEffectOverview(folder, effectId) {
  const { index, exists } = readScreenEffectIndex(folder);
  const activeId = effectId || index.activeEffectId || null;
  let effect = null;
  let effectExists = false;
  if (activeId) {
    const result = readScreenEffectFile(folder, activeId);
    effect = result.effect;
    effectExists = result.exists;
  }
  return {
    index,
    exists,
    effect,
    activeEffectId: activeId,
    effectExists,
  };
}

function listScreenEffectEntriesForCompile(folder) {
  const { index } = readScreenEffectIndex(folder);
  return ScreenEffectCore.listEntriesForCompile(index);
}

function transitionsRoot(folder) {
  return path.join(resolveProjectDir(folder), TransitionCore.TRANSITIONS_DIR);
}

function transitionIndexFile(folder) {
  return path.join(transitionsRoot(folder), TransitionCore.INDEX_FILE);
}

function transitionDir(folder, transitionId) {
  const id = String(transitionId || "").trim();
  if (!id) throw new Error("缺少 transitionId");
  return path.join(transitionsRoot(folder), id);
}

function readTransitionIndex(folder) {
  resolveProjectDir(folder);
  const file = transitionIndexFile(folder);
  if (!fs.existsSync(file)) {
    return { index: TransitionCore.defaultIndex(), exists: false };
  }
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return { index: TransitionCore.normalizeIndex(data), exists: true };
  } catch (e) {
    throw new Error(`transitions/index.json 解析失败: ${e.message}`);
  }
}

function writeTransitionIndex(folder, index) {
  const gameRoot = resolveProjectDir(folder);
  const dir = path.join(gameRoot, TransitionCore.TRANSITIONS_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const normalized = TransitionCore.normalizeIndex(index);
  fs.writeFileSync(
    transitionIndexFile(folder),
    JSON.stringify(normalized, null, 2) + "\n",
    "utf8",
  );
  touchProjectLastEdited(folder);
  return { ok: true, index: normalized };
}

function readTransitionFile(folder, transitionId) {
  const id = String(transitionId || "").trim();
  if (!id) throw new Error("缺少 transitionId");
  resolveProjectDir(folder);
  const file = path.join(transitionDir(folder, id), TransitionCore.TRANSITION_FILE);
  if (!fs.existsSync(file)) {
    return { transition: TransitionCore.defaultTransition(), exists: false };
  }
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return {
      transition: TransitionCore.normalizeTransition(data),
      exists: true,
    };
  } catch (e) {
    throw new Error(`转场 ${id} 解析失败: ${e.message}`);
  }
}

function writeTransitionFile(folder, transitionId, transition) {
  const id = String(transitionId || "").trim();
  if (!id) throw new Error("缺少 transitionId");
  const root = transitionDir(folder, id);
  fs.mkdirSync(root, { recursive: true });
  const normalized = TransitionCore.normalizeTransition(transition);
  fs.writeFileSync(
    path.join(root, TransitionCore.TRANSITION_FILE),
    JSON.stringify(normalized, null, 2) + "\n",
    "utf8",
  );
  const { index } = readTransitionIndex(folder);
  const entry = TransitionCore.findIndexEntry(index, id);
  if (entry) {
    entry.type = normalized.type;
    entry.lastEdited = TransitionCore.todayStr();
    writeTransitionIndex(folder, index);
  } else {
    touchProjectLastEdited(folder);
  }
  return {
    ok: true,
    path: `${TransitionCore.TRANSITIONS_DIR}/${id}/${TransitionCore.TRANSITION_FILE}`,
    transition: normalized,
  };
}

function createTransition(folder, nameOrOptions) {
  const opts =
    typeof nameOrOptions === "string"
      ? { name: nameOrOptions }
      : (nameOrOptions && typeof nameOrOptions === "object" ? nameOrOptions : {});
  const name = String(opts.name || "").trim();
  if (!name) throw new Error("转场名称不能为空");

  const presetId = String(opts.presetId || "").trim();
  const transition = presetId
    ? TransitionCore.transitionFromPreset(presetId)
    : TransitionCore.defaultTransition();
  const entry = TransitionCore.defaultIndexEntry(name, transition);

  fs.mkdirSync(transitionDir(folder, entry.id), { recursive: true });
  writeTransitionFile(folder, entry.id, transition);
  const { index } = readTransitionIndex(folder);
  index.transitions.push(entry);
  index.activeTransitionId = entry.id;
  writeTransitionIndex(folder, index);
  return { entry, transition };
}

function renameTransition(folder, transitionId, newName) {
  const id = String(transitionId || "").trim();
  const trimmed = String(newName || "").trim();
  if (!id) throw new Error("缺少 transitionId");
  if (!trimmed) throw new Error("转场名称不能为空");
  const { index } = readTransitionIndex(folder);
  const entry = TransitionCore.findIndexEntry(index, id);
  if (!entry) throw new Error("转场不存在");
  entry.name = trimmed;
  entry.lastEdited = TransitionCore.todayStr();
  writeTransitionIndex(folder, index);
  return { entry };
}

function deleteTransition(folder, transitionId) {
  const id = String(transitionId || "").trim();
  if (!id) throw new Error("缺少 transitionId");
  const { index } = readTransitionIndex(folder);
  if (!TransitionCore.findIndexEntry(index, id)) throw new Error("转场不存在");
  index.transitions = index.transitions.filter((item) => item.id !== id);
  if (index.activeTransitionId === id) {
    index.activeTransitionId = index.transitions[0]?.id || null;
  }
  writeTransitionIndex(folder, index);
  const dir = transitionDir(folder, id);
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return { ok: true, activeTransitionId: index.activeTransitionId };
}

function getTransitionOverview(folder, transitionId) {
  const { index, exists } = readTransitionIndex(folder);
  const activeId = transitionId || index.activeTransitionId || null;
  let transition = null;
  let transitionExists = false;
  if (activeId) {
    const result = readTransitionFile(folder, activeId);
    transition = result.transition;
    transitionExists = result.exists;
  }
  return {
    index,
    exists,
    transition,
    activeTransitionId: activeId,
    transitionExists,
  };
}

function listTransitionEntriesForCompile(folder) {
  const { index } = readTransitionIndex(folder);
  return TransitionCore.listEntriesForCompile(index);
}

function listGameLayersForCompile(folder) {
  try {
    const ui = readUi(folder);
    return UICore.listScriptGameLayers(ui);
  } catch {
    return [];
  }
}

function writeCompileOutputs(gameRoot, script, meta) {
  const dataDir = path.join(gameRoot, "data");
  const jsDir = path.join(gameRoot, "js");
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  if (!fs.existsSync(jsDir)) fs.mkdirSync(jsDir, { recursive: true });

  const json = JSON.stringify(script, null, 2);
  const jsonPath = path.join(dataDir, `${meta.id}.json`);
  const jsPath = path.join(jsDir, `${meta.id}.js`);

  fs.writeFileSync(jsonPath, json + "\n", "utf8");
  fs.writeFileSync(jsPath, `window[${JSON.stringify(meta.id)}]=${json};\n`, "utf8");

  return {
    json: path.relative(gameRoot, jsonPath).replace(/\\/g, "/"),
    js: path.relative(gameRoot, jsPath).replace(/\\/g, "/"),
  };
}

function listScriptSourceNames(gameRoot) {
  const textDir = path.join(gameRoot, "文本");
  if (!fs.existsSync(textDir)) return [];
  return fs
    .readdirSync(textDir)
    .filter((f) => f.endsWith(".script.txt"))
    .map((f) => f.replace(/\.script\.txt$/, ""))
    .sort((a, b) => a.localeCompare(b, "zh-CN"));
}

function writeScriptsManifest(gameRoot, scripts) {
  const jsDir = path.join(gameRoot, "js");
  if (!fs.existsSync(jsDir)) fs.mkdirSync(jsDir, { recursive: true });
  const list = Array.isArray(scripts) ? scripts : [];
  const file = path.join(jsDir, "scripts-manifest.js");
  fs.writeFileSync(
    file,
    `window.VN_SCRIPTS_MANIFEST = ${JSON.stringify(list)};\n`,
    "utf8",
  );
  return file;
}

function mergeScriptNames(...groups) {
  const names = new Set();
  for (const group of groups) {
    for (const name of group || []) {
      const trimmed = String(name).trim();
      if (trimmed) names.add(trimmed);
    }
  }
  return [...names].sort((a, b) => a.localeCompare(b, "zh-CN"));
}

function updateProjectScripts(folder, scripts) {
  const gameRoot = resolveProjectDir(folder);
  const proj = readProjectJson(folder) || {};
  const list = mergeScriptNames(scripts);
  proj.scripts = list;
  proj.lastEdited = new Date().toLocaleDateString("zh-CN");
  writeProjectJson(folder, proj);
  writeScriptsManifest(gameRoot, list);
  return { scripts: list, project: proj };
}

function reconcileProjectScripts(folder) {
  const gameRoot = resolveProjectDir(folder);
  const proj = readProjectJson(folder) || {};
  const diskScripts = listScriptSourceNames(gameRoot);
  const { graph } = readFlowGraph(folder);
  const flowScripts = FlowGraphCore.listScriptBindings(graph);
  // 存活集合只认磁盘源文件 ∪ 导图绑定。
  // project.json.scripts 仅用于保留相对顺序，绝不能并回已删/已改名的幽灵项；
  // 否则 delete/rename 后 GET /api/scripts 一 reconcile 就会把旧名捞回来，
  // 表现为「删不掉」和「重命名变成又多出一个章节」。
  const liveNames = mergeScriptNames(diskScripts, flowScripts);
  const liveSet = new Set(liveNames);
  const ordered = [];
  const seen = new Set();
  for (const raw of proj.scripts || []) {
    const name = String(raw || "").trim();
    if (!name || !liveSet.has(name) || seen.has(name)) continue;
    ordered.push(name);
    seen.add(name);
  }
  for (const name of liveNames) {
    if (seen.has(name)) continue;
    ordered.push(name);
    seen.add(name);
  }
  updateProjectScripts(folder, ordered);
  return ordered;
}

function readScriptSource(folder, scriptName) {
  const gameRoot = resolveProjectDir(folder);
  const name = String(scriptName || "").trim();
  if (!name) throw new Error("剧本名称不能为空");
  const file = path.join(gameRoot, "文本", `${name}.script.txt`);
  if (!fs.existsSync(file)) return { exists: false, text: null };
  const stat = fs.statSync(file);
  return {
    exists: true,
    text: fs.readFileSync(file, "utf8"),
    mtimeMs: stat.mtimeMs,
  };
}

function writeScriptSource(folder, scriptName, text) {
  const gameRoot = resolveProjectDir(folder);
  const name = String(scriptName || "").trim();
  if (!name) throw new Error("剧本名称不能为空");
  if (typeof text !== "string") throw new Error("缺少剧本文本");
  const textDir = path.join(gameRoot, "文本");
  if (!fs.existsSync(textDir)) fs.mkdirSync(textDir, { recursive: true });
  const file = path.join(textDir, `${name}.script.txt`);
  fs.writeFileSync(file, text, "utf8");
  reconcileProjectScripts(folder);
  return { ok: true, path: `文本/${name}.script.txt` };
}

function defaultScriptTemplate(name) {
  return `${SCENE_BORDER}
场景：${name}
时间：
${SCENE_BORDER}

`;
}

function createScriptEntry(folder, scriptName, text) {
  const gameRoot = resolveProjectDir(folder);
  const name = String(scriptName || "").trim();
  if (!name) throw new Error("剧本名称不能为空");
  const file = path.join(gameRoot, "文本", `${name}.script.txt`);
  if (fs.existsSync(file)) throw new Error(`剧本已存在: ${name}`);
  writeScriptSource(folder, name, text ?? defaultScriptTemplate(name));
  const scripts = reconcileProjectScripts(folder);
  return { ok: true, scriptName: name, scripts };
}

function renameScriptEntry(folder, oldName, newName) {
  const gameRoot = resolveProjectDir(folder);
  const oldN = String(oldName || "").trim();
  const newN = String(newName || "").trim();
  if (!oldN || !newN) throw new Error("剧本名称不能为空");
  if (oldN === newN) return { scripts: reconcileProjectScripts(folder) };

  const oldFile = path.join(gameRoot, "文本", `${oldN}.script.txt`);
  const newFile = path.join(gameRoot, "文本", `${newN}.script.txt`);
  if (!fs.existsSync(oldFile)) throw new Error(`剧本不存在: ${oldN}`);
  if (fs.existsSync(newFile)) throw new Error(`剧本已存在: ${newN}`);

  fs.renameSync(oldFile, newFile);

  for (const sub of ["data", "js"]) {
    const dir = path.join(gameRoot, sub);
    for (const ext of [".json", ".js"]) {
      const oldOut = path.join(dir, `${oldN}${ext}`);
      const newOut = path.join(dir, `${newN}${ext}`);
      if (fs.existsSync(oldOut) && !fs.existsSync(newOut)) {
        fs.renameSync(oldOut, newOut);
      }
    }
  }

  const jsonPath = path.join(gameRoot, "data", `${newN}.json`);
  const jsPath = path.join(gameRoot, "js", `${newN}.js`);
  if (fs.existsSync(jsonPath) && fs.existsSync(jsPath)) {
    const data = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
    fs.writeFileSync(jsPath, `window[${JSON.stringify(newN)}]=${JSON.stringify(data)};\n`, "utf8");
  }

  renameScriptLocaleFiles(gameRoot, oldN, newN);

  const { graph } = readFlowGraph(folder);
  const nextGraph = FlowGraphCore.renameScriptBinding(graph, oldN, newN);
  writeFlowGraph(folder, nextGraph);
  const scripts = reconcileProjectScripts(folder);
  return { ok: true, oldName: oldN, newName: newN, scripts };
}

function deleteScriptEntry(folder, scriptName) {
  const gameRoot = resolveProjectDir(folder);
  const name = String(scriptName || "").trim();
  if (!name) throw new Error("剧本名称不能为空");

  // 先 reconcile：清掉仅残留在 project.json 里的幽灵名
  const scripts = reconcileProjectScripts(folder);
  if (!scripts.includes(name)) {
    return { ok: true, scriptName: name, scripts };
  }
  if (scripts.length <= 1) throw new Error("至少保留一个剧本");

  const file = path.join(gameRoot, "文本", `${name}.script.txt`);
  if (fs.existsSync(file)) fs.unlinkSync(file);
  removeScriptLocaleFiles(gameRoot, name);

  for (const sub of ["data", "js"]) {
    const dir = path.join(gameRoot, sub);
    for (const ext of [".json", ".js"]) {
      const out = path.join(dir, `${name}${ext}`);
      if (fs.existsSync(out)) fs.unlinkSync(out);
    }
  }

  const { graph } = readFlowGraph(folder);
  const nextGraph = FlowGraphCore.removeScriptNode(graph, name);
  writeFlowGraph(folder, nextGraph);
  const nextScripts = reconcileProjectScripts(folder);
  return { ok: true, scriptName: name, scripts: nextScripts };
}

function putScriptList(folder, scripts) {
  const gameRoot = resolveProjectDir(folder);
  const wanted = mergeScriptNames(scripts);
  if (wanted.length === 0) throw new Error("剧本列表不能为空");

  const current = reconcileProjectScripts(folder);
  const wantedSet = new Set(wanted);
  const currentSet = new Set(current);

  for (const name of current) {
    if (!wantedSet.has(name)) {
      const file = path.join(gameRoot, "文本", `${name}.script.txt`);
      if (fs.existsSync(file)) fs.unlinkSync(file);
    }
  }

  for (const name of wanted) {
    const file = path.join(gameRoot, "文本", `${name}.script.txt`);
    if (!fs.existsSync(file)) {
      writeScriptSource(folder, name, defaultScriptTemplate(name));
    }
  }

  const { graph } = readFlowGraph(folder);
  let nextGraph = graph;
  for (const name of wanted) {
    nextGraph = FlowGraphCore.ensureScriptNode(nextGraph, name);
  }
  const drop = new Set(
    FlowGraphCore.listScriptBindings(nextGraph).filter((n) => !wantedSet.has(n)),
  );
  if (drop.size) {
    for (const name of drop) {
      nextGraph = FlowGraphCore.removeScriptNode(nextGraph, name);
    }
  }
  writeFlowGraph(folder, nextGraph);
  const list = updateProjectScripts(folder, wanted);
  return list;
}

function buildJumpMapFromDisk(gameRoot, scriptNames) {
  const map = {};
  const scripts = Array.isArray(scriptNames) ? scriptNames : [];
  for (const name of scripts) {
    const file = path.join(gameRoot, "文本", `${name}.script.txt`);
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, "utf8");
    const meta = metaFromName(name);
    const result = compileSafe(text, { ...meta, scripts });
    if (!result.ok) continue;
    const targets = collectJumpTargets(result.script.steps);
    if (targets.length) map[name] = targets;
  }
  return map;
}

function syncFlowJumps(folder) {
  const gameRoot = resolveProjectDir(folder);
  const { graph } = readFlowGraph(folder);
  const names = listScriptSourceNames(gameRoot);
  const jumpMap = buildJumpMapFromDisk(gameRoot, names);
  const next = FlowGraphCore.syncJumpConnections(graph, jumpMap);
  return writeFlowGraph(folder, next);
}

function readExtensionManifest(folder) {
  const gameRoot = resolveProjectDir(folder);
  const extFile = path.join(gameRoot, "extensions", "manifest.json");
  if (fs.existsSync(extFile)) {
    try {
      return ExtensionCore.normalizeManifest(JSON.parse(fs.readFileSync(extFile, "utf8")));
    } catch (e) {
      console.warn("[project-core] extensions/manifest.json 解析失败:", e.message);
      return ExtensionCore.defaultManifest();
    }
  }

  const legacyFile = path.join(gameRoot, "play-manifest.json");
  if (fs.existsSync(legacyFile)) {
    try {
      return ExtensionCore.fromLegacyPlayManifest(
        JSON.parse(fs.readFileSync(legacyFile, "utf8")),
      );
    } catch (e) {
      console.warn("[project-core] play-manifest.json 解析失败:", e.message);
      return ExtensionCore.defaultManifest();
    }
  }

  return ExtensionCore.defaultManifest();
}

/** @deprecated 使用 readExtensionManifest */
function readPlayManifest(folder) {
  return ExtensionCore.toLegacyPlayManifest(readExtensionManifest(folder));
}

function scriptLanAbsPath(gameRoot, scriptName, locale) {
  return path.join(gameRoot, "文本", ScriptLocale.scriptLanFileName(scriptName, locale));
}

function scriptI18nCacheAbsPath(gameRoot, scriptName, locale) {
  return path.join(gameRoot, "data", ScriptLocale.scriptI18nCacheFileName(scriptName, locale));
}

function readScriptLan(folder, scriptName, locale) {
  const gameRoot = resolveProjectDir(folder);
  const name = String(scriptName || "").trim();
  const loc = String(locale || "").trim();
  if (!name) throw new Error("剧本名称不能为空");
  if (!loc) throw new Error("缺少 locale");
  const file = scriptLanAbsPath(gameRoot, name, loc);
  if (!fs.existsSync(file)) return { exists: false, text: null };
  const stat = fs.statSync(file);
  return {
    exists: true,
    text: fs.readFileSync(file, "utf8"),
    path: ScriptLocale.scriptLanRelPath(name, loc),
    mtimeMs: stat.mtimeMs,
  };
}

function writeScriptLan(folder, scriptName, locale, text) {
  const gameRoot = resolveProjectDir(folder);
  const name = String(scriptName || "").trim();
  const loc = String(locale || "").trim();
  if (!name) throw new Error("剧本名称不能为空");
  if (!loc) throw new Error("缺少 locale");
  if (typeof text !== "string") throw new Error("缺少 lan 文本");
  const textDir = path.join(gameRoot, "文本");
  if (!fs.existsSync(textDir)) fs.mkdirSync(textDir, { recursive: true });
  const file = scriptLanAbsPath(gameRoot, name, loc);
  fs.writeFileSync(file, text, "utf8");
  return { ok: true, path: ScriptLocale.scriptLanRelPath(name, loc) };
}

function removeScriptLocaleFiles(gameRoot, scriptName) {
  for (const locale of ScriptLocale.TRANSLATION_LOCALES) {
    const lan = scriptLanAbsPath(gameRoot, scriptName, locale);
    if (fs.existsSync(lan)) fs.unlinkSync(lan);
    const cache = scriptI18nCacheAbsPath(gameRoot, scriptName, locale);
    if (fs.existsSync(cache)) fs.unlinkSync(cache);
  }
}

function renameScriptLocaleFiles(gameRoot, oldName, newName) {
  for (const locale of ScriptLocale.TRANSLATION_LOCALES) {
    const oldLan = scriptLanAbsPath(gameRoot, oldName, locale);
    const newLan = scriptLanAbsPath(gameRoot, newName, locale);
    if (fs.existsSync(oldLan) && !fs.existsSync(newLan)) fs.renameSync(oldLan, newLan);
    const oldCache = scriptI18nCacheAbsPath(gameRoot, oldName, locale);
    const newCache = scriptI18nCacheAbsPath(gameRoot, newName, locale);
    if (fs.existsSync(oldCache) && !fs.existsSync(newCache)) fs.renameSync(oldCache, newCache);
  }
}

function syncScriptLocaleOutputs(gameRoot, scriptName, masterScript) {
  const sites = ScriptLocale.scanTranslatableSites(masterScript);
  const baseHash = ScriptLocale.structuralFingerprint(masterScript);
  const warnings = [];
  const errors = [];
  const locales = {};

  for (const locale of ScriptLocale.TRANSLATION_LOCALES) {
    const lanFile = scriptLanAbsPath(gameRoot, scriptName, locale);
    if (!fs.existsSync(lanFile)) {
      warnings.push(`缺少译文 ${ScriptLocale.scriptLanRelPath(scriptName, locale)}`);
      continue;
    }

    const parsed = ScriptLocale.parseScriptLanFile(fs.readFileSync(lanFile, "utf8"));
    if (parsed.baseHash && parsed.baseHash !== baseHash) {
      errors.push(
        `「${scriptName}」${locale} 译文 base-hash 与主本不一致（期望 ${baseHash}，文件为 ${parsed.baseHash}）`,
      );
    }

    const validation = ScriptLocale.validateLanEntries(sites, parsed.entries);
    if (validation.unknownRefs.length) {
      errors.push(
        `「${scriptName}」${locale} 含有未知引用：${validation.unknownRefs.join(", ")}`,
      );
    }
    if (validation.missingRefs.length) {
      warnings.push(`「${scriptName}」${locale} 缺译 ${validation.missingRefs.length} 处`);
    }

    const dataDir = path.join(gameRoot, "data");
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    const cachePath = scriptI18nCacheAbsPath(gameRoot, scriptName, locale);
    const cache = ScriptLocale.normalizeI18nCache(
      scriptName,
      locale,
      baseHash,
      parsed.entries,
    );
    fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2) + "\n", "utf8");
    locales[locale] = {
      path: path.relative(gameRoot, cachePath).replace(/\\/g, "/"),
      missing: validation.missingRefs.length,
      unknown: validation.unknownRefs.length,
    };
  }

  if (errors.length) {
    throw new Error(errors.join("\n"));
  }

  return { sites: sites.length, baseHash, warnings, locales };
}

function buildScriptLanSkeletonForProject(folder, scriptName, locale) {
  const name = String(scriptName || "").trim();
  const loc = String(locale || "").trim();
  if (!name) throw new Error("剧本名称不能为空");
  if (!loc) throw new Error("缺少 locale");
  const src = readScriptSource(folder, name);
  if (!src.exists) throw new Error(`缺少主本 文本/${name}.script.txt`);

  const proj = readProjectJson(folder);
  const extensionManifest = readExtensionManifest(folder);
  const meta = {
    ...metaFromName(name),
    scripts: mergeScriptNames(proj?.scripts || []),
    plays: ExtensionCore.listPlayIds(extensionManifest),
    extensionCommands: ExtensionCore.listExtensionCommandIds(extensionManifest),
    animations: listAnimationEntriesForCompile(folder),
    screenEffects: listScreenEffectEntriesForCompile(folder),
    transitions: listTransitionEntriesForCompile(folder),
    layers: listGameLayersForCompile(folder),
    variables: readProjectVariables(folder),
  };
  const compiled = compileSafe(src.text, meta);
  if (!compiled.ok) throw new Error(compiled.error);

  const sites = ScriptLocale.scanTranslatableSites(compiled.script);
  const baseHash = ScriptLocale.structuralFingerprint(compiled.script);
  const text = ScriptLocale.buildScriptLanSkeleton(name, loc, sites, baseHash);
  writeScriptLan(folder, name, loc, text);
  return { ok: true, scriptName: name, locale: loc, sites: sites.length, baseHash };
}

const MAX_LAN_APPLY_ENTRIES = 80;

/**
 * 列出剧本可译点与现有译文（供 AI 翻译 Tool）。
 * @param {{ folder: string, scriptName: string, locale: string, onlyMissing?: boolean }} options
 */
function listScriptLanSitesForProject({ folder, scriptName, locale, onlyMissing = false }) {
  const name = String(scriptName || "").trim();
  const loc = String(locale || "").trim();
  if (!name) throw new Error("剧本名称不能为空");
  if (!loc) throw new Error("缺少 locale");
  if (!ScriptLocale.isLanLocale(loc)) {
    throw new Error(`不支持的 locale: ${loc}（可选：${ScriptLocale.CONTENT_LOCALES.join(", ")}）`);
  }

  const src = readScriptSource(folder, name);
  if (!src.exists) throw new Error(`缺少主本 文本/${name}.script.txt`);

  const meta = buildScriptCompileMeta(folder, name);
  const compiled = compileSafe(src.text, meta);
  if (!compiled.ok) throw new Error(compiled.error || "主本编译失败");

  const sites = ScriptLocale.scanTranslatableSites(compiled.script);
  const baseHash = ScriptLocale.structuralFingerprint(compiled.script);
  const lan = readScriptLan(folder, name, loc);
  let currentMap = new Map();
  let fileBaseHash = "";
  if (lan.exists && lan.text != null) {
    const parsed = ScriptLocale.parseScriptLanFile(lan.text);
    currentMap = parsed.entries instanceof Map ? parsed.entries : new Map();
    fileBaseHash = parsed.baseHash || "";
  }

  let rows = sites.map((site) => {
    const current = currentMap.has(site.ref) ? String(currentMap.get(site.ref) ?? "") : "";
    const missing = !trimStrLan(current);
    return {
      ref: site.ref,
      kind: site.kind,
      default: site.default,
      current,
      line: site.line,
      missing,
    };
  });
  const missingCount = rows.filter((r) => r.missing).length;
  if (onlyMissing) rows = rows.filter((r) => r.missing);

  return {
    ok: true,
    scriptName: name,
    locale: loc,
    lanExists: !!lan.exists,
    lanPath: ScriptLocale.scriptLanRelPath(name, loc),
    baseHash,
    fileBaseHash: fileBaseHash || null,
    hashMismatch: !!(fileBaseHash && fileBaseHash !== baseHash),
    siteCount: sites.length,
    missingCount,
    returnedCount: rows.length,
    sites: rows,
  };
}

function trimStrLan(v) {
  return String(v ?? "").trim();
}

/**
 * 按 ref 合并写入译本（不手写 lan 格式）。
 * @param {{ folder: string, scriptName: string, locale: string, entries: Array<{ref:string,text?:string}>, merge?: boolean, syncI18n?: boolean }} options
 */
function applyScriptLanEntriesForProject({
  folder,
  scriptName,
  locale,
  entries,
  merge = true,
  syncI18n = true,
}) {
  const name = String(scriptName || "").trim();
  const loc = String(locale || "").trim();
  if (!name) throw new Error("剧本名称不能为空");
  if (!loc) throw new Error("缺少 locale");
  if (!ScriptLocale.isLanLocale(loc)) {
    throw new Error(`不支持的 locale: ${loc}（可选：${ScriptLocale.CONTENT_LOCALES.join(", ")}）`);
  }
  if (!Array.isArray(entries) || !entries.length) {
    throw new Error("缺少 entries");
  }
  if (entries.length > MAX_LAN_APPLY_ENTRIES) {
    throw new Error(`单次 entries 最多 ${MAX_LAN_APPLY_ENTRIES} 条，请分批 apply_script_lan`);
  }

  const src = readScriptSource(folder, name);
  if (!src.exists) throw new Error(`缺少主本 文本/${name}.script.txt`);

  const meta = buildScriptCompileMeta(folder, name);
  const compiled = compileSafe(src.text, meta);
  if (!compiled.ok) throw new Error(compiled.error || "主本编译失败");

  const sites = ScriptLocale.scanTranslatableSites(compiled.script);
  const baseHash = ScriptLocale.structuralFingerprint(compiled.script);
  const validRefs = new Set(sites.map((s) => s.ref));

  const patch = new Map();
  const unknownRefs = [];
  for (const item of entries) {
    const ref = String(item?.ref || "").trim();
    if (!ref) continue;
    if (!validRefs.has(ref)) {
      unknownRefs.push(ref);
      continue;
    }
    patch.set(ref, item.text == null ? "" : String(item.text));
  }
  if (unknownRefs.length) {
    const err = new Error(`含有未知引用：${unknownRefs.join(", ")}`);
    err.unknownRefs = unknownRefs;
    throw err;
  }
  if (!patch.size) throw new Error("entries 中无有效 ref");

  const merged = new Map();
  if (merge !== false) {
    const lan = readScriptLan(folder, name, loc);
    if (lan.exists && lan.text != null) {
      const parsed = ScriptLocale.parseScriptLanFile(lan.text);
      for (const [ref, text] of parsed.entries || []) {
        if (validRefs.has(ref)) merged.set(ref, text);
      }
    }
  }
  for (const [ref, text] of patch) {
    merged.set(ref, text);
  }

  // 保证所有可译点都有条目（缺的留空 = 回退主本）
  for (const site of sites) {
    if (!merged.has(site.ref)) merged.set(site.ref, "");
  }

  const toSave = ScriptLocale.entriesForLanSave(sites, merged);
  const text = ScriptLocale.serializeScriptLanFile(
    { scriptId: name, locale: loc, baseHash },
    toSave,
  );
  const written = writeScriptLan(folder, name, loc, text);

  let sync = null;
  if (syncI18n !== false) {
    const gameRoot = resolveProjectDir(folder);
    sync = syncScriptLocaleOutputs(gameRoot, name, compiled.script);
  }

  const validation = ScriptLocale.validateLanEntries(sites, toSave);
  return {
    ok: true,
    scriptName: name,
    locale: loc,
    path: written.path,
    baseHash,
    applied: patch.size,
    missingCount: validation.missingRefs.length,
    siteCount: sites.length,
    syncWarnings: sync?.warnings || [],
  };
}

function compileScriptOnline({ folder, scriptName, text, saveSource = true }) {
  const gameRoot = resolveProjectDir(folder);
  const name = String(scriptName || "").trim();
  if (!name) throw new Error("剧本名称不能为空");
  if (typeof text !== "string") throw new Error("缺少剧本文本");

  const proj = readProjectJson(folder);
  const extensionManifest = readExtensionManifest(folder);
  const meta = {
    ...metaFromName(name),
    scripts: mergeScriptNames(proj?.scripts || []),
    plays: ExtensionCore.listPlayIds(extensionManifest),
    extensionCommands: ExtensionCore.listExtensionCommandIds(extensionManifest),
    animations: listAnimationEntriesForCompile(folder),
    screenEffects: listScreenEffectEntriesForCompile(folder),
    transitions: listTransitionEntriesForCompile(folder),
    layers: listGameLayersForCompile(folder),
    variables: readProjectVariables(folder),
  };
  const result = compileSafe(text, meta);
  if (!result.ok) throw new Error(result.error);

  let scriptToWrite = result.script;
  let resourceWarnings = [];
  try {
    const resources = readResources(folder);
    const resolved = ResourceCore.resolveAssetsInScript(result.script, resources, {
      skeletalBackend: readSkeletalBackend(folder),
    });
    scriptToWrite = resolved.script;
    resourceWarnings = resolved.warnings || [];
    if (resourceWarnings.length) {
      console.warn(
        `[project-core] 资源未绑定 ${resourceWarnings.length} 处（${name}）`,
      );
    }
  } catch (e) {
    console.warn("[project-core] resolveAssetsInScript failed:", e.message);
  }

  const outputs = writeCompileOutputs(gameRoot, scriptToWrite, meta);
  const written = { ...outputs };

  if (saveSource) {
    const textDir = path.join(gameRoot, "文本");
    if (!fs.existsSync(textDir)) fs.mkdirSync(textDir, { recursive: true });
    const srcPath = path.join(textDir, `${name}.script.txt`);
    fs.writeFileSync(srcPath, text, "utf8");
    written.source = `文本/${name}.script.txt`;
  }

  let scripts = null;
  try {
    scripts = reconcileProjectScripts(folder);
  } catch (e) {
    console.warn("[project-core] reconcileProjectScripts failed:", e.message);
  }

  let flowJumps = null;
  try {
    flowJumps = syncFlowJumps(folder);
  } catch (e) {
    console.warn("[project-core] syncFlowJumps failed:", e.message);
  }

  const localeSync = syncScriptLocaleOutputs(gameRoot, name, scriptToWrite);

  return {
    ok: true,
    scriptName: name,
    steps: result.steps,
    commands: result.commands,
    outputs: written,
    flowJumps,
    scripts,
    resourceWarnings,
    localeSync,
  };
}

/**
 * 构建剧本编译/校验所需的 meta（compile-core 上下文）。
 * @param {string} folder 项目文件夹名
 * @param {string} scriptName 剧本名（不含 .script.txt）
 */
function buildScriptCompileMeta(folder, scriptName) {
  const name = String(scriptName || "").trim();
  const proj = readProjectJson(folder);
  const extensionManifest = readExtensionManifest(folder);
  return {
    ...metaFromName(name),
    scripts: mergeScriptNames(proj?.scripts || []),
    plays: ExtensionCore.listPlayIds(extensionManifest),
    extensionCommands: ExtensionCore.listExtensionCommandIds(extensionManifest),
    animations: listAnimationEntriesForCompile(folder),
    screenEffects: listScreenEffectEntriesForCompile(folder),
    transitions: listTransitionEntriesForCompile(folder),
    layers: listGameLayersForCompile(folder),
    variables: readProjectVariables(folder),
  };
}

/**
 * 校验剧本文本（编译检查，不写盘）。
 * @param {{ folder: string, scriptName: string, text?: string }} options
 */
function validateScriptOnline({ folder, scriptName, text }) {
  const name = String(scriptName || "").trim();
  if (!name) throw new Error("剧本名称不能为空");

  let sourceText = text;
  if (sourceText == null || sourceText === "") {
    const src = readScriptSource(folder, name);
    if (!src.exists) {
      throw new Error(`缺少源文件 文本/${name}.script.txt`);
    }
    sourceText = src.text;
  }
  if (typeof sourceText !== "string") throw new Error("缺少剧本文本");

  const meta = buildScriptCompileMeta(folder, name);
  const result = compileSafe(sourceText, meta);
  if (!result.ok) {
    return {
      ok: false,
      scriptName: name,
      error: result.error,
      line: result.line ?? null,
    };
  }

  let resourceWarnings = [];
  try {
    const resources = readResources(folder);
    const resolved = ResourceCore.resolveAssetsInScript(result.script, resources, {
      skeletalBackend: readSkeletalBackend(folder),
    });
    resourceWarnings = resolved.warnings || [];
  } catch (e) {
    console.warn("[project-core] validate resolveAssets failed:", e.message);
  }

  const jumpTargets = collectJumpTargets(result.script.steps);

  return {
    ok: true,
    scriptName: name,
    steps: result.steps,
    commands: result.commands,
    resourceWarnings,
    jumpTargets,
    dryRun: true,
  };
}

/**
 * 剧本导图摘要：章节列表与跳转关系（供 AI 理解分支结构）。
 */
function buildFlowSummary(folder) {
  const gameRoot = resolveProjectDir(folder);
  const { graph, exists } = readFlowGraph(folder);
  const scripts = FlowGraphCore.listScriptBindings(graph);
  const jumpMap = buildJumpMapFromDisk(gameRoot, scripts);

  const scriptNodes = graph.nodes
    .filter((n) => FlowGraphCore.isScriptNode(n))
    .map((n) => ({
      id: n.id,
      script: String(n.config?.script || "").trim(),
      label: n.label || n.config?.script || "",
    }))
    .filter((n) => n.script);

  return {
    exists,
    scripts,
    scriptNodes,
    jumpMap,
    nodeCount: graph.nodes.length,
    edgeCount: (graph.edges || []).length,
  };
}

function writeProjectJson(folder, proj) {
  fs.writeFileSync(
    path.join(GAMEPROJECT, folder, "project.json"),
    JSON.stringify(proj, null, 2) + "\n",
    "utf8"
  );
}

function addCharacter(folder, name) {
  const trimmed = String(name || "").trim();
  if (!trimmed) throw new Error("角色名不能为空");

  const proj = readProjectJson(folder);
  if (!proj) throw new Error(`项目不存在: ${folder}`);

  if (!Array.isArray(proj.characters)) proj.characters = [];
  if (proj.characters.includes(trimmed)) throw new Error("该角色已存在");

  proj.characters.push(trimmed);
  proj.lastEdited = new Date().toLocaleDateString("zh-CN");
  writeProjectJson(folder, proj);

  return { characters: proj.characters };
}

function addExpression(folder, name) {
  const trimmed = String(name || "").trim();
  if (!trimmed) throw new Error("表情名不能为空");

  const proj = readProjectJson(folder);
  if (!proj) throw new Error(`项目不存在: ${folder}`);

  if (!Array.isArray(proj.expressions)) proj.expressions = [];
  if (proj.expressions.includes(trimmed)) throw new Error("该表情已存在");

  proj.expressions.push(trimmed);
  proj.lastEdited = new Date().toLocaleDateString("zh-CN");
  writeProjectJson(folder, proj);

  return { expressions: proj.expressions };
}

function removeCharacter(folder, name) {
  const trimmed = String(name || "").trim();
  if (!trimmed) throw new Error("角色名不能为空");

  const proj = readProjectJson(folder);
  if (!proj) throw new Error(`项目不存在: ${folder}`);

  if (!Array.isArray(proj.characters)) proj.characters = [];
  const idx = proj.characters.indexOf(trimmed);
  if (idx === -1) throw new Error("该角色不存在");

  proj.characters.splice(idx, 1);
  proj.lastEdited = new Date().toLocaleDateString("zh-CN");
  writeProjectJson(folder, proj);

  return { characters: proj.characters };
}

function removeExpression(folder, name) {
  const trimmed = String(name || "").trim();
  if (!trimmed) throw new Error("表情名不能为空");

  const proj = readProjectJson(folder);
  if (!proj) throw new Error(`项目不存在: ${folder}`);

  if (!Array.isArray(proj.expressions)) proj.expressions = [];
  const idx = proj.expressions.indexOf(trimmed);
  if (idx === -1) throw new Error("该表情不存在");

  proj.expressions.splice(idx, 1);
  proj.lastEdited = new Date().toLocaleDateString("zh-CN");
  writeProjectJson(folder, proj);

  return { expressions: proj.expressions };
}

function readFlowGraph(folder) {
  resolveProjectDir(folder);
  const file = path.join(GAMEPROJECT, folder, "flow.json");
  if (!fs.existsSync(file)) {
    return { graph: FlowGraphCore.defaultGraph(), exists: false };
  }
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return {
      graph: FlowGraphCore.normalizeGraphPayload(data),
      exists: true,
    };
  } catch (e) {
    throw new Error(`flow.json 解析失败: ${e.message}`);
  }
}

function writeFlowGraph(folder, graph) {
  const gameRoot = resolveProjectDir(folder);
  const normalized = FlowGraphCore.normalizeGraphPayload(graph);
  const file = path.join(gameRoot, "flow.json");
  fs.writeFileSync(file, JSON.stringify(normalized, null, 2) + "\n", "utf8");
  return { ok: true, path: "flow.json", graph: normalized };
}

function compileAllScripts(folder, options = {}) {
  const proj = readProjectJson(folder);
  if (!proj) throw new Error(`项目不存在: ${folder}`);

  let scripts;
  if (Array.isArray(options.scripts) && options.scripts.length) {
    scripts = mergeScriptNames(options.scripts);
    updateProjectScripts(folder, scripts);
  } else {
    scripts = mergeScriptNames(proj.scripts);
  }

  if (!scripts.length) throw new Error("剧本列表为空");

  const results = [];
  const failures = [];

  for (const name of scripts) {
    const src = readScriptSource(folder, name);
    if (!src.exists) {
      failures.push({
        scriptName: name,
        error: `缺少源文件 文本/${name}.script.txt`,
      });
      continue;
    }
    try {
      results.push(
        compileScriptOnline({
          folder,
          scriptName: name,
          text: src.text,
          saveSource: false,
        }),
      );
    } catch (e) {
      failures.push({ scriptName: name, error: e.message });
    }
  }

  if (failures.length) {
    const detail = failures
      .map((f) => `「${f.scriptName}」: ${f.error}`)
      .join("\n");
    throw new Error(
      `编译失败 ${failures.length}/${scripts.length} 个剧本：\n${detail}`,
    );
  }

  let flowJumps = null;
  let syncedScripts = scripts;
  try {
    flowJumps = syncFlowJumps(folder);
    syncedScripts = reconcileProjectScripts(folder);
  } catch (e) {
    console.warn("[project-core] post-compile sync failed:", e.message);
  }

  return { results, scripts: syncedScripts, flowJumps };
}

function readProjectVariables(folder) {
  const proj = readProjectJson(folder);
  if (!proj) throw new Error(`项目不存在: ${folder}`);
  return VariableCore.normalizeVariableList(proj.variables);
}

function writeProjectVariables(folder, variables) {
  const proj = readProjectJson(folder);
  if (!proj) throw new Error(`项目不存在: ${folder}`);
  const normalized = VariableCore.normalizeVariableList(variables);
  for (const v of normalized) {
    const err = VariableCore.variableNameError(v, normalized);
    if (err) throw new Error(err);
  }
  proj.variables = normalized;
  proj.lastEdited = new Date().toLocaleDateString("zh-CN");
  writeProjectJson(folder, proj);
  return { variables: normalized };
}

function addProjectVariable(folder, payload) {
  const name = VariableCore.readVariableName(payload);
  if (!name) throw new Error("变量名不能为空");
  const type = String(payload?.type || "key").trim();
  const variables = readProjectVariables(folder);
  if (variables.some((v) => v.name === name)) throw new Error(`变量「${name}」已存在`);
  const entry = VariableCore.normalizeVariable({
    id: VariableCore.newVariableId(),
    name,
    type,
    note: payload?.note || "",
    default: payload?.default,
  });
  if (!entry) throw new Error("无效的变量类型");
  const err = VariableCore.variableNameError(entry, variables);
  if (err) throw new Error(err);
  variables.push(entry);
  return writeProjectVariables(folder, variables);
}

function removeProjectVariable(folder, id) {
  const vid = String(id ?? "").trim();
  if (!vid) throw new Error("缺少变量 id");
  const variables = readProjectVariables(folder).filter((v) => v.id !== vid);
  return writeProjectVariables(folder, variables);
}

function updateProjectVariable(folder, id, patch) {
  const vid = String(id ?? "").trim();
  if (!vid) throw new Error("缺少变量 id");
  const variables = readProjectVariables(folder);
  const idx = variables.findIndex((v) => v.id === vid);
  if (idx === -1) throw new Error("变量不存在");
  const next = {
    ...variables[idx],
    ...patch,
    id: variables[idx].id,
    type: variables[idx].type,
  };
  if (patch.name !== undefined || patch.key !== undefined) {
    next.name = VariableCore.readVariableName(patch);
  }
  if (patch.note !== undefined) next.note = String(patch.note ?? "");
  if (patch.default !== undefined) next.default = patch.default;
  const normalized = VariableCore.normalizeVariable(next);
  if (!normalized) throw new Error("无效的变量数据");
  const err = VariableCore.variableNameError(
    normalized,
    variables.map((v, i) => (i === idx ? normalized : v)),
  );
  if (err) throw new Error(err);
  variables[idx] = normalized;
  return writeProjectVariables(folder, variables);
}

function writingRoot(folder) {
  const gameRoot = resolveProjectDir(folder);
  return path.join(gameRoot, WritingCore.WRITING_DIR);
}

function writingIndexPath(folder) {
  return path.join(writingRoot(folder), WritingCore.INDEX_FILE);
}

function bookRoot(folder, bookId) {
  const id = String(bookId || "").trim();
  if (!id) throw new Error("缺少 bookId");
  return path.join(writingRoot(folder), id);
}

function ensureBookDirs(folder, bookId) {
  const root = bookRoot(folder, bookId);
  fs.mkdirSync(path.join(root, WritingCore.CHAPTERS_DIR), { recursive: true });
  fs.mkdirSync(path.join(root, WritingCore.ASSETS_IMG_DIR), { recursive: true });
  fs.mkdirSync(path.join(root, WritingCore.ASSETS_AUDIO_DIR), { recursive: true });
  return root;
}


function readSkeletalBackend(folder) {
  const SkeletalBackend = require("../js/skeletal-backend.js");
  const proj = readProjectJson(folder) || {};
  let resources = null;
  try {
    resources = readResources(folder);
  } catch {
    resources = null;
  }
  return SkeletalBackend.inferSkeletalBackend(proj, resources);
}

function setSkeletalBackend(folder, backend) {
  const SkeletalBackend = require("../js/skeletal-backend.js");
  const next = SkeletalBackend.normalizeSkeletalBackend(backend);
  const proj = readProjectJson(folder);
  if (!proj) throw new Error("项目不存在");
  proj.skeletalBackend = next;
  proj.lastEdited = new Date().toLocaleDateString("zh-CN");
  writeProjectJson(folder, proj);
  return { ok: true, skeletalBackend: next, project: proj };
}

function touchProjectLastEdited(folder) {
  const proj = readProjectJson(folder);
  if (!proj) return;
  proj.lastEdited = new Date().toLocaleDateString("zh-CN");
  fs.writeFileSync(
    path.join(GAMEPROJECT, folder, "project.json"),
    JSON.stringify(proj, null, 2) + "\n",
    "utf8",
  );
}

function readWritingIndex(folder) {
  resolveProjectDir(folder);
  const file = writingIndexPath(folder);
  if (!fs.existsSync(file)) {
    return { index: WritingCore.defaultIndex(), exists: false };
  }
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return { index: WritingCore.normalizeIndex(data), exists: true };
  } catch (e) {
    throw new Error(`写作/index.json 解析失败: ${e.message}`);
  }
}

function writeWritingIndex(folder, index) {
  const gameRoot = resolveProjectDir(folder);
  const dir = path.join(gameRoot, WritingCore.WRITING_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const normalized = WritingCore.normalizeIndex(index);
  fs.writeFileSync(
    writingIndexPath(folder),
    JSON.stringify(normalized, null, 2) + "\n",
    "utf8",
  );
  touchProjectLastEdited(folder);
  return { ok: true, index: normalized };
}

function readBook(folder, bookId) {
  const id = String(bookId || "").trim();
  if (!id) throw new Error("缺少 bookId");
  resolveProjectDir(folder);
  const file = path.join(bookRoot(folder, id), WritingCore.BOOK_FILE);
  if (!fs.existsSync(file)) return { book: null, exists: false };
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return { book: WritingCore.normalizeBook(data), exists: true };
  } catch (e) {
    throw new Error(`book.json 解析失败: ${e.message}`);
  }
}

function writeBook(folder, book) {
  const normalized = WritingCore.normalizeBook(book);
  ensureBookDirs(folder, normalized.id);
  const file = path.join(bookRoot(folder, normalized.id), WritingCore.BOOK_FILE);
  normalized.lastEdited = WritingCore.todayStr();
  fs.writeFileSync(file, JSON.stringify(normalized, null, 2) + "\n", "utf8");

  const { index } = readWritingIndex(folder);
  const entry = {
    id: normalized.id,
    title: normalized.title,
    description: normalized.description,
    createdAt: normalized.createdAt,
    lastEdited: normalized.lastEdited,
  };
  const idx = index.books.findIndex((b) => b.id === normalized.id);
  if (idx === -1) index.books.push(entry);
  else index.books[idx] = { ...index.books[idx], ...entry };
  writeWritingIndex(folder, index);
  touchProjectLastEdited(folder);
  return { ok: true, book: normalized };
}

function createWritingBook(folder, title) {
  const book = WritingCore.defaultBook(title);
  ensureBookDirs(folder, book.id);
  const ch = book.chapters[0];
  const chFile = path.join(
    bookRoot(folder, book.id),
    WritingCore.CHAPTERS_DIR,
    WritingCore.chapterFileName(ch.id),
  );
  fs.writeFileSync(chFile, WritingCore.defaultChapterMarkdown(ch.title), "utf8");
  fs.writeFileSync(
    path.join(bookRoot(folder, book.id), WritingCore.TASKS_FILE),
    JSON.stringify(WritingCore.defaultTasks(), null, 2) + "\n",
    "utf8",
  );
  writeBook(folder, book);
  const { index } = readWritingIndex(folder);
  index.activeBookId = book.id;
  writeWritingIndex(folder, index);
  return { ok: true, book };
}

function renameWritingBook(folder, bookId, newTitle) {
  const id = String(bookId || "").trim();
  const title = String(newTitle || "").trim();
  if (!id || !title) throw new Error("缺少 bookId 或标题");
  const { book, exists } = readBook(folder, id);
  if (!exists || !book) throw new Error("分区不存在");
  book.title = title;
  return writeBook(folder, book);
}

function deleteWritingBook(folder, bookId) {
  const id = String(bookId || "").trim();
  if (!id) throw new Error("缺少 bookId");
  const { index } = readWritingIndex(folder);
  if (index.books.length <= 1) throw new Error("至少保留一个分区");
  if (!index.books.some((b) => b.id === id)) throw new Error("分区不存在");

  const root = bookRoot(folder, id);
  if (fs.existsSync(root)) fs.rmSync(root, { recursive: true, force: true });

  index.books = index.books.filter((b) => b.id !== id);
  if (index.activeBookId === id) {
    index.activeBookId = index.books[0]?.id ?? null;
  }
  writeWritingIndex(folder, index);
  return { ok: true, index };
}

function readChapterSource(folder, bookId, chapterId) {
  const bid = String(bookId || "").trim();
  const cid = String(chapterId || "").trim();
  if (!bid || !cid) throw new Error("缺少 bookId 或 chapterId");
  const file = path.join(
    bookRoot(folder, bid),
    WritingCore.CHAPTERS_DIR,
    WritingCore.chapterFileName(cid),
  );
  if (!fs.existsSync(file)) return { exists: false, text: null };
  const stat = fs.statSync(file);
  return {
    exists: true,
    text: fs.readFileSync(file, "utf8"),
    mtimeMs: stat.mtimeMs,
  };
}

function writeChapterSource(folder, bookId, chapterId, text) {
  const bid = String(bookId || "").trim();
  const cid = String(chapterId || "").trim();
  if (!bid || !cid) throw new Error("缺少 bookId 或 chapterId");
  if (typeof text !== "string") throw new Error("缺少页面文本");

  const { book, exists } = readBook(folder, bid);
  if (!exists || !book) throw new Error("分区不存在");
  const chIdx = book.chapters.findIndex((c) => c.id === cid);
  if (chIdx === -1) throw new Error("页面不存在");

  ensureBookDirs(folder, bid);
  const file = path.join(
    bookRoot(folder, bid),
    WritingCore.CHAPTERS_DIR,
    WritingCore.chapterFileName(cid),
  );
  fs.writeFileSync(file, text, "utf8");

  const { frontmatter } = WritingCore.parseFrontmatter(text);
  if (frontmatter.title) book.chapters[chIdx].title = frontmatter.title;
  if (frontmatter.status && WritingCore.CHAPTER_STATUSES.includes(frontmatter.status)) {
    book.chapters[chIdx].status = frontmatter.status;
  }
  book.chapters[chIdx].wordCount = WritingCore.countWords(text);
  writeBook(folder, book);
  touchProjectLastEdited(folder);
  return { ok: true, path: `${WritingCore.WRITING_DIR}/${bid}/${WritingCore.CHAPTERS_DIR}/${cid}.md` };
}

function createWritingChapter(folder, bookId, title) {
  const bid = String(bookId || "").trim();
  if (!bid) throw new Error("缺少 bookId");
  const { book, exists } = readBook(folder, bid);
  if (!exists || !book) throw new Error("分区不存在");

  const ch = WritingCore.defaultChapter(title, book.chapters.length);
  book.chapters.push(ch);
  ensureBookDirs(folder, bid);
  const file = path.join(
    bookRoot(folder, bid),
    WritingCore.CHAPTERS_DIR,
    WritingCore.chapterFileName(ch.id),
  );
  fs.writeFileSync(file, WritingCore.defaultChapterMarkdown(ch.title), "utf8");
  writeBook(folder, book);
  return { ok: true, chapter: ch, book };
}

function renameWritingChapter(folder, bookId, chapterId, newTitle) {
  const bid = String(bookId || "").trim();
  const cid = String(chapterId || "").trim();
  const title = String(newTitle || "").trim();
  if (!bid || !cid || !title) throw new Error("缺少参数");
  const { book, exists } = readBook(folder, bid);
  if (!exists || !book) throw new Error("分区不存在");
  const chIdx = book.chapters.findIndex((c) => c.id === cid);
  if (chIdx === -1) throw new Error("页面不存在");

  const { text, exists: chExists } = readChapterSource(folder, bid, cid);
  if (!chExists) throw new Error("页面文件不存在");
  const { frontmatter, body } = WritingCore.parseFrontmatter(text);
  frontmatter.title = title;
  writeChapterSource(folder, bid, cid, WritingCore.buildChapterFile(frontmatter, body));
  book.chapters[chIdx].title = title;
  writeBook(folder, book);
  return { ok: true, chapterId: cid, title };
}

function deleteWritingChapter(folder, bookId, chapterId) {
  const bid = String(bookId || "").trim();
  const cid = String(chapterId || "").trim();
  if (!bid || !cid) throw new Error("缺少参数");
  const { book, exists } = readBook(folder, bid);
  if (!exists || !book) throw new Error("分区不存在");
  if (book.chapters.length <= 1) throw new Error("至少保留一个页面");
  const chIdx = book.chapters.findIndex((c) => c.id === cid);
  if (chIdx === -1) throw new Error("页面不存在");

  const file = path.join(
    bookRoot(folder, bid),
    WritingCore.CHAPTERS_DIR,
    WritingCore.chapterFileName(cid),
  );
  if (fs.existsSync(file)) fs.unlinkSync(file);
  book.chapters.splice(chIdx, 1);
  book.chapters = book.chapters.map((c, i) => ({ ...c, order: i }));
  writeBook(folder, book);
  return { ok: true, book };
}

function reorderWritingChapters(folder, bookId, chapterIds) {
  const bid = String(bookId || "").trim();
  if (!bid) throw new Error("缺少 bookId");
  if (!Array.isArray(chapterIds) || chapterIds.length === 0) {
    throw new Error("缺少 chapterIds");
  }
  const { book, exists } = readBook(folder, bid);
  if (!exists || !book) throw new Error("分区不存在");
  const byId = new Map(book.chapters.map((c) => [c.id, c]));
  const next = [];
  for (const id of chapterIds) {
    const ch = byId.get(String(id).trim());
    if (ch) next.push(ch);
  }
  for (const ch of book.chapters) {
    if (!next.some((n) => n.id === ch.id)) next.push(ch);
  }
  book.chapters = next.map((c, i) => ({ ...c, order: i }));
  writeBook(folder, book);
  return { ok: true, book };
}

function uploadWritingAsset(payload) {
  const folder = String(payload?.folder || "").trim();
  const bookId = String(payload?.bookId || "").trim();
  const kind = String(payload?.kind || "").trim();
  const fileName = sanitizeUploadFileName(payload?.fileName);
  const base64 = String(payload?.base64 || "").trim();
  const assetId = String(payload?.assetId || WritingCore.newId(kind === "audio" ? "audio" : "img")).trim();

  if (!folder || !bookId) throw new Error("缺少 folder 或 bookId");
  if (!base64) throw new Error("缺少文件数据");
  if (kind !== "image" && kind !== "audio") throw new Error("kind 须为 image 或 audio");

  const buf = Buffer.from(base64, "base64");
  if (!buf.length) throw new Error("文件为空");
  if (buf.length > MAX_UPLOAD_BYTES) throw new Error("文件超过 15MB 上限");

  ensureBookDirs(folder, bookId);
  const sub = kind === "audio" ? WritingCore.ASSETS_AUDIO_DIR : WritingCore.ASSETS_IMG_DIR;
  const relPath = `${WritingCore.WRITING_DIR}/${bookId}/${sub}/${assetId}_${fileName}`.replace(/\\/g, "/");
  const absPath = path.join(resolveProjectDir(folder), relPath);
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  fs.writeFileSync(absPath, buf);
  return { ok: true, id: assetId, path: relPath, kind };
}

function readWritingTasks(folder, bookId) {
  const bid = String(bookId || "").trim();
  if (!bid) throw new Error("缺少 bookId");
  const file = path.join(bookRoot(folder, bid), WritingCore.TASKS_FILE);
  if (!fs.existsSync(file)) return { tasks: WritingCore.defaultTasks(), exists: false };
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return { tasks: WritingCore.normalizeTasks(data), exists: true };
  } catch (e) {
    throw new Error(`待办.json 解析失败: ${e.message}`);
  }
}

function writeWritingTasks(folder, bookId, tasks) {
  const bid = String(bookId || "").trim();
  if (!bid) throw new Error("缺少 bookId");
  ensureBookDirs(folder, bid);
  const normalized = WritingCore.normalizeTasks(tasks);
  const file = path.join(bookRoot(folder, bid), WritingCore.TASKS_FILE);
  fs.writeFileSync(file, JSON.stringify(normalized, null, 2) + "\n", "utf8");
  touchProjectLastEdited(folder);
  return { ok: true, tasks: normalized };
}

function getWritingOverview(folder) {
  let { index, exists } = readWritingIndex(folder);
  if (!exists || index.books.length === 0) {
    const created = createWritingBook(folder, "默认分区");
    index = created.book
      ? readWritingIndex(folder).index
      : WritingCore.defaultIndex();
  }
  const activeId = index.activeBookId || index.books[0]?.id;
  let book = null;
  if (activeId) {
    const result = readBook(folder, activeId);
    book = result.book;
  }
  return { index, book, activeBookId: activeId };
}

module.exports = {
  STUDIO_ROOT,
  GAMEPROJECT,
  scanProjects,
  createProject,
  readSkeletalBackend,
  setSkeletalBackend,
  toGameEntry,
  resolveProjectDir,
  compileScriptOnline,
  validateScriptOnline,
  buildScriptCompileMeta,
  buildFlowSummary,
  compileAllScripts,
  addCharacter,
  addExpression,
  removeCharacter,
  removeExpression,
  readFlowGraph,
  writeFlowGraph,
  syncFlowJumps,
  listScriptSourceNames,
  reconcileProjectScripts,
  updateProjectScripts,
  readScriptSource,
  writeScriptSource,
  readScriptLan,
  writeScriptLan,
  buildScriptLanSkeletonForProject,
  listScriptLanSitesForProject,
  applyScriptLanEntriesForProject,
  syncScriptLocaleOutputs,
  createScriptEntry,
  renameScriptEntry,
  deleteScriptEntry,
  putScriptList,
  readProjectVariables,
  writeProjectVariables,
  addProjectVariable,
  removeProjectVariable,
  updateProjectVariable,
  readResources,
  writeResources,
  ensureAssetDirs,
  uploadResource,
  deleteResource,
  readUi,
  writeUi,
  readExtensionManifest,
  readAnimationIndex,
  writeAnimationIndex,
  readAnimationFile,
  writeAnimationFile,
  createAnimation,
  renameAnimation,
  deleteAnimation,
  getAnimationOverview,
  readScreenEffectIndex,
  writeScreenEffectIndex,
  readScreenEffectFile,
  writeScreenEffectFile,
  createScreenEffect,
  renameScreenEffect,
  deleteScreenEffect,
  getScreenEffectOverview,
  listScreenEffectEntriesForCompile,
  readTransitionIndex,
  writeTransitionIndex,
  readTransitionFile,
  writeTransitionFile,
  createTransition,
  renameTransition,
  deleteTransition,
  getTransitionOverview,
  listTransitionEntriesForCompile,
  readWritingIndex,
  writeWritingIndex,
  readBook,
  writeBook,
  createWritingBook,
  renameWritingBook,
  deleteWritingBook,
  readChapterSource,
  writeChapterSource,
  createWritingChapter,
  renameWritingChapter,
  deleteWritingChapter,
  reorderWritingChapters,
  uploadWritingAsset,
  readWritingTasks,
  writeWritingTasks,
  getWritingOverview,
};
