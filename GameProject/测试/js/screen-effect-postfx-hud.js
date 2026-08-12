/**
 * 画面效果 — 风格化 HUD 叠加层（Canvas 2D）
 */
(function (root, factory) {
  const api = factory(root.ScreenEffectCore);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.ScreenEffectPostfxHud = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (maybeCore) {
  "use strict";

  const ScreenEffectCore = maybeCore
    || (typeof module === "object" && module.exports ? require("./screen-effect-core.js") : null);

  if (!ScreenEffectCore) {
    throw new Error("ScreenEffectPostfxHud 依赖 ScreenEffectCore");
  }

  const DEFAULT_FONT = "Consolas, 'Courier New', monospace";

  function blinkOpacity(timeSec, interval = 1.0) {
    return Math.floor(timeSec / interval) % 2 === 0 ? 1 : 0.15;
  }

  function buildCamcorderElements(params, timeSec) {
    const elements = [];
    const accent = params.hudColor || "#ff0000";
    const hudOpacity = params.hudOpacity ?? 1;
    const recOpacity = blinkOpacity(timeSec, 1.0) * hudOpacity;

    if (params.hudShowRec) {
      elements.push({
        type: "circle",
        x: 48,
        y: 48,
        r: 8,
        color: accent,
        opacity: recOpacity,
      });
      elements.push({
        type: "text",
        text: "REC",
        x: 68,
        y: 40,
        fontSize: 28,
        fontFamily: DEFAULT_FONT,
        color: accent,
        opacity: recOpacity,
      });
    }

    if (params.hudShowFrame) {
      elements.push({
        type: "frame",
        inset: 40,
        stroke: "#ffffff",
        lineWidth: 2,
        cornerLength: 24,
        opacity: hudOpacity * 0.85,
      });
    }

    return elements;
  }

  const HUD_TEMPLATES = {
    camcorder: buildCamcorderElements,
    recorder: buildCamcorderElements,
  };

  function drawCircle(ctx, el) {
    ctx.beginPath();
    ctx.arc(el.x, el.y, el.r, 0, Math.PI * 2);
    ctx.fillStyle = el.color || "#ffffff";
    ctx.globalAlpha = el.opacity ?? 1;
    ctx.fill();
  }

  function drawText(ctx, el) {
    const size = el.fontSize || 24;
    const family = el.fontFamily || DEFAULT_FONT;
    ctx.font = `bold ${size}px ${family}`;
    ctx.fillStyle = el.color || "#ffffff";
    ctx.globalAlpha = el.opacity ?? 1;
    ctx.textBaseline = "top";
    ctx.fillText(String(el.text || ""), el.x, el.y);
  }

  function drawFrame(ctx, el, width, height) {
    const inset = el.inset ?? 40;
    const len = el.cornerLength ?? 24;
    const x1 = inset;
    const y1 = inset;
    const x2 = width - inset;
    const y2 = height - inset;
    ctx.strokeStyle = el.stroke || "#ffffff";
    ctx.lineWidth = el.lineWidth ?? 2;
    ctx.globalAlpha = el.opacity ?? 1;
    ctx.beginPath();
    // top-left
    ctx.moveTo(x1, y1 + len);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x1 + len, y1);
    // top-right
    ctx.moveTo(x2 - len, y1);
    ctx.lineTo(x2, y1);
    ctx.lineTo(x2, y1 + len);
    // bottom-right
    ctx.moveTo(x2, y2 - len);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x2 - len, y2);
    // bottom-left
    ctx.moveTo(x1 + len, y2);
    ctx.lineTo(x1, y2);
    ctx.lineTo(x1, y2 - len);
    ctx.stroke();
  }

  function drawElements(ctx, elements, width, height) {
    ctx.clearRect(0, 0, width, height);
    for (const el of elements) {
      ctx.save();
      if (el.type === "circle") drawCircle(ctx, el);
      else if (el.type === "text") drawText(ctx, el);
      else if (el.type === "frame") drawFrame(ctx, el, width, height);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function create(options = {}) {
    const width = options.width || ScreenEffectCore.CANVAS_W;
    const height = options.height || ScreenEffectCore.CANVAS_H;
    const rootWindow = options.window || null;

    let canvas = options.canvas || null;
    let ctx = null;
    let raf = null;
    let running = false;
    let currentPreset = null;
    let currentParams = null;
    let currentIntensity = 1;

    function getWin() {
      return canvas?.ownerDocument?.defaultView || rootWindow || (typeof window !== "undefined" ? window : null);
    }

    function requestFrame(cb) {
      const win = getWin();
      if (win?.requestAnimationFrame) return win.requestAnimationFrame(cb);
      return requestAnimationFrame(cb);
    }

    function cancelFrame(id) {
      const win = getWin();
      if (win?.cancelAnimationFrame) return win.cancelAnimationFrame(id);
      return cancelAnimationFrame(id);
    }

    function ensureCtx() {
      if (!canvas) return null;
      if (!ctx || ctx.canvas !== canvas) {
        ctx = canvas.getContext("2d");
      }
      return ctx;
    }

    function setDisplayed(visible) {
      if (!canvas) return;
      canvas.hidden = !visible;
    }

    function renderFrame(timeSec) {
      const drawCtx = ensureCtx();
      if (!drawCtx || !currentPreset) return;
      const builder = HUD_TEMPLATES[currentPreset];
      if (!builder) return;
      const elements = builder(currentParams || {}, timeSec, currentIntensity);
      drawElements(drawCtx, elements, width, height);
    }

    function tick(now) {
      if (!running) return;
      renderFrame(now / 1000);
      raf = requestFrame(tick);
    }

    function stopLoop() {
      running = false;
      if (raf != null) {
        cancelFrame(raf);
        raf = null;
      }
    }

    function apply(preset, params, intensity = 1) {
      const presetId = ScreenEffectCore.normalizePostfxPreset(preset);
      if (!HUD_TEMPLATES[presetId] || !canvas) {
        hide();
        return false;
      }
      currentPreset = presetId;
      currentParams = params || {};
      currentIntensity = intensity;
      setDisplayed(true);
      renderFrame(performance.now() / 1000);
      if (!running) {
        running = true;
        raf = requestFrame(tick);
      }
      return true;
    }

    function hide() {
      stopLoop();
      currentPreset = null;
      currentParams = null;
      setDisplayed(false);
      if (ctx) ctx.clearRect(0, 0, width, height);
    }

    function destroy() {
      hide();
      canvas = null;
      ctx = null;
    }

    function setCanvas(nextCanvas) {
      if (canvas === nextCanvas) return;
      stopLoop();
      canvas = nextCanvas;
      ctx = null;
    }

    return {
      setCanvas,
      apply,
      hide,
      destroy,
    };
  }

  return { create };
});
