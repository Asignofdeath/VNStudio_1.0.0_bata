/**
 * UI 图层关键帧动画 — 游戏运行时播放 + 公开 API
 *
 * 关键帧 x/y/w/h/rotation 为相对 ui.json 布局的偏移；播放时与 getUi() 当前布局合成绝对坐标。
 *
 * 剧本命令仅覆盖游戏内图层；其他界面（标题/存档/设置/历史）请用：
 *   await VNUiAnimation.play({ name: "菜单滑入" });
 *   await VNUiAnimation.play({ animId: "...", layerId: "menu-panel", screenId: "title" });
 */
(function (global) {
  "use strict";

  const STYLE_PROPS = ["position", "left", "top", "width", "height", "opacity", "transform"];

  function createRuntime(options) {
    const getRenderer = options.getRenderer;
    const sessions = new Map();

    function sessionKey(layerId) {
      return String(layerId || "").trim();
    }

    function resolveLayerEl(layerId, screenId) {
      const id = String(layerId || "").trim();
      if (!id) return null;
      const ui = resolveLayoutUi(screenId);
      if (typeof UICore !== "undefined" && UICore.queryLayerElement) {
        return UICore.queryLayerElement(document, id, ui, screenId);
      }
      const domId = UICore?.getLayerDomId?.(id) || id;
      return document.getElementById(domId);
    }

    function captureInlineStyles(el) {
      const saved = {};
      for (const prop of STYLE_PROPS) {
        saved[prop] = el.style.getPropertyValue(prop);
        saved[`${prop}Priority`] = el.style.getPropertyPriority(prop);
      }
      return saved;
    }

    function restoreInlineStyles(el, saved) {
      if (!saved) return;
      for (const prop of STYLE_PROPS) {
        const value = saved[prop];
        const priority = saved[`${prop}Priority`];
        if (value) el.style.setProperty(prop, value, priority || "");
        else el.style.removeProperty(prop);
      }
    }

    function applySample(layerEl, sampled) {
      // sampled 须为画布绝对坐标（相对关键帧需先 compose）
      layerEl.style.setProperty("position", "absolute", "important");
      layerEl.style.setProperty("left", `${sampled.x}px`, "important");
      layerEl.style.setProperty("top", `${sampled.y}px`, "important");
      layerEl.style.setProperty("width", `${sampled.w}px`, "important");
      layerEl.style.setProperty("height", `${sampled.h}px`, "important");
      const cssOpacity = AnimationCore.transparencyToCssOpacity(sampled.opacity);
      layerEl.style.setProperty("opacity", String(cssOpacity), "important");
      layerEl.style.setProperty(
        "transform",
        `rotate(${sampled.rotation}deg)`,
        "important",
      );
    }

    function resolveLayoutUi(screenId) {
      const ui = typeof options.getUi === "function" ? options.getUi() : null;
      if (ui) return ui;
      return null;
    }

    /**
     * @param layoutBaseOverride 立绘运行时传入「点位+尺寸」基值，覆盖图层布局
     */
    function sampleAbsolute(animation, time, layerId, screenId, layoutBaseOverride) {
      const relative = AnimationCore.sampleUiLayerAnimation(animation, time);
      const ui = resolveLayoutUi(screenId);
      const base =
        layoutBaseOverride ||
        AnimationCore.getUiLayerLayoutBase(ui, layerId, screenId);
      return AnimationCore.composeUiLayerAbsolute(relative, base);
    }

    function revealLayer(layerId, screenId, showLayer, layerEl) {
      if (!showLayer) return;
      const sid = AnimationCore.resolveUiLayerScreenId(screenId);
      if (sid === "game") {
        getRenderer?.()?.showGameLayer?.(layerId);
      }
      const el = layerEl || resolveLayerEl(layerId, screenId);
      if (!el) return;
      el.hidden = false;
      el.classList.remove("is-hidden");
    }

    function stopPlayback(session) {
      if (session.rafId != null) {
        cancelAnimationFrame(session.rafId);
        session.rafId = null;
      }
      session.playing = false;
    }

    function finishSession(session, resolveFn, holdLastFrame) {
      const key = sessionKey(session.layerId);
      if (session.generation !== sessions.get(key)?.generation) return;
      stopPlayback(session);
      if (!holdLastFrame) {
        restoreInlineStyles(session.layerEl, session.savedStyles);
      }
      if (sessions.get(key) === session) {
        sessions.delete(key);
      }
      resolveFn?.();
    }

    function abortSession(layerId) {
      const key = sessionKey(layerId);
      const session = sessions.get(key);
      if (!session) return;
      session.generation++;
      const resolveFn = session.playResolve;
      session.playResolve = null;
      stopPlayback(session);
      restoreInlineStyles(session.layerEl, session.savedStyles);
      sessions.delete(key);
      resolveFn?.();
    }

    async function loadAnimation(animId) {
      const url = `${AnimationCore.ANIMATIONS_DIR}/${animId}/${AnimationCore.ANIMATION_FILE}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`UI 动画数据加载失败: ${url}`);
      return AnimationCore.normalizeAnimation(await res.json());
    }

    function sampleAnimTime(elapsed, animDuration, loop) {
      if (animDuration <= 0) return 0;
      if (loop) return elapsed % animDuration;
      return Math.min(elapsed, animDuration);
    }

    function shouldStopPlayback(elapsed, animDuration, loop, playDuration) {
      if (loop) return false;
      if (playDuration != null && elapsed >= playDuration) return true;
      if (animDuration > 0 && elapsed >= animDuration) return true;
      return false;
    }

    function stop(cmd) {
      const layerId = String(cmd?.layerId || "").trim();
      const animId = cmd?.animId;
      const key = sessionKey(layerId);
      const session = sessions.get(key);
      if (!session) return;
      if (animId && session.animId !== animId) return;
      abortSession(layerId);
    }

    async function play(cmd) {
      const layerId = String(cmd?.layerId || "").trim();
      const animId = cmd?.animId;
      const screenId = AnimationCore.resolveUiLayerScreenId(
        cmd?.screenId || AnimationCore.DEFAULT_UI_LAYER_SCREEN_ID,
      );
      if (!layerId || !animId) {
        console.warn("uiAnimationPlay 缺少 layerId 或 animId:", cmd);
        return;
      }

      // hostEl：立绘指令可直接传入角色 DOM；layoutBase：点位合成基准
      const layoutBaseOverride =
        cmd.layoutBase && typeof cmd.layoutBase === "object" ? cmd.layoutBase : null;
      const layerEl =
        cmd.hostEl ||
        resolveLayerEl(layerId, screenId);
      if (!layerEl) {
        console.warn("uiAnimationPlay 找不到图层 DOM:", layerId, screenId);
        return;
      }

      abortSession(layerId);

      let animation;
      try {
        animation = await loadAnimation(animId);
      } catch (e) {
        console.warn(e.message || e);
        return;
      }

      const animDuration = animation.duration || 0;
      const loop = !!cmd.loop;
      const holdLastFrame =
        cmd.holdLastFrame != null ? !!cmd.holdLastFrame : animation.holdEnd !== false;
      const playDuration = !loop && cmd.duration > 0 ? cmd.duration : null;
      const showLayer = cmd.showLayer !== false;

      if (animDuration <= 0 && playDuration == null && !loop) return;

      revealLayer(layerId, screenId, showLayer, layerEl);

      const session = {
        layerId,
        screenId,
        layerEl,
        animId,
        savedStyles: captureInlineStyles(layerEl),
        generation: 0,
        rafId: null,
        playing: false,
        playResolve: null,
      };
      const key = sessionKey(layerId);
      sessions.set(key, session);
      const generation = ++session.generation;

      const sampleAt = (t) =>
        sampleAbsolute(animation, t, layerId, screenId, layoutBaseOverride);

      const run = () =>
        new Promise((resolve) => {
          session.playResolve = resolve;
          let elapsed = 0;
          let lastTs = 0;
          session.playing = true;

          function finish(sampleTime) {
            if (session.generation !== generation) return;
            const t = sampleAnimTime(sampleTime, animDuration, false);
            applySample(layerEl, sampleAt(t));
            finishSession(session, resolve, holdLastFrame);
          }

          function tick(ts) {
            if (session.generation !== generation) return;
            if (!session.playing) {
              finish(elapsed);
              return;
            }
            if (!lastTs) lastTs = ts;
            const dt = (ts - lastTs) / 1000;
            lastTs = ts;
            elapsed += dt;

            if (shouldStopPlayback(elapsed, animDuration, loop, playDuration)) {
              finish(elapsed);
              return;
            }

            const sampleTime = sampleAnimTime(elapsed, animDuration, loop);
            applySample(layerEl, sampleAt(sampleTime));
            session.rafId = requestAnimationFrame(tick);
          }

          applySample(layerEl, sampleAt(0));
          session.rafId = requestAnimationFrame(tick);
        });

      if (cmd.blocking === false) {
        void run();
        return;
      }
      return run();
    }

    return {
      play,
      stop,
      isPlaying: (layerId) => sessions.has(sessionKey(layerId)),
    };
  }

  function createPublicApi(options = {}) {
    const runtime = createRuntime(options);
    let animIndex = null;
    let indexPromise = null;

    async function loadIndex() {
      if (animIndex) return animIndex;
      if (!indexPromise) {
        indexPromise = fetch(
          `${AnimationCore.ANIMATIONS_DIR}/${AnimationCore.INDEX_FILE}`,
        )
          .then((res) => (res.ok ? res.json() : AnimationCore.defaultIndex()))
          .then((data) => AnimationCore.normalizeIndex(data))
          .catch(() => AnimationCore.defaultIndex());
      }
      animIndex = await indexPromise;
      return animIndex;
    }

    function filterUiEntries(entries, filters = {}) {
      const screenId = filters.screenId
        ? AnimationCore.resolveUiLayerScreenId(filters.screenId)
        : null;
      const layerId = filters.layerId ? String(filters.layerId).trim() : null;
      const name = filters.name ? String(filters.name).trim() : null;
      return (entries || []).filter((item) => {
        if (item.kind !== AnimationCore.ANIMATION_KIND_UI_LAYER) return false;
        if (screenId && AnimationCore.resolveUiLayerScreenId(item.targetScreenId) !== screenId) {
          return false;
        }
        if (layerId && item.targetLayerId !== layerId) return false;
        if (name && item.name !== name) return false;
        return true;
      });
    }

    async function resolveEntry(opts = {}) {
      const index = await loadIndex();
      if (opts.animId) {
        const entry = AnimationCore.findIndexEntry(index, opts.animId);
        if (!entry || entry.kind !== AnimationCore.ANIMATION_KIND_UI_LAYER) {
          throw new Error(`找不到 UI 动画: ${opts.animId}`);
        }
        return entry;
      }
      const matches = filterUiEntries(index.animations, opts);
      if (!matches.length) {
        const hint = [opts.name, opts.layerId, opts.screenId].filter(Boolean).join(" / ");
        throw new Error(`找不到 UI 动画${hint ? `: ${hint}` : ""}`);
      }
      if (matches.length > 1 && !opts.layerId && !opts.screenId) {
        throw new Error(`动画名称「${opts.name}」不唯一，请指定 layerId 或 screenId`);
      }
      return matches[0];
    }

    async function play(opts = {}) {
      const entry = await resolveEntry(opts);
      const layerId = opts.layerId || entry.targetLayerId;
      const screenId =
        opts.screenId || entry.targetScreenId || AnimationCore.DEFAULT_UI_LAYER_SCREEN_ID;
      return runtime.play({
        animId: entry.id,
        layerId,
        screenId,
        blocking: opts.blocking !== false,
        loop: opts.loop,
        duration: opts.duration,
        holdLastFrame: opts.holdLastFrame,
        showLayer: opts.showLayer,
        hostEl: opts.hostEl || null,
        layoutBase: opts.layoutBase || null,
      });
    }

    function stop(opts = {}) {
      runtime.stop({
        layerId: opts.layerId,
        animId: opts.animId,
      });
    }

    async function list(opts = {}) {
      const index = await loadIndex();
      return filterUiEntries(index.animations, opts).map((item) => ({
        id: item.id,
        name: item.name,
        layerId: item.targetLayerId,
        screenId: AnimationCore.resolveUiLayerScreenId(item.targetScreenId),
      }));
    }

    return {
      play,
      stop,
      list,
      loadIndex,
      isPlaying: runtime.isPlaying,
    };
  }

  global.UiLayerAnimationRuntime = { create: createRuntime };
  global.VNUiAnimation = { create: createPublicApi };
})(window);
