/**
 * Spine 3.8 WebGL 运行时封装 — 立绘槽位内单实例播放
 *
 * 依赖：js/vendor/spine-3.8/spine-webgl.js（全局 spine）
 */
(function (root, factory) {
  const api = factory(root.SpineCore);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.SpineRuntime = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (maybeSpineCore) {
  "use strict";

  const SpineCore = maybeSpineCore
    || (typeof module === "object" && module.exports ? require("./spine-core.js") : null);

  function isRuntimeAvailable() {
    return typeof spine !== "undefined"
      && spine?.webgl
      && spine?.Skeleton
      && spine?.AnimationState;
  }

  function waitForAssetManager(assetManager, onDone, onError) {
    const tick = () => {
      if (!assetManager) {
        onError(new Error("AssetManager missing"));
        return;
      }
      if (assetManager.isLoadingComplete()) {
        if (assetManager.hasErrors()) {
          const errors = assetManager.getErrors();
          onError(new Error(String(errors?.[0] || "Spine asset load failed")));
          return;
        }
        onDone();
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function readSkeletonData(assetManager, skeletonPath, atlasLoader, scale) {
    const lower = skeletonPath.toLowerCase();
    if (lower.endsWith(".skel")) {
      const binary = new spine.SkeletonBinary(atlasLoader);
      binary.scale = scale;
      return binary.readSkeletonData(assetManager.get(skeletonPath));
    }
    const json = new spine.SkeletonJson(atlasLoader);
    json.scale = scale;
    return json.readSkeletonData(assetManager.get(skeletonPath));
  }

  function computeSetupBounds(skeleton) {
    skeleton.setToSetupPose();
    skeleton.updateWorldTransform();
    const offset = new spine.Vector2();
    const size = new spine.Vector2();
    skeleton.getBounds(offset, size, []);
    return { offset, size };
  }

  /** 单个立绘槽位内的 Spine 实例 */
  function createHost(options) {
    const container = options.container;
    if (!container) {
      return {
        isReady: () => false,
        setAnimation() {},
        update() {},
        render() {},
        dispose() {},
      };
    }

    let canvas = null;
    let gl = null;
    let shader = null;
    let batcher = null;
    let skeletonRenderer = null;
    let mvp = null;
    let assetManager = null;
    let skeleton = null;
    let animationState = null;
    let bounds = null;
    let premultipliedAlpha = true;
    let ready = false;
    let disposed = false;
    let lastFrameTime = 0;
    let pendingAnimation = null;

    function ensureCanvas() {
      const doc = container.ownerDocument || document;
      if (canvas && canvas.parentElement === container) return canvas;
      canvas = doc.createElement("canvas");
      canvas.className = "sprite-spine-canvas";
      canvas.style.position = "absolute";
      canvas.style.inset = "0";
      canvas.style.width = "100%";
      canvas.style.height = "100%";
      canvas.style.pointerEvents = "none";
      container.appendChild(canvas);
      return canvas;
    }

    function initGl() {
      ensureCanvas();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(container.clientWidth * dpr));
      const h = Math.max(1, Math.round(container.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      if (!gl) {
        gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: false })
          || canvas.getContext("experimental-webgl", { alpha: true, premultipliedAlpha: false });
        if (!gl) throw new Error("WebGL unavailable for Spine");
        shader = spine.webgl.Shader.newTwoColoredTextured(gl);
        batcher = new spine.webgl.PolygonBatcher(gl);
        skeletonRenderer = new spine.webgl.SkeletonRenderer(gl);
        mvp = new spine.webgl.Matrix4();
        assetManager = new spine.webgl.AssetManager(gl);
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      return { w, h };
    }

    function applyMvp(canvasW, canvasH) {
      if (!bounds || !mvp) return;
      const offset = bounds.offset;
      const size = bounds.size;
      const centerX = offset.x + size.x / 2;
      const centerY = offset.y + size.y / 2;
      const scaleX = size.x / canvasW;
      const scaleY = size.y / canvasH;
      let scale = Math.max(scaleX, scaleY) * 1.05;
      if (!Number.isFinite(scale) || scale <= 0) scale = 1;
      const width = canvasW * scale;
      const height = canvasH * scale;
      mvp.ortho2d(centerX - width / 2, centerY - height / 2, width, height);
    }

    function applyPendingAnimation() {
      if (!ready || !animationState || !pendingAnimation) return;
      const { animation, loop, mixDuration } = pendingAnimation;
      pendingAnimation = null;
      if (!animation) return;
      animationState.setAnimation(0, animation, loop !== false);
      if (mixDuration > 0 && animationState.tracks[0]) {
        animationState.tracks[0].mixDuration = mixDuration;
      }
    }

    function load(config) {
      disposed = false;
      ready = false;
      pendingAnimation = {
        animation: config.animation,
        loop: config.loop,
        mixDuration: config.mixDuration,
      };
      premultipliedAlpha = config.premultipliedAlpha !== false;

      initGl();
      assetManager = new spine.webgl.AssetManager(gl);

      const skeletonPath = config.skeleton;
      const atlasPath = config.atlas;
      if (skeletonPath.toLowerCase().endsWith(".skel")) {
        assetManager.loadBinary(skeletonPath);
      } else {
        assetManager.loadText(skeletonPath);
      }
      assetManager.loadTextureAtlas(atlasPath);

      waitForAssetManager(assetManager, () => {
        if (disposed) return;
        try {
          const atlas = assetManager.get(atlasPath);
          const atlasLoader = new spine.AtlasAttachmentLoader(atlas);
          const skeletonData = readSkeletonData(
            assetManager,
            skeletonPath,
            atlasLoader,
            config.scale || 1,
          );
          skeleton = new spine.Skeleton(skeletonData);
          bounds = computeSetupBounds(skeleton);
          const stateData = new spine.AnimationStateData(skeleton.data);
          animationState = new spine.AnimationState(stateData);
          ready = true;
          applyPendingAnimation();
          lastFrameTime = performance.now() / 1000;
        } catch (err) {
          console.error("[SpineRuntime] load failed:", err);
        }
      }, (err) => {
        console.error("[SpineRuntime] asset error:", err);
      });
    }

    return {
      isReady: () => ready && !disposed,
      load,
      setAnimation(animation, loop, mixDuration) {
        if (!animation) return;
        if (!ready || !animationState) {
          pendingAnimation = { animation, loop, mixDuration };
          return;
        }
        const entry = animationState.setAnimation(0, animation, loop !== false);
        if (entry && mixDuration > 0) entry.mixDuration = mixDuration;
      },
      update(delta) {
        if (!ready || disposed || !animationState || !skeleton) return;
        animationState.update(delta);
        animationState.apply(skeleton);
        skeleton.updateWorldTransform();
      },
      render() {
        if (!ready || disposed || !gl || !skeleton) return;
        const size = initGl();
        applyMvp(size.w, size.h);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

        shader.bind();
        shader.setUniformi(spine.webgl.Shader.SAMPLER, 0);
        shader.setUniform4x4f(spine.webgl.Shader.MVP_MATRIX, mvp.values);

        batcher.begin(shader);
        skeletonRenderer.premultipliedAlpha = premultipliedAlpha;
        skeletonRenderer.draw(batcher, skeleton);
        batcher.end();
        shader.unbind();
      },
      dispose() {
        disposed = true;
        ready = false;
        skeleton = null;
        animationState = null;
        bounds = null;
        if (canvas) {
          canvas.remove();
          canvas = null;
        }
        gl = null;
        shader = null;
        batcher = null;
        skeletonRenderer = null;
        assetManager = null;
      },
      markTime() {
        lastFrameTime = performance.now() / 1000;
      },
      getLastTime: () => lastFrameTime,
    };
  }

  /** 管理多个角色立绘的 Spine 实例与统一 RAF */
  function createManager() {
    const hosts = new Map();
    let rafId = 0;

    function tick() {
      rafId = 0;
      if (!hosts.size) return;
      const now = performance.now() / 1000;
      for (const entry of hosts.values()) {
        const host = entry.host;
        if (!host.isReady()) continue;
        const delta = Math.max(0, now - (entry.lastTime || now));
        entry.lastTime = now;
        host.update(delta);
        host.render();
      }
      rafId = requestAnimationFrame(tick);
    }

    function ensureLoop() {
      if (!rafId && hosts.size) rafId = requestAnimationFrame(tick);
    }

    function show(char, container, config) {
      const key = String(char || "").trim();
      if (!key || !container || !config) return;
      if (!isRuntimeAvailable()) {
        console.warn("[SpineRuntime] spine-webgl.js not loaded");
        return;
      }
      let entry = hosts.get(key);
      if (!entry) {
        const host = createHost({ container });
        entry = { host, lastTime: performance.now() / 1000 };
        hosts.set(key, entry);
      }
      entry.host.load(SpineCore ? {
        skeleton: config.skeleton,
        atlas: config.atlas,
        premultipliedAlpha: config.premultipliedAlpha,
        scale: config.scale,
        animation: config.animation,
        loop: config.loop,
        mixDuration: config.mixDuration,
      } : config);
      entry.lastTime = performance.now() / 1000;
      ensureLoop();
    }

    function setAnimation(char, animation, loop, mixDuration) {
      const entry = hosts.get(String(char || "").trim());
      if (!entry) return;
      entry.host.setAnimation(animation, loop, mixDuration);
    }

    function hide(char) {
      const key = String(char || "").trim();
      const entry = hosts.get(key);
      if (!entry) return;
      entry.host.dispose();
      hosts.delete(key);
      if (!hosts.size && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    function disposeAll() {
      for (const key of [...hosts.keys()]) hide(key);
    }

    return {
      isAvailable: isRuntimeAvailable,
      show,
      setAnimation,
      hide,
      disposeAll,
    };
  }

  return {
    SPINE_RUNTIME_VERSION: SpineCore?.SPINE_RUNTIME_VERSION || "3.8",
    isRuntimeAvailable,
    createHost,
    createManager,
  };
});
