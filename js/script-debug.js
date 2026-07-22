/**

 * 剧本区间调试：跃进 → 选择项停下 → 断点区间内逐步

 */

(function (global) {

  "use strict";



  const SESSION_KEY = "vn_debug_session";

  const PREF_KEY = "vn_debug_prefs";

  function editorText(key) {
    if (typeof StudioLocale !== "undefined") {
      const text = StudioLocale.getText(`scriptEditor.debug.${key}`);
      if (text) return text;
    }
    const zh = {
      needRange: "请同时设置起点和终点（点击行号 / Shift+点击行号）",
      endBeforeStart: "终点行号不能早于起点",
      popupBlocked: "无法打开调试窗口，请允许本站弹出窗口。",
    };
    return zh[key] || "";
  }

  const STATE_KEY = "vn_debug_nav_state";

  const CHANNEL_NAME = "vn-script-debug";



  function startKey(gameId, scriptName) {

    return `vn_bp_start_${gameId}_${scriptName}`;

  }



  function endKey(gameId, scriptName) {

    return `vn_bp_end_${gameId}_${scriptName}`;

  }



  function loadPrefs() {

    try {

      const raw = localStorage.getItem(PREF_KEY);

      if (!raw) return { debugOrigin: "game" };

      const parsed = JSON.parse(raw);

      return {

        debugOrigin: parsed.debugOrigin === "chapter" ? "chapter" : "game",

      };

    } catch {

      return { debugOrigin: "game" };

    }

  }



  function savePrefs(prefs) {

    localStorage.setItem(

      PREF_KEY,

      JSON.stringify({

        debugOrigin: prefs.debugOrigin === "chapter" ? "chapter" : "game",

      }),

    );

  }



  function clearDebugState() {

    try {

      sessionStorage.removeItem(STATE_KEY);

    } catch { /* ignore */ }

  }



  function loadRange(gameId, scriptName) {

    let start = null;

    let end = null;

    try {

      const s = localStorage.getItem(startKey(gameId, scriptName));

      if (s) {

        const n = Number(s);

        if (Number.isInteger(n) && n > 0) start = n;

      }

      const e = localStorage.getItem(endKey(gameId, scriptName));

      if (e) {

        const n = Number(e);

        if (Number.isInteger(n) && n > 0) end = n;

      }

    } catch { /* ignore */ }

    return { start, end };

  }



  function setStart(gameId, scriptName, line) {

    const key = startKey(gameId, scriptName);

    const cur = localStorage.getItem(key);

    if (cur && Number(cur) === line) {

      localStorage.removeItem(key);

      return null;

    }

    localStorage.setItem(key, String(line));

    return line;

  }



  function setEnd(gameId, scriptName, line) {

    const key = endKey(gameId, scriptName);

    const cur = localStorage.getItem(key);

    if (cur && Number(cur) === line) {

      localStorage.removeItem(key);

      return null;

    }

    localStorage.setItem(key, String(line));

    return line;

  }



  function clearRange(gameId, scriptName) {

    localStorage.removeItem(startKey(gameId, scriptName));

    localStorage.removeItem(endKey(gameId, scriptName));

  }



  function hasRange(range) {

    return (

      range &&

      Number.isInteger(range.start) &&

      range.start > 0 &&

      Number.isInteger(range.end) &&

      range.end > 0

    );

  }



  function validateRange(range) {

    if (!hasRange(range)) return editorText("needRange");

    if (range.end < range.start) return editorText("endBeforeStart");

    return null;

  }



  function openDebugPlayer({ game, chapterId, startLine, endLine, debugOrigin }) {

    const prefs = loadPrefs();

    const origin =

      debugOrigin === "chapter"

        ? "chapter"

        : debugOrigin === "game"

          ? "game"

          : prefs.debugOrigin === "chapter"

            ? "chapter"

            : "game";



    clearDebugState();



    const base = GameStore.gamePage(game, "game.html");
    const scope = encodeURIComponent(game?.id || "");
    const gameUrl =
      origin === "chapter"
        ? `${base}?chapter=${encodeURIComponent(chapterId)}&preview=1&game=${scope}&debug=1&debugOrigin=chapter&targetChapter=${encodeURIComponent(chapterId)}`
        : `${base}?preview=1&game=${scope}&debug=1&debugOrigin=game&targetChapter=${encodeURIComponent(chapterId)}`;



    sessionStorage.setItem(

      SESSION_KEY,

      JSON.stringify({

        chapterId,

        targetChapterId: chapterId,

        gameId: game?.id || "",

        gameUrl,

        startLine,

        endLine,

        debugOrigin: origin,

      }),

    );

    const features =

      "popup=yes,width=1040,height=720,menubar=no,toolbar=no,location=no,status=no,resizable=yes";

    const win = window.open("debug-player.html", "vn-debug-player", features);

    if (!win) {

      alert(editorText("popupBlocked"));

    }

    return win;

  }



  function broadcastPause(payload) {

    try {

      const channel = new BroadcastChannel(CHANNEL_NAME);

      channel.postMessage({ type: "pause", ...payload });

      channel.close();

    } catch { /* ignore */ }

  }



  function broadcastResume(payload) {

    try {

      const channel = new BroadcastChannel(CHANNEL_NAME);

      channel.postMessage({ type: "resume", ...payload });

      channel.close();

    } catch { /* ignore */ }

  }



  function bindEditorChannel(handlers) {

    try {

      const channel = new BroadcastChannel(CHANNEL_NAME);

      channel.onmessage = (event) => {

        const msg = event.data;

        if (!msg?.type) return;

        handlers?.[msg.type]?.(msg);

      };

      return channel;

    } catch {

      return null;

    }

  }



  global.ScriptDebug = {

    SESSION_KEY,

    CHANNEL_NAME,

    loadRange,

    setStart,

    setEnd,

    clearRange,

    hasRange,

    validateRange,

    loadPrefs,

    savePrefs,

    clearDebugState,

    openDebugPlayer,

    broadcastPause,

    broadcastResume,

    bindEditorChannel,

  };

})(window);

