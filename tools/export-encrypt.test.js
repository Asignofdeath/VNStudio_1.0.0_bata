/**
 * 导出加密回归测试（第二期 2.4）
 * 运行：npm run test:export
 */
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  encryptChapterPayload,
  decryptChapterPayload,
  encryptExportScripts,
} = require("./export-encrypt.js");
const { exportGameHtml } = require("./export-core.js");

function testRoundTrip() {
  const key = Buffer.alloc(32, 7);
  const plain = '{"id":"开场","steps":[]}';
  const payload = encryptChapterPayload(plain, key);
  const out = decryptChapterPayload(payload, key);
  assert.strictEqual(out, plain);
}

function testEncryptExportDir() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vn-export-enc-"));
  const dataDir = path.join(tmp, "data");
  const jsDir = path.join(tmp, "js");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(jsDir, { recursive: true });

  const plain = { id: "开场", title: "开场", steps: [{ commands: [] }] };
  fs.writeFileSync(
    path.join(dataDir, "开场.json"),
    `${JSON.stringify(plain)}\n`,
    "utf8",
  );
  fs.writeFileSync(
    path.join(jsDir, "开场.js"),
    'window["开场"]={"id":"开场","steps":[]};',
    "utf8",
  );

  const result = encryptExportScripts(tmp, ["开场"]);
  assert.strictEqual(result.encrypted, 1);
  assert.ok(fs.existsSync(path.join(tmp, "export-build.json")));
  assert.ok(fs.existsSync(path.join(dataDir, "开场.vnenc")));
  assert.ok(!fs.existsSync(path.join(dataDir, "开场.json")));
  assert.ok(!fs.existsSync(path.join(jsDir, "开场.js")));

  const build = JSON.parse(fs.readFileSync(path.join(tmp, "export-build.json"), "utf8"));
  const payload = JSON.parse(fs.readFileSync(path.join(dataDir, "开场.vnenc"), "utf8"));
  const key = Buffer.from(build.scriptKey, "base64");
  const decrypted = JSON.parse(decryptChapterPayload(payload, key));
  assert.strictEqual(decrypted.id, "开场");

  fs.rmSync(tmp, { recursive: true, force: true });
}

async function testExportIntegration() {
  const out = await exportGameHtml({
    folder: "dwas",
    skipCompile: true,
    encryptScripts: true,
    minifyJs: true,
  });
  assert.ok(out.protect?.encrypt?.encrypted >= 1);
  assert.ok(fs.existsSync(path.join(out.absolutePath, "export-build.json")));
  assert.ok(fs.existsSync(path.join(out.absolutePath, "js", "export-loader.js")));
  assert.ok(!fs.existsSync(path.join(out.absolutePath, "js", "开场.js")));
  assert.ok(!fs.existsSync(path.join(out.absolutePath, "data", "开场.json")));
  assert.ok(fs.existsSync(path.join(out.absolutePath, "data", "开场.vnenc")));
}

async function main() {
  testRoundTrip();
  testEncryptExportDir();
  await testExportIntegration();
  console.log("export-encrypt.test.js: all passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
