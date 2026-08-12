/**
 * 场景视差 — 在整栈镜头之上，按平面 / 立绘层 depth 做差速平移
 *
 * 栈已 translate(pan)：目标再 translate(pan * (depth - 1))
 * → 相对视口净位移 ≈ pan * depth（zoom=1 时）
 *
 * depth=1 与镜头同速（无额外差速）；depth<1 更远更慢；depth>1 更近更快。
 * 目标：背景组 `.bg-plane[data-depth]`、立绘层 `#sprite-layer[data-depth]`。
 */
(function (global) {
  "use strict";

  function create(options = {}) {
    let enabled = options.enabled !== false;
    let lastPose = normalizePose(options.initialPose);
    const getRoot =
      typeof options.getRoot === "function"
        ? options.getRoot
        : () => document.getElementById("scene-stack") || document;

    function normalizePose(src) {
      if (typeof AnimationCore !== "undefined" && AnimationCore.normalizeSceneCameraPose) {
        return AnimationCore.normalizeSceneCameraPose(src || {});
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

    function listPlanes() {
      const root = getRoot();
      if (!root?.querySelectorAll) return [];
      const planes = [...root.querySelectorAll(".bg-plane[data-depth]")];
      const spriteLayer = root.querySelector("#sprite-layer[data-depth]");
      if (spriteLayer) planes.push(spriteLayer);
      return planes;
    }

    function clearPlane(plane) {
      plane.style.removeProperty("transform");
    }

    function applyPlane(plane, pose) {
      const depth = Number(plane.dataset.depth);
      const d = Number.isFinite(depth) ? depth : 1;
      if (!enabled || Math.abs(d - 1) < 1e-6) {
        clearPlane(plane);
        return;
      }
      const ox = pose.panX * (d - 1);
      const oy = pose.panY * (d - 1);
      plane.style.setProperty("transform", `translate(${ox}px, ${oy}px)`, "important");
    }

    function syncFromPose(pose) {
      lastPose = normalizePose(pose);
      for (const plane of listPlanes()) applyPlane(plane, lastPose);
    }

    function refresh() {
      syncFromPose(lastPose);
    }

    function setEnabled(next) {
      enabled = !!next;
      refresh();
      return enabled;
    }

    function isEnabled() {
      return enabled;
    }

    function reset() {
      for (const plane of listPlanes()) clearPlane(plane);
    }

    return {
      syncFromPose,
      refresh,
      setEnabled,
      isEnabled,
      reset,
      getLastPose: () => ({ ...lastPose }),
    };
  }

  global.VNParallax = { create };
})(window);
