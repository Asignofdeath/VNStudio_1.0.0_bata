/**
 * 转场预设数据（浏览器 + Node 共用）
 *
 * 项目结构：
 * - transitions/index.json — 登记册
 * - transitions/<id>/transition.json — 单条转场数据
 *
 * AE 式类型：crossfade / dip / wipe / iris / cut
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.TransitionCore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const TRANSITION_VERSION = 2;
  const INDEX_VERSION = 1;
  const TRANSITIONS_DIR = "transitions";
  const INDEX_FILE = "index.json";
  const TRANSITION_FILE = "transition.json";

  const TYPE_CUT = "cut";
  const TYPE_DIP = "dip";
  const TYPE_CROSSFADE = "crossfade";
  const TYPE_WIPE = "wipe";
  const TYPE_IRIS = "iris";
  const TYPE_PUSH = "push";
  const TYPE_BLUR_CROSSFADE = "blurCrossfade";
  const TYPE_FLASH = "flash";
  const TYPE_ZOOM_CROSSFADE = "zoomCrossfade";
  const TYPE_SLIDE = "slide";
  const TYPE_COVER = "cover";
  const TYPE_BOX_IRIS = "boxIris";
  const TYPE_BLINDS = "blinds";
  const TYPE_SPLIT = "split";
  const TYPE_WHIP = "whip";

  /** 旧字段 fade 视为 dip */
  const TYPE_FADE = TYPE_DIP;

  const CARDINAL_DIRECTIONS = ["left", "right", "up", "down"];
  const WIPE_DIRECTIONS = [...CARDINAL_DIRECTIONS, "diagonal", "diagonalReverse"];

  const TYPE_LABELS = {
    [TYPE_CUT]: "直切",
    [TYPE_DIP]: "黑场",
    [TYPE_CROSSFADE]: "叠化",
    [TYPE_WIPE]: "划像",
    [TYPE_IRIS]: "圆形",
    [TYPE_PUSH]: "推入",
    [TYPE_BLUR_CROSSFADE]: "模糊叠化",
    [TYPE_FLASH]: "闪白",
    [TYPE_ZOOM_CROSSFADE]: "缩放叠化",
    [TYPE_SLIDE]: "滑动",
    [TYPE_COVER]: "覆盖",
    [TYPE_BOX_IRIS]: "盒形划",
    [TYPE_BLINDS]: "百叶窗",
    [TYPE_SPLIT]: "分割",
    [TYPE_WHIP]: "甩镜",
  };

  function newId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return `tr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
  }

  function todayStr() {
    return new Date().toLocaleDateString("zh-CN");
  }

  function clampNumber(value, min, max, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function normalizeHexColor(value, fallback = "#000000") {
    const raw = String(value || "").trim();
    if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw.toLowerCase();
    if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
      const r = raw[1];
      const g = raw[2];
      const b = raw[3];
      return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
    }
    return fallback;
  }

  function normalizeTransitionType(value) {
    const raw = String(value || "").trim();
    if (raw === TYPE_CUT) return TYPE_CUT;
    if (raw === TYPE_DIP || raw === "fade") return TYPE_DIP;
    if (raw === TYPE_CROSSFADE) return TYPE_CROSSFADE;
    if (raw === TYPE_WIPE) return TYPE_WIPE;
    if (raw === TYPE_IRIS) return TYPE_IRIS;
    if (raw === TYPE_PUSH) return TYPE_PUSH;
    if (raw === TYPE_BLUR_CROSSFADE || raw === "blur_crossfade") return TYPE_BLUR_CROSSFADE;
    if (raw === TYPE_FLASH) return TYPE_FLASH;
    if (raw === TYPE_ZOOM_CROSSFADE || raw === "zoom_crossfade") return TYPE_ZOOM_CROSSFADE;
    if (raw === TYPE_SLIDE) return TYPE_SLIDE;
    if (raw === TYPE_COVER) return TYPE_COVER;
    if (raw === TYPE_BOX_IRIS || raw === "box_iris") return TYPE_BOX_IRIS;
    if (raw === TYPE_BLINDS) return TYPE_BLINDS;
    if (raw === TYPE_SPLIT) return TYPE_SPLIT;
    if (raw === TYPE_WHIP) return TYPE_WHIP;
    return TYPE_CROSSFADE;
  }

  function normalizeDirection(value) {
    const raw = String(value || "left").trim().toLowerCase();
    if (raw === "diagonal-reverse") return "diagonalReverse";
    if (raw === "diagonalreverse") return "diagonalReverse";
    return WIPE_DIRECTIONS.includes(raw) ? raw : "left";
  }

  /** 推入/滑动/覆盖仅使用四向；划像另含对角 */
  function cardinalDirection(value) {
    const dir = normalizeDirection(value);
    return CARDINAL_DIRECTIONS.includes(dir) ? dir : "left";
  }

  function normalizeCenter(value) {
    if (Array.isArray(value) && value.length >= 2) {
      return [
        clampNumber(value[0], 0, 1, 0.5),
        clampNumber(value[1], 0, 1, 0.5),
      ];
    }
    return [0.5, 0.5];
  }

  /** 转场进度曲线：时间轴上的 0→1 露出进度（Y 轴），由编辑器曲线工具制作 */
  function normalizeProgressCurve(input, durationSec) {
    if (!input || typeof input !== "object") return null;
    const duration = clampNumber(durationSec, 0, 30, 0.6);
    if (!Array.isArray(input.keys) || input.keys.length < 2) return null;

    const keys = input.keys.map((key, index) => {
      const fallbackTime = index === 0 ? 0 : duration;
      const fallbackValue = index === 0 ? 0 : 1;
      const time = clampNumber(key?.time, 0, duration, fallbackTime);
      const value = clampNumber(key?.value, 0, 1, fallbackValue);
      const inT = key?.inTangent && typeof key.inTangent === "object" ? key.inTangent : { dt: 0, dv: 0 };
      const outT = key?.outTangent && typeof key.outTangent === "object" ? key.outTangent : { dt: 0, dv: 0 };
      return {
        time,
        value,
        inTangent: {
          dt: clampNumber(inT.dt, -duration, duration, 0),
          dv: clampNumber(inT.dv, -2, 2, 0),
        },
        outTangent: {
          dt: clampNumber(outT.dt, -duration, duration, 0),
          dv: clampNumber(outT.dv, -2, 2, 0),
        },
      };
    });
    keys.sort((a, b) => a.time - b.time);
    return { min: 0, max: 1, keys };
  }

  function hasProgressCurve(transition) {
    const curve = transition?.progressCurve;
    return Array.isArray(curve?.keys) && curve.keys.length >= 2;
  }

  /** 线性节奏：匀速 0→1 */
  function linearProgressCurve(durationSec) {
    const duration = clampNumber(durationSec, 0, 30, 0.6);
    const span = duration > 0 ? duration : 1;
    return normalizeProgressCurve({
      min: 0,
      max: 1,
      keys: [
        { time: 0, value: 0, inTangent: { dt: 0, dv: 0 }, outTangent: { dt: span / 3, dv: 1 / 3 } },
        { time: span, value: 1, inTangent: { dt: -span / 3, dv: -1 / 3 }, outTangent: { dt: 0, dv: 0 } },
      ],
    }, duration);
  }

  /** 缓入缓出节奏（与旧版 easing 默认手感一致） */
  function defaultProgressCurve(durationSec) {
    const duration = clampNumber(durationSec, 0, 30, 0.6);
    const span = duration > 0 ? duration : 1;
    return normalizeProgressCurve({
      min: 0,
      max: 1,
      keys: [
        { time: 0, value: 0, inTangent: { dt: 0, dv: 0 }, outTangent: { dt: span * 0.33, dv: 0.33 } },
        { time: span, value: 1, inTangent: { dt: -span * 0.33, dv: -0.33 }, outTangent: { dt: 0, dv: 0 } },
      ],
    }, duration);
  }

  /** 由缓动预设生成节奏曲线（未自定义 progressCurve 时使用） */
  function progressCurveFromEasing(easing, durationSec) {
    return easing === "linear"
      ? linearProgressCurve(durationSec)
      : defaultProgressCurve(durationSec);
  }

  /**
   * 通用节奏参数：自定义曲线优先，否则由 easing 预设推导。
   * 直切或时长为 0 时返回 null。
   */
  function getEffectiveProgressCurve(transition) {
    const tr = normalizeTransition(transition);
    if (tr.type === TYPE_CUT || tr.duration <= 0) return null;
    if (hasProgressCurve(tr)) return tr.progressCurve;
    return progressCurveFromEasing(tr.easing, tr.duration);
  }

  function isBuiltinTransitionId(id) {
    return typeof id === "string" && id.startsWith("builtin_");
  }

  const TIMING_EASE_IN_OUT = "easeInOut";
  const TIMING_LINEAR = "linear";
  const TIMING_CUSTOM = "custom";

  /** 节奏三选一：自定义曲线 / 缓入缓出 / 线性 */
  function getTimingMode(transition) {
    const tr = normalizeTransition(transition);
    if (hasProgressCurve(tr)) return TIMING_CUSTOM;
    return tr.easing === TIMING_LINEAR ? TIMING_LINEAR : TIMING_EASE_IN_OUT;
  }

  /** 应用节奏模式，返回规范化后的转场数据 */
  function applyTimingMode(transition, mode) {
    const tr = normalizeTransition(transition);
    if (mode === TIMING_CUSTOM) {
      const curve = hasProgressCurve(tr)
        ? tr.progressCurve
        : progressCurveFromEasing(tr.easing, tr.duration);
      return normalizeTransition({ ...tr, progressCurve: curve });
    }
    if (mode === TIMING_LINEAR) {
      return normalizeTransition({ ...tr, easing: TIMING_LINEAR, progressCurve: null });
    }
    return normalizeTransition({ ...tr, easing: TIMING_EASE_IN_OUT, progressCurve: null });
  }

  function scaleProgressCurve(curve, nextDuration, prevDuration) {
    if (!hasProgressCurve({ progressCurve: curve })) return null;
    const next = clampNumber(nextDuration, 0, 30, 0.6);
    const prev = clampNumber(prevDuration, 0, 30, 0);
    if (next <= 0 || prev <= 0 || Math.abs(next - prev) < 1e-6) {
      return normalizeProgressCurve(curve, next);
    }
    const ratio = next / prev;
    const keys = curve.keys.map((key) => ({
      time: clampNumber(key.time * ratio, 0, next, 0),
      value: key.value,
      inTangent: {
        dt: clampNumber(key.inTangent?.dt * ratio, -next, next, 0),
        dv: key.inTangent?.dv ?? 0,
      },
      outTangent: {
        dt: clampNumber(key.outTangent?.dt * ratio, -next, next, 0),
        dv: key.outTangent?.dv ?? 0,
      },
    }));
    return normalizeProgressCurve({ min: 0, max: 1, keys }, next);
  }

  function defaultTransition() {
    return {
      version: TRANSITION_VERSION,
      type: TYPE_CROSSFADE,
      duration: 0.6,
      color: "#000000",
      easing: "easeInOut",
      direction: "left",
      feather: 0,
      center: [0.5, 0.5],
      progressCurve: null,
      blur: 12,
    };
  }

  function normalizeTransition(input) {
    if (!input || typeof input !== "object") return defaultTransition();
    const duration = clampNumber(input.duration, 0, 30, 0.6);
    const progressCurve = normalizeProgressCurve(input.progressCurve, duration);
    return {
      version: TRANSITION_VERSION,
      type: normalizeTransitionType(input.type),
      duration,
      color: normalizeHexColor(input.color, "#000000"),
      easing: input.easing === "linear" ? "linear" : "easeInOut",
      direction: normalizeDirection(input.direction),
      feather: clampNumber(input.feather, 0, 0.5, 0),
      center: normalizeCenter(input.center),
      progressCurve,
      blur: clampNumber(input.blur, 0, 48, 12),
    };
  }

  function defaultIndex() {
    return { version: INDEX_VERSION, transitions: [], activeTransitionId: null };
  }

  function normalizeIndexEntry(src) {
    const id = typeof src?.id === "string" && src.id ? src.id : newId();
    const now = todayStr();
    const type = normalizeTransitionType(src?.type);
    return {
      id,
      name: String(src?.name || "未命名转场").trim() || "未命名转场",
      type,
      createdAt: typeof src?.createdAt === "string" ? src.createdAt : now,
      lastEdited: typeof src?.lastEdited === "string" ? src.lastEdited : now,
    };
  }

  function normalizeIndex(input) {
    if (!input || typeof input !== "object") return defaultIndex();
    const transitions = Array.isArray(input.transitions)
      ? input.transitions.map((item) => normalizeIndexEntry(item))
      : [];
    let activeTransitionId =
      typeof input.activeTransitionId === "string" ? input.activeTransitionId : null;
    if (
      activeTransitionId &&
      !transitions.some((item) => item.id === activeTransitionId)
    ) {
      activeTransitionId = transitions[0]?.id || null;
    }
    return { version: INDEX_VERSION, transitions, activeTransitionId };
  }

  function defaultIndexEntry(name, transition = null) {
    const now = todayStr();
    const tr = normalizeTransition(transition);
    return normalizeIndexEntry({
      id: newId(),
      name,
      type: tr.type,
      createdAt: now,
      lastEdited: now,
    });
  }

  function findIndexEntry(index, transitionId) {
    if (!transitionId) return null;
    return index?.transitions?.find((item) => item.id === transitionId) || null;
  }

  function findIndexEntryByName(index, name) {
    const trimmed = String(name || "").trim();
    if (!trimmed) return null;
    return index?.transitions?.find((item) => item.name === trimmed) || null;
  }

  function builtInPresets() {
    return [
      { id: "builtin_cut", name: "直切", transition: { type: TYPE_CUT, duration: 0 } },
      {
        id: "builtin_crossfade",
        name: "叠化",
        transition: { type: TYPE_CROSSFADE, duration: 0.6, easing: "easeInOut" },
      },
      {
        id: "builtin_crossfade_alias",
        name: "溶解",
        transition: { type: TYPE_CROSSFADE, duration: 0.6, easing: "easeInOut" },
      },
      {
        id: "builtin_dip",
        name: "黑场",
        transition: { type: TYPE_DIP, duration: 0.6, color: "#000000", easing: "easeInOut" },
      },
      {
        id: "builtin_dip_white",
        name: "白场",
        transition: { type: TYPE_DIP, duration: 0.5, color: "#ffffff", easing: "easeInOut" },
      },
      {
        id: "builtin_wipe_left",
        name: "左划",
        transition: { type: TYPE_WIPE, duration: 0.5, direction: "left", feather: 0, easing: "easeInOut" },
      },
      {
        id: "builtin_wipe_right",
        name: "右划",
        transition: { type: TYPE_WIPE, duration: 0.5, direction: "right", feather: 0, easing: "easeInOut" },
      },
      {
        id: "builtin_wipe_up",
        name: "上划",
        transition: { type: TYPE_WIPE, duration: 0.5, direction: "up", feather: 0, easing: "easeInOut" },
      },
      {
        id: "builtin_wipe_down",
        name: "下划",
        transition: { type: TYPE_WIPE, duration: 0.5, direction: "down", feather: 0, easing: "easeInOut" },
      },
      {
        id: "builtin_push",
        name: "推入",
        transition: { type: TYPE_PUSH, duration: 0.55, direction: "left", easing: "easeInOut" },
      },
      {
        id: "builtin_push_right",
        name: "右推",
        transition: { type: TYPE_PUSH, duration: 0.55, direction: "right", easing: "easeInOut" },
      },
      {
        id: "builtin_push_up",
        name: "上推",
        transition: { type: TYPE_PUSH, duration: 0.55, direction: "up", easing: "easeInOut" },
      },
      {
        id: "builtin_push_down",
        name: "下推",
        transition: { type: TYPE_PUSH, duration: 0.55, direction: "down", easing: "easeInOut" },
      },
      {
        id: "builtin_flash",
        name: "闪白",
        transition: { type: TYPE_FLASH, duration: 0.22, color: "#ffffff", easing: "linear" },
      },
      {
        id: "builtin_flash_black",
        name: "闪黑",
        transition: { type: TYPE_FLASH, duration: 0.25, color: "#000000", easing: "linear" },
      },
      {
        id: "builtin_blur_crossfade",
        name: "模糊叠化",
        transition: { type: TYPE_BLUR_CROSSFADE, duration: 0.65, blur: 14, easing: "easeInOut" },
      },
      {
        id: "builtin_crossfade_slow",
        name: "慢叠化",
        transition: { type: TYPE_CROSSFADE, duration: 1.2, easing: "easeInOut" },
      },
      {
        id: "builtin_crossfade_fast",
        name: "快叠化",
        transition: { type: TYPE_CROSSFADE, duration: 0.3, easing: "easeInOut" },
      },
      {
        id: "builtin_dip_color",
        name: "彩色",
        transition: { type: TYPE_DIP, duration: 0.55, color: "#c850ff", easing: "easeInOut" },
      },
      {
        id: "builtin_dip_red",
        name: "红场",
        transition: { type: TYPE_DIP, duration: 0.55, color: "#c82828", easing: "easeInOut" },
      },
      {
        id: "builtin_dip_blue",
        name: "蓝场",
        transition: { type: TYPE_DIP, duration: 0.55, color: "#2858c8", easing: "easeInOut" },
      },
      {
        id: "builtin_wipe_feather_left",
        name: "羽化左划",
        transition: { type: TYPE_WIPE, duration: 0.55, direction: "left", feather: 0.08, easing: "easeInOut" },
      },
      {
        id: "builtin_wipe_feather_right",
        name: "羽化右划",
        transition: { type: TYPE_WIPE, duration: 0.55, direction: "right", feather: 0.08, easing: "easeInOut" },
      },
      {
        id: "builtin_wipe_feather_up",
        name: "羽化上划",
        transition: { type: TYPE_WIPE, duration: 0.55, direction: "up", feather: 0.08, easing: "easeInOut" },
      },
      {
        id: "builtin_wipe_feather_down",
        name: "羽化下划",
        transition: { type: TYPE_WIPE, duration: 0.55, direction: "down", feather: 0.08, easing: "easeInOut" },
      },
      {
        id: "builtin_iris",
        name: "圆形",
        transition: { type: TYPE_IRIS, duration: 0.55, center: [0.5, 0.5], feather: 0, easing: "easeInOut" },
      },
      {
        id: "builtin_iris_open",
        name: "睁眼",
        transition: { type: TYPE_IRIS, duration: 0.65, center: [0.5, 0.4], feather: 0, easing: "easeInOut" },
      },
      {
        id: "builtin_iris_close",
        name: "闭眼",
        transition: {
          type: TYPE_IRIS,
          duration: 0.48,
          center: [0.5, 0.4],
          feather: 0,
          easing: "easeInOut",
          progressCurve: {
            min: 0,
            max: 1,
            keys: [
              { time: 0, value: 1, inTangent: { dt: 0, dv: 0 }, outTangent: { dt: 0.16, dv: -0.33 } },
              { time: 0.48, value: 0, inTangent: { dt: -0.16, dv: 0.33 }, outTangent: { dt: 0, dv: 0 } },
            ],
          },
        },
      },
      {
        id: "builtin_zoom_crossfade",
        name: "缩放叠化",
        transition: { type: TYPE_ZOOM_CROSSFADE, duration: 0.65, easing: "easeInOut" },
      },
      {
        id: "builtin_cover_left",
        name: "覆盖·左",
        transition: { type: TYPE_COVER, duration: 0.55, direction: "left", easing: "easeInOut" },
      },
      {
        id: "builtin_cover_right",
        name: "覆盖·右",
        transition: { type: TYPE_COVER, duration: 0.55, direction: "right", easing: "easeInOut" },
      },
      {
        id: "builtin_cover_up",
        name: "覆盖·上",
        transition: { type: TYPE_COVER, duration: 0.55, direction: "up", easing: "easeInOut" },
      },
      {
        id: "builtin_cover_down",
        name: "覆盖·下",
        transition: { type: TYPE_COVER, duration: 0.55, direction: "down", easing: "easeInOut" },
      },
      {
        id: "builtin_slide_left",
        name: "滑动·左",
        transition: { type: TYPE_SLIDE, duration: 0.55, direction: "left", easing: "easeInOut" },
      },
      {
        id: "builtin_slide_right",
        name: "滑动·右",
        transition: { type: TYPE_SLIDE, duration: 0.55, direction: "right", easing: "easeInOut" },
      },
      {
        id: "builtin_slide_up",
        name: "滑动·上",
        transition: { type: TYPE_SLIDE, duration: 0.55, direction: "up", easing: "easeInOut" },
      },
      {
        id: "builtin_slide_down",
        name: "滑动·下",
        transition: { type: TYPE_SLIDE, duration: 0.55, direction: "down", easing: "easeInOut" },
      },
      {
        id: "builtin_wipe_diagonal",
        name: "对角划",
        transition: { type: TYPE_WIPE, duration: 0.55, direction: "diagonal", feather: 0, easing: "easeInOut" },
      },
      {
        id: "builtin_wipe_diagonal_reverse",
        name: "反对角划",
        transition: { type: TYPE_WIPE, duration: 0.55, direction: "diagonalReverse", feather: 0, easing: "easeInOut" },
      },
      {
        id: "builtin_wipe_diagonal_feather",
        name: "羽化对角划",
        transition: { type: TYPE_WIPE, duration: 0.6, direction: "diagonal", feather: 0.08, easing: "easeInOut" },
      },
      {
        id: "builtin_box_iris",
        name: "盒形划",
        transition: { type: TYPE_BOX_IRIS, duration: 0.55, center: [0.5, 0.5], easing: "easeInOut" },
      },
      {
        id: "builtin_blinds_h",
        name: "百叶窗·横",
        transition: { type: TYPE_BLINDS, duration: 0.65, direction: "down", easing: "easeInOut" },
      },
      {
        id: "builtin_blinds_v",
        name: "百叶窗·纵",
        transition: { type: TYPE_BLINDS, duration: 0.65, direction: "right", easing: "easeInOut" },
      },
      {
        id: "builtin_split",
        name: "分割",
        transition: { type: TYPE_SPLIT, duration: 0.5, direction: "left", easing: "easeInOut" },
      },
      {
        id: "builtin_split_h",
        name: "分割·横",
        transition: { type: TYPE_SPLIT, duration: 0.5, direction: "up", easing: "easeInOut" },
      },
      {
        id: "builtin_whip_left",
        name: "甩镜·左",
        transition: { type: TYPE_WHIP, duration: 0.28, direction: "left", blur: 28, easing: "linear" },
      },
      {
        id: "builtin_whip_right",
        name: "甩镜·右",
        transition: { type: TYPE_WHIP, duration: 0.28, direction: "right", blur: 28, easing: "linear" },
      },
    ];
  }

  function listEntriesForCompile(index) {
    const normalized = normalizeIndex(index);
    const project = (normalized.transitions || []).map((item) => ({
      id: item.id,
      name: item.name,
      type: item.type,
    }));
    const usedNames = new Set(project.map((item) => item.name));
    const builtIn = builtInPresets()
      .filter((item) => !usedNames.has(item.name))
      .map((item) => ({
        id: item.id,
        name: item.name,
        type: item.transition.type,
      }));
    return [...project, ...builtIn];
  }

  function resolveTransitionByName(index, name) {
    const trimmed = String(name || "").trim();
    if (!trimmed) return null;
    const entry = findIndexEntryByName(index, trimmed);
    if (entry) return { entry, builtIn: false };
    const preset = builtInPresets().find((item) => item.name === trimmed);
    if (preset) {
      return {
        entry: {
          id: preset.id,
          name: preset.name,
          type: preset.transition.type,
        },
        builtIn: true,
        transition: normalizeTransition(preset.transition),
      };
    }
    return null;
  }

  function transitionFromPreset(presetId) {
    const preset = builtInPresets().find((item) => item.id === presetId);
    if (!preset) return defaultTransition();
    return normalizeTransition(preset.transition);
  }

  function effectiveDuration(transition, overrideSec) {
    const tr = normalizeTransition(transition);
    if (tr.type === TYPE_CUT) return 0;
    if (overrideSec != null && Number.isFinite(Number(overrideSec))) {
      return clampNumber(overrideSec, 0, 30, tr.duration);
    }
    return tr.duration;
  }

  /** 是否需要 A/B 双缓冲合成（非 dip / cut） */
  function usesCompositor(type) {
    const t = normalizeTransitionType(type);
    return (
      t === TYPE_CROSSFADE
      || t === TYPE_WIPE
      || t === TYPE_IRIS
      || t === TYPE_PUSH
      || t === TYPE_BLUR_CROSSFADE
      || t === TYPE_ZOOM_CROSSFADE
      || t === TYPE_SLIDE
      || t === TYPE_COVER
      || t === TYPE_BOX_IRIS
      || t === TYPE_BLINDS
      || t === TYPE_SPLIT
      || t === TYPE_WHIP
    );
  }

  return {
    TRANSITION_VERSION,
    INDEX_VERSION,
    TRANSITIONS_DIR,
    INDEX_FILE,
    TRANSITION_FILE,
    TYPE_CUT,
    TYPE_DIP,
    TYPE_FADE,
    TYPE_CROSSFADE,
    TYPE_WIPE,
    TYPE_IRIS,
    TYPE_PUSH,
    TYPE_BLUR_CROSSFADE,
    TYPE_FLASH,
    TYPE_ZOOM_CROSSFADE,
    TYPE_SLIDE,
    TYPE_COVER,
    TYPE_BOX_IRIS,
    TYPE_BLINDS,
    TYPE_SPLIT,
    TYPE_WHIP,
    CARDINAL_DIRECTIONS,
    WIPE_DIRECTIONS,
    cardinalDirection,
    TYPE_LABELS,
    defaultTransition,
    normalizeTransition,
    defaultIndex,
    normalizeIndex,
    normalizeIndexEntry,
    defaultIndexEntry,
    findIndexEntry,
    findIndexEntryByName,
    builtInPresets,
    listEntriesForCompile,
    resolveTransitionByName,
    transitionFromPreset,
    effectiveDuration,
    usesCompositor,
    normalizeProgressCurve,
    hasProgressCurve,
    linearProgressCurve,
    defaultProgressCurve,
    progressCurveFromEasing,
    getEffectiveProgressCurve,
    getTimingMode,
    applyTimingMode,
    TIMING_EASE_IN_OUT,
    TIMING_LINEAR,
    TIMING_CUSTOM,
    isBuiltinTransitionId,
    scaleProgressCurve,
    newId,
    todayStr,
  };
});
