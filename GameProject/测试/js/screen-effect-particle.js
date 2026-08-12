/**
 * 画面效果 — 2D 粒子系统（编辑器预览与游戏运行时共用）
 */
(function (root, factory) {
  const api = factory(root.ScreenEffectCore);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.ScreenEffectParticle = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (maybeCore) {
  "use strict";

  const ScreenEffectCore = maybeCore
    || (typeof module === "object" && module.exports ? require("./screen-effect-core.js") : null);

  if (!ScreenEffectCore) {
    throw new Error("ScreenEffectParticle 依赖 ScreenEffectCore");
  }

  function hexToRgb(hex) {
    const normalized = ScreenEffectCore.normalizeHexColor(hex, "#ffffff").slice(1);
    return {
      r: parseInt(normalized.slice(0, 2), 16),
      g: parseInt(normalized.slice(2, 4), 16),
      b: parseInt(normalized.slice(4, 6), 16),
    };
  }

  function sampleSpawnPosition(shape) {
    const cfg = shape;
    switch (cfg.type) {
      case ScreenEffectCore.PARTICLE_SHAPE_CIRCLE: {
        const angle = Math.random() * Math.PI * 2;
        const dist = Math.sqrt(Math.random()) * cfg.radius;
        return {
          x: cfg.position.x + Math.cos(angle) * dist,
          y: cfg.position.y + Math.sin(angle) * dist,
        };
      }
      case ScreenEffectCore.PARTICLE_SHAPE_RECT:
        return {
          x: cfg.position.x + (Math.random() - 0.5) * cfg.size.w,
          y: cfg.position.y + (Math.random() - 0.5) * cfg.size.h,
        };
      case ScreenEffectCore.PARTICLE_SHAPE_EDGE: {
        const halfW = cfg.size.w / 2;
        const rad = (cfg.angle * Math.PI) / 180;
        const localX = (Math.random() * 2 - 1) * halfW;
        return {
          x: cfg.position.x + Math.cos(rad) * localX,
          y: cfg.position.y + Math.sin(rad) * localX,
        };
      }
      case ScreenEffectCore.PARTICLE_SHAPE_CONE:
      case ScreenEffectCore.PARTICLE_SHAPE_POINT:
      default:
        return { x: cfg.position.x, y: cfg.position.y };
    }
  }

  function sampleSpawnVelocity(shape, config, intensity) {
    const speed = ScreenEffectCore.sampleMinMax(config.main.startSpeed) * intensity;
    const vel = config.velocityOverLifetime;
    if (vel.enabled) {
      const spread = speed * 0.35;
      return {
        vx: vel.linear.x + (Math.random() - 0.5) * spread,
        vy: vel.linear.y + (Math.random() - 0.5) * spread,
      };
    }
    if (shape.type === ScreenEffectCore.PARTICLE_SHAPE_CONE) {
      const arcRad = (shape.arc * Math.PI) / 180;
      const baseRad = (shape.angle * Math.PI) / 180;
      const offset = (Math.random() - 0.5) * arcRad;
      const dir = baseRad + offset;
      return {
        vx: Math.cos(dir) * speed,
        vy: Math.sin(dir) * speed,
      };
    }
    const dir = Math.random() * Math.PI * 2;
    return {
      vx: Math.cos(dir) * speed,
      vy: Math.sin(dir) * speed,
    };
  }

  function createPool(max) {
    const pool = [];
    for (let i = 0; i < max; i++) {
      pool.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 1,
        startSize: 4,
        rotation: 0,
        rotationSpeed: 0,
      });
    }
    return pool;
  }

  function create(options) {
    const canvas = options.canvas;
    const ctx = canvas?.getContext?.("2d") || null;
    let config = ScreenEffectCore.normalizeParticleModule(options.config);
    let intensity = clampIntensity(options.intensity);
    let texture = options.texture || null;

    let pool = createPool(config.main.maxParticles);
    let activeCount = 0;
    let running = false;
    let elapsed = 0;
    let emitAccumulator = 0;
    let burstStates = [];

    function clampIntensity(value) {
      const n = Number(value);
      if (!Number.isFinite(n)) return 1;
      return Math.min(1, Math.max(0, n));
    }

    function resetBursts() {
      burstStates = config.emission.bursts.map((burst) => ({
        ...burst,
        firedCycles: 0,
        nextFireTime: burst.time,
      }));
    }

    function acquireParticle() {
      for (let i = 0; i < pool.length; i++) {
        if (!pool[i].active) return pool[i];
      }
      return null;
    }

    function spawnOne() {
      const particle = acquireParticle();
      if (!particle) return false;

      const pos = sampleSpawnPosition(config.shape);
      const vel = sampleSpawnVelocity(config.shape, config, intensity);
      const lifetime = Math.max(0.05, ScreenEffectCore.sampleMinMax(config.main.startLifetime));

      particle.active = true;
      particle.x = pos.x;
      particle.y = pos.y;
      particle.vx = vel.vx;
      particle.vy = vel.vy;
      particle.life = lifetime;
      particle.maxLife = lifetime;
      particle.startSize = Math.max(0.5, ScreenEffectCore.sampleMinMax(config.main.startSize) * intensity);
      particle.rotation = Math.random() * Math.PI * 2;
      particle.rotationSpeed = (Math.random() - 0.5) * 2;
      activeCount += 1;
      return true;
    }

    function emit(count) {
      const n = Math.max(0, Math.round(Number(count) || 0));
      let spawned = 0;
      for (let i = 0; i < n; i++) {
        if (spawnOne()) spawned += 1;
      }
      return spawned;
    }

    function releaseParticle(particle) {
      if (!particle.active) return;
      particle.active = false;
      activeCount = Math.max(0, activeCount - 1);
    }

    function processBursts() {
      for (const burst of burstStates) {
        if (burst.firedCycles >= burst.cycles) continue;
        while (elapsed >= burst.nextFireTime && burst.firedCycles < burst.cycles) {
          emit(burst.count);
          burst.firedCycles += 1;
          burst.nextFireTime = burst.interval > 0
            ? burst.nextFireTime + burst.interval
            : Infinity;
        }
      }
    }

    function shouldEmit() {
      if (!running || !config.enabled) return false;
      if (config.main.looping) return true;
      if (config.main.duration <= 0) return true;
      return elapsed < config.main.duration;
    }

    function update(dt) {
      if (!config.enabled) return;
      const delta = Math.max(0, Number(dt) || 0);
      if (delta <= 0) return;

      if (running) {
        elapsed += delta;
        processBursts();

        if (shouldEmit() && config.emission.rateOverTime > 0) {
          emitAccumulator += config.emission.rateOverTime * intensity * delta;
          while (emitAccumulator >= 1) {
            if (!spawnOne()) break;
            emitAccumulator -= 1;
          }
        }
      }

      const gravity = config.main.gravity;
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        if (!p.active) continue;

        p.vx += gravity.x * delta;
        p.vy += gravity.y * delta;
        p.x += p.vx * delta;
        p.y += p.vy * delta;
        p.rotation += p.rotationSpeed * delta;
        p.life -= delta;

        if (p.life <= 0) {
          releaseParticle(p);
        }
      }
    }

    function drawParticleFallback(p, rgb, alpha) {
      if (!ctx) return;
      const lifeT = 1 - p.life / p.maxLife;
      let size = p.startSize;
      if (config.sizeOverLifetime.enabled) {
        size *= ScreenEffectCore.evaluateSizeCurve(config.sizeOverLifetime.curve, lifeT);
      }
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.beginPath();
      ctx.arc(0, 0, size / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function drawParticleTextured(p, rgb, alpha) {
      if (!ctx || !texture) return;
      const lifeT = 1 - p.life / p.maxLife;
      let size = p.startSize;
      if (config.sizeOverLifetime.enabled) {
        size *= ScreenEffectCore.evaluateSizeCurve(config.sizeOverLifetime.curve, lifeT);
      }
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.drawImage(texture, -size / 2, -size / 2, size, size);
      ctx.restore();
    }

    function draw() {
      if (!ctx || !canvas) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!config.enabled) return;

      const prevComposite = ctx.globalCompositeOperation;
      ctx.globalCompositeOperation = config.renderer.blendMode === ScreenEffectCore.PARTICLE_BLEND_ADDITIVE
        ? "lighter"
        : "source-over";

      const baseRgb = hexToRgb(config.main.startColor);
      const baseAlpha = ScreenEffectCore.sampleMinMax(config.main.startAlpha);

      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        if (!p.active) continue;

        const lifeT = 1 - p.life / p.maxLife;
        let alpha = baseAlpha;
        let rgb = baseRgb;
        if (config.colorOverLifetime.enabled) {
          const sampled = ScreenEffectCore.evaluateColorStops(config.colorOverLifetime.stops, lifeT);
          rgb = hexToRgb(sampled.color);
          alpha = sampled.alpha;
        }

        if (texture && texture.complete && texture.naturalWidth > 0) {
          drawParticleTextured(p, rgb, alpha);
        } else {
          drawParticleFallback(p, rgb, alpha);
        }
      }

      ctx.globalCompositeOperation = prevComposite;
    }

    function start() {
      if (!config.enabled) return;
      running = true;
      elapsed = 0;
      emitAccumulator = 0;
      resetBursts();
    }

    function stop() {
      running = false;
    }

    function reset() {
      running = false;
      elapsed = 0;
      emitAccumulator = 0;
      for (let i = 0; i < pool.length; i++) {
        pool[i].active = false;
      }
      activeCount = 0;
      resetBursts();
      if (ctx && canvas) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }

    function isAlive() {
      if (!config.enabled) return false;
      if (activeCount > 0) return true;
      if (!running) return false;
      if (config.main.looping) return true;
      if (config.main.duration <= 0) return false;
      return elapsed < config.main.duration;
    }

    function setConfig(nextConfig) {
      config = ScreenEffectCore.normalizeParticleModule(nextConfig);
      const nextMax = config.main.maxParticles;
      if (pool.length !== nextMax) {
        pool = createPool(nextMax);
        activeCount = 0;
      }
      resetBursts();
    }

    function setIntensity(value) {
      intensity = clampIntensity(value);
    }

    function setTexture(image) {
      texture = image || null;
    }

    function getActiveCount() {
      return activeCount;
    }

    function getConfig() {
      return config;
    }

    return {
      start,
      stop,
      reset,
      update,
      draw,
      emit,
      isAlive,
      setConfig,
      setIntensity,
      setTexture,
      getActiveCount,
      getConfig,
    };
  }

  function ensureCanvas(parent, id = "particle-layer") {
    if (!parent) return null;
    let canvas = parent.querySelector(`#${id}`);
    if (canvas) return canvas;

    canvas = document.createElement("canvas");
    canvas.id = id;
    canvas.className = "particle-layer";
    canvas.width = ScreenEffectCore.CANVAS_W;
    canvas.height = ScreenEffectCore.CANVAS_H;
    canvas.style.cssText = [
      "position:absolute",
      "inset:0",
      "width:100%",
      "height:100%",
      "pointer-events:none",
      "z-index:35",
    ].join(";");
    parent.appendChild(canvas);
    return canvas;
  }

  return {
    create,
    ensureCanvas,
    sampleSpawnPosition,
    sampleSpawnVelocity,
  };
});
