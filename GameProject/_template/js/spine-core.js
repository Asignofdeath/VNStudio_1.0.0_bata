/**
 * Spine 3.8 资源与表情映射 — 浏览器 + Node 共用
 *
 * resources.json 的 spineCharacters[] 描述角色骨骼资源；
 * expression 名映射到 Spine 动画名，供立绘指令复用。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.SpineCore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /** 与 vendored spine-webgl.js 对齐 */
  const SPINE_RUNTIME_VERSION = "3.8";

  const SPINE_SKELETON_EXTS = new Set([".json", ".skel", ".txt"]);

  function trimName(value) {
    return String(value ?? "").trim();
  }

  function normalizeFilePath(file) {
    const p = trimName(file).replace(/\\/g, "/");
    if (!p) return null;
    if (!p.startsWith("assets/")) return null;
    if (p.includes("..")) return null;
    return p;
  }

  function clampNumber(value, min, max, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  /** 单条表情 → 动画配置 */
  function normalizeSpineExpression(raw, fallbackAnimation) {
    const input = raw && typeof raw === "object" ? raw : {};
    const animation = trimName(input.animation) || trimName(fallbackAnimation);
    return {
      animation,
      loop: input.loop !== false,
      mixDuration: clampNumber(input.mixDuration, 0, 5, 0.2),
    };
  }

  /**
   * 规范化单个 Spine 角色条目。
   * expressions：表情名 → { animation, loop, mixDuration }
   */
  function normalizeSpineCharacter(raw) {
    if (!raw || typeof raw !== "object") return null;
    const character = trimName(raw.character);
    const skeleton = normalizeFilePath(raw.skeleton);
    const atlas = normalizeFilePath(raw.atlas);
    if (!character || !skeleton || !atlas) return null;

    const skeletonLower = skeleton.toLowerCase();
    const ext = skeletonLower.slice(skeletonLower.lastIndexOf("."));
    if (!SPINE_SKELETON_EXTS.has(ext)) return null;

    const defaultAnimation = trimName(raw.defaultAnimation);
    const expressions = {};
    const srcExpr = raw.expressions && typeof raw.expressions === "object" ? raw.expressions : {};
    for (const [key, value] of Object.entries(srcExpr)) {
      const exprName = trimName(key);
      if (!exprName) continue;
      const norm = normalizeSpineExpression(value, defaultAnimation);
      if (!norm.animation) continue;
      expressions[exprName] = norm;
    }

    return {
      id: trimName(raw.id) || `spine_${character}`,
      character,
      skeleton,
      atlas,
      premultipliedAlpha: raw.premultipliedAlpha !== false,
      scale: clampNumber(raw.scale, 0.01, 100, 1),
      defaultAnimation,
      expressions,
      note: trimName(raw.note),
      groupId: trimName(raw.groupId),
    };
  }

  function normalizeSpineCharacters(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    const seenChar = new Set();
    for (const item of list) {
      const norm = normalizeSpineCharacter(item);
      if (!norm || seenChar.has(norm.character)) continue;
      seenChar.add(norm.character);
      out.push(norm);
    }
    out.sort((a, b) => a.character.localeCompare(b.character, "zh-CN"));
    return out;
  }

  function findSpineCharacter(registry, character) {
    const char = trimName(character);
    if (!char) return null;
    const list = Array.isArray(registry?.spineCharacters) ? registry.spineCharacters : [];
    return list.find((item) => item.character === char) || null;
  }

  /**
   * 将角色 + 表情解析为运行时播放配置；未命中返回 null。
   */
  function resolveSpineExpression(registry, character, expression) {
    const char = trimName(character);
    const expr = trimName(expression);
    if (!char || !expr) return null;

    const spineChar = findSpineCharacter(registry, char);
    if (!spineChar) return null;

    const mapped = spineChar.expressions[expr]
      || (spineChar.defaultAnimation
        ? { animation: spineChar.defaultAnimation, loop: true, mixDuration: 0.2 }
        : null);
    if (!mapped || !mapped.animation) return null;

    return {
      kind: "spine",
      id: spineChar.id,
      character: spineChar.character,
      expression: expr,
      skeleton: spineChar.skeleton,
      atlas: spineChar.atlas,
      premultipliedAlpha: spineChar.premultipliedAlpha,
      scale: spineChar.scale,
      animation: mapped.animation,
      loop: mapped.loop,
      mixDuration: mapped.mixDuration,
    };
  }

  function listSpineCharacters(registry) {
    const list = Array.isArray(registry?.spineCharacters) ? registry.spineCharacters : [];
    return list.map((item) => ({
      character: item.character,
      expressionCount: Object.keys(item.expressions || {}).length,
    }));
  }

  return {
    SPINE_RUNTIME_VERSION,
    SPINE_SKELETON_EXTS,
    normalizeSpineCharacter,
    normalizeSpineCharacters,
    normalizeSpineExpression,
    findSpineCharacter,
    resolveSpineExpression,
    listSpineCharacters,
  };
});
