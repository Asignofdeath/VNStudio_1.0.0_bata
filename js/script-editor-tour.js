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
    trigger: { zh: "有疑惑？", en: "Questions?", ja: "疑問？" },
  };

  var STEPS = [
    {
      title: { zh: "打断点", en: "Breakpoints", ja: "ブレークポイント" },
      desc: { zh: "点行号设起点，Shift + 点设终点。跃进的意思是，从开始运行开始，跃进到达设定的调试区间起点（瞬间执行中间所有步骤）", en: "Click a line number to set start, Shift+click to set end. Leaping means the engine fast-forwards from the start to your debug range (instantly executing all steps in between)", ja: "行番号をクリックで開始点、Shift＋クリックで終了点を設定。ジャンプとは、開始からデバッグ区間の開始点まで一気に飛ぶこと（間のステップを瞬間実行）" },
      focus: "#line-numbers",
      mascot: "a_clock_normal.png",
    },
    {
      title: { zh: "跃进调试", en: "Leap Debug", ja: "ジャンプデバッグ" },
      desc: { zh: "选择「游戏开头跃进」可以测试整条路线，「本章开头跃进」只测试当前剧本，快速定位问题", en: "Choose 'Leap from Game Start' to test the full route, or 'Leap from Chapter Start' to test just this script — quickly pinpoint issues", ja: "「ゲーム先頭からジャンプ」で全ルートをテスト、「本章先頭からジャンプ」で現在の脚本のみテスト——素早く問題を特定" },
      focus: "#debug-origin",
      mascot: "a_clock_happy.png",
    },
    {
      title: { zh: "主本 / 译本", en: "Master / Translation", ja: "原本 / 訳本" },
      desc: { zh: "主本是编译运行源文件，译本为运行时替换文本。", en: "Master is the compiled source. Translations replace text at runtime without touching the source.", ja: "原本はコンパイル実行のソースファイル。訳本は実行時にテキストを置き換えるもので、原本には影響しない。" },
      focus: "#content-locale",
      mascot: "a_clock_normal.png",
    },
    {
      title: { zh: "基础指令", en: "Basic Commands", ja: "基本指令" },
      desc: { zh: "最基础指令有：场景、台词、背景、立绘，可以尝试点击上方的指令模板进行输入。放心，剧本编写起来十分简单，就像剧本家在纸上编写视觉小说的脚本一样。", en: "The essentials: Scene, Dialogue, Background, Sprite. Try clicking the command templates above. Don't worry — writing is as simple as a playwright drafting a visual novel on paper.", ja: "基本指令は：シーン、セリフ、背景、立ち絵。上部の指令テンプレートをクリックして入力してみよう。安心して——脚本執筆は、劇作家が紙にビジュアルノベルの脚本を書くのと同じくらい簡単です。" },
      focus: null,
      mascot: "a_clock_shy.png",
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
    spotlight.className = "se-tour-spotlight";
    spotlight.style.display = "none";
    document.body.appendChild(spotlight);
    tooltip = document.createElement("div");
    tooltip.className = "se-tour-tooltip";
    document.body.appendChild(tooltip);
  }

  function getRect(sel) {
    var el = typeof sel === "string" ? document.querySelector(sel) : sel;
    if (!el) return null;
    var r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    return { left: r.left - 8, top: r.top - 8, width: r.width + 16, height: r.height + 16, centerX: (r.left + r.right) / 2, bottom: r.bottom + 8 };
  }

  function fullRect() {
    return { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight, centerX: window.innerWidth / 2, bottom: window.innerHeight * 0.5 };
  }

  function getTargetRect(step) {
    if (!step.focus) return fullRect();
    var r = getRect(step.focus);
    return r || fullRect();
  }

  function scrollToEl(sel) {
    var el = document.querySelector(sel);
    if (!el) return;
    var targetY = el.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.35;
    window.scrollTo({ top: Math.max(0, targetY), behavior: "smooth" });
  }

  function showStep(index) {
    currentStep = index;
    var step = STEPS[index];
    if (!step) return;
    if (step.focus) scrollToEl(step.focus);

    setTimeout(function () {
      var rect = getTargetRect(step);
      if (!rect) return;

      var isLast = index === STEPS.length - 1;
      var titleText = t(step.title);
      var descText = t(step.desc);

      spotlight.style.display = "block";
      spotlight.style.left = rect.left + "px";
      spotlight.style.top = rect.top + "px";
      spotlight.style.width = rect.width + "px";
      spotlight.style.height = rect.height + "px";
      spotlight.style.borderRadius = step.focus ? "10px" : "0";

      var tipW = Math.min(340, window.innerWidth - 40);
      var tipLeft = Math.max(12, Math.min(rect.centerX - tipW / 2, window.innerWidth - tipW - 12));
      var below = rect.bottom + 16 + 140 < window.innerHeight;
      var tipTop = Math.max(8, Math.min(below ? rect.bottom + 16 : rect.top - 160, window.innerHeight - 160));

      tooltip.style.left = tipLeft + "px";
      tooltip.style.top = tipTop + "px";
      tooltip.style.maxWidth = tipW + "px";

      tooltip.innerHTML =
        (step.mascot ? '<img src="assets/ui/' + step.mascot + '" class="se-tour-mascot" />' : '') +
        '<div class="se-tour-tooltip-stage">' +
        '<span class="se-tour-tooltip-stage-num">' + (index + 1) + '/' + STEPS.length + '</span>' +
        '<span class="se-tour-tooltip-stage-name">' + titleText + '</span>' +
        '</div>' +
        '<p class="se-tour-tooltip-desc">' + descText + '</p>' +
        '<div class="se-tour-tooltip-actions">' +
        '<button class="se-tour-btn" data-action="skip">' + t(L.skip) + '</button>' +
        '<button class="se-tour-btn se-tour-btn--primary" data-action="' + (isLast ? 'finish' : 'next') + '">' + (isLast ? t(L.done) : t(L.next)) + '</button>' +
        '</div>';

      requestAnimationFrame(function () { tooltip.classList.add("visible"); });
    }, 350);
  }

  function endTour() {
    active = false; currentStep = -1;
    try { localStorage.setItem("vn_script_tour_seen", "1"); } catch (_) {}
    document.body.style.overflow = savedOverflow;
    window.scrollTo({ top: scrollY, behavior: "instant" });
    if (spotlight) spotlight.style.display = "none";
    if (tooltip) { tooltip.classList.remove("visible"); setTimeout(function () { tooltip.innerHTML = ""; }, 350); }
  }

  function nextStep() {
    if (currentStep + 1 < STEPS.length) {
      tooltip.classList.remove("visible");
      setTimeout(function () { showStep(currentStep + 1); }, 150);
    }
  }

  function handleClick(e) {
    var action = e.target.dataset.action;
    if (action === "next") nextStep();
    else if (action === "skip" || action === "finish") endTour();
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
      if (e.key === "ArrowRight") nextStep();
    });
    document.addEventListener("click", function closeClick(e) {
      if (!active) return;
      if (!tooltip.contains(e.target) && !e.target.closest(".se-tour-trigger")) endTour();
    });
    showStep(0);
  }

  function init() {
    var trigger = document.createElement("button");
    trigger.className = "se-tour-trigger";
    trigger.textContent = t(L.trigger);
    trigger.addEventListener("click", startTour);
    document.body.appendChild(trigger);
    var seen = false;
    try { seen = localStorage.getItem("vn_script_tour_seen") === "1"; } catch (_) {}
    if (!seen) setTimeout(startTour, 600);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
