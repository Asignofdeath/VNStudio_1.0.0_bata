/**
 * 连线曼哈顿路由 + 节点避障（移植自 LTW blueprint.js）
 */
(function (root, factory) {
  root.FlowRouter = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const CONFIG = {
    firstSegmentLength: 36,
    obstaclePadding: 18,
  };

  function getDirectionVector(side) {
    if (side === "top") return { x: 0, y: -1 };
    if (side === "bottom") return { x: 0, y: 1 };
    if (side === "left") return { x: -1, y: 0 };
    return { x: 1, y: 0 };
  }

  function inflatRect(rect, pad) {
    return {
      left: rect.left - pad,
      top: rect.top - pad,
      right: rect.right + pad,
      bottom: rect.bottom + pad,
    };
  }

  function pointInRect(p, r) {
    return p.x > r.left && p.x < r.right && p.y > r.top && p.y < r.bottom;
  }

  function segmentCrossesRect(a, b, r) {
    if (Math.abs(a.x - b.x) < 0.5) {
      const x = a.x;
      const minY = Math.min(a.y, b.y);
      const maxY = Math.max(a.y, b.y);
      return x > r.left && x < r.right && maxY > r.top && minY < r.bottom;
    }
    const y = a.y;
    const minX = Math.min(a.x, b.x);
    const maxX = Math.max(a.x, b.x);
    return y > r.top && y < r.bottom && maxX > r.left && minX < r.right;
  }

  function pathHitsObstacles(points, obstacles) {
    for (let i = 0; i < points.length - 1; i++) {
      for (const r of obstacles) {
        if (segmentCrossesRect(points[i], points[i + 1], r)) return true;
      }
    }
    return false;
  }

  function pathLength(points) {
    let total = 0;
    for (let i = 0; i < points.length - 1; i++) {
      total +=
        Math.abs(points[i + 1].x - points[i].x) +
        Math.abs(points[i + 1].y - points[i].y);
    }
    return total;
  }

  function simplifyPathPoints(points) {
    const result = [];
    points.forEach((point) => {
      const last = result[result.length - 1];
      if (last && last.x === point.x && last.y === point.y) return;
      result.push({ x: point.x, y: point.y });
      if (result.length < 3) return;

      const a = result[result.length - 3];
      const b = result[result.length - 2];
      const c = result[result.length - 1];
      const collinear =
        (a.x === b.x && b.x === c.x) || (a.y === b.y && b.y === c.y);
      if (collinear) {
        result.splice(result.length - 2, 1);
      }
    });
    return result;
  }

  function findEscapePoint(point, side, obstacles) {
    const dir = getDirectionVector(side);
    let dist = CONFIG.firstSegmentLength;
    for (let i = 0; i < 30; i++) {
      const p = { x: point.x + dir.x * dist, y: point.y + dir.y * dist };
      if (!obstacles.some((r) => pointInRect(p, r))) return p;
      dist += 24;
    }
    return { x: point.x + dir.x * dist, y: point.y + dir.y * dist };
  }

  function findValidRoute(start, end, obstacles) {
    const candidates = [];

    candidates.push([{ x: end.x, y: start.y }]);
    candidates.push([{ x: start.x, y: end.y }]);

    const midX = (start.x + end.x) / 2;
    const midY = (start.y + end.y) / 2;
    candidates.push([
      { x: midX, y: start.y },
      { x: midX, y: end.y },
    ]);
    candidates.push([
      { x: start.x, y: midY },
      { x: end.x, y: midY },
    ]);

    for (const r of obstacles) {
      for (const edgeX of [r.left, r.right]) {
        candidates.push([
          { x: edgeX, y: start.y },
          { x: edgeX, y: end.y },
        ]);
      }
      for (const edgeY of [r.top, r.bottom]) {
        candidates.push([
          { x: start.x, y: edgeY },
          { x: end.x, y: edgeY },
        ]);
      }
      for (const edgeX of [r.left, r.right]) {
        for (const edgeY of [r.top, r.bottom]) {
          candidates.push([
            { x: edgeX, y: start.y },
            { x: edgeX, y: edgeY },
            { x: end.x, y: edgeY },
          ]);
          candidates.push([
            { x: start.x, y: edgeY },
            { x: edgeX, y: edgeY },
            { x: edgeX, y: end.y },
          ]);
        }
      }
    }

    let bestPath = null;
    let bestLen = Infinity;

    for (const mid of candidates) {
      const full = [start, ...mid, end];
      if (pathHitsObstacles(full, obstacles)) continue;
      const len = pathLength(full);
      if (len < bestLen) {
        bestLen = len;
        bestPath = mid;
      }
    }

    if (bestPath) return bestPath;
    return [{ x: end.x, y: start.y }];
  }

  function buildManhattanPath(startPoint, endPoint, startSide, endSide, obstacles) {
    const esc1 = findEscapePoint(startPoint, startSide, obstacles);
    const esc2 = endSide
      ? findEscapePoint(endPoint, endSide, obstacles)
      : { ...endPoint };

    const middle = findValidRoute(esc1, esc2, obstacles);

    const pts = [startPoint, esc1, ...middle];
    if (endSide) {
      pts.push(esc2, endPoint);
    } else {
      pts.push(esc2);
    }
    return simplifyPathPoints(pts);
  }

  function buildBezierPathD(startPoint, endPoint, startSide, endSide) {
    const dir1 = getDirectionVector(startSide || "right");
    const dir2 = getDirectionVector(endSide || "left");
    const dist = Math.hypot(endPoint.x - startPoint.x, endPoint.y - startPoint.y);
    const pull = Math.max(56, Math.min(180, dist * 0.42));
    const c1 = {
      x: startPoint.x + dir1.x * pull,
      y: startPoint.y + dir1.y * pull,
    };
    const c2 = {
      x: endPoint.x + dir2.x * pull,
      y: endPoint.y + dir2.y * pull,
    };
    return `M ${startPoint.x} ${startPoint.y} C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${endPoint.x} ${endPoint.y}`;
  }

  function buildPathD(points) {
    if (!Array.isArray(points) || points.length < 2) return "";
    const [first, ...rest] = points;
    return `M ${first.x} ${first.y} ` + rest.map((p) => `L ${p.x} ${p.y}`).join(" ");
  }

  function buildStraightPoints(startPoint, endPoint) {
    return [startPoint, endPoint];
  }

  function collectObstacles(nodeRects) {
    const pad = CONFIG.obstaclePadding;
    return nodeRects.map((rect) => inflatRect(rect, pad));
  }

  function getCaptionAnchor(pathEl, offsetPx = 16) {
    try {
      const len = pathEl.getTotalLength();
      if (!Number.isFinite(len) || len < 1e-3) return null;
      const mid = len * 0.5;
      const delta = Math.min(4, Math.max(1, len * 0.04));
      const pMid = pathEl.getPointAtLength(mid);
      const pA = pathEl.getPointAtLength(Math.max(0, mid - delta));
      const pB = pathEl.getPointAtLength(Math.min(len, mid + delta));
      let dx = pB.x - pA.x;
      let dy = pB.y - pA.y;
      const dlen = Math.hypot(dx, dy);
      if (dlen < 1e-4) {
        return { x: pMid.x, y: pMid.y - offsetPx };
      }
      dx /= dlen;
      dy /= dlen;
      return {
        x: pMid.x + -dy * offsetPx,
        y: pMid.y + dx * offsetPx,
      };
    } catch {
      return null;
    }
  }

  return {
    CONFIG,
    collectObstacles,
    buildManhattanPath,
    buildStraightPoints,
    buildBezierPathD,
    buildPathD,
    getCaptionAnchor,
  };
});
