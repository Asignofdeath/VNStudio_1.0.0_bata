/**
 * 导出资源裁剪回归测试（第二期 2.6）
 */
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  pruneExportAssets,
  collectAssetPathsFromValue,
} = require("./export-prune.js");
const { exportGameHtml } = require("./export-core.js");

function testCollectAssetPaths() {
  const set = new Set();
  collectAssetPathsFromValue({ file: "assets/bg/test.png", nested: ["assets/audio/bgm/a.mp3"] }, set);
  assert.ok(set.has("assets/bg/test.png"));
  assert.ok(set.has("assets/audio/bgm/a.mp3"));
}

function testPruneRemovesUnusedAsset() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vn-prune-"));
  const assets = path.join(tmp, "assets", "bg");
  fs.mkdirSync(assets, { recursive: true });
  fs.writeFileSync(path.join(assets, "used.png"), "x", "utf8");
  fs.writeFileSync(path.join(assets, "unused.png"), "y", "utf8");

  fs.mkdirSync(path.join(tmp, "data"), { recursive: true });
  fs.writeFileSync(
    path.join(tmp, "data", "开场.json"),
    JSON.stringify({
      id: "开场",
      steps: [{
        commands: [{ type: "bg", desc: "used", assetFile: "assets/bg/used.png" }],
      }],
    }),
    "utf8",
  );

  fs.writeFileSync(
    path.join(tmp, "resources.json"),
    JSON.stringify({
      version: 1,
      sprites: [],
      images: [{ id: "img1", name: "used", file: "assets/bg/used.png" }],
      audio: [],
    }),
    "utf8",
  );

  const result = pruneExportAssets(tmp, { scriptNames: ["开场"] });
  assert.ok(result.removedAssets >= 1);
  assert.ok(fs.existsSync(path.join(assets, "used.png")));
  assert.ok(!fs.existsSync(path.join(assets, "unused.png")));

  fs.rmSync(tmp, { recursive: true, force: true });
}

async function testExportIntegration() {
  const out = await exportGameHtml({
    folder: "dwas",
    skipCompile: true,
    pruneAssets: true,
  });
  assert.ok(out.prune);
}

async function main() {
  testCollectAssetPaths();
  testPruneRemovesUnusedAsset();
  await testExportIntegration();
  console.log("export-prune.test.js: all passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
