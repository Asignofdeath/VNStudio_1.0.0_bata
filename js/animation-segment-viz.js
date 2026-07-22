/**
 * 关键帧段曲线 — 时间轴可视化（在两个关键帧之间绘制曲线形状）
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.AnimationSegmentViz = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /** 各属性固定色，与时间轴上「当前编辑属性」对应 */
  const PROP_COLORS = {
    x: "#8ec5ff",
    y: "#9be7b0",
    scale: "#f0d8a8",
    w: "#e8a8f0",
    h: "#ffb870",
    opacity: "#ff8a8a",
    rotation: "#c8b0ff",
  };

  const PROP_LABELS = {
    x: "X",
    y: "Y",
    scale: "缩放",
    w: "W",
    h: "H",
    opacity: "透明度",
    rotation: "旋转",
  };

  function getCurveEval() {
    if (typeof CurveEval !== "undefined") return CurveEval;
    return null;
  }

  function getCurveColor(prop) {
    return PROP_COLORS[prop] || "#f0d8a8";
  }

  function getCurveLabel(prop) {
    return PROP_LABELS[prop] || prop;
  }

  /** 收集前关键帧上已启用的段曲线；filterProp 时只取该属性 */
  function listActiveSegmentCurves(prevKeyframe, filterProp = null) {
    const evalApi = getCurveEval();
    if (!evalApi || !prevKeyframe?.segmentCurves) return [];

    const props = filterProp
      ? [filterProp]
      : Object.keys(prevKeyframe.segmentCurves);

    const out = [];
    for (const prop of props) {
      const curve = prevKeyframe.segmentCurves[prop];
      if (evalApi.hasActiveCurve(curve)) out.push({ prop, curve });
    }
    return out;
  }

  function buildPathD(curve, span, width, height, min, max) {
    const evalApi = getCurveEval();
    if (!evalApi || width <= 0 || height <= 0 || span <= 0) return "";

    const low = Math.min(min, max);
    const high = Math.max(min, max);
    const spanV = Math.max(high - low, 1e-6);
    const padY = 2;
    const plotH = Math.max(height - padY * 2, 1);
    const samples = Math.max(12, Math.round(width / 3));
    let d = "";

    for (let i = 0; i <= samples; i++) {
      const t = (span * i) / samples;
      const value = evalApi.evaluateParamCurve(curve, t);
      const x = (width * i) / samples;
      const y = padY + (1 - (value - low) / spanV) * plotH;
      d += `${i === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`;
    }
    return d;
  }

  /**
   * 在两个关键帧之间创建 SVG 曲线预览层
   * @param {object} options.filterProp 仅绘制该属性的曲线（当前编辑属性）
   */
  function createSegmentCurveOverlay(prev, next, pxPerSec, options = {}) {
    const filterProp = options.filterProp || null;
    const curves = listActiveSegmentCurves(prev, filterProp);
    if (!curves.length) return null;

    const span = next.time - prev.time;
    if (span <= 0) return null;

    const width = Math.max(span * pxPerSec, 4);
    const height = 26;
    const left = prev.time * pxPerSec;

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.classList.add("ae-segment-curve");
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("preserveAspectRatio", "none");
    svg.style.left = `${left}px`;
    svg.style.width = `${width}px`;

    const boundsMap = typeof AnimationCore !== "undefined"
      ? AnimationCore.ANIM_CURVE_PARAM_BOUNDS
      : {};

    const labels = [];
    curves.forEach((item) => {
      const bounds = boundsMap[item.prop] || { min: 0, max: 1 };
      const d = buildPathD(item.curve, span, width, height, bounds.min, bounds.max);
      if (!d) return;

      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", d);
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", getCurveColor(item.prop));
      path.setAttribute("stroke-width", "1.75");
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
      path.setAttribute("vector-effect", "non-scaling-stroke");
      path.dataset.curveProp = item.prop;
      svg.appendChild(path);
      labels.push(getCurveLabel(item.prop));
    });

    if (!svg.childNodes.length) return null;
    svg.title = labels.length ? `段曲线：${labels.join(", ")}` : "段曲线";

    return svg;
  }

  /** 为一组关键帧批量生成段曲线层 */
  function appendSegmentCurvesToContainer(container, keyframes, pxPerSec, options = {}) {
    if (!container || !Array.isArray(keyframes)) return;
    const kfs = [...keyframes].sort((a, b) => a.time - b.time);
    for (let i = 0; i < kfs.length - 1; i++) {
      const overlay = createSegmentCurveOverlay(kfs[i], kfs[i + 1], pxPerSec, options);
      if (overlay) container.appendChild(overlay);
    }
  }

  return {
    PROP_COLORS,
    getCurveColor,
    getCurveLabel,
    listActiveSegmentCurves,
    createSegmentCurveOverlay,
    appendSegmentCurvesToContainer,
  };
});
