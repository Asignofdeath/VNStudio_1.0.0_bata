/**
 * 设置页 UI — 依赖 VNSettings + UICore（screens.settings）
 * 由 main.js / game.js 注入 onChange / onClose 回调与 uiConfig
 */
(function (global) {
  "use strict";

  function defaultCopy() {
    if (global.UICore?.DEFAULT_SETTINGS_RUNTIME_COPY) {
      return { ...global.UICore.DEFAULT_SETTINGS_RUNTIME_COPY };
    }
    return {
      title: "设置",
      bgmLabel: "BGM 音量",
      seLabel: "音效音量",
      textSpeedLabel: "文字速度",
      closeLabel: "返回",
      languageLabel: "语言",
    };
  }

  function resolveCopy(uiConfig) {
    if (uiConfig && global.UICore) {
      const locale =
        typeof global.VNSettings !== "undefined" ? global.VNSettings.read().locale : undefined;
      return global.UICore.getSettingsRuntimeCopy(uiConfig, locale);
    }
    return defaultCopy();
  }

  function componentIdForRole(role) {
    if (role === "settings-title" || role === "settings-close-deco-label") {
      return "settings-header";
    }
    return "settings-body";
  }

  function resolveLabel(uiConfig, copy, role, fallbackKey) {
    const fromCopy = copy?.[fallbackKey];
    if (fromCopy) return fromCopy;
    if (uiConfig && global.UICore) {
      const fromTemplate = global.UICore.getSettingsInternalPreviewText(
        uiConfig,
        componentIdForRole(role),
        role,
      );
      if (fromTemplate) return fromTemplate;
    }
    return "";
  }

  function applySettingsUi(screenEl, uiConfig) {
    if (!uiConfig || !global.UICore) return;
    if (typeof global.UICore.applySettingsScreenToDocument === "function") {
      global.UICore.applySettingsScreenToDocument(document, uiConfig);
    } else {
      global.UICore.applyToDocument(document, uiConfig, { screenId: "settings" });
    }
    if (screenEl) screenEl.hidden = true;
  }

  function roleEl(root, role) {
    return root?.querySelector(`[data-internal-role="${role}"]`) || null;
  }

  function setText(el, text) {
    if (el) el.textContent = text;
  }

  function createSettingsUI(options = {}) {
    const screenEl = options.screenEl;
    if (!screenEl) throw new Error("SettingsUI 需要 screenEl");
    if (typeof global.VNSettings === "undefined") {
      throw new Error("SettingsUI 需要 VNSettings");
    }

    const onChange = options.onChange || (() => {});
    const onClose = options.onClose || (() => {});
    const onLocaleChange = options.onLocaleChange || (() => {});

    let uiConfig = options.uiConfig || null;
    let copy = resolveCopy(uiConfig);
    let settings = global.VNSettings.read();
    let uiApplied = false;

    const controls = [
      {
        role: "settings-bgm-control",
        key: "bgmVolume",
        min: 0,
        max: 100,
      },
      {
        role: "settings-se-control",
        key: "seVolume",
        min: 0,
        max: 100,
      },
      {
        role: "settings-text-speed-control",
        key: "textSpeed",
        min: global.VNSettings.TEXT_SPEED_MIN,
        max: global.VNSettings.TEXT_SPEED_MAX,
      },
    ];

    function refreshUiConfig(next) {
      uiConfig = next || null;
      copy = resolveCopy(uiConfig);
      uiApplied = false;
    }

    function ensureUiApplied() {
      if (!uiConfig || uiApplied) return;
      applySettingsUi(screenEl, uiConfig);
      uiApplied = true;
    }

    function applyCopy() {
      setText(roleEl(screenEl, "settings-title"), resolveLabel(uiConfig, copy, "settings-title", "title"));
      setText(
        roleEl(screenEl, "settings-close-deco-label"),
        resolveLabel(uiConfig, copy, "settings-close-deco-label", "closeLabel"),
      );
      setText(
        roleEl(screenEl, "settings-bgm-label"),
        resolveLabel(uiConfig, copy, "settings-bgm-label", "bgmLabel"),
      );
      setText(
        roleEl(screenEl, "settings-se-label"),
        resolveLabel(uiConfig, copy, "settings-se-label", "seLabel"),
      );
      setText(
        roleEl(screenEl, "settings-text-speed-label"),
        resolveLabel(uiConfig, copy, "settings-text-speed-label", "textSpeedLabel"),
      );
      setText(
        roleEl(screenEl, "settings-language-label"),
        copy.languageLabel || (global.GameLocale ? global.GameLocale.getText("settings.language") : "语言"),
      );
    }

    function ensureLanguageSelect() {
      const host = roleEl(screenEl, "settings-language-control");
      if (!host) return null;
      let select = host.querySelector(".settings-runtime-locale");
      if (!select) {
        select = document.createElement("select");
        select.className = "settings-runtime-locale";
        host.innerHTML = "";
        host.appendChild(select);
        const locales = global.VNSettings.SUPPORTED_LOCALES || ["zh", "en", "ja"];
        for (const loc of locales) {
          const opt = document.createElement("option");
          opt.value = loc;
          opt.textContent = global.GameLocale
            ? global.GameLocale.getLocaleLabel(loc)
            : loc;
          select.appendChild(opt);
        }
        select.addEventListener("change", () => {
          const prev = settings.locale;
          settings = global.VNSettings.patch({ locale: select.value });
          if (global.GameLocale) global.GameLocale.syncDocumentLang(settings.locale);
          copy = resolveCopy(uiConfig);
          applyCopy();
          onChange(settings);
          if (settings.locale !== prev) onLocaleChange(settings);
        });
      }
      select.value = settings.locale || global.VNSettings.DEFAULT_LOCALE || "zh";
      return select;
    }

    function ensureSlider(def) {
      const host = roleEl(screenEl, def.role);
      if (!host) return null;
      let input = host.querySelector(".settings-runtime-range");
      if (!input) {
        input = document.createElement("input");
        input.type = "range";
        input.className = "settings-runtime-range";
        input.min = String(def.min);
        input.max = String(def.max);
        host.innerHTML = "";
        host.appendChild(input);
        input.addEventListener("input", () => {
          settings = global.VNSettings.patch({ [def.key]: Number(input.value) });
          onChange(settings);
        });
      }
      input.value = String(settings[def.key]);
      return input;
    }

    function ensureAutoSkipControls() {
      const body = screenEl.querySelector("#settings-body");
      if (!body || body.querySelector(".settings-runtime-auto-skip")) return;

      const wrap = document.createElement("div");
      wrap.className = "settings-runtime-auto-skip";
      wrap.style.cssText =
        "position:absolute;left:80px;top:900px;width:calc(100% - 160px);display:flex;flex-direction:column;gap:16px;pointer-events:auto;z-index:2;";

      const autoRow = document.createElement("label");
      autoRow.style.cssText = "display:flex;align-items:center;gap:10px;font-size:16px;color:inherit;cursor:pointer;";
      const autoInput = document.createElement("input");
      autoInput.type = "checkbox";
      autoInput.className = "settings-runtime-auto";
      const autoText = document.createElement("span");
      autoText.className = "settings-runtime-auto-label";
      autoRow.append(autoInput, autoText);
      autoInput.addEventListener("change", () => {
        settings = global.VNSettings.patch({ autoMode: autoInput.checked });
        onChange(settings);
      });

      const skipRow = document.createElement("div");
      skipRow.style.cssText = "display:flex;align-items:center;gap:12px;flex-wrap:wrap;";
      const skipLabel = document.createElement("span");
      skipLabel.className = "settings-runtime-skip-label";
      skipLabel.style.fontSize = "16px";
      const skipSelect = document.createElement("select");
      skipSelect.className = "settings-runtime-skip";
      skipSelect.style.cssText = "min-width:180px;padding:6px 8px;font-size:14px;";
      const modes = global.VNSettings.SKIP_MODES || ["off", "read", "all"];
      for (const mode of modes) {
        const opt = document.createElement("option");
        opt.value = mode;
        opt.textContent = global.GameLocale
          ? global.GameLocale.getText(`settings.skip.${mode}`)
          : mode;
        skipSelect.appendChild(opt);
      }
      skipSelect.addEventListener("change", () => {
        settings = global.VNSettings.patch({ skipMode: skipSelect.value });
        onChange(settings);
      });
      skipRow.append(skipLabel, skipSelect);

      wrap.append(autoRow, skipRow);
      body.appendChild(wrap);
    }

    function syncAutoSkipControls() {
      ensureAutoSkipControls();
      const autoInput = screenEl.querySelector(".settings-runtime-auto");
      const skipSelect = screenEl.querySelector(".settings-runtime-skip");
      const autoLabel = screenEl.querySelector(".settings-runtime-auto-label");
      const skipLabel = screenEl.querySelector(".settings-runtime-skip-label");
      if (autoLabel) {
        autoLabel.textContent = global.GameLocale
          ? global.GameLocale.getText("settings.autoMode")
          : "自动播放";
      }
      if (skipLabel) {
        skipLabel.textContent = global.GameLocale
          ? global.GameLocale.getText("settings.skipMode")
          : "跳过模式";
      }
      if (autoInput) autoInput.checked = !!settings.autoMode;
      if (skipSelect) skipSelect.value = settings.skipMode || "off";
      for (const opt of skipSelect?.options || []) {
        opt.textContent = global.GameLocale
          ? global.GameLocale.getText(`settings.skip.${opt.value}`)
          : opt.value;
      }
    }

    function syncSliders() {
      settings = global.VNSettings.read();
      for (const def of controls) ensureSlider(def);
      ensureLanguageSelect();
      syncAutoSkipControls();
    }

    function open() {
      ensureUiApplied();
      syncSliders();
      applyCopy();
      screenEl.hidden = false;
    }

    function close() {
      screenEl.hidden = true;
      onClose();
    }

    function isOpen() {
      return !screenEl.hidden;
    }

    function refreshLocale() {
      copy = resolveCopy(uiConfig);
      applyCopy();
      ensureLanguageSelect();
      syncAutoSkipControls();
    }

    screenEl.addEventListener("click", (e) => {
      const target = e.target.closest("[data-internal-role]");
      if (!target) return;
      const role = target.dataset.internalRole;
      // 与 save/history 一致：交互热区为 *-hit；装饰层 pointer-events:none 会穿透到 hit
      if (
        role === "settings-close-hit" ||
        role === "settings-close-deco-label" ||
        role === "settings-close-deco-bg"
      ) {
        e.stopPropagation();
        close();
      }
    });

    if (uiConfig) applySettingsUi(screenEl, uiConfig);

    return {
      open,
      close,
      isOpen,
      refreshLocale,
      getSettings() {
        return { ...settings };
      },
      setUiConfig(next) {
        refreshUiConfig(next);
        if (uiConfig) applySettingsUi(screenEl, uiConfig);
      },
    };
  }

  global.SettingsUI = {
    create: createSettingsUI,
    applyToScreen: applySettingsUi,
  };
})(typeof window !== "undefined" ? window : globalThis);
