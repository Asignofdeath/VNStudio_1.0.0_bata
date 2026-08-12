/**
 * 关键帧动画数据（浏览器 + Node 共用）
 *
 * 项目结构：
 * - animations/index.json — 动画登记册
 * - animations/<id>/animation.json — 单条动画时间轴数据
 *
 * animation.json v2：
 * - duration / fps：主时间轴
 * - tracks[]：轨道；每条 track 含若干 clip
 * - clip：assetId、start、duration、keyframes[]
 * - keyframe.time：相对 clip 起点（秒）；x/y 为左上角；w/h 为素材显示尺寸（像素）
 * - keyframe.segmentCurves：从前一关键帧到下一关键帧的段间贝塞尔（按属性分通道）
 * - UI 层 keyframe：x/y/w/h/rotation 为相对 ui.json 当前布局的偏移（0=贴合布局）；
 *   opacity 仍为绝对透明度（0=不透，1=全透），播放时合成绝对矩形再写入 DOM
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.AnimationCore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /** 浏览器用全局 UICore；Node 内 lazy require ui-core */
  function getUICore() {
    if (typeof UICore !== "undefined") return UICore;
    if (typeof module === "object" && module.exports) {
      try {
        return require("./ui-core.js");
      } catch (_) {}
    }
    return null;
  }

  const ANIMATION_VERSION = 2;
  const INDEX_VERSION = 1;
  const ANIMATION_KIND_FULLSCREEN = "fullscreen";
  const ANIMATION_KIND_UI_LAYER = "uiLayer";
  /** 非 UI 场景层整体镜头运镜（平移/缩放，作用于 #scene-stack） */
  const ANIMATION_KIND_SCENE_CAMERA = "sceneCamera";
  /** 剧本命令可触发的游戏内 UI 图层 */
  const UI_SCRIPT_LAYER_IDS = ["dialogue-box", "choice-box", "scene-banner", "game-hud"];
  const UI_ANIMATABLE_LAYER_IDS = UI_SCRIPT_LAYER_IDS;
  const UI_ANIMATABLE_SCREEN_IDS = ["game", "title", "save", "settings", "history"];
  const DEFAULT_UI_LAYER_SCREEN_ID = "game";
  const ANIMATIONS_DIR = "animations";
  const INDEX_FILE = "index.json";
  const ANIMATION_FILE = "animation.json";
  const DEFAULT_DURATION = 10;
  const DEFAULT_FPS = 30;
  const DEFAULT_CLIP_DURATION = 3;
  const MIN_CLIP_DURATION = 0.1;
  /** 关键帧时间仅清浮点噪声（1ms），不再用 0.1s 粗格子乱吸附 */
  const KEYFRAME_SNAP_SEC = 0.001;
  /** 拖时长时判断「末帧是否贴在旧 duration」的容差 */
  const DURATION_END_KEYFRAME_TOL = 0.05;
  const CANVAS_W = 1920;
  const CANVAS_H = 1080;

  /** 全屏 clip 关键帧可挂段曲线的标量属性 */
  const FULLSCREEN_SEGMENT_PROPS = ["x", "y", "w", "h", "opacity"];
  /** UI 图层关键帧可挂段曲线的标量属性（rotation 仍走线性角度插值） */
  const UI_LAYER_SEGMENT_PROPS = ["x", "y", "w", "h", "opacity"];
  /** 场景镜头关键帧可挂段曲线的标量属性 */
  const SCENE_CAMERA_SEGMENT_PROPS = ["panX", "panY", "zoom", "originX", "originY"];

  /** 段曲线纵轴范围，与 inspector 输入范围对齐（全屏 clip 绝对尺寸） */
  const ANIM_CURVE_PARAM_BOUNDS = {
    x: { min: -10000, max: 10000, neutral: 0 },
    y: { min: -10000, max: 10000, neutral: 0 },
    w: { min: 1, max: 10000, neutral: 400 },
    h: { min: 1, max: 10000, neutral: 300 },
    scale: { min: 0.01, max: 10, neutral: 1 },
    panX: { min: -10000, max: 10000, neutral: 0 },
    panY: { min: -10000, max: 10000, neutral: 0 },
    zoom: { min: 0.01, max: 10, neutral: 1 },
    originX: { min: 0, max: 100, neutral: 50 },
    originY: { min: 0, max: 100, neutral: 50 },
    // UI 层关键帧 opacity 存「透明度」：0=不透，1=全透（与 CSS opacity 互为补数）
    opacity: { min: 0, max: 1, neutral: 0 },
  };

  /** UI 图层段曲线：x/y/w/h 为相对布局偏移，可为负 */
  const UI_LAYER_CURVE_PARAM_BOUNDS = {
    ...ANIM_CURVE_PARAM_BOUNDS,
    w: { min: -10000, max: 10000, neutral: 0 },
    h: { min: -10000, max: 10000, neutral: 0 },
  };

  /** 按动画种类取段曲线纵轴范围 */
  function getCurveParamBounds(prop, kind) {
    const map =
      kind === ANIMATION_KIND_UI_LAYER ? UI_LAYER_CURVE_PARAM_BOUNDS : ANIM_CURVE_PARAM_BOUNDS;
    return map[prop] || null;
  }

  /** 关键帧透明度 → CSS opacity（值越大越透明） */
  function transparencyToCssOpacity(transparency) {
    return clampNumber(1 - transparency, 0, 1, 1);
  }

  /** UI 编辑器 CSS opacity → 关键帧透明度 */
  function cssOpacityToTransparency(cssOpacity) {
    return clampNumber(1 - cssOpacity, 0, 1, 0);
  }

  function getCurveEval() {
    if (typeof CurveEval !== "undefined") return CurveEval;
    try {
      if (typeof require === "function") return require("./curve-eval.js");
    } catch (_) { /* 浏览器无 require */ }
    return null;
  }

  const DEFAULT_CLIP_BASE = (() => {
    const uiCore = getUICore();
    if (uiCore?.DEFAULT_IMAGE_ASSET_LAYOUT) {
      const layout = uiCore.DEFAULT_IMAGE_ASSET_LAYOUT;
      return {
        width: layout.width || 400,
        height: layout.height || 300,
      };
    }
    return { width: 400, height: 300 };
  })();

  const DEFAULT_TRANSFORM = {
    x: 760,
    y: 390,
    w: DEFAULT_CLIP_BASE.width,
    h: DEFAULT_CLIP_BASE.height,
    rotation: 0,
    opacity: 0,
  };

  function newId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return `anim_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
  }

  function clampNumber(value, min, max, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function normalizeRotation(value) {
    const uiCore = getUICore();
    if (typeof uiCore?.normalizeRotation === "function") {
      return uiCore.normalizeRotation(value);
    }
    let n = Number(value);
    if (!Number.isFinite(n)) return 0;
    n %= 360;
    if (n > 180) n -= 360;
    if (n <= -180) n += 360;
    return n;
  }

  function hasSegmentCurve(keyframe, prop) {
    const evalApi = getCurveEval();
    const curve = keyframe?.segmentCurves?.[prop];
    return !!evalApi?.hasActiveCurve(curve);
  }

  /** 将段曲线规范到 [0, span] 与端点值，供保存/采样前调用 */
  function normalizeSegmentCurve(curve, prop, span, startValue, endValue, kind) {
    const bounds = getCurveParamBounds(prop, kind) || ANIM_CURVE_PARAM_BOUNDS[prop];
    const evalApi = getCurveEval();
    if (!bounds || !evalApi) return null;
    const duration = clampNumber(span, 0, 600, 0);
    if (duration <= 0) return null;
    const low = Math.min(bounds.min, bounds.max);
    const high = Math.max(bounds.min, bounds.max);
    const start = clampNumber(startValue, low, high, bounds.neutral);
    const end = clampNumber(endValue, low, high, bounds.neutral);
    const normalized = evalApi.normalizeParamCurve(curve, {
      min: low,
      max: high,
      duration,
      startValue: start,
      endValue: end,
    });
    if (!evalApi.hasActiveCurve(normalized)) return null;
    // 强制端点与关键帧值一致，避免 inspector 与曲线漂移
    if (normalized.keys.length >= 1) {
      normalized.keys[0].time = 0;
      normalized.keys[0].value = start;
    }
    const last = normalized.keys[normalized.keys.length - 1];
    if (last) {
      last.time = duration;
      last.value = end;
    }
    return normalized;
  }

  function normalizeSegmentCurvesField(src, allowedProps, kind) {
    if (!src?.segmentCurves || typeof src.segmentCurves !== "object") return undefined;
    const out = {};
    for (const prop of allowedProps) {
      const raw = src.segmentCurves[prop];
      if (!raw) continue;
      const bounds = getCurveParamBounds(prop, kind) || ANIM_CURVE_PARAM_BOUNDS[prop];
      const evalApi = getCurveEval();
      if (!bounds || !evalApi) continue;
      const low = Math.min(bounds.min, bounds.max);
      const high = Math.max(bounds.min, bounds.max);
      const normalized = evalApi.normalizeParamCurve(raw, { min: low, max: high });
      if (evalApi.hasActiveCurve(normalized)) out[prop] = normalized;
    }
    return Object.keys(out).length ? out : undefined;
  }

  /** 同步 prev→next 段上某属性的曲线端点值 */
  function syncSegmentCurveEndpoints(prev, next, prop, kind) {
    if (!prev?.segmentCurves?.[prop] || !next) return;
    const span = next.time - prev.time;
    if (span <= 0) {
      delete prev.segmentCurves[prop];
      if (!Object.keys(prev.segmentCurves).length) delete prev.segmentCurves;
      return;
    }
    const synced = normalizeSegmentCurve(
      prev.segmentCurves[prop],
      prop,
      span,
      prev[prop],
      next[prop],
      kind,
    );
    if (synced) prev.segmentCurves[prop] = synced;
    else {
      delete prev.segmentCurves[prop];
      if (!Object.keys(prev.segmentCurves).length) delete prev.segmentCurves;
    }
  }

  /** 关键帧时间变更后，缩放其「发出」的各段曲线时长 */
  function scaleKeyframeOutgoingSegmentCurves(keyframe, nextSpan, prevSpan) {
    if (!keyframe?.segmentCurves) return;
    const evalApi = getCurveEval();
    if (!evalApi || prevSpan <= 0 || nextSpan <= 0) return;
    for (const [prop, curve] of Object.entries(keyframe.segmentCurves)) {
      keyframe.segmentCurves[prop] = evalApi.scaleCurveDuration(curve, nextSpan, prevSpan);
    }
  }

  /** 关键帧增删改后，同步相邻 outgoing 段曲线端点 */
  function syncAdjacentSegmentCurves(keyframes, index, props, kind) {
    if (!Array.isArray(keyframes) || index < 0) return;
    const kfs = keyframes;
    if (index > 0) {
      const prev = kfs[index - 1];
      const cur = kfs[index];
      for (const prop of props) {
        if (prev?.segmentCurves?.[prop]) syncSegmentCurveEndpoints(prev, cur, prop, kind);
      }
    }
    if (index < kfs.length - 1) {
      const cur = kfs[index];
      const next = kfs[index + 1];
      for (const prop of props) {
        if (cur?.segmentCurves?.[prop]) syncSegmentCurveEndpoints(cur, next, prop, kind);
      }
    }
  }

  /** 根据时间定位所在段（prev→next） */
  function findKeyframeSegment(keyframes, time) {
    const kfs = Array.isArray(keyframes) ? [...keyframes].sort((a, b) => a.time - b.time) : [];
    if (kfs.length < 2) return null;
    const t = clampNumber(time, 0, 1e6, 0);
    if (t >= kfs[kfs.length - 1].time) return null;

    for (let i = 0; i < kfs.length - 1; i++) {
      const prev = kfs[i];
      const next = kfs[i + 1];
      if (t >= prev.time && t < next.time) {
        return {
          prev,
          next,
          prevIndex: i,
          nextIndex: i + 1,
          localT: t - prev.time,
          span: next.time - prev.time,
        };
      }
    }
    return null;
  }

  /** 编辑器：优先取播放头所在关键帧的「发出段」，否则取 bracket 段 */
  function findEditableKeyframeSegment(keyframes, time) {
    const kfs = Array.isArray(keyframes) ? [...keyframes].sort((a, b) => a.time - b.time) : [];
    if (kfs.length < 2) return null;
    const snapped = snapKeyframeTime(clampNumber(time, 0, 1e6, 0));
    const exactIdx = kfs.findIndex((kf) => keyframeTimesMatch(kf.time, snapped));
    if (exactIdx >= 0 && exactIdx < kfs.length - 1) {
      const prev = kfs[exactIdx];
      const next = kfs[exactIdx + 1];
      return {
        prev,
        next,
        prevIndex: exactIdx,
        nextIndex: exactIdx + 1,
        localT: 0,
        span: next.time - prev.time,
      };
    }
    return findKeyframeSegment(kfs, time);
  }

  function createDefaultSegmentCurve(prop, span, startValue, endValue, kind) {
    const evalApi = getCurveEval();
    const bounds = getCurveParamBounds(prop, kind) || ANIM_CURVE_PARAM_BOUNDS[prop];
    if (!evalApi || !bounds) return null;
    const duration = clampNumber(span, 0, 600, 0);
    if (duration <= 0) return null;
    return normalizeSegmentCurve(
      evalApi.defaultParamCurve(
        duration,
        startValue,
        endValue,
        bounds.min,
        bounds.max,
      ),
      prop,
      duration,
      startValue,
      endValue,
      kind,
    );
  }

  function normalizeKeyframe(src, fallbackTime = 0) {
    const base = { ...DEFAULT_TRANSFORM, time: fallbackTime };
    if (!src || typeof src !== "object") return base;
    const kf = {
      time: clampNumber(src.time, 0, 1e6, fallbackTime),
      x: clampNumber(src.x, -1e6, 1e6, base.x),
      y: clampNumber(src.y, -1e6, 1e6, base.y),
      w: clampNumber(src.w, 1, 1e6, base.w),
      h: clampNumber(src.h, 1, 1e6, base.h),
      rotation: normalizeRotation(src.rotation ?? base.rotation),
      opacity: clampNumber(src?.opacity, 0, 1, 0),
    };
    const segmentCurves = normalizeSegmentCurvesField(src, FULLSCREEN_SEGMENT_PROPS);
    if (segmentCurves) kf.segmentCurves = segmentCurves;
    return kf;
  }

  function normalizeClip(src) {
    const id = typeof src?.id === "string" && src.id ? src.id : newId();
    const duration = clampNumber(src?.duration, 0.01, 1e6, DEFAULT_CLIP_DURATION);
    const rawKeyframes = Array.isArray(src?.keyframes) ? src.keyframes : [];
    // 允许空关键帧（Blender 式：添加片段不预造头部帧）
    const keyframes = rawKeyframes.map((kf, i) =>
      normalizeKeyframe(kf, i === 0 ? 0 : undefined),
    );
    keyframes.sort((a, b) => a.time - b.time);
    return {
      id,
      assetId: typeof src?.assetId === "string" ? src.assetId : "",
      start: clampNumber(src?.start, 0, 1e6, 0),
      duration,
      keyframes,
    };
  }

  function normalizeTrack(src) {
    const id = typeof src?.id === "string" && src.id ? src.id : newId();
    const clips = Array.isArray(src?.clips)
      ? src.clips.filter((c) => c && typeof c === "object").map(normalizeClip)
      : [];
    return { id, clips };
  }

  function defaultAnimation() {
    return {
      version: ANIMATION_VERSION,
      kind: ANIMATION_KIND_FULLSCREEN,
      duration: DEFAULT_DURATION,
      fps: DEFAULT_FPS,
      tracks: [],
    };
  }

  /** UI 图层关键帧默认值：相对布局零偏移（贴合 ui.json） */
  function defaultUiLayerKeyframe(overrides = {}) {
    return normalizeUiLayerKeyframe(
      {
        time: 0,
        x: 0,
        y: 0,
        w: 0,
        h: 0,
        rotation: 0,
        opacity: 0,
        ...overrides,
      },
      overrides.time ?? 0,
    );
  }

  /**
   * 规范化 UI 图层关键帧。
   * x/y/w/h/rotation = 相对当前布局的偏移；opacity = 绝对透明度。
   */
  function normalizeUiLayerKeyframe(src, fallbackTime = 0) {
    const kf = {
      time: snapKeyframeTime(
        clampNumber(src?.time, 0, 1e6, fallbackTime),
      ),
      x: clampNumber(src?.x, -1e6, 1e6, 0),
      y: clampNumber(src?.y, -1e6, 1e6, 0),
      // 尺寸偏移允许为负（比布局更小）
      w: clampNumber(src?.w, -1e6, 1e6, 0),
      h: clampNumber(src?.h, -1e6, 1e6, 0),
      rotation: normalizeRotation(src?.rotation),
      opacity: clampNumber(src?.opacity, 0, 1, 0),
    };
    const segmentCurves = normalizeSegmentCurvesField(
      src,
      UI_LAYER_SEGMENT_PROPS,
      ANIMATION_KIND_UI_LAYER,
    );
    if (segmentCurves) kf.segmentCurves = segmentCurves;
    return kf;
  }

  /**
   * 读取图层在 ui.json 中的布局基值（与关键帧同坐标系）。
   * @returns {{ x:number, y:number, w:number, h:number, rotation:number, opacity:number }}
   */
  function getUiLayerLayoutBase(ui, layerId, screenId = DEFAULT_UI_LAYER_SCREEN_ID) {
    const id = String(layerId || "").trim();
    const sid = resolveUiLayerScreenId(screenId);
    const uiCore = getUICore();
    if (!id || !uiCore) {
      return { x: 0, y: 0, w: 400, h: 300, rotation: 0, opacity: 0 };
    }
    const rect = uiCore.getLayerRect(ui, id, sid) || { x: 0, y: 0, w: 400, h: 300 };
    const editor = uiCore.getLayerEditor?.(ui, id, sid);
    let rotation = 0;
    if (typeof uiCore.getLayerRotation === "function") {
      rotation = uiCore.getLayerRotation(ui, id, sid);
      if (!Number.isFinite(rotation)) rotation = uiCore.getLayerRotation(ui, id) || 0;
    }
    return {
      x: Number(rect.x) || 0,
      y: Number(rect.y) || 0,
      w: Math.max(1, Number(rect.w) || 400),
      h: Math.max(1, Number(rect.h) || 300),
      rotation: normalizeRotation(rotation),
      opacity: cssOpacityToTransparency(editor?.opacity ?? 1),
    };
  }

  /** 相对关键帧 + 布局基值 → 画布绝对变换（供预览 / 运行时写 DOM） */
  function composeUiLayerAbsolute(relativeSample, layoutBase) {
    const rel = relativeSample || defaultUiLayerKeyframe();
    const base = layoutBase || { x: 0, y: 0, w: 400, h: 300, rotation: 0, opacity: 0 };
    return {
      time: rel.time,
      x: (Number(base.x) || 0) + (Number(rel.x) || 0),
      y: (Number(base.y) || 0) + (Number(rel.y) || 0),
      w: Math.max(1, (Number(base.w) || 0) + (Number(rel.w) || 0)),
      h: Math.max(1, (Number(base.h) || 0) + (Number(rel.h) || 0)),
      rotation: normalizeRotation((Number(base.rotation) || 0) + (Number(rel.rotation) || 0)),
      // 透明度保持关键帧绝对值，不随布局 opacity 叠加
      opacity: clampNumber(rel.opacity, 0, 1, 0),
    };
  }

  /** 画布绝对变换 → 相对布局的关键帧属性（编辑器写入用） */
  function decomposeUiLayerRelative(absoluteProps, layoutBase) {
    const abs = absoluteProps || {};
    const base = layoutBase || { x: 0, y: 0, w: 400, h: 300, rotation: 0 };
    return {
      x: (Number(abs.x) || 0) - (Number(base.x) || 0),
      y: (Number(abs.y) || 0) - (Number(base.y) || 0),
      w: (Number(abs.w) || 0) - (Number(base.w) || 0),
      h: (Number(abs.h) || 0) - (Number(base.h) || 0),
      rotation: normalizeRotation((Number(abs.rotation) || 0) - (Number(base.rotation) || 0)),
      opacity: clampNumber(abs.opacity, 0, 1, 0),
    };
  }

  /** 采样相对关键帧并合成当前布局下的绝对变换 */
  function sampleUiLayerAnimationAbsolute(animation, time, ui) {
    const relative = sampleUiLayerAnimation(animation, time);
    const base = getUiLayerLayoutBase(
      ui,
      animation?.targetLayerId,
      animation?.targetScreenId,
    );
    return composeUiLayerAbsolute(relative, base);
  }

  function defaultUiLayerAnimation(targetLayerId, initialState = {}, targetScreenId = DEFAULT_UI_LAYER_SCREEN_ID) {
    const layerId = String(targetLayerId || "").trim();
    const screenId = resolveUiLayerScreenId(targetScreenId);
    // Blender 式：新建不预造首尾帧；无关键帧时预览=布局默认姿态
    void initialState;
    return {
      version: ANIMATION_VERSION,
      kind: ANIMATION_KIND_UI_LAYER,
      targetScreenId: screenId,
      targetLayerId: layerId,
      duration: DEFAULT_DURATION,
      fps: DEFAULT_FPS,
      holdEnd: true,
      keyframes: [],
    };
  }

  function resolveUiLayerScreenId(screenId) {
    const raw = String(screenId || DEFAULT_UI_LAYER_SCREEN_ID).trim() || DEFAULT_UI_LAYER_SCREEN_ID;
    const uiCore = getUICore();
    if (uiCore?.resolveScreenId) {
      return uiCore.resolveScreenId(raw);
    }
    return UI_ANIMATABLE_SCREEN_IDS.includes(raw) ? raw : DEFAULT_UI_LAYER_SCREEN_ID;
  }

  function normalizeUiLayerAnimation(input) {
    if (!input || typeof input !== "object") {
      return defaultUiLayerAnimation("");
    }
    const targetLayerId = String(input.targetLayerId || "").trim();
    const targetScreenId = resolveUiLayerScreenId(input.targetScreenId);
    // 允许空关键帧列表（不强制塞默认首帧）
    const keyframes = Array.isArray(input.keyframes)
      ? input.keyframes.map((kf, i) => normalizeUiLayerKeyframe(kf, i * 0.1))
      : [];
    keyframes.sort((a, b) => a.time - b.time);
    const lastTime = keyframes.length
      ? keyframes[keyframes.length - 1].time
      : DEFAULT_CLIP_DURATION;
    return {
      version: ANIMATION_VERSION,
      kind: ANIMATION_KIND_UI_LAYER,
      targetScreenId,
      targetLayerId,
      duration: clampNumber(
        input.duration,
        0.1,
        1e6,
        Math.max(DEFAULT_DURATION, lastTime),
      ),
      fps: clampNumber(input.fps, 1, 120, DEFAULT_FPS),
      holdEnd: input.holdEnd !== false,
      keyframes,
    };
  }

  function isUiLayerKind(kind) {
    return kind === ANIMATION_KIND_UI_LAYER;
  }

  function isSceneCameraKind(kind) {
    return kind === ANIMATION_KIND_SCENE_CAMERA;
  }

  function getAnimationKind(animation) {
    if (!animation || typeof animation !== "object") return ANIMATION_KIND_FULLSCREEN;
    if (isSceneCameraKind(animation.kind)) return ANIMATION_KIND_SCENE_CAMERA;
    if (isUiLayerKind(animation.kind)) return ANIMATION_KIND_UI_LAYER;
    return ANIMATION_KIND_FULLSCREEN;
  }

  function isUiScriptLayerId(layerId) {
    return UI_SCRIPT_LAYER_IDS.includes(String(layerId || "").trim());
  }

  /**
   * 剧本/自动完成用的粗判：系统 UI 层，或界面编辑器立绘/图片图层。
   * 不含点位（sprite-slot）。
   */
  function isUiAnimatableLayerId(layerId) {
    const id = String(layerId || "").trim();
    if (!id) return false;
    if (isUiScriptLayerId(id)) return true;
    if (id.startsWith("sprite-layer:") || id.startsWith("image-layer:")) return true;
    return false;
  }

  function isUiLayerAnimatable(layerId, screenId = DEFAULT_UI_LAYER_SCREEN_ID, ui = null) {
    const id = String(layerId || "").trim();
    if (!id) return false;
    const sid = resolveUiLayerScreenId(screenId);
    return listUiAnimatableLayerIdsForScreen(sid, ui).includes(id);
  }

  /**
   * 可制作 UI 图层动画的目标 id。
   * 游戏内 = 对话框等系统层 + ui.json 立绘图层/图片图层（不含点位）。
   * @param {string} [screenId]
   * @param {object|null} [ui] 传入时才能列出用户添加的立绘/图片层
   */
  function listUiAnimatableLayerIdsForScreen(screenId = DEFAULT_UI_LAYER_SCREEN_ID, ui = null) {
    const sid = resolveUiLayerScreenId(screenId);
    if (sid === "game") {
      const ids = [...UI_SCRIPT_LAYER_IDS];
      const uiCore = getUICore();
      if (uiCore && ui) {
        const cfg = uiCore.normalizeUi ? uiCore.normalizeUi(ui) : ui;
        for (const layer of uiCore.getImageLayers?.(cfg, "game") || []) {
          const layerKey = uiCore.imageLayerLayerId(layer.id);
          // 系统背景层不参与 UI 图层动画目标
          if (uiCore.isSystemBackgroundImageLayerId?.(layerKey)) continue;
          ids.push(layerKey);
        }
        for (const layer of uiCore.getSpriteLayers?.(cfg) || []) {
          ids.push(uiCore.spriteLayerLayerId(layer.id));
        }
      }
      return ids;
    }
    const uiCore = getUICore();
    if (uiCore?.listScreenDraggableComponentIds) {
      return uiCore.listScreenDraggableComponentIds(sid);
    }
    return [];
  }

  function listUiAnimatableScreens() {
    const uiCore = getUICore();
    if (uiCore?.SCREEN_LABELS) {
      return UI_ANIMATABLE_SCREEN_IDS.map((id) => ({
        id,
        name: uiCore.SCREEN_LABELS[id] || id,
      }));
    }
    return UI_ANIMATABLE_SCREEN_IDS.map((id) => ({ id, name: id }));
  }

  function sampleUiLayerKeyframes(keyframes, time) {
    if (typeof AnimationInterp !== "undefined" && AnimationInterp.sampleUiLayerKeyframes) {
      return AnimationInterp.sampleUiLayerKeyframes(keyframes, time);
    }
    const kfs = Array.isArray(keyframes) ? [...keyframes] : [];
    if (!kfs.length) return defaultUiLayerKeyframe();
    kfs.sort((a, b) => a.time - b.time);
    if (time <= kfs[0].time) return { ...kfs[0] };
    const last = kfs[kfs.length - 1];
    if (time >= last.time) return { ...last };

    let prev = kfs[0];
    let next = last;
    for (let i = 0; i < kfs.length - 1; i++) {
      if (kfs[i].time <= time && time < kfs[i + 1].time) {
        prev = kfs[i];
        next = kfs[i + 1];
        break;
      }
    }

    const span = next.time - prev.time;
    const t = span > 0 ? (time - prev.time) / span : 0;
    const lerp = (a, b) => a + (b - a) * t;
    let delta = next.rotation - prev.rotation;
    while (delta > 180) delta -= 360;
    while (delta < -180) delta += 360;

    return {
      time,
      x: lerp(prev.x, next.x),
      y: lerp(prev.y, next.y),
      w: lerp(prev.w, next.w),
      h: lerp(prev.h, next.h),
      rotation: normalizeRotation(prev.rotation + delta * t),
      opacity: lerp(prev.opacity, next.opacity),
    };
  }

  function sampleUiLayerAnimation(animation, time) {
    return sampleUiLayerKeyframes(animation?.keyframes, time);
  }

  function findUiLayerKeyframeIndex(animation, time) {
    return (animation?.keyframes || []).findIndex((kf) => keyframeTimesMatch(kf.time, time));
  }

  function upsertUiLayerKeyframe(animation, time, props) {
    if (!animation || getAnimationKind(animation) !== ANIMATION_KIND_UI_LAYER) return null;
    const snapped = snapKeyframeTime(clampNumber(time, 0, animation.duration, 0));
    const idx = findUiLayerKeyframeIndex(animation, snapped);
    const next = normalizeUiLayerKeyframe(
      { ...(idx >= 0 ? animation.keyframes[idx] : {}), ...props, time: snapped },
      snapped,
    );
    if (!Array.isArray(animation.keyframes)) animation.keyframes = [];
    if (idx >= 0) animation.keyframes[idx] = next;
    else animation.keyframes.push(next);
    animation.keyframes.sort((a, b) => a.time - b.time);
    const newIdx = animation.keyframes.indexOf(next);
    syncAdjacentSegmentCurves(
      animation.keyframes,
      newIdx,
      UI_LAYER_SEGMENT_PROPS,
      ANIMATION_KIND_UI_LAYER,
    );
    return next;
  }

  function removeUiLayerKeyframe(animation, time) {
    if (!animation?.keyframes) return false;
    const idx = findUiLayerKeyframeIndex(animation, time);
    if (idx < 0) return false;
    // 允许删到 0 帧（回到纯布局姿态）
    animation.keyframes.splice(idx, 1);
    return true;
  }

  function syncUiLayerDurationEndKeyframe(animation, prevDuration) {
    const kfs = animation?.keyframes;
    if (!Array.isArray(kfs) || !kfs.length) return;
    const nextDuration = clampNumber(animation.duration, 0.1, 1e6, DEFAULT_DURATION);
    animation.duration = nextDuration;
    const prev = clampNumber(prevDuration, 0.1, 1e6, nextDuration);
    if (Math.abs(nextDuration - prev) < 1e-6) return;

    const sorted = [...kfs].sort((a, b) => a.time - b.time);
    const last = sorted[sorted.length - 1];
    const tol = DURATION_END_KEYFRAME_TOL;

    if (last && Math.abs(last.time - prev) <= tol) {
      last.time = snapKeyframeTime(nextDuration);
    }

    for (const kf of kfs) {
      if (kf.time > nextDuration) {
        kf.time = snapKeyframeTime(nextDuration);
      }
    }
    kfs.sort((a, b) => a.time - b.time);
  }

  /** 场景镜头姿态（与关键帧字段对齐，无 time / segmentCurves） */
  function defaultSceneCameraPose(overrides = {}) {
    return normalizeSceneCameraPose(overrides);
  }

  function normalizeSceneCameraPose(src = {}) {
    return {
      panX: clampNumber(src?.panX, -1e6, 1e6, 0),
      panY: clampNumber(src?.panY, -1e6, 1e6, 0),
      zoom: clampNumber(src?.zoom, 0.01, 10, 1),
      rotation: normalizeRotation(src?.rotation),
      originX: clampNumber(src?.originX, 0, 100, 50),
      originY: clampNumber(src?.originY, 0, 100, 50),
    };
  }

  /** 将镜头姿态写入 DOM（#scene-stack 等） */
  function applySceneCameraPoseToElement(el, pose) {
    if (!el) return;
    const p = normalizeSceneCameraPose(pose);
    el.style.setProperty("transform-origin", `${p.originX}% ${p.originY}%`, "important");
    el.style.setProperty(
      "transform",
      `translate(${p.panX}px, ${p.panY}px) scale(${p.zoom}) rotate(${p.rotation}deg)`,
      "important",
    );
  }

  /**
   * 将动画整体平移，使首关键帧落在 currentPose（相对运镜形状保留）。
   * @returns {object} 规范化后的新动画对象
   */
  function rebaseSceneCameraAnimationFromPose(animation, currentPose) {
    const base = normalizeSceneCameraAnimation(animation);
    const pose = normalizeSceneCameraPose(currentPose);
    const kfs = (base.keyframes || []).map((kf) => ({ ...kf }));
    if (!kfs.length) return base;
    const first = kfs[0];
    const dx = pose.panX - first.panX;
    const dy = pose.panY - first.panY;
    const zoomRatio = first.zoom !== 0 ? pose.zoom / first.zoom : 1;
    const dRot = pose.rotation - first.rotation;
    const dOx = pose.originX - first.originX;
    const dOy = pose.originY - first.originY;
    for (const kf of kfs) {
      kf.panX = clampNumber(kf.panX + dx, -1e6, 1e6, 0);
      kf.panY = clampNumber(kf.panY + dy, -1e6, 1e6, 0);
      kf.zoom = clampNumber(kf.zoom * zoomRatio, 0.01, 10, 1);
      kf.rotation = normalizeRotation(kf.rotation + dRot);
      kf.originX = clampNumber(kf.originX + dOx, 0, 100, 50);
      kf.originY = clampNumber(kf.originY + dOy, 0, 100, 50);
    }
    return normalizeSceneCameraAnimation({ ...base, keyframes: kfs });
  }

  function defaultSceneCameraKeyframe(overrides = {}) {
    return normalizeSceneCameraKeyframe(
      {
        time: 0,
        panX: 0,
        panY: 0,
        zoom: 1,
        rotation: 0,
        originX: 50,
        originY: 50,
        ...overrides,
      },
      overrides.time ?? 0,
    );
  }

  function normalizeSceneCameraKeyframe(src, fallbackTime = 0) {
    const pose = normalizeSceneCameraPose(src);
    const kf = {
      time: snapKeyframeTime(clampNumber(src?.time, 0, 1e6, fallbackTime)),
      ...pose,
    };
    const segmentCurves = normalizeSegmentCurvesField(src, SCENE_CAMERA_SEGMENT_PROPS);
    if (segmentCurves) kf.segmentCurves = segmentCurves;
    return kf;
  }

  function defaultSceneCameraAnimation() {
    const duration = DEFAULT_DURATION;
    const startFrame = defaultSceneCameraKeyframe({ time: 0 });
    const endFrame = defaultSceneCameraKeyframe({ time: duration });
    return {
      version: ANIMATION_VERSION,
      kind: ANIMATION_KIND_SCENE_CAMERA,
      duration,
      fps: DEFAULT_FPS,
      holdEnd: true,
      keyframes: [startFrame, endFrame],
    };
  }

  function normalizeSceneCameraAnimation(input) {
    if (!input || typeof input !== "object") {
      return defaultSceneCameraAnimation();
    }
    let keyframes = Array.isArray(input.keyframes)
      ? input.keyframes.map((kf, i) => normalizeSceneCameraKeyframe(kf, i * 0.1))
      : [];
    if (!keyframes.length) keyframes = [defaultSceneCameraKeyframe()];
    keyframes.sort((a, b) => a.time - b.time);
    const lastTime = keyframes[keyframes.length - 1]?.time ?? DEFAULT_CLIP_DURATION;
    return {
      version: ANIMATION_VERSION,
      kind: ANIMATION_KIND_SCENE_CAMERA,
      duration: clampNumber(
        input.duration,
        0.1,
        1e6,
        Math.max(DEFAULT_CLIP_DURATION, lastTime),
      ),
      fps: clampNumber(input.fps, 1, 120, DEFAULT_FPS),
      holdEnd: input.holdEnd !== false,
      keyframes,
    };
  }

  function sampleSceneCameraKeyframes(keyframes, time) {
    if (typeof AnimationInterp !== "undefined" && AnimationInterp.sampleSceneCameraKeyframes) {
      return AnimationInterp.sampleSceneCameraKeyframes(keyframes, time);
    }
    const kfs = Array.isArray(keyframes) ? [...keyframes] : [];
    if (!kfs.length) return defaultSceneCameraKeyframe({ time });
    kfs.sort((a, b) => a.time - b.time);
    if (time <= kfs[0].time) return { ...kfs[0], time };
    const last = kfs[kfs.length - 1];
    if (time >= last.time) return { ...last, time };
    let prev = kfs[0];
    let next = last;
    for (let i = 0; i < kfs.length - 1; i++) {
      if (kfs[i].time <= time && time < kfs[i + 1].time) {
        prev = kfs[i];
        next = kfs[i + 1];
        break;
      }
    }
    const span = next.time - prev.time;
    const t = span > 0 ? (time - prev.time) / span : 0;
    const lerp = (a, b) => a + (b - a) * t;
    let delta = next.rotation - prev.rotation;
    while (delta > 180) delta -= 360;
    while (delta < -180) delta += 360;
    return {
      time,
      panX: lerp(prev.panX, next.panX),
      panY: lerp(prev.panY, next.panY),
      zoom: lerp(prev.zoom, next.zoom),
      rotation: normalizeRotation(prev.rotation + delta * t),
      originX: lerp(prev.originX ?? 50, next.originX ?? 50),
      originY: lerp(prev.originY ?? 50, next.originY ?? 50),
    };
  }

  function sampleSceneCameraAnimation(animation, time) {
    return sampleSceneCameraKeyframes(animation?.keyframes, time);
  }

  function findSceneCameraKeyframeIndex(animation, time) {
    return (animation?.keyframes || []).findIndex((kf) => keyframeTimesMatch(kf.time, time));
  }

  function upsertSceneCameraKeyframe(animation, time, props) {
    if (!animation || getAnimationKind(animation) !== ANIMATION_KIND_SCENE_CAMERA) return null;
    const snapped = snapKeyframeTime(clampNumber(time, 0, animation.duration, 0));
    const idx = findSceneCameraKeyframeIndex(animation, snapped);
    const next = normalizeSceneCameraKeyframe(
      { ...(idx >= 0 ? animation.keyframes[idx] : {}), ...props, time: snapped },
      snapped,
    );
    if (!Array.isArray(animation.keyframes)) animation.keyframes = [];
    if (idx >= 0) animation.keyframes[idx] = next;
    else animation.keyframes.push(next);
    animation.keyframes.sort((a, b) => a.time - b.time);
    const newIdx = animation.keyframes.indexOf(next);
    syncAdjacentSegmentCurves(animation.keyframes, newIdx, SCENE_CAMERA_SEGMENT_PROPS);
    return next;
  }

  function removeSceneCameraKeyframe(animation, time) {
    if (!animation?.keyframes) return false;
    const idx = findSceneCameraKeyframeIndex(animation, time);
    if (idx < 0) return false;
    if (animation.keyframes.length <= 1) return false;
    animation.keyframes.splice(idx, 1);
    return true;
  }

  function syncSceneCameraDurationEndKeyframe(animation, prevDuration) {
    const kfs = animation?.keyframes;
    if (!Array.isArray(kfs) || !kfs.length) return;
    const nextDuration = clampNumber(animation.duration, 0.1, 1e6, DEFAULT_DURATION);
    animation.duration = nextDuration;
    const prev = clampNumber(prevDuration, 0.1, 1e6, nextDuration);
    if (Math.abs(nextDuration - prev) < 1e-6) return;
    const sorted = [...kfs].sort((a, b) => a.time - b.time);
    const last = sorted[sorted.length - 1];
    const tol = DURATION_END_KEYFRAME_TOL;
    if (last && Math.abs(last.time - prev) <= tol) {
      last.time = snapKeyframeTime(nextDuration);
    }
    for (const kf of kfs) {
      if (kf.time > nextDuration) {
        kf.time = snapKeyframeTime(nextDuration);
      }
    }
    kfs.sort((a, b) => a.time - b.time);
  }

  /**
   * 新建 /「从图层采样」用的静止关键帧：位置尺寸相对偏移为 0，透明度取布局当前值。
   * 布局变化后，零偏移关键帧仍贴合新布局。
   */
  function buildUiLayerInitialState(ui, layerId, screenId = DEFAULT_UI_LAYER_SCREEN_ID) {
    const base = getUiLayerLayoutBase(ui, layerId, screenId);
    return defaultUiLayerKeyframe({
      x: 0,
      y: 0,
      w: 0,
      h: 0,
      rotation: 0,
      opacity: base.opacity,
    });
  }

  function normalizeAnimation(input) {
    if (!input || typeof input !== "object") return defaultAnimation();
    if (isSceneCameraKind(input.kind)) return normalizeSceneCameraAnimation(input);
    if (isUiLayerKind(input.kind) || (Array.isArray(input.keyframes) && !Array.isArray(input.tracks))) {
      return normalizeUiLayerAnimation(input);
    }
    const tracks = Array.isArray(input.tracks)
      ? input.tracks.filter((t) => t && typeof t === "object").map(normalizeTrack)
      : [];
    return {
      version: ANIMATION_VERSION,
      kind: ANIMATION_KIND_FULLSCREEN,
      duration: clampNumber(input.duration, 0.1, 1e6, DEFAULT_DURATION),
      fps: clampNumber(input.fps, 1, 120, DEFAULT_FPS),
      tracks: removeEmptyTracks(tracks),
    };
  }

  function removeEmptyTracks(tracks) {
    return (tracks || []).filter((t) => Array.isArray(t.clips) && t.clips.length > 0);
  }

  function createKeyframe(transform = {}) {
    return normalizeKeyframe({ ...DEFAULT_TRANSFORM, ...transform }, transform.time ?? 0);
  }

  function createClip(options = {}) {
    const start = clampNumber(options.start, 0, 1e6, 0);
    const duration = clampNumber(options.duration, 0.01, 1e6, DEFAULT_CLIP_DURATION);
    // 新建片段不预造关键帧；无关键帧时采样用 DEFAULT_TRANSFORM
    const keyframes = Array.isArray(options.keyframes)
      ? options.keyframes
      : [];
    return normalizeClip({
      id: newId(),
      assetId: options.assetId || "",
      start,
      duration,
      keyframes,
    });
  }

  function createImageClip(animation, assetId, options = {}) {
    const duration = clampNumber(options.duration, MIN_CLIP_DURATION, 1e6, DEFAULT_CLIP_DURATION);
    const maxStart = Math.max(0, (animation?.duration ?? DEFAULT_DURATION) - duration);
    const start = clampNumber(options.start, 0, maxStart, 0);
    return createClip({
      assetId,
      start,
      duration,
      keyframes: Array.isArray(options.keyframes) ? options.keyframes : [],
    });
  }

  function createTrack(clip) {
    return normalizeTrack({
      id: newId(),
      clips: clip ? [clip] : [],
    });
  }

  function findTrack(animation, trackId) {
    return (animation?.tracks || []).find((t) => t.id === trackId) || null;
  }

  function findClip(animation, clipId) {
    for (const track of animation?.tracks || []) {
      const clip = track.clips.find((c) => c.id === clipId);
      if (clip) return { track, clip };
    }
    return null;
  }

  function clipRange(clip) {
    return { start: clip.start, end: clip.start + clip.duration };
  }

  function clipsOverlap(a, b) {
    return a.start < b.start + b.duration && b.start < a.start + a.duration;
  }

  function canPlaceClipOnTrack(track, clip, excludeClipId) {
    const candidate = normalizeClip(clip);
    return !track.clips.some((other) => {
      if (other.id === excludeClipId) return false;
      return clipsOverlap(other, candidate);
    });
  }

  function addTrack(animation, clip) {
    const normalizedClip = clip ? normalizeClip(clip) : null;
    const track = createTrack(normalizedClip);
    if (normalizedClip) animation.tracks.push(track);
    return track;
  }

  function addClip(animation, trackId, clip) {
    const track = findTrack(animation, trackId);
    if (!track) return null;
    const normalizedClip = normalizeClip(clip);
    if (!canPlaceClipOnTrack(track, normalizedClip)) return null;
    track.clips.push(normalizedClip);
    track.clips.sort((a, b) => a.start - b.start);
    return normalizedClip;
  }

  function moveClip(animation, clipId, newStart) {
    const found = findClip(animation, clipId);
    if (!found) return false;
    const { track, clip } = found;
    const duration = clip.duration;
    const maxStart = Math.max(0, animation.duration - duration);
    const start = clampNumber(newStart, 0, maxStart, clip.start);
    const candidate = { ...clip, start };
    if (!canPlaceClipOnTrack(track, candidate, clipId)) return false;
    clip.start = start;
    track.clips.sort((a, b) => a.start - b.start);
    return true;
  }

  function extractClip(animation, clipId, options = {}) {
    const found = findClip(animation, clipId);
    if (!found) return null;
    const index = found.track.clips.findIndex((c) => c.id === clipId);
    if (index === -1) return null;
    const [clip] = found.track.clips.splice(index, 1);
    if (!options.keepEmptyTracks) {
      animation.tracks = removeEmptyTracks(animation.tracks);
    }
    return clip;
  }

  function moveClipToTrack(animation, clipId, targetTrackId, newStart, options = {}) {
    const found = findClip(animation, clipId);
    if (!found) return false;
    const { track: sourceTrack, clip } = found;
    const targetTrack = findTrack(animation, targetTrackId);
    if (!targetTrack) return false;

    const duration = clip.duration;
    const maxStart = Math.max(0, animation.duration - duration);
    const start = clampNumber(newStart ?? clip.start, 0, maxStart, clip.start);
    const candidate = { ...clip, start };

    if (sourceTrack.id === targetTrackId) {
      return moveClip(animation, clipId, start);
    }

    if (!canPlaceClipOnTrack(targetTrack, candidate)) return false;

    const index = sourceTrack.clips.findIndex((c) => c.id === clipId);
    sourceTrack.clips.splice(index, 1);
    clip.start = start;
    targetTrack.clips.push(clip);
    targetTrack.clips.sort((a, b) => a.start - b.start);
    if (!options.keepEmptyTracks) {
      animation.tracks = removeEmptyTracks(animation.tracks);
    }
    return true;
  }

  function moveClipToNewTrack(animation, clipId, newStart, options = {}) {
    const found = findClip(animation, clipId);
    if (!found) return false;
    const clip = extractClip(animation, clipId, options);
    if (!clip) return false;

    const duration = clip.duration;
    const maxStart = Math.max(0, animation.duration - duration);
    clip.start = clampNumber(newStart ?? found.clip.start, 0, maxStart, found.clip.start);
    addTrack(animation, clip);
    return true;
  }

  function resizeClip(animation, clipId, nextStart, nextDuration) {
    const found = findClip(animation, clipId);
    if (!found) return false;
    const { track, clip } = found;
    const duration = clampNumber(nextDuration, MIN_CLIP_DURATION, 1e6, clip.duration);
    const maxStart = Math.max(0, animation.duration - duration);
    const start = clampNumber(nextStart, 0, maxStart, clip.start);
    const candidate = { ...clip, start, duration };
    if (!canPlaceClipOnTrack(track, candidate, clipId)) return false;
    clip.start = start;
    clip.duration = duration;
    track.clips.sort((a, b) => a.start - b.start);
    return true;
  }

  function removeClip(animation, clipId) {
    for (const track of animation.tracks) {
      const index = track.clips.findIndex((c) => c.id === clipId);
      if (index === -1) continue;
      track.clips.splice(index, 1);
      animation.tracks = removeEmptyTracks(animation.tracks);
      return true;
    }
    return false;
  }

  function findTrackIndex(animation, trackId) {
    return (animation?.tracks || []).findIndex((t) => t.id === trackId);
  }

  function reorderTrack(animation, trackId, newIndex) {
    const tracks = animation?.tracks;
    if (!tracks?.length) return false;
    const oldIndex = findTrackIndex(animation, trackId);
    if (oldIndex === -1) return false;
    const nextIndex = Math.max(0, Math.min(tracks.length - 1, newIndex));
    if (oldIndex === nextIndex) return false;
    const [track] = tracks.splice(oldIndex, 1);
    tracks.splice(nextIndex, 0, track);
    return true;
  }

  function moveTrackToFront(animation, trackId) {
    const tracks = animation?.tracks || [];
    if (!tracks.length) return false;
    return reorderTrack(animation, trackId, tracks.length - 1);
  }

  function moveTrackToBack(animation, trackId) {
    return reorderTrack(animation, trackId, 0);
  }

  function moveTrackUp(animation, trackId) {
    const index = findTrackIndex(animation, trackId);
    if (index === -1 || index >= animation.tracks.length - 1) return false;
    return reorderTrack(animation, trackId, index + 1);
  }

  function moveTrackDown(animation, trackId) {
    const index = findTrackIndex(animation, trackId);
    if (index <= 0) return false;
    return reorderTrack(animation, trackId, index - 1);
  }

  function formatTime(seconds) {
    const s = clampNumber(seconds, 0, 1e6, 0);
    const whole = Math.floor(s);
    const frac = Math.round((s - whole) * 100);
    return `${whole}.${String(frac).padStart(2, "0")}s`;
  }

  function isClipVisibleAt(clip, globalTime) {
    return globalTime >= clip.start && globalTime < clip.start + clip.duration;
  }

  function sampleClipStatic(clip, localTime) {
    if (typeof AnimationInterp !== "undefined") {
      return AnimationInterp.sampleClip(clip, localTime);
    }
    const kfs = Array.isArray(clip?.keyframes) ? clip.keyframes : [];
    if (!kfs.length) return { ...DEFAULT_TRANSFORM };
    let chosen = kfs[0];
    for (const kf of kfs) {
      if (kf.time <= localTime) chosen = kf;
      else break;
    }
    return {
      x: chosen.x,
      y: chosen.y,
      w: chosen.w,
      h: chosen.h,
      rotation: chosen.rotation,
      opacity: chosen.opacity ?? 0,
    };
  }

  function snapKeyframeTime(time) {
    // 跟播放头：只量化到 1ms，避免 IEEE 浮点脏值；不做 0.1s 网格吸附
    const t = clampNumber(time, 0, 1e6, 0);
    return Math.round(t * 1000) / 1000;
  }

  function keyframeTimesMatch(a, b) {
    // 半毫秒内视为同一帧；绝不用旧的 ±0.05s 把远处帧合并掉
    return Math.abs(Number(a) - Number(b)) < KEYFRAME_SNAP_SEC * 0.5;
  }

  function clipLocalTime(clip, globalTime) {
    return globalTime - clip.start;
  }

  function isGlobalTimeInsideClip(clip, globalTime) {
    const local = clipLocalTime(clip, globalTime);
    return local >= 0 && local <= clip.duration;
  }

  function findKeyframeIndex(clip, localTime) {
    return (clip?.keyframes || []).findIndex((kf) => keyframeTimesMatch(kf.time, localTime));
  }

  function upsertKeyframe(clip, localTime, transform) {
    if (!clip) return null;
    const time = snapKeyframeTime(
      clampNumber(localTime, 0, clip.duration, 0),
    );
    const base = transform || sampleClipStatic(clip, time);
    const idx = findKeyframeIndex(clip, time);
    const existing = idx >= 0 ? clip.keyframes[idx] : null;
    const kf = normalizeKeyframe({ ...existing, ...base, time }, time);
    if (idx >= 0) {
      clip.keyframes[idx] = kf;
    } else {
      clip.keyframes.push(kf);
    }
    clip.keyframes.sort((a, b) => a.time - b.time);
    const newIdx = clip.keyframes.indexOf(kf);
    syncAdjacentSegmentCurves(clip.keyframes, newIdx, FULLSCREEN_SEGMENT_PROPS);
    return kf;
  }

  function removeKeyframe(clip, localTime) {
    if (!clip?.keyframes?.length) return false;
    // 允许删到 0 帧（与 UI 图层一致）
    const idx = findKeyframeIndex(clip, localTime);
    if (idx === -1) return false;
    clip.keyframes.splice(idx, 1);
    return true;
  }

  function moveKeyframe(clip, keyframeIndex, toTime) {
    const kfs = clip?.keyframes;
    if (!kfs || keyframeIndex < 0 || keyframeIndex >= kfs.length) return null;

    const current = kfs[keyframeIndex];
    const oldTime = current.time;
    const newTime = snapKeyframeTime(
      clampNumber(toTime, 0, clip.duration, current.time),
    );

    const hasConflict = kfs.some(
      (kf, i) => i !== keyframeIndex && keyframeTimesMatch(kf.time, newTime),
    );
    if (hasConflict) return null;

    const moved = normalizeKeyframe(
      {
        ...current,
        time: newTime,
      },
      newTime,
    );

    kfs.splice(keyframeIndex, 1);
    kfs.push(moved);
    kfs.sort((a, b) => a.time - b.time);

    const newIndex = kfs.indexOf(moved);
    if (newIndex > 0) {
      const prev = kfs[newIndex - 1];
      const oldSpan = oldTime - prev.time;
      const newSpan = moved.time - prev.time;
      scaleKeyframeOutgoingSegmentCurves(prev, newSpan, oldSpan);
      syncAdjacentSegmentCurves(kfs, newIndex - 1, FULLSCREEN_SEGMENT_PROPS);
    }
    if (newIndex < kfs.length - 1) {
      const next = kfs[newIndex + 1];
      const oldSpan = next.time - oldTime;
      const newSpan = next.time - moved.time;
      scaleKeyframeOutgoingSegmentCurves(moved, newSpan, oldSpan);
      syncAdjacentSegmentCurves(kfs, newIndex, FULLSCREEN_SEGMENT_PROPS);
    }

    return moved;
  }

  function transformToRect(transform) {
    return {
      x: clampNumber(transform?.x, -1e6, 1e6, DEFAULT_TRANSFORM.x),
      y: clampNumber(transform?.y, -1e6, 1e6, DEFAULT_TRANSFORM.y),
      w: clampNumber(transform?.w, 1, 1e6, DEFAULT_TRANSFORM.w),
      h: clampNumber(transform?.h, 1, 1e6, DEFAULT_TRANSFORM.h),
      rotation: normalizeRotation(transform?.rotation),
    };
  }

  function rectToTransform(rect) {
    return {
      x: clampNumber(rect?.x, -1e6, 1e6, DEFAULT_TRANSFORM.x),
      y: clampNumber(rect?.y, -1e6, 1e6, DEFAULT_TRANSFORM.y),
      w: clampNumber(rect?.w, 1, 1e6, DEFAULT_TRANSFORM.w),
      h: clampNumber(rect?.h, 1, 1e6, DEFAULT_TRANSFORM.h),
      rotation: normalizeRotation(rect?.rotation),
    };
  }

  function collectVisibleClips(animation, globalTime) {
    const items = [];
    (animation?.tracks || []).forEach((track, trackIndex) => {
      (track.clips || []).forEach((clip) => {
        if (!isClipVisibleAt(clip, globalTime)) return;
        items.push({
          track,
          trackIndex,
          clip,
          localTime: globalTime - clip.start,
        });
      });
    });
    return items;
  }

  function todayStr() {
    return new Date().toLocaleDateString("zh-CN");
  }

  function defaultIndex() {
    return { version: INDEX_VERSION, animations: [], activeAnimationId: null };
  }

  function normalizeIndexEntry(src) {
    const id = typeof src?.id === "string" && src.id ? src.id : newId();
    const now = todayStr();
    let kind = ANIMATION_KIND_FULLSCREEN;
    if (isSceneCameraKind(src?.kind)) kind = ANIMATION_KIND_SCENE_CAMERA;
    else if (isUiLayerKind(src?.kind)) kind = ANIMATION_KIND_UI_LAYER;
    const entry = {
      id,
      name: String(src?.name || "未命名动画").trim() || "未命名动画",
      kind,
      createdAt: typeof src?.createdAt === "string" ? src.createdAt : now,
      lastEdited: typeof src?.lastEdited === "string" ? src.lastEdited : now,
    };
    if (kind === ANIMATION_KIND_UI_LAYER) {
      entry.targetLayerId = String(src?.targetLayerId || "").trim();
      entry.targetScreenId = resolveUiLayerScreenId(src?.targetScreenId);
    }
    return entry;
  }

  function normalizeIndex(input) {
    if (!input || typeof input !== "object") return defaultIndex();
    const animations = Array.isArray(input.animations)
      ? input.animations.map(normalizeIndexEntry)
      : [];
    let activeAnimationId = typeof input.activeAnimationId === "string"
      ? input.activeAnimationId
      : null;
    if (activeAnimationId && !animations.some((item) => item.id === activeAnimationId)) {
      activeAnimationId = animations[0]?.id || null;
    }
    return { version: INDEX_VERSION, animations, activeAnimationId };
  }

  function defaultIndexEntry(name) {
    const now = todayStr();
    return normalizeIndexEntry({
      id: newId(),
      name,
      createdAt: now,
      lastEdited: now,
    });
  }

  function findIndexEntry(index, animId) {
    if (!animId) return null;
    return index?.animations?.find((item) => item.id === animId) || null;
  }

  function findIndexEntryByName(index, name) {
    const trimmed = String(name || "").trim();
    if (!trimmed) return null;
    return index?.animations?.find((item) => item.name === trimmed) || null;
  }

  function findSceneCameraAnimationEntry(index, name) {
    const trimmed = String(name || "").trim();
    if (!trimmed) return null;
    return (
      index?.animations?.find(
        (item) => item.kind === ANIMATION_KIND_SCENE_CAMERA && item.name === trimmed,
      ) || null
    );
  }

  function findUiAnimationEntry(index, layerId, name, screenId = DEFAULT_UI_LAYER_SCREEN_ID) {
    const layer = String(layerId || "").trim();
    const trimmed = String(name || "").trim();
    const sid = resolveUiLayerScreenId(screenId);
    if (!layer || !trimmed) return null;
    return (
      index?.animations?.find(
        (item) =>
          item.kind === ANIMATION_KIND_UI_LAYER &&
          item.targetLayerId === layer &&
          resolveUiLayerScreenId(item.targetScreenId) === sid &&
          item.name === trimmed,
      ) || null
    );
  }

  function listUiAnimatableLayers(ui, screenId = DEFAULT_UI_LAYER_SCREEN_ID) {
    const uiCore = getUICore();
    if (!uiCore) {
      return listUiAnimatableLayerIdsForScreen(screenId, ui).map((id) => ({ id, name: id }));
    }
    const sid = resolveUiLayerScreenId(screenId);
    const cfg = uiCore.normalizeUi(ui);
    return listUiAnimatableLayerIdsForScreen(sid, cfg).map((layerId) => ({
      id: layerId,
      name: uiCore.getLayerLabel(cfg, layerId, sid),
    }));
  }

  return {
    ANIMATION_VERSION,
    INDEX_VERSION,
    ANIMATION_KIND_FULLSCREEN,
    ANIMATION_KIND_UI_LAYER,
    ANIMATION_KIND_SCENE_CAMERA,
    SCENE_CAMERA_SEGMENT_PROPS,
    UI_SCRIPT_LAYER_IDS,
    UI_ANIMATABLE_LAYER_IDS,
    UI_ANIMATABLE_SCREEN_IDS,
    DEFAULT_UI_LAYER_SCREEN_ID,
    ANIMATIONS_DIR,
    INDEX_FILE,
    ANIMATION_FILE,
    DEFAULT_DURATION,
    DEFAULT_FPS,
    DEFAULT_CLIP_DURATION,
    MIN_CLIP_DURATION,
    KEYFRAME_SNAP_SEC,
    CANVAS_W,
    CANVAS_H,
    DEFAULT_TRANSFORM,
    DEFAULT_CLIP_BASE,
    newId,
    defaultAnimation,
    defaultUiLayerAnimation,
    defaultUiLayerKeyframe,
    getUiLayerLayoutBase,
    composeUiLayerAbsolute,
    decomposeUiLayerRelative,
    sampleUiLayerAnimationAbsolute,
    defaultIndex,
    defaultIndexEntry,
    normalizeIndex,
    normalizeIndexEntry,
    findIndexEntry,
    findIndexEntryByName,
    findUiAnimationEntry,
    findSceneCameraAnimationEntry,
    defaultSceneCameraAnimation,
    defaultSceneCameraKeyframe,
    defaultSceneCameraPose,
    normalizeSceneCameraPose,
    normalizeSceneCameraAnimation,
    normalizeSceneCameraKeyframe,
    applySceneCameraPoseToElement,
    rebaseSceneCameraAnimationFromPose,
    isSceneCameraKind,
    sampleSceneCameraAnimation,
    sampleSceneCameraKeyframes,
    upsertSceneCameraKeyframe,
    removeSceneCameraKeyframe,
    syncSceneCameraDurationEndKeyframe,
    findSceneCameraKeyframeIndex,
    listUiAnimatableLayers,
    listUiAnimatableScreens,
    listUiAnimatableLayerIdsForScreen,
    resolveUiLayerScreenId,
    isUiScriptLayerId,
    isUiLayerAnimatable,
    todayStr,
    normalizeAnimation,
    normalizeUiLayerAnimation,
    normalizeUiLayerKeyframe,
    getAnimationKind,
    isUiLayerKind,
    isUiAnimatableLayerId,
    sampleUiLayerAnimation,
    sampleUiLayerKeyframes,
    upsertUiLayerKeyframe,
    removeUiLayerKeyframe,
    syncUiLayerDurationEndKeyframe,
    findUiLayerKeyframeIndex,
    buildUiLayerInitialState,
    normalizeTrack,
    normalizeClip,
    normalizeKeyframe,
    createKeyframe,
    createClip,
    createImageClip,
    createTrack,
    findTrack,
    findClip,
    clipsOverlap,
    canPlaceClipOnTrack,
    addTrack,
    addClip,
    moveClip,
    moveClipToTrack,
    moveClipToNewTrack,
    resizeClip,
    removeClip,
    findTrackIndex,
    reorderTrack,
    moveTrackToFront,
    moveTrackToBack,
    moveTrackUp,
    moveTrackDown,
    removeEmptyTracks,
    isClipVisibleAt,
    sampleClipStatic,
    snapKeyframeTime,
    keyframeTimesMatch,
    clipLocalTime,
    isGlobalTimeInsideClip,
    findKeyframeIndex,
    upsertKeyframe,
    removeKeyframe,
    moveKeyframe,
    transformToRect,
    rectToTransform,
    collectVisibleClips,
    formatTime,
    normalizeRotation,
    FULLSCREEN_SEGMENT_PROPS,
    UI_LAYER_SEGMENT_PROPS,
    ANIM_CURVE_PARAM_BOUNDS,
    UI_LAYER_CURVE_PARAM_BOUNDS,
    getCurveParamBounds,
    transparencyToCssOpacity,
    cssOpacityToTransparency,
    hasSegmentCurve,
    normalizeSegmentCurve,
    syncSegmentCurveEndpoints,
    syncAdjacentSegmentCurves,
    findKeyframeSegment,
    findEditableKeyframeSegment,
    createDefaultSegmentCurve,
  };
});
