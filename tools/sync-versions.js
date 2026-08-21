#!/usr/bin/env node
/* VN Studio — 资源引用版本同步（sync-versions）
 *
 * 作用：扫描根目录所有 *.html，对引用的本地 js/css 按文件内容计算 8 位 md5 哈希，
 *      统一改写引用为 ?v=<hash>：
 *        - 内容变 → 哈希变 → 浏览器缓存自动失效；
 *        - 内容不变 → 哈希不变 → 不产生无谓的缓存刷新；
 *        - 同一文件在所有页面必然同版本号，杜绝各页手工 bump 造成的版本漂移。
 *
 * 用法：
 *   node tools/sync-versions.js           同步改写（幂等，可重复执行）
 *   node tools/sync-versions.js --check   只审计不改动：跨页一致性 / 未哈希引用 / 缺失文件
 *
 * 集成：js/build-locales-bundle.js 打包完成后自动调用（bundle 内容变化时引用自动刷新）。
 * 边界：仅处理 HTML 静态引用（<script src> 与 <link rel="stylesheet">）；
 *      运行时由 JS 动态注入的引用（extension-runtime / entity-behaviour / screen-effect-preview）不在范围内。
 */
"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

/** 外部资源（http(s)://、协议相对 //、data: 等）不处理 */
function isLocal(url) {
  if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(url)) return false;
  if (/^(?:data|blob|mailto|tel):/i.test(url)) return false;
  return true;
}

const hashCache = new Map();

function contentHash(filePath) {
  if (!hashCache.has(filePath)) {
    hashCache.set(
      filePath,
      crypto.createHash("md5").update(fs.readFileSync(filePath)).digest("hex").slice(0, 8)
    );
  }
  return hashCache.get(filePath);
}

function resolveLocal(root, cleanUrl) {
  return path.join(root, ...cleanUrl.split("/"));
}

/** 返回带内容哈希的新引用；文件不存在时返回 null */
function nextVersioned(url, root) {
  const q = url.indexOf("?");
  const clean = q === -1 ? url : url.slice(0, q);
  const filePath = resolveLocal(root, clean);
  if (!fs.existsSync(filePath)) return null;
  const params = q === -1 ? new URLSearchParams() : new URLSearchParams(url.slice(q + 1));
  params.set("v", contentHash(filePath));
  return clean + "?" + params.toString();
}

function listPages(root) {
  return fs
    .readdirSync(root)
    .filter((f) => f.toLowerCase().endsWith(".html"))
    .sort();
}

/** 改写一段 HTML 中的本地 js/css 引用，返回 { html, changed } */
function syncHtml(html, root, onMissing) {
  let changed = 0;

  function process(tag, attr) {
    return tag.replace(new RegExp("(\\s)" + attr + "=(['\"])([^'\"]+)\\2"), (m, ws, quote, url) => {
      if (!isLocal(url)) return m;
      const next = nextVersioned(url, root);
      if (!next) {
        if (onMissing) onMissing(url);
        return m;
      }
      if (next === url) return m;
      changed++;
      return ws + attr + "=" + quote + next + quote;
    });
  }

  html = html.replace(/<script\b[^>]*>/g, (tag) => (/\bsrc=/i.test(tag) ? process(tag, "src") : tag));
  html = html.replace(/<link\b[^>]*>/gi, (tag) => (/rel=(["'])stylesheet\1/i.test(tag) ? process(tag, "href") : tag));
  return { html, changed };
}

/** 同步所有页面的引用版本，返回更新总数 */
function run(rootDir) {
  const root = path.resolve(rootDir || path.join(__dirname, ".."));
  const pages = listPages(root);
  const missing = new Set();
  let total = 0;

  for (const page of pages) {
    const full = path.join(root, page);
    const src = fs.readFileSync(full, "utf8");
    const { html, changed } = syncHtml(src, root, (url) => missing.add(page + " → " + url));
    if (changed > 0) {
      fs.writeFileSync(full, html, "utf8");
      total += changed;
      console.log("  " + page + "（" + changed + " 处）");
    }
  }

  console.log(
    total === 0
      ? "sync-versions: 引用均已是最新，无改动（" + pages.length + " 个页面）"
      : "sync-versions: 共更新 " + total + " 处引用 / " + pages.length + " 个页面"
  );
  if (missing.size) {
    console.warn("sync-versions: 以下引用的本地文件不存在，已保持原样：");
    for (const m of missing) console.warn("  " + m);
  }
  return total;
}

/** 审计模式：只检查不改动。全部通过返回 0，否则返回 1 */
function audit(rootDir) {
  const root = path.resolve(rootDir || path.join(__dirname, ".."));
  const pages = listPages(root);
  const byAsset = new Map();
  const notHashed = [];
  const missing = [];
  const re = /\s(?:src|href)=(["'])([^"']+\.(?:js|css)(?:\?[^"']*)?)\1/gi;

  for (const page of pages) {
    const src = fs.readFileSync(path.join(root, page), "utf8");
    for (const m of src.matchAll(re)) {
      const url = m[2];
      if (!isLocal(url)) continue;
      const clean = url.split("?")[0];
      const query = url.includes("?") ? url.slice(url.indexOf("?") + 1) : "";
      if (!fs.existsSync(resolveLocal(root, clean))) {
        missing.push(page + " → " + url);
        continue;
      }
      if (!/^v=[0-9a-f]{8}$/.test(query)) notHashed.push(page + " → " + url);
      if (!byAsset.has(clean)) byAsset.set(clean, new Set());
      byAsset.get(clean).add(query);
    }
  }

  const inconsistent = [...byAsset].filter(([, versions]) => versions.size > 1);

  console.log("audit: " + pages.length + " 个页面 / " + byAsset.size + " 个本地 js|css 引用");
  console.log(inconsistent.length === 0 ? "  [OK] 跨页版本一致" : "  [!!] 跨页版本不一致 ×" + inconsistent.length);
  inconsistent.forEach(([k, v]) => console.log("       " + k + "：" + [...v].join(" | ")));
  console.log(notHashed.length === 0 ? "  [OK] 所有本地引用均为内容哈希" : "  [!!] 未使用内容哈希 ×" + notHashed.length);
  notHashed.forEach((x) => console.log("       " + x));
  console.log(missing.length === 0 ? "  [OK] 引用文件全部存在" : "  [!!] 引用文件缺失 ×" + missing.length);
  missing.forEach((x) => console.log("       " + x));

  return inconsistent.length === 0 && notHashed.length === 0 && missing.length === 0 ? 0 : 1;
}

if (require.main === module) {
  const arg = process.argv[2];
  if (arg === "--check" || arg === "check") {
    process.exitCode = audit(process.argv[3]);
  } else {
    run(arg);
  }
}

module.exports = { run, audit };
