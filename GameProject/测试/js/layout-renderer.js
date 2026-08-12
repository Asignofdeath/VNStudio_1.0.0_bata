/**
 * LayoutRenderer — 读取 ui.json 主题与立绘点位的游戏 Renderer
 */
(function (global) {
  "use strict";

  const UICore = global.UICore;
  const GameRenderer = global.GameRenderer;

  if (!UICore || !GameRenderer) return;

  class LayoutRenderer extends GameRenderer {
    constructor(root, uiConfig) {
      super(root);
      this._baseUi = UICore.normalizeUi(uiConfig);
      this._runtimeLayerVisible = {};
      this.ui = UICore.applyToDocument(document, this._buildRuntimeUi());
      this.imageLayer = root.querySelector("#image-layer");
      this.videoLayer = root.querySelector("#video-layer");
      this.spriteLayer = root.querySelector("#sprite-layer");
      this.sprites = {};
      this._slotChars = {};
      this.scriptImages = {};
      this._videoEls = {};
      this._spineManager = typeof SpineRuntime !== "undefined"
        ? SpineRuntime.createManager()
        : null;
      this._dragonBonesManager = typeof DragonBonesRuntime !== "undefined"
        ? DragonBonesRuntime.createManager()
        : null;
      this._renderImageLayers();
      this._renderVideoLayers();
    }

    _getSpineManager() {
      if (!this._spineManager && typeof SpineRuntime !== "undefined") {
        this._spineManager = SpineRuntime.createManager();
      }
      return this._spineManager;
    }

    _getDragonBonesManager() {
      if (!this._dragonBonesManager && typeof DragonBonesRuntime !== "undefined") {
        this._dragonBonesManager = DragonBonesRuntime.createManager();
      }
      return this._dragonBonesManager;
    }

    _clearDragonBonesStub(el) {
      if (!el) return;
      el.querySelectorAll(".sprite-dragonbones-stub, .sprite-dragonbones-canvas").forEach((node) => {
        node.remove();
      });
      el.classList.remove("sprite-dragonbones-slot");
    }

    _skeletalFromCmd(cmd) {
      if (!cmd) return null;
      if (cmd.spine) return { kind: "spine", config: cmd.spine };
      if (cmd.dragonBones) return { kind: "dragonBones", config: cmd.dragonBones };
      return null;
    }

    _applyDragonBonesVisual(el, char, dbConfig) {
      const manager = this._getDragonBonesManager();
      if (!manager || !dbConfig) return;
      const img = el.querySelector(".sprite-image");
      if (img) {
        img.hidden = true;
        img.removeAttribute("src");
      }
      const nameEl = el.querySelector(".sprite-name");
      const exprEl = el.querySelector(".sprite-expr");
      if (nameEl) nameEl.hidden = true;
      if (exprEl) exprEl.hidden = true;
      manager.show(char, el, dbConfig);
    }

    _isSameDragonBonesAsset(a, b) {
      return Boolean(
        a && b
        && a.skeleton === b.skeleton
        && a.textureJson === b.textureJson
        && a.textureImage === b.textureImage
        && (a.armature || "") === (b.armature || ""),
      );
    }

    _applyDragonBonesExpression(char, dbConfig, prev) {
      const manager = this._getDragonBonesManager();
      if (!manager || !dbConfig) return false;
      if (this._isSameDragonBonesAsset(prev, dbConfig)) {
        manager.setAnimation(char, dbConfig.animation, dbConfig.loop, dbConfig.mixDuration);
        return true;
      }
      return false;
    }

    _clearSpineCanvas(el) {
      if (!el) return;
      el.querySelectorAll(".sprite-spine-canvas").forEach((node) => node.remove());
    }

    _applySpineVisual(el, char, spineConfig) {
      const manager = this._getSpineManager();
      if (!manager || !spineConfig) return;
      const img = el.querySelector(".sprite-image");
      if (img) {
        img.hidden = true;
        img.removeAttribute("src");
      }
      const nameEl = el.querySelector(".sprite-name");
      const exprEl = el.querySelector(".sprite-expr");
      if (nameEl) nameEl.hidden = true;
      if (exprEl) exprEl.hidden = true;
      manager.show(char, el, spineConfig);
    }

    /** 同一骨骼资源下仅切换动画，避免重复加载 atlas/skeleton */
    _isSameSpineAsset(a, b) {
      return Boolean(
        a && b
        && a.skeleton === b.skeleton
        && a.atlas === b.atlas,
      );
    }

    _applySpineExpression(char, spineConfig, prevSpine) {
      const manager = this._getSpineManager();
      if (!manager || !spineConfig) return false;
      if (this._isSameSpineAsset(prevSpine, spineConfig)) {
        manager.setAnimation(
          char,
          spineConfig.animation,
          spineConfig.loop,
          spineConfig.mixDuration,
        );
        return true;
      }
      return false;
    }

    _buildRuntimeUi() {
      let cfg = UICore.normalizeUi(this._baseUi);
      for (const [layerId, visible] of Object.entries(this._runtimeLayerVisible)) {
        cfg = UICore.setLayerVisibility(cfg, layerId, visible, "game");
      }
      return cfg;
    }

    _rebuildUiStyles() {
      this.ui = UICore.applyToDocument(document, this._buildRuntimeUi());
    }

    hideGameLayer(layerId) {
      const id = String(layerId || "").trim();
      if (!id) return;
      this._runtimeLayerVisible[id] = false;
      this._rebuildUiStyles();
    }

    showGameLayer(layerId) {
      const id = String(layerId || "").trim();
      if (!id) return;
      this._runtimeLayerVisible[id] = true;
      this._rebuildUiStyles();
    }

    _renderImageLayers() {
      if (!this.imageLayer) return;
      for (const el of [...this.imageLayer.querySelectorAll(".ui-image[data-image-id]")]) {
        el.remove();
      }
      for (const layer of UICore.getImageLayers(this.ui)) {
        if (String(layer.assetName || "").trim()) continue;
        const wrap = document.createElement("div");
        wrap.className = "ui-image";
        wrap.dataset.imageId = layer.id;
        if (layer.file) {
          const img = document.createElement("img");
          img.className = "ui-image__img";
          img.src = layer.file;
          img.alt = layer.name;
          wrap.appendChild(img);
        }
        this.imageLayer.appendChild(wrap);
      }
    }

    showScriptImage(cmd) {
      const name = String(cmd?.desc ?? "").trim();
      const assetFile = String(cmd?.assetFile ?? "").trim();
      if (!this.imageLayer || !name) return;

      if (!this.scriptImages) this.scriptImages = {};
      let el = this.scriptImages[name];
      if (!el) {
        el = document.createElement("div");
        el.className = "ui-image";
        el.dataset.imageAsset = name;
        const img = document.createElement("img");
        img.className = "ui-image__img";
        img.alt = name;
        el.appendChild(img);
        this.imageLayer.appendChild(el);
        this.scriptImages[name] = el;
      }

      const img = el.querySelector(".ui-image__img");
      if (assetFile && img) img.src = assetFile;
      el.hidden = false;
    }

    hideScriptImage(input) {
      const name =
        input && typeof input === "object"
          ? String(input.desc ?? "").trim()
          : String(input ?? "").trim();
      const el = this.scriptImages?.[name];
      if (el) el.hidden = true;
    }

    /** 按 ui.json videoLayers 生成空槽；未播放时一律 hidden，禁止常驻黑底 */
    _renderVideoLayers() {
      if (!this.videoLayer) return;
      for (const el of [...this.videoLayer.querySelectorAll(".ui-video[data-video-id]")]) {
        el.remove();
      }
      this._videoEls = {};
      for (const layer of UICore.getVideoLayers(this.ui)) {
        const wrap = document.createElement("div");
        wrap.className = "ui-video";
        wrap.dataset.videoId = layer.id;
        wrap.hidden = true;
        const video = document.createElement("video");
        video.className = "ui-video__el";
        video.playsInline = true;
        video.preload = "auto";
        video.setAttribute("playsinline", "");
        wrap.appendChild(video);
        this.videoLayer.appendChild(wrap);
        this._videoEls[layer.id] = wrap;
      }
    }

    _ensureVideoWrap(layerId) {
      const id = String(layerId || "").trim() || UICore.getDefaultVideoLayerId(this.ui);
      let wrap = this._videoEls?.[id];
      if (wrap) return wrap;
      if (!this.videoLayer) return null;
      wrap = document.createElement("div");
      wrap.className = "ui-video";
      wrap.dataset.videoId = id;
      wrap.hidden = true;
      const video = document.createElement("video");
      video.className = "ui-video__el";
      video.playsInline = true;
      video.preload = "auto";
      video.setAttribute("playsinline", "");
      wrap.appendChild(video);
      this.videoLayer.appendChild(wrap);
      if (!this._videoEls) this._videoEls = {};
      this._videoEls[id] = wrap;
      return wrap;
    }

    /** 停播并卸掉 src，避免留下黑矩形；keepVisible 仅内部复用 */
    _clearVideoWrap(wrap, { keepVisible = false } = {}) {
      if (!wrap) return;
      const video = wrap.querySelector(".ui-video__el");
      if (video) {
        try {
          video.pause();
        } catch (_) {
          /* ignore */
        }
        video.removeAttribute("src");
        video.load?.();
        video.onended = null;
        video.onerror = null;
        video.onplaying = null;
      }
      if (!keepVisible) wrap.hidden = true;
    }

    /**
     * 在指定视频层播放资源。
     * blocking 且非循环时：播完或失败后收起并 resolve；循环 / 非阻塞：起播后即 resolve，失败仍收起。
     */
    playVideo(cmd) {
      const layerId =
        String(cmd?.layerId ?? "").trim() || UICore.getDefaultVideoLayerId(this.ui);
      const assetFile = String(cmd?.assetFile ?? "").trim();
      const loop = !!cmd?.loop;
      const waitEnd = cmd?.blocking !== false && !loop;
      const wrap = this._ensureVideoWrap(layerId);
      if (!wrap) return Promise.resolve();

      this._clearVideoWrap(wrap, { keepVisible: false });
      const video = wrap.querySelector(".ui-video__el");
      if (!video || !assetFile) {
        this._clearVideoWrap(wrap);
        return Promise.resolve();
      }

      video.loop = loop;
      video.src = assetFile;
      wrap.hidden = false;

      return new Promise((resolve) => {
        let settled = false;
        const cleanupListeners = () => {
          video.removeEventListener("error", onError);
          video.removeEventListener("ended", onEnded);
        };
        const done = (clear) => {
          cleanupListeners();
          if (clear) this._clearVideoWrap(wrap);
          if (!settled) {
            settled = true;
            resolve();
          }
        };
        const onError = () => done(true);
        const onEnded = () => {
          if (waitEnd) done(true);
        };
        video.addEventListener("error", onError);
        video.addEventListener("ended", onEnded);

        const playAttempt = video.play();
        Promise.resolve(playAttempt)
          .then(() => {
            if (!waitEnd) done(false);
          })
          .catch(() => done(true));
      });
    }

    stopVideo(input) {
      const layerId =
        input && typeof input === "object"
          ? String(input.layerId ?? input.desc ?? "").trim()
          : String(input ?? "").trim();
      if (!layerId) {
        for (const wrap of Object.values(this._videoEls || {})) {
          this._clearVideoWrap(wrap);
        }
        return;
      }
      const wrap = this._videoEls?.[layerId] || this._ensureVideoWrap(layerId);
      this._clearVideoWrap(wrap);
    }

    _hideSystemBackgroundImage() {
      if (this._systemBgEl) this._systemBgEl.hidden = true;
    }

    _showSystemBackgroundImage(cmd) {
      const name = String(cmd?.desc ?? "").trim();
      const assetFile = String(cmd?.assetFile ?? "").trim();
      if (!this.imageLayer || !name || !assetFile) {
        this._hideSystemBackgroundImage();
        return;
      }

      const bgId = UICore.SYSTEM_BG_IMAGE_ID;
      let el = this._systemBgEl;
      if (!el) {
        el = this.imageLayer.querySelector(`.ui-image[data-image-id="${bgId}"]`);
      }
      if (!el) {
        el = document.createElement("div");
        el.className = "ui-image";
        el.dataset.imageId = bgId;
        const img = document.createElement("img");
        img.className = "ui-image__img";
        el.appendChild(img);
        this.imageLayer.insertBefore(el, this.imageLayer.firstChild);
      }
      this._systemBgEl = el;
      el.dataset.imageAsset = name;
      const img = el.querySelector(".ui-image__img");
      if (img) {
        img.alt = name;
        img.src = assetFile;
      }
      el.hidden = false;
    }

    setBackground(input) {
      const desc =
        input && typeof input === "object"
          ? String(input.desc ?? "").trim()
          : String(input ?? "").trim();
      const assetFile =
        input && typeof input === "object"
          ? String(input.assetFile ?? "").trim()
          : "";

      if (assetFile) {
        if (this.bgLabel) this.bgLabel.textContent = desc;
        if (this.bgImage) {
          this.bgImage.hidden = true;
          this.bgImage.removeAttribute("src");
          this.bgImage.removeAttribute("data-bg-asset");
        }
        if (this.bgPlaceholder) this.bgPlaceholder.style.background = "#0a0e12";
        this._showSystemBackgroundImage({ desc, assetFile });
        return;
      }

      this._hideSystemBackgroundImage();
      super.setBackground(input);
    }

    _resolveSlotRef(ref) {
      return UICore.resolveSpriteSlot(this.ui, ref || "slot_main");
    }

    _ensureCharEl(char) {
      const existing = this.sprites[char]?.el;
      if (existing) return existing;
      const el = document.createElement("div");
      el.className = "sprite";
      el.dataset.char = char;
      el.innerHTML = '<span class="sprite-name"></span><span class="sprite-expr"></span>';
      this.spriteLayer?.appendChild(el);
      return el;
    }

    _bindSlot(el, slot) {
      el.dataset.slotId = slot.id;
      el.hidden = false;
    }

    _bindAssetLayout(el, char, expr) {
      el.dataset.spriteAsset = UICore.spriteAssetKey(char, expr);
    }

    _evictSlotOccupant(slotId, exceptChar) {
      for (const [char, data] of Object.entries(this.sprites)) {
        if (char === exceptChar) continue;
        if (data.slotId === slotId) this.hideSprite(char);
      }
    }

    _applySpriteVisual(el, char, expr, assetFile, skeletalOrSpine) {
      const slotId = el?.dataset?.slotId;
      const slot = slotId ? UICore.getSpriteSlot(this.ui, slotId) : null;
      const showLabel = slot?.showLabelWhenPlaceholder !== false;
      let skeletal = null;
      if (skeletalOrSpine && skeletalOrSpine.kind && skeletalOrSpine.config) {
        skeletal = skeletalOrSpine;
      } else if (skeletalOrSpine) {
        skeletal = { kind: "spine", config: skeletalOrSpine };
      }
      if (skeletal?.kind === "spine" && skeletal.config) {
        this._getDragonBonesManager()?.hide(char);
        this._clearDragonBonesStub(el);
        this._clearSpineCanvas(el);
        super._applySpriteVisual(el, char, expr, "");
        this._applySpineVisual(el, char, skeletal.config);
        return;
      }
      if (skeletal?.kind === "dragonBones" && skeletal.config) {
        this._getSpineManager()?.hide(char);
        this._clearSpineCanvas(el);
        this._clearDragonBonesStub(el);
        super._applySpriteVisual(el, char, expr, "");
        this._applyDragonBonesVisual(el, char, skeletal.config);
        return;
      }
      this._getSpineManager()?.hide(char);
      this._getDragonBonesManager()?.hide(char);
      this._clearSpineCanvas(el);
      this._clearDragonBonesStub(el);
      super._applySpriteVisual(el, char, expr, assetFile);
      if (!assetFile && !showLabel) {
        const nameEl = el.querySelector(".sprite-name");
        const exprEl = el.querySelector(".sprite-expr");
        if (nameEl) nameEl.hidden = true;
        if (exprEl) exprEl.hidden = true;
      }
    }

    showSprite(char, slotRef, expr, assetFile, skeletalOrSpine) {
      const existing = this.sprites[char];
      const slot = this._resolveSlotRef(slotRef || existing?.slot || existing?.slotId);
      if (!slot) return;

      this._evictSlotOccupant(slot.id, char);

      let skeletal = null;
      if (skeletalOrSpine && skeletalOrSpine.kind && skeletalOrSpine.config) {
        skeletal = skeletalOrSpine;
      } else if (skeletalOrSpine) {
        skeletal = { kind: "spine", config: skeletalOrSpine };
      }

      const el = this._ensureCharEl(char);
      this._bindSlot(el, slot);
      this._bindAssetLayout(el, char, expr);
      el.className = `sprite sprite--${slot.id} is-entering`;
      const file = skeletal ? "" : (assetFile || "");
      this._applySpriteVisual(el, char, expr, file, skeletal);

      this.sprites[char] = {
        slot: slot.id,
        slotId: slot.id,
        expr,
        el,
        assetFile: file,
        spine: skeletal?.kind === "spine" ? { ...skeletal.config } : null,
        dragonBones: skeletal?.kind === "dragonBones" ? { ...skeletal.config } : null,
      };
      this._slotChars[slot.id] = char;

      clearTimeout(el._enterTimer);
      el._enterTimer = setTimeout(() => el.classList.remove("is-entering"), 450);
    }

    showSpriteFromCmd(cmd) {
      const skeletal = this._skeletalFromCmd(cmd);
      this.showSprite(
        cmd.char,
        cmd.slot || cmd.pos,
        cmd.expr,
        cmd.assetFile,
        skeletal,
      );
    }

    changeSpriteFromCmd(cmd) {
      const skeletal = this._skeletalFromCmd(cmd);
      if (skeletal?.kind === "spine") {
        const data = this.sprites[cmd.char];
        if (!data) {
          this.showSpriteFromCmd(cmd);
          return;
        }
        const prevSpine = data.spine;
        data.expr = cmd.expr;
        data.spine = { ...skeletal.config };
        data.dragonBones = null;
        data.assetFile = "";
        this._getDragonBonesManager()?.hide(cmd.char);
        this._clearDragonBonesStub(data.el);
        this._bindAssetLayout(data.el, cmd.char, cmd.expr);
        if (!this._applySpineExpression(cmd.char, data.spine, prevSpine)) {
          this._applySpriteVisual(data.el, cmd.char, cmd.expr, "", skeletal);
        } else {
          const img = data.el.querySelector(".sprite-image");
          if (img) {
            img.hidden = true;
            img.removeAttribute("src");
          }
        }
        data.el.classList.add("is-entering");
        clearTimeout(data.el._enterTimer);
        data.el._enterTimer = setTimeout(() => data.el.classList.remove("is-entering"), 450);
        return;
      }
      if (skeletal?.kind === "dragonBones") {
        const data = this.sprites[cmd.char];
        if (!data) {
          this.showSpriteFromCmd(cmd);
          return;
        }
        const prev = data.dragonBones;
        data.expr = cmd.expr;
        data.dragonBones = { ...skeletal.config };
        data.spine = null;
        data.assetFile = "";
        this._getSpineManager()?.hide(cmd.char);
        this._clearSpineCanvas(data.el);
        this._bindAssetLayout(data.el, cmd.char, cmd.expr);
        if (!this._applyDragonBonesExpression(cmd.char, data.dragonBones, prev)) {
          this._applySpriteVisual(data.el, cmd.char, cmd.expr, "", skeletal);
        } else {
          const img = data.el.querySelector(".sprite-image");
          if (img) {
            img.hidden = true;
            img.removeAttribute("src");
          }
        }
        data.el.classList.add("is-entering");
        clearTimeout(data.el._enterTimer);
        data.el._enterTimer = setTimeout(() => data.el.classList.remove("is-entering"), 450);
        return;
      }
      this.changeSprite(cmd.char, cmd.expr, cmd.assetFile);
    }

    changeSprite(char, expr, assetFile, spineConfig) {
      const data = this.sprites[char];
      const file = spineConfig ? "" : (assetFile ?? data?.assetFile ?? "");
      if (!data) {
        this.showSprite(char, null, expr, file, spineConfig || null);
        return;
      }
      const prevSpine = data.spine;
      data.expr = expr;
      if (spineConfig) {
        data.spine = { ...spineConfig };
        data.assetFile = "";
      } else {
        data.spine = null;
        if (assetFile) data.assetFile = assetFile;
      }
      this._bindAssetLayout(data.el, char, expr);
      if (data.spine && this._applySpineExpression(char, data.spine, prevSpine)) {
        const img = data.el.querySelector(".sprite-image");
        if (img) {
          img.hidden = true;
          img.removeAttribute("src");
        }
      } else {
        this._applySpriteVisual(data.el, char, expr, file, data.spine);
      }
      data.el.classList.add("is-entering");
      clearTimeout(data.el._enterTimer);
      data.el._enterTimer = setTimeout(() => data.el.classList.remove("is-entering"), 450);
    }

    hideSprite(char) {
      const data = this.sprites[char];
      if (!data) return;

      this._getSpineManager()?.hide(char);
      this._getDragonBonesManager()?.hide(char);
      this._clearDragonBonesStub(data.el);

      const el = data.el;
      if (data.slotId && this._slotChars[data.slotId] === char) {
        delete this._slotChars[data.slotId];
      }

      el.classList.add("is-leaving");
      clearTimeout(el._leaveTimer);
      el._leaveTimer = setTimeout(() => {
        el.hidden = true;
        el.classList.remove("is-leaving");
        el.remove();
      }, 400);

      delete this.sprites[char];
    }

    applyVisualState(state) {
      if (!state) return;
      this.hideOverlay();
      this.hideDialogue();
      this.hideChoice();

      this._runtimeLayerVisible = {};
      if (state.layerVisibility && typeof state.layerVisibility === "object") {
        for (const [layerId, visible] of Object.entries(state.layerVisibility)) {
          this._runtimeLayerVisible[layerId] = !!visible;
        }
      }
      this._rebuildUiStyles();

      if (state.bg) {
        this.setBackground(
          typeof state.bg === "object"
            ? state.bg
            : { desc: state.bg, assetFile: state.bgAssetFile || "" },
        );
      }

      if (state.scene) {
        this.sceneLocation.textContent = state.scene.location || "";
        this.sceneTime.textContent = state.scene.time || "";
        this.sceneTime.hidden = !state.scene.time;
        this.sceneBanner.hidden = true;
        clearTimeout(this._bannerTimer);
      }

      for (const data of Object.values(this.sprites)) {
        data.el?.remove();
      }
      this.sprites = {};
      this._slotChars = {};

      for (const [char, data] of Object.entries(state.sprites || {})) {
        const skeletal = data.spine
          ? { kind: "spine", config: data.spine }
          : data.dragonBones
            ? { kind: "dragonBones", config: data.dragonBones }
            : null;
        this.showSprite(
          char,
          data.slot || data.slotId || data.pos,
          data.expr || "",
          data.assetFile || "",
          skeletal,
        );
        const entry = this.sprites[char];
        if (entry?.el) entry.el.classList.remove("is-entering", "is-leaving");
      }

      for (const el of Object.values(this.scriptImages || {})) {
        if (el) el.hidden = true;
      }
      for (const [name, data] of Object.entries(state.images || {})) {
        this.showScriptImage({ desc: name, assetFile: data?.assetFile || "" });
      }

      // 跃进/读档：清掉视频层，避免残留画面盖住场景
      this.stopVideo("");

      if (Array.isArray(state.audioLog) && state.audioLog.length) {
        this.audioEntries = state.audioLog.slice(-6);
        this.audioLog.innerHTML = this.audioEntries
          .map((e) => `<p>${e}</p>`)
          .join("");
      }
    }
  }

  global.LayoutRenderer = LayoutRenderer;
})(typeof window !== "undefined" ? window : globalThis);
