/**
 * 转场编辑器 — WYSIWYG 预览（iframe + 双缓冲 compositor）
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.TransitionPreview = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const SCREEN_ID = "game";
  const CANVAS_W = typeof ScreenEffectCore !== "undefined" ? ScreenEffectCore.CANVAS_W : 1920;
  const CANVAS_H = typeof ScreenEffectCore !== "undefined" ? ScreenEffectCore.CANVAS_H : 1080;
  const HIDDEN_UI_IDS = ["dialogue-box", "choice-box", "game-hud"];
  const FALLBACK_COLORS = ["#243828", "#3a3028"];

  function create(options) {
    const iframe = options.iframe;
    const viewport = options.viewport;
    const scaler = options.scaler;
    const getUi = options.getUi;
    const getTransition = options.getTransition;
    const getImageResolver = options.getImageResolver;
    const getRegistry = options.getRegistry;
    const getAssetUrl = options.getAssetUrl;
    const getPreviewZoom = options.getPreviewZoom;

    let mounted = false;
    let scenePopulated = false;
    let displayScale = 1;
    let transitionRuntime = null;
    let sampleBgNames = [];
    let bgIndex = 0;
    let previewCompositor = null;

    function getDoc() {
      return iframe?.contentDocument || null;
    }

    function previewOptions() {
      return {
        imageResolver: getImageResolver,
        registry: getRegistry?.(),
        assetUrl: getAssetUrl,
      };
    }

    function injectPreviewCss(doc) {
      if (!doc) return;
      doc.getElementById("tr-preview-style")?.remove();
      const style = doc.createElement("style");
      style.id = "tr-preview-style";
      style.textContent = `
        #effect-layer { position:absolute; inset:0; z-index:50; pointer-events:none; opacity:0; }
        #effect-layer[hidden] { display:none !important; }
        .game-toolbar { display:none !important; }
        .bg-compositor { position:absolute; inset:0; z-index:2; pointer-events:none; overflow:hidden; }
        .bg-compositor[hidden] { display:none !important; }
        .bg-slot { position:absolute; inset:0; overflow:hidden; }
        .bg-slot--to { z-index:2; }
        .bg-slot .bg-image { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; }
      `;
      doc.head.appendChild(style);
    }

    function ensureEffectLayer(doc) {
      const container = doc.getElementById("game-container");
      if (!container) return null;
      let layer = doc.getElementById("effect-layer");
      if (!layer) {
        layer = doc.createElement("div");
        layer.id = "effect-layer";
        layer.className = "effect-layer";
        layer.hidden = true;
        container.appendChild(layer);
      }
      return layer;
    }

    function ensureCompositor(doc) {
      const layer = doc.getElementById("bg-layer") || doc.getElementById("game-container");
      if (!layer) return null;
      let comp = doc.getElementById("bg-compositor");
      if (!comp) {
        comp = doc.createElement("div");
        comp.id = "bg-compositor";
        comp.className = "bg-compositor";
        comp.hidden = true;
        const from = doc.createElement("div");
        from.className = "bg-slot bg-slot--from";
        const to = doc.createElement("div");
        to.className = "bg-slot bg-slot--to";
        comp.appendChild(from);
        comp.appendChild(to);
        layer.appendChild(comp);
      }
      return {
        el: comp,
        from: comp.querySelector(".bg-slot--from"),
        to: comp.querySelector(".bg-slot--to"),
      };
    }

    function applyVisualToSlot(slot, state) {
      if (!slot) return;
      slot.innerHTML = "";
      slot.style.background = state.kind === "image" ? "#0a0e12" : state.color || "#1e2830";
      slot.style.opacity = "1";
      slot.style.clipPath = "none";
      slot.style.webkitClipPath = "none";
      slot.style.maskImage = "none";
      slot.style.webkitMaskImage = "none";
      if (state.kind === "image" && state.assetFile) {
        const img = slot.ownerDocument.createElement("img");
        img.className = "bg-image";
        img.src = state.assetFile;
        img.alt = state.desc || "";
        if (state.desc) img.dataset.bgAsset = state.desc;
        slot.appendChild(img);
      }
    }

    function buildBgState(doc, ui, index) {
      const name = sampleBgNames[index];
      const file = name && getImageResolver ? String(getImageResolver(name) || "").trim() : "";
      if (file) return { desc: name, assetFile: file, kind: "image" };
      return {
        desc: name || "",
        assetFile: "",
        kind: "color",
        color: FALLBACK_COLORS[index % FALLBACK_COLORS.length],
      };
    }

    function createPreviewCompositor(doc, nextIndex) {
      const slots = ensureCompositor(doc);
      if (!slots) return null;
      let activeToken = 0;

      return {
        begin(fromState, toState) {
          const token = ++activeToken;
          applyVisualToSlot(slots.from, fromState);
          applyVisualToSlot(slots.to, toState);
          doc.getElementById("bg-placeholder")?.style.setProperty("visibility", "hidden");
          slots.el.hidden = false;
          previewCompositor = { token, slots, doc };
          return token;
        },
        applyFrame(token, frame) {
          if (token !== activeToken) return;
          if (typeof VNTransition !== "undefined" && VNTransition.applyCompositorFrame) {
            VNTransition.applyCompositorFrame(slots.from, slots.to, frame);
          }
        },
        commit(_cmd, token) {
          if (token !== activeToken) return;
          slots.el.hidden = true;
          doc.getElementById("bg-placeholder")?.style.removeProperty("visibility");
          bgIndex = nextIndex;
          applyBackgroundAtIndex(doc, getUi?.(), bgIndex);
          previewCompositor = null;
        },
        cancel(token) {
          if (token != null && token !== activeToken) return;
          activeToken += 1;
          slots.el.hidden = true;
          doc.getElementById("bg-placeholder")?.style.removeProperty("visibility");
          previewCompositor = null;
        },
      };
    }

    function ensureMounted() {
      if (!iframe || typeof UiPreviewHost === "undefined") return null;
      const doc = getDoc();
      if (!mounted || !doc?.getElementById("game-container")) {
        UiPreviewHost.writePreviewFrame(iframe, SCREEN_ID);
        const nextDoc = getDoc();
        if (!nextDoc) return null;
        injectPreviewCss(nextDoc);
        ensureEffectLayer(nextDoc);
        mounted = true;
        scenePopulated = false;
        transitionRuntime = null;
        previewCompositor = null;
      }
      return getDoc();
    }

    function hidePreviewUi(doc) {
      for (const id of HIDDEN_UI_IDS) {
        const el = doc.getElementById(id);
        if (el) el.hidden = true;
      }
      doc.querySelector(".game-toolbar")?.setAttribute("hidden", "");
    }

    function resolveTransitionPreviewPair(ui) {
      if (typeof UICore !== "undefined") {
        const available = UICore.listUiBackgroundNames(ui);
        const preview = UICore.getEditorPreview(ui);
        let from = String(preview.transitionFrom || "").trim();
        let to = String(preview.transitionTo || "").trim();
        if (!from) from = String(preview.background || "").trim();
        if (!from && available[0]) from = available[0];
        if (!to) to = available.length > 1 ? available[1] : from;
        if (from || to) return [from, to].filter(Boolean);
      }
      return [];
    }

    function applyBackgroundAtIndex(doc, ui, index) {
      const name = sampleBgNames[index];
      const placeholder = doc.getElementById("bg-placeholder");
      const label = doc.getElementById("bg-label");
      const imageLayer = doc.getElementById("image-layer");
      const opts = previewOptions();

      // 使用 bg-placeholder + data-bg-asset，套用 ui.json 注入的 bgAssetLayout 样式
      if (typeof UiPreviewHost !== "undefined") {
        UiPreviewHost.clearBackgroundImages?.(doc);
      } else {
        placeholder?.querySelectorAll(".bg-image").forEach((el) => el.remove());
      }
      imageLayer?.querySelectorAll(`.ui-image[data-image-id="${typeof UICore !== "undefined" ? UICore.SYSTEM_BG_IMAGE_ID : "img_bg"}"]`)
        .forEach((el) => { el.hidden = true; });

      if (name) {
        const url = getImageResolver ? String(getImageResolver(name) || "").trim() : "";
        if (url && placeholder) {
          const img = doc.createElement("img");
          img.className = "bg-image";
          img.dataset.bgAsset = name;
          img.alt = name;
          img.src = url;
          placeholder.style.setProperty("background", "#0a0e12", "important");
          placeholder.appendChild(img);
          if (label) label.hidden = true;
          return;
        }
      }

      if (label) {
        label.hidden = false;
        label.textContent = name || "";
      }
      if (placeholder) {
        placeholder.style.background = FALLBACK_COLORS[index % FALLBACK_COLORS.length];
      }
    }

    function populateScene(doc, options = {}) {
      const ui = getUi?.();
      if (!ui || !doc || typeof UICore === "undefined" || typeof UiPreviewHost === "undefined") {
        return;
      }

      UiPreviewHost.applyPreview(doc, {
        ui: UICore.normalizeUi(ui),
        screenId: SCREEN_ID,
        imageResolver: getImageResolver,
        registry: getRegistry?.(),
        assetUrl: getAssetUrl,
      });

      hidePreviewUi(doc);

      if (options.refreshBackgrounds !== false) {
        sampleBgNames = resolveTransitionPreviewPair(ui);
        bgIndex = 0;
        applyBackgroundAtIndex(doc, ui, bgIndex);
      }
    }

    function layoutPreview() {
      if (!viewport || !scaler || !iframe) return;
      const pad = 32;
      const availW = Math.max(100, viewport.clientWidth - pad);
      const availH = Math.max(100, viewport.clientHeight - pad);
      const fit = Math.min(availW / CANVAS_W, availH / CANVAS_H);
      const zoom = Math.max(0.1, getPreviewZoom?.() ?? 1);
      const scale = fit * zoom;
      displayScale = scale;
      scaler.style.width = `${CANVAS_W * scale}px`;
      scaler.style.height = `${CANVAS_H * scale}px`;
      iframe.style.width = `${CANVAS_W}px`;
      iframe.style.height = `${CANVAS_H}px`;
      iframe.style.transform = `scale(${scale})`;
      iframe.style.transformOrigin = "top left";

      const needsScroll =
        CANVAS_W * scale > availW + 2
        || CANVAS_H * scale > availH + 2;
      viewport.classList.toggle("is-scrollable", needsScroll);
    }

    function ensureTransitionRuntime(doc) {
      const effectLayer = doc.getElementById("effect-layer");
      if (!effectLayer || typeof VNTransition === "undefined") return null;
      if (!transitionRuntime) {
        transitionRuntime = VNTransition.create({
          effectLayer,
          basePath: "",
        });
      }
      return transitionRuntime;
    }

    function render(options = {}) {
      const doc = ensureMounted();
      if (!doc) return;
      if (!scenePopulated || options.refreshScene) {
        populateScene(doc, { refreshBackgrounds: true });
        scenePopulated = true;
      }
    }

    async function playPreview() {
      const transition = getTransition?.();
      if (!transition) return;
      const doc = ensureMounted();
      if (!doc) return;

      populateScene(doc, { refreshBackgrounds: true });
      scenePopulated = true;

      const runtime = ensureTransitionRuntime(doc);
      if (!runtime) return;

      const ui = getUi?.();
      const normalized = TransitionCore.normalizeTransition(transition);
      const pair = resolveTransitionPreviewPair(ui);
      sampleBgNames = pair;
      const fromIndex = 0;
      const toIndex = pair.length > 1 ? 1 : 0;
      const fromState = buildBgState(doc, ui, fromIndex);
      const toState = buildBgState(doc, ui, toIndex);

      if (TransitionCore.usesCompositor(normalized.type)) {
        const compositor = createPreviewCompositor(doc, toIndex);
        if (!compositor) return;
        await runtime.playTransition(normalized, {
          compositor,
          fromState,
          toState,
          cmd: {},
        });
        return;
      }

      bgIndex = fromIndex;
      applyBackgroundAtIndex(doc, ui, bgIndex);
      await runtime.playTransition(normalized, {
        onSwap: () => {
          bgIndex = toIndex;
          applyBackgroundAtIndex(doc, ui, bgIndex);
        },
      });
    }

    /** 手动切回第一张预览背景（并结束未完成的转场动画） */
    function returnToFirstImage() {
      stopPreview();
      const doc = ensureMounted();
      if (!doc) return;
      const ui = getUi?.();
      if (!ui) return;
      sampleBgNames = resolveTransitionPreviewPair(ui);
      bgIndex = 0;
      applyBackgroundAtIndex(doc, ui, bgIndex);
    }

    function stopPreview() {
      transitionRuntime?.cancel?.();
      previewCompositor?.cancel?.();
      const doc = getDoc();
      const layer = doc?.getElementById("effect-layer");
      if (layer) {
        layer.hidden = true;
        layer.style.opacity = "0";
      }
    }

    function resetMounted() {
      mounted = false;
      scenePopulated = false;
      transitionRuntime = null;
      previewCompositor = null;
      stopPreview();
    }

    return {
      layoutPreview,
      render,
      playPreview,
      returnToFirstImage,
      stopPreview,
      resetMounted,
      getDisplayScale: () => displayScale,
    };
  }

  return { create };
});
