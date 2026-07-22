/**
 * 参数动画曲线 — 贝塞尔关键帧求值（浏览器 + Node 共用）
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.CurveEval = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function clampNumber(value, min, max, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function defaultTangent() {
    return { dt: 0, dv: 0 };
  }

  function normalizeTangent(src) {
    return {
      dt: clampNumber(src?.dt, -600, 600, 0),
      dv: clampNumber(src?.dv, -1e6, 1e6, 0),
    };
  }

  function normalizeKeyframe(src, fallbackTime = 0, fallbackValue = 0) {
    return {
      time: clampNumber(src?.time, 0, 600, fallbackTime),
      value: clampNumber(src?.value, -1e6, 1e6, fallbackValue),
      inTangent: normalizeTangent(src?.inTangent),
      outTangent: normalizeTangent(src?.outTangent),
    };
  }

  function normalizeParamCurve(src, options = {}) {
    const min = clampNumber(src?.min, -1e6, 1e6, options.min ?? 0);
    const max = clampNumber(src?.max, -1e6, 1e6, options.max ?? 1);
    const low = Math.min(min, max);
    const high = Math.max(min, max);
    const duration = clampNumber(options.duration, 0, 600, 0);
    const startValue = clampNumber(options.startValue, low, high, low);
    const endValue = clampNumber(options.endValue, low, high, high);

    let keys = Array.isArray(src?.keys) ? src.keys.map((key) => normalizeKeyframe(key)) : [];
    keys.sort((a, b) => a.time - b.time);

    if (!keys.length) {
      if (duration > 0) {
        keys = defaultParamCurve(duration, startValue, endValue, low, high).keys;
      } else {
        keys = [
          normalizeKeyframe({ time: 0, value: endValue, inTangent: defaultTangent(), outTangent: defaultTangent() }),
        ];
      }
    }

    keys = keys.map((key) => ({
      ...key,
      time: duration > 0 ? clampNumber(key.time, 0, duration, key.time) : key.time,
      value: clampNumber(key.value, low, high, key.value),
    }));

    if (keys.length === 1) {
      keys.push({
        ...keys[0],
        time: duration > 0 ? duration : keys[0].time,
      });
    }

    return { min: low, max: high, keys };
  }

  function defaultParamCurve(duration, startValue, endValue, min, max) {
    const d = clampNumber(duration, 0, 600, 0);
    const low = Math.min(min, max);
    const high = Math.max(min, max);
    const start = clampNumber(startValue, low, high, low);
    const end = clampNumber(endValue, low, high, high);
    const span = d > 0 ? d : 1;
    const delta = end - start;
    return normalizeParamCurve({
      min: low,
      max: high,
      keys: [
        {
          time: 0,
          value: start,
          inTangent: defaultTangent(),
          outTangent: { dt: span * 0.33, dv: delta * 0.33 },
        },
        {
          time: span,
          value: end,
          inTangent: { dt: -span * 0.33, dv: -delta * 0.33 },
          outTangent: defaultTangent(),
        },
      ],
    }, { min: low, max: high, duration: span });
  }

  function scaleCurveDuration(curve, nextDuration, prevDuration) {
    const normalized = normalizeParamCurve(curve);
    const next = clampNumber(nextDuration, 0, 600, 0);
    const prev = clampNumber(prevDuration, 0, 600, 0);
    if (next <= 0 || prev <= 0 || Math.abs(next - prev) < 1e-6) {
      return normalizeParamCurve({ ...normalized, keys: normalized.keys }, { duration: next });
    }
    const ratio = next / prev;
    const keys = normalized.keys.map((key) => normalizeKeyframe({
      time: key.time * ratio,
      value: key.value,
      inTangent: { dt: key.inTangent.dt * ratio, dv: key.inTangent.dv },
      outTangent: { dt: key.outTangent.dt * ratio, dv: key.outTangent.dv },
    }));
    return normalizeParamCurve({ ...normalized, keys }, { duration: next });
  }

  function cubicPoint(p0, p1, p2, p3, u) {
    const t = 1 - u;
    const t2 = t * t;
    const u2 = u * u;
    const a = t2 * t;
    const b = 3 * t2 * u;
    const c = 3 * t * u2;
    const d = u2 * u;
    return {
      x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
      y: a * p0.y + b * p1.y + c * p2.y + d * p3.y,
    };
  }

  function evaluateSegmentY(keys, index, time) {
    const a = keys[index];
    const b = keys[index + 1];
    const p0 = { x: a.time, y: a.value };
    const p1 = { x: a.time + a.outTangent.dt, y: a.value + a.outTangent.dv };
    const p2 = { x: b.time + b.inTangent.dt, y: b.value + b.inTangent.dv };
    const p3 = { x: b.time, y: b.value };

    if (Math.abs(p0.x - p3.x) < 1e-6) return p0.y;

    let lo = 0;
    let hi = 1;
    let point = cubicPoint(p0, p1, p2, p3, 0.5);
    for (let i = 0; i < 24; i++) {
      if (point.x < time) lo = (lo + hi) * 0.5;
      else hi = (lo + hi) * 0.5;
      point = cubicPoint(p0, p1, p2, p3, (lo + hi) * 0.5);
    }
    return point.y;
  }

  function evaluateParamCurve(curve, timeSec) {
    const normalized = normalizeParamCurve(curve);
    const keys = normalized.keys;
    const t = clampNumber(timeSec, 0, 600, 0);

    if (!keys.length) return normalized.max;
    if (t <= keys[0].time) return keys[0].value;
    const last = keys[keys.length - 1];
    if (t >= last.time) return last.value;

    for (let i = 0; i < keys.length - 1; i++) {
      const a = keys[i];
      const b = keys[i + 1];
      if (t >= a.time && t <= b.time) {
        return evaluateSegmentY(keys, i, t);
      }
    }
    return last.value;
  }

  function evaluateParamCurveAtDuration(curve) {
    const normalized = normalizeParamCurve(curve);
    const last = normalized.keys[normalized.keys.length - 1];
    return last ? last.value : normalized.max;
  }

  function hasActiveCurve(curve) {
    return Array.isArray(curve?.keys) && curve.keys.length > 0;
  }

  return {
    clampNumber,
    lerp,
    defaultTangent,
    normalizeTangent,
    normalizeKeyframe,
    normalizeParamCurve,
    defaultParamCurve,
    scaleCurveDuration,
    evaluateParamCurve,
    evaluateParamCurveAtDuration,
    hasActiveCurve,
    cubicPoint,
  };
});
