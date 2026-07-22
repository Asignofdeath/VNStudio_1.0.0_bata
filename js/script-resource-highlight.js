/**
 * 剧本编辑器 — 已注册资源名称高亮
 */
(function (global) {
  "use strict";

  const ResourceCore = global.ResourceCore;

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function buildRegistrySets(registry) {
    if (!ResourceCore) {
      return {
        images: new Set(),
        bgm: new Set(),
        se: new Set(),
        sprites: new Set(),
      };
    }
    const reg = ResourceCore.normalizeRegistry(registry);
    const sprites = new Set();
    for (const sp of reg.sprites) {
      sprites.add(`${sp.character}\0${sp.expression}`);
    }
    return {
      images: new Set(reg.images.map((img) => img.name)),
      bgm: new Set(reg.audio.filter((a) => a.kind === "bgm").map((a) => a.name)),
      se: new Set(reg.audio.filter((a) => a.kind === "se").map((a) => a.name)),
      sprites,
    };
  }

  function spritePairKey(char, expr) {
    return `${String(char || "").trim()}\0${String(expr || "").trim()}`;
  }

  function addRange(ranges, start, end, className) {
    if (start < 0 || end <= start || !className) return;
    ranges.push({ start, end, class: className });
  }

  function collectSpriteRanges(line, sets, ranges) {
    // 新语法：— 后第一词为表情；角色段去掉 @点位 / 遗留左右
    const patterns = [
      /^\[立绘出现[：:]\s*(.+)\s*—\s*(\S+)/,
      /^\[立绘(?:切换)?[：:]\s*(.+?)\s*—\s*(\S+)/,
      /^\[Show[：:]\s*(.+)\s*—\s*(\S+)/i,
      /^\[(?:Change\s+)?Sprite[：:]\s*(.+?)\s*—\s*(\S+)/i,
      /^\[立绘表示[：:]\s*(.+)\s*—\s*(\S+)/,
      /^\[立绘変更[：:]\s*(.+?)\s*—\s*(\S+)/,
    ];

    for (const re of patterns) {
      const m = line.match(re);
      if (!m) continue;
      let charRaw = m[1].trim();
      const expr = m[2].trim();
      const atIdx = charRaw.lastIndexOf("@");
      if (atIdx >= 0) charRaw = charRaw.slice(0, atIdx).trim();
      else charRaw = charRaw.replace(/\s+(左|右|left|right)$/i, "").trim();
      if (!sets.sprites.has(spritePairKey(charRaw, expr))) return;

      const charNeedle = m[1];
      const exprNeedle = m[2];
      const charStart = line.indexOf(charNeedle);
      const exprStart = line.lastIndexOf(exprNeedle);
      if (charStart >= 0) addRange(ranges, charStart, charStart + charNeedle.length, "se-res-sprite");
      if (exprStart >= 0) addRange(ranges, exprStart, exprStart + exprNeedle.length, "se-res-sprite");
      return;
    }
  }

  function collectLineRanges(line, sets) {
    const ranges = [];
    const trimmed = line.trim();

    const bg = line.match(/\[背景[：:]([^\]]+)\]/);
    if (bg) {
      const name = bg[1].trim();
      if (sets.images.has(name)) {
        const innerStart = bg.index + bg[0].indexOf(bg[1]);
        addRange(ranges, innerStart, innerStart + bg[1].length, "se-res-bg");
      }
    }

    const imageShow = line.match(/\[图片打开[：:]([^\]]+)\]/);
    if (imageShow) {
      const name = imageShow[1].trim();
      if (sets.images.has(name)) {
        const innerStart = imageShow.index + imageShow[0].indexOf(imageShow[1]);
        addRange(ranges, innerStart, innerStart + imageShow[1].length, "se-res-image");
      }
    }

    const imageHide = line.match(/\[图片关闭[：:]([^\]]+)\]/);
    if (imageHide) {
      const name = imageHide[1].trim();
      if (sets.images.has(name)) {
        const innerStart = imageHide.index + imageHide[0].indexOf(imageHide[1]);
        addRange(ranges, innerStart, innerStart + imageHide[1].length, "se-res-image");
      }
    }

    if (!trimmed.startsWith("[BGM关闭")) {
      const bgm = line.match(/\[BGM[：:]([^\]]+)\]/);
      if (bgm) {
        const name = bgm[1].trim();
        if (sets.bgm.has(name)) {
          const innerStart = bgm.index + bgm[0].indexOf(bgm[1]);
          addRange(ranges, innerStart, innerStart + bgm[1].length, "se-res-bgm");
        }
      }
    }

    if (!trimmed.startsWith("[音效停止")) {
      const se = line.match(/\[音效[：:]([^\]]+)\]/);
      if (se) {
        const name = se[1].trim();
        if (sets.se.has(name)) {
          const innerStart = se.index + se[0].indexOf(se[1]);
          addRange(ranges, innerStart, innerStart + se[1].length, "se-res-se");
        }
      }
    }

    collectSpriteRanges(line, sets, ranges);
    return ranges;
  }

  function mergeRanges(ranges) {
    if (!ranges.length) return [];
    const sorted = [...ranges].sort((a, b) => a.start - b.start || a.end - b.end);
    const out = [sorted[0]];
    for (let i = 1; i < sorted.length; i++) {
      const cur = sorted[i];
      const last = out[out.length - 1];
      if (cur.class === last.class && cur.start <= last.end) {
        last.end = Math.max(last.end, cur.end);
      } else {
        out.push(cur);
      }
    }
    return out;
  }

  function buildHtmlFromRanges(line, ranges) {
    const merged = mergeRanges(ranges);
    if (!merged.length) return escapeHtml(line);

    let html = "";
    let pos = 0;
    for (const r of merged) {
      html += escapeHtml(line.slice(pos, r.start));
      html += `<span class="${r.class}">${escapeHtml(line.slice(r.start, r.end))}</span>`;
      pos = r.end;
    }
    html += escapeHtml(line.slice(pos));
    return html;
  }

  function highlightText(text, sets) {
    if (!text) return "";
    const lines = String(text).split("\n");
    return lines
      .map((line) => {
        const ranges = collectLineRanges(line, sets);
        return buildHtmlFromRanges(line, ranges);
      })
      .join("\n");
  }

  function createResourceHighlighter({ editor, highlightEl, getRegistry }) {
    let sets = buildRegistrySets(null);

    async function refreshRegistry() {
      try {
        const registry = typeof getRegistry === "function" ? await getRegistry() : null;
        sets = buildRegistrySets(registry);
      } catch {
        sets = buildRegistrySets(null);
      }
    }

    function update(text) {
      if (!highlightEl || !editor) return;
      const src = text != null ? text : editor.value;
      highlightEl.innerHTML = highlightText(src, sets) + "\n";
      syncScroll();
    }

    function syncScroll() {
      if (!highlightEl || !editor) return;
      highlightEl.scrollTop = editor.scrollTop;
      highlightEl.scrollLeft = editor.scrollLeft;
    }

    return {
      refreshRegistry,
      update,
      syncScroll,
    };
  }

  global.ScriptResourceHighlight = {
    buildRegistrySets,
    highlightText,
    createResourceHighlighter,
  };
})(typeof window !== "undefined" ? window : globalThis);
