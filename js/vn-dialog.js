/* VN Studio — 共享确认弹窗：替代原生 confirm()，样式复用 studio.css 的 .vn-modal 体系。
 * VNDialog.confirm(options) → Promise<boolean>
 * options: { title?, body, okText?, cancelText? }，也可直接传字符串作为 body。
 * 确定 resolve(true)；取消 / ESC / 点击遮罩 / 关闭按钮 resolve(false)。
 * 按钮文案默认读 StudioLocale 的 common.ok / common.cancel。
 */
(function () {
  "use strict";

  function label(key, fallback) {
    if (typeof StudioLocale !== "undefined") {
      const text = StudioLocale.getText(key);
      if (text) return text;
    }
    return fallback;
  }

  function confirm(opts) {
    const o = typeof opts === "string" ? { body: opts } : opts || {};
    return new Promise((resolve) => {
      let closed = false;

      function onKeydown(e) {
        if (e.key === "Escape") close(false);
      }

      function close(result) {
        if (closed) return;
        closed = true;
        document.removeEventListener("keydown", onKeydown);
        modal.remove();
        resolve(result);
      }

      const modal = document.createElement("div");
      modal.className = "vn-modal";
      modal.setAttribute("role", "dialog");
      modal.setAttribute("aria-modal", "true");

      const content = document.createElement("div");
      content.className = "vn-modal-content";

      if (o.title) {
        const header = document.createElement("div");
        header.className = "vn-modal-header";
        const heading = document.createElement("h3");
        heading.textContent = o.title;
        const closeBtn = document.createElement("button");
        closeBtn.type = "button";
        closeBtn.className = "vn-modal-close";
        closeBtn.setAttribute("aria-label", "close");
        closeBtn.textContent = "\u00d7";
        closeBtn.addEventListener("click", () => close(false));
        header.append(heading, closeBtn);
        content.appendChild(header);
      }

      const body = document.createElement("div");
      body.className = "vn-modal-body";
      const text = document.createElement("p");
      text.className = "vn-dialog-body";
      text.textContent = o.body || "";
      body.appendChild(text);
      content.appendChild(body);

      const footer = document.createElement("div");
      footer.className = "vn-modal-footer";
      const cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.className = "vn-btn vn-btn-secondary active";
      cancelBtn.textContent = o.cancelText || label("common.cancel", "取消");
      cancelBtn.addEventListener("click", () => close(false));
      const okBtn = document.createElement("button");
      okBtn.type = "button";
      okBtn.className = "vn-btn vn-btn-primary";
      okBtn.textContent = o.okText || label("common.ok", "确定");
      okBtn.addEventListener("click", () => close(true));
      footer.append(cancelBtn, okBtn);
      content.appendChild(footer);

      modal.appendChild(content);
      modal.addEventListener("mousedown", (e) => {
        if (e.target === modal) close(false);
      });
      document.addEventListener("keydown", onKeydown);
      document.body.appendChild(modal);
      modal.classList.add("active");
      okBtn.focus();
    });
  }

  window.VNDialog = { confirm };
})();
