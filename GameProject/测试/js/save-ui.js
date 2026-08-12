/**
 * 存档页 UI — 依赖 VNSave + UICore（screens.save）
 * 由 game.js / main.js 注入 onSave / onLoad 回调与 uiConfig
 */
(function (global) {
  "use strict";

  const FALLBACK_PAGE_SIZE = 20;

  function formatSavedAt(iso) {
    if (!iso) return "";
    try {
      const d = new Date(iso);
      const tag =
        typeof global.GameLocale !== "undefined"
          ? global.GameLocale.localeTag()
          : typeof global.VNSettings !== "undefined"
            ? (global.VNSettings.resolveLocale(global.VNSettings.read().locale) === "en"
              ? "en-US"
              : global.VNSettings.read().locale === "ja"
                ? "ja-JP"
                : "zh-CN")
            : "zh-CN";
      return d.toLocaleString(tag, {
        month: "numeric",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return "";
    }
  }

  function formatCopy(template, vars) {
    return String(template || "").replace(/\{(\w+)\}/g, (_, key) => {
      const val = vars?.[key];
      return val == null ? "" : String(val);
    });
  }

  function defaultCopy() {
    if (global.UICore?.DEFAULT_SAVE_RUNTIME_COPY) {
      return { ...global.UICore.DEFAULT_SAVE_RUNTIME_COPY };
    }
    return {
      titleSave: "存档",
      titleLoad: "读档",
      hintSave: "选择槽位保存（已有存档将提示覆盖）。0 号为自动存档，不在此列表。",
      hintLoad: "选择存档读取。0 号为自动存档，请用「继续游戏」。",
      emptySlot: "空",
      slotLabelFallback: "存档",
      overwriteConfirm: "覆盖 {slot} 号存档？",
      savedToast: "已保存到 {slot} 号",
    };
  }

  function resolveCopy(uiConfig) {
    if (uiConfig && global.UICore) {
      const locale =
        typeof global.VNSettings !== "undefined" ? global.VNSettings.read().locale : undefined;
      return global.UICore.getSaveRuntimeCopy(uiConfig, locale);
    }
    return defaultCopy();
  }

  function resolvePageSize(options) {
    if (options.pageSize != null) return options.pageSize;
    if (options.uiConfig && global.UICore) {
      return global.UICore.getSavePageSize(options.uiConfig);
    }
    return FALLBACK_PAGE_SIZE;
  }

  function resolveEmptySlotLabel(uiConfig, copy) {
    if (copy?.emptySlot) return copy.emptySlot;
    if (uiConfig && global.UICore) {
      const fromTemplate = global.UICore.getSaveInternalPreviewText(
        uiConfig,
        "save-slot-template",
        "save-slot-empty",
      );
      if (fromTemplate) return fromTemplate;
    }
    return copy?.emptySlot || "";
  }

  function applySaveUi(screenEl, uiConfig) {
    if (!uiConfig || !global.UICore) return;
    if (typeof global.UICore.applySaveScreenToDocument === "function") {
      global.UICore.applySaveScreenToDocument(document, uiConfig);
    } else {
      global.UICore.applyToDocument(document, uiConfig, { screenId: "save" });
    }
    if (screenEl) screenEl.hidden = true;
  }

  function roleEl(root, role) {
    return root?.querySelector(`[data-internal-role="${role}"]`) || null;
  }

  function setText(el, text) {
    if (el) el.textContent = text;
  }

  function setNavDisabled(screenEl, role, disabled) {
    screenEl.querySelectorAll(`[data-internal-role="${role}"]`).forEach((node) => {
      node.style.opacity = disabled ? "0.35" : "";
      node.style.pointerEvents = disabled ? "none" : "";
      node.dataset.disabled = disabled ? "1" : "0";
    });
  }

  function setInteractiveNavDisabled(screenEl, prefix, disabled) {
    setNavDisabled(screenEl, `${prefix}-hit`, disabled);
    setNavDisabled(screenEl, `${prefix}-deco-bg`, disabled);
    setNavDisabled(screenEl, `${prefix}-deco-label`, disabled);
  }

  function createSaveUI(options = {}) {
    const screenEl = options.screenEl;
    if (!screenEl) throw new Error("SaveUI 需要 screenEl");

    const allowSave = options.allowSave !== false;
    const allowLoad = options.allowLoad !== false;
    const onSave = options.onSave || (() => {});
    const onLoad = options.onLoad || (() => {});
    const onClose = options.onClose || (() => {});

    let uiConfig = options.uiConfig || null;
    let copy = resolveCopy(uiConfig);
    let emptySlotLabel = resolveEmptySlotLabel(uiConfig, copy);

    let mode = "load";
    let pageFrom = 1;
    let toastTimer = null;
    let pageSize = resolvePageSize({ uiConfig, pageSize: options.pageSize });
    let uiApplied = false;

    function gridEl() {
      return document.getElementById("save-slot-grid");
    }

    function templateEl() {
      return document.getElementById("save-slot-template");
    }

    function toastRoot() {
      return document.getElementById("save-toast");
    }

    function queryRole(role) {
      return roleEl(screenEl, role);
    }

    function refreshUiConfig(next) {
      uiConfig = next || null;
      copy = resolveCopy(uiConfig);
      emptySlotLabel = resolveEmptySlotLabel(uiConfig, copy);
      pageSize = resolvePageSize({ uiConfig, pageSize: options.pageSize });
      uiApplied = false;
    }

    function ensureUiApplied() {
      if (!uiConfig || uiApplied) return;
      applySaveUi(screenEl, uiConfig);
      uiApplied = true;
    }

    function showToast(message) {
      if (!message) return;
      setText(queryRole("save-toast-text"), message);
      const toast = toastRoot();
      if (toast) toast.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        if (toast) toast.hidden = true;
      }, 1800);
    }

    function updateSlotButton(btn, item) {
      const noEl = roleEl(btn, "save-slot-no");
      const labelEl = roleEl(btn, "save-slot-label");
      const timeEl = roleEl(btn, "save-slot-time");
      const emptyEl = roleEl(btn, "save-slot-empty");

      setText(noEl, `${item.slot} 号`);
      btn.classList.remove("save-runtime-slot--filled", "save-runtime-slot--empty");
      btn.disabled = false;

      if (item.hasData) {
        btn.classList.add("save-runtime-slot--filled");
        setText(labelEl, item.label || item.chapterId || copy.slotLabelFallback);
        setText(timeEl, formatSavedAt(item.savedAt));
        if (emptyEl) emptyEl.hidden = true;
      } else {
        btn.classList.add("save-runtime-slot--empty");
        setText(labelEl, "");
        setText(timeEl, "");
        if (emptyEl) {
          emptyEl.hidden = false;
          setText(emptyEl, emptySlotLabel);
        }
        if (mode === "load") btn.disabled = true;
      }
    }

    function renderSlotButton(item) {
      const tpl = templateEl();
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "save-runtime-slot";
      btn.dataset.slot = String(item.slot);
      if (tpl) btn.innerHTML = tpl.innerHTML;
      updateSlotButton(btn, item);

      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        handleSlotClick(item);
      });

      return btn;
    }

    function handleSlotClick(item) {
      if (mode === "save") {
        if (item.hasData) {
          const ok = global.confirm(formatCopy(copy.overwriteConfirm, { slot: item.slot }));
          if (!ok) return;
        }
        onSave(item.slot);
        showToast(formatCopy(copy.savedToast, { slot: item.slot }));
        render();
        return;
      }

      if (!item.hasData) return;
      const data = global.VNSave.readSlot(item.slot);
      if (!data) return;
      onLoad(item.slot, data);
    }

    function renderGrid() {
      const grid = gridEl();
      if (!grid) return;
      grid.innerHTML = "";
      const slots = global.VNSave.listSlotRange(pageFrom, pageSize);
      for (const item of slots) {
        grid.appendChild(renderSlotButton(item));
      }
    }

    function render() {
      const pageEnd = pageFrom + pageSize - 1;
      setText(queryRole("save-title"), mode === "save" ? copy.titleSave : copy.titleLoad);
      setText(queryRole("save-page-info"), `${pageFrom}–${pageEnd} 号`);
      setText(queryRole("save-hint-text"), mode === "save" ? copy.hintSave : copy.hintLoad);
      setInteractiveNavDisabled(screenEl, "save-prev", pageFrom <= 1);
      renderGrid();
    }

    function open(newMode) {
      if (newMode === "save" && !allowSave) return;
      if (newMode === "load" && !allowLoad) return;
      ensureUiApplied();
      mode = newMode;
      pageFrom = 1;
      screenEl.hidden = false;
      render();
    }

    function close() {
      screenEl.hidden = true;
      const toast = toastRoot();
      if (toast) toast.hidden = true;
      onClose();
    }

    function isOpen() {
      return !screenEl.hidden;
    }

    screenEl.addEventListener("click", (e) => {
      const target = e.target.closest("[data-internal-role]");
      if (!target || target.dataset.disabled === "1") return;
      const role = target.dataset.internalRole;
      if (role === "save-prev-hit") {
        e.stopPropagation();
        if (pageFrom <= 1) return;
        pageFrom = Math.max(1, pageFrom - pageSize);
        render();
        return;
      }
      if (role === "save-next-hit") {
        e.stopPropagation();
        pageFrom += pageSize;
        render();
        return;
      }
      if (role === "save-close-hit") {
        e.stopPropagation();
        close();
      }
    });

    if (uiConfig) applySaveUi(screenEl, uiConfig);

    return {
      open,
      close,
      isOpen,
      render,
      refreshLocale() {
        refreshUiConfig(uiConfig);
        if (isOpen()) render();
      },
      setUiConfig(next) {
        refreshUiConfig(next);
        if (uiConfig) applySaveUi(screenEl, uiConfig);
      },
    };
  }

  global.SaveUI = {
    GRID_COLS: global.UICore?.SAVE_GRID_COLS ?? 10,
    GRID_ROWS: global.UICore?.SAVE_GRID_ROWS ?? 2,
    PAGE_SIZE: FALLBACK_PAGE_SIZE,
    create: createSaveUI,
  };
})(typeof window !== "undefined" ? window : globalThis);
