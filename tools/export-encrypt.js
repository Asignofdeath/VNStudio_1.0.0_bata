/**
 * 导出保护阶段 — L3 章节剧本加密（第二期 2.4）
 *
 * 将 data/<章节>.json 加密为 data/<章节>.vnenc，并移除明文 data/json 与 js/<章节>.js。
 * 运行时由 export-loader.js + export-build.json 解密加载。
 */
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const EXPORT_BUILD_FILE = "export-build.json";
const ENCRYPT_ALG = "aes-256-gcm";
const PAYLOAD_VERSION = 1;

function generateScriptKey() {
  return crypto.randomBytes(32);
}

/** 从导出包读取章节明文 JSON（优先 data/*.json，回退解析 js/*.js） */
function readChapterPlainJson(outDir, chapterId) {
  const jsonPath = path.join(outDir, "data", `${chapterId}.json`);
  if (fs.existsSync(jsonPath)) {
    return fs.readFileSync(jsonPath, "utf8");
  }

  const jsPath = path.join(outDir, "js", `${chapterId}.js`);
  if (!fs.existsSync(jsPath)) {
    throw new Error(`缺少章节数据：${chapterId}（无 data/json 与 js）`);
  }

  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(jsPath, "utf8"), ctx, { timeout: 5000 });
  if (!ctx.window[chapterId]) {
    throw new Error(`无法从 js/${chapterId}.js 解析剧本数据`);
  }
  return JSON.stringify(ctx.window[chapterId]);
}

function encryptChapterPayload(plaintextUtf8, keyBuf) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ENCRYPT_ALG, keyBuf, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintextUtf8, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return {
    v: PAYLOAD_VERSION,
    alg: "AES-256-GCM",
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    data: ciphertext.toString("base64"),
  };
}

/** Node 侧解密（供回归测试与校验） */
function decryptChapterPayload(payload, keyBuf) {
  if (!payload || payload.v !== PAYLOAD_VERSION) {
    throw new Error("不支持的加密载荷版本");
  }
  const iv = Buffer.from(payload.iv, "base64");
  const tag = Buffer.from(payload.tag, "base64");
  const data = Buffer.from(payload.data, "base64");
  const decipher = crypto.createDecipheriv(ENCRYPT_ALG, keyBuf, iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(data), decipher.final()]);
  return plain.toString("utf8");
}

/**
 * 加密导出包中的章节剧本
 * @param {string} outDir 导出包根目录
 * @param {string[]} scriptNames 章节名列表
 */
function encryptExportScripts(outDir, scriptNames) {
  const names = Array.isArray(scriptNames) ? scriptNames.filter(Boolean) : [];
  if (!names.length) {
    throw new Error("加密失败：剧本列表为空");
  }

  const keyBuf = generateScriptKey();
  const encryptedPaths = [];

  for (const chapterId of names) {
    const plaintext = readChapterPlainJson(outDir, chapterId);
    const payload = encryptChapterPayload(plaintext, keyBuf);
    const encPath = path.join(outDir, "data", `${chapterId}.vnenc`);
    fs.writeFileSync(encPath, `${JSON.stringify(payload)}\n`, "utf8");

    const jsonPath = path.join(outDir, "data", `${chapterId}.json`);
    if (fs.existsSync(jsonPath)) fs.unlinkSync(jsonPath);

    const jsPath = path.join(outDir, "js", `${chapterId}.js`);
    if (fs.existsSync(jsPath)) fs.unlinkSync(jsPath);

    encryptedPaths.push(`data/${chapterId}.vnenc`);
  }

  const build = {
    version: 1,
    encryptedScripts: true,
    scriptKey: keyBuf.toString("base64"),
  };
  fs.writeFileSync(
    path.join(outDir, EXPORT_BUILD_FILE),
    `${JSON.stringify(build, null, 2)}\n`,
    "utf8",
  );

  return {
    encrypted: encryptedPaths.length,
    paths: encryptedPaths,
    buildFile: EXPORT_BUILD_FILE,
  };
}

module.exports = {
  EXPORT_BUILD_FILE,
  generateScriptKey,
  encryptChapterPayload,
  decryptChapterPayload,
  encryptExportScripts,
};
