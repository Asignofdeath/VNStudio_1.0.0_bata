/**
 * Wheel of Fate 启动 Splash：符文环 + 辐条结构（非抽奖转盘造型）。
 * 由 studio.js 在 bootstrap 时调用 StudioSplash.init()。
 */
(function (root) {
  "use strict";

  const CX = 100;
  const CY = 100;
  const SPOKES = 12;
  const RUNES = 12;
  const SPLASH_TOTAL_MS = 2400;
  const SIGIL_GLOW_MS = 1750;
  const SKIP_SPLASH_KEY = "vn_skip_splash";

  const NS = "http://www.w3.org/2000/svg";

  function polar(cx, cy, r, deg) {
    const rad = ((deg - 90) * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  }

  /** 圆环上一段弧线（用于符文刻度，非扇形填色） */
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

  /** 中心命运印记：罗盘式八角星 + 菱形芯 */
  function buildSigil() {
    const sigil = el("g", { class: "vn-wheel-sigil" });

    sigil.appendChild(
      el("circle", {
        cx: CX,
        cy: CY,
        r: 20,
        fill: "none",
        stroke: "currentColor",
        "stroke-width": 1.2,
        opacity: 0.55,
      })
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
        })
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
      })
    );

    sigil.appendChild(
      el("circle", {
        cx: CX,
        cy: CY,
        r: 2.5,
        fill: "currentColor",
        opacity: 0.95,
      })
    );

    return sigil;
  }

  /**
   * 固定外框：双环 + 菱形锚点（不旋转，避免抽奖指针感）
   * @param {SVGSVGElement} svg
   */
  function buildFrame(svg) {
    const frame = el("g", { class: "vn-wheel-frame" });

    frame.appendChild(
      el("circle", {
        cx: CX,
        cy: CY,
        r: 94,
        fill: "none",
        stroke: "currentColor",
        "stroke-width": 0.8,
        opacity: 0.2,
      })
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
      })
    );

    for (let i = 0; i < SPOKES; i++) {
      const deg = i * (360 / SPOKES);
      const p = polar(CX, CY, 88, deg);
      const mark = el("polygon", {
        points: `${p.x},${p.y - 3} ${p.x + 2.6},${p.y} ${p.x},${p.y + 3} ${p.x - 2.6},${p.y}`,
        fill: "currentColor",
        opacity: 0.35,
        transform: `rotate(${deg} ${p.x} ${p.y})`,
      });
      frame.appendChild(mark);
    }

    svg.appendChild(frame);
  }

  /**
   * 主轮：辐条 + 同心圆 + 弧段符文（线框结构，无饼图分格）
   * @param {SVGSVGElement} svg
   */
  function buildWheel(svg) {
    if (!svg) return;

    while (svg.firstChild) {
      svg.removeChild(svg.firstChild);
    }

    buildFrame(svg);

    const outerGroup = el("g", { class: "vn-wheel-ring vn-wheel-ring--outer" });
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
      })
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
        })
      );
    }
    svg.appendChild(outerGroup);

    const mainGroup = el("g", { class: "vn-wheel-ring vn-wheel-ring--main" });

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
        })
      );
    });

    const runeStep = 360 / RUNES;
    const runeArc = 10;
    for (let i = 0; i < RUNES; i++) {
      const start = i * runeStep + 4;
      const end = start + runeArc;
      mainGroup.appendChild(
        el("path", {
          class: "vn-wheel-rune",
          d: arcPath(CX, CY, 62, start, end),
          fill: "none",
          stroke: "currentColor",
          "stroke-width": 2,
          "stroke-linecap": "round",
          opacity: 0.45,
        })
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
        })
      );
    }

    mainGroup.appendChild(buildSigil());
    svg.appendChild(mainGroup);
  }

  function finishSplash(splash) {
    if (!splash || !splash.isConnected) return;

    splash.classList.add("is-done");
    document.body.classList.remove("vn-splash-active");

    const remove = () => {
      splash.remove();
    };

    splash.addEventListener("transitionend", remove, { once: true });
    window.setTimeout(remove, 700);
  }

  /** 工作台返回首页时由 game-hub 写入，本次不播启动动画 */
  function shouldSkipSplash() {
    if (document.documentElement.classList.contains("vn-skip-splash")) {
      return true;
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

  function dismissSplash(splash) {
    if (splash?.isConnected) splash.remove();
    document.body.classList.remove("vn-splash-active");
    document.documentElement.classList.remove("vn-skip-splash");
  }

  /** 标记下次进入 studio 时跳过启动动画（工作台返回用） */
  function markSkipNext() {
    try {
      sessionStorage.setItem(SKIP_SPLASH_KEY, "1");
    } catch {
      /* ignore */
    }
  }

  /** 启动动画；若用户偏好减少动效则直接跳过 */
  function init() {
    const splash = document.getElementById("vn-splash");
    if (!splash) return;

    if (shouldSkipSplash()) {
      dismissSplash(splash);
      return;
    }

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      dismissSplash(splash);
      return;
    }

    const svg = document.getElementById("vn-splash-wheel");
    buildWheel(svg);

    document.body.classList.add("vn-splash-active");

    window.setTimeout(() => {
      splash.querySelector(".vn-wheel-sigil")?.classList.add("is-active");
      splash.querySelector(".vn-wheel-ring--main")?.classList.add("is-settled");
    }, SIGIL_GLOW_MS);

    window.setTimeout(() => {
      finishSplash(splash);
    }, SPLASH_TOTAL_MS);
  }

  root.StudioSplash = {
    SKIP_SPLASH_KEY,
    init,
    buildWheel,
    markSkipNext,
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
