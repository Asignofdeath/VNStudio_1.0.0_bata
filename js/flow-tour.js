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
    trigger: { zh: "何意味？", en: "What's this?", ja: "これは何？" },
  };

  var STEPS = [
    {
      title: { zh: "剧本导图", en: "Script Map", ja: "脚本マップ" },
      desc: { zh: "剧本导图是整个游戏的运行流程以及故事走向地图。", en: "The Script Map visualizes your game's runtime flow and story direction.", ja: "脚本マップは、ゲーム全体の実行フローと物語の展開を示す地図です。" },
      focus: "#canvas-container",
      mascot: "a_clock_happy.png",
    },
    {
      title: { zh: "添加节点", en: "Add Node", ja: "ノード追加" },
      desc: { zh: "接下来请右击画布！", en: "Now, right-click the canvas!", ja: "次に、キャンバスを右クリック！" },
      focus: null,
      requireRightClick: true,
      mascot: "a_clock_happy.png",
    },
    {
      title: { zh: "剧本节点", en: "Script Node", ja: "脚本ノード" },
      desc: { zh: "这就是你在剧本管理界面创建的每个文件！", en: "These are the script files you created in Script Manager!", ja: "これが脚本管理画面で作成した各ファイルです！" },
      focus: "#canvas-menu [data-add-type='script']",
      keepMenu: true,
      mascot: "a_clock_normal.png",
    },
    {
      title: { zh: "分支节点", en: "Branch Node", ja: "分岐ノード" },
      desc: { zh: "控制故事流程中的分支", en: "Controls branching in the story flow", ja: "物語の分岐を制御します" },
      focus: "#canvas-menu [data-add-type='branch']",
      keepMenu: true,
      mascot: "a_clock_normal.png",
    },
    {
      title: { zh: "便签节点", en: "Sticky Note", ja: "付箋ノード" },
      desc: { zh: "顾名思义", en: "Just as the name says", ja: "その名の通り" },
      focus: "#canvas-menu [data-add-type='sticky']",
      keepMenu: true,
      mascot: "a_clock_shy.png",
    },
    {
      title: { zh: "故事链", en: "Story Chains", ja: "ストーリーチェーン" },
      desc: {
        zh: "左侧栏把连通节点分成主线、支线等故事链，方便整理复杂剧情。右键节点选择「创建故事链」；点击链名可高亮并聚焦该条线。侧栏标题旁的按钮可收起。",
        en: "The left sidebar groups connected nodes into story chains (main line, side routes, etc.). Right-click a node and choose Create story chain; click a chain name to highlight and focus it. Use the button beside the title to collapse the sidebar.",
        ja: "左サイドバーで連結ノードをメイン線・支線などのストーリーチェーンに分けて整理できます。ノードを右クリックして「ストーリーチェーンを作成」、チェーン名をクリックするとハイライトしてフォーカスします。タイトル横のボタンでサイドバーを折りたためます。",
      },
      focus: "#flow-sidebar",
      ensureSidebarOpen: true,
      mascot: "a_clock_normal.png",
    },
    {
      title: { zh: "连线", en: "Connect", ja: "接続" },
      desc: { zh: "从节点的任意端口拖拽即可拉出连线。", en: "Drag from any port on a node to create a connection.", ja: "ノードの任意のポートからドラッグして接続線を引けます。" },
      focus: "[data-type='script']",
      mascot: "a_clock_happy.png",
    },
    {
      title: { zh: "启程", en: "Departure", ja: "出発" },
      desc: { zh: "命运之轮转动！", en: "The wheel of fate turns!", ja: "運命の輪が回り出す！" },
      focus: null,
      mascot: "a_clock_happy.png",
    },
  ];

  var currentStep = -1;
  var spotlight = null;
  var tooltip = null;
  var active = false;
  var savedOverflow = "";
  var scrollY = 0;
  var closeClickHandler = null;
  var keyHandler = null;
  var ctxHandler = null;

  function createElements() {
    spotlight = document.createElement("div");
    spotlight.className = "flow-tour-spotlight";
    spotlight.style.display = "none";
    document.body.appendChild(spotlight);
    tooltip = document.createElement("div");
    tooltip.className = "flow-tour-tooltip";
    document.body.appendChild(tooltip);
  }

  function getRect(sel) {
    var el = document.querySelector(sel);
    if (!el) return null;
    var r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    return { left: r.left - 6, top: r.top - 6, width: r.width + 12, height: r.height + 12, centerX: (r.left + r.right) / 2, bottom: r.bottom + 6 };
  }

  function fullRect() {
    return { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight, centerX: window.innerWidth / 2, bottom: window.innerHeight * 0.5 };
  }

  function clamp(val, min, max) { return Math.max(min, Math.min(val, max)); }

  function showStep(index) {
    currentStep = index;
    var step = STEPS[index];
    if (!step) return;

    if (step.keepMenu) { var m = document.getElementById("canvas-menu"); if (m) m.hidden = false; }
    if (step.focus) {
      var el = document.querySelector(step.focus);
      if (el) { var targetY = el.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.35; window.scrollTo({ top: Math.max(0, targetY), behavior: "smooth" }); }
    }

    setTimeout(function () {
      if (step.keepMenu) { var m = document.getElementById("canvas-menu"); if (m) m.hidden = false; }
      if (step.ensureSidebarOpen && window.VnFlowSidebar) window.VnFlowSidebar.ensureOpen();

      var rect;
      if (!step.focus) rect = fullRect();
      else { rect = getRect(step.focus); if (!rect) rect = fullRect(); }

      var isLast = index === STEPS.length - 1;
      var waitForClick = !!step.requireRightClick;
      var titleText = t(step.title);
      var descText = t(step.desc);

      spotlight.style.display = "block";
      spotlight.style.left = rect.left + "px";
      spotlight.style.top = rect.top + "px";
      spotlight.style.width = rect.width + "px";
      spotlight.style.height = rect.height + "px";
      spotlight.style.borderRadius = step.focus ? "8px" : "0";

      var tipW = Math.min(320, window.innerWidth - 40);
      var tipLeft = clamp(rect.centerX - tipW / 2, 12, window.innerWidth - tipW - 12);
      var below = rect.bottom + 16 + 130 < window.innerHeight;
      var tipTop = clamp(below ? rect.bottom + 16 : rect.top - 150, 8, window.innerHeight - 150);

      tooltip.style.left = tipLeft + "px";
      tooltip.style.top = tipTop + "px";
      tooltip.style.maxWidth = tipW + "px";

      var actionHtml;
      if (waitForClick) actionHtml = '';
      else actionHtml =
        '<button class="flow-tour-btn" data-action="skip">' + t(L.skip) + '</button>' +
        '<button class="flow-tour-btn flow-tour-btn--primary" data-action="' + (isLast ? 'finish' : 'next') + '">' + (isLast ? t(L.done) : t(L.next)) + '</button>';

      tooltip.innerHTML =
        (step.mascot ? '<img src="assets/ui/' + step.mascot + '" class="flow-tour-mascot" />' : '') +
        '<div class="flow-tour-tooltip-stage">' +
        '<span class="flow-tour-tooltip-stage-num">' + (index + 1) + '/' + STEPS.length + '</span>' +
        '<span class="flow-tour-tooltip-stage-name">' + titleText + '</span>' +
        '</div>' +
        '<p class="flow-tour-tooltip-desc">' + descText + '</p>' +
        '<div class="flow-tour-tooltip-actions">' + actionHtml + '</div>';

      requestAnimationFrame(function () { tooltip.classList.add("visible"); });
    }, 350);
  }

  function endTour() {
    active = false; currentStep = -1;
    try { localStorage.setItem("vn_flow_tour_seen", "1"); } catch (_) {}
    document.body.style.overflow = savedOverflow;
    window.scrollTo({ top: scrollY, behavior: "instant" });
    if (spotlight) spotlight.style.display = "none";
    if (tooltip) { tooltip.classList.remove("visible"); setTimeout(function () { tooltip.innerHTML = ""; }, 350); }
    if (closeClickHandler) { document.removeEventListener("click", closeClickHandler); closeClickHandler = null; }
    if (keyHandler) { document.removeEventListener("keydown", keyHandler); keyHandler = null; }
    if (ctxHandler) { document.removeEventListener("contextmenu", ctxHandler); ctxHandler = null; }
  }

  function nextStep() {
    if (currentStep + 1 < STEPS.length) {
      tooltip.classList.remove("visible");
      setTimeout(function () { showStep(currentStep + 1); }, 150);
    }
  }

  function handleClick(e) {
    e.stopPropagation();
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
    keyHandler = function (e) {
      if (!active) return;
      if (e.key === "Escape") endTour();
      if (e.key === "ArrowRight" && currentStep >= 0 && !STEPS[currentStep].requireRightClick) nextStep();
    };
    document.addEventListener("keydown", keyHandler);
    closeClickHandler = function (e) {
      if (!active) return;
      if (!tooltip.contains(e.target) && !e.target.closest(".flow-tour-trigger")) endTour();
    };
    document.addEventListener("click", closeClickHandler);
    ctxHandler = function () { if (!active || currentStep !== 1) return; nextStep(); };
    document.addEventListener("contextmenu", ctxHandler, true);
    showStep(0);
  }

  function init() {
    var trigger = document.createElement("button");
    trigger.className = "flow-tour-trigger";
    trigger.textContent = t(L.trigger);
    trigger.addEventListener("click", startTour);
    document.body.appendChild(trigger);
    var seen = false;
    try { seen = localStorage.getItem("vn_flow_tour_seen") === "1"; } catch (_) {}
    if (!seen) setTimeout(startTour, 600);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
