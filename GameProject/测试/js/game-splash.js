/**
 * 游戏标题页启动 LOGO（index.html 专用）
 *
 * 在玩家从启动项进入标题页时展示；不介入 game.html / 剧本视频层。
 * 配置来自 publish.json.splash（发行信息页）。
 */
(function (root) {
  "use strict";

  const CX = 100;
  const CY = 100;
  const SPOKES = 12;
  const RUNES = 12;
  const SPLASH_TOTAL_MS = 2400;
  const SIGIL_GLOW_MS = 1750;
  /** 与 game.js 回标题写入的 key 保持一致 */
  const SKIP_SPLASH_KEY = "vn_game_skip_splash";
  const NS = "http://www.w3.org/2000/svg";

  function polar(cx, cy, r, deg) {
    const rad = ((deg - 90) * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  }

  function arcPath(cx, cy, r, startDeg, endDeg) {
    const s = polar(cx, cy, r, startDeg);
    const e = polar(cx, cy, r, endDeg);
    const large = endDeg - startDeg > 180 ? 1 : 0;
    return `M ${s.x} ${s.y} A ${r} ${r} 0 ${large} 1 ${e.x} ${e.y}`;
  }

  function el(name, attrs = {}) {
    const node = document.createElementNS(NS, name);
    Object.entries(attrs).forEach(([key, value]) => {
      node.setAttribute(key, String(value));
    });
    return node;
  }

  function buildSigil() {
    const sigil = el("g", { class: "game-splash-sigil" });
    sigil.appendChild(
      el("circle", {
        cx: CX,
        cy: CY,
        r: 20,
        fill: "none",
        stroke: "currentColor",
        "stroke-width": 1.2,
        opacity: 0.55,
      }),
    );
    for (let i = 0; i < 8; i++) {
      const deg = i * 45;
      const inner = polar(CX, CY, 6, deg);
      const outer = polar(CX, CY, 17, deg);
      sigil.appendChild(
        el("line", {
          x1: inner.x,
          y1: inner.y,
          x2: outer.x,
          y2: outer.y,
          stroke: "currentColor",
          "stroke-width": 1,
          opacity: 0.7,
        }),
      );
    }
    const diamond = [
      polar(CX, CY, 7, 0),
      polar(CX, CY, 7, 90),
      polar(CX, CY, 7, 180),
      polar(CX, CY, 7, 270),
    ];
    sigil.appendChild(
      el("polygon", {
        points: `${diamond[0].x},${diamond[0].y} ${diamond[1].x},${diamond[1].y} ${diamond[2].x},${diamond[2].y} ${diamond[3].x},${diamond[3].y}`,
        fill: "none",
        stroke: "currentColor",
        "stroke-width": 1.4,
        opacity: 0.9,
      }),
    );
    sigil.appendChild(
      el("circle", {
        cx: CX,
        cy: CY,
        r: 2.5,
        fill: "currentColor",
        opacity: 0.95,
      }),
    );
    return sigil;
  }

  function buildFrame(svg) {
    const frame = el("g", { class: "game-splash-frame" });
    frame.appendChild(
      el("circle", {
        cx: CX,
        cy: CY,
        r: 94,
        fill: "none",
        stroke: "currentColor",
        "stroke-width": 0.8,
        opacity: 0.2,
      }),
    );
    frame.appendChild(
      el("circle", {
        cx: CX,
        cy: CY,
        r: 88,
        fill: "none",
        stroke: "currentColor",
        "stroke-width": 1.4,
        opacity: 0.35,
      }),
    );
    for (let i = 0; i < SPOKES; i++) {
      const deg = i * (360 / SPOKES);
      const p = polar(CX, CY, 88, deg);
      frame.appendChild(
        el("polygon", {
          points: `${p.x},${p.y - 3} ${p.x + 2.6},${p.y} ${p.x},${p.y + 3} ${p.x - 2.6},${p.y}`,
          fill: "currentColor",
          opacity: 0.35,
          transform: `rotate(${deg} ${p.x} ${p.y})`,
        }),
      );
    }
    svg.appendChild(frame);
  }

  function buildWheel(svg) {
    if (!svg) return;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    buildFrame(svg);

    const outerGroup = el("g", { class: "game-splash-ring game-splash-ring--outer" });
    outerGroup.appendChild(
      el("circle", {
        cx: CX,
        cy: CY,
        r: 80,
        fill: "none",
        stroke: "currentColor",
        "stroke-width": 0.6,
        opacity: 0.22,
        "stroke-dasharray": "3 7",
      }),
    );
    for (let i = 0; i < 24; i++) {
      const deg = i * 15;
      const p = polar(CX, CY, 76, deg);
      outerGroup.appendChild(
        el("circle", {
          cx: p.x,
          cy: p.y,
          r: 1.1,
          fill: "currentColor",
          opacity: i % 2 === 0 ? 0.35 : 0.18,
        }),
      );
    }
    svg.appendChild(outerGroup);

    const mainGroup = el("g", { class: "game-splash-ring game-splash-ring--main" });
    [38, 54, 70].forEach((r, idx) => {
      mainGroup.appendChild(
        el("circle", {
          cx: CX,
          cy: CY,
          r,
          fill: "none",
          stroke: "currentColor",
          "stroke-width": idx === 1 ? 1 : 0.7,
          opacity: 0.25 + idx * 0.08,
        }),
      );
    });

    const runeStep = 360 / RUNES;
    const runeArc = 10;
    for (let i = 0; i < RUNES; i++) {
      const start = i * runeStep + 4;
      const end = start + runeArc;
      mainGroup.appendChild(
        el("path", {
          class: "game-splash-rune",
          d: arcPath(CX, CY, 62, start, end),
          fill: "none",
          stroke: "currentColor",
          "stroke-width": 2,
          "stroke-linecap": "round",
          opacity: 0.45,
        }),
      );
    }

    for (let i = 0; i < SPOKES; i++) {
      const deg = i * (360 / SPOKES);
      const inner = polar(CX, CY, 24, deg);
      const outer = polar(CX, CY, 72, deg);
      mainGroup.appendChild(
        el("line", {
          x1: inner.x,
          y1: inner.y,
          x2: outer.x,
          y2: outer.y,
          stroke: "currentColor",
          "stroke-width": i % 3 === 0 ? 1.1 : 0.6,
          opacity: i % 3 === 0 ? 0.5 : 0.28,
        }),
      );
    }

    mainGroup.appendChild(buildSigil());
    svg.appendChild(mainGroup);
  }

  function getHost() {
    return document.getElementById("game-splash");
  }

  /** 彻底移除遮罩，避免黑层残留挡住标题 */
  function dismissHost(host) {
    if (host?.isConnected) host.remove();
    document.body.classList.remove("game-splash-active");
    document.documentElement.classList.remove("game-splash-skip");
  }

  function fadeOutHost(host) {
    return new Promise((resolve) => {
      if (!host || !host.isConnected) {
        resolve();
        return;
      }
      host.classList.add("is-done");
      document.body.classList.remove("game-splash-active");
      const done = () => {
        dismissHost(host);
        resolve();
      };
      host.addEventListener("transitionend", done, { once: true });
      window.setTimeout(done, 700);
    });
  }

  /**
   * 回标题 / UI 预览 / 显式 skip 时跳过本次 LOGO。
   * preview=1 来自 UI 编辑器标题预览，不应播发行动画。
   */
  function shouldSkipSplash() {
    if (document.documentElement.classList.contains("game-splash-skip")) return true;
    try {
      const params = new URLSearchParams(location.search);
      if (params.get("preview") === "1") return true;
      if (params.get("skipSplash") === "1") return true;
    } catch {
      /* ignore */
    }
    try {
      if (sessionStorage.getItem(SKIP_SPLASH_KEY) === "1") {
        sessionStorage.removeItem(SKIP_SPLASH_KEY);
        return true;
      }
    } catch {
      /* ignore */
    }
    return false;
  }

  /** 游戏内返回标题时调用，避免再次播 LOGO */
  function markSkipNext() {
    try {
      sessionStorage.setItem(SKIP_SPLASH_KEY, "1");
    } catch {
      /* ignore */
    }
  }

  async function loadSplashConfig() {
    try {
      const res = await fetch("publish.json", { cache: "no-store" });
      if (!res.ok) return { mode: "none", videoFile: "", skippable: true };
      const data = await res.json();
      const splash = data?.splash && typeof data.splash === "object" ? data.splash : {};
      const mode = String(splash.mode || "none").trim();
      return {
        mode: mode === "web" || mode === "video" ? mode : "none",
        videoFile: typeof splash.videoFile === "string" ? splash.videoFile.trim() : "",
        skippable: splash.skippable !== false,
      };
    } catch {
      return { mode: "none", videoFile: "", skippable: true };
    }
  }

  function playWebSplash(host) {
    return new Promise((resolve) => {
      host.innerHTML = `
        <div class="game-splash-inner">
          <div class="game-splash-wheel-wrap">
            <svg id="game-splash-wheel" class="game-splash-wheel" viewBox="0 0 200 200" aria-hidden="true"></svg>
          </div>
        </div>
      `;
      host.hidden = false;
      document.body.classList.add("game-splash-active");
      buildWheel(document.getElementById("game-splash-wheel"));

      window.setTimeout(() => {
        host.querySelector(".game-splash-sigil")?.classList.add("is-active");
        host.querySelector(".game-splash-ring--main")?.classList.add("is-settled");
      }, SIGIL_GLOW_MS);

      window.setTimeout(() => {
        fadeOutHost(host).then(resolve);
      }, SPLASH_TOTAL_MS);
    });
  }

  function playVideoSplash(host, cfg) {
    return new Promise((resolve) => {
      const file = String(cfg.videoFile || "").trim();
      if (!file) {
        dismissHost(host);
        resolve();
        return;
      }

      host.innerHTML = "";
      host.hidden = false;
      host.classList.add("game-splash--video");
      document.body.classList.add("game-splash-active");

      const video = document.createElement("video");
      video.className = "game-splash-video";
      video.src = file;
      video.playsInline = true;
      video.preload = "auto";
      video.setAttribute("playsinline", "");
      // 启动 LOGO：默认静音以保证自动播放；点击跳过不受影响
      video.muted = true;
      video.autoplay = true;
      host.appendChild(video);

      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        try {
          video.pause();
        } catch {
          /* ignore */
        }
        video.removeAttribute("src");
        try {
          video.load();
        } catch {
          /* ignore */
        }
        fadeOutHost(host).then(resolve);
      };

      const failSafe = () => {
        // 失败时直接清 DOM，不留黑层
        if (settled) return;
        settled = true;
        dismissHost(host);
        resolve();
      };

      video.addEventListener("ended", finish, { once: true });
      video.addEventListener("error", failSafe, { once: true });

      if (cfg.skippable !== false) {
        const onSkip = (e) => {
          e.preventDefault();
          finish();
        };
        host.addEventListener("click", onSkip, { once: true });
        window.addEventListener("keydown", onSkip, { once: true });
      }

      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => failSafe());
      }
    });
  }

  /**
   * 运行启动 LOGO；结束后标题页才继续交互初始化。
   * @returns {Promise<void>}
   */
  async function run() {
    const host = getHost();
    if (!host) return;

    if (shouldSkipSplash()) {
      dismissHost(host);
      return;
    }

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const cfg = await loadSplashConfig();

    if (cfg.mode === "none") {
      dismissHost(host);
      return;
    }

    if (cfg.mode === "web") {
      if (reducedMotion) {
        dismissHost(host);
        return;
      }
      await playWebSplash(host);
      return;
    }

    if (cfg.mode === "video") {
      await playVideoSplash(host, cfg);
      return;
    }

    dismissHost(host);
  }

  root.GameSplash = {
    SKIP_SPLASH_KEY,
    run,
    markSkipNext,
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
