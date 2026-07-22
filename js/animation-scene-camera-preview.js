/**

 * 场景镜头动画 — 编辑器 WYSIWYG 预览

 *

 * 与 UI 图层动画预览共用同一套 applyPreview 填充（图 / 立绘 / ui.json 样式），

 * 再隐藏剧本 UI 层，对 #scene-stack 施加镜头变换。

 */

(function (root, factory) {

  const api = factory();

  if (typeof module === "object" && module.exports) {

    module.exports = api;

  } else {

    root.AnimationSceneCameraPreview = api;

  }

})(typeof globalThis !== "undefined" ? globalThis : this, function () {

  "use strict";



  const GAME_SCREEN_ID = "game";

  /** 场景内容层容器（位于 #scene-stack 内，镜头预览需保持可见） */

  const SCENE_CONTENT_LAYER_IDS = ["bg-layer", "image-layer", "sprite-layer"];



  function create(options) {

    const els = options.els || {};

    const getAnimation = options.getAnimation;

    const getCurrentTime = options.getCurrentTime;

    const getUi = options.getUi;

    const getImageResolver = options.getImageResolver;

    const getRegistry = options.getRegistry;

    const getAssetUrl = options.getAssetUrl;

    const getPreviewZoom = options.getPreviewZoom;

    const onPreviewWheel = options.onPreviewWheel;

    const onAfterRender = options.onAfterRender;



    let displayScale = 1;

    let mountedScreenId = null;

    let iframeWheelCleanup = null;



    function getIframe() {

      return els.previewFrame;

    }



    function bindIframeWheel(doc) {

      iframeWheelCleanup?.();

      iframeWheelCleanup = null;

      if (!doc || !onPreviewWheel) return;

      const handler = (e) => {

        e.preventDefault();

        e.stopPropagation();

        onPreviewWheel(e.deltaY);

      };

      doc.addEventListener("wheel", handler, { passive: false, capture: true });

      iframeWheelCleanup = () => {

        doc.removeEventListener("wheel", handler, { capture: true });

      };

    }



    function ensurePreviewFrame(screenId) {

      const sid = AnimationCore.resolveUiLayerScreenId(screenId);

      const iframe = getIframe();

      if (!iframe || typeof UiPreviewHost === "undefined") return null;



      const doc = iframe.contentDocument;

      if (mountedScreenId !== sid || !doc?.getElementById("game-container")) {

        UiPreviewHost.writePreviewFrame(iframe, sid);

        mountedScreenId = sid;

      }

      bindIframeWheel(iframe.contentDocument);

      return iframe.contentDocument;

    }



    function layoutPreview() {

      const vp = els.previewViewport;

      const scaler = els.previewScaler;

      const frame = els.previewFrame;

      if (!vp || !scaler || !frame) return;



      const vw = vp.clientWidth - 32;

      const vh = vp.clientHeight - 32;

      const fit = Math.min(vw / AnimationCore.CANVAS_W, vh / AnimationCore.CANVAS_H);

      const zoom = Math.max(0.1, getPreviewZoom?.() ?? 1);

      const scale = fit * zoom;

      displayScale = scale;

      scaler.style.width = `${AnimationCore.CANVAS_W * scale}px`;

      scaler.style.height = `${AnimationCore.CANVAS_H * scale}px`;

      frame.style.width = `${AnimationCore.CANVAS_W}px`;

      frame.style.height = `${AnimationCore.CANVAS_H}px`;

      frame.style.transform = `scale(${scale})`;

      frame.style.transformOrigin = "top left";

    }



    /** 隐藏剧本 UI（对话框 / 选项 / 场景条 / HUD），保留 scene-stack 内场景内容 */

    function hideScriptUiLayers(doc) {

      for (const id of AnimationCore.UI_SCRIPT_LAYER_IDS) {

        const el = doc.getElementById(id);

        if (el) el.hidden = true;

      }

      const toolbar = doc.querySelector(".game-toolbar");

      if (toolbar) toolbar.hidden = true;

    }



    /** 按 ui.json 确保背景 / 图片 / 立绘容器可见（applyPreview 在 UI 模式下会跳过这些层） */

    function showSceneContentLayers(doc, ui) {

      for (const id of SCENE_CONTENT_LAYER_IDS) {

        const el = doc.getElementById(id);

        if (!el) continue;

        const editor = UICore.getLayerEditor(ui, id, GAME_SCREEN_ID);

        el.hidden = !editor.visible;

        if (!editor.visible) continue;

        el.classList.remove("is-hidden");

        el.style.opacity = String(editor.opacity);

      }

    }



    function render() {

      const animation = getAnimation();

      const ui = getUi?.();

      const time = getCurrentTime();

      const sampled = AnimationCore.sampleSceneCameraAnimation(animation, time);



      if (els.previewPlaceholder) {

        els.previewPlaceholder.hidden = true;

      }



      if (!ui || typeof UICore === "undefined" || typeof UiPreviewHost === "undefined") {

        return;

      }



      const doc = ensurePreviewFrame(GAME_SCREEN_ID);

      if (!doc) return;



      const previewOpts = {

        imageResolver: getImageResolver?.(),

        registry: getRegistry?.(),

        assetUrl: getAssetUrl,

      };



      // 与 UI 图层动画预览完全一致：用 visibleLayerIds 驱动 applyPreview

      const visibleLayerIds = AnimationCore.listUiAnimatableLayerIdsForScreen(
        GAME_SCREEN_ID,
        ui,
      );

      UiPreviewHost.applyPreview(doc, {

        ui,

        screenId: GAME_SCREEN_ID,

        visibleLayerIds,

        ...previewOpts,

      });



      hideScriptUiLayers(doc);

      showSceneContentLayers(doc, ui);



      // 镜头预览需显示背景（UI 图层动画预览会清掉 bg，这里按 UI 编辑器 editorPreview 补回）

      const scene = UICore.getEditorPreview(ui);

      UiPreviewHost.applyPreviewSceneBackground(doc, ui, scene, previewOpts);



      const stackEl = doc.getElementById("scene-stack");

      if (stackEl) {

        UiPreviewHost.applySceneCameraMotion(stackEl, sampled);

      }



      onAfterRender?.();

    }



    function resetMountedScreen() {

      mountedScreenId = null;

      iframeWheelCleanup?.();

      iframeWheelCleanup = null;

    }



    return {

      layoutPreview,

      render,

      resetMountedScreen,

      getDisplayScale: () => displayScale,

    };

  }



  return { create };

});


