/**
 * 游戏运行时文案（与 StudioLocale / 剧本指令分离）
 * 玩家语言存于 VNSettings.locale
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.GameLocale = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const SUPPORTED_LOCALES = ["zh", "en", "ja"];
  const DEFAULT_LOCALE = "zh";

  const DATA = {
    zh: {
      "locale.zh": "中文",
      "locale.en": "English",
      "locale.ja": "日本語",
      "settings.language": "语言",
      "settings.autoMode": "自动播放",
      "settings.skipMode": "跳过模式",
      "settings.skip.off": "关闭",
      "settings.skip.read": "仅跳过已读",
      "settings.skip.all": "跳过全部",
      "hud.auto.on": "自动·开",
      "hud.skip.read": "已读",
      "hud.skip.all": "全部",
      "toolbar.save": "存档",
      "toolbar.load": "读档",
      "toolbar.settings": "设置",
      "toolbar.history": "历史",
      "toolbar.menu": "菜单",
      "toolbar.log": "日志",
      "toolbar.fullscreen": "全屏",
      "toolbar.saveTitle": "存档",
      "toolbar.loadTitle": "读档",
      "toolbar.settingsTitle": "设置",
      "toolbar.historyTitle": "对话历史",
      "toolbar.menuTitle": "返回标题",
      "toolbar.logTitle": "显示/隐藏音频日志",
      "toolbar.fullscreenTitle": "全屏",
      "system.noSave": "暂无存档。",
      "system.noManualSave": "暂无手动存档。请先在游戏中存档，或使用「继续游戏」读取自动存档。",
      "menu.fullscreen": "全屏",
      "menu.exitFullscreen": "退出全屏",
      "overlay.loading": "加载中……",
      "overlay.chapterComplete": "{chapter} 完",
      "overlay.chapterEnd": "完",
      "overlay.loadScriptFailed": "加载失败：找不到 js/{chapter}.js\n请先在 Wheel of Fate 中编译剧本",
      "overlay.loadDataMissing": "加载失败：剧本数据缺失",
      "overlay.debugStopped": "调试已停止",
      "overlay.flowMissing": "无 flow.json，无法继续跃进",
      "overlay.flowEnd": "流程结束，未到达「{target}」的断点区间",
      "overlay.flowError": "流程错误",
      "overlay.jumpChapter": "跳转剧本：{chapter}",
      "overlay.needFlowForJump": "从游戏开头跃进需要 flow.json",
      "overlay.needEntryChapter": "无法确定开局章节：请在导图中从 Start 连到剧本节点，或使用带 ?chapter= 的链接",
      "overlay.bootstrapFailed": "启动失败：{message}",
    },
    en: {
      "locale.zh": "中文",
      "locale.en": "English",
      "locale.ja": "日本語",
      "settings.language": "Language",
      "settings.autoMode": "Auto mode",
      "settings.skipMode": "Skip mode",
      "settings.skip.off": "Off",
      "settings.skip.read": "Skip read only",
      "settings.skip.all": "Skip all",
      "hud.auto.on": "AUTO ON",
      "hud.skip.read": "READ",
      "hud.skip.all": "ALL",
      "toolbar.save": "Save",
      "toolbar.load": "Load",
      "toolbar.settings": "Settings",
      "toolbar.history": "History",
      "toolbar.menu": "Menu",
      "toolbar.log": "Log",
      "toolbar.fullscreen": "Fullscreen",
      "toolbar.saveTitle": "Save",
      "toolbar.loadTitle": "Load",
      "toolbar.settingsTitle": "Settings",
      "toolbar.historyTitle": "Dialogue history",
      "toolbar.menuTitle": "Back to title",
      "toolbar.logTitle": "Toggle audio log",
      "toolbar.fullscreenTitle": "Fullscreen",
      "system.noSave": "No save data yet.",
      "system.noManualSave":
        "No manual saves. Save in-game first, or use Continue for the auto-save.",
      "menu.fullscreen": "Fullscreen",
      "menu.exitFullscreen": "Exit fullscreen",
      "overlay.loading": "Loading…",
      "overlay.chapterComplete": "{chapter} complete",
      "overlay.chapterEnd": "The End",
      "overlay.loadScriptFailed":
        "Load failed: js/{chapter}.js not found.\nCompile scripts in Wheel of Fate first.",
      "overlay.loadDataMissing": "Load failed: script data missing",
      "overlay.debugStopped": "Debug stopped",
      "overlay.flowMissing": "flow.json required to continue debug jump",
      "overlay.flowEnd": "Flow ended before breakpoint range at 「{target}」",
      "overlay.flowError": "Flow error",
      "overlay.jumpChapter": "Jump to: {chapter}",
      "overlay.needFlowForJump": "Jump from game start requires flow.json",
      "overlay.bootstrapFailed": "Startup failed: {message}",
    },
    ja: {
      "locale.zh": "中文",
      "locale.en": "English",
      "locale.ja": "日本語",
      "settings.language": "言語",
      "settings.autoMode": "オート",
      "settings.skipMode": "スキップ",
      "settings.skip.off": "オフ",
      "settings.skip.read": "既読のみ",
      "settings.skip.all": "すべて",
      "hud.auto.on": "オート中",
      "hud.skip.read": "既読",
      "hud.skip.all": "全部",
      "toolbar.save": "セーブ",
      "toolbar.load": "ロード",
      "toolbar.settings": "設定",
      "toolbar.history": "履歴",
      "toolbar.menu": "メニュー",
      "toolbar.log": "ログ",
      "toolbar.fullscreen": "全画面",
      "toolbar.saveTitle": "セーブ",
      "toolbar.loadTitle": "ロード",
      "toolbar.settingsTitle": "設定",
      "toolbar.historyTitle": "対話履歴",
      "toolbar.menuTitle": "タイトルへ戻る",
      "toolbar.logTitle": "音声ログの表示切替",
      "toolbar.fullscreenTitle": "全画面",
      "system.noSave": "セーブデータがありません。",
      "system.noManualSave":
        "手動セーブがありません。ゲーム内でセーブするか、「続きから」でオートセーブを読み込んでください。",
      "menu.fullscreen": "全画面",
      "menu.exitFullscreen": "全画面解除",
      "overlay.loading": "読み込み中…",
      "overlay.chapterComplete": "{chapter} クリア",
      "overlay.chapterEnd": "終了",
      "overlay.loadScriptFailed":
        "読み込み失敗：js/{chapter}.js が見つかりません。\nWheel of Fate で脚本をコンパイルしてください。",
      "overlay.loadDataMissing": "読み込み失敗：脚本データがありません",
      "overlay.debugStopped": "デバッグ停止",
      "overlay.flowMissing": "デバッグジャンプには flow.json が必要です",
      "overlay.flowEnd": "フロー終了：「{target}」のブレークポイント区間に到達しませんでした",
      "overlay.flowError": "フローエラー",
      "overlay.jumpChapter": "脚本へジャンプ：{chapter}",
      "overlay.needFlowForJump": "ゲーム先頭からのジャンプには flow.json が必要です",
      "overlay.bootstrapFailed": "起動失敗：{message}",
    },
  };

  function resolveLocale(locale) {
    const loc = String(locale || "").trim();
    return SUPPORTED_LOCALES.includes(loc) ? loc : DEFAULT_LOCALE;
  }

  function getActiveLocale() {
    if (typeof VNSettings !== "undefined") {
      return resolveLocale(VNSettings.read().locale);
    }
    return DEFAULT_LOCALE;
  }

  function formatText(template, vars) {
    if (!vars) return template;
    return String(template).replace(/\{(\w+)\}/g, (_, key) => {
      const val = vars[key];
      return val == null ? "" : String(val);
    });
  }

  function getText(key, vars, locale) {
    const loc = resolveLocale(locale || getActiveLocale());
    const text = DATA[loc]?.[key] || DATA[DEFAULT_LOCALE]?.[key] || "";
    return vars ? formatText(text, vars) : text;
  }

  function localeTag(locale) {
    const loc = resolveLocale(locale || getActiveLocale());
    if (loc === "en") return "en-US";
    if (loc === "ja") return "ja-JP";
    return "zh-CN";
  }

  function syncDocumentLang(locale) {
    if (typeof document === "undefined" || !document.documentElement) return;
    document.documentElement.lang = localeTag(locale);
  }

  function getLocaleLabel(locale) {
    return getText(`locale.${resolveLocale(locale)}`, undefined, locale);
  }

  return {
    SUPPORTED_LOCALES,
    DEFAULT_LOCALE,
    resolveLocale,
    getActiveLocale,
    getText,
    formatText,
    localeTag,
    syncDocumentLang,
    getLocaleLabel,
  };
});
