/**
 * 画面效果数据（浏览器 + Node 共用）
 *
 * 项目结构：
 * - screen-effects/index.json — 效果登记册
 * - screen-effects/<id>/effect.json — 单条效果模块数据
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.ScreenEffectCore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const EFFECT_VERSION = 3;

  function getCurveEval() {
    if (typeof CurveEval !== "undefined") return CurveEval;
    if (typeof module === "object" && module.exports) {
      try {
        // eslint-disable-next-line global-require, import/no-unresolved
        return require("./curve-eval.js");
      } catch (_) {
        return null;
      }
    }
    return null;
  }
  const INDEX_VERSION = 1;
  const SCREEN_EFFECTS_DIR = "screen-effects";
  const INDEX_FILE = "index.json";
  const EFFECT_FILE = "effect.json";

  const MODULE_GRADE = "grade";
  const MODULE_SHAKE = "shake";
  const MODULE_OVERLAY = "overlay";
  const MODULE_MATERIAL = "material";
  const MODULE_PARTICLE = "particle";
  const MODULE_POSTFX = "postfx";

  const POSTFX_PRESET_NONE = "none";
  const POSTFX_PRESET_FILM_GRAIN = "film_grain";
  const POSTFX_PRESET_CRT = "crt";
  const POSTFX_PRESET_GLITCH = "glitch";
  const POSTFX_PRESET_COMIC_HALFTONE = "comic_halftone";
  const POSTFX_PRESET_LUT_WARM = "lut_warm";
  const POSTFX_PRESET_TV_STATIC = "tv_static";
  const POSTFX_PRESET_BW_THRESHOLD = "bw_threshold";
  const POSTFX_PRESET_INVERT = "invert";
  const POSTFX_PRESET_PIXELATE = "pixelate";
  const POSTFX_PRESET_WARP = "warp";
  const POSTFX_PRESET_CAMCORDER = "camcorder";
  const POSTFX_PRESET_RECORDER = "recorder";
  const POSTFX_PRESET_ANIME_RED_BLACK = "anime_red_black";

  const POSTFX_LAYER_PRESET_IDS = [POSTFX_PRESET_ANIME_RED_BLACK];
  const POSTFX_HUD_PRESET_IDS = [POSTFX_PRESET_CAMCORDER, POSTFX_PRESET_RECORDER];

  const LAYER_POSTFX_FOREGROUND_IDS = ["sprite-layer", "scene-banner"];
  const LAYER_POSTFX_SYSTEM_BG_IMAGE_ID = "img_bg";

  const POSTFX_PRESET_IDS = [
    POSTFX_PRESET_NONE,
    POSTFX_PRESET_FILM_GRAIN,
    POSTFX_PRESET_CRT,
    POSTFX_PRESET_GLITCH,
    POSTFX_PRESET_COMIC_HALFTONE,
    POSTFX_PRESET_LUT_WARM,
    POSTFX_PRESET_TV_STATIC,
    POSTFX_PRESET_BW_THRESHOLD,
    POSTFX_PRESET_INVERT,
    POSTFX_PRESET_PIXELATE,
    POSTFX_PRESET_WARP,
    POSTFX_PRESET_CAMCORDER,
    POSTFX_PRESET_RECORDER,
    POSTFX_PRESET_ANIME_RED_BLACK,
  ];

  const SHAKE_PATTERN_NOISE = "noise";
  const SHAKE_PATTERN_SINE = "sine";

  const PARTICLE_SHAPE_POINT = "point";
  const PARTICLE_SHAPE_CIRCLE = "circle";
  const PARTICLE_SHAPE_RECT = "rect";
  const PARTICLE_SHAPE_EDGE = "edge";
  const PARTICLE_SHAPE_CONE = "cone";

  const PARTICLE_BLEND_NORMAL = "normal";
  const PARTICLE_BLEND_ADDITIVE = "additive";

  const MATERIAL_BLEND_NORMAL = "normal";
  const MATERIAL_BLEND_MULTIPLY = "multiply";
  const MATERIAL_BLEND_SCREEN = "screen";
  const MATERIAL_BLEND_OVERLAY = "overlay";
  const MATERIAL_BLEND_SOFT_LIGHT = "soft-light";
  const MATERIAL_BLEND_ADDITIVE = "additive";
  const MATERIAL_BLEND_IDS = [
    MATERIAL_BLEND_NORMAL,
    MATERIAL_BLEND_MULTIPLY,
    MATERIAL_BLEND_SCREEN,
    MATERIAL_BLEND_OVERLAY,
    MATERIAL_BLEND_SOFT_LIGHT,
    MATERIAL_BLEND_ADDITIVE,
  ];

  const MATERIAL_FIT_COVER = "cover";
  const MATERIAL_FIT_CONTAIN = "contain";
  const MATERIAL_FIT_STRETCH = "stretch";
  const MATERIAL_FIT_IDS = [MATERIAL_FIT_COVER, MATERIAL_FIT_CONTAIN, MATERIAL_FIT_STRETCH];

  /** 小数 EmissionRate 的发射模式：固定间隔 / 随机 */
  const EMISSION_MODE_EXACTING = "exacting";
  const EMISSION_MODE_RANDOM = "random";

  const DISTRIBUTION_MODE_CONSTANT = "constant";
  const DISTRIBUTION_MODE_RANDOM_CONSTANT = "randomConstant";
  const DISTRIBUTION_MODE_CURVE = "curve";
  const DISTRIBUTION_MODE_RANDOM_CURVE = "randomCurve";
  const DISTRIBUTION_CURVE_DURATION = 1;

  /** StartColor 四种模式 */
  const START_COLOR_MODE_COLOR = "color";
  const START_COLOR_MODE_RANDOM_COLOR = "randomColor";
  const START_COLOR_MODE_GRADIENT = "gradient";
  const START_COLOR_MODE_RANDOM_GRADIENT = "randomGradient";

  /** 粒子轴向模式（startSize 专用） */
  const START_SIZE_AXIS_ALL_IN_ONE = "allInOne";
  const START_SIZE_AXIS_SEPARATE = "separateAxes";

  /** UV Animation 图集播放模式 */
  const UV_ANIMATION_WHOLE_SHEET = "wholeSheet";
  const UV_ANIMATION_SINGLE_ROW = "singleRow";

  /** 粒子主模块分布参数字段 */
  const PARTICLE_DIST_SPECS = {
    startDelay: { min: 0, max: 60, defaultConst: 0, defaultMin: 0, defaultMax: 0 },
    startLifetime: { min: 0.05, max: 20, defaultConst: 3, defaultMin: 3, defaultMax: 8 },
    startSpeed: { min: 0, max: 200, defaultConst: 40, defaultMin: 40, defaultMax: 40 },
    startSize: { min: 0.5, max: 80, defaultConst: 6, defaultMin: 4, defaultMax: 8 },
    startSizeX: { min: 0.5, max: 80, defaultConst: 6, defaultMin: 4, defaultMax: 8 },
    startSizeY: { min: 0.5, max: 80, defaultConst: 6, defaultMin: 4, defaultMax: 8 },
    startRotation: { min: -360, max: 360, defaultConst: 0, defaultMin: 0, defaultMax: 0 },
    forceX: { min: -500, max: 500, defaultConst: 0, defaultMin: 0, defaultMax: 0 },
    forceY: { min: -500, max: 500, defaultConst: 0, defaultMin: 0, defaultMax: 0 },
    /** UV 帧进度（0 = 首帧，1 = 末帧） */
    frameOverTime: { min: 0, max: 1, defaultConst: 0, defaultMin: 0, defaultMax: 1 },
    /** UV 起始帧偏移（归一化 0..1） */
    startFrame: { min: 0, max: 1, defaultConst: 0, defaultMin: 0, defaultMax: 0 },
  };

  const LIFETIME_MODE_CONSTANT = DISTRIBUTION_MODE_CONSTANT;
  const LIFETIME_MODE_RANDOM_CONSTANT = DISTRIBUTION_MODE_RANDOM_CONSTANT;
  const LIFETIME_MODE_CURVE = DISTRIBUTION_MODE_CURVE;
  const LIFETIME_MODE_RANDOM_CURVE = DISTRIBUTION_MODE_RANDOM_CURVE;
  const LIFETIME_CURVE_DURATION = DISTRIBUTION_CURVE_DURATION;
  const LIFETIME_VALUE_MIN = PARTICLE_DIST_SPECS.startLifetime.min;
  const LIFETIME_VALUE_MAX = PARTICLE_DIST_SPECS.startLifetime.max;

  const MODULE_KIND_LABELS = {
    [MODULE_GRADE]: "调色",
    [MODULE_SHAKE]: "抖动",
    [MODULE_OVERLAY]: "遮罩",
    [MODULE_MATERIAL]: "材质贴图",
    [MODULE_PARTICLE]: "Particles",
    [MODULE_POSTFX]: "风格化",
  };

  const NEUTRAL_GRADE_PARAMS = {
    brightness: 1,
    contrast: 1,
    saturate: 1,
    hueRotate: 0,
    sepia: 0,
    grayscale: 0,
    invert: 0,
  };

  const NEUTRAL_GRADE_OVERLAY = {
    vignette: 0,
    tintColor: "#000000",
    tintOpacity: 0,
  };

  const NEUTRAL_POSTFX_PARAMS = {
    mix: 1,
    grain: 0.15,
    chromaticAberration: 0.003,
    scanlineIntensity: 0.08,
    glitchIntensity: 0.5,
    staticSparkle: 0,
    threshold: 0.5,
    pixelSize: 8,
    warpAmount: 0.5,
    warpSpeed: 1.2,
    warpScale: 8,
    warpDirection: 90,
    warpStyle: 0,
    halftoneScale: 4,
    warmLift: 0.5,
    hudEnabled: false,
    hudColor: "#ff0000",
    hudOpacity: 1,
    hudShowRec: true,
    hudShowFrame: true,
    fisheyeAmount: 0.42,
    lensRadius: 0.46,
    lensFeather: 0.018,
  };

  const NEUTRAL_LAYER_POSTFX_PARAMS = {
    mix: 1,
    foregroundColor: "#000000",
    backgroundColor: "#ff0000",
  };

  const CANVAS_W = typeof UICore !== "undefined" ? UICore.CANVAS_W : 1920;
  const CANVAS_H = typeof UICore !== "undefined" ? UICore.CANVAS_H : 1080;

  function newId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return `fx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
  }

  function clampNumber(value, min, max, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function todayStr() {
    return new Date().toLocaleDateString("zh-CN");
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

  function hexToRgb(hex) {
    const normalized = normalizeHexColor(hex, "#000000").slice(1);
    return {
      r: parseInt(normalized.slice(0, 2), 16),
      g: parseInt(normalized.slice(2, 4), 16),
      b: parseInt(normalized.slice(4, 6), 16),
    };
  }

  function rgbToHex(r, g, b) {
    const clamp = (n) => Math.min(255, Math.max(0, Math.round(n)));
    return `#${[clamp(r), clamp(g), clamp(b)].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
  }

  const CURVE_PARAM_BOUNDS = {
    grade: {
      brightness: { min: 0, max: 2, neutral: NEUTRAL_GRADE_PARAMS.brightness },
      contrast: { min: 0, max: 2, neutral: NEUTRAL_GRADE_PARAMS.contrast },
      saturate: { min: 0, max: 2, neutral: NEUTRAL_GRADE_PARAMS.saturate },
      hueRotate: { min: -180, max: 180, neutral: NEUTRAL_GRADE_PARAMS.hueRotate },
      sepia: { min: 0, max: 1, neutral: NEUTRAL_GRADE_PARAMS.sepia },
      grayscale: { min: 0, max: 1, neutral: NEUTRAL_GRADE_PARAMS.grayscale },
      invert: { min: 0, max: 1, neutral: NEUTRAL_GRADE_PARAMS.invert },
      "overlay.vignette": { min: 0, max: 1, neutral: NEUTRAL_GRADE_OVERLAY.vignette },
      "overlay.tintOpacity": { min: 0, max: 1, neutral: NEUTRAL_GRADE_OVERLAY.tintOpacity },
    },
    postfx: {
      mix: { min: 0, max: 1, neutral: 0 },
      grain: { min: 0, max: 1, neutral: 0 },
      chromaticAberration: { min: 0, max: 0.02, neutral: 0 },
      scanlineIntensity: { min: 0, max: 1, neutral: 0 },
      glitchIntensity: { min: 0, max: 1, neutral: 0 },
      staticSparkle: { min: 0, max: 1, neutral: 0 },
      threshold: { min: 0, max: 1, neutral: 0.5 },
      pixelSize: { min: 2, max: 64, neutral: 8 },
      warpAmount: { min: 0, max: 1, neutral: 0 },
      warpSpeed: { min: 0, max: 3, neutral: 0 },
      warpScale: { min: 2, max: 20, neutral: 8 },
      warpDirection: { min: 0, max: 360, neutral: 90 },
      warpStyle: { min: 0, max: 1, neutral: 0 },
      halftoneScale: { min: 1, max: 16, neutral: 4 },
      warmLift: { min: 0, max: 1, neutral: 0 },
      fisheyeAmount: { min: 0, max: 1, neutral: 0 },
      lensRadius: { min: 0.2, max: 0.6, neutral: 0.46 },
      lensFeather: { min: 0, max: 0.1, neutral: 0.018 },
      hudOpacity: { min: 0, max: 1, neutral: 1 },
    },
    shake: {
      amplitude: { min: 0, max: 80, neutral: 0 },
      frequency: { min: 1, max: 40, neutral: 16 },
      rotation: { min: 0, max: 5, neutral: 0 },
    },
    overlay: {
      peakOpacity: { min: 0, max: 1, neutral: 1 },
    },
    material: {
      opacity: { min: 0, max: 1, neutral: 1 },
      scale: { min: 0.1, max: 8, neutral: 1 },
    },
  };

  function defaultGradeModule() {
    return {
      enabled: false,
      duration: 0,
      params: { ...NEUTRAL_GRADE_PARAMS },
      overlay: { ...NEUTRAL_GRADE_OVERLAY },
      paramCurves: {},
    };
  }

  function defaultShakeModule() {
    return {
      enabled: false,
      amplitude: 10,
      frequency: 16,
      rotation: 0,
      pattern: SHAKE_PATTERN_NOISE,
      duration: 0,
      decay: 0.9,
      paramCurves: {},
    };
  }

  function defaultOverlayModule() {
    return {
      enabled: false,
      duration: 0,
      color: "#ffffff",
      peakOpacity: 1,
      fadeIn: 0.05,
      fadeOut: 0.3,
      hold: 0,
      paramCurves: {},
    };
  }

  function defaultMaterialModule() {
    return {
      enabled: false,
      duration: 0,
      texture: "",
      blendMode: MATERIAL_BLEND_MULTIPLY,
      opacity: 1,
      scale: 1,
      fit: MATERIAL_FIT_COVER,
      levels: defaultMaterialLevels(),
      blendIf: defaultMaterialBlendIf(),
      paramCurves: {},
    };
  }

  function defaultMaterialLevels() {
    return {
      inBlack: 0,
      inGamma: 1,
      inWhite: 255,
      outBlack: 0,
      outWhite: 255,
    };
  }

  /** 本图层混合颜色带（PS Blend If · This Layer） */
  function defaultMaterialBlendIf() {
    return {
      thisBlackMin: 0,
      thisBlackMax: 0,
      thisWhiteMin: 255,
      thisWhiteMax: 255,
    };
  }

  function defaultPostfxModule() {
    return {
      enabled: false,
      duration: 0,
      preset: POSTFX_PRESET_NONE,
      params: { ...NEUTRAL_POSTFX_PARAMS },
      paramCurves: {},
    };
  }

  function defaultMinMax(value) {
    return { min: value, max: value };
  }

  function defaultColorStops() {
    return [
      { t: 0, color: "#ffffff", alpha: 0 },
      { t: 0.1, color: "#ffffff", alpha: 1 },
      { t: 1, color: "#ffffff", alpha: 0 },
    ];
  }

  /** StartColor 渐变默认：两端同色，用于 Gradient / RandomGradient */
  function defaultStartColorGradientStops() {
    return [
      { t: 0, color: "#ffffff", alpha: 1 },
      { t: 1, color: "#ffffff", alpha: 1 },
    ];
  }

  function defaultParticleColorSlot(color = "#ffffff", alpha = 1) {
    return {
      color: normalizeHexColor(color, "#ffffff"),
      alpha: clampNumber(alpha, 0, 1, 1),
    };
  }

  function defaultParticleStartColor() {
    return {
      mode: START_COLOR_MODE_COLOR,
      color: defaultParticleColorSlot("#ffffff", 1),
      colorMin: defaultParticleColorSlot("#ffffff", 0.6),
      colorMax: defaultParticleColorSlot("#ffffff", 1),
      gradient: defaultStartColorGradientStops(),
      gradientMin: defaultStartColorGradientStops(),
      gradientMax: defaultStartColorGradientStops(),
    };
  }

  function normalizeStartColorMode(mode) {
    const allowed = [
      START_COLOR_MODE_COLOR,
      START_COLOR_MODE_RANDOM_COLOR,
      START_COLOR_MODE_GRADIENT,
      START_COLOR_MODE_RANDOM_GRADIENT,
    ];
    return allowed.includes(mode) ? mode : START_COLOR_MODE_COLOR;
  }

  function normalizeParticleColorSlot(src, fallback) {
    const defaults = fallback || defaultParticleColorSlot();
    const input = src && typeof src === "object" ? src : {};
    return {
      color: normalizeHexColor(input.color, defaults.color),
      alpha: clampNumber(input.alpha, 0, 1, defaults.alpha),
    };
  }

  function normalizeParticleStartColor(src, fallback) {
    const defaults = fallback || defaultParticleStartColor();
    const input = src && typeof src === "object" ? src : {};
    return {
      mode: normalizeStartColorMode(input.mode ?? defaults.mode),
      color: normalizeParticleColorSlot(input.color, defaults.color),
      colorMin: normalizeParticleColorSlot(input.colorMin, defaults.colorMin),
      colorMax: normalizeParticleColorSlot(input.colorMax, defaults.colorMax),
      gradient: normalizeColorStops(input.gradient ?? defaults.gradient),
      gradientMin: normalizeColorStops(input.gradientMin ?? defaults.gradientMin),
      gradientMax: normalizeColorStops(input.gradientMax ?? defaults.gradientMax),
    };
  }

  function lerpParticleColorSlot(a, b, t) {
    const slotA = normalizeParticleColorSlot(a);
    const slotB = normalizeParticleColorSlot(b);
    const mix = clampNumber(t, 0, 1, 0);
    const ar = hexToRgb(slotA.color);
    const br = hexToRgb(slotB.color);
    return {
      color: rgbToHex(
        lerp(ar.r, br.r, mix),
        lerp(ar.g, br.g, mix),
        lerp(ar.b, br.b, mix),
      ),
      alpha: lerp(slotA.alpha, slotB.alpha, mix),
    };
  }

  /** 采样粒子初始颜色（生成时调用一次） */
  function sampleStartColor(startColor) {
    const cfg = normalizeParticleStartColor(startColor);
    if (cfg.mode === START_COLOR_MODE_COLOR) {
      return { ...cfg.color };
    }
    if (cfg.mode === START_COLOR_MODE_RANDOM_COLOR) {
      return lerpParticleColorSlot(cfg.colorMin, cfg.colorMax, Math.random());
    }
    if (cfg.mode === START_COLOR_MODE_GRADIENT) {
      const sampled = evaluateColorStops(cfg.gradient, Math.random());
      return { color: sampled.color, alpha: sampled.alpha };
    }
    const t = Math.random();
    const minSample = evaluateColorStops(cfg.gradientMin, t);
    const maxSample = evaluateColorStops(cfg.gradientMax, t);
    return lerpParticleColorSlot(minSample, maxSample, Math.random());
  }

  function defaultSizeCurve() {
    return [
      { t: 0, v: 1 },
      { t: 1, v: 1 },
    ];
  }

  /** Rotation over lifetime 默认曲线：全生命周期无额外旋转偏移（单位：度） */
  function defaultRotationCurve() {
    return [
      { t: 0, v: 0 },
      { t: 1, v: 0 },
    ];
  }

  function defaultParticleTransform() {
    return {
      position: { x: CANVAS_W / 2, y: 0 },
      rotation: 0,
      scale: { x: 1, y: 1 },
    };
  }

  function normalizeParticleTransform(src, fallback) {
    const defaults = fallback || defaultParticleTransform();
    return {
      position: normalizeVec2(src?.position, defaults.position.x, defaults.position.y),
      rotation: clampNumber(src?.rotation, -360, 360, defaults.rotation),
      scale: {
        x: clampNumber(src?.scale?.x, 0.01, 100, defaults.scale.x),
        y: clampNumber(src?.scale?.y, 0.01, 100, defaults.scale.y),
      },
    };
  }

  /** 将发射器局部坐标变换到画布世界坐标 */
  function applyParticleTransformPoint(localX, localY, transform) {
    const t = normalizeParticleTransform(transform);
    const sx = localX * t.scale.x;
    const sy = localY * t.scale.y;
    const rad = (t.rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    return {
      x: sx * cos - sy * sin + t.position.x,
      y: sx * sin + sy * cos + t.position.y,
    };
  }

  /** 将局部速度方向/大小变换到世界空间 */
  function applyParticleTransformVector(vx, vy, transform) {
    const t = normalizeParticleTransform(transform);
    const sx = vx * t.scale.x;
    const sy = vy * t.scale.y;
    const rad = (t.rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    return {
      vx: sx * cos - sy * sin,
      vy: sx * sin + sy * cos,
    };
  }

  function defaultParticleEmitterMain() {
    return {
      duration: 0,
      looping: true,
      startDelay: defaultParticleDistribution("startDelay"),
      startLifetime: defaultParticleDistribution("startLifetime"),
      startSpeed: defaultParticleDistribution("startSpeed"),
      startSize: defaultParticleStartSize(),
      startRotation: defaultParticleDistribution("startRotation"),
      startColor: defaultParticleStartColor(),
      maxParticles: 500,
      gravity: { x: 0, y: 0 },
    };
  }

  function defaultParticleEmitter(overrides = {}) {
    const index = Number(overrides.index) || 1;
    return {
      id: overrides.id || newId(),
      name: overrides.name || `Emitter ${index}`,
      enabled: overrides.enabled !== false,
      transform: defaultParticleTransform(),
      main: defaultParticleEmitterMain(),
      emission: defaultParticleEmission(),
      shape: {
        type: PARTICLE_SHAPE_RECT,
        position: { x: 0, y: 0 },
        size: { w: CANVAS_W, h: 0 },
        radius: 100,
        angle: 90,
        arc: 360,
      },
      velocityOverLifetime: {
        enabled: false,
        linear: { x: 0, y: 0 },
      },
      forceOverLifetime: defaultForceOverLifetime(),
      noise: defaultParticleNoise(),
    };
  }

  /** Force over lifetime 默认值：X/Y 各为分布，按粒子寿命采样为加速度 */
  function defaultForceOverLifetime() {
    return {
      enabled: false,
      x: defaultParticleDistribution("forceX"),
      y: defaultParticleDistribution("forceY"),
    };
  }

  function normalizeForceOverLifetime(src, fallback) {
    const defaults = fallback || defaultForceOverLifetime();
    const input = src && typeof src === "object" ? src : {};
    return {
      enabled: !!input.enabled,
      x: normalizeParticleDistribution(input.x, "forceX"),
      y: normalizeParticleDistribution(input.y, "forceY"),
    };
  }

  /** Noise 模块默认值：基于位置的湍流扰动粒子速度 */
  function defaultParticleNoise() {
    return {
      enabled: false,
      strength: 15,
      frequency: 0.02,
      scrollSpeed: 1,
    };
  }

  function normalizeParticleNoise(src, fallback) {
    const defaults = fallback || defaultParticleNoise();
    const input = src && typeof src === "object" ? src : {};
    return {
      enabled: !!input.enabled,
      strength: clampNumber(input.strength, 0, 500, defaults.strength),
      frequency: clampNumber(input.frequency, 0.0001, 1, defaults.frequency),
      scrollSpeed: clampNumber(input.scrollSpeed, 0, 50, defaults.scrollSpeed),
    };
  }

  function normalizeParticleEmitterMain(src, fallback) {
    const defaults = fallback || defaultParticleEmitterMain();
    const main = src && typeof src === "object" ? src : {};
    return {
      duration: clampNumber(main.duration, 0, 600, defaults.duration),
      looping: main.looping !== false,
      startDelay: normalizeParticleDistribution(main.startDelay, "startDelay"),
      startLifetime: normalizeParticleDistribution(main.startLifetime, "startLifetime"),
      startSpeed: normalizeParticleDistribution(main.startSpeed, "startSpeed"),
      startSize: normalizeParticleStartSize(main.startSize, defaults.startSize),
      startRotation: normalizeParticleDistribution(main.startRotation, "startRotation"),
      startColor: normalizeParticleStartColor(main.startColor, defaults.startColor),
      maxParticles: Math.round(clampNumber(main.maxParticles, 1, 5000, defaults.maxParticles)),
      gravity: normalizeVec2(main.gravity, defaults.gravity.x, defaults.gravity.y),
    };
  }

  function normalizeParticleEmitter(src, index = 1) {
    const defaults = defaultParticleEmitter({ index });
    const input = src && typeof src === "object" ? src : {};
    const main = input.main && typeof input.main === "object" ? input.main : {};
    const emission = input.emission && typeof input.emission === "object" ? input.emission : {};
    const shape = input.shape && typeof input.shape === "object" ? input.shape : {};
    const velocity = input.velocityOverLifetime && typeof input.velocityOverLifetime === "object"
      ? input.velocityOverLifetime
      : {};

    return {
      id: String(input.id || defaults.id).trim() || defaults.id,
      name: String(input.name || defaults.name).trim() || defaults.name,
      enabled: input.enabled !== false,
      transform: normalizeParticleTransform(input.transform, defaults.transform),
      main: normalizeParticleEmitterMain(main, defaults.main),
      emission: normalizeParticleEmission(emission, defaults.emission),
      shape: {
        type: normalizeParticleShapeType(shape.type),
        position: normalizeVec2(shape.position, defaults.shape.position.x, defaults.shape.position.y),
        size: {
          w: clampNumber(shape.size?.w, 0, CANVAS_W * 2, defaults.shape.size.w),
          h: clampNumber(shape.size?.h, 0, CANVAS_H * 2, defaults.shape.size.h),
        },
        radius: clampNumber(shape.radius, 0, CANVAS_W, defaults.shape.radius),
        angle: clampNumber(shape.angle, -360, 360, defaults.shape.angle),
        arc: clampNumber(shape.arc, 0, 360, defaults.shape.arc),
      },
      velocityOverLifetime: {
        enabled: !!velocity.enabled,
        linear: normalizeVec2(velocity.linear, 0, 0),
      },
      forceOverLifetime: normalizeForceOverLifetime(input.forceOverLifetime, defaults.forceOverLifetime),
      noise: normalizeParticleNoise(input.noise, defaults.noise),
    };
  }

  function normalizeParticleEmitters(src) {
    // emitters 数组顺序 = 绘制层级：靠前项在后景，靠后项在前景
    if (!Array.isArray(src) || !src.length) {
      return [defaultParticleEmitter({ index: 1 })];
    }
    return src.map((item, index) => normalizeParticleEmitter(item, index + 1));
  }

  function getActiveParticleEmitter(module, emitterId) {
    const normalized = normalizeParticleModule(module);
    const id = String(emitterId || normalized.activeEmitterId || "").trim();
    return normalized.emitters.find((item) => item.id === id) || normalized.emitters[0] || null;
  }

  function getParticlePoolCapacity(module) {
    const normalized = normalizeParticleModule(module);
    const total = normalized.emitters.reduce((sum, emitter) => sum + emitter.main.maxParticles, 0);
    return Math.max(1, total);
  }

  function defaultParticleModule() {
    const emitter = defaultParticleEmitter({ index: 1 });
    return {
      enabled: false,
      activeEmitterId: emitter.id,
      emitters: [emitter],
      colorOverLifetime: {
        enabled: true,
        stops: defaultColorStops(),
      },
      sizeOverLifetime: {
        enabled: false,
        curve: defaultSizeCurve(),
      },
      rotationOverLifetime: {
        enabled: false,
        curve: defaultRotationCurve(),
      },
      uvAnimation: defaultUvAnimation(),
      trails: defaultTrails(),
      renderer: defaultParticleRenderer(),
    };
  }

  function defaultModules() {
    return {
      grade: defaultGradeModule(),
      shake: defaultShakeModule(),
      overlay: defaultOverlayModule(),
      material: defaultMaterialModule(),
      particle: defaultParticleModule(),
      postfx: defaultPostfxModule(),
    };
  }

  function defaultEffect() {
    return {
      version: EFFECT_VERSION,
      modules: defaultModules(),
      scope: { affectsUi: false },
    };
  }

  function normalizeGradeParams(src) {
    return {
      brightness: clampNumber(src?.brightness, 0, 4, NEUTRAL_GRADE_PARAMS.brightness),
      contrast: clampNumber(src?.contrast, 0, 4, NEUTRAL_GRADE_PARAMS.contrast),
      saturate: clampNumber(src?.saturate, 0, 4, NEUTRAL_GRADE_PARAMS.saturate),
      hueRotate: clampNumber(src?.hueRotate, -180, 180, NEUTRAL_GRADE_PARAMS.hueRotate),
      sepia: clampNumber(src?.sepia, 0, 1, NEUTRAL_GRADE_PARAMS.sepia),
      grayscale: clampNumber(src?.grayscale, 0, 1, NEUTRAL_GRADE_PARAMS.grayscale),
      invert: clampNumber(src?.invert, 0, 1, NEUTRAL_GRADE_PARAMS.invert),
    };
  }

  function normalizeGradeOverlay(src) {
    return {
      vignette: clampNumber(src?.vignette, 0, 1, NEUTRAL_GRADE_OVERLAY.vignette),
      tintColor: normalizeHexColor(src?.tintColor, NEUTRAL_GRADE_OVERLAY.tintColor),
      tintOpacity: clampNumber(src?.tintOpacity, 0, 1, NEUTRAL_GRADE_OVERLAY.tintOpacity),
    };
  }

  function normalizeParamCurveEntry(src, bounds = {}, duration = 0) {
    const evalApi = getCurveEval();
    if (!evalApi) {
      return { min: bounds.min ?? 0, max: bounds.max ?? 1, keys: [] };
    }
    return evalApi.normalizeParamCurve(src, {
      min: bounds.min,
      max: bounds.max,
      duration,
      startValue: bounds.neutral ?? bounds.min ?? 0,
      endValue: bounds.neutral ?? bounds.max ?? 1,
    });
  }

  function normalizeParamCurves(src, moduleKind, duration = 0) {
    const input = src && typeof src === "object" ? src : {};
    const boundsMap = CURVE_PARAM_BOUNDS[moduleKind] || {};
    const out = {};
    for (const [path, bounds] of Object.entries(boundsMap)) {
      if (input[path] == null) continue;
      out[path] = normalizeParamCurveEntry(input[path], bounds, duration);
    }
    return out;
  }

  function getModuleAnimationDuration(module, moduleKind) {
    if (moduleKind === MODULE_SHAKE) {
      return clampNumber(module?.duration, 0, 600, 0);
    }
    return clampNumber(module?.duration, 0, 600, 0);
  }

  function getStaticValueByPath(module, path) {
    if (path.startsWith("overlay.")) {
      const key = path.slice("overlay.".length);
      return module?.overlay?.[key];
    }
    if (module?.params && Object.prototype.hasOwnProperty.call(module.params, path)) {
      return module.params[path];
    }
    return module?.[path];
  }

  function setStaticValueByPath(module, path, value) {
    if (path.startsWith("overlay.")) {
      const key = path.slice("overlay.".length);
      if (!module.overlay) module.overlay = {};
      module.overlay[key] = value;
      return;
    }
    if (module.params && path in module.params) {
      module.params[path] = value;
      return;
    }
    module[path] = value;
  }

  function resolveAnimatedScalar(path, staticValue, curve, elapsedSec, duration, neutral) {
    const evalApi = getCurveEval();
    if (duration > 0 && curve && evalApi?.hasActiveCurve(curve)) {
      return evalApi.evaluateParamCurve(curve, elapsedSec);
    }
    if (staticValue != null && Number.isFinite(Number(staticValue))) {
      return Number(staticValue);
    }
    return neutral;
  }

  function normalizeGradeModule(src) {
    const duration = clampNumber(src?.duration, 0, 600, 0);
    return {
      enabled: !!src?.enabled,
      duration,
      params: normalizeGradeParams(src?.params),
      overlay: normalizeGradeOverlay(src?.overlay),
      paramCurves: normalizeParamCurves(src?.paramCurves, MODULE_GRADE, duration),
    };
  }

  function normalizeShakeModule(src) {
    const pattern = String(src?.pattern || SHAKE_PATTERN_NOISE).trim();
    const duration = clampNumber(src?.duration, 0, 600, 0);
    return {
      enabled: !!src?.enabled,
      amplitude: clampNumber(src?.amplitude, 0, 200, 10),
      frequency: clampNumber(src?.frequency, 0.1, 60, 16),
      rotation: clampNumber(src?.rotation, 0, 15, 0),
      pattern: pattern === SHAKE_PATTERN_SINE ? SHAKE_PATTERN_SINE : SHAKE_PATTERN_NOISE,
      duration,
      decay: clampNumber(src?.decay, 0, 1, 0.9),
      paramCurves: normalizeParamCurves(src?.paramCurves, MODULE_SHAKE, duration),
    };
  }

  function normalizeOverlayModule(src) {
    const duration = clampNumber(src?.duration, 0, 600, 0);
    return {
      enabled: !!src?.enabled,
      duration,
      color: normalizeHexColor(src?.color, "#ffffff"),
      peakOpacity: clampNumber(src?.peakOpacity, 0, 1, 1),
      fadeIn: clampNumber(src?.fadeIn, 0, 60, 0.05),
      fadeOut: clampNumber(src?.fadeOut, 0, 60, 0.3),
      hold: clampNumber(src?.hold, 0, 60, 0),
      paramCurves: normalizeParamCurves(src?.paramCurves, MODULE_OVERLAY, duration),
    };
  }

  function normalizeMaterialBlendMode(value) {
    const raw = String(value || MATERIAL_BLEND_MULTIPLY).trim();
    return MATERIAL_BLEND_IDS.includes(raw) ? raw : MATERIAL_BLEND_MULTIPLY;
  }

  function normalizeMaterialFit(value) {
    const raw = String(value || MATERIAL_FIT_COVER).trim();
    return MATERIAL_FIT_IDS.includes(raw) ? raw : MATERIAL_FIT_COVER;
  }

  function normalizeMaterialLevels(src) {
    const defaults = defaultMaterialLevels();
    let inBlack = Math.round(clampNumber(src?.inBlack, 0, 254, defaults.inBlack));
    let inWhite = Math.round(clampNumber(src?.inWhite, 1, 255, defaults.inWhite));
    if (inWhite <= inBlack) inWhite = Math.min(255, inBlack + 1);
    return {
      inBlack,
      inGamma: clampNumber(src?.inGamma, 0.1, 9.99, defaults.inGamma),
      inWhite,
      outBlack: Math.round(clampNumber(src?.outBlack, 0, 255, defaults.outBlack)),
      outWhite: Math.round(clampNumber(src?.outWhite, 0, 255, defaults.outWhite)),
    };
  }

  function isNeutralMaterialLevels(levels) {
    const n = normalizeMaterialLevels(levels);
    return n.inBlack === 0
      && n.inWhite === 255
      && Math.abs(n.inGamma - 1) < 1e-4
      && n.outBlack === 0
      && n.outWhite === 255;
  }

  function materialLevelsCacheKey(levels) {
    const n = normalizeMaterialLevels(levels);
    return `${n.inBlack},${n.inGamma.toFixed(3)},${n.inWhite},${n.outBlack},${n.outWhite}`;
  }

  function normalizeMaterialBlendIf(src) {
    const defaults = defaultMaterialBlendIf();
    let thisBlackMin = Math.round(clampNumber(src?.thisBlackMin, 0, 255, defaults.thisBlackMin));
    let thisBlackMax = Math.round(clampNumber(src?.thisBlackMax, 0, 255, defaults.thisBlackMax));
    let thisWhiteMin = Math.round(clampNumber(src?.thisWhiteMin, 0, 255, defaults.thisWhiteMin));
    let thisWhiteMax = Math.round(clampNumber(src?.thisWhiteMax, 0, 255, defaults.thisWhiteMax));
    if (thisBlackMax < thisBlackMin) thisBlackMax = thisBlackMin;
    if (thisWhiteMax < thisWhiteMin) thisWhiteMax = thisWhiteMin;
    if (thisWhiteMin < thisBlackMax) {
      const mid = Math.round((thisBlackMax + thisWhiteMin) / 2);
      thisBlackMax = mid;
      thisWhiteMin = mid;
    }
    return { thisBlackMin, thisBlackMax, thisWhiteMin, thisWhiteMax };
  }

  function isNeutralMaterialBlendIf(blendIf) {
    const n = normalizeMaterialBlendIf(blendIf);
    return n.thisBlackMin === 0
      && n.thisBlackMax === 0
      && n.thisWhiteMin === 255
      && n.thisWhiteMax === 255;
  }

  function materialBlendIfCacheKey(blendIf) {
    const n = normalizeMaterialBlendIf(blendIf);
    return `${n.thisBlackMin},${n.thisBlackMax},${n.thisWhiteMin},${n.thisWhiteMax}`;
  }

  /** 按本图层亮度返回混合权重 0..1（与 PS This Layer 一致） */
  function materialBlendIfFactor(luma, blendIf) {
    const cfg = normalizeMaterialBlendIf(blendIf);
    const v = luma < 0 ? 0 : luma > 255 ? 255 : luma;
    if (v < cfg.thisBlackMin) return 0;
    if (v < cfg.thisBlackMax) {
      return (v - cfg.thisBlackMin) / Math.max(1e-6, cfg.thisBlackMax - cfg.thisBlackMin);
    }
    if (v <= cfg.thisWhiteMin) return 1;
    if (v < cfg.thisWhiteMax) {
      return (cfg.thisWhiteMax - v) / Math.max(1e-6, cfg.thisWhiteMax - cfg.thisWhiteMin);
    }
    return 0;
  }

  /** 输入中间调滑块位置（黑白之间 0..1）↔ 伽马；与 PS 一致：伽马↑滑块← */
  function materialGammaToInputPos(gamma) {
    const g = clampNumber(gamma, 0.1, 9.99, 1);
    return Math.min(0.99, Math.max(0.01, Math.pow(0.5, g)));
  }

  function materialInputPosToGamma(pos) {
    const t = clampNumber(pos, 0.01, 0.99, 0.5);
    const g = Math.log(t) / Math.log(0.5);
    return clampNumber(g, 0.1, 9.99, 1);
  }

  function buildMaterialLevelsLut(levels) {
    const cfg = normalizeMaterialLevels(levels);
    const lut = new Uint8Array(256);
    const range = Math.max(1e-6, cfg.inWhite - cfg.inBlack);
    const invGamma = 1 / Math.max(1e-6, cfg.inGamma);
    const outRange = cfg.outWhite - cfg.outBlack;
    for (let i = 0; i < 256; i++) {
      let n = (i - cfg.inBlack) / range;
      if (n < 0) n = 0;
      else if (n > 1) n = 1;
      n = Math.pow(n, invGamma);
      const out = cfg.outBlack + n * outRange;
      lut[i] = Math.round(out < 0 ? 0 : out > 255 ? 255 : out);
    }
    return lut;
  }

  function applyMaterialLevelsToImageData(imageData, levels) {
    if (!imageData?.data || isNeutralMaterialLevels(levels)) return imageData;
    const lut = buildMaterialLevelsLut(levels);
    const data = imageData.data;
    for (let i = 0; i < data.length; i += 4) {
      data[i] = lut[data[i]];
      data[i + 1] = lut[data[i + 1]];
      data[i + 2] = lut[data[i + 2]];
    }
    return imageData;
  }

  /** 色阶 + 本图层混合颜色带（先 levels 再按亮度调制 alpha） */
  function applyMaterialPixelAdjustments(imageData, levels, blendIf) {
    if (!imageData?.data) return imageData;
    const needLevels = levels && !isNeutralMaterialLevels(levels);
    const needBlendIf = blendIf && !isNeutralMaterialBlendIf(blendIf);
    if (!needLevels && !needBlendIf) return imageData;

    const lut = needLevels ? buildMaterialLevelsLut(levels) : null;
    const bif = needBlendIf ? normalizeMaterialBlendIf(blendIf) : null;
    const data = imageData.data;
    for (let i = 0; i < data.length; i += 4) {
      let r = data[i];
      let g = data[i + 1];
      let b = data[i + 2];
      let a = data[i + 3];
      if (lut) {
        r = lut[r];
        g = lut[g];
        b = lut[b];
      }
      if (bif) {
        const y = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
        a = Math.round(a * materialBlendIfFactor(y, bif));
      }
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = a;
    }
    return imageData;
  }

  /** 采样灰度直方图（256 bins），大图自动降采样 */
  function computeGrayscaleHistogram(image, maxSide = 512) {
    const hist = new Uint32Array(256);
    if (!image) return hist;
    const iw = Number(image.naturalWidth || image.width) || 0;
    const ih = Number(image.naturalHeight || image.height) || 0;
    if (iw <= 0 || ih <= 0) return hist;
    const scale = Math.min(1, maxSide / Math.max(iw, ih));
    const w = Math.max(1, Math.round(iw * scale));
    const h = Math.max(1, Math.round(ih * scale));
    const canvas = typeof document !== "undefined"
      ? document.createElement("canvas")
      : null;
    if (!canvas) return hist;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return hist;
    try {
      ctx.drawImage(image, 0, 0, w, h);
      const { data } = ctx.getImageData(0, 0, w, h);
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 8) continue;
        const y = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
        hist[y < 0 ? 0 : y > 255 ? 255 : y] += 1;
      }
    } catch (_) {
      /* tainted */
    }
    return hist;
  }

  function normalizeMaterialModule(src) {
    const duration = clampNumber(src?.duration, 0, 600, 0);
    return {
      enabled: !!src?.enabled,
      duration,
      texture: String(src?.texture || "").trim(),
      blendMode: normalizeMaterialBlendMode(src?.blendMode),
      opacity: clampNumber(src?.opacity, 0, 1, 1),
      scale: clampNumber(src?.scale, 0.1, 8, 1),
      fit: normalizeMaterialFit(src?.fit),
      levels: normalizeMaterialLevels(src?.levels),
      blendIf: normalizeMaterialBlendIf(src?.blendIf),
      paramCurves: normalizeParamCurves(src?.paramCurves, MODULE_MATERIAL, duration),
    };
  }

  /** CSS mix-blend-mode；additive 映射为 plus-lighter（不支持时由调用方回退） */
  function materialBlendToCssMixBlendMode(blendMode) {
    const mode = normalizeMaterialBlendMode(blendMode);
    if (mode === MATERIAL_BLEND_ADDITIVE) return "plus-lighter";
    return mode;
  }

  function drawMaterialTexture(ctx, image, canvasW, canvasH, fit = MATERIAL_FIT_COVER, levels = null, scale = 1, blendIf = null) {
    if (!ctx || !image) return;
    const mode = normalizeMaterialFit(fit);
    const zoom = clampNumber(scale, 0.1, 8, 1);
    const iw = Number(image.naturalWidth || image.width) || 0;
    const ih = Number(image.naturalHeight || image.height) || 0;
    if (iw <= 0 || ih <= 0) return;

    let cellW;
    let cellH;
    if (mode === MATERIAL_FIT_STRETCH) {
      cellW = canvasW * zoom;
      cellH = canvasH * zoom;
    } else {
      const base = mode === MATERIAL_FIT_CONTAIN
        ? Math.min(canvasW / iw, canvasH / ih)
        : Math.max(canvasW / iw, canvasH / ih);
      cellW = iw * base * zoom;
      cellH = ih * base * zoom;
    }

    const pw = Math.max(1, Math.round(cellW));
    const ph = Math.max(1, Math.round(cellH));
    const coversCanvas = pw >= canvasW && ph >= canvasH;

    if (coversCanvas || typeof document === "undefined") {
      const dx = (canvasW - cellW) / 2;
      const dy = (canvasH - cellH) / 2;
      ctx.drawImage(image, dx, dy, cellW, cellH);
    } else {
      // 缩小时平铺填满画面，避免边缘空洞
      const off = document.createElement("canvas");
      off.width = pw;
      off.height = ph;
      const octx = off.getContext("2d");
      if (!octx) {
        const dx = (canvasW - cellW) / 2;
        const dy = (canvasH - cellH) / 2;
        ctx.drawImage(image, dx, dy, cellW, cellH);
      } else {
        octx.drawImage(image, 0, 0, pw, ph);
        const pattern = ctx.createPattern(off, "repeat");
        if (!pattern) {
          const dx = (canvasW - cellW) / 2;
          const dy = (canvasH - cellH) / 2;
          ctx.drawImage(image, dx, dy, cellW, cellH);
        } else {
          const ox = (canvasW - pw) / 2;
          const oy = (canvasH - ph) / 2;
          ctx.save();
          ctx.translate(ox, oy);
          ctx.fillStyle = pattern;
          ctx.fillRect(-ox, -oy, canvasW, canvasH);
          ctx.restore();
        }
      }
    }

    const needLevels = levels && !isNeutralMaterialLevels(levels);
    const needBlendIf = blendIf && !isNeutralMaterialBlendIf(blendIf);
    if (!needLevels && !needBlendIf) return;
    try {
      const imageData = ctx.getImageData(0, 0, canvasW, canvasH);
      applyMaterialPixelAdjustments(imageData, levels, blendIf);
      ctx.putImageData(imageData, 0, 0);
    } catch (_) {
      /* tainted canvas — skip pixel adjustments */
    }
  }

  function normalizePostfxPreset(value) {
    const raw = String(value || "").trim();
    return POSTFX_PRESET_IDS.includes(raw) ? raw : POSTFX_PRESET_NONE;
  }

  function normalizePostfxParams(src) {
    return {
      mix: clampNumber(src?.mix, 0, 1, NEUTRAL_POSTFX_PARAMS.mix),
      grain: clampNumber(src?.grain, 0, 1, NEUTRAL_POSTFX_PARAMS.grain),
      chromaticAberration: clampNumber(src?.chromaticAberration, 0, 0.05, NEUTRAL_POSTFX_PARAMS.chromaticAberration),
      scanlineIntensity: clampNumber(src?.scanlineIntensity, 0, 1, NEUTRAL_POSTFX_PARAMS.scanlineIntensity),
      glitchIntensity: clampNumber(src?.glitchIntensity, 0, 1, NEUTRAL_POSTFX_PARAMS.glitchIntensity),
      staticSparkle: clampNumber(src?.staticSparkle, 0, 1, NEUTRAL_POSTFX_PARAMS.staticSparkle),
      threshold: clampNumber(src?.threshold, 0, 1, NEUTRAL_POSTFX_PARAMS.threshold),
      pixelSize: clampNumber(src?.pixelSize, 2, 64, NEUTRAL_POSTFX_PARAMS.pixelSize),
      warpAmount: clampNumber(src?.warpAmount, 0, 1, NEUTRAL_POSTFX_PARAMS.warpAmount),
      warpSpeed: clampNumber(src?.warpSpeed, 0, 3, NEUTRAL_POSTFX_PARAMS.warpSpeed),
      warpScale: clampNumber(src?.warpScale, 2, 20, NEUTRAL_POSTFX_PARAMS.warpScale),
      warpDirection: clampNumber(src?.warpDirection, 0, 360, NEUTRAL_POSTFX_PARAMS.warpDirection),
      warpStyle: clampNumber(src?.warpStyle, 0, 1, NEUTRAL_POSTFX_PARAMS.warpStyle),
      halftoneScale: clampNumber(src?.halftoneScale, 1, 32, NEUTRAL_POSTFX_PARAMS.halftoneScale),
      warmLift: clampNumber(src?.warmLift, 0, 1, NEUTRAL_POSTFX_PARAMS.warmLift),
      hudEnabled: src?.hudEnabled != null ? !!src.hudEnabled : NEUTRAL_POSTFX_PARAMS.hudEnabled,
      hudColor: normalizeHexColor(src?.hudColor, NEUTRAL_POSTFX_PARAMS.hudColor),
      hudOpacity: clampNumber(src?.hudOpacity, 0, 1, NEUTRAL_POSTFX_PARAMS.hudOpacity),
      hudShowRec: src?.hudShowRec != null ? !!src.hudShowRec : NEUTRAL_POSTFX_PARAMS.hudShowRec,
      hudShowFrame: src?.hudShowFrame != null ? !!src.hudShowFrame : NEUTRAL_POSTFX_PARAMS.hudShowFrame,
      fisheyeAmount: clampNumber(src?.fisheyeAmount, 0, 1, NEUTRAL_POSTFX_PARAMS.fisheyeAmount),
      lensRadius: clampNumber(src?.lensRadius, 0.2, 0.6, NEUTRAL_POSTFX_PARAMS.lensRadius),
      lensFeather: clampNumber(src?.lensFeather, 0, 0.1, NEUTRAL_POSTFX_PARAMS.lensFeather),
    };
  }

  function normalizeLayerPostfxParams(src) {
    return {
      mix: clampNumber(src?.mix, 0, 1, NEUTRAL_LAYER_POSTFX_PARAMS.mix),
      foregroundColor: normalizeHexColor(src?.foregroundColor, NEUTRAL_LAYER_POSTFX_PARAMS.foregroundColor),
      backgroundColor: normalizeHexColor(src?.backgroundColor, NEUTRAL_LAYER_POSTFX_PARAMS.backgroundColor),
    };
  }

  function normalizePostfxModule(src) {
    const preset = normalizePostfxPreset(src?.preset);
    const duration = clampNumber(src?.duration, 0, 600, 0);
    const params = isLayerPostfxPreset(preset)
      ? normalizeLayerPostfxParams(src?.params)
      : normalizePostfxParams(src?.params);
    return {
      enabled: !!src?.enabled,
      duration,
      preset,
      params,
      paramCurves: normalizeParamCurves(src?.paramCurves, MODULE_POSTFX, duration),
    };
  }

  function postfxPresetLabels() {
    return [
      { id: POSTFX_PRESET_NONE, name: "无" },
      { id: POSTFX_PRESET_FILM_GRAIN, name: "胶片颗粒" },
      { id: POSTFX_PRESET_CRT, name: "CRT 老电视" },
      { id: POSTFX_PRESET_GLITCH, name: "故障" },
      { id: POSTFX_PRESET_COMIC_HALFTONE, name: "漫画网点" },
      { id: POSTFX_PRESET_LUT_WARM, name: "暖色胶片" },
      { id: POSTFX_PRESET_TV_STATIC, name: "电视花屏" },
      { id: POSTFX_PRESET_BW_THRESHOLD, name: "黑白二阈限" },
      { id: POSTFX_PRESET_INVERT, name: "反色" },
      { id: POSTFX_PRESET_PIXELATE, name: "像素化" },
      { id: POSTFX_PRESET_WARP, name: "屏幕扭曲" },
      { id: POSTFX_PRESET_CAMCORDER, name: "摄像机拍摄中" },
      { id: POSTFX_PRESET_RECORDER, name: "记录仪" },
      { id: POSTFX_PRESET_ANIME_RED_BLACK, name: "黑红二分" },
    ];
  }

  function postfxParamsForPreset(presetId) {
    const preset = normalizePostfxPreset(presetId);
    if (preset === POSTFX_PRESET_FILM_GRAIN) {
      return { mix: 1, grain: 0.18, chromaticAberration: 0, scanlineIntensity: 0, glitchIntensity: 0, halftoneScale: 4, warmLift: 0 };
    }
    if (preset === POSTFX_PRESET_CRT) {
      return { mix: 1, grain: 0.08, chromaticAberration: 0.004, scanlineIntensity: 0.12, glitchIntensity: 0, halftoneScale: 4, warmLift: 0 };
    }
    if (preset === POSTFX_PRESET_GLITCH) {
      return { mix: 1, grain: 0.05, chromaticAberration: 0.006, scanlineIntensity: 0, glitchIntensity: 0.65, halftoneScale: 4, warmLift: 0 };
    }
    if (preset === POSTFX_PRESET_COMIC_HALFTONE) {
      return { mix: 1, grain: 0, chromaticAberration: 0, scanlineIntensity: 0, glitchIntensity: 0, halftoneScale: 5, warmLift: 0 };
    }
    if (preset === POSTFX_PRESET_LUT_WARM) {
      return { mix: 1, grain: 0.1, chromaticAberration: 0.002, scanlineIntensity: 0, glitchIntensity: 0, halftoneScale: 4, warmLift: 0.7 };
    }
    if (preset === POSTFX_PRESET_TV_STATIC) {
      return { mix: 1, grain: 0.25, chromaticAberration: 0.002, scanlineIntensity: 0.2, glitchIntensity: 0.6, staticSparkle: 0.75, threshold: 0.5, halftoneScale: 4, warmLift: 0 };
    }
    if (preset === POSTFX_PRESET_BW_THRESHOLD) {
      return { mix: 1, grain: 0, chromaticAberration: 0, scanlineIntensity: 0, glitchIntensity: 0, staticSparkle: 0, threshold: 0.5, pixelSize: 8, halftoneScale: 4, warmLift: 0 };
    }
    if (preset === POSTFX_PRESET_INVERT) {
      return { mix: 1, grain: 0, chromaticAberration: 0, scanlineIntensity: 0, glitchIntensity: 0, staticSparkle: 0, threshold: 0.5, pixelSize: 8, halftoneScale: 4, warmLift: 0 };
    }
    if (preset === POSTFX_PRESET_PIXELATE) {
      return { mix: 1, grain: 0, chromaticAberration: 0, scanlineIntensity: 0, glitchIntensity: 0, staticSparkle: 0, threshold: 0.5, pixelSize: 12, warpAmount: 0.5, warpSpeed: 1.2, warpScale: 8, halftoneScale: 4, warmLift: 0 };
    }
    if (preset === POSTFX_PRESET_WARP) {
      return { mix: 1, grain: 0, chromaticAberration: 0.002, scanlineIntensity: 0, glitchIntensity: 0, staticSparkle: 0, threshold: 0.5, pixelSize: 8, warpAmount: 0.55, warpSpeed: 1.2, warpScale: 8, warpDirection: 90, warpStyle: 0, halftoneScale: 4, warmLift: 0 };
    }
    if (preset === POSTFX_PRESET_CAMCORDER) {
      return {
        mix: 1, grain: 0.12, chromaticAberration: 0.003, scanlineIntensity: 0.1, glitchIntensity: 0.12,
        staticSparkle: 0, threshold: 0.5, pixelSize: 8, warpAmount: 0.5, warpSpeed: 1.2, warpScale: 8,
        warpDirection: 90, warpStyle: 0, halftoneScale: 4, warmLift: 0,
        hudEnabled: true, hudColor: "#ff0000", hudOpacity: 1, hudShowRec: true, hudShowFrame: true,
        fisheyeAmount: 0.42, lensRadius: 0.46, lensFeather: 0.018,
      };
    }
    if (preset === POSTFX_PRESET_RECORDER) {
      return {
        mix: 1, grain: 0.06, chromaticAberration: 0.005, scanlineIntensity: 0, glitchIntensity: 0,
        staticSparkle: 0, threshold: 0.5, pixelSize: 8, warpAmount: 0.5, warpSpeed: 1.2, warpScale: 8,
        warpDirection: 90, warpStyle: 0, halftoneScale: 4, warmLift: 0,
        fisheyeAmount: 0.42, lensRadius: 0.46, lensFeather: 0.018,
        hudEnabled: true, hudColor: "#ff0000", hudOpacity: 1, hudShowRec: true, hudShowFrame: false,
      };
    }
    if (preset === POSTFX_PRESET_ANIME_RED_BLACK) {
      return { ...NEUTRAL_LAYER_POSTFX_PARAMS };
    }
    return { ...NEUTRAL_POSTFX_PARAMS };
  }

  function isPostfxActive(postfx, intensity = 1) {
    const cfg = normalizePostfxModule(postfx);
    const mixed = mixPostfxParams(cfg.params, intensity, cfg.preset);
    return cfg.enabled && cfg.preset !== POSTFX_PRESET_NONE && mixed.mix > 1e-4;
  }

  function isLayerPostfxPreset(preset) {
    const id = normalizePostfxPreset(preset);
    return POSTFX_LAYER_PRESET_IDS.includes(id);
  }

  function usesPostfxHud(preset) {
    const id = normalizePostfxPreset(preset);
    return POSTFX_HUD_PRESET_IDS.includes(id);
  }

  function isPostfxHudActive(postfx, intensity = 1) {
    const cfg = normalizePostfxModule(postfx);
    const mixed = mixPostfxParams(cfg.params, intensity, cfg.preset);
    return isPostfxActive(postfx, intensity)
      && usesPostfxHud(cfg.preset)
      && mixed.hudEnabled
      && mixed.hudOpacity > 1e-4
      && (mixed.hudShowRec || mixed.hudShowFrame);
  }

  function usesWebGlPostfx(postfx, intensity = 1) {
    const cfg = normalizePostfxModule(postfx);
    return isPostfxActive(postfx, intensity) && !isLayerPostfxPreset(cfg.preset);
  }

  function isForegroundMaskHost(el) {
    if (!el || el.nodeType !== 1) return false;
    return el.classList.contains("sprite") || el.classList.contains("ui-image");
  }

  function resetForegroundMediaStyle(node) {
    if (!node) return;
    node.style.removeProperty("filter");
    node.style.removeProperty("opacity");
    node.style.removeProperty("visibility");
    const wrap = node.parentElement;
    if (wrap && isForegroundMaskHost(wrap)) {
      wrap.style.removeProperty("background-color");
      wrap.style.removeProperty("-webkit-mask-image");
      wrap.style.removeProperty("mask-image");
      wrap.style.removeProperty("-webkit-mask-size");
      wrap.style.removeProperty("mask-size");
      wrap.style.removeProperty("-webkit-mask-repeat");
      wrap.style.removeProperty("mask-repeat");
      wrap.style.removeProperty("-webkit-mask-position");
      wrap.style.removeProperty("mask-position");
    }
  }

  function applyForegroundMediaStyle(node, color, amount) {
    const t = clampNumber(amount, 0, 1, 0);
    resetForegroundMediaStyle(node);
    if (t <= 1e-4) return;

    const fg = normalizeHexColor(color, NEUTRAL_LAYER_POSTFX_PARAMS.foregroundColor);

    if (t < 0.99) {
      node.style.filter = `grayscale(${t}) brightness(${Math.max(0.05, 1 - t * 0.95)})`;
      return;
    }

    if (node.tagName === "IMG") {
      const src = String(node.currentSrc || node.src || "").trim();
      const maskHost = isForegroundMaskHost(node.parentElement) ? node.parentElement : node;
      if (src) {
        const mask = `url("${src.replace(/"/g, '\\"')}")`;
        const isSprite = maskHost.classList.contains("sprite");
        const maskSize = isSprite ? "contain" : "100% 100%";
        const maskPosition = isSprite ? "bottom center" : "center";
        if (maskHost !== node) node.style.visibility = "hidden";
        maskHost.style.backgroundColor = fg;
        maskHost.style.webkitMaskImage = mask;
        maskHost.style.maskImage = mask;
        maskHost.style.webkitMaskSize = maskSize;
        maskHost.style.maskSize = maskSize;
        maskHost.style.webkitMaskRepeat = "no-repeat";
        maskHost.style.maskRepeat = "no-repeat";
        maskHost.style.webkitMaskPosition = maskPosition;
        maskHost.style.maskPosition = maskPosition;
        node.style.removeProperty("filter");
        return;
      }
    }

    node.style.filter = fg === "#000000" ? "brightness(0)" : `brightness(0) saturate(100%)`;
  }

  function resetLayerPostfx(doc) {
    if (!doc) return;
    const bg = doc.getElementById("bg-layer");
    if (bg) {
      bg.style.removeProperty("background-color");
      const placeholder = bg.querySelector("#bg-placeholder");
      if (placeholder) placeholder.style.removeProperty("background");
      bg.querySelectorAll("img, canvas, video").forEach((node) => {
        node.style.removeProperty("filter");
        node.style.removeProperty("opacity");
      });
    }
    for (const id of LAYER_POSTFX_FOREGROUND_IDS) {
      const layer = doc.getElementById(id);
      if (!layer) continue;
      layer.style.removeProperty("filter");
      layer.querySelectorAll("img, canvas, video").forEach((node) => {
        resetForegroundMediaStyle(node);
      });
    }
    const imageLayer = doc.getElementById("image-layer");
    if (imageLayer) {
      imageLayer.style.removeProperty("filter");
      imageLayer.querySelectorAll("img, canvas, video").forEach((node) => {
        resetForegroundMediaStyle(node);
      });
    }
  }

  function applyAnimeRedBlackLayerPostfx(doc, amount, foregroundColor, backgroundColor) {
    const t = clampNumber(amount, 0, 1, 0);
    const bgColor = normalizeHexColor(backgroundColor, NEUTRAL_LAYER_POSTFX_PARAMS.backgroundColor);
    if (t <= 1e-4) {
      resetLayerPostfx(doc);
      return;
    }

    const bg = doc.getElementById("bg-layer");
    if (bg) {
      const placeholder = bg.querySelector("#bg-placeholder");
      if (placeholder) {
        placeholder.style.setProperty("background", bgColor, "important");
      }
      bg.style.backgroundColor = bgColor;
      bg.querySelectorAll("img, canvas, video").forEach((node) => {
        node.style.opacity = String(Math.max(0, 1 - t));
      });
    }

    for (const id of LAYER_POSTFX_FOREGROUND_IDS) {
      const layer = doc.getElementById(id);
      if (!layer) continue;
      layer.querySelectorAll("img, canvas, video").forEach((node) => {
        applyForegroundMediaStyle(node, foregroundColor, t);
      });
    }

    const imageLayer = doc.getElementById("image-layer");
    if (imageLayer) {
      const systemBgSelector = `.ui-image[data-image-id="${LAYER_POSTFX_SYSTEM_BG_IMAGE_ID}"]`;
      imageLayer.querySelectorAll("img, canvas, video").forEach((node) => {
        if (node.closest(systemBgSelector)) {
          resetForegroundMediaStyle(node);
          node.style.opacity = String(Math.max(0, 1 - t));
          return;
        }
        applyForegroundMediaStyle(node, foregroundColor, t);
        node.style.removeProperty("opacity");
      });
    }
  }

  function applyLayerPostfx(doc, postfx, intensity = 1) {
    const cfg = normalizePostfxModule(postfx);
    if (!isPostfxActive(postfx, intensity)) {
      resetLayerPostfx(doc);
      return false;
    }
    const mixed = mixPostfxParams(cfg.params, intensity, cfg.preset);
    if (cfg.preset === POSTFX_PRESET_ANIME_RED_BLACK) {
      applyAnimeRedBlackLayerPostfx(doc, mixed.mix, mixed.foregroundColor, mixed.backgroundColor);
      return true;
    }
    resetLayerPostfx(doc);
    return false;
  }

  function mixPostfxParams(target, intensity, preset) {
    const t = clampNumber(intensity, 0, 1, 1);
    const presetId = preset != null ? normalizePostfxPreset(preset) : POSTFX_PRESET_NONE;
    if (isLayerPostfxPreset(presetId)) {
      const params = normalizeLayerPostfxParams(target);
      return {
        mix: lerp(0, params.mix, t),
        foregroundColor: params.foregroundColor,
        backgroundColor: params.backgroundColor,
      };
    }
    const params = normalizePostfxParams(target);
    return {
      mix: lerp(0, params.mix, t),
      grain: lerp(0, params.grain, t),
      chromaticAberration: lerp(0, params.chromaticAberration, t),
      scanlineIntensity: lerp(0, params.scanlineIntensity, t),
      glitchIntensity: lerp(0, params.glitchIntensity, t),
      staticSparkle: lerp(0, params.staticSparkle, t),
      threshold: lerp(NEUTRAL_POSTFX_PARAMS.threshold, params.threshold, t),
      pixelSize: lerp(NEUTRAL_POSTFX_PARAMS.pixelSize, params.pixelSize, t),
      warpAmount: lerp(0, params.warpAmount, t),
      warpSpeed: lerp(0, params.warpSpeed, t),
      warpScale: lerp(NEUTRAL_POSTFX_PARAMS.warpScale, params.warpScale, t),
      warpDirection: lerp(NEUTRAL_POSTFX_PARAMS.warpDirection, params.warpDirection, t),
      warpStyle: lerp(0, params.warpStyle, t),
      halftoneScale: lerp(NEUTRAL_POSTFX_PARAMS.halftoneScale, params.halftoneScale, t),
      warmLift: lerp(0, params.warmLift, t),
      hudEnabled: params.hudEnabled,
      hudColor: params.hudColor,
      hudOpacity: lerp(0, params.hudOpacity, t),
      hudShowRec: params.hudShowRec,
      hudShowFrame: params.hudShowFrame,
      fisheyeAmount: lerp(0, params.fisheyeAmount, t),
      lensRadius: lerp(NEUTRAL_POSTFX_PARAMS.lensRadius, params.lensRadius, t),
      lensFeather: lerp(0, params.lensFeather, t),
    };
  }

  function normalizeMinMax(src, fallback = 0) {
    if (src && typeof src === "object" && ("min" in src || "max" in src)) {
      const min = clampNumber(src.min, -1e6, 1e6, fallback);
      const max = clampNumber(src.max, -1e6, 1e6, fallback);
      return { min: Math.min(min, max), max: Math.max(min, max) };
    }
    const value = clampNumber(src, -1e6, 1e6, fallback);
    return { min: value, max: value };
  }

  function sampleMinMax(minMax) {
    const cfg = normalizeMinMax(minMax, 0);
    if (cfg.min === cfg.max) return cfg.min;
    return lerp(cfg.min, cfg.max, Math.random());
  }

  function getParticleDistSpec(kind) {
    return PARTICLE_DIST_SPECS[kind] || PARTICLE_DIST_SPECS.startLifetime;
  }

  function normalizeDistributionMode(mode) {
    const allowed = [
      DISTRIBUTION_MODE_CONSTANT,
      DISTRIBUTION_MODE_RANDOM_CONSTANT,
      DISTRIBUTION_MODE_CURVE,
      DISTRIBUTION_MODE_RANDOM_CURVE,
    ];
    return allowed.includes(mode) ? mode : DISTRIBUTION_MODE_CONSTANT;
  }

  function defaultParticleDistributionCurve(kind, startValue, endValue) {
    const spec = getParticleDistSpec(kind);
    const evalApi = getCurveEval();
    const start = clampNumber(startValue, spec.min, spec.max, spec.defaultConst);
    const end = clampNumber(endValue, spec.min, spec.max, start);
    if (evalApi) {
      return evalApi.normalizeParamCurve({
        min: spec.min,
        max: spec.max,
        keys: [
          { time: 0, value: start, inTangent: { dt: 0, dv: 0 }, outTangent: { dt: 0.33, dv: (end - start) / 3 } },
          { time: DISTRIBUTION_CURVE_DURATION, value: end, inTangent: { dt: -0.33, dv: -(end - start) / 3 }, outTangent: { dt: 0, dv: 0 } },
        ],
      }, {
        min: spec.min,
        max: spec.max,
        duration: DISTRIBUTION_CURVE_DURATION,
        startValue: start,
        endValue: end,
      });
    }
    return { min: spec.min, max: spec.max, keys: [] };
  }

  function defaultParticleDistribution(kind) {
    const spec = getParticleDistSpec(kind);
    return {
      mode: DISTRIBUTION_MODE_CONSTANT,
      constant: spec.defaultConst,
      min: spec.defaultMin,
      max: spec.defaultMax,
      curve: defaultParticleDistributionCurve(kind, spec.defaultMin, spec.defaultMax),
      curveMax: defaultParticleDistributionCurve(kind, spec.defaultMin, spec.defaultMax),
    };
  }

  function normalizeParticleDistributionCurve(src, kind, startValue, endValue) {
    const spec = getParticleDistSpec(kind);
    const evalApi = getCurveEval();
    if (!evalApi) return defaultParticleDistributionCurve(kind, startValue, endValue);
    return evalApi.normalizeParamCurve(src, {
      min: spec.min,
      max: spec.max,
      duration: DISTRIBUTION_CURVE_DURATION,
      startValue,
      endValue,
    });
  }

  function normalizeParticleDistribution(src, kind) {
    const defaults = defaultParticleDistribution(kind);
    const spec = getParticleDistSpec(kind);
    if (!src || typeof src !== "object") return defaults;

    const mode = normalizeDistributionMode(src.mode);
    const constant = clampNumber(src.constant, spec.min, spec.max, defaults.constant);
    const minRaw = clampNumber(src.min, spec.min, spec.max, constant);
    const maxRaw = clampNumber(src.max, spec.min, spec.max, constant);
    const min = Math.min(minRaw, maxRaw);
    const max = Math.max(minRaw, maxRaw);

    return {
      mode,
      constant,
      min,
      max,
      curve: normalizeParticleDistributionCurve(src.curve, kind, min, max),
      curveMax: normalizeParticleDistributionCurve(src.curveMax ?? src.curve, kind, min, max),
    };
  }

  function getParticleDistributionCurveUpperBound(curve, fallback) {
    const keys = curve?.keys;
    if (!Array.isArray(keys) || !keys.length) return fallback;
    let upper = fallback;
    for (const key of keys) {
      const v = Number(key?.value);
      if (Number.isFinite(v)) upper = Math.max(upper, v);
    }
    return upper;
  }

  function sampleParticleDistribution(dist, kind) {
    const cfg = normalizeParticleDistribution(dist, kind);
    const spec = getParticleDistSpec(kind);
    if (cfg.mode === DISTRIBUTION_MODE_CONSTANT) return cfg.constant;
    if (cfg.mode === DISTRIBUTION_MODE_RANDOM_CONSTANT) {
      return sampleMinMax({ min: cfg.min, max: cfg.max });
    }
    const evalApi = getCurveEval();
    const sampleT = Math.random() * DISTRIBUTION_CURVE_DURATION;
    if (cfg.mode === DISTRIBUTION_MODE_RANDOM_CURVE) {
      if (evalApi) {
        const vMin = evalApi.evaluateParamCurve(cfg.curve, sampleT);
        const vMax = evalApi.evaluateParamCurve(cfg.curveMax, sampleT);
        const lo = Math.min(vMin, vMax);
        const hi = Math.max(vMin, vMax);
        return clampNumber(lerp(lo, hi, Math.random()), spec.min, spec.max, cfg.constant);
      }
      return cfg.constant;
    }
    if (evalApi) {
      return clampNumber(
        evalApi.evaluateParamCurve(cfg.curve, sampleT),
        spec.min,
        spec.max,
        cfg.constant,
      );
    }
    return cfg.constant;
  }

  /**
   * 按粒子生命周期或归一化时间采样分布（用于 frameOverTime 等随 lifeT 变化的字段）。
   * random01 为粒子出生时的随机因子，供 RandomConstant / RandomCurve 模式使用。
   */
  function evaluateParticleDistribution(dist, kind, normalizedTime, random01 = 0.5) {
    const cfg = normalizeParticleDistribution(dist, kind);
    const spec = getParticleDistSpec(kind);
    const t = clampNumber(normalizedTime, 0, 1, 0) * DISTRIBUTION_CURVE_DURATION;
    const rand = clampNumber(random01, 0, 1, 0.5);
    if (cfg.mode === DISTRIBUTION_MODE_CONSTANT) return cfg.constant;
    if (cfg.mode === DISTRIBUTION_MODE_RANDOM_CONSTANT) {
      return clampNumber(lerp(cfg.min, cfg.max, rand), spec.min, spec.max, cfg.constant);
    }
    const evalApi = getCurveEval();
    if (cfg.mode === DISTRIBUTION_MODE_RANDOM_CURVE) {
      if (evalApi) {
        const vMin = evalApi.evaluateParamCurve(cfg.curve, t);
        const vMax = evalApi.evaluateParamCurve(cfg.curveMax, t);
        const lo = Math.min(vMin, vMax);
        const hi = Math.max(vMin, vMax);
        return clampNumber(lerp(lo, hi, rand), spec.min, spec.max, cfg.constant);
      }
      return cfg.constant;
    }
    if (evalApi) {
      return clampNumber(
        evalApi.evaluateParamCurve(cfg.curve, t),
        spec.min,
        spec.max,
        cfg.constant,
      );
    }
    return cfg.constant;
  }

  function getParticleDistributionUpperBound(dist, kind) {
    const cfg = normalizeParticleDistribution(dist, kind);
    const spec = getParticleDistSpec(kind);
    if (cfg.mode === DISTRIBUTION_MODE_CONSTANT) return cfg.constant;
    if (cfg.mode === DISTRIBUTION_MODE_RANDOM_CONSTANT) return cfg.max;
    if (cfg.mode === DISTRIBUTION_MODE_RANDOM_CURVE) {
      const upper = Math.max(
        getParticleDistributionCurveUpperBound(cfg.curve, cfg.constant),
        getParticleDistributionCurveUpperBound(cfg.curveMax, cfg.constant),
      );
      return clampNumber(upper, spec.min, spec.max, cfg.constant);
    }
    const upper = getParticleDistributionCurveUpperBound(cfg.curve, cfg.constant);
    return clampNumber(upper, spec.min, spec.max, cfg.constant);
  }

  function defaultStartLifetimeCurve(startValue = 3, endValue = 8) {
    return defaultParticleDistributionCurve("startLifetime", startValue, endValue);
  }

  function defaultStartLifetime() {
    return defaultParticleDistribution("startLifetime");
  }

  function normalizeStartLifetimeCurve(src, startValue = 3, endValue = 8) {
    return normalizeParticleDistributionCurve(src, "startLifetime", startValue, endValue);
  }

  function normalizeStartLifetime(src) {
    return normalizeParticleDistribution(src, "startLifetime");
  }

  function sampleStartLifetime(lifetime) {
    return sampleParticleDistribution(lifetime, "startLifetime");
  }

  function getStartLifetimeUpperBound(lifetime) {
    return getParticleDistributionUpperBound(lifetime, "startLifetime");
  }

  function sampleStartDelay(delay) {
    return sampleParticleDistribution(delay, "startDelay");
  }

  function sampleStartSpeed(speed) {
    return sampleParticleDistribution(speed, "startSpeed");
  }

  function defaultParticleStartSize() {
    return {
      axisMode: START_SIZE_AXIS_ALL_IN_ONE,
      allInOne: defaultParticleDistribution("startSize"),
      x: defaultParticleDistribution("startSizeX"),
      y: defaultParticleDistribution("startSizeY"),
    };
  }

  function normalizeParticleStartSizeAxisMode(mode) {
    return mode === START_SIZE_AXIS_SEPARATE
      ? START_SIZE_AXIS_SEPARATE
      : START_SIZE_AXIS_ALL_IN_ONE;
  }

  /** 归一化 StartSize：All in One 用 allInOne 分布；Separate Axes 用 x/y 分布 */
  function normalizeParticleStartSize(src, fallback) {
    const defaults = fallback || defaultParticleStartSize();
    const input = src && typeof src === "object" ? src : {};
    return {
      axisMode: normalizeParticleStartSizeAxisMode(input.axisMode ?? defaults.axisMode),
      allInOne: normalizeParticleDistribution(input.allInOne, "startSize"),
      x: normalizeParticleDistribution(input.x, "startSizeX"),
      y: normalizeParticleDistribution(input.y, "startSizeY"),
    };
  }

  /**
   * 采样粒子初始尺寸（像素）。
   * @returns {{ w: number, h: number }}
   */
  function sampleStartSize(startSize, intensity = 1, scaleX = 1, scaleY = 1) {
    const cfg = normalizeParticleStartSize(startSize);
    const t = clampNumber(intensity, 0, 1, 1);
    const minSize = 0.5;
    if (cfg.axisMode === START_SIZE_AXIS_SEPARATE) {
      return {
        w: Math.max(minSize, sampleParticleDistribution(cfg.x, "startSizeX") * t * scaleX),
        h: Math.max(minSize, sampleParticleDistribution(cfg.y, "startSizeY") * t * scaleY),
      };
    }
    const scaleAvg = (scaleX + scaleY) / 2;
    const size = Math.max(
      minSize,
      sampleParticleDistribution(cfg.allInOne, "startSize") * t * scaleAvg,
    );
    return { w: size, h: size };
  }

  function degToRad(deg) {
    return (deg * Math.PI) / 180;
  }

  /** 采样 2D 平面初始旋转（弧度，配置值为度） */
  function sampleStartRotation(startRotation) {
    return degToRad(sampleParticleDistribution(startRotation, "startRotation"));
  }

  function normalizeVec2(src, fallbackX = 0, fallbackY = 0) {
    return {
      x: clampNumber(src?.x, -1e6, 1e6, fallbackX),
      y: clampNumber(src?.y, -1e6, 1e6, fallbackY),
    };
  }

  function normalizeColorStops(stops) {
    if (!Array.isArray(stops) || stops.length === 0) return defaultColorStops();
    const normalized = stops
      .map((stop) => ({
        t: clampNumber(stop?.t, 0, 1, 0),
        color: normalizeHexColor(stop?.color, "#ffffff"),
        alpha: clampNumber(stop?.alpha, 0, 1, 1),
      }))
      .sort((a, b) => a.t - b.t);
    return normalized.length ? normalized : defaultColorStops();
  }

  function evaluateColorStops(stops, t) {
    const list = normalizeColorStops(stops);
    const time = clampNumber(t, 0, 1, 0);
    if (time <= list[0].t) {
      return { color: list[0].color, alpha: list[0].alpha };
    }
    const last = list[list.length - 1];
    if (time >= last.t) {
      return { color: last.color, alpha: last.alpha };
    }
    for (let i = 0; i < list.length - 1; i++) {
      const a = list[i];
      const b = list[i + 1];
      if (time >= a.t && time <= b.t) {
        const span = b.t - a.t || 1;
        const localT = (time - a.t) / span;
        const ar = hexToRgb(a.color);
        const br = hexToRgb(b.color);
        return {
          color: rgbToHex(
            lerp(ar.r, br.r, localT),
            lerp(ar.g, br.g, localT),
            lerp(ar.b, br.b, localT),
          ),
          alpha: lerp(a.alpha, b.alpha, localT),
        };
      }
    }
    return { color: last.color, alpha: last.alpha };
  }

  function normalizeSizeCurve(curve) {
    if (!Array.isArray(curve) || curve.length === 0) return defaultSizeCurve();
    const normalized = curve
      .map((point) => ({
        t: clampNumber(point?.t, 0, 1, 0),
        v: clampNumber(point?.v, 0, 10, 1),
      }))
      .sort((a, b) => a.t - b.t);
    return normalized.length ? normalized : defaultSizeCurve();
  }

  function evaluateSizeCurve(curve, t) {
    const list = normalizeSizeCurve(curve);
    const time = clampNumber(t, 0, 1, 0);
    if (time <= list[0].t) return list[0].v;
    const last = list[list.length - 1];
    if (time >= last.t) return last.v;
    for (let i = 0; i < list.length - 1; i++) {
      const a = list[i];
      const b = list[i + 1];
      if (time >= a.t && time <= b.t) {
        const span = b.t - a.t || 1;
        return lerp(a.v, b.v, (time - a.t) / span);
      }
    }
    return last.v;
  }

  /** 规范化 Rotation over lifetime 曲线；v 为额外旋转角度（度），与 startRotation 同范围 */
  function normalizeRotationCurve(curve) {
    if (!Array.isArray(curve) || curve.length === 0) return defaultRotationCurve();
    const normalized = curve
      .map((point) => ({
        t: clampNumber(point?.t, 0, 1, 0),
        v: clampNumber(point?.v, -360, 360, 0),
      }))
      .sort((a, b) => a.t - b.t);
    return normalized.length ? normalized : defaultRotationCurve();
  }

  function evaluateRotationCurve(curve, t) {
    const list = normalizeRotationCurve(curve);
    const time = clampNumber(t, 0, 1, 0);
    if (time <= list[0].t) return list[0].v;
    const last = list[list.length - 1];
    if (time >= last.t) return last.v;
    for (let i = 0; i < list.length - 1; i++) {
      const a = list[i];
      const b = list[i + 1];
      if (time >= a.t && time <= b.t) {
        const span = b.t - a.t || 1;
        return lerp(a.v, b.v, (time - a.t) / span);
      }
    }
    return last.v;
  }

  function normalizeParticleShapeType(value) {
    const raw = String(value || PARTICLE_SHAPE_RECT).trim();
    const allowed = [
      PARTICLE_SHAPE_POINT,
      PARTICLE_SHAPE_CIRCLE,
      PARTICLE_SHAPE_RECT,
      PARTICLE_SHAPE_EDGE,
      PARTICLE_SHAPE_CONE,
    ];
    return allowed.includes(raw) ? raw : PARTICLE_SHAPE_RECT;
  }

  function normalizeParticleBlendMode(value) {
    const raw = String(value || PARTICLE_BLEND_NORMAL).trim();
    return raw === PARTICLE_BLEND_ADDITIVE ? PARTICLE_BLEND_ADDITIVE : PARTICLE_BLEND_NORMAL;
  }

  /** 粒子 Renderer 默认值（纹理、混合、并行与泛光） */
  function defaultParticleRenderer() {
    return {
      texture: "",
      blendMode: PARTICLE_BLEND_NORMAL,
      parallelUpdate: false,
      parallelRendering: false,
      bloomEffect: false,
      bloomEffectColor: defaultParticleColorSlot("#ffffff", 0.75),
    };
  }

  /** 规范化 module.renderer */
  function normalizeParticleRenderer(src, fallback) {
    const defaults = fallback || defaultParticleRenderer();
    const input = src && typeof src === "object" ? src : {};
    return {
      texture: String(input.texture ?? defaults.texture).trim(),
      blendMode: normalizeParticleBlendMode(input.blendMode ?? defaults.blendMode),
      parallelUpdate: !!input.parallelUpdate,
      parallelRendering: !!input.parallelRendering,
      bloomEffect: !!input.bloomEffect,
      bloomEffectColor: normalizeParticleColorSlot(
        input.bloomEffectColor,
        defaults.bloomEffectColor,
      ),
    };
  }

  /** UV Animation（纹理图集动画）默认值 */
  function defaultUvAnimation() {
    return {
      enabled: false,
      tilesX: 1,
      tilesY: 1,
      animation: UV_ANIMATION_WHOLE_SHEET,
      frameOverTime: defaultParticleDistribution("frameOverTime"),
      startFrame: defaultParticleDistribution("startFrame"),
      cycle: 1,
    };
  }

  function normalizeUvAnimationMode(value) {
    const raw = String(value || UV_ANIMATION_WHOLE_SHEET).trim();
    return raw === UV_ANIMATION_SINGLE_ROW ? UV_ANIMATION_SINGLE_ROW : UV_ANIMATION_WHOLE_SHEET;
  }

  /** 规范化 module.uvAnimation */
  function normalizeUvAnimation(src) {
    const defaults = defaultUvAnimation();
    const input = src && typeof src === "object" ? src : {};
    return {
      enabled: !!input.enabled,
      tilesX: Math.max(1, Math.round(clampNumber(input.tilesX, 1, 64, defaults.tilesX))),
      tilesY: Math.max(1, Math.round(clampNumber(input.tilesY, 1, 64, defaults.tilesY))),
      animation: normalizeUvAnimationMode(input.animation ?? defaults.animation),
      frameOverTime: normalizeParticleDistribution(input.frameOverTime, "frameOverTime"),
      startFrame: normalizeParticleDistribution(input.startFrame, "startFrame"),
      cycle: clampNumber(input.cycle, 0, 100, defaults.cycle),
    };
  }

  /** Trails 默认值：沿粒子运动路径绘制渐隐拖尾 */
  function defaultTrails() {
    return {
      enabled: false,
      lifetime: 0.4,
      minVertexDistance: 4,
      widthRatio: 0.5,
      inheritParticleColor: true,
      color: defaultParticleColorSlot("#ffffff", 0.6),
    };
  }

  function normalizeTrails(src) {
    const defaults = defaultTrails();
    const input = src && typeof src === "object" ? src : {};
    return {
      enabled: !!input.enabled,
      lifetime: clampNumber(input.lifetime, 0.01, 10, defaults.lifetime),
      minVertexDistance: clampNumber(input.minVertexDistance, 0.5, 100, defaults.minVertexDistance),
      widthRatio: clampNumber(input.widthRatio, 0.05, 2, defaults.widthRatio),
      inheritParticleColor: input.inheritParticleColor !== false,
      color: normalizeParticleColorSlot(input.color, defaults.color),
    };
  }

  /** 是否可在当前环境启用 Worker 物理积分（parallelUpdate） */
  function canUseParticleParallelUpdate() {
    return typeof Worker !== "undefined";
  }

  /** 是否可在当前环境启用离屏批量绘制（parallelRendering） */
  function canUseParticleParallelRendering() {
    return typeof document !== "undefined"
      || typeof OffscreenCanvas !== "undefined";
  }

  /** 发射器 emission 默认值 */
  function defaultParticleEmission() {
    return {
      emissionRate: 40,
      emissionMode: EMISSION_MODE_RANDOM,
      bursts: [],
    };
  }

  function normalizeEmissionMode(value) {
    const raw = String(value || EMISSION_MODE_RANDOM).trim().toLowerCase();
    return raw === EMISSION_MODE_EXACTING ? EMISSION_MODE_EXACTING : EMISSION_MODE_RANDOM;
  }

  /** 规范化爆发列表；count <= 0 的项会被过滤 */
  function normalizeParticleBursts(src) {
    if (!Array.isArray(src)) return [];
    return src
      .map((burst) => ({
        time: clampNumber(burst?.time, 0, 600, 0),
        count: Math.round(clampNumber(burst?.count, 0, 10000, 0)),
        cycles: Math.max(1, Math.round(clampNumber(burst?.cycles, 1, 100, 1))),
        interval: clampNumber(burst?.interval, 0, 600, 0),
      }))
      .filter((burst) => burst.count > 0);
  }

  /** 规范化 emitter.emission */
  function normalizeParticleEmission(src, fallback) {
    const defaults = fallback || defaultParticleEmission();
    const input = src && typeof src === "object" ? src : {};
    return {
      emissionRate: clampNumber(input.emissionRate, 0, 10000, defaults.emissionRate),
      emissionMode: normalizeEmissionMode(input.emissionMode ?? defaults.emissionMode),
      bursts: normalizeParticleBursts(input.bursts ?? defaults.bursts),
    };
  }

  function normalizeParticleModule(src) {
    const input = src && typeof src === "object" ? src : {};
    const colorLife = input.colorOverLifetime && typeof input.colorOverLifetime === "object"
      ? input.colorOverLifetime
      : {};
    const sizeLife = input.sizeOverLifetime && typeof input.sizeOverLifetime === "object"
      ? input.sizeOverLifetime
      : {};
    const rotationLife = input.rotationOverLifetime && typeof input.rotationOverLifetime === "object"
      ? input.rotationOverLifetime
      : {};
    const uvAnim = input.uvAnimation && typeof input.uvAnimation === "object"
      ? input.uvAnimation
      : {};
    const trails = input.trails && typeof input.trails === "object"
      ? input.trails
      : {};
    const emitters = normalizeParticleEmitters(input.emitters);
    const activeEmitterId = emitters.some((item) => item.id === input.activeEmitterId)
      ? String(input.activeEmitterId)
      : emitters[0].id;

    return {
      enabled: !!input.enabled,
      activeEmitterId,
      emitters,
      colorOverLifetime: {
        enabled: colorLife.enabled !== false,
        stops: normalizeColorStops(colorLife.stops),
      },
      sizeOverLifetime: {
        enabled: !!sizeLife.enabled,
        curve: normalizeSizeCurve(sizeLife.curve),
      },
      rotationOverLifetime: {
        enabled: !!rotationLife.enabled,
        curve: normalizeRotationCurve(rotationLife.curve),
      },
      uvAnimation: normalizeUvAnimation(uvAnim),
      trails: normalizeTrails(trails),
      renderer: normalizeParticleRenderer(input.renderer),
    };
  }

  function normalizeModules(src) {
    const input = src && typeof src === "object" ? src : {};
    return {
      grade: normalizeGradeModule(input.grade),
      shake: normalizeShakeModule(input.shake),
      overlay: normalizeOverlayModule(input.overlay),
      material: normalizeMaterialModule(input.material),
      particle: normalizeParticleModule(input.particle),
      postfx: normalizePostfxModule(input.postfx),
    };
  }

  function normalizeEffect(input) {
    if (!input || typeof input !== "object") return defaultEffect();
    return {
      version: EFFECT_VERSION,
      modules: normalizeModules(input.modules),
      scope: {
        affectsUi: !!input.scope?.affectsUi,
      },
    };
  }

  function mixGradeParams(target, intensity) {
    const t = clampNumber(intensity, 0, 1, 1);
    const params = normalizeGradeParams(target);
    return {
      brightness: lerp(NEUTRAL_GRADE_PARAMS.brightness, params.brightness, t),
      contrast: lerp(NEUTRAL_GRADE_PARAMS.contrast, params.contrast, t),
      saturate: lerp(NEUTRAL_GRADE_PARAMS.saturate, params.saturate, t),
      hueRotate: lerp(NEUTRAL_GRADE_PARAMS.hueRotate, params.hueRotate, t),
      sepia: lerp(NEUTRAL_GRADE_PARAMS.sepia, params.sepia, t),
      grayscale: lerp(NEUTRAL_GRADE_PARAMS.grayscale, params.grayscale, t),
      invert: lerp(NEUTRAL_GRADE_PARAMS.invert, params.invert, t),
    };
  }

  function mixGradeOverlay(target, intensity) {
    const t = clampNumber(intensity, 0, 1, 1);
    const overlay = normalizeGradeOverlay(target);
    return {
      vignette: lerp(NEUTRAL_GRADE_OVERLAY.vignette, overlay.vignette, t),
      tintColor: overlay.tintColor,
      tintOpacity: lerp(NEUTRAL_GRADE_OVERLAY.tintOpacity, overlay.tintOpacity, t),
    };
  }

  function resolveGradeAtTime(grade, elapsedSec = 0, intensity = 1) {
    const cfg = normalizeGradeModule(grade);
    const duration = cfg.duration;
    const boundsMap = CURVE_PARAM_BOUNDS.grade;
    const resolvedParams = { ...cfg.params };
    const resolvedOverlay = { ...cfg.overlay };

    for (const [path, bounds] of Object.entries(boundsMap)) {
      const curve = cfg.paramCurves[path];
      const staticValue = getStaticValueByPath(cfg, path);
      const value = resolveAnimatedScalar(path, staticValue, curve, elapsedSec, duration, bounds.neutral);
      if (path.startsWith("overlay.")) {
        resolvedOverlay[path.slice("overlay.".length)] = value;
      } else {
        resolvedParams[path] = value;
      }
    }

    return {
      enabled: cfg.enabled,
      duration: cfg.duration,
      paramCurves: cfg.paramCurves,
      params: mixGradeParams(resolvedParams, intensity),
      overlay: mixGradeOverlay(resolvedOverlay, intensity),
    };
  }

  function resolvePostfxParamsAtTime(postfx, elapsedSec = 0, intensity = 1) {
    const cfg = normalizePostfxModule(postfx);
    const duration = cfg.duration;
    const boundsMap = CURVE_PARAM_BOUNDS.postfx;
    const resolved = { ...cfg.params };

    for (const [path, bounds] of Object.entries(boundsMap)) {
      if (!Object.prototype.hasOwnProperty.call(resolved, path)) continue;
      const curve = cfg.paramCurves[path];
      const staticValue = resolved[path];
      resolved[path] = resolveAnimatedScalar(path, staticValue, curve, elapsedSec, duration, bounds.neutral);
    }

    return mixPostfxParams(resolved, intensity, cfg.preset);
  }

  function resolveShakeModuleAtTime(shake, elapsedSec = 0) {
    const cfg = normalizeShakeModule(shake);
    const duration = cfg.duration;
    const boundsMap = CURVE_PARAM_BOUNDS.shake;
    const resolved = { ...cfg };

    for (const [path, bounds] of Object.entries(boundsMap)) {
      const curve = cfg.paramCurves[path];
      resolved[path] = resolveAnimatedScalar(path, cfg[path], curve, elapsedSec, duration, bounds.neutral);
    }

    return resolved;
  }

  function resolveOverlayAtTime(overlay, elapsedSec = 0, intensity = 1) {
    const cfg = normalizeOverlayModule(overlay);
    const duration = cfg.duration;
    const boundsMap = CURVE_PARAM_BOUNDS.overlay;
    const resolved = { ...cfg };

    for (const [path, bounds] of Object.entries(boundsMap)) {
      const curve = cfg.paramCurves[path];
      resolved[path] = resolveAnimatedScalar(path, cfg[path], curve, elapsedSec, duration, bounds.neutral);
    }

    const t = clampNumber(intensity, 0, 1, 1);
    resolved.peakOpacity = lerp(0, resolved.peakOpacity, t);
    return resolved;
  }

  function resolveMaterialAtTime(material, elapsedSec = 0, intensity = 1) {
    const cfg = normalizeMaterialModule(material);
    const duration = cfg.duration;
    const boundsMap = CURVE_PARAM_BOUNDS.material;
    const resolved = { ...cfg };

    for (const [path, bounds] of Object.entries(boundsMap)) {
      const curve = cfg.paramCurves[path];
      resolved[path] = resolveAnimatedScalar(path, cfg[path], curve, elapsedSec, duration, bounds.neutral);
    }

    const t = clampNumber(intensity, 0, 1, 1);
    resolved.opacity = lerp(0, resolved.opacity, t);
    return resolved;
  }

  function getEffectAnimationDuration(effect) {
    const modules = normalizeModules(effect?.modules);
    return Math.max(
      modules.grade.duration || 0,
      modules.postfx.duration || 0,
      modules.overlay.duration || 0,
      modules.material.duration || 0,
      modules.shake.duration || 0,
    );
  }

  function scaleModuleParamCurves(module, moduleKind, nextDuration, prevDuration) {
    const evalApi = getCurveEval();
    if (!evalApi || !module?.paramCurves) return module?.paramCurves || {};
    const out = {};
    for (const [path, curve] of Object.entries(module.paramCurves)) {
      out[path] = evalApi.scaleCurveDuration(curve, nextDuration, prevDuration);
    }
    return out;
  }

  function createDefaultParamCurve(moduleKind, path, duration, endValue) {
    const evalApi = getCurveEval();
    const bounds = CURVE_PARAM_BOUNDS[moduleKind]?.[path];
    if (!evalApi || !bounds) return null;
    const d = clampNumber(duration, 0, 600, 0);
    if (d <= 0) return null;
    return evalApi.defaultParamCurve(
      d,
      bounds.neutral,
      clampNumber(endValue, bounds.min, bounds.max, bounds.neutral),
      bounds.min,
      bounds.max,
    );
  }

  function updateParamCurveEndValue(curve, duration, endValue, bounds = {}) {
    const evalApi = getCurveEval();
    if (!evalApi) return curve;
    const normalized = evalApi.normalizeParamCurve(curve, {
      min: bounds.min,
      max: bounds.max,
      duration,
    });
    const keys = normalized.keys.map((key) => ({ ...key }));
    const d = clampNumber(duration, 0, 600, 0);
    const end = clampNumber(endValue, normalized.min, normalized.max, endValue);
    if (!keys.length) {
      return evalApi.defaultParamCurve(d, bounds.neutral ?? normalized.min, end, normalized.min, normalized.max);
    }
    const last = keys[keys.length - 1];
    last.time = d > 0 ? d : last.time;
    last.value = end;
    return evalApi.normalizeParamCurve({ ...normalized, keys }, { duration: d });
  }

  function effectAtTime(effect, elapsedSec = 0, intensity = 1) {
    const modules = normalizeModules(effect?.modules);
    const resolvedGrade = resolveGradeAtTime(modules.grade, elapsedSec, intensity);
    const resolvedPostfx = normalizePostfxModule(modules.postfx);
    return {
      version: effect?.version ?? EFFECT_VERSION,
      modules: {
        grade: {
          enabled: resolvedGrade.enabled,
          duration: modules.grade.duration,
          paramCurves: modules.grade.paramCurves,
          params: resolvedGrade.params,
          overlay: resolvedGrade.overlay,
        },
        postfx: {
          ...resolvedPostfx,
          params: resolvePostfxParamsAtTime(modules.postfx, elapsedSec, intensity),
        },
        shake: resolveShakeModuleAtTime(modules.shake, elapsedSec),
        overlay: resolveOverlayAtTime(modules.overlay, elapsedSec, intensity),
        material: resolveMaterialAtTime(modules.material, elapsedSec, intensity),
        particle: modules.particle,
      },
      scope: {
        affectsUi: !!effect?.scope?.affectsUi,
      },
    };
  }

  function gradeToCssFilter(params, intensity = 1) {
    const mixed = mixGradeParams(params, intensity);
    const parts = [];
    if (Math.abs(mixed.brightness - 1) > 1e-4) parts.push(`brightness(${mixed.brightness})`);
    if (Math.abs(mixed.contrast - 1) > 1e-4) parts.push(`contrast(${mixed.contrast})`);
    if (Math.abs(mixed.saturate - 1) > 1e-4) parts.push(`saturate(${mixed.saturate})`);
    if (Math.abs(mixed.hueRotate) > 1e-4) parts.push(`hue-rotate(${mixed.hueRotate}deg)`);
    if (mixed.sepia > 1e-4) parts.push(`sepia(${mixed.sepia})`);
    if (mixed.grayscale > 1e-4) parts.push(`grayscale(${mixed.grayscale})`);
    if (mixed.invert > 1e-4) parts.push(`invert(${mixed.invert})`);
    return parts.join(" ") || "none";
  }

  function buildGradeOverlayStyle(overlay, intensity = 1) {
    const mixed = mixGradeOverlay(overlay, intensity);
    if (mixed.vignette <= 1e-4 && mixed.tintOpacity <= 1e-4) {
      return { display: "none" };
    }
    const layers = [];
    if (mixed.vignette > 1e-4) {
      const edge = Math.round(mixed.vignette * 70);
      layers.push(
        `radial-gradient(ellipse at center, rgba(0,0,0,0) 35%, rgba(0,0,0,${mixed.vignette}) ${edge}%)`,
      );
    }
    if (mixed.tintOpacity > 1e-4) {
      layers.push(`linear-gradient(${mixed.tintColor}${toHexAlpha(mixed.tintOpacity)}, ${mixed.tintColor}${toHexAlpha(mixed.tintOpacity)})`);
    }
    return {
      display: "block",
      background: layers.join(", "),
      pointerEvents: "none",
    };
  }

  function toHexAlpha(opacity) {
    const n = Math.round(clampNumber(opacity, 0, 1, 0) * 255);
    return n.toString(16).padStart(2, "0");
  }

  function listEnabledModuleKinds(effect) {
    const modules = normalizeModules(effect?.modules);
    const kinds = [];
    if (modules.grade.enabled) kinds.push(MODULE_GRADE);
    if (modules.shake.enabled) kinds.push(MODULE_SHAKE);
    if (modules.overlay.enabled) kinds.push(MODULE_OVERLAY);
    if (modules.material.enabled) kinds.push(MODULE_MATERIAL);
    if (modules.particle.enabled) kinds.push(MODULE_PARTICLE);
    if (modules.postfx.enabled) kinds.push(MODULE_POSTFX);
    return kinds;
  }

  function listModuleKindLabels(kinds) {
    return (kinds || []).map((kind) => MODULE_KIND_LABELS[kind] || kind);
  }

  function sampleShakeOffset(shake, elapsedSec, seed = 0) {
    const cfg = normalizeShakeModule(shake);
    if (!cfg.enabled || cfg.amplitude <= 0) {
      return { x: 0, y: 0, rotation: 0 };
    }

    let amp = cfg.amplitude;
    if (cfg.duration > 0 && elapsedSec > cfg.duration) {
      return { x: 0, y: 0, rotation: 0 };
    }
    if (cfg.duration > 0) {
      const progress = elapsedSec / cfg.duration;
      amp *= Math.pow(cfg.decay, progress * 10);
    }

    const t = elapsedSec * cfg.frequency * Math.PI * 2;
    let x = 0;
    let y = 0;
    if (cfg.pattern === SHAKE_PATTERN_SINE) {
      x = Math.sin(t + seed) * amp;
      y = Math.cos(t * 1.3 + seed * 1.7) * amp * 0.85;
    } else {
      x = (hashNoise(seed + t * 0.17) * 2 - 1) * amp;
      y = (hashNoise(seed * 1.9 + t * 0.23 + 4.2) * 2 - 1) * amp;
    }
    const rotation = cfg.rotation > 0
      ? (hashNoise(seed + t * 0.11) * 2 - 1) * cfg.rotation
      : 0;
    return { x, y, rotation };
  }

  function hashNoise(value) {
    const x = Math.sin(value * 12.9898) * 43758.5453;
    return x - Math.floor(x);
  }

  /** 采样 2D 噪声偏移（-1..1），用于粒子湍流 */
  function sampleParticleNoiseOffset(x, y, time, seed, frequency, scrollSpeed) {
    const f = frequency;
    const t = time * scrollSpeed;
    const s = seed;
    return {
      x: hashNoise(x * f + t + s) * 2 - 1,
      y: hashNoise(y * f + t * 1.31 + s * 1.73 + 4.2) * 2 - 1,
    };
  }

  function builtInPresets() {
    return [
      {
        id: "neutral",
        name: "中性",
        effect: defaultEffect(),
      },
      {
        id: "memory",
        name: "回忆",
        effect: normalizeEffect({
          modules: {
            grade: {
              enabled: true,
              params: {
                brightness: 1.05,
                contrast: 0.9,
                saturate: 0.55,
                hueRotate: -6,
                sepia: 0.4,
                grayscale: 0.1,
                invert: 0,
              },
              overlay: {
                vignette: 0.3,
                tintColor: "#e8d5b0",
                tintOpacity: 0.15,
              },
            },
          },
        }),
      },
      {
        id: "horror",
        name: "恐怖",
        effect: normalizeEffect({
          modules: {
            grade: {
              enabled: true,
              params: {
                brightness: 0.82,
                contrast: 1.18,
                saturate: 0.65,
                hueRotate: -12,
                sepia: 0,
                grayscale: 0.08,
                invert: 0,
              },
              overlay: {
                vignette: 0.42,
                tintColor: "#1a2030",
                tintOpacity: 0.22,
              },
            },
            shake: {
              enabled: true,
              amplitude: 3,
              frequency: 10,
              rotation: 0.3,
              pattern: SHAKE_PATTERN_NOISE,
              duration: 0,
              decay: 0.9,
            },
          },
        }),
      },
      {
        id: "night",
        name: "夜景",
        effect: normalizeEffect({
          modules: {
            grade: {
              enabled: true,
              params: {
                brightness: 0.88,
                contrast: 1.05,
                saturate: 0.75,
                hueRotate: -18,
                sepia: 0,
                grayscale: 0,
                invert: 0,
              },
              overlay: {
                vignette: 0.2,
                tintColor: "#1a2840",
                tintOpacity: 0.12,
              },
            },
          },
        }),
      },
      {
        id: "earthquake",
        name: "地震",
        effect: normalizeEffect({
          modules: {
            shake: {
              enabled: true,
              amplitude: 18,
              frequency: 20,
              rotation: 1.2,
              pattern: SHAKE_PATTERN_NOISE,
              duration: 0.6,
              decay: 0.88,
            },
          },
        }),
      },
      {
        id: "film-grain",
        name: "胶片",
        effect: normalizeEffect({
          modules: {
            postfx: {
              enabled: true,
              preset: POSTFX_PRESET_FILM_GRAIN,
              params: postfxParamsForPreset(POSTFX_PRESET_FILM_GRAIN),
            },
            grade: {
              enabled: true,
              params: {
                brightness: 1.02,
                contrast: 0.95,
                saturate: 0.9,
                hueRotate: -4,
                sepia: 0.12,
                grayscale: 0,
                invert: 0,
              },
              overlay: {
                vignette: 0.22,
                tintColor: "#f0e4cc",
                tintOpacity: 0.08,
              },
            },
          },
        }),
      },
      {
        id: "flash-white",
        name: "闪白",
        effect: normalizeEffect({
          modules: {
            overlay: {
              enabled: true,
              color: "#ffffff",
              peakOpacity: 1,
              fadeIn: 0.05,
              fadeOut: 0.35,
              hold: 0.05,
            },
          },
        }),
      },
      {
        id: "flash-black",
        name: "闪黑",
        effect: normalizeEffect({
          modules: {
            overlay: {
              enabled: true,
              color: "#000000",
              peakOpacity: 1,
              fadeIn: 0.08,
              fadeOut: 0.4,
              hold: 0.05,
            },
          },
        }),
      },
      {
        id: "snow",
        name: "Snow",
        effect: normalizeEffect({
          modules: {
            particle: {
              enabled: true,
              activeEmitterId: "snow-emitter",
              emitters: [{
                id: "snow-emitter",
                name: "Snow",
                enabled: true,
                transform: {
                  position: { x: CANVAS_W / 2, y: -10 },
                  rotation: 0,
                  scale: { x: 1, y: 1 },
                },
                main: {
                  maxParticles: 400,
                  duration: 0,
                  looping: true,
                  startDelay: defaultParticleDistribution("startDelay"),
                  startLifetime: {
                    mode: DISTRIBUTION_MODE_RANDOM_CONSTANT,
                    constant: 6,
                    min: 4,
                    max: 8,
                    curve: defaultParticleDistributionCurve("startLifetime", 4, 8),
                    curveMax: defaultParticleDistributionCurve("startLifetime", 4, 8),
                  },
                  startSpeed: {
                    mode: DISTRIBUTION_MODE_RANDOM_CONSTANT,
                    constant: 15,
                    min: 15,
                    max: 35,
                    curve: defaultParticleDistributionCurve("startSpeed", 15, 35),
                    curveMax: defaultParticleDistributionCurve("startSpeed", 15, 35),
                  },
                  startSize: {
                    axisMode: START_SIZE_AXIS_ALL_IN_ONE,
                    allInOne: {
                      mode: DISTRIBUTION_MODE_RANDOM_CONSTANT,
                      constant: 5,
                      min: 3,
                      max: 7,
                      curve: defaultParticleDistributionCurve("startSize", 3, 7),
                      curveMax: defaultParticleDistributionCurve("startSize", 3, 7),
                    },
                    x: defaultParticleDistribution("startSizeX"),
                    y: defaultParticleDistribution("startSizeY"),
                  },
                  startRotation: defaultParticleDistribution("startRotation"),
                  startColor: {
                    mode: START_COLOR_MODE_RANDOM_COLOR,
                    color: defaultParticleColorSlot("#ffffff", 1),
                    colorMin: defaultParticleColorSlot("#ffffff", 0.5),
                    colorMax: defaultParticleColorSlot("#ffffff", 0.9),
                    gradient: defaultStartColorGradientStops(),
                    gradientMin: defaultStartColorGradientStops(),
                    gradientMax: defaultStartColorGradientStops(),
                  },
                  gravity: { x: 0, y: 12 },
                },
                emission: { emissionRate: 35, emissionMode: EMISSION_MODE_RANDOM },
                shape: {
                  type: PARTICLE_SHAPE_RECT,
                  position: { x: 0, y: 0 },
                  size: { w: CANVAS_W + 200, h: 0 },
                  radius: 0,
                  angle: 90,
                  arc: 360,
                },
                velocityOverLifetime: {
                  enabled: true,
                  linear: { x: 0, y: 30 },
                },
              }],
              colorOverLifetime: {
                enabled: true,
                stops: [
                  { t: 0, color: "#ffffff", alpha: 0 },
                  { t: 0.05, color: "#ffffff", alpha: 0.8 },
                  { t: 0.9, color: "#ffffff", alpha: 0.8 },
                  { t: 1, color: "#ffffff", alpha: 0 },
                ],
              },
              sizeOverLifetime: { enabled: false, curve: defaultSizeCurve() },
              rotationOverLifetime: { enabled: false, curve: defaultRotationCurve() },
              uvAnimation: defaultUvAnimation(),
              trails: defaultTrails(),
              renderer: defaultParticleRenderer(),
            },
          },
        }),
      },
    ];
  }

  function findBuiltInPreset(presetId) {
    const id = String(presetId || "").trim();
    return builtInPresets().find((item) => item.id === id) || null;
  }

  function effectFromPreset(presetId) {
    const preset = findBuiltInPreset(presetId);
    if (!preset) return defaultEffect();
    return normalizeEffect(JSON.parse(JSON.stringify(preset.effect)));
  }

  function defaultIndex() {
    return { version: INDEX_VERSION, effects: [], activeEffectId: null };
  }

  function normalizeIndexEntry(src, effectHint = null) {
    const id = typeof src?.id === "string" && src.id ? src.id : newId();
    const now = todayStr();
    const kinds = Array.isArray(src?.kinds) && src.kinds.length
      ? src.kinds.filter((k) => MODULE_KIND_LABELS[k])
      : listEnabledModuleKinds(effectHint);
    return {
      id,
      name: String(src?.name || "未命名效果").trim() || "未命名效果",
      kinds,
      createdAt: typeof src?.createdAt === "string" ? src.createdAt : now,
      lastEdited: typeof src?.lastEdited === "string" ? src.lastEdited : now,
    };
  }

  function normalizeIndex(input) {
    if (!input || typeof input !== "object") return defaultIndex();
    const effects = Array.isArray(input.effects)
      ? input.effects.map((item) => normalizeIndexEntry(item))
      : [];
    let activeEffectId = typeof input.activeEffectId === "string"
      ? input.activeEffectId
      : null;
    if (activeEffectId && !effects.some((item) => item.id === activeEffectId)) {
      activeEffectId = effects[0]?.id || null;
    }
    return { version: INDEX_VERSION, effects, activeEffectId };
  }

  function defaultIndexEntry(name, effect = null) {
    const now = todayStr();
    return normalizeIndexEntry(
      {
        id: newId(),
        name,
        createdAt: now,
        lastEdited: now,
      },
      effect,
    );
  }

  function findIndexEntry(index, effectId) {
    if (!effectId) return null;
    return index?.effects?.find((item) => item.id === effectId) || null;
  }

  function listEntriesForCompile(index) {
    const normalized = normalizeIndex(index);
    const project = (normalized.effects || []).map((item) => ({
      id: item.id,
      name: item.name,
      kinds: Array.isArray(item.kinds) ? item.kinds : [],
    }));
    const usedNames = new Set(project.map((item) => item.name));
    const builtIn = builtInPresets()
      .filter((item) => !usedNames.has(item.name))
      .map((item) => ({
        id: item.id,
        name: item.name,
        kinds: listEnabledModuleKinds(item.effect),
      }));
    return [...project, ...builtIn];
  }

  function findIndexEntryByName(index, name) {
    const trimmed = String(name || "").trim();
    if (!trimmed) return null;
    return index?.effects?.find((item) => item.name === trimmed) || null;
  }

  function syncIndexEntryKinds(entry, effect) {
    if (!entry) return entry;
    entry.kinds = listEnabledModuleKinds(effect);
    return entry;
  }

  return {
    EFFECT_VERSION,
    INDEX_VERSION,
    SCREEN_EFFECTS_DIR,
    INDEX_FILE,
    EFFECT_FILE,
    MODULE_GRADE,
    MODULE_SHAKE,
    MODULE_OVERLAY,
    MODULE_MATERIAL,
    MODULE_PARTICLE,
    MODULE_POSTFX,
    POSTFX_PRESET_NONE,
    POSTFX_PRESET_FILM_GRAIN,
    POSTFX_PRESET_CRT,
    POSTFX_PRESET_GLITCH,
    POSTFX_PRESET_COMIC_HALFTONE,
    POSTFX_PRESET_LUT_WARM,
    POSTFX_PRESET_TV_STATIC,
    POSTFX_PRESET_BW_THRESHOLD,
    POSTFX_PRESET_INVERT,
    POSTFX_PRESET_PIXELATE,
    POSTFX_PRESET_WARP,
    POSTFX_PRESET_CAMCORDER,
    POSTFX_PRESET_RECORDER,
    POSTFX_PRESET_ANIME_RED_BLACK,
    POSTFX_PRESET_IDS,
    POSTFX_LAYER_PRESET_IDS,
    POSTFX_HUD_PRESET_IDS,
    NEUTRAL_POSTFX_PARAMS,
    NEUTRAL_LAYER_POSTFX_PARAMS,
    SHAKE_PATTERN_NOISE,
    SHAKE_PATTERN_SINE,
    PARTICLE_SHAPE_POINT,
    PARTICLE_SHAPE_CIRCLE,
    PARTICLE_SHAPE_RECT,
    PARTICLE_SHAPE_EDGE,
    PARTICLE_SHAPE_CONE,
    PARTICLE_BLEND_NORMAL,
    PARTICLE_BLEND_ADDITIVE,
    MATERIAL_BLEND_NORMAL,
    MATERIAL_BLEND_MULTIPLY,
    MATERIAL_BLEND_SCREEN,
    MATERIAL_BLEND_OVERLAY,
    MATERIAL_BLEND_SOFT_LIGHT,
    MATERIAL_BLEND_ADDITIVE,
    MATERIAL_BLEND_IDS,
    MATERIAL_FIT_COVER,
    MATERIAL_FIT_CONTAIN,
    MATERIAL_FIT_STRETCH,
    MATERIAL_FIT_IDS,
    EMISSION_MODE_EXACTING,
    EMISSION_MODE_RANDOM,
    defaultParticleEmission,
    normalizeParticleEmission,
    normalizeParticleBursts,
    defaultParticleRenderer,
    normalizeParticleRenderer,
    canUseParticleParallelUpdate,
    canUseParticleParallelRendering,
    MODULE_KIND_LABELS,
    NEUTRAL_GRADE_PARAMS,
    CANVAS_W,
    CANVAS_H,
    newId,
    todayStr,
    defaultEffect,
    defaultModules,
    defaultGradeModule,
    defaultShakeModule,
    defaultOverlayModule,
    defaultMaterialModule,
    defaultMaterialLevels,
    defaultMaterialBlendIf,
    defaultPostfxModule,
    defaultParticleModule,
    defaultParticleEmitter,
    defaultForceOverLifetime,
    normalizeForceOverLifetime,
    defaultParticleNoise,
    normalizeParticleNoise,
    sampleParticleNoiseOffset,
    normalizeParticleEmitter,
    getActiveParticleEmitter,
    getParticlePoolCapacity,
    defaultParticleTransform,
    normalizeParticleTransform,
    applyParticleTransformPoint,
    applyParticleTransformVector,
    normalizeEffect,
    normalizeModules,
    normalizeGradeModule,
    normalizeShakeModule,
    normalizeOverlayModule,
    normalizeMaterialModule,
    normalizeMaterialBlendMode,
    normalizeMaterialFit,
    normalizeMaterialLevels,
    isNeutralMaterialLevels,
    materialLevelsCacheKey,
    normalizeMaterialBlendIf,
    isNeutralMaterialBlendIf,
    materialBlendIfCacheKey,
    materialBlendIfFactor,
    materialGammaToInputPos,
    materialInputPosToGamma,
    buildMaterialLevelsLut,
    applyMaterialLevelsToImageData,
    applyMaterialPixelAdjustments,
    computeGrayscaleHistogram,
    materialBlendToCssMixBlendMode,
    drawMaterialTexture,
    normalizePostfxModule,
    normalizePostfxParams,
    normalizeLayerPostfxParams,
    normalizePostfxPreset,
    normalizeParticleModule,
    postfxPresetLabels,
    postfxParamsForPreset,
    isPostfxActive,
    isLayerPostfxPreset,
    usesPostfxHud,
    isPostfxHudActive,
    usesWebGlPostfx,
    applyLayerPostfx,
    resetLayerPostfx,
    mixPostfxParams,
    normalizeMinMax,
    sampleMinMax,
    LIFETIME_MODE_CONSTANT,
    LIFETIME_MODE_RANDOM_CONSTANT,
    LIFETIME_MODE_CURVE,
    LIFETIME_MODE_RANDOM_CURVE,
    LIFETIME_CURVE_DURATION,
    LIFETIME_VALUE_MIN,
    LIFETIME_VALUE_MAX,
    DISTRIBUTION_MODE_CONSTANT,
    DISTRIBUTION_MODE_RANDOM_CONSTANT,
    DISTRIBUTION_MODE_CURVE,
    DISTRIBUTION_MODE_RANDOM_CURVE,
    DISTRIBUTION_CURVE_DURATION,
    PARTICLE_DIST_SPECS,
    defaultParticleDistribution,
    defaultParticleDistributionCurve,
    normalizeParticleDistribution,
    normalizeParticleDistributionCurve,
    sampleParticleDistribution,
    evaluateParticleDistribution,
    getParticleDistributionUpperBound,
    sampleStartDelay,
    sampleStartSpeed,
    START_SIZE_AXIS_ALL_IN_ONE,
    START_SIZE_AXIS_SEPARATE,
    defaultParticleStartSize,
    normalizeParticleStartSize,
    normalizeParticleStartSizeAxisMode,
    sampleStartSize,
    sampleStartRotation,
    START_COLOR_MODE_COLOR,
    START_COLOR_MODE_RANDOM_COLOR,
    START_COLOR_MODE_GRADIENT,
    START_COLOR_MODE_RANDOM_GRADIENT,
    defaultParticleColorSlot,
    defaultParticleStartColor,
    defaultStartColorGradientStops,
    normalizeStartColorMode,
    normalizeParticleColorSlot,
    normalizeParticleStartColor,
    lerpParticleColorSlot,
    sampleStartColor,
    hexToRgb,
    rgbToHex,
    defaultStartLifetime,
    defaultStartLifetimeCurve,
    normalizeStartLifetime,
    normalizeStartLifetimeCurve,
    sampleStartLifetime,
    getStartLifetimeUpperBound,
    normalizeColorStops,
    evaluateColorStops,
    normalizeSizeCurve,
    evaluateSizeCurve,
    normalizeRotationCurve,
    evaluateRotationCurve,
    UV_ANIMATION_WHOLE_SHEET,
    UV_ANIMATION_SINGLE_ROW,
    defaultUvAnimation,
    normalizeUvAnimation,
    defaultTrails,
    normalizeTrails,
    mixGradeParams,
    mixGradeOverlay,
    resolveGradeAtTime,
    resolvePostfxParamsAtTime,
    resolveShakeModuleAtTime,
    resolveOverlayAtTime,
    resolveMaterialAtTime,
    getEffectAnimationDuration,
    effectAtTime,
    scaleModuleParamCurves,
    createDefaultParamCurve,
    updateParamCurveEndValue,
    getStaticValueByPath,
    setStaticValueByPath,
    getModuleAnimationDuration,
    CURVE_PARAM_BOUNDS,
    gradeToCssFilter,
    buildGradeOverlayStyle,
    listEnabledModuleKinds,
    listModuleKindLabels,
    sampleShakeOffset,
    builtInPresets,
    findBuiltInPreset,
    effectFromPreset,
    defaultIndex,
    defaultIndexEntry,
    normalizeIndex,
    normalizeIndexEntry,
    findIndexEntry,
    findIndexEntryByName,
    listEntriesForCompile,
    syncIndexEntryKinds,
  };
});
