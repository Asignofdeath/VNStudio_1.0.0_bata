/**
 * 导出 Electron 打包 — Windows 便携版 EXE（第二期 2.5）
 *
 * 检测本地 Electron 运行时（vendor/electron 或 node_modules/electron）；
 * 缺失时可从 GitHub Releases 下载到 vendor/electron。
 */
const fs = require("fs");
const path = require("path");
const os = require("os");
const { exec } = require("child_process");
const { build } = require("electron-builder");
const { STUDIO_ROOT } = require("./project-core.js");

const SHELL_DIR = path.join(__dirname, "electron-shell");
const MAIN_FILE = "main.js";
/** 随 VN Studio 发行包内置的运行时目录（优先于 node_modules） */
const VENDOR_ELECTRON_DIR = path.join(STUDIO_ROOT, "vendor", "electron");
const VENDOR_ELECTRON_REL = "vendor/electron";

const ELECTRON_RUNTIME_MISSING_MSG =
  "缺少 Electron 运行时。请导出 EXE 时按提示下载，或手动放到 vendor/electron。";

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function expandZip(zipPath, destDir) {
  return new Promise((resolve, reject) => {
    ensureDir(destDir);
    const esc = (p) => String(p).replace(/'/g, "''");
    const ps = `Expand-Archive -LiteralPath '${esc(zipPath)}' -DestinationPath '${esc(destDir)}' -Force`;
    exec(ps, { shell: "powershell.exe", windowsHide: true }, (err) => {
      if (err) reject(new Error(`解压 Electron 失败：${err.message}`));
      else resolve();
    });
  });
}

function copyDirFiltered(src, dest) {
  if (!fs.existsSync(src)) return;
  ensureDir(dest);
  for (const name of fs.readdirSync(src)) {
    const srcPath = path.join(src, name);
    const destPath = path.join(dest, name);
    const stat = fs.statSync(srcPath);
    if (stat.isDirectory()) copyDirFiltered(srcPath, destPath);
    else fs.copyFileSync(srcPath, destPath);
  }
}

function sanitizeExeBaseName(name) {
  const cleaned = String(name || "VNGame")
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .replace(/\s+/g, "_")
    .slice(0, 48);
  return cleaned || "VNGame";
}

function getNpmElectronPackageDir() {
  return path.dirname(require.resolve("electron/package.json"));
}

/** package.json 中锁定的 Electron 版本（供 electron-builder 使用） */
function readElectronVersion() {
  try {
    return require("electron/package.json").version;
  } catch {
    try {
      const rootPkg = require(path.join(STUDIO_ROOT, "package.json"));
      const raw = rootPkg.devDependencies?.electron || rootPkg.dependencies?.electron;
      if (raw) return String(raw).replace(/^[\^~>=\s]+/, "").trim();
    } catch {
      /* fall through */
    }
    throw new Error("缺少 electron 依赖，请在 VN Studio 根目录执行 npm install");
  }
}

/** GitHub Release 下载信息（Windows x64 / arm64） */
function getElectronDownloadInfo() {
  const version = readElectronVersion();
  const arch = process.arch === "arm64" ? "arm64" : "x64";
  const fileName = `electron-v${version}-win32-${arch}.zip`;
  const downloadUrl = `https://github.com/electron/electron/releases/download/v${version}/${fileName}`;
  const releasePageUrl = `https://github.com/electron/electron/releases/tag/v${version}`;
  return {
    version,
    arch,
    fileName,
    downloadUrl,
    releasePageUrl,
    vendorRelPath: VENDOR_ELECTRON_REL,
    vendorDistRelPath: `${VENDOR_ELECTRON_REL}/dist`,
  };
}

/**
 * 从 GitHub Releases 下载 Electron 运行时到 vendor/electron
 * zip 内容解压到 vendor/electron/dist/，并写入 path.txt / version
 */
async function downloadElectronRuntime() {
  if (process.platform !== "win32") {
    throw new Error("Electron 便携版导出仅支持 Windows");
  }

  const info = getElectronDownloadInfo();
  const distDir = path.join(VENDOR_ELECTRON_DIR, "dist");
  const tmpZip = path.join(os.tmpdir(), `vn-${info.fileName}`);
  const tmpExtract = path.join(os.tmpdir(), `vn-electron-extract-${info.version}-${info.arch}`);

  ensureDir(VENDOR_ELECTRON_DIR);

  try {
    const { downloadFileWindows } = require("./download-file.js");
    await downloadFileWindows(info.downloadUrl, tmpZip, {
      label: info.fileName,
    });
  } catch (e) {
    throw new Error(
      `下载失败：${e.message || e}。请手动从 ${info.releasePageUrl} 下载 ${info.fileName}，解压全部文件到 ${info.vendorDistRelPath}/`,
    );
  }

  if (!fs.existsSync(tmpZip) || fs.statSync(tmpZip).size <= 0) {
    throw new Error(
      `下载失败：文件为空。请手动从 ${info.releasePageUrl} 下载 ${info.fileName}，解压全部文件到 ${info.vendorDistRelPath}/`,
    );
  }

  try {
    console.log(`[Electron] Extracting to ${distDir} ...`);
    if (fs.existsSync(tmpExtract)) {
      fs.rmSync(tmpExtract, { recursive: true, force: true });
    }
    await expandZip(tmpZip, tmpExtract);

    if (fs.existsSync(distDir)) {
      fs.rmSync(distDir, { recursive: true, force: true });
    }
    ensureDir(distDir);
    copyDirFiltered(tmpExtract, distDir);

    fs.writeFileSync(path.join(distDir, "version"), info.version, "utf8");
    fs.writeFileSync(path.join(VENDOR_ELECTRON_DIR, "path.txt"), "electron.exe\n", "utf8");

    if (!isRuntimeReadyInDir(VENDOR_ELECTRON_DIR)) {
      throw new Error(
        `下载完成但运行时校验失败。请确认 ${info.vendorDistRelPath}/ 内存在 electron.exe，或手动从 ${info.releasePageUrl} 重新下载 ${info.fileName}`,
      );
    }
    console.log(`[Electron] Ready: ${path.join(distDir, "electron.exe")}`);
  } finally {
    try {
      fs.rmSync(tmpExtract, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
    try {
      fs.unlinkSync(tmpZip);
    } catch {
      /* ignore */
    }
  }

  return {
    ok: true,
    ...getElectronRuntimeStatus(),
    ...info,
  };
}

/** 列出待检测的运行时目录：内置 vendor 优先，其次 npm 包目录 */
function listElectronRuntimeDirs() {
  const dirs = [];
  if (fs.existsSync(VENDOR_ELECTRON_DIR)) {
    dirs.push(VENDOR_ELECTRON_DIR);
  }
  try {
    const npmDir = getNpmElectronPackageDir();
    if (!dirs.includes(npmDir)) dirs.push(npmDir);
  } catch {
    /* 未安装 electron npm 包时仅依赖 vendor */
  }
  return dirs;
}

/** 当前平台可执行文件相对 dist/ 的路径（与 electron/install.js 一致） */
function readElectronPlatformRelPath(pkgDir) {
  const pathFile = path.join(pkgDir, "path.txt");
  if (fs.existsSync(pathFile)) {
    return fs.readFileSync(pathFile, "utf8").trim();
  }
  if (process.platform === "win32") return "electron.exe";
  if (process.platform === "darwin") {
    return path.join("Electron.app", "Contents", "MacOS", "Electron");
  }
  return "electron";
}

function getElectronExecutablePath(pkgDir) {
  return path.join(pkgDir, "dist", readElectronPlatformRelPath(pkgDir));
}

/** 指定目录内运行时是否完整（dist/version、path.txt、可执行文件） */
function isRuntimeReadyInDir(pkgDir) {
  try {
    const version = readElectronVersion();
    const versionFile = path.join(pkgDir, "dist", "version");
    if (!fs.existsSync(versionFile)) return false;
    const installedVer = fs.readFileSync(versionFile, "utf8").trim().replace(/^v/, "");
    if (installedVer !== version) return false;

    const platformRel = readElectronPlatformRelPath(pkgDir);
    const pathFile = path.join(pkgDir, "path.txt");
    if (fs.existsSync(pathFile)) {
      const recorded = fs.readFileSync(pathFile, "utf8").trim();
      if (recorded !== platformRel) return false;
    }

    return fs.existsSync(getElectronExecutablePath(pkgDir));
  } catch {
    return false;
  }
}

/** 解析第一个可用的运行时目录；无则返回 null */
function resolveElectronRuntimeDir() {
  for (const dir of listElectronRuntimeDirs()) {
    if (isRuntimeReadyInDir(dir)) return dir;
  }
  return null;
}

/** 本地是否已有完整 Electron 运行时 */
function isElectronRuntimeReady() {
  return resolveElectronRuntimeDir() !== null;
}

/**
 * 供 API / UI 展示的运行时检测摘要
 * @returns {{ ready: boolean, version: string, source: "vendor"|"node_modules"|null, downloadUrl: string, releasePageUrl: string, fileName: string, vendorRelPath: string, vendorDistRelPath: string }}
 */
function getElectronRuntimeStatus() {
  const info = getElectronDownloadInfo();
  const resolved = resolveElectronRuntimeDir();
  if (!resolved) {
    return { ready: false, source: null, ...info };
  }
  const source =
    path.resolve(resolved) === path.resolve(VENDOR_ELECTRON_DIR) ? "vendor" : "node_modules";
  return { ready: true, source, ...info };
}

/** 导出 EXE 前断言运行时就绪，返回 npm 包根目录（含 path.txt、dist/） */
function assertElectronRuntimeReady() {
  const dir = resolveElectronRuntimeDir();
  if (dir) return dir;
  throw new Error(ELECTRON_RUNTIME_MISSING_MSG);
}

/**
 * electron-builder 的 electronDist 须指向「直接包含 electron.exe」的目录，
 * 即 npm/vendor 包内的 dist/，而非包根目录。
 */
function resolveElectronDistForBuild(pkgDir) {
  const distDir = path.join(pkgDir, "dist");
  if (!fs.existsSync(getElectronExecutablePath(pkgDir))) {
    throw new Error(ELECTRON_RUNTIME_MISSING_MSG);
  }
  return distDir;
}

/**
 * 组装 Electron 应用目录（供测试与打包共用）
 * @returns {{ workDir: string, gameDir: string }}
 */
function prepareElectronStaging(assembledDir, options = {}) {
  const gameName = String(options.gameName || "VN Game").trim() || "VN Game";
  const version = String(options.version || "1.0.0").trim() || "1.0.0";
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "vn-electron-"));

  const mainSrc = path.join(SHELL_DIR, MAIN_FILE);
  if (!fs.existsSync(mainSrc)) {
    fs.rmSync(workDir, { recursive: true, force: true });
    throw new Error("缺少 Electron 壳：tools/electron-shell/main.js");
  }

  fs.copyFileSync(mainSrc, path.join(workDir, MAIN_FILE));
  const pkg = {
    name: "vn-exported-game",
    version,
    main: MAIN_FILE,
    private: true,
    author: "VN Studio",
    description: `${gameName} — VN Studio HTML Export`,
  };
  fs.writeFileSync(
    path.join(workDir, "package.json"),
    `${JSON.stringify(pkg, null, 2)}\n`,
    "utf8",
  );

  const gameDir = path.join(workDir, "game");
  copyDirFiltered(assembledDir, gameDir);

  return { workDir, gameDir, gameName, version };
}

/**
 * 将已组装的 HTML 导出包打成 Windows 便携 EXE
 * @param {string} assembledDir 导出文件夹（须仍存在）
 * @param {{ gameName?: string, version?: string, artifactBaseName?: string, iconPath?: string|null, outputDir?: string }} options
 */
async function buildElectronPortable(assembledDir, options = {}) {
  if (!fs.existsSync(assembledDir)) {
    throw new Error(`Electron 打包失败：目录不存在 ${assembledDir}`);
  }

  const pkgDir = assertElectronRuntimeReady();
  const electronDist = resolveElectronDistForBuild(pkgDir);

  const staging = prepareElectronStaging(assembledDir, options);
  const outputDir = options.outputDir
    ? path.resolve(options.outputDir)
    : path.dirname(assembledDir);
  ensureDir(outputDir);

  const baseName = sanitizeExeBaseName(
    String(options.artifactBaseName || staging.gameName).trim() || staging.gameName,
  );
  const artifactName = `${baseName}.exe`;
  const electronVersion = readElectronVersion();
  const safeName = sanitizeExeBaseName(staging.gameName);
  const iconPath = options.iconPath && fs.existsSync(options.iconPath) ? options.iconPath : null;

  try {
    const artifacts = await build({
      projectDir: staging.workDir,
      win: ["portable"],
      config: {
        electronVersion,
        electronDist,
        appId: `com.vnstudio.export.${safeName.toLowerCase()}`,
        productName: staging.gameName,
        ...(iconPath ? { icon: iconPath } : {}),
        directories: {
          output: path.join(staging.workDir, "dist"),
        },
        files: [MAIN_FILE, "game/**/*"],
        asar: true,
        npmRebuild: false,
        nodeGypRebuild: false,
        win: {
          target: [{ target: "portable", arch: ["x64"] }],
          signAndEditExecutable: false,
        },
        portable: {
          artifactName,
        },
      },
    });

    if (!artifacts?.length) {
      throw new Error("Electron 打包未生成产物");
    }

    const builtExe = artifacts[0];
    const destExe = path.join(outputDir, path.basename(builtExe));
    if (builtExe !== destExe) {
      fs.copyFileSync(builtExe, destExe);
    }

    const relativeExe = path.relative(STUDIO_ROOT, destExe).replace(/\\/g, "/");
    return {
      exePath: relativeExe,
      absolutePath: destExe,
      artifactName: path.basename(destExe),
    };
  } finally {
    fs.rmSync(staging.workDir, { recursive: true, force: true });
  }
}

module.exports = {
  SHELL_DIR,
  VENDOR_ELECTRON_DIR,
  VENDOR_ELECTRON_REL,
  ELECTRON_RUNTIME_MISSING_MSG,
  sanitizeExeBaseName,
  readElectronVersion,
  getElectronDownloadInfo,
  downloadElectronRuntime,
  isElectronRuntimeReady,
  getElectronRuntimeStatus,
  assertElectronRuntimeReady,
  resolveElectronDistForBuild,
  prepareElectronStaging,
  buildElectronPortable,
};
