(function () {

  "use strict";



  const els = {

    title: document.getElementById("dp-title"),

    status: document.getElementById("dp-status"),

    modeLabel: document.getElementById("dp-mode-label"),

    frame: document.getElementById("game-frame"),

    chapter: document.getElementById("dp-chapter"),

    step: document.getElementById("dp-step"),

    lines: document.getElementById("dp-lines"),

    keys: document.getElementById("dp-keys"),

    vars: document.getElementById("dp-vars"),

    btnContinue: document.getElementById("btn-continue"),

  };



  let session = null;

  let paused = false;



  function readSession() {

    try {

      const raw = sessionStorage.getItem(ScriptDebug.SESSION_KEY);

      return raw ? JSON.parse(raw) : null;

    } catch {

      return null;

    }

  }



  function modeText() {

    if (!session?.startLine || !session?.endLine) return "区间调试";

    const originLabel =

      session.debugOrigin === "chapter" ? "本章开头跃进" : "游戏开头跃进";

    return `${originLabel} · 第 ${session.startLine} 行 → 第 ${session.endLine} 行`;

  }



  function setStatus(text, ok = false) {

    els.status.textContent = text;

    els.status.style.color = ok ? "var(--dp-ok)" : "";

  }



  function pauseStatusText(info) {

    if (info.reason === "start") return `已进入断点区间 · 第 ${info.lines?.[0] ?? "?"} 行`;

    if (info.reason === "end") return `已到达终点 · 第 ${info.lines?.[0] ?? "?"} 行（点下一步执行后结束）`;

    if (info.reason === "step") {

      const line = info.lines?.[0];

      return line != null ? `逐步执行 · 第 ${line} 行` : "逐步执行";

    }

    const line = info.lines?.[0];

    return line != null ? `已暂停 · 第 ${line} 行` : "已暂停";

  }



  function setPausedUI(info) {

    paused = true;

    els.btnContinue.disabled = false;

    els.chapter.textContent = info.chapterId || session?.targetChapterId || "—";

    els.step.textContent =

      info.stepIndex != null ? String(info.stepIndex + 1) : "—";

    els.lines.textContent =

      Array.isArray(info.lines) && info.lines.length

        ? info.lines.join(", ")

        : "—";

    els.keys.textContent = JSON.stringify(info.keys || {}, null, 2);

    els.vars.textContent = JSON.stringify(info.vars || {}, null, 2);

    setStatus(pauseStatusText(info), true);



    ScriptDebug.broadcastPause({

      gameId: session?.gameId || "",

      script: info.chapterId || session?.targetChapterId || "",

      line: info.lines?.[0] ?? null,

      stepIndex: info.stepIndex,

    });

  }



  function setRunningUI(text) {

    paused = false;

    els.btnContinue.disabled = true;

    setStatus(text || "运行中…");

    ScriptDebug.broadcastResume({

      gameId: session?.gameId || "",

      script: session?.targetChapterId || session?.chapterId || "",

    });

  }



  function postToGame(message) {

    if (!els.frame.contentWindow) return;

    els.frame.contentWindow.postMessage(message, "*");

  }



  function startGame() {

    if (!session?.gameUrl) {

      setStatus("调试会话无效，请从剧本编辑器重新运行");

      return;

    }

    els.title.textContent = `区间调试 · ${session.targetChapterId || session.chapterId}`;

    els.chapter.textContent = session.targetChapterId || session.chapterId;

    if (els.modeLabel) els.modeLabel.textContent = modeText();

    els.frame.src = session.gameUrl;

  }



  window.addEventListener("message", (event) => {

    const msg = event.data;

    if (!msg || typeof msg.type !== "string") return;



    if (msg.type === "vn-debug-ready") {

      postToGame({

        type: "vn-debug-init",

        startLine: session?.startLine,

        endLine: session?.endLine,

        targetChapterId: session?.targetChapterId || session?.chapterId,

        debugOrigin: session?.debugOrigin || "game",

        startStep: 0,

      });

      const leapLabel =

        session?.debugOrigin === "chapter"

          ? "从本章开头跃进…"

          : "从游戏开头跃进…";

      setStatus(leapLabel);

      return;

    }



    if (msg.type === "vn-debug-pause") {

      setPausedUI(msg);

      return;

    }



    if (msg.type === "vn-debug-choice-wait") {

      setRunningUI(`等待选择${msg.line != null ? ` · 第 ${msg.line} 行` : ""}`);

      return;

    }



    if (msg.type === "vn-debug-range-end") {

      paused = false;

      els.btnContinue.disabled = true;

      ScriptDebug.clearDebugState();

      setStatus("已到达终点，区间调试结束", true);

      ScriptDebug.broadcastResume({

        gameId: session?.gameId || "",

        script: msg.chapterId || session?.targetChapterId || "",

      });

      return;

    }



    if (msg.type === "vn-debug-range-miss") {

      paused = false;

      els.btnContinue.disabled = true;

      ScriptDebug.clearDebugState();

      const hint = msg.message || `未到达断点区间（起点第 ${msg.startLine ?? "?"} 行）`;

      setStatus(hint, true);

      ScriptDebug.broadcastResume({

        gameId: session?.gameId || "",

        script: msg.targetChapter || session?.targetChapterId || "",

      });

      return;

    }



    if (msg.type === "vn-debug-path-error") {

      paused = false;

      els.btnContinue.disabled = true;

      ScriptDebug.clearDebugState();

      setStatus(msg.message || "线路不通", true);

      ScriptDebug.broadcastResume({

        gameId: session?.gameId || "",

        script: session?.targetChapterId || session?.chapterId || "",

      });

      return;

    }



    if (msg.type === "vn-debug-end") {

      paused = false;

      els.btnContinue.disabled = true;

      setStatus("剧本已执行完毕", true);

      ScriptDebug.broadcastResume({

        gameId: session?.gameId || "",

        script: msg.chapterId || session?.targetChapterId || "",

      });

      return;

    }



    if (msg.type === "vn-debug-jump") {

      paused = false;

      els.btnContinue.disabled = true;

      setStatus(`跳转剧本：${msg.targetChapter}（本章调试结束）`);

      ScriptDebug.broadcastResume({

        gameId: session?.gameId || "",

        script: session?.targetChapterId || session?.chapterId || "",

      });

    }

  });



  els.btnContinue.addEventListener("click", () => {

    if (!paused) return;

    setRunningUI();

    postToGame({ type: "vn-debug-continue" });

  });



  session = readSession();

  startGame();

})();

