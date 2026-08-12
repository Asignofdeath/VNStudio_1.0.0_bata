/**
 * 游戏资源注册表与名称解析 — 浏览器 + Node 共用
 *
 * 立绘 / 图片 / 视频 / BGM / SE / 语音：剧本用可读名称，注册表映射到 assets/ 相对路径。
 * [背景：名称] 解析 backgroundGroups[]（多层背景组）；平面图引用 images[].name。
 * [图片打开：名称] 解析 images[]。
 * [视频播放：名称] 解析 videos[]。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.ResourceCore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const RESOURCE_VERSION = 1;

  const ASSET_DIRS = {
    sprite: "assets/sprite",
    spine: "assets/spine",
    dragonBones: "assets/dragonbones",
    img: "assets/img",
    video: "assets/video",
    bgm: "assets/audio/bgm",
    se: "assets/audio/se",
    voice: "assets/audio/voice",
  };

  const AUDIO_KINDS = {
    bgm: { id: "bgm", label: "BGM" },
    se: { id: "se", label: "音效" },
    voice: { id: "voice", label: "语音" },
  };

  const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"]);
  const AUDIO_EXTS = new Set([".mp3", ".ogg", ".wav", ".m4a", ".aac"]);
  const VIDEO_EXTS = new Set([".mp4", ".webm", ".mov", ".avi", ".mkv"]);

  /** 资源面板分组 Tab（与 resources-panel activeTab 一致） */
  const RESOURCE_GROUP_TABS = [
    "sprite",
    "spine",
    "dragonBones",
    "image",
    "bgGroup",
    "video",
    "bgm",
    "se",
    "voice",
  ];

  function newResourceId(prefix) {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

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

  function defaultRegistry() {
    return {
      version: RESOURCE_VERSION,
      sprites: [],
      spineCharacters: [],
      dragonBonesCharacters: [],
      images: [],
      videos: [],
      audio: [],
      backgroundGroups: [],
      resourceGroups: normalizeResourceGroups({}),
    };
  }

  function normalizeGroupId(value) {
    return trimName(value);
  }

  function normalizeResourceGroup(raw) {
    if (!raw || typeof raw !== "object") return null;
    const name = trimName(raw.name);
    if (!name) return null;
    return {
      id: trimName(raw.id) || newResourceId("rg"),
      name,
      parentId: normalizeGroupId(raw.parentId),
    };
  }

  function normalizeResourceGroups(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const store = {};
    for (const tab of RESOURCE_GROUP_TABS) {
      const list = [];
      const seen = new Set();
      for (const item of Array.isArray(src[tab]) ? src[tab] : []) {
        const group = normalizeResourceGroup(item);
        if (!group || seen.has(group.id)) continue;
        seen.add(group.id);
        list.push(group);
      }
      const ids = new Set(list.map((g) => g.id));
      for (const group of list) {
        if (group.parentId && !ids.has(group.parentId)) group.parentId = "";
        if (group.parentId === group.id) group.parentId = "";
      }
      list.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
      store[tab] = list;
    }
    return store;
  }

  function sanitizeItemGroupId(groupId, groups) {
    const id = normalizeGroupId(groupId);
    if (!id) return "";
    const ids = new Set((groups || []).map((g) => g.id));
    return ids.has(id) ? id : "";
  }

  function normalizeBgGroupLayer(raw, index) {
    if (!raw || typeof raw !== "object") return null;
    const id = trimName(raw.id) || `layer_${index + 1}`;
    const assetName = trimName(raw.assetName || raw.image || raw.name);
    if (!assetName) return null;
    const z = Number(raw.z);
    const depth = Number(raw.depth);
    return {
      id,
      assetName,
      z: Number.isFinite(z) ? z : index,
      depth: Number.isFinite(depth) ? depth : 1,
    };
  }

  function normalizeBackgroundGroup(raw) {
    if (!raw || typeof raw !== "object") return null;
    const name = trimName(raw.name);
    if (!name) return null;
    const layersIn = Array.isArray(raw.layers) ? raw.layers : [];
    const layers = [];
    const seenIds = new Set();
    layersIn.forEach((item, i) => {
      const layer = normalizeBgGroupLayer(item, i);
      if (!layer || seenIds.has(layer.id)) return;
      seenIds.add(layer.id);
      layers.push(layer);
    });
    if (!layers.length) return null;
    layers.sort((a, b) => a.z - b.z || a.id.localeCompare(b.id, "zh-CN"));
    return {
      id: trimName(raw.id) || newResourceId("bg"),
      name,
      layers,
      note: trimName(raw.note),
      groupId: normalizeGroupId(raw.groupId),
    };
  }

  function normalizeSprite(raw) {
    if (!raw || typeof raw !== "object") return null;
    const character = trimName(raw.character);
    const expression = trimName(raw.expression);
    const file = normalizeFilePath(raw.file);
    if (!character || !expression || !file) return null;
    return {
      id: trimName(raw.id) || newResourceId("sp"),
      character,
      expression,
      file,
      note: trimName(raw.note),
      groupId: normalizeGroupId(raw.groupId),
    };
  }

  function normalizeImage(raw) {
    if (!raw || typeof raw !== "object") return null;
    const name = trimName(raw.name);
    const file = normalizeFilePath(raw.file);
    if (!name || !file) return null;
    return {
      id: trimName(raw.id) || newResourceId("img"),
      name,
      file,
      note: trimName(raw.note),
      groupId: normalizeGroupId(raw.groupId),
    };
  }

  function normalizeAudio(raw) {
    if (!raw || typeof raw !== "object") return null;
    const name = trimName(raw.name);
    const kind = trimName(raw.kind);
    const file = normalizeFilePath(raw.file);
    if (!name || !file) return null;
    if (!AUDIO_KINDS[kind]) return null;
    const loop =
      raw.loop === undefined || raw.loop === null
        ? kind === "bgm"
        : raw.loop === true || raw.loop === "true" || raw.loop === 1 || raw.loop === "1";
    return {
      id: trimName(raw.id) || newResourceId("aud"),
      name,
      kind,
      file,
      loop,
      note: trimName(raw.note),
      groupId: normalizeGroupId(raw.groupId),
    };
  }

  function normalizeVideo(raw) {
    if (!raw || typeof raw !== "object") return null;
    const name = trimName(raw.name);
    const file = normalizeFilePath(raw.file);
    if (!name || !file) return null;
    const loop =
      raw.loop === true || raw.loop === "true" || raw.loop === 1 || raw.loop === "1";
    return {
      id: trimName(raw.id) || newResourceId("vid"),
      name,
      file,
      loop,
      note: trimName(raw.note),
      groupId: normalizeGroupId(raw.groupId),
    };
  }

  function normalizeRegistry(raw) {
    if (raw == null) return defaultRegistry();
    if (typeof raw !== "object") {
      throw new Error("resources.json 格式无效");
    }
    if (Number(raw.version) !== RESOURCE_VERSION) {
      throw new Error(`不支持的资源表版本: ${raw.version ?? "无"}`);
    }

    const sprites = [];
    const spineCharacters = normalizeSpineCharactersList(raw.spineCharacters);
    const dragonBonesCharacters = normalizeDragonBonesCharactersList(raw.dragonBonesCharacters);
    const images = [];
    const videos = [];
    const audio = [];
    const backgroundGroups = [];
    const seenSprite = new Set();
    const seenImage = new Set();
    const seenVideo = new Set();
    const seenAudio = new Set();
    const seenBgGroup = new Set();

    for (const item of Array.isArray(raw.sprites) ? raw.sprites : []) {
      const sp = normalizeSprite(item);
      if (!sp) continue;
      const key = `${sp.character}\0${sp.expression}`;
      if (seenSprite.has(key)) continue;
      seenSprite.add(key);
      sprites.push(sp);
    }

    for (const item of Array.isArray(raw.images) ? raw.images : []) {
      const img = normalizeImage(item);
      if (!img || seenImage.has(img.name)) continue;
      seenImage.add(img.name);
      images.push(img);
    }

    for (const item of Array.isArray(raw.videos) ? raw.videos : []) {
      const vid = normalizeVideo(item);
      if (!vid || seenVideo.has(vid.name)) continue;
      seenVideo.add(vid.name);
      videos.push(vid);
    }

    for (const item of Array.isArray(raw.audio) ? raw.audio : []) {
      const aud = normalizeAudio(item);
      if (!aud) continue;
      const key = `${aud.kind}\0${aud.name}`;
      if (seenAudio.has(key)) continue;
      seenAudio.add(key);
      audio.push(aud);
    }

    for (const item of Array.isArray(raw.backgroundGroups) ? raw.backgroundGroups : []) {
      const group = normalizeBackgroundGroup(item);
      if (!group || seenBgGroup.has(group.name)) continue;
      seenBgGroup.add(group.name);
      backgroundGroups.push(group);
    }

    sprites.sort((a, b) => {
      const c = a.character.localeCompare(b.character, "zh-CN");
      return c !== 0 ? c : a.expression.localeCompare(b.expression, "zh-CN");
    });
    images.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
    videos.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
    audio.sort((a, b) => {
      const k = a.kind.localeCompare(b.kind);
      return k !== 0 ? k : a.name.localeCompare(b.name, "zh-CN");
    });
    backgroundGroups.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));

    const resourceGroups = normalizeResourceGroups(raw.resourceGroups);
    const tabGroups = (tab) => resourceGroups[tab] || [];

    for (const sp of sprites) {
      sp.groupId = sanitizeItemGroupId(sp.groupId, tabGroups("sprite"));
    }
    for (const img of images) {
      img.groupId = sanitizeItemGroupId(img.groupId, tabGroups("image"));
    }
    for (const vid of videos) {
      vid.groupId = sanitizeItemGroupId(vid.groupId, tabGroups("video"));
    }
    for (const aud of audio) {
      const tab = aud.kind === "bgm" ? "bgm" : aud.kind === "se" ? "se" : "voice";
      aud.groupId = sanitizeItemGroupId(aud.groupId, tabGroups(tab));
    }
    for (const bg of backgroundGroups) {
      bg.groupId = sanitizeItemGroupId(bg.groupId, tabGroups("bgGroup"));
    }
    for (const spine of spineCharacters) {
      spine.groupId = sanitizeItemGroupId(spine.groupId, tabGroups("spine"));
    }
    for (const db of dragonBonesCharacters) {
      db.groupId = sanitizeItemGroupId(db.groupId, tabGroups("dragonBones"));
    }

    return {
      version: RESOURCE_VERSION,
      sprites,
      spineCharacters,
      dragonBonesCharacters,
      images,
      videos,
      audio,
      backgroundGroups,
      resourceGroups,
    };
  }

  /** 规范化 spineCharacters；优先使用 SpineCore，Node 侧可 require */
  function normalizeSpineCharactersList(list) {
    if (typeof SpineCore !== "undefined" && SpineCore.normalizeSpineCharacters) {
      return SpineCore.normalizeSpineCharacters(list);
    }
    if (typeof module === "object" && module.exports) {
      try {
        const core = require("./spine-core.js");
        return core.normalizeSpineCharacters(list);
      } catch (_err) {
        return [];
      }
    }
    return [];
  }

  function resolveSpineVisual(registry, character, expression) {
    if (typeof SpineCore !== "undefined" && SpineCore.resolveSpineExpression) {
      return SpineCore.resolveSpineExpression(registry, character, expression);
    }
    if (typeof module === "object" && module.exports) {
      try {
        const core = require("./spine-core.js");
        return core.resolveSpineExpression(registry, character, expression);
      } catch (_err) {
        return null;
      }
    }
    return null;
  }

  /** 规范化 dragonBonesCharacters */
  function normalizeDragonBonesCharactersList(list) {
    if (typeof DragonBonesCore !== "undefined" && DragonBonesCore.normalizeDragonBonesCharacters) {
      return DragonBonesCore.normalizeDragonBonesCharacters(list);
    }
    if (typeof module === "object" && module.exports) {
      try {
        const core = require("./dragonbones-core.js");
        return core.normalizeDragonBonesCharacters(list);
      } catch (_err) {
        return [];
      }
    }
    return [];
  }

  function resolveDragonBonesVisual(registry, character, expression) {
    if (typeof DragonBonesCore !== "undefined" && DragonBonesCore.resolveDragonBonesExpression) {
      return DragonBonesCore.resolveDragonBonesExpression(registry, character, expression);
    }
    if (typeof module === "object" && module.exports) {
      try {
        const core = require("./dragonbones-core.js");
        return core.resolveDragonBonesExpression(registry, character, expression);
      } catch (_err) {
        return null;
      }
    }
    return null;
  }

  function normalizeSkeletalBackendValue(value) {
    if (typeof SkeletalBackend !== "undefined" && SkeletalBackend.normalizeSkeletalBackend) {
      return SkeletalBackend.normalizeSkeletalBackend(value);
    }
    if (typeof module === "object" && module.exports) {
      try {
        return require("./skeletal-backend.js").normalizeSkeletalBackend(value);
      } catch (_err) {
        /* fall through */
      }
    }
    const v = trimName(value);
    return v === "spine" || v === "dragonBones" ? v : "dragonBones";
  }

  /**
   * 解析背景组。返回 { name, layers: [{ id, assetName, assetFile, z, depth }] }。
   * 不回退到单张 images[]。
   */
  function resolveBackground(registry, desc) {
    const n = trimName(desc);
    if (!n) return null;
    const reg = normalizeRegistry(registry);
    const group = (reg.backgroundGroups || []).find((g) => g.name === n);
    if (!group) return null;
    const layers = [];
    for (const layer of group.layers) {
      const img = reg.images.find((item) => item.name === layer.assetName);
      if (!img) continue;
      layers.push({
        id: layer.id,
        assetName: layer.assetName,
        assetFile: img.file,
        z: layer.z,
        depth: layer.depth,
      });
    }
    if (!layers.length) return null;
    return {
      id: group.id,
      name: group.name,
      layers,
    };
  }

  function resolveSprite(registry, character, expression, options = {}) {
    const char = trimName(character);
    const expr = trimName(expression);
    if (!char || !expr) return null;
    const reg = normalizeRegistry(registry);
    const item = reg.sprites.find(
      (s) => s.character === char && s.expression === expr,
    );
    if (item) {
      return {
        kind: "static",
        id: item.id,
        character: item.character,
        expression: item.expression,
        file: item.file,
      };
    }
    const backend = normalizeSkeletalBackendValue(
      options.skeletalBackend || options.backend,
    );
    if (backend === "spine") {
      const spineHit = resolveSpineVisual(reg, char, expr);
      if (spineHit) return spineHit;
    } else {
      const dbHit = resolveDragonBonesVisual(reg, char, expr);
      if (dbHit) return dbHit;
    }
    return null;
  }

  function resolveImage(registry, name) {
    const n = trimName(name);
    if (!n) return null;
    const reg = normalizeRegistry(registry);
    const item = reg.images.find((img) => img.name === n);
    if (!item) return null;
    return {
      id: item.id,
      name: item.name,
      file: item.file,
    };
  }

  function resolveAudio(registry, desc, kind) {
    const name = trimName(desc);
    const k = trimName(kind);
    if (!name || !AUDIO_KINDS[k]) return null;
    const reg = normalizeRegistry(registry);
    const item = reg.audio.find((a) => a.kind === k && a.name === name);
    if (!item) return null;
    return {
      id: item.id,
      name: item.name,
      kind: item.kind,
      file: item.file,
      loop: item.loop,
    };
  }

  function resolveVideo(registry, name) {
    const n = trimName(name);
    if (!n) return null;
    const reg = normalizeRegistry(registry);
    const item = reg.videos.find((v) => v.name === n);
    if (!item) return null;
    return {
      id: item.id,
      name: item.name,
      file: item.file,
      loop: item.loop,
    };
  }

  function listBackgroundNames(registry) {
    return normalizeRegistry(registry).backgroundGroups.map((g) => g.name);
  }

  function listBackgroundGroups(registry) {
    return normalizeRegistry(registry).backgroundGroups.map((g) => ({
      id: g.id,
      name: g.name,
      layers: g.layers.map((l) => ({ ...l })),
      note: g.note,
    }));
  }

  function listSpritePairs(registry) {
    return normalizeRegistry(registry).sprites.map((s) => ({
      character: s.character,
      expression: s.expression,
    }));
  }

  function listImageNames(registry) {
    return normalizeRegistry(registry).images.map((img) => img.name);
  }

  function listVideoNames(registry) {
    return normalizeRegistry(registry).videos.map((v) => v.name);
  }

  function listAudioNames(registry, kind) {
    const k = trimName(kind);
    return normalizeRegistry(registry)
      .audio.filter((a) => !k || a.kind === k)
      .map((a) => a.name);
  }

  function walkCommands(steps, visitor) {
    function walk(stepList) {
      for (const step of stepList || []) {
        for (const cmd of step.commands || []) {
          visitor(cmd);
          if (cmd.type === "choice" && Array.isArray(cmd.options)) {
            for (const opt of cmd.options) walk(opt.steps || []);
          }
          if (cmd.type === "ifBlock" && Array.isArray(cmd.branches)) {
            for (const branch of cmd.branches) walk(branch.steps || []);
          }
          if (cmd.type === "loopBlock" && Array.isArray(cmd.steps)) {
            walk(cmd.steps || []);
          }
        }
      }
    }
    walk(steps);
  }

  function collectResourceRefs(steps) {
    const refs = {
      sprites: new Set(),
      images: new Set(),
      backgroundGroups: new Set(),
      bgm: new Set(),
      se: new Set(),
      voice: new Set(),
      videos: new Set(),
    };

    walkCommands(steps, (cmd) => {
      if (cmd.type === "bg" && cmd.desc) refs.backgroundGroups.add(trimName(cmd.desc));
      if (cmd.type === "imageShow" && cmd.desc) refs.images.add(trimName(cmd.desc));
      if (cmd.type === "video" && cmd.desc) refs.videos.add(trimName(cmd.desc));
      if (cmd.type === "say" && cmd.voice) refs.voice.add(trimName(cmd.voice));
      if (
        (cmd.type === "spriteShow" || cmd.type === "spriteChange") &&
        cmd.char &&
        cmd.expr
      ) {
        refs.sprites.add(`${trimName(cmd.char)}\0${trimName(cmd.expr)}`);
      }
      if (cmd.type === "bgm" && cmd.desc) refs.bgm.add(trimName(cmd.desc));
      if (cmd.type === "se" && cmd.desc) refs.se.add(trimName(cmd.desc));
    });

    return {
      sprites: [...refs.sprites].map((k) => {
        const [character, expression] = k.split("\0");
        return { character, expression };
      }),
      images: [...refs.images],
      backgroundGroups: [...refs.backgroundGroups],
      bgm: [...refs.bgm],
      se: [...refs.se],
      voice: [...refs.voice],
      videos: [...refs.videos],
    };
  }

  function applyAssetFields(cmd, registry, options = {}) {
    const out = { ...cmd };
    const warnings = [];

    if (cmd.type === "bg") {
      delete out.assetFile;
      delete out.layers;
      const hit = resolveBackground(registry, cmd.desc);
      if (hit) {
        out.layers = hit.layers.map((l) => ({ ...l }));
        // 转场兼容：保留首层文件作单图快照回退
        out.assetFile = hit.layers[0]?.assetFile || "";
      } else if (trimName(cmd.desc)) {
        warnings.push({
          kind: "backgroundGroup",
          ref: cmd.desc,
          line: cmd.line ?? null,
          message: `未找到背景组「${cmd.desc}」`,
        });
      }
    }

    if (cmd.type === "imageShow") {
      const hit = resolveImage(registry, cmd.desc);
      if (hit) out.assetFile = hit.file;
      else if (trimName(cmd.desc)) {
        warnings.push({
          kind: "image",
          ref: cmd.desc,
          line: cmd.line ?? null,
          message: `未找到图片资源「${cmd.desc}」`,
        });
      }
    }

    if (cmd.type === "spriteShow" || cmd.type === "spriteChange") {
      const hit = resolveSprite(registry, cmd.char, cmd.expr, options);
      if (hit?.kind === "spine") {
        out.spine = { ...hit };
      } else if (hit?.kind === "dragonBones") {
        out.dragonBones = { ...hit };
      } else if (hit?.file) {
        out.assetFile = hit.file;
      } else if (trimName(cmd.char) && trimName(cmd.expr)) {
        warnings.push({
          kind: "sprite",
          ref: `${cmd.char} / ${cmd.expr}`,
          line: cmd.line ?? null,
          message: `未找到立绘资源「${cmd.char}」表情「${cmd.expr}」`,
        });
      }
    }

    if (cmd.type === "bgm") {
      const hit = resolveAudio(registry, cmd.desc, "bgm");
      if (hit) {
        out.assetFile = hit.file;
        out.loop = hit.loop;
      } else if (trimName(cmd.desc)) {
        warnings.push({
          kind: "bgm",
          ref: cmd.desc,
          line: cmd.line ?? null,
          message: `未找到 BGM 资源「${cmd.desc}」`,
        });
      }
    }

    if (cmd.type === "se") {
      const hit = resolveAudio(registry, cmd.desc, "se");
      if (hit) {
        out.assetFile = hit.file;
        out.loop = hit.loop;
      } else if (trimName(cmd.desc)) {
        warnings.push({
          kind: "se",
          ref: cmd.desc,
          line: cmd.line ?? null,
          message: `未找到音效资源「${cmd.desc}」`,
        });
      }
    }

    if (cmd.type === "say") {
      if (cmd.voice) {
        const hit = resolveAudio(registry, cmd.voice, "voice");
        if (hit) {
          out.voiceFile = hit.file;
          out.voiceLoop = hit.loop;
        } else if (trimName(cmd.voice)) {
          warnings.push({
            kind: "voice",
            ref: cmd.voice,
            line: cmd.line ?? null,
            message: `未找到语音资源「${cmd.voice}」`,
          });
        }
      }
    }

    if (cmd.type === "video") {
      const hit = resolveVideo(registry, cmd.desc);
      if (hit) {
        out.assetFile = hit.file;
        out.loop = out.loop ?? hit.loop;
      } else if (trimName(cmd.desc)) {
        warnings.push({
          kind: "video",
          ref: cmd.desc,
          line: cmd.line ?? null,
          message: `未找到视频资源「${cmd.desc}」`,
        });
      }
    }

    return { cmd: out, warnings };
  }

  function enrichCommands(commands, registry, options = {}) {
    const warnings = [];
    const next = (commands || []).map((cmd) => {
      const { cmd: enriched, warnings: w } = applyAssetFields(cmd, registry, options);
      warnings.push(...w);

      if (cmd.type === "choice" && Array.isArray(cmd.options)) {
        enriched.options = cmd.options.map((opt) => {
          const nested = enrichSteps(opt.steps || [], registry, options);
          warnings.push(...nested.warnings);
          return { ...opt, steps: nested.steps };
        });
      }

      if (cmd.type === "ifBlock" && Array.isArray(cmd.branches)) {
        enriched.branches = cmd.branches.map((branch) => {
          const nested = enrichSteps(branch.steps || [], registry, options);
          warnings.push(...nested.warnings);
          return { ...branch, steps: nested.steps };
        });
      }

      if (cmd.type === "loopBlock" && Array.isArray(cmd.steps)) {
        const nested = enrichSteps(cmd.steps, registry, options);
        warnings.push(...nested.warnings);
        enriched.steps = nested.steps;
      }

      return enriched;
    });
    return { commands: next, warnings };
  }

  function enrichSteps(steps, registry, options = {}) {
    const warnings = [];
    const nextSteps = (steps || []).map((step) => {
      const { commands, warnings: w } = enrichCommands(step.commands, registry, options);
      warnings.push(...w);
      return { ...step, commands };
    });
    return { steps: nextSteps, warnings };
  }

  /** 编译后处理：为视觉/音频命令写入 assetFile（保留原 desc/char/expr） */
  function resolveAssetsInScript(script, registry, options = {}) {
    if (!script || !Array.isArray(script.steps)) {
      return { script, warnings: [] };
    }
    const opts = options && typeof options === "object" ? options : {};
    const { steps, warnings } = enrichSteps(script.steps, registry, opts);
    return {
      script: { ...script, steps },
      warnings,
    };
  }

  function validateRefs(registry, steps) {
    const refs = collectResourceRefs(steps);
    const reg = normalizeRegistry(registry);
    const missing = [];

    for (const pair of refs.sprites) {
      if (
        !reg.sprites.some(
          (s) => s.character === pair.character && s.expression === pair.expression,
        )
      ) {
        missing.push({
          kind: "sprite",
          ref: `${pair.character} / ${pair.expression}`,
        });
      }
    }
    for (const name of refs.images) {
      if (!reg.images.some((img) => img.name === name)) {
        missing.push({ kind: "image", ref: name });
      }
    }
    for (const name of refs.backgroundGroups || []) {
      const group = (reg.backgroundGroups || []).find((g) => g.name === name);
      if (!group) {
        missing.push({ kind: "backgroundGroup", ref: name });
        continue;
      }
      for (const layer of group.layers) {
        if (!reg.images.some((img) => img.name === layer.assetName)) {
          missing.push({
            kind: "backgroundGroupLayer",
            ref: `${name} / ${layer.id} → ${layer.assetName}`,
          });
        }
      }
    }
    for (const name of refs.bgm) {
      if (!reg.audio.some((a) => a.kind === "bgm" && a.name === name)) {
        missing.push({ kind: "bgm", ref: name });
      }
    }
    for (const name of refs.se) {
      if (!reg.audio.some((a) => a.kind === "se" && a.name === name)) {
        missing.push({ kind: "se", ref: name });
      }
    }
    for (const name of refs.voice) {
      if (!reg.audio.some((a) => a.kind === "voice" && a.name === name)) {
        missing.push({ kind: "voice", ref: name });
      }
    }
    for (const name of refs.videos) {
      if (!reg.videos.some((v) => v.name === name)) {
        missing.push({ kind: "video", ref: name });
      }
    }

    return missing;
  }

  function upsertBackgroundGroup(registry, entry) {
    const reg = normalizeRegistry(registry);
    const normalized = normalizeBackgroundGroup(entry);
    if (!normalized) throw new Error("背景组无效：需要名称与至少一层平面");
    const idx = reg.backgroundGroups.findIndex(
      (g) => g.name === normalized.name || (normalized.id && g.id === normalized.id),
    );
    if (idx >= 0) {
      normalized.id = reg.backgroundGroups[idx].id;
      normalized.groupId = normalized.groupId || reg.backgroundGroups[idx].groupId || "";
      reg.backgroundGroups[idx] = normalized;
    } else {
      reg.backgroundGroups.push(normalized);
    }
    reg.backgroundGroups.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
    return { registry: reg, group: normalized };
  }

  function removeBackgroundGroup(registry, idOrName) {
    const reg = normalizeRegistry(registry);
    const key = trimName(idOrName);
    const idx = reg.backgroundGroups.findIndex((g) => g.id === key || g.name === key);
    if (idx < 0) return { registry: reg, removed: null };
    const removed = reg.backgroundGroups.splice(idx, 1)[0];
    return { registry: reg, removed };
  }

  function getResourceGroups(registry, tab) {
    const reg = normalizeRegistry(registry);
    const key = trimName(tab);
    return [...(reg.resourceGroups?.[key] || [])];
  }

  function getRegistryItemsForTab(registry, tab) {
    const reg = normalizeRegistry(registry);
    return listRegistryItemsForTab(reg, tab);
  }

  function listRegistryItemsForTab(reg, tab) {
    const key = trimName(tab);
    if (key === "sprite") return reg.sprites;
    if (key === "spine") return reg.spineCharacters || [];
    if (key === "dragonBones") return reg.dragonBonesCharacters || [];
    if (key === "image") return reg.images;
    if (key === "bgGroup") return reg.backgroundGroups || [];
    if (key === "video") return reg.videos || [];
    if (key === "bgm") return reg.audio.filter((a) => a.kind === "bgm");
    if (key === "se") return reg.audio.filter((a) => a.kind === "se");
    if (key === "voice") return reg.audio.filter((a) => a.kind === "voice");
    return [];
  }

  function findRegistryItemInTab(reg, tab, itemId) {
    const id = trimName(itemId);
    if (!id) return null;
    const key = trimName(tab);
    if (key === "bgm" || key === "se" || key === "voice") {
      return reg.audio.find((row) => row.id === id && row.kind === key) || null;
    }
    return listRegistryItemsForTab(reg, key).find((row) => row.id === id) || null;
  }

  function forEachRegistryItemInTab(reg, tab, fn) {
    const key = trimName(tab);
    if (key === "bgm" || key === "se" || key === "voice") {
      for (const row of reg.audio) {
        if (row.kind === key) fn(row);
      }
      return;
    }
    for (const row of listRegistryItemsForTab(reg, key)) fn(row);
  }

  function buildResourceGroupTree(groups) {
    const byParent = new Map();
    for (const group of groups || []) {
      const parentKey = group.parentId || "";
      if (!byParent.has(parentKey)) byParent.set(parentKey, []);
      byParent.get(parentKey).push(group);
    }
    const out = [];
    function walk(parentId, depth) {
      const nodes = byParent.get(parentId || "") || [];
      nodes.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
      for (const group of nodes) {
        out.push({ group, depth });
        walk(group.id, depth + 1);
      }
    }
    walk("", 0);
    return out;
  }

  function addResourceGroup(registry, tab, opts) {
    const reg = normalizeRegistry(registry);
    const key = trimName(tab);
    if (!RESOURCE_GROUP_TABS.includes(key)) throw new Error("无效分组类型");
    const options = opts && typeof opts === "object" ? opts : {};
    const name = trimName(options.name);
    if (!name) throw new Error("分组名称不能为空");
    const groups = [...(reg.resourceGroups[key] || [])];
    let parentId = normalizeGroupId(options.parentId);
    if (parentId && !groups.some((g) => g.id === parentId)) parentId = "";
    const group = normalizeResourceGroup({ name, parentId });
    if (!group) throw new Error("分组无效");
    groups.push(group);
    reg.resourceGroups[key] = groups;
    return { registry: normalizeRegistry(reg), group };
  }

  function renameResourceGroup(registry, tab, groupId, name) {
    const reg = normalizeRegistry(registry);
    const key = trimName(tab);
    const id = trimName(groupId);
    const nextName = trimName(name);
    if (!id || !nextName) throw new Error("分组名称不能为空");
    const groups = reg.resourceGroups[key] || [];
    const group = groups.find((g) => g.id === id);
    if (!group) throw new Error("分组不存在");
    group.name = nextName;
    reg.resourceGroups[key] = groups;
    return normalizeRegistry(reg);
  }

  function deleteResourceGroup(registry, tab, groupId) {
    const reg = normalizeRegistry(registry);
    const key = trimName(tab);
    const id = trimName(groupId);
    if (!id) throw new Error("无效分组");
    const groups = [...(reg.resourceGroups[key] || [])];
    const target = groups.find((g) => g.id === id);
    if (!target) throw new Error("分组不存在");
    const parentId = target.parentId || "";
    const remaining = groups.filter((g) => g.id !== id);
    for (const group of remaining) {
      if (group.parentId === id) group.parentId = parentId;
    }
    reg.resourceGroups[key] = remaining;
    const validIds = new Set(remaining.map((g) => g.id));
    forEachRegistryItemInTab(reg, key, (item) => {
      if (item.groupId === id) item.groupId = parentId;
      else if (item.groupId && !validIds.has(item.groupId)) item.groupId = "";
    });
    return normalizeRegistry(reg);
  }

  function setResourceItemGroupId(registry, tab, itemId, groupId) {
    const reg = normalizeRegistry(registry);
    const key = trimName(tab);
    const id = trimName(itemId);
    if (!id) throw new Error("无效资源");
    let nextGroupId = normalizeGroupId(groupId);
    const groups = reg.resourceGroups[key] || [];
    if (nextGroupId && !groups.some((g) => g.id === nextGroupId)) {
      nextGroupId = "";
    }
    const item = findRegistryItemInTab(reg, key, id);
    if (!item) throw new Error("资源不存在");
    item.groupId = nextGroupId;
    return normalizeRegistry(reg);
  }

  function guessAssetSubdir(kind, fileName) {
    const ext = String(fileName || "")
      .toLowerCase()
      .replace(/^.*(\.[^.]+)$/, "$1");
    if (IMAGE_EXTS.has(ext)) {
      if (kind === "sprite") return ASSET_DIRS.sprite;
      return ASSET_DIRS.img;
    }
    if (VIDEO_EXTS.has(ext)) {
      return ASSET_DIRS.video;
    }
    if (AUDIO_EXTS.has(ext)) {
      if (kind === "se") return ASSET_DIRS.se;
      if (kind === "voice") return ASSET_DIRS.voice;
      return ASSET_DIRS.bgm;
    }
    return null;
  }

  return {
    RESOURCE_VERSION,
    ASSET_DIRS,
    AUDIO_KINDS,
    IMAGE_EXTS,
    AUDIO_EXTS,
    VIDEO_EXTS,
    newResourceId,
    defaultRegistry,
    normalizeRegistry,
    normalizeSprite,
    normalizeImage,
    normalizeAudio,
    normalizeVideo,
    normalizeBackgroundGroup,
    normalizeBgGroupLayer,
    upsertBackgroundGroup,
    removeBackgroundGroup,
    RESOURCE_GROUP_TABS,
    normalizeResourceGroups,
    getResourceGroups,
    getRegistryItemsForTab,
    buildResourceGroupTree,
    addResourceGroup,
    renameResourceGroup,
    deleteResourceGroup,
    setResourceItemGroupId,
    normalizeFilePath,
    resolveBackground,
    resolveSprite,
    resolveSpineVisual,
    listSpineCharacters(registry) {
      const reg = normalizeRegistry(registry);
      if (typeof SpineCore !== "undefined" && SpineCore.listSpineCharacters) {
        return SpineCore.listSpineCharacters(reg);
      }
      return (reg.spineCharacters || []).map((item) => ({
        character: item.character,
        expressionCount: Object.keys(item.expressions || {}).length,
      }));
    },
    resolveImage,
    resolveAudio,
    resolveVideo,
    listBackgroundNames,
    listBackgroundGroups,
    listSpritePairs,
    listImageNames,
    listVideoNames,
    listAudioNames,
    collectResourceRefs,
    resolveAssetsInScript,
    validateRefs,
    guessAssetSubdir,
  };
});
