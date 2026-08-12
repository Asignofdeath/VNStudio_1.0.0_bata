/**
 * 导出混淆回归测试（第二期 2.3）
 * 运行：npm run test:export
 */
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  shouldObfuscateJs,
  obfuscateExportJs,
  assertObfuscatedChapterRunnable,
} = require("./export-obfuscate.js");
const { shouldMinifyJs } = require("./export-protect.js");
const { exportGameHtml } = require("./export-core.js");

function testShouldObfuscateJs() {
  const names = ["开场", "第二章"];
  assert.strictEqual(shouldObfuscateJs("js/开场.js", names), true);
  assert.strictEqual(shouldObfuscateJs("js/game.js", names), false);
  assert.strictEqual(shouldObfuscateJs("js/vendor/spine-3.8/spine-webgl.js", names), false);
  assert.strictEqual(shouldMinifyJs("js/vendor/spine-3.8/spine-webgl.js"), false);
  assert.strictEqual(shouldObfuscateJs("js/vendor/dragonbones/pixi.min.js", names), false);
  assert.strictEqual(shouldMinifyJs("js/vendor/dragonbones/dragonBones.min.js"), false);
  assert.strictEqual(shouldMinifyJs("js/game.js"), true);
}

function testObfuscateChapterInTempDir() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vn-export-obf-"));
  const jsDir = path.join(tmp, "js");
  fs.mkdirSync(jsDir, { recursive: true });
  const chapterFile = path.join(jsDir, "开场.js");
  const source = 'window["开场"]={"id":"开场","title":"开场","steps":[{"commands":[]}]};';
  fs.writeFileSync(chapterFile, source, "utf8");
  fs.writeFileSync(path.join(jsDir, "game.js"), "window.GAME = 1;", "utf8");

  const result = obfuscateExportJs(tmp, ["开场"]);
  assert.strictEqual(result.obfuscated, 1);
  assert.deepStrictEqual(result.targets, ["js/开场.js"]);

  const obf = fs.readFileSync(chapterFile, "utf8");
  assert.notStrictEqual(obf, source);
  assertObfuscatedChapterRunnable(obf, "开场");

  const gameJs = fs.readFileSync(path.join(jsDir, "game.js"), "utf8");
  assert.strictEqual(gameJs, "window.GAME = 1;");

  fs.rmSync(tmp, { recursive: true, force: true });
}

async function testExportIntegration() {
  const out = await exportGameHtml({
    folder: "dwas",
    skipCompile: true,
    obfuscateJs: true,
    minifyJs: true,
  });
  assert.ok(out.protect?.obfuscate?.obfuscated >= 1);
  const chapterPath = path.join(out.absolutePath, "js", "开场.js");
  assert.ok(fs.existsSync(chapterPath));
  const code = fs.readFileSync(chapterPath, "utf8");
  assert.ok(!code.includes('"sceneNote"'), "章节剧本字面量应被混淆");
  assertObfuscatedChapterRunnable(code, "开场");

  const gameJs = fs.readFileSync(path.join(out.absolutePath, "js", "game.js"), "utf8");
  assert.ok(gameJs.includes("function") || gameJs.length > 0);
}

async function main() {
  testShouldObfuscateJs();
  testObfuscateChapterInTempDir();
  await testExportIntegration();
  console.log("export-obfuscate.test.js: all passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
