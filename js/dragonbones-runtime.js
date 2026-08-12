/**
 * DragonBones 运行时封装 — 立绘槽位内 Pixi + DragonBones 单实例播放
 *
 * 依赖（须先于本文件加载）：
 *   js/vendor/dragonbones/pixi.min.js（全局 PIXI）
 *   js/vendor/dragonbones/dragonBones.min.js（全局 dragonBones）
 *
 * Manager API 对齐 SpineRuntime.createManager：
 *   show(char, container, config)
 *   setAnimation(char, animation, loop, mixDuration)
 *   hide(char)
 *   disposeAll()
 */
(function (root, factory) {
  const api = factory(root.DragonBonesCore);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.DragonBonesRuntime = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (maybeCore) {
  "use strict";

  const DragonBonesCore =
    maybeCore ||
    (typeof module === "object" && module.exports ? require("./dragonbones-core.js") : null);

  function isRuntimeAvailable() {
    return (
      typeof PIXI !== "undefined" &&
      typeof dragonBones !== "undefined" &&
      dragonBones.PixiFactory
    );
  }

  function loadSkeletonData(url) {
    const lower = String(url || "").toLowerCase();
    if (lower.endsWith(".dbbin")) {
      return fetch(url).then((res) => {
        if (!res.ok) throw new Error(`Failed to load ${url}`);
        return res.arrayBuffer();
      });
    }
    return fetch(url).then((res) => {
      if (!res.ok) throw new Error(`Failed to load ${url}`);
      return res.json();
    });
  }

  function loadTexture(url) {
    return new Promise((resolve, reject) => {
      const texture = PIXI.Texture.from(url);
      if (texture.baseTexture.valid) {
        resolve(texture);
        return;
      }
      const onLoad = () => {
        cleanup();
        resolve(texture);
      };
      const onError = () => {
        cleanup();
        reject(new Error(`Failed to load texture ${url}`));
      };
      const cleanup = () => {
        texture.baseTexture.off("loaded", onLoad);
        texture.baseTexture.off("error", onError);
      };
      texture.baseTexture.once("loaded", onLoad);
      texture.baseTexture.once("error", onError);
    });
  }

  function createHost({ container }) {
    let app = null;
    let armatureDisplay = null;
    let ready = false;
    let disposed = false;
    let pendingAnimation = null;
    let loadedKey = "";
    let dbDataName = "";
    let texDataName = "";

    function ensureApp() {
      const w = Math.max(1, container.clientWidth || 1);
      const h = Math.max(1, container.clientHeight || 1);
      if (!app) {
        app = new PIXI.Application({
          width: w,
          height: h,
          transparent: true,
          antialias: true,
          resolution: Math.min(window.devicePixelRatio || 1, 2),
          autoDensity: true,
        });
        app.view.className = "sprite-dragonbones-canvas";
        app.view.style.position = "absolute";
        app.view.style.inset = "0";
        app.view.style.width = "100%";
        app.view.style.height = "100%";
        app.view.style.pointerEvents = "none";
        container.appendChild(app.view);
        container.classList.add("sprite-dragonbones-slot");
      } else if (app.renderer.width !== w || app.renderer.height !== h) {
        app.renderer.resize(w, h);
      }
      return app;
    }

    function clearStage() {
      if (!app) return;
      while (app.stage.children.length) {
        const child = app.stage.removeChildAt(0);
        if (child && typeof child.destroy === "function") {
          child.destroy({ children: true });
        }
      }
      armatureDisplay = null;
    }

    function removeFactoryData() {
      if (!isRuntimeAvailable()) return;
      const factory = dragonBones.PixiFactory.factory;
      if (dbDataName) {
        try {
          factory.removeDragonBonesData(dbDataName, true);
        } catch {
          /* ignore */
        }
        dbDataName = "";
      }
      if (texDataName) {
        try {
          factory.removeTextureAtlasData(texDataName, true);
        } catch {
          /* ignore */
        }
        texDataName = "";
      }
    }

    function fitDisplay(display, scaleMul) {
      if (!app || !display) return;
      const bounds = display.getLocalBounds();
      const bw = Math.max(1, bounds.width);
      const bh = Math.max(1, bounds.height);
      const pad = 0.9;
      const fit = Math.min(
        (app.screen.width * pad) / bw,
        (app.screen.height * pad) / bh,
      );
      const scale = fit * (Number.isFinite(scaleMul) && scaleMul > 0 ? scaleMul : 1);
      display.scale.set(scale);
      display.x = app.screen.width / 2 - (bounds.x + bounds.width / 2) * scale;
      display.y = app.screen.height / 2 - (bounds.y + bounds.height / 2) * scale;
    }

    function applyPendingAnimation() {
      if (!ready || !armatureDisplay || !pendingAnimation) return;
      const { animation, loop } = pendingAnimation;
      pendingAnimation = null;
      if (!animation) return;
      const playTimes = loop === false ? 1 : 0;
      armatureDisplay.animation.play(animation, playTimes);
    }

    function load(config) {
      disposed = false;
      ready = false;
      pendingAnimation = {
        animation: config.animation,
        loop: config.loop,
      };

      const skeletonPath = String(config.skeleton || "").trim();
      const textureJsonPath = String(config.textureJson || "").trim();
      const textureImagePath = String(config.textureImage || "").trim();
      if (!skeletonPath || !textureJsonPath || !textureImagePath) {
        console.error("[DragonBonesRuntime] missing skeleton/texture paths");
        return;
      }

      const assetKey = `${skeletonPath}|${textureJsonPath}|${textureImagePath}|${config.armature || ""}`;
      ensureApp();

      if (assetKey === loadedKey && armatureDisplay) {
        ready = true;
        applyPendingAnimation();
        return;
      }

      clearStage();
      removeFactoryData();
      loadedKey = "";

      const loadId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      Promise.all([
        loadSkeletonData(skeletonPath),
        fetch(textureJsonPath).then((res) => {
          if (!res.ok) throw new Error(`Failed to load ${textureJsonPath}`);
          return res.json();
        }),
        loadTexture(textureImagePath),
      ])
        .then(([skelData, texJson, texture]) => {
          if (disposed) return;
          const factory = dragonBones.PixiFactory.factory;
          dbDataName = `db_${loadId}`;
          texDataName = `tex_${loadId}`;
          const dragonBonesData = factory.parseDragonBonesData(skelData, dbDataName);
          factory.parseTextureAtlasData(texJson, texture, texDataName);

          const armatureName =
            String(config.armature || "").trim() ||
            (dragonBonesData && dragonBonesData.armatureNames && dragonBonesData.armatureNames[0]) ||
            "";
          if (!armatureName) throw new Error("No armature in DragonBones data");

          const display = factory.buildArmatureDisplay(armatureName, dbDataName);
          if (!display) throw new Error(`buildArmatureDisplay failed: ${armatureName}`);

          armatureDisplay = display;
          app.stage.addChild(display);
          fitDisplay(display, config.scale);
          loadedKey = assetKey;
          ready = true;
          applyPendingAnimation();
        })
        .catch((err) => {
          console.error("[DragonBonesRuntime] load failed:", err);
          ready = false;
        });
    }

    return {
      isReady: () => ready && !disposed,
      load,
      setAnimation(animation, loop) {
        if (!animation) return;
        if (!ready || !armatureDisplay) {
          pendingAnimation = { animation, loop };
          return;
        }
        const playTimes = loop === false ? 1 : 0;
        armatureDisplay.animation.play(animation, playTimes);
      },
      dispose() {
        disposed = true;
        ready = false;
        pendingAnimation = null;
        loadedKey = "";
        clearStage();
        removeFactoryData();
        if (app) {
          try {
            app.destroy(true, { children: true, texture: false, baseTexture: false });
          } catch {
            /* ignore */
          }
          app = null;
        }
        container.classList.remove("sprite-dragonbones-slot");
        container.querySelectorAll(".sprite-dragonbones-canvas, .sprite-dragonbones-stub").forEach((n) => {
          n.remove();
        });
      },
    };
  }

  function createManager() {
    const hosts = new Map();

    function show(char, container, config) {
      const key = String(char || "").trim();
      if (!key || !container || !config) return;
      if (!isRuntimeAvailable()) {
        console.warn("[DragonBonesRuntime] PIXI / dragonBones vendor not loaded");
        return;
      }
      let entry = hosts.get(key);
      if (!entry) {
        entry = { host: createHost({ container }) };
        hosts.set(key, entry);
      }
      entry.host.load({
        skeleton: config.skeleton,
        textureJson: config.textureJson,
        textureImage: config.textureImage,
        armature: config.armature,
        scale: config.scale,
        animation: config.animation,
        loop: config.loop,
      });
    }

    function setAnimation(char, animation, loop) {
      const entry = hosts.get(String(char || "").trim());
      if (!entry) return;
      entry.host.setAnimation(animation, loop);
    }

    function hide(char) {
      const key = String(char || "").trim();
      const entry = hosts.get(key);
      if (!entry) return;
      entry.host.dispose();
      hosts.delete(key);
    }

    function disposeAll() {
      for (const key of [...hosts.keys()]) hide(key);
      hosts.clear();
    }

    return { show, setAnimation, hide, disposeAll };
  }

  return {
    DRAGONBONES_RUNTIME_VERSION: DragonBonesCore?.DRAGONBONES_RUNTIME_VERSION || "5.x",
    isRuntimeAvailable,
    createManager,
  };
});
