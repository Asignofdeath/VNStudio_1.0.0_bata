/**
 * 画面效果编辑器 — WYSIWYG 预览（基于 UiPreviewHost，与关键帧 UI 动画模式同架构）
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.ScreenEffectPreview = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const SCREEN_ID = "game";
  const SCENE_LAYER_IDS = ["bg-layer", "image-layer", "sprite-layer", "scene-banner"];
  const UI_LAYER_IDS = ["dialogue-box", "choice-box", "game-hud"];

  function isParticleSustained(particle) {
    const emitter = typeof ScreenEffectCore !== "undefined"
      ? ScreenEffectCore.getActiveParticleEmitter(particle)
      : particle?.emitters?.[0];
    return !!particle?.enabled && !!emitter?.main?.looping;
  }

  function isParticleOneShot(particle) {
    const emitter = typeof ScreenEffectCore !== "undefined"
      ? ScreenEffectCore.getActiveParticleEmitter(particle)
      : particle?.emitters?.[0];
    return !!particle?.enabled && !emitter?.main?.looping;
  }

  function isOverlayOnly(modules) {
    return modules.overlay.enabled
      && !modules.grade.enabled
      && !modules.shake.enabled
      && !modules.material?.enabled
      && !modules.particle.enabled
      && !modules.postfx.enabled;
  }

  function create(options) {
    const iframe = options.iframe;
    const viewport = options.viewport;
    const scaler = options.scaler;
    const getUi = options.getUi;
    const getEffect = options.getEffect;
    const getImageResolver = options.getImageResolver;
    const getRegistry = options.getRegistry;
    const getAssetUrl = options.getAssetUrl;
    const getPreviewZoom = options.getPreviewZoom;

    let mounted = false;
    let displayScale = 1;
    let previewPlaying = false;
    let shakeRaf = null;
    let shakeStart = 0;
    let overlayToken = 0;

    let particleSystem = null;
    let particleRaf = null;
    let particleLastTime = 0;
    let particleOneShotToken = 0;
    let particleConfigKey = "";
    let particleTextureCache = new Map();
    let particleLastFrameCpuUs = 0;
    let particleFps = 0;
    let particleFpsFrameCount = 0;
    let particleFpsSampleStart = 0;

    let materialTextureCache = new Map();
    let materialDrawKey = "";
    let materialLoadToken = 0;

    let postfxByDoc = new WeakMap();
    let postfxHudByDoc = new WeakMap();
    const postfxScriptPromises = new WeakMap();
    let scenePopulated = false;

    function postfxScriptUrl() {
      try {
        return new URL("js/screen-effect-postfx.js?v=11", window.location.href).href;
      } catch {
        return "js/screen-effect-postfx.js?v=11";
      }
    }

    function ensureIframePostfxScript(doc) {
      if (!doc?.defaultView) return Promise.resolve(null);
      const win = doc.defaultView;
      if (win.ScreenEffectPostfx?.create) return Promise.resolve(win.ScreenEffectPostfx);
      if (postfxScriptPromises.has(doc)) return postfxScriptPromises.get(doc);

      const promise = new Promise((resolve, reject) => {
        const existing = doc.getElementById("se-postfx-script");
        if (existing) {
          existing.addEventListener("load", () => resolve(win.ScreenEffectPostfx), { once: true });
          existing.addEventListener("error", () => reject(new Error("postfx script load failed")), { once: true });
          return;
        }
        const script = doc.createElement("script");
        script.id = "se-postfx-script";
        script.src = postfxScriptUrl();
        script.onload = () => resolve(win.ScreenEffectPostfx);
        script.onerror = () => reject(new Error("postfx script load failed"));
        doc.head.appendChild(script);
      });
      postfxScriptPromises.set(doc, promise);
      return promise;
    }

    function createPostfxSystem(doc) {
      const win = doc.defaultView;
      const api = win?.ScreenEffectPostfx;
      if (!api?.create) return null;
      let sys = postfxByDoc.get(doc);
      if (!sys) {
        sys = api.create({
          width: ScreenEffectCore.CANVAS_W,
          height: ScreenEffectCore.CANVAS_H,
          window: win,
        });
        postfxByDoc.set(doc, sys);
      }
      const shakeHost = doc.getElementById("scene-shake-host");
      if (shakeHost) sys.ensureCanvas(shakeHost);
      return sys;
    }

    function ensurePostfxSystem(doc) {
      if (!doc) return null;
      const existing = createPostfxSystem(doc);
      if (existing) return existing;

      ensureIframePostfxScript(doc).then(() => {
        const sys = createPostfxSystem(doc);
        if (!sys) return;
        const effect = getEffect?.();
        if (effect) applyGrade(doc, effect, 1);
      }).catch(() => {});

      return null;
    }

    function resetPostfxVisual(doc) {
      const sys = doc ? postfxByDoc.get(doc) : null;
      sys?.hide?.();
      if (doc) ScreenEffectCore.resetLayerPostfx(doc);
      resetPostfxHud(doc);
    }

    function getPostfxHudApi() {
      return typeof ScreenEffectPostfxHud !== "undefined" ? ScreenEffectPostfxHud : null;
    }

    function ensurePostfxHudCanvas(doc) {
      const container = doc.getElementById("game-container");
      if (!container) return null;
      let canvas = doc.getElementById("postfx-hud-layer");
      if (!canvas) {
        canvas = doc.createElement("canvas");
        canvas.id = "postfx-hud-layer";
        canvas.className = "postfx-hud-layer";
        canvas.width = ScreenEffectCore.CANVAS_W;
        canvas.height = ScreenEffectCore.CANVAS_H;
        canvas.hidden = true;
        const effectLayer = doc.getElementById("effect-layer");
        if (effectLayer) container.insertBefore(canvas, effectLayer);
        else container.appendChild(canvas);
      }
      return canvas;
    }

    function createPostfxHudSystem(doc) {
      const api = getPostfxHudApi();
      const canvas = ensurePostfxHudCanvas(doc);
      if (!api?.create || !canvas) return null;
      let sys = postfxHudByDoc.get(doc);
      if (!sys) {
        sys = api.create({
          canvas,
          width: ScreenEffectCore.CANVAS_W,
          height: ScreenEffectCore.CANVAS_H,
          window: doc.defaultView,
        });
        postfxHudByDoc.set(doc, sys);
      } else {
        sys.setCanvas(canvas);
      }
      return sys;
    }

    function resetPostfxHud(doc) {
      postfxHudByDoc.get(doc)?.hide?.();
    }

    function applyPostfxHud(doc, effect, intensity, elapsed = 0) {
      const timed = ScreenEffectCore.effectAtTime({ modules: effect?.modules || {} }, elapsed, intensity);
      const postfx = timed.modules.postfx;
      if (!ScreenEffectCore.isPostfxHudActive(postfx, 1)) {
        resetPostfxHud(doc);
        return false;
      }
      const sys = createPostfxHudSystem(doc);
      if (!sys) return false;
      const cfg = ScreenEffectCore.normalizePostfxModule(postfx);
      return sys.apply(cfg.preset, cfg.params, 1);
    }

    function getDoc() {
      return iframe?.contentDocument || null;
    }

    function injectPreviewCss(doc) {
      if (!doc) return;
      doc.getElementById("se-preview-style")?.remove();
      const style = doc.createElement("style");
      style.id = "se-preview-style";
      style.textContent = `
        .scene-shake-host { position:absolute; inset:0; transform-origin:center center; }
        .scene-stack { position:absolute; inset:0; transform-origin:center center; }
        .scene-grade-overlay { position:absolute; inset:0; pointer-events:none; z-index:20; }
        .scene-grade-overlay[hidden] { display:none !important; }
        #particle-layer { position:absolute; inset:0; width:100%; height:100%; z-index:35; pointer-events:none; }
        #particle-layer[hidden] { display:none !important; }
        #material-layer { position:absolute; inset:0; width:100%; height:100%; z-index:40; pointer-events:none; }
        #material-layer[hidden] { display:none !important; }
        #postfx-layer, .postfx-layer { position:absolute; left:0; top:0; z-index:15; pointer-events:none; }
        #postfx-layer[hidden], .postfx-layer[hidden] { display:none !important; }
        #postfx-hud-layer, .postfx-hud-layer { position:absolute; left:0; top:0; width:100%; height:100%; z-index:17; pointer-events:none; }
        #postfx-hud-layer[hidden], .postfx-hud-layer[hidden] { display:none !important; }
        #effect-layer { position:absolute; inset:0; z-index:50; pointer-events:none; opacity:0; }
        #ui-stack { position:absolute; inset:0; z-index:60; pointer-events:none; }
      `;
      doc.head.appendChild(style);
    }

    function ensureParticleCanvas(doc) {
      const container = doc.getElementById("game-container");
      if (!container) return null;
      let canvas = doc.getElementById("particle-layer");
      if (!canvas) {
        canvas = doc.createElement("canvas");
        canvas.id = "particle-layer";
        canvas.className = "particle-layer";
        canvas.width = ScreenEffectCore.CANVAS_W;
        canvas.height = ScreenEffectCore.CANVAS_H;
        canvas.hidden = true;
        const effectLayer = doc.getElementById("effect-layer");
        if (effectLayer) container.insertBefore(canvas, effectLayer);
        else container.appendChild(canvas);
      }
      return canvas;
    }

    function ensureMaterialCanvas(doc) {
      const container = doc.getElementById("game-container");
      if (!container) return null;
      let canvas = doc.getElementById("material-layer");
      if (!canvas) {
        canvas = doc.createElement("canvas");
        canvas.id = "material-layer";
        canvas.className = "material-layer";
        canvas.width = ScreenEffectCore.CANVAS_W;
        canvas.height = ScreenEffectCore.CANVAS_H;
        canvas.hidden = true;
        const effectLayer = doc.getElementById("effect-layer");
        if (effectLayer) container.insertBefore(canvas, effectLayer);
        else container.appendChild(canvas);
      }
      return canvas;
    }

    function ensureSceneStructure(doc) {
      const container = doc.getElementById("game-container");
      if (!container || container.querySelector("#scene-shake-host")) {
        ensureParticleCanvas(doc);
        ensureMaterialCanvas(doc);
        ensurePostfxHudCanvas(doc);
        return;
      }

      const shakeHost = doc.createElement("div");
      shakeHost.id = "scene-shake-host";
      shakeHost.className = "scene-shake-host";

      const sceneStack = doc.createElement("div");
      sceneStack.id = "scene-stack";
      sceneStack.className = "scene-stack";

      const gradeOverlay = doc.createElement("div");
      gradeOverlay.id = "scene-grade-overlay";
      gradeOverlay.className = "scene-grade-overlay";
      gradeOverlay.hidden = true;

      const uiStack = doc.createElement("div");
      uiStack.id = "ui-stack";

      let effectLayer = doc.getElementById("effect-layer");
      if (!effectLayer) {
        effectLayer = doc.createElement("div");
        effectLayer.id = "effect-layer";
        effectLayer.className = "effect-layer";
        effectLayer.hidden = true;
      }

      for (const id of SCENE_LAYER_IDS) {
        const el = doc.getElementById(id);
        if (el) sceneStack.appendChild(el);
      }

      shakeHost.appendChild(sceneStack);
      shakeHost.appendChild(gradeOverlay);

      for (const id of UI_LAYER_IDS) {
        const el = doc.getElementById(id);
        if (el) uiStack.appendChild(el);
      }
      const toolbar = doc.querySelector(".game-toolbar");
      if (toolbar) uiStack.appendChild(toolbar);

      container.innerHTML = "";
      container.appendChild(shakeHost);
      ensureParticleCanvas(doc);
      ensureMaterialCanvas(doc);
      ensurePostfxHudCanvas(doc);
      container.appendChild(effectLayer);
      container.appendChild(uiStack);
    }

    function ensureMounted() {
      if (!iframe || typeof UiPreviewHost === "undefined") return null;
      const doc = getDoc();
      if (mounted && doc && (!doc.querySelector("base") || !doc.getElementById("se-preview-style"))) {
        mounted = false;
      }
      if (!mounted || !doc?.getElementById("game-container")) {
        UiPreviewHost.writePreviewFrame(iframe, SCREEN_ID);
        const nextDoc = getDoc();
        if (!nextDoc) return null;
        injectPreviewCss(nextDoc);
        ensureSceneStructure(nextDoc);
        ensureIframePostfxScript(nextDoc).catch(() => {});
        mounted = true;
      }
      return getDoc();
    }

    function populateScene(doc) {
      const ui = getUi?.();
      if (!ui || !doc || typeof UICore === "undefined" || typeof UiPreviewHost === "undefined") {
        return;
      }

      const previewOpts = {
        imageResolver: getImageResolver,
        registry: getRegistry?.(),
        assetUrl: getAssetUrl,
      };

      UiPreviewHost.applyPreview(doc, {
        ui: UICore.normalizeUi(ui),
        screenId: SCREEN_ID,
        ...previewOpts,
      });

      // applyPreview 会清 bg；按 editorPreview / 系统背景组补回
      const scene = UICore.getEditorPreview(ui);
      UiPreviewHost.applyPreviewSceneBackground(doc, ui, scene, previewOpts);

      const dialogueBox = doc.getElementById("dialogue-box");
      if (dialogueBox) dialogueBox.hidden = false;
      const choiceBox = doc.getElementById("choice-box");
      if (choiceBox) choiceBox.hidden = true;

      const speaker = doc.getElementById("dialogue-speaker");
      const text = doc.getElementById("dialogue-text");
      if (speaker) speaker.textContent = "角色名";
      if (text) {
        text.textContent = "这是一段预览对话，用于确认画面效果不会影响到 UI 图层。";
      }
    }

    function clamp01(value, fallback) {
      const n = Number(value);
      if (!Number.isFinite(n)) return fallback;
      return Math.min(1, Math.max(0, n));
    }

    function getParticleApi() {
      return typeof ScreenEffectParticle !== "undefined" ? ScreenEffectParticle : null;
    }

    function ensureParticleSystem(doc) {
      const api = getParticleApi();
      const canvas = ensureParticleCanvas(doc);
      if (!api || !canvas) return null;
      if (!particleSystem) {
        particleSystem = api.create({
          canvas,
          config: ScreenEffectCore.defaultParticleModule(),
          intensity: 0,
        });
      }
      return particleSystem;
    }

    function stopParticleLoop() {
      if (particleRaf != null) {
        cancelAnimationFrame(particleRaf);
        particleRaf = null;
      }
      particleFps = 0;
      particleFpsFrameCount = 0;
      particleFpsSampleStart = 0;
    }

    /** 用 rAF 时间戳滑动窗口估算粒子预览帧率（约每 0.5s 刷新一次读数） */
    function sampleParticleFps(now) {
      if (!particleFpsSampleStart) {
        particleFpsSampleStart = now;
        particleFpsFrameCount = 0;
        return;
      }
      particleFpsFrameCount += 1;
      const sampleElapsed = now - particleFpsSampleStart;
      if (sampleElapsed < 500) return;
      particleFps = Math.max(0, Math.round((particleFpsFrameCount * 1000) / sampleElapsed));
      particleFpsFrameCount = 0;
      particleFpsSampleStart = now;
    }

    function hideParticleCanvas(doc) {
      const canvas = doc?.getElementById("particle-layer");
      if (canvas) canvas.hidden = true;
    }

    function showParticleCanvas(doc) {
      const canvas = doc?.getElementById("particle-layer");
      if (canvas) canvas.hidden = false;
    }

    function resetParticleVisual(doc) {
      stopParticleLoop();
      particleOneShotToken += 1;
      particleConfigKey = "";
      if (particleSystem) particleSystem.reset();
      hideParticleCanvas(doc);
    }

    async function loadParticleTexture(textureName) {
      const name = String(textureName || "").trim();
      if (!name) return null;
      if (particleTextureCache.has(name)) return particleTextureCache.get(name);

      const url = String(getImageResolver?.(name) || "").trim();
      if (!url) {
        particleTextureCache.set(name, null);
        return null;
      }

      const image = new Image();
      const loaded = new Promise((resolve) => {
        image.onload = () => resolve(image);
        image.onerror = () => resolve(null);
      });
      image.src = url;
      const result = await loaded;
      particleTextureCache.set(name, result);
      return result;
    }

    async function loadMaterialTexture(textureName) {
      const name = String(textureName || "").trim();
      if (!name) return null;
      if (materialTextureCache.has(name)) return materialTextureCache.get(name);

      const url = String(getImageResolver?.(name) || "").trim();
      if (!url) {
        materialTextureCache.set(name, null);
        return null;
      }

      const image = new Image();
      const loaded = new Promise((resolve) => {
        image.onload = () => resolve(image);
        image.onerror = () => resolve(null);
      });
      image.src = url;
      const result = await loaded;
      materialTextureCache.set(name, result);
      return result;
    }

    function resetMaterialVisual(doc) {
      materialLoadToken += 1;
      materialDrawKey = "";
      const canvas = doc?.getElementById("material-layer");
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.hidden = true;
      canvas.style.opacity = "";
      canvas.style.mixBlendMode = "";
    }

    function paintMaterialCanvas(canvas, image, cfg) {
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!image || !cfg?.enabled || !cfg.texture) {
        canvas.hidden = true;
        canvas.style.opacity = "";
        canvas.style.mixBlendMode = "";
        return;
      }
      ScreenEffectCore.drawMaterialTexture(ctx, image, canvas.width, canvas.height, cfg.fit, cfg.levels, cfg.scale, cfg.blendIf);
      canvas.hidden = false;
      canvas.style.opacity = String(clamp01(cfg.opacity, 1));
      canvas.style.mixBlendMode = ScreenEffectCore.materialBlendToCssMixBlendMode(cfg.blendMode);
    }

    async function applyMaterialVisual(doc, materialModule, intensity = 1, elapsed = 0) {
      ensureMaterialCanvas(doc);
      const timed = ScreenEffectCore.resolveMaterialAtTime(materialModule, elapsed, intensity);
      if (!timed.enabled || !timed.texture) {
        resetMaterialVisual(doc);
        return;
      }

      const canvas = doc.getElementById("material-layer") || ensureMaterialCanvas(doc);
      const drawKey = `${timed.texture}|${timed.fit}|${Number(timed.scale).toFixed(3)}|${ScreenEffectCore.materialLevelsCacheKey(timed.levels)}|${ScreenEffectCore.materialBlendIfCacheKey(timed.blendIf)}`;
      if (drawKey === materialDrawKey && canvas && !canvas.hidden) {
        canvas.style.opacity = String(clamp01(timed.opacity, 1));
        canvas.style.mixBlendMode = ScreenEffectCore.materialBlendToCssMixBlendMode(timed.blendMode);
        return;
      }

      const token = ++materialLoadToken;
      const image = await loadMaterialTexture(timed.texture);
      if (token !== materialLoadToken) return;
      paintMaterialCanvas(canvas, image, timed);
      materialDrawKey = image ? drawKey : "";
    }

    async function applyParticleTexture(particleModule) {
      const sys = particleSystem;
      if (!sys) return;
      const textureName = particleModule?.renderer?.texture || "";
      if (!textureName) {
        sys.setTexture(null);
        return;
      }
      const image = await loadParticleTexture(textureName);
      sys.setTexture(image);
    }

    function runParticleFrameStep(doc, onDone) {
      const sys = particleSystem;
      if (!sys) return;

      const tick = (now) => {
        const dt = Math.min(0.05, (now - particleLastTime) / 1000);
        particleLastTime = now;
        const cpuStart = performance.now();
        sys.update(dt);
        sys.draw();
        const pm = getEffect?.()?.modules?.particle;
        const activeId = pm
          ? ScreenEffectCore.normalizeParticleModule(pm).activeEmitterId
          : null;
        sys.drawGizmo(activeId);
        particleLastFrameCpuUs = Math.max(0, Math.round((performance.now() - cpuStart) * 1000));
        sampleParticleFps(now);

        if (!sys.isAlive()) {
          stopParticleLoop();
          hideParticleCanvas(doc);
          onDone?.();
          return;
        }
        particleRaf = requestAnimationFrame(tick);
      };

      particleLastTime = performance.now();
      particleFps = 0;
      particleFpsFrameCount = 0;
      particleFpsSampleStart = 0;
      particleRaf = requestAnimationFrame(tick);
    }

    function syncSustainedParticle(doc, particleModule, intensity) {
      if (!isParticleSustained(particleModule) || intensity <= 0) {
        resetParticleVisual(doc);
        return;
      }

      const sys = ensureParticleSystem(doc);
      if (!sys) return;

      const nextKey = JSON.stringify(particleModule);
      if (!particleRaf || nextKey !== particleConfigKey) {
        particleConfigKey = nextKey;
        stopParticleLoop();
        sys.reset();
        sys.setConfig(particleModule);
        sys.setIntensity(intensity);
        applyParticleTexture(particleModule);
        sys.start();
        showParticleCanvas(doc);
        runParticleFrameStep(doc);
        return;
      }

      sys.setIntensity(intensity);
    }

    /** 粒子未播放时，单独在预览画布上显示发射器位置 */
    function syncParticleEmitterGizmo(doc, particleModule, skipBecauseAnimating) {
      if (!particleModule?.enabled) return;
      if (skipBecauseAnimating) return;

      const api = getParticleApi();
      const canvas = ensureParticleCanvas(doc);
      if (!api?.drawEmitterGizmo || !canvas) return;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const normalized = ScreenEffectCore.normalizeParticleModule(particleModule);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const emitter of normalized.emitters) {
        if (!emitter.enabled) continue;
        api.drawEmitterGizmo(
          ctx,
          emitter.transform,
          api.EMITTER_GIZMO_SIZE,
          emitter.id === normalized.activeEmitterId,
        );
      }
      showParticleCanvas(doc);
    }

    function getParticleLifecycleProgress(stats) {
      if (!stats) return 0;
      if (!stats.running && stats.activeCount <= 0) return 0;
      if (stats.duration > 0) {
        return Math.min(1, Math.max(0, stats.elapsed / stats.duration));
      }
      if (stats.looping) {
        // 无限循环时以 5 秒为周期展示生命周期条
        return (stats.elapsed % 5) / 5;
      }
      return stats.activeCount > 0 ? 1 : 0;
    }

    function getParticleInfo() {
      const effect = getEffect?.();
      const pm = effect?.modules?.particle;
      const normalized = pm ? ScreenEffectCore.normalizeParticleModule(pm) : null;
      const activeEmitter = normalized
        ? ScreenEffectCore.getActiveParticleEmitter(normalized)
        : null;
      const sys = particleSystem;
      const runtime = sys?.getStats?.() || {
        activeCount: sys?.getActiveCount?.() ?? 0,
        elapsed: sys?.getElapsed?.() ?? 0,
        duration: activeEmitter?.main?.duration ?? 0,
        looping: activeEmitter?.main?.looping ?? false,
        running: sys?.isRunning?.() ?? false,
        enabled: normalized?.enabled ?? false,
      };

      return {
        ...runtime,
        enabled: normalized?.enabled ?? false,
        lastFrameCpuUs: particleLastFrameCpuUs,
        fps: particleFps,
        lifecycle: getParticleLifecycleProgress(runtime),
      };
    }

    function restartParticles() {
      const effect = getEffect?.();
      const pm = effect?.modules?.particle;
      if (!pm?.enabled) return;

      const doc = ensureMounted();
      const sys = ensureParticleSystem(doc);
      if (!doc || !sys) return;

      const normalized = ScreenEffectCore.normalizeParticleModule(pm);
      stopParticleLoop();
      particleOneShotToken += 1;
      particleConfigKey = "";
      sys.reset();
      sys.setConfig(normalized);
      sys.setIntensity(1);
      applyParticleTexture(normalized);
      sys.start();
      showParticleCanvas(doc);

      if (isParticleSustained(normalized)) {
        particleConfigKey = JSON.stringify(normalized);
        runParticleFrameStep(doc);
        return;
      }
      if (isParticleOneShot(normalized)) {
        playParticleOneShot(doc, normalized, 1);
      }
    }

    async function playParticleOneShot(doc, particleModule, intensity) {
      const sys = ensureParticleSystem(doc);
      if (!sys || !isParticleOneShot(particleModule)) return;

      const token = ++particleOneShotToken;
      stopParticleLoop();
      particleConfigKey = "";
      sys.reset();
      sys.setConfig(particleModule);
      sys.setIntensity(intensity);
      await applyParticleTexture(particleModule);
      if (token !== particleOneShotToken) return;

      sys.start();
      showParticleCanvas(doc);

      const normalized = ScreenEffectCore.normalizeParticleModule(particleModule);
      const emitter = ScreenEffectCore.getActiveParticleEmitter(normalized);
      const emitterMain = emitter?.main;
      let maxLife = 0;
      for (const item of normalized.emitters) {
        maxLife = Math.max(
          maxLife,
          ScreenEffectCore.getStartLifetimeUpperBound(item.main.startLifetime),
        );
      }
      const duration = emitterMain?.duration ?? 0;
      const waitSec = duration > 0 ? duration + maxLife : maxLife + 1;

      await new Promise((resolve) => {
        runParticleFrameStep(doc, () => {
          if (token !== particleOneShotToken) return resolve();
          sys.reset();
          hideParticleCanvas(doc);
          resolve();
        });

        setTimeout(() => {
          if (token !== particleOneShotToken) return;
          stopParticleLoop();
          sys.reset();
          hideParticleCanvas(doc);
          resolve();
        }, waitSec * 1000);
      });
    }

    function applyGrade(doc, effect, intensity, elapsed = 0) {
      const stack = doc.getElementById("scene-stack");
      const overlay = doc.getElementById("scene-grade-overlay");
      if (!stack) return;
      const timed = ScreenEffectCore.effectAtTime({ modules: effect?.modules || {} }, elapsed, intensity);
      const grade = timed.modules.grade;
      const postfx = timed.modules.postfx;
      const postfxWanted = ScreenEffectCore.isPostfxActive(postfx, 1);
      const useLayerPostfx = postfxWanted && ScreenEffectCore.isLayerPostfxPreset(postfx.preset);
      let postfxRendered = false;

      if (!grade.enabled || postfxWanted) {
        stack.style.filter = "";
      } else {
        stack.style.filter = ScreenEffectCore.gradeToCssFilter(grade.params, 1);
      }

      ScreenEffectCore.resetLayerPostfx(doc);

      if (useLayerPostfx) {
        postfxByDoc.get(doc)?.hide?.();
        ScreenEffectCore.applyLayerPostfx(doc, postfx, 1);
        postfxRendered = true;
      } else if (postfxWanted) {
        postfxRendered = applyPostfx(doc, { modules: timed.modules }, 1, elapsed);
      } else {
        applyPostfx(doc, { modules: timed.modules }, 1, elapsed);
      }

      applyPostfxHud(doc, { modules: timed.modules }, 1, elapsed);

      if (!postfxRendered && grade.enabled && postfxWanted) {
        stack.style.filter = ScreenEffectCore.gradeToCssFilter(grade.params, 1);
      }

      if (!overlay) return;
      if (!grade.enabled) {
        overlay.hidden = true;
        overlay.style.cssText = "";
        return;
      }
      const style = ScreenEffectCore.buildGradeOverlayStyle(grade.overlay, 1);
      if (style.display === "none") {
        overlay.hidden = true;
        overlay.style.cssText = "";
        return;
      }
      overlay.hidden = false;
      overlay.style.display = "block";
      overlay.style.pointerEvents = "none";
      overlay.style.position = "absolute";
      overlay.style.inset = "0";
      overlay.style.background = style.background || "";
    }

    function applyPostfx(doc, effect, intensity, elapsed = 0) {
      const stack = doc.getElementById("scene-stack");
      const timed = ScreenEffectCore.effectAtTime({ modules: effect?.modules || {} }, elapsed, intensity);
      const postfx = timed.modules.postfx;
      const postfxWanted = ScreenEffectCore.isPostfxActive(postfx, 1);
      const sys = ensurePostfxSystem(doc);
      if (!sys || !stack) {
        resetPostfxVisual(doc);
        return false;
      }
      if (!postfxWanted) {
        resetPostfxVisual(doc);
        return false;
      }
      return !!sys.apply(
        stack,
        postfx,
        1,
        ScreenEffectCore,
        timed.modules.grade,
      );
    }

    function stopShake() {
      if (shakeRaf != null) {
        cancelAnimationFrame(shakeRaf);
        shakeRaf = null;
      }
      const doc = getDoc();
      const host = doc?.getElementById("scene-shake-host");
      if (host) host.style.transform = "";
    }

    function startShake(shakeModule, intensity, elapsedOffset = 0) {
      stopShake();
      if (!shakeModule?.enabled || shakeModule.amplitude <= 0) return null;
      const doc = getDoc();
      const host = doc?.getElementById("scene-shake-host");
      if (!host) return null;
      shakeStart = performance.now() - elapsedOffset * 1000;
      const duration = shakeModule.duration > 0 ? shakeModule.duration : null;

      const tick = (now) => {
        const elapsed = (now - shakeStart) / 1000;
        if (duration != null && elapsed >= duration) {
          stopShake();
          previewPlaying = false;
          return;
        }
        const resolved = ScreenEffectCore.resolveShakeModuleAtTime(shakeModule, elapsed);
        const sampled = ScreenEffectCore.sampleShakeOffset(
          {
            ...shakeModule,
            amplitude: resolved.amplitude * intensity,
            frequency: resolved.frequency,
            rotation: resolved.rotation * intensity,
          },
          elapsed,
          0.5,
        );
        host.style.transform =
          `translate(${sampled.x}px, ${sampled.y}px) rotate(${sampled.rotation}deg)`;
        shakeRaf = requestAnimationFrame(tick);
      };
      shakeRaf = requestAnimationFrame(tick);
      if (duration == null) return null;
      return new Promise((resolve) => {
        setTimeout(resolve, duration * 1000);
      });
    }

    async function playOverlay(doc, overlayModule, intensity) {
      const layer = doc.getElementById("effect-layer");
      if (!layer || !overlayModule?.enabled) return;
      const token = ++overlayToken;
      const peak = overlayModule.peakOpacity * intensity;
      layer.hidden = false;
      layer.style.transition = "none";
      layer.style.background = overlayModule.color || "#ffffff";
      layer.style.opacity = "0";

      const animate = (from, to, sec) => new Promise((resolve) => {
        const duration = Math.max(0, sec) * 1000;
        if (duration <= 0) {
          if (token === overlayToken) layer.style.opacity = String(to);
          resolve();
          return;
        }
        const started = performance.now();
        const step = (now) => {
          if (token !== overlayToken) return resolve();
          const t = Math.min(1, (now - started) / duration);
          layer.style.opacity = String(from + (to - from) * t);
          if (t >= 1) return resolve();
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });

      await animate(0, peak, overlayModule.fadeIn);
      if (token !== overlayToken) return;
      if (overlayModule.hold > 0) await new Promise((r) => setTimeout(r, overlayModule.hold * 1000));
      if (token !== overlayToken) return;
      await animate(peak, 0, overlayModule.fadeOut);
      if (token !== overlayToken) return;
      layer.hidden = true;
      layer.style.opacity = "0";
    }

    function layoutPreview() {
      if (!viewport || !scaler || !iframe) return;
      const pad = 32;
      const availW = Math.max(100, viewport.clientWidth - pad);
      const availH = Math.max(100, viewport.clientHeight - pad);
      const fit = Math.min(
        availW / ScreenEffectCore.CANVAS_W,
        availH / ScreenEffectCore.CANVAS_H,
      );
      const zoom = Math.max(0.1, getPreviewZoom?.() ?? 1);
      const scale = fit * zoom;
      displayScale = scale;
      scaler.style.width = `${ScreenEffectCore.CANVAS_W * scale}px`;
      scaler.style.height = `${ScreenEffectCore.CANVAS_H * scale}px`;
      iframe.style.width = `${ScreenEffectCore.CANVAS_W}px`;
      iframe.style.height = `${ScreenEffectCore.CANVAS_H}px`;
      iframe.style.transform = `scale(${scale})`;
      iframe.style.transformOrigin = "top left";

      const needsScroll =
        ScreenEffectCore.CANVAS_W * scale > availW + 2
        || ScreenEffectCore.CANVAS_H * scale > availH + 2;
      viewport.classList.toggle("is-scrollable", needsScroll);
    }

    function render(options = {}) {
      const effect = getEffect?.();
      const doc = ensureMounted();
      if (!doc || !effect) return;
      if (!scenePopulated || options.refreshScene) {
        populateScene(doc);
        scenePopulated = true;
      }
      const intensity = options.compare ? 0 : clamp01(options.intensity, 1);
      const elapsed = Math.max(0, Number(options.elapsed) || 0);
      applyGrade(doc, effect, intensity, elapsed);
      applyMaterialVisual(doc, effect.modules.material, intensity, elapsed);

      const shake = effect.modules.shake;
      if (!previewPlaying) {
        if (shake.enabled && shake.duration <= 0) {
          startShake(shake, intensity, elapsed);
        } else if (shake.enabled && shake.duration > 0 && elapsed > 0) {
          const docShake = getDoc();
          const host = docShake?.getElementById("scene-shake-host");
          if (host) {
            const resolved = ScreenEffectCore.resolveShakeModuleAtTime(shake, elapsed);
            const sampled = ScreenEffectCore.sampleShakeOffset(
              {
                ...shake,
                amplitude: resolved.amplitude * intensity,
                frequency: resolved.frequency,
                rotation: resolved.rotation * intensity,
              },
              elapsed,
              0.5,
            );
            host.style.transform =
              `translate(${sampled.x}px, ${sampled.y}px) rotate(${sampled.rotation}deg)`;
          }
        } else {
          stopShake();
        }
        syncSustainedParticle(doc, effect.modules.particle, intensity);
        syncParticleEmitterGizmo(doc, effect.modules.particle, particleRaf != null);
      }
    }

    async function playPreview() {
      const effect = getEffect?.();
      if (!effect) return;
      const doc = ensureMounted();
      if (!doc) return;
      populateScene(doc);
      previewPlaying = true;
      const modules = effect.modules;

      if (isOverlayOnly(modules)) {
        await playOverlay(doc, modules.overlay, 1);
        previewPlaying = false;
        render({ intensity: 1 });
        return;
      }

      applyGrade(doc, effect, 1);
      applyMaterialVisual(doc, modules.material, 1, 0);

      const tasks = [];
      if (isParticleOneShot(modules.particle)) {
        tasks.push(playParticleOneShot(doc, modules.particle, 1));
      } else if (isParticleSustained(modules.particle)) {
        syncSustainedParticle(doc, modules.particle, 1);
      }
      if (modules.shake.enabled) {
        tasks.push(startShake(modules.shake, 1));
      }
      if (tasks.length) await Promise.all(tasks);

      previewPlaying = false;
      render({ intensity: 1 });
    }

    function stopPreview() {
      previewPlaying = false;
      overlayToken += 1;
      stopShake();
      const doc = getDoc();
      resetParticleVisual(doc);
      resetMaterialVisual(doc);
      resetPostfxVisual(doc);
      const layer = doc?.getElementById("effect-layer");
      if (layer) {
        layer.hidden = true;
        layer.style.opacity = "0";
      }
    }

    function resetMounted() {
      mounted = false;
      scenePopulated = false;
      stopPreview();
      const doc = getDoc();
      if (doc) {
        postfxByDoc.get(doc)?.destroy?.();
        postfxByDoc.delete(doc);
        postfxHudByDoc.get(doc)?.destroy?.();
        postfxHudByDoc.delete(doc);
      }
      particleSystem = null;
      particleTextureCache = new Map();
      materialTextureCache = new Map();
      materialDrawKey = "";
    }

    return {
      layoutPreview,
      render,
      playPreview,
      stopPreview,
      resetMounted,
      getDisplayScale: () => displayScale,
      getParticleInfo,
      restartParticles,
    };
  }

  return { create };
});
