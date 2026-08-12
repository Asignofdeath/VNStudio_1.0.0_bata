/**
 * UI 图层动画 — 单轨道片段 + 关键帧时间轴
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.AnimationUiTimeline = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function create(options) {
    const els = options.els || {};
    const getAnimation = options.getAnimation;
    const getCurrentTime = options.getCurrentTime;
    const setCurrentTime = options.setCurrentTime;
    const getPxPerSec = options.getPxPerSec;
    const onSelectKeyframe = options.onSelectKeyframe;
    const getSelectedKeyframeTime = options.getSelectedKeyframeTime;
    const getClipLabel = options.getClipLabel;
    const getActiveSegmentCurveProp = options.getActiveSegmentCurveProp;
    const t = options.t || ((key, vars) => {
      let text = String(key);
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          text = text.replace(new RegExp(`\\{${k}\\}`, "g"), String(v ?? ""));
        }
      }
      return text;
    });

    function timeToPx(time, pxPerSec) {
      return time * pxPerSec;
    }

    function render() {
      const animation = getAnimation();
      const pxPerSec = getPxPerSec?.() ?? AnimationTimeline.DEFAULT_PX_PER_SEC;
      const duration = animation?.duration ?? 0;
      const width = Math.max(duration * pxPerSec, 320);
      const keyframes = [...(animation?.keyframes || [])].sort((a, b) => a.time - b.time);
      const clipLabel = getClipLabel?.() || "UI 图层";

      if (els.timelineRuler) {
        els.timelineRuler.style.width = `${width}px`;
      }

      if (els.tracksRoot) {
        els.tracksRoot.style.width = `${width}px`;
        els.tracksRoot.innerHTML = `
          <div class="ae-ui-kf-row">
            <div class="ae-track-gutter ae-track-gutter--label">${escapeHtml(clipLabel)}</div>
            <div class="ae-ui-kf-lane" data-ui-kf-lane style="width:${width}px"></div>
          </div>
        `;

        const lane = els.tracksRoot.querySelector("[data-ui-kf-lane]");
        if (lane && duration > 0) {
          const clip = document.createElement("div");
          clip.className = "ae-ui-clip is-selected";
          clip.style.left = "0px";
          clip.style.width = `${Math.max(timeToPx(duration, pxPerSec), 48)}px`;

          const body = document.createElement("div");
          body.className = "ae-ui-clip-body";
          body.textContent = clipLabel;
          clip.appendChild(body);
          lane.appendChild(clip);

          const selectedTime = getSelectedKeyframeTime?.();
          keyframes.forEach((kf) => {
            const mark = document.createElement("button");
            mark.type = "button";
            mark.className = "ae-ui-kf-mark";
            if (selectedTime != null && AnimationCore.keyframeTimesMatch(selectedTime, kf.time)) {
              mark.classList.add("is-selected");
            }
            mark.style.left = `${timeToPx(kf.time, pxPerSec)}px`;
            mark.title = `${AnimationCore.formatTime(kf.time)}`;
            mark.dataset.time = String(kf.time);
            mark.addEventListener("click", (e) => {
              e.stopPropagation();
              onSelectKeyframe?.(kf.time);
              setCurrentTime?.(kf.time);
            });
            lane.appendChild(mark);
          });

          if (typeof AnimationSegmentViz !== "undefined") {
            AnimationSegmentViz.appendSegmentCurvesToContainer(lane, keyframes, pxPerSec, {
              filterProp: getActiveSegmentCurveProp?.() || null,
            });
          }

          lane.addEventListener("click", (e) => {
            if (e.target.closest(".ae-ui-kf-mark")) return;
            const rect = lane.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const time = AnimationCore.snapKeyframeTime(Math.max(0, Math.min(duration, x / pxPerSec)));
            setCurrentTime?.(time);
          });
        }
      }

      if (els.tracksEmpty) {
        els.tracksEmpty.hidden = true;
      }

      if (els.timelineMeta) {
        const kfCount = keyframes.length;
        els.timelineMeta.textContent =
          kfCount < 2
            ? t("metaKeyframesHint", { count: kfCount })
            : t("metaKeyframesDuration", {
                count: kfCount,
                duration: AnimationCore.formatTime(duration),
              });
      }

      renderPlayhead();
    }

    function renderPlayhead() {
      const pxPerSec = getPxPerSec?.() ?? AnimationTimeline.DEFAULT_PX_PER_SEC;
      const time = getCurrentTime?.() ?? 0;
      if (els.playhead) {
        // 与全屏时间轴一致：overlay 已 left=gutter，此处只写 time*px，勿再加 120
        els.playhead.style.left = `${timeToPx(time, pxPerSec)}px`;
      }
    }

    function escapeHtml(str) {
      return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
    }

    return {
      render,
      renderPlayhead,
    };
  }

  return { create };
});
