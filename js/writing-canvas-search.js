/**
 * 自由写作：页面内搜索（Ctrl+F）
 */
(function (global) {
  "use strict";

  const SEARCHABLE_SELECTOR =
    ".we-text-inner, .we-table-cell, .we-mm-node-text";
  const MARK_CLASS = "we-search-mark";
  const ACTIVE_CLASS = "we-search-mark--active";

  let deps = null;
  let barEl = null;
  let inputEl = null;
  let countEl = null;
  let marks = [];
  let activeIndex = -1;
  let lastQuery = "";

  const SEARCH_FALLBACKS = {
    "search.label": "查找",
    "search.placeholder": "搜索当前页正文…",
    "search.prev": "上一个",
    "search.next": "下一个",
    "search.close": "清除",
    "search.noResults": "无匹配",
    "search.count": "{current} / {total}",
  };

  function t(key, vars) {
    if (typeof deps?.t === "function") {
      const text = deps.t(key, vars);
      if (text) return text;
    }
    const raw = SEARCH_FALLBACKS[key] || key;
    if (!vars) return raw;
    return raw.replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? ""));
  }

  function clearMarks() {
    for (const mark of marks) {
      const parent = mark.parentNode;
      if (!parent) continue;
      while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
      parent.removeChild(mark);
      parent.normalize();
    }
    marks = [];
    activeIndex = -1;
  }

  function escapeRegExp(text) {
    return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function collectSearchRoots(preview) {
    if (!preview) return [];
    return Array.from(preview.querySelectorAll(SEARCHABLE_SELECTOR));
  }

  function highlightInTextNode(textNode, query, re) {
    const text = textNode.nodeValue || "";
    if (!text.trim()) return;
    re.lastIndex = 0;
    const hits = [];
    let match = re.exec(text);
    while (match) {
      hits.push({ start: match.index, end: match.index + match[0].length });
      match = re.exec(text);
    }
    if (!hits.length) return;

    const frag = document.createDocumentFragment();
    let cursor = 0;
    for (const hit of hits) {
      if (hit.start > cursor) frag.appendChild(document.createTextNode(text.slice(cursor, hit.start)));
      const mark = document.createElement("mark");
      mark.className = MARK_CLASS;
      mark.textContent = text.slice(hit.start, hit.end);
      frag.appendChild(mark);
      marks.push(mark);
      cursor = hit.end;
    }
    if (cursor < text.length) frag.appendChild(document.createTextNode(text.slice(cursor)));
    textNode.parentNode.replaceChild(frag, textNode);
  }

  function walkTextNodes(root, callback) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue?.trim()) return NodeFilter.FILTER_REJECT;
        if (node.parentElement?.closest(`mark.${MARK_CLASS}`)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    const nodes = [];
    let n = walker.nextNode();
    while (n) {
      nodes.push(n);
      n = walker.nextNode();
    }
    nodes.forEach(callback);
  }

  function runSearch(query) {
    const preview = deps?.preview;
    if (!preview) return;
    clearMarks();
    lastQuery = String(query || "").trim();
    if (!lastQuery) {
      updateCount();
      return;
    }

    const re = new RegExp(escapeRegExp(lastQuery), "gi");
    for (const root of collectSearchRoots(preview)) {
      walkTextNodes(root, (textNode) => highlightInTextNode(textNode, lastQuery, re));
    }

    if (marks.length) activeIndex = 0;
    else activeIndex = -1;
    focusActiveMark();
    updateCount();
  }

  function updateCount() {
    if (!countEl) return;
    if (!lastQuery) {
      countEl.textContent = "";
      return;
    }
    if (!marks.length) {
      countEl.textContent = t("search.noResults");
      return;
    }
    countEl.textContent = t("search.count", { current: activeIndex + 1, total: marks.length });
  }

  function focusActiveMark() {
    marks.forEach((mark, index) => {
      mark.classList.toggle(ACTIVE_CLASS, index === activeIndex);
    });
    const mark = marks[activeIndex];
    if (!mark) return;
    mark.scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" });
  }

  function stepMatch(delta) {
    if (!marks.length) return;
    activeIndex = (activeIndex + delta + marks.length) % marks.length;
    focusActiveMark();
    updateCount();
  }

  function ensureBar() {
    if (barEl) return barEl;
    barEl = document.getElementById("we-search-bar");
    if (!barEl) return null;

    inputEl = barEl.querySelector("#we-search-input");
    countEl = barEl.querySelector("#we-search-count");
    const label = barEl.querySelector(".we-search-label");
    label.textContent = t("search.label");
    label.setAttribute("for", "we-search-input");
    inputEl.placeholder = t("search.placeholder");
    barEl.querySelector('[data-action="prev"]').title = t("search.prev");
    barEl.querySelector('[data-action="next"]').title = t("search.next");
    barEl.querySelector('[data-action="clear"]').title = t("search.close");

    inputEl.addEventListener("input", () => runSearch(inputEl.value));
    inputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        stepMatch(e.shiftKey ? -1 : 1);
      } else if (e.key === "Escape") {
        e.preventDefault();
        clearSearch();
      }
    });
    barEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === "prev") stepMatch(-1);
      else if (action === "next") stepMatch(1);
      else if (action === "clear") clearSearch();
    });

    return barEl;
  }

  function open(initialQuery) {
    ensureBar();
    if (!inputEl) return;
    if (initialQuery != null) inputEl.value = initialQuery;
    inputEl.focus();
    inputEl.select();
    runSearch(inputEl.value);
  }

  function clearSearch() {
    clearMarks();
    lastQuery = "";
    if (inputEl) inputEl.value = "";
    updateCount();
  }

  function close() {
    clearSearch();
  }

  function isOpen() {
    return !!barEl;
  }

  function refreshLabels() {
    if (!barEl) return;
    barEl.querySelector(".we-search-label").textContent = t("search.label");
    if (inputEl) inputEl.placeholder = t("search.placeholder");
    barEl.querySelector('[data-action="prev"]').title = t("search.prev");
    barEl.querySelector('[data-action="next"]').title = t("search.next");
    barEl.querySelector('[data-action="clear"]').title = t("search.close");
    updateCount();
  }

  function onPreviewUpdated() {
    if (!isOpen() || !lastQuery) return;
    runSearch(lastQuery);
  }

  function bindKeydown() {
    if (global._weCanvasSearchKeyBound) return;
    global._weCanvasSearchKeyBound = true;
    document.addEventListener("keydown", (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "f") return;
      if (deps?.isSourceFocused?.()) return;
      e.preventDefault();
      const sel = global.getSelection?.()?.toString?.() || "";
      open(sel.trim() || inputEl?.value || "");
    });
  }

  function init(dependencies) {
    deps = dependencies;
    ensureBar();
    bindKeydown();
  }

  global.WritingCanvasSearch = {
    init,
    open,
    close,
    isOpen,
    refreshLabels,
    onPreviewUpdated,
    runSearch,
  };
})(window);
