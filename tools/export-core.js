/**
 * HTML 游戏导出 — 编译 + 组装可分发静态包
 *
 * 流水线：assemble → protect（可选）→ electron（可选 EXE）→ package（可选 ZIP）
 * 策略：运行时 JS/CSS 以 GameProject/_template 为准，叠加项目资源与编译产物。
 */
const fs = require("fs");
const path = require("path");
const {
  STUDIO_ROOT,
  GAMEPROJECT,
  resolveProjectDir,
  compileAllScripts,
  readResources,
} = require("./project-core.js");
const { zipDirectory } = require("./export-package.js");
const { minifyExportJs } = require("./export-protect.js");
const { obfuscateExportJs } = require("./export-obfuscate.js");
const { encryptExportScripts } = require("./export-encrypt.js");
const { buildElectronPortable } = require("./export-electron.js");
const { pruneExportAssets } = require("./export-prune.js");
const { readPublish, buildLaunchBaseName } = require("./publish-core.js");
const {
  materializeExportLauncherIcon,
  createWindowsBatShortcut,
} = require("./export-icon.js");

const TEMPLATE_DIR = path.join(GAMEPROJECT, "_template");
const EXPORTS_DIR = path.join(STUDIO_ROOT, "exports");

/** 导出流水线阶段 ID（与前端 exportPage.progress.* 文案对应） */
const EXPORT_STEP = {
  COMPILE: "compile",
  ASSEMBLE: "assemble",
  PRUNE: "prune",
  PROTECT: "protect",
  ELECTRON: "electron",
  ZIP: "zip",
};

/**
 * 根据选项生成本次导出将执行的阶段列表（用于进度 UI）
 * @param {object} options exportGameHtml 参数
 * @returns {string[]}
 */
function buildExportSteps(options = {}) {
  const steps = [];
  if (options.skipCompile !== true) steps.push(EXPORT_STEP.COMPILE);
  steps.push(EXPORT_STEP.ASSEMBLE);
  if (options.pruneAssets === true) steps.push(EXPORT_STEP.PRUNE);
  if (options.minifyJs === true || options.obfuscateJs === true || options.encryptScripts === true) {
    steps.push(EXPORT_STEP.PROTECT);
  }
  if (options.electronWin === true) steps.push(EXPORT_STEP.ELECTRON);
  if (options.zip === true) steps.push(EXPORT_STEP.ZIP);
  return steps;
}

/** 在各阶段开始时上报进度 */
function createProgressReporter(onProgress, steps) {
  const report = (stepId) => {
    if (!onProgress || !steps.includes(stepId)) return;
    onProgress({
      step: steps.indexOf(stepId) + 1,
      totalSteps: steps.length,
      stepId,
    });
  };
  return report;
}

/** 从项目复制到导出包的顶层配置/清单文件 */
const ROOT_CONFIG_FILES = [
  "flow.json",
  "resources.json",
  "ui.json",
  "play-manifest.json",
  "publish.json",
];

/** 从项目复制到导出包的目录（存在才复制） */
const PROJECT_COPY_DIRS = [
  "assets",
  "data",
  "play",
  "extensions",
  "animations",
  "screen-effects",
  "transitions",
];

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyFileSafe(src, dest) {
  ensureDir(path.dirname(dest));
  fs.copyFileSync(src, dest);
}

/** 递归复制目录；skip 返回 true 时跳过该条目 */
function copyDirFiltered(src, dest, skip) {
  if (!fs.existsSync(src)) return;
  ensureDir(dest);
  for (const name of fs.readdirSync(src)) {
    const srcPath = path.join(src, name);
    const destPath = path.join(dest, name);
    if (skip && skip(srcPath, name)) continue;
    const stat = fs.statSync(srcPath);
    if (stat.isDirectory()) {
      copyDirFiltered(srcPath, destPath, skip);
    } else {
      copyFileSafe(srcPath, destPath);
    }
  }
}

function replaceInTextFile(filePath, replacements) {
  if (!fs.existsSync(filePath)) return;
  let text = fs.readFileSync(filePath, "utf8");
  for (const [key, val] of Object.entries(replacements)) {
    text = text.split(key).join(val ?? "");
  }
  fs.writeFileSync(filePath, text, "utf8");
}

function sanitizeProjectJson(proj) {
  if (!proj || typeof proj !== "object") return {};
  return {
    id: proj.id,
    name: proj.name,
    tagline: proj.tagline || "",
    description: proj.description || "",
    version: proj.version || "0.1.0",
    scripts: Array.isArray(proj.scripts) ? proj.scripts : [],
    variables: Array.isArray(proj.variables) ? proj.variables : [],
  };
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

function detectExportLicenses(gameRoot, resources) {
  const licenses = [];
  const project = (() => {
    try {
      return JSON.parse(fs.readFileSync(path.join(gameRoot, "project.json"), "utf8"));
    } catch {
      return null;
    }
  })();
  const SkeletalBackend = require("../js/skeletal-backend.js");
  const backend = SkeletalBackend.inferSkeletalBackend(project, resources);

  const spineList = Array.isArray(resources?.spineCharacters)
    ? resources.spineCharacters
    : [];
  if (backend === "spine" && spineList.length) {
    licenses.push({
      id: "spine",
      name: "Spine Runtimes 3.8",
      url: "https://esotericsoftware.com/spine-runtimes",
      note: "发行含 Spine 动画的游戏前，须自行取得 Esoteric Software 的 Spine 许可。",
    });
  }

  const dbList = Array.isArray(resources?.dragonBonesCharacters)
    ? resources.dragonBonesCharacters
    : [];
  if (backend === "dragonBones" && dbList.length) {
    licenses.push({
      id: "dragonBones",
      name: "DragonBones + PixiJS",
      url: "https://github.com/DragonBones/DragonBonesJS/",
      note: "导出包含 DragonBones 运行时与 PixiJS 5.x。请按各自开源许可保留声明。",
    });
  }

  const playDir = path.join(gameRoot, "play");
  let hasGodotWasm = false;
  walkFiles(playDir, (file) => {
    if (file.toLowerCase().endsWith(".wasm")) hasGodotWasm = true;
  });
  if (hasGodotWasm) {
    licenses.push({
      id: "godot",
      name: "Godot Engine",
      url: "https://github.com/godotengine/godot/blob/master/LICENSE.txt",
      note: "玩法含 Godot Web 导出时，发行须按 MIT 许可保留版权声明。Godot 本身无需购买许可。",
    });
  }

  return licenses;
}

function writeThirdPartyLicenses(outDir, licenses) {
  const lines = [
    "# Third-Party Licenses",
    "",
    "本游戏由 VN Studio 导出。以下第三方组件可能包含在分发包中：",
    "",
  ];
  if (!licenses.length) {
    lines.push("（未检测到需额外声明的 Spine / DragonBones / Godot 运行时。）", "");
  } else {
    for (const item of licenses) {
      lines.push(`## ${item.name}`, "", item.note, "", `许可：${item.url}`, "");
    }
  }
  lines.push(
    "---",
    "",
    "VN Studio 不提供上述第三方许可，也不代售。请自行确认合规。",
    "",
  );
  fs.writeFileSync(
    path.join(outDir, "THIRD_PARTY_LICENSES.md"),
    lines.join("\n"),
    "utf8",
  );
}

function writeReadme(outDir, gameName, launchBatName) {
  const batName = launchBatName || "start-game.bat";
  const text = `${gameName} — HTML 导出包

【如何运行】
1. 本游戏需通过本地 HTTP 服务打开，请勿直接双击 HTML（file:// 可能导致资源加载失败）。
2. 双击 ${batName}（需已安装 Node.js），浏览器将自动打开标题页。
   或在本目录执行：npx --yes serve . -p 4173
   然后访问 http://127.0.0.1:4173/index.html

【文件说明】
- index.html  标题画面
- game.html   游戏主界面
- data/       编译后的剧本数据
- assets/     图片、音频等资源

详见 THIRD_PARTY_LICENSES.md
`;
  fs.writeFileSync(path.join(outDir, "README.txt"), text, "utf8");
}

function writeStartGameBat(outDir, launchBatName) {
  const batName = launchBatName || "start-game.bat";
  const bat = `@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在启动本地服务...
start "" "http://127.0.0.1:4173/index.html"
npx --yes serve . -p 4173
`;
  fs.writeFileSync(path.join(outDir, batName), bat, "utf8");
}

/** 清洗导出用 game.html：去掉 Studio 调试脚本与写作回跳 */
function sanitizeGameHtml(outPath) {
  if (!fs.existsSync(outPath)) return;
  let html = fs.readFileSync(outPath, "utf8");
  html = html.replace(
    /\s*<script[^>]*writing-return\.js[^>]*><\/script>\s*/gi,
    "\n",
  );
  html = html.replace(
    /\s*<a[^>]*id="btn-writing-return"[^>]*>[\s\S]*?<\/a>\s*/i,
    "\n",
  );
  fs.writeFileSync(outPath, html, "utf8");
}

/**
 * 收集导出计划（不写入磁盘）
 */
function readProjectJsonLocal(folder) {
  const file = path.join(GAMEPROJECT, folder, "project.json");
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function collectExportPlan(folder) {
  const gameRoot = resolveProjectDir(folder);
  const proj = readProjectJsonLocal(folder);
  if (!proj) throw new Error("无法读取 project.json");

  const scriptNames = Array.isArray(proj.scripts) ? proj.scripts : [];
  const resources = readResources(folder);
  const licenses = detectExportLicenses(gameRoot, resources);
  const publish = readPublish(folder);
  const gameName = String(publish.gameName || proj.name || folder).trim();
  const gameVersion = String(publish.gameVersion || proj.version || "1.0.0").trim();
  const launchBaseName = buildLaunchBaseName(gameName, gameVersion);

  return {
    folder,
    gameRoot,
    gameName,
    gameVersion,
    launchBaseName,
    scriptNames,
    resources,
    licenses,
    publish,
    templateDir: TEMPLATE_DIR,
  };
}

/**
 * 导出 HTML 游戏包
 * @param {{ folder: string, outDir?: string, skipCompile?: boolean, zip?: boolean, minifyJs?: boolean, obfuscateJs?: boolean, encryptScripts?: boolean, electronWin?: boolean, pruneAssets?: boolean, onProgress?: function, _steps?: string[] }} options
 * @param zip 为 true 时额外生成 .zip，并删除临时文件夹（仅保留压缩包）
 * @param minifyJs 为 true 时对 js/ 运行时脚本做 esbuild 压缩（跳过 vendor）
 * @param obfuscateJs 为 true 时仅混淆编译后的章节剧本 js/<章节>.js
 * @param encryptScripts 为 true 时将 data/<章节>.json 加密为 .vnenc 并移除明文 js/json
 * @param electronWin 为 true 时额外生成 Windows 便携版 .exe（须在 ZIP 前，依赖已组装的文件夹）
 * @param pruneAssets 为 true 时裁剪未引用的 assets/ 与模块目录（在 protect 之前）
 */
async function exportGameHtml(options = {}) {
  const folder = String(options.folder || "").trim();
  if (!folder) throw new Error("缺少 folder");

  const steps = options._steps || buildExportSteps(options);
  const report = createProgressReporter(options.onProgress, steps);

  if (!fs.existsSync(TEMPLATE_DIR)) {
    throw new Error("缺少项目模板 GameProject/_template");
  }

  report(EXPORT_STEP.COMPILE);
  if (!options.skipCompile) {
    compileAllScripts(folder);
  }

  report(EXPORT_STEP.ASSEMBLE);
  const plan = collectExportPlan(folder);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const outDir = options.outDir
    ? path.resolve(options.outDir)
    : path.join(EXPORTS_DIR, `${folder}_${stamp}`);

  if (fs.existsSync(outDir)) {
    throw new Error(`输出目录已存在: ${outDir}`);
  }
  ensureDir(outDir);

  const replaceVars = {
    "{{GAME_NAME}}": plan.gameName,
  };

  // HTML 一律用模板（保证 script 列表与运行时一致），再清洗 Studio 专用内容
  for (const htmlName of ["index.html", "game.html"]) {
    const tplHtml = path.join(TEMPLATE_DIR, htmlName);
    if (!fs.existsSync(tplHtml)) continue;
    const dest = path.join(outDir, htmlName);
    copyFileSafe(tplHtml, dest);
    replaceInTextFile(dest, replaceVars);
  }
  sanitizeGameHtml(path.join(outDir, "game.html"));

  // CSS：来自项目（创建时自模板复制）
  copyDirFiltered(
    path.join(plan.gameRoot, "css"),
    path.join(outDir, "css"),
    null,
  );
  if (!fs.existsSync(path.join(outDir, "css"))) {
    copyDirFiltered(path.join(TEMPLATE_DIR, "css"), path.join(outDir, "css"), null);
  }

  // 运行时 JS：模板全量 + 项目编译产物覆盖
  copyDirFiltered(path.join(TEMPLATE_DIR, "js"), path.join(outDir, "js"), null);
  const manifestSrc = path.join(plan.gameRoot, "js", "scripts-manifest.js");
  if (fs.existsSync(manifestSrc)) {
    copyFileSafe(manifestSrc, path.join(outDir, "js", "scripts-manifest.js"));
  }
  for (const scriptName of plan.scriptNames) {
    const chapterJs = path.join(plan.gameRoot, "js", `${scriptName}.js`);
    if (fs.existsSync(chapterJs)) {
      copyFileSafe(chapterJs, path.join(outDir, "js", `${scriptName}.js`));
    }
  }

  // 配置与资源目录
  const sanitizedProj = sanitizeProjectJson(readProjectJsonLocal(folder));
  fs.writeFileSync(
    path.join(outDir, "project.json"),
    JSON.stringify(sanitizedProj, null, 2) + "\n",
    "utf8",
  );

  for (const fileName of ROOT_CONFIG_FILES) {
    const src = path.join(plan.gameRoot, fileName);
    if (fs.existsSync(src)) {
      copyFileSafe(src, path.join(outDir, fileName));
    }
  }

  for (const dirName of PROJECT_COPY_DIRS) {
    copyDirFiltered(
      path.join(plan.gameRoot, dirName),
      path.join(outDir, dirName),
      null,
    );
  }

  writeThirdPartyLicenses(outDir, plan.licenses);
  const launchBatName = `${plan.launchBaseName}.bat`;
  let iconArtifact = null;
  try {
    iconArtifact = await materializeExportLauncherIcon(outDir, plan.publish);
  } catch (e) {
    throw new Error(e.message);
  }
  writeStartGameBat(outDir, launchBatName);
  let launcherName = launchBatName;
  if (iconArtifact?.icoPath) {
    const lnkName = `${plan.launchBaseName}.lnk`;
    if (
      createWindowsBatShortcut({
        outDir,
        batName: launchBatName,
        lnkName,
        icoPath: iconArtifact.icoPath,
      })
    ) {
      launcherName = lnkName;
    }
  }
  writeReadme(outDir, plan.gameName, launcherName);

  // 第二期 2.6：可选资源裁剪（须在加密/混淆前，需读取明文剧本）
  let prune = null;
  if (options.pruneAssets === true) {
    report(EXPORT_STEP.PRUNE);
    prune = pruneExportAssets(outDir, {
      scriptNames: plan.scriptNames,
    });
  }

  // 第二期 protect：L1 压缩 → L2 混淆 → L3 加密（均在 ZIP 前）
  const protect = { minify: null, obfuscate: null, encrypt: null };
  const willProtect =
    options.minifyJs === true || options.obfuscateJs === true || options.encryptScripts === true;
  if (willProtect) {
    report(EXPORT_STEP.PROTECT);
  }
  if (options.minifyJs === true) {
    protect.minify = await minifyExportJs(outDir);
  }
  if (options.obfuscateJs === true) {
    protect.obfuscate = obfuscateExportJs(outDir, plan.scriptNames);
  }
  if (options.encryptScripts === true) {
    protect.encrypt = encryptExportScripts(outDir, plan.scriptNames);
  }
  const hasProtect = protect.minify || protect.obfuscate || protect.encrypt;

  const fileCount = countFiles(outDir);
  let resultPath = outDir;
  let format = "folder";
  let electron = null;

  // 第二期 2.5：Windows 便携 EXE（须在 ZIP 删除文件夹之前执行）
  if (options.electronWin === true) {
    report(EXPORT_STEP.ELECTRON);
    electron = await buildElectronPortable(outDir, {
      gameName: plan.gameName,
      version: plan.gameVersion,
      artifactBaseName: plan.launchBaseName,
      iconPath: iconArtifact?.icoPath || null,
      outputDir: path.dirname(outDir),
    });
  }

  // 第二期 2.1：可选 ZIP 打包（组装完成后二次打包）
  if (options.zip === true) {
    report(EXPORT_STEP.ZIP);
    const zipPath = `${outDir}.zip`;
    if (fs.existsSync(zipPath)) {
      throw new Error(`ZIP 已存在: ${zipPath}`);
    }
    await zipDirectory(outDir, zipPath);
    fs.rmSync(outDir, { recursive: true, force: true });
    resultPath = zipPath;
    format = "zip";
  }

  const relativeOut = path.relative(STUDIO_ROOT, resultPath).replace(/\\/g, "/");
  return {
    ok: true,
    path: relativeOut,
    absolutePath: resultPath,
    format,
    gameName: plan.gameName,
    gameVersion: plan.gameVersion,
    launchBaseName: plan.launchBaseName,
    launcherName,
    scripts: plan.scriptNames,
    licenses: plan.licenses,
    fileCount,
    protect: hasProtect ? protect : null,
    electron,
    prune,
  };
}

function countFiles(dir) {
  let n = 0;
  walkFiles(dir, () => { n += 1; });
  return n;
}

module.exports = {
  EXPORTS_DIR,
  TEMPLATE_DIR,
  EXPORT_STEP,
  collectExportPlan,
  buildExportSteps,
  exportGameHtml,
  detectExportLicenses,
  sanitizeProjectJson,
};
