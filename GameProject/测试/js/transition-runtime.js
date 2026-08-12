/**
 * 转场运行时：AE 式 crossfade / dip / wipe / iris
 */
(function (global) {
  "use strict";

  function clamp01(value, fallback = 1) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(1, Math.max(0, n));
  }

  function easeLinear(t) {
    return t;
  }

  function easeInOut(t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }

  function pickEasing(name) {
    return name === "linear" ? easeLinear : easeInOut;
  }

  const BLINDS_STRIP_COUNT = 8;

  /** 百叶窗：条带依次展开，direction 左/右=纵条，上/下=横条 */
  function buildBlindsMask(t, direction) {
    const count = BLINDS_STRIP_COUNT;
    const band = 100 / count;
    const isHorizontal = direction === "up" || direction === "down";
    const reverse = direction === "right" || direction === "down";
    const stops = [];
    for (let i = 0; i < count; i++) {
      const order = reverse ? count - 1 - i : i;
      const localT = Math.min(1, Math.max(0, (t * (count + 0.35) - order) / 0.9));
      const start = i * band;
      const end = start + band;
      const revealEnd = start + band * localT;
      stops.push(
        `#000 ${start}%`,
        `#000 ${revealEnd}%`,
        `transparent ${revealEnd}%`,
        `transparent ${end}%`,
      );
    }
    const angle = isHorizontal ? "180deg" : "90deg";
    return `linear-gradient(${angle}, ${stops.join(", ")})`;
  }

  /** 将一帧转场进度应用到 A/B 两个 DOM 槽位（renderer 与编辑器预览共用） */
  function applyCompositorFrame(fromEl, toEl, frame) {
    if (!fromEl || !toEl) return;
    const t = Math.min(1, Math.max(0, Number(frame?.progress) || 0));
    const type = frame?.type;

    fromEl.style.opacity = "1";
    toEl.style.opacity = "1";
    fromEl.style.transform = "none";
    toEl.style.transform = "none";
    fromEl.style.transformOrigin = "center center";
    toEl.style.transformOrigin = "center center";
    fromEl.style.filter = "none";
    toEl.style.filter = "none";
    fromEl.style.clipPath = "none";
    fromEl.style.webkitClipPath = "none";
    fromEl.style.maskImage = "none";
    fromEl.style.webkitMaskImage = "none";
    toEl.style.clipPath = "none";
    toEl.style.webkitClipPath = "none";
    toEl.style.maskImage = "none";
    toEl.style.webkitMaskImage = "none";

    if (type === TransitionCore.TYPE_CROSSFADE) {
      toEl.style.opacity = String(t);
      return;
    }

    if (type === TransitionCore.TYPE_BLUR_CROSSFADE) {
      const blurPx = Math.max(0, Number(frame?.blur) || 12);
      toEl.style.opacity = String(t);
      fromEl.style.filter = `blur(${blurPx * t}px)`;
      toEl.style.filter = `blur(${blurPx * (1 - t)}px)`;
      return;
    }

    if (type === TransitionCore.TYPE_ZOOM_CROSSFADE) {
      const fromScale = 1 - 0.15 * t;
      const toScale = 1.15 - 0.15 * t;
      fromEl.style.opacity = String(1 - t);
      toEl.style.opacity = String(t);
      fromEl.style.transform = `scale(${fromScale})`;
      toEl.style.transform = `scale(${toScale})`;
      return;
    }

    if (type === TransitionCore.TYPE_PUSH || type === TransitionCore.TYPE_SLIDE) {
      const dir = TransitionCore.cardinalDirection(frame?.direction);
      const pct = t * 100;
      if (dir === "left") {
        fromEl.style.transform = `translateX(-${pct}%)`;
        toEl.style.transform = `translateX(${100 - pct}%)`;
      } else if (dir === "right") {
        fromEl.style.transform = `translateX(${pct}%)`;
        toEl.style.transform = `translateX(-${100 - pct}%)`;
      } else if (dir === "up") {
        fromEl.style.transform = `translateY(-${pct}%)`;
        toEl.style.transform = `translateY(${100 - pct}%)`;
      } else {
        fromEl.style.transform = `translateY(${pct}%)`;
        toEl.style.transform = `translateY(-${100 - pct}%)`;
      }
      return;
    }

    if (type === TransitionCore.TYPE_COVER) {
      const dir = TransitionCore.cardinalDirection(frame?.direction);
      const pct = t * 100;
      fromEl.style.transform = "none";
      if (dir === "left") toEl.style.transform = `translateX(${100 - pct}%)`;
      else if (dir === "right") toEl.style.transform = `translateX(${-100 + pct}%)`;
      else if (dir === "up") toEl.style.transform = `translateY(${100 - pct}%)`;
      else toEl.style.transform = `translateY(${-100 + pct}%)`;
      return;
    }

    if (type === TransitionCore.TYPE_WIPE) {
      const dir = frame?.direction || "left";
      const feather = Math.min(0.5, Math.max(0, Number(frame?.feather) || 0));
      const pct = (1 - t) * 100;
      const reveal = t * 100;
      if (feather <= 0) {
        if (dir === "left") toEl.style.clipPath = `inset(0 ${pct}% 0 0)`;
        else if (dir === "right") toEl.style.clipPath = `inset(0 0 0 ${pct}%)`;
        else if (dir === "up") toEl.style.clipPath = `inset(0 0 ${pct}% 0)`;
        else if (dir === "down") toEl.style.clipPath = `inset(${pct}% 0 0 0)`;
        else if (dir === "diagonal") {
          toEl.style.clipPath = `polygon(0 0, ${reveal}% 0, 0 ${reveal}%)`;
        } else if (dir === "diagonalReverse") {
          toEl.style.clipPath = `polygon(100% 100%, ${100 - reveal}% 100%, 100% ${100 - reveal}%)`;
        } else {
          toEl.style.clipPath = `inset(0 ${pct}% 0 0)`;
        }
        toEl.style.webkitClipPath = toEl.style.clipPath;
      } else {
        const edge = t * 100;
        const band = feather * 100;
        if (dir === "left") {
          toEl.style.webkitMaskImage = `linear-gradient(to right, #000 ${edge - band}%, transparent ${edge + band}%)`;
        } else if (dir === "right") {
          toEl.style.webkitMaskImage = `linear-gradient(to left, #000 ${edge - band}%, transparent ${edge + band}%)`;
        } else if (dir === "up") {
          toEl.style.webkitMaskImage = `linear-gradient(to bottom, #000 ${edge - band}%, transparent ${edge + band}%)`;
        } else if (dir === "down") {
          toEl.style.webkitMaskImage = `linear-gradient(to top, #000 ${edge - band}%, transparent ${edge + band}%)`;
        } else if (dir === "diagonal") {
          toEl.style.webkitMaskImage = `linear-gradient(135deg, #000 ${edge - band}%, transparent ${edge + band}%)`;
        } else if (dir === "diagonalReverse") {
          toEl.style.webkitMaskImage = `linear-gradient(315deg, #000 ${edge - band}%, transparent ${edge + band}%)`;
        } else {
          toEl.style.webkitMaskImage = `linear-gradient(to right, #000 ${edge - band}%, transparent ${edge + band}%)`;
        }
        toEl.style.maskImage = toEl.style.webkitMaskImage;
      }
      return;
    }

    if (type === TransitionCore.TYPE_IRIS) {
      const center = frame?.center || [0.5, 0.5];
      const cx = center[0] * 100;
      const cy = center[1] * 100;
      const radius = t * 150;
      toEl.style.clipPath = `circle(${radius}% at ${cx}% ${cy}%)`;
      toEl.style.webkitClipPath = toEl.style.clipPath;
      return;
    }

    if (type === TransitionCore.TYPE_BOX_IRIS) {
      const center = frame?.center || [0.5, 0.5];
      const cx = center[0];
      const cy = center[1];
      const top = cy * 100 * (1 - t);
      const right = (1 - cx) * 100 * (1 - t);
      const bottom = (1 - cy) * 100 * (1 - t);
      const left = cx * 100 * (1 - t);
      toEl.style.clipPath = `inset(${top}% ${right}% ${bottom}% ${left}%)`;
      toEl.style.webkitClipPath = toEl.style.clipPath;
      return;
    }

    if (type === TransitionCore.TYPE_BLINDS) {
      const dir = TransitionCore.cardinalDirection(frame?.direction);
      const mask = buildBlindsMask(t, dir);
      toEl.style.webkitMaskImage = mask;
      toEl.style.maskImage = mask;
      return;
    }

    if (type === TransitionCore.TYPE_SPLIT) {
      const dir = TransitionCore.cardinalDirection(frame?.direction);
      const offset = t * 50;
      let path;
      if (dir === "up" || dir === "down") {
        path = `path(evenodd, 'M 0 ${-offset} L 100 ${-offset} L 100 ${50 - offset} L 0 ${50 - offset} Z M 0 ${50 + offset} L 100 ${50 + offset} L 100 ${100 + offset} L 0 ${100 + offset} Z')`;
      } else {
        path = `path(evenodd, 'M ${-offset} 0 L ${50 - offset} 0 L ${50 - offset} 100 L ${-offset} 100 Z M ${50 + offset} 0 L ${100 + offset} 0 L ${100 + offset} 100 L ${50 + offset} 100 Z')`;
      }
      fromEl.style.clipPath = path;
      fromEl.style.webkitClipPath = path;
      toEl.style.opacity = "1";
      return;
    }

    if (type === TransitionCore.TYPE_WHIP) {
      const dir = TransitionCore.cardinalDirection(frame?.direction);
      const blurPx = Math.max(0, Number(frame?.blur) || 24);
      const pct = t * 100;
      const motionBlur = blurPx * (1 - t);
      if (dir === "left") {
        fromEl.style.transform = `translateX(-${pct}%)`;
        toEl.style.transform = `translateX(${100 - pct}%)`;
      } else if (dir === "right") {
        fromEl.style.transform = `translateX(${pct}%)`;
        toEl.style.transform = `translateX(${-100 + pct}%)`;
      } else if (dir === "up") {
        fromEl.style.transform = `translateY(-${pct}%)`;
        toEl.style.transform = `translateY(${100 - pct}%)`;
      } else {
        fromEl.style.transform = `translateY(${pct}%)`;
        toEl.style.transform = `translateY(${-100 + pct}%)`;
      }
      fromEl.style.filter = `blur(${motionBlur}px)`;
      toEl.style.filter = `blur(${motionBlur}px)`;
    }
  }

  function create(options = {}) {
    const effectLayer = options.effectLayer || null;
    const basePath = String(options.basePath || "").replace(/\/$/, "");
    let indexCache = null;
    let overlayToken = 0;
    let compositorToken = 0;

    async function loadIndex() {
      if (indexCache) return indexCache;
      const url = `${basePath}/${TransitionCore.TRANSITIONS_DIR}/${TransitionCore.INDEX_FILE}`;
      try {
        const res = await fetch(url);
        if (!res.ok) {
          indexCache = TransitionCore.defaultIndex();
          return indexCache;
        }
        indexCache = TransitionCore.normalizeIndex(await res.json());
        return indexCache;
      } catch {
        indexCache = TransitionCore.defaultIndex();
        return indexCache;
      }
    }

    async function loadTransitionData(transitionId) {
      const id = String(transitionId || "").trim();
      if (!id || id.startsWith("builtin_")) {
        const preset = TransitionCore.builtInPresets().find((item) => item.id === id);
        return preset ? TransitionCore.normalizeTransition(preset.transition) : null;
      }
      const url = `${basePath}/${TransitionCore.TRANSITIONS_DIR}/${encodeURIComponent(id)}/${TransitionCore.TRANSITION_FILE}`;
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        return TransitionCore.normalizeTransition(await res.json());
      } catch {
        return null;
      }
    }

    async function resolveTransition(cmd) {
      const name = String(cmd?.transition || "").trim();
      if (!name && !cmd?.transitionId) return null;

      if (cmd?.transitionId) {
        const fromFile = await loadTransitionData(cmd.transitionId);
        if (fromFile) return fromFile;
      }

      const index = await loadIndex();
      const resolved = TransitionCore.resolveTransitionByName(index, name);
      if (!resolved) return null;
      if (resolved.builtIn && resolved.transition) return resolved.transition;
      if (resolved.entry?.id) {
        const fromFile = await loadTransitionData(resolved.entry.id);
        if (fromFile) return fromFile;
      }
      return TransitionCore.defaultTransition();
    }

    function sampleTransitionProgress(transition, linearT, elapsedSec, durationSec) {
      const effectiveCurve = TransitionCore.getEffectiveProgressCurve(transition);
      if (effectiveCurve && typeof CurveEval !== "undefined") {
        const curve = CurveEval.normalizeParamCurve(effectiveCurve, {
          min: 0,
          max: 1,
          duration: durationSec,
          startValue: 0,
          endValue: 1,
        });
        return clamp01(CurveEval.evaluateParamCurve(curve, elapsedSec), 0);
      }
      return pickEasing(transition.easing)(linearT);
    }

    async function animateTransitionProgress(durationSec, token, transition, tokenKind, onFrame) {
      const duration = Math.max(0, Number(durationSec) || 0);
      if (duration <= 0) {
        onFrame(1, 0);
        return;
      }
      const started = performance.now();
      await new Promise((resolve) => {
        const step = (now) => {
          const cancelled =
            tokenKind === "overlay" ? token !== overlayToken : token !== compositorToken;
          if (cancelled) return resolve();
          const linearT = Math.min(1, (now - started) / (duration * 1000));
          const elapsed = linearT * duration;
          const progress = sampleTransitionProgress(transition, linearT, elapsed, duration);
          onFrame(progress, linearT);
          if (linearT >= 1) return resolve();
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
    }

    async function animateProgress(durationSec, token, easingName, onFrame) {
      const duration = Math.max(0, Number(durationSec) || 0);
      const ease = pickEasing(easingName);
      if (duration <= 0) {
        onFrame(1);
        return;
      }
      const started = performance.now();
      await new Promise((resolve) => {
        const step = (now) => {
          if (token !== overlayToken && token !== compositorToken) return resolve();
          const raw = Math.min(1, (now - started) / (duration * 1000));
          onFrame(ease(raw));
          if (raw >= 1) return resolve();
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
    }

    async function animateOpacity(setOpacity, from, to, durationSec, token, easingName) {
      await animateProgress(durationSec, token, easingName, (t) => {
        setOpacity(from + (to - from) * t);
      });
    }

    async function playDip(transition, ctx) {
      const onSwap = typeof ctx?.onSwap === "function" ? ctx.onSwap : null;
      ctx?.suppressUi?.();
      try {
        if (!effectLayer) {
          if (onSwap) onSwap();
          return;
        }

        const token = ++overlayToken;
        const total = TransitionCore.effectiveDuration(transition, ctx?.cmd?.transitionDuration);
        const color = transition.color || "#000000";

        effectLayer.hidden = false;
        effectLayer.style.transition = "none";
        effectLayer.style.background = color;
        effectLayer.style.opacity = "0";
        effectLayer.style.pointerEvents = "none";

        const setOpacity = (value) => {
          if (token !== overlayToken) return;
          effectLayer.style.opacity = String(clamp01(value, 0));
        };

        if (TransitionCore.getEffectiveProgressCurve(transition)) {
          let swapped = false;
          await animateTransitionProgress(total, token, transition, "overlay", (progress) => {
            const opacity = progress <= 0.5 ? progress * 2 : (1 - progress) * 2;
            setOpacity(opacity);
            if (!swapped && progress >= 0.5) {
              swapped = true;
              if (onSwap) onSwap();
            }
          });
          if (token !== overlayToken) return;
          if (!swapped && onSwap) onSwap();
        } else {
          const half = total > 0 ? total / 2 : 0;
          await animateOpacity(setOpacity, 0, 1, half, token, transition.easing);
          if (token !== overlayToken) return;
          if (onSwap) onSwap();
          await animateOpacity(setOpacity, 1, 0, half, token, transition.easing);
          if (token !== overlayToken) return;
        }

        effectLayer.hidden = true;
        effectLayer.style.opacity = "0";
      } finally {
        ctx?.restoreUi?.();
      }
    }

    /** 闪白：快速提亮 → 换景 → 回落（非对称，比 dip 更短促） */
    async function playFlash(transition, ctx) {
      const onSwap = typeof ctx?.onSwap === "function" ? ctx.onSwap : null;
      ctx?.suppressUi?.();
      try {
        if (!effectLayer) {
          if (onSwap) onSwap();
          return;
        }

        const token = ++overlayToken;
        const total = TransitionCore.effectiveDuration(transition, ctx?.cmd?.transitionDuration);
        const color = transition.color || "#ffffff";
        const peakAt = 0.32;

        effectLayer.hidden = false;
        effectLayer.style.transition = "none";
        effectLayer.style.background = color;
        effectLayer.style.opacity = "0";
        effectLayer.style.pointerEvents = "none";

        const setOpacity = (value) => {
          if (token !== overlayToken) return;
          effectLayer.style.opacity = String(clamp01(value, 0));
        };

        let swapped = false;
        await animateTransitionProgress(total, token, transition, "overlay", (progress) => {
          let opacity;
          if (progress < peakAt) {
            opacity = progress / peakAt;
          } else {
            opacity = (1 - progress) / (1 - peakAt);
          }
          setOpacity(opacity);
          if (!swapped && progress >= peakAt) {
            swapped = true;
            if (onSwap) onSwap();
          }
        });

        if (token !== overlayToken) return;
        if (!swapped && onSwap) onSwap();

        effectLayer.hidden = true;
        effectLayer.style.opacity = "0";
      } finally {
        ctx?.restoreUi?.();
      }
    }

    async function playCompositor(transition, ctx) {
      const compositor = ctx?.compositor;
      const onSwap = typeof ctx?.onSwap === "function" ? ctx.onSwap : null;
      const cmd = ctx?.cmd;
      const fromState = ctx?.fromState;
      const toState = ctx?.toState;

      if (!compositor || !fromState || !toState) {
        if (onSwap) onSwap();
        return;
      }

      const runToken = ++compositorToken;
      const compToken = compositor.begin(fromState, toState);

      const duration = TransitionCore.effectiveDuration(transition, cmd?.transitionDuration);
      await animateTransitionProgress(duration, runToken, transition, "compositor", (progress) => {
        compositor.applyFrame(compToken, {
          type: transition.type,
          progress,
          direction: transition.direction,
          feather: transition.feather,
          center: transition.center,
          blur: transition.blur,
        });
      });

      if (runToken !== compositorToken) {
        compositor.cancel?.(compToken);
        return;
      }
      compositor.commit(cmd, compToken);
    }

    async function playTransitionData(transition, ctx = {}) {
      const tr = TransitionCore.normalizeTransition(transition);
      const duration = TransitionCore.effectiveDuration(tr, ctx?.cmd?.transitionDuration);

      if (tr.type === TransitionCore.TYPE_CUT || duration <= 0) {
        if (typeof ctx.onSwap === "function") ctx.onSwap();
        return;
      }

      if (tr.type === TransitionCore.TYPE_DIP) {
        return playDip(tr, ctx);
      }

      if (tr.type === TransitionCore.TYPE_FLASH) {
        return playFlash(tr, ctx);
      }

      if (TransitionCore.usesCompositor(tr.type)) {
        return playCompositor(tr, ctx);
      }

      if (typeof ctx.onSwap === "function") ctx.onSwap();
    }

    async function playFromCommand(cmd, ctxOrOnSwap) {
      const ctx =
        typeof ctxOrOnSwap === "function"
          ? { onSwap: ctxOrOnSwap }
          : (ctxOrOnSwap && typeof ctxOrOnSwap === "object" ? ctxOrOnSwap : {});

      const transition = await resolveTransition(cmd);
      if (!transition) {
        if (typeof ctx.onSwap === "function") ctx.onSwap();
        return;
      }

      const effective = {
        ...TransitionCore.normalizeTransition(transition),
        duration: TransitionCore.effectiveDuration(transition, cmd?.transitionDuration),
      };

      return playTransitionData(effective, { ...ctx, cmd });
    }

    async function playTransition(transition, ctxOrOnSwap) {
      const ctx =
        typeof ctxOrOnSwap === "function"
          ? { onSwap: ctxOrOnSwap }
          : (ctxOrOnSwap && typeof ctxOrOnSwap === "object" ? ctxOrOnSwap : {});
      return playTransitionData(transition, ctx);
    }

    function cancel() {
      overlayToken += 1;
      compositorToken += 1;
      if (effectLayer) {
        effectLayer.hidden = true;
        effectLayer.style.opacity = "0";
      }
    }

    return {
      playFromCommand,
      playTransition,
      cancel,
    };
  }

  global.VNTransition = { create, applyCompositorFrame };
})(typeof window !== "undefined" ? window : globalThis);
