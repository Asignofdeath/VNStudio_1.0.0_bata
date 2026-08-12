#!/usr/bin/env node
/**
 * VN Studio 本地服务：静态文件 + 项目 API
 * 用法：node tools/studio-server.js
 */

const http = require("http");
const fs = require("fs");
const path = require("path");
const { exec } = require("child_process");
const {
  STUDIO_ROOT,
  scanProjects,
  createProject,
  compileScriptOnline,
  compileAllScripts,
  addCharacter,
  addExpression,
  removeCharacter,
  removeExpression,
  readFlowGraph,
  writeFlowGraph,
  syncFlowJumps,
  reconcileProjectScripts,
  readScriptSource,
  writeScriptSource,
  readScriptLan,
  writeScriptLan,
  buildScriptLanSkeletonForProject,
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
  uploadResource,
  deleteResource,
  readUi,
  writeUi,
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
  readTransitionIndex,
  writeTransitionIndex,
  readTransitionFile,
  writeTransitionFile,
  createTransition,
  renameTransition,
  deleteTransition,
  getTransitionOverview,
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
  readSkeletalBackend,
  setSkeletalBackend,
} = require("./project-core.js");
const {
  readPublish,
  writePublish,
  uploadPublishIcon,
  uploadPublishSplashVideo,
} = require("./publish-core.js");
const projectFiles = require("./project-files.js");
const aiSettings = require("./ai-settings.js");
const { testConnection, listModels } = require("./ai-proxy.js");
const { runChat, runChatStream, sanitizeClientMessages } = require("./ai-chat.js");
const chatHistory = require("./ai-chat-history.js");
const gitProject = require("./git-project.js");

const PORT = Number(process.env.VN_STUDIO_PORT) || 3456;
const HOST = "127.0.0.1";

/** 服务就绪后再打开浏览器，避免 start.bat 抢跑导致连接失败 */
function openStudioInBrowser(url) {
  if (process.env.VN_STUDIO_NO_OPEN === "1") return;
  if (process.platform === "win32") {
    exec(`start "" "${url}"`, { windowsHide: true });
    return;
  }
  if (process.platform === "darwin") {
    exec(`open "${url}"`);
    return;
  }
  exec(`xdg-open "${url}"`);
}

/** FolderBackup 工具路径（按需从 GitHub Release 下载） */
const FOLDER_BACKUP_DIR = path.join(STUDIO_ROOT, "tools", "FolderBackup");
const FOLDER_BACKUP_EXE = path.join(FOLDER_BACKUP_DIR, "FolderBackup.exe");
const FOLDER_BACKUP_DOWNLOAD_URL =
  "https://github.com/Asignofdeath/FolderBackup/releases/download/1.0.0/FolderBackup.exe";

function isFolderBackupInstalled() {
  return fs.existsSync(FOLDER_BACKUP_EXE);
}

/** 从 GitHub Release 下载 FolderBackup.exe（约 100MB+，进度打印到 CMD） */
async function downloadFolderBackup() {
  if (process.platform !== "win32") {
    throw new Error("FolderBackup 仅支持 Windows");
  }
  const { downloadFileWindows } = require("./download-file.js");
  fs.mkdirSync(FOLDER_BACKUP_DIR, { recursive: true });
  const tmp = `${FOLDER_BACKUP_EXE}.download`;
  try {
    await downloadFileWindows(FOLDER_BACKUP_DOWNLOAD_URL, tmp, {
      label: "FolderBackup.exe",
    });
    fs.renameSync(tmp, FOLDER_BACKUP_EXE);
    console.log(`[FolderBackup] Ready: ${FOLDER_BACKUP_EXE}`);
  } catch (e) {
    try {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    } catch {
      /* ignore */
    }
    throw new Error(
      `下载失败：${e.message || e}\n请手动下载：\n${FOLDER_BACKUP_DOWNLOAD_URL}\n保存到：\n${FOLDER_BACKUP_EXE}`,
    );
  }
  if (!isFolderBackupInstalled()) {
    throw new Error(`下载完成但未找到 ${FOLDER_BACKUP_EXE}`);
  }
}

/** 启动文件夹备份工具（仅 Windows；缺失时由前端询问是否下载） */
function launchFolderBackup() {
  if (process.platform !== "win32") {
    throw new Error("FolderBackup 仅支持 Windows");
  }
  if (!isFolderBackupInstalled()) {
    const err = new Error("FolderBackup 未安装");
    err.code = "NEED_DOWNLOAD";
    throw err;
  }
  const cwd = path.dirname(FOLDER_BACKUP_EXE);
  exec(`start "" "${FOLDER_BACKUP_EXE}"`, { windowsHide: true, cwd });
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".bat": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".ico": "image/x-icon",
};

function send(res, status, body, type) {
  const headers = { "Access-Control-Allow-Origin": "*" };
  if (type) headers["Content-Type"] = type;
  if (
    type &&
    (type.includes("javascript") || type.includes("html") || type.includes("css"))
  ) {
    headers["Cache-Control"] = "no-cache, no-store, must-revalidate";
    headers.Pragma = "no-cache";
  }
  res.writeHead(status, headers);
  res.end(body);
}

function sendJson(res, status, obj) {
  send(res, status, JSON.stringify(obj), "application/json; charset=utf-8");
}

/** 开启 SSE 响应 */
function beginSse(res) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-store, must-revalidate",
    Connection: "keep-alive",
    "Access-Control-Allow-Origin": "*",
  });
}

function writeSse(res, event, data) {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });
}

function safePath(urlPath) {
  const decoded = decodeURIComponent(urlPath.split("?")[0]);
  const rel = decoded.replace(/^\/+/, "");
  const abs = path.resolve(STUDIO_ROOT, rel);
  if (!abs.startsWith(STUDIO_ROOT)) return null;
  return abs;
}

function serveStatic(req, res) {
  let urlPath = req.url === "/" ? "/studio.html" : req.url;
  const abs = safePath(urlPath);
  if (!abs) return send(res, 403, "Forbidden");

  let file = abs;
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
    file = path.join(file, "index.html");
  }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    return send(res, 404, "Not Found");
  }

  const ext = path.extname(file).toLowerCase();
  const type = MIME[ext] || "application/octet-stream";
  const headers = { "Access-Control-Allow-Origin": "*" };
  if (type) headers["Content-Type"] = type;
  if (
    type &&
    (type.includes("javascript") || type.includes("html") || type.includes("css"))
  ) {
    headers["Cache-Control"] = "no-cache, no-store, must-revalidate";
    headers.Pragma = "no-cache";
  } else if (ext === ".txt") {
    headers["Cache-Control"] = "no-cache";
    headers["Last-Modified"] = fs.statSync(file).mtime.toUTCString();
  }
  res.writeHead(200, headers);
  res.end(fs.readFileSync(file));
}

async function handleApi(req, res) {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    return res.end();
  }

  if (req.url === "/api/health" && req.method === "GET") {
    return sendJson(res, 200, { ok: true, studio: "Wheel of Fate", studioSubtitle: "VN Studio" });
  }

  if (req.url === "/api/tools/folder-backup/status" && req.method === "GET") {
    return sendJson(res, 200, {
      ok: true,
      installed: isFolderBackupInstalled(),
      downloadUrl: FOLDER_BACKUP_DOWNLOAD_URL,
    });
  }

  if (req.url === "/api/tools/folder-backup/download" && req.method === "POST") {
    try {
      await downloadFolderBackup();
      return sendJson(res, 200, { ok: true, installed: true });
    } catch (e) {
      return sendJson(res, 500, { ok: false, error: e.message || String(e) });
    }
  }

  if (req.url === "/api/tools/folder-backup/launch" && req.method === "POST") {
    try {
      launchFolderBackup();
      return sendJson(res, 200, { ok: true });
    } catch (e) {
      if (e && e.code === "NEED_DOWNLOAD") {
        return sendJson(res, 404, {
          ok: false,
          needDownload: true,
          downloadUrl: FOLDER_BACKUP_DOWNLOAD_URL,
          error: e.message || String(e),
        });
      }
      return sendJson(res, 500, { ok: false, error: e.message || String(e) });
    }
  }

  if (req.url === "/api/projects" && req.method === "GET") {
    return sendJson(res, 200, scanProjects());
  }

  if (req.url === "/api/projects" && req.method === "POST") {
    try {
      const body = await readBody(req);
      const game = createProject({
        name: body.name,
        tagline: body.tagline,
        description: body.description,
      });
      return sendJson(res, 201, game);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (req.url === "/api/compile" && req.method === "POST") {
    try {
      const body = await readBody(req);
      const result = compileScriptOnline({
        folder: body.folder,
        scriptName: body.scriptName,
        text: body.text,
        saveSource: body.saveSource !== false,
      });
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (req.url === "/api/compile-all" && req.method === "POST") {
    try {
      const body = await readBody(req);
      const results = compileAllScripts(body.folder, {
        scripts: body.scripts,
      });
      return sendJson(res, 200, {
        ok: true,
        results: results.results,
        scripts: results.scripts,
        flowJumps: results.flowJumps,
      });
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (req.url === "/api/characters" && req.method === "POST") {
    try {
      const body = await readBody(req);
      const result = addCharacter(body.folder, body.name);
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (req.url === "/api/expressions" && req.method === "POST") {
    try {
      const body = await readBody(req);
      const result = addExpression(body.folder, body.name);
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (req.url === "/api/characters/delete" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.name) {
        return sendJson(res, 400, { error: "缺少 folder 或 name" });
      }
      const result = removeCharacter(body.folder, body.name);
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (req.url === "/api/expressions/delete" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.name) {
        return sendJson(res, 400, { error: "缺少 folder 或 name" });
      }
      const result = removeExpression(body.folder, body.name);
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  const apiUrl = new URL(req.url, `http://${HOST}:${PORT}`);

  
  if (apiUrl.pathname === "/api/project/skeletal-backend" && req.method === "GET") {
    try {
      const folder = apiUrl.searchParams.get("folder");
      if (!folder) return sendJson(res, 400, { ok: false, error: "缺少 folder" });
      const skeletalBackend = readSkeletalBackend(folder);
      return sendJson(res, 200, { ok: true, skeletalBackend });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || String(e) });
    }
  }

  if (apiUrl.pathname === "/api/project/skeletal-backend" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.skeletalBackend) {
        return sendJson(res, 400, { ok: false, error: "缺少 folder 或 skeletalBackend" });
      }
      const data = setSkeletalBackend(body.folder, body.skeletalBackend);
      return sendJson(res, 200, data);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || String(e) });
    }
  }

if (apiUrl.pathname === "/api/git/status" && req.method === "GET") {
    try {
      const folder = apiUrl.searchParams.get("folder");
      if (!folder) return sendJson(res, 400, { ok: false, error: "缺少 folder" });
      const data = await gitProject.getStatus(folder);
      return sendJson(res, 200, data);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || String(e) });
    }
  }

  if (apiUrl.pathname === "/api/git/log" && req.method === "GET") {
    try {
      const folder = apiUrl.searchParams.get("folder");
      const limit = apiUrl.searchParams.get("limit");
      if (!folder) return sendJson(res, 400, { ok: false, error: "缺少 folder" });
      const data = await gitProject.getLog(folder, limit);
      return sendJson(res, 200, data);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || String(e) });
    }
  }

  if (apiUrl.pathname === "/api/git/init" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder) return sendJson(res, 400, { ok: false, error: "缺少 folder" });
      const data = await gitProject.initRepo(body.folder);
      return sendJson(res, 200, data);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || String(e) });
    }
  }

  if (apiUrl.pathname === "/api/git/commit" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder) return sendJson(res, 400, { ok: false, error: "缺少 folder" });
      const data = await gitProject.commitAll(body.folder, body.message);
      return sendJson(res, 200, data);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || String(e) });
    }
  }

  if (apiUrl.pathname === "/api/git/restore-file" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.path) {
        return sendJson(res, 400, { ok: false, error: "缺少 folder 或 path" });
      }
      const data = await gitProject.restoreFile(body.folder, body.path);
      return sendJson(res, 200, data);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || String(e) });
    }
  }

  if (apiUrl.pathname === "/api/git/reset-hard" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder) return sendJson(res, 400, { ok: false, error: "缺少 folder" });
      if (!body.confirm) {
        return sendJson(res, 400, { ok: false, error: "需要 confirm: true" });
      }
      const data = await gitProject.resetHard(body.folder);
      return sendJson(res, 200, data);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || String(e) });
    }
  }

  if (apiUrl.pathname === "/api/git/reset-to" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.commit) {
        return sendJson(res, 400, { ok: false, error: "缺少 folder 或 commit" });
      }
      if (!body.confirm) {
        return sendJson(res, 400, { ok: false, error: "需要 confirm: true" });
      }
      const data = await gitProject.resetToCommit(body.folder, body.commit);
      return sendJson(res, 200, data);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || String(e) });
    }
  }

  if (apiUrl.pathname === "/api/git/diff" && req.method === "GET") {
    try {
      const folder = apiUrl.searchParams.get("folder");
      if (!folder) return sendJson(res, 400, { ok: false, error: "缺少 folder" });
      const data = await gitProject.getDiff(folder, {
        path: apiUrl.searchParams.get("path") || undefined,
        commit: apiUrl.searchParams.get("commit") || undefined,
        maxBytes: apiUrl.searchParams.get("maxBytes") || undefined,
      });
      return sendJson(res, 200, data);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || String(e) });
    }
  }

  if (apiUrl.pathname === "/api/git/snapshot" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder) return sendJson(res, 400, { ok: false, error: "缺少 folder" });
      const data = await gitProject.commitIfDirty(body.folder, body.message);
      return sendJson(res, 200, data);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || String(e) });
    }
  }


  if (apiUrl.pathname === "/api/git/branches" && req.method === "GET") {
    try {
      const folder = apiUrl.searchParams.get("folder");
      if (!folder) return sendJson(res, 400, { ok: false, error: "缺少 folder" });
      const data = await gitProject.listBranches(folder);
      return sendJson(res, 200, data);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || String(e) });
    }
  }

  if (apiUrl.pathname === "/api/git/switch-branch" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.branch) {
        return sendJson(res, 400, { ok: false, error: "缺少 folder 或 branch" });
      }
      const data = await gitProject.switchBranch(body.folder, body.branch);
      return sendJson(res, 200, data);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || String(e) });
    }
  }

  if (apiUrl.pathname === "/api/git/create-branch" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.branch) {
        return sendJson(res, 400, { ok: false, error: "缺少 folder 或 branch" });
      }
      const data = await gitProject.createBranch(body.folder, body.branch, {
        checkout: body.checkout !== false,
      });
      return sendJson(res, 200, data);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || String(e) });
    }
  }

  if (apiUrl.pathname === "/api/git/remotes" && req.method === "GET") {
    try {
      const folder = apiUrl.searchParams.get("folder");
      if (!folder) return sendJson(res, 400, { ok: false, error: "缺少 folder" });
      const data = await gitProject.listRemotes(folder);
      return sendJson(res, 200, data);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || String(e) });
    }
  }

  if (apiUrl.pathname === "/api/git/set-remote" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.url) {
        return sendJson(res, 400, { ok: false, error: "缺少 folder 或 url" });
      }
      const data = await gitProject.setRemote(body.folder, body.remote || "origin", body.url);
      return sendJson(res, 200, data);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || String(e) });
    }
  }

  if (apiUrl.pathname === "/api/git/push" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder) return sendJson(res, 400, { ok: false, error: "缺少 folder" });
      if (!body.confirm) return sendJson(res, 400, { ok: false, error: "需要 confirm: true" });
      const data = await gitProject.pushRemote(body.folder, {
        remote: body.remote,
        branch: body.branch,
        setUpstream: body.setUpstream !== false,
      });
      return sendJson(res, 200, data);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || String(e) });
    }
  }

  if (apiUrl.pathname === "/api/git/pull" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder) return sendJson(res, 400, { ok: false, error: "缺少 folder" });
      if (!body.confirm) return sendJson(res, 400, { ok: false, error: "需要 confirm: true" });
      const data = await gitProject.pullRemote(body.folder, {
        remote: body.remote,
        branch: body.branch,
      });
      return sendJson(res, 200, data);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || String(e) });
    }
  }

  if (apiUrl.pathname === "/api/git/auth-status" && req.method === "GET") {
    try {
      const folder = apiUrl.searchParams.get("folder");
      if (!folder) return sendJson(res, 400, { ok: false, error: "缺少 folder" });
      const data = await gitProject.getRemoteAuthStatus(folder);
      return sendJson(res, 200, data);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || String(e) });
    }
  }

  if (apiUrl.pathname === "/api/git/github-login" && req.method === "POST") {
    try {
      const body = await readBody(req);
      const data = await gitProject.startGithubLogin({ force: !!body.force });
      return sendJson(res, 200, data);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || String(e) });
    }
  }

  if (apiUrl.pathname === "/api/git/open-terminal" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder) return sendJson(res, 400, { ok: false, error: "缺少 folder" });
      const data = gitProject.openTerminal(body.folder);
      return sendJson(res, 200, data);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || String(e) });
    }
  }

  if (apiUrl.pathname === "/api/export/html" && req.method === "POST") {
    try {
      const body = await readBody(req);
      const { startExportJob } = require("./export-progress.js");
      const started = startExportJob({
        folder: body.folder,
        outDir: body.outDir,
        skipCompile: body.skipCompile === true,
        zip: body.zip === true,
        minifyJs: body.minifyJs === true,
        obfuscateJs: body.obfuscateJs === true,
        encryptScripts: body.encryptScripts === true,
        electronWin: body.electronWin === true,
        pruneAssets: body.pruneAssets === true,
      });
      return sendJson(res, 202, started);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname.startsWith("/api/export/jobs/") && req.method === "GET") {
    try {
      const jobId = decodeURIComponent(apiUrl.pathname.slice("/api/export/jobs/".length));
      const { getExportJob } = require("./export-progress.js");
      const job = getExportJob(jobId);
      if (!job) return sendJson(res, 404, { error: "导出任务不存在或已过期" });
      return sendJson(res, 200, job);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/export/electron-status" && req.method === "GET") {
    try {
      const { getElectronRuntimeStatus } = require("./export-electron.js");
      return sendJson(res, 200, getElectronRuntimeStatus());
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/export/electron-download" && req.method === "POST") {
    try {
      const { downloadElectronRuntime } = require("./export-electron.js");
      const result = await downloadElectronRuntime();
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 500, { ok: false, error: e.message || String(e) });
    }
  }

  if (apiUrl.pathname === "/api/flow") {
    if (req.method === "GET") {
      try {
        const folder = apiUrl.searchParams.get("folder");
        if (!folder) return sendJson(res, 400, { error: "缺少 folder 参数" });
        const result = readFlowGraph(folder);
        return sendJson(res, 200, result);
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
    if (req.method === "PUT") {
      try {
        const body = await readBody(req);
        if (!body.folder) return sendJson(res, 400, { error: "缺少 folder" });
        if (!body.graph) return sendJson(res, 400, { error: "缺少 graph" });
        const result = writeFlowGraph(body.folder, body.graph);
        return sendJson(res, 200, result);
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
  }

  if (apiUrl.pathname === "/api/flow/sync-jumps" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder) return sendJson(res, 400, { error: "缺少 folder" });
      const result = syncFlowJumps(body.folder);
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/scripts") {
    if (req.method === "GET") {
      try {
        const folder = apiUrl.searchParams.get("folder");
        if (!folder) return sendJson(res, 400, { error: "缺少 folder 参数" });
        const scripts = reconcileProjectScripts(folder);
        return sendJson(res, 200, { scripts });
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
    if (req.method === "PUT") {
      try {
        const body = await readBody(req);
        if (!body.folder) return sendJson(res, 400, { error: "缺少 folder" });
        if (!Array.isArray(body.scripts)) {
          return sendJson(res, 400, { error: "缺少 scripts 数组" });
        }
        const result = putScriptList(body.folder, body.scripts);
        return sendJson(res, 200, result);
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
  }

  if (apiUrl.pathname === "/api/scripts/source") {
    if (req.method === "GET") {
      try {
        const folder = apiUrl.searchParams.get("folder");
        const name = apiUrl.searchParams.get("name");
        if (!folder || !name) {
          return sendJson(res, 400, { error: "缺少 folder 或 name 参数" });
        }
        const result = readScriptSource(folder, name);
        return sendJson(res, 200, result);
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
    if (req.method === "PUT") {
      try {
        const body = await readBody(req);
        if (!body.folder || !body.name) {
          return sendJson(res, 400, { error: "缺少 folder 或 name" });
        }
        if (typeof body.text !== "string") {
          return sendJson(res, 400, { error: "缺少 text" });
        }
        const result = writeScriptSource(body.folder, body.name, body.text);
        return sendJson(res, 200, result);
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
  }

  if (apiUrl.pathname === "/api/scripts/lan") {
    if (req.method === "GET") {
      try {
        const folder = apiUrl.searchParams.get("folder");
        const name = apiUrl.searchParams.get("name");
        const locale = apiUrl.searchParams.get("locale");
        if (!folder || !name || !locale) {
          return sendJson(res, 400, { error: "缺少 folder、name 或 locale 参数" });
        }
        const result = readScriptLan(folder, name, locale);
        return sendJson(res, 200, result);
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
    if (req.method === "PUT") {
      try {
        const body = await readBody(req);
        if (!body.folder || !body.name || !body.locale) {
          return sendJson(res, 400, { error: "缺少 folder、name 或 locale" });
        }
        if (typeof body.text !== "string") {
          return sendJson(res, 400, { error: "缺少 text" });
        }
        const result = writeScriptLan(body.folder, body.name, body.locale, body.text);
        return sendJson(res, 200, result);
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
  }

  if (apiUrl.pathname === "/api/scripts/lan/skeleton" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.name || !body.locale) {
        return sendJson(res, 400, { error: "缺少 folder、name 或 locale" });
      }
      const result = buildScriptLanSkeletonForProject(body.folder, body.name, body.locale);
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/scripts/create" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.name) {
        return sendJson(res, 400, { error: "缺少 folder 或 name" });
      }
      const result = createScriptEntry(body.folder, body.name, body.text);
      return sendJson(res, 201, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/scripts/rename" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.oldName || !body.newName) {
        return sendJson(res, 400, { error: "缺少 folder、oldName 或 newName" });
      }
      const result = renameScriptEntry(body.folder, body.oldName, body.newName);
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/scripts/delete" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.name) {
        return sendJson(res, 400, { error: "缺少 folder 或 name" });
      }
      const result = deleteScriptEntry(body.folder, body.name);
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/variables") {
    if (req.method === "GET") {
      try {
        const folder = apiUrl.searchParams.get("folder");
        if (!folder) return sendJson(res, 400, { error: "缺少 folder 参数" });
        const variables = readProjectVariables(folder);
        return sendJson(res, 200, { variables });
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
    if (req.method === "PUT") {
      try {
        const body = await readBody(req);
        if (!body.folder) return sendJson(res, 400, { error: "缺少 folder" });
        if (!Array.isArray(body.variables)) {
          return sendJson(res, 400, { error: "缺少 variables 数组" });
        }
        const result = writeProjectVariables(body.folder, body.variables);
        return sendJson(res, 200, result);
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
  }

  if (apiUrl.pathname === "/api/variables/create" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !(body.name || body.key)) {
        return sendJson(res, 400, { error: "缺少 folder 或 name" });
      }
      const result = addProjectVariable(body.folder, body);
      return sendJson(res, 201, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/variables/update" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.id) {
        return sendJson(res, 400, { error: "缺少 folder 或 id" });
      }
      const result = updateProjectVariable(body.folder, body.id, body);
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/variables/delete" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.id) {
        return sendJson(res, 400, { error: "缺少 folder 或 id" });
      }
      const result = removeProjectVariable(body.folder, body.id);
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/resources") {
    if (req.method === "GET") {
      try {
        const folder = apiUrl.searchParams.get("folder");
        if (!folder) return sendJson(res, 400, { error: "缺少 folder 参数" });
        const resources = readResources(folder);
        return sendJson(res, 200, { resources });
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
    if (req.method === "PUT") {
      try {
        const body = await readBody(req);
        if (!body.folder) return sendJson(res, 400, { error: "缺少 folder" });
        if (!body.resources || typeof body.resources !== "object") {
          return sendJson(res, 400, { error: "缺少 resources 对象" });
        }
        const result = writeResources(body.folder, body.resources);
        return sendJson(res, 200, result);
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
  }

  if (apiUrl.pathname === "/api/resources/upload" && req.method === "POST") {
    try {
      const body = await readBody(req);
      const result = uploadResource(body);
      return sendJson(res, 201, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/resources/delete" && req.method === "POST") {
    try {
      const body = await readBody(req);
      const result = deleteResource(body);
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/ui") {
    if (req.method === "GET") {
      try {
        const folder = apiUrl.searchParams.get("folder");
        if (!folder) return sendJson(res, 400, { error: "缺少 folder 参数" });
        const ui = readUi(folder);
        return sendJson(res, 200, { ui });
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
    if (req.method === "PUT") {
      try {
        const body = await readBody(req);
        if (!body.folder) return sendJson(res, 400, { error: "缺少 folder" });
        if (!body.ui || typeof body.ui !== "object") {
          return sendJson(res, 400, { error: "缺少 ui 对象" });
        }
        const result = writeUi(body.folder, body.ui);
        return sendJson(res, 200, result);
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
  }

  if (apiUrl.pathname === "/api/publish") {
    if (req.method === "GET") {
      try {
        const folder = apiUrl.searchParams.get("folder");
        if (!folder) return sendJson(res, 400, { error: "缺少 folder 参数" });
        const publish = readPublish(folder);
        return sendJson(res, 200, { publish });
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
    if (req.method === "PUT") {
      try {
        const body = await readBody(req);
        if (!body.folder) return sendJson(res, 400, { error: "缺少 folder" });
        if (!body.publish || typeof body.publish !== "object") {
          return sendJson(res, 400, { error: "缺少 publish 对象" });
        }
        const result = writePublish(body.folder, body.publish);
        return sendJson(res, 200, result);
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
  }

  if (apiUrl.pathname === "/api/publish/icon" && req.method === "POST") {
    try {
      const body = await readBody(req);
      const result = uploadPublishIcon(body.folder, body);
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/publish/splash-video" && req.method === "POST") {
    try {
      const body = await readBody(req);
      const result = uploadPublishSplashVideo(body.folder, body);
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/animation") {
    if (req.method === "GET") {
      try {
        const folder = apiUrl.searchParams.get("folder");
        const animId = apiUrl.searchParams.get("animId");
        if (!folder) return sendJson(res, 400, { error: "缺少 folder 参数" });
        if (animId) {
          const result = readAnimationFile(folder, animId);
          return sendJson(res, 200, result);
        }
        const result = getAnimationOverview(folder);
        return sendJson(res, 200, result);
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
    if (req.method === "PUT") {
      try {
        const body = await readBody(req);
        if (!body.folder) return sendJson(res, 400, { error: "缺少 folder" });
        if (body.index) {
          const result = writeAnimationIndex(body.folder, body.index);
          return sendJson(res, 200, result);
        }
        if (body.animId && body.animation) {
          const result = writeAnimationFile(body.folder, body.animId, body.animation);
          return sendJson(res, 200, result);
        }
        return sendJson(res, 400, { error: "缺少 index 或 animId+animation" });
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
  }

  if (apiUrl.pathname === "/api/animation/create" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder) return sendJson(res, 400, { error: "缺少 folder" });
      const result = createAnimation(body.folder, {
        name: body.name,
        kind: body.kind,
        targetLayerId: body.targetLayerId,
        targetScreenId: body.targetScreenId,
      });
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/animation/rename" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.animId) {
        return sendJson(res, 400, { error: "缺少 folder 或 animId" });
      }
      const result = renameAnimation(body.folder, body.animId, body.name);
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/animation/delete" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.animId) {
        return sendJson(res, 400, { error: "缺少 folder 或 animId" });
      }
      const result = deleteAnimation(body.folder, body.animId);
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/screen-effect") {
    if (req.method === "GET") {
      try {
        const folder = apiUrl.searchParams.get("folder");
        const effectId = apiUrl.searchParams.get("effectId");
        if (!folder) return sendJson(res, 400, { error: "缺少 folder 参数" });
        if (effectId) {
          const result = readScreenEffectFile(folder, effectId);
          return sendJson(res, 200, result);
        }
        const result = getScreenEffectOverview(folder);
        return sendJson(res, 200, result);
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
    if (req.method === "PUT") {
      try {
        const body = await readBody(req);
        if (!body.folder) return sendJson(res, 400, { error: "缺少 folder" });
        if (body.index) {
          const result = writeScreenEffectIndex(body.folder, body.index);
          return sendJson(res, 200, result);
        }
        if (body.effectId && body.effect) {
          const result = writeScreenEffectFile(body.folder, body.effectId, body.effect);
          return sendJson(res, 200, result);
        }
        return sendJson(res, 400, { error: "缺少 index 或 effectId+effect" });
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
  }

  if (apiUrl.pathname === "/api/screen-effect/create" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder) return sendJson(res, 400, { error: "缺少 folder" });
      const result = createScreenEffect(body.folder, {
        name: body.name,
        presetId: body.presetId,
      });
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/screen-effect/rename" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.effectId) {
        return sendJson(res, 400, { error: "缺少 folder 或 effectId" });
      }
      const result = renameScreenEffect(body.folder, body.effectId, body.name);
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/screen-effect/delete" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.effectId) {
        return sendJson(res, 400, { error: "缺少 folder 或 effectId" });
      }
      const result = deleteScreenEffect(body.folder, body.effectId);
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/transition") {
    if (req.method === "GET") {
      try {
        const folder = apiUrl.searchParams.get("folder");
        const transitionId = apiUrl.searchParams.get("transitionId");
        if (!folder) return sendJson(res, 400, { error: "缺少 folder 参数" });
        if (transitionId) {
          const result = readTransitionFile(folder, transitionId);
          return sendJson(res, 200, result);
        }
        const result = getTransitionOverview(folder);
        return sendJson(res, 200, result);
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
    if (req.method === "PUT") {
      try {
        const body = await readBody(req);
        if (!body.folder) return sendJson(res, 400, { error: "缺少 folder" });
        if (body.index) {
          const result = writeTransitionIndex(body.folder, body.index);
          return sendJson(res, 200, result);
        }
        if (body.transitionId && body.transition) {
          const result = writeTransitionFile(body.folder, body.transitionId, body.transition);
          return sendJson(res, 200, result);
        }
        return sendJson(res, 400, { error: "缺少 index 或 transitionId+transition" });
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
  }

  if (apiUrl.pathname === "/api/transition/create" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder) return sendJson(res, 400, { error: "缺少 folder" });
      const result = createTransition(body.folder, {
        name: body.name,
        presetId: body.presetId,
      });
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/transition/rename" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.transitionId) {
        return sendJson(res, 400, { error: "缺少 folder 或 transitionId" });
      }
      const result = renameTransition(body.folder, body.transitionId, body.name);
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/transition/delete" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.transitionId) {
        return sendJson(res, 400, { error: "缺少 folder 或 transitionId" });
      }
      const result = deleteTransition(body.folder, body.transitionId);
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/writing") {
    if (req.method === "GET") {
      try {
        const folder = apiUrl.searchParams.get("folder");
        const bookId = apiUrl.searchParams.get("bookId");
        if (!folder) return sendJson(res, 400, { error: "缺少 folder 参数" });
        if (bookId) {
          const result = readBook(folder, bookId);
          return sendJson(res, 200, result);
        }
        const result = getWritingOverview(folder);
        return sendJson(res, 200, result);
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
    if (req.method === "PUT") {
      try {
        const body = await readBody(req);
        if (!body.folder) return sendJson(res, 400, { error: "缺少 folder" });
        if (body.index) {
          const result = writeWritingIndex(body.folder, body.index);
          return sendJson(res, 200, result);
        }
        if (body.book) {
          const result = writeBook(body.folder, body.book);
          return sendJson(res, 200, result);
        }
        return sendJson(res, 400, { error: "缺少 index 或 book" });
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
  }

  if (apiUrl.pathname === "/api/writing/books/create" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder) return sendJson(res, 400, { error: "缺少 folder" });
      const result = createWritingBook(body.folder, body.title);
      return sendJson(res, 201, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/writing/books/rename" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.bookId || !body.title) {
        return sendJson(res, 400, { error: "缺少 folder、bookId 或 title" });
      }
      const result = renameWritingBook(body.folder, body.bookId, body.title);
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/writing/books/delete" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.bookId) {
        return sendJson(res, 400, { error: "缺少 folder 或 bookId" });
      }
      const result = deleteWritingBook(body.folder, body.bookId);
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/writing/chapters/source") {
    if (req.method === "GET") {
      try {
        const folder = apiUrl.searchParams.get("folder");
        const bookId = apiUrl.searchParams.get("bookId");
        const chapterId = apiUrl.searchParams.get("chapterId");
        if (!folder || !bookId || !chapterId) {
          return sendJson(res, 400, { error: "缺少 folder、bookId 或 chapterId" });
        }
        const result = readChapterSource(folder, bookId, chapterId);
        return sendJson(res, 200, result);
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
    if (req.method === "PUT") {
      try {
        const body = await readBody(req);
        if (!body.folder || !body.bookId || !body.chapterId) {
          return sendJson(res, 400, { error: "缺少 folder、bookId 或 chapterId" });
        }
        if (typeof body.text !== "string") {
          return sendJson(res, 400, { error: "缺少 text" });
        }
        const result = writeChapterSource(body.folder, body.bookId, body.chapterId, body.text);
        return sendJson(res, 200, result);
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
  }

  if (apiUrl.pathname === "/api/writing/chapters/create" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.bookId) {
        return sendJson(res, 400, { error: "缺少 folder 或 bookId" });
      }
      const result = createWritingChapter(body.folder, body.bookId, body.title);
      return sendJson(res, 201, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/writing/chapters/rename" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.bookId || !body.chapterId || !body.title) {
        return sendJson(res, 400, { error: "缺少参数" });
      }
      const result = renameWritingChapter(
        body.folder,
        body.bookId,
        body.chapterId,
        body.title,
      );
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/writing/chapters/delete" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.bookId || !body.chapterId) {
        return sendJson(res, 400, { error: "缺少参数" });
      }
      const result = deleteWritingChapter(body.folder, body.bookId, body.chapterId);
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/writing/chapters/reorder" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.bookId || !Array.isArray(body.chapterIds)) {
        return sendJson(res, 400, { error: "缺少 folder、bookId 或 chapterIds" });
      }
      const result = reorderWritingChapters(body.folder, body.bookId, body.chapterIds);
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/writing/upload" && req.method === "POST") {
    try {
      const body = await readBody(req);
      const result = uploadWritingAsset(body);
      return sendJson(res, 201, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/writing/tasks") {
    if (req.method === "GET") {
      try {
        const folder = apiUrl.searchParams.get("folder");
        const bookId = apiUrl.searchParams.get("bookId");
        if (!folder || !bookId) {
          return sendJson(res, 400, { error: "缺少 folder 或 bookId" });
        }
        const result = readWritingTasks(folder, bookId);
        return sendJson(res, 200, result);
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
    if (req.method === "PUT") {
      try {
        const body = await readBody(req);
        if (!body.folder || !body.bookId || !body.tasks) {
          return sendJson(res, 400, { error: "缺少 folder、bookId 或 tasks" });
        }
        const result = writeWritingTasks(body.folder, body.bookId, body.tasks);
        return sendJson(res, 200, result);
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
  }

  if (apiUrl.pathname === "/api/ai/settings") {
    if (req.method === "GET") {
      try {
        return sendJson(res, 200, aiSettings.getPublicAiSettings());
      } catch (e) {
        return sendJson(res, 500, { error: e.message });
      }
    }
    if (req.method === "POST") {
      try {
        const body = await readBody(req);
        const result = aiSettings.writeAiSettings({
          baseUrl: body.baseUrl,
          model: body.model,
          apiKey: body.apiKey,
          provider: body.provider,
          maxToolSteps: body.maxToolSteps,
          contextWindow: body.contextWindow,
        });
        return sendJson(res, 200, result);
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
  }

  if (apiUrl.pathname === "/api/ai/test" && req.method === "POST") {
    try {
      const credentials = aiSettings.getAiCredentials();
      const result = await testConnection(credentials);
      if (!result.ok) {
        return sendJson(res, 200, result);
      }
      return sendJson(res, 200, result);
    } catch (e) {
      const status = e.code === "AI_NOT_CONFIGURED" ? 400 : 500;
      return sendJson(res, status, { ok: false, error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/ai/models" && req.method === "POST") {
    try {
      const body = await readBody(req);
      const saved = aiSettings.readAiSettingsRaw();
      const apiKey = String(body.apiKey || "").trim() || saved.apiKey;
      const baseUrl = String(body.baseUrl || "").trim() || saved.baseUrl;

      if (!apiKey) {
        return sendJson(res, 400, { ok: false, error: "请先填写或保存 API Key" });
      }

      const result = await listModels({ baseUrl, apiKey });
      if (result.ok && result.contextWindows) {
        aiSettings.mergeModelContextCache(result.contextWindows);
      }
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 500, { ok: false, error: e.message || String(e) });
    }
  }

  if (apiUrl.pathname === "/api/ai/chat/sessions") {
    if (req.method === "GET") {
      try {
        const folder = apiUrl.searchParams.get("folder");
        if (!folder) return sendJson(res, 400, { error: "缺少 folder" });
        const includeArchived = apiUrl.searchParams.get("includeArchived") === "1";
        const data = chatHistory.listChatSessions(folder, { includeArchived });
        return sendJson(res, 200, data);
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
    if (req.method === "POST") {
      try {
        const body = await readBody(req);
        if (!body.folder) return sendJson(res, 400, { error: "缺少 folder" });
        const empty = chatHistory.findEmptyChatSession(body.folder);
        const session = empty || chatHistory.createChatSession(body.folder, body.title);
        return sendJson(res, 200, {
          id: session.id,
          title: session.title,
          createdAt: session.createdAt,
          updatedAt: session.updatedAt,
          messageCount: 0,
        });
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
    if (req.method === "PATCH") {
      try {
        const body = await readBody(req);
        if (!body.folder) return sendJson(res, 400, { error: "缺少 folder" });
        if (!body.chatId) return sendJson(res, 400, { error: "缺少 chatId" });
        if (body.title == null && body.archived == null) {
          return sendJson(res, 400, { error: "缺少 title 或 archived" });
        }
        const result = chatHistory.updateChatSession(body.folder, body.chatId, {
          title: body.title,
          archived: body.archived,
        });
        return sendJson(res, 200, result);
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
  }

  if (apiUrl.pathname === "/api/ai/chat/context-estimate" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder) return sendJson(res, 400, { error: "缺少 folder" });
      const { estimateChatContext } = require("./ai-chat-context.js");
      const result = estimateChatContext({
        folder: body.folder,
        messages: body.messages,
        context: body.context || {},
        chatId: body.chatId || "",
        draft: body.draft || "",
      });
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/ai/chat/history") {
    if (req.method === "GET") {
      try {
        const folder = apiUrl.searchParams.get("folder");
        const chatId = apiUrl.searchParams.get("chatId");
        if (!folder) return sendJson(res, 400, { error: "缺少 folder" });
        if (!chatId) return sendJson(res, 400, { error: "缺少 chatId" });
        const data = chatHistory.readChatSession(folder, chatId);
        return sendJson(res, 200, {
          id: data.id,
          folder: data.folder,
          title: data.title,
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
          messages: data.messages,
          entries: data.entries,
          plan: data.plan,
        });
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
    if (req.method === "DELETE") {
      try {
        const body = await readBody(req);
        if (!body.folder) return sendJson(res, 400, { error: "缺少 folder" });
        if (!body.chatId) return sendJson(res, 400, { error: "缺少 chatId" });
        const result = chatHistory.deleteChatSession(body.folder, body.chatId);
        return sendJson(res, 200, result);
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
  }

  if (apiUrl.pathname === "/api/ai/chat/plan" && req.method === "PATCH") {
    try {
      const body = await readBody(req);
      if (!body.folder) return sendJson(res, 400, { error: "缺少 folder" });
      if (!body.chatId) return sendJson(res, 400, { error: "缺少 chatId" });
      if (!body.action) return sendJson(res, 400, { error: "缺少 action" });
      const plan = chatHistory.mutatePlanAction(body.folder, body.chatId, body.action);
      return sendJson(res, 200, { ok: true, plan });
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/ai/chat/stream" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder) {
        return sendJson(res, 400, { ok: false, error: "缺少 folder" });
      }
      if (!body.chatId) {
        return sendJson(res, 400, { ok: false, error: "缺少 chatId" });
      }
      if (!Array.isArray(body.messages) || !body.messages.length) {
        return sendJson(res, 400, { ok: false, error: "缺少 messages" });
      }
      const sanitized = sanitizeClientMessages(body.messages);
      const lastUser = sanitized[sanitized.length - 1];
      if (!lastUser || lastUser.role !== "user") {
        return sendJson(res, 400, { ok: false, error: "messages 最后一条须为用户消息" });
      }

      beginSse(res);

      const abortController = new AbortController();
      res.on("close", () => {
        if (!res.writableFinished) abortController.abort();
      });

      const result = await runChatStream((event, data) => writeSse(res, event, data), {
        folder: body.folder,
        messages: body.messages,
        context: body.context || {},
        chatId: body.chatId,
        signal: abortController.signal,
      });

      if (abortController.signal.aborted) {
        return;
      }

      try {
        chatHistory.appendChatTurn(body.folder, body.chatId, {
          user: lastUser.content,
          assistant: result.message?.content,
          toolTrace: result.toolTrace,
          trace: result.trace,
        });
      } catch (e) {
        console.warn("[ai-chat] history save failed:", e.message);
      }

      // Plan 模式：规划阶段解析回复更新文档；执行阶段推进步骤
      let planState = null;
      if (body.context?.mode === "plan") {
        try {
          const session = chatHistory.readChatSession(body.folder, body.chatId);
          if (session.plan?.phase === "planning") {
            planState = chatHistory.updatePlanFromAssistantReply(
              body.folder,
              body.chatId,
              result.message?.content,
            );
          } else if (session.plan?.phase === "executing") {
            planState = chatHistory.advancePlanStep(body.folder, body.chatId);
          } else {
            planState = session.plan;
          }
        } catch (e) {
          console.warn("[ai-chat] plan update failed:", e.message);
        }
      }

      writeSse(res, "done", { ...result, plan: planState });
      res.end();
    } catch (e) {
      if (e?.name === "AbortError") {
        return;
      }
      if (!res.headersSent) {
        const status = e.code === "AI_NOT_CONFIGURED" ? 400 : 500;
        return sendJson(res, status, { ok: false, error: e.message });
      }
      try {
        writeSse(res, "error", { error: e.message || String(e) });
        res.end();
      } catch {
        res.destroy();
      }
    }
    return;
  }

  if (apiUrl.pathname === "/api/ai/chat" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder) {
        return sendJson(res, 400, { ok: false, error: "缺少 folder" });
      }
      if (!body.chatId) {
        return sendJson(res, 400, { ok: false, error: "缺少 chatId" });
      }
      if (!Array.isArray(body.messages) || !body.messages.length) {
        return sendJson(res, 400, { ok: false, error: "缺少 messages" });
      }
      const sanitized = sanitizeClientMessages(body.messages);
      const lastUser = sanitized[sanitized.length - 1];
      if (!lastUser || lastUser.role !== "user") {
        return sendJson(res, 400, { ok: false, error: "messages 最后一条须为用户消息" });
      }

      const result = await runChat({
        folder: body.folder,
        messages: body.messages,
        context: body.context || {},
        chatId: body.chatId,
      });

      try {
        chatHistory.appendChatTurn(body.folder, body.chatId, {
          user: lastUser.content,
          assistant: result.message?.content,
          toolTrace: result.toolTrace,
          trace: result.trace,
        });
      } catch (e) {
        console.warn("[ai-chat] history save failed:", e.message);
      }

      let planState = null;
      if (body.context?.mode === "plan") {
        try {
          const session = chatHistory.readChatSession(body.folder, body.chatId);
          if (session.plan?.phase === "planning") {
            planState = chatHistory.updatePlanFromAssistantReply(
              body.folder,
              body.chatId,
              result.message?.content,
            );
          } else if (session.plan?.phase === "executing") {
            planState = chatHistory.advancePlanStep(body.folder, body.chatId);
          } else {
            planState = session.plan;
          }
        } catch (e) {
          console.warn("[ai-chat] plan update failed:", e.message);
        }
      }

      return sendJson(res, 200, { ...result, plan: planState });
    } catch (e) {
      const status = e.code === "AI_NOT_CONFIGURED" ? 400 : 500;
      return sendJson(res, status, { ok: false, error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/project/files" && req.method === "GET") {
    try {
      const folder = apiUrl.searchParams.get("folder");
      const relPath = apiUrl.searchParams.get("path") || "";
      if (!folder) return sendJson(res, 400, { error: "缺少 folder" });
      const result = projectFiles.listProjectFiles(folder, relPath);
      return sendJson(res, 200, result);
    } catch (e) {
      const status = e.code === "ENOENT" ? 404 : 400;
      return sendJson(res, status, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/project/file") {
    if (req.method === "GET") {
      try {
        const folder = apiUrl.searchParams.get("folder");
        const relPath = apiUrl.searchParams.get("path") || "";
        if (!folder || !relPath) {
          return sendJson(res, 400, { error: "缺少 folder 或 path" });
        }
        const offset = apiUrl.searchParams.get("offset");
        const limit = apiUrl.searchParams.get("limit");
        const readOpts = {};
        if (offset != null && offset !== "") readOpts.offset = offset;
        if (limit != null && limit !== "") readOpts.limit = limit;
        const result = projectFiles.readProjectFile(folder, relPath, readOpts);
        return sendJson(res, 200, result);
      } catch (e) {
        if (e.code === "ENOENT") return sendJson(res, 404, { error: e.message });
        if (e.code === "ETOOLARGE") return sendJson(res, 413, { error: e.message });
        return sendJson(res, 400, { error: e.message });
      }
    }
    if (req.method === "PUT") {
      try {
        const body = await readBody(req);
        if (!body.folder || !body.path) {
          return sendJson(res, 400, { error: "缺少 folder 或 path" });
        }
        const result = projectFiles.writeProjectFile(body.folder, body.path, body.content ?? "");
        return sendJson(res, 200, result);
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }
    if (req.method === "DELETE") {
      try {
        const body = await readBody(req);
        if (!body.folder || !body.path) {
          return sendJson(res, 400, { error: "缺少 folder 或 path" });
        }
        const result = projectFiles.deleteProjectFile(body.folder, body.path);
        return sendJson(res, 200, result);
      } catch (e) {
        if (e.code === "ENOENT") return sendJson(res, 404, { error: e.message });
        return sendJson(res, 400, { error: e.message });
      }
    }
  }

  if (apiUrl.pathname === "/api/project/file/patch" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.path || !Array.isArray(body.replacements) || !body.replacements.length) {
        return sendJson(res, 400, { error: "缺少 folder、path 或 replacements" });
      }
      const result = projectFiles.searchReplaceInProjectFile(
        body.folder,
        body.path,
        body.replacements,
        { replace_all: !!body.replace_all },
      );
      return sendJson(res, 200, result);
    } catch (e) {
      if (e.code === "ENOENT") return sendJson(res, 404, { error: e.message });
      return sendJson(res, 400, {
        error: e.message,
        matchCount: e.matchCount,
        matchLines: e.matchLines,
      });
    }
  }

  if (apiUrl.pathname === "/api/project/file/rename" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.folder || !body.fromPath || !body.toPath) {
        return sendJson(res, 400, { error: "缺少 folder、fromPath 或 toPath" });
      }
      const result = projectFiles.renameProjectFile(body.folder, body.fromPath, body.toPath);
      return sendJson(res, 200, result);
    } catch (e) {
      if (e.code === "ENOENT") return sendJson(res, 404, { error: e.message });
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (apiUrl.pathname === "/api/project/directory") {
    if (req.method === "DELETE") {
      try {
        const body = await readBody(req);
        if (!body.folder || !body.path) {
          return sendJson(res, 400, { error: "缺少 folder 或 path" });
        }
        const result = projectFiles.deleteProjectDirectory(body.folder, body.path);
        return sendJson(res, 200, result);
      } catch (e) {
        if (e.code === "ENOENT") return sendJson(res, 404, { error: e.message });
        return sendJson(res, 400, { error: e.message });
      }
    }
    if (req.method === "POST" && apiUrl.searchParams.get("action") === "move") {
      try {
        const body = await readBody(req);
        if (!body.folder || !body.fromPath || !body.toPath) {
          return sendJson(res, 400, { error: "缺少 folder、fromPath 或 toPath" });
        }
        const result = projectFiles.moveProjectDirectory(body.folder, body.fromPath, body.toPath);
        return sendJson(res, 200, result);
      } catch (e) {
        if (e.code === "ENOENT") return sendJson(res, 404, { error: e.message });
        return sendJson(res, 400, { error: e.message });
      }
    }
  }

  sendJson(res, 404, { error: "API not found" });
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.url.startsWith("/api/")) return await handleApi(req, res);
    return serveStatic(req, res);
  } catch (e) {
    console.error(e);
    send(res, 500, "Internal Server Error");
  }
});

server.listen(PORT, HOST, () => {
  const url = `http://${HOST}:${PORT}/studio.html`;
  console.log(`Wheel of Fate (VN Studio) 已启动: ${url}`);
  console.log(`游戏目录: ${path.join(STUDIO_ROOT, "GameProject")}`);
  openStudioInBrowser(url);
});
