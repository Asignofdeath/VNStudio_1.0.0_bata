(function () {
  "use strict";

  const params = new URLSearchParams(location.search);
  let game = null;

  const STAFF_FIELD_IDS = {
    planning: "export-staff-planning",
    art: "export-staff-art",
    music: "export-staff-music",
    script: "export-staff-script",
    programming: "export-staff-programming",
  };

  let publishDraft = null;
  let pendingIconFile = null;
  let pendingIconObjectUrl = null;
  let pendingSplashVideoFile = null;

  const els = {
    btnBack: document.getElementById("btn-back"),
    pageTitle: document.getElementById("page-title"),
    pageSubtitle: document.getElementById("page-subtitle"),
    btnExport: document.getElementById("btn-export"),
    statusLine: document.getElementById("status-line"),
    gameName: document.getElementById("export-game-name"),
    gameVersion: document.getElementById("export-game-version"),
    iconPreview: document.getElementById("export-publish-icon-preview"),
    iconFile: document.getElementById("export-publish-icon-file"),
    iconClear: document.getElementById("export-publish-icon-clear"),
    splashVideoRow: document.getElementById("export-splash-video-row"),
    splashVideoName: document.getElementById("export-splash-video-name"),
    splashVideoFile: document.getElementById("export-splash-video-file"),
    splashVideoClear: document.getElementById("export-splash-video-clear"),
    splashSkippable: document.getElementById("export-splash-skippable"),
    progressList: document.getElementById("export-progress"),
  };

  function t(key, vars) {
    if (typeof StudioLocale === "undefined") return "";
    return StudioLocale.getText(key, vars);
  }

  function setStatus(text, kind) {
    els.statusLine.textContent = text || "";
    els.statusLine.className = `ep-status${kind ? ` ep-status-${kind}` : ""}`;
  }

  function clearProgressList() {
    if (!els.progressList) return;
    els.progressList.innerHTML = "";
    els.progressList.hidden = true;
  }

  /** 根据服务端 steps 与当前 stepId 渲染步骤列表 */
  function renderProgressList(steps, activeStepId) {
    if (!els.progressList || !Array.isArray(steps) || !steps.length) return;
    els.progressList.hidden = false;

    const activeIndex =
      activeStepId && activeStepId !== "done" ? steps.indexOf(activeStepId) : steps.length;

    els.progressList.innerHTML = steps
      .map((stepId, index) => {
        let stateClass = "";
        if (activeStepId === "done" || index < activeIndex) {
          stateClass = "ep-progress-item--done";
        } else if (index === activeIndex) {
          stateClass = "ep-progress-item--active";
        }
        const label = t(`exportPage.progress.${stepId}`);
        return `<li class="ep-progress-item ${stateClass}">${label}</li>`;
      })
      .join("");
  }

  function handleExportProgress(progress) {
    if (!progress?.steps?.length) return;
    renderProgressList(progress.steps, progress.stepId);
    if (progress.stepId) {
      const label = t(`exportPage.progress.${progress.stepId}`);
      if (label) setStatus(label);
    }
  }

  function spineLicenseStorageKey() {
    return `vn_spine_license_ack_${game?.id || game?.folder || "default"}`;
  }

  async function projectUsesSpine() {
    if (!game?.folder || typeof ResourceCore === "undefined") return false;
    try {
      const data = await ProjectLoader.getResources(game.folder);
      const reg = ResourceCore.normalizeRegistry(data?.resources);
      return Array.isArray(reg.spineCharacters) && reg.spineCharacters.length > 0;
    } catch {
      return false;
    }
  }

  async function ensureSpineLicenseAcknowledged() {
    if (!(await projectUsesSpine())) return true;
    try {
      if (localStorage.getItem(spineLicenseStorageKey()) === "1") return true;
    } catch {
      /* ignore */
    }
    const ok = await VNDialog.confirm({
      title: t("hub.messages.spineLicenseTitle"),
      body: t("hub.messages.spineLicenseConfirm"),
    });
    if (!ok) return false;
    try {
      localStorage.setItem(spineLicenseStorageKey(), "1");
    } catch {
      /* ignore */
    }
    return true;
  }

  /**
   * 发布前确认（协议式）：每次导出前弹出，须同意才能继续，不做记忆。
   * 同意 resolve(true)；取消 / ESC / 点击遮罩 resolve(false)。
   */
  function showExportNotice() {
    return new Promise((resolve) => {
      const modal = document.getElementById("modal-export-notice");
      if (!modal) {
        resolve(true);
        return;
      }

      const btnClose = document.getElementById("btn-export-notice-close");
      const btnCancel = document.getElementById("btn-export-notice-cancel");
      const btnAgree = document.getElementById("btn-export-notice-agree");

      function onCancel() {
        close(false);
      }

      function onAgree() {
        close(true);
      }

      function onKeydown(e) {
        if (e.key === "Escape") onCancel();
      }

      function onBackdrop(e) {
        if (e.target === modal) onCancel();
      }

      function close(agreed) {
        modal.classList.remove("active");
        btnClose?.removeEventListener("click", onCancel);
        btnCancel?.removeEventListener("click", onCancel);
        btnAgree?.removeEventListener("click", onAgree);
        document.removeEventListener("keydown", onKeydown);
        modal.removeEventListener("mousedown", onBackdrop);
        resolve(agreed);
      }

      btnClose?.addEventListener("click", onCancel);
      btnCancel?.addEventListener("click", onCancel);
      btnAgree?.addEventListener("click", onAgree);
      document.addEventListener("keydown", onKeydown);
      modal.addEventListener("mousedown", onBackdrop);

      modal.classList.add("active");
      btnAgree?.focus();
    });
  }

  function revokeIconObjectUrl() {
    if (pendingIconObjectUrl) {
      URL.revokeObjectURL(pendingIconObjectUrl);
      pendingIconObjectUrl = null;
    }
  }

  function setIconPreview(src, showClear) {
    if (!els.iconPreview) return;
    if (src) {
      els.iconPreview.src = src;
      els.iconPreview.hidden = false;
    } else {
      els.iconPreview.removeAttribute("src");
      els.iconPreview.hidden = true;
    }
    if (els.iconClear) els.iconClear.hidden = !showClear;
  }

  function getSelectedSplashMode() {
    return (
      document.querySelector('input[name="export-splash-mode"]:checked')?.value || "none"
    );
  }

  function setSelectedSplashMode(mode) {
    const value = mode === "web" || mode === "video" ? mode : "none";
    document.querySelectorAll('input[name="export-splash-mode"]').forEach((el) => {
      el.checked = el.value === value;
    });
  }

  /** 视频相关控件仅在 mode=video 时显示 */
  function updateSplashVideoVisibility() {
    const isVideo = getSelectedSplashMode() === "video";
    if (els.splashVideoRow) els.splashVideoRow.hidden = !isVideo;
  }

  function setSplashVideoLabel(filePath, pendingName) {
    if (!els.splashVideoName) return;
    const name = pendingName || (filePath ? filePath.split("/").pop() : "");
    if (name) {
      els.splashVideoName.textContent = name;
      els.splashVideoName.removeAttribute("data-studio-key");
    } else {
      els.splashVideoName.textContent = t("exportPage.splashVideoEmpty") || "未选择视频";
      els.splashVideoName.setAttribute("data-studio-key", "exportPage.splashVideoEmpty");
    }
    if (els.splashVideoClear) {
      els.splashVideoClear.hidden = !(pendingName || filePath);
    }
  }

  function fillPublishForm(publish) {
    publishDraft = publish || {
      version: 1,
      gameName: "",
      gameVersion: "",
      icon: "",
      staff: {},
      splash: { mode: "none", videoFile: "", skippable: true },
    };
    pendingIconFile = null;
    pendingSplashVideoFile = null;
    revokeIconObjectUrl();

    if (els.gameName) {
      els.gameName.value =
        publishDraft.gameName || game?.name || "";
    }
    if (els.gameVersion) {
      els.gameVersion.value =
        publishDraft.gameVersion || game?.version || "1.0.0";
    }

    for (const [key, id] of Object.entries(STAFF_FIELD_IDS)) {
      const el = document.getElementById(id);
      if (el) el.value = publishDraft.staff?.[key] || "";
    }

    const iconPath = String(publishDraft.icon || "").trim();
    if (iconPath && game?.folder) {
      const root = GameStore.gameRoot(game);
      setIconPreview(`${root}/${iconPath}`, true);
    } else {
      setIconPreview("", false);
    }

    if (els.iconFile) els.iconFile.value = "";

    const splash = publishDraft.splash || { mode: "none", videoFile: "", skippable: true };
    setSelectedSplashMode(splash.mode);
    if (els.splashSkippable) els.splashSkippable.checked = splash.skippable !== false;
    if (els.splashVideoFile) els.splashVideoFile.value = "";
    setSplashVideoLabel(String(splash.videoFile || "").trim(), "");
    updateSplashVideoVisibility();
  }

  async function loadPublishForm() {
    if (!game?.folder) {
      fillPublishForm(null);
      return;
    }
    try {
      const publish = await ProjectLoader.getPublish(game.folder);
      fillPublishForm(publish);
    } catch {
      fillPublishForm(null);
    }
  }

  function readStaffFromForm() {
    const staff = {};
    for (const [key, id] of Object.entries(STAFF_FIELD_IDS)) {
      staff[key] = document.getElementById(id)?.value?.trim() || "";
    }
    return staff;
  }

  function readPublishFromForm() {
    const splashMode = getSelectedSplashMode();
    return {
      version: 1,
      gameName: els.gameName?.value?.trim() || "",
      gameVersion: els.gameVersion?.value?.trim() || "",
      icon: String(publishDraft?.icon || "").trim(),
      staff: readStaffFromForm(),
      splash: {
        mode: splashMode,
        videoFile: String(publishDraft?.splash?.videoFile || "").trim(),
        skippable: els.splashSkippable?.checked !== false,
      },
    };
  }

  async function savePublishBeforeExport() {
    if (!game?.folder) return;

    let publish = readPublishFromForm();

    if (pendingIconFile) {
      const base64 = await ProjectLoader.readFileAsBase64(pendingIconFile);
      const uploaded = await ProjectLoader.uploadPublishIcon(game.folder, {
        fileName: pendingIconFile.name,
        base64,
      });
      publish = {
        ...publish,
        icon: uploaded.publish?.icon || publish.icon,
      };
      pendingIconFile = null;
      revokeIconObjectUrl();
    }

    if (pendingSplashVideoFile && publish.splash?.mode === "video") {
      const base64 = await ProjectLoader.readFileAsBase64(pendingSplashVideoFile);
      const uploaded = await ProjectLoader.uploadPublishSplashVideo(game.folder, {
        fileName: pendingSplashVideoFile.name,
        base64,
      });
      const splashFromUpload = uploaded.publish?.splash || {};
      publish = {
        ...publish,
        splash: {
          ...publish.splash,
          mode: "video",
          videoFile: splashFromUpload.videoFile || publish.splash.videoFile,
        },
      };
      pendingSplashVideoFile = null;
    } else if (pendingSplashVideoFile) {
      // 已改回非视频模式：丢弃未上传的本地选择
      pendingSplashVideoFile = null;
    }

    const saved = await ProjectLoader.savePublish(game.folder, publish);
    publishDraft = saved.publish || publish;
  }

  function formatMinifyHint(minify) {
    if (!minify?.minified) return t("hub.messages.exportHtmlMinifyNone");
    const ratio =
      minify.bytesBefore > 0
        ? Math.round((minify.bytesAfter / minify.bytesBefore) * 100)
        : 100;
    return t("hub.messages.exportHtmlMinifyHint", {
      minified: minify.minified,
      ratio,
    });
  }

  function formatObfuscateHint(obfuscate) {
    if (!obfuscate?.obfuscated) return t("hub.messages.exportHtmlObfuscateNone");
    return t("hub.messages.exportHtmlObfuscateHint", {
      obfuscated: obfuscate.obfuscated,
    });
  }

  function formatEncryptHint(encrypt) {
    if (!encrypt?.encrypted) return t("hub.messages.exportHtmlEncryptNone");
    return t("hub.messages.exportHtmlEncryptHint", {
      encrypted: encrypt.encrypted,
    });
  }

  function formatElectronHint(electron) {
    if (!electron?.exePath) return t("hub.messages.exportHtmlElectronNone");
    return t("hub.messages.exportHtmlElectronHint", { path: electron.exePath });
  }

  function formatProtectHint(protect) {
    if (!protect) return "";
    return `${formatMinifyHint(protect.minify)}${formatObfuscateHint(protect.obfuscate)}${formatEncryptHint(protect.encrypt)}`;
  }

  function formatPruneHint(prune) {
    if (!prune) return t("hub.messages.exportHtmlPruneNone");
    return t("hub.messages.exportHtmlPruneHint", {
      removed: prune.totalRemoved ?? 0,
      assets: prune.assetFiles ?? 0,
    });
  }

  async function guardElectronRuntimeForExport(electronWin) {
    if (!electronWin) return true;
    let status = null;
    try {
      status = await ProjectLoader.getElectronExportStatus();
      if (status?.ready) return true;

      const version = status?.version || "";
      const url = status?.downloadUrl || "";
      const releasePage = status?.releasePageUrl || url;
      const fileName = status?.fileName || `electron-v${version}-win32-x64.zip`;
      const distPath = status?.vendorDistRelPath || "vendor/electron/dist";

      if (
        !(await VNDialog.confirm({
          title: t("exportPage.electronDownloadTitle"),
          body:
            t("exportPage.electronDownloadConfirm", {
              version,
              url,
            }) ||
            `缺少 Electron 运行时（${version}）。\n是否从以下地址下载？\n${url}\n\n安装位置：vendor\\electron\\dist\\\n文件约 140MB。确定后请看 start.bat 黑色窗口的下载进度。`,
        }))
      ) {
        return false;
      }

      setStatus(
        t("exportPage.electronDownloading", { version }) ||
          `正在下载 Electron ${version}…请看 start.bat 窗口进度`,
        "",
      );
      try {
        await ProjectLoader.downloadElectronRuntime();
        status = await ProjectLoader.getElectronExportStatus();
        if (status?.ready) {
          setStatus("");
          return true;
        }
        throw new Error(t("exportPage.electronDownloadVerifyFailed"));
      } catch (err) {
        alert(
          t("exportPage.electronDownloadFailed", {
            message: err.message || String(err),
            url: releasePage,
            fileName,
            path: distPath,
          }),
        );
        setStatus(t("exportPage.electronRuntimeMissingHint", { version }), "err");
        return false;
      }
    } catch (err) {
      alert(
        t("exportPage.electronDownloadFailed", {
          message: err.message || String(err),
          url: status?.releasePageUrl || "https://github.com/electron/electron/releases",
          fileName: status?.fileName || "electron-*-win32-x64.zip",
          path: status?.vendorDistRelPath || "vendor/electron/dist",
        }),
      );
      return false;
    }
  }

  async function runExport() {
    if (!game?.folder) return;
    if (!(await ProjectLoader.isServerMode())) {
      alert(t("hub.messages.startBatRequired"));
      return;
    }
    if (!(await showExportNotice())) return;
    if (!(await ensureSpineLicenseAcknowledged())) return;

    if (!els.gameName?.value?.trim()) {
      alert(t("exportPage.gameNameRequired"));
      els.gameName?.focus();
      return;
    }
    if (!els.gameVersion?.value?.trim()) {
      alert(t("exportPage.gameVersionRequired"));
      els.gameVersion?.focus();
      return;
    }

    const format =
      document.querySelector('input[name="export-format"]:checked')?.value || "folder";
    const zip = format === "zip";
    const minifyJs = document.getElementById("export-minify-js")?.checked === true;
    const obfuscateJs = document.getElementById("export-obfuscate-js")?.checked === true;
    const encryptScripts = document.getElementById("export-encrypt-scripts")?.checked === true;
    const electronWin = document.getElementById("export-electron-win")?.checked === true;
    const pruneAssets = document.getElementById("export-prune-assets")?.checked === true;

    if (!(await guardElectronRuntimeForExport(electronWin))) return;

    const prevLabel = els.btnExport.textContent;
    els.btnExport.disabled = true;
    els.btnExport.textContent = t("hub.cards.exportHtml.exporting");
    clearProgressList();
    setStatus(t("exportPage.progressPublish"));

    let exportSteps = [];

    try {
      await savePublishBeforeExport();
      const out = await ProjectLoader.exportGameHtml(game.folder, {
        zip,
        minifyJs,
        obfuscateJs,
        encryptScripts,
        electronWin,
        pruneAssets,
        onProgress: (progress) => {
          if (progress?.steps?.length) exportSteps = progress.steps;
          handleExportProgress(progress);
        },
      });

      if (exportSteps.length) {
        renderProgressList(exportSteps, "done");
      }

      const formatLabel = zip
        ? t("hub.cards.exportHtml.formatZip")
        : t("hub.cards.exportHtml.formatFolder");
      const msgKey = zip ? "hub.messages.exportHtmlSuccessZip" : "hub.messages.exportHtmlSuccess";
      const message = t(msgKey, {
        path: out.path,
        format: formatLabel,
        count: out.fileCount ?? 0,
        launcher: out.launcherName || "start-game.bat",
        minifyHint: formatProtectHint(out.protect),
        electronHint: formatElectronHint(out.electron),
        pruneHint: formatPruneHint(out.prune),
      });
      setStatus(message, "ok");
      alert(message);
    } catch (err) {
      const message = t("hub.messages.exportHtmlFailed", { message: err.message });
      setStatus(message, "err");
      alert(message);
    } finally {
      els.btnExport.disabled = false;
      els.btnExport.textContent = prevLabel;
    }
  }

  function applyLabels() {
    if (typeof StudioLocale === "undefined") return;
    StudioLocale.syncActiveLocale();
    StudioLocale.applyDomLabels();
    if (game) {
      document.title = t("exportPage.pageTitle", { name: game.name });
      els.pageTitle.textContent = t("exportPage.pageTitle", { name: game.name });
    } else {
      document.title = t("exportPage.documentTitle");
    }
  }

  async function refreshElectronHint() {
    const box = document.getElementById("export-electron-win");
    if (!box?.checked) return;
    try {
      const status = await ProjectLoader.getElectronExportStatus();
      if (!status?.ready) {
        setStatus(
          t("exportPage.electronRuntimeMissingHint", {
            version: status?.version || "",
            url: status?.downloadUrl || "",
          }),
          "err",
        );
      } else {
        setStatus("");
      }
    } catch {
      /* 导出时会再次检测 */
    }
  }

  function bindEvents() {
    els.iconFile?.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      pendingIconFile = file;
      revokeIconObjectUrl();
      pendingIconObjectUrl = URL.createObjectURL(file);
      setIconPreview(pendingIconObjectUrl, true);
    });

    els.iconClear?.addEventListener("click", () => {
      pendingIconFile = null;
      revokeIconObjectUrl();
      if (publishDraft) publishDraft.icon = "";
      if (els.iconFile) els.iconFile.value = "";
      setIconPreview("", false);
    });

    document.querySelectorAll('input[name="export-splash-mode"]').forEach((el) => {
      el.addEventListener("change", () => {
        updateSplashVideoVisibility();
      });
    });

    els.splashVideoFile?.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      pendingSplashVideoFile = file;
      if (publishDraft) {
        publishDraft.splash = publishDraft.splash || {};
      }
      setSplashVideoLabel("", file.name);
      setSelectedSplashMode("video");
      updateSplashVideoVisibility();
    });

    els.splashVideoClear?.addEventListener("click", () => {
      pendingSplashVideoFile = null;
      if (publishDraft?.splash) publishDraft.splash.videoFile = "";
      if (els.splashVideoFile) els.splashVideoFile.value = "";
      setSplashVideoLabel("", "");
    });

    els.btnExport?.addEventListener("click", runExport);

    document.getElementById("export-electron-win")?.addEventListener("change", (e) => {
      if (!e.target.checked) return;
      refreshElectronHint();
    });

    window.addEventListener("storage", (e) => {
      if (e.key !== "vn_script_locale") return;
      applyLabels();
    });
  }

  async function init() {
    game = GameStore.resolveGame(params.get("game"));
    if (!game) {
      applyLabels();
      document.querySelector(".ep-main").innerHTML =
        `<p style="color:#8a9aaa;padding:20px">${t("hub.messages.gameNotFound")}</p>`;
      return;
    }

    GameStore.setNavGame(game);
    const q = `?game=${encodeURIComponent(game.id)}`;
    els.btnBack.href = `game-hub.html${q}`;

    applyLabels();
    bindEvents();

    if (!(await ProjectLoader.isServerMode())) {
      setStatus(t("hub.messages.startBatRequired"), "err");
      els.btnExport.disabled = true;
      return;
    }

    await loadPublishForm();
  }

  init();
})();
