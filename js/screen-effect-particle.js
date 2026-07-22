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
    let normalized = String(hex || "#ffffff").trim().toLowerCase();
    if (/^#[0-9a-f]{3}$/.test(normalized)) {
      const r = normalized[1];
      const g = normalized[2];
      const b = normalized[3];
      normalized = `#${r}${r}${g}${g}${b}${b}`;
    }
    if (!/^#[0-9a-f]{6}$/.test(normalized)) normalized = "#ffffff";
    const body = normalized.slice(1);
    return {
      r: parseInt(body.slice(0, 2), 16),
      g: parseInt(body.slice(2, 4), 16),
      b: parseInt(body.slice(4, 6), 16),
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

  function sampleSpawnVelocity(shape, emitter, intensity) {
    const speed = ScreenEffectCore.sampleStartSpeed(emitter.main.startSpeed) * intensity;
    const vel = emitter.velocityOverLifetime;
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

  /** 编辑器预览：在画布上绘制发射器 transform 指示（红色正方形） */
  const EMITTER_GIZMO_SIZE = 16;

  function drawEmitterGizmo(ctx, transform, size = EMITTER_GIZMO_SIZE, isActive = false) {
    if (!ctx) return;
    const t = ScreenEffectCore.normalizeParticleTransform(transform);
    ctx.save();
    ctx.translate(t.position.x, t.position.y);
    ctx.rotate((t.rotation * Math.PI) / 180);
    const w = size * t.scale.x;
    const h = size * t.scale.y;
    ctx.fillStyle = isActive ? "#ffcc00" : "#ff0000";
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.restore();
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
        startSizeW: 4,
        startSizeH: 4,
        startColor: "#ffffff",
        startAlpha: 1,
        gravityX: 0,
        gravityY: 0,
        emitterId: "",
        rotation: 0,
        rotationSpeed: 0,
        noiseSeed: 0,
        uvFrameRandom: 0,
        uvStartFrame: 0,
        uvSheetRow: 0,
        trailPoints: [],
      });
    }
    return pool;
  }

  /** 与 pool 等长的 SoA 缓冲，供 parallelUpdate / Worker 积分 */
  function createSimBuffers(size) {
    return {
      active: new Uint8Array(size),
      vx: new Float32Array(size),
      vy: new Float32Array(size),
      x: new Float32Array(size),
      y: new Float32Array(size),
      gravityX: new Float32Array(size),
      gravityY: new Float32Array(size),
      rotation: new Float32Array(size),
      rotationSpeed: new Float32Array(size),
      life: new Float32Array(size),
    };
  }

  /** 从已加载的 particle 脚本路径推导 Worker 地址 */
  function resolveParticleWorkerUrl() {
    if (typeof document === "undefined") return "js/screen-effect-particle-worker.js";
    const scripts = document.getElementsByTagName("script");
    for (let i = scripts.length - 1; i >= 0; i--) {
      const src = scripts[i].src;
      if (src && /screen-effect-particle\.js/i.test(src)) {
        return src.replace(/screen-effect-particle\.js.*$/i, "screen-effect-particle-worker.js");
      }
    }
    return "js/screen-effect-particle-worker.js";
  }

  /** Worker 积分门槛：活跃粒子数低于此值时主线程同步积分更划算 */
  const PARALLEL_UPDATE_WORKER_THRESHOLD = 48;

  function create(options) {
    const canvas = options.canvas;
    const ctx = canvas?.getContext?.("2d") || null;
    let config = ScreenEffectCore.normalizeParticleModule(options.config);
    let intensity = clampIntensity(options.intensity);
    let texture = options.texture || null;

    let pool = createPool(ScreenEffectCore.getParticlePoolCapacity(config));
    let sim = createSimBuffers(pool.length);
    let activeCount = 0;
    let running = false;
    let elapsed = 0;
    let emitterStates = [];
    let offscreenCanvas = null;
    let offscreenCtx = null;
    let bloomCanvas = null;
    let bloomCtx = null;
    let integrateWorker = null;
    let workerBusy = false;
    let workerGeneration = 0;
    let workerFailed = false;
    let lastIntegrateDelta = 0;

    function clampIntensity(value) {
      const n = Number(value);
      if (!Number.isFinite(n)) return 1;
      return Math.min(1, Math.max(0, n));
    }

    function resetEmitterStates() {
      emitterStates = config.emitters.map((emitter) => ({
        emitterId: emitter.id,
        emitAccumulator: 0,
        emitTimer: 0,
        startDelay: ScreenEffectCore.sampleStartDelay(emitter.main.startDelay),
        burstStates: emitter.emission.bursts.map((burst) => ({
          ...burst,
          firedCycles: 0,
          nextFireTime: burst.time,
        })),
      }));
    }

    function getEmitterState(emitter) {
      return emitterStates.find((state) => state.emitterId === emitter.id) || null;
    }

    function acquireParticle() {
      for (let i = 0; i < pool.length; i++) {
        if (!pool[i].active) return pool[i];
      }
      return null;
    }

    function countActiveForEmitter(emitterId) {
      let count = 0;
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        if (p.active && p.emitterId === emitterId) count += 1;
      }
      return count;
    }

    function spawnOne(emitter) {
      if (!emitter?.enabled) return false;
      if (countActiveForEmitter(emitter.id) >= emitter.main.maxParticles) return false;
      const particle = acquireParticle();
      if (!particle) return false;

      const localPos = sampleSpawnPosition(emitter.shape);
      const worldPos = ScreenEffectCore.applyParticleTransformPoint(
        localPos.x,
        localPos.y,
        emitter.transform,
      );
      const localVel = sampleSpawnVelocity(emitter.shape, emitter, intensity);
      const worldVel = ScreenEffectCore.applyParticleTransformVector(
        localVel.vx,
        localVel.vy,
        emitter.transform,
      );
      const lifetime = Math.max(0.05, ScreenEffectCore.sampleStartLifetime(emitter.main.startLifetime));
      const startDims = ScreenEffectCore.sampleStartSize(
        emitter.main.startSize,
        intensity,
        emitter.transform.scale.x,
        emitter.transform.scale.y,
      );

      particle.active = true;
      particle.x = worldPos.x;
      particle.y = worldPos.y;
      particle.vx = worldVel.vx;
      particle.vy = worldVel.vy;
      particle.life = lifetime;
      particle.maxLife = lifetime;
      particle.startSizeW = startDims.w;
      particle.startSizeH = startDims.h;
      particle.rotation = ScreenEffectCore.sampleStartRotation(emitter.main.startRotation);
      const colorSample = ScreenEffectCore.sampleStartColor(emitter.main.startColor);
      particle.startColor = colorSample.color;
      particle.startAlpha = colorSample.alpha;
      particle.gravityX = emitter.main.gravity.x;
      particle.gravityY = emitter.main.gravity.y;
      particle.emitterId = emitter.id;
      particle.rotationSpeed = (Math.random() - 0.5) * 2;
      particle.noiseSeed = Math.random() * 1000;
      if (config.uvAnimation.enabled) {
        const uv = config.uvAnimation;
        particle.uvFrameRandom = Math.random();
        particle.uvStartFrame = ScreenEffectCore.sampleParticleDistribution(uv.startFrame, "startFrame");
        const tilesY = Math.max(1, Math.round(uv.tilesY));
        particle.uvSheetRow = Math.floor(Math.random() * tilesY);
      } else {
        particle.uvFrameRandom = 0;
        particle.uvStartFrame = 0;
        particle.uvSheetRow = 0;
      }
      particle.trailPoints = config.trails.enabled
        ? [{ x: worldPos.x, y: worldPos.y, age: 0 }]
        : [];
      activeCount += 1;
      return true;
    }

    function emitFromEmitter(emitter, count) {
      const n = Math.max(0, Math.round(Number(count) || 0));
      let spawned = 0;
      for (let i = 0; i < n; i++) {
        if (spawnOne(emitter)) spawned += 1;
      }
      return spawned;
    }

    function emit(count) {
      const enabledEmitters = config.emitters.filter((emitter) => emitter.enabled);
      if (!enabledEmitters.length) return 0;
      const perEmitter = Math.max(1, Math.round(Number(count) / enabledEmitters.length));
      let spawned = 0;
      for (const emitter of enabledEmitters) {
        spawned += emitFromEmitter(emitter, perEmitter);
      }
      return spawned;
    }

    function releaseParticle(particle) {
      if (!particle.active) return;
      particle.active = false;
      particle.trailPoints = [];
      activeCount = Math.max(0, activeCount - 1);
    }

    function resizeSimBuffers(size) {
      sim = createSimBuffers(size);
    }

    function syncPoolToSim() {
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        sim.active[i] = p.active ? 1 : 0;
        if (!p.active) continue;
        sim.vx[i] = p.vx;
        sim.vy[i] = p.vy;
        sim.x[i] = p.x;
        sim.y[i] = p.y;
        sim.gravityX[i] = p.gravityX;
        sim.gravityY[i] = p.gravityY;
        sim.rotation[i] = p.rotation;
        sim.rotationSpeed[i] = p.rotationSpeed;
        sim.life[i] = p.life;
      }
    }

    function syncSimIndexToPool(index) {
      const p = pool[index];
      if (!p.active) return;
      p.vx = sim.vx[index];
      p.vy = sim.vy[index];
      p.x = sim.x[index];
      p.y = sim.y[index];
      p.rotation = sim.rotation[index];
      p.life = sim.life[index];
    }

    function applyWorkerIntegrateResult(message) {
      if (!message) return;
      if (message.generation !== workerGeneration) {
        workerBusy = false;
        return;
      }
      sim.active = new Uint8Array(message.active);
      sim.vx = new Float32Array(message.vx);
      sim.vy = new Float32Array(message.vy);
      sim.x = new Float32Array(message.x);
      sim.y = new Float32Array(message.y);
      sim.rotation = new Float32Array(message.rotation);
      sim.life = new Float32Array(message.life);

      const dead = Array.isArray(message.deadIndices) ? message.deadIndices : [];
      for (let d = 0; d < dead.length; d++) {
        const index = dead[d];
        const p = pool[index];
        if (p && p.active) releaseParticle(p);
      }
      for (let i = 0; i < pool.length; i++) {
        if (!sim.active[i]) continue;
        syncSimIndexToPool(i);
        updateParticleTrail(pool[i], lastIntegrateDelta);
      }
      workerBusy = false;
    }

    function ensureIntegrateWorker() {
      if (workerFailed || integrateWorker || !ScreenEffectCore.canUseParticleParallelUpdate()) {
        return integrateWorker;
      }
      try {
        integrateWorker = new Worker(resolveParticleWorkerUrl());
        integrateWorker.onmessage = (event) => applyWorkerIntegrateResult(event.data);
        integrateWorker.onerror = () => {
          workerFailed = true;
          workerBusy = false;
          if (integrateWorker) {
            integrateWorker.terminate();
            integrateWorker = null;
          }
        };
      } catch (_err) {
        workerFailed = true;
        integrateWorker = null;
      }
      return integrateWorker;
    }

    function disposeIntegrateWorker() {
      workerBusy = false;
      if (integrateWorker) {
        integrateWorker.terminate();
        integrateWorker = null;
      }
    }

    function getEmitterById(emitterId) {
      for (let i = 0; i < config.emitters.length; i++) {
        if (config.emitters[i].id === emitterId) return config.emitters[i];
      }
      return null;
    }

    /** 按粒子已存活比例采样力场，并施加到速度（像素/秒²） */
    function applyForceOverLifetime(p, delta) {
      const emitter = getEmitterById(p.emitterId);
      if (!emitter?.forceOverLifetime?.enabled) return;
      const lifeT = 1 - p.life / p.maxLife;
      const fx = ScreenEffectCore.sampleParticleDistribution(emitter.forceOverLifetime.x, lifeT) * intensity;
      const fy = ScreenEffectCore.sampleParticleDistribution(emitter.forceOverLifetime.y, lifeT) * intensity;
      p.vx += fx * delta;
      p.vy += fy * delta;
    }

    /** Noise 湍流：按位置与时间采样噪声，扰动粒子速度 */
    function applyNoise(p, delta) {
      const emitter = getEmitterById(p.emitterId);
      if (!emitter?.noise?.enabled) return;
      const cfg = ScreenEffectCore.normalizeParticleNoise(emitter.noise);
      const offset = ScreenEffectCore.sampleParticleNoiseOffset(
        p.x,
        p.y,
        elapsed,
        p.noiseSeed,
        cfg.frequency,
        cfg.scrollSpeed,
      );
      const strength = cfg.strength * intensity;
      p.vx += offset.x * strength * delta;
      p.vy += offset.y * strength * delta;
    }

    /** 记录并老化拖尾顶点 */
    function updateParticleTrail(p, delta) {
      if (!config.trails?.enabled || !p.active) return;
      const cfg = ScreenEffectCore.normalizeTrails(config.trails);
      const lifetime = cfg.lifetime;
      const minDist = cfg.minVertexDistance;
      const minDistSq = minDist * minDist;
      const maxPoints = Math.max(4, Math.ceil(lifetime * 120));

      const next = [];
      const points = Array.isArray(p.trailPoints) ? p.trailPoints : [];
      for (let i = 0; i < points.length; i++) {
        const pt = points[i];
        const age = pt.age + delta;
        if (age <= lifetime) next.push({ x: pt.x, y: pt.y, age });
      }

      const last = next.length > 0 ? next[next.length - 1] : null;
      if (!last) {
        next.push({ x: p.x, y: p.y, age: 0 });
      } else {
        const dx = p.x - last.x;
        const dy = p.y - last.y;
        if (dx * dx + dy * dy >= minDistSq) {
          next.push({ x: p.x, y: p.y, age: 0 });
        }
      }

      while (next.length > maxPoints) next.shift();
      p.trailPoints = next;
    }

    function integrateParticleMotion(p, delta) {
      applyForceOverLifetime(p, delta);
      applyNoise(p, delta);
      p.vx += p.gravityX * delta;
      p.vy += p.gravityY * delta;
      p.x += p.vx * delta;
      p.y += p.vy * delta;
      p.rotation += p.rotationSpeed * delta;
      p.life -= delta;
      updateParticleTrail(p, delta);
    }

    /** 主线程 SoA 欧拉积分（parallelUpdate 同步路径） */
    function integrateParticlesSoA(delta) {
      for (let i = 0; i < pool.length; i++) {
        if (!pool[i].active) continue;
        integrateParticleMotion(pool[i], delta);
        if (pool[i].life <= 0) releaseParticle(pool[i]);
      }
    }

    function scheduleWorkerIntegrate(delta) {
      const worker = ensureIntegrateWorker();
      if (!worker || activeCount < PARALLEL_UPDATE_WORKER_THRESHOLD) {
        integrateParticlesSoA(delta);
        return;
      }
      if (workerBusy) {
        // 上一帧 Worker 尚未返回：丢弃在途结果，本帧改由主线程同步积分
        workerGeneration += 1;
        integrateParticlesSoA(delta);
        return;
      }
      for (let i = 0; i < pool.length; i++) {
        if (pool[i].active) {
          applyForceOverLifetime(pool[i], delta);
          applyNoise(pool[i], delta);
        }
      }
      syncPoolToSim();
      workerBusy = true;
      workerGeneration += 1;
      lastIntegrateDelta = delta;
      const generation = workerGeneration;
      try {
        worker.postMessage({
          generation,
          delta,
          active: sim.active.buffer,
          vx: sim.vx.buffer,
          vy: sim.vy.buffer,
          x: sim.x.buffer,
          y: sim.y.buffer,
          gravityX: sim.gravityX.buffer,
          gravityY: sim.gravityY.buffer,
          rotation: sim.rotation.buffer,
          rotationSpeed: sim.rotationSpeed.buffer,
          life: sim.life.buffer,
        }, [
          sim.active.buffer,
          sim.vx.buffer,
          sim.vy.buffer,
          sim.x.buffer,
          sim.y.buffer,
          sim.gravityX.buffer,
          sim.gravityY.buffer,
          sim.rotation.buffer,
          sim.rotationSpeed.buffer,
          sim.life.buffer,
        ]);
        resizeSimBuffers(pool.length);
      } catch (_err) {
        workerBusy = false;
        resizeSimBuffers(pool.length);
        integrateParticlesSoA(delta);
      }
    }

    /** 默认对象属性积分 */
    function integrateParticlesObject(delta) {
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        if (!p.active) continue;
        integrateParticleMotion(p, delta);
        if (p.life <= 0) releaseParticle(p);
      }
    }

    function integrateParticles(delta) {
      if (config.renderer.parallelUpdate) {
        scheduleWorkerIntegrate(delta);
      } else {
        integrateParticlesObject(delta);
      }
    }

    function needsParticleDrawBuffer() {
      return (config.renderer.parallelRendering && ScreenEffectCore.canUseParticleParallelRendering())
        || config.renderer.bloomEffect;
    }

    function ensureDrawBuffer(width, height) {
      if (!needsParticleDrawBuffer() || typeof document === "undefined") return null;
      if (!offscreenCanvas) {
        offscreenCanvas = document.createElement("canvas");
        offscreenCtx = offscreenCanvas.getContext("2d");
      }
      if (!offscreenCtx) return null;
      if (offscreenCanvas.width !== width || offscreenCanvas.height !== height) {
        offscreenCanvas.width = width;
        offscreenCanvas.height = height;
      }
      return offscreenCtx;
    }

    /** 将离屏粒子层做模糊着色后以 lighter 叠加，再绘制清晰原图 */
    function applyBloomComposite(mainCtx, sourceCanvas, width, height) {
      const bloomColor = ScreenEffectCore.normalizeParticleColorSlot(config.renderer.bloomEffectColor);
      const rgb = ScreenEffectCore.hexToRgb(bloomColor.color);
      if (!bloomCanvas) {
        bloomCanvas = document.createElement("canvas");
        bloomCtx = bloomCanvas.getContext("2d");
      }
      if (!bloomCtx) {
        mainCtx.drawImage(sourceCanvas, 0, 0);
        return;
      }
      if (bloomCanvas.width !== width || bloomCanvas.height !== height) {
        bloomCanvas.width = width;
        bloomCanvas.height = height;
      }

      bloomCtx.setTransform(1, 0, 0, 1, 0, 0);
      bloomCtx.globalAlpha = 1;
      bloomCtx.globalCompositeOperation = "source-over";
      bloomCtx.clearRect(0, 0, width, height);
      bloomCtx.filter = "blur(10px)";
      bloomCtx.drawImage(sourceCanvas, 0, 0);
      bloomCtx.filter = "none";
      bloomCtx.globalCompositeOperation = "source-in";
      bloomCtx.fillStyle = `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
      bloomCtx.fillRect(0, 0, width, height);
      bloomCtx.globalCompositeOperation = "source-over";

      mainCtx.clearRect(0, 0, width, height);
      mainCtx.globalCompositeOperation = "lighter";
      mainCtx.globalAlpha = bloomColor.alpha;
      mainCtx.drawImage(bloomCanvas, 0, 0);
      mainCtx.globalCompositeOperation = "source-over";
      mainCtx.globalAlpha = 1;
      mainCtx.drawImage(sourceCanvas, 0, 0);
    }

    function drawParticleTrail(targetCtx, p, lifeT) {
      if (!config.trails?.enabled || !targetCtx) return;
      const points = p.trailPoints;
      if (!points || points.length < 1) return;

      const cfg = ScreenEffectCore.normalizeTrails(config.trails);
      const lifetime = Math.max(0.01, cfg.lifetime);
      const { w, h } = getParticleDrawSize(p);
      const baseWidth = Math.max(1, ((w + h) / 2) * cfg.widthRatio);

      let rgb;
      let alpha;
      if (cfg.inheritParticleColor) {
        const sampled = getParticleDrawColor(p, lifeT);
        rgb = sampled.rgb;
        alpha = sampled.alpha;
      } else {
        rgb = hexToRgb(cfg.color.color);
        alpha = cfg.color.alpha;
      }

      targetCtx.save();
      targetCtx.lineCap = "round";
      targetCtx.lineJoin = "round";

      const drawSegment = (ax, ay, aAge, bx, by, bAge) => {
        const fadeA = Math.max(0, 1 - aAge / lifetime);
        const fadeB = Math.max(0, 1 - bAge / lifetime);
        const segFade = (fadeA + fadeB) * 0.5;
        if (segFade <= 0) return;
        targetCtx.beginPath();
        targetCtx.strokeStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha * segFade})`;
        targetCtx.lineWidth = baseWidth * segFade;
        targetCtx.moveTo(ax, ay);
        targetCtx.lineTo(bx, by);
        targetCtx.stroke();
      };

      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        drawSegment(a.x, a.y, a.age, b.x, b.y, b.age);
      }

      const last = points[points.length - 1];
      drawSegment(last.x, last.y, last.age, p.x, p.y, 0);
      targetCtx.restore();
    }

    function drawTrailsToContext(drawCtx) {
      if (!config.trails?.enabled) return;
      for (const emitter of config.emitters) {
        for (let i = 0; i < pool.length; i++) {
          const p = pool[i];
          if (!p.active || p.emitterId !== emitter.id) continue;
          const lifeT = 1 - p.life / p.maxLife;
          drawParticleTrail(drawCtx, p, lifeT);
        }
      }
    }

    function drawParticlesToContext(drawCtx, useFastDraw, hasTexture) {
      for (const emitter of config.emitters) {
        for (let i = 0; i < pool.length; i++) {
          const p = pool[i];
          if (!p.active || p.emitterId !== emitter.id) continue;

          const { w, h, lifeT } = getParticleDrawSize(p);
          const { rgb, alpha } = getParticleDrawColor(p, lifeT);
          const rotation = getParticleDrawRotation(p, lifeT);
          const sprite = getParticleSpriteSource(p, lifeT);

          if (useFastDraw) {
            if (hasTexture) {
              drawParticleTexturedFast(drawCtx, p, alpha, w, h, rotation, sprite);
            } else {
              drawParticleFallbackFast(drawCtx, p, rgb, alpha, w, h, rotation);
            }
          } else if (hasTexture) {
            drawParticleTextured(p, rgb, alpha, w, h, rotation, sprite);
          } else {
            drawParticleFallback(p, rgb, alpha, w, h, rotation);
          }
        }
      }
    }

    /** 爆发发射：time 相对 startDelay 后的发射窗口起点 */
    function processBursts() {
      for (const emitter of config.emitters) {
        if (!emitter.enabled) continue;
        const state = getEmitterState(emitter);
        if (!state) continue;
        if (elapsed < state.startDelay) continue;
        const emissionElapsed = elapsed - state.startDelay;
        for (const burst of state.burstStates) {
          if (burst.firedCycles >= burst.cycles) continue;
          while (emissionElapsed >= burst.nextFireTime && burst.firedCycles < burst.cycles) {
            emitFromEmitter(emitter, burst.count);
            burst.firedCycles += 1;
            burst.nextFireTime = burst.interval > 0
              ? burst.nextFireTime + burst.interval
              : Infinity;
          }
        }
      }
    }

    /** 按 EmissionRate + EmissionMode 持续发射粒子 */
    function processEmission(emitter, state, delta) {
      const rate = emitter.emission.emissionRate;
      if (rate <= 0) return;
      const effectiveRate = rate * intensity;
      if (effectiveRate <= 0) return;

      if (emitter.emission.emissionMode === ScreenEffectCore.EMISSION_MODE_EXACTING) {
        // 固定间隔：每 1/rate 秒精确发射 1 个粒子
        state.emitTimer += delta;
        const interval = 1 / effectiveRate;
        while (state.emitTimer >= interval) {
          if (!spawnOne(emitter)) break;
          state.emitTimer -= interval;
        }
        return;
      }

      // Random：累加器随机分配小数部分
      state.emitAccumulator += effectiveRate * delta;
      while (state.emitAccumulator >= 1) {
        if (!spawnOne(emitter)) break;
        state.emitAccumulator -= 1;
      }
    }

    function emitterShouldEmit(emitter) {
      if (!emitter?.enabled) return false;
      const state = getEmitterState(emitter);
      if (!state) return false;
      if (elapsed < state.startDelay) return false;
      const main = emitter.main;
      if (main.looping) return true;
      if (main.duration <= 0) return true;
      return elapsed < state.startDelay + main.duration;
    }

    function shouldEmit() {
      if (!running || !config.enabled) return false;
      return config.emitters.some((emitter) => emitterShouldEmit(emitter));
    }

    function update(dt) {
      if (!config.enabled) return;
      const delta = Math.max(0, Number(dt) || 0);
      if (delta <= 0) return;

      if (running) {
        elapsed += delta;
        processBursts();

        if (shouldEmit()) {
          for (const emitter of config.emitters) {
            if (!emitterShouldEmit(emitter) || emitter.emission.emissionRate <= 0) continue;
            const state = getEmitterState(emitter);
            if (!state) continue;
            processEmission(emitter, state, delta);
          }
        }
      }

      integrateParticles(delta);
    }

    function getParticleDrawSize(p) {
      const lifeT = 1 - p.life / p.maxLife;
      let w = p.startSizeW;
      let h = p.startSizeH;
      if (config.sizeOverLifetime.enabled) {
        const scale = ScreenEffectCore.evaluateSizeCurve(config.sizeOverLifetime.curve, lifeT);
        w *= scale;
        h *= scale;
      }
      return { w, h, lifeT };
    }

    function getParticleDrawColor(p, lifeT) {
      let alpha = p.startAlpha;
      let rgb = hexToRgb(p.startColor);
      if (config.colorOverLifetime.enabled) {
        const sampled = ScreenEffectCore.evaluateColorStops(config.colorOverLifetime.stops, lifeT);
        rgb = hexToRgb(sampled.color);
        alpha = sampled.alpha;
      }
      return { rgb, alpha };
    }

    /** 绘制时旋转角（弧度）：基础旋转 + Rotation over lifetime 曲线偏移（度转弧度） */
    function getParticleDrawRotation(p, lifeT) {
      let rot = p.rotation;
      if (config.rotationOverLifetime.enabled) {
        const deg = ScreenEffectCore.evaluateRotationCurve(config.rotationOverLifetime.curve, lifeT);
        rot += (deg * Math.PI) / 180;
      }
      return rot;
    }

    /** 按 UV Animation 配置计算纹理图集中的源矩形；未启用或无纹理时返回 null */
    function getParticleSpriteSource(p, lifeT) {
      if (!config.uvAnimation?.enabled || !texture) return null;
      if (!texture.complete || texture.naturalWidth <= 0 || texture.naturalHeight <= 0) return null;

      const uv = config.uvAnimation;
      const tilesX = Math.max(1, Math.round(uv.tilesX));
      const tilesY = Math.max(1, Math.round(uv.tilesY));
      const frameCount = uv.animation === ScreenEffectCore.UV_ANIMATION_SINGLE_ROW
        ? tilesX
        : tilesX * tilesY;

      const frameOverT = ScreenEffectCore.evaluateParticleDistribution(
        uv.frameOverTime,
        "frameOverTime",
        lifeT,
        p.uvFrameRandom,
      );
      const cycles = Math.max(0, uv.cycle);
      let animPos = p.uvStartFrame + frameOverT * cycles;
      animPos -= Math.floor(animPos);
      if (animPos < 0) animPos += 1;

      const frameIndex = Math.min(
        frameCount - 1,
        Math.max(0, Math.floor(animPos * frameCount)),
      );

      let col;
      let row;
      if (uv.animation === ScreenEffectCore.UV_ANIMATION_SINGLE_ROW) {
        col = frameIndex % tilesX;
        row = p.uvSheetRow % tilesY;
      } else {
        col = frameIndex % tilesX;
        row = Math.floor(frameIndex / tilesX);
      }

      const texW = texture.naturalWidth;
      const texH = texture.naturalHeight;
      return {
        sx: col * (texW / tilesX),
        sy: row * (texH / tilesY),
        sw: texW / tilesX,
        sh: texH / tilesY,
      };
    }

    function drawParticleFallbackFast(targetCtx, p, rgb, alpha, w, h, rotation) {
      if (!targetCtx) return;
      const cos = Math.cos(rotation);
      const sin = Math.sin(rotation);
      targetCtx.globalAlpha = alpha;
      targetCtx.fillStyle = `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
      targetCtx.setTransform(cos, sin, -sin, cos, p.x, p.y);
      targetCtx.beginPath();
      targetCtx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
      targetCtx.fill();
    }

    function drawParticleTexturedFast(targetCtx, p, alpha, w, h, rotation, sprite) {
      if (!targetCtx || !texture) return;
      const cos = Math.cos(rotation);
      const sin = Math.sin(rotation);
      targetCtx.globalAlpha = alpha;
      targetCtx.setTransform(cos, sin, -sin, cos, p.x, p.y);
      if (sprite) {
        targetCtx.drawImage(texture, sprite.sx, sprite.sy, sprite.sw, sprite.sh, -w / 2, -h / 2, w, h);
      } else {
        targetCtx.drawImage(texture, -w / 2, -h / 2, w, h);
      }
    }

    function resetDrawTransform(targetCtx) {
      if (!targetCtx) return;
      targetCtx.setTransform(1, 0, 0, 1, 0, 0);
      targetCtx.globalAlpha = 1;
    }

    function drawParticleFallback(p, rgb, alpha, w, h, rotation) {
      if (!ctx) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
      ctx.translate(p.x, p.y);
      ctx.rotate(rotation);
      ctx.beginPath();
      ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function drawParticleTextured(p, rgb, alpha, w, h, rotation, sprite) {
      if (!ctx || !texture) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(rotation);
      if (sprite) {
        ctx.drawImage(texture, sprite.sx, sprite.sy, sprite.sw, sprite.sh, -w / 2, -h / 2, w, h);
      } else {
        ctx.drawImage(texture, -w / 2, -h / 2, w, h);
      }
      ctx.restore();
    }

    function draw() {
      if (!ctx || !canvas) return;
      const width = canvas.width;
      const height = canvas.height;
      const bufferCtx = ensureDrawBuffer(width, height);
      const drawCtx = bufferCtx || ctx;

      drawCtx.clearRect(0, 0, width, height);
      if (!config.enabled) {
        ctx.clearRect(0, 0, width, height);
        return;
      }

      const prevComposite = drawCtx.globalCompositeOperation;
      drawCtx.globalCompositeOperation = config.renderer.blendMode === ScreenEffectCore.PARTICLE_BLEND_ADDITIVE
        ? "lighter"
        : "source-over";

      const useFastDraw = !!bufferCtx;
      const hasTexture = texture && texture.complete && texture.naturalWidth > 0;
      drawTrailsToContext(drawCtx);
      drawParticlesToContext(drawCtx, useFastDraw, hasTexture);

      if (bufferCtx) {
        resetDrawTransform(drawCtx);
        drawCtx.globalCompositeOperation = prevComposite;
        if (config.renderer.bloomEffect) {
          applyBloomComposite(ctx, offscreenCanvas, width, height);
        } else {
          ctx.clearRect(0, 0, width, height);
          ctx.drawImage(offscreenCanvas, 0, 0);
        }
      } else {
        ctx.globalCompositeOperation = prevComposite;
      }
    }

    function start() {
      if (!config.enabled) return;
      running = true;
      elapsed = 0;
      resetEmitterStates();
    }

    function stop() {
      running = false;
    }

    function reset() {
      running = false;
      elapsed = 0;
      workerBusy = false;
      for (let i = 0; i < pool.length; i++) {
        pool[i].active = false;
      }
      activeCount = 0;
      resetEmitterStates();
      if (ctx && canvas) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }

    function isAlive() {
      if (!config.enabled) return false;
      if (activeCount > 0) return true;
      if (!running) return false;
      return shouldEmit();
    }

    function setConfig(nextConfig) {
      const prevParallelUpdate = config.renderer.parallelUpdate;
      config = ScreenEffectCore.normalizeParticleModule(nextConfig);
      const nextMax = ScreenEffectCore.getParticlePoolCapacity(config);
      if (pool.length !== nextMax) {
        pool = createPool(nextMax);
        activeCount = 0;
      }
      resizeSimBuffers(pool.length);
      if (prevParallelUpdate && !config.renderer.parallelUpdate) {
        disposeIntegrateWorker();
      }
      resetEmitterStates();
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

    function getElapsed() {
      return elapsed;
    }

    function isRunning() {
      return running;
    }

    /** 供编辑器粒子信息面板读取的运行时统计 */
    function getStats() {
      const primary = config.emitters.find((item) => item.enabled) || config.emitters[0];
      return {
        activeCount,
        elapsed,
        duration: primary?.main?.duration ?? 0,
        looping: primary?.main?.looping ?? false,
        running,
        enabled: config.enabled,
      };
    }

    function drawGizmo(activeEmitterId) {
      // 与粒子绘制一致：先画底层发射器，再画前景
      for (const emitter of config.emitters) {
        if (!emitter.enabled) continue;
        const isActive = activeEmitterId && emitter.id === activeEmitterId;
        drawEmitterGizmo(ctx, emitter.transform, EMITTER_GIZMO_SIZE, isActive);
      }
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
      drawGizmo,
      emit,
      isAlive,
      setConfig,
      setIntensity,
      setTexture,
      getActiveCount,
      getElapsed,
      isRunning,
      getStats,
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
    drawEmitterGizmo,
    EMITTER_GIZMO_SIZE,
    sampleSpawnPosition,
    sampleSpawnVelocity,
  };
});
