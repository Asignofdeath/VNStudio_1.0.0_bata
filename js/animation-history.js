/**
 * 关键帧动画 — 撤销 / 重做历史栈
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.AnimationHistory = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const HISTORY_MAX = 80;
  const HISTORY_DEBOUNCE_MS = 400;

  function create(options) {
    const getAnimation = options.getAnimation;
    const getSelectedClipId = options.getSelectedClipId;
    const getSelectedKeyframeTime = options.getSelectedKeyframeTime;
    const getCurrentTime = options.getCurrentTime;
    const onApply = options.onApply;
    const onStackChange = options.onStackChange;

    const stack = [];
    let pointer = 0;
    let isOperation = false;
    let debounceTimer = null;

    function cloneAnimation(data) {
      return JSON.parse(JSON.stringify(data));
    }

    function captureSnapshot() {
      return {
        animation: cloneAnimation(getAnimation()),
        selectedClipId: getSelectedClipId?.() ?? null,
        selectedKeyframeTime: getSelectedKeyframeTime?.() ?? null,
        currentTime: getCurrentTime?.() ?? 0,
      };
    }

    function snapshotKey(snap) {
      return JSON.stringify({
        animation: snap.animation,
        selectedClipId: snap.selectedClipId,
        selectedKeyframeTime: snap.selectedKeyframeTime,
        currentTime: snap.currentTime,
      });
    }

    function snapshotsEqual(a, b) {
      if (!a || !b) return false;
      return snapshotKey(a) === snapshotKey(b);
    }

    function notifyStackChange() {
      onStackChange?.({
        canUndo: pointer > 0,
        canRedo: pointer < stack.length - 1,
      });
    }

    function init() {
      clearTimeout(debounceTimer);
      debounceTimer = null;
      isOperation = true;
      stack.length = 0;
      stack.push(captureSnapshot());
      pointer = 0;
      isOperation = false;
      notifyStackChange();
    }

    function pushNow() {
      if (isOperation) return;

      clearTimeout(debounceTimer);
      debounceTimer = null;

      const snap = captureSnapshot();
      const top = stack[pointer];
      if (top && snapshotsEqual(top, snap)) {
        notifyStackChange();
        return;
      }

      if (pointer < stack.length - 1) {
        stack.splice(pointer + 1);
      }

      stack.push(snap);
      if (stack.length > HISTORY_MAX) {
        stack.shift();
      } else {
        pointer++;
      }
      notifyStackChange();
    }

    function schedulePush() {
      if (isOperation) return;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => pushNow(), HISTORY_DEBOUNCE_MS);
    }

    function flush() {
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
        pushNow();
      }
    }

    function recordNow() {
      flush();
      pushNow();
    }

    function applySnapshot(snap) {
      isOperation = true;
      onApply?.(snap);
      isOperation = false;
      notifyStackChange();
    }

    function undo() {
      flush();
      if (pointer <= 0) return false;
      pointer--;
      applySnapshot(stack[pointer]);
      return true;
    }

    function redo() {
      if (pointer >= stack.length - 1) return false;
      pointer++;
      applySnapshot(stack[pointer]);
      return true;
    }

    return {
      init,
      pushNow,
      schedulePush,
      flush,
      recordNow,
      undo,
      redo,
    };
  }

  return { create, HISTORY_MAX, HISTORY_DEBOUNCE_MS };
});
