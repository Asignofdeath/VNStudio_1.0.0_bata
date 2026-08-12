/**
 * DragonBones 资源与表情映射 — 浏览器 + Node 共用
 *
 * resources.json 的 dragonBonesCharacters[] 描述角色骨骼资源；
 * expression 名映射到动画名，供立绘指令复用（与 Spine 产品语义对齐）。
 *
 * 登记 schema + 解析；上传见 project-core，播放见 dragonbones-runtime。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.DragonBonesCore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DRAGONBONES_RUNTIME_VERSION = "5.x";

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

  function normalizeDragonBonesExpression(raw, fallbackAnimation) {
    const input = raw && typeof raw === "object" ? raw : {};
    const animation = trimName(input.animation) || trimName(fallbackAnimation);
    return {
      animation,
      loop: input.loop !== false,
    };
  }

  /**
   * 单条 DragonBones 角色。
   * skeleton / textureJson / textureImage：常见 DB 导出三件套路径。
   * armature：骨架名（可选，缺省由运行时取默认）。
   */
  function normalizeDragonBonesCharacter(raw) {
    if (!raw || typeof raw !== "object") return null;
    const character = trimName(raw.character);
    const skeleton = normalizeFilePath(raw.skeleton);
    const textureJson = normalizeFilePath(raw.textureJson || raw.atlas);
    const textureImage = normalizeFilePath(raw.textureImage || raw.texture);
    if (!character || !skeleton) return null;

    const defaultAnimation = trimName(raw.defaultAnimation);
    const expressions = {};
    const srcExpr = raw.expressions && typeof raw.expressions === "object" ? raw.expressions : {};
    for (const [key, value] of Object.entries(srcExpr)) {
      const exprName = trimName(key);
      if (!exprName) continue;
      const norm = normalizeDragonBonesExpression(value, defaultAnimation);
      if (!norm.animation) continue;
      expressions[exprName] = norm;
    }

    return {
      id: trimName(raw.id) || `db_${character}`,
      character,
      skeleton,
      textureJson: textureJson || "",
      textureImage: textureImage || "",
      armature: trimName(raw.armature),
      scale: clampNumber(raw.scale, 0.01, 100, 1),
      defaultAnimation,
      expressions,
      note: trimName(raw.note),
      groupId: trimName(raw.groupId),
    };
  }

  function normalizeDragonBonesCharacters(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    const seenChar = new Set();
    for (const item of list) {
      const norm = normalizeDragonBonesCharacter(item);
      if (!norm || seenChar.has(norm.character)) continue;
      seenChar.add(norm.character);
      out.push(norm);
    }
    out.sort((a, b) => a.character.localeCompare(b.character, "zh-CN"));
    return out;
  }

  function findDragonBonesCharacter(registry, character) {
    const char = trimName(character);
    if (!char) return null;
    const list = Array.isArray(registry?.dragonBonesCharacters)
      ? registry.dragonBonesCharacters
      : [];
    return list.find((item) => item.character === char) || null;
  }

  function resolveDragonBonesExpression(registry, character, expression) {
    const char = trimName(character);
    const expr = trimName(expression);
    if (!char || !expr) return null;

    const dbChar = findDragonBonesCharacter(registry, char);
    if (!dbChar) return null;

    const mapped =
      dbChar.expressions[expr] ||
      (dbChar.defaultAnimation
        ? { animation: dbChar.defaultAnimation, loop: true }
        : null);
    if (!mapped || !mapped.animation) return null;

    return {
      kind: "dragonBones",
      id: dbChar.id,
      character: dbChar.character,
      expression: expr,
      skeleton: dbChar.skeleton,
      textureJson: dbChar.textureJson,
      textureImage: dbChar.textureImage,
      armature: dbChar.armature,
      scale: dbChar.scale,
      animation: mapped.animation,
      loop: mapped.loop,
    };
  }

  function listDragonBonesCharacters(registry) {
    const list = Array.isArray(registry?.dragonBonesCharacters)
      ? registry.dragonBonesCharacters
      : [];
    return list.map((item) => ({
      character: item.character,
      expressionCount: Object.keys(item.expressions || {}).length,
    }));
  }

  return {
    DRAGONBONES_RUNTIME_VERSION,
    normalizeDragonBonesCharacter,
    normalizeDragonBonesCharacters,
    normalizeDragonBonesExpression,
    findDragonBonesCharacter,
    resolveDragonBonesExpression,
    listDragonBonesCharacters,
  };
});
