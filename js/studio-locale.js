/**
 * Studio 界面文案（与剧本指令 commands.*.json 分离）
 * 浏览器需先加载 js/locales/locales-bundle.js
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.StudioLocale = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const LOCALE_PREF_KEY = "vn_script_locale";
  const SUPPORTED_LOCALES = ["zh", "en", "ja"];
  const DEFAULT_LOCALE = "zh";

  function loadLocaleData() {
    if (typeof require === "function") {
      try {
        return {
          zh: require("./locales/studio.zh.json"),
          en: require("./locales/studio.en.json"),
          ja: require("./locales/studio.ja.json"),
        };
      } catch {
        /* fall through */
      }
    }
    const g = typeof globalThis !== "undefined" ? globalThis : {};
    if (g.StudioLocales) return g.StudioLocales;
    throw new Error("StudioLocale: locale data not loaded (missing locales-bundle.js?)");
  }

  const LOCALE_DATA = loadLocaleData();
  let activeLocale = DEFAULT_LOCALE;

  function readStoredLocale() {
    try {
      const stored = localStorage.getItem(LOCALE_PREF_KEY);
      if (stored && SUPPORTED_LOCALES.includes(stored)) return stored;
    } catch {
      /* ignore */
    }
    return DEFAULT_LOCALE;
  }

  if (typeof localStorage !== "undefined") {
    activeLocale = readStoredLocale();
  }

  function getLocalePack(locale) {
    const pack = LOCALE_DATA[locale];
    if (!pack) throw new Error(`StudioLocale: unknown locale "${locale}"`);
    return pack;
  }

  function getActiveLocale() {
    return activeLocale;
  }

  function setActiveLocale(locale) {
    if (!SUPPORTED_LOCALES.includes(locale)) {
      throw new Error(`StudioLocale: unsupported locale "${locale}"`);
    }
    activeLocale = locale;
    try {
      localStorage.setItem(LOCALE_PREF_KEY, locale);
    } catch {
      /* ignore */
    }
  }

  function syncActiveLocale() {
    activeLocale = readStoredLocale();
    return activeLocale;
  }

  function getScriptEditorToolbar(locale = activeLocale) {
    return getLocalePack(locale).scriptEditor?.toolbar || {};
  }

  function getScriptEditorSyntaxBar(locale = activeLocale) {
    return getLocalePack(locale).scriptEditor?.syntaxBar || {};
  }

  function getHome(locale = activeLocale) {
    return getLocalePack(locale).home || {};
  }

  function resolvePath(obj, dotPath) {
    return dotPath.split(".").reduce((cur, key) => (cur == null ? undefined : cur[key]), obj);
  }

  function formatText(template, vars = {}) {
    if (typeof template !== "string") return "";
    return template.replace(/\{(\w+)\}/g, (_, key) => {
      const value = vars[key];
      return value == null ? "" : String(value);
    });
  }

  function getText(dotPath, vars, locale = activeLocale) {
    const value = resolvePath(getLocalePack(locale), dotPath);
    if (typeof value !== "string") return "";
    return vars ? formatText(value, vars) : value;
  }

  function applyDomLabels(root = document, locale = activeLocale) {
    const scope = root?.querySelectorAll ? root : document;
    scope.querySelectorAll("[data-studio-key]").forEach((el) => {
      const key = el.dataset.studioKey;
      const text = getText(key, undefined, locale);
      if (!text) return;

      const attr = el.dataset.studioAttr;
      if (attr) {
        el.setAttribute(attr, text);
        return;
      }

      if (el.hasAttribute("data-studio-html")) {
        el.innerHTML = text;
      } else {
        el.textContent = text;
      }
    });
  }

  function getDocumentLang(locale = activeLocale) {
    if (locale === "en") return "en";
    if (locale === "ja") return "ja";
    return "zh-CN";
  }

  function applyDocumentLocale(locale = activeLocale) {
    const lang = getDocumentLang(locale);
    if (document.documentElement) {
      document.documentElement.lang = lang;
    }
    const title = getText("home.documentTitle", undefined, locale);
    if (title) document.title = title;
  }

  const TOOLBAR_INSERT_MAP = {
    scene: "scene",
    step: "step",
    say: "say",
    "sprite-show": "spriteShow",
    "sprite-change": "spriteChange",
    "sprite-hide": "spriteHide",
    bg: "bg",
    "image-show": "imageShow",
    "image-hide": "imageHide",
    video: "video",
    "video-stop": "videoStop",
    bgm: "bgmPlay",
    "bgm-stop": "bgmStop",
    se: "se",
    "se-stop": "seStop",
    wait: "wait",
    effect: "effect",
    "animation-play": "animationPlay",
    "ui-animation-play": "uiAnimationPlay",
    "ui-animation-stop": "uiAnimationStop",
    "animation-stop": "animationStop",
    "scene-camera-play": "sceneCameraPlay",
    "scene-camera-stop": "sceneCameraStop",
    "layer-hide": "layerHide",
    "layer-show": "layerShow",
    choice: "choice",
    "if-block": "ifBlock",
    "loop-block": "loopBlock",
    "loop-break": "loopBreak",
    "var-set": "varSet",
    "var-add": "varAdd",
    "key-set": "keySet",
    "key-remove": "keyRemove",
    "jump-script": "jumpChapter",
  };

  return {
    LOCALE_DATA,
    SUPPORTED_LOCALES,
    DEFAULT_LOCALE,
    LOCALE_PREF_KEY,
    TOOLBAR_INSERT_MAP,
    getActiveLocale,
    setActiveLocale,
    syncActiveLocale,
    getLocalePack,
    getScriptEditorToolbar,
    getScriptEditorSyntaxBar,
    getHome,
    getText,
    formatText,
    applyDomLabels,
    getDocumentLang,
    applyDocumentLocale,
  };
});
