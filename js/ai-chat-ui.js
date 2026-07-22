/**

 * AI 助手对话页 — 多会话：侧边栏列表 + 新聊天，记录持久化于服务端。

 */

(function () {

  "use strict";



  const params = new URLSearchParams(window.location.search);

  const game = GameStore.resolveGame(params.get("game"));



  const els = {

    back: document.getElementById("btn-back"),

    title: document.getElementById("page-title"),

    subtitle: document.getElementById("page-subtitle"),

    chatList: document.getElementById("chat-list"),

    sidebarLabel: document.getElementById("sidebar-list-label"),

    toggleArchived: document.getElementById("btn-toggle-archived"),

    ctxArchive: document.getElementById("ctx-archive"),

    ctxUnarchive: document.getElementById("ctx-unarchive"),

    newChat: document.getElementById("btn-new-chat"),

    messages: document.getElementById("messages"),

    emptyHint: document.getElementById("empty-hint"),

    input: document.getElementById("input"),

    send: document.getElementById("btn-send"),

    sendSpinner: document.getElementById("send-spinner"),

    contextMeter: document.getElementById("context-meter"),

    contextRingFill: document.getElementById("context-ring-fill"),

    contextPopoverSummary: document.getElementById("context-popover-summary"),

    contextPopoverBreakdown: document.getElementById("context-popover-breakdown"),

    contextPopoverRules: document.getElementById("context-popover-rules"),

    contextMenu: document.getElementById("chat-context-menu"),

    modelPick: document.getElementById("chat-model-pick"),

    modePicker: document.getElementById("chat-mode-picker"),

    modePickBtn: document.getElementById("chat-mode-pick-btn"),

    modeMenu: document.getElementById("chat-mode-menu"),

    modePickLabel: document.querySelector(".ac-mode-pick-btn__label"),

    devGuideModal: document.getElementById("modal-ai-dev-guide"),

    devGuideBtn: document.getElementById("btn-ai-dev-guide"),

    folderBackup: document.getElementById("btn-folder-backup"),

    devGuideClose: document.getElementById("btn-ai-dev-guide-close"),

    emptyDevGuideLink: document.getElementById("empty-hint-dev-guide"),

    planPanel: document.getElementById("plan-panel"),

    planPhaseLabel: document.getElementById("plan-phase-label"),

    planDocument: document.getElementById("plan-document"),

    planSteps: document.getElementById("plan-steps"),

    planDocWrap: document.getElementById("plan-doc-wrap"),

    btnPlanStart: document.getElementById("btn-plan-start"),

    btnPlanNext: document.getElementById("btn-plan-next"),

    btnPlanBack: document.getElementById("btn-plan-back"),

    btnPlanSkip: document.getElementById("btn-plan-skip"),

  };

  const CHAT_MODE_KEY = "vn-studio-ai-chat-mode";

  /** 与 js/studio-locale.js 的 LOCALE_PREF_KEY 一致 */
  const STUDIO_LOCALE_KEY = "vn_script_locale";
  const SUPPORTED_STUDIO_LOCALES = ["zh", "en", "ja"];

  /** 读取用户当前 Studio 界面语言，供 AI 回复语言偏好 */
  function getStudioUiLocale() {
    if (typeof StudioLocale !== "undefined") {
      StudioLocale.syncActiveLocale?.();
      return StudioLocale.getActiveLocale();
    }
    try {
      const stored = localStorage.getItem(STUDIO_LOCALE_KEY);
      if (stored && SUPPORTED_STUDIO_LOCALES.includes(stored)) return stored;
    } catch {
      /* ignore */
    }
    return "zh";
  }

  /** 读取 Studio 界面文案 */
  function t(key, vars) {
    if (typeof StudioLocale !== "undefined") {
      return StudioLocale.getText(key, vars);
    }
    return "";
  }

  /** 应用静态 DOM 标签并刷新依赖文案的动态 UI */
  function applyAiChatLabels() {
    if (typeof StudioLocale === "undefined") return;
    StudioLocale.syncActiveLocale();
    StudioLocale.applyDomLabels();
    StudioLocale.applyDocumentLocale?.();
    initHeader();
    syncArchivedEntryUi();
    syncModePickUi();
    renderChatList();
    if (sessionPlan) renderPlanPanel(sessionPlan);
    if (els.modelPick?.options.length === 1 && !els.modelPick.value) {
      els.modelPick.options[0].textContent = t("aiChat.modelLoading");
    }
  }

  /** 发给 /api/ai/chat* 的编辑器上下文 */
  function buildChatRequestContext() {
    return {
      editor: "ai-chat",
      mode: getChatMode(),
      studioLocale: getStudioUiLocale(),
    };
  }

  /** AI 助手头像（Studio 根目录 assets/ui） */
  const ASSISTANT_AVATAR_SRC = "assets/ui/a_clock_normal.png";

  function getChatModeOptions() {
    return {
      ask: t("aiChat.modeAsk"),
      agent: t("aiChat.modeAgent"),
      plan: t("aiChat.modePlan"),
    };
  }

  let chatMode = "agent";

  /** 当前会话的规划状态（与 session.plan 同步） */
  let sessionPlan = null;



  /** 发给模型的 user/assistant 序列 */

  const history = [];

  /** 侧边栏展示的会话摘要 */

  let sessions = [];

  /** 已归档会话（单独拉取，用于「已归档」视图） */

  let archivedSessions = [];

  /** 侧边栏列表视图：active=常规列表，archived=已归档 */

  let listView = "active";

  let activeChatId = params.get("chat") || "";

  let sending = false;

  /** 当前流式请求的中止控制器；点击发送钮「停止」时 abort */
  let sendAbortController = null;

  let booted = false;

  /** 加载历史时，trace 与紧随其后的 assistant 归入同一 turn */
  let pendingTurnEl = null;



  function formatTime(iso) {

    if (!iso) return "";

    const d = new Date(iso);

    if (Number.isNaN(d.getTime())) return "";

    const pad = (n) => String(n).padStart(2, "0");

    return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

  }



  function chatUrl(chatId) {

    const q = new URLSearchParams();

    if (game?.id) q.set("game", game.id);

    if (chatId) q.set("chat", chatId);

    const s = q.toString();

    return s ? `?${s}` : window.location.pathname;

  }



  function setActiveChatId(chatId, pushState) {

    activeChatId = chatId || "";

    if (pushState !== false && game?.id) {

      const url = chatUrl(activeChatId);

      window.history.replaceState(null, "", url);

    }

  }



  function updateEmptyState() {

    if (!els.emptyHint) return;

    els.emptyHint.hidden = history.length > 0 || sending;

  }



  /** 创建 AI 助手头像元素 */
  function createAssistantAvatar() {
    const img = document.createElement("img");
    img.className = "ac-assistant-avatar";
    img.src = ASSISTANT_AVATAR_SRC;
    img.alt = "AI";
    img.width = 36;
    img.height = 36;
    img.decoding = "async";
    return img;
  }

  /** 助手消息走 Markdown 渲染；用户/错误等保持纯文本，避免 XSS */
  function setMessageContent(el, content, role) {
    if (!el) return;
    const resolvedRole = role || "";
    const isAssistant =
      resolvedRole === "assistant" || el.classList.contains("ac-msg--assistant");
    if (isAssistant && window.AiChatMarkdown?.renderChatMarkdown) {
      el.classList.add("ac-msg--md");
      el.innerHTML = AiChatMarkdown.renderChatMarkdown(content);
    } else {
      el.classList.remove("ac-msg--md");
      el.textContent = content;
    }
  }

  function appendMessage(role, content, className) {

    if (els.emptyHint) els.emptyHint.hidden = true;

    const resolvedRole = className || role;

    if (resolvedRole === "assistant") {
      const row = document.createElement("div");
      row.className = "ac-msg-row ac-msg-row--assistant";
      row.appendChild(createAssistantAvatar());
      const div = document.createElement("div");
      div.className = "ac-msg ac-msg--assistant";
      setMessageContent(div, content, "assistant");
      row.appendChild(div);
      els.messages.appendChild(row);
      els.messages.scrollTop = els.messages.scrollHeight;
      return div;
    }

    const div = document.createElement("div");

    div.className = `ac-msg ac-msg--${resolvedRole}`;

    setMessageContent(div, content, resolvedRole);

    els.messages.appendChild(div);

    els.messages.scrollTop = els.messages.scrollHeight;

    return div;

  }



  function renderEntry(entry) {

    if (!entry) return;

    if (entry.type === "user") {

      if (entry.content) appendMessage("user", entry.content);

      return;

    }

    if (entry.type === "trace") {

      renderTraceTimeline(entry.trace);

      return;

    }

    if (!entry.content) return;

    if (entry.type === "assistant") {

      if (pendingTurnEl) {

        const el = getOrCreateAssistantEl(pendingTurnEl);

        setMessageContent(el, entry.content, "assistant");

        pendingTurnEl = null;

      } else {

        appendMessage("assistant", entry.content);

      }

      return;

    }

    else if (entry.type === "tool") appendMessage("tool", entry.content, "tool");

    else if (entry.type === "error") appendMessage("error", entry.content, "error");

  }



  function clearMessageDom() {

    els.messages.innerHTML = "";

    if (els.emptyHint) els.messages.appendChild(els.emptyHint);

  }



  let contextEstimateTimer = null;

  let contextEstimateSeq = 0;

  let contextMenuChatId = "";



  const CONTEXT_RING_CIRC = 2 * Math.PI * 8;



  function formatTokenCountDetailed(n) {

    const num = Number(n) || 0;

    if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;

    return String(Math.round(num));

  }



  function formatTokenCount(n) {

    const num = Number(n) || 0;

    if (num >= 10000) return `${Math.round(num / 1000)}k`;

    if (num >= 1000) return `${(num / 1000).toFixed(1)}k`;

    return String(num);

  }



  function updateContextMeter(data) {

    if (!els.contextMeter) return;

    const fill = els.contextRingFill;

    const summary = els.contextPopoverSummary;

    const breakdown = els.contextPopoverBreakdown;

    const rulesList = els.contextPopoverRules;



    if (!data) {

      if (fill) fill.style.strokeDashoffset = String(CONTEXT_RING_CIRC);

      els.contextMeter.classList.remove("is-warn", "is-hot");

      if (summary) summary.textContent = "—";

      if (breakdown) breakdown.textContent = "";

      if (rulesList) {

        rulesList.innerHTML = "";

        const li = document.createElement("li");

        li.className = "is-empty";

        li.textContent = t("aiChat.noRules");

        rulesList.appendChild(li);

      }

      return;

    }



    const est = data.estimatedTokens || 0;

    const win = data.contextWindow || 0;

    const pctExact =

      data.percentExact != null

        ? Number(data.percentExact)

        : win > 0

          ? Math.min(100, (est / win) * 100)

          : 0;

    const pct = Math.round(pctExact);



    if (fill) {

      const ratio = win > 0 ? Math.min(1, est / win) : 0;

      fill.style.strokeDasharray = String(CONTEXT_RING_CIRC);

      fill.style.strokeDashoffset = String(CONTEXT_RING_CIRC * (1 - ratio));

    }



    els.contextMeter.classList.toggle("is-warn", pct >= 70 && pct < 90);

    els.contextMeter.classList.toggle("is-hot", pct >= 90);



    if (summary) {

      if (win) {

        summary.textContent = t("aiChat.contextUsed", {
          pct: pctExact.toFixed(1),
          used: formatTokenCountDetailed(est),
          total: formatTokenCountDetailed(win),
        });

      } else {

        summary.textContent = t("aiChat.contextTokens", { count: formatTokenCountDetailed(est) });

      }

    }



    const systemTok = data.breakdown?.system ?? 0;

    const messageTok = data.breakdown?.messages ?? 0;

    if (breakdown) {

      const inj = Array.isArray(data.activeRules) ? data.activeRules.length : 0;

      const dropped = Number(data.droppedTurns) || 0;

      let text = t("aiChat.contextBreakdown", {
        system: formatTokenCountDetailed(systemTok),
        messages: formatTokenCountDetailed(messageTok),
      });

      if (inj > 0) text += t("aiChat.injectedRules", { count: inj });

      if (dropped > 0) text += t("aiChat.droppedTurns", { count: dropped });

      if (data.hasCompaction) text += t("aiChat.hasCompaction");

      breakdown.textContent = text;

    }



    if (rulesList) {

      rulesList.innerHTML = "";

      const allRules = Array.isArray(data.projectRules)

        ? data.projectRules

        : (Array.isArray(data.activeRules) ? data.activeRules : []).map((r) =>

            typeof r === "string" ? { title: r, path: r, alwaysApply: true } : r,

          );

      const activeOnly = allRules.filter((r) => r.alwaysApply);



      if (!activeOnly.length) {

        const li = document.createElement("li");

        li.className = "is-empty";

        li.textContent = allRules.length
          ? t("aiChat.noAlwaysApplyRules")
          : t("aiChat.noProjectRules");

        rulesList.appendChild(li);

      }



      for (const rule of activeOnly) {

        const li = document.createElement("li");

        li.className = "is-active";

        const title = rule.title || rule.fileName || rule.path || t("aiChat.unnamedRule");

        li.appendChild(document.createTextNode(title));

        const path = rule.path || rule.fileName;

        if (path && path !== title) {

          const sub = document.createElement("span");

          sub.className = "ac-rule-path";

          sub.textContent = path;

          li.appendChild(sub);

        }

        rulesList.appendChild(li);

      }



      if (allRules.length && !activeOnly.length) {

        for (const rule of allRules) {

          const li = document.createElement("li");

          const title = rule.title || rule.fileName || rule.path || t("aiChat.unnamedRule");

          li.textContent = title;

          rulesList.appendChild(li);

        }

      }

    }

  }



  async function refreshContextEstimate() {

    if (!game?.folder || !els.contextMeter) return;

    const seq = ++contextEstimateSeq;

    try {

      const res = await fetch("/api/ai/chat/context-estimate", {

        method: "POST",

        headers: { "Content-Type": "application/json" },

        body: JSON.stringify({

          folder: game.folder,

          chatId: activeChatId || "",

          messages: history,

          context: buildChatRequestContext(),

          draft: els.input?.value || "",

        }),

      });

      const data = await res.json();

      if (seq !== contextEstimateSeq) return;

      if (!res.ok) throw new Error(data.error || res.statusText);

      updateContextMeter(data);

    } catch {

      if (seq === contextEstimateSeq) updateContextMeter(null);

    }

  }



  function scheduleContextEstimate() {

    clearTimeout(contextEstimateTimer);

    contextEstimateTimer = setTimeout(refreshContextEstimate, 300);

  }



  function closeChatContextMenu() {

    if (!els.contextMenu) return;

    els.contextMenu.hidden = true;

    contextMenuChatId = "";

  }



  function openChatContextMenu(chatId, clientX, clientY) {

    if (!els.contextMenu || sending) return;

    contextMenuChatId = chatId;

    const isArchived =
      listView === "archived" || archivedSessions.some((s) => s.id === chatId);

    if (els.ctxArchive) els.ctxArchive.hidden = isArchived;

    if (els.ctxUnarchive) els.ctxUnarchive.hidden = !isArchived;

    els.contextMenu.hidden = false;

    const pad = 8;

    const rect = els.contextMenu.getBoundingClientRect();

    let x = clientX;

    let y = clientY;

    if (x + rect.width > window.innerWidth - pad) x = window.innerWidth - rect.width - pad;

    if (y + rect.height > window.innerHeight - pad) y = window.innerHeight - rect.height - pad;

    els.contextMenu.style.left = `${Math.max(pad, x)}px`;

    els.contextMenu.style.top = `${Math.max(pad, y)}px`;

  }



  function setSending(on) {

    sending = on;

    // 生成中发送钮变为「停止」，保持可点
    if (els.send) {
      els.send.disabled = false;
      els.send.classList.toggle("ac-send-btn--stop", on);
      els.send.setAttribute("aria-label", on ? t("aiChat.stopGenerating") : t("aiChat.send"));
    }

    els.input.disabled = on;

    els.newChat.disabled = on || listView === "archived";

    if (els.toggleArchived) els.toggleArchived.disabled = on;

    if (els.sendSpinner) els.sendSpinner.hidden = true;

    if (els.modelPick) els.modelPick.disabled = on;

    if (els.modePickBtn) els.modePickBtn.disabled = on;

    if (on) closeChatContextMenu();

    if (on) closeModeMenu();

    renderChatList();

  }

  function isAbortError(err) {
    return err?.name === "AbortError" || err?.code === 20;
  }

  /** 用户点击停止：断开 fetch 与 SSE 读取 */
  function stopSending() {
    sendAbortController?.abort();
  }

  function getChatMode() {
    if (chatMode === "ask") return "ask";
    if (chatMode === "plan") return "plan";
    return "agent";
  }

  function closeModeMenu() {
    if (!els.modeMenu || !els.modePicker) return;
    els.modeMenu.hidden = true;
    els.modePicker.classList.remove("is-open");
    if (els.modePickBtn) els.modePickBtn.setAttribute("aria-expanded", "false");
  }

  function openModeMenu() {
    if (!els.modeMenu || !els.modePicker || els.modePickBtn?.disabled) return;
    els.modeMenu.hidden = false;
    els.modePicker.classList.add("is-open");
    els.modePickBtn.setAttribute("aria-expanded", "true");
  }

  function toggleModeMenu() {
    if (!els.modeMenu?.hidden) closeModeMenu();
    else openModeMenu();
  }

  function syncModePickUi() {
    const mode = getChatMode();
    if (els.modePickLabel) {
      els.modePickLabel.textContent = getChatModeOptions()[mode] || getChatModeOptions().agent;
    }
    if (els.modePicker) {
      els.modePicker.classList.toggle("is-ask", mode === "ask");
      els.modePicker.classList.toggle("is-plan", mode === "plan");
    }
    if (els.modeMenu) {
      for (const item of els.modeMenu.querySelectorAll(".ac-mode-menu__item")) {
        const active = item.dataset.mode === mode;
        item.classList.toggle("is-active", active);
        item.setAttribute("aria-selected", active ? "true" : "false");
      }
    }
    updatePlanPanelVisibility();
  }

  function loadChatModeFromStorage() {
    try {
      const saved = localStorage.getItem(CHAT_MODE_KEY);
      if (saved === "ask" || saved === "agent" || saved === "plan") chatMode = saved;
    } catch {
      /* ignore */
    }
    syncModePickUi();
  }

  function setChatMode(mode) {
    if (mode === "ask") chatMode = "ask";
    else if (mode === "plan") chatMode = "plan";
    else chatMode = "agent";
    try {
      localStorage.setItem(CHAT_MODE_KEY, chatMode);
    } catch {
      /* ignore */
    }
    syncModePickUi();
    updatePlanPanelVisibility();
    closeModeMenu();
    scheduleContextEstimate();
  }

  function initModePick() {
    if (!els.modePickBtn || !els.modeMenu) return;
    loadChatModeFromStorage();

    els.modePickBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (sending || els.modePickBtn.disabled) return;
      toggleModeMenu();
    });

    els.modeMenu.addEventListener("click", (e) => {
      const item = e.target.closest(".ac-mode-menu__item");
      if (!item || sending) return;
      const mode = item.dataset.mode;
      if (mode) setChatMode(mode);
    });

    document.addEventListener("click", () => closeModeMenu());
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeModeMenu();
    });
  }

  function getPlanPhaseLabel(phase) {
    const map = {
      planning: t("aiChat.planPhasePlanning"),
      executing: t("aiChat.planPhaseExecuting"),
      completed: t("aiChat.planPhaseCompleted"),
    };
    return map[phase] || phase;
  }

  const PLAN_STEP_STATUS_ICONS = {
    pending: "○",
    in_progress: "▶",
    done: "✓",
    skipped: "⊘",
  };

  /** 是否显示 Plan 面板 */
  function updatePlanPanelVisibility() {
    if (!els.planPanel) return;
    const show = getChatMode() === "plan";
    els.planPanel.hidden = !show;
  }

  /** 根据 sessionPlan 刷新规划面板 UI */
  function renderPlanPanel(plan) {
    sessionPlan = plan || null;
    updatePlanPanelVisibility();
    if (!els.planPanel || getChatMode() !== "plan") return;

    const p = plan || { phase: "planning", document: "", steps: [], currentStepIndex: 0 };
    const phase = p.phase || "planning";

    if (els.planPhaseLabel) {
      const doneCount = (p.steps || []).filter((s) => s.status === "done").length;
      const total = (p.steps || []).length;
      let label = getPlanPhaseLabel(phase);
      if (total && phase !== "planning") label += ` · ${doneCount}/${total}`;
      els.planPhaseLabel.textContent = label;
    }

    if (els.planDocument) {
      els.planDocument.textContent = String(p.document || "").trim();
    }

    if (els.planSteps) {
      els.planSteps.innerHTML = "";
      (p.steps || []).forEach((step, i) => {
        const li = document.createElement("li");
        const status = step.status || "pending";
        const icon = PLAN_STEP_STATUS_ICONS[status] || "○";
        li.className = "ac-plan-step";
        if (status === "done") li.classList.add("ac-plan-step--done");
        if (status === "skipped") li.classList.add("ac-plan-step--skipped");
        if (phase === "executing" && i === p.currentStepIndex && status !== "done") {
          li.classList.add("ac-plan-step--current");
        }
        li.textContent = `${icon} ${i + 1}. ${step.title || t("aiChat.planUnnamedStep")}`;
        els.planSteps.appendChild(li);
      });
    }

    const hasSteps = (p.steps || []).length > 0;
    const hasPending = (p.steps || []).some((s) => s.status === "pending" || s.status === "in_progress");

    if (els.btnPlanStart) {
      els.btnPlanStart.hidden = !(phase === "planning" && hasSteps);
    }
    if (els.btnPlanNext) {
      els.btnPlanNext.hidden = !(phase === "executing" && hasPending);
    }
    if (els.btnPlanBack) {
      els.btnPlanBack.hidden = phase === "planning";
    }
    if (els.btnPlanSkip) {
      els.btnPlanSkip.hidden = phase !== "executing";
    }
  }

  /** 调用 plan 状态变更 API */
  async function mutatePlanAction(action) {
    if (!game?.folder || !activeChatId) throw new Error(t("aiChat.noActiveSession"));
    const res = await fetch("/api/ai/chat/plan", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder: game.folder, chatId: activeChatId, action }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || res.statusText);
    renderPlanPanel(data.plan);
    return data.plan;
  }

  /** 开始执行：进入 executing 并自动触发第一步 */
  async function startPlanExecution() {
    if (sending) return;
    try {
      const plan = await mutatePlanAction("start_executing");
      const step = plan?.steps?.[plan.currentStepIndex];
      const trigger = step
        ? `【执行当前步骤】请完成：${step.title}`
        : "【执行当前步骤】请根据规划完成当前步骤。";
      await sendMessage(trigger);
    } catch (e) {
      appendMessage("error", e.message || String(e), "error");
    }
  }

  /** 执行下一步 */
  async function executeNextPlanStep() {
    if (sending) return;
    try {
      const plan = await mutatePlanAction("next_step");
      if (plan?.phase === "completed") {
        appendMessage("assistant", t("aiChat.planAllStepsDone"), "assistant");
        return;
      }
      const step = plan?.steps?.[plan.currentStepIndex];
      const trigger = step
        ? `【执行当前步骤】请完成：${step.title}`
        : "【执行当前步骤】请继续完成规划中的下一步。";
      await sendMessage(trigger);
    } catch (e) {
      appendMessage("error", e.message || String(e), "error");
    }
  }

  function initPlanPanel() {
    els.btnPlanStart?.addEventListener("click", () => startPlanExecution());
    els.btnPlanNext?.addEventListener("click", () => executeNextPlanStep());
    els.btnPlanBack?.addEventListener("click", async () => {
      if (sending) return;
      try {
        await mutatePlanAction("back_to_planning");
      } catch (e) {
        appendMessage("error", e.message || String(e), "error");
      }
    });
    els.btnPlanSkip?.addEventListener("click", async () => {
      if (sending) return;
      try {
        await mutatePlanAction("skip_step");
      } catch (e) {
        appendMessage("error", e.message || String(e), "error");
      }
    });
  }



  /** 启动 FolderBackup 工具；缺失时询问是否从 GitHub Release 下载 */
  async function launchFolderBackupTool() {
    if (!els.folderBackup || els.folderBackup.disabled) return;
    els.folderBackup.disabled = true;
    try {
      const statusRes = await fetch("/api/tools/folder-backup/status");
      const status = await statusRes.json();
      if (!statusRes.ok || !status.ok) {
        throw new Error(status.error || statusRes.statusText);
      }
      if (!status.installed) {
        const url = status.downloadUrl || "https://github.com/Asignofdeath/FolderBackup/releases/download/1.0.0/FolderBackup.exe";
        const tip =
          t("aiChat.folderBackupDownloadConfirm", { url }) ||
          `未找到 FolderBackup 工具。是否从以下地址下载？\n${url}\n\n保存位置：tools\\FolderBackup\\FolderBackup.exe\n文件约 100MB。确定后请看 start.bat 黑色窗口的下载进度。`;
        if (!confirm(tip)) return;
        const dlRes = await fetch("/api/tools/folder-backup/download", { method: "POST" });
        let dlData = {};
        try {
          dlData = await dlRes.json();
        } catch {
          /* ignore */
        }
        if (!dlRes.ok || !dlData.ok) {
          throw new Error(dlData.error || dlRes.statusText || "download failed");
        }
      }
      const res = await fetch("/api/tools/folder-backup/launch", { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || res.statusText);
    } catch (e) {
      appendMessage(
        "error",
        t("aiChat.folderBackupLaunchFailed", { message: e.message || String(e) }) ||
          `无法启动文件夹备份：${e.message || String(e)}`,
        "error",
      );
    } finally {
      if (!sending) els.folderBackup.disabled = false;
    }
  }



  function initHeader() {

    if (!game) {

      document.title = t("aiChat.pageTitle");

      if (els.title) els.title.textContent = t("aiChat.pageTitle");

      els.subtitle.textContent = t("aiChat.gameNotFound");

      els.send.disabled = true;

      els.input.disabled = true;

      els.newChat.disabled = true;

      if (els.modelPick) els.modelPick.disabled = true;

      if (els.modePickBtn) els.modePickBtn.disabled = true;

      return;

    }

    GameStore.setNavGame(game);

    document.title = t("aiChat.documentTitle", { name: game.name });

    els.title.textContent = t("aiChat.documentTitle", { name: game.name });

    els.subtitle.textContent = t("aiChat.projectLabel", { folder: game.folder });

    els.back.href = `game-hub.html?game=${encodeURIComponent(game.id)}`;

  }



  /** 让 select 宽度贴合当前选中项（避免被最长 option 撑开） */
  function fitModelPickWidth() {
    if (!els.modelPick) return;
    const label = els.modelPick.selectedOptions[0]?.textContent || "";
    const chars = Math.max(label.length, 6);
    els.modelPick.style.width = `${chars + 1.5}ch`;
  }

  /** 填充对话区模型下拉 */
  function populateChatModelPick(models, currentModel) {
    if (!els.modelPick) return;
    const current = String(currentModel || "").trim();
    els.modelPick.innerHTML = "";

    const list = Array.isArray(models) ? [...models] : [];
    if (current && !list.includes(current)) list.unshift(current);

    if (!list.length) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = current || t("aiChat.modelNotConfigured");
      els.modelPick.appendChild(opt);
      els.modelPick.disabled = !current;
      if (current) els.modelPick.value = current;
      fitModelPickWidth();
      return;
    }

    for (const id of list) {
      const opt = document.createElement("option");
      opt.value = id;
      opt.textContent = id;
      els.modelPick.appendChild(opt);
    }
    els.modelPick.value = current && list.includes(current) ? current : list[0];
    els.modelPick.dataset.current = els.modelPick.value;
    els.modelPick.disabled = false;
    fitModelPickWidth();
  }

  /** 加载模型列表与当前选中项 */
  async function refreshChatModelPick() {
    if (!els.modelPick || !game) return;

    els.modelPick.disabled = true;
    els.modelPick.innerHTML = `<option value="">${t("aiChat.modelLoading")}</option>`;

    try {
      const settingsRes = await fetch("/api/ai/settings");
      const settings = await settingsRes.json();
      if (!settingsRes.ok) throw new Error(settings.error || settingsRes.statusText);

      if (!settings.configured) {
        els.modelPick.innerHTML = "";
        const opt = document.createElement("option");
        opt.value = "";
        opt.textContent = t("aiChat.configureAiFirst");
        els.modelPick.appendChild(opt);
        els.modelPick.disabled = true;
        return;
      }

      const currentModel = settings.model || "";
      let models = [];

      try {
        const modelsRes = await fetch("/api/ai/models", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        });
        const modelsData = await modelsRes.json();
        if (modelsRes.ok && modelsData.ok && Array.isArray(modelsData.models)) {
          models = modelsData.models;
        }
      } catch {
        /* 列表拉取失败时仍显示当前模型 */
      }

      populateChatModelPick(models, currentModel);
    } catch {
      els.modelPick.innerHTML = "";
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = t("aiChat.modelLoadFailed");
      els.modelPick.appendChild(opt);
      els.modelPick.disabled = true;
    }
  }

  /** 切换模型并写入全局 AI 设置 */
  async function onChatModelChange() {
    if (!els.modelPick || sending) return;
    const model = els.modelPick.value.trim();
    if (!model) return;

    const prev = els.modelPick.dataset.current || "";
    if (model === prev) return;

    els.modelPick.disabled = true;
    try {
      const res = await fetch("/api/ai/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || res.statusText);
      els.modelPick.dataset.current = model;
      fitModelPickWidth();
    } catch (e) {
      els.modelPick.value = prev || els.modelPick.dataset.current || "";
      appendMessage("error", t("aiChat.switchModelFailed", { message: e.message }), "error");
    } finally {
      if (!sending) els.modelPick.disabled = false;
    }
  }



  function getDisplayedSessions() {

    return listView === "archived" ? archivedSessions : sessions;

  }



  function syncArchivedEntryUi() {

    if (els.sidebarLabel) {

      els.sidebarLabel.textContent =
        listView === "archived" ? t("aiChat.archived") : t("aiChat.chatList");

    }

    if (!els.toggleArchived) return;

    if (listView === "archived") {

      els.toggleArchived.textContent = t("aiChat.backToChatList");

      els.toggleArchived.setAttribute("aria-pressed", "true");

      return;

    }

    const count = archivedSessions.length;

    els.toggleArchived.textContent =
      count > 0 ? t("aiChat.archivedWithCount", { count }) : t("aiChat.archived");

    els.toggleArchived.setAttribute("aria-pressed", "false");

  }



  function renderChatList() {

    if (!els.chatList) return;

    els.chatList.innerHTML = "";

    const displayed = getDisplayedSessions();



    if (!displayed.length) {

      const empty = document.createElement("p");

      empty.className = "ac-chat-list-empty";

      empty.textContent =

        listView === "archived"

          ? t("aiChat.noArchivedChats")

          : t("aiChat.noChats");

      els.chatList.appendChild(empty);

      syncArchivedEntryUi();

      return;

    }



    for (const item of displayed) {

      const btn = document.createElement("button");

      btn.type = "button";

      btn.className = "ac-chat-item";

      if (item.id === activeChatId) btn.classList.add("is-active");

      btn.dataset.chatId = item.id;

      btn.setAttribute("role", "option");

      btn.setAttribute("aria-selected", item.id === activeChatId ? "true" : "false");



      const title = document.createElement("span");

      title.className = "ac-chat-item__title";

      title.textContent = item.title || t("aiChat.newConversation");



      const meta = document.createElement("span");

      meta.className = "ac-chat-item__meta";

      const count = item.messageCount
        ? t("aiChat.messageCount", { count: item.messageCount })
        : t("aiChat.blankChat");

      meta.textContent = `${count} · ${formatTime(item.updatedAt)}`;



      btn.appendChild(title);

      btn.appendChild(meta);

      btn.addEventListener("click", () => {

        if (item.id !== activeChatId && !sending) switchChat(item.id);

      });

      btn.addEventListener("contextmenu", (e) => {

        e.preventDefault();

        e.stopPropagation();

        if (sending) return;

        openChatContextMenu(item.id, e.clientX, e.clientY);

      });

      els.chatList.appendChild(btn);

    }

    syncArchivedEntryUi();

  }



  async function fetchArchivedSessions() {

    const res = await fetch(

      `/api/ai/chat/sessions?folder=${encodeURIComponent(game.folder)}&includeArchived=1`,

    );

    const data = await res.json();

    if (!res.ok) throw new Error(data.error || res.statusText);

    archivedSessions = (Array.isArray(data.chats) ? data.chats : []).filter((c) => c.archived);

    return archivedSessions;

  }



  async function fetchSessions() {

    const res = await fetch(

      `/api/ai/chat/sessions?folder=${encodeURIComponent(game.folder)}`,

    );

    const data = await res.json();

    if (!res.ok) throw new Error(data.error || res.statusText);

    sessions = Array.isArray(data.chats) ? data.chats : [];

    try {

      await fetchArchivedSessions();

    } catch {

      /* 归档计数拉取失败不阻断主列表 */

    }

    renderChatList();

    return sessions;

  }



  async function switchToArchivedView() {

    if (!game?.folder || sending || listView === "archived") return;

    listView = "archived";

    closeChatContextMenu();

    try {

      await fetchArchivedSessions();

    } catch (e) {

      appendMessage("error", t("aiChat.loadArchivedFailed", { message: e.message }), "error");

      listView = "active";

      return;

    }



    const currentInArchived = archivedSessions.some((s) => s.id === activeChatId);

    if (!currentInArchived) {

      if (archivedSessions.length) {

        await switchChat(archivedSessions[0].id);

      } else {

        setActiveChatId("");

        applySessionData({ messages: [], entries: [] });

      }

    }



    renderChatList();

    if (els.newChat) els.newChat.disabled = sending;

  }



  async function switchToActiveView() {

    if (!game?.folder || sending || listView === "active") return;

    listView = "active";

    closeChatContextMenu();

    try {

      await fetchSessions();

    } catch (e) {

      appendMessage("error", t("aiChat.loadChatListFailed", { message: e.message }), "error");

      return;

    }



    if (activeChatId && !sessions.some((s) => s.id === activeChatId)) {

      if (sessions.length) {

        await switchChat(sessions[0].id);

      } else {

        const created = await createSession();

        setActiveChatId(created.id);

        applySessionData({ messages: [], entries: [] });

      }

    }



    renderChatList();

    if (els.newChat) els.newChat.disabled = sending;

  }



  async function createSession() {

    const res = await fetch("/api/ai/chat/sessions", {

      method: "POST",

      headers: { "Content-Type": "application/json" },

      body: JSON.stringify({ folder: game.folder }),

    });

    const data = await res.json();

    if (!res.ok) throw new Error(data.error || res.statusText);

    await fetchSessions();

    return data;

  }



  function applySessionData(data) {

    history.length = 0;

    pendingTurnEl = null;

    clearMessageDom();



    if (Array.isArray(data.messages)) {

      for (const msg of data.messages) {

        if (msg.role === "user" || msg.role === "assistant") {

          history.push({ role: msg.role, content: msg.content });

        }

      }

    }



    const entries = Array.isArray(data.entries) ? data.entries : [];

    if (entries.length) {

      for (const entry of entries) renderEntry(entry);

    } else {

      for (const msg of history) renderEntry({ type: msg.role, content: msg.content });

    }



    updateEmptyState();

    renderPlanPanel(data.plan || null);

    scheduleContextEstimate();

  }



  async function loadChatSession(chatId) {

    const res = await fetch(

      `/api/ai/chat/history?folder=${encodeURIComponent(game.folder)}&chatId=${encodeURIComponent(chatId)}`,

    );

    const data = await res.json();

    if (!res.ok) throw new Error(data.error || res.statusText);

    applySessionData(data);



    const idx = sessions.findIndex((s) => s.id === chatId);

    if (idx >= 0 && data.title) sessions[idx].title = data.title;

    renderChatList();

  }



  async function switchChat(chatId) {

    if (!game?.folder || !chatId || sending) return;

    setActiveChatId(chatId);

    renderChatList();

    try {

      await loadChatSession(chatId);

    } catch (e) {

      appendMessage("error", t("aiChat.loadChatFailed", { message: e.message }), "error");

    }

  }



  async function boot() {

    if (!game?.folder || booted) return;

    booted = true;



    try {

      await fetchSessions();



      if (activeChatId && sessions.some((s) => s.id === activeChatId)) {

        await switchChat(activeChatId);

        return;

      }



      if (sessions.length) {

        await switchChat(sessions[0].id);

        return;

      }



      const created = await createSession();

      setActiveChatId(created.id);

      applySessionData({ messages: [], entries: [] });

      renderChatList();

    } catch (e) {

      appendMessage("error", t("aiChat.initFailed", { message: e.message }), "error");

    }

  }



  async function startNewChat() {

    if (!game?.folder || sending) return;

    try {

      const session = await createSession();

      setActiveChatId(session.id);

      applySessionData({ messages: [], entries: [] });

      renderChatList();

      els.input.focus();

    } catch (e) {

      appendMessage("error", t("aiChat.createChatFailed", { message: e.message }), "error");

    }

  }



  async function patchChatSession(chatId, patch) {

    const res = await fetch("/api/ai/chat/sessions", {

      method: "PATCH",

      headers: { "Content-Type": "application/json" },

      body: JSON.stringify({ folder: game.folder, chatId, ...patch }),

    });

    const data = await res.json();

    if (!res.ok) throw new Error(data.error || res.statusText);

    return data;

  }



  async function renameChat(chatId) {

    const session =

      sessions.find((s) => s.id === chatId) ||

      archivedSessions.find((s) => s.id === chatId);

    const current = session?.title || t("aiChat.newConversation");

    const next = window.prompt(t("aiChat.renamePrompt"), current);

    if (next == null) return;

    const title = String(next).trim() || t("aiChat.newConversation");

    try {

      await patchChatSession(chatId, { title });

      const idx = sessions.findIndex((s) => s.id === chatId);

      if (idx >= 0) sessions[idx].title = title;

      const archivedIdx = archivedSessions.findIndex((s) => s.id === chatId);

      if (archivedIdx >= 0) archivedSessions[archivedIdx].title = title;

      renderChatList();

    } catch (e) {

      appendMessage("error", t("aiChat.renameFailed", { message: e.message }), "error");

    }

  }



  async function archiveChat(chatId) {

    if (!confirm(t("aiChat.archiveConfirm"))) return;

    try {

      await patchChatSession(chatId, { archived: true });

    } catch (e) {

      appendMessage("error", t("aiChat.archiveFailed", { message: e.message }), "error");

      return;

    }



    sessions = sessions.filter((s) => s.id !== chatId);



    if (activeChatId === chatId) {

      setActiveChatId("");

      if (sessions.length) {

        await switchChat(sessions[0].id);

      } else {

        const created = await createSession();

        setActiveChatId(created.id);

        applySessionData({ messages: [], entries: [] });

      }

    }



    await fetchSessions();

    renderChatList();

  }



  async function unarchiveChat(chatId) {

    try {

      await patchChatSession(chatId, { archived: false });

    } catch (e) {

      appendMessage("error", t("aiChat.unarchiveFailed", { message: e.message }), "error");

      return;

    }



    archivedSessions = archivedSessions.filter((s) => s.id !== chatId);



    if (listView === "archived") {

      if (!archivedSessions.length) {

        await switchToActiveView();

        return;

      }



      if (activeChatId === chatId) {

        await switchChat(archivedSessions[0].id);

      }

    } else {

      await fetchSessions();

    }



    renderChatList();

  }



  async function deleteChat(chatId) {

    if (!game?.folder || !chatId || sending) return;

    const isActive = chatId === activeChatId;

    const session =

      sessions.find((s) => s.id === chatId) ||

      archivedSessions.find((s) => s.id === chatId);

    const hasMessages = isActive ? history.length > 0 : (session?.messageCount || 0) > 0;

    if (hasMessages && !confirm(t("aiChat.deleteConfirm"))) return;

    if (!hasMessages && !confirm(t("aiChat.deleteBlankConfirm"))) return;



    try {

      const res = await fetch("/api/ai/chat/history", {

        method: "DELETE",

        headers: { "Content-Type": "application/json" },

        body: JSON.stringify({ folder: game.folder, chatId }),

      });

      const data = await res.json();

      if (!res.ok) throw new Error(data.error || res.statusText);

    } catch (e) {

      appendMessage("error", t("aiChat.deleteFailed", { message: e.message }), "error");

      return;

    }



    sessions = sessions.filter((s) => s.id !== chatId);

    archivedSessions = archivedSessions.filter((s) => s.id !== chatId);



    if (activeChatId === chatId) {

      setActiveChatId("");



      if (listView === "archived") {

        if (archivedSessions.length) {

          await switchChat(archivedSessions[0].id);

          renderChatList();

          return;

        }



        await switchToActiveView();

        return;

      }



      if (sessions.length) {

        await switchChat(sessions[0].id);

        renderChatList();

        return;

      }



      const created = await createSession();

      setActiveChatId(created.id);

      applySessionData({ messages: [], entries: [] });

    }



    renderChatList();

  }



  /** 单轮助手回复容器 */
  function createTurnContainer() {
    if (els.emptyHint) els.emptyHint.hidden = true;
    const turn = document.createElement("div");
    turn.className = "ac-turn";
    turn.appendChild(createAssistantAvatar());
    const body = document.createElement("div");
    body.className = "ac-turn__body";
    turn.appendChild(body);
    els.messages.appendChild(turn);
    return turn;
  }

  function getTurnBodyEl(turnEl) {
    return turnEl?.querySelector(":scope > .ac-turn__body") || turnEl;
  }

  function getTurnAssistantEl(turnEl) {
    return turnEl?.querySelector(":scope > .ac-turn__body > .ac-msg--assistant") || null;
  }

  function getOrCreateAssistantEl(turnEl) {
    let el = getTurnAssistantEl(turnEl);
    if (!el) {
      el = document.createElement("div");
      el.className = "ac-msg ac-msg--assistant ac-msg--streaming";
      getTurnBodyEl(turnEl).appendChild(el);
    }
    return el;
  }

  function scrollMessages() {
    els.messages.scrollTop = els.messages.scrollHeight;
  }

  /** 将旧 step 格式 trace 展平为时间线 items */
  function traceToItems(trace) {
    if (!Array.isArray(trace) || !trace.length) return [];
    if (trace[0]?.kind) return trace;

    const items = [];
    for (const step of trace) {
      if (!step) continue;
      if (step.reasoning) {
        items.push({
          kind: "reasoning",
          content: step.reasoning,
          durationMs: step.durationMs,
        });
      }
      if (step.thought) items.push({ kind: "plan", content: step.thought });
      for (const t of step.tools || []) {
        if (!t?.name) continue;
        items.push({
          kind: "tool",
          name: t.name,
          args: t.args || "",
          label: formatToolLabel(t.name, t.args || ""),
          ok: t.ok !== false,
          ...(t.diff ? { diff: t.diff } : {}),
        });
      }
    }
    return items;
  }

  /** 工具调用人话标签（与 tools/ai-tool-labels.js 保持一致） */
  function formatToolLabel(name, args) {
    const a = String(args || "").trim();
    const rootMarker = t("aiChat.toolsRootDirMarker");
    const detail =
      a && a !== rootMarker
        ? ` ${a}`
        : a === rootMarker
          ? t("aiChat.toolsRootDir")
          : "";
    const projectDefault = t("aiChat.toolsProjectFileDefault");
    const studioDefault = t("aiChat.toolsStudioFileDefault");

    switch (name) {
      case "list_project_files":
        return t("aiChat.toolsListProjectFiles", { detail });
      case "list_studio_files":
        return t("aiChat.toolsListStudioFiles", { detail });
      case "read_project_file":
        return t("aiChat.toolsReadProjectFile", { detail: detail || projectDefault });
      case "read_studio_file":
        return t("aiChat.toolsReadStudioFile", { detail: detail || studioDefault });
      case "write_project_file":
        return t("aiChat.toolsWriteProjectFile", { detail: detail || projectDefault });
      case "search_replace_in_project_file":
        return detail
          ? t("aiChat.toolsSearchReplace", { detail })
          : t("aiChat.toolsSearchReplaceDefault");
      case "delete_project_file":
        return t("aiChat.toolsDeleteProjectFile", { detail: detail || projectDefault });
      case "rename_project_file":
        return a
          ? t("aiChat.toolsRenameProjectFile", { name: a })
          : t("aiChat.toolsRenameProjectFileDefault");
      case "delete_project_directory":
        return detail
          ? t("aiChat.toolsDeleteDirectory", { detail })
          : t("aiChat.toolsDeleteDirectoryDefault");
      case "move_project_directory":
        return a
          ? t("aiChat.toolsMoveDirectory", { name: a })
          : t("aiChat.toolsMoveDirectoryDefault");
      case "list_ai_write_backups":
        return detail
          ? t("aiChat.toolsListBackups", { detail })
          : t("aiChat.toolsListBackupsDefault");
      case "restore_ai_write_backup":
        return detail
          ? t("aiChat.toolsRestoreBackup", { detail })
          : t("aiChat.toolsRestoreBackupDefault");
      case "search_chat_history":
        return detail
          ? t("aiChat.toolsSearchChat", { query: detail.trim() })
          : t("aiChat.toolsSearchChatDefault");
      case "read_project_summary":
        return t("aiChat.toolsReadProjectSummary");
      case "list_project_rules":
        return t("aiChat.toolsListProjectRules");
      case "read_project_rule":
        return t("aiChat.toolsReadProjectRule", { detail });
      case "write_project_rule":
        return t("aiChat.toolsWriteProjectRule", { detail });
      case "delete_project_rule":
        return t("aiChat.toolsDeleteProjectRule", { detail });
      case "search_project_text":
        return a
          ? t("aiChat.toolsSearchProject", { query: a })
          : t("aiChat.toolsSearchProjectDefault");
      case "validate_script":
        return t("aiChat.toolsValidateScript", { detail });
      case "create_script":
        return t("aiChat.toolsCreateScript", { detail });
      case "rename_script":
        return a
          ? t("aiChat.toolsRenameScript", { name: a })
          : t("aiChat.toolsRenameScriptDefault");
      case "delete_script":
        return t("aiChat.toolsDeleteScript", { detail });
      case "read_flow_summary":
        return t("aiChat.toolsReadFlowSummary");
      case "compile_script":
        return t("aiChat.toolsCompileScript", { detail });
      case "compile_all_scripts":
        return t("aiChat.toolsCompileAllScripts");
      default:
        return a ? `${name} ${a}` : name;
    }
  }

  function formatThoughtSummary(durationMs) {
    const ms = Number(durationMs) || 0;
    if (ms < 1500) return t("aiChat.thinkingBrief");
    const s = Math.max(1, Math.round(ms / 1000));
    return t("aiChat.thinkingDuration", { seconds: s });
  }

  /** HTML 转义，供 diff 行内高亮安全渲染 */
  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /** 从路径提取文件扩展名徽章（如 js → JS） */
  function fileExtBadge(filePath) {
    const base = String(filePath || "").split(/[/\\]/).pop() || "";
    const ext = base.includes(".") ? base.split(".").pop() : "";
    return (ext || "file").slice(0, 4).toUpperCase();
  }

  /** 渲染单行 diff（红删 / 绿增，支持行内变更高亮） */
  function renderDiffLine(hunk) {
    const line = document.createElement("div");
    line.className = `ac-diff-line ac-diff-line--${hunk.type === "add" ? "add" : "del"}`;

    const text = document.createElement("span");
    text.className = "ac-diff-line__text";

    if (hunk.inline) {
      const inline = hunk.inline;
      text.innerHTML =
        escapeHtml(inline.prefix) +
        (inline.changed
          ? `<mark class="ac-diff-mark">${escapeHtml(inline.changed)}</mark>`
          : "") +
        escapeHtml(inline.suffix);
    } else {
      text.textContent = hunk.text || "";
    }

    line.appendChild(text);
    return line;
  }

  /** Cursor 风格文件修改 diff 卡片 */
  function renderToolDiffCard(entry) {
    const diff = entry.diff;
    const card = document.createElement("div");
    card.className = "ac-diff-card";
    if (entry?.ok === false) card.classList.add("ac-diff-card--fail");

    const header = document.createElement("div");
    header.className = "ac-diff-card__header";

    const badge = document.createElement("span");
    badge.className = "ac-diff-card__ext";
    badge.textContent = fileExtBadge(diff.path);

    const pathEl = document.createElement("span");
    pathEl.className = "ac-diff-card__path";
    pathEl.textContent = diff.path;
    pathEl.title = diff.path;

    const stats = document.createElement("span");
    stats.className = "ac-diff-card__stats";
    if (diff.additions) {
      const add = document.createElement("span");
      add.className = "ac-diff-card__stat ac-diff-card__stat--add";
      add.textContent = `+${diff.additions}`;
      stats.appendChild(add);
    }
    if (diff.deletions) {
      const del = document.createElement("span");
      del.className = "ac-diff-card__stat ac-diff-card__stat--del";
      del.textContent = `-${diff.deletions}`;
      stats.appendChild(del);
    }

    header.appendChild(badge);
    header.appendChild(pathEl);
    header.appendChild(stats);

    const body = document.createElement("div");
    body.className = "ac-diff-card__body";
    for (const hunk of diff.hunks || []) {
      body.appendChild(renderDiffLine(hunk));
    }
    if (diff.truncated) {
      const more = document.createElement("div");
      more.className = "ac-diff-card__more";
      more.textContent = "…";
      body.appendChild(more);
    }

    card.appendChild(header);
    card.appendChild(body);
    return card;
  }

  /**
   * Cursor 风格工作区：时间线追加 reasoning / plan / tool，完成后可折叠。
   */
  function createWorkspace(turnEl) {
    let ws = null;
    let log = null;
    let activityEl = null;
    let currentThought = null;
    let thoughtStart = 0;
    let toolCount = 0;

    function ensure() {
      if (!ws) {
        ws = document.createElement("div");
        ws.className = "ac-workspace";
        log = document.createElement("div");
        log.className = "ac-workspace__log";
        ws.appendChild(log);
        const body = getTurnBodyEl(turnEl);
        const assistant = getTurnAssistantEl(turnEl);
        if (assistant) body.insertBefore(ws, assistant);
        else body.appendChild(ws);
      }
      return { ws, log };
    }

    function appendToLog(el) {
      ensure().log.appendChild(el);
      scrollMessages();
    }

    function setActivity(text) {
      const { log: logEl } = ensure();
      if (!activityEl) {
        activityEl = document.createElement("div");
        activityEl.className = "ac-workspace__activity";
        logEl.insertBefore(activityEl, logEl.firstChild);
      }
      activityEl.textContent = text;
      scrollMessages();
    }

    function clearActivity() {
      if (activityEl) {
        activityEl.remove();
        activityEl = null;
      }
    }

    function finalizeThought() {
      if (!currentThought) return;
      const summary = currentThought.querySelector("summary");
      if (summary) {
        summary.textContent = formatThoughtSummary(Date.now() - thoughtStart);
      }
      currentThought.open = false;
      currentThought = null;
    }

    function appendReasoningChunk(chunk) {
      const text = String(chunk || "");
      if (!text) return;
      clearActivity();
      ensure();
      if (!currentThought) {
        currentThought = document.createElement("details");
        currentThought.className = "ac-thought";
        currentThought.open = true;
        const summary = document.createElement("summary");
        summary.textContent = t("aiChat.thinking");
        currentThought.appendChild(summary);
        const body = document.createElement("div");
        body.className = "ac-thought__body";
        currentThought.appendChild(body);
        appendToLog(currentThought);
        thoughtStart = Date.now();
      }
      const body = currentThought.querySelector(".ac-thought__body");
      if (body) body.textContent += text;
      scrollMessages();
    }

    function appendPlan(text) {
      const content = String(text || "").trim();
      if (!content) return;
      finalizeThought();
      clearActivity();
      const p = document.createElement("p");
      p.className = "ac-workspace__plan";
      p.textContent = content;
      appendToLog(p);
    }

    function appendTool(entry) {
      finalizeThought();
      clearActivity();
      toolCount += 1;
      if (entry?.diff?.hunks?.length) {
        appendToLog(renderToolDiffCard(entry));
        return;
      }
      const line = document.createElement("div");
      line.className = "ac-tool-line";
      if (entry?.ok === false) line.classList.add("ac-tool-line--fail");
      line.textContent = entry?.label || formatToolLabel(entry?.name, entry?.args);
      appendToLog(line);
    }

    function renderItem(item) {
      if (!item?.kind) return;
      if (item.kind === "reasoning") {
        const block = document.createElement("details");
        block.className = "ac-thought";
        block.open = false;
        const summary = document.createElement("summary");
        summary.textContent = formatThoughtSummary(item.durationMs);
        block.appendChild(summary);
        const body = document.createElement("div");
        body.className = "ac-thought__body";
        body.textContent = item.content || "";
        block.appendChild(body);
        appendToLog(block);
      } else if (item.kind === "plan") {
        appendPlan(item.content);
      } else if (item.kind === "tool") {
        appendTool(item);
      }
    }

    function finalize() {
      finalizeThought();
      clearActivity();
      const { ws: wsEl, log: logEl } = ensure();
      if (toolCount === 0 && logEl.childElementCount === 0) {
        wsEl.remove();
        return;
      }

      const fold = document.createElement("details");
      fold.className = "ac-workspace__fold";
      fold.open = false;
      const sum = document.createElement("summary");
      sum.className = "ac-workspace__summary";
      sum.textContent =
        toolCount > 0
          ? t("aiChat.toolsCalled", { count: toolCount })
          : t("aiChat.viewWorkProcess");
      fold.appendChild(sum);

      const parent = wsEl;
      parent.insertBefore(fold, logEl);
      fold.appendChild(logEl);
      parent.classList.add("ac-workspace--done");
    }

    return {
      setActivity,
      clearActivity,
      appendReasoningChunk,
      appendPlan,
      appendTool,
      renderItem,
      finalize,
    };
  }

  /** 从历史 trace 回放工作区时间线 */
  function renderTraceTimeline(trace) {
    const items = traceToItems(trace);
    if (!items.length) return;
    const turnEl = createTurnContainer();
    pendingTurnEl = turnEl;
    const workspace = createWorkspace(turnEl);
    for (const item of items) workspace.renderItem(item);
    workspace.finalize();
    turnEl.classList.add("ac-turn--done");
  }

  /**
   * 解析 fetch SSE 流（event/data 块）。
   * @param {AbortSignal} [signal] 中止时取消 reader
   */
  async function consumeSseStream(response, handlers, signal) {
    if (!response.body) throw new Error(t("aiChat.noResponseStream"));
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    const onAbort = () => {
      reader.cancel().catch(() => {});
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    try {
      while (true) {
        if (signal?.aborted) throw new DOMException(t("aiChat.aborted"), "AbortError");
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let sep;
        while ((sep = buffer.indexOf("\n\n")) !== -1) {
          const block = buffer.slice(0, sep);
          buffer = buffer.slice(sep + 2);
          if (!block.trim()) continue;

          let event = "message";
          let dataStr = "";
          for (const line of block.split("\n")) {
            if (line.startsWith("event:")) event = line.slice(6).trim();
            else if (line.startsWith("data:")) dataStr += line.slice(5).trim();
          }
          if (!dataStr) continue;
          let data;
          try {
            data = JSON.parse(dataStr);
          } catch {
            continue;
          }
          if (handlers[event]) handlers[event](data);
        }
      }
    } finally {
      signal?.removeEventListener("abort", onAbort);
    }
  }

  /** 用户中止生成：保留已输出片段并写入本地 history */
  function handleSendAborted({ turnEl, workspace, assistantEl, replyText }) {
    workspace?.clearActivity();
    const partial = String(replyText || "").trim();
    const display = partial ? `${partial}\n\n*[已停止]*` : "*[已停止]*";
    const historyContent = partial || "（已停止）";

    if (turnEl) {
      const el = assistantEl || getOrCreateAssistantEl(turnEl);
      setMessageContent(el, display, "assistant");
      el.classList.remove("ac-msg--streaming");
      workspace?.finalize();
      turnEl.classList.add("ac-turn--done");
      pendingTurnEl = null;
      history.push({ role: "assistant", content: historyContent });
    }
  }

  async function sendMessage(overrideText) {
    if (!game?.folder || !activeChatId || sending) return;
    const fromInput = overrideText == null;
    const text = (fromInput ? els.input.value : String(overrideText)).trim();
    if (!text) return;

    history.push({ role: "user", content: text });
    appendMessage("user", text);
    if (fromInput) els.input.value = "";
    setSending(true);

    sendAbortController = new AbortController();
    const { signal } = sendAbortController;

    let assistantEl = null;
    let turnEl = null;
    let workspace = null;
    let replyText = "";
    let donePayload = null;
    turnEl = createTurnContainer();
    workspace = createWorkspace(turnEl);
    workspace.setActivity(t("aiChat.thinking"));

    try {
      const res = await fetch("/api/ai/chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal,
        body: JSON.stringify({
          folder: game.folder,
          chatId: activeChatId,
          messages: history,
          context: buildChatRequestContext(),
        }),
      });

      if (!res.ok) {
        let errMsg = res.statusText;
        try {
          const errData = await res.json();
          errMsg = errData.error || errMsg;
        } catch {
          /* 非 JSON 错误体 */
        }
        throw new Error(errMsg);
      }

      await consumeSseStream(res, {
        status: (data) => {
          if (data?.text) workspace.setActivity(data.text);
        },
        reasoning: (data) => {
          workspace.appendReasoningChunk(data?.content);
        },
        thought: (data) => {
          workspace.appendPlan(data?.content);
        },
        tool: (entry) => {
          workspace.appendTool(entry);
        },
        delta: (data) => {
          const chunk = String(data?.content || "");
          if (!chunk) return;
          workspace.clearActivity();
          assistantEl = getOrCreateAssistantEl(turnEl);
          replyText += chunk;
          assistantEl.textContent = replyText;
          scrollMessages();
        },
        done: (data) => {
          donePayload = data;
        },
        error: (data) => {
          throw new Error(data?.error || t("aiChat.streamFailed"));
        },
      }, signal);

      workspace.clearActivity();

      const finalReply =
        String(donePayload?.message?.content || replyText || "").trim() || "（无回复内容）";

      if (assistantEl) {
        setMessageContent(assistantEl, finalReply, "assistant");
        assistantEl.classList.remove("ac-msg--streaming");
      } else {
        const el = getOrCreateAssistantEl(turnEl);
        setMessageContent(el, finalReply, "assistant");
        assistantEl = el;
      }

      workspace.finalize();
      turnEl.classList.add("ac-turn--done");
      pendingTurnEl = null;

      history.push({ role: "assistant", content: finalReply });
      if (donePayload?.plan) {
        renderPlanPanel(donePayload.plan);
      }
      if (donePayload?.usage?.totalTokens) {
        updateContextMeter({
          estimatedTokens: donePayload.usage.totalTokens,
          contextWindow: donePayload.usage.contextWindow,
          percent: donePayload.usage.contextWindow
            ? Math.min(100, Math.round((donePayload.usage.totalTokens / donePayload.usage.contextWindow) * 100))
            : 0,
          breakdown: {
            system: donePayload.usage.promptTokens,
            messages: donePayload.usage.completionTokens,
          },
        });
      }
      await fetchSessions();
      renderChatList();
      scheduleContextEstimate();
    } catch (e) {
      if (isAbortError(e)) {
        handleSendAborted({ turnEl, workspace, assistantEl, replyText });
        return;
      }
      if (turnEl) turnEl.remove();
      history.pop();
      appendMessage("error", e.message || String(e), "error");
    } finally {
      sendAbortController = null;
      setSending(false);
      updateEmptyState();
    }
  }



  /** 打开「两种 AI 开发方式」说明弹窗 */
  function openDevGuideModal() {
    els.devGuideModal?.classList.add("active");
  }

  function closeDevGuideModal() {
    els.devGuideModal?.classList.remove("active");
  }

  function initDevGuide() {
    if (!els.devGuideModal) return;

    els.devGuideBtn?.addEventListener("click", () => openDevGuideModal());
    els.devGuideClose?.addEventListener("click", () => closeDevGuideModal());
    els.emptyDevGuideLink?.addEventListener("click", () => openDevGuideModal());

    els.devGuideModal.querySelector(".vn-modal-close")?.addEventListener("click", () => closeDevGuideModal());
    els.devGuideModal.addEventListener("click", (e) => {
      if (e.target === els.devGuideModal) closeDevGuideModal();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && els.devGuideModal.classList.contains("active")) {
        closeDevGuideModal();
      }
    });
  }



  function initChatContextMenu() {

    if (!els.contextMenu) return;

    els.contextMenu.addEventListener("click", async (e) => {

      const item = e.target.closest("[data-action]");

      if (!item || !contextMenuChatId) return;

      e.stopPropagation();

      const action = item.dataset.action;

      const chatId = contextMenuChatId;

      closeChatContextMenu();

      if (action === "rename") await renameChat(chatId);

      else if (action === "archive") await archiveChat(chatId);

      else if (action === "unarchive") await unarchiveChat(chatId);

      else if (action === "delete") await deleteChat(chatId);

    });

    document.addEventListener("click", () => closeChatContextMenu());

    document.addEventListener("keydown", (e) => {

      if (e.key === "Escape") closeChatContextMenu();

    });

  }



  els.send?.addEventListener("click", () => {
    if (sending) stopSending();
    else sendMessage();
  });

  els.input?.addEventListener("input", () => scheduleContextEstimate());

  els.input?.addEventListener("keydown", (e) => {

    if (e.key === "Enter" && !e.shiftKey) {

      e.preventDefault();

      sendMessage();

    }

  });

  els.newChat?.addEventListener("click", () => startNewChat());

  els.folderBackup?.addEventListener("click", () => launchFolderBackupTool());

  els.toggleArchived?.addEventListener("click", () => {

    if (listView === "archived") switchToActiveView();

    else switchToArchivedView();

  });

  els.modelPick?.addEventListener("change", () => {
    onChatModelChange();
    scheduleContextEstimate();
  });

  window.addEventListener("vn-ai-settings-saved", () => refreshChatModelPick());



  initModePick();

  initPlanPanel();

  initDevGuide();

  initChatContextMenu();

  applyAiChatLabels();

  initHeader();

  boot();

  refreshChatModelPick();

  updateEmptyState();

  window.addEventListener("storage", (e) => {
    if (e.key === STUDIO_LOCALE_KEY) applyAiChatLabels();
  });

})();


