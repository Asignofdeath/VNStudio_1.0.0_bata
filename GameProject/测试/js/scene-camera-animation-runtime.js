/**
 * 场景镜头动画 — 对 #scene-stack 整体施加平移/缩放/旋转（非 UI 层）
 *
 * 持久姿态：播放结束 hold 时写入 currentPose；存档可读 getPose()。
 * 剧本：await VNSceneCamera.play({ name: "推进镜头", fromCurrent: true });
 */
(function (global) {
  "use strict";

  function createRuntime(options = {}) {
    let session = null;
    let currentPose =
      typeof AnimationCore !== "undefined"
        ? AnimationCore.defaultSceneCameraPose()
        : { panX: 0, panY: 0, zoom: 1, rotation: 0, originX: 50, originY: 50 };
    let livePose = null;
    const onPoseChange =
      typeof options.onPoseChange === "function" ? options.onPoseChange : null;

    function resolveSceneStackEl() {
      return document.getElementById("scene-stack");
    }

    function normalizePose(src) {
      if (typeof AnimationCore !== "undefined") {
        return AnimationCore.normalizeSceneCameraPose(src);
      }
      return {
        panX: Number(src?.panX) || 0,
        panY: Number(src?.panY) || 0,
        zoom: Number(src?.zoom) > 0 ? Number(src.zoom) : 1,
        rotation: Number(src?.rotation) || 0,
        originX: src?.originX != null ? Number(src.originX) : 50,
        originY: src?.originY != null ? Number(src.originY) : 50,
      };
    }

    function applyPose(stackEl, pose) {
      const p = normalizePose(pose);
      if (typeof AnimationCore !== "undefined" && AnimationCore.applySceneCameraPoseToElement) {
        AnimationCore.applySceneCameraPoseToElement(stackEl, p);
        return p;
      }
      if (!stackEl) return p;
      stackEl.style.setProperty("transform-origin", `${p.originX}% ${p.originY}%`, "important");
      stackEl.style.setProperty(
        "transform",
        `translate(${p.panX}px, ${p.panY}px) scale(${p.zoom}) rotate(${p.rotation}deg)`,
        "important",
      );
      return p;
    }

    function notifyPose(pose, { live = false } = {}) {
      const p = normalizePose(pose);
      if (live) {
        livePose = p;
      } else {
        currentPose = p;
        livePose = null;
      }
      onPoseChange?.(p);
    }

    function commitPose(stackEl, pose) {
      const p = applyPose(stackEl, pose);
      notifyPose(p, { live: false });
      return p;
    }

    function getPose() {
      return normalizePose(livePose || currentPose);
    }

    function setPose(pose, options = {}) {
      const stackEl = resolveSceneStackEl();
      const p = normalizePose(pose);
      if (stackEl && options.apply !== false) applyPose(stackEl, p);
      notifyPose(p, { live: false });
      return p;
    }

    function reset(options = {}) {
      const identity =
        typeof AnimationCore !== "undefined"
          ? AnimationCore.defaultSceneCameraPose()
          : { panX: 0, panY: 0, zoom: 1, rotation: 0, originX: 50, originY: 50 };
      return setPose(identity, options);
    }

    function stopPlayback(active) {
      if (active.rafId != null) {
        cancelAnimationFrame(active.rafId);
        active.rafId = null;
      }
      active.playing = false;
    }

    function finishSession(active, resolveFn, holdLastFrame, endPose) {
      if (session !== active) return;
      stopPlayback(active);
      if (holdLastFrame) {
        commitPose(active.stackEl, endPose);
      } else {
        commitPose(active.stackEl, active.startPose);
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
      commitPose(active.stackEl, active.startPose);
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

    function prepareAnimation(animation, fromCurrent) {
      let prepared = AnimationCore.normalizeSceneCameraAnimation(animation);
      if (fromCurrent) {
        prepared = AnimationCore.rebaseSceneCameraAnimationFromPose(prepared, currentPose);
      }
      return prepared;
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

      animation = prepareAnimation(animation, !!cmd.fromCurrent);

      const animDuration = animation.duration || 0;
      const loop = !!cmd.loop;
      const holdLastFrame =
        cmd.holdLastFrame != null ? !!cmd.holdLastFrame : animation.holdEnd !== false;
      const playDuration = !loop && cmd.duration > 0 ? cmd.duration : null;
      const instant = !!cmd.instant || (playDuration != null && playDuration <= 0);

      if (animDuration <= 0 && playDuration == null && !loop && !instant) return;

      const startPose = normalizePose(currentPose);
      const active = {
        stackEl,
        animId,
        startPose,
        rafId: null,
        playing: false,
        playResolve: null,
      };
      session = active;

      const sampleAt = (t) =>
        AnimationCore.normalizeSceneCameraPose(
          AnimationCore.sampleSceneCameraAnimation(animation, t),
        );

      if (instant || (animDuration <= 0 && !loop)) {
        const endT = animDuration > 0 ? animDuration : 0;
        const endPose = sampleAt(endT);
        if (holdLastFrame) commitPose(stackEl, endPose);
        else commitPose(stackEl, startPose);
        session = null;
        return;
      }

      const run = () =>
        new Promise((resolve) => {
          active.playResolve = resolve;
          let elapsed = 0;
          let lastTs = 0;
          active.playing = true;

          function finish(sampleTime) {
            if (session !== active) return;
            const t = sampleAnimTime(sampleTime, animDuration, false);
            const endPose = sampleAt(t);
            applyPose(stackEl, endPose);
            finishSession(active, resolve, holdLastFrame, endPose);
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
            const sampled = sampleAt(sampleTime);
            applyPose(stackEl, sampled);
            notifyPose(sampled, { live: true });
            active.rafId = requestAnimationFrame(tick);
          }

          const first = sampleAt(0);
          applyPose(stackEl, first);
          notifyPose(first, { live: true });
          active.rafId = requestAnimationFrame(tick);
        });

      if (cmd.blocking === false) {
        void run();
        return;
      }
      return run();
    }

    /** 跳过/跃进：立刻落到动画末帧并按 hold 规则提交姿态 */
    async function snapToEnd(cmd) {
      return play({
        ...cmd,
        blocking: false,
        loop: false,
        instant: true,
        holdLastFrame: cmd?.holdLastFrame != null ? cmd.holdLastFrame : true,
      });
    }

    // 启动时把当前姿态刷到 DOM（默认同 identity）
    const bootEl = resolveSceneStackEl();
    if (bootEl) applyPose(bootEl, currentPose);

    return {
      play,
      stop,
      snapToEnd,
      abortCurrentPlay,
      getPose,
      setPose,
      reset,
      isPlaying: () => !!session,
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
        fromCurrent: opts.fromCurrent,
        instant: opts.instant,
      });
    }

    function stop(opts = {}) {
      runtime.stop({ animId: opts.animId });
    }

    async function snapToEnd(opts = {}) {
      const entry = await resolveEntry(opts);
      return runtime.snapToEnd({
        animId: entry.id,
        holdLastFrame: opts.holdLastFrame,
        fromCurrent: opts.fromCurrent,
      });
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
      snapToEnd,
      list,
      loadIndex,
      getPose: runtime.getPose,
      setPose: runtime.setPose,
      reset: runtime.reset,
      isPlaying: runtime.isPlaying,
      abortCurrentPlay: runtime.abortCurrentPlay,
    };
  }

  global.SceneCameraAnimationRuntime = { create: createRuntime };
  global.VNSceneCamera = { create: createPublicApi };
})(window);
