/**
 * AI 写入前自动快照 — 存于 ~/.vn-studio/ai-backups/<folder>/，供恢复误改内容。
 * 仅由 AI tool 路径触发，不影响 Studio 手动保存。
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const projectFiles = require("./project-files.js");
const projectRules = require("./ai-project-rules.js");
const { resolveProjectDir } = require("./project-core.js");

const BACKUPS_ROOT = path.join(os.homedir(), ".vn-studio", "ai-backups");
/** 单项目最多保留的快照条数（超出时删最旧） */
const MAX_RECORDS = 100;

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function sanitizeFolderKey(folder) {
  const key = String(folder || "").trim();
  if (!key) throw new Error("缺少 folder");
  resolveProjectDir(key);
  return key.replace(/[<>:"/\\|?*]/g, "_");
}

function backupsDir(folder) {
  return path.join(BACKUPS_ROOT, sanitizeFolderKey(folder));
}

function indexFile(folder) {
  return path.join(backupsDir(folder), "index.json");
}

function blobFile(folder, id) {
  return path.join(backupsDir(folder), "blobs", `${id}.txt`);
}

function makeBackupId() {
  const ts = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "");
  const rand = crypto.randomBytes(3).toString("hex");
  return `${ts}-${rand}`;
}

function readIndex(folder) {
  const file = indexFile(folder);
  if (!fs.existsSync(file)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return Array.isArray(data.records) ? data.records : [];
  } catch {
    return [];
  }
}

function writeIndex(folder, records) {
  const dir = backupsDir(folder);
  ensureDir(dir);
  ensureDir(path.join(dir, "blobs"));
  fs.writeFileSync(indexFile(folder), `${JSON.stringify({ records }, null, 2)}\n`, "utf8");
}

function deleteBlob(folder, id) {
  const file = blobFile(folder, id);
  if (fs.existsSync(file)) fs.unlinkSync(file);
}

/** 裁剪索引并删除对应 blob */
function trimRecords(folder, records) {
  if (records.length <= MAX_RECORDS) return records;
  const dropped = records.slice(MAX_RECORDS);
  for (const rec of dropped) deleteBlob(folder, rec.id);
  return records.slice(0, MAX_RECORDS);
}

/**
 * 读取即将被 AI 改动的文件当前内容。
 * @param {"project"|"rule"} source
 * @returns {{ existed: boolean, content: string }}
 */
function readCurrentContent(folder, relPath, source) {
  if (source === "rule") {
    try {
      const result = projectRules.readProjectRule(folder, relPath);
      return { existed: true, content: String(result.content ?? "") };
    } catch (e) {
      if (String(e.message || "").includes("不存在")) {
        return { existed: false, content: "" };
      }
      throw e;
    }
  }

  try {
    const result = projectFiles.readProjectFile(folder, relPath);
    return { existed: true, content: result.content };
  } catch (e) {
    if (e.code === "ENOENT") return { existed: false, content: "" };
    throw e;
  }
}

/**
 * AI 写入/删除前快照磁盘当前内容。
 * @param {string} folder 项目 folder
 * @param {string} relPath 项目相对路径或 ai 规则文件名
 * @param {{ source?: "project"|"rule", operation?: string }} [options]
 * @returns {{ id: string, path: string, source: string, existed: boolean, bytes: number, createdAt: string, operation: string }|null}
 */
function snapshotBeforeAiWrite(folder, relPath, options = {}) {
  const rel = String(relPath || "").trim();
  if (!rel) throw new Error("缺少 path");

  const source = options.source === "rule" ? "rule" : "project";
  const operation = String(options.operation || "write");

  const { existed, content } = readCurrentContent(folder, rel, source);
  const bytes = Buffer.byteLength(content, "utf8");
  if (bytes > projectFiles.MAX_READ_BYTES) {
    return null;
  }

  const id = makeBackupId();
  const record = {
    id,
    path: rel.replace(/\\/g, "/"),
    source,
    existed,
    bytes,
    createdAt: new Date().toISOString(),
    operation,
  };

  ensureDir(backupsDir(folder));
  ensureDir(path.join(backupsDir(folder), "blobs"));
  fs.writeFileSync(blobFile(folder, id), content, "utf8");

  const records = trimRecords(folder, [record, ...readIndex(folder)]);
  writeIndex(folder, records);
  return record;
}

/**
 * 列出 AI 写入快照（新→旧）。
 * @param {string} folder
 * @param {{ path?: string, limit?: number }} [options]
 */
function listAiWriteBackups(folder, options = {}) {
  const filterPath = options.path ? String(options.path).replace(/\\/g, "/").trim() : "";
  const limit = Math.min(Math.max(Number(options.limit) || 20, 1), 50);

  let records = readIndex(folder);
  if (filterPath) {
    records = records.filter((r) => r.path === filterPath);
  }

  return {
    backups: records.slice(0, limit).map((r) => ({
      id: r.id,
      path: r.path,
      source: r.source,
      existed: r.existed,
      bytes: r.bytes,
      createdAt: r.createdAt,
      operation: r.operation,
    })),
    total: records.length,
  };
}

function getBackupRecord(folder, backupId) {
  const id = String(backupId || "").trim();
  if (!id) throw new Error("缺少 backupId");
  const record = readIndex(folder).find((r) => r.id === id);
  if (!record) throw new Error(`备份不存在: ${id}`);
  const blob = blobFile(folder, id);
  if (!fs.existsSync(blob)) throw new Error(`备份内容丢失: ${id}`);
  const content = fs.readFileSync(blob, "utf8");
  return { ...record, content };
}

/** 将磁盘文件恢复到快照内容（恢复前会再拍一份当前状态） */
function applyBackupToDisk(folder, record, content) {
  if (record.source === "rule") {
    if (!record.existed) {
      try {
        projectRules.deleteProjectRule(folder, record.path);
      } catch (e) {
        if (!String(e.message || "").includes("不存在")) throw e;
      }
      return;
    }
    projectRules.writeProjectRule(folder, record.path, content);
    return;
  }

  if (!record.existed) {
    try {
      projectFiles.deleteProjectFile(folder, record.path);
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
    return;
  }
  projectFiles.writeProjectFile(folder, record.path, content);
}

/**
 * 按 backupId 恢复文件；恢复前自动快照当前内容。
 */
function restoreAiWriteBackup(folder, backupId) {
  const record = getBackupRecord(folder, backupId);
  snapshotBeforeAiWrite(folder, record.path, {
    source: record.source,
    operation: "before_restore",
  });
  applyBackupToDisk(folder, record, record.content);
  return {
    ok: true,
    backupId: record.id,
    path: record.path,
    source: record.source,
    restoredToExisted: record.existed,
  };
}

module.exports = {
  snapshotBeforeAiWrite,
  listAiWriteBackups,
  restoreAiWriteBackup,
};
