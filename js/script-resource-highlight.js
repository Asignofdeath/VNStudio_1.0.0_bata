/**
 * 剧本编辑器 — 已注册资源名称高亮
 * 与 ResourceCore / 编译器约定对齐：
 * - [背景] → backgroundGroups（兼容旧 images）
 * - 名称在 `—` 参数之前
 * - 指令标签走 ScriptCommands.collectCommandTags（全 locale）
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

  function escapeRegex(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function commandTags(compileType, fallback) {
    const SC = global.ScriptCommands;
    if (SC && typeof SC.collectCommandTags === "function") {
      try {
        const tags = SC.collectCommandTags(compileType);
        if (Array.isArray(tags) && tags.length) return tags;
      } catch {
        /* ignore */
      }
    }
    return fallback;
  }

  /** 长标签优先，避免 BGM 吃掉 BGM关闭 / 音效 吃掉 音效停止 */
  function tagAlternation(tags) {
    return [...tags]
      .filter(Boolean)
      .sort((a, b) => b.length - a.length || a.localeCompare(b))
      .map(escapeRegex)
      .join("|");
  }

  function buildRegistrySets(registry) {
    if (!ResourceCore) {
      return {
        images: new Set(),
        backgroundGroups: new Set(),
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
      backgroundGroups: new Set((reg.backgroundGroups || []).map((g) => g.name)),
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

  /** 与 compile parseBg / parseImageShowHide 一致：取 `—` 前名称 */
  function nameSpanInBody(body) {
    const raw = String(body ?? "");
    const dashIndex = raw.search(/\s*—\s*/);
    const namePart = dashIndex >= 0 ? raw.slice(0, dashIndex) : raw;
    const name = namePart.trim();
    if (!name) return null;
    const lead = namePart.length - namePart.trimStart().length;
    return {
      name,
      startInBody: lead,
      endInBody: lead + name.length,
    };
  }

  function matchTaggedArg(line, tags) {
    if (!tags.length) return null;
    const alt = tagAlternation(tags);
    if (!alt) return null;
    const re = new RegExp(`\\[(?:${alt})[：:]([^\\]]*)\\]`);
    return line.match(re);
  }

  function isTaggedCommand(trimmed, tags) {
    for (const tag of tags) {
      if (!tag) continue;
      if (trimmed === `[${tag}]` || trimmed.startsWith(`[${tag}]`)) return true;
      if (trimmed.startsWith(`[${tag}：`) || trimmed.startsWith(`[${tag}:`)) return true;
    }
    return false;
  }

  function tryHighlightNamedArg(line, tags, nameSet, className, ranges) {
    const m = matchTaggedArg(line, tags);
    if (!m) return;
    const span = nameSpanInBody(m[1]);
    if (!span || !nameSet.has(span.name)) return;
    const bodyStart = m.index + m[0].indexOf(m[1]);
    addRange(ranges, bodyStart + span.startInBody, bodyStart + span.endInBody, className);
  }

  function collectSpriteRanges(line, sets, ranges) {
    const showTags = commandTags("spriteShow", ["立绘出现", "Show", "立绘表示"]);
    const changeTags = commandTags("spriteChange", [
      "立绘切换",
      "立绘",
      "Change Sprite",
      "Sprite",
      "立绘変更",
    ]);
    const tags = [...showTags, ...changeTags];
    const alt = tagAlternation(tags);
    if (!alt) return;

    // 表情取 — 后首个 token，且不可吞掉行尾 ]
    const re = new RegExp(`^\\[(?:${alt})[：:]\\s*(.+?)\\s*—\\s*([^\\s\\]]+)`);
    const m = line.match(re);
    if (!m) return;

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
  }

  function collectLineRanges(line, sets) {
    const ranges = [];
    const trimmed = line.trim();

    const bgTags = commandTags("bg", ["背景", "Background"]);
    const imageShowTags = commandTags("imageShow", ["图片打开", "Show Image"]);
    const imageHideTags = commandTags("imageHide", ["图片关闭", "Hide Image"]);
    const bgmTags = commandTags("bgm", ["BGM"]);
    const bgmStopTags = commandTags("bgmStop", ["BGM关闭", "BGM停止", "Stop BGM", "BGM Stop"]);
    const seTags = commandTags("se", ["音效", "効果音", "SE", "Sound Effect"]);
    const seStopTags = commandTags("seStop", ["音效停止", "効果音停止", "Stop SE"]);

    const bgNames = new Set([
      ...(sets.backgroundGroups || []),
      ...(sets.images || []),
    ]);
    tryHighlightNamedArg(line, bgTags, bgNames, "se-res-bg", ranges);
    tryHighlightNamedArg(line, imageShowTags, sets.images, "se-res-image", ranges);
    tryHighlightNamedArg(line, imageHideTags, sets.images, "se-res-image", ranges);

    if (!isTaggedCommand(trimmed, bgmStopTags)) {
      tryHighlightNamedArg(line, bgmTags, sets.bgm, "se-res-bgm", ranges);
    }
    if (!isTaggedCommand(trimmed, seStopTags)) {
      tryHighlightNamedArg(line, seTags, sets.se, "se-res-se", ranges);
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
