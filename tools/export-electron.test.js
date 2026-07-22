/**
 * Electron 打包回归测试（第二期 2.5）
 * 运行：npm run test:export
 *
 * 默认仅测 staging；设置 VN_TEST_ELECTRON_BUILD=1 时执行完整 EXE 构建（需本地已有 Electron 运行时）。
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const {
  prepareElectronStaging,
  buildElectronPortable,
  sanitizeExeBaseName,
  isElectronRuntimeReady,
  getElectronRuntimeStatus,
  VENDOR_ELECTRON_DIR,
  resolveElectronDistForBuild,
  assertElectronRuntimeReady,
} = require("./export-electron.js");
const { exportGameHtml } = require("./export-core.js");

function testSanitizeExeBaseName() {
  assert.strictEqual(sanitizeExeBaseName("dwas"), "dwas");
  assert.ok(sanitizeExeBaseName('bad<>name').includes("_"));
}

function testPrepareStaging() {
  const tmp = fs.mkdtempSync(path.join(require("os").tmpdir(), "vn-electron-stage-"));
  const gameDir = path.join(tmp, "game-content");
  fs.mkdirSync(gameDir, { recursive: true });
  fs.writeFileSync(path.join(gameDir, "index.html"), "<html></html>", "utf8");

  const staging = prepareElectronStaging(gameDir, { gameName: "测试", version: "0.1.0" });
  try {
    assert.ok(fs.existsSync(path.join(staging.workDir, "main.js")));
    assert.ok(fs.existsSync(path.join(staging.workDir, "game", "index.html")));
  } finally {
    fs.rmSync(staging.workDir, { recursive: true, force: true });
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function testFullBuildOptional() {
  if (process.env.VN_TEST_ELECTRON_BUILD !== "1") return;
  if (!isElectronRuntimeReady()) {
    console.log("export-electron.test.js: skip full build (runtime not ready)");
    return;
  }

  const out = await exportGameHtml({
    folder: "dwas",
    skipCompile: true,
    electronWin: true,
  });
  assert.ok(out.electron?.absolutePath);
  assert.ok(fs.existsSync(out.electron.absolutePath));
  assert.ok(out.electron.absolutePath.toLowerCase().endsWith(".exe"));
}

function testElectronRuntimeStatus() {
  const status = getElectronRuntimeStatus();
  assert.strictEqual(typeof status.ready, "boolean");
  assert.strictEqual(typeof status.version, "string");
  assert.ok(status.source === null || status.source === "vendor" || status.source === "node_modules");
  assert.strictEqual(status.ready, isElectronRuntimeReady());
  assert.strictEqual(typeof VENDOR_ELECTRON_DIR, "string");
  assert.ok(String(status.downloadUrl || "").includes("github.com/electron/electron"));
  assert.ok(String(status.vendorDistRelPath || "").includes("vendor/electron"));
}

function testElectronDistForBuild() {
  if (!isElectronRuntimeReady()) return;
  const pkgDir = assertElectronRuntimeReady();
  const distDir = resolveElectronDistForBuild(pkgDir);
  assert.strictEqual(distDir, path.join(pkgDir, "dist"));
  if (process.platform === "win32") {
    assert.ok(fs.existsSync(path.join(distDir, "electron.exe")));
  }
}

async function main() {
  testSanitizeExeBaseName();
  testPrepareStaging();
  testElectronRuntimeStatus();
  testElectronDistForBuild();
  await testFullBuildOptional();
  console.log("export-electron.test.js: all passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
