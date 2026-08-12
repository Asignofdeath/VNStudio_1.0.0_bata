/**
 * 关键帧动画 — 插值采样（含段间贝塞尔曲线）
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.AnimationInterp = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DEFAULT_TRANSFORM = {
    x: 760,
    y: 390,
    w: 400,
    h: 300,
    rotation: 0,
    opacity: 0,
  };

  function getCurveEval() {
    if (typeof CurveEval !== "undefined") return CurveEval;
    try {
      if (typeof require === "function") return require("./curve-eval.js");
    } catch (_) { /* ignore */ }
    return null;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpAngle(a, b, t) {
    let delta = b - a;
    while (delta > 180) delta -= 360;
    while (delta < -180) delta += 360;
    const value = a + delta * t;
    if (typeof AnimationCore !== "undefined") {
      return AnimationCore.normalizeRotation(value);
    }
    return value;
  }

  /** 段内标量采样：有曲线走 CurveEval，否则线性 */
  function sampleSegmentScalar(prevVal, nextVal, localT, span, curve) {
    if (span <= 0) return nextVal;
    const evalApi = getCurveEval();
    if (!curve || !evalApi?.hasActiveCurve(curve)) {
      const t = localT / span;
      return prevVal + (nextVal - prevVal) * t;
    }
    return evalApi.evaluateParamCurve(curve, localT);
  }

  function findSegment(kfs, time) {
    if (!kfs.length) return null;
    kfs.sort((a, b) => a.time - b.time);
    if (time <= kfs[0].time) return null;
    const last = kfs[kfs.length - 1];
    if (time >= last.time) return null;

    for (let i = 0; i < kfs.length - 1; i++) {
      const prev = kfs[i];
      const next = kfs[i + 1];
      if (time >= prev.time && time < next.time) {
        return {
          prev,
          next,
          localT: time - prev.time,
          span: next.time - prev.time,
        };
      }
    }
    return null;
  }

  function transformFromKeyframe(kf) {
    return {
      x: kf.x,
      y: kf.y,
      w: kf.w,
      h: kf.h,
      rotation: kf.rotation,
      opacity: kf.opacity ?? 0,
    };
  }

  function sampleClip(clip, localTime) {
    const kfs = Array.isArray(clip?.keyframes) ? [...clip.keyframes] : [];
    if (!kfs.length) return { ...DEFAULT_TRANSFORM };
    kfs.sort((a, b) => a.time - b.time);

    if (localTime <= kfs[0].time) return transformFromKeyframe(kfs[0]);
    const last = kfs[kfs.length - 1];
    if (localTime >= last.time) return transformFromKeyframe(last);

    const seg = findSegment(kfs, localTime);
    if (!seg) return transformFromKeyframe(last);

    const { prev, next, localT, span } = seg;
    const t = span > 0 ? localT / span : 0;

    return {
      x: sampleSegmentScalar(prev.x, next.x, localT, span, prev.segmentCurves?.x),
      y: sampleSegmentScalar(prev.y, next.y, localT, span, prev.segmentCurves?.y),
      w: sampleSegmentScalar(prev.w, next.w, localT, span, prev.segmentCurves?.w),
      h: sampleSegmentScalar(prev.h, next.h, localT, span, prev.segmentCurves?.h),
      rotation: lerpAngle(prev.rotation, next.rotation, t),
      opacity: sampleSegmentScalar(prev.opacity, next.opacity, localT, span, prev.segmentCurves?.opacity),
    };
  }

  function sampleUiLayerKeyframes(keyframes, time) {
    const kfs = Array.isArray(keyframes) ? [...keyframes] : [];
    const fallback = typeof AnimationCore !== "undefined"
      ? AnimationCore.defaultUiLayerKeyframe()
      : { time: 0, x: 0, y: 0, w: 0, h: 0, rotation: 0, opacity: 0 };

    if (!kfs.length) return { ...fallback };
    kfs.sort((a, b) => a.time - b.time);
    if (time <= kfs[0].time) return { ...kfs[0], time };
    const last = kfs[kfs.length - 1];
    if (time >= last.time) return { ...last, time };

    const seg = findSegment(kfs, time);
    if (!seg) return { ...last, time };

    const { prev, next, localT, span } = seg;
    const t = span > 0 ? localT / span : 0;
    let delta = next.rotation - prev.rotation;
    while (delta > 180) delta -= 360;
    while (delta < -180) delta += 360;

    const rotation = typeof AnimationCore !== "undefined"
      ? AnimationCore.normalizeRotation(prev.rotation + delta * t)
      : prev.rotation + delta * t;

    return {
      time,
      x: sampleSegmentScalar(prev.x, next.x, localT, span, prev.segmentCurves?.x),
      y: sampleSegmentScalar(prev.y, next.y, localT, span, prev.segmentCurves?.y),
      w: sampleSegmentScalar(prev.w, next.w, localT, span, prev.segmentCurves?.w),
      h: sampleSegmentScalar(prev.h, next.h, localT, span, prev.segmentCurves?.h),
      opacity: sampleSegmentScalar(prev.opacity, next.opacity, localT, span, prev.segmentCurves?.opacity),
      rotation,
    };
  }

  function sampleSceneCameraKeyframes(keyframes, time) {
    const kfs = Array.isArray(keyframes) ? [...keyframes] : [];
    const fallback = typeof AnimationCore !== "undefined"
      ? AnimationCore.defaultSceneCameraKeyframe()
      : { time: 0, panX: 0, panY: 0, zoom: 1, rotation: 0, originX: 50, originY: 50 };

    if (!kfs.length) return { ...fallback, time };
    kfs.sort((a, b) => a.time - b.time);
    if (time <= kfs[0].time) return { ...kfs[0], time };
    const last = kfs[kfs.length - 1];
    if (time >= last.time) return { ...last, time };

    const seg = findSegment(kfs, time);
    if (!seg) return { ...last, time };

    const { prev, next, localT, span } = seg;
    const t = span > 0 ? localT / span : 0;
    let delta = next.rotation - prev.rotation;
    while (delta > 180) delta -= 360;
    while (delta < -180) delta += 360;

    const rotation = typeof AnimationCore !== "undefined"
      ? AnimationCore.normalizeRotation(prev.rotation + delta * t)
      : prev.rotation + delta * t;

    return {
      time,
      panX: sampleSegmentScalar(prev.panX, next.panX, localT, span, prev.segmentCurves?.panX),
      panY: sampleSegmentScalar(prev.panY, next.panY, localT, span, prev.segmentCurves?.panY),
      zoom: sampleSegmentScalar(prev.zoom, next.zoom, localT, span, prev.segmentCurves?.zoom),
      rotation,
      originX: sampleSegmentScalar(
        prev.originX ?? 50,
        next.originX ?? 50,
        localT,
        span,
        prev.segmentCurves?.originX,
      ),
      originY: sampleSegmentScalar(
        prev.originY ?? 50,
        next.originY ?? 50,
        localT,
        span,
        prev.segmentCurves?.originY,
      ),
    };
  }

  return {
    lerp,
    lerpAngle,
    sampleSegmentScalar,
    sampleClip,
    sampleUiLayerKeyframes,
    sampleSceneCameraKeyframes,
  };
});
