/**
 * 关键帧动画 — 预览播放（requestAnimationFrame）
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.AnimationPlayback = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function create(options) {
    const getAnimation = options.getAnimation;
    const getCurrentTime = options.getCurrentTime;
    const setCurrentTime = options.setCurrentTime;
    const onPlayingChange = options.onPlayingChange;

    let playing = false;
    let rafId = null;
    let lastTs = 0;

    function isPlaying() {
      return playing;
    }

    function updatePlayingState(next) {
      if (playing === next) return;
      playing = next;
      onPlayingChange?.(playing);
    }

    function tick(ts) {
      if (!playing) return;
      if (!lastTs) lastTs = ts;
      const dt = (ts - lastTs) / 1000;
      lastTs = ts;

      const duration = getAnimation()?.duration ?? 0;
      const next = getCurrentTime() + dt;
      if (next >= duration) {
        setCurrentTime(duration, { fromPlayback: true });
        pause();
        return;
      }

      setCurrentTime(next, { fromPlayback: true });
      rafId = requestAnimationFrame(tick);
    }

    function play() {
      if (playing) return;
      const duration = getAnimation()?.duration ?? 0;
      if (duration <= 0) return;
      if (getCurrentTime() >= duration) {
        setCurrentTime(0, { fromPlayback: true });
      }
      updatePlayingState(true);
      lastTs = 0;
      rafId = requestAnimationFrame(tick);
    }

    function pause() {
      if (!playing) return;
      updatePlayingState(false);
      if (rafId != null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastTs = 0;
    }

    function toggle() {
      if (playing) pause();
      else play();
    }

    function stopAtStart() {
      pause();
      setCurrentTime(0);
    }

    return {
      play,
      pause,
      toggle,
      stopAtStart,
      isPlaying,
    };
  }

  return { create };
});
