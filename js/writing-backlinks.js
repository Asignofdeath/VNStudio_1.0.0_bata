/**
 * 笔记 ↔ 剧本：反向链接扫描
 */
(function (global) {
  "use strict";

  const LINK_BLOCK_RE = /:::link\{([^}]*)\}:::/g;
  const ATTR_RE = /(\w+)="([^"]*)"/g;

  function parseLinkAttrs(raw) {
    const attrs = {};
    let m;
    ATTR_RE.lastIndex = 0;
    while ((m = ATTR_RE.exec(raw)) !== null) {
      attrs[m[1]] = m[2];
    }
    return attrs;
  }

  function scanChapterText(text, scriptName) {
    if (!text || !scriptName) return [];
    const mentions = [];
    let match;
    LINK_BLOCK_RE.lastIndex = 0;
    while ((match = LINK_BLOCK_RE.exec(text)) !== null) {
      const attrs = parseLinkAttrs(match[1]);
      const url = attrs.url || "";
      const internal = global.WritingEmbed?.parseWritingLinkUrl?.(url);
      if (!internal || internal.kind !== "script") continue;
      if (internal.script !== scriptName) continue;
      mentions.push({
        linkId: attrs.id || "",
        title: attrs.title || "",
        scriptLine: internal.line > 0 ? internal.line : null,
        x: Number(attrs.x) || 0,
        y: Number(attrs.y) || 0,
      });
    }
    return mentions;
  }

  async function findScriptMentions(folder, scriptName) {
    const all = await findAllScriptMentions(folder);
    const entry = all[scriptName];
    if (!entry) return [];
    const out = [...entry.file];
    for (const line of Object.keys(entry.lines)) {
      out.push(...entry.lines[line]);
    }
    return out;
  }

  function scanChapterForAllScripts(text) {
    if (!text) return [];
    const hits = [];
    let match;
    LINK_BLOCK_RE.lastIndex = 0;
    while ((match = LINK_BLOCK_RE.exec(text)) !== null) {
      const attrs = parseLinkAttrs(match[1]);
      const url = attrs.url || "";
      const internal = global.WritingEmbed?.parseWritingLinkUrl?.(url);
      if (!internal || internal.kind !== "script" || !internal.script) continue;
      hits.push({
        script: internal.script,
        linkId: attrs.id || "",
        title: attrs.title || "",
        scriptLine: internal.line > 0 ? internal.line : null,
        x: Number(attrs.x) || 0,
        y: Number(attrs.y) || 0,
      });
    }
    return hits;
  }

  function emptyScriptMentions() {
    return { file: [], lines: {} };
  }

  async function findAllScriptMentions(folder) {
    if (!folder || typeof ProjectLoader === "undefined") return {};
    const overview = await ProjectLoader.getWritingOverview(folder);
    const books = overview.index?.books || [];
    const index = {};

    for (const bookMeta of books) {
      let book = bookMeta;
      if (!book.chapters?.length) {
        try {
          const data = await ProjectLoader.getWritingOverview(folder, book.id);
          book = data.book || bookMeta;
        } catch {
          continue;
        }
      }
      for (const ch of book.chapters || []) {
        let text = "";
        try {
          const src = await ProjectLoader.getChapterSource(folder, book.id, ch.id);
          text = src.exists ? src.text : "";
        } catch {
          continue;
        }
        const hits = scanChapterForAllScripts(text);
        for (const hit of hits) {
          if (!index[hit.script]) index[hit.script] = emptyScriptMentions();
          const entry = {
            bookId: book.id,
            bookTitle: book.title || "",
            chapterId: ch.id,
            chapterTitle: ch.title || "",
            linkId: hit.linkId,
            title: hit.title,
            scriptLine: hit.scriptLine,
            x: hit.x,
            y: hit.y,
          };
          if (hit.scriptLine > 0) {
            if (!index[hit.script].lines[hit.scriptLine]) {
              index[hit.script].lines[hit.scriptLine] = [];
            }
            index[hit.script].lines[hit.scriptLine].push(entry);
          } else {
            index[hit.script].file.push(entry);
          }
        }
      }
    }
    return index;
  }

  function buildMentionUrl(gameId, mention) {
    const q = new URLSearchParams();
    q.set("game", gameId);
    q.set("book", mention.bookId);
    q.set("chapter", mention.chapterId);
    if (Number.isFinite(mention.x)) q.set("scrollX", String(Math.round(mention.x)));
    if (Number.isFinite(mention.y)) q.set("scrollY", String(Math.round(mention.y)));
    if (mention.linkId) q.set("highlight", mention.linkId);
    return `writing-editor.html?${q.toString()}`;
  }

  global.WritingBacklinks = {
    scanChapterText,
    scanChapterForAllScripts,
    findScriptMentions,
    findAllScriptMentions,
    buildMentionUrl,
  };
})(window);
