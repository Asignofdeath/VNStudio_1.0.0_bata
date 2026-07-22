/**
 * 剧本 IR 往返测试
 * 运行：node tools/script-ir.test.js
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const ScriptIr = require("../js/script-ir/index.js");
const { buildScriptCompileMeta } = require("./project-core.js");

// 自包含样例，不依赖 GameProject 里的章节名
const SAMPLE_SCRIPT = path.join(__dirname, "fixtures", "ir-sample.script.txt");
const SAMPLE_NAME = "ir-sample";

function stripLineFields(obj) {
  if (Array.isArray(obj)) return obj.map(stripLineFields);
  if (obj && typeof obj === "object") {
    const next = {};
    for (const [k, v] of Object.entries(obj)) {
      if (k === "line" || k === "index" || k === "frozen") continue;
      next[k] = stripLineFields(v);
    }
    return next;
  }
  return obj;
}

function testRoundTrip() {
  const text = fs.readFileSync(SAMPLE_SCRIPT, "utf8");
  const meta = buildScriptCompileMeta("abcdefg", SAMPLE_NAME);

  const first = ScriptIr.compileToIr(text, meta);
  assert.strictEqual(first.ok, true, first.error);

  const emitted = ScriptIr.irToText(first.ir);
  assert.ok(emitted.length > 0, "emit 结果不应为空");

  const second = ScriptIr.compileToIr(emitted, meta);
  assert.strictEqual(second.ok, true, `二次编译失败: ${second.error}`);

  const fp1 = JSON.stringify(stripLineFields(first.ir.steps));
  const fp2 = JSON.stringify(stripLineFields(second.ir.steps));
  assert.strictEqual(fp1, fp2, "往返后语义结构应一致");
}

function testPatchUpdateSay() {
  const text = fs.readFileSync(SAMPLE_SCRIPT, "utf8");
  const meta = buildScriptCompileMeta("abcdefg", SAMPLE_NAME);

  const patched = ScriptIr.patchScriptText(text, meta, [
    {
      op: "update",
      step: 2,
      cmd: 0,
      fields: { text: "你终于醒了啊。" },
    },
  ]);
  assert.strictEqual(patched.ok, true, patched.error);
  assert.ok(patched.text.includes("你终于醒了啊。"));

  const recompiled = ScriptIr.compileToIr(patched.text, meta);
  assert.strictEqual(recompiled.ok, true);
  const say = recompiled.ir.steps[2].commands[0];
  assert.strictEqual(say.text, "你终于醒了啊。");
}

function testPatchFrozenStepRejected() {
  const text = fs.readFileSync(SAMPLE_SCRIPT, "utf8");
  const meta = buildScriptCompileMeta("abcdefg", SAMPLE_NAME);

  // 样例最后一步是选择，不可用普通 update 改 prompt
  const compiled = ScriptIr.compileToIr(text, meta);
  assert.strictEqual(compiled.ok, true, compiled.error);
  const choiceStep = compiled.ir.steps.findIndex((s) =>
    (s.commands || []).some((c) => c.type === "choice"),
  );
  assert.ok(choiceStep >= 0, "样例应含选择步");

  const patched = ScriptIr.patchScriptText(text, meta, [
    { op: "update", step: choiceStep, cmd: 0, fields: { prompt: "新提示" } },
  ]);
  assert.strictEqual(patched.ok, false);
  assert.ok(patched.error.includes("选择"));
}

function testInsertStep() {
  const text = fs.readFileSync(SAMPLE_SCRIPT, "utf8");
  const meta = buildScriptCompileMeta("abcdefg", SAMPLE_NAME);
  const before = ScriptIr.compileToIr(text, meta);
  const beforeCount = before.ir.stepCount;

  const patched = ScriptIr.patchScriptText(text, meta, [
    {
      op: "insert_step",
      after: 2,
      commands: [{ type: "say", speaker: "旁白", text: "测试插入。" }],
    },
  ]);
  assert.strictEqual(patched.ok, true, patched.error);
  assert.strictEqual(patched.ir.stepCount, beforeCount + 1);
  assert.ok(patched.text.includes("旁白：「测试插入。」"));
}

function main() {
  testRoundTrip();
  testPatchUpdateSay();
  testPatchFrozenStepRejected();
  testInsertStep();
  console.log("script-ir.test.js: all passed");
}

main();
