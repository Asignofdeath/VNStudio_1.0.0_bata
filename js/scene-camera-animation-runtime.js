/**
 * 场景镜头动画 — 对 #scene-stack 整体施加平移/缩放（非 UI 层）
 *
 * 剧本：await VNSceneCamera.play({ name: "推进镜头" });
 */
(function (global) {
  "use strict";

  const STYLE_PROPS = ["transform", "transformOrigin"];

  function createRuntime() {
    let session = null;

    function resolveSceneStackEl() {
      return document.getElementById("scene-stack");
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

    function applySample(stackEl, sampled) {
      const panX = Number(sampled?.panX) || 0;
      const panY = Number(sampled?.panY) || 0;
      const zoom = Number(sampled?.zoom) || 1;
      const rotation = Number(sampled?.rotation) || 0;
      stackEl.style.setProperty("transform-origin", "center center", "important");
      stackEl.style.setProperty(
        "transform",
        `translate(${panX}px, ${panY}px) scale(${zoom}) rotate(${rotation}deg)`,
        "important",
      );
    }

    function stopPlayback(active) {
      if (active.rafId != null) {
        cancelAnimationFrame(active.rafId);
        active.rafId = null;
      }
      active.playing = false;
    }

    function finishSession(active, resolveFn, holdLastFrame) {
      if (session !== active) return;
      stopPlayback(active);
      if (!holdLastFrame) {
        restoreInlineStyles(active.stackEl, active.savedStyles);
      }
      session = null;
      resolveFn?.();
    }

    function abortCurrentPlay() {
      if (!session) return;
      const active = session;
      const resolveFn = active.playResolve;
      active.playResolve = null;
      stopPlayback(active);
      restoreInlineStyles(active.stackEl, active.savedStyles);
      session = null;
      resolveFn?.();
    }

    async function loadAnimation(animId) {
      const url = `${AnimationCore.ANIMATIONS_DIR}/${animId}/${AnimationCore.ANIMATION_FILE}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`镜头动画数据加载失败: ${url}`);
      const data = AnimationCore.normalizeAnimation(await res.json());
      if (AnimationCore.getAnimationKind(data) !== AnimationCore.ANIMATION_KIND_SCENE_CAMERA) {
        throw new Error(`动画不是场景镜头类型: ${animId}`);
      }
      return data;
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
      if (!session) return;
      if (cmd?.animId && session.animId !== cmd.animId) return;
      abortCurrentPlay();
    }

    async function play(cmd) {
      const animId = cmd?.animId;
      if (!animId) {
        console.warn("sceneCameraPlay 缺少 animId:", cmd);
        return;
      }

      const stackEl = resolveSceneStackEl();
      if (!stackEl) {
        console.warn("sceneCameraPlay 找不到 #scene-stack");
        return;
      }

      abortCurrentPlay();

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

      if (animDuration <= 0 && playDuration == null && !loop) return;

      const active = {
        stackEl,
        animId,
        savedStyles: captureInlineStyles(stackEl),
        rafId: null,
        playing: false,
        playResolve: null,
      };
      session = active;

      const run = () =>
        new Promise((resolve) => {
          active.playResolve = resolve;
          let elapsed = 0;
          let lastTs = 0;
          active.playing = true;

          function finish(sampleTime) {
            if (session !== active) return;
            const t = sampleAnimTime(sampleTime, animDuration, false);
            applySample(stackEl, AnimationCore.sampleSceneCameraAnimation(animation, t));
            finishSession(active, resolve, holdLastFrame);
          }

          function tick(ts) {
            if (session !== active) return;
            if (!active.playing) {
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
            applySample(stackEl, AnimationCore.sampleSceneCameraAnimation(animation, sampleTime));
            active.rafId = requestAnimationFrame(tick);
          }

          applySample(stackEl, AnimationCore.sampleSceneCameraAnimation(animation, 0));
          active.rafId = requestAnimationFrame(tick);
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
      abortCurrentPlay,
      isPlaying: () => !!session,
    };
  }

  function createPublicApi() {
    const runtime = createRuntime();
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

    async function resolveEntry(opts = {}) {
      const index = await loadIndex();
      if (opts.animId) {
        const entry = AnimationCore.findIndexEntry(index, opts.animId);
        if (!entry || entry.kind !== AnimationCore.ANIMATION_KIND_SCENE_CAMERA) {
          throw new Error(`找不到镜头动画: ${opts.animId}`);
        }
        return entry;
      }
      const name = String(opts.name || "").trim();
      if (!name) throw new Error("请指定镜头动画名称");
      const entry = AnimationCore.findSceneCameraAnimationEntry(index, name);
      if (!entry) throw new Error(`找不到镜头动画: ${name}`);
      return entry;
    }

    async function play(opts = {}) {
      const entry = await resolveEntry(opts);
      return runtime.play({
        animId: entry.id,
        blocking: opts.blocking !== false,
        loop: opts.loop,
        duration: opts.duration,
        holdLastFrame: opts.holdLastFrame,
      });
    }

    function stop(opts = {}) {
      runtime.stop({ animId: opts.animId });
    }

    async function list() {
      const index = await loadIndex();
      return (index.animations || [])
        .filter((item) => item.kind === AnimationCore.ANIMATION_KIND_SCENE_CAMERA)
        .map((item) => ({ id: item.id, name: item.name }));
    }

    return {
      play,
      stop,
      list,
      loadIndex,
      isPlaying: runtime.isPlaying,
      abortCurrentPlay: runtime.abortCurrentPlay,
    };
  }

  global.SceneCameraAnimationRuntime = { create: createRuntime };
  global.VNSceneCamera = { create: createPublicApi };
})(window);
