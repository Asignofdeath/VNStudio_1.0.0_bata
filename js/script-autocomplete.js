/**
 * 剧本编辑器：语法提示栏 + 补全下拉
 */
(function () {
  "use strict";

  function createAutocomplete(editor, options = {}) {
    const hintKind = document.getElementById("syntax-kind");
    const hintText = document.getElementById("syntax-text");
    const hintExample = document.getElementById("syntax-example");
    const acRoot = document.getElementById("autocomplete");
    const acList = document.getElementById("autocomplete-list");

    function isSceneFieldPrefix(before) {
      if (typeof ScriptCommands === "undefined") return /场景|时间/.test(before);
      const locale = ScriptCommands.getActiveLocale();
      const pack = ScriptCommands.getLocalePack(locale);
      const tags = Object.values(pack.scene?.fields || {})
        .flatMap((field) => field.tags || [])
        .filter(Boolean);
      if (!tags.length) return /场景|时间/.test(before);
      const pattern = tags.map((tag) => tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
      return new RegExp(pattern).test(before);
    }

    function editorHint(key, vars) {
      if (typeof ScriptCommands === "undefined") return "";
      return ScriptCommands.getEditorHint(key, vars);
    }

    const state = {
      items: [],
      selected: 0,
      open: false,
      replaceStart: 0,
      replaceEnd: 0,
    };

    function getOptions() {
      return {
        chars: options.getChars?.() || undefined,
        exprs: options.getExprs?.() || undefined,
        scripts: options.getScripts?.() || undefined,
        layers: options.getLayers?.() || undefined,
        uiAnimations: options.getUiAnimations?.() || undefined,
        sceneCameraAnimations: options.getSceneCameraAnimations?.() || undefined,
        screenEffects: options.getScreenEffects?.() || undefined,
      };
    }

    function updateHintBar() {
      const text = editor.value;
      const cursor = editor.selectionStart;
      const ctx = ScriptSyntax.analyzeContext(text, cursor, getOptions());

      hintKind.textContent = ctx.label || editorHint("syntaxLabel");
      hintKind.className = `se-syntax-kind se-syntax-kind--${ctx.status || "info"}`;
      hintText.textContent = ctx.hint || "";

      if (ctx.example) {
        hintExample.textContent = ctx.example;
        hintExample.hidden = false;
      } else if (ctx.template) {
        hintExample.textContent = ctx.template;
        hintExample.hidden = false;
      } else {
        hintExample.hidden = true;
      }
    }

    function getCaretCoords(position) {
      const style = getComputedStyle(editor);
      const mirror = document.createElement("div");
      const props = [
        "fontFamily",
        "fontSize",
        "fontWeight",
        "lineHeight",
        "letterSpacing",
        "paddingTop",
        "paddingRight",
        "paddingBottom",
        "paddingLeft",
        "borderTopWidth",
        "borderRightWidth",
        "borderBottomWidth",
        "borderLeftWidth",
        "boxSizing",
        "whiteSpace",
        "wordWrap",
        "overflowWrap",
        "width",
      ];
      mirror.style.position = "absolute";
      mirror.style.visibility = "hidden";
      mirror.style.whiteSpace = "pre-wrap";
      mirror.style.wordWrap = "break-word";
      mirror.style.overflow = "hidden";
      props.forEach((p) => {
        mirror.style[p] = style[p];
      });

      const text = editor.value.substring(0, position);
      mirror.textContent = text;
      const marker = document.createElement("span");
      marker.textContent = editor.value.substring(position, position + 1) || ".";
      mirror.appendChild(marker);

      document.body.appendChild(mirror);
      const top = marker.offsetTop;
      const left = marker.offsetLeft;
      document.body.removeChild(mirror);

      return { top, left };
    }

    function positionDropdown() {
      const wrap = editor.parentElement;
      if (!wrap) return;

      const coords = getCaretCoords(editor.selectionStart);
      const wrapRect = wrap.getBoundingClientRect();
      const editorRect = editor.getBoundingClientRect();

      const top =
        editorRect.top -
        wrapRect.top +
        coords.top -
        editor.scrollTop +
        parseFloat(getComputedStyle(editor).lineHeight || "20");
      const left = editorRect.left - wrapRect.left + coords.left - editor.scrollLeft;

      acRoot.style.top = `${Math.max(0, top)}px`;
      acRoot.style.left = `${Math.max(44, left)}px`;
    }

    function renderList() {
      acList.innerHTML = "";
      state.items.forEach((item, i) => {
        const li = document.createElement("li");
        li.className = `se-ac-item${i === state.selected ? " active" : ""}`;
        li.dataset.index = String(i);
        li.innerHTML =
          `<span class="se-ac-label">${escapeHtml(item.label)}</span>` +
          `<span class="se-ac-detail">${escapeHtml(item.detail || item.insert)}</span>` +
          (item.hint ? `<span class="se-ac-hint">${escapeHtml(item.hint)}</span>` : "");
        li.addEventListener("mousedown", (e) => {
          e.preventDefault();
          acceptItem(i);
        });
        acList.appendChild(li);
      });
    }

    function escapeHtml(s) {
      return String(s ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
    }

    function close() {
      state.open = false;
      state.items = [];
      state.selected = 0;
      acRoot.hidden = true;
    }

    function open(items) {
      if (!items.length) {
        close();
        return;
      }
      state.items = items;
      state.selected = 0;
      state.open = true;
      acRoot.hidden = false;
      renderList();
      positionDropdown();
    }

    function showCompletions(force) {
      const text = editor.value;
      const cursor = editor.selectionStart;
      const items = ScriptSyntax.getCompletions(text, cursor, getOptions());
      if (!items.length && !force) {
        close();
        return;
      }
      if (items.length) open(items);
    }

    function acceptItem(index) {
      const item = state.items[index];
      if (!item) return;

      const start = item.replaceStart ?? editor.selectionStart;
      const end = item.replaceEnd ?? editor.selectionStart;
      const before = editor.value.slice(0, start);
      const after = editor.value.slice(end);
      editor.value = before + item.insert + after;

      const pos = start + item.insert.length;
      editor.selectionStart = editor.selectionEnd = pos;
      editor.focus();

      close();
      options.onApply?.();
    }

    function acceptSelected() {
      if (!state.open) return false;
      acceptItem(state.selected);
      return true;
    }

    function moveSelection(delta) {
      if (!state.open || !state.items.length) return false;
      state.selected = (state.selected + delta + state.items.length) % state.items.length;
      renderList();
      const active = acList.querySelector(".se-ac-item.active");
      active?.scrollIntoView({ block: "nearest" });
      return true;
    }

    function handleKeydown(e) {
      if (state.open) {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          moveSelection(1);
          return true;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          moveSelection(-1);
          return true;
        }
        if (e.key === "Enter" || e.key === "Tab") {
          e.preventDefault();
          acceptSelected();
          return true;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          close();
          return true;
        }
      }

      if ((e.ctrlKey || e.metaKey) && e.key === " ") {
        e.preventDefault();
        showCompletions(true);
        return true;
      }

      return false;
    }

    function handleInput() {
      updateHintBar();
      const text = editor.value;
      const cursor = editor.selectionStart;
      const { line, col } = ScriptSyntax.getLineAtCursor(text, cursor);
      const before = line.slice(0, col);
      if (before.includes("[") || isSceneFieldPrefix(before) || state.open) {
        showCompletions(false);
      } else {
        close();
      }
    }

    function handleCursorMove() {
      updateHintBar();
      if (state.open) positionDropdown();
    }

    function showErrorHint(errorMsg, lineNo) {
      const badLine = ScriptSyntax.extractErrorLine(errorMsg);
      const ctx = badLine
        ? ScriptSyntax.hintForErrorLine(badLine)
        : {
            hint: editorHint("compileErrorHint"),
            example: null,
          };
      hintKind.textContent = lineNo
        ? editorHint("errorLabelWithLine", { line: lineNo })
        : editorHint("compileErrorLabel");
      hintKind.className = "se-syntax-kind se-syntax-kind--error";
      hintText.textContent = `${errorMsg}${editorHint("errorSuggestSuffix")}${ctx.hint}`;
      if (ctx.example) {
        hintExample.textContent = ctx.example;
        hintExample.hidden = false;
      } else {
        hintExample.hidden = true;
      }
    }

    function bind() {
      editor.addEventListener("input", handleInput);
      editor.addEventListener("click", handleCursorMove);
      editor.addEventListener("keyup", handleCursorMove);
      editor.addEventListener("scroll", () => {
        if (state.open) positionDropdown();
      });
      document.addEventListener("click", (e) => {
        if (!acRoot.contains(e.target) && e.target !== editor) close();
      });
      updateHintBar();
    }

    return {
      bind,
      handleKeydown,
      updateHintBar,
      showErrorHint,
      close,
    };
  }

  window.createScriptAutocomplete = createAutocomplete;
})();
