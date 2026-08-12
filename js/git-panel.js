(function () {
  "use strict";

  const params = new URLSearchParams(location.search);
  let game = null;
  let status = null;

  const els = {
    btnBack: document.getElementById("btn-back"),
    pageTitle: document.getElementById("page-title"),
    pageSubtitle: document.getElementById("page-subtitle"),
    btnRefresh: document.getElementById("btn-refresh"),
    btnOpenTerminal: document.getElementById("btn-open-terminal"),
    btnInit: document.getElementById("btn-init"),
    btnReset: document.getElementById("btn-reset"),
    btnFolderBackup: document.getElementById("btn-folder-backup"),
    sectionRemote: document.getElementById("section-remote"),
    branchSelect: document.getElementById("branch-select"),
    btnSwitchBranch: document.getElementById("btn-switch-branch"),
    newBranchName: document.getElementById("new-branch-name"),
    btnCreateBranch: document.getElementById("btn-create-branch"),
    remoteUrl: document.getElementById("remote-url"),
    btnSaveRemote: document.getElementById("btn-save-remote"),
    remoteStatus: document.getElementById("remote-status"),
    btnAuthCheck: document.getElementById("btn-auth-check"),
    btnGithubLogin: document.getElementById("btn-github-login"),
    btnPush: document.getElementById("btn-push"),
    btnPull: document.getElementById("btn-pull"),
    metaTracking: document.getElementById("meta-tracking"),
    btnCommit: document.getElementById("btn-commit"),
    commitMessage: document.getElementById("commit-message"),
    banner: document.getElementById("banner"),
    meta: document.getElementById("meta"),
    metaBranch: document.getElementById("meta-branch"),
    metaChanges: document.getElementById("meta-changes"),
    metaGitVer: document.getElementById("meta-git-ver"),
    sectionCommit: document.getElementById("section-commit"),
    sectionChanges: document.getElementById("section-changes"),
    sectionLog: document.getElementById("section-log"),
    changesList: document.getElementById("changes-list"),
    logList: document.getElementById("log-list"),
    statusLine: document.getElementById("status-line"),
    folderBackupModal: document.getElementById("folder-backup-modal"),
    folderBackupBackdrop: document.getElementById("folder-backup-modal-backdrop"),
    folderBackupDontShow: document.getElementById("folder-backup-dont-show"),
    folderBackupCancel: document.getElementById("folder-backup-cancel"),
    folderBackupContinue: document.getElementById("folder-backup-continue"),
  };

  const FOLDER_BACKUP_INTRO_KEY = "vn_folder_backup_intro_dismissed_v1";

  function t(key, vars) {
    if (typeof StudioLocale === "undefined") return "";
    const path = key.startsWith("gitPanel.") ? key : `gitPanel.${key}`;
    return StudioLocale.getText(path, vars);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }


  /**
   * 自定义确认框（避免浏览器原生 confirm 的「禁止此页面再显示对话框」）
   * @returns {Promise<boolean>}
   */
  function showConfirm(opts = {}) {
    const modal = document.getElementById("gp-confirm-modal");
    const titleEl = document.getElementById("gp-confirm-title");
    const bodyEl = document.getElementById("gp-confirm-body");
    const btnOk = document.getElementById("gp-confirm-ok");
    const btnCancel = document.getElementById("gp-confirm-cancel");
    const backdrop = document.getElementById("gp-confirm-backdrop");
    if (!modal || !btnOk || !btnCancel) {
      return Promise.resolve(false);
    }

    const danger = !!opts.danger;
    titleEl.textContent = opts.title || t("dialogTitle") || "请确认";
    bodyEl.textContent = opts.message || "";
    btnCancel.hidden = false;
    btnCancel.textContent = opts.cancelText || t("dialogCancel") || "取消";
    btnOk.textContent =
      opts.okText || (danger ? t("dialogDangerOk") : t("dialogOk")) || (danger ? "确认执行" : "确定");
    btnOk.className = danger ? "gp-btn gp-btn-danger" : "gp-btn gp-btn-primary";
    modal.hidden = false;
    btnOk.focus();

    return new Promise((resolve) => {
      const finish = (ok) => {
        btnOk.removeEventListener("click", onOk);
        btnCancel.removeEventListener("click", onCancel);
        backdrop?.removeEventListener("click", onCancel);
        document.removeEventListener("keydown", onKey);
        modal.hidden = true;
        resolve(ok);
      };
      const onOk = () => finish(true);
      const onCancel = () => finish(false);
      const onKey = (e) => {
        if (e.key === "Escape") onCancel();
        else if (e.key === "Enter") {
          e.preventDefault();
          onOk();
        }
      };
      btnOk.addEventListener("click", onOk);
      btnCancel.addEventListener("click", onCancel);
      backdrop?.addEventListener("click", onCancel);
      document.addEventListener("keydown", onKey);
    });
  }

  /** 自定义提示框（替代 alert） */
  function showAlert(message, title) {
    const modal = document.getElementById("gp-confirm-modal");
    const titleEl = document.getElementById("gp-confirm-title");
    const bodyEl = document.getElementById("gp-confirm-body");
    const btnOk = document.getElementById("gp-confirm-ok");
    const btnCancel = document.getElementById("gp-confirm-cancel");
    const backdrop = document.getElementById("gp-confirm-backdrop");
    if (!modal || !btnOk) {
      console.warn(String(message || ""));
      return Promise.resolve();
    }

    titleEl.textContent = title || t("dialogAlertTitle") || "提示";
    bodyEl.textContent = message || "";
    btnCancel.hidden = true;
    btnOk.textContent = t("dialogOk") || "确定";
    btnOk.className = "gp-btn gp-btn-primary";
    modal.hidden = false;
    btnOk.focus();

    return new Promise((resolve) => {
      const finish = () => {
        btnOk.removeEventListener("click", onOk);
        backdrop?.removeEventListener("click", onOk);
        document.removeEventListener("keydown", onKey);
        btnCancel.hidden = false;
        modal.hidden = true;
        resolve();
      };
      const onOk = () => finish();
      const onKey = (e) => {
        if (e.key === "Escape" || e.key === "Enter") {
          e.preventDefault();
          onOk();
        }
      };
      btnOk.addEventListener("click", onOk);
      backdrop?.addEventListener("click", onOk);
      document.addEventListener("keydown", onKey);
    });
  }



  function closeDiffModal() {
    if (!els.diffModal) return;
    els.diffModal.hidden = true;
    if (els.diffView) els.diffView.innerHTML = "";
  }

  function renderDiffText(text) {
    const raw = String(text || "");
    if (!els.diffView) return;
    els.diffView.innerHTML = "";
    const lines = raw.split(/\n/);
    const frag = document.createDocumentFragment();
    for (const line of lines) {
      const div = document.createElement("div");
      let cls = "";
      if (line.startsWith("+") && !line.startsWith("+++")) cls = "gp-diff-line-add";
      else if (line.startsWith("-") && !line.startsWith("---")) cls = "gp-diff-line-del";
      else if (line.startsWith("@@")) cls = "gp-diff-line-hunk";
      else if (
        line.startsWith("diff ") ||
        line.startsWith("index ") ||
        line.startsWith("---") ||
        line.startsWith("+++")
      ) {
        cls = "gp-diff-line-meta";
      }
      if (cls) div.className = cls;
      div.textContent = line || " ";
      frag.appendChild(div);
    }
    els.diffView.appendChild(frag);
  }

  async function openDiffModal({ title, meta, query }) {
    if (!els.diffModal) {
      await showAlert(t("diffFailed", { message: "modal missing" }));
      return;
    }
    els.diffTitle.textContent = title || t("documentTitle");
    els.diffMeta.textContent = meta || "";
    els.diffView.textContent = t("diffLoading") || "…";
    els.diffModal.hidden = false;

    const onClose = () => {
      els.diffClose?.removeEventListener("click", onClose);
      els.diffBackdrop?.removeEventListener("click", onClose);
      document.removeEventListener("keydown", onKey);
      closeDiffModal();
    };
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    els.diffClose?.addEventListener("click", onClose);
    els.diffBackdrop?.addEventListener("click", onClose);
    document.addEventListener("keydown", onKey);

    try {
      const f = folder();
      const qs = new URLSearchParams({ folder: f, ...query });
      const data = await apiGet(`/api/git/diff?${qs.toString()}`);
      let metaText = meta || "";
      if (data.truncated) {
        metaText = (metaText ? metaText + " · " : "") + (t("diffTruncated") || "");
      }
      els.diffMeta.textContent = metaText;
      if (data.binary) {
        els.diffView.textContent = t("diffBinary") || data.diff || "";
        return;
      }
      if (data.empty || !String(data.diff || "").trim()) {
        els.diffView.textContent = t("diffEmpty") || "";
        return;
      }
      renderDiffText(data.diff);
    } catch (e) {
      els.diffView.textContent = t("diffFailed", { message: e.message }) || e.message;
    }
  }

  async function viewFileDiff(relPath) {
    await openDiffModal({
      title: t("diffTitleFile", { path: relPath }),
      meta: t("diffMetaWorktree"),
      query: { path: relPath },
    });
  }

  async function viewCommitDiff(commit) {
    const short = commit.short || commit.hash || "";
    await openDiffModal({
      title: t("diffTitleCommit", { short }),
      meta: t("diffMetaCommit"),
      query: { commit: commit.hash || commit.short },
    });
  }

  function setStatus(text, kind) {
    els.statusLine.textContent = text || "";
    els.statusLine.className = `gp-status${kind ? ` gp-status-${kind}` : ""}`;
  }

  function setBanner(text, kind) {
    if (!text) {
      els.banner.hidden = true;
      els.banner.textContent = "";
      return;
    }
    els.banner.hidden = false;
    els.banner.textContent = text;
    els.banner.className = `gp-banner${kind ? ` is-${kind}` : ""}`;
  }

  function folder() {
    return game?.folder || game?.name || "";
  }

  async function apiGet(url) {
    const res = await fetch(url);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || res.statusText || "请求失败");
    }
    return data;
  }

  async function apiPost(url, body) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body || {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || res.statusText || "请求失败");
    }
    return data;
  }

  function applyLabels() {
    if (typeof StudioLocale === "undefined") return;
    StudioLocale.syncActiveLocale();
    StudioLocale.applyDomLabels();
    if (game) {
      document.title = t("pageTitle", { name: game.name });
      els.pageTitle.textContent = t("pageTitle", { name: game.name });
    } else {
      document.title = t("documentTitle");
    }
  }

  function renderChanges(changes) {
    els.changesList.innerHTML = "";
    if (!changes.length) {
      els.changesList.innerHTML = `<li class="gp-empty">${escapeHtml(t("noChanges"))}</li>`;
      return;
    }
    for (const row of changes) {
      const li = document.createElement("li");
      li.className = "gp-item";
      const canRestore = row.xy !== "??" && row.xy !== "A " && !String(row.xy).includes("?");
      li.innerHTML = `
        <span class="gp-xy">${escapeHtml(row.xy)}</span>
        <span class="gp-path">${escapeHtml(row.path)}</span>
        <span class="gp-item-actions"></span>
      `;
      const actions = li.querySelector(".gp-item-actions");
      if (row.path) {
        const diffBtn = document.createElement("button");
        diffBtn.type = "button";
        diffBtn.className = "gp-link-btn";
        diffBtn.textContent = t("viewDiff");
        diffBtn.addEventListener("click", () => viewFileDiff(row.path));
        actions.appendChild(diffBtn);
      }
      if (canRestore && row.path) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "gp-link-btn";
        btn.textContent = t("restoreFile");
        btn.addEventListener("click", () => restoreFile(row.path));
        actions.appendChild(btn);
      }
      els.changesList.appendChild(li);
    }
  }

  function renderLog(commits) {
    els.logList.innerHTML = "";
    if (!commits.length) {
      els.logList.innerHTML = `<div class="gp-empty">${escapeHtml(t("noCommits"))}</div>`;
      return;
    }
    commits.forEach((c, index) => {
      const div = document.createElement("div");
      div.className = "gp-log-item";
      const isHead = index === 0;
      div.innerHTML = `
        <span class="gp-log-short">${escapeHtml(c.short)}</span>
        <span class="gp-log-subject">${escapeHtml(c.subject)}</span>
        <span class="gp-log-date">${escapeHtml(c.date)}</span>
        <span class="gp-log-actions"></span>
      `;
      const actions = div.querySelector(".gp-log-actions");
      const diffBtn = document.createElement("button");
      diffBtn.type = "button";
      diffBtn.className = "gp-link-btn";
      diffBtn.textContent = t("viewCommitDiff");
      diffBtn.addEventListener("click", () => viewCommitDiff(c));
      actions.appendChild(diffBtn);
      if (!isHead) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "gp-link-btn gp-link-btn-danger";
        btn.textContent = t("resetToCommit");
        btn.addEventListener("click", () => resetToCommit(c));
        actions.appendChild(btn);
      } else {
        const tip = document.createElement("span");
        tip.className = "gp-log-head";
        tip.textContent = t("currentHead");
        actions.appendChild(tip);
      }
      els.logList.appendChild(div);
    });
  }


  function setRemoteStatus(text, kind) {
    if (!els.remoteStatus) return;
    els.remoteStatus.textContent = text || "";
    els.remoteStatus.className = `gp-remote-status${kind ? ` is-${kind}` : ""}`;
  }

  function fillBranchSelect(branches, current) {
    if (!els.branchSelect) return;
    const list = Array.isArray(branches) ? branches : [];
    els.branchSelect.innerHTML = "";
    for (const b of list) {
      const opt = document.createElement("option");
      opt.value = b.name;
      opt.textContent = b.current ? `${b.name} ★` : b.name;
      if (b.name === current || b.current) opt.selected = true;
      els.branchSelect.appendChild(opt);
    }
    if (!list.length && current) {
      const opt = document.createElement("option");
      opt.value = current;
      opt.textContent = current;
      opt.selected = true;
      els.branchSelect.appendChild(opt);
    }
  }

  function fillRemoteUrl(remotes) {
    if (!els.remoteUrl) return;
    const origin = (remotes || []).find((r) => r.name === "origin") || (remotes || [])[0];
    const url = origin?.fetchUrl || origin?.pushUrl || "";
    if (url && !els.remoteUrl.dataset.touched) {
      els.remoteUrl.value = url;
    }
  }

  function updateTrackingMeta(data) {
    if (!els.metaTracking) return;
    if (!data?.upstream) {
      els.metaTracking.textContent = t("trackingNone") || "";
      return;
    }
    els.metaTracking.textContent = t("trackingOk", {
      upstream: data.upstream,
      ahead: data.ahead ?? 0,
      behind: data.behind ?? 0,
    });
  }

  async function refreshAuthStatus() {
    const f = folder();
    if (!f || !els.remoteStatus) return;
    setRemoteStatus(t("authChecking"), "");
    try {
      const data = await apiGet(`/api/git/auth-status?folder=${encodeURIComponent(f)}`);
      if (!data.hasRemote) {
        setRemoteStatus(t("authNoRemote"), "warn");
        return data;
      }
      if (data.authenticated) {
        setRemoteStatus(t("authOk", { remote: data.remote || "origin" }), "ok");
      } else if (data.needsAuth) {
        setRemoteStatus(t("authNeedLogin"), "warn");
      } else {
        setRemoteStatus(t("authFail", { message: data.error || "" }), "err");
      }
      return data;
    } catch (e) {
      setRemoteStatus(t("authFail", { message: e.message }), "err");
      return null;
    }
  }

  async function saveRemote() {
    const f = folder();
    const url = String(els.remoteUrl?.value || "").trim();
    if (!url) {
      await showAlert(t("remoteUrlRequired"));
      return;
    }
    try {
      const data = await apiPost("/api/git/set-remote", { folder: f, remote: "origin", url });
      els.remoteUrl.dataset.touched = "";
      fillRemoteUrl(data.remotes || []);
      setStatus(t("remoteSaved"), "ok");
      await refreshAuthStatus();
      await refresh();
    } catch (e) {
      await showAlert(t("remoteSaveFailed", { message: e.message }) || e.message);
    }
  }

  async function onGithubLogin() {
    try {
      const data = await apiPost("/api/git/github-login", {});
      await showAlert(data.message || t("loginLaunched"));
    } catch (e) {
      await showAlert(t("loginFailed", { message: e.message }) || e.message);
    }
  }

  async function onSwitchBranch() {
    const f = folder();
    const branch = els.branchSelect?.value;
    if (!branch) return;
    if (!(await showConfirm({ message: t("switchConfirm", { branch }) }))) return;
    setStatus(t("switchWorking"));
    try {
      const data = await apiPost("/api/git/switch-branch", { folder: f, branch });
      applyStatus(data);
      const log = await apiGet(`/api/git/log?folder=${encodeURIComponent(f)}&limit=30`);
      renderLog(log.commits || []);
      setStatus(t("switchDone", { branch }), "ok");
      await refreshAuthStatus();
    } catch (e) {
      setStatus(e.message, "err");
      await showAlert(e.message);
    }
  }

  async function onCreateBranch() {
    const f = folder();
    const branch = String(els.newBranchName?.value || "").trim();
    if (!branch) {
      await showAlert(t("branchNameRequired"));
      return;
    }
    if (!(await showConfirm({ message: t("createConfirm", { branch }) }))) return;
    setStatus(t("createWorking"));
    try {
      const data = await apiPost("/api/git/create-branch", { folder: f, branch, checkout: true });
      if (els.newBranchName) els.newBranchName.value = "";
      applyStatus(data);
      const log = await apiGet(`/api/git/log?folder=${encodeURIComponent(f)}&limit=30`);
      renderLog(log.commits || []);
      setStatus(t("createDone", { branch }), "ok");
    } catch (e) {
      setStatus(e.message, "err");
      await showAlert(e.message);
    }
  }

  async function onPush() {
    const f = folder();
    if (!(await showConfirm({ message: t("pushConfirm"), danger: true }))) return;
    setStatus(t("pushWorking"));
    els.btnPush && (els.btnPush.disabled = true);
    try {
      const data = await apiPost("/api/git/push", {
        folder: f,
        confirm: true,
        setUpstream: true,
      });
      applyStatus(data);
      setStatus(t("pushDone"), "ok");
      await refreshAuthStatus();
    } catch (e) {
      setStatus(e.message, "err");
      await showAlert(e.message);
    } finally {
      if (els.btnPush) els.btnPush.disabled = false;
    }
  }

  async function onPull() {
    const f = folder();
    if (!(await showConfirm({ message: t("pullConfirm"), danger: true }))) return;
    setStatus(t("pullWorking"));
    els.btnPull && (els.btnPull.disabled = true);
    try {
      const data = await apiPost("/api/git/pull", { folder: f, confirm: true });
      applyStatus(data);
      const log = await apiGet(`/api/git/log?folder=${encodeURIComponent(f)}&limit=30`);
      renderLog(log.commits || []);
      setStatus(t("pullDone"), "ok");
      await refreshAuthStatus();
    } catch (e) {
      setStatus(e.message, "err");
      await showAlert(e.message);
    } finally {
      if (els.btnPull) els.btnPull.disabled = false;
    }
  }

  function applyStatus(data) {
    status = data;
    const f = folder();

    if (!data.gitInstalled) {
      setBanner(t("gitMissing"), "err");
      els.meta.hidden = true;
      els.btnInit.hidden = true;
      els.btnReset.hidden = true;
      els.sectionCommit.hidden = true;
      els.sectionChanges.hidden = true;
      els.sectionLog.hidden = true;
      if (els.sectionRemote) els.sectionRemote.hidden = true;
      return;
    }

    if (!data.isRepo) {
      setBanner(t("needInit", { folder: f }), "warn");
      els.meta.hidden = true;
      els.btnInit.hidden = false;
      els.btnReset.hidden = true;
      els.sectionCommit.hidden = true;
      els.sectionChanges.hidden = true;
      els.sectionLog.hidden = true;
      if (els.sectionRemote) els.sectionRemote.hidden = true;
      return;
    }

    setBanner("");
    els.btnInit.hidden = true;
    els.btnReset.hidden = false;
    els.meta.hidden = false;
    els.metaBranch.textContent = data.branch || "—";
    els.metaChanges.textContent = String((data.changes || []).length);
    els.metaGitVer.textContent = data.version || "";
    updateTrackingMeta(data);
    if (els.sectionRemote) els.sectionRemote.hidden = false;
    fillBranchSelect(data.branches, data.branch);
    fillRemoteUrl(data.remotes);
    els.sectionCommit.hidden = false;
    els.sectionChanges.hidden = false;
    els.sectionLog.hidden = false;
    renderChanges(data.changes || []);
    els.btnCommit.disabled = !(data.changes && data.changes.length);
  }

  async function refresh() {
    if (!(await ProjectLoader.isServerMode())) {
      setBanner(t("needServer"), "err");
      return;
    }
    const f = folder();
    if (!f) {
      setBanner(t("noFolder"), "err");
      return;
    }
    setStatus(t("loading"));
    try {
      const data = await apiGet(`/api/git/status?folder=${encodeURIComponent(f)}`);
      applyStatus(data);
      if (data.isRepo) {
        const log = await apiGet(`/api/git/log?folder=${encodeURIComponent(f)}&limit=30`);
        renderLog(log.commits || []);
      }
      setStatus(t("ready"), "ok");
    } catch (e) {
      setBanner(e.message, "err");
      setStatus(e.message, "err");
    }
  }

  async function initRepo() {
    const f = folder();
    if (!f) return;
    if (!(await showConfirm({ message: t("initConfirm", { folder: f }), danger: true }))) return;
    els.btnInit.disabled = true;
    setStatus(t("initWorking"));
    try {
      const data = await apiPost("/api/git/init", { folder: f });
      applyStatus(data);
      const log = await apiGet(`/api/git/log?folder=${encodeURIComponent(f)}&limit=30`);
      renderLog(log.commits || []);
      setStatus(t("initDone"), "ok");
    } catch (e) {
      setStatus(e.message, "err");
      await showAlert(e.message);
    } finally {
      els.btnInit.disabled = false;
    }
  }

  async function commit() {
    const f = folder();
    const message = String(els.commitMessage.value || "").trim();
    if (!message) {
      await showAlert(t("commitMessageRequired"));
      els.commitMessage.focus();
      return;
    }
    els.btnCommit.disabled = true;
    setStatus(t("commitWorking"));
    try {
      const data = await apiPost("/api/git/commit", { folder: f, message });
      els.commitMessage.value = "";
      applyStatus(data);
      const log = await apiGet(`/api/git/log?folder=${encodeURIComponent(f)}&limit=30`);
      renderLog(log.commits || []);
      setStatus(t("commitDone"), "ok");
    } catch (e) {
      setStatus(e.message, "err");
      await showAlert(e.message);
    } finally {
      els.btnCommit.disabled = !(status?.changes?.length);
    }
  }

  async function restoreFile(relPath) {
    const f = folder();
    if (!(await showConfirm({ message: t("restoreConfirm", { path: relPath }), danger: true }))) return;
    setStatus(t("restoreWorking"));
    try {
      const data = await apiPost("/api/git/restore-file", { folder: f, path: relPath });
      applyStatus(data);
      setStatus(t("restoreDone"), "ok");
    } catch (e) {
      setStatus(e.message, "err");
      await showAlert(e.message);
    }
  }

  async function resetHard() {
    const f = folder();
    if (!(await showConfirm({ message: t("resetConfirm"), danger: true }))) return;
    if (!(await showConfirm({ message: t("resetConfirm2"), danger: true }))) return;
    els.btnReset.disabled = true;
    setStatus(t("resetWorking"));
    try {
      const data = await apiPost("/api/git/reset-hard", { folder: f, confirm: true });
      applyStatus(data);
      setStatus(t("resetDone"), "ok");
    } catch (e) {
      setStatus(e.message, "err");
      await showAlert(e.message);
    } finally {
      els.btnReset.disabled = false;
    }
  }

  async function resetToCommit(commit) {
    const f = folder();
    const short = commit.short || commit.hash || "";
    const subject = commit.subject || "";
    if (!(await showConfirm({ message: t("resetToConfirm", { short, subject }), danger: true }))) return;
    if (!(await showConfirm({ message: t("resetToConfirm2", { short }), danger: true }))) return;
    setStatus(t("resetToWorking"));
    try {
      const data = await apiPost("/api/git/reset-to", {
        folder: f,
        commit: commit.hash || commit.short,
        confirm: true,
      });
      applyStatus(data);
      const log = await apiGet(`/api/git/log?folder=${encodeURIComponent(f)}&limit=30`);
      renderLog(log.commits || []);
      setStatus(t("resetToDone", { short }), "ok");
    } catch (e) {
      setStatus(e.message, "err");
      await showAlert(e.message);
    }
  }

  function isFolderBackupIntroDismissed() {
    try {
      return localStorage.getItem(FOLDER_BACKUP_INTRO_KEY) === "1";
    } catch {
      return false;
    }
  }

  function setFolderBackupIntroDismissed(on) {
    try {
      if (on) localStorage.setItem(FOLDER_BACKUP_INTRO_KEY, "1");
    } catch {
      /* ignore */
    }
  }

  function closeFolderBackupModal() {
    if (!els.folderBackupModal) return;
    els.folderBackupModal.hidden = true;
  }

  function openFolderBackupModal() {
    if (!els.folderBackupModal) return Promise.resolve(false);
    if (els.folderBackupDontShow) els.folderBackupDontShow.checked = false;
    els.folderBackupModal.hidden = false;
    return new Promise((resolve) => {
      const finish = (ok) => {
        els.folderBackupCancel?.removeEventListener("click", onCancel);
        els.folderBackupContinue?.removeEventListener("click", onContinue);
        els.folderBackupBackdrop?.removeEventListener("click", onCancel);
        document.removeEventListener("keydown", onKey);
        closeFolderBackupModal();
        resolve(ok);
      };
      const onCancel = () => finish(false);
      const onContinue = () => {
        if (els.folderBackupDontShow?.checked) setFolderBackupIntroDismissed(true);
        finish(true);
      };
      const onKey = (e) => {
        if (e.key === "Escape") onCancel();
      };
      els.folderBackupCancel?.addEventListener("click", onCancel);
      els.folderBackupContinue?.addEventListener("click", onContinue);
      els.folderBackupBackdrop?.addEventListener("click", onCancel);
      document.addEventListener("keydown", onKey);
      els.folderBackupContinue?.focus();
    });
  }

  async function launchFolderBackupTool() {
    if (typeof ProjectLoader !== "undefined" && !(await ProjectLoader.isServerMode())) {
      await showAlert(t("needServer"));
      return;
    }
    try {
      const statusRes = await fetch("/api/tools/folder-backup/status");
      const st = await statusRes.json().catch(() => ({}));
      if (!statusRes.ok || !st.ok) {
        throw new Error(st.error || statusRes.statusText);
      }
      if (!st.installed) {
        const url =
          st.downloadUrl ||
          "https://github.com/Asignofdeath/FolderBackup/releases/download/1.0.0/FolderBackup.exe";
        const tip =
          t("folderBackup.downloadConfirm", { url }) ||
          `未找到 FolderBackup 工具。是否从以下地址下载？\n${url}`;
        if (!(await showConfirm({ message: tip }))) return;
        const dlRes = await fetch("/api/tools/folder-backup/download", { method: "POST" });
        const dlData = await dlRes.json().catch(() => ({}));
        if (!dlRes.ok || !dlData.ok) {
          throw new Error(dlData.error || dlRes.statusText || "download failed");
        }
      }
      const res = await fetch("/api/tools/folder-backup/launch", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || res.statusText);
    } catch (err) {
      await showAlert(
        t("folderBackup.launchFailed", { message: err.message }) ||
          `无法启动文件夹备份：${err.message}`,
      );
    }
  }

  async function onFolderBackupClick() {
    if (!isFolderBackupIntroDismissed()) {
      const ok = await openFolderBackupModal();
      if (!ok) return;
    }
    await launchFolderBackupTool();
  }

  async function openTerminal() {
    const f = folder();
    if (!f) {
      await showAlert(t("noFolder"));
      return;
    }
    if (typeof ProjectLoader !== "undefined" && !(await ProjectLoader.isServerMode())) {
      await showAlert(t("needServer"));
      return;
    }
    els.btnOpenTerminal.disabled = true;
    setStatus(t("openTerminalWorking"));
    try {
      await apiPost("/api/git/open-terminal", { folder: f });
      setStatus(t("openTerminalDone"), "ok");
    } catch (e) {
      setStatus(e.message, "err");
      await showAlert(t("openTerminalFailed", { message: e.message }) || e.message);
    } finally {
      els.btnOpenTerminal.disabled = false;
    }
  }

  async function init() {
    game = GameStore.resolveGame(params.get("game"));
    if (!game) {
      document.body.innerHTML = `<p style="padding:20px;color:#8a9aaa">${t("gameNotFound")}</p>`;
      return;
    }
    GameStore.setNavGame(game);
    els.btnBack.href = `game-hub.html?game=${encodeURIComponent(game.id)}`;
    if (typeof WritingReturn !== "undefined") {
      WritingReturn.bindModuleBackButton(els.btnBack, game.id);
    }
    applyLabels();
    els.btnRefresh.addEventListener("click", () => refresh());
    els.btnOpenTerminal?.addEventListener("click", () => openTerminal());
    els.btnInit.addEventListener("click", () => initRepo());
    els.btnCommit.addEventListener("click", () => commit());
    els.btnReset.addEventListener("click", () => resetHard());
    els.btnFolderBackup?.addEventListener("click", () => onFolderBackupClick());
    els.btnSwitchBranch?.addEventListener("click", () => onSwitchBranch());
    els.btnCreateBranch?.addEventListener("click", () => onCreateBranch());
    els.btnSaveRemote?.addEventListener("click", () => saveRemote());
    els.btnAuthCheck?.addEventListener("click", () => refreshAuthStatus());
    els.btnGithubLogin?.addEventListener("click", () => onGithubLogin());
    els.btnPush?.addEventListener("click", () => onPush());
    els.btnPull?.addEventListener("click", () => onPull());
    els.remoteUrl?.addEventListener("input", () => {
      els.remoteUrl.dataset.touched = "1";
    });
    els.commitMessage.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        commit();
      }
    });
    await refresh();
  }

  init().catch((e) => {
    console.error(e);
    showAlert(e.message);
  });
})();
