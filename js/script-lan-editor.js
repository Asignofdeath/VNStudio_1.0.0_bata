/**
 * 剧本编辑器 — 译本内联编辑（主本布局 + 可译段高亮）
 */
(function (global) {
  "use strict";

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function displayTextForSite(site, entries) {
    const ref = site.ref;
    const saved = entries.get(ref);
    if (saved != null && String(saved).trim() !== "") return saved;
    return String(site.default ?? "");
  }

  function buildLineSegments(line, sitesOnLine, entries) {
    const ranges = sitesOnLine
      .filter((site) => site.range && !site.invalid)
      .map((site) => ({
        start: site.range.start,
        end: site.range.end,
        ref: site.ref,
        text: displayTextForSite(site, entries),
      }))
      .sort((a, b) => a.start - b.start);

    if (!ranges.length) return [{ type: "ro", text: line }];

    const parts = [];
    let pos = 0;
    for (const range of ranges) {
      if (range.start > pos) {
        parts.push({ type: "ro", text: line.slice(pos, range.start) });
      }
      parts.push({ type: "ed", text: range.text, ref: range.ref });
      pos = Math.max(pos, range.end);
    }
    if (pos < line.length) {
      parts.push({ type: "ro", text: line.slice(pos) });
    }
    return parts;
  }

  function renderLineHtml(line, sitesOnLine, entries) {
    return buildLineSegments(line, sitesOnLine, entries)
      .map((part) => {
        if (part.type === "ro") return escapeHtml(part.text);
        return `<span class="se-lan-editable" contenteditable="true" spellcheck="false" data-ref="${escapeHtml(part.ref)}">${escapeHtml(part.text)}</span>`;
      })
      .join("");
  }

  function createLanEditor({ surfaceEl }) {
    let masterText = "";
    let ranges = [];
    let entries = new Map();
    let onChange = null;
    let bound = false;

    function groupSitesByLine() {
      const map = new Map();
      for (const site of ranges) {
        if (site.invalid || !site.range) continue;
        const ln = site.line;
        if (!map.has(ln)) map.set(ln, []);
        map.get(ln).push(site);
      }
      for (const list of map.values()) {
        list.sort((a, b) => a.range.start - b.range.start);
      }
      return map;
    }

    function collectEntriesFromDom() {
      const out = new Map(entries);
      if (!surfaceEl) return out;
      surfaceEl.querySelectorAll(".se-lan-editable").forEach((el) => {
        const ref = el.dataset.ref;
        if (!ref) return;
        out.set(ref, el.textContent ?? "");
      });
      return out;
    }

    function bindEditableEvents() {
      if (!surfaceEl || bound) return;
      bound = true;
      surfaceEl.addEventListener("input", (event) => {
        if (!event.target.closest(".se-lan-editable")) return;
        entries = collectEntriesFromDom();
        onChange?.();
      });
      surfaceEl.addEventListener("keydown", (event) => {
        if (!event.target.closest(".se-lan-editable")) {
          event.preventDefault();
        }
      });
      surfaceEl.addEventListener("paste", (event) => {
        const editable = event.target.closest(".se-lan-editable");
        if (!editable) {
          event.preventDefault();
          return;
        }
        event.preventDefault();
        const text = event.clipboardData?.getData("text/plain") ?? "";
        document.execCommand("insertText", false, text);
      });
    }

    function render() {
      if (!surfaceEl) return;
      const lines = masterText.split("\n");
      const byLine = groupSitesByLine();
      surfaceEl.innerHTML = lines
        .map((line, index) => {
          const lineNo = index + 1;
          const lineSites = byLine.get(lineNo) || [];
          const inner = renderLineHtml(line, lineSites, entries);
          return `<div class="se-lan-line" data-line="${lineNo}">${inner || "<br>"}</div>`;
        })
        .join("");
      bindEditableEvents();
    }

    function setContent({ master, rangeList, entryMap }) {
      masterText = String(master ?? "");
      ranges = Array.isArray(rangeList) ? rangeList : [];
      entries =
        entryMap instanceof Map ? new Map(entryMap) : new Map(Object.entries(entryMap || {}));
      render();
    }

    function getEntries() {
      return collectEntriesFromDom();
    }

    function getMasterText() {
      return masterText;
    }

    function setOnChange(fn) {
      onChange = typeof fn === "function" ? fn : null;
    }

    return {
      setContent,
      render,
      getEntries,
      getMasterText,
      setOnChange,
    };
  }

  global.ScriptLanEditor = {
    createLanEditor,
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
