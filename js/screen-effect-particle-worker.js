/**
 * 粒子物理积分 Worker：在后台线程对 SoA 缓冲做欧拉积分。
 * 与主线程 pool 索引一一对应；life <= 0 时写 active=0。
 */
(function () {
  "use strict";

  self.onmessage = function onParticleIntegrateMessage(event) {
    const data = event.data || {};
    const delta = Math.max(0, Number(data.delta) || 0);
    if (delta <= 0) {
      self.postMessage({ generation: data.generation, deadIndices: [] });
      return;
    }

    const active = new Uint8Array(data.active);
    const vx = new Float32Array(data.vx);
    const vy = new Float32Array(data.vy);
    const x = new Float32Array(data.x);
    const y = new Float32Array(data.y);
    const gravityX = new Float32Array(data.gravityX);
    const gravityY = new Float32Array(data.gravityY);
    const rotation = new Float32Array(data.rotation);
    const rotationSpeed = new Float32Array(data.rotationSpeed);
    const life = new Float32Array(data.life);
    const deadIndices = [];

    for (let i = 0, n = active.length; i < n; i++) {
      if (!active[i]) continue;
      vx[i] += gravityX[i] * delta;
      vy[i] += gravityY[i] * delta;
      x[i] += vx[i] * delta;
      y[i] += vy[i] * delta;
      rotation[i] += rotationSpeed[i] * delta;
      life[i] -= delta;
      if (life[i] <= 0) {
        active[i] = 0;
        deadIndices.push(i);
      }
    }

    self.postMessage({
      generation: data.generation,
      deadIndices,
      active: active.buffer,
      vx: vx.buffer,
      vy: vy.buffer,
      x: x.buffer,
      y: y.buffer,
      rotation: rotation.buffer,
      life: life.buffer,
    }, [
      active.buffer,
      vx.buffer,
      vy.buffer,
      x.buffer,
      y.buffer,
      rotation.buffer,
      life.buffer,
    ]);
  };
})();
