/**
 * 无限画布：平移、缩放、点阵网格
 */
(function (global) {
  "use strict";

  const DEFAULT_GRID = {
    gridSize: 24,
    dotSize: 1.2,
    dotColor: "rgba(196, 168, 130, 0.22)",
    lineColor: "rgba(42, 48, 64, 0.45)",
  };

  const DEFAULT_ZOOM = { min: 0.15, max: 3 };

  class InfiniteCanvas {
    /**
     * @param {object} opts
     * @param {HTMLElement} opts.container
     * @param {HTMLCanvasElement} opts.gridCanvas
     * @param {HTMLElement[]} opts.layers - 随画布变换的层（节点、连线等）
     * @param {() => void} [opts.onChange]
     * @param {() => void} [opts.onBlankClick]
     */
    constructor(opts) {
      this.container = opts.container;
      this.gridCanvas = opts.gridCanvas;
      this.layers = opts.layers || [];
      this.onChange = opts.onChange || (() => {});
      this.onBlankClick = opts.onBlankClick || (() => {});
      this.grid = { ...DEFAULT_GRID, ...(opts.grid || {}) };
      this.zoomCfg = { ...DEFAULT_ZOOM, ...(opts.zoom || {}) };

      this.state = {
        scale: 1,
        offsetX: 0,
        offsetY: 0,
        isPanning: false,
        lastMouseX: 0,
        lastMouseY: 0,
        moved: false,
      };

      this._onResize = () => this.resize();
      this._onMouseDown = (e) => this._handleMouseDown(e);
      this._onMouseMove = (e) => this._handleMouseMove(e);
      this._onMouseUp = () => this._handleMouseUp();
      this._onWheel = (e) => this._handleWheel(e);

      // 侧栏折叠等导致容器尺寸变化时，需重绘网格（window.resize 不会触发）
      this._resizeObserver =
        typeof ResizeObserver !== "undefined"
          ? new ResizeObserver(() => this.resize())
          : null;

      this._bind();
      this.resize();
    }

    getViewport() {
      return {
        scale: this.state.scale,
        offsetX: this.state.offsetX,
        offsetY: this.state.offsetY,
      };
    }

    setViewport(vp) {
      if (!vp) return;
      this.state.scale = vp.scale ?? 1;
      this.state.offsetX = vp.offsetX ?? 0;
      this.state.offsetY = vp.offsetY ?? 0;
      this.redraw();
    }

    /**
     * 视口坐标（clientX/clientY）→ 画布世界坐标
     */
    screenToWorld(clientX, clientY) {
      const rect = this.container.getBoundingClientRect();
      const localX = clientX - rect.left;
      const localY = clientY - rect.top;
      return {
        x: (localX - this.state.offsetX) / this.state.scale,
        y: (localY - this.state.offsetY) / this.state.scale,
      };
    }

    /** 画布世界坐标 → 视口坐标 */
    worldToScreen(worldX, worldY) {
      const rect = this.container.getBoundingClientRect();
      return {
        x: worldX * this.state.scale + this.state.offsetX + rect.left,
        y: worldY * this.state.scale + this.state.offsetY + rect.top,
      };
    }

    zoom(factor, centerX, centerY) {
      const newScale = Math.max(
        this.zoomCfg.min,
        Math.min(this.zoomCfg.max, this.state.scale * factor),
      );
      if (newScale === this.state.scale) return;

      const rect = this.container.getBoundingClientRect();
      const cx = centerX !== undefined ? centerX - rect.left : rect.width / 2;
      const cy = centerY !== undefined ? centerY - rect.top : rect.height / 2;
      const ratio = newScale / this.state.scale;

      this.state.offsetX = cx - (cx - this.state.offsetX) * ratio;
      this.state.offsetY = cy - (cy - this.state.offsetY) * ratio;
      this.state.scale = newScale;
      this.redraw();
    }

    resetView() {
      this.state.scale = 1;
      this.state.offsetX = 0;
      this.state.offsetY = 0;
      this.redraw();
    }

    fitBounds(bounds, padding = 80) {
      if (!bounds) return;
      const rect = this.container.getBoundingClientRect();
      const w = bounds.maxX - bounds.minX || 1;
      const h = bounds.maxY - bounds.minY || 1;
      const scaleX = (rect.width - padding * 2) / w;
      const scaleY = (rect.height - padding * 2) / h;
      const scale = Math.max(
        this.zoomCfg.min,
        Math.min(this.zoomCfg.max, Math.min(scaleX, scaleY, 1)),
      );
      const cx = (bounds.minX + bounds.maxX) / 2;
      const cy = (bounds.minY + bounds.maxY) / 2;

      this.state.scale = scale;
      this.state.offsetX = rect.width / 2 - cx * scale;
      this.state.offsetY = rect.height / 2 - cy * scale;
      this.redraw();
    }

    redraw() {
      this._drawGrid();
      this._applyLayerTransform();
      this.onChange(this.getViewport());
    }

    resize() {
      const rect = this.container.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      this.gridCanvas.width = Math.floor(rect.width * dpr);
      this.gridCanvas.height = Math.floor(rect.height * dpr);
      this.gridCanvas.style.width = `${rect.width}px`;
      this.gridCanvas.style.height = `${rect.height}px`;
      this.redraw();
    }

    isBlankTarget(target) {
      return (
        target === this.container ||
        target === this.gridCanvas ||
        target.classList?.contains("flow-connections-layer")
      );
    }

    destroy() {
      this._resizeObserver?.disconnect();
      window.removeEventListener("resize", this._onResize);
      this.container.removeEventListener("mousedown", this._onMouseDown);
      document.removeEventListener("mousemove", this._onMouseMove);
      document.removeEventListener("mouseup", this._onMouseUp);
      this.container.removeEventListener("wheel", this._onWheel);
    }

    _bind() {
      this._resizeObserver?.observe(this.container);
      window.addEventListener("resize", this._onResize);
      this.container.addEventListener("mousedown", this._onMouseDown);
      document.addEventListener("mousemove", this._onMouseMove);
      document.addEventListener("mouseup", this._onMouseUp);
      this.container.addEventListener("wheel", this._onWheel, { passive: false });
      this.container.style.cursor = "grab";
    }

    _handleMouseDown(e) {
      if (e.button !== 0) return;
      if (!this.isBlankTarget(e.target)) return;

      this.state.isPanning = true;
      this.state.moved = false;
      this.state.lastMouseX = e.clientX;
      this.state.lastMouseY = e.clientY;
      this.container.style.cursor = "grabbing";
    }

    _handleMouseMove(e) {
      if (!this.state.isPanning) return;

      const dx = e.clientX - this.state.lastMouseX;
      const dy = e.clientY - this.state.lastMouseY;
      if (dx || dy) this.state.moved = true;

      this.state.offsetX += dx;
      this.state.offsetY += dy;
      this.state.lastMouseX = e.clientX;
      this.state.lastMouseY = e.clientY;
      this.redraw();
    }

    _handleMouseUp() {
      const wasPan = this.state.isPanning;
      const moved = this.state.moved;
      this.state.isPanning = false;
      this.container.style.cursor = "grab";
      if (wasPan && !moved) {
        this.onBlankClick();
      }
    }

    _handleWheel(e) {
      if (e.target.closest?.(".flow-modal, .flow-context-menu")) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      this.zoom(factor, e.clientX, e.clientY);
    }

    _applyLayerTransform() {
      const t = `translate(${this.state.offsetX}px, ${this.state.offsetY}px) scale(${this.state.scale})`;
      for (const layer of this.layers) {
        layer.style.transform = t;
        layer.style.transformOrigin = "0 0";
      }
    }

    _drawGrid() {
      const ctx = this.gridCanvas.getContext("2d");
      const dpr = window.devicePixelRatio || 1;
      const w = this.gridCanvas.width;
      const h = this.gridCanvas.height;
      const { gridSize, dotSize, dotColor, lineColor } = this.grid;
      const { scale, offsetX, offsetY } = this.state;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const viewW = w / dpr;
      const viewH = h / dpr;

      const startX = Math.floor(-offsetX / scale / gridSize) * gridSize;
      const startY = Math.floor(-offsetY / scale / gridSize) * gridSize;
      const endX = startX + viewW / scale + gridSize * 2;
      const endY = startY + viewH / scale + gridSize * 2;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.translate(offsetX, offsetY);
      ctx.scale(scale, scale);

      ctx.fillStyle = dotColor;
      const r = dotSize / scale;
      for (let x = startX; x < endX; x += gridSize) {
        for (let y = startY; y < endY; y += gridSize) {
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 0.5 / scale;
      ctx.beginPath();
      for (let x = startX; x < endX; x += gridSize) {
        ctx.moveTo(x, startY);
        ctx.lineTo(x, endY);
      }
      for (let y = startY; y < endY; y += gridSize) {
        ctx.moveTo(startX, y);
        ctx.lineTo(endX, y);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  global.InfiniteCanvas = InfiniteCanvas;
})(window);
