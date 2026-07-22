/**
 * AI 连接设置弹窗 — studio 首页与 ai-chat 对话页共用。
 * 依赖页面内 #modal-ai-settings 与打开按钮 #btn-ai-settings / #btn-ai-settings-link。
 */
(function () {
  "use strict";

  const modal = document.getElementById("modal-ai-settings");
  if (!modal) return;

  const openButtons = [
    document.getElementById("btn-ai-settings"),
    document.getElementById("btn-ai-settings-link"),
  ].filter(Boolean);
  if (!openButtons.length) return;

  const els = {
    baseUrl: document.getElementById("ai-settings-base-url"),
    apiKey: document.getElementById("ai-settings-api-key"),
    model: document.getElementById("ai-settings-model"),
    modelPick: document.getElementById("ai-settings-model-pick"),
    btnFetchModels: document.getElementById("btn-ai-settings-fetch-models"),
    maxToolSteps: document.getElementById("ai-settings-max-tool-steps"),
    contextWindow: document.getElementById("ai-settings-context-window"),
    status: document.getElementById("ai-settings-status"),
    btnSave: document.getElementById("btn-ai-settings-save"),
    btnTest: document.getElementById("btn-ai-settings-test"),
    btnCancel: document.getElementById("btn-ai-settings-cancel"),
  };

  let keyConfigured = false;

  /** 读取 Studio 界面文案（与 studio-locale.js 一致） */
  function t(key, vars) {
    if (typeof StudioLocale !== "undefined") {
      return StudioLocale.getText(key, vars);
    }
    return "";
  }

  /** 静态标签走 data-studio-key；下拉占位符需 JS 单独刷新 */
  function applyAiSettingsLabels() {
    if (typeof StudioLocale === "undefined") return;
    StudioLocale.syncActiveLocale();
    StudioLocale.applyDomLabels(modal);
    resetModelPickPlaceholder();
  }

  function resetModelPickPlaceholder() {
    if (!els.modelPick?.options?.length) return;
    const placeholder = t("aiSettings.modelPickPlaceholder") || "从列表选择模型…";
    els.modelPick.options[0].textContent = placeholder;
  }

  function setStatus(text, kind) {
    if (!els.status) return;
    els.status.textContent = text || "";
    els.status.className = "vn-ai-status";
    if (kind) els.status.classList.add(`vn-ai-status--${kind}`);
  }

  function resetModelPick(placeholder) {
    if (!els.modelPick) return;
    els.modelPick.innerHTML = "";
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = placeholder || t("aiSettings.modelPickPlaceholder") || "从列表选择模型…";
    els.modelPick.appendChild(opt);
    els.modelPick.value = "";
  }

  /** 下拉选中后同步到 Model 输入框 */
  function syncModelPickToInput() {
    if (!els.modelPick || !els.model) return;
    const picked = els.modelPick.value.trim();
    if (picked) els.model.value = picked;
  }

  /** 若当前 Model 在列表中，高亮对应下拉项 */
  function syncInputToModelPick() {
    if (!els.modelPick || !els.model) return;
    const current = els.model.value.trim();
    if (!current) {
      els.modelPick.value = "";
      return;
    }
    const match = Array.from(els.modelPick.options).some((o) => o.value === current);
    els.modelPick.value = match ? current : "";
  }

  function formatContextWindowHint(data) {
    const resolved = Number(data.resolvedContextWindow) || 0;
    if (!resolved) return "";
    const sourceMap = {
      user: t("aiSettings.contextSourceUser"),
      api: t("aiSettings.contextSourceApi"),
      heuristic: t("aiSettings.contextSourceHeuristic"),
      default: t("aiSettings.contextSourceDefault"),
    };
    const source = sourceMap[data.contextWindowSource] || t("aiSettings.contextSourceAuto");
    const formatted =
      resolved >= 1_000_000
        ? `${(resolved / 1_000_000).toFixed(resolved % 1_000_000 === 0 ? 0 : 1)}M`
        : resolved >= 1000
          ? `${Math.round(resolved / 1000)}K`
          : String(resolved);
    return t("aiSettings.contextHint", { size: formatted, source });
  }

  function populateModelPick(models, modelDetails) {
    if (!els.modelPick) return;
    resetModelPick();

    const detailMap = new Map();
    if (Array.isArray(modelDetails)) {
      for (const item of modelDetails) {
        if (item?.id) detailMap.set(item.id, item);
      }
    }

    for (const id of models) {
      const opt = document.createElement("option");
      opt.value = id;
      const ctx = detailMap.get(id)?.contextWindow;
      opt.textContent = ctx ? `${id} (${formatContextToken(ctx)})` : id;
      els.modelPick.appendChild(opt);
    }
    syncInputToModelPick();
  }

  function formatContextToken(n) {
    const value = Number(n) || 0;
    if (value >= 1_000_000) {
      return `${(value / 1_000_000).toFixed(value % 1_000_000 === 0 ? 0 : 1)}M`;
    }
    if (value >= 1000) return `${Math.round(value / 1000)}K`;
    return String(value);
  }

  function openModal() {
    applyAiSettingsLabels();
    modal.classList.add("active");
    loadSettings();
    els.baseUrl?.focus();
  }

  function closeModal() {
    modal.classList.remove("active");
    setStatus("");
  }

  async function loadSettings() {
    setStatus(t("aiSettings.loading"), "info");
    try {
      const res = await fetch("/api/ai/settings");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || res.statusText);

      keyConfigured = !!data.configured;
      if (els.baseUrl) els.baseUrl.value = data.baseUrl || "";
      if (els.model) els.model.value = data.model || "";
      resetModelPick();
      if (els.maxToolSteps) {
        const min = data.maxToolStepsMin ?? 1;
        const max = data.maxToolStepsMax ?? 100;
        els.maxToolSteps.min = String(min);
        els.maxToolSteps.max = String(max);
        els.maxToolSteps.value = data.maxToolSteps ?? 30;
      }
      if (els.contextWindow) {
        const min = data.contextWindowMin ?? 1024;
        const max = data.contextWindowMax ?? 10000000;
        els.contextWindow.min = String(min);
        els.contextWindow.max = String(max);
        els.contextWindow.value = data.contextWindow > 0 ? data.contextWindow : "";
        els.contextWindow.placeholder = data.resolvedContextWindow
          ? t("aiSettings.autoContextPlaceholder", {
              size: formatContextToken(data.resolvedContextWindow),
            })
          : t("aiSettings.contextWindowPlaceholder");
      }
      if (els.apiKey) {
        els.apiKey.value = "";
        els.apiKey.placeholder = keyConfigured
          ? t("aiSettings.apiKeyConfiguredPlaceholder", {
              hint: data.apiKeyHint || t("aiSettings.saved"),
            })
          : t("aiSettings.apiKeyPlaceholder");
      }
      setStatus(
        (keyConfigured ? t("aiSettings.apiKeyConfigured") : t("aiSettings.apiKeyNotConfigured")) +
          formatContextWindowHint(data),
        keyConfigured ? "ok" : "info",
      );

      // 已配置 Key 时自动拉取模型列表，方便直接选
      if (keyConfigured) {
        fetchModels({ silent: true });
      }
    } catch (e) {
      setStatus(t("aiSettings.loadFailed", { message: e.message }), "error");
    }
  }

  function collectForm() {
    const body = {
      baseUrl: els.baseUrl?.value?.trim() || "",
      model: els.model?.value?.trim() || "",
    };
    if (els.maxToolSteps?.value !== "") {
      body.maxToolSteps = Number.parseInt(els.maxToolSteps.value, 10);
    }
    if (els.contextWindow) {
      const raw = els.contextWindow.value.trim();
      body.contextWindow = raw === "" ? 0 : Number.parseInt(raw, 10);
    }
    const key = els.apiKey?.value?.trim();
    if (key) body.apiKey = key;
    return body;
  }

  async function fetchModels(options) {
    const silent = options?.silent === true;
    if (!silent) setStatus(t("aiSettings.fetchingModels"), "info");
    if (els.btnFetchModels) els.btnFetchModels.disabled = true;

    try {
      const key = els.apiKey?.value?.trim();
      if (!key && !keyConfigured) {
        throw new Error(t("aiSettings.needApiKey"));
      }

      const res = await fetch("/api/ai/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseUrl: els.baseUrl?.value?.trim() || "",
          apiKey: key || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || res.statusText);
      if (!data.ok) throw new Error(data.error || t("aiSettings.fetchModelsFailed"));

      const models = Array.isArray(data.models) ? data.models : [];
      const modelDetails = Array.isArray(data.modelDetails) ? data.modelDetails : [];
      populateModelPick(models, modelDetails);
      if (!silent) {
        const cached = Object.keys(data.contextWindows || {}).length;
        const suffix = cached
          ? t("aiSettings.modelsCachedSuffix", { count: cached })
          : "";
        setStatus(t("aiSettings.modelsLoaded", { count: models.length, suffix }), "ok");
      }
    } catch (e) {
      if (!silent) {
        setStatus(t("aiSettings.fetchModelsError", { message: e.message }), "error");
      }
    } finally {
      if (els.btnFetchModels) els.btnFetchModels.disabled = false;
    }
  }

  async function saveSettings() {
    setStatus(t("aiSettings.saving"), "info");
    els.btnSave.disabled = true;
    try {
      const body = collectForm();
      const res = await fetch("/api/ai/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || res.statusText);

      keyConfigured = !!data.configured;
      if (els.apiKey) {
        els.apiKey.value = "";
        els.apiKey.placeholder = keyConfigured
          ? t("aiSettings.apiKeyConfiguredPlaceholder", {
              hint: data.apiKeyHint || t("aiSettings.saved"),
            })
          : t("aiSettings.apiKeyPlaceholder");
      }
      setStatus(t("aiSettings.saved"), "ok");
      window.dispatchEvent(new CustomEvent("vn-ai-settings-saved"));
    } catch (e) {
      setStatus(t("aiSettings.saveFailed", { message: e.message }), "error");
    } finally {
      els.btnSave.disabled = false;
    }
  }

  async function testConnection() {
    setStatus(t("aiSettings.testing"), "info");
    els.btnTest.disabled = true;
    try {
      const key = els.apiKey?.value?.trim();
      if (key) {
        await fetch("/api/ai/settings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(collectForm()),
        });
        keyConfigured = true;
        if (els.apiKey) {
          els.apiKey.value = "";
          els.apiKey.placeholder = t("aiSettings.apiKeyConfiguredShort");
        }
      } else if (!keyConfigured) {
        throw new Error(t("aiSettings.needApiKey"));
      }

      const res = await fetch("/api/ai/test", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || res.statusText);
      if (!data.ok) throw new Error(data.error || t("aiSettings.connectionFailed"));
      setStatus(t("aiSettings.connectionSuccess", { latency: data.latencyMs }), "ok");
    } catch (e) {
      setStatus(t("aiSettings.testFailed", { message: e.message }), "error");
    } finally {
      els.btnTest.disabled = false;
    }
  }

  for (const btn of openButtons) {
    btn.addEventListener("click", () => openModal());
  }
  els.btnCancel?.addEventListener("click", () => closeModal());
  els.btnSave?.addEventListener("click", () => saveSettings());
  els.btnTest?.addEventListener("click", () => testConnection());
  els.btnFetchModels?.addEventListener("click", () => fetchModels());
  els.modelPick?.addEventListener("change", () => syncModelPickToInput());
  els.model?.addEventListener("input", () => syncInputToModelPick());

  modal.querySelector(".vn-modal-close")?.addEventListener("click", () => closeModal());
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });

  applyAiSettingsLabels();
  window.addEventListener("storage", (e) => {
    if (e.key === "vn_script_locale") applyAiSettingsLabels();
  });
})();
