/**
 * 关键帧动画 — 游戏运行时播放
 */
(function (global) {
  "use strict";

  function create(options) {
    const layerEl = options.layerEl;
    const getResourceRegistry = options.getResourceRegistry;

    let playing = false;
    let rafId = null;
    let currentAnimId = null;
    let playResolve = null;
    let playSession = 0;

    function getImageById(assetId) {
      const reg = getResourceRegistry?.();
      const images = reg?.images || [];
      return images.find((img) => img.id === assetId) || null;
    }

    function assetUrl(file) {
      return file || "";
    }

    function ensureStage() {
      let stage = layerEl.querySelector(".animation-stage");
      if (!stage) {
        stage = document.createElement("div");
        stage.className = "animation-stage";
        const scaler = document.createElement("div");
        scaler.className = "animation-stage__scaler";
        const frame = document.createElement("div");
        frame.className = "animation-stage__frame";
        const layers = document.createElement("div");
        layers.className = "animation-stage__layers";
        frame.appendChild(layers);
        scaler.appendChild(frame);
        stage.appendChild(scaler);
        layerEl.appendChild(stage);
      }
      return {
        scaler: layerEl.querySelector(".animation-stage__scaler"),
        frame: layerEl.querySelector(".animation-stage__frame"),
        layers: layerEl.querySelector(".animation-stage__layers"),
      };
    }

    function layoutStage(stageParts) {
      const vw = layerEl.clientWidth;
      const vh = layerEl.clientHeight;
      const scale = Math.min(vw / AnimationCore.CANVAS_W, vh / AnimationCore.CANVAS_H);
      const displayW = AnimationCore.CANVAS_W * scale;
      const displayH = AnimationCore.CANVAS_H * scale;
      stageParts.scaler.style.width = `${displayW}px`;
      stageParts.scaler.style.height = `${displayH}px`;
      stageParts.frame.style.transform = `scale(${scale})`;
    }

    function renderFrame(animation, time, stageParts) {
      const visible = AnimationCore.collectVisibleClips(animation, time);
      const layers = stageParts.layers;
      layers.innerHTML = "";

      visible.forEach((item) => {
        const transform = AnimationCore.sampleClipStatic(item.clip, item.localTime);
        const image = getImageById(item.clip.assetId);

        const layer = document.createElement("div");
        layer.className = "animation-layer-item";
        layer.style.zIndex = String(item.trackIndex + 1);

        const width = transform.w;
        const height = transform.h;
        layer.style.left = `${transform.x}px`;
        layer.style.top = `${transform.y}px`;
        layer.style.width = `${width}px`;
        layer.style.height = `${height}px`;
        layer.style.transform = `rotate(${transform.rotation}deg)`;
        const cssOpacity = AnimationCore.transparencyToCssOpacity(transform.opacity ?? 0);
        layer.style.opacity = String(cssOpacity);

        const img = document.createElement("img");
        img.className = "animation-layer-item__img";
        img.draggable = false;
        if (image?.file) {
          img.src = assetUrl(image.file);
          img.alt = image.name || "";
        }

        layer.appendChild(img);
        layers.appendChild(layer);
      });
    }

    function stopPlayback() {
      if (rafId != null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      playing = false;
    }

    function hideLayer() {
      stopPlayback();
      if (layerEl) {
        layerEl.hidden = true;
        layerEl.innerHTML = "";
      }
    }

    function finishPlaySession(session, resolveFn, holdLastFrame) {
      if (session !== playSession) return;
      stopPlayback();
      currentAnimId = null;
      if (!holdLastFrame) hideLayer();
      playResolve = null;
      resolveFn?.();
    }

    function abortCurrentPlay() {
      if (!playResolve) return;
      playSession++;
      const resolveFn = playResolve;
      playResolve = null;
      currentAnimId = null;
      stopPlayback();
      hideLayer();
      resolveFn();
    }

    async function loadAnimation(animId) {
      const url = `${AnimationCore.ANIMATIONS_DIR}/${animId}/${AnimationCore.ANIMATION_FILE}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`动画数据加载失败: ${url}`);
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
      const animId = cmd?.animId;
      if (!animId || currentAnimId !== animId) return;
      playSession++;
      const session = playSession;
      const resolveFn = playResolve;
      playResolve = null;
      currentAnimId = null;
      stopPlayback();
      hideLayer();
      if (resolveFn) resolveFn();
      return session;
    }

    async function play(cmd) {
      const animId = cmd?.animId;
      if (!animId || !layerEl) {
        console.warn("animationPlay 缺少 animId 或动画图层:", cmd);
        return;
      }

      abortCurrentPlay();
      hideLayer();

      let animation;
      try {
        animation = await loadAnimation(animId);
      } catch (e) {
        console.warn(e.message || e);
        return;
      }

      const animDuration = animation.duration || 0;
      const loop = !!cmd.loop;
      const holdLastFrame = !!cmd.holdLastFrame;
      const playDuration = !loop && cmd.duration > 0 ? cmd.duration : null;

      if (animDuration <= 0 && playDuration == null && !loop) return;

      playSession++;
      const session = playSession;
      currentAnimId = animId;

      layerEl.hidden = false;
      const stageParts = ensureStage();
      layoutStage(stageParts);

      return new Promise((resolve) => {
        playResolve = resolve;
        let elapsed = 0;
        let lastTs = 0;
        playing = true;

        function finish(sampleTime) {
          if (session !== playSession) return;
          stopPlayback();
          const t = sampleAnimTime(sampleTime, animDuration, false);
          renderFrame(animation, t, stageParts);
          finishPlaySession(session, resolve, holdLastFrame);
        }

        function tick(ts) {
          if (session !== playSession) return;
          if (!playing) {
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
          renderFrame(animation, sampleTime, stageParts);
          rafId = requestAnimationFrame(tick);
        }

        renderFrame(animation, 0, stageParts);
        rafId = requestAnimationFrame(tick);
      });
    }

    return {
      play,
      stop,
      hideLayer,
      isPlaying: () => playing,
      getCurrentAnimId: () => currentAnimId,
    };
  }

  global.AnimationRuntime = { create };
})(window);
