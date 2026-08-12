/**
 * Studio 工作模块顶部标签导航（10 个编辑界面互跳）
 * 依赖：可选 StudioLocale；页面 URL 带 ?game=
 */
(function (global) {
  "use strict";

  const MODULES = [
    { id: "scripts", page: "script-editor.html", labelKey: "moduleTabs.scripts" },
    { id: "writing", page: "writing-editor.html", labelKey: "moduleTabs.writing" },
    { id: "flow", page: "flow.html", labelKey: "moduleTabs.flow" },
    { id: "resources", page: "resources-panel.html", labelKey: "moduleTabs.resources" },
    { id: "ui", page: "ui-editor.html", labelKey: "moduleTabs.ui" },
    { id: "animation", page: "animation-editor.html", labelKey: "moduleTabs.animation" },
    { id: "screenEffect", page: "screen-effect-editor.html", labelKey: "moduleTabs.screenEffect" },
    { id: "variables", page: "variables-panel.html", labelKey: "moduleTabs.variables" },
    { id: "playExt", page: "play-panel.html", labelKey: "moduleTabs.playExt" },
    { id: "aiChat", page: "ai-chat.html", labelKey: "moduleTabs.aiChat" },
  ];

  const PAGE_TO_ID = {
    "script-editor.html": "scripts",
    "writing-editor.html": "writing",
    "flow.html": "flow",
    "resources-panel.html": "resources",
    "ui-editor.html": "ui",
    "animation-editor.html": "animation",
    "screen-effect-editor.html": "screenEffect",
    "variables-panel.html": "variables",
    "play-panel.html": "playExt",
    "ai-chat.html": "aiChat",
  };

  const FALLBACK = {
    "moduleTabs.aria": "模块导航",
    "moduleTabs.leaveConfirm": "有未保存的更改，确定离开当前页面？",
    "moduleTabs.scripts": "剧本",
    "moduleTabs.writing": "写作",
    "moduleTabs.flow": "导图",
    "moduleTabs.resources": "资源",
    "moduleTabs.ui": "界面",
    "moduleTabs.animation": "动画",
    "moduleTabs.screenEffect": "效果",
    "moduleTabs.variables": "变量",
    "moduleTabs.playExt": "玩法",
    "moduleTabs.aiChat": "AI",
  };

  const APP_SELECTORS = [
    ".se-app",
    ".we-app",
    ".flow-app",
    ".rp-app",
    ".ue-app",
    ".ae-app",
    ".vp-app",
    ".pp-app",
    ".ac-app",
  ].join(", ");

  let unsavedChecker = null;
  let mounted = false;

  function t(key) {
    if (global.StudioLocale && typeof global.StudioLocale.getText === "function") {
      try {
        const v = global.StudioLocale.getText(key);
        if (v && v !== key) return v;
      } catch {
        /* ignore */
      }
    }
    return FALLBACK[key] || key;
  }

  function currentPageFile() {
    try {
      const loc = global.location;
      if (!loc || !loc.pathname) return "";
      const parts = String(loc.pathname).split("/");
      return (parts[parts.length - 1] || "").toLowerCase();
    } catch {
      return "";
    }
  }

  function detectModuleId() {
    return PAGE_TO_ID[currentPageFile()] || null;
  }

  function currentGameId() {
    try {
      const loc = global.location;
      if (!loc || !loc.search) return "";
      return new URLSearchParams(loc.search).get("game") || "";
    } catch {
      return "";
    }
  }

  function hrefFor(mod) {
    const game = currentGameId();
    return game ? `${mod.page}?game=${encodeURIComponent(game)}` : mod.page;
  }

  function isUnsaved() {
    if (typeof unsavedChecker !== "function") return false;
    try {
      return !!unsavedChecker();
    } catch {
      return false;
    }
  }

  function confirmLeave() {
    if (!isUnsaved()) return true;
    return window.confirm(t("moduleTabs.leaveConfirm"));
  }

  function navigate(mod) {
    if (!mod) return;
    if (mod.id === detectModuleId()) return;
    if (!confirmLeave()) return;
    if (global.location) global.location.href = hrefFor(mod);
  }

  function findMountParent() {
    return document.querySelector(APP_SELECTORS) || document.body;
  }

  function mount() {
    if (mounted || document.getElementById("studio-module-tabs")) {
      mounted = true;
      return;
    }
    const current = detectModuleId();
    if (!current) return;

    const nav = document.createElement("nav");
    nav.id = "studio-module-tabs";
    nav.className = "smt-bar";
    nav.setAttribute("aria-label", t("moduleTabs.aria"));
    nav.setAttribute("data-studio-key", "moduleTabs.aria");
    nav.setAttribute("data-studio-attr", "aria-label");

    const list = document.createElement("div");
    list.className = "smt-list";
    list.setAttribute("role", "tablist");

    for (const mod of MODULES) {
      const a = document.createElement("a");
      a.className = "smt-tab" + (mod.id === current ? " is-active" : "");
      a.href = hrefFor(mod);
      a.dataset.moduleId = mod.id;
      a.setAttribute("role", "tab");
      a.setAttribute("data-studio-key", mod.labelKey);
      a.textContent = t(mod.labelKey);
      if (mod.id === current) {
        a.setAttribute("aria-current", "page");
        a.setAttribute("aria-selected", "true");
        a.addEventListener("click", (e) => e.preventDefault());
      } else {
        a.setAttribute("aria-selected", "false");
        a.addEventListener("click", (e) => {
          e.preventDefault();
          navigate(mod);
        });
      }
      list.appendChild(a);
    }

    nav.appendChild(list);

    const parent = findMountParent();
    parent.insertBefore(nav, parent.firstChild);

    if (global.StudioLocale && typeof global.StudioLocale.applyDomLabels === "function") {
      try {
        global.StudioLocale.applyDomLabels(nav);
      } catch {
        /* ignore */
      }
    }

    mounted = true;
  }

  function setUnsavedChecker(fn) {
    unsavedChecker = typeof fn === "function" ? fn : null;
  }

  function boot() {
    mount();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }

  global.StudioModuleTabs = {
    MODULES,
    mount,
    setUnsavedChecker,
    detectModuleId,
  };
})(typeof window !== "undefined" ? window : globalThis);
