/**
 * 导出资源裁剪回归测试（第二期 2.6）
 */
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  pruneExportAssets,
  pruneSkeletalVendor,
  collectAssetPathsFromValue,
} = require("./export-prune.js");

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
  fs.writeFileSync(
    path.join(tmp, "project.json"),
    JSON.stringify({ skeletalBackend: "dragonBones" }),
    "utf8",
  );

  const result = pruneExportAssets(tmp, { scriptNames: ["开场"] });
  assert.ok(result.removedAssets >= 1);
  assert.ok(fs.existsSync(path.join(assets, "used.png")));
  assert.ok(!fs.existsSync(path.join(assets, "unused.png")));

  fs.rmSync(tmp, { recursive: true, force: true });
}

function testPruneSkeletalVendorByBackend() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vn-skel-prune-"));
  const spineDir = path.join(tmp, "js", "vendor", "spine-3.8");
  const dbDir = path.join(tmp, "js", "vendor", "dragonbones");
  fs.mkdirSync(spineDir, { recursive: true });
  fs.mkdirSync(dbDir, { recursive: true });
  fs.writeFileSync(path.join(spineDir, "spine-webgl.js"), "spine", "utf8");
  fs.writeFileSync(path.join(dbDir, "pixi.min.js"), "pixi", "utf8");
  fs.writeFileSync(
    path.join(tmp, "game.html"),
    [
      '<script src="js/vendor/spine-3.8/spine-webgl.js"></script>',
      '<script src="js/vendor/dragonbones/pixi.min.js"></script>',
      '<script src="js/vendor/dragonbones/dragonBones.min.js"></script>',
    ].join("\n"),
    "utf8",
  );

  const result = pruneSkeletalVendor(tmp, "dragonBones");
  assert.strictEqual(result.backend, "dragonBones");
  assert.ok(!fs.existsSync(spineDir));
  assert.ok(fs.existsSync(dbDir));
  const html = fs.readFileSync(path.join(tmp, "game.html"), "utf8");
  assert.ok(!html.includes("spine-3.8"));
  assert.ok(html.includes("dragonbones/pixi.min.js"));

  fs.rmSync(tmp, { recursive: true, force: true });
}

function main() {
  testCollectAssetPaths();
  testPruneRemovesUnusedAsset();
  testPruneSkeletalVendorByBackend();
  console.log("export-prune.test.js: all passed");
}

main();
