/**
 * 自由写作：画布图形（SVG）
 */
(function (global) {
  "use strict";

  const KINDS = ["arrow", "rect", "circle", "correct", "wrong", "bulb"];

  const DEFAULT_COLORS = {
    arrow: "#c4a882",
    rect: "#c4a882",
    circle: "#c4a882",
    correct: "#6ab04c",
    wrong: "#eb4d4b",
    bulb: "#f9ca24",
  };

  const DEFAULT_SIZES = {
    arrow: { w: 160, h: 80 },
    rect: { w: 160, h: 100 },
    circle: { w: 100, h: 100 },
    correct: { w: 88, h: 88 },
    wrong: { w: 88, h: 88 },
    bulb: { w: 88, h: 110 },
  };

  function normalizeKind(kind) {
    const k = String(kind || "rect").trim();
    return KINDS.includes(k) ? k : "rect";
  }

  function defaultColor(kind) {
    return DEFAULT_COLORS[normalizeKind(kind)] || DEFAULT_COLORS.rect;
  }

  function defaultSize(kind) {
    return { ...(DEFAULT_SIZES[normalizeKind(kind)] || { w: 120, h: 120 }) };
  }

  function svgPaths(kind) {
    switch (normalizeKind(kind)) {
      case "arrow":
        return `<path d="M8 35 H58 V22 L92 50 L58 78 V65 H8 Z" fill="currentColor"></path>`;
      case "rect":
        return `<rect x="8" y="14" width="84" height="72" rx="6" fill="none" stroke="currentColor" stroke-width="7"></rect>`;
      case "circle":
        return `<ellipse cx="50" cy="50" rx="40" ry="40" fill="none" stroke="currentColor" stroke-width="7"></ellipse>`;
      case "correct":
        return `<path d="M18 52 L42 76 L82 28" fill="none" stroke="currentColor" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"></path>`;
      case "wrong":
        return `<path d="M25 25 L75 75 M75 25 L25 75" fill="none" stroke="currentColor" stroke-width="11" stroke-linecap="round"></path>`;
      case "bulb":
        return `<path d="M50 10 C30 10 18 28 18 44 C18 58 28 64 32 70 V78 C32 83 36 87 41 87 H59 C64 87 68 83 68 78 V70 C72 64 82 58 82 44 C82 28 70 10 50 10 Z" fill="currentColor"></path><rect x="40" y="88" width="20" height="8" rx="2" fill="currentColor"></rect>`;
      default:
        return svgPaths("rect");
    }
  }

  function renderSvg(kind, color) {
    const c = color || defaultColor(kind);
    return `<svg class="we-shape-svg" viewBox="0 0 100 100" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" style="color:${c}">${svgPaths(kind)}</svg>`;
  }

  global.WritingShapes = {
    KINDS,
    normalizeKind,
    defaultColor,
    defaultSize,
    renderSvg,
  };
})(window);
