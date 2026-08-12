/**
 * 工程骨骼后端：spine | dragonBones（互斥）
 * project.json.skeletalBackend
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.SkeletalBackend = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const BACKENDS = Object.freeze(["spine", "dragonBones"]);
  /** 面向独立开发者的默认：免费制作链 */
  const DEFAULT_BACKEND = "dragonBones";

  function trimName(value) {
    return String(value ?? "").trim();
  }

  function normalizeSkeletalBackend(value, fallback = DEFAULT_BACKEND) {
    const v = trimName(value);
    if (v === "spine" || v === "dragonBones") return v;
    return fallback === "spine" || fallback === "dragonBones" ? fallback : DEFAULT_BACKEND;
  }

  /**
   * 从工程与资源推断后端（兼容旧工程未写字段）。
   * 已有 Spine 角色登记 → spine；否则默认 dragonBones。
   */
  function inferSkeletalBackend(project, registry) {
    const explicit = trimName(project?.skeletalBackend);
    if (explicit === "spine" || explicit === "dragonBones") return explicit;
    const spines = Array.isArray(registry?.spineCharacters) ? registry.spineCharacters : [];
    if (spines.length > 0) return "spine";
    return DEFAULT_BACKEND;
  }

  function isSpineBackend(backend) {
    return normalizeSkeletalBackend(backend) === "spine";
  }

  function isDragonBonesBackend(backend) {
    return normalizeSkeletalBackend(backend) === "dragonBones";
  }

  /** 资源面板应显示的骨骼 Tab id */
  function skeletalTabId(backend) {
    return isSpineBackend(backend) ? "spine" : "dragonBones";
  }

  return {
    BACKENDS,
    DEFAULT_BACKEND,
    normalizeSkeletalBackend,
    inferSkeletalBackend,
    isSpineBackend,
    isDragonBonesBackend,
    skeletalTabId,
  };
});
