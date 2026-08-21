/**
 * 自定义 overlay 屏运行时 — openScreen / closeScreen
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) root.ScreenRuntime = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /**
   * @param {object} options
   * @param {() => object|null} [options.getUi]
   * @param {() => Document} [options.getDoc]
   * @param {object} [options.mountOptions] getVar / setVar / openPlay 等
   */
  function create(options) {
    const opts = options && typeof options === "object" ? options : {};
    const getUi = typeof opts.getUi === "function" ? opts.getUi : () => null;
    const getDoc = typeof opts.getDoc === "function" ? opts.getDoc : () => document;
    let openOverlayId = null;
    let openEditorScreenId = null;

    function baseMountOptions() {
      const extra = opts.mountOptions && typeof opts.mountOptions === "object" ? opts.mountOptions : {};
      return {
        ...extra,
        openScreen(id) {
          openScreen(id);
        },
        closeScreen(id) {
          closeScreen(id);
        },
        getOpenOverlayId() {
          return openOverlayId;
        },
      };
    }

    function closeScreen(overlayId) {
      const target = overlayId != null && String(overlayId).trim() ? String(overlayId).trim() : "";
      if (target && openOverlayId && target !== openOverlayId) return;

      if (typeof EntityBehaviour !== "undefined") {
        EntityBehaviour.unmount();
      }

      const doc = getDoc();
      if (doc && typeof UICore !== "undefined") {
        const root = doc.getElementById(UICore.CUSTOM_OVERLAY_ROOT_ID);
        if (root) {
          root.hidden = true;
          root.querySelectorAll(".ui-entities-host").forEach((host) => {
            host.innerHTML = "";
          });
        }
        const styleEl = doc.getElementById(UICore.OVERLAY_STYLE_ID);
        if (styleEl) styleEl.textContent = "";
      }

      openOverlayId = null;
      openEditorScreenId = null;
    }

    async function openScreen(overlayId) {
      if (typeof UICore === "undefined") return;
      const id = String(overlayId ?? "").trim();
      if (!id || !UICore.isSafeOverlayId(id)) return;

      const rawUi = getUi();
      const cfg = UICore.normalizeUi(rawUi || UICore.defaultUi());
      if (!cfg.overlays?.[id]) {
        console.warn("[ScreenRuntime] overlay not found:", id);
        return;
      }

      closeScreen();

      const doc = getDoc();
      if (!doc) return;

      openOverlayId = id;
      openEditorScreenId = UICore.makeOverlayEditorScreenId(id);

      UICore.applyOverlayScreenToDocument(doc, cfg, openEditorScreenId, opts);

      if (typeof EntityBehaviour !== "undefined") {
        try {
          await EntityBehaviour.loadScriptsFromUi(cfg, openEditorScreenId);
          EntityBehaviour.mount(doc, cfg, openEditorScreenId, baseMountOptions());
        } catch (err) {
          console.warn("[ScreenRuntime] overlay mount failed:", err);
        }
      }
    }

    return {
      openScreen,
      closeScreen,
      getOpenOverlayId() {
        return openOverlayId;
      },
      getOpenEditorScreenId() {
        return openEditorScreenId;
      },
    };
  }

  return { create };
});
