/**
 * 参数曲线编辑器 — Canvas 弹窗
 */
(function (root, factory) {
  const api = factory(root.CurveEval);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.CurveEditor = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (maybeEval) {
  "use strict";

  const CurveEval = maybeEval
    || (typeof module === "object" && module.exports ? require("./curve-eval.js") : null);

  if (!CurveEval) {
    throw new Error("CurveEditor 依赖 CurveEval");
  }

  const PLOT_PAD = { left: 52, right: 16, top: 16, bottom: 28 };
  const HIT_KEY = 9;
  const HIT_HANDLE = 8;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function cloneCurve(curve) {
    return JSON.parse(JSON.stringify(curve));
  }

  function formatAxisValue(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return "0";
    if (Math.abs(n) >= 100 || (Math.abs(n) < 0.01 && n !== 0)) return n.toPrecision(3);
    if (Number.isInteger(n)) return String(n);
    return n.toFixed(Math.abs(n) < 1 ? 3 : 2).replace(/\.?0+$/, "");
  }

  function createModal() {
    let modal = null;
    let canvas = null;
    let ctx = null;
    let state = null;
    let drag = null;
    let onApply = null;

    function ensureModal() {
      if (modal) return;
      modal = document.createElement("div");
      modal.className = "ce-modal";
      modal.hidden = true;
      modal.innerHTML = `
        <div class="ce-modal-backdrop" data-ce-close></div>
        <div class="ce-modal-panel" role="dialog" aria-modal="true">
          <div class="ce-modal-header">
            <span class="ce-modal-title" id="ce-modal-title">曲线</span>
            <button type="button" class="ce-modal-close" data-ce-close title="关闭">×</button>
          </div>
          <div class="ce-modal-body">
            <div class="ce-meta-row">
              <span class="ce-meta-item">模块持续时间：<strong id="ce-duration-label">0</strong> 秒</span>
            </div>
            <div class="ce-editor-wrap">
              <div class="ce-axis-y">
                <span class="ce-axis-value" id="ce-max-label">0</span>
                <span class="ce-axis-label" id="ce-param-label">value</span>
                <span class="ce-axis-value" id="ce-min-label">0</span>
              </div>
              <canvas class="ce-canvas" id="ce-canvas" width="480" height="260"></canvas>
            </div>
            <div class="ce-axis-x">
              <span>0</span>
              <span id="ce-duration-axis">0</span>
            </div>
          </div>
          <div class="ce-modal-footer">
            <button type="button" class="ce-btn" id="ce-btn-clear">清除曲线</button>
            <button type="button" class="ce-btn ce-btn-primary" id="ce-btn-apply">确定</button>
          </div>
        </div>
      `;
      document.body.appendChild(modal);
      canvas = modal.querySelector("#ce-canvas");
      ctx = canvas.getContext("2d");

      modal.querySelectorAll("[data-ce-close]").forEach((el) => {
        el.addEventListener("click", close);
      });
      modal.querySelector("#ce-btn-apply").addEventListener("click", applyAndClose);
      modal.querySelector("#ce-btn-clear").addEventListener("click", clearCurve);

      canvas.addEventListener("pointerdown", onPointerDown);
      canvas.addEventListener("pointermove", onPointerMove);
      canvas.addEventListener("pointerup", onPointerUp);
      canvas.addEventListener("pointerleave", onPointerUp);
      canvas.addEventListener("dblclick", onDoubleClick);

      window.addEventListener("keydown", onKeyDown);
    }

    function plotRect() {
      const w = canvas.width;
      const h = canvas.height;
      return {
        x: PLOT_PAD.left,
        y: PLOT_PAD.top,
        w: w - PLOT_PAD.left - PLOT_PAD.right,
        h: h - PLOT_PAD.top - PLOT_PAD.bottom,
      };
    }

    function timeToX(time, rect, duration) {
      const d = Math.max(duration, 1e-6);
      return rect.x + (time / d) * rect.w;
    }

    function valueToY(value, rect, min, max) {
      const span = Math.max(max - min, 1e-6);
      return rect.y + (1 - (value - min) / span) * rect.h;
    }

    function xToTime(x, rect, duration) {
      const d = Math.max(duration, 1e-6);
      return clamp(((x - rect.x) / rect.w) * d, 0, d);
    }

    function yToValue(y, rect, min, max) {
      const span = Math.max(max - min, 1e-6);
      return clamp(max - ((y - rect.y) / rect.h) * span, min, max);
    }

    function getKeyScreen(key, rect, duration, min, max) {
      return {
        x: timeToX(key.time, rect, duration),
        y: valueToY(key.value, rect, min, max),
      };
    }

    function getHandleScreen(key, tangent, rect, duration, min, max, which) {
      const base = getKeyScreen(key, rect, duration, min, max);
      return {
        x: timeToX(key.time + tangent.dt, rect, duration),
        y: valueToY(key.value + tangent.dv, rect, min, max),
        baseX: base.x,
        baseY: base.y,
        which,
      };
    }

    function dist(ax, ay, bx, by) {
      const dx = ax - bx;
      const dy = ay - by;
      return Math.sqrt(dx * dx + dy * dy);
    }

    function activeHandleSides(index, keyCount) {
      if (keyCount <= 1) return [];
      if (index <= 0) return ["out"];
      if (index >= keyCount - 1) return ["in"];
      return ["in", "out"];
    }

    /** 仅初始化当前位置允许显示的那一侧切线（端点不补无用 in/out） */
    function initKeyTangents(key, index, keys) {
      if (!key || !keys?.length) return;
      const sides = activeHandleSides(index, keys.length);
      const prev = index > 0 ? keys[index - 1] : null;
      const next = index < keys.length - 1 ? keys[index + 1] : null;

      if (sides.includes("out") && next) {
        const outZero = Math.abs(key.outTangent.dt) < 1e-6 && Math.abs(key.outTangent.dv) < 1e-6;
        if (outZero) {
          key.outTangent = {
            dt: (next.time - key.time) / 3,
            dv: (next.value - key.value) / 3,
          };
        }
      }
      if (sides.includes("in") && prev) {
        const inZero = Math.abs(key.inTangent.dt) < 1e-6 && Math.abs(key.inTangent.dv) < 1e-6;
        if (inZero) {
          key.inTangent = {
            dt: -((key.time - prev.time) / 3),
            dv: -((key.value - prev.value) / 3),
          };
        }
      }
    }

    function initAllInteriorTangents(keys) {
      if (!Array.isArray(keys)) return;
      for (let i = 0; i < keys.length; i++) {
        initKeyTangents(keys[i], i, keys);
      }
    }

    function drawHandleLine(ctx, pt, handlePt) {
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineTo(handlePt.x, handlePt.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(handlePt.x, handlePt.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    function shouldDrawHandles(index) {
      return index === state?.selectedIndex;
    }

    function pickTarget(px, py) {
      if (!state) return null;
      const { curve, duration } = state;
      const rect = plotRect();
      const min = curve.min;
      const max = curve.max;
      const keys = curve.keys;
      let best = null;
      let bestDist = Infinity;

      keys.forEach((key, index) => {
        const sides = activeHandleSides(index, keys.length);
        const keyPt = getKeyScreen(key, rect, duration, min, max);

        for (const which of sides) {
          const tangent = which === "in" ? key.inTangent : key.outTangent;
          const handle = getHandleScreen(key, tangent, rect, duration, min, max, which);
          const d = dist(px, py, handle.x, handle.y);
          if (d < HIT_HANDLE && d < bestDist) {
            bestDist = d;
            best = { type: "handle", index, which };
          }
        }

        const dk = dist(px, py, keyPt.x, keyPt.y);
        if (dk < HIT_KEY && dk < bestDist) {
          bestDist = dk;
          best = { type: "key", index };
        }
      });

      return best;
    }

    function draw() {
      if (!ctx || !state) return;
      const { curve, duration, label, selectedIndex } = state;
      const rect = plotRect();
      const min = curve.min;
      const max = curve.max;
      const w = canvas.width;
      const h = canvas.height;

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#1a1a1a";
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

      ctx.strokeStyle = "#2e2e2e";
      ctx.lineWidth = 1;
      const gridX = 8;
      const gridY = 6;
      for (let i = 0; i <= gridX; i++) {
        const x = rect.x + (rect.w / gridX) * i;
        ctx.beginPath();
        ctx.moveTo(x, rect.y);
        ctx.lineTo(x, rect.y + rect.h);
        ctx.stroke();
      }
      for (let i = 0; i <= gridY; i++) {
        const y = rect.y + (rect.h / gridY) * i;
        ctx.beginPath();
        ctx.moveTo(rect.x, y);
        ctx.lineTo(rect.x + rect.w, y);
        ctx.stroke();
      }

      const keys = curve.keys;
      if (keys.length >= 2) {
        ctx.strokeStyle = "#f2f2f2";
        ctx.lineWidth = 2;
        ctx.beginPath();
        const samples = Math.max(48, Math.round(rect.w));
        for (let i = 0; i <= samples; i++) {
          const t = (duration * i) / samples;
          const yVal = CurveEval.evaluateParamCurve(curve, t);
          const x = timeToX(t, rect, duration);
          const y = valueToY(yVal, rect, min, max);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      keys.forEach((key, index) => {
        const pt = getKeyScreen(key, rect, duration, min, max);
        const isSelected = index === selectedIndex;
        const sides = activeHandleSides(index, keys.length);

        ctx.strokeStyle = "#4caf50";
        ctx.lineWidth = 1;
        ctx.fillStyle = "#4caf50";
        if (shouldDrawHandles(index)) {
          for (const which of sides) {
            const tangent = which === "in" ? key.inTangent : key.outTangent;
            const handlePt = getHandleScreen(key, tangent, rect, duration, min, max, which);
            drawHandleLine(ctx, pt, handlePt);
          }
        }

        ctx.fillStyle = isSelected ? "#ff5555" : "#e53935";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 5, 0, Math.PI * 2);
        ctx.fill();
      });

      const title = modal.querySelector("#ce-param-label");
      if (title) title.textContent = label || "value";
      const maxLabel = modal.querySelector("#ce-max-label");
      const minLabel = modal.querySelector("#ce-min-label");
      if (maxLabel) maxLabel.textContent = formatAxisValue(max);
      if (minLabel) minLabel.textContent = formatAxisValue(min);
    }

    function onPointerDown(e) {
      if (!state || state.duration <= 0) return;
      const rect = canvas.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width) * canvas.width;
      const py = ((e.clientY - rect.top) / rect.height) * canvas.height;
      const target = pickTarget(px, py);
      canvas.setPointerCapture(e.pointerId);
      if (target) {
        state.selectedIndex = target.index;
        if (target.type === "key" || target.type === "handle") {
          initKeyTangents(state.curve.keys[target.index], target.index, state.curve.keys);
        }
        drag = { ...target, startX: px, startY: py };
      } else {
        state.selectedIndex = -1;
        drag = { type: "new", startX: px, startY: py };
      }
      draw();
    }

    function onPointerMove(e) {
      if (!state || !drag) return;
      const plot = plotRect();
      const rect = canvas.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width) * canvas.width;
      const py = ((e.clientY - rect.top) / rect.height) * canvas.height;
      const { duration, curve } = state;
      const min = curve.min;
      const max = curve.max;

      if (drag.type === "key") {
        if (state.lockEndpoints) return;
        const key = curve.keys[drag.index];
        const prevTime = drag.index > 0 ? curve.keys[drag.index - 1].time + 1e-4 : 0;
        const nextTime = drag.index < curve.keys.length - 1 ? curve.keys[drag.index + 1].time - 1e-4 : duration;
        key.time = clamp(xToTime(px, plot, duration), prevTime, nextTime);
        key.value = yToValue(py, plot, min, max);
      } else if (drag.type === "handle") {
        const key = curve.keys[drag.index];
        const sides = activeHandleSides(drag.index, curve.keys.length);
        if (!sides.includes(drag.which)) return;
        const tangent = drag.which === "in" ? key.inTangent : key.outTangent;
        const time = xToTime(px, plot, duration);
        const value = yToValue(py, plot, min, max);
        tangent.dt = time - key.time;
        tangent.dv = value - key.value;
      }
      draw();
    }

    function onPointerUp(e) {
      if (!drag) return;
      if (drag.type === "new" && state) {
        if (state.lockEndpoints) {
          drag = null;
          return;
        }
        const plot = plotRect();
        const rect = canvas.getBoundingClientRect();
        const px = ((e.clientX - rect.left) / rect.width) * canvas.width;
        const py = ((e.clientY - rect.top) / rect.height) * canvas.height;
        if (dist(px, py, drag.startX, drag.startY) < 4) {
          const time = xToTime(px, plot, state.duration);
          const value = yToValue(py, plot, state.curve.min, state.curve.max);
          const keys = state.curve.keys;
          const next = CurveEval.normalizeKeyframe({
            time,
            value,
            inTangent: CurveEval.defaultTangent(),
            outTangent: CurveEval.defaultTangent(),
          });
          keys.push(next);
          keys.sort((a, b) => a.time - b.time);
          state.curve.keys = keys;
          state.selectedIndex = keys.findIndex((key) => key.time === next.time);
          if (state.selectedIndex >= 0) {
            initKeyTangents(keys[state.selectedIndex], state.selectedIndex, keys);
          }
        }
      }
      drag = null;
      try { canvas.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      draw();
    }

    function onDoubleClick(e) {
      if (!state || state.duration <= 0 || state.lockEndpoints) return;
      const plot = plotRect();
      const rect = canvas.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width) * canvas.width;
      const py = ((e.clientY - rect.top) / rect.height) * canvas.height;
      const target = pickTarget(px, py);
      if (target?.type === "key" && state.curve.keys.length > 2) {
        state.curve.keys.splice(target.index, 1);
        state.selectedIndex = -1;
        draw();
        return;
      }
      const time = xToTime(px, plot, state.duration);
      const value = yToValue(py, plot, state.curve.min, state.curve.max);
      state.curve.keys.push(CurveEval.normalizeKeyframe({
        time,
        value,
        inTangent: CurveEval.defaultTangent(),
        outTangent: CurveEval.defaultTangent(),
      }));
      state.curve.keys.sort((a, b) => a.time - b.time);
      state.curve = CurveEval.normalizeParamCurve(state.curve, { duration: state.duration });
      state.selectedIndex = state.curve.keys.findIndex((key) => key.time === time);
      if (state.selectedIndex >= 0) {
        initKeyTangents(state.curve.keys[state.selectedIndex], state.selectedIndex, state.curve.keys);
      }
      draw();
    }

    function onKeyDown(e) {
      if (!modal || modal.hidden || !state || state.lockEndpoints) return;
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      const index = state.selectedIndex;
      if (index < 0 || state.curve.keys.length <= 2) return;
      state.curve.keys.splice(index, 1);
      state.selectedIndex = -1;
      draw();
      e.preventDefault();
    }

    function clearCurve() {
      if (!state) return;
      state.curve = CurveEval.normalizeParamCurve({
        min: state.curve.min,
        max: state.curve.max,
        keys: [],
      }, {
        min: state.curve.min,
        max: state.curve.max,
        duration: state.duration,
        startValue: state.startValue,
        endValue: state.endValue,
      });
      state.cleared = true;
      draw();
    }

    function applyAndClose() {
      if (!state) return;
      const result = cloneCurve(state.curve);
      const cleared = !!state.cleared && (!result.keys || result.keys.length === 0);
      if (onApply) onApply(cleared ? null : result);
      close();
    }

    function open(options = {}) {
      ensureModal();
      const duration = Math.max(0, Number(options.duration) || 0);
      const min = Number(options.min);
      const max = Number(options.max);
      const startValue = Number(options.startValue);
      const endValue = Number(options.endValue);
      onApply = typeof options.onApply === "function" ? options.onApply : null;

      const curve = CurveEval.normalizeParamCurve(options.curve, {
        min,
        max,
        duration,
        startValue,
        endValue,
      });

      state = {
        label: options.label || "value",
        mode: options.mode || "param",
        lockTime: !!options.lockTime,
        lockEndpoints: !!options.lockEndpoints,
        duration,
        startValue,
        endValue,
        curve,
        selectedIndex: -1,
        cleared: false,
      };
      initAllInteriorTangents(state.curve.keys);

      const titleSuffix = state.mode === "segment" ? " · 段过渡" : " · 曲线";
      modal.querySelector("#ce-modal-title").textContent = `${options.title || options.label || "参数"}${titleSuffix}`;

      const durationAxis = modal.querySelector("#ce-duration-axis");
      if (durationAxis) durationAxis.textContent = String(duration);

      const clearBtn = modal.querySelector("#ce-btn-clear");
      if (clearBtn) {
        clearBtn.textContent = state.mode === "segment" ? "恢复线性" : "清除曲线";
      }

      // 每次 open 重建 meta 行，避免段模式替换 innerHTML 后丢失 #ce-duration-label 导致再次打开报错
      const metaItem = modal.querySelector(".ce-meta-item");
      if (metaItem) {
        const segHint = options.segmentHint || "";
        metaItem.replaceChildren();
        if (state.mode === "segment" && segHint) {
          metaItem.append("段范围：");
          const strong = document.createElement("strong");
          strong.textContent = segHint;
          metaItem.appendChild(strong);
        } else {
          metaItem.append("模块持续时间：");
          const durStrong = document.createElement("strong");
          durStrong.id = "ce-duration-label";
          durStrong.textContent = String(duration);
          metaItem.append(durStrong, " 秒");
        }
      }

      modal.hidden = false;
      draw();
    }

    function close() {
      if (modal) modal.hidden = true;
      drag = null;
      state = null;
      onApply = null;
    }

    function destroy() {
      close();
      if (modal) modal.remove();
      modal = null;
      canvas = null;
      ctx = null;
    }

    return { open, close, destroy };
  }

  function drawThumbnail(canvas, options = {}) {
    if (!canvas || typeof CurveEval === "undefined") return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const duration = Math.max(Number(options.duration) || 0, 1e-6);
    const min = Number(options.min);
    const max = Number(options.max);
    const curve = CurveEval.normalizeParamCurve(options.curve, {
      min,
      max,
      duration,
    });

    const w = canvas.width;
    const h = canvas.height;
    const pad = { left: 4, right: 4, top: 4, bottom: 4 };
    const plot = {
      x: pad.left,
      y: pad.top,
      w: w - pad.left - pad.right,
      h: h - pad.top - pad.bottom,
    };

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#1a1a1a";
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "#2e2e2e";
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const x = plot.x + (plot.w / 4) * i;
      ctx.beginPath();
      ctx.moveTo(x, plot.y);
      ctx.lineTo(x, plot.y + plot.h);
      ctx.stroke();
    }

    const span = Math.max(curve.max - curve.min, 1e-6);
    const timeToX = (time) => plot.x + (time / duration) * plot.w;
    const valueToY = (value) => plot.y + (1 - (value - curve.min) / span) * plot.h;

    if (curve.keys.length >= 2) {
      ctx.strokeStyle = "#e8e8e8";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const samples = Math.max(24, Math.round(plot.w));
      for (let i = 0; i <= samples; i++) {
        const t = (duration * i) / samples;
        const yVal = CurveEval.evaluateParamCurve(curve, t);
        const x = timeToX(t);
        const y = valueToY(yVal);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    curve.keys.forEach((key) => {
      ctx.fillStyle = "#e53935";
      ctx.beginPath();
      ctx.arc(timeToX(key.time), valueToY(key.value), 2.5, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  return { createModal, drawThumbnail };
});
