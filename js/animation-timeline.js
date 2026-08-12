/**
 * 关键帧动画 — 时间轴渲染与片段拖拽
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.AnimationTimeline = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DEFAULT_PX_PER_SEC = 80;
  const MIN_PX_PER_SEC = 12;
  const MAX_PX_PER_SEC = 960;
  const SNAP_SEC = 0.001;
  const RULER_NICE_STEPS = [0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];

  function snapTime(time) {
    return Math.round(time / SNAP_SEC) * SNAP_SEC;
  }

  function timelineWidth(duration, pxPerSec, minWidth) {
    const content = Math.max(duration * pxPerSec, minWidth || 0);
    return Math.max(content, 320);
  }

  function timeToPx(time, pxPerSec) {
    return time * pxPerSec;
  }

  function pxToTime(px, pxPerSec) {
    return px / pxPerSec;
  }

  function clampPxPerSec(value) {
    return Math.min(MAX_PX_PER_SEC, Math.max(MIN_PX_PER_SEC, value));
  }

  function chooseRulerSteps(pxPerSec) {
    const targetPx = 88;
    let majorStep = 1;
    let bestDiff = Infinity;
    for (const step of RULER_NICE_STEPS) {
      const px = step * pxPerSec;
      if (px < 24) continue;
      const diff = Math.abs(px - targetPx);
      if (diff < bestDiff) {
        bestDiff = diff;
        majorStep = step;
      }
    }

    let minorStep = majorStep / 5;
    if (majorStep <= 0.25) minorStep = majorStep / 2;
    else if (majorStep < 1) minorStep = 0.1;
    else if (majorStep % 5 === 0) minorStep = majorStep / 5;
    else if (majorStep % 2 === 0) minorStep = majorStep / 2;
    else minorStep = majorStep / 5;

    return { majorStep, minorStep };
  }

  function formatRulerLabel(time, step) {
    if (step < 1) {
      const decimals = step <= 0.1 ? 1 : step <= 0.25 ? 2 : 1;
      return `${time.toFixed(decimals)}s`;
    }
    if (Math.abs(time - Math.round(time)) < 0.001) {
      return `${Math.round(time)}s`;
    }
    return `${time.toFixed(1)}s`;
  }

  function create(options) {
    const els = options.els || {};
    const getAnimation = options.getAnimation;
    const getActiveSegmentCurveProp = options.getActiveSegmentCurveProp;
    const getCurrentTime = options.getCurrentTime;
    const setCurrentTime = options.setCurrentTime;
    const getSelectedClipId = options.getSelectedClipId;
    const setSelectedClipId = options.setSelectedClipId;
    const onAnimationChange = options.onAnimationChange || (() => {});
    const getPxPerSec = options.getPxPerSec || (() => DEFAULT_PX_PER_SEC);
    const setPxPerSec = options.setPxPerSec || (() => {});
    const getClipLabel = options.getClipLabel;
    const t = options.t || ((key, vars) => {
      let text = String(key);
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          text = text.replace(new RegExp(`\\{${k}\\}`, "g"), String(v ?? ""));
        }
      }
      return text;
    });
    const getSelectedKeyframeTime = options.getSelectedKeyframeTime;
    const setSelectedKeyframeTime = options.setSelectedKeyframeTime;
    const onUserInteraction = options.onUserInteraction;
    const onZoomChange = options.onZoomChange;
    const shouldRenderFullscreenTracks = options.shouldRenderFullscreenTracks;

    const GUTTER_W = 120;

    let drag = null;
    let bound = false;
    let dragPointerBound = false;

    function startDragSession() {
      if (dragPointerBound) return;
      dragPointerBound = true;
      document.addEventListener("pointermove", onDocumentPointerMove);
      document.addEventListener("pointerup", onDocumentPointerEnd);
      document.addEventListener("pointercancel", onDocumentPointerEnd);
      window.addEventListener("blur", onDragWindowBlur);
    }

    function stopDragSession() {
      if (!dragPointerBound) return;
      dragPointerBound = false;
      document.removeEventListener("pointermove", onDocumentPointerMove);
      document.removeEventListener("pointerup", onDocumentPointerEnd);
      document.removeEventListener("pointercancel", onDocumentPointerEnd);
      window.removeEventListener("blur", onDragWindowBlur);
    }

    function onDragWindowBlur() {
      if (!drag) return;
      finishDrag();
      emitChange();
    }

    function onDocumentPointerMove(e) {
      if (!drag || e.pointerId !== drag.pointerId) return;
      if (drag.mode === "duration") {
        onDurationPointerMove(e);
      } else if (drag.mode === "keyframe") {
        onKeyframePointerMove(e);
      } else if (drag.clipId) {
        onClipPointerMove(e);
      }
    }

    function onDocumentPointerEnd(e) {
      if (!drag || e.pointerId !== drag.pointerId) return;
      if (drag.mode === "duration") {
        onDurationPointerEnd(e);
      } else if (drag.mode === "keyframe") {
        onKeyframePointerEnd(e);
      } else if (drag.clipId) {
        onClipPointerEnd(e);
      }
    }

    function laneEl() {
      return els.tracksRoot?.closest(".ae-tracks-stage") || els.timelineRuler;
    }

    function laneWidth() {
      const animation = getAnimation();
      const scroll = els.timelineScroll;
      const viewport = scroll ? scroll.clientWidth - GUTTER_W : 800;
      return timelineWidth(animation.duration, getPxPerSec(), viewport);
    }

    function contentXFromClientX(clientX) {
      const scroll = els.timelineScroll;
      if (!scroll) return 0;
      const rect = scroll.getBoundingClientRect();
      return clientX - rect.left + scroll.scrollLeft - GUTTER_W;
    }

    function applyZoom(nextPxPerSec, anchorClientX) {
      const current = getPxPerSec();
      const clamped = clampPxPerSec(nextPxPerSec);
      if (Math.abs(clamped - current) < 0.01) return;

      const scroll = els.timelineScroll;
      if (scroll && anchorClientX != null) {
        const anchorTime = pxToTime(contentXFromClientX(anchorClientX), current);
        setPxPerSec(clamped);
        const anchorPx = timeToPx(anchorTime, clamped);
        const rect = scroll.getBoundingClientRect();
        const pointerOffset = anchorClientX - rect.left - GUTTER_W;
        scroll.scrollLeft = Math.max(0, anchorPx - pointerOffset);
      } else {
        setPxPerSec(clamped);
      }

      render();
      onZoomChange?.();
    }

    function zoomBy(factor, anchorClientX) {
      applyZoom(getPxPerSec() * factor, anchorClientX);
    }

    function defaultAnchorClientX() {
      const scroll = els.timelineScroll;
      if (!scroll) return null;
      const rect = scroll.getBoundingClientRect();
      return rect.left + GUTTER_W + (scroll.clientWidth - GUTTER_W) * 0.5;
    }

    function zoomIn(anchorClientX) {
      zoomBy(1.25, anchorClientX ?? defaultAnchorClientX());
    }

    function zoomOut(anchorClientX) {
      zoomBy(1 / 1.25, anchorClientX ?? defaultAnchorClientX());
    }

    function zoomReset() {
      applyZoom(DEFAULT_PX_PER_SEC, null);
      if (els.timelineScroll) els.timelineScroll.scrollLeft = 0;
    }

    function zoomToFit() {
      const animation = getAnimation();
      const scroll = els.timelineScroll;
      if (!scroll) return;
      const viewport = Math.max(scroll.clientWidth - GUTTER_W, 120);
      const next = clampPxPerSec(viewport / Math.max(animation.duration, 0.1));
      setPxPerSec(next);
      scroll.scrollLeft = 0;
      render();
      onZoomChange?.();
    }

    function seekFromClientX(clientX) {
      const ruler = els.timelineRuler;
      if (!ruler) return;
      const rect = ruler.getBoundingClientRect();
      const x = clientX - rect.left;
      const time = pxToTime(x, getPxPerSec());
      const animation = getAnimation();
      setCurrentTime(Math.min(Math.max(0, time), animation.duration));
    }

    function renderRuler() {
      if (!els.timelineRuler) return;
      const animation = getAnimation();
      const pxPerSec = getPxPerSec();
      const width = laneWidth();

      els.timelineRuler.style.width = `${width}px`;
      const rulerWrap = els.timelineRuler.parentElement;
      if (rulerWrap) rulerWrap.style.width = `${width}px`;

      const inner = els.tracksRoot?.closest(".ae-timeline-inner");
      if (inner) inner.style.minWidth = `${width + GUTTER_W}px`;

      const { majorStep, minorStep } = chooseRulerSteps(pxPerSec);
      const minorPx = Math.max(minorStep * pxPerSec, 4);
      const majorPx = Math.max(majorStep * pxPerSec, minorPx);
      els.timelineRuler.style.background = `
        linear-gradient(to right, rgba(42, 48, 64, 0.45) 1px, transparent 1px) 0 0 / ${minorPx}px 100%,
        linear-gradient(to right, rgba(42, 48, 64, 0.85) 1px, transparent 1px) 0 0 / ${majorPx}px 100%,
        linear-gradient(to bottom, transparent calc(100% - 1px), var(--ae-border) calc(100% - 1px))
      `;

      els.timelineRuler.querySelectorAll(".ae-ruler-tick").forEach((el) => el.remove());

      const duration = animation.duration;
      const tickCount = Math.ceil(duration / majorStep) + 1;
      for (let i = 0; i < tickCount; i++) {
        const t = i * majorStep;
        if (t > duration + majorStep * 0.001) break;
        const tick = document.createElement("span");
        tick.className = "ae-ruler-tick";
        tick.style.left = `${timeToPx(t, pxPerSec)}px`;
        tick.textContent = formatRulerLabel(t, majorStep);
        els.timelineRuler.appendChild(tick);
      }

      if (els.durationHandle) {
        els.durationHandle.style.left = `${timeToPx(duration, pxPerSec)}px`;
      }
    }

    function clipLabel(clip, index) {
      if (typeof getClipLabel === "function") {
        const label = getClipLabel(clip);
        if (label) return label;
      }
      if (clip.assetId) return clip.assetId;
      return t("clip", { index: index + 1 });
    }

    function renderTracks() {
      if (!els.tracksRoot) return;
      if (typeof shouldRenderFullscreenTracks === "function" && !shouldRenderFullscreenTracks()) {
        return;
      }
      const animation = getAnimation();
      const pxPerSec = getPxPerSec();
      const width = laneWidth();
      const selectedClipId = getSelectedClipId();
      const selectedKeyframeTime = getSelectedKeyframeTime?.() ?? null;

      els.tracksRoot.style.width = `${width}px`;
      els.tracksRoot.innerHTML = "";

      if (!animation.tracks.length) {
        if (els.tracksEmpty) {
          els.tracksEmpty.hidden = false;
        }
        return;
      }

      if (els.tracksEmpty) els.tracksEmpty.hidden = true;

      animation.tracks.forEach((track, trackIndex) => {
        const row = document.createElement("div");
        row.className = "ae-track-row";
        if (!track.clips.length) row.classList.add("is-empty");
        row.dataset.trackId = track.id;

        const gutter = document.createElement("div");
        gutter.className = "ae-track-gutter";
        gutter.textContent = t("track", { index: trackIndex + 1 });

        const lane = document.createElement("div");
        lane.className = "ae-track-lane";
        lane.style.width = `${width}px`;
        lane.dataset.trackId = track.id;

        track.clips.forEach((clip, clipIndex) => {
          const block = document.createElement("div");
          block.className = "ae-clip";
          if (clip.id === selectedClipId) block.classList.add("is-selected");
          if (drag?.mode === "move" && clip.id === drag.clipId) block.classList.add("is-dragging");
          block.dataset.clipId = clip.id;
          block.dataset.trackId = track.id;
          block.style.left = `${timeToPx(clip.start, pxPerSec)}px`;
          block.style.width = `${Math.max(timeToPx(clip.duration, pxPerSec), 24)}px`;

          const handleL = document.createElement("div");
          handleL.className = "ae-clip-handle ae-clip-handle--left";
          handleL.dataset.handle = "start";

          const body = document.createElement("div");
          body.className = "ae-clip-body";
          body.textContent = clipLabel(clip, clipIndex);

          const handleR = document.createElement("div");
          handleR.className = "ae-clip-handle ae-clip-handle--right";
          handleR.dataset.handle = "end";

          block.append(handleL, body, handleR);

          (clip.keyframes || []).forEach((kf, kfIndex) => {
            const marker = document.createElement("button");
            marker.type = "button";
            marker.className = "ae-keyframe";
            if (
              clip.id === selectedClipId
              && selectedKeyframeTime != null
              && AnimationCore.keyframeTimesMatch(kf.time, selectedKeyframeTime)
            ) {
              marker.classList.add("is-selected");
            }
            if (drag?.mode === "keyframe" && drag.clipId === clip.id && drag.keyframeIndex === kfIndex) {
              marker.classList.add("is-dragging");
            }
            marker.dataset.keyframeTime = String(kf.time);
            marker.style.left = `${timeToPx(kf.time, pxPerSec)}px`;
            marker.title = t("keyframeTitle", { time: kf.time.toFixed(1) });
            block.appendChild(marker);
          });

          if (typeof AnimationSegmentViz !== "undefined") {
            AnimationSegmentViz.appendSegmentCurvesToContainer(block, clip.keyframes, pxPerSec, {
              filterProp: getActiveSegmentCurveProp?.() || null,
            });
          }

          lane.appendChild(block);
        });

        row.append(gutter, lane);
        els.tracksRoot.appendChild(row);
      });

      renderDropZone();
    }

    function renderDropZone() {
      if (!els.tracksWrap) return;
      const existing = els.tracksWrap.querySelector(".ae-track-drop-zone");
      const show = drag?.mode === "move";

      if (!show) {
        existing?.remove();
        return;
      }

      const width = laneWidth();
      let zone = existing;
      if (!zone) {
        zone = document.createElement("div");
        zone.className = "ae-track-drop-zone";
        zone.innerHTML = `
          <div class="ae-track-gutter ae-track-gutter--drop">＋</div>
          <div class="ae-track-drop-lane"><span>${t("dropLane")}</span></div>
        `;
        els.tracksWrap.appendChild(zone);
      }

      zone.classList.toggle("is-active", !!drag?.createNewTrack);
      const lane = zone.querySelector(".ae-track-drop-lane");
      if (lane) lane.style.width = `${width}px`;
    }

    function renderPlayhead() {
      const pxPerSec = getPxPerSec();
      const width = laneWidth();
      const left = `${timeToPx(getCurrentTime(), pxPerSec)}px`;
      if (els.playhead) els.playhead.style.left = left;
      const overlay = els.playhead?.parentElement;
      if (overlay) overlay.style.width = `${width}px`;
    }

    function renderMeta() {
      if (typeof shouldRenderFullscreenTracks === "function" && !shouldRenderFullscreenTracks()) {
        return;
      }
      const animation = getAnimation();
      const clipCount = animation.tracks.reduce((n, t) => n + t.clips.length, 0);
      if (els.timelineMeta) {
        els.timelineMeta.textContent = t("metaTracksClips", {
          tracks: animation.tracks.length,
          clips: clipCount,
        });
      }
    }

    function render() {
      renderRuler();
      renderTracks();
      renderPlayhead();
      renderMeta();
    }

    function emitChange() {
      onAnimationChange();
      render();
    }

    function resolveTargetTrackId(clientY) {
      const rows = [...(els.tracksRoot?.querySelectorAll(".ae-track-row") || [])];
      const dropZone = els.tracksWrap?.querySelector(".ae-track-drop-zone");

      if (dropZone && drag?.mode === "move") {
        const zoneRect = dropZone.getBoundingClientRect();
        if (clientY >= zoneRect.top - 6 && clientY <= zoneRect.bottom + 6) {
          return { trackId: null, createNew: true };
        }
      }

      if (!rows.length) {
        return { trackId: null, createNew: true };
      }

      for (const row of rows) {
        const rect = row.getBoundingClientRect();
        if (clientY >= rect.top && clientY <= rect.bottom) {
          return { trackId: row.dataset.trackId, createNew: false };
        }
      }

      let bestId = rows[0].dataset.trackId;
      let bestDist = Infinity;
      for (const row of rows) {
        const rect = row.getBoundingClientRect();
        const centerY = (rect.top + rect.bottom) / 2;
        const dist = Math.abs(clientY - centerY);
        if (dist < bestDist) {
          bestDist = dist;
          bestId = row.dataset.trackId;
        }
      }
      return { trackId: bestId, createNew: false };
    }

    function dragTrackOptions() {
      return { keepEmptyTracks: true };
    }

    function cleanupEmptyTracks() {
      const animation = getAnimation();
      animation.tracks = AnimationCore.removeEmptyTracks(animation.tracks);
    }

    function updateDropHighlight(targetTrackId, createNew) {
      els.tracksRoot?.querySelectorAll(".ae-track-row").forEach((row) => {
        row.classList.toggle("is-drop-target", !!targetTrackId && row.dataset.trackId === targetTrackId);
      });
      if (els.tracksWrap) {
        els.tracksWrap.classList.toggle("is-drop-new-track", !!createNew);
      }
    }

    function clearDropHighlight() {
      updateDropHighlight(null, false);
    }

    function beginDrag(mode, trackId, clipId, pointerId, originClientX, originClientY) {
      const found = AnimationCore.findClip(getAnimation(), clipId);
      if (!found) return;
      drag = {
        mode,
        trackId,
        clipId,
        pointerId,
        originClientX,
        originClientY,
        origStart: found.clip.start,
        origDuration: found.clip.duration,
        targetTrackId: trackId,
        createNewTrack: false,
        placedOnNewTrack: false,
      };
    }

    function finishDrag() {
      stopDragSession();
      clearDropHighlight();
      drag = null;
    }

    function onTracksPointerDown(e) {
      onUserInteraction?.();
      const marker = e.target.closest(".ae-keyframe");
      if (marker) {
        const block = marker.closest(".ae-clip");
        if (!block) return;
        const clipId = block.dataset.clipId;
        const kfTime = Number(marker.dataset.keyframeTime);
        const found = AnimationCore.findClip(getAnimation(), clipId);
        if (!found || !Number.isFinite(kfTime)) return;

        const keyframeIndex = AnimationCore.findKeyframeIndex(found.clip, kfTime);
        if (keyframeIndex === -1) return;

        setSelectedClipId(clipId);
        setSelectedKeyframeTime?.(kfTime);

        drag = {
          mode: "keyframe",
          clipId,
          keyframeIndex,
          pointerId: e.pointerId,
          originClientX: e.clientX,
          origKeyframeTime: kfTime,
          moved: false,
        };
        startDragSession();
        e.preventDefault();
        e.stopPropagation();
        renderTracks();
        return;
      }

      onClipPointerDown(e);
    }

    function onKeyframePointerMove(e) {
      if (!drag || drag.mode !== "keyframe" || drag.pointerId !== e.pointerId) return;
      const animation = getAnimation();
      const found = AnimationCore.findClip(animation, drag.clipId);
      if (!found) return;

      const pxPerSec = getPxPerSec();
      const deltaTime = pxToTime(e.clientX - drag.originClientX, pxPerSec);
      const nextTime = snapTime(drag.origKeyframeTime + deltaTime);
      const moved = AnimationCore.moveKeyframe(found.clip, drag.keyframeIndex, nextTime);
      if (!moved) return;

      drag.moved = true;
      drag.keyframeIndex = found.clip.keyframes.indexOf(moved);
      setSelectedKeyframeTime?.(moved.time);
      setCurrentTime(found.clip.start + moved.time);
      renderTracks();
      renderPlayhead();
    }

    function onKeyframePointerEnd(e) {
      if (!drag || drag.mode !== "keyframe" || drag.pointerId !== e.pointerId) return;

      if (!drag.moved) {
        const found = AnimationCore.findClip(getAnimation(), drag.clipId);
        if (found) setCurrentTime(found.clip.start + drag.origKeyframeTime);
      }

      finishDrag();
      emitChange();
    }

    function onClipPointerDown(e) {
      const block = e.target.closest(".ae-clip");
      if (!block) return;
      const clipId = block.dataset.clipId;
      const trackId = block.dataset.trackId;
      setSelectedClipId(clipId);
      setSelectedKeyframeTime?.(null);

      const handle = e.target.closest(".ae-clip-handle");
      const mode = handle?.dataset.handle === "start"
        ? "resize-start"
        : handle?.dataset.handle === "end"
          ? "resize-end"
          : "move";

      beginDrag(mode, trackId, clipId, e.pointerId, e.clientX, e.clientY);
      startDragSession();
      e.preventDefault();
      renderTracks();
      renderPlayhead();
    }

    function onClipPointerMove(e) {
      if (!drag || drag.pointerId !== e.pointerId) return;
      const animation = getAnimation();
      const pxPerSec = getPxPerSec();
      const deltaPx = e.clientX - drag.originClientX;
      const deltaTime = pxToTime(deltaPx, pxPerSec);

      if (drag.mode === "move") {
        const nextStart = snapTime(drag.origStart + deltaTime);
        const target = resolveTargetTrackId(e.clientY);
        const found = AnimationCore.findClip(animation, drag.clipId);
        const dragOpts = dragTrackOptions();

        if (target.createNew) {
          drag.createNewTrack = true;
          drag.targetTrackId = null;
          updateDropHighlight(null, true);
          if (found) {
            if (!drag.placedOnNewTrack) {
              const created = AnimationCore.moveClipToNewTrack(animation, drag.clipId, nextStart, dragOpts);
              if (created) drag.placedOnNewTrack = true;
            } else {
              AnimationCore.moveClip(animation, drag.clipId, nextStart);
            }
          }
        } else if (target.trackId && found && target.trackId !== found.track.id) {
          drag.createNewTrack = false;
          drag.placedOnNewTrack = false;
          drag.targetTrackId = target.trackId;
          updateDropHighlight(target.trackId, false);
          const moved = AnimationCore.moveClipToTrack(
            animation,
            drag.clipId,
            target.trackId,
            nextStart,
            dragOpts,
          );
          if (!moved) AnimationCore.moveClip(animation, drag.clipId, nextStart);
        } else {
          drag.createNewTrack = false;
          drag.targetTrackId = found?.track.id || drag.trackId;
          updateDropHighlight(drag.targetTrackId, false);
          AnimationCore.moveClip(animation, drag.clipId, nextStart);
        }
      } else if (drag.mode === "resize-start") {
        const end = drag.origStart + drag.origDuration;
        let nextStart = snapTime(drag.origStart + deltaTime);
        nextStart = Math.min(nextStart, end - AnimationCore.MIN_CLIP_DURATION);
        const nextDuration = end - nextStart;
        AnimationCore.resizeClip(animation, drag.clipId, nextStart, nextDuration);
      } else if (drag.mode === "resize-end") {
        let nextDuration = snapTime(drag.origDuration + deltaTime);
        nextDuration = Math.max(nextDuration, AnimationCore.MIN_CLIP_DURATION);
        AnimationCore.resizeClip(animation, drag.clipId, drag.origStart, nextDuration);
      }

      renderTracks();
      renderPlayhead();
    }

    function onClipPointerEnd(e) {
      if (!drag || drag.pointerId !== e.pointerId) return;

      if (drag.mode === "move" && drag.createNewTrack && !drag.placedOnNewTrack) {
        const animation = getAnimation();
        const pxPerSec = getPxPerSec();
        const deltaTime = pxToTime(e.clientX - drag.originClientX, pxPerSec);
        const nextStart = snapTime(drag.origStart + deltaTime);
        AnimationCore.moveClipToNewTrack(animation, drag.clipId, nextStart, dragTrackOptions());
      }

      cleanupEmptyTracks();
      finishDrag();
      emitChange();
    }

    function onDurationHandlePointerDown(e) {
      onUserInteraction?.();
      if (!els.durationHandle) return;
      drag = {
        mode: "duration",
        pointerId: e.pointerId,
        origDuration: getAnimation().duration,
        originClientX: e.clientX,
      };
      startDragSession();
      e.preventDefault();
      e.stopPropagation();
    }

    function onDurationPointerMove(e) {
      if (!drag || drag.mode !== "duration" || drag.pointerId !== e.pointerId) return;
      const pxPerSec = getPxPerSec();
      const deltaTime = pxToTime(e.clientX - drag.originClientX, pxPerSec);
      const next = Math.max(0.1, snapTime(drag.origDuration + deltaTime));
      const animation = getAnimation();
      animation.duration = next;
      const current = getCurrentTime();
      if (current > next) setCurrentTime(next);
      render();
    }

    function onDurationPointerEnd(e) {
      if (!drag || drag.mode !== "duration" || drag.pointerId !== e.pointerId) return;
      finishDrag();
      emitChange();
    }

    function bind() {
      if (bound) return;
      bound = true;

      if (els.timelineRuler) {
        let scrubbing = false;
        els.timelineRuler.addEventListener("pointerdown", (e) => {
          if (e.target.closest(".ae-duration-handle")) return;
          onUserInteraction?.();
          scrubbing = true;
          els.timelineRuler.setPointerCapture(e.pointerId);
          seekFromClientX(e.clientX);
          renderPlayhead();
        });
        els.timelineRuler.addEventListener("pointermove", (e) => {
          if (!scrubbing) return;
          seekFromClientX(e.clientX);
          renderPlayhead();
        });
        const endScrub = (e) => {
          if (!scrubbing) return;
          scrubbing = false;
          try {
            els.timelineRuler.releasePointerCapture(e.pointerId);
          } catch (_) {
            /* ignore */
          }
        };
        els.timelineRuler.addEventListener("pointerup", endScrub);
        els.timelineRuler.addEventListener("pointercancel", endScrub);
      }

      if (els.tracksRoot) {
        els.tracksRoot.addEventListener("pointerdown", onTracksPointerDown);
      }

      if (els.durationHandle) {
        els.durationHandle.addEventListener("pointerdown", onDurationHandlePointerDown);
      }

      if (els.timelineScroll) {
        els.timelineScroll.addEventListener("wheel", (e) => {
          const zoomModifier = e.ctrlKey || e.metaKey || e.altKey;
          if (!zoomModifier) return;
          e.preventDefault();
          const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
          applyZoom(getPxPerSec() * factor, e.clientX);
        }, { passive: false });
      }
    }

    return {
      bind,
      render,
      renderPlayhead,
      zoomIn,
      zoomOut,
      zoomReset,
      zoomToFit,
      DEFAULT_PX_PER_SEC,
      MIN_PX_PER_SEC,
      MAX_PX_PER_SEC,
    };
  }

  return {
    DEFAULT_PX_PER_SEC,
    MIN_PX_PER_SEC,
    MAX_PX_PER_SEC,
    SNAP_SEC,
    RULER_NICE_STEPS,
    timelineWidth,
    timeToPx,
    pxToTime,
    clampPxPerSec,
    chooseRulerSteps,
    formatRulerLabel,
    create,
  };
});
