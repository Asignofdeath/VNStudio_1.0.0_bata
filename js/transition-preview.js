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
        .bg-slot .bg-image { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; display:block; }
        .bg-slot .bg-group { position:absolute; inset:0; overflow:hidden; pointer-events:none; }
        .bg-slot .bg-plane { position:absolute; left:0; top:0; width:100%; height:100%; overflow:hidden; }
        .bg-slot .bg-plane__img { width:100%; height:100%; object-fit:cover; display:block; pointer-events:none; }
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

    function resolveBgGroup(name) {
      const trimmed = String(name || "").trim();
      if (!trimmed || typeof ResourceCore === "undefined") return null;
      return ResourceCore.resolveBackground(getRegistry?.(), trimmed);
    }

    function assetSrc(file) {
      if (!file) return "";
      const raw = getAssetUrl ? String(getAssetUrl(file) || "").trim() : String(file);
      if (!raw) return "";
      if (typeof UiPreviewHost !== "undefined" && UiPreviewHost.toAbsoluteAssetUrl) {
        return UiPreviewHost.toAbsoluteAssetUrl(raw);
      }
      return raw;
    }

    function mountBgGroupInto(hostParent, groupName, layers) {
      const doc = hostParent.ownerDocument;
      const host = doc.createElement("div");
      host.className = "bg-group";
      host.dataset.bgGroup = groupName || "";
      const sorted = [...(layers || [])].sort((a, b) => (a.z || 0) - (b.z || 0));
      for (const layer of sorted) {
        const plane = doc.createElement("div");
        plane.className = "bg-plane";
        plane.dataset.planeId = layer.id;
        if (groupName) plane.dataset.bgGroup = groupName;
        plane.dataset.depth = String(layer.depth ?? 1);
        const src = assetSrc(layer.assetFile);
        if (src) {
          const img = doc.createElement("img");
          img.className = "bg-plane__img";
          img.alt = layer.assetName || layer.id || "";
          img.src = src;
          plane.appendChild(img);
        }
        host.appendChild(plane);
      }
      hostParent.appendChild(host);
    }

    function applyVisualToSlot(slot, state) {
      if (!slot) return;
      slot.innerHTML = "";
      slot.style.background = state.kind === "color" ? (state.color || "#1e2830") : "#0a0e12";
      slot.style.opacity = "1";
      slot.style.clipPath = "none";
      slot.style.webkitClipPath = "none";
      slot.style.maskImage = "none";
      slot.style.webkitMaskImage = "none";
      if (state.kind === "bgGroup" && state.layers?.length) {
        mountBgGroupInto(slot, state.desc, state.layers);
        return;
      }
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
      const group = resolveBgGroup(name);
      if (group?.layers?.length) {
        return { desc: group.name || name, kind: "bgGroup", layers: group.layers };
      }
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
      const opts = previewOptions();

      if (name && typeof UiPreviewHost !== "undefined" && UiPreviewHost.applySystemBackgroundPreview) {
        const result = UiPreviewHost.applySystemBackgroundPreview(doc, name, opts);
        if (result?.ok) return;
      }

      // 组解析失败时退回纯色底，避免误插已隐藏的 .bg-image
      if (typeof UiPreviewHost !== "undefined") {
        UiPreviewHost.clearBackgroundImages?.(doc);
      } else {
        placeholder?.querySelectorAll(".bg-image, .bg-group").forEach((el) => el.remove());
      }

      if (label) {
        label.hidden = false;
        label.textContent = name ? `${name}（未找到背景组）` : "";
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
