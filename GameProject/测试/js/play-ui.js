/**
 * 玩法 iframe 宿主 — 嵌入 bg-layer，postMessage 握手
 *
 * 模式：
 * - startPlay / endPlay：并行会话（不阻塞剧本）
 * - runPlay：阻塞式（旧 [玩法：…]）
 */
(function (global) {
  "use strict";

  function createPlayUI(options = {}) {
    const hostEl = options.hostEl || options.layerEl;
    const bgLayerEl = options.bgLayerEl || null;
    const manifest = options.manifest || { plays: [] };

    if (!hostEl) throw new Error("PlayUI 需要 hostEl");

    hostEl.addEventListener(
      "mousedown",
      () => {
        const frame = hostEl.querySelector(".play-embed-frame");
        frame?.focus({ preventScroll: true });
      },
      { capture: true },
    );

    let iframe = null;
    let blockingResolve = null;
    let activePlayId = null;
    let sessionMode = false;
    let scoreVar = "";
    let lastResult = {};

    function findPlay(playId) {
      return (manifest.plays || []).find((play) => play.id === playId) || null;
    }

    function setPlayLayerVisible(visible) {
      hostEl.hidden = !visible;
      if (bgLayerEl) bgLayerEl.classList.toggle("is-play-active", visible);
    }

    function mergeResult(result) {
      if (!result || typeof result !== "object") return;
      lastResult = { ...lastResult, ...result };
    }

    function detachMessageListener() {
      window.removeEventListener("message", onMessage);
    }

    function teardownIframe() {
      detachMessageListener();
      if (iframe) {
        try {
          iframe.contentWindow?.postMessage({ type: "vn-play-close" }, "*");
        } catch {
          /* ignore */
        }
        iframe.remove();
      }
      iframe = null;
      setPlayLayerVisible(false);
      activePlayId = null;
      sessionMode = false;
      scoreVar = "";
      blockingResolve = null;
    }

    function finishBlocking(result) {
      const done = blockingResolve;
      teardownIframe();
      if (done) done(result || lastResult || {});
    }

    function onMessage(ev) {
      const data = ev.data;
      if (!data || !activePlayId) return;
      if (data.playId && data.playId !== activePlayId) return;

      if (data.type === "vn-play-score" || data.type === "vn-play-end") {
        mergeResult(data.result);
        if (!sessionMode) finishBlocking(data.result || lastResult);
      }
    }

    function mountPlay(play, cmd, vars) {
      teardownIframe();
      lastResult = {};
      sessionMode = false;
      scoreVar = cmd.scoreVar || play.resultVars?.[0] || "";
      activePlayId = cmd.playId;
      setPlayLayerVisible(true);
      window.addEventListener("message", onMessage);

        iframe = document.createElement("iframe");
        iframe.className = "play-embed-frame";
        iframe.title = play.name || play.id;
        iframe.src = play.entry;
        iframe.tabIndex = 0;
        iframe.setAttribute(
          "sandbox",
          "allow-scripts allow-same-origin allow-pointer-lock",
        );
        hostEl.replaceChildren(iframe);

        iframe.addEventListener("load", () => {
          iframe.focus({ preventScroll: true });
          const uiConfig = options.uiConfig || null;
          const playScreenId = cmd.playId;
          iframe.contentWindow?.postMessage(
          {
            type: "vn-play-init",
            playId: cmd.playId,
            vars: { ...(vars || {}) },
            resultVars: play.resultVars || [],
            scoreVar,
            theme: uiConfig?.theme || null,
            ui: uiConfig || null,
            playScreen: uiConfig?.playScreens?.[playScreenId] ?? null,
          },
          "*",
        );
      });
    }

    function startPlay(cmd, vars) {
      const play = findPlay(cmd.playId);
      if (!play) {
        console.warn("未知玩法:", cmd.playId);
        return false;
      }
      if (activePlayId) {
        console.warn("已有进行中的玩法:", activePlayId);
        return false;
      }

      mountPlay(play, cmd, vars);
      sessionMode = true;
      return true;
    }

    function endPlay(cmd) {
      if (!activePlayId) {
        console.warn("没有进行中的玩法可结束");
        return {};
      }
      if (cmd.playId && cmd.playId !== activePlayId) {
        console.warn("玩法结束 id 不匹配:", cmd.playId, activePlayId);
        return { ...lastResult };
      }

      const result = { ...lastResult };
      teardownIframe();
      return result;
    }

    function runPlay(cmd, vars) {
      const play = findPlay(cmd.playId);
      if (!play) {
        console.warn("未知玩法:", cmd.playId);
        return Promise.resolve({});
      }

      mountPlay(play, cmd, vars);

      return new Promise((resolve) => {
        blockingResolve = resolve;
      });
    }

    function getSessionState() {
      if (!activePlayId || !sessionMode) return null;
      return { playId: activePlayId, scoreVar, lastResult: { ...lastResult } };
    }

    function cleanup() {
      teardownIframe();
      lastResult = {};
    }

    return {
      startPlay,
      endPlay,
      runPlay,
      cleanup,
      isActive: () => !!activePlayId,
      getSessionState,
    };
  }

  global.PlayUI = { create: createPlayUI };
})(window);
