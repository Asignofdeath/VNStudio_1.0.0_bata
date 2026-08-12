/**
 * 对话历史页 UI — 依赖 DialogueHistoryCore + UICore（screens.history）
 */
(function (global) {
  "use strict";

  function defaultCopy() {
    if (global.UICore?.DEFAULT_HISTORY_RUNTIME_COPY) {
      return { ...global.UICore.DEFAULT_HISTORY_RUNTIME_COPY };
    }
    return {
      title: "对话历史",
      empty: "暂无对话记录",
      playVoiceTitle: "播放语音",
      voiceUnavailable: "无语音",
    };
  }

  function resolveCopy(uiConfig) {
    if (uiConfig && global.UICore) {
      const locale =
        typeof global.VNSettings !== "undefined" ? global.VNSettings.read().locale : undefined;
      return global.UICore.getHistoryRuntimeCopy(uiConfig, locale);
    }
    return defaultCopy();
  }

  function applyHistoryUi(screenEl, uiConfig) {
    if (!uiConfig || !global.UICore) return;
    if (typeof global.UICore.applyHistoryScreenToDocument === "function") {
      global.UICore.applyHistoryScreenToDocument(document, uiConfig);
    } else {
      global.UICore.applyToDocument(document, uiConfig, { screenId: "history" });
    }
    if (screenEl) screenEl.hidden = true;
  }

  function roleEl(root, role) {
    return root?.querySelector(`[data-internal-role="${role}"]`) || null;
  }

  function setText(el, text) {
    if (el) el.textContent = text;
  }

  function createHistoryUI(options = {}) {
    const screenEl = options.screenEl;
    if (!screenEl) throw new Error("HistoryUI 需要 screenEl");

    const getEntries = options.getEntries || (() => []);
    const resolveAvatarFile = options.resolveAvatarFile || (() => "");
    const onPlayVoice = options.onPlayVoice || (() => {});
    const onClose = options.onClose || (() => {});

    let uiConfig = options.uiConfig || null;
    let copy = resolveCopy(uiConfig);
    let uiApplied = false;
    let openState = false;
    let playingEntryId = null;

    function listEl() {
      return document.getElementById("history-list");
    }

    function templateEl() {
      return document.getElementById("history-entry-template");
    }

    function queryRole(role) {
      return roleEl(screenEl, role);
    }

    function refreshUiConfig(next) {
      uiConfig = next || null;
      copy = resolveCopy(uiConfig);
      uiApplied = false;
    }

    function ensureUiApplied() {
      if (!uiConfig || uiApplied) return;
      applyHistoryUi(screenEl, uiConfig);
      uiApplied = true;
    }

    function resolveTitle() {
      if (copy?.title) return copy.title;
      if (uiConfig && global.UICore) {
        const fromTemplate = global.UICore.getHistoryInternalPreviewText(
          uiConfig,
          "history-header",
          "history-title",
        );
        if (fromTemplate) return fromTemplate;
      }
      return copy?.title || "";
    }

    function setAvatarVisual(avatarEl, speaker, avatarFile) {
      if (!avatarEl) return;
      avatarEl.innerHTML = "";
      if (avatarFile) {
        const img = document.createElement("img");
        img.className = "ui-internal__img";
        img.src = avatarFile;
        img.alt = speaker || "";
        avatarEl.appendChild(img);
        return;
      }
      const placeholder = document.createElement("span");
      placeholder.className = "history-avatar-placeholder";
      placeholder.textContent = (speaker || "—").slice(0, 1);
      avatarEl.appendChild(placeholder);
    }

    function bindEntry(entryNode, entry) {
      setText(roleEl(entryNode, "history-entry-speaker"), entry.speaker || "—");
      setText(roleEl(entryNode, "history-entry-text"), entry.text || "");
      setAvatarVisual(
        roleEl(entryNode, "history-entry-avatar"),
        entry.speaker,
        resolveAvatarFile(entry.speaker) || "",
      );

      const hasVoice = !!String(entry.voiceFile || "").trim();
      entryNode.classList.toggle("is-voice-disabled", !hasVoice);
      const voiceHit = roleEl(entryNode, "history-entry-voice-hit");
      if (voiceHit) {
        voiceHit.title = hasVoice ? copy.playVoiceTitle : copy.voiceUnavailable;
        voiceHit.dataset.entryId = entry.id;
        voiceHit.dataset.disabled = hasVoice ? "0" : "1";
      }
    }

    function renderList() {
      ensureUiApplied();
      const host = listEl();
      const template = templateEl();
      if (!host || !template) return;

      const entries = getEntries();
      host.innerHTML = "";

      if (!entries.length) {
        const empty = document.createElement("p");
        empty.className = "history-runtime-empty";
        empty.textContent = copy.empty;
        host.appendChild(empty);
        return;
      }

      for (const entry of entries) {
        const node = template.cloneNode(true);
        node.id = "";
        node.hidden = false;
        node.removeAttribute("aria-hidden");
        node.classList.add("history-runtime-entry");
        node.dataset.entryId = entry.id;
        bindEntry(node, entry);
        host.appendChild(node);
      }
    }

    function refreshLocale() {
      copy = resolveCopy(uiConfig);
      setText(queryRole("history-title"), resolveTitle());
      if (openState) renderList();
    }

    function open() {
      ensureUiApplied();
      setText(queryRole("history-title"), resolveTitle());
      renderList();
      screenEl.hidden = false;
      openState = true;
    }

    function close() {
      screenEl.hidden = true;
      openState = false;
      playingEntryId = null;
      onClose();
    }

    function isOpen() {
      return openState;
    }

    if (!screenEl._vnHistoryBound) {
      screenEl._vnHistoryBound = true;
      screenEl.addEventListener("click", (e) => {
        const target = e.target.closest("[data-internal-role]");
        if (!target) return;
        e.stopPropagation();
        const role = target.dataset.internalRole;
        if (role === "history-close-hit") {
          close();
          return;
        }
        if (role === "history-entry-voice-hit") {
          if (target.dataset.disabled === "1") return;
          const entryId = target.dataset.entryId;
          const entry = getEntries().find((item) => item.id === entryId);
          if (!entry?.voiceFile) return;
          playingEntryId = entry.id;
          onPlayVoice(entry);
        }
      });
    }

    return {
      open,
      close,
      isOpen,
      refreshLocale,
      refresh: renderList,
      refreshUiConfig,
    };
  }

  global.HistoryUI = { create: createHistoryUI };
})(typeof window !== "undefined" ? window : globalThis);
