/**
 * 动画编辑器布局拖拽：预览区左/右/下三条边可调整侧栏、工具栏、时间轴尺寸。
 * 通过 CSS 变量驱动，其它面板由 flex 自适应剩余空间。
 */
(function (root) {
  const STORAGE_KEY = "ae_layout_v1";

  const DEFAULTS = {
    sidebarW: 220,
    toolsRailW: 248,
    timelineH: 260,
  };

  /** 各区域宽度/高度的允许范围（px） */
  const LIMITS = {
    sidebarW: [160, 400],
    toolsRailW: [180, 420],
    timelineH: [160, 480],
  };

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function loadSizes() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULTS };
      const parsed = JSON.parse(raw);
      return {
        sidebarW: Number(parsed.sidebarW) || DEFAULTS.sidebarW,
        toolsRailW: Number(parsed.toolsRailW) || DEFAULTS.toolsRailW,
        timelineH: Number(parsed.timelineH) || DEFAULTS.timelineH,
      };
    } catch {
      return { ...DEFAULTS };
    }
  }

  function saveSizes(sizes) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sizes));
    } catch {
      /* 隐私模式等场景下忽略持久化失败 */
    }
  }

  function applySizes(sizes) {
    const el = document.documentElement;
    el.style.setProperty("--ae-sidebar-w", `${sizes.sidebarW}px`);
    el.style.setProperty("--ae-tools-rail-w", `${sizes.toolsRailW}px`);
    el.style.setProperty("--ae-timeline-h", `${sizes.timelineH}px`);
  }

  function readSizesFromCss() {
    const cs = getComputedStyle(document.documentElement);
    return {
      sidebarW: parseFloat(cs.getPropertyValue("--ae-sidebar-w")) || DEFAULTS.sidebarW,
      toolsRailW: parseFloat(cs.getPropertyValue("--ae-tools-rail-w")) || DEFAULTS.toolsRailW,
      timelineH: parseFloat(cs.getPropertyValue("--ae-timeline-h")) || DEFAULTS.timelineH,
    };
  }

  /**
   * @param {HTMLElement} handle
   * @param {"sidebar"|"tools-rail"|"timeline"} kind
   * @param {{ onLayoutChange?: () => void, onLayoutEnd?: () => void }} callbacks
   */
  function bindHandle(handle, kind, callbacks) {
    handle.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      const startX = e.clientX;
      const startY = e.clientY;
      const startSizes = readSizesFromCss();

      handle.setPointerCapture(e.pointerId);
      handle.classList.add("is-dragging");
      document.body.classList.add("ae-is-layout-resizing");

      const onMove = (ev) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        const sizes = { ...startSizes };

        if (kind === "sidebar") {
          // 左缘向左拖：侧栏变窄，预览变宽
          sizes.sidebarW = clamp(
            startSizes.sidebarW + dx,
            LIMITS.sidebarW[0],
            LIMITS.sidebarW[1],
          );
        } else if (kind === "tools-rail") {
          // 右缘向右拖：工具栏变窄，预览变宽
          sizes.toolsRailW = clamp(
            startSizes.toolsRailW - dx,
            LIMITS.toolsRailW[0],
            LIMITS.toolsRailW[1],
          );
        } else if (kind === "timeline") {
          // 下缘向下拖：时间轴变矮，预览区变高
          sizes.timelineH = clamp(
            startSizes.timelineH - dy,
            LIMITS.timelineH[0],
            LIMITS.timelineH[1],
          );
        }

        applySizes(sizes);
        callbacks.onLayoutChange?.();
      };

      const onUp = (ev) => {
        handle.releasePointerCapture(ev.pointerId);
        handle.classList.remove("is-dragging");
        document.body.classList.remove("ae-is-layout-resizing");
        handle.removeEventListener("pointermove", onMove);
        handle.removeEventListener("pointerup", onUp);
        handle.removeEventListener("pointercancel", onUp);
        saveSizes(readSizesFromCss());
        callbacks.onLayoutEnd?.();
      };

      handle.addEventListener("pointermove", onMove);
      handle.addEventListener("pointerup", onUp);
      handle.addEventListener("pointercancel", onUp);
    });
  }

  /**
   * @param {{ onLayoutChange?: () => void, onLayoutEnd?: () => void }} [options]
   */
  function init(options = {}) {
    applySizes(loadSizes());

    const panel = document.querySelector(".ae-preview-panel");
    const stage = document.querySelector(".ae-preview-stage");
    if (!panel || !stage) return;

    const left = panel.querySelector('[data-resize="sidebar"]');
    const right = panel.querySelector('[data-resize="tools-rail"]');
    const bottom = stage.querySelector('[data-resize="timeline"]');

    if (left) bindHandle(left, "sidebar", options);
    if (right) bindHandle(right, "tools-rail", options);
    if (bottom) bindHandle(bottom, "timeline", options);
  }

  root.AnimationLayoutResize = { init };
})(typeof window !== "undefined" ? window : globalThis);
