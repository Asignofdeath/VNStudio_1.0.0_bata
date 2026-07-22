/**
 * 自由写作：画布文本格式（字号、颜色、加粗、倾斜、删除线）
 * 支持对选区应用格式，并从选区同步工具栏状态。
 */
(function (global) {
  "use strict";

  const EDITABLE_SELECTOR =
    '.we-text-inner[contenteditable="true"], .we-table-cell[contenteditable="true"], .we-mm-node-text[contenteditable="true"]';

  const DEFAULT_COLOR = "#e0ddd6";
  const DEFAULT_SIZE = 14;
  const FONT_SIZES = [12, 14, 16, 18, 20, 24, 28, 32];

  const ALLOWED_TAGS = new Set([
    "P",
    "DIV",
    "BR",
    "STRONG",
    "B",
    "EM",
    "I",
    "S",
    "STRIKE",
    "DEL",
    "SPAN",
  ]);

  const ALLOWED_STYLES = new Set(["color", "font-size", "font-weight", "font-style", "text-decoration"]);

  let globalTyping = {
    fontSize: DEFAULT_SIZE,
    color: DEFAULT_COLOR,
    bold: false,
    italic: false,
    strike: false,
  };

  const pendingTyping = new WeakMap();
  let toolbarEls = null;
  let onFormatChange = () => {};
  let savedRange = null;
  let previewEl = null;

  function isEditable(el) {
    return !!el?.matches?.(EDITABLE_SELECTOR);
  }

  function getActiveEditable() {
    const el = document.activeElement;
    return isEditable(el) ? el : null;
  }

  function nodeToElement(node) {
    if (!node) return null;
    if (node.nodeType === Node.ELEMENT_NODE) return node;
    return node.parentElement;
  }

  function editableFromNode(node) {
    const el = nodeToElement(node);
    return el?.closest?.(".we-text-inner, .we-table-cell, .we-mm-node-text") || null;
  }

  function captureSelectionRange() {
    const sel = window.getSelection();
    if (!sel?.rangeCount) {
      savedRange = null;
      return;
    }
    const range = sel.getRangeAt(0);
    if (range.collapsed) {
      savedRange = null;
      return;
    }
    savedRange = range.cloneRange();
  }

  function restoreSelectionRange() {
    if (!savedRange) return false;
    const sel = window.getSelection();
    if (!sel) return false;
    sel.removeAllRanges();
    sel.addRange(savedRange);
    return true;
  }

  function resolveEditable() {
    const active = getActiveEditable();
    if (active) return active;
    restoreSelectionRange();
    const sel = window.getSelection();
    if (!sel?.rangeCount) return null;
    return editableFromNode(sel.getRangeAt(0).commonAncestorContainer);
  }

  function selectionInEditable(editable) {
    const sel = window.getSelection();
    if (!sel?.rangeCount || sel.isCollapsed || !editable) return false;
    return editable.contains(sel.getRangeAt(0).commonAncestorContainer);
  }

  function rgbToHex(rgb) {
    if (!rgb) return DEFAULT_COLOR;
    const s = String(rgb).trim().toLowerCase();
    if (s.startsWith("#")) return s.length === 4 ? expandHex(s) : s;
    const m = s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    if (!m) return DEFAULT_COLOR;
    const h = (n) => Number(n).toString(16).padStart(2, "0");
    return `#${h(m[1])}${h(m[2])}${h(m[3])}`;
  }

  function expandHex(hex) {
    return `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`;
  }

  function parsePx(value, fallback) {
    const n = parseFloat(String(value || "").replace(/px$/i, ""));
    return Number.isFinite(n) ? Math.round(n) : fallback;
  }

  function nearestFontSize(px) {
    let best = FONT_SIZES[0];
    let diff = Math.abs(px - best);
    for (const size of FONT_SIZES) {
      const d = Math.abs(px - size);
      if (d < diff) {
        best = size;
        diff = d;
      }
    }
    return best;
  }

  function getPendingTyping(editable) {
    return pendingTyping.get(editable) || {};
  }

  function setPendingTyping(editable, patch) {
    pendingTyping.set(editable, { ...getPendingTyping(editable), ...patch });
  }

  function cleanTypingMarkers(root) {
    root?.querySelectorAll('[data-we-typing="1"]').forEach((span) => {
      const text = (span.textContent || "").replace(/\u200B/g, "");
      if (!text.trim()) span.remove();
      else delete span.dataset.weTyping;
    });
  }

  function ensureTypingSpan(editable) {
    const pending = { ...globalTyping, ...getPendingTyping(editable) };
    const sel = window.getSelection();
    if (!sel?.rangeCount) return;
    const range = sel.getRangeAt(0);
    if (!editable.contains(range.commonAncestorContainer) || !sel.isCollapsed) return;

    cleanTypingMarkers(editable);

    const span = document.createElement("span");
    span.dataset.weTyping = "1";
    span.style.fontSize = `${pending.fontSize || DEFAULT_SIZE}px`;
    span.style.color = pending.color || DEFAULT_COLOR;
    if (pending.bold) span.style.fontWeight = "bold";
    if (pending.italic) span.style.fontStyle = "italic";
    if (pending.strike) span.style.textDecoration = "line-through";
    span.appendChild(document.createTextNode("\u200B"));
    range.insertNode(span);
    const nr = document.createRange();
    nr.setStart(span.firstChild, 1);
    nr.collapse(true);
    sel.removeAllRanges();
    sel.addRange(nr);
  }

  function wrapSelectionWithSpan(styleText) {
    restoreSelectionRange();
    const sel = window.getSelection();
    if (!sel?.rangeCount || sel.isCollapsed) return false;
    const range = sel.getRangeAt(0);
    const span = document.createElement("span");
    span.setAttribute("style", styleText);
    try {
      range.surroundContents(span);
    } catch (_) {
      const extracted = range.extractContents();
      span.appendChild(extracted);
      range.insertNode(span);
    }
    const next = document.createRange();
    next.selectNodeContents(span);
    sel.removeAllRanges();
    sel.addRange(next);
    savedRange = next.cloneRange();
    return true;
  }

  function readFormatFromNode(node, editable) {
    let el = nodeToElement(node);
    if (!el) return { ...globalTyping };
    if (!editable.contains(el)) el = editable;
    const target = el.closest("span[style], strong, b, em, i, s, strike, del") || el;
    const computed = window.getComputedStyle(target);
    return {
      fontSize: nearestFontSize(parsePx(computed.fontSize, globalTyping.fontSize)),
      color: rgbToHex(computed.color),
      bold: computed.fontWeight === "bold" || Number(computed.fontWeight) >= 600,
      italic: computed.fontStyle === "italic",
      strike: String(computed.textDecoration || "").includes("line-through"),
    };
  }

  function syncToolbarFromContext(editable) {
    const sel = window.getSelection();
    if (!editable || !sel?.rangeCount) return;
    const fmt = readFormatFromNode(
      sel.isCollapsed ? sel.anchorNode : sel.getRangeAt(0).commonAncestorContainer,
      editable,
    );
    globalTyping = { ...fmt };
    syncToolbar();
  }

  function applyFontSizePx(px, editable) {
    const size = nearestFontSize(Number(px) || DEFAULT_SIZE);
    globalTyping.fontSize = size;

    if (editable) {
      editable.focus();
      restoreSelectionRange();
      document.execCommand("styleWithCSS", false, "true");
      if (selectionInEditable(editable)) {
        wrapSelectionWithSpan(`font-size:${size}px`);
        onFormatChange();
      } else {
        setPendingTyping(editable, { fontSize: size });
        ensureTypingSpan(editable);
        onFormatChange();
      }
    }
    syncToolbar();
  }

  function applyColor(color, editable) {
    const hex = rgbToHex(color);
    globalTyping.color = hex;

    if (editable) {
      editable.focus();
      restoreSelectionRange();
      document.execCommand("styleWithCSS", false, "true");
      if (selectionInEditable(editable)) {
        wrapSelectionWithSpan(`color:${hex}`);
        onFormatChange();
      } else {
        document.execCommand("foreColor", false, hex);
        setPendingTyping(editable, { color: hex });
        ensureTypingSpan(editable);
        onFormatChange();
      }
    }
    syncToolbar();
  }

  function applyToggle(cmd, key, editable) {
    if (editable) {
      editable.focus();
      restoreSelectionRange();
      document.execCommand("styleWithCSS", false, "true");
      if (selectionInEditable(editable)) {
        document.execCommand(cmd, false, null);
        onFormatChange();
        syncToolbarFromContext(editable);
        return;
      }
      globalTyping[key] = !globalTyping[key];
      setPendingTyping(editable, { [key]: globalTyping[key] });
      ensureTypingSpan(editable);
      onFormatChange();
    } else {
      globalTyping[key] = !globalTyping[key];
    }
    syncToolbar();
  }

  function applyFormat(key, value) {
    const editable = resolveEditable();
    if (key === "fontSize") applyFontSizePx(value, editable);
    else if (key === "color") applyColor(value, editable);
    else if (key === "bold") applyToggle("bold", "bold", editable);
    else if (key === "italic") applyToggle("italic", "italic", editable);
    else if (key === "strike") applyToggle("strikeThrough", "strike", editable);
  }

  function syncToolbar() {
    if (!toolbarEls) return;
    toolbarEls.fontSize.value = String(globalTyping.fontSize);
    toolbarEls.color.value = globalTyping.color;
    toolbarEls.bold.classList.toggle("is-active", !!globalTyping.bold);
    toolbarEls.italic.classList.toggle("is-active", !!globalTyping.italic);
    toolbarEls.strike.classList.toggle("is-active", !!globalTyping.strike);
  }

  function sanitizeStyle(styleText) {
    const out = [];
    for (const part of String(styleText || "").split(";")) {
      const idx = part.indexOf(":");
      if (idx === -1) continue;
      const prop = part.slice(0, idx).trim().toLowerCase();
      const val = part.slice(idx + 1).trim();
      if (!ALLOWED_STYLES.has(prop) || !val) continue;
      if (prop === "color") out.push(`color:${rgbToHex(val)}`);
      else if (prop === "font-size") out.push(`font-size:${parsePx(val, DEFAULT_SIZE)}px`);
      else if (prop === "font-weight" && (val === "bold" || Number(val) >= 600)) out.push("font-weight:bold");
      else if (prop === "font-style" && val === "italic") out.push("font-style:italic");
      else if (prop === "text-decoration" && val.includes("line-through")) {
        out.push("text-decoration:line-through");
      }
    }
    return out.join(";");
  }

  function sanitizeNode(node) {
    if (node.nodeType === Node.TEXT_NODE) return;
    if (node.nodeType !== Node.ELEMENT_NODE) {
      node.remove();
      return;
    }
    const tag = node.tagName;
    if (!ALLOWED_TAGS.has(tag)) {
      const parent = node.parentNode;
      while (node.firstChild) parent.insertBefore(node.firstChild, node);
      parent.removeChild(node);
      return;
    }
    if (tag === "SPAN") {
      const style = sanitizeStyle(node.getAttribute("style"));
      if (style) node.setAttribute("style", style);
      else node.removeAttribute("style");
      if (!style && !node.attributes.length && node.parentNode) {
        const parent = node.parentNode;
        while (node.firstChild) parent.insertBefore(node.firstChild, node);
        parent.removeChild(node);
        return;
      }
    } else {
      [...node.attributes].forEach((attr) => node.removeAttribute(attr.name));
    }
    [...node.childNodes].forEach(sanitizeNode);
  }

  function sanitizeHtml(html) {
    const tpl = document.createElement("template");
    tpl.innerHTML = String(html ?? "");
    [...tpl.content.childNodes].forEach(sanitizeNode);
    return tpl.innerHTML.replace(/\u200B/g, "").trim();
  }

  function looksLikeHtml(text) {
    return /<[a-z][\s\S]*>/i.test(String(text || ""));
  }

  function serializeEditableHtml(html) {
    const clean = sanitizeHtml(html);
    if (!clean || clean === "<br>") return "";
    return clean;
  }

  function renderRichContent(content, fallbackHtml) {
    const raw = String(content ?? "");
    if (!raw.trim()) return fallbackHtml || "<p><br></p>";
    if (looksLikeHtml(raw)) return sanitizeHtml(raw) || fallbackHtml || "<p><br></p>";
    return null;
  }

  function bindToolbar(els, changeCb) {
    toolbarEls = els;
    onFormatChange = changeCb || (() => {});

    els.toolbar?.addEventListener("mousedown", (e) => {
      if (e.target.closest("button, select, input")) e.preventDefault();
    });

    els.fontSize?.addEventListener("change", () => {
      applyFormat("fontSize", els.fontSize.value);
    });
    els.color?.addEventListener("input", () => {
      applyFormat("color", els.color.value);
    });
    els.bold?.addEventListener("click", () => applyFormat("bold"));
    els.italic?.addEventListener("click", () => applyFormat("italic"));
    els.strike?.addEventListener("click", () => applyFormat("strike"));

    syncToolbar();
  }

  function bindPreview(preview, changeCb) {
    previewEl = preview;
    onFormatChange = changeCb || onFormatChange;

    preview.addEventListener("mouseup", () => captureSelectionRange());
    preview.addEventListener("keyup", () => captureSelectionRange());
    document.addEventListener("selectionchange", () => {
      const editable = resolveEditable();
      if (!editable || !previewEl?.contains(editable)) return;
      if (selectionInEditable(editable) || getActiveEditable() === editable) {
        syncToolbarFromContext(editable);
      }
    });

    preview.addEventListener("focusin", (e) => {
      if (!isEditable(e.target)) return;
      pendingTyping.set(e.target, { ...globalTyping });
      ensureTypingSpan(e.target);
      syncToolbarFromContext(e.target);
    });
    preview.addEventListener("focusout", (e) => {
      if (isEditable(e.target)) cleanTypingMarkers(e.target);
    });
    preview.addEventListener("input", (e) => {
      if (!isEditable(e.target)) return;
      cleanTypingMarkers(e.target);
      onFormatChange();
    });
  }

  function seedTypingOnFocus(editable) {
    if (!isEditable(editable)) return;
    pendingTyping.set(editable, { ...globalTyping });
    ensureTypingSpan(editable);
  }

  global.WritingFormat = {
    FONT_SIZES,
    DEFAULT_COLOR,
    DEFAULT_SIZE,
    EDITABLE_SELECTOR,
    isEditable,
    getActiveEditable,
    bindToolbar,
    bindPreview,
    syncToolbar,
    applyFormat,
    sanitizeHtml,
    serializeEditableHtml,
    renderRichContent,
    looksLikeHtml,
    seedTypingOnFocus,
    rgbToHex,
  };
})(window);
