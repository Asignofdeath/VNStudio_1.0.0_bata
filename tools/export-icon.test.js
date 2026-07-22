/**
 * 发行图标导出回归测试
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const os = require("os");
const {
  resolvePublishIconInPackage,
  materializeExportLauncherIcon,
} = require("./export-icon.js");

async function testResolvePublishIcon() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vn-export-icon-"));
  const iconRel = "assets/publish/icon.png";
  const iconAbs = path.join(tmp, iconRel);
  fs.mkdirSync(path.dirname(iconAbs), { recursive: true });
  fs.writeFileSync(iconAbs, "not-a-real-png", "utf8");

  const resolved = resolvePublishIconInPackage(tmp, { icon: iconRel });
  assert.strictEqual(resolved, iconAbs);
  assert.strictEqual(resolvePublishIconInPackage(tmp, { icon: "../evil.png" }), null);

  fs.rmSync(tmp, { recursive: true, force: true });
}

async function main() {
  await testResolvePublishIcon();
  console.log("export-icon.test.js: all passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
