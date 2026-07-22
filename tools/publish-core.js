/**
 * 发行元数据 publish.json — 独立于 project.json
 *
 * 存图标、游戏名、版本号、职员信息，以及标题页启动 LOGO（splash）。
 * 导出时用于标题替换与启动项命名；splash 会在玩家打开 index.html 时展示。
 */
const fs = require("fs");
const path = require("path");
const { resolveProjectDir } = require("./project-core.js");

const PUBLISH_FILE = "publish.json";
const PUBLISH_ICON_DIR = "assets/publish";
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
/** 启动视频允许更大（与资源库视频上限一致量级） */
const MAX_SPLASH_VIDEO_BYTES = 80 * 1024 * 1024;

/** 职员字段固定键，与导出 UI 一一对应 */
const STAFF_KEYS = ["planning", "art", "music", "script", "programming"];

/** 启动 LOGO 模式：none 关闭 / web 网页动画 / video 全屏视频 */
const SPLASH_MODES = ["none", "web", "video"];

function sanitizeUploadFileName(fileName) {
  const base = path.basename(String(fileName || "").trim());
  if (!base || base === "." || base === "..") throw new Error("无效文件名");
  const cleaned = base.replace(/[^\w.\-\u4e00-\u9fff]/g, "_");
  if (!cleaned) throw new Error("无效文件名");
  return cleaned;
}

/** 启动项文件名片段：去掉 Windows 非法字符 */
function sanitizeLaunchSegment(value) {
  const cleaned = String(value || "")
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .replace(/\s+/g, "_");
  return cleaned;
}

/** 启动项基础名：游戏名_版本号（用于 .bat / .exe） */
function buildLaunchBaseName(gameName, gameVersion) {
  const name = sanitizeLaunchSegment(gameName);
  const ver = sanitizeLaunchSegment(gameVersion);
  if (!name && !ver) return "start-game";
  if (!name) return ver;
  if (!ver) return name;
  return `${name}_${ver}`;
}

function readProjectJsonLocal(folder) {
  const file = path.join(resolveProjectDir(folder), "project.json");
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

/** 游戏名/版本号为空时，用 project.json 作为导出页默认值 */
function seedPublishFromProject(folder, publish) {
  const proj = readProjectJsonLocal(folder);
  const out = { ...publish };
  if (!out.gameName && proj?.name) out.gameName = String(proj.name).trim();
  if (!out.gameVersion && proj?.version) out.gameVersion = String(proj.version).trim();
  return out;
}

function defaultSplash() {
  return {
    mode: "none",
    videoFile: "",
    skippable: true,
  };
}

function defaultPublish() {
  return {
    version: 1,
    gameName: "",
    gameVersion: "",
    icon: "",
    staff: {
      planning: "",
      art: "",
      music: "",
      script: "",
      programming: "",
    },
    splash: defaultSplash(),
  };
}

function normalizeStaff(staff) {
  const out = { ...defaultPublish().staff };
  if (!staff || typeof staff !== "object") return out;
  for (const key of STAFF_KEYS) {
    if (typeof staff[key] === "string") out[key] = staff[key];
  }
  return out;
}

/** 规范化 assets/ 下相对路径；非法则清空 */
function normalizeAssetRelPath(value) {
  let p = typeof value === "string" ? value.trim().replace(/\\/g, "/") : "";
  if (p && (p.includes("..") || !p.startsWith("assets/"))) p = "";
  return p;
}

/** 规范化启动 LOGO；非法 mode 回落到 none */
function normalizeSplash(splash) {
  const base = defaultSplash();
  if (!splash || typeof splash !== "object") return base;

  const mode = String(splash.mode || "none").trim();
  base.mode = SPLASH_MODES.includes(mode) ? mode : "none";
  base.videoFile = normalizeAssetRelPath(splash.videoFile);
  // 默认允许跳过；仅显式 false 时禁止
  base.skippable = splash.skippable !== false;
  return base;
}

/** 规范化 publish.json 结构；非法 icon 路径清空 */
function normalizePublish(data) {
  const base = defaultPublish();
  if (!data || typeof data !== "object") return base;

  return {
    version: 1,
    gameName: typeof data.gameName === "string" ? data.gameName.trim() : "",
    gameVersion: typeof data.gameVersion === "string" ? data.gameVersion.trim() : "",
    icon: normalizeAssetRelPath(data.icon),
    staff: normalizeStaff(data.staff),
    splash: normalizeSplash(data.splash),
  };
}

/** 仅读取 publish.icon 路径，不创建或写入 publish.json */
function readPublishIconPath(folder) {
  const file = path.join(resolveProjectDir(folder), PUBLISH_FILE);
  if (!fs.existsSync(file)) return "";
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return normalizePublish(data).icon || "";
  } catch {
    return "";
  }
}

function ensurePublishIconDir(gameRoot) {
  const dir = path.join(gameRoot, PUBLISH_ICON_DIR);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function readPublish(folder) {
  const file = path.join(resolveProjectDir(folder), PUBLISH_FILE);
  if (!fs.existsSync(file)) {
    const empty = seedPublishFromProject(folder, defaultPublish());
    writePublish(folder, empty);
    return empty;
  }
  try {
    const data = normalizePublish(JSON.parse(fs.readFileSync(file, "utf8")));
    return seedPublishFromProject(folder, data);
  } catch (e) {
    throw new Error(`publish.json 解析失败: ${e.message}`);
  }
}

function writePublish(folder, publish) {
  const gameRoot = resolveProjectDir(folder);
  const normalized = normalizePublish(publish);
  const file = path.join(gameRoot, PUBLISH_FILE);
  fs.writeFileSync(file, `${JSON.stringify(normalized, null, 2)}\n`, "utf8");
  return { ok: true, path: PUBLISH_FILE, publish: normalized };
}

/** 上传发行图标到 assets/publish/ 并写回 publish.json.icon */
function uploadPublishIcon(folder, payload) {
  const fileName = sanitizeUploadFileName(payload?.fileName);
  const base64 = String(payload?.base64 || "").trim();
  if (!folder) throw new Error("缺少 folder");
  if (!base64) throw new Error("缺少文件数据");

  const buf = Buffer.from(base64, "base64");
  if (!buf.length) throw new Error("文件为空");
  if (buf.length > MAX_UPLOAD_BYTES) throw new Error("文件超过 15MB 上限");

  const gameRoot = resolveProjectDir(folder);
  ensurePublishIconDir(gameRoot);
  const relPath = `${PUBLISH_ICON_DIR}/${fileName}`.replace(/\\/g, "/");
  fs.writeFileSync(path.join(gameRoot, relPath), buf);

  const current = readPublish(folder);
  current.icon = relPath;
  return writePublish(folder, current);
}

/** 上传启动 LOGO 视频到 assets/publish/ 并写回 publish.splash.videoFile */
function uploadPublishSplashVideo(folder, payload) {
  const fileName = sanitizeUploadFileName(payload?.fileName);
  const base64 = String(payload?.base64 || "").trim();
  if (!folder) throw new Error("缺少 folder");
  if (!base64) throw new Error("缺少文件数据");

  const buf = Buffer.from(base64, "base64");
  if (!buf.length) throw new Error("文件为空");
  if (buf.length > MAX_SPLASH_VIDEO_BYTES) throw new Error("视频超过 80MB 上限");

  const lower = fileName.toLowerCase();
  if (!/\.(mp4|webm|mov|m4v)$/.test(lower)) {
    throw new Error("仅支持 mp4 / webm / mov / m4v");
  }

  const gameRoot = resolveProjectDir(folder);
  ensurePublishIconDir(gameRoot);
  const relPath = `${PUBLISH_ICON_DIR}/${fileName}`.replace(/\\/g, "/");
  fs.writeFileSync(path.join(gameRoot, relPath), buf);

  const current = readPublish(folder);
  current.splash = {
    ...normalizeSplash(current.splash),
    mode: "video",
    videoFile: relPath,
  };
  return writePublish(folder, current);
}

module.exports = {
  PUBLISH_FILE,
  STAFF_KEYS,
  SPLASH_MODES,
  defaultPublish,
  defaultSplash,
  normalizePublish,
  normalizeSplash,
  sanitizeLaunchSegment,
  buildLaunchBaseName,
  readPublishIconPath,
  readPublish,
  writePublish,
  uploadPublishIcon,
  uploadPublishSplashVideo,
};
