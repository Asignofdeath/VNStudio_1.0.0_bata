/**
 * play-ui-kit — 从 ui.json.playScreens 渲染玩法屏 DOM + 主题
 *
 * 用法：play/<id>/index.html 引入 ui-core.js、本文件与 logic.js；
 * logic.js 通过 PlayUIKit.onReady 注册业务，样式/layout 由界面编辑器维护。
 */
(function (global) {
  "use strict";

  const UICore = global.UICore;
  if (!UICore) {
    console.error("[PlayUIKit] 需要 UICore");
    return;
  }

  const readyHandlers = [];
  let runtime = null;

  function trim(value) {
    return String(value ?? "").trim();
  }

  function resolvePlayId() {
    const fromBody = trim(document.body?.dataset?.playId);
    if (fromBody) return fromBody;
    const parts = location.pathname.replace(/\\/g, "/").split("/").filter(Boolean);
    const playIdx = parts.lastIndexOf("play");
    if (playIdx >= 0 && parts[playIdx + 1]) return parts[playIdx + 1];
    return "";
  }

  function uiJsonUrl() {
    return new URL("../../ui.json", location.href).href;
  }

  function ensureShell() {
    let root = document.getElementById("play-screen");
    if (root) return root;
    document.body.innerHTML = `
      <div id="game-container">
        <div id="play-screen" class="play-screen">
          <div id="play-overlay" class="ui-component-root"></div>
          <div id="play-header" class="ui-component-root"></div>
          <div id="play-body" class="ui-component-root"></div>
        </div>
      </div>`;
    return document.getElementById("play-screen");
  }

  function applyRuntimeCopy(doc, ui, playId, locale) {
    const copy = UICore.getPlayRuntimeCopy(ui, playId, locale);
    const map = {
      title: "play-title",
      closeLabel: "play-close-deco-label",
      hint: "play-hint",
      primaryLabel: "play-primary-deco-label",
    };
    for (const [key, role] of Object.entries(map)) {
      const text = copy[key];
      if (!text) continue;
      doc.querySelectorAll(`[data-internal-role="${role}"]`).forEach((el) => {
        el.textContent = text;
      });
    }
  }

  function postScore(result) {
    if (!runtime?.playId) return;
    global.parent?.postMessage({
      type: "vn-play-score",
      playId: runtime.playId,
      result: result || {},
    }, "*");
  }

  function endPlay(result) {
    if (!runtime?.playId) return;
    global.parent?.postMessage({
      type: "vn-play-end",
      playId: runtime.playId,
      result: result || {},
    }, "*");
  }

  function bindAction(roleSuffix, handler) {
    const role = roleSuffix.startsWith("play-") ? roleSuffix : `play-${roleSuffix}`;
    const hitRole = role.endsWith("-hit") ? role : `${role.replace(/-deco-label$/, "")}-hit`;
    document.querySelectorAll(`[data-internal-role="${hitRole}"]`).forEach((el) => {
      el.style.cursor = "pointer";
      el.addEventListener("click", (ev) => {
        ev.preventDefault();
        handler?.(runtime);
      });
    });
  }

  function mountFromUi(ui, playId, locale) {
    ensureShell();
    const screenId = UICore.makePlayEditorScreenId(playId);
    UICore.applyPlayScreenToDocument(document, ui, screenId, {});
    applyRuntimeCopy(document, ui, playId, locale);
    document.documentElement.classList.add("vn-canvas-fit");
    document.body.classList.add("vn-canvas-fit");
    const container = document.getElementById("game-container");
    if (container) {
      const w = UICore.CANVAS_W;
      const h = UICore.CANVAS_H;
      const update = () => {
        const scale = Math.min(global.innerWidth / w, global.innerHeight / h);
        container.style.transform = `scale(${scale})`;
      };
      update();
      global.addEventListener("resize", update);
    }
  }

  async function loadUiConfig() {
    const res = await fetch(uiJsonUrl());
    if (!res.ok) throw new Error(`无法加载 ui.json (${res.status})`);
    return UICore.normalizeUi(await res.json());
  }

  function dispatchReady(ctx) {
    runtime = ctx;
    for (const fn of readyHandlers) {
      try {
        fn(ctx);
      } catch (e) {
        console.error("[PlayUIKit] onReady 失败:", e);
      }
    }
  }

  async function bootstrapFromMessage(data) {
    const playId = trim(data.playId) || resolvePlayId();
    if (!playId) {
      console.error("[PlayUIKit] 缺少 playId");
      return;
    }
    let ui = null;
    if (data.ui && data.playScreen) {
      ui = UICore.normalizeUi({
        ...data.ui,
        playScreens: {
          ...(data.ui.playScreens || {}),
          [playId]: data.playScreen,
        },
      });
    } else {
      ui = await loadUiConfig();
    }
    const locale = trim(data.locale) || "zh";
    mountFromUi(ui, playId, locale);
    dispatchReady({
      playId,
      vars: { ...(data.vars || {}) },
      resultVars: data.resultVars || [],
      scoreVar: data.scoreVar || data.resultVars?.[0] || "",
      ui,
      locale,
      postScore,
      end: endPlay,
      bindAction,
    });
  }

  global.addEventListener("message", (ev) => {
    const data = ev.data;
    if (!data || data.type !== "vn-play-init") return;
    const expected = resolvePlayId();
    if (expected && data.playId && data.playId !== expected) return;
    bootstrapFromMessage(data).catch((e) => {
      console.error("[PlayUIKit] 初始化失败:", e);
    });
  });

  const api = {
    onReady(fn) {
      if (typeof fn === "function") readyHandlers.push(fn);
      if (runtime) fn(runtime);
    },
    getRuntime: () => runtime,
  };

  global.PlayUIKit = api;
})(window);
