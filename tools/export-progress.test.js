/**
 * 导出进度 Job 与步骤规划测试
 */
const assert = require("assert");
const { buildExportSteps } = require("./export-core.js");
const { startExportJob, getExportJob } = require("./export-progress.js");

function testBuildExportSteps() {
  const basic = buildExportSteps({ folder: "x" });
  assert.deepStrictEqual(basic, ["compile", "assemble"]);

  const full = buildExportSteps({
    folder: "x",
    skipCompile: true,
    pruneAssets: true,
    minifyJs: true,
    electronWin: true,
    zip: true,
  });
  assert.deepStrictEqual(full, ["assemble", "prune", "protect", "electron", "zip"]);
}

function testStartExportJobRejectsConcurrent() {
  const first = startExportJob({ folder: "_nonexistent_", skipCompile: true, electronWin: false });
  assert.ok(first.jobId);
  let threw = false;
  try {
    startExportJob({ folder: "_nonexistent_", skipCompile: true });
  } catch (e) {
    threw = true;
    assert.ok(e.message.includes("已有导出任务"));
  }
  assert.ok(threw);
  const job = getExportJob(first.jobId);
  assert.ok(job);
}

async function main() {
  testBuildExportSteps();
  testStartExportJobRejectsConcurrent();
  console.log("export-progress.test.js: all passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
