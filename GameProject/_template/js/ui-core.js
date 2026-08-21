/**
 * 游戏界面配置 — 浏览器 + Node 共用
 *
 * ui.json v12：主题 + 五内置屏 + playScreens + 内部图层 + textReveal + game-hud
 * + overlays.*.entities（自定义图层 + 内置 Shape/Text/Button + script）
 *   标题等系统屏不再支持 entities（仅 overlay）
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) root.UICore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const UI_VERSION = 12;
  const STYLE_ID = "vn-ui-styles";
  const SAVE_STYLE_ID = "vn-ui-save-styles";
  const SETTINGS_STYLE_ID = "vn-ui-settings-styles";
  const HISTORY_STYLE_ID = "vn-ui-history-styles";
  const PLAY_STYLE_ID = "vn-ui-play-styles";
  const PLAY_SCREEN_PREFIX = "play:";
  const OVERLAY_SCREEN_PREFIX = "overlay:";
  const OVERLAY_STYLE_ID = "vn-ui-overlay-styles";
  const CUSTOM_OVERLAY_ROOT_ID = "custom-overlay-root";
  const MAX_OVERLAY_SCREENS = 32;
  const CANVAS_W = 1920;
  const CANVAS_H = 1080;
  const SCREEN_IDS = ["game", "title", "save", "settings", "history"];
  const DEFAULT_SCREEN_ID = "game";

  const SCREEN_LABELS = {
    game: "游戏内",
    title: "首页",
    save: "存档页",
    settings: "设置页",
    history: "对话历史",
  };

  const UI_EDITOR_TEXT_ZH = {
    "layerPrefix.image": "图片·{name}",
    "layerPrefix.sprite": "立绘·{name}",
    "layerPrefix.spriteSlot": "点位·{name}",
    "layerPrefix.entity": "自定义·{name}",
    "layerLabels.bg-layer": "背景",
    "layerLabels.dialogue-box": "对话框",
    "layerLabels.choice-box": "选项层",
    "layerLabels.game-hud": "游戏 HUD",
    "layerLabels.scene-banner": "场景横幅",
    "layerLabels.title-header": "标题区",
    "layerLabels.menu-panel": "菜单",
    "layerLabels.title-footer": "页脚",
    "layerLabels.save-overlay": "背景",
    "layerLabels.save-header": "顶栏",
    "layerLabels.save-slot-grid": "槽位网格",
    "layerLabels.save-slot-template": "槽位模板",
    "layerLabels.save-hint": "提示",
    "layerLabels.save-toast": "反馈",
    "layerLabels.settings-overlay": "背景",
    "layerLabels.settings-header": "顶栏",
    "layerLabels.settings-body": "设置区",
    "layerLabels.history-overlay": "背景",
    "layerLabels.history-header": "顶栏",
    "layerLabels.history-list": "列表区",
    "layerLabels.history-entry-template": "条目模板",
    "layerLabels.play-overlay": "背景",
    "layerLabels.play-header": "顶栏",
    "layerLabels.play-body": "内容区",
  };

  function uiEditorText(key, vars) {
    if (typeof StudioLocale !== "undefined") {
      const text = StudioLocale.getText(`uiEditor.${key}`, vars);
      if (text) return text;
    }
    let text = UI_EDITOR_TEXT_ZH[key] || "";
    if (vars && text) {
      for (const [k, v] of Object.entries(vars)) {
        text = text.replace(new RegExp(`\\{${k}\\}`, "g"), String(v ?? ""));
      }
    }
    return text;
  }

  const SAVE_GRID_COLS = 10;
  const SAVE_GRID_ROWS = 2;
  const SAVE_GRID_GAP = 10;
  const SAVE_PAGE_SIZE = SAVE_GRID_COLS * SAVE_GRID_ROWS;

  const FONT_PRESETS = {
    "noto-sans": '"Noto Sans SC", "Source Han Sans SC", "Microsoft YaHei", sans-serif',
    "noto-serif": '"Noto Serif SC", "Source Han Serif SC", "SimSun", serif',
    "yahei": '"Microsoft YaHei", "PingFang SC", sans-serif',
    "songti": '"SimSun", "STSong", serif',
  };

  const FONT_TIERS = {
    speaker: { small: 14, medium: 16, large: 18 },
    text: { small: 15, medium: 17, large: 20 },
  };

  const DEFAULT_LAYOUTS = {
    "dialogue-box": {
      mode: "bottom-full",
      rect: { x: 0, y: 820, w: 1920, h: 260 },
      anchor: "bottom-center",
    },
    "choice-box": {
      mode: "fullscreen",
      rect: { x: 0, y: 0, w: 1920, h: 1080 },
      anchor: "center",
    },
    "scene-banner": {
      mode: "top-center",
      rect: { x: 760, y: 162, w: 400, h: 80 },
      anchor: "top-center",
    },
    "game-hud": {
      mode: "custom",
      rect: { x: 0, y: 0, w: CANVAS_W, h: CANVAS_H },
      anchor: "center",
    },
  };

  const TEXT_REVEAL_MODES = ["instant", "typewriter"];

  const DEFAULT_TEXT_REVEAL = {
    mode: "instant",
    respectGlobalTextSpeed: true,
    showHintAfterComplete: true,
    clickSkipsReveal: true,
  };

  const INTERNAL_LAYER_KINDS = ["logic", "decoration"];

  const GAME_HUD_CONTROL_ROLES = [
    "control-auto-hit",
    "control-auto-off-deco-bg",
    "control-auto-off-deco-label",
    "control-auto-on-deco-bg",
    "control-auto-on-deco-label",
    "control-skip-hit",
    "control-skip-off-deco-bg",
    "control-skip-off-deco-label",
    "control-skip-on-deco-bg",
    "control-skip-on-deco-label",
  ];

  const GAME_HUD_BTN_W = 100;
  const GAME_HUD_BTN_H = 32;
  const GAME_HUD_BTN_GAP = 10;

  /** 关/开装饰角色：control-auto-off-deco-bg → { prefix: control-auto, state: off, kind: deco-bg } */
  function parseHudToggleDecoRole(role) {
    const m = String(role || "").match(/^(control-(?:auto|skip))-(off|on)-(deco-bg|deco-label)$/);
    if (!m) return null;
    return { prefix: m[1], state: m[2], kind: m[3] };
  }

  function resolveInternalLayerKind(layer) {
    const kind = trimStr(layer?.layerKind);
    if (INTERNAL_LAYER_KINDS.includes(kind)) return kind;
    const role = String(layer?.role || "");
    if (role.endsWith("-hit")) return "logic";
    return "decoration";
  }

  function isLogicInternalLayer(layer) {
    return resolveInternalLayerKind(layer) === "logic";
  }

  function isDecorationInternalLayer(layer) {
    return resolveInternalLayerKind(layer) === "decoration";
  }

  function logicRolePrefix(role) {
    const m = String(role || "").match(/^(.+)-hit$/);
    return m ? m[1] : "";
  }

  function makeInteractiveButtonLayers({ id, name, rolePrefix, rect, bgShape, labelText, labelTextStyle }) {
    const r = { ...rect };
    const bg = bgShape || { background: "rgba(20, 26, 34, 0.9)", borderRadius: 4, border: "1px solid rgba(196, 168, 130, 0.25)" };
    const textStyle = labelTextStyle || { fontSize: 13, color: "", fontFamily: "body", letterSpacing: 0.08, textAlign: "center" };
    return [
      {
        id: `${id}_hit`,
        name: `${name}热区`,
        type: "shape",
        system: true,
        layerKind: "logic",
        role: `${rolePrefix}-hit`,
        rect: r,
        shape: { background: "transparent", borderRadius: 0, border: "" },
      },
      {
        id: `${id}_deco_bg`,
        name: `${name}底`,
        type: "shape",
        system: true,
        layerKind: "decoration",
        role: `${rolePrefix}-deco-bg`,
        rect: r,
        shape: { ...bg },
      },
      {
        id: `${id}_deco_lbl`,
        name,
        type: "text",
        system: true,
        layerKind: "decoration",
        role: `${rolePrefix}-deco-label`,
        rect: r,
        textStyle: { ...textStyle },
        previewText: labelText ?? name,
      },
    ];
  }

  /**
   * HUD 开关按钮：共用 hit + 关/开两组装饰（bg + label）。
   */
  function makeToggleButtonLayers({
    id,
    name,
    rolePrefix,
    rect,
    offBgShape,
    onBgShape,
    offLabelText,
    onLabelText,
    labelTextStyle,
  }) {
    const r = { ...rect };
    const textStyle =
      labelTextStyle || {
        fontSize: 13,
        color: "",
        fontFamily: "body",
        letterSpacing: 0.08,
        textAlign: "center",
      };
    const offBg = offBgShape || {
      background: "rgba(20, 26, 34, 0.82)",
      borderRadius: 4,
      border: "1px solid rgba(196, 168, 130, 0.35)",
    };
    const onBg = onBgShape || {
      background: "rgba(60, 48, 36, 0.92)",
      borderRadius: 4,
      border: "1px solid rgba(196, 168, 130, 0.85)",
    };
    const offLabel = offLabelText ?? name;
    const onLabel = onLabelText ?? `${name}·开`;
    return [
      {
        id: `${id}_hit`,
        name: `${name}热区`,
        type: "shape",
        system: true,
        layerKind: "logic",
        role: `${rolePrefix}-hit`,
        rect: { ...r },
        shape: { background: "transparent", borderRadius: 0, border: "" },
      },
      {
        id: `${id}_off_deco_bg`,
        name: `${name}关·底`,
        type: "shape",
        system: true,
        layerKind: "decoration",
        role: `${rolePrefix}-off-deco-bg`,
        rect: { ...r },
        shape: { ...offBg },
      },
      {
        id: `${id}_off_deco_lbl`,
        name: `${name}关·字`,
        type: "text",
        system: true,
        layerKind: "decoration",
        role: `${rolePrefix}-off-deco-label`,
        rect: { ...r },
        textStyle: { ...textStyle },
        previewText: offLabel,
      },
      {
        id: `${id}_on_deco_bg`,
        name: `${name}开·底`,
        type: "shape",
        system: true,
        layerKind: "decoration",
        role: `${rolePrefix}-on-deco-bg`,
        rect: { ...r },
        shape: { ...onBg },
      },
      {
        id: `${id}_on_deco_lbl`,
        name: `${name}开·字`,
        type: "text",
        system: true,
        layerKind: "decoration",
        role: `${rolePrefix}-on-deco-label`,
        rect: { ...r },
        textStyle: { ...textStyle },
        previewText: onLabel,
      },
    ];
  }

  const DEFAULT_SPRITE_SLOTS = [
    {
      id: "slot_main",
      name: "主位",
      legacyPos: "左",
      position: { x: 441, y: 886 },
      anchor: "bottom-center",
      showLabelWhenPlaceholder: true,
    },
    {
      id: "slot_sub",
      name: "副位",
      legacyPos: "右",
      position: { x: 1479, y: 886 },
      anchor: "bottom-center",
      showLabelWhenPlaceholder: true,
    },
  ];

  const DEFAULT_SPRITE_ASSET_LAYOUT = { x: 749, y: 376, width: 422, height: 704, fit: "contain", rotation: 0 };
  const DEFAULT_BG_ASSET_LAYOUT = { x: 0, y: 0, width: CANVAS_W, height: CANVAS_H, fit: "cover", rotation: 0 };
  const DEFAULT_IMAGE_ASSET_LAYOUT = { x: 760, y: 390, width: 400, height: 300, fit: "contain", rotation: 0 };
  const SLOT_MARKER_SIZE = 56;
  const SLOT_ANCHORS = ["bottom-center", "center", "bottom-left", "bottom-right"];

  const COMPONENT_LAYOUT_IDS = ["dialogue-box", "choice-box", "scene-banner", "game-hud"];

  const DRAGGABLE_COMPONENT_IDS = ["dialogue-box", "choice-box", "scene-banner", "game-hud"];

  const SYSTEM_LAYER_IDS = ["bg-layer", "dialogue-box", "choice-box", "scene-banner", "game-hud"];

  const SPRITE_SLOT_PREFIX = "sprite-slot:";
  const SPRITE_LAYER_PREFIX = "sprite-layer:";
  const IMAGE_LAYER_PREFIX = "image-layer:";
  const VIDEO_LAYER_PREFIX = "video-layer:";
  const ENTITY_LAYER_PREFIX = "entity:";
  const UI_ENTITIES_HOST_ID = "ui-entities";
  const MAX_ENTITIES_PER_SCREEN = 64;

  const SNAP_THRESHOLD = 8;
  const MIN_RECT_SIZE = 40;
  const MIN_SPRITE_SLOTS = 1;
  const MAX_SPRITE_SLOTS = 12;
  const MAX_SPRITE_LAYERS = 64;
  const MAX_IMAGE_LAYERS = 32;
  const MAX_VIDEO_LAYERS = 8;
  const DEFAULT_VIDEO_LAYER_ID = "vid_main";
  const DEFAULT_VIDEO_LAYER_RECT = { x: 0, y: 0, w: CANVAS_W, h: CANVAS_H };
  const VIDEO_FIT_MODES = ["contain", "cover", "fill"];

  const SYSTEM_BG_IMAGE_ID = "img_bg";
  const DEFAULT_SYSTEM_BG_RECT = { x: 0, y: 0, w: CANVAS_W, h: CANVAS_H };

  const IMAGE_FIT_MODES = ["contain", "cover", "fill"];

  const INTERNAL_LAYER_COMPONENT_IDS = ["dialogue-box", "choice-box", "game-hud"];
  const INTERNAL_LAYER_TYPES = ["shape", "text", "image"];
  const MAX_INTERNAL_LAYERS = 32;
  const MIN_INTERNAL_RECT = 8;

  const DEFAULT_DIALOGUE_INTERNAL_LAYERS = [
    {
      id: "dlg_bg",
      name: "底板",
      type: "shape",
      system: true,
      role: "background",
      rect: { x: 0, y: 0, w: 1920, h: 260 },
      shape: {
        background: "rgba(12, 16, 22, 0.88)",
        borderRadius: 0,
        border: "1px solid rgba(196, 168, 130, 0.25)",
      },
    },
    {
      id: "dlg_speaker",
      name: "说话人",
      type: "text",
      system: true,
      role: "speaker",
      rect: { x: 32, y: 20, w: 400, h: 36 },
      textStyle: { fontSize: 16, color: "", fontFamily: "serif", letterSpacing: 0.12 },
      previewText: "葵",
    },
    {
      id: "dlg_text",
      name: "正文",
      type: "text",
      system: true,
      role: "text",
      rect: { x: 32, y: 64, w: 1856, h: 120 },
      textStyle: { fontSize: 17, color: "", fontFamily: "body", lineHeight: 1.75 },
      previewText: "这是一段预览对话，用于查看主题与对话框样式。",
    },
    {
      id: "dlg_hint",
      name: "继续提示",
      type: "text",
      system: true,
      role: "hint",
      rect: { x: 32, y: 210, w: 320, h: 28 },
      textStyle: { fontSize: 12, color: "", fontFamily: "body" },
      previewText: "点击继续",
    },
  ];

  const DEFAULT_CHOICE_INTERNAL_LAYERS = [
    {
      id: "ch_overlay",
      name: "遮罩",
      type: "shape",
      system: true,
      role: "overlay",
      rect: { x: 0, y: 0, w: 1920, h: 1080 },
      shape: { background: "rgba(8, 10, 14, 0.5)", borderRadius: 0, border: "" },
    },
    {
      id: "ch_prompt",
      name: "提问",
      type: "text",
      system: true,
      role: "prompt",
      rect: { x: 560, y: 300, w: 800, h: 48 },
      textStyle: { fontSize: 17, color: "", fontFamily: "serif", textAlign: "center" },
      previewText: "要往哪里走？",
    },
    {
      id: "ch_hit",
      name: "选项热区",
      type: "shape",
      system: true,
      layerKind: "logic",
      role: "choice-hit",
      rect: { x: 660, y: 400, w: 600, h: 48 },
      shape: { background: "transparent", borderRadius: 0, border: "" },
    },
    {
      id: "ch_deco_bg",
      name: "选项底",
      type: "shape",
      system: true,
      layerKind: "decoration",
      role: "choice-deco-bg",
      rect: { x: 660, y: 400, w: 600, h: 48 },
      shape: {
        background: "rgba(20, 26, 34, 0.92)",
        borderRadius: 8,
        border: "1px solid rgba(196, 168, 130, 0.35)",
      },
    },
    {
      id: "ch_deco_lbl",
      name: "选项文字",
      type: "text",
      system: true,
      layerKind: "decoration",
      role: "choice-deco-label",
      rect: { x: 660, y: 400, w: 600, h: 48 },
      textStyle: { fontSize: 15, color: "", fontFamily: "body", textAlign: "center" },
      previewText: "左边的小径",
    },
  ];

  const DIALOGUE_LAYOUT_MODES = {
    "bottom-full": {
      mode: "bottom-full",
      anchor: "bottom-center",
      rect: { x: 0, y: 820, w: 1920, h: 260 },
    },
    float: {
      mode: "float",
      anchor: "bottom-center",
      rect: { x: 360, y: 700, w: 1200, h: 280 },
    },
    "bubble-br": {
      mode: "bubble-br",
      anchor: "bottom-right",
      rect: { x: 1280, y: 780, w: 560, h: 220 },
    },
  };

  const SPRITE_ASPECT = DEFAULT_SPRITE_ASSET_LAYOUT.width / DEFAULT_SPRITE_ASSET_LAYOUT.height;

  const LAYOUT_SELECTORS = {
    "dialogue-box": "#dialogue-box",
    "choice-box": "#choice-box",
    "scene-banner": "#scene-banner",
    "game-hud": "#game-hud",
  };

  const TITLE_LAYOUT_SELECTORS = {
    "title-header": "#title-header",
    "menu-panel": "#menu-panel",
    "title-footer": "#title-footer",
  };

  const DEFAULT_TITLE_LAYOUTS = {
    "title-header": {
      mode: "custom",
      rect: { x: 460, y: 140, w: 1000, h: 300 },
      anchor: "center",
    },
    "menu-panel": {
      mode: "custom",
      rect: { x: 760, y: 480, w: 400, h: 340 },
      anchor: "center",
    },
    "title-footer": {
      mode: "custom",
      rect: { x: 560, y: 920, w: 800, h: 120 },
      anchor: "center",
    },
  };

  const TITLE_INTERNAL_LAYER_COMPONENT_IDS = ["title-header", "menu-panel", "title-footer"];

  const TITLE_SYSTEM_LAYER_IDS = ["bg-layer", "title-header", "menu-panel", "title-footer"];

  const TITLE_DRAGGABLE_COMPONENT_IDS = ["title-header", "menu-panel", "title-footer"];

  const MENU_BTN_H = 52;
  const MENU_BTN_GAP = 10;

  function makeTitleMenuLayers() {
    const items = [
      { id: "m_start", name: "开始游戏", role: "menu-start", primary: true },
      { id: "m_continue", name: "继续游戏", role: "menu-continue" },
      { id: "m_load", name: "读档", role: "menu-load" },
      { id: "m_settings", name: "设置", role: "menu-settings" },
      { id: "m_fullscreen", name: "全屏", role: "menu-fullscreen" },
    ];
    const layers = [];
    items.forEach((item, index) => {
      const y = index * (MENU_BTN_H + MENU_BTN_GAP);
      const bg = item.primary
        ? "rgba(30, 38, 48, 0.9)"
        : "rgba(20, 26, 34, 0.85)";
      const border = item.primary
        ? "1px solid rgba(196, 168, 130, 0.4)"
        : "1px solid rgba(196, 168, 130, 0.2)";
      layers.push(
        ...makeInteractiveButtonLayers({
          id: item.id,
          name: item.name,
          rolePrefix: item.role,
          rect: { x: 0, y, w: 400, h: MENU_BTN_H },
          bgShape: { background: bg, borderRadius: 0, border },
          labelText: item.name,
          labelTextStyle: {
            fontSize: 16,
            color: "",
            fontFamily: "body",
            letterSpacing: 0.2,
            textAlign: "center",
          },
        }),
      );
    });
    return layers;
  }

  function makeGameHudLayers() {
    const items = [
      {
        id: "hud_auto",
        name: "AUTO",
        role: "control-auto",
        offLabel: "自动",
        onLabel: "自动·开",
      },
      {
        id: "hud_skip",
        name: "SKIP",
        role: "control-skip",
        offLabel: "跳过",
        onLabel: "全部",
      },
    ];
    const totalW = items.length * GAME_HUD_BTN_W + (items.length - 1) * GAME_HUD_BTN_GAP;
    const startX = CANVAS_W - 32 - totalW;
    const y = 788;
    const layers = [];
    const labelTextStyle = {
      fontSize: 13,
      color: "",
      fontFamily: "body",
      letterSpacing: 0.08,
      textAlign: "center",
    };
    items.forEach((item, index) => {
      const x = startX + index * (GAME_HUD_BTN_W + GAME_HUD_BTN_GAP);
      layers.push(
        ...makeToggleButtonLayers({
          id: item.id,
          name: item.name,
          rolePrefix: item.role,
          rect: { x, y, w: GAME_HUD_BTN_W, h: GAME_HUD_BTN_H },
          offBgShape: {
            background: "rgba(20, 26, 34, 0.82)",
            borderRadius: 4,
            border: "1px solid rgba(196, 168, 130, 0.35)",
          },
          onBgShape: {
            background: "rgba(60, 48, 36, 0.92)",
            borderRadius: 4,
            border: "1px solid rgba(196, 168, 130, 0.85)",
          },
          offLabelText: item.offLabel,
          onLabelText: item.onLabel,
          labelTextStyle,
        }),
      );
    });
    return layers;
  }

  const DEFAULT_HUD_RUNTIME_COPY = {
    auto: "自动",
    skip: "跳过",
  };

  const HUD_RUNTIME_COPY_BY_LOCALE = {
    zh: DEFAULT_HUD_RUNTIME_COPY,
    en: {
      auto: "AUTO",
      skip: "SKIP",
    },
    ja: {
      auto: "オート",
      skip: "スキップ",
    },
  };

  const DEFAULT_TITLE_HEADER_INTERNAL_LAYERS = [
    {
      id: "t_sub",
      name: "副标题",
      type: "text",
      system: true,
      role: "subtitle",
      rect: { x: 0, y: 0, w: 1000, h: 40 },
      textStyle: { fontSize: 14, color: "", fontFamily: "body", letterSpacing: 0.4, textAlign: "center" },
      previewText: "视觉小说",
    },
    {
      id: "t_main",
      name: "主标题",
      type: "text",
      system: true,
      role: "title",
      rect: { x: 0, y: 48, w: 1000, h: 120 },
      textStyle: { fontSize: 72, color: "", fontFamily: "serif", letterSpacing: 0.15, textAlign: "center" },
      previewText: "游戏名称",
    },
    {
      id: "t_tag",
      name: "标语",
      type: "text",
      system: true,
      role: "tagline",
      rect: { x: 0, y: 190, w: 1000, h: 48 },
      textStyle: { fontSize: 18, color: "", fontFamily: "serif", letterSpacing: 0.12, textAlign: "center" },
      previewText: "副标题文案",
    },
  ];

  const DEFAULT_TITLE_FOOTER_INTERNAL_LAYERS = [
    {
      id: "t_credits",
      name: "简介",
      type: "text",
      system: true,
      role: "credits",
      rect: { x: 0, y: 0, w: 800, h: 48 },
      textStyle: { fontSize: 13, color: "", fontFamily: "body", textAlign: "center" },
      previewText: "游戏简介",
    },
    {
      id: "t_version",
      name: "版本",
      type: "text",
      system: true,
      role: "version",
      rect: { x: 0, y: 56, w: 800, h: 32 },
      textStyle: { fontSize: 12, color: "", fontFamily: "body", textAlign: "center" },
      previewText: "v1.0.0",
    },
  ];

  const DEFAULT_TITLE_RUNTIME_COPY = {
    subtitle: "视觉小说",
    title: "游戏名称",
    tagline: "副标题文案",
    start: "开始游戏",
    continue: "继续游戏",
    load: "读档",
    settings: "设置",
    fullscreen: "全屏",
    exitFullscreen: "退出全屏",
    credits: "游戏简介",
  };

  const TITLE_RUNTIME_COPY_BY_LOCALE = {
    zh: DEFAULT_TITLE_RUNTIME_COPY,
    en: {
      subtitle: "Visual Novel",
      title: "Game Title",
      tagline: "Tagline",
      start: "Start",
      continue: "Continue",
      load: "Load",
      settings: "Settings",
      fullscreen: "Fullscreen",
      exitFullscreen: "Exit Fullscreen",
      credits: "Game description",
    },
    ja: {
      subtitle: "ビジュアルノベル",
      title: "ゲーム名",
      tagline: "副标题",
      start: "はじめる",
      continue: "続きから",
      load: "ロード",
      settings: "設定",
      fullscreen: "全画面",
      exitFullscreen: "全画面解除",
      credits: "ゲーム紹介",
    },
  };

  const SAVE_LAYOUT_SELECTORS = {
    "save-overlay": "#save-overlay",
    "save-header": "#save-header",
    "save-slot-grid": "#save-slot-grid",
    "save-slot-template": "#save-slot-template",
    "save-hint": "#save-hint",
    "save-toast": "#save-toast",
  };

  const DEFAULT_SAVE_LAYOUTS = {
    "save-overlay": {
      mode: "fullscreen",
      rect: { x: 0, y: 0, w: CANVAS_W, h: CANVAS_H },
      anchor: "center",
    },
    "save-header": {
      mode: "custom",
      rect: { x: 32, y: 24, w: 1856, h: 56 },
      anchor: "top-left",
    },
    "save-slot-grid": {
      mode: "custom",
      rect: { x: 32, y: 96, w: 1856, h: 880 },
      anchor: "top-left",
    },
    "save-slot-template": {
      mode: "custom",
      rect: { x: 0, y: 0, w: 177, h: 435 },
      anchor: "top-left",
    },
    "save-hint": {
      mode: "custom",
      rect: { x: 32, y: 992, w: 1856, h: 48 },
      anchor: "top-left",
    },
    "save-toast": {
      mode: "custom",
      rect: { x: 760, y: 920, w: 400, h: 48 },
      anchor: "center",
    },
  };

  const SAVE_INTERNAL_LAYER_COMPONENT_IDS = [
    "save-overlay",
    "save-header",
    "save-slot-template",
    "save-hint",
    "save-toast",
  ];

  const SAVE_SYSTEM_LAYER_IDS = [
    "save-overlay",
    "save-header",
    "save-slot-grid",
    "save-slot-template",
    "save-hint",
    "save-toast",
  ];

  const SAVE_DRAGGABLE_COMPONENT_IDS = [
    "save-overlay",
    "save-header",
    "save-slot-grid",
    "save-slot-template",
    "save-hint",
    "save-toast",
  ];

  const SAVE_HEADER_BTN_H = 40;
  const SAVE_HEADER_BTN_Y = 8;

  const DEFAULT_SAVE_OVERLAY_INTERNAL_LAYERS = [
    {
      id: "sv_bg",
      name: "背景",
      type: "shape",
      system: true,
      role: "overlay",
      rect: { x: 0, y: 0, w: CANVAS_W, h: CANVAS_H },
      shape: {
        background: "rgba(13, 17, 23, 0.98)",
        borderRadius: 0,
        border: "",
      },
    },
  ];

  function makeSaveHeaderLayers() {
    const btnStyle = {
      background: "rgba(20, 26, 34, 0.9)",
      borderRadius: 4,
      border: "1px solid rgba(196, 168, 130, 0.25)",
    };
    const btnText = { fontSize: 13, color: "", fontFamily: "body", letterSpacing: 0.08, textAlign: "center" };
    return [
      {
        id: "sv_title",
        name: "标题",
        type: "text",
        system: true,
        layerKind: "decoration",
        role: "save-title",
        rect: { x: 0, y: 0, w: 200, h: 56 },
        textStyle: { fontSize: 24, color: "", fontFamily: "serif", letterSpacing: 0.2 },
        previewText: "存档",
      },
      ...makeInteractiveButtonLayers({
        id: "sv_prev",
        name: "上一页",
        rolePrefix: "save-prev",
        rect: { x: 680, y: SAVE_HEADER_BTN_Y, w: 100, h: SAVE_HEADER_BTN_H },
        bgShape: { ...btnStyle },
        labelText: "上一页",
        labelTextStyle: { ...btnText },
      }),
      {
        id: "sv_page",
        name: "页码",
        type: "text",
        system: true,
        layerKind: "decoration",
        role: "save-page-info",
        rect: { x: 800, y: 0, w: 256, h: 56 },
        textStyle: { fontSize: 14, color: "", fontFamily: "body", letterSpacing: 0.06, textAlign: "center" },
        previewText: "1–20 号",
      },
      ...makeInteractiveButtonLayers({
        id: "sv_next",
        name: "下一页",
        rolePrefix: "save-next",
        rect: { x: 1076, y: SAVE_HEADER_BTN_Y, w: 100, h: SAVE_HEADER_BTN_H },
        bgShape: { ...btnStyle },
        labelText: "下一页",
        labelTextStyle: { ...btnText },
      }),
      ...makeInteractiveButtonLayers({
        id: "sv_close",
        name: "返回",
        rolePrefix: "save-close",
        rect: { x: 1746, y: SAVE_HEADER_BTN_Y, w: 110, h: SAVE_HEADER_BTN_H },
        bgShape: { ...btnStyle },
        labelText: "返回",
        labelTextStyle: { ...btnText },
      }),
    ];
  }

  function makeSaveSlotTemplateLayers() {
    const w = 177;
    const h = 435;
    return [
      {
        id: "svt_bg",
        name: "槽位底",
        type: "shape",
        system: true,
        role: "save-slot-bg",
        rect: { x: 0, y: 0, w, h },
        shape: {
          background: "rgba(16, 20, 28, 0.85)",
          borderRadius: 4,
          border: "1px solid rgba(196, 168, 130, 0.18)",
        },
      },
      {
        id: "svt_no",
        name: "槽位号",
        type: "text",
        system: true,
        role: "save-slot-no",
        rect: { x: 8, y: 8, w: w - 16, h: 28 },
        textStyle: { fontSize: 13, color: "", fontFamily: "body", letterSpacing: 0.05 },
        previewText: "1 号",
      },
      {
        id: "svt_label",
        name: "章节",
        type: "text",
        system: true,
        role: "save-slot-label",
        rect: { x: 8, y: 40, w: w - 16, h: 80 },
        textStyle: { fontSize: 12, color: "", fontFamily: "body", lineHeight: 1.4 },
        previewText: "示例章节 · 步骤 3",
      },
      {
        id: "svt_time",
        name: "时间",
        type: "text",
        system: true,
        role: "save-slot-time",
        rect: { x: 8, y: h - 36, w: w - 16, h: 28 },
        textStyle: { fontSize: 11, color: "", fontFamily: "body" },
        previewText: "7/11 19:30",
      },
      {
        id: "svt_empty",
        name: "空槽",
        type: "text",
        system: true,
        role: "save-slot-empty",
        rect: { x: 0, y: 0, w, h },
        textStyle: { fontSize: 12, color: "", fontFamily: "body", textAlign: "center", letterSpacing: 0.12 },
        previewText: "空",
      },
    ];
  }

  const DEFAULT_SAVE_HINT_INTERNAL_LAYERS = [
    {
      id: "sv_hint",
      name: "提示",
      type: "text",
      system: true,
      role: "save-hint-text",
      rect: { x: 0, y: 0, w: 1856, h: 48 },
      textStyle: { fontSize: 13, color: "", fontFamily: "body", letterSpacing: 0.06, textAlign: "center" },
      previewText: "选择槽位保存（已有存档将提示覆盖）。0 号为自动存档，不在此列表。",
    },
  ];

  const DEFAULT_SAVE_TOAST_INTERNAL_LAYERS = [
    {
      id: "sv_toast_bg",
      name: "提示底",
      type: "shape",
      system: true,
      role: "save-toast-bg",
      rect: { x: 0, y: 0, w: 400, h: 48 },
      shape: {
        background: "rgba(20, 28, 36, 0.95)",
        borderRadius: 4,
        border: "1px solid rgba(196, 168, 130, 0.4)",
      },
    },
    {
      id: "sv_toast_text",
      name: "提示文字",
      type: "text",
      system: true,
      role: "save-toast-text",
      rect: { x: 0, y: 0, w: 400, h: 48 },
      textStyle: { fontSize: 14, color: "", fontFamily: "body", letterSpacing: 0.08, textAlign: "center" },
      previewText: "已保存",
    },
  ];

  const DEFAULT_SAVE_RUNTIME_COPY = {
    titleSave: "存档",
    titleLoad: "读档",
    hintSave: "选择槽位保存（已有存档将提示覆盖）。0 号为自动存档，不在此列表。",
    hintLoad: "选择存档读取。0 号为自动存档，请用「继续游戏」。",
    emptySlot: "空",
    slotLabelFallback: "存档",
    overwriteConfirm: "覆盖 {slot} 号存档？",
    savedToast: "已保存到 {slot} 号",
  };

  const SAVE_RUNTIME_COPY_BY_LOCALE = {
    zh: DEFAULT_SAVE_RUNTIME_COPY,
    en: {
      titleSave: "Save",
      titleLoad: "Load",
      hintSave: "Pick a slot to save (existing saves will prompt to overwrite). Slot 0 is auto-save and not listed.",
      hintLoad: "Pick a save to load. Slot 0 is auto-save — use Continue on the title screen.",
      emptySlot: "Empty",
      slotLabelFallback: "Save",
      overwriteConfirm: "Overwrite save in slot {slot}?",
      savedToast: "Saved to slot {slot}",
    },
    ja: {
      titleSave: "セーブ",
      titleLoad: "ロード",
      hintSave: "スロットを選んでセーブ（既存セーブは上書き確認）。0 番はオートセーブで一覧にありません。",
      hintLoad: "セーブを選んでロード。0 番はオートセーブ — タイトルの「続きから」を使ってください。",
      emptySlot: "空",
      slotLabelFallback: "セーブ",
      overwriteConfirm: "{slot} 番セーブを上書きしますか？",
      savedToast: "{slot} 番にセーブしました",
    },
  };

  const SETTINGS_LAYOUT_SELECTORS = {
    "settings-overlay": "#settings-overlay",
    "settings-header": "#settings-header",
    "settings-body": "#settings-body",
  };

  const DEFAULT_SETTINGS_LAYOUTS = {
    "settings-overlay": {
      mode: "fullscreen",
      rect: { x: 0, y: 0, w: CANVAS_W, h: CANVAS_H },
      anchor: "center",
    },
    "settings-header": {
      mode: "custom",
      rect: { x: 32, y: 24, w: 1856, h: 56 },
      anchor: "top-left",
    },
    "settings-body": {
      mode: "custom",
      rect: { x: 32, y: 96, w: 1856, h: 944 },
      anchor: "top-left",
    },
  };

  const SETTINGS_INTERNAL_LAYER_COMPONENT_IDS = [
    "settings-overlay",
    "settings-header",
    "settings-body",
  ];

  const SETTINGS_SYSTEM_LAYER_IDS = [
    "settings-overlay",
    "settings-header",
    "settings-body",
  ];

  const SETTINGS_DRAGGABLE_COMPONENT_IDS = [
    "settings-overlay",
    "settings-header",
    "settings-body",
  ];

  const PLAY_LAYOUT_SELECTORS = {
    "play-overlay": "#play-overlay",
    "play-header": "#play-header",
    "play-body": "#play-body",
  };

  const DEFAULT_PLAY_LAYOUTS = {
    "play-overlay": {
      mode: "fullscreen",
      rect: { x: 0, y: 0, w: CANVAS_W, h: CANVAS_H },
      anchor: "center",
    },
    "play-header": {
      mode: "custom",
      rect: { x: 32, y: 24, w: 1856, h: 56 },
      anchor: "top-left",
    },
    "play-body": {
      mode: "custom",
      rect: { x: 32, y: 96, w: 1856, h: 944 },
      anchor: "top-left",
    },
  };

  const PLAY_INTERNAL_LAYER_COMPONENT_IDS = [
    "play-overlay",
    "play-header",
    "play-body",
  ];

  const PLAY_SYSTEM_LAYER_IDS = [
    "play-overlay",
    "play-header",
    "play-body",
  ];

  const PLAY_DRAGGABLE_COMPONENT_IDS = [
    "play-overlay",
    "play-header",
    "play-body",
  ];

  const PLAY_HEADER_BTN_H = 40;
  const PLAY_HEADER_BTN_Y = 8;
  const PLAY_CLOSE_BTN_W = 110;

  const DEFAULT_PLAY_OVERLAY_INTERNAL_LAYERS = [
    {
      id: "pl_bg",
      name: "背景",
      type: "shape",
      system: true,
      role: "overlay",
      rect: { x: 0, y: 0, w: CANVAS_W, h: CANVAS_H },
      shape: {
        background: "rgba(13, 17, 23, 0.98)",
        borderRadius: 0,
        border: "",
      },
    },
  ];

  const DEFAULT_PLAY_RUNTIME_COPY = {
    title: "玩法",
    closeLabel: "关闭",
    hint: "在此放置玩法内容",
    primaryLabel: "确定",
  };

  const PLAY_RUNTIME_COPY_BY_LOCALE = {
    zh: DEFAULT_PLAY_RUNTIME_COPY,
    en: {
      title: "Play",
      closeLabel: "Close",
      hint: "Place play content here",
      primaryLabel: "OK",
    },
    ja: {
      title: "プレイ",
      closeLabel: "閉じる",
      hint: "ここにコンテンツを配置",
      primaryLabel: "決定",
    },
  };

  const SETTINGS_HEADER_BTN_H = 40;
  const SETTINGS_HEADER_BTN_Y = 8;
  const SETTINGS_CLOSE_BTN_W = 110;

  const DEFAULT_SETTINGS_OVERLAY_INTERNAL_LAYERS = [
    {
      id: "st_bg",
      name: "背景",
      type: "shape",
      system: true,
      role: "overlay",
      rect: { x: 0, y: 0, w: CANVAS_W, h: CANVAS_H },
      shape: {
        background: "rgba(13, 17, 23, 0.98)",
        borderRadius: 0,
        border: "",
      },
    },
  ];

  const DEFAULT_SETTINGS_RUNTIME_COPY = {
    title: "设置",
    bgmLabel: "BGM 音量",
    seLabel: "音效音量",
    textSpeedLabel: "文字速度",
    closeLabel: "返回",
    languageLabel: "语言",
  };

  const SETTINGS_RUNTIME_COPY_BY_LOCALE = {
    zh: DEFAULT_SETTINGS_RUNTIME_COPY,
    en: {
      title: "Settings",
      bgmLabel: "BGM volume",
      seLabel: "SFX volume",
      textSpeedLabel: "Text speed",
      closeLabel: "Back",
      languageLabel: "Language",
    },
    ja: {
      title: "設定",
      bgmLabel: "BGM 音量",
      seLabel: "効果音音量",
      textSpeedLabel: "文字速度",
      closeLabel: "戻る",
      languageLabel: "言語",
    },
  };

  const RUNTIME_COPY_LOCALES = ["zh", "en", "ja"];

  function resolveRuntimeLocale(locale) {
    const loc = String(locale ?? "").trim();
    return RUNTIME_COPY_LOCALES.includes(loc) ? loc : "zh";
  }

  function coerceRuntimeCopyByLocale(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { zh: {}, en: {}, ja: {} };
    }
    if ("titleSave" in raw || "title" in raw || "start" in raw || "auto" in raw) {
      return { zh: { ...raw }, en: {}, ja: {} };
    }
    return {
      zh: raw.zh && typeof raw.zh === "object" ? { ...raw.zh } : {},
      en: raw.en && typeof raw.en === "object" ? { ...raw.en } : {},
      ja: raw.ja && typeof raw.ja === "object" ? { ...raw.ja } : {},
    };
  }

  function buildDefaultRuntimeCopyMap(byLocale) {
    const out = {};
    for (const loc of RUNTIME_COPY_LOCALES) {
      out[loc] = { ...(byLocale[loc] || byLocale.zh || {}) };
    }
    return out;
  }

  function makeSettingsHeaderLayers() {
    const btnStyle = {
      background: "rgba(20, 26, 34, 0.9)",
      borderRadius: 4,
      border: "1px solid rgba(196, 168, 130, 0.25)",
    };
    const btnText = { fontSize: 13, color: "", fontFamily: "body", letterSpacing: 0.08, textAlign: "center" };
    return [
      {
        id: "st_title",
        name: "标题",
        type: "text",
        system: true,
        layerKind: "decoration",
        role: "settings-title",
        rect: { x: 0, y: 0, w: 200, h: 56 },
        textStyle: { fontSize: 24, color: "", fontFamily: "serif", letterSpacing: 0.2 },
        previewText: "设置",
      },
      ...makeInteractiveButtonLayers({
        id: "st_close",
        name: "返回",
        rolePrefix: "settings-close",
        rect: { x: 1746, y: SETTINGS_HEADER_BTN_Y, w: SETTINGS_CLOSE_BTN_W, h: SETTINGS_HEADER_BTN_H },
        bgShape: { ...btnStyle },
        labelText: "返回",
        labelTextStyle: { ...btnText },
      }),
    ];
  }

  function makeSettingsBodyLayers() {
    const controlStyle = {
      background: "rgba(16, 20, 28, 0.85)",
      borderRadius: 4,
      border: "1px solid rgba(196, 168, 130, 0.18)",
    };
    const labelText = { fontSize: 16, color: "", fontFamily: "body", letterSpacing: 0.06 };
    const bodyW = DEFAULT_SETTINGS_LAYOUTS["settings-body"].rect.w;
    const rowW = bodyW - 160;
    return [
      {
        id: "st_bgm_lbl",
        name: "BGM 标签",
        type: "text",
        system: true,
        role: "settings-bgm-label",
        rect: { x: 80, y: 200, w: 320, h: 40 },
        textStyle: { ...labelText },
        previewText: "BGM 音量",
      },
      {
        id: "st_bgm_ctrl",
        name: "BGM 滑条区",
        type: "shape",
        system: true,
        role: "settings-bgm-control",
        rect: { x: 80, y: 248, w: rowW, h: 48 },
        shape: { ...controlStyle },
      },
      {
        id: "st_se_lbl",
        name: "音效标签",
        type: "text",
        system: true,
        role: "settings-se-label",
        rect: { x: 80, y: 380, w: 320, h: 40 },
        textStyle: { ...labelText },
        previewText: "音效音量",
      },
      {
        id: "st_se_ctrl",
        name: "音效滑条区",
        type: "shape",
        system: true,
        role: "settings-se-control",
        rect: { x: 80, y: 428, w: rowW, h: 48 },
        shape: { ...controlStyle },
      },
      {
        id: "st_spd_lbl",
        name: "文字速度标签",
        type: "text",
        system: true,
        role: "settings-text-speed-label",
        rect: { x: 80, y: 560, w: 320, h: 40 },
        textStyle: { ...labelText },
        previewText: "文字速度",
      },
      {
        id: "st_spd_ctrl",
        name: "文字速度滑条区",
        type: "shape",
        system: true,
        role: "settings-text-speed-control",
        rect: { x: 80, y: 608, w: rowW, h: 48 },
        shape: { ...controlStyle },
      },
      {
        id: "st_lang_lbl",
        name: "语言标签",
        type: "text",
        system: true,
        role: "settings-language-label",
        rect: { x: 80, y: 740, w: 320, h: 40 },
        textStyle: { ...labelText },
        previewText: "语言",
      },
      {
        id: "st_lang_ctrl",
        name: "语言选择区",
        type: "shape",
        system: true,
        role: "settings-language-control",
        rect: { x: 80, y: 788, w: 360, h: 48 },
        shape: { ...controlStyle },
      },
    ];
  }

  function makePlayHeaderLayers() {
    const btnStyle = {
      background: "rgba(20, 26, 34, 0.9)",
      borderRadius: 4,
      border: "1px solid rgba(196, 168, 130, 0.25)",
    };
    const btnText = { fontSize: 13, color: "", fontFamily: "body", letterSpacing: 0.08, textAlign: "center" };
    return [
      {
        id: "pl_title",
        name: "标题",
        type: "text",
        system: true,
        layerKind: "decoration",
        role: "play-title",
        rect: { x: 0, y: 0, w: 400, h: 56 },
        textStyle: { fontSize: 24, color: "", fontFamily: "serif", letterSpacing: 0.2 },
        previewText: "玩法",
      },
      ...makeInteractiveButtonLayers({
        id: "pl_close",
        name: "关闭",
        rolePrefix: "play-close",
        rect: { x: 1746, y: PLAY_HEADER_BTN_Y, w: PLAY_CLOSE_BTN_W, h: PLAY_HEADER_BTN_H },
        bgShape: { ...btnStyle },
        labelText: "关闭",
        labelTextStyle: { ...btnText },
      }),
    ];
  }

  function makePlayBodyLayers() {
    const btnStyle = {
      background: "rgba(20, 26, 34, 0.9)",
      borderRadius: 4,
      border: "1px solid rgba(196, 168, 130, 0.25)",
    };
    const btnText = { fontSize: 15, color: "", fontFamily: "body", letterSpacing: 0.06, textAlign: "center" };
    const labelText = { fontSize: 18, color: "", fontFamily: "body", lineHeight: 1.5, letterSpacing: 0.04 };
    const bodyW = DEFAULT_PLAY_LAYOUTS["play-body"].rect.w;
    return [
      {
        id: "pl_hint",
        name: "提示文案",
        type: "text",
        system: true,
        layerKind: "decoration",
        role: "play-hint",
        rect: { x: 80, y: 120, w: bodyW - 160, h: 120 },
        textStyle: { ...labelText },
        previewText: "在此放置玩法内容",
      },
      ...makeInteractiveButtonLayers({
        id: "pl_primary",
        name: "主操作",
        rolePrefix: "play-primary",
        rect: { x: Math.round((bodyW - 240) / 2) + 80, y: 720, w: 240, h: 48 },
        bgShape: { ...btnStyle },
        labelText: "确定",
        labelTextStyle: { ...btnText },
      }),
    ];
  }

  function defaultPlayScreenComponents() {
    const overlayLayers = DEFAULT_PLAY_OVERLAY_INTERNAL_LAYERS.map((l) => normalizeInternalLayer(l, l));
    const headerLayers = makePlayHeaderLayers().map((l) => normalizeInternalLayer(l, l));
    const bodyLayers = makePlayBodyLayers().map((l) => normalizeInternalLayer(l, l));
    return {
      "play-overlay": {
        layout: { ...DEFAULT_PLAY_LAYOUTS["play-overlay"], rect: { ...DEFAULT_PLAY_LAYOUTS["play-overlay"].rect } },
        internalLayers: overlayLayers,
        internalLayerOrder: overlayLayers.map((l) => l.id),
      },
      "play-header": {
        layout: { ...DEFAULT_PLAY_LAYOUTS["play-header"], rect: { ...DEFAULT_PLAY_LAYOUTS["play-header"].rect } },
        internalLayers: headerLayers,
        internalLayerOrder: headerLayers.map((l) => l.id),
      },
      "play-body": {
        layout: { ...DEFAULT_PLAY_LAYOUTS["play-body"], rect: { ...DEFAULT_PLAY_LAYOUTS["play-body"].rect } },
        internalLayers: bodyLayers,
        internalLayerOrder: bodyLayers.map((l) => l.id),
      },
    };
  }

  function defaultPlayScreen(playId, name) {
    const id = trimStr(playId);
    return {
      playId: id,
      name: trimStr(name) || id,
      layerOrder: ["play-overlay", "play-header", "play-body"],
      runtimeCopy: buildDefaultRuntimeCopyMap(PLAY_RUNTIME_COPY_BY_LOCALE),
      components: defaultPlayScreenComponents(),
    };
  }

  const DEFAULT_HISTORY_MAX_ENTRIES = 100;

  const HISTORY_LAYOUT_SELECTORS = {
    "history-overlay": "#history-overlay",
    "history-header": "#history-header",
    "history-list": "#history-list",
    "history-entry-template": "#history-entry-template",
  };

  const DEFAULT_HISTORY_LAYOUTS = {
    "history-overlay": {
      mode: "fullscreen",
      rect: { x: 0, y: 0, w: CANVAS_W, h: CANVAS_H },
      anchor: "center",
    },
    "history-header": {
      mode: "custom",
      rect: { x: 32, y: 24, w: 1856, h: 56 },
      anchor: "top-left",
    },
    "history-list": {
      mode: "custom",
      rect: { x: 32, y: 96, w: 1856, h: 944 },
      anchor: "top-left",
    },
    "history-entry-template": {
      mode: "custom",
      rect: { x: 32, y: 96, w: 1856, h: 108 },
      anchor: "top-left",
    },
  };

  const HISTORY_INTERNAL_LAYER_COMPONENT_IDS = [
    "history-overlay",
    "history-header",
    "history-entry-template",
  ];

  const HISTORY_SYSTEM_LAYER_IDS = [
    "history-overlay",
    "history-header",
    "history-list",
    "history-entry-template",
  ];

  const HISTORY_DRAGGABLE_COMPONENT_IDS = [
    "history-overlay",
    "history-header",
    "history-list",
    "history-entry-template",
  ];

  const HISTORY_HEADER_BTN_H = 40;
  const HISTORY_HEADER_BTN_Y = 8;
  const HISTORY_CLOSE_BTN_W = 110;

  const DEFAULT_HISTORY_OVERLAY_INTERNAL_LAYERS = [
    {
      id: "hi_bg",
      name: "背景",
      type: "shape",
      system: true,
      role: "overlay",
      rect: { x: 0, y: 0, w: CANVAS_W, h: CANVAS_H },
      shape: {
        background: "rgba(13, 17, 23, 0.98)",
        borderRadius: 0,
        border: "",
      },
    },
  ];

  const DEFAULT_HISTORY_RUNTIME_COPY = {
    title: "对话历史",
    empty: "暂无对话记录",
    playVoiceTitle: "播放语音",
    voiceUnavailable: "无语音",
  };

  const HISTORY_RUNTIME_COPY_BY_LOCALE = {
    zh: DEFAULT_HISTORY_RUNTIME_COPY,
    en: {
      title: "Dialogue History",
      empty: "No dialogue yet",
      playVoiceTitle: "Play voice",
      voiceUnavailable: "No voice",
    },
    ja: {
      title: "対話履歴",
      empty: "対話記録はありません",
      playVoiceTitle: "ボイスを再生",
      voiceUnavailable: "ボイスなし",
    },
  };

  function makeHistoryHeaderLayers() {
    const btnStyle = {
      background: "rgba(20, 26, 34, 0.9)",
      borderRadius: 4,
      border: "1px solid rgba(196, 168, 130, 0.25)",
    };
    const btnText = { fontSize: 13, color: "", fontFamily: "body", letterSpacing: 0.08, textAlign: "center" };
    return [
      {
        id: "hi_title",
        name: "标题",
        type: "text",
        system: true,
        layerKind: "decoration",
        role: "history-title",
        rect: { x: 0, y: 0, w: 240, h: 56 },
        textStyle: { fontSize: 24, color: "", fontFamily: "serif", letterSpacing: 0.2 },
        previewText: "对话历史",
      },
      ...makeInteractiveButtonLayers({
        id: "hi_close",
        name: "返回",
        rolePrefix: "history-close",
        rect: { x: 1746, y: HISTORY_HEADER_BTN_Y, w: HISTORY_CLOSE_BTN_W, h: HISTORY_HEADER_BTN_H },
        bgShape: { ...btnStyle },
        labelText: "返回",
        labelTextStyle: { ...btnText },
      }),
    ];
  }

  function makeHistoryEntryTemplateLayers() {
    const w = DEFAULT_HISTORY_LAYOUTS["history-entry-template"].rect.w;
    const h = DEFAULT_HISTORY_LAYOUTS["history-entry-template"].rect.h;
    const btnStyle = {
      background: "rgba(20, 26, 34, 0.9)",
      borderRadius: 4,
      border: "1px solid rgba(196, 168, 130, 0.25)",
    };
    const btnText = { fontSize: 12, color: "", fontFamily: "body", letterSpacing: 0.06, textAlign: "center" };
    return [
      {
        id: "hi_entry_bg",
        name: "条目底",
        type: "shape",
        system: true,
        role: "history-entry-bg",
        rect: { x: 0, y: 0, w, h },
        shape: {
          background: "rgba(16, 20, 28, 0.85)",
          borderRadius: 4,
          border: "1px solid rgba(196, 168, 130, 0.18)",
        },
      },
      {
        id: "hi_entry_avatar",
        name: "头像",
        type: "shape",
        system: true,
        role: "history-entry-avatar",
        rect: { x: 12, y: 14, w: 80, h: 80 },
        shape: {
          background: "rgba(20, 26, 34, 0.9)",
          borderRadius: 4,
          border: "1px solid rgba(196, 168, 130, 0.25)",
        },
      },
      {
        id: "hi_entry_speaker",
        name: "名称",
        type: "text",
        system: true,
        role: "history-entry-speaker",
        rect: { x: 108, y: 14, w: 320, h: 28 },
        textStyle: { fontSize: 16, color: "", fontFamily: "serif", letterSpacing: 0.08 },
        previewText: "角色名",
      },
      {
        id: "hi_entry_text",
        name: "台词",
        type: "text",
        system: true,
        role: "history-entry-text",
        rect: { x: 108, y: 46, w: w - 260, h: 52 },
        textStyle: { fontSize: 14, color: "", fontFamily: "body", lineHeight: 1.45 },
        previewText: "台词内容",
      },
      ...makeInteractiveButtonLayers({
        id: "hi_entry_voice",
        name: "播放语音",
        rolePrefix: "history-entry-voice",
        rect: { x: w - 132, y: 34, w: 120, h: 40 },
        bgShape: { ...btnStyle },
        labelText: "▸",
        labelTextStyle: { ...btnText },
      }),
    ];
  }

  function resolveScreenId(screenId) {
    const id = trimStr(screenId) || DEFAULT_SCREEN_ID;
    return SCREEN_IDS.includes(id) ? id : DEFAULT_SCREEN_ID;
  }

  function parsePlayEditorScreenId(screenId) {
    const id = trimStr(screenId);
    if (!id.startsWith(PLAY_SCREEN_PREFIX)) return null;
    const playId = id.slice(PLAY_SCREEN_PREFIX.length);
    return playId && /^[a-z][a-z0-9-]*$/.test(playId) ? playId : null;
  }

  function makePlayEditorScreenId(playId) {
    return `${PLAY_SCREEN_PREFIX}${trimStr(playId)}`;
  }

  function screenUsesPlayRuntime(screenId) {
    return !!parsePlayEditorScreenId(screenId);
  }

  function parseOverlayEditorScreenId(screenId) {
    const id = trimStr(screenId);
    if (!id.startsWith(OVERLAY_SCREEN_PREFIX)) return null;
    const overlayId = id.slice(OVERLAY_SCREEN_PREFIX.length);
    return isSafeOverlayId(overlayId) ? overlayId : null;
  }

  function makeOverlayEditorScreenId(overlayId) {
    return `${OVERLAY_SCREEN_PREFIX}${trimStr(overlayId)}`;
  }

  function screenUsesOverlayRuntime(screenId) {
    return !!parseOverlayEditorScreenId(screenId);
  }

  function isSafeOverlayId(id) {
    return /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(String(id || ""));
  }

  function resolveEditorScreenId(screenId) {
    const id = trimStr(screenId);
    if (screenUsesPlayRuntime(id)) return id;
    if (screenUsesOverlayRuntime(id)) return id;
    return resolveScreenId(id);
  }

  function listPlayScreenIds(ui) {
    const plays = normalizeUi(ui).playScreens;
    if (!plays || typeof plays !== "object") return [];
    return Object.keys(plays).filter((id) => /^[a-z][a-z0-9-]*$/.test(id));
  }

  function listEditorScreenIds(ui, playDefs) {
    return listScreenAssets(ui, playDefs).map((a) => a.editorId);
  }

  function listScreenAssets(ui, playDefs) {
    const cfg = normalizeUi(ui);
    const out = [];
    for (const id of SCREEN_IDS) {
      out.push({
        id: id,
        editorId: id,
        kind: "system",
        name: SCREEN_LABELS[id] || id,
      });
    }
    for (const [oid, ov] of Object.entries(cfg.overlays || {})) {
      if (!isSafeOverlayId(oid)) continue;
      out.push({
        id: oid,
        editorId: makeOverlayEditorScreenId(oid),
        kind: "overlay",
        name: trimStr(ov?.name) || oid,
      });
    }
    const manifestIds = new Set();
    if (Array.isArray(playDefs)) {
      for (const play of playDefs) {
        const id = trimStr(play?.id);
        if (!id || play.uiKit === false) continue;
        manifestIds.add(id);
        out.push({
          id: id,
          editorId: makePlayEditorScreenId(id),
          kind: "play",
          name: getPlayScreenLabel(cfg, id, play.name),
        });
      }
    }
    for (const playId of listPlayScreenIds(ui)) {
      if (manifestIds.size && !manifestIds.has(playId)) continue;
      const editorId = makePlayEditorScreenId(playId);
      if (out.some((a) => a.editorId === editorId)) continue;
      out.push({
        id: playId,
        editorId: editorId,
        kind: "play",
        name: getPlayScreenLabel(cfg, playId, playId),
      });
    }
    return out;
  }

  function getPlayScreenLabel(ui, playId, fallbackName) {
    const screen = normalizeUi(ui).playScreens?.[playId];
    return trimStr(screen?.name) || trimStr(fallbackName) || playId;
  }

  function screenUsesGameRuntime(screenId) {
    if (screenUsesPlayRuntime(screenId) || screenUsesOverlayRuntime(screenId)) return false;
    return resolveScreenId(screenId) === "game";
  }

  function screenUsesSaveRuntime(screenId) {
    return resolveScreenId(screenId) === "save";
  }

  function screenUsesSettingsRuntime(screenId) {
    return resolveScreenId(screenId) === "settings";
  }

  function screenUsesHistoryRuntime(screenId) {
    return resolveScreenId(screenId) === "history";
  }

  function screenUsesTitleRuntime(screenId) {
    return resolveScreenId(screenId) === "title";
  }

  function internalLayerComponentIdsForScreen(screenId) {
    if (screenUsesPlayRuntime(screenId)) return PLAY_INTERNAL_LAYER_COMPONENT_IDS;
    if (screenUsesOverlayRuntime(screenId)) return [];
    const sid = resolveScreenId(screenId);
    if (sid === "game") return INTERNAL_LAYER_COMPONENT_IDS;
    if (sid === "save") return SAVE_INTERNAL_LAYER_COMPONENT_IDS;
    if (sid === "settings") return SETTINGS_INTERNAL_LAYER_COMPONENT_IDS;
    if (sid === "history") return HISTORY_INTERNAL_LAYER_COMPONENT_IDS;
    return TITLE_INTERNAL_LAYER_COMPONENT_IDS;
  }

  function systemLayerIdsForScreen(screenId) {
    if (screenUsesPlayRuntime(screenId)) return PLAY_SYSTEM_LAYER_IDS;
    if (screenUsesOverlayRuntime(screenId)) return [];
    const sid = resolveScreenId(screenId);
    if (sid === "game") return SYSTEM_LAYER_IDS;
    if (sid === "save") return SAVE_SYSTEM_LAYER_IDS;
    if (sid === "settings") return SETTINGS_SYSTEM_LAYER_IDS;
    if (sid === "history") return HISTORY_SYSTEM_LAYER_IDS;
    return TITLE_SYSTEM_LAYER_IDS;
  }

  function draggableComponentIdsForScreen(screenId) {
    if (screenUsesPlayRuntime(screenId)) return PLAY_DRAGGABLE_COMPONENT_IDS;
    if (screenUsesOverlayRuntime(screenId)) return [];
    const sid = resolveScreenId(screenId);
    if (sid === "game") return DRAGGABLE_COMPONENT_IDS;
    if (sid === "save") return SAVE_DRAGGABLE_COMPONENT_IDS;
    if (sid === "settings") return SETTINGS_DRAGGABLE_COMPONENT_IDS;
    if (sid === "history") return HISTORY_DRAGGABLE_COMPONENT_IDS;
    return TITLE_DRAGGABLE_COMPONENT_IDS;
  }

  function layoutSelectorsForScreen(screenId) {
    if (screenUsesPlayRuntime(screenId)) return PLAY_LAYOUT_SELECTORS;
    if (screenUsesOverlayRuntime(screenId)) return {};
    const sid = resolveScreenId(screenId);
    if (sid === "game") return LAYOUT_SELECTORS;
    if (sid === "save") return SAVE_LAYOUT_SELECTORS;
    if (sid === "settings") return SETTINGS_LAYOUT_SELECTORS;
    if (sid === "history") return HISTORY_LAYOUT_SELECTORS;
    return TITLE_LAYOUT_SELECTORS;
  }

  function normalizeSaveGrid(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const cols = Math.max(1, Math.min(20, Math.round(numOr(src.cols, SAVE_GRID_COLS))));
    const rows = Math.max(1, Math.min(10, Math.round(numOr(src.rows, SAVE_GRID_ROWS))));
    const gap = Math.max(0, Math.round(numOr(src.gap, SAVE_GRID_GAP)));
    return { cols, rows, gap };
  }

  function getSaveGrid(ui) {
    const grid = getScreenData(normalizeUi(ui), "save")?.components?.["save-slot-grid"]?.grid;
    return normalizeSaveGrid(grid);
  }

  function getSavePageSize(ui) {
    const g = getSaveGrid(ui);
    return g.cols * g.rows;
  }

  function normalizeSaveRuntimeCopy(raw, locale = "zh") {
    const loc = resolveRuntimeLocale(locale);
    const map = coerceRuntimeCopyByLocale(raw);
    const src = map[loc] || {};
    const defaults = SAVE_RUNTIME_COPY_BY_LOCALE[loc] || SAVE_RUNTIME_COPY_BY_LOCALE.zh;
    const out = {};
    for (const [key, fallback] of Object.entries(defaults)) {
      out[key] = trimStr(src[key]) || fallback;
    }
    return out;
  }

  function ensureSaveRuntimeCopy(cfg) {
    const screen = cfg.screens?.save;
    if (!screen) return cfg;
    screen.runtimeCopy = coerceRuntimeCopyByLocale(screen.runtimeCopy);
    return cfg;
  }

  function getSaveRuntimeCopy(ui, locale) {
    const loc = resolveRuntimeLocale(
      locale ||
        (typeof VNSettings !== "undefined" ? VNSettings.read().locale : null) ||
        "zh",
    );
    return normalizeSaveRuntimeCopy(getScreenData(normalizeUi(ui), "save")?.runtimeCopy, loc);
  }

  function getSaveInternalPreviewText(ui, componentId, role) {
    const layer = getInternalLayers(ui, componentId, "save").find((l) => l.role === role);
    return trimStr(layer?.previewText);
  }

  function getSettingsInternalPreviewText(ui, componentId, role) {
    const layer = getInternalLayers(ui, componentId, "settings").find((l) => l.role === role);
    return trimStr(layer?.previewText);
  }

  function normalizeTitleRuntimeCopy(raw, locale = "zh") {
    const loc = resolveRuntimeLocale(locale);
    const map = coerceRuntimeCopyByLocale(raw);
    const src = map[loc] || {};
    const defaults = TITLE_RUNTIME_COPY_BY_LOCALE[loc] || TITLE_RUNTIME_COPY_BY_LOCALE.zh;
    const out = {};
    for (const [key, fallback] of Object.entries(defaults)) {
      out[key] = trimStr(src[key]) || fallback;
    }
    return out;
  }

  function ensureTitleRuntimeCopy(cfg) {
    const screen = cfg.screens?.title;
    if (!screen) return cfg;
    screen.runtimeCopy = coerceRuntimeCopyByLocale(screen.runtimeCopy);
    return cfg;
  }

  function getTitleRuntimeCopy(ui, locale) {
    const loc = resolveRuntimeLocale(
      locale ||
        (typeof VNSettings !== "undefined" ? VNSettings.read().locale : null) ||
        "zh",
    );
    return normalizeTitleRuntimeCopy(getScreenData(normalizeUi(ui), "title")?.runtimeCopy, loc);
  }

  function setTitleRuntimeCopy(ui, patch, locale = "zh") {
    const cfg = normalizeUi(ui);
    const screen = cfg.screens?.title;
    if (!screen) return cfg;
    const loc = resolveRuntimeLocale(locale);
    const map = coerceRuntimeCopyByLocale(screen.runtimeCopy);
    map[loc] = { ...map[loc], ...(patch && typeof patch === "object" ? patch : {}) };
    screen.runtimeCopy = map;
    return cfg;
  }

  function normalizeHudRuntimeCopy(raw, locale = "zh") {
    const loc = resolveRuntimeLocale(locale);
    const map = coerceRuntimeCopyByLocale(raw);
    const src = map[loc] || {};
    const defaults = HUD_RUNTIME_COPY_BY_LOCALE[loc] || HUD_RUNTIME_COPY_BY_LOCALE.zh;
    const out = {};
    for (const [key, fallback] of Object.entries(defaults)) {
      out[key] = trimStr(src[key]) || fallback;
    }
    return out;
  }

  function ensureHudRuntimeCopy(cfg) {
    const screen = cfg.screens?.game;
    if (!screen) return cfg;
    screen.hudRuntimeCopy = coerceRuntimeCopyByLocale(screen.hudRuntimeCopy);
    return cfg;
  }

  function getHudRuntimeCopy(ui, locale) {
    const loc = resolveRuntimeLocale(
      locale ||
        (typeof VNSettings !== "undefined" ? VNSettings.read().locale : null) ||
        "zh",
    );
    return normalizeHudRuntimeCopy(getScreenData(normalizeUi(ui), "game")?.hudRuntimeCopy, loc);
  }

  function setHudRuntimeCopy(ui, patch, locale = "zh") {
    const cfg = normalizeUi(ui);
    const screen = cfg.screens?.game;
    if (!screen) return cfg;
    const loc = resolveRuntimeLocale(locale);
    const map = coerceRuntimeCopyByLocale(screen.hudRuntimeCopy);
    map[loc] = { ...map[loc], ...(patch && typeof patch === "object" ? patch : {}) };
    screen.hudRuntimeCopy = map;
    return cfg;
  }

  function normalizeHistoryRuntimeCopy(raw, locale = "zh") {
    const loc = resolveRuntimeLocale(locale);
    const map = coerceRuntimeCopyByLocale(raw);
    const src = map[loc] || {};
    const defaults = HISTORY_RUNTIME_COPY_BY_LOCALE[loc] || HISTORY_RUNTIME_COPY_BY_LOCALE.zh;
    const out = {};
    for (const [key, fallback] of Object.entries(defaults)) {
      out[key] = trimStr(src[key]) || fallback;
    }
    return out;
  }

  function ensureHistoryRuntimeCopy(cfg) {
    const screen = cfg.screens?.history;
    if (!screen) return cfg;
    screen.runtimeCopy = coerceRuntimeCopyByLocale(screen.runtimeCopy);
    return cfg;
  }

  function getHistoryRuntimeCopy(ui, locale) {
    const loc = resolveRuntimeLocale(
      locale ||
        (typeof VNSettings !== "undefined" ? VNSettings.read().locale : null) ||
        "zh",
    );
    return normalizeHistoryRuntimeCopy(
      getScreenData(normalizeUi(ui), "history")?.runtimeCopy,
      loc,
    );
  }

  function getHistoryMaxEntries(ui) {
    const cfg = normalizeUi(ui);
    const raw = getScreenData(cfg, "history")?.maxEntries;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 1) return DEFAULT_HISTORY_MAX_ENTRIES;
    return Math.min(500, Math.floor(n));
  }

  function setHistoryMaxEntries(ui, maxEntries) {
    const cfg = normalizeUi(ui);
    const screen = cfg.screens?.history;
    if (!screen) return cfg;
    const n = Number(maxEntries);
    screen.maxEntries = !Number.isFinite(n) || n < 1
      ? DEFAULT_HISTORY_MAX_ENTRIES
      : Math.min(500, Math.floor(n));
    return cfg;
  }

  function setHistoryRuntimeCopy(ui, patch, locale = "zh") {
    const cfg = normalizeUi(ui);
    const screen = cfg.screens?.history;
    if (!screen) return cfg;
    const loc = resolveRuntimeLocale(locale);
    const map = coerceRuntimeCopyByLocale(screen.runtimeCopy);
    map[loc] = { ...map[loc], ...(patch && typeof patch === "object" ? patch : {}) };
    screen.runtimeCopy = map;
    return cfg;
  }

  function getHistoryInternalPreviewText(ui, componentId, role) {
    const layer = getInternalLayers(ui, componentId, "history").find((l) => l.role === role);
    return trimStr(layer?.previewText);
  }

  function computeSaveSlotCellSize(grid, gridLayoutRect) {
    const g = normalizeSaveGrid(grid);
    const r = normalizeRect(gridLayoutRect);
    const w = Math.max(MIN_INTERNAL_RECT, Math.floor((r.w - (g.cols - 1) * g.gap) / g.cols));
    const h = Math.max(MIN_INTERNAL_RECT, Math.floor((r.h - (g.rows - 1) * g.gap) / g.rows));
    return { w, h };
  }

  function syncSaveSlotTemplateLayout(cfg) {
    const gridComp = cfg.screens?.save?.components?.["save-slot-grid"];
    const tplComp = cfg.screens?.save?.components?.["save-slot-template"];
    if (!gridComp || !tplComp) return cfg;
    const layoutRect = gridComp.layout?.rect || DEFAULT_SAVE_LAYOUTS["save-slot-grid"].rect;
    const cell = computeSaveSlotCellSize(gridComp.grid, layoutRect);
    if (!tplComp.layout) tplComp.layout = normalizeLayout(null, "save-slot-template");
    tplComp.layout.rect = normalizeRect({ ...tplComp.layout.rect, w: cell.w, h: cell.h }, tplComp.layout.rect);
    const bg = tplComp.internalLayers?.find((l) => l.role === "save-slot-bg");
    if (bg) bg.rect = normalizeRect({ ...bg.rect, w: cell.w, h: cell.h }, bg.rect);
    const empty = tplComp.internalLayers?.find((l) => l.role === "save-slot-empty");
    if (empty) empty.rect = normalizeRect({ ...empty.rect, w: cell.w, h: cell.h }, empty.rect);
    return cfg;
  }

  function setSaveGrid(ui, grid) {
    const cfg = normalizeUi(ui);
    const comp = cfg.screens?.save?.components?.["save-slot-grid"];
    if (!comp) return cfg;
    comp.grid = normalizeSaveGrid({ ...comp.grid, ...grid });
    syncSaveSlotTemplateLayout(cfg);
    return cfg;
  }

  function setSaveRuntimeCopy(ui, patch, locale = "zh") {
    const cfg = normalizeUi(ui);
    const screen = cfg.screens?.save;
    if (!screen) return cfg;
    const loc = resolveRuntimeLocale(locale);
    const map = coerceRuntimeCopyByLocale(screen.runtimeCopy);
    map[loc] = { ...map[loc], ...(patch && typeof patch === "object" ? patch : {}) };
    screen.runtimeCopy = map;
    return cfg;
  }

  function normalizeSettingsRuntimeCopy(raw, locale = "zh") {
    const loc = resolveRuntimeLocale(locale);
    const map = coerceRuntimeCopyByLocale(raw);
    const src = map[loc] || {};
    const defaults = SETTINGS_RUNTIME_COPY_BY_LOCALE[loc] || SETTINGS_RUNTIME_COPY_BY_LOCALE.zh;
    const out = {};
    for (const [key, fallback] of Object.entries(defaults)) {
      out[key] = trimStr(src[key]) || fallback;
    }
    return out;
  }

  function ensureSettingsRuntimeCopy(cfg) {
    const screen = cfg.screens?.settings;
    if (!screen) return cfg;
    screen.runtimeCopy = coerceRuntimeCopyByLocale(screen.runtimeCopy);
    return cfg;
  }

  function getSettingsRuntimeCopy(ui, locale) {
    const loc = resolveRuntimeLocale(
      locale ||
        (typeof VNSettings !== "undefined" ? VNSettings.read().locale : null) ||
        "zh",
    );
    return normalizeSettingsRuntimeCopy(
      getScreenData(normalizeUi(ui), "settings")?.runtimeCopy,
      loc,
    );
  }

  function setSettingsRuntimeCopy(ui, patch, locale = "zh") {
    const cfg = normalizeUi(ui);
    const screen = cfg.screens?.settings;
    if (!screen) return cfg;
    const loc = resolveRuntimeLocale(locale);
    const map = coerceRuntimeCopyByLocale(screen.runtimeCopy);
    map[loc] = { ...map[loc], ...(patch && typeof patch === "object" ? patch : {}) };
    screen.runtimeCopy = map;
    return cfg;
  }

  function getScreenData(cfg, screenId) {
    const playId = parsePlayEditorScreenId(screenId);
    if (playId) return cfg.playScreens?.[playId] || null;
    const overlayId = parseOverlayEditorScreenId(screenId);
    if (overlayId) return cfg.overlays?.[overlayId] || null;
    const id = resolveScreenId(screenId);
    return cfg.screens?.[id] || null;
  }

  function defaultOverlayScreen(overlayId, name) {
    const id = trimStr(overlayId);
    return {
      id: id,
      name: trimStr(name) || id,
      backdrop: "rgba(0, 0, 0, 0.55)",
      entities: [],
      layerOrder: [],
    };
  }

  function ensureOverlays(cfg) {
    if (!cfg.overlays || typeof cfg.overlays !== "object") {
      cfg.overlays = {};
    }
    const out = {};
    for (const [rawId, raw] of Object.entries({ ...cfg.overlays })) {
      if (Object.keys(out).length >= MAX_OVERLAY_SCREENS) break;
      if (!isSafeOverlayId(rawId)) continue;
      const base = defaultOverlayScreen(rawId, raw?.name);
      const merged = mergeDeep(base, raw || {});
      merged.id = rawId;
      merged.name = trimStr(merged.name) || rawId;
      merged.backdrop = sanitizeCssColor(merged.backdrop, "rgba(0, 0, 0, 0.55)");
      const rawList = Array.isArray(merged.entities) ? merged.entities : [];
      const ents = [];
      const seen = new Set();
      for (const item of rawList) {
        if (ents.length >= MAX_ENTITIES_PER_SCREEN) break;
        const ent = normalizeEntity(item);
        if (!ent || seen.has(ent.id)) continue;
        seen.add(ent.id);
        ents.push(ent);
      }
      merged.entities = ents;
      merged.layerOrder = Array.isArray(merged.layerOrder)
        ? merged.layerOrder.filter((lid) => parseEntityLayerId(lid))
        : [];
      for (const ent of ents) {
        const lid = entityLayerLayerId(ent.id);
        if (!merged.layerOrder.includes(lid)) merged.layerOrder.push(lid);
      }
      out[rawId] = merged;
    }
    cfg.overlays = out;
    return cfg;
  }

  function ensureScreensIndex(cfg) {
    const index = [];
    for (const id of SCREEN_IDS) {
      index.push({ id: id, kind: "system", name: SCREEN_LABELS[id] || id });
    }
    for (const [oid, ov] of Object.entries(cfg.overlays || {})) {
      index.push({ id: oid, kind: "overlay", name: trimStr(ov?.name) || oid });
    }
    for (const [pid, ps] of Object.entries(cfg.playScreens || {})) {
      if (!/^[a-z][a-z0-9-]*$/.test(pid)) continue;
      index.push({ id: pid, kind: "play", name: trimStr(ps?.name) || pid });
    }
    cfg.screensIndex = index;
    return cfg;
  }

  function listOverlays(ui) {
    const cfg = normalizeUi(ui);
    return Object.keys(cfg.overlays || {}).map(function (id) {
      const ov = cfg.overlays[id];
      return { id: id, name: trimStr(ov?.name) || id, editorId: makeOverlayEditorScreenId(id) };
    });
  }

  function getOverlay(ui, overlayId) {
    const key = trimStr(overlayId);
    if (!key) return null;
    return normalizeUi(ui).overlays?.[key] || null;
  }

  function allocOverlayId(cfg) {
    const used = new Set(Object.keys(cfg.overlays || {}));
    for (var i = 1; i < 10000; i++) {
      var id = "screen_" + i;
      if (!used.has(id)) return id;
    }
    return "screen_" + Date.now().toString(36);
  }

  function addOverlay(ui, opts) {
    let cfg = normalizeUi(ui);
    if (!cfg.overlays) cfg.overlays = {};
    if (Object.keys(cfg.overlays).length >= MAX_OVERLAY_SCREENS) return cfg;
    const id = isSafeOverlayId(opts?.id) ? trimStr(opts.id) : allocOverlayId(cfg);
    if (cfg.overlays[id]) return cfg;
    cfg.overlays[id] = defaultOverlayScreen(id, opts?.name);
    cfg = normalizeUi(cfg);
    return cfg;
  }

  function removeOverlay(ui, overlayId) {
    const cfg = normalizeUi(ui);
    const key = trimStr(overlayId);
    if (!key || !cfg.overlays?.[key]) return cfg;
    delete cfg.overlays[key];
    ensureScreensIndex(cfg);
    return cfg;
  }

  function renameOverlay(ui, overlayId, name) {
    const cfg = normalizeUi(ui);
    const ov = cfg.overlays?.[trimStr(overlayId)];
    if (!ov) return cfg;
    ov.name = trimStr(name) || ov.name;
    ensureScreensIndex(cfg);
    return cfg;
  }

  function setOverlayBackdrop(ui, overlayId, backdrop, screenId) {
    const cfg = normalizeUi(ui);
    const key = trimStr(overlayId);
    const ov = cfg.overlays?.[key];
    if (!ov) return cfg;
    ov.backdrop = sanitizeCssColor(backdrop, ov.backdrop || "rgba(0, 0, 0, 0.55)");
    return cfg;
  }

  function normalizePlayRuntimeCopy(raw, locale = "zh") {
    const loc = resolveRuntimeLocale(locale);
    const map = coerceRuntimeCopyByLocale(raw);
    const src = map[loc] || {};
    const defaults = PLAY_RUNTIME_COPY_BY_LOCALE[loc] || PLAY_RUNTIME_COPY_BY_LOCALE.zh;
    const out = {};
    for (const [key, fallback] of Object.entries(defaults)) {
      out[key] = trimStr(src[key]) || fallback;
    }
    return out;
  }

  function ensurePlayScreensNormalized(cfg) {
    if (!cfg.playScreens || typeof cfg.playScreens !== "object") {
      cfg.playScreens = {};
      return cfg;
    }
    for (const [playId, raw] of Object.entries({ ...cfg.playScreens })) {
      if (!/^[a-z][a-z0-9-]*$/.test(playId)) {
        delete cfg.playScreens[playId];
        continue;
      }
      const base = defaultPlayScreen(playId, raw?.name);
      cfg.playScreens[playId] = mergeDeep(base, raw || {});
      cfg.playScreens[playId].playId = playId;
      cfg.playScreens[playId].runtimeCopy = coerceRuntimeCopyByLocale(cfg.playScreens[playId].runtimeCopy);
    }
    return cfg;
  }

  /**
   * 按 manifest 中的 play 扩展同步 ui.json.playScreens。
   * @param {object} ui
   * @param {Array<{id:string,name?:string,uiKit?:boolean}>} playDefs
   * @param {{ prune?: boolean }} options
   */
  function syncPlayScreens(ui, playDefs, options = {}) {
    let cfg = normalizeUi(ui);
    const prune = options.prune !== false;
    const defs = Array.isArray(playDefs) ? playDefs : [];
    const allowed = new Set();

    for (const play of defs) {
      if (!play || play.uiKit === false) continue;
      const id = trimStr(play.id);
      if (!id || !/^[a-z][a-z0-9-]*$/.test(id)) continue;
      allowed.add(id);
      if (!cfg.playScreens[id]) {
        cfg.playScreens[id] = defaultPlayScreen(id, play.name);
      } else if (trimStr(play.name)) {
        cfg.playScreens[id].name = trimStr(play.name);
      }
    }

    if (prune && allowed.size > 0) {
      for (const id of Object.keys(cfg.playScreens)) {
        if (!allowed.has(id)) delete cfg.playScreens[id];
      }
    }

    cfg = normalizeUi(cfg);
    return cfg;
  }

  function getPlayRuntimeCopy(ui, playId, locale) {
    const loc = resolveRuntimeLocale(
      locale ||
        (typeof VNSettings !== "undefined" ? VNSettings.read().locale : null) ||
        "zh",
    );
    return normalizePlayRuntimeCopy(
      getScreenData(normalizeUi(ui), makePlayEditorScreenId(playId))?.runtimeCopy,
      loc,
    );
  }

  function setPlayRuntimeCopy(ui, playId, patch, locale = "zh") {
    const cfg = normalizeUi(ui);
    const screen = cfg.playScreens?.[trimStr(playId)];
    if (!screen) return cfg;
    const loc = resolveRuntimeLocale(locale);
    const map = coerceRuntimeCopyByLocale(screen.runtimeCopy);
    map[loc] = { ...map[loc], ...(patch && typeof patch === "object" ? patch : {}) };
    screen.runtimeCopy = map;
    return cfg;
  }

  function trimStr(v) {
    return String(v ?? "").trim();
  }

  function numOr(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function normalizeRotation(raw) {
    const n = numOr(raw, 0);
    return Math.round(n * 10) / 10;
  }

  function layoutRotationCss(deg) {
    const r = normalizeRotation(deg);
    if (!r) return "";
    return `transform: rotate(${r}deg) !important; transform-origin: center center !important;`;
  }

  function assetRectFromSlot(position, anchor, layout) {
    const w = layout.width;
    const h = layout.height;
    const px = position.x;
    const py = position.y;
    const a = anchor || "bottom-center";
    if (a === "center") {
      return { x: px - Math.round(w / 2), y: py - Math.round(h / 2), w, h };
    }
    if (a === "bottom-left") {
      return { x: px, y: py - h, w, h };
    }
    if (a === "bottom-right") {
      return { x: px - w, y: py - h, w, h };
    }
    return { x: px - Math.round(w / 2), y: py - h, w, h };
  }

  function slotPositionFromAssetRect(rect, anchor, layout) {
    const r = normalizeRect(rect);
    const w = layout.width ?? r.w;
    const h = layout.height ?? r.h;
    const a = anchor || "bottom-center";
    if (a === "center") {
      return { x: Math.round(r.x + w / 2), y: Math.round(r.y + h / 2) };
    }
    if (a === "bottom-left") {
      return { x: Math.round(r.x), y: Math.round(r.y + h) };
    }
    if (a === "bottom-right") {
      return { x: Math.round(r.x + w), y: Math.round(r.y + h) };
    }
    return { x: Math.round(r.x + w / 2), y: Math.round(r.y + h) };
  }

  function mergeDeep(base, patch) {
    if (!patch || typeof patch !== "object") return base;
    const out = Array.isArray(base) ? [...base] : { ...base };
    for (const [k, v] of Object.entries(patch)) {
      if (v && typeof v === "object" && !Array.isArray(v) && typeof out[k] === "object" && out[k] && !Array.isArray(out[k])) {
        out[k] = mergeDeep(out[k], v);
      } else {
        out[k] = v;
      }
    }
    return out;
  }

  function normalizeRect(raw, fallback) {
    const fb = fallback || { x: 0, y: 0, w: 100, h: 100 };
    return {
      x: Math.round(numOr(raw?.x, fb.x)),
      y: Math.round(numOr(raw?.y, fb.y)),
      w: Math.max(1, Math.round(numOr(raw?.w, fb.w))),
      h: Math.max(1, Math.round(numOr(raw?.h, fb.h))),
    };
  }

  function normalizeTextReveal(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const mode = trimStr(src.mode);
    return {
      mode: TEXT_REVEAL_MODES.includes(mode) ? mode : DEFAULT_TEXT_REVEAL.mode,
      respectGlobalTextSpeed: src.respectGlobalTextSpeed !== false,
      showHintAfterComplete: src.showHintAfterComplete !== false,
      clickSkipsReveal: src.clickSkipsReveal !== false,
    };
  }

  function ensureTextReveal(cfg) {
    const dlg = cfg.screens?.game?.components?.["dialogue-box"];
    if (!dlg) return cfg;
    dlg.textReveal = normalizeTextReveal(dlg.textReveal);
    return cfg;
  }

  function getTextReveal(ui) {
    const dlg = normalizeUi(ui).screens?.game?.components?.["dialogue-box"];
    return normalizeTextReveal(dlg?.textReveal);
  }

  function setTextReveal(ui, patch) {
    const cfg = normalizeUi(ui);
    const dlg = cfg.screens?.game?.components?.["dialogue-box"];
    if (!dlg) return cfg;
    dlg.textReveal = normalizeTextReveal({ ...normalizeTextReveal(dlg.textReveal), ...patch });
    return cfg;
  }

  function normalizeLayout(raw, componentId) {
    const fb = DEFAULT_LAYOUTS[componentId]
      || DEFAULT_TITLE_LAYOUTS[componentId]
      || DEFAULT_SAVE_LAYOUTS[componentId]
      || DEFAULT_SETTINGS_LAYOUTS[componentId]
      || DEFAULT_PLAY_LAYOUTS[componentId]
      || DEFAULT_HISTORY_LAYOUTS[componentId]
      || { mode: "custom", rect: { x: 0, y: 0, w: 100, h: 100 }, anchor: "top-left" };
    const src = raw && typeof raw === "object" ? raw : {};
    return {
      mode: trimStr(src.mode) || fb.mode,
      anchor: trimStr(src.anchor) || fb.anchor,
      rect: normalizeRect(src.rect, fb.rect),
    };
  }

  function ensureLayouts(cfg) {
    const gameComponents = cfg.screens?.game?.components;
    if (gameComponents) {
      for (const id of COMPONENT_LAYOUT_IDS) {
        const def = DEFAULT_LAYOUTS[id];
        if (!def) continue;
        if (!gameComponents[id]) gameComponents[id] = {};
        gameComponents[id].layout = normalizeLayout(gameComponents[id].layout, id);
      }
    }
    const titleComponents = cfg.screens?.title?.components;
    if (titleComponents) {
      for (const id of TITLE_INTERNAL_LAYER_COMPONENT_IDS) {
        const def = DEFAULT_TITLE_LAYOUTS[id];
        if (!def) continue;
        if (!titleComponents[id]) titleComponents[id] = {};
        titleComponents[id].layout = normalizeLayout(titleComponents[id].layout, id);
      }
    }
    const saveComponents = cfg.screens?.save?.components;
    if (saveComponents) {
      for (const id of SAVE_SYSTEM_LAYER_IDS) {
        const def = DEFAULT_SAVE_LAYOUTS[id];
        if (!def) continue;
        if (!saveComponents[id]) saveComponents[id] = {};
        if (def) {
          saveComponents[id].layout = normalizeLayout(saveComponents[id].layout, id);
        }
      }
      if (!saveComponents["save-slot-grid"]) saveComponents["save-slot-grid"] = {};
      saveComponents["save-slot-grid"].grid = normalizeSaveGrid(saveComponents["save-slot-grid"].grid);
      syncSaveSlotTemplateLayout(cfg);
    }
    const settingsComponents = cfg.screens?.settings?.components;
    if (settingsComponents) {
      for (const id of SETTINGS_SYSTEM_LAYER_IDS) {
        const def = DEFAULT_SETTINGS_LAYOUTS[id];
        if (!def) continue;
        if (!settingsComponents[id]) settingsComponents[id] = {};
        settingsComponents[id].layout = normalizeLayout(settingsComponents[id].layout, id);
      }
    }
    const historyComponents = cfg.screens?.history?.components;
    if (historyComponents) {
      for (const id of HISTORY_SYSTEM_LAYER_IDS) {
        const def = DEFAULT_HISTORY_LAYOUTS[id];
        if (!def) continue;
        if (!historyComponents[id]) historyComponents[id] = {};
        historyComponents[id].layout = normalizeLayout(historyComponents[id].layout, id);
      }
    }
    if (cfg.playScreens && typeof cfg.playScreens === "object") {
      for (const playId of Object.keys(cfg.playScreens)) {
        const components = cfg.playScreens[playId]?.components;
        if (!components) continue;
        for (const id of PLAY_SYSTEM_LAYER_IDS) {
          const def = DEFAULT_PLAY_LAYOUTS[id];
          if (!def) continue;
          if (!components[id]) components[id] = {};
          components[id].layout = normalizeLayout(components[id].layout, id);
        }
      }
    }
    return cfg;
  }

  function defaultLayerEditor() {
    return { visible: true, opacity: 1 };
  }

  function normalizeLayerEditor(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    let opacity = numOr(src.opacity, 1);
    if (opacity > 1) opacity = opacity / 100;
    return {
      visible: src.visible !== false,
      opacity: Math.min(1, Math.max(0, opacity)),
    };
  }

  function ensureLayerEditors(cfg) {
    for (const screenId of SCREEN_IDS) {
      const screen = getScreenData(cfg, screenId);
      if (!screen) continue;
      const components = screen.components;
      if (components) {
        for (const id of systemLayerIdsForScreen(screenId)) {
          if (!components[id]) components[id] = {};
          components[id].editor = normalizeLayerEditor(components[id].editor);
        }
      }
    }
    if (cfg.playScreens && typeof cfg.playScreens === "object") {
      for (const playId of Object.keys(cfg.playScreens)) {
        const screenId = makePlayEditorScreenId(playId);
        const screen = cfg.playScreens[playId];
        const components = screen?.components;
        if (!components) continue;
        for (const id of PLAY_SYSTEM_LAYER_IDS) {
          if (!components[id]) components[id] = {};
          components[id].editor = normalizeLayerEditor(components[id].editor);
        }
      }
    }
    const slots = cfg.screens?.game?.spriteSlots;
    if (slots) {
      for (const slot of slots) {
        slot.editor = normalizeLayerEditor(slot.editor);
      }
    }
    const spriteLayers = cfg.screens?.game?.spriteLayers;
    if (spriteLayers) {
      for (const layer of spriteLayers) {
        layer.editor = normalizeLayerEditor(layer.editor);
      }
    }
    const images = cfg.screens?.game?.imageLayers;
    if (images) {
      for (const img of images) {
        img.editor = normalizeLayerEditor(img.editor);
      }
    }
    const titleImages = cfg.screens?.title?.imageLayers;
    if (titleImages) {
      for (const img of titleImages) {
        img.editor = normalizeLayerEditor(img.editor);
      }
    }
    for (const screenId of SCREEN_IDS) {
      for (const ent of entitiesForScreen(cfg, screenId)) {
        ent.editor = normalizeLayerEditor(ent.editor);
      }
    }
    return cfg;
  }

  function normalizePosition(raw, fallback) {
    const fb = fallback || { x: 960, y: 886 };
    const src = raw && typeof raw === "object" ? raw : {};
    return {
      x: Math.round(numOr(src.x, fb.x)),
      y: Math.round(numOr(src.y, fb.y)),
    };
  }

  function rectToSlotPosition(rect) {
    const r = normalizeRect(rect);
    return { x: Math.round(r.x + r.w / 2), y: Math.round(r.y + r.h) };
  }

  function slotAnchorTransform(anchor) {
    const map = {
      "bottom-center": "translate(-50%, -100%)",
      center: "translate(-50%, -50%)",
      "bottom-left": "translate(0, -100%)",
      "bottom-right": "translate(-100%, -100%)",
    };
    return map[anchor] || map["bottom-center"];
  }

  function spriteAssetKey(character, expression) {
    return `${trimStr(character)}/${trimStr(expression)}`;
  }

  function bgAssetKey(name) {
    return trimStr(name);
  }

  function imageAssetKey(name) {
    return trimStr(name);
  }

  function normalizeSpriteAssetLayout(raw) {
    const fb = DEFAULT_SPRITE_ASSET_LAYOUT;
    const src = raw && typeof raw === "object" ? raw : {};
    const fit = trimStr(src.fit);
    return {
      x: Math.round(numOr(src.x, fb.x)),
      y: Math.round(numOr(src.y, fb.y)),
      width: Math.max(MIN_RECT_SIZE, Math.round(numOr(src.width ?? src.w, fb.width))),
      height: Math.max(MIN_RECT_SIZE, Math.round(numOr(src.height ?? src.h, fb.height))),
      fit: IMAGE_FIT_MODES.includes(fit) ? fit : fb.fit,
      rotation: normalizeRotation(src.rotation ?? fb.rotation),
    };
  }

  function normalizeBgAssetLayout(raw, fallbackFit) {
    const fb = { ...DEFAULT_BG_ASSET_LAYOUT, fit: fallbackFit || DEFAULT_BG_ASSET_LAYOUT.fit };
    const src = raw && typeof raw === "object" ? raw : {};
    const fit = trimStr(src.fit);
    return {
      x: Math.round(numOr(src.x, fb.x)),
      y: Math.round(numOr(src.y, fb.y)),
      width: Math.max(MIN_RECT_SIZE, Math.round(numOr(src.width ?? src.w, fb.width))),
      height: Math.max(MIN_RECT_SIZE, Math.round(numOr(src.height ?? src.h, fb.height))),
      fit: IMAGE_FIT_MODES.includes(fit) ? fit : fb.fit,
      rotation: normalizeRotation(src.rotation ?? fb.rotation),
    };
  }

  function ensureSpriteAssetLayout(cfg) {
    const game = cfg.screens?.game;
    if (!game) return cfg;
    if (!game.spriteAssetLayout || typeof game.spriteAssetLayout !== "object") {
      game.spriteAssetLayout = {};
    }
    const out = {};
    for (const [key, val] of Object.entries(game.spriteAssetLayout)) {
      const k = trimStr(key);
      if (!k) continue;
      out[k] = normalizeSpriteAssetLayout(val);
    }
    game.spriteAssetLayout = out;
    return cfg;
  }

  function ensureBgAssetLayout(cfg) {
    const game = cfg.screens?.game;
    if (!game) return cfg;
    // 废弃单图 bgAssetLayout：清空，避免与背景组混淆
    game.bgAssetLayout = {};
    return cfg;
  }

  function ensureBgGroupLayout(cfg) {
    const game = cfg.screens?.game;
    if (!game) return cfg;
    if (!game.bgGroupLayout || typeof game.bgGroupLayout !== "object") {
      game.bgGroupLayout = {};
    }
    const defaultFit = game.components?.["bg-layer"]?.fit === "contain" ? "contain" : "cover";
    const out = {};
    for (const [groupKey, planes] of Object.entries(game.bgGroupLayout)) {
      const gName = bgAssetKey(groupKey);
      if (!gName || !planes || typeof planes !== "object") continue;
      const planeOut = {};
      for (const [planeKey, val] of Object.entries(planes)) {
        const pId = trimStr(planeKey);
        if (!pId) continue;
        planeOut[pId] = normalizeBgAssetLayout(val, defaultFit);
      }
      out[gName] = planeOut;
    }
    game.bgGroupLayout = out;

    for (const layer of game.imageLayers || []) {
      if (!isSystemBackgroundImageLayer(layer)) continue;
      const gName = bgAssetKey(layer.assetName);
      if (!gName) continue;
      if (!game.bgGroupLayout[gName]) game.bgGroupLayout[gName] = {};
    }
    return cfg;
  }

  function normalizeImageAssetLayout(raw) {
    const fb = DEFAULT_IMAGE_ASSET_LAYOUT;
    const src = raw && typeof raw === "object" ? raw : {};
    const fit = trimStr(src.fit);
    return {
      x: Math.round(numOr(src.x, fb.x)),
      y: Math.round(numOr(src.y, fb.y)),
      width: Math.max(MIN_RECT_SIZE, Math.round(numOr(src.width ?? src.w, fb.width))),
      height: Math.max(MIN_RECT_SIZE, Math.round(numOr(src.height ?? src.h, fb.height))),
      fit: IMAGE_FIT_MODES.includes(fit) ? fit : fb.fit,
      rotation: normalizeRotation(src.rotation ?? fb.rotation),
    };
  }

  function ensureImageAssetLayout(cfg) {
    const game = cfg.screens?.game;
    if (!game) return cfg;
    if (!game.imageAssetLayout || typeof game.imageAssetLayout !== "object") {
      game.imageAssetLayout = {};
    }
    const out = {};
    for (const [key, val] of Object.entries(game.imageAssetLayout)) {
      const k = imageAssetKey(key);
      if (!k) continue;
      out[k] = normalizeImageAssetLayout(val);
    }
    game.imageAssetLayout = out;
    return cfg;
  }

  function ensureEditorPreview(cfg) {
    const game = cfg.screens?.game;
    if (!game) return cfg;
    const src = game.editorPreview && typeof game.editorPreview === "object" ? game.editorPreview : {};
    game.editorPreview = {
      character: trimStr(src.character),
      expression: trimStr(src.expression),
      background: trimStr(src.background),
      backgroundPlane: trimStr(src.backgroundPlane),
      // 转场编辑器预览：第一张/第二张背景组名
      transitionFrom: trimStr(src.transitionFrom),
      transitionTo: trimStr(src.transitionTo),
    };
    return cfg;
  }

  /** 立绘层景深：1=与镜头同速；>1 更近更快；<1 更远更慢 */
  function normalizeSpriteLayerDepth(raw) {
    const n = Number(raw);
    if (!Number.isFinite(n)) return 1;
    return Math.max(0, Math.min(5, n));
  }

  function ensureSpriteLayerDepth(cfg) {
    const game = cfg.screens?.game;
    if (!game) return cfg;
    game.spriteLayerDepth = normalizeSpriteLayerDepth(game.spriteLayerDepth);
    return cfg;
  }

  function getSpriteLayerDepth(ui) {
    return normalizeSpriteLayerDepth(normalizeUi(ui).screens.game.spriteLayerDepth);
  }

  function setSpriteLayerDepth(ui, depth) {
    const cfg = normalizeUi(ui);
    cfg.screens.game.spriteLayerDepth = normalizeSpriteLayerDepth(depth);
    return cfg;
  }

  function applySpriteLayerParallaxDepth(doc, ui) {
    const root = doc || document;
    const el = root.getElementById?.("sprite-layer") || root.querySelector?.("#sprite-layer");
    if (!el) return;
    el.dataset.depth = String(getSpriteLayerDepth(ui));
  }

  function normalizeSpriteSlot(raw, fallback) {
    const fb = fallback || DEFAULT_SPRITE_SLOTS[0];
    const src = raw && typeof raw === "object" ? raw : {};
    let position;
    if (src.position) {
      position = normalizePosition(src.position, fb.position);
    } else if (src.rect) {
      position = rectToSlotPosition(src.rect);
    } else {
      position = normalizePosition(null, fb.position);
    }
    const anchor = trimStr(src.anchor) || fb.anchor || "bottom-center";
    return {
      id: trimStr(src.id) || fb.id,
      name: trimStr(src.name) || fb.name,
      legacyPos: trimStr(src.legacyPos) || "",
      position,
      anchor: SLOT_ANCHORS.includes(anchor) ? anchor : "bottom-center",
      showLabelWhenPlaceholder: src.showLabelWhenPlaceholder !== false,
      editor: normalizeLayerEditor(src.editor),
    };
  }

  function migrateLegacySpriteSlots(cfg, raw) {
    const game = cfg.screens?.game;
    if (!game) return cfg;

    const components = game.components || {};
    const rawGame = raw?.screens?.game;
    const rawHadSlots = Array.isArray(rawGame?.spriteSlots) && rawGame.spriteSlots.length > 0;

    if (rawHadSlots) {
      delete components["sprite-left"];
      delete components["sprite-right"];
      return cfg;
    }

    const left = components["sprite-left"];
    const right = components["sprite-right"];
    if (left || right) {
      const leftRect = left?.layout?.rect || { x: 230, y: 182, w: 422, h: 704 };
      const rightRect = right?.layout?.rect || { x: 1268, y: 182, w: 422, h: 704 };
      game.spriteSlots = [
        normalizeSpriteSlot(
          {
            id: "slot_main",
            name: "主位",
            legacyPos: "左",
            position: rectToSlotPosition(leftRect),
            showLabelWhenPlaceholder: left?.showLabelWhenPlaceholder,
          },
          DEFAULT_SPRITE_SLOTS[0],
        ),
        normalizeSpriteSlot(
          {
            id: "slot_sub",
            name: "副位",
            legacyPos: "右",
            position: rectToSlotPosition(rightRect),
            showLabelWhenPlaceholder: right?.showLabelWhenPlaceholder,
          },
          DEFAULT_SPRITE_SLOTS[1],
        ),
      ];
      delete components["sprite-left"];
      delete components["sprite-right"];
      return cfg;
    }

    if (!Array.isArray(game.spriteSlots) || !game.spriteSlots.length) {
      game.spriteSlots = DEFAULT_SPRITE_SLOTS.map((s) => normalizeSpriteSlot(s, s));
    }
    return cfg;
  }

  function ensureSpriteSlots(cfg, raw) {
    const game = cfg.screens?.game;
    if (!game) return cfg;
    migrateLegacySpriteSlots(cfg, raw);
    game.spriteSlots = game.spriteSlots
      .map((slot, i) => normalizeSpriteSlot(slot, DEFAULT_SPRITE_SLOTS[i] || DEFAULT_SPRITE_SLOTS[0]))
      .slice(0, MAX_SPRITE_SLOTS);
    if (!game.spriteSlots.length) {
      game.spriteSlots = DEFAULT_SPRITE_SLOTS.map((s) => normalizeSpriteSlot(s, s));
    }
    return cfg;
  }

  function normalizeImageLayer(raw, fallback) {
    const fb = fallback || { id: "img_1", name: "图片1", file: "", fit: "contain", rect: { x: 760, y: 390, w: 400, h: 300 } };
    const src = raw && typeof raw === "object" ? raw : {};
    const fit = trimStr(src.fit);
    const isSystem = src.system === true || trimStr(src.id) === SYSTEM_BG_IMAGE_ID;
    return {
      id: trimStr(src.id) || fb.id,
      name: isSystem ? "背景" : (trimStr(src.name) || fb.name),
      system: isSystem,
      assetName: trimStr(src.assetName),
      file: trimStr(src.file),
      fit: IMAGE_FIT_MODES.includes(fit) ? fit : fb.fit,
      rect: normalizeRect(src.rect, fb.rect),
      editor: normalizeLayerEditor(src.editor),
    };
  }

  function isSystemBackgroundImageLayer(layer) {
    return !!layer && (layer.system === true || layer.id === SYSTEM_BG_IMAGE_ID);
  }

  function isSystemBackgroundImageLayerId(layerId) {
    const imageId = parseImageLayerLayerId(layerId);
    if (!imageId) return false;
    return imageId === SYSTEM_BG_IMAGE_ID;
  }

  function imageLayersForScreen(cfg, screenId) {
    const sid = resolveScreenId(screenId);
    if (sid === "save" || sid === "settings") return null;
    const screen = getScreenData(cfg, sid);
    if (!screen) return null;
    if (!Array.isArray(screen.imageLayers)) screen.imageLayers = [];
    return screen.imageLayers;
  }

  function ensureSystemBackgroundLayerForScreen(cfg, screenId) {
    const layers = imageLayersForScreen(cfg, screenId);
    if (!layers) return cfg;

    const fallback = {
      id: SYSTEM_BG_IMAGE_ID,
      name: "背景",
      fit: "cover",
      rect: { ...DEFAULT_SYSTEM_BG_RECT },
    };
    let bg = layers.find((l) => l.id === SYSTEM_BG_IMAGE_ID);
    if (!bg) {
      bg = normalizeImageLayer({ id: SYSTEM_BG_IMAGE_ID, name: "背景", system: true, fit: "cover", rect: { ...DEFAULT_SYSTEM_BG_RECT } }, fallback);
      layers.unshift(bg);
    } else {
      const idx = layers.indexOf(bg);
      bg = normalizeImageLayer({ ...bg, system: true, name: "背景" }, fallback);
      layers[idx] = bg;
      if (idx > 0) {
        layers.splice(idx, 1);
        layers.unshift(bg);
      }
    }

    return cfg;
  }

  function ensureImageLayersForScreen(cfg, screenId) {
    const layers = imageLayersForScreen(cfg, screenId);
    if (!layers) return cfg;
    ensureSystemBackgroundLayerForScreen(cfg, screenId);
    const normalized = layers
      .map((layer, i) => {
        if (isSystemBackgroundImageLayer(layer)) {
          return normalizeImageLayer(layer, {
            id: SYSTEM_BG_IMAGE_ID,
            name: "背景",
            fit: "cover",
            rect: { ...DEFAULT_SYSTEM_BG_RECT },
          });
        }
        return normalizeImageLayer(layer, { id: `img_${i + 1}`, name: `图片${i + 1}` });
      })
      .slice(0, MAX_IMAGE_LAYERS);
    const screen = getScreenData(cfg, screenId);
    if (screen) screen.imageLayers = normalized;
    ensureSystemBackgroundLayerForScreen(cfg, screenId);
    return cfg;
  }

  function ensureImageLayers(cfg) {
    for (const screenId of SCREEN_IDS) {
      ensureImageLayersForScreen(cfg, screenId);
    }
    return cfg;
  }


  function videoLayerLayerId(videoId) {
    return VIDEO_LAYER_PREFIX + String(videoId || "").trim();
  }

  function parseVideoLayerLayerId(layerId) {
    const id = String(layerId || "");
    if (!id.startsWith(VIDEO_LAYER_PREFIX)) return null;
    return id.slice(VIDEO_LAYER_PREFIX.length) || null;
  }

  function normalizeVideoLayer(raw, fallback) {
    const fb = fallback || {
      id: DEFAULT_VIDEO_LAYER_ID,
      name: "主视频",
      fit: "contain",
      rect: { ...DEFAULT_VIDEO_LAYER_RECT },
    };
    const src = raw && typeof raw === "object" ? raw : {};
    const fit = trimStr(src.fit);
    return {
      id: trimStr(src.id) || fb.id,
      name: trimStr(src.name) || fb.name,
      fit: VIDEO_FIT_MODES.includes(fit) ? fit : fb.fit,
      rect: normalizeRect(src.rect, fb.rect),
      editor: normalizeLayerEditor(src.editor),
    };
  }

  function videoLayersForScreen(cfg, screenId) {
    const sid = resolveScreenId(screenId);
    if (sid !== "game") return null;
    const screen = getScreenData(cfg, sid);
    if (!screen) return null;
    if (!Array.isArray(screen.videoLayers)) screen.videoLayers = [];
    return screen.videoLayers;
  }

  function ensureDefaultVideoLayerForScreen(cfg, screenId) {
    const layers = videoLayersForScreen(cfg, screenId);
    if (!layers) return cfg;
    const fallback = {
      id: DEFAULT_VIDEO_LAYER_ID,
      name: "主视频",
      fit: "contain",
      rect: { ...DEFAULT_VIDEO_LAYER_RECT },
    };
    let main = layers.find((l) => l.id === DEFAULT_VIDEO_LAYER_ID);
    if (!main) {
      layers.unshift(normalizeVideoLayer(fallback, fallback));
    } else {
      const idx = layers.indexOf(main);
      layers[idx] = normalizeVideoLayer({ ...main, id: DEFAULT_VIDEO_LAYER_ID }, fallback);
    }
    return cfg;
  }

  function ensureVideoLayersForScreen(cfg, screenId) {
    const layers = videoLayersForScreen(cfg, screenId);
    if (!layers) return cfg;
    ensureDefaultVideoLayerForScreen(cfg, screenId);
    const normalized = layers
      .map((layer, i) =>
        normalizeVideoLayer(layer, {
          id: i === 0 ? DEFAULT_VIDEO_LAYER_ID : `vid_${i + 1}`,
          name: i === 0 ? "主视频" : `视频${i + 1}`,
          fit: "contain",
          rect: { ...DEFAULT_VIDEO_LAYER_RECT },
        }),
      )
      .slice(0, MAX_VIDEO_LAYERS);
    const screen = getScreenData(cfg, screenId);
    if (screen) screen.videoLayers = normalized;
    ensureDefaultVideoLayerForScreen(cfg, screenId);
    return cfg;
  }

  function ensureVideoLayers(cfg) {
    ensureVideoLayersForScreen(cfg, "game");
    return cfg;
  }

  function getVideoLayers(ui, screenId) {
    const cfg = normalizeUi(ui);
    return videoLayersForScreen(cfg, resolveScreenId(screenId) || "game") || [];
  }

  function getVideoLayer(ui, videoId, screenId) {
    const id = String(videoId || "").trim();
    if (!id) return null;
    return getVideoLayers(ui, screenId).find((l) => l.id === id) || null;
  }

  function getDefaultVideoLayerId(ui) {
    const layers = getVideoLayers(ui, "game");
    if (layers.some((l) => l.id === DEFAULT_VIDEO_LAYER_ID)) return DEFAULT_VIDEO_LAYER_ID;
    if (layers.length) return layers[0].id;
    return DEFAULT_VIDEO_LAYER_ID;
  }

  function findVideoLayerInCfg(cfg, videoId, screenId) {
    const layers = videoLayersForScreen(cfg, resolveScreenId(screenId) || "game");
    if (!layers) return null;
    return layers.find((l) => l.id === videoId) || null;
  }

  /** 读取视频层画布矩形（与 imageLayers 同一套布局语言） */
  function getVideoLayerRect(ui, videoId, screenId) {
    const layer = getVideoLayer(ui, videoId, screenId);
    if (!layer) return { ...DEFAULT_VIDEO_LAYER_RECT };
    return { ...layer.rect };
  }

  function setVideoLayerRect(ui, videoId, rect, screenId) {
    const cfg = normalizeUi(ui);
    const layer = findVideoLayerInCfg(cfg, videoId, resolveScreenId(screenId) || "game");
    if (!layer) return cfg;
    layer.rect = normalizeRect(rect, layer.rect);
    return cfg;
  }

  function setVideoLayerFit(ui, videoId, fit, screenId) {
    const cfg = normalizeUi(ui);
    const layer = findVideoLayerInCfg(cfg, videoId, resolveScreenId(screenId) || "game");
    if (!layer) return cfg;
    layer.fit = VIDEO_FIT_MODES.includes(fit) ? fit : layer.fit;
    return cfg;
  }

  function addVideoLayer(ui, opts, screenId) {
    const options = opts && typeof opts === "object" ? opts : {};
    const cfg = normalizeUi(ui);
    const sid = resolveScreenId(screenId) || "game";
    if (sid !== "game") return cfg;
    const layers = videoLayersForScreen(cfg, sid);
    if (!layers || layers.length >= MAX_VIDEO_LAYERS) return cfg;
    let n = layers.length + 1;
    let id = `vid_${n}`;
    while (layers.some((l) => l.id === id)) {
      n += 1;
      id = `vid_${n}`;
    }
    // 新建默认成窗口尺寸，便于在编辑器里拖成「画中画」；全屏过场可再拉满
    const defaultRect = { x: 640, y: 270, w: 640, h: 360 };
    const rect = options.rect ? normalizeRect(options.rect, defaultRect) : defaultRect;
    layers.push(
      normalizeVideoLayer({
        id,
        name: trimStr(options.name) || `视频${n}`,
        fit: trimStr(options.fit) || "contain",
        rect,
      }),
    );
    registerLayerInOrder(cfg, videoLayerLayerId(id), sid);
    return cfg;
  }

  function removeVideoLayer(ui, videoId, screenId) {
    const cfg = normalizeUi(ui);
    const sid = resolveScreenId(screenId) || "game";
    const layers = videoLayersForScreen(cfg, sid);
    if (!layers) return cfg;
    // 至少保留一层，避免剧本 [视频播放] 无处可播
    if (layers.length <= 1) return cfg;
    const screen = getScreenData(cfg, sid);
    if (screen) screen.videoLayers = layers.filter((l) => l.id !== videoId);
    unregisterLayerFromOrder(cfg, videoLayerLayerId(videoId), sid);
    return cfg;
  }

  function renameVideoLayer(ui, videoId, name, screenId) {
    const cfg = normalizeUi(ui);
    const layer = findVideoLayerInCfg(cfg, videoId, resolveScreenId(screenId) || "game");
    if (!layer) return cfg;
    layer.name = trimStr(name) || layer.name;
    return cfg;
  }

  function buildVideoLayerLayoutRules(cfg) {
    const screen = getScreenData(cfg, "game");
    if (!screen) return "";
    const rules = [
      `#video-layer .ui-video[hidden] {
  display: none !important;
}`,
      `#video-layer .ui-video .ui-video__placeholder {
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  width: 100% !important;
  height: 100% !important;
  box-sizing: border-box !important;
  font-size: 18px !important;
  color: rgba(255, 255, 255, 0.7) !important;
  background: rgba(40, 80, 120, 0.35) !important;
  border: 2px dashed rgba(120, 180, 255, 0.55) !important;
}`,
    ];
    for (const layer of screen.videoLayers || []) {
      const r = layer.rect || DEFAULT_VIDEO_LAYER_RECT;
      const fit = layer.fit === "cover" ? "cover" : layer.fit === "fill" ? "fill" : "contain";
      const esc = String(layer.id).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      rules.push(`#video-layer .ui-video[data-video-id="${esc}"] {
  position: absolute !important;
  left: ${r.x}px !important;
  top: ${r.y}px !important;
  width: ${r.w}px !important;
  height: ${r.h}px !important;
  margin: 0 !important;
  box-sizing: border-box !important;
  overflow: hidden !important;
  pointer-events: none !important;
  background: transparent !important;
}
#video-layer .ui-video[data-video-id="${esc}"] .ui-video__el {
  width: 100% !important;
  height: 100% !important;
  display: block !important;
  object-fit: ${fit} !important;
  background: transparent !important;
}`);
    }
    return rules.join("\n");
  }


  function screenSupportsEntities(screenId) {
    return screenUsesOverlayRuntime(screenId);
  }

  function uiEntitiesHostId(screenId) {
    const sid = resolveEditorScreenId(screenId);
    const overlayId = parseOverlayEditorScreenId(sid);
    if (overlayId) return "ui-entities-overlay-" + overlayId;
    return "";
  }

  function entityLayerLayerId(entityId) {
    return ENTITY_LAYER_PREFIX + entityId;
  }

  function parseEntityLayerId(layerId) {
    if (!String(layerId || "").startsWith(ENTITY_LAYER_PREFIX)) return null;
    return String(layerId).slice(ENTITY_LAYER_PREFIX.length);
  }

  function isSafeEntityId(id) {
    return /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(String(id || ""));
  }

  function isSafeBehaviourId(id) {
    return /^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/.test(String(id || ""));
  }

  /** 内置组件类型名（Inspector / getComponent；JSON 存盘用小写 type） */
  const COMPONENT_TYPE_TRANSFORM = "Transform";
  const COMPONENT_TYPE_SHAPE = "Shape";
  const COMPONENT_TYPE_TEXT = "Text";
  const COMPONENT_TYPE_BUTTON = "Button";

  /** 每种 type 在单个 entity 上最多挂一份（script 除外） */
  const SINGLETON_BEHAVIOUR_TYPES = new Set(["shape", "text", "button"]);

  function sanitizeCssColor(raw, fallback) {
    const s = trimStr(raw);
    if (!s || s.length > 64) return fallback;
    if (/[;{}<>]|url\s*\(/i.test(s)) return fallback;
    return s;
  }

  function normalizeShapeProps(props) {
    const src = props && typeof props === "object" ? props : {};
    const strokeWidthRaw =
      src.strokeWidth != null && src.strokeWidth !== "" ? Number(src.strokeWidth) : 1;
    const radiusRaw = src.radius != null && src.radius !== "" ? Number(src.radius) : 8;
    const strokeWidth = Math.max(0, Math.min(32, Math.round(Number.isFinite(strokeWidthRaw) ? strokeWidthRaw : 1)));
    const radius = Math.max(0, Math.min(999, Math.round(Number.isFinite(radiusRaw) ? radiusRaw : 8)));
    return {
      fill: sanitizeCssColor(src.fill, "rgba(70, 90, 120, 0.9)"),
      stroke: sanitizeCssColor(src.stroke, "rgba(255, 255, 255, 0.35)"),
      strokeWidth: strokeWidth,
      radius: radius,
    };
  }

  function normalizeTextProps(props) {
    const src = props && typeof props === "object" ? props : {};
    const alignRaw = trimStr(src.align).toLowerCase();
    const align =
      alignRaw === "left" || alignRaw === "right" || alignRaw === "center" ? alignRaw : "center";
    const weightRaw = trimStr(src.fontWeight).toLowerCase();
    const fontWeight = weightRaw === "bold" || weightRaw === "700" ? "bold" : "normal";
    const fontSize = Math.max(8, Math.min(120, Math.round(Number(src.fontSize) || 20)));
    return {
      content: String(src.content != null ? src.content : "Label").slice(0, 500),
      color: sanitizeCssColor(src.color, "#ffffff"),
      align: align,
      fontSize: fontSize,
      fontWeight: fontWeight,
    };
  }

  function normalizeButtonProps(props) {
    const src = props && typeof props === "object" ? props : {};
    const actionRaw = trimStr(src.action).toLowerCase();
    let action = "none";
    if (actionRaw === "openplay") action = "openPlay";
    else if (actionRaw === "openscreen") action = "openScreen";
    else if (actionRaw === "closescreen") action = "closeScreen";
    const out = { action: action };
    if (action === "openPlay") {
      const playId = trimStr(src.playId).replace(/[\\/]/g, "");
      if (playId && playId.length <= 64 && !playId.includes("..")) {
        out.playId = playId;
      } else {
        out.playId = "";
      }
    }
    if (action === "openScreen") {
      const target = trimStr(src.screenId).replace(/[\\/]/g, "");
      if (isSafeOverlayId(target)) out.screenId = target;
      else out.screenId = "";
    }
    if (action === "closeScreen") {
      const target = trimStr(src.screenId).replace(/[\\/]/g, "");
      if (target && isSafeOverlayId(target)) out.screenId = target;
    }
    return out;
  }

  function defaultBuiltinBehaviourProps(type) {
    if (type === "shape") return normalizeShapeProps({});
    if (type === "text") return normalizeTextProps({});
    if (type === "button") return normalizeButtonProps({ action: "openPlay", playId: "" });
    return {};
  }

  /** behaviours：script 需 props.behaviourId；transform 不进数组（用 entity.rect） */
  function normalizeBehaviour(raw) {
    if (!raw || typeof raw !== "object") return null;
    const typeRaw = trimStr(raw.type);
    if (!typeRaw) return null;
    // Transform 为内置组件，存盘在 entity.rect；若旧数据写在 behaviours 中则丢弃条目
    if (typeRaw === "transform" || typeRaw === COMPONENT_TYPE_TRANSFORM) return null;
    const props = raw.props && typeof raw.props === "object" ? Object.assign({}, raw.props) : {};
    const typeLower = typeRaw.toLowerCase();
    if (typeLower === "script" || typeRaw === "script") {
      const behaviourId = trimStr(props.behaviourId);
      if (!isSafeBehaviourId(behaviourId)) return null;
      const out = { type: "script", props: { behaviourId: behaviourId } };
      const src = trimStr(props.src);
      if (src && !src.includes("..") && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(src)) {
        out.props.src = src.replace(/^\/+/, "");
      }
      const fields = normalizeScriptFields(props.fields);
      if (fields && Object.keys(fields).length) out.props.fields = fields;
      return out;
    }
    if (typeLower === "shape" || typeRaw === COMPONENT_TYPE_SHAPE) {
      return { type: "shape", props: normalizeShapeProps(props) };
    }
    if (typeLower === "text" || typeRaw === COMPONENT_TYPE_TEXT) {
      return { type: "text", props: normalizeTextProps(props) };
    }
    if (typeLower === "button" || typeRaw === COMPONENT_TYPE_BUTTON) {
      return { type: "button", props: normalizeButtonProps(props) };
    }
    // 未知 type：保留但截断 props，便于向前兼容
    const safeProps = {};
    Object.keys(props).slice(0, 24).forEach(function (k) {
      const v = props[k];
      if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
        safeProps[k] = typeof v === "string" ? String(v).slice(0, 500) : v;
      }
    });
    return { type: typeLower || typeRaw, props: safeProps };
  }

  /** script props.fields：仅保留安全 key 与标量值 */
  function normalizeScriptFields(raw) {
    if (!raw || typeof raw !== "object") return null;
    const out = {};
    const keys = Object.keys(raw);
    for (let i = 0; i < keys.length && Object.keys(out).length < 24; i++) {
      const k = keys[i];
      if (!/^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/.test(k)) continue;
      const v = raw[k];
      if (typeof v === "string") out[k] = String(v).slice(0, 500);
      else if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
      else if (typeof v === "boolean") out[k] = v;
    }
    return out;
  }

  function extractTransformRectFromBehaviours(rawBehaviours, fallbackRect) {
    let rect = fallbackRect;
    if (!Array.isArray(rawBehaviours)) return rect;
    for (const item of rawBehaviours) {
      if (!item || typeof item !== "object") continue;
      const type = trimStr(item.type);
      if (type !== "transform" && type !== COMPONENT_TYPE_TRANSFORM) continue;
      const props = item.props && typeof item.props === "object" ? item.props : item;
      rect = normalizeRect(props.rect || props, rect);
    }
    return rect;
  }

  function normalizeEntity(raw, fallbackId) {
    const src = raw && typeof raw === "object" ? raw : {};
    var id = trimStr(src.id) || trimStr(fallbackId);
    if (!isSafeEntityId(id)) {
      id = "ent_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
    }
    const baseRect = normalizeRect(src.rect, { x: 100, y: 100, w: 160, h: 48 });
    const rect = extractTransformRectFromBehaviours(src.behaviours, baseRect);
    var behaviours = Array.isArray(src.behaviours)
      ? src.behaviours.map(normalizeBehaviour).filter(Boolean).slice(0, 32)
      : [];
    if (behaviours.length) {
      const seenSingleton = new Set();
      behaviours = behaviours.filter(function (b) {
        if (!b || !SINGLETON_BEHAVIOUR_TYPES.has(b.type)) return true;
        if (seenSingleton.has(b.type)) return false;
        seenSingleton.add(b.type);
        return true;
      });
    }
    return {
      id: id,
      name: trimStr(src.name) || "自定义图层",
      rect: rect,
      behaviours: behaviours,
      editor: normalizeLayerEditor(src.editor),
    };
  }

  /**
   * Inspector / 文档用：Transform（必选）+ 可移除 behaviours。
   * @returns {{ kind: string, type: string, removable: boolean, index?: number, behaviourId?: string, props?: object, title?: string }[]}
   */
  function listEntityComponents(ent) {
    const list = [
      {
        kind: "transform",
        type: COMPONENT_TYPE_TRANSFORM,
        removable: false,
        rect: ent && ent.rect ? Object.assign({}, ent.rect) : { x: 0, y: 0, w: 100, h: 100 },
      },
    ];
    const behs = Array.isArray(ent && ent.behaviours) ? ent.behaviours : [];
    behs.forEach(function (b, index) {
      if (!b) return;
      const type = String(b.type || "");
      var title = type;
      if (type === "script") title = trimStr(b.props && b.props.behaviourId) || "Script";
      else if (type === "shape") title = COMPONENT_TYPE_SHAPE;
      else if (type === "text") title = COMPONENT_TYPE_TEXT;
      else if (type === "button") title = COMPONENT_TYPE_BUTTON;
      list.push({
        kind: "behaviour",
        type: type,
        title: title,
        removable: true,
        index: index,
        behaviourId: type === "script" ? trimStr(b.props && b.props.behaviourId) : "",
        props: b.props && typeof b.props === "object" ? Object.assign({}, b.props) : {},
      });
    });
    return list;
  }

  function entitiesForScreen(cfg, screenId) {
    const data = getScreenData(cfg, resolveEditorScreenId(screenId));
    return Array.isArray(data && data.entities) ? data.entities : [];
  }

  function ensureEntities(cfg) {
    function normalizeEntityList(rawList) {
      const out = [];
      const seen = new Set();
      for (const item of rawList) {
        if (out.length >= MAX_ENTITIES_PER_SCREEN) break;
        const ent = normalizeEntity(item);
        if (!ent || seen.has(ent.id)) continue;
        seen.add(ent.id);
        out.push(ent);
      }
      return out;
    }

    for (const screenId of SCREEN_IDS) {
      const screen = getScreenData(cfg, screenId);
      if (!screen) continue;
      // 系统屏不再承载 entities（历史 title.entities 在 normalize 时清空）
      if (Object.prototype.hasOwnProperty.call(screen, "entities")) {
        screen.entities = [];
      }
    }

    if (cfg.overlays && typeof cfg.overlays === "object") {
      for (const [oid, screen] of Object.entries(cfg.overlays)) {
        if (!screen || !isSafeOverlayId(oid)) continue;
        const rawList = Array.isArray(screen.entities) ? screen.entities : [];
        screen.entities = normalizeEntityList(rawList);
        if (!Array.isArray(screen.layerOrder)) screen.layerOrder = [];
        const valid = new Set(screen.entities.map(function (e) { return entityLayerLayerId(e.id); }));
        screen.layerOrder = screen.layerOrder.filter(function (lid) { return valid.has(lid); });
        for (const ent of screen.entities) {
          const lid = entityLayerLayerId(ent.id);
          if (!screen.layerOrder.includes(lid)) screen.layerOrder.push(lid);
        }
      }
    }
    return cfg;
  }

  function getEntities(ui, screenId) {
    return entitiesForScreen(normalizeUi(ui), screenId);
  }

  function getEntity(ui, entityId, screenId) {
    const key = trimStr(entityId);
    if (!key) return null;
    return getEntities(ui, screenId).find(function (e) { return e.id === key; }) || null;
  }

  function findEntityInCfg(cfg, entityId, screenId) {
    const key = trimStr(entityId);
    if (!key) return null;
    return entitiesForScreen(cfg, screenId).find(function (e) { return e.id === key; }) || null;
  }

  function allocEntityId(cfg, screenId) {
    const used = new Set(entitiesForScreen(cfg, screenId).map(function (e) { return e.id; }));
    for (var i = 1; i < 10000; i++) {
      var id = "ent_" + i;
      if (!used.has(id)) return id;
    }
    return "ent_" + Date.now().toString(36);
  }

  function addEntity(ui, opts, screenId) {
    const cfg = normalizeUi(ui);
    const sid = resolveEditorScreenId(screenId);
    if (!screenSupportsEntities(sid)) return cfg;
    const screen = getScreenData(cfg, sid);
    if (!screen) return cfg;
    if (!Array.isArray(screen.entities)) screen.entities = [];
    if (screen.entities.length >= MAX_ENTITIES_PER_SCREEN) return cfg;
    const id = isSafeEntityId(opts && opts.id) ? trimStr(opts.id) : allocEntityId(cfg, sid);
    if (screen.entities.some(function (e) { return e.id === id; })) return cfg;
    const ent = normalizeEntity({
      id: id,
      name: opts && opts.name,
      rect: opts && opts.rect,
      behaviours: opts && opts.behaviours,
      editor: opts && opts.editor,
    });
    screen.entities.push(ent);
    registerLayerInOrder(cfg, entityLayerLayerId(ent.id), sid);
    return cfg;
  }

  function removeEntity(ui, entityId, screenId) {
    const cfg = normalizeUi(ui);
    const sid = resolveEditorScreenId(screenId);
    const screen = getScreenData(cfg, sid);
    if (!screen || !Array.isArray(screen.entities)) return cfg;
    const key = trimStr(entityId);
    const before = screen.entities.length;
    screen.entities = screen.entities.filter(function (e) { return e.id !== key; });
    if (screen.entities.length === before) return cfg;
    unregisterLayerFromOrder(cfg, entityLayerLayerId(key), sid);
    return cfg;
  }

  function renameEntity(ui, entityId, name, screenId) {
    const cfg = normalizeUi(ui);
    const ent = findEntityInCfg(cfg, entityId, screenId);
    if (!ent) return cfg;
    ent.name = trimStr(name) || ent.name;
    return cfg;
  }

  function setEntityBehaviours(ui, entityId, behaviours, screenId) {
    const cfg = normalizeUi(ui);
    const ent = findEntityInCfg(cfg, entityId, screenId);
    if (!ent) return cfg;
    const list = Array.isArray(behaviours) ? behaviours : [];
    ent.behaviours = list.map(normalizeBehaviour).filter(Boolean).slice(0, 32);
    return cfg;
  }

  function addEntityScriptBehaviour(ui, entityId, behaviourId, screenId) {
    const cfg = normalizeUi(ui);
    const ent = findEntityInCfg(cfg, entityId, screenId);
    if (!ent) return cfg;
    const id = trimStr(behaviourId);
    if (!isSafeBehaviourId(id)) return cfg;
    if (!Array.isArray(ent.behaviours)) ent.behaviours = [];
    if (ent.behaviours.length >= 32) return cfg;
    const dup = ent.behaviours.some(
      (b) => b && b.type === "script" && trimStr(b.props && b.props.behaviourId) === id,
    );
    if (dup) return cfg;
    const beh = normalizeBehaviour({ type: "script", props: { behaviourId: id } });
    if (!beh) return cfg;
    ent.behaviours.push(beh);
    return cfg;
  }

  /**
   * 挂载内置 Shape / Text / Button（每种 type 至多一份）。
   * @param {string} type "shape" | "text" | "button"
   */
  function addEntityBuiltinBehaviour(ui, entityId, type, props, screenId) {
    const cfg = normalizeUi(ui);
    const ent = findEntityInCfg(cfg, entityId, screenId);
    if (!ent) return cfg;
    const typeKey = trimStr(type).toLowerCase();
    if (!SINGLETON_BEHAVIOUR_TYPES.has(typeKey)) return cfg;
    if (!Array.isArray(ent.behaviours)) ent.behaviours = [];
    if (ent.behaviours.length >= 32) return cfg;
    if (ent.behaviours.some((b) => b && b.type === typeKey)) return cfg;
    const merged =
      props && typeof props === "object"
        ? Object.assign({}, defaultBuiltinBehaviourProps(typeKey), props)
        : defaultBuiltinBehaviourProps(typeKey);
    const beh = normalizeBehaviour({ type: typeKey, props: merged });
    if (!beh) return cfg;
    ent.behaviours.push(beh);
    return cfg;
  }

  function updateEntityBehaviourProps(ui, entityId, index, propsPatch, screenId) {
    const cfg = normalizeUi(ui);
    const ent = findEntityInCfg(cfg, entityId, screenId);
    if (!ent || !Array.isArray(ent.behaviours)) return cfg;
    const i = Number(index);
    if (!Number.isInteger(i) || i < 0 || i >= ent.behaviours.length) return cfg;
    const cur = ent.behaviours[i];
    if (!cur) return cfg;
    const baseProps = cur.props && typeof cur.props === "object" ? cur.props : {};
    const patch = propsPatch && typeof propsPatch === "object" ? propsPatch : {};
    let nextProps = Object.assign({}, baseProps, patch);
    // script：fields 深度合并（Inspector 逐字段 patch）
    if (cur.type === "script" && patch.fields && typeof patch.fields === "object") {
      const baseFields =
        baseProps.fields && typeof baseProps.fields === "object" ? baseProps.fields : {};
      nextProps = Object.assign({}, baseProps, patch, {
        fields: Object.assign({}, baseFields, patch.fields),
      });
    }
    const beh = normalizeBehaviour({ type: cur.type, props: nextProps });
    if (!beh) return cfg;
    ent.behaviours[i] = beh;
    return cfg;
  }

  function removeEntityBehaviourAt(ui, entityId, index, screenId) {
    const cfg = normalizeUi(ui);
    const ent = findEntityInCfg(cfg, entityId, screenId);
    if (!ent || !Array.isArray(ent.behaviours)) return cfg;
    const i = Number(index);
    if (!Number.isInteger(i) || i < 0 || i >= ent.behaviours.length) return cfg;
    ent.behaviours.splice(i, 1);
    return cfg;
  }

  function entityHasScriptBehaviour(ent) {
    const list = Array.isArray(ent && ent.behaviours) ? ent.behaviours : [];
    return list.some((b) => b && b.type === "script" && isSafeBehaviourId(b.props && b.props.behaviourId));
  }

  function entityHasButtonBehaviour(ent) {
    const list = Array.isArray(ent && ent.behaviours) ? ent.behaviours : [];
    return list.some((b) => b && b.type === "button");
  }

  function entityIsInteractive(ent) {
    return entityHasScriptBehaviour(ent) || entityHasButtonBehaviour(ent);
  }

  function getEntityBuiltinBehaviour(ent, type) {
    const typeKey = trimStr(type).toLowerCase();
    const list = Array.isArray(ent && ent.behaviours) ? ent.behaviours : [];
    return list.find((b) => b && b.type === typeKey) || null;
  }

  function getEntityRect(ui, entityId, screenId) {
    const ent = getEntity(ui, entityId, screenId);
    return ent ? Object.assign({}, ent.rect) : { x: 0, y: 0, w: 100, h: 100 };
  }

  function setEntityRect(ui, entityId, rect, screenId) {
    const cfg = normalizeUi(ui);
    const ent = findEntityInCfg(cfg, entityId, screenId);
    if (!ent) return cfg;
    ent.rect = normalizeRect(rect, ent.rect);
    return cfg;
  }

  function ensureCustomOverlayRoot(doc) {
    if (!doc) return null;
    var root = doc.getElementById(CUSTOM_OVERLAY_ROOT_ID);
    if (root) return root;
    var parent = doc.getElementById("game-container") || doc.body;
    if (!parent) return null;
    root = doc.createElement("div");
    root.id = CUSTOM_OVERLAY_ROOT_ID;
    root.className = "custom-overlay-root";
    root.hidden = true;
    parent.appendChild(root);
    return root;
  }

  function ensureUiEntitiesHost(doc, screenId) {
    if (!doc) return null;
    const sid = resolveEditorScreenId(screenId || "title");
    const hostId = uiEntitiesHostId(sid);
    if (!hostId) return null;
    var host = doc.getElementById(hostId);
    if (host) return host;
    var parent;
    const overlayId = parseOverlayEditorScreenId(sid);
    if (overlayId) {
      const root = ensureCustomOverlayRoot(doc);
      if (!root) return null;
      var backdrop = root.querySelector(".custom-overlay-backdrop");
      if (!backdrop) {
        backdrop = doc.createElement("div");
        backdrop.className = "custom-overlay-backdrop";
        root.insertBefore(backdrop, root.firstChild);
      }
      parent = root;
    } else {
      parent = doc.getElementById("game-container") || doc.body;
    }
    if (!parent) return null;
    host = doc.createElement("div");
    host.id = hostId;
    host.className = "ui-entities-host";
    parent.appendChild(host);
    return host;
  }

  function buildEntityLayoutRules(cfg, screenId) {
    if (!screenSupportsEntities(screenId)) return "";
    const hostId = uiEntitiesHostId(screenId) || UI_ENTITIES_HOST_ID;
    var rules = [];
    rules.push(
      "#" + hostId + " {\n" +
      "  position: absolute !important;\n" +
      "  inset: 0 !important;\n" +
      "  pointer-events: none !important;\n" +
      "  overflow: visible !important;\n" +
      "}\n" +
      "#" + hostId + " .ui-entity {\n" +
      "  position: absolute !important;\n" +
      "  box-sizing: border-box !important;\n" +
      "  pointer-events: none !important;\n" +
      "  border: 1px dashed rgba(196, 168, 130, 0.55) !important;\n" +
      "  background: rgba(196, 168, 130, 0.08) !important;\n" +
      "  overflow: hidden !important;\n" +
      "}\n" +
      "#" + hostId + " .ui-entity.has-visual {\n" +
      "  border: none !important;\n" +
      "  background: transparent !important;\n" +
      "}\n" +
      "#" + hostId + " .ui-entity-shape {\n" +
      "  position: absolute !important;\n" +
      "  inset: 0 !important;\n" +
      "  box-sizing: border-box !important;\n" +
      "  pointer-events: none !important;\n" +
      "}\n" +
      "#" + hostId + " .ui-entity-text {\n" +
      "  position: absolute !important;\n" +
      "  inset: 0 !important;\n" +
      "  display: flex !important;\n" +
      "  align-items: center !important;\n" +
      "  box-sizing: border-box !important;\n" +
      "  padding: 4px 10px !important;\n" +
      "  pointer-events: none !important;\n" +
      "  overflow: hidden !important;\n" +
      "  white-space: pre-wrap !important;\n" +
      "  word-break: break-word !important;\n" +
      "  line-height: 1.25 !important;\n" +
      "}\n" +
      "#" + hostId + " .ui-entity[data-ui-interactive=\"1\"] {\n" +
      "  pointer-events: auto !important;\n" +
      "  cursor: pointer !important;\n" +
      "}\n" +
      "#" + hostId + " .ui-entity[hidden] {\n" +
      "  display: none !important;\n" +
      "}"
    );
    entitiesForScreen(cfg, screenId).forEach(function (ent) {
      var r = ent.rect || { x: 0, y: 0, w: 100, h: 100 };
      var esc = String(ent.id).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      var parts = [
        "left: " + r.x + "px !important",
        "top: " + r.y + "px !important",
        "width: " + r.w + "px !important",
        "height: " + r.h + "px !important",
      ];
      if (ent.editor && ent.editor.opacity < 1) {
        parts.push("opacity: " + ent.editor.opacity + " !important");
      }
      if (entityIsInteractive(ent)) {
        parts.push("pointer-events: auto !important");
        parts.push("cursor: pointer !important");
      }
      rules.push(
        "#" + hostId + ' .ui-entity[data-entity-id="' + esc + '"] { ' + parts.join("; ") + "; }"
      );
    });
    return rules.join("\n");
  }

  function fillEntityVisualDom(doc, el, ent) {
    if (!doc || !el || !ent) return;
    el.classList.remove("has-visual", "has-shape", "has-text", "has-button");
    delete el.dataset.uiButtonAction;
    delete el.dataset.uiButtonPlayId;
    delete el.dataset.uiButtonScreenId;
    el.innerHTML = "";
    var hasVisual = false;
    var list = Array.isArray(ent.behaviours) ? ent.behaviours : [];
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      if (!b) continue;
      if (b.type === "shape") {
        hasVisual = true;
        el.classList.add("has-shape");
        var shape = doc.createElement("div");
        shape.className = "ui-entity-shape";
        var sp = b.props || {};
        shape.style.background = sp.fill || "transparent";
        shape.style.borderRadius = (Number(sp.radius) || 0) + "px";
        var sw = Number(sp.strokeWidth) || 0;
        if (sw > 0 && sp.stroke && sp.stroke !== "transparent") {
          shape.style.border = sw + "px solid " + sp.stroke;
        } else {
          shape.style.border = "none";
        }
        el.appendChild(shape);
      } else if (b.type === "text") {
        hasVisual = true;
        el.classList.add("has-text");
        var text = doc.createElement("div");
        text.className = "ui-entity-text";
        var tp = b.props || {};
        text.textContent = tp.content != null ? String(tp.content) : "";
        text.style.color = tp.color || "#ffffff";
        text.style.fontSize = (Number(tp.fontSize) || 20) + "px";
        text.style.fontWeight = tp.fontWeight === "bold" ? "bold" : "normal";
        var align = tp.align === "left" || tp.align === "right" ? tp.align : "center";
        text.style.justifyContent =
          align === "left" ? "flex-start" : align === "right" ? "flex-end" : "center";
        text.style.textAlign = align;
        el.appendChild(text);
      } else if (b.type === "button") {
        el.classList.add("has-button");
        var bp = b.props || {};
        el.dataset.uiButtonAction = bp.action || "none";
        if (bp.playId) el.dataset.uiButtonPlayId = String(bp.playId);
        if (bp.screenId) el.dataset.uiButtonScreenId = String(bp.screenId);
      }
    }
    if (hasVisual) el.classList.add("has-visual");
    if (entityIsInteractive(ent)) {
      el.dataset.uiInteractive = "1";
    } else {
      delete el.dataset.uiInteractive;
    }
  }

  function renderUiEntities(doc, cfg, screenId) {
    if (!doc || !screenSupportsEntities(screenId)) return;
    var host = ensureUiEntitiesHost(doc, screenId);
    if (!host) return;
    host.innerHTML = "";
    entitiesForScreen(cfg, screenId).forEach(function (ent) {
      var el = doc.createElement("div");
      el.className = "ui-entity";
      el.dataset.entityId = ent.id;
      el.setAttribute("data-ui-entity", "1");
      el.setAttribute("aria-label", ent.name || ent.id);
      if (ent.editor && ent.editor.visible === false) el.hidden = true;
      fillEntityVisualDom(doc, el, ent);
      host.appendChild(el);
    });
  }

  function imageLayerLayerId(imageId) {
    return `${IMAGE_LAYER_PREFIX}${imageId}`;
  }

  function parseImageLayerLayerId(layerId) {
    if (!String(layerId || "").startsWith(IMAGE_LAYER_PREFIX)) return null;
    return String(layerId).slice(IMAGE_LAYER_PREFIX.length);
  }

  function getImageLayers(ui, screenId) {
    return getScreenData(normalizeUi(ui), resolveEditorScreenId(screenId))?.imageLayers || [];
  }

  function getImageLayer(ui, imageId, screenId) {
    const key = trimStr(imageId);
    if (!key) return null;
    return getImageLayers(ui, screenId).find((l) => l.id === key) || null;
  }

  function findImageLayerInCfg(cfg, imageId, screenId) {
    const layers = imageLayersForScreen(cfg, resolveScreenId(screenId));
    if (!layers) return null;
    return layers.find((l) => l.id === imageId) || null;
  }

  function getImageLayerRect(ui, imageId, screenId) {
    const layer = getImageLayer(ui, imageId, screenId);
    if (!layer) return { x: 0, y: 0, w: 100, h: 100 };
    const assetName = trimStr(layer.assetName);
    if (assetName) {
      if (isSystemBackgroundImageLayer(layer)) {
        return getBgGroupPlaneLayoutRect(ui, assetName, getActiveBgPlaneId(ui, assetName));
      }
      return getImageAssetLayoutRect(ui, assetName);
    }
    return { ...layer.rect };
  }

  function setImageLayerRect(ui, imageId, rect, screenId) {
    const cfg = normalizeUi(ui);
    const sid = resolveScreenId(screenId);
    const layer = findImageLayerInCfg(cfg, imageId, sid);
    if (!layer) return cfg;
    const assetName = trimStr(layer.assetName);
    if (assetName) {
      if (isSystemBackgroundImageLayer(layer)) {
        return setBgGroupPlaneLayoutRect(
          cfg,
          assetName,
          getActiveBgPlaneId(cfg, assetName),
          rect,
        );
      }
      return setImageAssetLayoutRect(cfg, assetName, rect);
    }
    layer.rect = normalizeRect(rect, layer.rect);
    return cfg;
  }

  function setImageLayerAssetName(ui, imageId, assetName, screenId) {
    let cfg = normalizeUi(ui);
    const layer = findImageLayerInCfg(cfg, imageId, resolveScreenId(screenId));
    if (!layer) return cfg;
    const name = trimStr(assetName);
    layer.assetName = name;
    if (isSystemBackgroundImageLayer(layer) && name) {
      const key = bgAssetKey(name);
      if (key && !cfg.screens.game.bgGroupLayout[key]) {
        cfg.screens.game.bgGroupLayout[key] = {};
      }
      cfg = setEditorPreview(cfg, { background: name });
    } else if (isSystemBackgroundImageLayer(layer) && !name) {
      cfg = setEditorPreview(cfg, { background: "", backgroundPlane: "" });
    }
    return cfg;
  }

  function addImageLayer(ui, opts, screenId) {
    const options = opts && typeof opts === "object" ? opts : {};
    const cfg = normalizeUi(ui);
    const sid = resolveScreenId(screenId);
    const layers = imageLayersForScreen(cfg, sid);
    if (!layers || layers.length >= MAX_IMAGE_LAYERS) return cfg;
    let n = layers.length + 1;
    let id = `img_${n}`;
    while (layers.some((l) => l.id === id)) {
      n += 1;
      id = `img_${n}`;
    }
    const defaultRect = { x: 760, y: 390, w: 400, h: 300 };
    const rect = options.rect ? normalizeRect(options.rect, defaultRect) : defaultRect;
    layers.push(
      normalizeImageLayer({
        id,
        name: trimStr(options.name) || `图片${n}`,
        file: trimStr(options.file),
        fit: trimStr(options.fit) || "contain",
        rect,
      }),
    );
    registerLayerInOrder(cfg, imageLayerLayerId(id), sid);
    return cfg;
  }

  function removeImageLayer(ui, imageId, screenId) {
    const cfg = normalizeUi(ui);
    const sid = resolveScreenId(screenId);
    if (imageId === SYSTEM_BG_IMAGE_ID) return cfg;
    const layers = imageLayersForScreen(cfg, sid);
    if (!layers) return cfg;
    const screen = getScreenData(cfg, sid);
    if (screen) screen.imageLayers = layers.filter((l) => l.id !== imageId);
    unregisterLayerFromOrder(cfg, imageLayerLayerId(imageId), sid);
    return cfg;
  }

  function renameImageLayer(ui, imageId, name, screenId) {
    const cfg = normalizeUi(ui);
    const layer = findImageLayerInCfg(cfg, imageId, resolveScreenId(screenId));
    if (!layer || imageId === SYSTEM_BG_IMAGE_ID) return cfg;
    layer.name = trimStr(name) || layer.name;
    return cfg;
  }

  function setImageLayerFile(ui, imageId, file, screenId) {
    const cfg = normalizeUi(ui);
    const layer = findImageLayerInCfg(cfg, imageId, resolveScreenId(screenId));
    if (!layer) return cfg;
    layer.file = trimStr(file);
    return cfg;
  }

  function setImageLayerFit(ui, imageId, fit, screenId) {
    const cfg = normalizeUi(ui);
    const layer = findImageLayerInCfg(cfg, imageId, resolveScreenId(screenId));
    if (!layer) return cfg;
    layer.fit = IMAGE_FIT_MODES.includes(fit) ? fit : layer.fit;
    return cfg;
  }

  function defaultSpriteLayerRect() {
    const w = DEFAULT_SPRITE_ASSET_LAYOUT.width;
    const h = DEFAULT_SPRITE_ASSET_LAYOUT.height;
    return {
      x: Math.round((CANVAS_W - w) / 2),
      y: CANVAS_H - h,
      w,
      h,
    };
  }

  function normalizeSpriteLayer(raw, fallback) {
    const fb = fallback || {
      id: "spr_1",
      name: "立绘1",
      character: "",
      expression: "",
      fit: "contain",
      rect: defaultSpriteLayerRect(),
    };
    const src = raw && typeof raw === "object" ? raw : {};
    const fit = trimStr(src.fit);
    return {
      id: trimStr(src.id) || fb.id,
      name: trimStr(src.name) || fb.name,
      character: trimStr(src.character),
      expression: trimStr(src.expression),
      fit: IMAGE_FIT_MODES.includes(fit) ? fit : fb.fit,
      rect: normalizeRect(src.rect, fb.rect),
      editor: normalizeLayerEditor(src.editor),
    };
  }

  function ensureSpriteLayers(cfg) {
    const game = cfg.screens?.game;
    if (!game) return cfg;
    if (!Array.isArray(game.spriteLayers)) game.spriteLayers = [];
    game.spriteLayers = game.spriteLayers
      .map((layer, i) => normalizeSpriteLayer(layer, { id: `spr_${i + 1}`, name: `立绘${i + 1}`, rect: defaultSpriteLayerRect() }))
      .slice(0, MAX_SPRITE_LAYERS);
    return cfg;
  }

  function spriteLayerLayerId(layerId) {
    return `${SPRITE_LAYER_PREFIX}${layerId}`;
  }

  function parseSpriteLayerLayerId(layerId) {
    if (!String(layerId || "").startsWith(SPRITE_LAYER_PREFIX)) return null;
    return String(layerId).slice(SPRITE_LAYER_PREFIX.length);
  }

  function getSpriteLayers(ui) {
    return normalizeUi(ui).screens.game.spriteLayers || [];
  }

  function getSpriteLayer(ui, layerId) {
    const key = trimStr(layerId);
    if (!key) return null;
    return getSpriteLayers(ui).find((l) => l.id === key) || null;
  }

  function findSpriteLayerInCfg(cfg, layerId) {
    const key = trimStr(layerId);
    if (!key) return null;
    return cfg.screens?.game?.spriteLayers?.find((l) => l.id === key) || null;
  }

  function getSpriteLayerRect(ui, layerId) {
    const layer = getSpriteLayer(ui, layerId);
    if (!layer) return { x: 0, y: 0, w: 100, h: 100, rotation: 0 };
    const character = trimStr(layer.character);
    const expression = trimStr(layer.expression);
    if (character && expression) return getSpriteAssetLayoutRect(ui, character, expression);
    return { ...layer.rect, rotation: 0 };
  }

  function setSpriteLayerRect(ui, layerId, rect) {
    const cfg = normalizeUi(ui);
    const layer = findSpriteLayerInCfg(cfg, layerId);
    if (!layer) return cfg;
    const character = trimStr(layer.character);
    const expression = trimStr(layer.expression);
    if (character && expression) return setSpriteAssetLayoutRect(cfg, character, expression, rect);
    layer.rect = normalizeRect(rect, layer.rect);
    return cfg;
  }

  function setSpriteLayerAsset(ui, layerId, character, expression) {
    const cfg = normalizeUi(ui);
    const layer = findSpriteLayerInCfg(cfg, layerId);
    if (!layer) return cfg;
    const ch = trimStr(character);
    const ex = trimStr(expression);
    layer.character = ch;
    layer.expression = ex;
    if (ch && ex) {
      layer.name = `${ch}·${ex}`;
      const key = spriteAssetKey(ch, ex);
      if (!cfg.screens.game.spriteAssetLayout[key]) {
        const r = layer.rect || defaultSpriteLayerRect();
        cfg.screens.game.spriteAssetLayout[key] = normalizeSpriteAssetLayout({
          x: r.x,
          y: r.y,
          width: r.w,
          height: r.h,
          fit: layer.fit,
        });
      }
    }
    return cfg;
  }

  function setSpriteLayerFit(ui, layerId, fit) {
    const cfg = normalizeUi(ui);
    const layer = findSpriteLayerInCfg(cfg, layerId);
    if (!layer) return cfg;
    const nextFit = IMAGE_FIT_MODES.includes(fit) ? fit : layer.fit;
    const character = trimStr(layer.character);
    const expression = trimStr(layer.expression);
    if (character && expression) {
      const cur = getSpriteAssetLayout(cfg, character, expression);
      return setSpriteAssetLayout(cfg, character, expression, { ...cur, fit: nextFit });
    }
    layer.fit = nextFit;
    return cfg;
  }

  function addSpriteLayer(ui, opts) {
    const options = opts && typeof opts === "object" ? opts : {};
    const cfg = normalizeUi(ui);
    const layers = cfg.screens.game.spriteLayers;
    if (layers.length >= MAX_SPRITE_LAYERS) return cfg;
    let n = layers.length + 1;
    let id = `spr_${n}`;
    while (layers.some((l) => l.id === id)) {
      n += 1;
      id = `spr_${n}`;
    }
    const defaultRect = defaultSpriteLayerRect();
    const rect = options.rect ? normalizeRect(options.rect, defaultRect) : defaultRect;
    const character = trimStr(options.character);
    const expression = trimStr(options.expression);
    layers.push(
      normalizeSpriteLayer({
        id,
        name: trimStr(options.name) || (character && expression ? `${character}·${expression}` : `立绘${n}`),
        character,
        expression,
        fit: trimStr(options.fit) || "contain",
        rect,
      }),
    );
    if (character && expression) ensureSpriteAssetLayoutEntry(cfg, character, expression);
    registerLayerInOrder(cfg, spriteLayerLayerId(id), DEFAULT_SCREEN_ID);
    return cfg;
  }

  function removeSpriteLayer(ui, layerId) {
    const cfg = normalizeUi(ui);
    const key = trimStr(layerId);
    if (!key) return cfg;
    cfg.screens.game.spriteLayers = (cfg.screens.game.spriteLayers || []).filter((l) => l.id !== key);
    unregisterLayerFromOrder(cfg, spriteLayerLayerId(key), DEFAULT_SCREEN_ID);
    return cfg;
  }

  function renameSpriteLayer(ui, layerId, name) {
    const cfg = normalizeUi(ui);
    const layer = findSpriteLayerInCfg(cfg, layerId);
    if (!layer) return cfg;
    layer.name = trimStr(name) || layer.name;
    return cfg;
  }

  function spriteSlotLayerId(slotId) {
    return `${SPRITE_SLOT_PREFIX}${slotId}`;
  }

  function parseSpriteSlotLayerId(layerId) {
    if (!String(layerId || "").startsWith(SPRITE_SLOT_PREFIX)) return null;
    return String(layerId).slice(SPRITE_SLOT_PREFIX.length);
  }

  function getSpriteSlots(ui) {
    return normalizeUi(ui).screens.game.spriteSlots || [];
  }

  function getSpriteSlot(ui, ref) {
    const slots = getSpriteSlots(ui);
    const key = trimStr(ref);
    if (!key) return slots[0] || null;
    if (key === "左" || key === "右") {
      return slots.find((s) => s.legacyPos === key) || slots[0] || null;
    }
    return (
      slots.find((s) => s.id === key) ||
      slots.find((s) => s.name === key) ||
      slots[0] ||
      null
    );
  }

  function resolveSpriteSlot(ui, ref) {
    return getSpriteSlot(ui, ref) || getSpriteSlots(ui)[0];
  }

  function getSpriteSlotPosition(ui, slotId) {
    const slot = getSpriteSlot(ui, slotId);
    return slot ? { ...slot.position } : { x: 960, y: 886 };
  }

  function setSpriteSlotPosition(ui, slotId, position) {
    const cfg = normalizeUi(ui);
    const slot = cfg.screens.game.spriteSlots.find((s) => s.id === slotId);
    if (!slot) return cfg;
    slot.position = normalizePosition(position, slot.position);
    return cfg;
  }

  function getSpriteSlotEditorRect(ui, slotId) {
    const pos = getSpriteSlotPosition(ui, slotId);
    const s = SLOT_MARKER_SIZE;
    return { x: pos.x - Math.round(s / 2), y: pos.y - s, w: s, h: s };
  }

  function getSpriteSlotRect(ui, slotId) {
    return getSpriteSlotEditorRect(ui, slotId);
  }

  function setSpriteSlotRect(ui, slotId, rect) {
    const r = normalizeRect(rect);
    return setSpriteSlotPosition(ui, slotId, {
      x: Math.round(r.x + r.w / 2),
      y: Math.round(r.y + r.h),
    });
  }

  function getSpriteAssetLayout(ui, character, expression) {
    const cfg = normalizeUi(ui);
    const key = spriteAssetKey(character, expression);
    const layout = cfg.screens.game.spriteAssetLayout[key];
    return layout ? { ...layout } : { ...DEFAULT_SPRITE_ASSET_LAYOUT };
  }

  function setSpriteAssetLayout(ui, character, expression, layout) {
    const cfg = normalizeUi(ui);
    const key = spriteAssetKey(character, expression);
    if (!trimStr(character) || !trimStr(expression)) return cfg;
    cfg.screens.game.spriteAssetLayout[key] = normalizeSpriteAssetLayout(layout);
    return cfg;
  }

  /**
   * 将 sourceExpression 的 width/height/fit 同步到同角色其他表情（保留各表情 x/y/rotation）。
   * @param {string[]} [expressions] 目标表情；省略则仅处理 spriteAssetLayout 中已有条目
   * @returns {{ ui: object, count: number }}
   */
  function unifySpriteAssetLayoutSize(ui, character, sourceExpression, expressions) {
    const ch = trimStr(character);
    const srcEx = trimStr(sourceExpression);
    if (!ch || !srcEx) return { ui, count: 0 };

    let cfg = normalizeUi(ui);
    const source = getSpriteAssetLayout(cfg, ch, srcEx);
    const { width, height, fit } = source;

    const targetSet = new Set();
    if (Array.isArray(expressions)) {
      for (const ex of expressions) {
        const e = trimStr(ex);
        if (e) targetSet.add(e);
      }
    }
    if (!targetSet.size) {
      const prefix = `${ch}/`;
      for (const key of Object.keys(cfg.screens.game.spriteAssetLayout || {})) {
        if (key.startsWith(prefix)) targetSet.add(key.slice(prefix.length));
      }
    }

    let count = 0;
    for (const ex of targetSet) {
      if (ex === srcEx) continue;
      const cur = getSpriteAssetLayout(cfg, ch, ex);
      cfg = setSpriteAssetLayout(cfg, ch, ex, { ...cur, width, height, fit });
      count += 1;
    }
    return { ui: cfg, count };
  }

  function ensureSpriteAssetLayoutEntry(cfg, character, expression) {
    const key = spriteAssetKey(character, expression);
    if (!key) return cfg;
    if (!cfg.screens.game.spriteAssetLayout[key]) {
      cfg.screens.game.spriteAssetLayout[key] = normalizeSpriteAssetLayout({});
    }
    return cfg;
  }

  function getEditorPreview(ui) {
    const cfg = normalizeUi(ui);
    return { ...cfg.screens.game.editorPreview };
  }

  /** 收集 ui.json 的背景组名（bgGroupLayout + editorPreview） */
  function listUiBackgroundNames(ui) {
    const cfg = normalizeUi(ui);
    const game = cfg.screens?.game;
    if (!game) return [];

    const names = new Set();
    for (const key of Object.keys(game.bgGroupLayout || {})) {
      const k = bgAssetKey(key);
      if (k) names.add(k);
    }
    const previewBg = bgAssetKey(game.editorPreview?.background);
    if (previewBg) names.add(previewBg);
    for (const layer of game.imageLayers || []) {
      if (!isSystemBackgroundImageLayer(layer)) continue;
      const k = bgAssetKey(layer.assetName);
      if (k) names.add(k);
    }
    return [...names].sort((a, b) => a.localeCompare(b, "zh-CN"));
  }

  function getActiveBgPlaneId(ui, groupName) {
    const cfg = normalizeUi(ui);
    const gName = bgAssetKey(groupName);
    const preview = trimStr(cfg.screens.game.editorPreview?.backgroundPlane);
    const planes = cfg.screens.game.bgGroupLayout?.[gName] || {};
    if (preview && (planes[preview] || preview)) return preview;
    const keys = Object.keys(planes);
    if (keys.length) return keys[0];
    return "main";
  }

  function ensureBgGroupPlanes(ui, groupName, planeIds) {
    let cfg = normalizeUi(ui);
    const gName = bgAssetKey(groupName);
    if (!gName) return cfg;
    if (!cfg.screens.game.bgGroupLayout[gName]) {
      cfg.screens.game.bgGroupLayout[gName] = {};
    }
    const store = cfg.screens.game.bgGroupLayout[gName];
    const defaultFit = getBgDefaultFit(cfg);
    const ids = Array.isArray(planeIds) && planeIds.length ? planeIds : ["main"];
    for (const rawId of ids) {
      const id = trimStr(rawId);
      if (!id) continue;
      if (!store[id]) store[id] = normalizeBgAssetLayout({}, defaultFit);
    }
    return cfg;
  }

  function getBgGroupPlaneLayout(ui, groupName, planeId) {
    const cfg = normalizeUi(ui);
    const gName = bgAssetKey(groupName);
    const pId = trimStr(planeId) || getActiveBgPlaneId(cfg, gName);
    const defaultFit = getBgDefaultFit(cfg);
    const layout = cfg.screens.game.bgGroupLayout?.[gName]?.[pId];
    if (layout) return { ...layout };
    return { ...DEFAULT_BG_ASSET_LAYOUT, fit: defaultFit };
  }

  function setBgGroupPlaneLayout(ui, groupName, planeId, layout) {
    const cfg = normalizeUi(ui);
    const gName = bgAssetKey(groupName);
    const pId = trimStr(planeId);
    if (!gName || !pId) return cfg;
    if (!cfg.screens.game.bgGroupLayout[gName]) {
      cfg.screens.game.bgGroupLayout[gName] = {};
    }
    cfg.screens.game.bgGroupLayout[gName][pId] = normalizeBgAssetLayout(
      layout,
      getBgDefaultFit(cfg),
    );
    return cfg;
  }

  function getBgGroupPlaneLayoutRect(ui, groupName, planeId) {
    const layout = getBgGroupPlaneLayout(ui, groupName, planeId);
    return {
      x: layout.x,
      y: layout.y,
      w: layout.width,
      h: layout.height,
      rotation: layout.rotation || 0,
    };
  }

  function setBgGroupPlaneLayoutRect(ui, groupName, planeId, rect) {
    const r = normalizeRect(rect);
    const cur = getBgGroupPlaneLayout(ui, groupName, planeId);
    return setBgGroupPlaneLayout(ui, groupName, planeId, {
      ...cur,
      x: r.x,
      y: r.y,
      width: r.w,
      height: r.h,
      rotation: rect?.rotation !== undefined ? normalizeRotation(rect.rotation) : cur.rotation,
    });
  }

  function getBgAssetLayout(ui, name) {
    // 兼容旧调用：映射到当前编辑平面
    return getBgGroupPlaneLayout(ui, name, getActiveBgPlaneId(ui, name));
  }

  function setBgAssetLayout(ui, name, layout) {
    return setBgGroupPlaneLayout(ui, name, getActiveBgPlaneId(ui, name), layout);
  }

  function getBgAssetLayoutMap(ui) {
    return { ...normalizeUi(ui).screens.game.bgGroupLayout };
  }

  function getBgAssetLayoutRect(ui, name) {
    return getBgGroupPlaneLayoutRect(ui, name, getActiveBgPlaneId(ui, name));
  }

  function setBgAssetLayoutRect(ui, name, rect) {
    return setBgGroupPlaneLayoutRect(ui, name, getActiveBgPlaneId(ui, name), rect);
  }

  function setEditorPreview(ui, patch) {
    const cfg = normalizeUi(ui);
    const cur = cfg.screens.game.editorPreview;
    cfg.screens.game.editorPreview = {
      character: patch?.character !== undefined ? trimStr(patch.character) : cur.character,
      expression: patch?.expression !== undefined ? trimStr(patch.expression) : cur.expression,
      background: patch?.background !== undefined ? trimStr(patch.background) : cur.background,
      backgroundPlane:
        patch?.backgroundPlane !== undefined
          ? trimStr(patch.backgroundPlane)
          : cur.backgroundPlane,
      transitionFrom: patch?.transitionFrom !== undefined ? trimStr(patch.transitionFrom) : cur.transitionFrom,
      transitionTo: patch?.transitionTo !== undefined ? trimStr(patch.transitionTo) : cur.transitionTo,
    };
    const character = trimStr(cfg.screens.game.editorPreview.character);
    const expression = trimStr(cfg.screens.game.editorPreview.expression);
    if (character && expression) ensureSpriteAssetLayoutEntry(cfg, character, expression);
    return cfg;
  }

  function getSpriteAssetLayoutMap(ui) {
    return { ...normalizeUi(ui).screens.game.spriteAssetLayout };
  }

  function getBgDefaultFit(ui) {
    const cfg = normalizeUi(ui);
    return cfg.screens.game.components["bg-layer"]?.fit === "contain" ? "contain" : "cover";
  }

  function getBgLayerRect(ui, screenId) {
    if (!screenUsesGameRuntime(screenId)) {
      return { x: 0, y: 0, w: CANVAS_W, h: CANVAS_H, rotation: 0 };
    }
    const cfg = normalizeUi(ui);
    const sysBg = getImageLayer(cfg, SYSTEM_BG_IMAGE_ID, "game");
    const name = trimStr(sysBg?.assetName) || trimStr(cfg.screens.game.editorPreview?.background);
    if (!name) return { x: 0, y: 0, w: CANVAS_W, h: CANVAS_H, rotation: 0 };
    return getBgGroupPlaneLayoutRect(cfg, name, getActiveBgPlaneId(cfg, name));
  }

  function setBgLayerRect(ui, rect, screenId) {
    if (!screenUsesGameRuntime(screenId)) return normalizeUi(ui);
    const cfg = normalizeUi(ui);
    const sysBg = getImageLayer(cfg, SYSTEM_BG_IMAGE_ID, "game");
    const name = trimStr(sysBg?.assetName) || trimStr(cfg.screens.game.editorPreview?.background);
    if (!name) return cfg;
    return setBgGroupPlaneLayoutRect(cfg, name, getActiveBgPlaneId(cfg, name), rect);
  }

  function getImageAssetLayout(ui, name) {
    const cfg = normalizeUi(ui);
    const key = imageAssetKey(name);
    const layout = cfg.screens.game.imageAssetLayout[key];
    if (layout) return { ...layout };
    return { ...DEFAULT_IMAGE_ASSET_LAYOUT };
  }

  function setImageAssetLayout(ui, name, layout) {
    const cfg = normalizeUi(ui);
    const key = imageAssetKey(name);
    if (!key) return cfg;
    cfg.screens.game.imageAssetLayout[key] = normalizeImageAssetLayout(layout);
    return cfg;
  }

  function getImageAssetLayoutMap(ui) {
    return { ...normalizeUi(ui).screens.game.imageAssetLayout };
  }

  function getImageAssetLayoutRect(ui, name) {
    const layout = getImageAssetLayout(ui, name);
    return { x: layout.x, y: layout.y, w: layout.width, h: layout.height, rotation: layout.rotation || 0 };
  }

  function setImageAssetLayoutRect(ui, name, rect) {
    const r = normalizeRect(rect);
    const cur = getImageAssetLayout(ui, name);
    return setImageAssetLayout(ui, name, {
      ...cur,
      x: r.x,
      y: r.y,
      width: r.w,
      height: r.h,
      rotation: rect?.rotation !== undefined ? normalizeRotation(rect.rotation) : cur.rotation,
    });
  }

  function getSpriteAssetLayoutRect(ui, character, expression) {
    const layout = getSpriteAssetLayout(ui, character, expression);
    return { x: layout.x, y: layout.y, w: layout.width, h: layout.height, rotation: layout.rotation || 0 };
  }

  function setSpriteAssetLayoutRect(ui, character, expression, rect) {
    const r = normalizeRect(rect);
    const cur = getSpriteAssetLayout(ui, character, expression);
    return setSpriteAssetLayout(ui, character, expression, {
      ...cur,
      x: r.x,
      y: r.y,
      width: r.w,
      height: r.h,
      rotation: rect?.rotation !== undefined ? normalizeRotation(rect.rotation) : cur.rotation,
    });
  }

  function getLayerRotation(ui, layerId) {
    if (layerId === "bg-layer") {
      const name = trimStr(normalizeUi(ui).screens.game.editorPreview?.background);
      return name ? getBgAssetLayout(ui, name).rotation || 0 : 0;
    }
    const imageId = parseImageLayerLayerId(layerId);
    if (imageId) {
      const layer = getImageLayer(ui, imageId);
      const assetName = trimStr(layer?.assetName);
      if (assetName) {
        if (isSystemBackgroundImageLayer(layer)) return getBgAssetLayout(ui, assetName).rotation || 0;
        return getImageAssetLayout(ui, assetName).rotation || 0;
      }
      return 0;
    }
    const sprId = parseSpriteLayerLayerId(layerId);
    if (sprId) {
      const layer = getSpriteLayer(ui, sprId);
      const character = trimStr(layer?.character);
      const expression = trimStr(layer?.expression);
      if (!character || !expression) return 0;
      return getSpriteAssetLayout(ui, character, expression).rotation || 0;
    }
    return 0;
  }

  function setLayerRotation(ui, layerId, rotation) {
    const rot = normalizeRotation(rotation);
    if (layerId === "bg-layer") {
      const cfg = normalizeUi(ui);
      const name = trimStr(cfg.screens.game.editorPreview?.background);
      if (!name) return cfg;
      const cur = getBgAssetLayout(cfg, name);
      return setBgAssetLayout(cfg, name, { ...cur, rotation: rot });
    }
    const imageId = parseImageLayerLayerId(layerId);
    if (imageId) {
      const layer = getImageLayer(ui, imageId);
      const assetName = trimStr(layer?.assetName);
      if (!assetName) return normalizeUi(ui);
      if (isSystemBackgroundImageLayer(layer)) {
        const cur = getBgAssetLayout(ui, assetName);
        return setBgAssetLayout(ui, assetName, { ...cur, rotation: rot });
      }
      const cur = getImageAssetLayout(ui, assetName);
      return setImageAssetLayout(ui, assetName, { ...cur, rotation: rot });
    }
    const sprId = parseSpriteLayerLayerId(layerId);
    if (sprId) {
      const layer = getSpriteLayer(ui, sprId);
      const character = trimStr(layer?.character);
      const expression = trimStr(layer?.expression);
      if (!character || !expression) return normalizeUi(ui);
      const cur = getSpriteAssetLayout(ui, character, expression);
      return setSpriteAssetLayout(ui, character, expression, { ...cur, rotation: rot });
    }
    return normalizeUi(ui);
  }

  function addSpriteSlot(ui, opts) {
    const options = typeof opts === "string" ? { name: opts } : (opts && typeof opts === "object" ? opts : {});
    const cfg = normalizeUi(ui);
    const slots = cfg.screens.game.spriteSlots;
    if (slots.length >= MAX_SPRITE_SLOTS) return cfg;
    let n = slots.length + 1;
    let id = `slot_${n}`;
    while (slots.some((s) => s.id === id)) {
      n += 1;
      id = `slot_${n}`;
    }
    const defaultPosition = { x: 960, y: 886 };
    let position = defaultPosition;
    if (options.position) {
      position = normalizePosition(options.position, defaultPosition);
    } else if (options.rect) {
      position = rectToSlotPosition(options.rect);
    }
    slots.push(
      normalizeSpriteSlot({
        id,
        name: trimStr(options.name) || `点位${n}`,
        position,
      }),
    );
    registerLayerInOrder(cfg, spriteSlotLayerId(id), DEFAULT_SCREEN_ID);
    return cfg;
  }

  function removeSpriteSlot(ui, slotId) {
    const cfg = normalizeUi(ui);
    const slots = cfg.screens.game.spriteSlots;
    if (slots.length <= MIN_SPRITE_SLOTS) return cfg;
    cfg.screens.game.spriteSlots = slots.filter((s) => s.id !== slotId);
    unregisterLayerFromOrder(cfg, spriteSlotLayerId(slotId), DEFAULT_SCREEN_ID);
    return cfg;
  }

  function renameSpriteSlot(ui, slotId, name) {
    const cfg = normalizeUi(ui);
    const slot = cfg.screens.game.spriteSlots.find((s) => s.id === slotId);
    if (!slot) return cfg;
    slot.name = trimStr(name) || slot.name;
    return cfg;
  }

  function buildDefaultLayerOrder(cfg, screenId) {
    if (screenUsesPlayRuntime(screenId)) {
      return ["play-overlay", "play-header", "play-body"];
    }
    const sid = resolveScreenId(screenId);
    if (sid === "save") {
      return [
        "save-overlay",
        "save-header",
        "save-slot-grid",
        "save-slot-template",
        "save-hint",
        "save-toast",
      ];
    }
    if (sid === "settings") {
      return ["settings-overlay", "settings-header", "settings-body"];
    }
    if (sid === "history") {
      return [
        "history-overlay",
        "history-header",
        "history-list",
        "history-entry-template",
      ];
    }
    if (sid === "title") {
      const systemBgId = imageLayerLayerId(SYSTEM_BG_IMAGE_ID);
      const imageIds = (cfg.screens?.title?.imageLayers || [])
        .map((l) => imageLayerLayerId(l.id))
        .filter((id) => id !== systemBgId);
      return [systemBgId, ...imageIds, "bg-layer", "title-header", "menu-panel", "title-footer"];
    }
    const overlayId = parseOverlayEditorScreenId(screenId);
    if (overlayId) {
      return (cfg.overlays?.[overlayId]?.entities || []).map((e) => entityLayerLayerId(e.id));
    }
    const systemBgId = imageLayerLayerId(SYSTEM_BG_IMAGE_ID);
    const imageIds = (cfg.screens?.game?.imageLayers || [])
      .map((l) => imageLayerLayerId(l.id))
      .filter((id) => id !== systemBgId);
    const videoIds = (cfg.screens?.game?.videoLayers || []).map((l) => videoLayerLayerId(l.id));
    const spriteLayerIds = (cfg.screens?.game?.spriteLayers || []).map((l) => spriteLayerLayerId(l.id));
    const slotIds = (cfg.screens?.game?.spriteSlots || []).map((s) => spriteSlotLayerId(s.id));
    // 视频层默认在图片之上、立绘之下，可在 layerOrder 中调整
    return [systemBgId, ...imageIds, ...videoIds, ...spriteLayerIds, ...slotIds, "scene-banner", "dialogue-box", "choice-box", "game-hud"];
  }

  function ensureLayerOrderForScreen(cfg, screenId) {
    const screen = getScreenData(cfg, screenId);
    if (!screen) return cfg;
    const expected = buildDefaultLayerOrder(cfg, screenId);
    const valid = new Set(expected);
    let order = Array.isArray(screen.layerOrder)
      ? screen.layerOrder.filter((id) => valid.has(String(id)))
      : [];
    for (const id of expected) {
      if (order.includes(id)) continue;
      const idx = expected.indexOf(id);
      order.splice(Math.min(idx, order.length), 0, id);
    }
    screen.layerOrder = order;
    return cfg;
  }

  function ensureLayerOrder(cfg) {
    for (const screenId of SCREEN_IDS) {
      ensureLayerOrderForScreen(cfg, screenId);
    }
    if (cfg.overlays && typeof cfg.overlays === "object") {
      for (const overlayId of Object.keys(cfg.overlays)) {
        ensureLayerOrderForScreen(cfg, makeOverlayEditorScreenId(overlayId));
      }
    }
    if (cfg.playScreens && typeof cfg.playScreens === "object") {
      for (const playId of Object.keys(cfg.playScreens)) {
        ensureLayerOrderForScreen(cfg, makePlayEditorScreenId(playId));
      }
    }
    return cfg;
  }

  function registerLayerInOrder(cfg, layerId, screenId) {
    ensureLayerOrderForScreen(cfg, screenId);
    const screen = getScreenData(cfg, screenId);
    if (!screen) return cfg;
    const order = screen.layerOrder;
    if (order.includes(layerId)) return cfg;
    const sid = resolveEditorScreenId(screenId);
    if (screenUsesGameRuntime(sid)) {
      const anchor = order.indexOf("scene-banner");
      const at = anchor >= 0 ? anchor : order.length;
      order.splice(at, 0, layerId);
    } else if (screenUsesSaveRuntime(sid)) {
      order.push(layerId);
    } else if (screenUsesSettingsRuntime(sid)) {
      order.push(layerId);
    } else if (screenUsesPlayRuntime(screenId)) {
      order.push(layerId);
    } else if (screenUsesHistoryRuntime(sid)) {
      order.push(layerId);
    } else if (screenUsesOverlayRuntime(sid)) {
      order.push(layerId);
    } else {
      const anchor = order.indexOf("bg-layer");
      const at = anchor >= 0 ? anchor : order.length;
      order.splice(at, 0, layerId);
    }
    return cfg;
  }

  function unregisterLayerFromOrder(cfg, layerId, screenId) {
    ensureLayerOrderForScreen(cfg, screenId);
    const screen = getScreenData(cfg, screenId);
    if (screen) screen.layerOrder = (screen.layerOrder || []).filter((id) => id !== layerId);
    return cfg;
  }

  function setLayerOrder(ui, layerOrder, screenId) {
    const cfg = normalizeUi(ui);
    const expected = new Set(buildDefaultLayerOrder(cfg, screenId));
    const next = [];
    for (const id of layerOrder || []) {
      const key = String(id);
      if (expected.has(key) && !next.includes(key)) next.push(key);
    }
    for (const id of buildDefaultLayerOrder(cfg, screenId)) {
      if (!next.includes(id)) next.push(id);
    }
    const screen = getScreenData(cfg, screenId);
    if (screen) screen.layerOrder = next;
    return cfg;
  }

  function moveLayerInOrder(ui, layerId, toIndex, screenId) {
    const cfg = normalizeUi(ui);
    const screen = getScreenData(cfg, screenId);
    if (!screen) return cfg;
    const order = [...(screen.layerOrder || [])];
    const from = order.indexOf(layerId);
    if (from < 0) return cfg;
    order.splice(from, 1);
    const clamped = Math.max(0, Math.min(toIndex, order.length));
    order.splice(clamped, 0, layerId);
    screen.layerOrder = order;
    return cfg;
  }

  function getLayerZIndex(ui, layerId, screenId) {
    const order = listLayerIds(ui, screenId);
    const idx = order.indexOf(layerId);
    return idx >= 0 ? idx + 1 : 1;
  }

  function layerZIndexSelector(layerId, cfg, screenId) {
    const entityId = parseEntityLayerId(layerId);
    if (entityId) {
      const hostId = uiEntitiesHostId(screenId) || UI_ENTITIES_HOST_ID;
      const esc = entityId.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      return "#" + hostId + ' .ui-entity[data-entity-id="' + esc + '"]';
    }
    const videoId = parseVideoLayerLayerId(layerId);
    if (videoId) {
      const esc = videoId.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      return `#video-layer .ui-video[data-video-id="${esc}"]`;
    }
    const imageId = parseImageLayerLayerId(layerId);
    if (imageId) {
      const sid = resolveScreenId(screenId);
      const layer = findImageLayerInCfg(cfg, imageId, sid) || getImageLayer(cfg, imageId, sid);
      const assetName = trimStr(layer?.assetName);
      if (assetName) {
        const esc = assetName.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
        return `#image-layer .ui-image[data-image-asset="${esc}"]`;
      }
      return `#image-layer .ui-image[data-image-id="${imageId}"]`;
    }
    const sprId = parseSpriteLayerLayerId(layerId);
    if (sprId) {
      const layer = findSpriteLayerInCfg(cfg, sprId);
      const character = trimStr(layer?.character);
      const expression = trimStr(layer?.expression);
      if (character && expression) {
        const esc = spriteAssetKey(character, expression).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
        return `#sprite-layer .ui-sprite[data-sprite-asset="${esc}"]`;
      }
      return `#sprite-layer .ui-sprite[data-sprite-id="${sprId}"]`;
    }
    const slotId = parseSpriteSlotLayerId(layerId);
    if (slotId) return `#sprite-layer .sprite[data-slot-id="${slotId}"]`;
    if (layerId === "bg-layer" || getLayerDomId(layerId)) return `#${getLayerDomId(layerId) || layerId}`;
    return null;
  }

  /**
   * 在 document/容器内查找图层对应 DOM。
   * 立绘图层优先 .ui-sprite；游戏运行时回退到同角色 .sprite。
   */
  function queryLayerElement(root, layerId, ui, screenId) {
    if (!root || !layerId) return null;
    const cfg = ui ? normalizeUi(ui) : null;
    const sid = resolveScreenId(screenId);
    const domId = getLayerDomId(layerId, sid);
    if (domId) {
      const byId =
        typeof root.getElementById === "function"
          ? root.getElementById(domId)
          : root.querySelector?.(`#${CSS.escape ? CSS.escape(domId) : domId}`);
      if (byId) return byId;
    }
    const sel = cfg ? layerZIndexSelector(layerId, cfg, sid) : null;
    if (sel) {
      const hit = root.querySelector?.(sel);
      if (hit) return hit;
    }
    const sprId = parseSpriteLayerLayerId(layerId);
    if (sprId && cfg) {
      const layer = findSpriteLayerInCfg(cfg, sprId);
      const character = trimStr(layer?.character);
      if (character) {
        const esc = character.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
        const spriteEl = root.querySelector?.(
          `#sprite-layer .sprite[data-char="${esc}"]`,
        );
        if (spriteEl) return spriteEl;
      }
    }
    return null;
  }

  /**
   * 游戏立绘「点位 + 资源尺寸」→ 左上角绝对矩形。
   * 点位定落点；相对 UI 动画叠在此基准上，移动/缩放仍生效。
   */
  function getSpriteRuntimeLayoutBase(ui, slotId, character, expression) {
    const slot = getSpriteSlot(ui, slotId);
    const asset = getSpriteAssetLayout(ui, character, expression);
    const w = Math.max(1, Number(asset.width) || DEFAULT_SPRITE_ASSET_LAYOUT.width);
    const h = Math.max(1, Number(asset.height) || DEFAULT_SPRITE_ASSET_LAYOUT.height);
    const pos = slot?.position || { x: Math.round(w / 2), y: h };
    const anchor = slot?.anchor || "bottom-center";
    let x = Number(pos.x) || 0;
    let y = Number(pos.y) || 0;
    if (anchor === "bottom-center") {
      x -= w / 2;
      y -= h;
    } else if (anchor === "center") {
      x -= w / 2;
      y -= h / 2;
    } else if (anchor === "bottom-left") {
      y -= h;
    } else if (anchor === "bottom-right") {
      x -= w;
      y -= h;
    }
    return {
      x: Math.round(x),
      y: Math.round(y),
      w,
      h,
      rotation: normalizeRotation(asset.rotation || 0),
      opacity: 0,
    };
  }

  /** 按角色名匹配立绘图层 layerId（sprite-layer:…） */
  function findSpriteLayerIdForCharacter(ui, character) {
    const ch = trimStr(character);
    if (!ch) return "";
    const layer = getSpriteLayers(ui).find((l) => trimStr(l.character) === ch);
    return layer ? spriteLayerLayerId(layer.id) : "";
  }

  /** 按图片资源名匹配图片图层 layerId（image-layer:…） */
  function findImageLayerIdForAsset(ui, assetName, screenId = DEFAULT_SCREEN_ID) {
    const name = trimStr(assetName);
    if (!name) return "";
    const layer = getImageLayers(ui, screenId).find(
      (l) => !isSystemBackgroundImageLayer(l) && trimStr(l.assetName) === name,
    );
    return layer ? imageLayerLayerId(layer.id) : "";
  }

  function buildLayerZIndexRules(cfg, screenId) {
    const order = getScreenData(cfg, screenId)?.layerOrder || buildDefaultLayerOrder(cfg, screenId);
    const rules = [];
    for (let i = 0; i < order.length; i++) {
      const sel = layerZIndexSelector(order[i], cfg, screenId);
      if (!sel) continue;
      rules.push(`${sel} { z-index: ${i + 1} !important; }`);
    }
    return rules.join("\n");
  }

  function listDraggableLayerIds(ui, screenId) {
    const cfg = normalizeUi(ui);
    const editorSid = resolveEditorScreenId(screenId);
    if (screenUsesOverlayRuntime(editorSid)) {
      const overlayId = parseOverlayEditorScreenId(editorSid);
      const ents = cfg.overlays?.[overlayId]?.entities || [];
      return ents.map((e) => entityLayerLayerId(e.id));
    }
    const sid = resolveScreenId(screenId);
    if (sid === "title") {
      const imageIds = (cfg.screens?.title?.imageLayers || [])
        .filter((l) => trimStr(l.assetName) || isSystemBackgroundImageLayer(l))
        .map((l) => imageLayerLayerId(l.id));
      return [...draggableComponentIdsForScreen(sid), ...imageIds];
    }
    if (sid === "save") {
      return [...draggableComponentIdsForScreen(sid)];
    }
    if (sid === "settings") {
      return [...draggableComponentIdsForScreen(sid)];
    }
    if (screenUsesPlayRuntime(screenId)) {
      return [...draggableComponentIdsForScreen(screenId)];
    }
    const videoIds = (cfg.screens.game.videoLayers || []).map((l) => videoLayerLayerId(l.id));
    const imageIds = (cfg.screens.game.imageLayers || [])
      .filter((l) => trimStr(l.assetName) || isSystemBackgroundImageLayer(l))
      .map((l) => imageLayerLayerId(l.id));
    const spriteLayerIds = (cfg.screens.game.spriteLayers || [])
      .filter((l) => trimStr(l.character) && trimStr(l.expression))
      .map((l) => spriteLayerLayerId(l.id));
    const slotIds = (cfg.screens.game.spriteSlots || []).map((s) => spriteSlotLayerId(s.id));
    return [...draggableComponentIdsForScreen(screenId), ...imageIds, ...videoIds, ...spriteLayerIds, ...slotIds];
  }

  function listLayerIds(ui, screenId) {
    const cfg = normalizeUi(ui);
    const sid = resolveEditorScreenId(screenId);
    const screen = getScreenData(cfg, sid);
    return [...(screen?.layerOrder || buildDefaultLayerOrder(cfg, sid))];
  }

  /** 剧本可引用的游戏屏顶层图层（不含组件 internalLayers） */
  function listScriptGameLayers(ui, screenId = DEFAULT_SCREEN_ID) {
    const cfg = normalizeUi(ui);
    const sid = resolveScreenId(screenId);
    if (!screenUsesGameRuntime(sid)) return [];
    return listLayerIds(cfg, sid).map((layerId) => ({
      id: layerId,
      name: getLayerLabel(cfg, layerId, sid),
    }));
  }

  function getLayerRect(ui, layerId, screenId) {
    if (layerId === "bg-layer") return getBgLayerRect(ui, screenId);
    const entityId = parseEntityLayerId(layerId);
    if (entityId) return getEntityRect(ui, entityId, screenId);
    const imageId = parseImageLayerLayerId(layerId);
    if (imageId) return getImageLayerRect(ui, imageId, screenId);
    const videoId = parseVideoLayerLayerId(layerId);
    if (videoId) return getVideoLayerRect(ui, videoId, screenId);
    if (screenUsesGameRuntime(screenId)) {
      const sprId = parseSpriteLayerLayerId(layerId);
      if (sprId) return getSpriteLayerRect(ui, sprId);
      const slotId = parseSpriteSlotLayerId(layerId);
      if (slotId) return getSpriteSlotRect(ui, slotId);
    }
    return getLayoutRect(ui, layerId, screenId);
  }

  function setLayerRect(ui, layerId, rect, screenId) {
    if (layerId === "bg-layer") return setBgLayerRect(ui, rect, screenId);
    const entityId = parseEntityLayerId(layerId);
    if (entityId) return setEntityRect(ui, entityId, rect, screenId);
    const imageId = parseImageLayerLayerId(layerId);
    if (imageId) return setImageLayerRect(ui, imageId, rect, screenId);
    const videoId = parseVideoLayerLayerId(layerId);
    if (videoId) return setVideoLayerRect(ui, videoId, rect, screenId);
    if (screenUsesGameRuntime(screenId)) {
      const sprId = parseSpriteLayerLayerId(layerId);
      if (sprId) return setSpriteLayerRect(ui, sprId, rect);
      const slotId = parseSpriteSlotLayerId(layerId);
      if (slotId) return setSpriteSlotRect(ui, slotId, rect);
    }
    return setLayoutRect(ui, layerId, rect, screenId);
  }

  function getLayerLabel(ui, layerId, screenId) {
    const entityId = parseEntityLayerId(layerId);
    if (entityId) {
      const ent = getEntity(ui, entityId, screenId);
      return ent ? uiEditorText("layerPrefix.entity", { name: ent.name }) : layerId;
    }
    const imageId = parseImageLayerLayerId(layerId);
    if (imageId) {
      const layer = getImageLayer(ui, imageId, screenId);
      if (!layer) return layerId;
      return isSystemBackgroundImageLayer(layer)
        ? layer.name
        : uiEditorText("layerPrefix.image", { name: layer.name });
    }
    const videoId = parseVideoLayerLayerId(layerId);
    if (videoId) {
      const layer = getVideoLayer(ui, videoId, screenId);
      return layer ? uiEditorText("layerPrefix.video", { name: layer.name }) : layerId;
    }
    const sprId = parseSpriteLayerLayerId(layerId);
    if (sprId) {
      const layer = getSpriteLayer(ui, sprId);
      return layer ? uiEditorText("layerPrefix.sprite", { name: layer.name }) : layerId;
    }
    const slotId = parseSpriteSlotLayerId(layerId);
    if (slotId) {
      const slot = getSpriteSlot(ui, slotId);
      return slot ? uiEditorText("layerPrefix.spriteSlot", { name: slot.name }) : layerId;
    }
    return uiEditorText(`layerLabels.${layerId}`) || layerId;
  }

  function isSystemLayer(layerId, screenId) {
    if (isSystemBackgroundImageLayerId(layerId)) return true;
    if (
      parseSpriteLayerLayerId(layerId) ||
      parseSpriteSlotLayerId(layerId) ||
      parseImageLayerLayerId(layerId) ||
      parseVideoLayerLayerId(layerId) ||
      parseEntityLayerId(layerId)
    ) {
      return false;
    }
    return systemLayerIdsForScreen(screenId).includes(layerId);
  }

  function isUserLayer(layerId, screenId) {
    if (isSystemBackgroundImageLayerId(layerId)) return false;
    if (parseEntityLayerId(layerId)) return screenSupportsEntities(screenId);
    if (!screenUsesGameRuntime(screenId)) {
      return !!parseImageLayerLayerId(layerId);
    }
    return (
      !!parseSpriteLayerLayerId(layerId) ||
      !!parseSpriteSlotLayerId(layerId) ||
      !!parseImageLayerLayerId(layerId) ||
      !!parseVideoLayerLayerId(layerId)
    );
  }

  function getLayerEditorTarget(cfg, layerId, screenId) {
    const entityId = parseEntityLayerId(layerId);
    if (entityId) {
      return findEntityInCfg(cfg, entityId, screenId) || null;
    }
    const imageId = parseImageLayerLayerId(layerId);
    if (imageId) {
      return findImageLayerInCfg(cfg, imageId, screenId) || null;
    }
    const videoId = parseVideoLayerLayerId(layerId);
    if (videoId) {
      return findVideoLayerInCfg(cfg, videoId, screenId) || null;
    }
    if (screenUsesGameRuntime(screenId)) {
      const sprId = parseSpriteLayerLayerId(layerId);
      if (sprId) return findSpriteLayerInCfg(cfg, sprId);
      const slotId = parseSpriteSlotLayerId(layerId);
      if (slotId) {
        return cfg.screens.game.spriteSlots.find((s) => s.id === slotId) || null;
      }
    }
    const screen = getScreenData(cfg, screenId);
    return screen?.components?.[layerId] || null;
  }

  function getLayerEditor(ui, layerId, screenId) {
    const cfg = normalizeUi(ui);
    const target = getLayerEditorTarget(cfg, layerId, screenId);
    return target ? { ...target.editor } : defaultLayerEditor();
  }

  function setLayerVisibility(ui, layerId, visible, screenId) {
    const cfg = normalizeUi(ui);
    const target = getLayerEditorTarget(cfg, layerId, screenId);
    if (!target) return cfg;
    target.editor = normalizeLayerEditor({ ...target.editor, visible: !!visible });
    return cfg;
  }

  function setLayerOpacity(ui, layerId, opacity, screenId) {
    const cfg = normalizeUi(ui);
    const target = getLayerEditorTarget(cfg, layerId, screenId);
    if (!target) return cfg;
    const op = Math.min(1, Math.max(0, numOr(opacity, 1)));
    target.editor = normalizeLayerEditor({ ...target.editor, opacity: op });
    return cfg;
  }

  function getLayerDomId(layerId, screenId) {
    if (parseEntityLayerId(layerId)) return null;
    if (parseSpriteLayerLayerId(layerId) || parseSpriteSlotLayerId(layerId) || parseImageLayerLayerId(layerId)) return null;
    const map = {
      "bg-layer": "bg-layer",
      "dialogue-box": "dialogue-box",
      "choice-box": "choice-box",
      "scene-banner": "scene-banner",
      "game-hud": "game-hud",
      "title-header": "title-header",
      "menu-panel": "menu-panel",
      "title-footer": "title-footer",
      "save-overlay": "save-overlay",
      "save-header": "save-header",
      "save-slot-grid": "save-slot-grid",
      "save-slot-template": "save-slot-template",
      "save-hint": "save-hint",
      "save-toast": "save-toast",
      "settings-overlay": "settings-overlay",
      "settings-header": "settings-header",
      "settings-body": "settings-body",
      "history-overlay": "history-overlay",
      "history-header": "history-header",
      "history-list": "history-list",
      "history-entry-template": "history-entry-template",
      "play-overlay": "play-overlay",
      "play-header": "play-header",
      "play-body": "play-body",
    };
    return map[layerId] || null;
  }

  function defaultUi() {
    const components = {
      "bg-layer": {
        fit: "cover",
        placeholderColor: "#1e3028",
        labelOpacity: 0.35,
      },
      "dialogue-box": {
        layout: { ...DEFAULT_LAYOUTS["dialogue-box"], rect: { ...DEFAULT_LAYOUTS["dialogue-box"].rect } },
        textReveal: { ...DEFAULT_TEXT_REVEAL },
        internalLayers: DEFAULT_DIALOGUE_INTERNAL_LAYERS.map((l) => normalizeInternalLayer(l, l)),
        internalLayerOrder: defaultInternalLayerOrderForComponent("dialogue-box", "game"),
      },
      "choice-box": {
        layout: { ...DEFAULT_LAYOUTS["choice-box"], rect: { ...DEFAULT_LAYOUTS["choice-box"].rect } },
        internalLayers: DEFAULT_CHOICE_INTERNAL_LAYERS.map((l) => normalizeInternalLayer(l, l)),
        internalLayerOrder: defaultInternalLayerOrderForComponent("choice-box", "game"),
      },
      "scene-banner": {
        layout: { ...DEFAULT_LAYOUTS["scene-banner"], rect: { ...DEFAULT_LAYOUTS["scene-banner"].rect } },
        location: { fontSize: 22, color: "", fontFamily: "serif" },
        time: { fontSize: 14, color: "", fontFamily: "body" },
      },
      "game-hud": {
        layout: { ...DEFAULT_LAYOUTS["game-hud"], rect: { ...DEFAULT_LAYOUTS["game-hud"].rect } },
        internalLayers: makeGameHudLayers().map((l) => normalizeInternalLayer(l, l)),
        internalLayerOrder: defaultInternalLayerOrderForComponent("game-hud", "game"),
      },
    };

    const titleComponents = {
      "bg-layer": {
        fit: "cover",
        placeholderColor: "#1a2830",
        labelOpacity: 0,
      },
      "title-header": {
        layout: { ...DEFAULT_TITLE_LAYOUTS["title-header"], rect: { ...DEFAULT_TITLE_LAYOUTS["title-header"].rect } },
        internalLayers: DEFAULT_TITLE_HEADER_INTERNAL_LAYERS.map((l) => normalizeInternalLayer(l, l)),
        internalLayerOrder: defaultInternalLayerOrderForComponent("title-header", "title"),
      },
      "menu-panel": {
        layout: { ...DEFAULT_TITLE_LAYOUTS["menu-panel"], rect: { ...DEFAULT_TITLE_LAYOUTS["menu-panel"].rect } },
        internalLayers: makeTitleMenuLayers().map((l) => normalizeInternalLayer(l, l)),
        internalLayerOrder: defaultInternalLayerOrderForComponent("menu-panel", "title"),
      },
      "title-footer": {
        layout: { ...DEFAULT_TITLE_LAYOUTS["title-footer"], rect: { ...DEFAULT_TITLE_LAYOUTS["title-footer"].rect } },
        internalLayers: DEFAULT_TITLE_FOOTER_INTERNAL_LAYERS.map((l) => normalizeInternalLayer(l, l)),
        internalLayerOrder: defaultInternalLayerOrderForComponent("title-footer", "title"),
      },
    };

    const saveComponents = {
      "save-overlay": {
        layout: { ...DEFAULT_SAVE_LAYOUTS["save-overlay"], rect: { ...DEFAULT_SAVE_LAYOUTS["save-overlay"].rect } },
        internalLayers: DEFAULT_SAVE_OVERLAY_INTERNAL_LAYERS.map((l) => normalizeInternalLayer(l, l)),
        internalLayerOrder: defaultInternalLayerOrderForComponent("save-overlay", "save"),
      },
      "save-header": {
        layout: { ...DEFAULT_SAVE_LAYOUTS["save-header"], rect: { ...DEFAULT_SAVE_LAYOUTS["save-header"].rect } },
        internalLayers: makeSaveHeaderLayers().map((l) => normalizeInternalLayer(l, l)),
        internalLayerOrder: defaultInternalLayerOrderForComponent("save-header", "save"),
      },
      "save-slot-grid": {
        layout: { ...DEFAULT_SAVE_LAYOUTS["save-slot-grid"], rect: { ...DEFAULT_SAVE_LAYOUTS["save-slot-grid"].rect } },
        grid: normalizeSaveGrid(null),
      },
      "save-slot-template": {
        layout: { ...DEFAULT_SAVE_LAYOUTS["save-slot-template"], rect: { ...DEFAULT_SAVE_LAYOUTS["save-slot-template"].rect } },
        internalLayers: makeSaveSlotTemplateLayers().map((l) => normalizeInternalLayer(l, l)),
        internalLayerOrder: defaultInternalLayerOrderForComponent("save-slot-template", "save"),
      },
      "save-hint": {
        layout: { ...DEFAULT_SAVE_LAYOUTS["save-hint"], rect: { ...DEFAULT_SAVE_LAYOUTS["save-hint"].rect } },
        internalLayers: DEFAULT_SAVE_HINT_INTERNAL_LAYERS.map((l) => normalizeInternalLayer(l, l)),
        internalLayerOrder: defaultInternalLayerOrderForComponent("save-hint", "save"),
      },
      "save-toast": {
        layout: { ...DEFAULT_SAVE_LAYOUTS["save-toast"], rect: { ...DEFAULT_SAVE_LAYOUTS["save-toast"].rect } },
        internalLayers: DEFAULT_SAVE_TOAST_INTERNAL_LAYERS.map((l) => normalizeInternalLayer(l, l)),
        internalLayerOrder: defaultInternalLayerOrderForComponent("save-toast", "save"),
      },
    };

    const settingsComponents = {
      "settings-overlay": {
        layout: { ...DEFAULT_SETTINGS_LAYOUTS["settings-overlay"], rect: { ...DEFAULT_SETTINGS_LAYOUTS["settings-overlay"].rect } },
        internalLayers: DEFAULT_SETTINGS_OVERLAY_INTERNAL_LAYERS.map((l) => normalizeInternalLayer(l, l)),
        internalLayerOrder: defaultInternalLayerOrderForComponent("settings-overlay", "settings"),
      },
      "settings-header": {
        layout: { ...DEFAULT_SETTINGS_LAYOUTS["settings-header"], rect: { ...DEFAULT_SETTINGS_LAYOUTS["settings-header"].rect } },
        internalLayers: makeSettingsHeaderLayers().map((l) => normalizeInternalLayer(l, l)),
        internalLayerOrder: defaultInternalLayerOrderForComponent("settings-header", "settings"),
      },
      "settings-body": {
        layout: { ...DEFAULT_SETTINGS_LAYOUTS["settings-body"], rect: { ...DEFAULT_SETTINGS_LAYOUTS["settings-body"].rect } },
        internalLayers: makeSettingsBodyLayers().map((l) => normalizeInternalLayer(l, l)),
        internalLayerOrder: defaultInternalLayerOrderForComponent("settings-body", "settings"),
      },
    };

    const historyComponents = {
      "history-overlay": {
        layout: { ...DEFAULT_HISTORY_LAYOUTS["history-overlay"], rect: { ...DEFAULT_HISTORY_LAYOUTS["history-overlay"].rect } },
        internalLayers: DEFAULT_HISTORY_OVERLAY_INTERNAL_LAYERS.map((l) => normalizeInternalLayer(l, l)),
        internalLayerOrder: defaultInternalLayerOrderForComponent("history-overlay", "history"),
      },
      "history-header": {
        layout: { ...DEFAULT_HISTORY_LAYOUTS["history-header"], rect: { ...DEFAULT_HISTORY_LAYOUTS["history-header"].rect } },
        internalLayers: makeHistoryHeaderLayers().map((l) => normalizeInternalLayer(l, l)),
        internalLayerOrder: defaultInternalLayerOrderForComponent("history-header", "history"),
      },
      "history-list": {
        layout: { ...DEFAULT_HISTORY_LAYOUTS["history-list"], rect: { ...DEFAULT_HISTORY_LAYOUTS["history-list"].rect } },
      },
      "history-entry-template": {
        layout: { ...DEFAULT_HISTORY_LAYOUTS["history-entry-template"], rect: { ...DEFAULT_HISTORY_LAYOUTS["history-entry-template"].rect } },
        internalLayers: makeHistoryEntryTemplateLayers().map((l) => normalizeInternalLayer(l, l)),
        internalLayerOrder: defaultInternalLayerOrderForComponent("history-entry-template", "history"),
      },
    };

    return {
      version: UI_VERSION,
      canvas: { width: CANVAS_W, height: CANVAS_H, scaleMode: "fit" },
      theme: {
        fonts: {
          body: FONT_PRESETS["noto-sans"],
          serif: FONT_PRESETS["noto-serif"],
        },
        colors: {
          text: "#e8e4dc",
          textMuted: "#8a9aaa",
          accent: "#c4a882",
          surface: "rgba(12, 16, 22, 0.88)",
          bgPlaceholder: "#1e3028",
        },
      },
      screens: {
        game: {
          imageLayers: [],
          videoLayers: [],
          spriteSlots: DEFAULT_SPRITE_SLOTS.map((s) => normalizeSpriteSlot(s, s)),
          spriteLayers: [],
          spriteAssetLayout: {},
          bgAssetLayout: {},
          bgGroupLayout: {},
          imageAssetLayout: {},
          spriteLayerDepth: 1,
          editorPreview: {
            character: "",
            expression: "",
            background: "",
            backgroundPlane: "",
            transitionFrom: "",
            transitionTo: "",
          },
          hudRuntimeCopy: buildDefaultRuntimeCopyMap(HUD_RUNTIME_COPY_BY_LOCALE),
          components,
        },
        title: {
          imageLayers: [],
          layerOrder: [],
          runtimeCopy: buildDefaultRuntimeCopyMap(TITLE_RUNTIME_COPY_BY_LOCALE),
          components: titleComponents,
        },
        save: {
          layerOrder: [],
          runtimeCopy: buildDefaultRuntimeCopyMap(SAVE_RUNTIME_COPY_BY_LOCALE),
          components: saveComponents,
        },
        settings: {
          layerOrder: [],
          runtimeCopy: buildDefaultRuntimeCopyMap(SETTINGS_RUNTIME_COPY_BY_LOCALE),
          components: settingsComponents,
        },
        history: {
          layerOrder: [],
          maxEntries: DEFAULT_HISTORY_MAX_ENTRIES,
          runtimeCopy: buildDefaultRuntimeCopyMap(HISTORY_RUNTIME_COPY_BY_LOCALE),
          components: historyComponents,
        },
      },
      playScreens: {},
      overlays: {},
    };
  }

  const THEME_PRESETS = {
    dark: {},
    light: {
      theme: {
        colors: {
          text: "#1c1a18",
          textMuted: "#5a5348",
          accent: "#8a5c38",
          surface: "rgba(248, 244, 236, 0.94)",
          bgPlaceholder: "#c8c0b0",
        },
      },
      screens: {
        game: {
          components: {
            "dialogue-box": {
              style: {
                background: "rgba(248, 244, 236, 0.94)",
                borderTop: "1px solid rgba(138, 92, 56, 0.25)",
              },
            },
            "choice-box": {
              overlayBackground: "rgba(240, 234, 220, 0.55)",
              button: {
                background: "rgba(255, 255, 255, 0.92)",
                backgroundHover: "rgba(138, 92, 56, 0.12)",
                border: "1px solid rgba(138, 92, 56, 0.35)",
              },
            },
          },
        },
      },
    },
    paper: {
      theme: {
        colors: {
          text: "#2a2418",
          textMuted: "#6a5c48",
          accent: "#6a4a28",
          surface: "rgba(252, 248, 238, 0.95)",
          bgPlaceholder: "#d8ccb8",
        },
      },
      screens: {
        game: {
          components: {
            "dialogue-box": {
              style: {
                background: "rgba(252, 248, 238, 0.95)",
                borderTop: "1px solid rgba(106, 74, 40, 0.2)",
              },
            },
            "choice-box": {
              overlayBackground: "rgba(248, 242, 228, 0.6)",
              button: {
                background: "rgba(255, 252, 245, 0.95)",
                backgroundHover: "rgba(106, 74, 40, 0.1)",
                border: "1px solid rgba(106, 74, 40, 0.3)",
              },
            },
          },
        },
      },
    },
  };

  function componentSupportsInternalLayers(componentId, screenId) {
    return internalLayerComponentIdsForScreen(screenId).includes(componentId);
  }

  function defaultInternalLayersForComponent(componentId, screenId) {
    if (componentId === "dialogue-box") return DEFAULT_DIALOGUE_INTERNAL_LAYERS;
    if (componentId === "choice-box") return DEFAULT_CHOICE_INTERNAL_LAYERS;
    if (componentId === "game-hud") return makeGameHudLayers();
    if (componentId === "title-header") return DEFAULT_TITLE_HEADER_INTERNAL_LAYERS;
    if (componentId === "menu-panel") return makeTitleMenuLayers();
    if (componentId === "title-footer") return DEFAULT_TITLE_FOOTER_INTERNAL_LAYERS;
    if (componentId === "save-overlay") return DEFAULT_SAVE_OVERLAY_INTERNAL_LAYERS;
    if (componentId === "save-header") return makeSaveHeaderLayers();
    if (componentId === "save-slot-template") return makeSaveSlotTemplateLayers();
    if (componentId === "save-hint") return DEFAULT_SAVE_HINT_INTERNAL_LAYERS;
    if (componentId === "save-toast") return DEFAULT_SAVE_TOAST_INTERNAL_LAYERS;
    if (componentId === "settings-overlay") return DEFAULT_SETTINGS_OVERLAY_INTERNAL_LAYERS;
    if (componentId === "settings-header") return makeSettingsHeaderLayers();
    if (componentId === "settings-body") return makeSettingsBodyLayers();
    if (componentId === "play-overlay") return DEFAULT_PLAY_OVERLAY_INTERNAL_LAYERS;
    if (componentId === "play-header") return makePlayHeaderLayers();
    if (componentId === "play-body") return makePlayBodyLayers();
    if (componentId === "history-overlay") return DEFAULT_HISTORY_OVERLAY_INTERNAL_LAYERS;
    if (componentId === "history-header") return makeHistoryHeaderLayers();
    if (componentId === "history-entry-template") return makeHistoryEntryTemplateLayers();
    return [];
  }

  function defaultInternalLayerOrderForComponent(componentId, screenId) {
    return defaultInternalLayersForComponent(componentId, screenId).map((l) => l.id);
  }

  function normalizeTextStyle(raw, fallback) {
    const fb = fallback || { fontSize: 16, color: "", fontFamily: "body", lineHeight: 1.5, letterSpacing: 0, textAlign: "left" };
    const src = raw && typeof raw === "object" ? raw : {};
    const align = trimStr(src.textAlign);
    return {
      fontSize: numOr(src.fontSize, fb.fontSize),
      color: trimStr(src.color),
      fontFamily: trimStr(src.fontFamily) || fb.fontFamily,
      lineHeight: numOr(src.lineHeight, fb.lineHeight),
      letterSpacing: numOr(src.letterSpacing, fb.letterSpacing),
      textAlign: align === "center" || align === "right" ? align : "left",
    };
  }

  function normalizeShapeStyle(raw, fallback) {
    const fb = fallback || { background: "transparent", backgroundImage: "", borderRadius: 0, border: "" };
    const src = raw && typeof raw === "object" ? raw : {};
    return {
      background: trimStr(src.background) || fb.background,
      backgroundImage: trimStr(src.backgroundImage),
      borderRadius: numOr(src.borderRadius, fb.borderRadius),
      border: trimStr(src.border) || fb.border,
    };
  }

  function normalizeInternalLayer(raw, fallback) {
    const fb = fallback || {
      id: "il_1",
      name: "图层",
      type: "shape",
      rect: { x: 0, y: 0, w: 100, h: 100 },
      shape: { background: "rgba(255,255,255,0.1)", borderRadius: 0, border: "" },
      textStyle: { fontSize: 16, color: "", fontFamily: "body" },
    };
    const src = raw && typeof raw === "object" ? raw : {};
    const type = INTERNAL_LAYER_TYPES.includes(trimStr(src.type)) ? trimStr(src.type) : fb.type;
    const layer = {
      id: trimStr(src.id) || fb.id,
      name: trimStr(src.name) || fb.name,
      type,
      system: src.system === true,
      layerKind: resolveInternalLayerKind({
        layerKind: src.layerKind ?? fb.layerKind,
        role: trimStr(src.role) || fb.role,
      }),
      role: trimStr(src.role),
      rect: normalizeRect(src.rect, fb.rect),
      editor: normalizeLayerEditor(src.editor),
    };
    if (type === "shape") {
      layer.shape = normalizeShapeStyle(src.shape, fb.shape);
    }
    if (type === "text") {
      layer.textStyle = normalizeTextStyle(src.textStyle, fb.textStyle);
      layer.previewText = trimStr(src.previewText);
    }
    if (type === "image") {
      layer.assetName = trimStr(src.assetName);
      layer.fit = IMAGE_FIT_MODES.includes(trimStr(src.fit)) ? trimStr(src.fit) : "contain";
    }
    return layer;
  }

  function mergeSystemInternalLayer(def, existing) {
    if (!existing) return normalizeInternalLayer(def, def);
    return normalizeInternalLayer({
      ...def,
      rect: existing.rect || def.rect,
      shape: existing.shape,
      textStyle: existing.textStyle,
      previewText: existing.previewText,
      editor: existing.editor,
      assetName: existing.assetName,
      fit: existing.fit,
    }, def);
  }

  /**
   * 旧 game-hud：control-*-deco-* → 映射到 off 组；缺失的 on 组由默认补齐。
   * 返回供 existingById 使用的别名表（新 id → 旧图层对象）。
   */
  function buildGameHudLegacyAliases(srcLayers) {
    const byRole = Object.create(null);
    const byId = Object.create(null);
    for (const layer of srcLayers || []) {
      if (!layer) continue;
      if (layer.id) byId[layer.id] = layer;
      if (layer.role) byRole[layer.role] = layer;
    }
    const aliases = Object.create(null);
    const pairs = [
      {
        prefix: "control-auto",
        idBase: "hud_auto",
        legacyBg: "control-auto-deco-bg",
        legacyLbl: "control-auto-deco-label",
        legacyBgId: "hud_auto_deco_bg",
        legacyLblId: "hud_auto_deco_lbl",
      },
      {
        prefix: "control-skip",
        idBase: "hud_skip",
        legacyBg: "control-skip-deco-bg",
        legacyLbl: "control-skip-deco-label",
        legacyBgId: "hud_skip_deco_bg",
        legacyLblId: "hud_skip_deco_lbl",
      },
    ];
    for (const p of pairs) {
      const hasOffBg = byRole[`${p.prefix}-off-deco-bg`] || byId[`${p.idBase}_off_deco_bg`];
      const hasOffLbl = byRole[`${p.prefix}-off-deco-label`] || byId[`${p.idBase}_off_deco_lbl`];
      if (!hasOffBg) {
        const legacy = byRole[p.legacyBg] || byId[p.legacyBgId];
        if (legacy) {
          aliases[`${p.idBase}_off_deco_bg`] = legacy;
        }
      }
      if (!hasOffLbl) {
        const legacy = byRole[p.legacyLbl] || byId[p.legacyLblId];
        if (legacy) {
          aliases[`${p.idBase}_off_deco_lbl`] = legacy;
        }
      }
      // on 组：若无独立图层，用 off（或旧单组）外观克隆加强边框
      const hasOnBg = byRole[`${p.prefix}-on-deco-bg`] || byId[`${p.idBase}_on_deco_bg`];
      const hasOnLbl = byRole[`${p.prefix}-on-deco-label`] || byId[`${p.idBase}_on_deco_lbl`];
      if (!hasOnBg) {
        const src =
          aliases[`${p.idBase}_off_deco_bg`] ||
          byRole[`${p.prefix}-off-deco-bg`] ||
          byId[`${p.idBase}_off_deco_bg`] ||
          byRole[p.legacyBg] ||
          byId[p.legacyBgId];
        if (src) {
          const shape = src.shape && typeof src.shape === "object" ? { ...src.shape } : {};
          shape.border = shape.border || "1px solid rgba(196, 168, 130, 0.85)";
          if (!shape.background || String(shape.background).includes("20, 26, 34")) {
            shape.background = "rgba(60, 48, 36, 0.92)";
          }
          aliases[`${p.idBase}_on_deco_bg`] = { ...src, shape };
        }
      }
      if (!hasOnLbl) {
        const src =
          aliases[`${p.idBase}_off_deco_lbl`] ||
          byRole[`${p.prefix}-off-deco-label`] ||
          byId[`${p.idBase}_off_deco_lbl`] ||
          byRole[p.legacyLbl] ||
          byId[p.legacyLblId];
        if (src) {
          aliases[`${p.idBase}_on_deco_lbl`] = { ...src };
        }
      }
    }
    return aliases;
  }

  function ensureInternalLayersForScreen(cfg, screenId) {
    const screen = getScreenData(cfg, screenId);
    if (!screen) return cfg;
    const components = screen.components;
    if (!components) return cfg;
    for (const componentId of internalLayerComponentIdsForScreen(screenId)) {
      if (!components[componentId]) components[componentId] = {};
      const comp = components[componentId];
      const defaults = defaultInternalLayersForComponent(componentId, screenId);
      const defaultIds = new Set(defaults.map((d) => d.id));
      const srcLayers = Array.isArray(comp.internalLayers) ? comp.internalLayers : [];
      const existingById = Object.fromEntries(srcLayers.filter((l) => l?.id).map((l) => [l.id, l]));
      if (componentId === "game-hud" && screenId === "game") {
        const aliases = buildGameHudLegacyAliases(srcLayers);
        for (const [id, layer] of Object.entries(aliases)) {
          if (!existingById[id]) existingById[id] = layer;
        }
      }
      const userLayers = srcLayers.filter((l) => !l.system && !defaultIds.has(l.id));
      // 丢弃已迁移的旧系统 id（hud_*_deco_bg / hud_*_deco_lbl），避免残留
      const legacyHudIds = new Set([
        "hud_auto_deco_bg",
        "hud_auto_deco_lbl",
        "hud_skip_deco_bg",
        "hud_skip_deco_lbl",
      ]);
      const systemLayers = defaults.map((def) => mergeSystemInternalLayer(def, existingById[def.id]));
      const keptUser = userLayers.filter((l) => !legacyHudIds.has(l.id));
      comp.internalLayers = [...systemLayers, ...keptUser].slice(0, MAX_INTERNAL_LAYERS);
      const validIds = new Set(comp.internalLayers.map((l) => l.id));
      let order = Array.isArray(comp.internalLayerOrder)
        ? comp.internalLayerOrder.filter((id) => validIds.has(String(id)))
        : [];
      for (const id of defaultInternalLayerOrderForComponent(componentId, screenId)) {
        if (validIds.has(id) && !order.includes(id)) order.push(id);
      }
      for (const layer of comp.internalLayers) {
        if (!order.includes(layer.id)) order.push(layer.id);
      }
      comp.internalLayerOrder = order.filter((id) => !legacyHudIds.has(id));
    }
    return cfg;
  }

  function ensureInternalLayers(cfg) {
    for (const screenId of SCREEN_IDS) {
      ensureInternalLayersForScreen(cfg, screenId);
    }
    if (cfg.playScreens && typeof cfg.playScreens === "object") {
      for (const playId of Object.keys(cfg.playScreens)) {
        ensureInternalLayersForScreen(cfg, makePlayEditorScreenId(playId));
      }
    }
    return cfg;
  }

  function getInternalLayers(ui, componentId, screenId) {
    const cfg = normalizeUi(ui);
    if (!componentSupportsInternalLayers(componentId, screenId)) return [];
    const screen = getScreenData(cfg, screenId);
    return [...(screen?.components?.[componentId]?.internalLayers || [])];
  }

  function getInternalLayerOrder(ui, componentId, screenId) {
    const cfg = normalizeUi(ui);
    if (!componentSupportsInternalLayers(componentId, screenId)) return [];
    const screen = getScreenData(cfg, screenId);
    return [...(screen?.components?.[componentId]?.internalLayerOrder || [])];
  }

  function getInternalLayer(ui, componentId, layerId, screenId) {
    const key = trimStr(layerId);
    if (!key) return null;
    return getInternalLayers(ui, componentId, screenId).find((l) => l.id === key) || null;
  }

  function isSystemInternalLayer(layer) {
    return !!layer?.system;
  }

  function componentInternalRootSelector(componentId) {
    return `#${getLayerDomId(componentId) || componentId}`;
  }

  function internalLayerSelector(componentId, layerId) {
    const esc = String(layerId).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    return `${componentInternalRootSelector(componentId)} .ui-internal[data-internal-id="${esc}"]`;
  }

  function localRectToCanvas(componentRect, localRect) {
    const comp = normalizeRect(componentRect);
    const local = normalizeRect(localRect);
    return {
      x: comp.x + local.x,
      y: comp.y + local.y,
      w: local.w,
      h: local.h,
      rotation: localRect?.rotation !== undefined ? normalizeRotation(localRect.rotation) : undefined,
    };
  }

  function canvasRectToLocal(componentRect, canvasRect) {
    const comp = normalizeRect(componentRect);
    const c = normalizeRect(canvasRect);
    const local = {
      x: c.x - comp.x,
      y: c.y - comp.y,
      w: c.w,
      h: c.h,
    };
    if (canvasRect?.rotation !== undefined) local.rotation = normalizeRotation(canvasRect.rotation);
    return local;
  }

  function getInternalLayerLocalRect(ui, componentId, layerId, screenId) {
    const layer = getInternalLayer(ui, componentId, layerId, screenId);
    if (!layer) return { x: 0, y: 0, w: 100, h: 100 };
    return { ...layer.rect };
  }

  function getInternalLayerCanvasRect(ui, componentId, layerId, screenId) {
    const compRect = getLayoutRect(ui, componentId, screenId);
    const local = getInternalLayerLocalRect(ui, componentId, layerId, screenId);
    return localRectToCanvas(compRect, local);
  }

  function setInternalLayerLocalRect(ui, componentId, layerId, rect, screenId) {
    const cfg = normalizeUi(ui);
    if (!componentSupportsInternalLayers(componentId, screenId)) return cfg;
    const comp = getScreenData(cfg, screenId)?.components?.[componentId];
    if (!comp) return cfg;
    const layer = comp.internalLayers.find((l) => l.id === layerId);
    if (!layer) return cfg;
    const r = normalizeRect(rect, layer.rect);
    layer.rect = {
      x: r.x,
      y: r.y,
      w: r.w,
      h: r.h,
    };
    return cfg;
  }

  function setInternalLayerCanvasRect(ui, componentId, layerId, canvasRect, screenId) {
    const compRect = getLayoutRect(ui, componentId, screenId);
    const local = canvasRectToLocal(compRect, canvasRect);
    return setInternalLayerLocalRect(ui, componentId, layerId, local, screenId);
  }

  function clampInternalLayerLocalRect(ui, componentId, rect, screenId) {
    const r = normalizeRect(rect);
    r.w = Math.max(MIN_INTERNAL_RECT, r.w);
    r.h = Math.max(MIN_INTERNAL_RECT, r.h);
    if (rect?.rotation !== undefined) r.rotation = normalizeRotation(rect.rotation);
    return r;
  }

  function addInternalLayer(ui, componentId, opts, screenId) {
    const options = opts && typeof opts === "object" ? opts : {};
    const cfg = normalizeUi(ui);
    if (!componentSupportsInternalLayers(componentId, screenId)) return cfg;
    const comp = getScreenData(cfg, screenId)?.components?.[componentId];
    if (!comp) return cfg;
    if (comp.internalLayers.length >= MAX_INTERNAL_LAYERS) return cfg;
    let n = comp.internalLayers.length + 1;
    let id = `il_${n}`;
    while (comp.internalLayers.some((l) => l.id === id)) {
      n += 1;
      id = `il_${n}`;
    }
    const type = INTERNAL_LAYER_TYPES.includes(trimStr(options.type)) ? trimStr(options.type) : "shape";
    const compRect = getLayoutRect(cfg, componentId, screenId);
    const defaultRect = {
      x: Math.round(compRect.w / 2 - 100),
      y: Math.round(compRect.h / 2 - 50),
      w: 200,
      h: 100,
    };
    const layer = normalizeInternalLayer({
      id,
      name: trimStr(options.name) || `图层${n}`,
      type,
      layerKind: "decoration",
      rect: options.rect ? normalizeRect(options.rect, defaultRect) : defaultRect,
      shape: type === "shape" ? { background: "rgba(196, 168, 130, 0.2)", borderRadius: 4, border: "1px dashed rgba(196,168,130,0.5)" } : undefined,
      textStyle: type === "text" ? { fontSize: 16, color: "", fontFamily: "body" } : undefined,
      previewText: type === "text" ? "文字" : "",
      assetName: type === "image" ? trimStr(options.assetName) : "",
    });
    comp.internalLayers.push(layer);
    comp.internalLayerOrder.push(id);
    return cfg;
  }

  function findInternalLayerRef(cfg, componentId, layerId, screenId) {
    if (!componentSupportsInternalLayers(componentId, screenId)) return null;
    const comp = getScreenData(cfg, screenId)?.components?.[componentId];
    if (!comp) return null;
    const layer = comp.internalLayers.find((l) => l.id === layerId);
    if (!layer) return null;
    return { comp, layer };
  }

  function removeInternalLayer(ui, componentId, layerId, screenId) {
    const cfg = normalizeUi(ui);
    const ref = findInternalLayerRef(cfg, componentId, layerId, screenId);
    if (!ref || ref.layer.system) return cfg;
    ref.comp.internalLayers = ref.comp.internalLayers.filter((l) => l.id !== layerId);
    ref.comp.internalLayerOrder = ref.comp.internalLayerOrder.filter((id) => id !== layerId);
    return cfg;
  }

  function renameInternalLayer(ui, componentId, layerId, name, screenId) {
    const cfg = normalizeUi(ui);
    const ref = findInternalLayerRef(cfg, componentId, layerId, screenId);
    if (!ref || ref.layer.system) return cfg;
    ref.layer.name = trimStr(name) || ref.layer.name;
    return cfg;
  }

  function moveInternalLayerInOrder(ui, componentId, layerId, toIndex, screenId) {
    const cfg = normalizeUi(ui);
    const comp = getScreenData(cfg, screenId)?.components?.[componentId];
    if (!comp) return cfg;
    const order = [...comp.internalLayerOrder];
    const from = order.indexOf(layerId);
    if (from < 0) return cfg;
    order.splice(from, 1);
    const clamped = Math.max(0, Math.min(toIndex, order.length));
    order.splice(clamped, 0, layerId);
    comp.internalLayerOrder = order;
    return cfg;
  }

  function getInternalLayerEditor(ui, componentId, layerId, screenId) {
    const layer = getInternalLayer(ui, componentId, layerId, screenId);
    return layer ? { ...layer.editor } : defaultLayerEditor();
  }

  function setInternalLayerEditor(ui, componentId, layerId, patch, screenId) {
    const cfg = normalizeUi(ui);
    const ref = findInternalLayerRef(cfg, componentId, layerId, screenId);
    if (!ref) return cfg;
    ref.layer.editor = normalizeLayerEditor({ ...ref.layer.editor, ...patch });
    return cfg;
  }

  function setInternalLayerShape(ui, componentId, layerId, shape, screenId) {
    const cfg = normalizeUi(ui);
    const ref = findInternalLayerRef(cfg, componentId, layerId, screenId);
    if (!ref || ref.layer.type !== "shape") return cfg;
    ref.layer.shape = normalizeShapeStyle({ ...ref.layer.shape, ...shape });
    return cfg;
  }

  function setInternalLayerTextStyle(ui, componentId, layerId, textStyle, screenId) {
    const cfg = normalizeUi(ui);
    const ref = findInternalLayerRef(cfg, componentId, layerId, screenId);
    if (!ref || ref.layer.type !== "text") return cfg;
    ref.layer.textStyle = normalizeTextStyle({ ...ref.layer.textStyle, ...textStyle });
    return cfg;
  }

  function setInternalLayerPreviewText(ui, componentId, layerId, text, screenId) {
    const cfg = normalizeUi(ui);
    const ref = findInternalLayerRef(cfg, componentId, layerId, screenId);
    if (!ref || ref.layer.type !== "text") return cfg;
    ref.layer.previewText = trimStr(text);
    return cfg;
  }

  function setInternalLayerAssetName(ui, componentId, layerId, assetName, screenId) {
    const cfg = normalizeUi(ui);
    const ref = findInternalLayerRef(cfg, componentId, layerId, screenId);
    if (!ref || ref.layer.type !== "image") return cfg;
    ref.layer.assetName = trimStr(assetName);
    return cfg;
  }

  function setInternalLayerFit(ui, componentId, layerId, fit, screenId) {
    const cfg = normalizeUi(ui);
    const ref = findInternalLayerRef(cfg, componentId, layerId, screenId);
    if (!ref || ref.layer.type !== "image") return cfg;
    ref.layer.fit = IMAGE_FIT_MODES.includes(fit) ? fit : ref.layer.fit;
    return cfg;
  }

  function internalLayerPreviewText(layer) {
    if (layer.previewText) return layer.previewText;
    const map = {
      speaker: "葵",
      text: "这是一段预览对话，用于查看主题与对话框样式。",
      hint: "点击继续",
      prompt: "要往哪里走？",
      "choice-deco-label": "选项示例",
      subtitle: "视觉小说",
      title: "游戏名称",
      tagline: "副标题文案",
      credits: "游戏简介",
      version: "v1.0.0",
      "save-title": "存档",
      "save-page-info": "1–20 号",
      "save-prev-deco-label": "上一页",
      "save-next-deco-label": "下一页",
      "save-close-deco-label": "返回",
      "save-hint-text": "选择槽位保存。",
      "save-toast-text": "已保存",
      "save-slot-no": "1 号",
      "save-slot-label": "示例章节",
      "save-slot-time": "7/11 19:30",
      "save-slot-empty": "空",
      "settings-title": "设置",
      "settings-close-deco-label": "返回",
      "settings-bgm-label": "BGM 音量",
      "settings-se-label": "音效音量",
      "settings-text-speed-label": "文字速度",
      "settings-language-label": "语言",
    };
    return map[layer.role] || layer.name || "";
  }

  function buildInternalLayerRules(cfg, screenId) {
    const theme = cfg.theme;
    const rules = [];
    for (const componentId of internalLayerComponentIdsForScreen(screenId)) {
      const comp = getScreenData(cfg, screenId)?.components?.[componentId];
      if (!comp) continue;
      const order = comp.internalLayerOrder || [];
      const layers = comp.internalLayers || [];
      const zMap = Object.fromEntries(order.map((id, i) => [id, i + 1]));
      for (const layer of layers) {
        const sel = internalLayerSelector(componentId, layer.id);
        const r = layer.rect;
        const z = zMap[layer.id] || 1;
        const parts = [
          "position: absolute !important",
          `left: ${r.x}px !important`,
          `top: ${r.y}px !important`,
          `width: ${r.w}px !important`,
          `height: ${r.h}px !important`,
          "box-sizing: border-box !important",
          `z-index: ${z} !important`,
        ];
        if (layer.type === "shape" && layer.shape) {
          const sh = layer.shape;
          const bgImg = trimStr(sh.backgroundImage);
          const bg = bgImg
            ? `${cssUrl(bgImg)} center/cover no-repeat, ${resolveColor(theme, sh.background, "surface")}`
            : resolveColor(theme, sh.background, "surface");
          parts.push(`background: ${bg} !important`);
          parts.push(`border-radius: ${numOr(sh.borderRadius, 0)}px !important`);
          if (sh.border) parts.push(`border: ${sh.border} !important`);
        }
        if (layer.type === "text" && layer.textStyle) {
          const ts = layer.textStyle;
          parts.push("display: flex !important");
          parts.push("align-items: center !important");
          parts.push(`justify-content: ${ts.textAlign === "center" ? "center" : ts.textAlign === "right" ? "flex-end" : "flex-start"} !important`);
          parts.push(`font-family: ${resolveFont(theme, ts.fontFamily === "serif" ? "serif" : "body")} !important`);
          parts.push(`font-size: ${numOr(ts.fontSize, 16)}px !important`);
          parts.push(`line-height: ${numOr(ts.lineHeight, 1.5)} !important`);
          parts.push(`letter-spacing: ${numOr(ts.letterSpacing, 0)}em !important`);
          parts.push(`color: ${resolveColor(theme, ts.color, layer.role === "hint" || layer.role === "tagline" || layer.role === "credits" || layer.role === "version" || layer.role === "save-hint-text" || layer.role === "save-page-info" || layer.role === "save-slot-time" || layer.role === "settings-bgm-label" || layer.role === "settings-se-label" || layer.role === "settings-text-speed-label" || layer.role === "settings-language-label" ? "textMuted" : layer.role === "speaker" || layer.role === "prompt" || layer.role === "subtitle" || layer.role === "title" || layer.role === "save-title" || layer.role === "save-toast-text" || layer.role === "settings-title" || layer.role === "control-auto-deco-label" || layer.role === "control-skip-deco-label" || String(layer.role || "").endsWith("-deco-label") ? "accent" : "text")} !important`);
          parts.push("overflow: hidden !important");
          parts.push("padding: 0 4px !important");
        }
        if (layer.type === "image") {
          const fit = layer.fit === "cover" ? "cover" : layer.fit === "fill" ? "fill" : "contain";
          parts.push("overflow: hidden !important");
          rules.push(`${sel} .ui-internal__img {
  width: 100% !important;
  height: 100% !important;
  object-fit: ${fit} !important;
  display: block !important;
}`);
        }
        const kind = resolveInternalLayerKind(layer);
        const ed = layer.editor;
        if (ed && ed.opacity < 1) parts.push(`opacity: ${ed.opacity} !important`);
        if (ed && !ed.visible) {
          if (kind === "logic") {
            parts.push("opacity: 0 !important");
          } else {
            parts.push("visibility: hidden !important");
          }
        }
        // *-control 承载运行时滑条/下拉，必须可点（不能当纯装饰禁用命中）
        const role = String(layer?.role || "");
        const allowPointer = kind === "logic" || role.endsWith("-control");
        if (allowPointer) {
          parts.push("pointer-events: auto !important");
          if (kind === "logic") parts.push("cursor: pointer !important");
        } else {
          parts.push("pointer-events: none !important");
        }
        rules.push(`${sel} { ${parts.join("; ")}; }`);
      }
    }
    return rules.join("\n");
  }

  function renderInternalLayers(doc, cfg, componentId, imageResolver, screenId) {
    const root = doc.getElementById(getLayerDomId(componentId, screenId) || componentId);
    if (!root) return;
    root.innerHTML = "";
    root.classList.add("ui-component-root");
    const comp = getScreenData(cfg, screenId)?.components?.[componentId];
    if (!comp) return;
    const order = comp.internalLayerOrder || [];
    const layers = comp.internalLayers || [];
    const sorted = [...layers].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    for (const layer of sorted) {
      const el = doc.createElement("div");
      el.className = `ui-internal ui-internal--${layer.type}`;
      el.dataset.internalId = layer.id;
      el.dataset.layerKind = resolveInternalLayerKind(layer);
      if (layer.role) el.dataset.internalRole = layer.role;
      if (layer.type === "text") {
        el.textContent = internalLayerPreviewText(layer);
      }
        if (layer.type === "image") {
          const assetName = trimStr(layer.assetName);
          if (assetName && typeof imageResolver === "function") {
            const url = imageResolver(assetName);
            if (url) {
              const img = doc.createElement("img");
              img.className = "ui-internal__img";
              img.src = url;
              img.alt = assetName;
              el.appendChild(img);
            } else {
              el.textContent = assetName;
            }
          } else if (assetName) {
            el.textContent = assetName;
          } else {
            el.textContent = internalLayerPreviewText(layer);
          }
        }
      root.appendChild(el);
    }
  }

  function normalizeUi(raw) {
    const base = defaultUi();
    if (!raw || typeof raw !== "object") return base;
    const ver = Number(raw.version);
    if (!Number.isInteger(ver) || ver < 1 || ver > UI_VERSION) {
      throw new Error(`ui.json 版本无效（需要 version: 1–${UI_VERSION}）`);
    }
    const merged = mergeDeep(base, raw);
    merged.version = UI_VERSION;
    ensureLayouts(merged);
    ensureSpriteSlots(merged, raw);
    ensureSpriteLayers(merged);
    ensureImageLayers(merged);
    ensureVideoLayers(merged);
    ensureOverlays(merged);
    ensureEntities(merged);
    ensureInternalLayers(merged);
    ensureTextReveal(merged);
    ensureSaveRuntimeCopy(merged);
    ensureSettingsRuntimeCopy(merged);
    ensureTitleRuntimeCopy(merged);
    ensureHudRuntimeCopy(merged);
    ensureHistoryRuntimeCopy(merged);
    ensurePlayScreensNormalized(merged);
    ensureLayerEditors(merged);
    ensureLayerOrder(merged);
    ensureScreensIndex(merged);
    ensureSpriteAssetLayout(merged);
    ensureBgAssetLayout(merged);
    ensureBgGroupLayout(merged);
    ensureImageAssetLayout(merged);
    ensureEditorPreview(merged);
    ensureSpriteLayerDepth(merged);
    return merged;
  }

  function getLayoutRect(ui, componentId, screenId) {
    const cfg = normalizeUi(ui);
    const layout = getScreenData(cfg, screenId)?.components?.[componentId]?.layout;
    return { ...layout.rect };
  }

  function setLayoutRect(ui, componentId, rect, screenId) {
    const cfg = normalizeUi(ui);
    const comp = getScreenData(cfg, screenId)?.components?.[componentId];
    if (!comp?.layout) return cfg;
    comp.layout.rect = normalizeRect(rect, comp.layout.rect);
    if (comp.layout.mode !== "custom") comp.layout.mode = "custom";
    return cfg;
  }

  function clampRectUnbounded(rect) {
    const r = normalizeRect(rect);
    r.w = Math.max(MIN_RECT_SIZE, r.w);
    r.h = Math.max(MIN_RECT_SIZE, r.h);
    if (rect?.rotation !== undefined) r.rotation = normalizeRotation(rect.rotation);
    return r;
  }

  function clampRectToCanvas(rect, canvasW, canvasH) {
    const w = canvasW ?? CANVAS_W;
    const h = canvasH ?? CANVAS_H;
    const r = normalizeRect(rect);
    r.w = Math.min(Math.max(MIN_RECT_SIZE, r.w), w);
    r.h = Math.min(Math.max(MIN_RECT_SIZE, r.h), h);
    r.x = Math.max(0, Math.min(r.x, w - r.w));
    r.y = Math.max(0, Math.min(r.y, h - r.h));
    if (rect?.rotation !== undefined) r.rotation = normalizeRotation(rect.rotation);
    return r;
  }

  /** 图片层 / 立绘层 / 立绘点位：允许移出或放大超出画布 */
  function layerAllowsOutOfCanvas(layerId) {
    return !!(
      parseImageLayerLayerId(layerId) ||
      parseSpriteLayerLayerId(layerId) ||
      parseSpriteSlotLayerId(layerId) ||
      parseEntityLayerId(layerId)
    );
  }

  function clampRectForLayer(ui, layerId, rect) {
    if (layerAllowsOutOfCanvas(layerId)) {
      return clampRectUnbounded(rect);
    }
    return clampRectToCanvas(rect);
  }

  function snapRectForLayer(ui, layerId, rect, options = {}) {
    const threshold = options.threshold ?? SNAP_THRESHOLD;
    const canvasW = options.canvasW ?? CANVAS_W;
    const canvasH = options.canvasH ?? CANVAS_H;
    let guides = getLayoutGuides(canvasW, canvasH);
    // 可出画布的图层：不要吸附到画布四边，否则拖出/放大时会被「粘」在屏幕边缘
    if (layerAllowsOutOfCanvas(layerId)) {
      guides = {
        vertical: guides.vertical.filter((g) => g !== 0 && g !== canvasW),
        horizontal: guides.horizontal.filter((g) => g !== 0 && g !== canvasH),
      };
    }
    const r = normalizeRect(rect);
    if (rect?.rotation !== undefined) r.rotation = rect.rotation;
    const active = { vertical: [], horizontal: [] };

    const left = r.x;
    const right = r.x + r.w;
    const top = r.y;
    const bottom = r.y + r.h;
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;

    const snapX = (candidates) => {
      let bestDelta = threshold + 1;
      let delta = 0;
      let guide = null;
      for (const { edge, guides: axisGuides } of candidates) {
        for (const g of axisGuides) {
          const dist = Math.abs(edge - g);
          if (dist <= threshold && dist < bestDelta) {
            bestDelta = dist;
            delta = g - edge;
            guide = g;
          }
        }
      }
      return { delta, guide };
    };

    const sx = snapX([
      { edge: left, guides: guides.vertical },
      { edge: right, guides: guides.vertical },
      { edge: cx, guides: guides.vertical },
    ]);
    if (sx.guide != null) {
      r.x += sx.delta;
      active.vertical.push(sx.guide);
    }

    const sy = snapX([
      { edge: top, guides: guides.horizontal },
      { edge: bottom, guides: guides.horizontal },
      { edge: cy, guides: guides.horizontal },
    ]);
    if (sy.guide != null) {
      r.y += sy.delta;
      active.horizontal.push(sy.guide);
    }

    return {
      rect: clampRectForLayer(ui, layerId, r),
      activeGuides: active,
      allGuides: getLayoutGuides(canvasW, canvasH),
    };
  }

  function getLayoutGuides(canvasW, canvasH) {
    const cw = canvasW ?? CANVAS_W;
    const ch = canvasH ?? CANVAS_H;
    return {
      vertical: [0, cw / 2, cw],
      horizontal: [0, ch / 3, (ch * 2) / 3, ch],
    };
  }

  function snapRect(rect, options = {}) {
    const threshold = options.threshold ?? SNAP_THRESHOLD;
    const canvasW = options.canvasW ?? CANVAS_W;
    const canvasH = options.canvasH ?? CANVAS_H;
    const guides = getLayoutGuides(canvasW, canvasH);
    const r = normalizeRect(rect);
    const active = { vertical: [], horizontal: [] };

    const left = r.x;
    const right = r.x + r.w;
    const top = r.y;
    const bottom = r.y + r.h;
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;

    const snapX = (candidates) => {
      let bestDelta = threshold + 1;
      let delta = 0;
      let guide = null;
      for (const { edge, guides: axisGuides } of candidates) {
        for (const g of axisGuides) {
          const dist = Math.abs(edge - g);
          if (dist <= threshold && dist < bestDelta) {
            bestDelta = dist;
            delta = g - edge;
            guide = g;
          }
        }
      }
      return { delta, guide };
    };

    const sx = snapX([
      { edge: left, guides: guides.vertical },
      { edge: right, guides: guides.vertical },
      { edge: cx, guides: guides.vertical },
    ]);
    if (sx.guide != null) {
      r.x += sx.delta;
      active.vertical.push(sx.guide);
    }

    const sy = snapX([
      { edge: top, guides: guides.horizontal },
      { edge: bottom, guides: guides.horizontal },
      { edge: cy, guides: guides.horizontal },
    ]);
    if (sy.guide != null) {
      r.y += sy.delta;
      active.horizontal.push(sy.guide);
    }

    return {
      rect: clampRectToCanvas(r, canvasW, canvasH),
      activeGuides: active,
      allGuides: guides,
    };
  }

  function applyLayoutMode(ui, componentId, modeId) {
    const cfg = normalizeUi(ui);
    if (componentId !== "dialogue-box") return cfg;
    const preset = DIALOGUE_LAYOUT_MODES[modeId];
    if (!preset) return cfg;
    const comp = cfg.screens.game.components[componentId];
    comp.layout = {
      mode: preset.mode,
      anchor: preset.anchor,
      rect: normalizeRect(preset.rect, preset.rect),
    };
    const bg = comp.internalLayers?.find((l) => l.role === "background");
    if (bg) {
      bg.rect = { x: 0, y: 0, w: comp.layout.rect.w, h: comp.layout.rect.h };
    }
    return cfg;
  }

  function listDialogueLayoutModes() {
    return [
      { id: "bottom-full", label: "贴底全宽" },
      { id: "float", label: "贴底浮窗" },
      { id: "bubble-br", label: "右下气泡" },
    ];
  }

  function fontSizeToTier(part, size) {
    const tiers = FONT_TIERS[part];
    if (!tiers) return "medium";
    const n = numOr(size, tiers.medium);
    let best = "medium";
    let bestDist = Infinity;
    for (const [tier, val] of Object.entries(tiers)) {
      const dist = Math.abs(n - val);
      if (dist < bestDist) {
        bestDist = dist;
        best = tier;
      }
    }
    return best;
  }

  function fontTierToSize(part, tier) {
    const tiers = FONT_TIERS[part];
    if (!tiers) return 16;
    return tiers[tier] ?? tiers.medium;
  }

  function resolveFont(theme, key) {
    const fonts = theme?.fonts || {};
    if (key === "serif") return fonts.serif || FONT_PRESETS["noto-serif"];
    return fonts.body || FONT_PRESETS["noto-sans"];
  }

  function resolveColor(theme, value, fallbackKey) {
    const v = trimStr(value);
    if (v) return v;
    return theme?.colors?.[fallbackKey] || "#e8e4dc";
  }

  function cssUrl(path) {
    const p = trimStr(path);
    if (!p) return "";
    return `url("${p.replace(/"/g, '\\"')}")`;
  }

  function buildScreenImageLayerRules(cfg, screenId) {
    const rules = [];
    const screen = getScreenData(cfg, screenId);
    if (!screen) return rules.join("\n");

    const imageStore = cfg.screens?.game?.imageAssetLayout || {};
    const imageKeys = new Set();
    for (const key of Object.keys(imageStore)) {
      const k = imageAssetKey(key);
      if (k) imageKeys.add(k);
    }
    for (const layer of screen.imageLayers || []) {
      if (isSystemBackgroundImageLayer(layer)) continue;
      const k = imageAssetKey(layer.assetName);
      if (k) imageKeys.add(k);
    }

    for (const key of imageKeys) {
      const layout = normalizeImageAssetLayout(imageStore[key] || {});
      const fit = layout.fit === "cover" ? "cover" : layout.fit === "fill" ? "fill" : "contain";
      const esc = key.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      const rot = layoutRotationCss(layout.rotation);
      rules.push(`#image-layer .ui-image[data-image-asset="${esc}"] {
  position: absolute !important;
  left: ${layout.x}px !important;
  top: ${layout.y}px !important;
  right: auto !important;
  bottom: auto !important;
  width: ${layout.width}px !important;
  height: ${layout.height}px !important;
  margin: 0 !important;
  box-sizing: border-box !important;
  overflow: hidden !important;
  pointer-events: none !important;
${rot ? `  ${rot}\n` : "  transform: none !important;\n"}}`);
      rules.push(`#image-layer .ui-image[data-image-asset="${esc}"] .ui-image__img {
  width: 100% !important;
  height: 100% !important;
  object-fit: ${fit} !important;
  display: block !important;
  pointer-events: none !important;
}`);
    }

    // 系统背景改由 #bg-layer .bg-plane 渲染，隐藏旧 img_bg
    rules.push(`#image-layer .ui-image[data-image-id="${SYSTEM_BG_IMAGE_ID}"] {
  display: none !important;
}`);

    for (const img of screen.imageLayers || []) {
      if (isSystemBackgroundImageLayer(img)) continue;
      if (trimStr(img.assetName)) continue;
      const r = img.rect;
      const fit = img.fit === "cover" ? "cover" : img.fit === "fill" ? "fill" : "contain";
      rules.push(`#image-layer .ui-image[data-image-id="${img.id}"] {
  position: absolute !important;
  left: ${r.x}px !important;
  top: ${r.y}px !important;
  right: auto !important;
  bottom: auto !important;
  width: ${r.w}px !important;
  height: ${r.h}px !important;
  transform: none !important;
  margin: 0 !important;
  box-sizing: border-box !important;
  overflow: hidden !important;
  pointer-events: none !important;
}`);
      rules.push(`#image-layer .ui-image[data-image-id="${img.id}"] .ui-image__img {
  width: 100% !important;
  height: 100% !important;
  object-fit: ${fit} !important;
  display: block !important;
  pointer-events: none !important;
}`);
    }

    return rules.join("\n");
  }

  function appendImageLayerEditorRules(cfg, screenId, rules) {
    for (const img of getScreenData(cfg, screenId)?.imageLayers || []) {
      const ed = img.editor;
      if (!ed) continue;
      const parts = [];
      if (ed.opacity < 1) parts.push(`opacity: ${ed.opacity} !important`);
      if (!ed.visible) parts.push("visibility: hidden !important", "pointer-events: none !important");
      if (!parts.length) continue;
      const assetName = trimStr(img.assetName);
      if (assetName) {
        const esc = assetName.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
        rules.push(`#image-layer .ui-image[data-image-asset="${esc}"] { ${parts.join("; ")}; }`);
      }
      rules.push(`#image-layer .ui-image[data-image-id="${img.id}"] { ${parts.join("; ")}; }`);
    }
  }

  function buildScreenSpriteLayerRules(cfg) {
    const rules = [];
    const game = cfg.screens?.game;
    if (!game) return rules.join("\n");

    const assetStore = game.spriteAssetLayout || {};
    const assetKeys = new Set();
    for (const key of Object.keys(assetStore)) {
      const k = trimStr(key);
      if (k) assetKeys.add(k);
    }
    for (const layer of game.spriteLayers || []) {
      const k = spriteAssetKey(layer.character, layer.expression);
      if (k) assetKeys.add(k);
    }

    for (const key of assetKeys) {
      const layout = normalizeSpriteAssetLayout(assetStore[key] || {});
      const fit = layout.fit === "cover" ? "cover" : layout.fit === "fill" ? "fill" : "contain";
      const esc = key.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      const rot = layoutRotationCss(layout.rotation);
      rules.push(`#sprite-layer .ui-sprite[data-sprite-asset="${esc}"] {
  position: absolute !important;
  left: ${layout.x}px !important;
  top: ${layout.y}px !important;
  right: auto !important;
  bottom: auto !important;
  width: ${layout.width}px !important;
  height: ${layout.height}px !important;
  margin: 0 !important;
  box-sizing: border-box !important;
  overflow: hidden !important;
  pointer-events: none !important;
${rot ? `  ${rot}\n` : "  transform: none !important;\n"}}`);
      rules.push(`#sprite-layer .ui-sprite[data-sprite-asset="${esc}"] .ui-sprite__img {
  width: 100% !important;
  height: 100% !important;
  object-fit: ${fit} !important;
  object-position: bottom center !important;
  display: block !important;
  pointer-events: none !important;
}`);
    }

    for (const layer of game.spriteLayers || []) {
      const character = trimStr(layer.character);
      const expression = trimStr(layer.expression);
      if (character && expression) continue;
      const r = layer.rect;
      const fit = layer.fit === "cover" ? "cover" : layer.fit === "fill" ? "fill" : "contain";
      rules.push(`#sprite-layer .ui-sprite[data-sprite-id="${layer.id}"] {
  position: absolute !important;
  left: ${r.x}px !important;
  top: ${r.y}px !important;
  right: auto !important;
  bottom: auto !important;
  width: ${r.w}px !important;
  height: ${r.h}px !important;
  transform: none !important;
  margin: 0 !important;
  box-sizing: border-box !important;
  overflow: hidden !important;
  pointer-events: none !important;
}`);
      rules.push(`#sprite-layer .ui-sprite[data-sprite-id="${layer.id}"] .ui-sprite__img {
  width: 100% !important;
  height: 100% !important;
  object-fit: ${fit} !important;
  object-position: bottom center !important;
  display: block !important;
  pointer-events: none !important;
}`);
    }

    return rules.join("\n");
  }

  function appendSpriteLayerEditorRules(cfg, rules) {
    for (const layer of cfg.screens?.game?.spriteLayers || []) {
      const ed = layer.editor;
      if (!ed) continue;
      const parts = [];
      if (ed.opacity < 1) parts.push(`opacity: ${ed.opacity} !important`);
      if (!ed.visible) parts.push("visibility: hidden !important", "pointer-events: none !important");
      if (!parts.length) continue;
      const character = trimStr(layer.character);
      const expression = trimStr(layer.expression);
      if (character && expression) {
        const esc = spriteAssetKey(character, expression).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
        rules.push(`#sprite-layer .ui-sprite[data-sprite-asset="${esc}"] { ${parts.join("; ")}; }`);
      }
      rules.push(`#sprite-layer .ui-sprite[data-sprite-id="${layer.id}"] { ${parts.join("; ")}; }`);
    }
  }

  function buildInteractiveDecoHoverRules(comp, rootSelector) {
    if (!comp) return "";
    const rules = [];
    for (const layer of comp.internalLayers || []) {
      if (layer.type !== "shape" || !String(layer.role || "").endsWith("-deco-bg")) continue;
      const decoRole = String(layer.role);
      const prefix = decoRole.replace(/-deco-bg$/, "");
      const hitRole = `${prefix}-hit`;
      const decoSel = `[data-internal-role="${decoRole}"]`;
      const bg = layer.shape?.background || "rgba(20, 26, 34, 0.85)";
      const hoverBg = `color-mix(in srgb, ${bg} 72%, var(--color-accent) 28%)`;
      rules.push(`${rootSelector}:has([data-internal-role="${hitRole}"]:hover) ${decoSel} {
  background: ${hoverBg} !important;
  border-color: rgba(196, 168, 130, 0.5) !important;
}`);
    }
    return rules.join("\n");
  }

  function buildSaveButtonHoverRules(cfg) {
    const comp = getScreenData(cfg, "save")?.components?.["save-header"];
    return buildInteractiveDecoHoverRules(comp, "#save-header");
  }

  function buildSaveRuntimeRules(cfg) {
    const grid = getSaveGrid(cfg);
    const templateComp = getScreenData(cfg, "save")?.components?.["save-slot-template"];
    const slotBg = templateComp?.internalLayers?.find((l) => l.role === "save-slot-bg");
    const bg = slotBg?.shape?.background || "rgba(16, 20, 28, 0.85)";
    const border = slotBg?.shape?.border || "1px solid rgba(196, 168, 130, 0.18)";
    const radius = numOr(slotBg?.shape?.borderRadius, 4);
    return `
#save-screen {
  position: absolute !important;
  left: 0 !important;
  top: 0 !important;
  width: ${CANVAS_W}px !important;
  height: ${CANVAS_H}px !important;
  z-index: 110 !important;
  box-sizing: border-box !important;
  overflow: hidden !important;
  pointer-events: auto !important;
}
#save-screen[hidden] {
  display: none !important;
}
#save-screen > .ui-component-root {
  position: absolute !important;
  box-sizing: border-box !important;
}
#save-slot-grid {
  display: grid !important;
  grid-template-columns: repeat(${grid.cols}, 1fr) !important;
  grid-template-rows: repeat(${grid.rows}, 1fr) !important;
  gap: ${grid.gap}px !important;
  overflow: hidden !important;
}
#save-slot-template {
  visibility: hidden !important;
  pointer-events: none !important;
}
#save-header [data-internal-role$="-hit"] {
  cursor: pointer !important;
  pointer-events: auto !important;
}
#save-toast[hidden] {
  display: none !important;
}
#save-slot-grid .save-runtime-slot {
  position: relative !important;
  display: block !important;
  width: 100% !important;
  height: 100% !important;
  min-height: 0 !important;
  margin: 0 !important;
  padding: 0 !important;
  border: none !important;
  background: transparent !important;
  cursor: pointer !important;
  overflow: hidden !important;
  box-sizing: border-box !important;
  transition: transform 0.12s ease !important;
}
#save-slot-grid .save-runtime-slot:hover:not(:disabled) {
  transform: translateY(-1px) !important;
}
#save-slot-grid .save-runtime-slot:disabled {
  opacity: 0.45 !important;
  cursor: not-allowed !important;
}
#save-slot-grid .save-runtime-slot .ui-internal {
  pointer-events: none !important;
}
#save-slot-grid .save-runtime-slot--filled [data-internal-role="save-slot-bg"] {
  background: color-mix(in srgb, ${bg} 88%, var(--color-accent) 12%) !important;
  border: 1px solid rgba(196, 168, 130, 0.35) !important;
  border-radius: ${radius}px !important;
}
#save-slot-grid .save-runtime-slot--filled [data-internal-role="save-slot-no"] {
  color: var(--color-accent) !important;
}
#save-slot-grid .save-runtime-slot--empty [data-internal-role="save-slot-no"],
#save-slot-grid .save-runtime-slot--empty [data-internal-role="save-slot-label"],
#save-slot-grid .save-runtime-slot--empty [data-internal-role="save-slot-time"] {
  visibility: hidden !important;
}
#save-slot-grid .save-runtime-slot--filled [data-internal-role="save-slot-empty"] {
  visibility: hidden !important;
}
#save-slot-grid .save-runtime-slot:not(.save-runtime-slot--empty) [data-internal-role="save-slot-empty"] {
  visibility: hidden !important;
}
#save-slot-grid .save-runtime-slot--empty [data-internal-role="save-slot-empty"] {
  visibility: visible !important;
}
`.trim();
  }

  function buildPlayButtonHoverRules(cfg, screenId) {
    const header = getScreenData(cfg, screenId)?.components?.["play-header"];
    const body = getScreenData(cfg, screenId)?.components?.["play-body"];
    return `${buildInteractiveDecoHoverRules(header, "#play-header")}\n${buildInteractiveDecoHoverRules(body, "#play-body")}`.trim();
  }

  function buildPlayScreenRuntimeRules() {
    return `
#play-screen {
  position: absolute !important;
  left: 0 !important;
  top: 0 !important;
  width: ${CANVAS_W}px !important;
  height: ${CANVAS_H}px !important;
  z-index: 120 !important;
  box-sizing: border-box !important;
  overflow: hidden !important;
  pointer-events: auto !important;
}
#play-screen > .ui-component-root {
  position: absolute !important;
  box-sizing: border-box !important;
}
#play-overlay, #play-header, #play-body {
  box-sizing: border-box !important;
  overflow: visible !important;
}
#play-header [data-internal-role$="-hit"],
#play-body [data-internal-role$="-hit"] {
  cursor: pointer !important;
  pointer-events: auto !important;
}
`.trim();
  }

  function buildSettingsButtonHoverRules(cfg) {
    const comp = getScreenData(cfg, "settings")?.components?.["settings-header"];
    return buildInteractiveDecoHoverRules(comp, "#settings-header");
  }

  function buildSettingsRuntimeRules(cfg) {
    return `
#settings-screen {
  position: absolute !important;
  left: 0 !important;
  top: 0 !important;
  width: ${CANVAS_W}px !important;
  height: ${CANVAS_H}px !important;
  z-index: 115 !important;
  box-sizing: border-box !important;
  overflow: hidden !important;
  pointer-events: auto !important;
}
#settings-screen[hidden] {
  display: none !important;
}
#settings-screen > .ui-component-root {
  position: absolute !important;
  box-sizing: border-box !important;
}
#settings-overlay, #settings-header, #settings-body {
  box-sizing: border-box !important;
  overflow: visible !important;
}
#settings-header [data-internal-role$="-hit"] {
  cursor: pointer !important;
  pointer-events: auto !important;
}
#settings-body .ui-internal[data-internal-role$="-control"] {
  display: flex !important;
  align-items: center !important;
  padding: 0 12px !important;
  pointer-events: auto !important;
  box-sizing: border-box !important;
}
#settings-body .ui-internal[data-internal-role$="-control"] .settings-runtime-range,
#settings-body .ui-internal[data-internal-role$="-control"] .settings-runtime-locale {
  pointer-events: auto !important;
}
#settings-body .settings-runtime-range {
  width: 100% !important;
  margin: 0 !important;
  cursor: pointer !important;
  accent-color: var(--color-accent) !important;
}
#settings-body .settings-runtime-locale {
  width: 100% !important;
  margin: 0 !important;
  padding: 6px 10px !important;
  cursor: pointer !important;
  border: 1px solid rgba(196, 168, 130, 0.35) !important;
  border-radius: 4px !important;
  background: rgba(12, 16, 22, 0.85) !important;
  color: var(--color-text) !important;
  font: inherit !important;
  box-sizing: border-box !important;
}
`.trim();
  }

  function buildHistoryButtonHoverRules(cfg) {
    const header = buildInteractiveDecoHoverRules(
      getScreenData(cfg, "history")?.components?.["history-header"],
      "#history-header",
    );
    const entry = buildInteractiveDecoHoverRules(
      getScreenData(cfg, "history")?.components?.["history-entry-template"],
      "#history-entry-template",
    );
    return [header, entry].filter(Boolean).join("\n");
  }

  function buildHistoryRuntimeRules(cfg) {
    const entryH = DEFAULT_HISTORY_LAYOUTS["history-entry-template"].rect.h;
    const gap = 8;
    return `
#history-screen {
  position: absolute !important;
  left: 0 !important;
  top: 0 !important;
  width: ${CANVAS_W}px !important;
  height: ${CANVAS_H}px !important;
  z-index: 112 !important;
  box-sizing: border-box !important;
  overflow: hidden !important;
  pointer-events: auto !important;
}
#history-screen[hidden] {
  display: none !important;
}
#history-screen > .ui-component-root {
  position: absolute !important;
  box-sizing: border-box !important;
}
#history-overlay, #history-header, #history-list, #history-entry-template {
  box-sizing: border-box !important;
  overflow: visible !important;
}
#history-header [data-internal-role$="-hit"] {
  cursor: pointer !important;
  pointer-events: auto !important;
}
#history-list {
  overflow-x: hidden !important;
  overflow-y: auto !important;
  pointer-events: auto !important;
}
#history-list .history-runtime-entry {
  position: relative !important;
  display: block !important;
  width: 100% !important;
  height: ${entryH}px !important;
  min-height: ${entryH}px !important;
  margin: 0 0 ${gap}px 0 !important;
  padding: 0 !important;
  border: none !important;
  background: transparent !important;
  box-sizing: border-box !important;
}
#history-list .history-runtime-entry:last-child {
  margin-bottom: 0 !important;
}
#history-list .history-runtime-entry .ui-internal {
  pointer-events: none !important;
}
#history-list .history-runtime-entry [data-internal-role$="-hit"] {
  cursor: pointer !important;
  pointer-events: auto !important;
}
#history-list .history-runtime-entry [data-internal-role="history-entry-avatar"],
#history-entry-template [data-internal-role="history-entry-avatar"] {
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  overflow: hidden !important;
}
#history-list .history-runtime-entry [data-internal-role="history-entry-avatar"] img,
#history-entry-template [data-internal-role="history-entry-avatar"] img {
  width: 100% !important;
  height: 100% !important;
  object-fit: cover !important;
  display: block !important;
  pointer-events: none !important;
}
#history-list .history-runtime-entry [data-internal-role="history-entry-avatar"] .history-avatar-placeholder,
#history-entry-template [data-internal-role="history-entry-avatar"] .history-avatar-placeholder {
  font-family: var(--vn-font-serif, serif) !important;
  font-size: 28px !important;
  line-height: 1 !important;
  color: var(--vn-accent, #c4a882) !important;
  pointer-events: none !important;
  user-select: none !important;
}
#history-list .history-runtime-entry.is-voice-disabled [data-internal-role^="history-entry-voice"] {
  opacity: 0.35 !important;
  pointer-events: none !important;
}
#history-entry-template {
  visibility: hidden !important;
  pointer-events: none !important;
}
`.trim();
  }

  function buildMenuHoverRules(cfg, screenId) {
    if (resolveScreenId(screenId) !== "title") return "";
    const comp = getScreenData(cfg, "title")?.components?.["menu-panel"];
    return buildInteractiveDecoHoverRules(comp, "#menu-panel");
  }

  function buildGameHudHoverRules(cfg) {
    const comp = getScreenData(cfg, "game")?.components?.["game-hud"];
    return buildInteractiveDecoHoverRules(comp, "#game-hud");
  }

  function buildGameHudRuntimeRules(cfg) {
    const rules = [`#game-hud {
  box-sizing: border-box !important;
  overflow: visible !important;
  pointer-events: none !important;
}
#game-hud[hidden] {
  display: none !important;
}
#game-hud [data-internal-role$="-hit"] {
  cursor: pointer !important;
  pointer-events: auto !important;
}
/* text 层带 display:flex !important，须强制覆盖默认 [hidden] */
#game-hud [data-internal-role^="control-auto-off-"][hidden],
#game-hud [data-internal-role^="control-auto-on-"][hidden],
#game-hud [data-internal-role^="control-skip-off-"][hidden],
#game-hud [data-internal-role^="control-skip-on-"][hidden] {
  display: none !important;
}`];
    return rules.join("\n");
  }

  /**
   * 按自动/跳过开关显隐关/开装饰组（hit 始终可见）。
   * @param {ParentNode|null} root
   * @param {{ autoOn?: boolean, skipOn?: boolean }} state
   */
  function applyGameHudToggleVisibility(root, state = {}) {
    if (!root || typeof root.querySelectorAll !== "function") return;
    const autoOn = state.autoOn === true;
    const skipOn = state.skipOn === true;
    const setGroup = (prefix, on) => {
      root.querySelectorAll(`[data-internal-role^="${prefix}-off-"]`).forEach((el) => {
        el.hidden = !!on;
      });
      root.querySelectorAll(`[data-internal-role^="${prefix}-on-"]`).forEach((el) => {
        el.hidden = !on;
      });
    };
    setGroup("control-auto", autoOn);
    setGroup("control-skip", skipOn);
  }

  function buildLayoutRules(cfg, screenId) {
    const components = getScreenData(cfg, screenId)?.components || {};
    const rules = [];

    for (const [id, selector] of Object.entries(layoutSelectorsForScreen(screenId))) {
      const layout = components[id]?.layout;
      if (!layout?.rect) continue;
      const r = layout.rect;
      rules.push(`${selector} {
  position: absolute !important;
  left: ${r.x}px !important;
  top: ${r.y}px !important;
  right: auto !important;
  bottom: auto !important;
  width: ${r.w}px !important;
  height: ${r.h}px !important;
  transform: none !important;
  margin: 0 !important;
}`);
    }

    if (screenUsesGameRuntime(screenId)) {
      rules.push(`#dialogue-box {
  box-sizing: border-box !important;
  overflow: hidden !important;
}`);
      rules.push(`#dialogue-box[hidden] {
  display: none !important;
}`);
      rules.push(`#choice-box {
  box-sizing: border-box !important;
  overflow: visible !important;
  display: block !important;
}`);
      rules.push(`#choice-box[hidden] {
  display: none !important;
}`);
      rules.push(`#scene-banner {
  box-sizing: border-box !important;
  display: flex !important;
  flex-direction: column !important;
  align-items: center !important;
  justify-content: center !important;
}`);
      rules.push(buildGameHudRuntimeRules(cfg));

      const slots = cfg.screens?.game?.spriteSlots || [];
    for (const slot of slots) {
      const p = slot.position;
      const anchor = slot.anchor || "bottom-center";
      rules.push(`#sprite-layer .sprite[data-slot-id="${slot.id}"] {
  position: absolute !important;
  left: ${p.x}px !important;
  top: ${p.y}px !important;
  right: auto !important;
  bottom: auto !important;
  transform: ${slotAnchorTransform(anchor)} !important;
  margin: 0 !important;
  box-sizing: border-box !important;
  min-width: 0 !important;
  max-width: none !important;
  aspect-ratio: auto !important;
  overflow: hidden !important;
}`);
    }

    const assetLayouts = cfg.screens?.game?.spriteAssetLayout || {};
    for (const [key, layout] of Object.entries(assetLayouts)) {
      const fit = layout.fit === "cover" ? "cover" : layout.fit === "fill" ? "fill" : "contain";
      const esc = key.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      rules.push(`#sprite-layer .sprite[data-sprite-asset="${esc}"] {
  width: ${layout.width}px !important;
  height: ${layout.height}px !important;
}`);
      rules.push(`#sprite-layer .sprite[data-sprite-asset="${esc}"] .sprite-image {
  width: 100% !important;
  height: 100% !important;
  object-fit: ${fit} !important;
  object-position: bottom center !important;
${layoutRotationCss(layout.rotation) ? `  ${layoutRotationCss(layout.rotation)}\n` : ""}}`);
    }

    rules.push(buildScreenSpriteLayerRules(cfg));
    rules.push(buildScreenImageLayerRules(cfg, "game"));

    const defaultBgFit = cfg.screens.game.components?.["bg-layer"]?.fit === "contain" ? "contain" : "cover";
    const bgGroupStore = cfg.screens?.game?.bgGroupLayout || {};
    for (const [groupName, planes] of Object.entries(bgGroupStore)) {
      const gEsc = String(groupName).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      if (!planes || typeof planes !== "object") continue;
      for (const [planeId, rawLayout] of Object.entries(planes)) {
        const layout = normalizeBgAssetLayout(rawLayout || {}, defaultBgFit);
        const fit = layout.fit === "cover" ? "cover" : layout.fit === "fill" ? "fill" : "contain";
        const pEsc = String(planeId).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
        const rot = layoutRotationCss(layout.rotation);
        rules.push(`#bg-layer .bg-plane[data-bg-group="${gEsc}"][data-plane-id="${pEsc}"] {
  position: absolute !important;
  left: ${layout.x}px !important;
  top: ${layout.y}px !important;
  right: auto !important;
  bottom: auto !important;
  width: ${layout.width}px !important;
  height: ${layout.height}px !important;
  inset: auto !important;
${rot ? `  ${rot}\n` : ""}}`);
        rules.push(`#bg-layer .bg-plane[data-bg-group="${gEsc}"][data-plane-id="${pEsc}"] .bg-plane__img {
  width: 100% !important;
  height: 100% !important;
  object-fit: ${fit} !important;
  display: block !important;
}`);
      }
    }

    } else if (screenUsesSaveRuntime(screenId)) {
      rules.push(`#save-overlay, #save-header, #save-slot-grid, #save-slot-template, #save-hint, #save-toast {
  box-sizing: border-box !important;
  overflow: visible !important;
}`);
      rules.push(buildSaveRuntimeRules(cfg));
    } else if (screenUsesSettingsRuntime(screenId)) {
      rules.push(buildSettingsRuntimeRules(cfg));
    } else if (screenUsesHistoryRuntime(screenId)) {
      rules.push(buildHistoryRuntimeRules(cfg));
    } else {
      rules.push(`#title-header, #menu-panel, #title-footer {
  box-sizing: border-box !important;
  overflow: visible !important;
}`);
      rules.push(buildScreenImageLayerRules(cfg, "title"));
    }

    return rules.join("\n");
  }

  function buildLayerEditorRules(cfg, screenId) {
    const rules = [];

    for (const id of systemLayerIdsForScreen(screenId)) {
      const ed = getScreenData(cfg, screenId)?.components?.[id]?.editor;
      if (!ed) continue;
      const parts = [];
      if (ed.opacity < 1) parts.push(`opacity: ${ed.opacity} !important`);
      if (!ed.visible) parts.push("visibility: hidden !important", "pointer-events: none !important");
      if (parts.length) rules.push(`#${id} { ${parts.join("; ")}; }`);
    }

    if (!screenUsesGameRuntime(screenId)) {
      const sid = resolveEditorScreenId(screenId);
      if (resolveScreenId(sid) === "title") {
        appendImageLayerEditorRules(cfg, sid, rules);
      }
      if (resolveScreenId(sid) === "title" || screenUsesOverlayRuntime(sid)) {
        const hostId = uiEntitiesHostId(sid) || UI_ENTITIES_HOST_ID;
        for (const ent of entitiesForScreen(cfg, sid)) {
          const ed = ent.editor;
          if (!ed) continue;
          const parts = [];
          if (ed.opacity < 1) parts.push("opacity: " + ed.opacity + " !important");
          if (ed.visible === false) {
            parts.push("visibility: hidden !important", "pointer-events: none !important");
          }
          if (!parts.length) continue;
          const esc = String(ent.id).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
          rules.push(
            "#" + hostId + ' .ui-entity[data-entity-id="' + esc + '"] { ' + parts.join("; ") + "; }",
          );
        }
      }
      return rules.join("\n");
    }

    for (const slot of cfg.screens?.game?.spriteSlots || []) {
      const ed = slot.editor;
      if (!ed) continue;
      const parts = [];
      if (ed.opacity < 1) parts.push(`opacity: ${ed.opacity} !important`);
      if (!ed.visible) parts.push("visibility: hidden !important", "pointer-events: none !important");
      if (parts.length) {
        rules.push(`#sprite-layer .sprite[data-slot-id="${slot.id}"] { ${parts.join("; ")}; }`);
      }
    }

    appendSpriteLayerEditorRules(cfg, rules);

    for (const img of cfg.screens?.game?.imageLayers || []) {
      const ed = img.editor;
      if (!ed) continue;
      const parts = [];
      if (ed.opacity < 1) parts.push(`opacity: ${ed.opacity} !important`);
      if (!ed.visible) parts.push("visibility: hidden !important", "pointer-events: none !important");
      if (!parts.length) continue;
      const assetName = trimStr(img.assetName);
      if (assetName) {
        const esc = assetName.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
        rules.push(`#image-layer .ui-image[data-image-asset="${esc}"] { ${parts.join("; ")}; }`);
      }
      rules.push(`#image-layer .ui-image[data-image-id="${img.id}"] { ${parts.join("; ")}; }`);
    }

    for (const vid of cfg.screens?.game?.videoLayers || []) {
      const ed = vid.editor;
      if (!ed) continue;
      const parts = [];
      if (ed.opacity < 1) parts.push(`opacity: ${ed.opacity} !important`);
      if (!ed.visible) parts.push("visibility: hidden !important", "pointer-events: none !important");
      if (!parts.length) continue;
      const esc = String(vid.id).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      rules.push(`#video-layer .ui-video[data-video-id="${esc}"] { ${parts.join("; ")}; }`);
    }

    return rules.join("\n");
  }

  function buildStylesheet(ui, screenId) {
    const cfg = normalizeUi(ui);
    const theme = cfg.theme;
    const sid = resolveScreenId(screenId);
    const bgComp = getScreenData(cfg, sid)?.components?.["bg-layer"] || {};
    const scene = screenUsesGameRuntime(sid) ? (cfg.screens.game.components["scene-banner"] || {}) : {};

    const accent = theme.colors.accent;

    return `
:root {
  --color-bg: ${theme.colors.bgPlaceholder || "#1e3028"};
  --color-surface: ${theme.colors.surface};
  --color-text: ${theme.colors.text};
  --color-text-muted: ${theme.colors.textMuted};
  --color-accent: ${accent};
  --font-serif: ${resolveFont(theme, "serif")};
  --font-sans: ${resolveFont(theme, "body")};
}
html, body {
  font-family: var(--font-sans);
  color: var(--color-text);
}
.bg-placeholder {
  background: ${resolveColor(theme, bgComp.placeholderColor, "bgPlaceholder")} !important;
}
.bg-image {
  object-fit: ${bgComp.fit === "contain" ? "contain" : "cover"} !important;
}
.bg-label {
  color: rgba(232, 228, 220, ${numOr(bgComp.labelOpacity, 0.35)}) !important;
}
${buildLayoutRules(cfg, sid)}
${screenUsesGameRuntime(sid) ? `#scene-location {
  font-family: ${resolveFont(theme, scene.location?.fontFamily === "body" ? "body" : "serif")} !important;
  font-size: ${numOr(scene.location?.fontSize, 22)}px !important;
  color: ${resolveColor(theme, scene.location?.color, "accent")} !important;
}
#scene-time {
  font-family: ${resolveFont(theme, scene.time?.fontFamily === "body" ? "body" : "serif")} !important;
  font-size: ${numOr(scene.time?.fontSize, 14)}px !important;
  color: ${resolveColor(theme, scene.time?.color, "textMuted")} !important;
}` : ""}
${buildInternalLayerRules(cfg, sid)}
${buildMenuHoverRules(cfg, sid)}
${sid === "game" ? buildGameHudHoverRules(cfg) : ""}
${sid === "save" ? buildSaveButtonHoverRules(cfg) : ""}
${sid === "settings" ? buildSettingsButtonHoverRules(cfg) : ""}
${sid === "game" ? buildVideoLayerLayoutRules(cfg) : ""}
${buildLayerZIndexRules(cfg, sid)}
${buildLayerEditorRules(cfg, sid)}
${buildEntityLayoutRules(cfg, sid)}
`.trim();
  }

  function applyCanvasScale(doc, cfg) {
    const container = doc.getElementById("game-container");
    const root = doc.documentElement;
    const body = doc.body;
    if (!container || !body) return;

    const canvas = cfg.canvas || {};
    const w = numOr(canvas.width, CANVAS_W);
    const h = numOr(canvas.height, CANVAS_H);
    const mode = trimStr(canvas.scaleMode) || "fit";

    root.classList.remove("vn-canvas-fit");
    body.classList.remove("vn-canvas-fit");
    container.classList.remove("vn-canvas-fit");
    container.style.removeProperty("--vn-canvas-w");
    container.style.removeProperty("--vn-canvas-h");
    container.style.removeProperty("transform");

    if (container._vnScaleResize && doc.defaultView) {
      doc.defaultView.removeEventListener("resize", container._vnScaleResize);
      container._vnScaleResize = null;
    }

    if (mode !== "fit") return;

    root.classList.add("vn-canvas-fit");
    body.classList.add("vn-canvas-fit");
    container.classList.add("vn-canvas-fit");
    container.style.setProperty("--vn-canvas-w", String(w));
    container.style.setProperty("--vn-canvas-h", String(h));

    const update = () => {
      const view = doc.defaultView;
      if (!view) return;
      const scale = Math.min(view.innerWidth / w, view.innerHeight / h);
      container.style.transform = `scale(${scale})`;
    };
    update();
    container._vnScaleResize = update;
    doc.defaultView?.addEventListener("resize", update);
  }

  function renderScreenImageLayers(doc, cfg, screenId, imageResolver) {
    const layers = getScreenData(cfg, screenId)?.imageLayers || [];
    const hasContent = layers.some((l) => trimStr(l.assetName) || trimStr(l.file));
    let container = doc.getElementById("image-layer");
    if (!hasContent && !container) return;
    if (!container) {
      container = doc.createElement("div");
      container.id = "image-layer";
      container.className = "image-layer";
      const bgLayer = doc.getElementById("bg-layer");
      if (bgLayer?.parentNode) bgLayer.parentNode.insertBefore(container, bgLayer.nextSibling);
      else doc.getElementById("game-container")?.appendChild(container);
    }
    container.innerHTML = "";
    for (const layer of layers) {
      const assetName = trimStr(layer.assetName);
      const file = trimStr(layer.file);
      if (!assetName && !file) continue;
      const wrap = doc.createElement("div");
      wrap.className = "ui-image";
      wrap.dataset.imageId = layer.id;
      if (assetName) wrap.dataset.imageAsset = assetName;
      let src = file;
      if (assetName && typeof imageResolver === "function") {
        src = trimStr(imageResolver(assetName)) || src;
      }
      if (src) {
        const img = doc.createElement("img");
        img.className = "ui-image__img";
        img.src = src;
        img.alt = assetName || layer.name;
        wrap.appendChild(img);
      }
      container.appendChild(wrap);
    }
  }

  function applySaveScreenToDocument(doc, ui, options) {
    if (!doc) return normalizeUi(ui);
    const cfg = normalizeUi(ui);
    const imageResolver = options?.imageResolver;
    let el = doc.getElementById(SAVE_STYLE_ID);
    if (!el) {
      el = doc.createElement("style");
      el.id = SAVE_STYLE_ID;
      doc.head.appendChild(el);
    }
    el.textContent = buildSaveOverlayStylesheet(cfg);
    for (const componentId of internalLayerComponentIdsForScreen("save")) {
      renderInternalLayers(doc, cfg, componentId, imageResolver, "save");
    }
    return cfg;
  }

  function buildSaveOverlayStylesheet(ui) {
    const cfg = normalizeUi(ui);
    const sid = "save";
    return `
${buildLayoutRules(cfg, sid)}
${buildInternalLayerRules(cfg, sid)}
${buildSaveButtonHoverRules(cfg)}
${buildLayerZIndexRules(cfg, sid)}
${buildLayerEditorRules(cfg, sid)}
`.trim();
  }

  function applyPlayScreenToDocument(doc, ui, screenId, options) {
    if (!doc) return normalizeUi(ui);
    const sid = screenUsesPlayRuntime(screenId)
      ? screenId
      : makePlayEditorScreenId(options?.playId);
    const cfg = normalizeUi(ui);
    const imageResolver = options?.imageResolver;
    let el = doc.getElementById(PLAY_STYLE_ID);
    if (!el) {
      el = doc.createElement("style");
      el.id = PLAY_STYLE_ID;
      doc.head.appendChild(el);
    }
    el.textContent = buildPlayOverlayStylesheet(cfg, sid);
    for (const componentId of internalLayerComponentIdsForScreen(sid)) {
      renderInternalLayers(doc, cfg, componentId, imageResolver, sid);
    }
    return cfg;
  }

  function buildPlayOverlayStylesheet(ui, screenId) {
    const cfg = normalizeUi(ui);
    return `
:root {
  --color-bg: ${cfg.theme.colors.bgPlaceholder || "#1e3028"};
  --color-surface: ${cfg.theme.colors.surface};
  --color-text: ${cfg.theme.colors.text};
  --color-text-muted: ${cfg.theme.colors.textMuted};
  --color-accent: ${cfg.theme.colors.accent};
  --font-serif: ${resolveFont(cfg.theme, "serif")};
  --font-sans: ${resolveFont(cfg.theme, "body")};
}
html, body {
  font-family: var(--font-sans);
  color: var(--color-text);
}
${buildLayoutRules(cfg, screenId)}
${buildInternalLayerRules(cfg, screenId)}
${buildPlayButtonHoverRules(cfg, screenId)}
${buildPlayScreenRuntimeRules()}
${buildLayerZIndexRules(cfg, screenId)}
${buildLayerEditorRules(cfg, screenId)}
`.trim();
  }

  function applySettingsScreenToDocument(doc, ui, options) {
    if (!doc) return normalizeUi(ui);
    const cfg = normalizeUi(ui);
    const imageResolver = options?.imageResolver;
    let el = doc.getElementById(SETTINGS_STYLE_ID);
    if (!el) {
      el = doc.createElement("style");
      el.id = SETTINGS_STYLE_ID;
      doc.head.appendChild(el);
    }
    el.textContent = buildSettingsOverlayStylesheet(cfg);
    for (const componentId of internalLayerComponentIdsForScreen("settings")) {
      renderInternalLayers(doc, cfg, componentId, imageResolver, "settings");
    }
    return cfg;
  }

  function buildSettingsOverlayStylesheet(ui) {
    const cfg = normalizeUi(ui);
    const sid = "settings";
    return `
:root {
  --color-bg: ${cfg.theme.colors.bgPlaceholder || "#1e3028"};
  --color-surface: ${cfg.theme.colors.surface};
  --color-text: ${cfg.theme.colors.text};
  --color-text-muted: ${cfg.theme.colors.textMuted};
  --color-accent: ${cfg.theme.colors.accent};
  --font-serif: ${resolveFont(cfg.theme, "serif")};
  --font-sans: ${resolveFont(cfg.theme, "body")};
}
${buildLayoutRules(cfg, sid)}
${buildInternalLayerRules(cfg, sid)}
${buildSettingsRuntimeRules(cfg)}
${buildSettingsButtonHoverRules(cfg)}
${buildLayerZIndexRules(cfg, sid)}
${buildLayerEditorRules(cfg, sid)}
`.trim();
  }

  function applyHistoryScreenToDocument(doc, ui, options) {
    if (!doc) return normalizeUi(ui);
    const cfg = normalizeUi(ui);
    const imageResolver = options?.imageResolver;
    let el = doc.getElementById(HISTORY_STYLE_ID);
    if (!el) {
      el = doc.createElement("style");
      el.id = HISTORY_STYLE_ID;
      doc.head.appendChild(el);
    }
    el.textContent = buildHistoryOverlayStylesheet(cfg);
    for (const componentId of internalLayerComponentIdsForScreen("history")) {
      renderInternalLayers(doc, cfg, componentId, imageResolver, "history");
    }
    return cfg;
  }

  function buildHistoryOverlayStylesheet(ui) {
    const cfg = normalizeUi(ui);
    const sid = "history";
    return `
:root {
  --color-bg: ${cfg.theme.colors.bgPlaceholder || "#1e3028"};
  --color-surface: ${cfg.theme.colors.surface};
  --color-text: ${cfg.theme.colors.text};
  --color-text-muted: ${cfg.theme.colors.textMuted};
  --color-accent: ${cfg.theme.colors.accent};
  --font-serif: ${resolveFont(cfg.theme, "serif")};
  --font-sans: ${resolveFont(cfg.theme, "body")};
}
${buildLayoutRules(cfg, sid)}
${buildInternalLayerRules(cfg, sid)}
${buildHistoryButtonHoverRules(cfg)}
${buildHistoryRuntimeRules(cfg)}
${buildLayerZIndexRules(cfg, sid)}
${buildLayerEditorRules(cfg, sid)}
`.trim();
  }

  function applyToDocument(doc, ui, options) {
    if (!doc) return normalizeUi(ui);
    const cfg = normalizeUi(ui);
    const screenId = resolveScreenId(options?.screenId);
    const imageResolver = options?.imageResolver;
    let el = doc.getElementById(STYLE_ID);
    if (!el) {
      el = doc.createElement("style");
      el.id = STYLE_ID;
      doc.head.appendChild(el);
    }
    el.textContent = buildStylesheet(cfg, screenId);

    applyCanvasScale(doc, cfg);
    if (resolveScreenId(screenId) === "title") {
      renderScreenImageLayers(doc, cfg, screenId, imageResolver);
      renderUiEntities(doc, cfg, screenId);
    }

    for (const componentId of internalLayerComponentIdsForScreen(screenId)) {
      renderInternalLayers(doc, cfg, componentId, imageResolver, screenId);
    }

    if (screenUsesGameRuntime(screenId)) {
      applySpriteLayerParallaxDepth(doc, cfg);
    }

    return cfg;
  }

  function buildOverlayStylesheet(ui, screenId) {
    const cfg = normalizeUi(ui);
    const sid = resolveEditorScreenId(screenId);
    const overlayId = parseOverlayEditorScreenId(sid);
    if (!overlayId) return "";
    const ov = cfg.overlays?.[overlayId];
    const backdrop = ov?.backdrop || "rgba(0, 0, 0, 0.55)";
    const hostId = uiEntitiesHostId(sid);
    return `
html, body, #game-container {
  width: ${CANVAS_W}px;
  height: ${CANVAS_H}px;
  overflow: hidden;
  margin: 0;
  position: relative;
}
#${CUSTOM_OVERLAY_ROOT_ID} {
  position: absolute !important;
  inset: 0 !important;
  z-index: 9000 !important;
}
#${CUSTOM_OVERLAY_ROOT_ID}[hidden] {
  display: none !important;
}
#${CUSTOM_OVERLAY_ROOT_ID} .custom-overlay-backdrop {
  position: absolute !important;
  inset: 0 !important;
  background: ${backdrop} !important;
  pointer-events: auto !important;
}
#${hostId} {
  position: absolute !important;
  inset: 0 !important;
  pointer-events: none !important;
  overflow: visible !important;
  z-index: 1 !important;
}
${buildEntityLayoutRules(cfg, sid)}
${buildLayerZIndexRules(cfg, sid)}
${buildLayerEditorRules(cfg, sid)}
`.trim();
  }

  function applyOverlayScreenToDocument(doc, ui, screenId, options) {
    if (!doc) return normalizeUi(ui);
    const cfg = normalizeUi(ui);
    const sid = resolveEditorScreenId(screenId);
    if (!screenUsesOverlayRuntime(sid)) return cfg;
    const overlayId = parseOverlayEditorScreenId(sid);
    ensureCustomOverlayRoot(doc);
    const root = doc.getElementById(CUSTOM_OVERLAY_ROOT_ID);
    if (root) {
      if (options?.hidden !== true) root.hidden = false;
      let backdrop = root.querySelector(".custom-overlay-backdrop");
      if (!backdrop) {
        backdrop = doc.createElement("div");
        backdrop.className = "custom-overlay-backdrop";
        root.insertBefore(backdrop, root.firstChild);
      }
      const ov = cfg.overlays?.[overlayId];
      backdrop.style.background = ov?.backdrop || "rgba(0, 0, 0, 0.55)";
    }
    let el = doc.getElementById(OVERLAY_STYLE_ID);
    if (!el) {
      el = doc.createElement("style");
      el.id = OVERLAY_STYLE_ID;
      doc.head.appendChild(el);
    }
    el.textContent = buildOverlayStylesheet(cfg, sid);
    renderUiEntities(doc, cfg, sid);
    return cfg;
  }

  function getDefaultSelectedLayer(screenId, ui) {
    if (screenUsesPlayRuntime(screenId)) return "play-header";
    if (screenUsesOverlayRuntime(screenId)) {
      if (ui) {
        const ents = entitiesForScreen(normalizeUi(ui), screenId);
        if (ents.length) return entityLayerLayerId(ents[0].id);
      }
      return null;
    }
    const sid = resolveScreenId(screenId);
    if (sid === "title") return "title-header";
    if (sid === "save") return "save-header";
    if (sid === "settings") return "settings-header";
    if (sid === "history") return "history-header";
    return "dialogue-box";
  }

  function applyPreset(ui, presetId) {
    const patch = THEME_PRESETS[presetId];
    if (!patch) return normalizeUi(ui);
    return normalizeUi(mergeDeep(normalizeUi(ui), patch));
  }

  function listComponentIds() {
    return [
      "bg-layer",
      "dialogue-box",
      "choice-box",
      "scene-banner",
      "game-hud",
    ];
  }

  function listDraggableComponentIds(ui) {
    return listDraggableLayerIds(ui);
  }

  function listLayerIdsLegacy() {
    return listLayerIds(defaultUi());
  }

  return {
    UI_VERSION,
    CANVAS_W,
    CANVAS_H,
    SCREEN_IDS,
    SCREEN_LABELS,
    DEFAULT_SCREEN_ID,
    STYLE_ID,
    SAVE_STYLE_ID,
    SETTINGS_STYLE_ID,
    HISTORY_STYLE_ID,
    PLAY_STYLE_ID,
    PLAY_SCREEN_PREFIX,
    OVERLAY_SCREEN_PREFIX,
    OVERLAY_STYLE_ID,
    CUSTOM_OVERLAY_ROOT_ID,
    MAX_OVERLAY_SCREENS,
    DEFAULT_PLAY_LAYOUTS,
    DEFAULT_PLAY_RUNTIME_COPY,
    parsePlayEditorScreenId,
    makePlayEditorScreenId,
    screenUsesPlayRuntime,
    parseOverlayEditorScreenId,
    makeOverlayEditorScreenId,
    screenUsesOverlayRuntime,
    isSafeOverlayId,
    resolveEditorScreenId,
    listPlayScreenIds,
    listEditorScreenIds,
    listScreenAssets,
    listOverlays,
    getOverlay,
    addOverlay,
    removeOverlay,
    renameOverlay,
    setOverlayBackdrop,
    getPlayScreenLabel,
    syncPlayScreens,
    defaultPlayScreen,
    getPlayRuntimeCopy,
    setPlayRuntimeCopy,
    buildPlayOverlayStylesheet,
    applyPlayScreenToDocument,
    resolveScreenId,
    screenUsesGameRuntime,
    screenUsesSaveRuntime,
    screenUsesSettingsRuntime,
    screenUsesHistoryRuntime,
    screenUsesTitleRuntime,
    getDefaultSelectedLayer,
    FONT_PRESETS,
    FONT_TIERS,
    THEME_PRESETS,
    DEFAULT_LAYOUTS,
    DEFAULT_SAVE_LAYOUTS,
    DEFAULT_SETTINGS_LAYOUTS,
    DEFAULT_HISTORY_LAYOUTS,
    DEFAULT_HISTORY_MAX_ENTRIES,
    SAVE_GRID_COLS,
    SAVE_GRID_ROWS,
    SAVE_GRID_GAP,
    SAVE_PAGE_SIZE,
    DEFAULT_SPRITE_SLOTS,
    SPRITE_SLOT_PREFIX,
    SPRITE_LAYER_PREFIX,
    IMAGE_LAYER_PREFIX,
    ENTITY_LAYER_PREFIX,
    UI_ENTITIES_HOST_ID,
    uiEntitiesHostId,
    MAX_ENTITIES_PER_SCREEN,
    SYSTEM_BG_IMAGE_ID,
    SNAP_THRESHOLD,
    MIN_RECT_SIZE,
    MIN_SPRITE_SLOTS,
    MAX_SPRITE_SLOTS,
    MAX_SPRITE_LAYERS,
    MAX_IMAGE_LAYERS,
    IMAGE_FIT_MODES,
    DIALOGUE_LAYOUT_MODES,
    TEXT_REVEAL_MODES,
    DEFAULT_TEXT_REVEAL,
    GAME_HUD_CONTROL_ROLES,
    parseHudToggleDecoRole,
    applyGameHudToggleVisibility,
    SPRITE_ASPECT,
    SYSTEM_LAYER_IDS,
    DEFAULT_SPRITE_ASSET_LAYOUT,
    DEFAULT_BG_ASSET_LAYOUT,
    DEFAULT_IMAGE_ASSET_LAYOUT,
    SLOT_MARKER_SIZE,
    SLOT_ANCHORS,
    defaultUi,
    normalizeUi,
    getSaveGrid,
    getSavePageSize,
    getSaveRuntimeCopy,
    getSaveInternalPreviewText,
    setSaveGrid,
    setSaveRuntimeCopy,
    DEFAULT_SAVE_RUNTIME_COPY,
    getTitleRuntimeCopy,
    setTitleRuntimeCopy,
    DEFAULT_TITLE_RUNTIME_COPY,
    getHudRuntimeCopy,
    setHudRuntimeCopy,
    DEFAULT_HUD_RUNTIME_COPY,
    getSettingsRuntimeCopy,
    getSettingsInternalPreviewText,
    getHistoryRuntimeCopy,
    getHistoryInternalPreviewText,
    getHistoryMaxEntries,
    setHistoryMaxEntries,
    setHistoryRuntimeCopy,
    DEFAULT_HISTORY_RUNTIME_COPY,
    setSettingsRuntimeCopy,
    DEFAULT_SETTINGS_RUNTIME_COPY,
    getLayoutRect,
    setLayoutRect,
    getLayerRect,
    setLayerRect,
    getLayerLabel,
    buildDefaultLayerOrder,
    setLayerOrder,
    moveLayerInOrder,
    getLayerZIndex,
    isSystemLayer,
    isUserLayer,
    isSystemBackgroundImageLayerId,
    isSystemBackgroundImageLayer,
    getLayerEditor,
    setLayerVisibility,
    setLayerOpacity,
    getLayerDomId,
    queryLayerElement,
    layerZIndexSelector,
    getSpriteRuntimeLayoutBase,
    findSpriteLayerIdForCharacter,
    findImageLayerIdForAsset,
    clampRectToCanvas,
    clampRectForLayer,
    getLayoutGuides,
    snapRect,
    snapRectForLayer,
    applyLayoutMode,
    listDialogueLayoutModes,
    normalizeTextReveal,
    getTextReveal,
    setTextReveal,
    makeGameHudLayers,
    getSpriteLayerDepth,
    setSpriteLayerDepth,
    applySpriteLayerParallaxDepth,
    getSpriteSlots,
    getSpriteSlot,
    resolveSpriteSlot,
    getSpriteSlotRect,
    setSpriteSlotRect,
    getSpriteSlotPosition,
    setSpriteSlotPosition,
    getSpriteSlotEditorRect,
    spriteAssetKey,
    getSpriteAssetLayout,
    setSpriteAssetLayout,
    unifySpriteAssetLayoutSize,
    getSpriteAssetLayoutMap,
    bgAssetKey,
    getBgAssetLayout,
    setBgAssetLayout,
    getBgAssetLayoutMap,
    getBgAssetLayoutRect,
    setBgAssetLayoutRect,
    getBgGroupPlaneLayout,
    setBgGroupPlaneLayout,
    getBgGroupPlaneLayoutRect,
    setBgGroupPlaneLayoutRect,
    ensureBgGroupPlanes,
    getActiveBgPlaneId,
    listUiBackgroundNames,
    imageAssetKey,
    getImageAssetLayout,
    setImageAssetLayout,
    getImageAssetLayoutMap,
    getImageAssetLayoutRect,
    setImageAssetLayoutRect,
    getSpriteAssetLayoutRect,
    setSpriteAssetLayoutRect,
    getSpriteLayers,
    getSpriteLayer,
    getSpriteLayerRect,
    setSpriteLayerRect,
    setSpriteLayerAsset,
    setSpriteLayerFit,
    addSpriteLayer,
    removeSpriteLayer,
    renameSpriteLayer,
    spriteLayerLayerId,
    parseSpriteLayerLayerId,
    getLayerRotation,
    setLayerRotation,
    normalizeRotation,
    getEditorPreview,
    setEditorPreview,
    listUiBackgroundNames,
    addSpriteSlot,
    removeSpriteSlot,
    renameSpriteSlot,
    spriteSlotLayerId,
    parseSpriteSlotLayerId,
    getImageLayers,
    getImageLayer,
    getImageLayerRect,
    setImageLayerRect,
    setImageLayerAssetName,
    addImageLayer,
    removeImageLayer,
    renameImageLayer,
    setImageLayerFile,
    setImageLayerFit,
    imageLayerLayerId,
    parseImageLayerLayerId,
    screenSupportsEntities,
    entityLayerLayerId,
    parseEntityLayerId,
    normalizeEntity,
    normalizeBehaviour,
    getEntities,
    getEntity,
    addEntity,
    removeEntity,
    renameEntity,
    setEntityBehaviours,
    addEntityScriptBehaviour,
    addEntityBuiltinBehaviour,
    updateEntityBehaviourProps,
    removeEntityBehaviourAt,
    entityHasScriptBehaviour,
    entityHasButtonBehaviour,
    entityIsInteractive,
    getEntityBuiltinBehaviour,
    isSafeBehaviourId,
    COMPONENT_TYPE_TRANSFORM,
    COMPONENT_TYPE_SHAPE,
    COMPONENT_TYPE_TEXT,
    COMPONENT_TYPE_BUTTON,
    SINGLETON_BEHAVIOUR_TYPES,
    defaultBuiltinBehaviourProps,
    listEntityComponents,
    getEntityRect,
    setEntityRect,
    renderUiEntities,
    buildOverlayStylesheet,
    applyOverlayScreenToDocument,
    ensureCustomOverlayRoot,
    VIDEO_LAYER_PREFIX,
    DEFAULT_VIDEO_LAYER_ID,
    MAX_VIDEO_LAYERS,
    VIDEO_FIT_MODES,
    getVideoLayers,
    getVideoLayer,
    getDefaultVideoLayerId,
    getVideoLayerRect,
    setVideoLayerRect,
    setVideoLayerFit,
    addVideoLayer,
    removeVideoLayer,
    renameVideoLayer,
    videoLayerLayerId,
    parseVideoLayerLayerId,
    normalizeVideoLayer,
    fontSizeToTier,
    fontTierToSize,
    buildStylesheet,
    buildSaveOverlayStylesheet,
    buildSettingsOverlayStylesheet,
    buildHistoryOverlayStylesheet,
    applyToDocument,
    applySaveScreenToDocument,
    applySettingsScreenToDocument,
    applyHistoryScreenToDocument,
    applyPreset,
    listComponentIds,
    listDraggableComponentIds,
    listDraggableLayerIds,
    listLayerIds,
    listScriptGameLayers,
    listScreenDraggableComponentIds: draggableComponentIdsForScreen,
    INTERNAL_LAYER_COMPONENT_IDS,
    INTERNAL_LAYER_TYPES,
    MAX_INTERNAL_LAYERS,
    componentSupportsInternalLayers,
    getInternalLayers,
    getInternalLayer,
    getInternalLayerOrder,
    getInternalLayerLocalRect,
    getInternalLayerCanvasRect,
    setInternalLayerLocalRect,
    setInternalLayerCanvasRect,
    clampInternalLayerLocalRect,
    localRectToCanvas,
    canvasRectToLocal,
    addInternalLayer,
    removeInternalLayer,
    renameInternalLayer,
    moveInternalLayerInOrder,
    setInternalLayerShape,
    setInternalLayerTextStyle,
    setInternalLayerPreviewText,
    setInternalLayerAssetName,
    setInternalLayerFit,
    isSystemInternalLayer,
    isLogicInternalLayer,
    isDecorationInternalLayer,
    resolveInternalLayerKind,
    getInternalLayerEditor,
    setInternalLayerEditor,
    INTERNAL_LAYER_KINDS,
    internalLayerSelector,
  };
});
