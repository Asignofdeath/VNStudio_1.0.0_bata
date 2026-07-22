/**
 * 自由写作：卡片类嵌入（链接、待办）拖拽
 */
(function (global) {
  "use strict";

  const CARD_SELECTOR = ".we-embed-link, .we-embed-task";

  let previewEl = null;
  let onChange = () => {};

  function selectCard(embed, e) {
    if (!previewEl || !embed) return;
    if (typeof WritingCanvasActions !== "undefined") {
      WritingCanvasActions.selectItemUnlessMultiKeep(previewEl, embed, e);
      return;
    }
    previewEl.querySelectorAll(`${CARD_SELECTOR}.is-selected`).forEach((el) => {
      el.classList.remove("is-selected");
    });
    embed.classList.add("is-selected");
  }

  function canStartDrag(embed, target) {
    if (embed.classList.contains("we-embed-link")) {
      return !!target.closest(".we-card-drag-bar");
    }
    if (embed.classList.contains("we-embed-task")) {
      return !target.closest("input");
    }
    return false;
  }

  function setupCard(embed) {
    if (embed.dataset.cardBound === "1") return;
    embed.dataset.cardBound = "1";

    embed.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      if (e.target.closest("input")) return;
      if (typeof WritingCanvasActions !== "undefined" && WritingCanvasActions.isAdditiveSelectEvent(e)) {
        e.preventDefault();
        selectCard(embed, e);
        return;
      }
      if (canStartDrag(embed, e.target)) {
        e.preventDefault();
        selectCard(embed, e);
        if (typeof WritingCanvasDrag !== "undefined") {
          WritingCanvasDrag.beginMove(previewEl, embed, e);
        }
        return;
      }
      selectCard(embed, e);
    });
  }

  function bind(preview, changeCb) {
    previewEl = preview;
    onChange = changeCb || (() => {});
    if (typeof WritingCanvasDrag !== "undefined") {
      WritingCanvasDrag.bind(preview, onChange);
    }
    preview.querySelectorAll(CARD_SELECTOR).forEach(setupCard);
  }

  global.WritingCardInteract = {
    bind,
    selectCard,
  };
})(window);
