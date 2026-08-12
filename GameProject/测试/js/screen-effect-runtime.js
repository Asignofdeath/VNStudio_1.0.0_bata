/**
 * 画面效果 — 游戏运行时（调色 / 抖动 / 遮罩 / 材质贴图 / 粒子）
 */
(function (global) {
  "use strict";

  function clamp01(value, fallback = 1) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(1, Math.max(0, n));
  }

  function clampDuration(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) return 0;
    return n;
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function easeLinear(t) {
    return t;
  }

  function isParticleSustained(particle) {
    if (!particle?.enabled) return false;
    return !!particle.main?.looping;
  }

  function isParticleOneShot(particle) {
    if (!particle?.enabled) return false;
    return !particle.main?.looping;
  }

  function create(options) {
    const shakeHost = options.shakeHost;
    const sceneStack = options.sceneStack;
    const gradeOverlay = options.gradeOverlay;
    const effectLayer = options.effectLayer;
    const particleCanvas = options.particleCanvas || null;
    let materialCanvas = options.materialCanvas || null;
    const postfxHudCanvas = options.postfxHudCanvas || null;
    const resolveTextureUrl = typeof options.resolveTextureUrl === "function"
      ? options.resolveTextureUrl
      : null;

    let postfxSystem = null;
    let postfxHudSystem = null;

    function getPostfxApi() {
      const api = typeof ScreenEffectPostfx !== "undefined" ? ScreenEffectPostfx : null;
      return api?.create ? api : api?.default || null;
    }

    function ensurePostfxSystem() {
      const api = getPostfxApi();
      if (!api?.create) return null;
      if (!postfxSystem) {
        postfxSystem = api.create({
          width: ScreenEffectCore.CANVAS_W,
          height: ScreenEffectCore.CANVAS_H,
        });
      }
      if (shakeHost) postfxSystem.ensureCanvas(shakeHost);
      return postfxSystem;
    }

    function resetPostfxVisual() {
      postfxSystem?.hide?.();
      const doc = sceneStack?.ownerDocument || document;
      ScreenEffectCore.resetLayerPostfx(doc);
      resetPostfxHud();
    }

    function getPostfxHudApi() {
      return typeof ScreenEffectPostfxHud !== "undefined" ? ScreenEffectPostfxHud : null;
    }

    function ensurePostfxHudCanvas() {
      const doc = sceneStack?.ownerDocument || document;
      if (postfxHudCanvas) return postfxHudCanvas;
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
        const effectEl = effectLayer || doc.getElementById("effect-layer");
        if (effectEl) container.insertBefore(canvas, effectEl);
        else container.appendChild(canvas);
      }
      return canvas;
    }

    function ensurePostfxHudSystem() {
      const api = getPostfxHudApi();
      const canvas = ensurePostfxHudCanvas();
      if (!api?.create || !canvas) return null;
      if (!postfxHudSystem) {
        const doc = sceneStack?.ownerDocument || document;
        postfxHudSystem = api.create({
          canvas,
          width: ScreenEffectCore.CANVAS_W,
          height: ScreenEffectCore.CANVAS_H,
          window: doc.defaultView,
        });
      } else {
        postfxHudSystem.setCanvas(canvas);
      }
      return postfxHudSystem;
    }

    function resetPostfxHud() {
      postfxHudSystem?.hide?.();
    }

    function applyPostfxHud(timedEffect) {
      const postfx = timedEffect?.modules?.postfx;
      if (!ScreenEffectCore.isPostfxHudActive(postfx, 1)) {
        resetPostfxHud();
        return false;
      }
      const sys = ensurePostfxHudSystem();
      if (!sys) return false;
      const cfg = ScreenEffectCore.normalizePostfxModule(postfx);
      return sys.apply(cfg.preset, cfg.params, 1);
    }

    let index = null;
    let indexLoaded = false;
    let sustained = null;
    let sustainedStartedAt = 0;
    let sustainedAnimRaf = null;
    let shakeRaf = null;
    let shakeSeed = Math.random() * 100;
    let overlayToken = 0;
    let fadeToken = 0;

    let particleSystem = null;
    let particleRaf = null;
    let particleLastTime = 0;
    let particleOneShotToken = 0;
    let particleTextureCache = new Map();
    let sustainedParticleKey = "";

    let materialTextureCache = new Map();
    let materialDrawKey = "";
    let materialLoadToken = 0;

    function ensureDom() {
      if (!shakeHost || !sceneStack) {
        throw new Error("VNScreenEffect 缺少 scene-shake-host / scene-stack");
      }
    }

    function ensureMaterialCanvas() {
      if (materialCanvas) return materialCanvas;
      const doc = sceneStack?.ownerDocument || document;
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
        const effectEl = effectLayer || doc.getElementById("effect-layer");
        if (effectEl) container.insertBefore(canvas, effectEl);
        else container.appendChild(canvas);
      }
      materialCanvas = canvas;
      return canvas;
    }

    function getParticleApi() {
      return typeof ScreenEffectParticle !== "undefined" ? ScreenEffectParticle : null;
    }

    function ensureParticleSystem() {
      const api = getParticleApi();
      if (!api || !particleCanvas) return null;
      if (!particleSystem) {
        particleSystem = api.create({
          canvas: particleCanvas,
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
    }

    function hideParticleCanvas() {
      if (particleCanvas) particleCanvas.hidden = true;
    }

    function showParticleCanvas() {
      if (particleCanvas) particleCanvas.hidden = false;
    }

    function resetParticleVisual() {
      stopParticleLoop();
      particleOneShotToken += 1;
      sustainedParticleKey = "";
      if (particleSystem) particleSystem.reset();
      hideParticleCanvas();
    }

    async function loadParticleTexture(textureName) {
      const name = String(textureName || "").trim();
      if (!name) return null;
      if (particleTextureCache.has(name)) {
        return particleTextureCache.get(name);
      }

      let url = "";
      if (resolveTextureUrl) {
        url = String(resolveTextureUrl(name) || "").trim();
      }
      if (!url) return null;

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
      if (materialTextureCache.has(name)) {
        return materialTextureCache.get(name);
      }

      let url = "";
      if (resolveTextureUrl) {
        url = String(resolveTextureUrl(name) || "").trim();
      }
      if (!url) return null;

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

    function resetMaterialVisual() {
      materialLoadToken += 1;
      materialDrawKey = "";
      const canvas = ensureMaterialCanvas();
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

    async function applyMaterialVisual(materialModule, intensity = 1, elapsed = 0) {
      const canvas = ensureMaterialCanvas();
      if (!canvas) return;
      const timed = ScreenEffectCore.resolveMaterialAtTime(materialModule, elapsed, intensity);
      if (!timed.enabled || !timed.texture) {
        resetMaterialVisual();
        return;
      }

      const drawKey = `${timed.texture}|${timed.fit}|${Number(timed.scale).toFixed(3)}|${ScreenEffectCore.materialLevelsCacheKey(timed.levels)}|${ScreenEffectCore.materialBlendIfCacheKey(timed.blendIf)}`;
      if (drawKey === materialDrawKey && !canvas.hidden) {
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
      const sys = ensureParticleSystem();
      if (!sys) return;
      const textureName = particleModule?.renderer?.texture || "";
      if (!textureName) {
        sys.setTexture(null);
        return;
      }
      const image = await loadParticleTexture(textureName);
      sys.setTexture(image);
    }

    function runParticleFrameStep(onDone) {
      const sys = particleSystem;
      if (!sys) return;

      const tick = (now) => {
        const dt = Math.min(0.05, (now - particleLastTime) / 1000);
        particleLastTime = now;
        sys.update(dt);
        sys.draw();

        if (!sys.isAlive()) {
          stopParticleLoop();
          hideParticleCanvas();
          onDone?.();
          return;
        }
        particleRaf = requestAnimationFrame(tick);
      };

      particleLastTime = performance.now();
      particleRaf = requestAnimationFrame(tick);
    }

    function syncSustainedParticle(particleModule, intensity) {
      if (!isParticleSustained(particleModule)) {
        resetParticleVisual();
        return;
      }

      const sys = ensureParticleSystem();
      if (!sys) return;

      const nextKey = JSON.stringify(particleModule);
      if (!particleRaf || nextKey !== sustainedParticleKey) {
        sustainedParticleKey = nextKey;
        stopParticleLoop();
        sys.reset();
        sys.setConfig(particleModule);
        sys.setIntensity(intensity);
        applyParticleTexture(particleModule);
        sys.start();
        showParticleCanvas();
        runParticleFrameStep();
        return;
      }

      sys.setIntensity(intensity);
    }

    async function playParticleOneShot(particleModule, intensity) {
      const sys = ensureParticleSystem();
      if (!sys || !isParticleOneShot(particleModule)) return;

      const token = ++particleOneShotToken;
      stopParticleLoop();
      sys.reset();
      sys.setConfig(particleModule);
      sys.setIntensity(intensity);
      await applyParticleTexture(particleModule);
      if (token !== particleOneShotToken) return;

      sys.start();
      showParticleCanvas();

      const main = particleModule.main;
      const maxLife = Math.max(main.startLifetime.max, main.startLifetime.min);
      const waitSec = main.duration > 0 ? main.duration + maxLife : maxLife + 1;

      await new Promise((resolve) => {
        runParticleFrameStep(() => {
          if (token !== particleOneShotToken) return resolve();
          sys.reset();
          hideParticleCanvas();
          resolve();
        });

        setTimeout(() => {
          if (token !== particleOneShotToken) return;
          stopParticleLoop();
          sys.reset();
          hideParticleCanvas();
          resolve();
        }, waitSec * 1000);
      });
    }

    async function loadIndex() {
      if (indexLoaded) return index;
      const url = `${ScreenEffectCore.SCREEN_EFFECTS_DIR}/${ScreenEffectCore.INDEX_FILE}`;
      try {
        const res = await fetch(url);
        if (!res.ok) {
          index = ScreenEffectCore.defaultIndex();
        } else {
          index = ScreenEffectCore.normalizeIndex(await res.json());
        }
      } catch {
        index = ScreenEffectCore.defaultIndex();
      }
      indexLoaded = true;
      return index;
    }

    async function init() {
      ensureDom();
      await loadIndex();
    }

    async function loadEffectById(effectId) {
      const id = String(effectId || "").trim();
      if (!id) throw new Error("缺少 effectId");
      const url = `${ScreenEffectCore.SCREEN_EFFECTS_DIR}/${id}/${ScreenEffectCore.EFFECT_FILE}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`画面效果数据加载失败: ${url}`);
      return ScreenEffectCore.normalizeEffect(await res.json());
    }

    async function resolveEffect(name, effectId) {
      const trimmed = String(name || "").trim();
      const id = String(effectId || "").trim();
      await loadIndex();
      if (id) {
        const entry = ScreenEffectCore.findIndexEntry(index, id);
        if (entry) {
          return {
            entry,
            effect: await loadEffectById(entry.id),
          };
        }
      }
      if (!trimmed) return null;
      const entry = ScreenEffectCore.findIndexEntryByName(index, trimmed);
      if (entry) {
        return {
          entry,
          effect: await loadEffectById(entry.id),
        };
      }
      const preset = ScreenEffectCore.builtInPresets().find((item) => item.name === trimmed);
      if (preset) {
        return {
          entry: null,
          effect: ScreenEffectCore.normalizeEffect(preset.effect),
        };
      }
      return null;
    }

    function stopShakeLoop() {
      if (shakeRaf != null) {
        cancelAnimationFrame(shakeRaf);
        shakeRaf = null;
      }
      if (shakeHost) {
        shakeHost.style.transform = "";
      }
    }

    function applyGradeVisual(effect, intensity, elapsed = 0) {
      const timed = ScreenEffectCore.effectAtTime(effect, elapsed, intensity);
      const grade = timed.modules.grade;
      const postfx = timed.modules.postfx;
      const postfxWanted = ScreenEffectCore.isPostfxActive(postfx, 1);
      const useLayerPostfx = postfxWanted && ScreenEffectCore.isLayerPostfxPreset(postfx.preset);
      const doc = sceneStack?.ownerDocument || document;
      let postfxRendered = false;

      if (!grade.enabled || postfxWanted) {
        sceneStack.style.filter = "";
      } else {
        sceneStack.style.filter = ScreenEffectCore.gradeToCssFilter(grade.params, 1);
      }

      ScreenEffectCore.resetLayerPostfx(doc);

      if (useLayerPostfx) {
        postfxSystem?.hide?.();
        ScreenEffectCore.applyLayerPostfx(doc, postfx, 1);
        postfxRendered = true;
      } else if (postfxWanted) {
        postfxRendered = applyPostfxVisual(timed);
      } else {
        applyPostfxVisual(timed);
      }

      applyPostfxHud(timed);

      if (!postfxRendered && grade.enabled && postfxWanted) {
        sceneStack.style.filter = ScreenEffectCore.gradeToCssFilter(grade.params, 1);
      }

      if (!gradeOverlay) return;
      if (!grade.enabled) {
        gradeOverlay.hidden = true;
        gradeOverlay.style.cssText = "";
        return;
      }
      const overlayStyle = ScreenEffectCore.buildGradeOverlayStyle(grade.overlay, 1);
      if (overlayStyle.display === "none") {
        gradeOverlay.hidden = true;
        gradeOverlay.style.cssText = "";
        return;
      }
      gradeOverlay.hidden = false;
      gradeOverlay.style.display = "block";
      gradeOverlay.style.pointerEvents = "none";
      gradeOverlay.style.position = "absolute";
      gradeOverlay.style.inset = "0";
      gradeOverlay.style.background = overlayStyle.background || "";
    }

    function applyPostfxVisual(timedEffect) {
      const postfxWanted = ScreenEffectCore.isPostfxActive(timedEffect.modules.postfx, 1);
      const sys = ensurePostfxSystem();
      if (!sys) {
        resetPostfxVisual();
        return false;
      }
      if (!postfxWanted) {
        resetPostfxVisual();
        return false;
      }
      return !!sys.apply(
        sceneStack,
        timedEffect.modules.postfx,
        1,
        ScreenEffectCore,
        timedEffect.modules.grade,
      );
    }

    function getSustainedElapsedSec() {
      if (!sustainedStartedAt) return 0;
      const duration = ScreenEffectCore.getEffectAnimationDuration(sustained?.effect);
      const elapsed = (performance.now() - sustainedStartedAt) / 1000;
      if (duration > 0) return Math.min(elapsed, duration);
      return elapsed;
    }

    function stopSustainedAnimationLoop() {
      if (sustainedAnimRaf != null) {
        cancelAnimationFrame(sustainedAnimRaf);
        sustainedAnimRaf = null;
      }
    }

    function startSustainedAnimationLoop() {
      stopSustainedAnimationLoop();
      const duration = ScreenEffectCore.getEffectAnimationDuration(sustained?.effect);
      if (!sustained?.effect || duration <= 0) return;
      sustainedStartedAt = performance.now();
      const tick = () => {
        if (!sustained?.effect) {
          stopSustainedAnimationLoop();
          return;
        }
        renderSustained();
        if (getSustainedElapsedSec() >= duration) {
          stopSustainedAnimationLoop();
          renderSustained();
          return;
        }
        sustainedAnimRaf = requestAnimationFrame(tick);
      };
      sustainedAnimRaf = requestAnimationFrame(tick);
    }

    function startShakeLoop(shakeModule, intensity, elapsedOffset = 0) {
      stopShakeLoop();
      if (!shakeModule?.enabled || shakeModule.amplitude <= 0) return null;

      const started = performance.now() - elapsedOffset * 1000;
      const duration = shakeModule.duration > 0 ? shakeModule.duration : null;

      const tick = (now) => {
        const elapsed = (now - started) / 1000;
        if (duration != null && elapsed >= duration) {
          stopShakeLoop();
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
          shakeSeed,
        );
        shakeHost.style.transform =
          `translate(${sampled.x}px, ${sampled.y}px) rotate(${sampled.rotation}deg)`;
        shakeRaf = requestAnimationFrame(tick);
      };

      shakeRaf = requestAnimationFrame(tick);
      if (duration == null) return null;
      return sleep(duration * 1000);
    }

    function renderSustained() {
      if (!sustained?.effect) {
        stopSustainedAnimationLoop();
        applyGradeVisual({ modules: ScreenEffectCore.defaultModules() }, 0);
        resetParticleVisual();
        resetMaterialVisual();
        return;
      }
      const elapsed = getSustainedElapsedSec();
      applyGradeVisual(sustained.effect, sustained.intensity, elapsed);
      applyMaterialVisual(sustained.effect.modules.material, sustained.intensity, elapsed);
      const shake = sustained.effect.modules.shake;
      if (shake.enabled && shake.duration <= 0) {
        startShakeLoop(shake, sustained.intensity, elapsed);
      } else if (shake.enabled && shake.duration > 0) {
        const resolved = ScreenEffectCore.resolveShakeModuleAtTime(shake, elapsed);
        const sampled = ScreenEffectCore.sampleShakeOffset(
          {
            ...shake,
            amplitude: resolved.amplitude * sustained.intensity,
            frequency: resolved.frequency,
            rotation: resolved.rotation * sustained.intensity,
          },
          elapsed,
          shakeSeed,
        );
        if (shakeHost) {
          shakeHost.style.transform =
            `translate(${sampled.x}px, ${sampled.y}px) rotate(${sampled.rotation}deg)`;
        }
      } else {
        stopShakeLoop();
      }
      syncSustainedParticle(sustained.effect.modules.particle, sustained.intensity);
    }

    async function fadeIntensity(from, to, durationSec) {
      const duration = clampDuration(durationSec);
      if (duration <= 0) {
        if (sustained) sustained.intensity = to;
        renderSustained();
        return;
      }
      const token = ++fadeToken;
      const started = performance.now();
      await new Promise((resolve) => {
        const step = (now) => {
          if (token !== fadeToken) return resolve();
          const t = Math.min(1, (now - started) / (duration * 1000));
          if (sustained) {
            sustained.intensity = from + (to - from) * easeLinear(t);
            renderSustained();
          }
          if (t >= 1) return resolve();
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
    }

    async function playOverlay(overlayModule, intensity) {
      if (!effectLayer || !overlayModule?.enabled) return;
      const token = ++overlayToken;
      const peak = clamp01(overlayModule.peakOpacity, 1) * clamp01(intensity, 1);
      const fadeIn = clampDuration(overlayModule.fadeIn);
      const hold = clampDuration(overlayModule.hold);
      const fadeOut = clampDuration(overlayModule.fadeOut);

      effectLayer.hidden = false;
      effectLayer.classList.remove("is-active");
      effectLayer.style.transition = "none";
      effectLayer.style.background = overlayModule.color || "#ffffff";
      effectLayer.style.opacity = "0";

      const setOpacity = (value) => {
        if (token !== overlayToken) return;
        effectLayer.style.opacity = String(value);
      };

      await animateOpacity(setOpacity, 0, peak, fadeIn, token);
      if (token !== overlayToken) return;
      if (hold > 0) await sleep(hold * 1000);
      if (token !== overlayToken) return;
      await animateOpacity(setOpacity, peak, 0, fadeOut, token);
      if (token !== overlayToken) return;
      effectLayer.hidden = true;
      effectLayer.style.opacity = "0";
    }

    async function animateOpacity(setOpacity, from, to, durationSec, token) {
      const duration = clampDuration(durationSec);
      if (duration <= 0) {
        setOpacity(to);
        return;
      }
      const started = performance.now();
      await new Promise((resolve) => {
        const step = (now) => {
          if (token !== overlayToken) return resolve();
          const t = Math.min(1, (now - started) / (duration * 1000));
          setOpacity(from + (to - from) * easeLinear(t));
          if (t >= 1) return resolve();
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
    }

    function isOverlayOnly(effect) {
      const modules = effect.modules;
      return modules.overlay.enabled
        && !modules.grade.enabled
        && !modules.shake.enabled
        && !modules.material?.enabled
        && !modules.particle.enabled
        && !modules.postfx.enabled;
    }

    function isSustainedEffect(effect) {
      const { grade, shake, particle, postfx, material } = effect.modules;
      if (grade.enabled) return true;
      if (postfx.enabled) return true;
      if (material?.enabled) return true;
      if (shake.enabled && shake.duration <= 0) return true;
      if (isParticleSustained(particle)) return true;
      return false;
    }

    async function apply(opts = {}) {
      ensureDom();
      const resolved = await resolveEffect(opts.name, opts.effectId);
      if (!resolved) return;
      const effect = resolved.effect;
      const targetIntensity = clamp01(opts.intensity, 1);
      const fadeDuration = clampDuration(opts.duration);

      if (isOverlayOnly(effect)) {
        await playOverlay(effect.modules.overlay, targetIntensity);
        return;
      }

      if (!isSustainedEffect(effect)) {
        const tasks = [];
        const particle = effect.modules.particle;
        if (isParticleOneShot(particle)) {
          tasks.push(playParticleOneShot(particle, targetIntensity));
        }
        const shake = { ...effect.modules.shake };
        if (opts.duration != null && shake.enabled) {
          shake.duration = opts.duration;
        }
        if (shake.enabled && shake.duration > 0) {
          tasks.push(startShakeLoop(shake, targetIntensity));
        }
        if (tasks.length) await Promise.all(tasks);
        return;
      }

      const prevIntensity = sustained?.intensity ?? 0;
      sustained = {
        entry: resolved.entry,
        effect,
        intensity: fadeDuration > 0 ? prevIntensity : targetIntensity,
      };

      if (fadeDuration > 0) {
        await fadeIntensity(prevIntensity, targetIntensity, fadeDuration);
      } else {
        renderSustained();
      }
      startSustainedAnimationLoop();

      const shake = effect.modules.shake;
      if (shake.enabled && shake.duration > 0) {
        await startShakeLoop(shake, targetIntensity);
      }
    }

    async function clear(opts = {}) {
      ensureDom();
      const fadeDuration = clampDuration(opts.duration);
      if (!sustained) {
        stopShakeLoop();
        resetParticleVisual();
        resetMaterialVisual();
        resetPostfxVisual();
        applyGradeVisual({ modules: ScreenEffectCore.defaultModules() }, 0);
        return;
      }
      if (fadeDuration > 0) {
        const from = sustained.intensity;
        await fadeIntensity(from, 0, fadeDuration);
      }
      sustained = null;
      stopSustainedAnimationLoop();
      sustainedStartedAt = 0;
      stopShakeLoop();
      resetParticleVisual();
      resetMaterialVisual();
      resetPostfxVisual();
      applyGradeVisual({ modules: ScreenEffectCore.defaultModules() }, 0);
    }

    async function playByScript(desc) {
      const raw = String(desc || "").trim();
      if (!raw) return;
      await apply({ name: raw, intensity: 1, duration: 0 });
    }

    async function playFromCommand(cmd) {
      if (!cmd || typeof cmd !== "object") return;
      if (cmd.clear) {
        return clear({ duration: cmd.duration });
      }
      const opts = {
        name: cmd.desc || cmd.name || "",
        intensity: cmd.intensity,
        duration: cmd.duration,
      };
      if (cmd.effectId) opts.effectId = cmd.effectId;
      return apply(opts);
    }

    function getActive() {
      if (!sustained?.entry && !sustained?.effect) return null;
      return {
        name: sustained.entry?.name || null,
        id: sustained.entry?.id || null,
        intensity: sustained.intensity,
      };
    }

    return {
      init,
      apply,
      clear,
      playByScript,
      playFromCommand,
      getActive,
      loadIndex,
    };
  }

  global.VNScreenEffect = { create };
})(typeof window !== "undefined" ? window : globalThis);
