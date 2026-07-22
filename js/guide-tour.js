(function () {
  "use strict";

  function t(map) {
    try {
      if (typeof StudioLocale !== "undefined") {
        var lang = StudioLocale.getActiveLocale();
        if (lang === "en" && map.en) return map.en;
        if (lang === "ja" && map.ja) return map.ja;
      }
    } catch (_) {}
    return map.zh;
  }

  var L = {
    skip: { zh: "跳过", en: "Skip", ja: "スキップ" },
    next: { zh: "下一步", en: "Next", ja: "次へ" },
    done: { zh: "完成", en: "Done", ja: "完了" },
    trigger: { zh: "从哪开始？", en: "Where to start?", ja: "どこから始める？" },
  };

  var STEPS = [
    {
      title: { zh: "创作核心", en: "Creation Core", ja: "創作の核" },
      desc: { zh: "从这里开始——写剧本、做设定、画出章节流程", en: "Start here — write scripts, build settings, map out chapter flow", ja: "ここから始めよう——脚本を書き、設定を構築し、チャプターの流れを描く" },
      elements: ["#link-writing", "#link-flow", "#link-scripts"],
      mascot: "a_clock_happy.png",
    },
    {
      title: { zh: "视听包装", en: "AV Packaging", ja: "視聴覚パッケージ" },
      desc: { zh: "剧本好了，配素材、调UI、加动画特效", en: "Scripts ready — add assets, tweak UI, apply animation effects", ja: "脚本ができたら、素材を追加し、UIを調整し、アニメーション効果を加えよう" },
      elements: ["#link-resources", "#link-ui", "#link-animation", "#link-screen-effect"],
      mascot: "a_clock_normal.png",
    },
    {
      title: { zh: "逻辑与扩展", en: "Logic & Extension", ja: "ロジックと拡張" },
      desc: { zh: "用变量控制剧情，嵌入小游戏增加玩法", en: "Control story flow with variables, embed mini-games for richer gameplay", ja: "変数で物語を制御し、ミニゲームを埋め込んで遊びを広げよう" },
      elements: ["#link-variables", "#link-play-ext"],
      mascot: "a_clock_normal.png",
    },
    {
      title: { zh: "编译运行", en: "Compile & Run", ja: "コンパイルと実行" },
      desc: { zh: "编译后完整跑一遍，检查所有分支", en: "Compile and play through to verify all branches", ja: "コンパイルして全ての分岐をチェックしよう" },
      elements: ["#link-compile", "#link-play", "#link-direct-play"],
      mascot: "a_clock_happy.png",
    },
  ];

  var currentStep = -1;
  var spotlight = null;
  var tooltip = null;
  var active = false;
  var savedOverflow = "";
  var scrollY = 0;

  function createElements() {
    spotlight = document.createElement("div");
    spotlight.className = "guide-spotlight";
    spotlight.style.display = "none";
    document.body.appendChild(spotlight);

    tooltip = document.createElement("div");
    tooltip.className = "guide-tooltip";
    document.body.appendChild(tooltip);
  }

  function getElementsRect(selectors) {
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    var found = false;

    selectors.forEach(function (sel) {
      var el = document.querySelector(sel);
      if (!el) return;
      var r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      found = true;
      minX = Math.min(minX, r.left);
      minY = Math.min(minY, r.top);
      maxX = Math.max(maxX, r.right);
      maxY = Math.max(maxY, r.bottom);
    });

    if (!found) return null;

    var pad = 8;
    return {
      left: minX - pad,
      top: minY - pad,
      width: maxX - minX + pad * 2,
      height: maxY - minY + pad * 2,
      centerX: (minX + maxX) / 2,
      bottom: maxY + pad,
    };
  }

  function scrollToElement(el) {
    var targetY = el.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.35;
    window.scrollTo({ top: Math.max(0, targetY), behavior: "smooth" });
  }

  function showStep(index) {
    currentStep = index;
    var step = STEPS[index];
    if (!step) return;

    var firstEl = document.querySelector(step.elements[0]);
    if (firstEl) scrollToElement(firstEl);

    setTimeout(function () {
      var rect = getElementsRect(step.elements);
      if (!rect) {
        if (index + 1 < STEPS.length) showStep(index + 1);
        return;
      }

      var isLast = index === STEPS.length - 1;
      var titleText = t(step.title);
      var descText = t(step.desc);

      spotlight.style.display = "block";
      spotlight.style.left = rect.left + "px";
      spotlight.style.top = rect.top + "px";
      spotlight.style.width = rect.width + "px";
      spotlight.style.height = rect.height + "px";

      var tipW = Math.min(320, window.innerWidth - 40);
      var tipLeft = Math.max(12, Math.min(rect.centerX - tipW / 2, window.innerWidth - tipW - 12));

      tooltip.style.left = tipLeft + "px";
      tooltip.style.top = (rect.bottom + 16 + 130 < window.innerHeight ? rect.bottom + 16 : rect.top - 150) + "px";
      tooltip.style.maxWidth = tipW + "px";

      tooltip.innerHTML =
        (step.mascot ? '<img src="assets/ui/' + step.mascot + '" class="guide-mascot" />' : '') +
        '<div class="guide-tooltip-stage">' +
        '<span class="guide-tooltip-stage-num">' + (index + 1) + '/' + STEPS.length + '</span>' +
        '<span class="guide-tooltip-stage-name">' + titleText + '</span>' +
        '</div>' +
        '<p class="guide-tooltip-desc">' + descText + '</p>' +
        '<div class="guide-tooltip-actions">' +
        '<button class="guide-btn" data-action="skip">' + t(L.skip) + '</button>' +
        '<button class="guide-btn guide-btn--primary" data-action="' + (isLast ? 'finish' : 'next') + '">' + (isLast ? t(L.done) : t(L.next)) + '</button>' +
        '</div>';

      requestAnimationFrame(function () {
        tooltip.classList.add("visible");
      });
    }, 350);
  }

  function endTour() {
    active = false;
    currentStep = -1;
    try { localStorage.setItem("vn_tour_seen", "1"); } catch (_) {}
    document.body.style.overflow = savedOverflow;
    window.scrollTo({ top: scrollY, behavior: "instant" });
    if (spotlight) spotlight.style.display = "none";
    if (tooltip) { tooltip.classList.remove("visible"); setTimeout(function () { tooltip.innerHTML = ""; }, 350); }
  }

  function handleClick(e) {
    var action = e.target.dataset.action;
    if (action === "next") {
      if (currentStep + 1 < STEPS.length) {
        tooltip.classList.remove("visible");
        setTimeout(function () { showStep(currentStep + 1); }, 150);
      }
    } else if (action === "skip" || action === "finish") {
      endTour();
    }
  }

  function startTour() {
    if (active) return;
    active = true;
    savedOverflow = document.body.style.overflow;
    scrollY = window.scrollY;
    document.body.style.overflow = "hidden";
    if (!spotlight) createElements();
    tooltip.addEventListener("click", handleClick);
    document.addEventListener("keydown", function (e) {
      if (!active) return;
      if (e.key === "Escape") endTour();
      if (e.key === "ArrowRight" && currentStep + 1 < STEPS.length) {
        tooltip.classList.remove("visible");
        setTimeout(function () { showStep(currentStep + 1); }, 150);
      }
    });
    document.addEventListener("click", function (e) {
      if (!active) return;
      if (!tooltip.contains(e.target) && !e.target.closest(".guide-trigger")) endTour();
    });
    showStep(0);
  }

  function init() {
    var trigger = document.createElement("button");
    trigger.className = "guide-trigger";
    trigger.textContent = t(L.trigger);
    trigger.addEventListener("click", startTour);
    document.body.appendChild(trigger);
    var seen = false;
    try { seen = localStorage.getItem("vn_tour_seen") === "1"; } catch (_) {}
    if (!seen) setTimeout(startTour, 600);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
