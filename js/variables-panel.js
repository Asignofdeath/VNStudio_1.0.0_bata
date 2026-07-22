(function () {
  "use strict";

  const params = new URLSearchParams(location.search);
  let game = null;
  let variables = [];

  const els = {
    btnBack: document.getElementById("btn-back"),
    pageTitle: document.getElementById("page-title"),
    pageSubtitle: document.getElementById("page-subtitle"),
    btnAdd: document.getElementById("btn-add"),
    tableHost: document.getElementById("table-host"),
    statusLine: document.getElementById("status-line"),
    addModal: document.getElementById("add-modal"),
    addName: document.getElementById("add-name"),
    addType: document.getElementById("add-type"),
    addDefaultLabel: document.getElementById("add-default-label"),
    addKeyDefault: document.getElementById("add-key-default"),
    addNumDefault: document.getElementById("add-num-default"),
    addBoolDefault: document.getElementById("add-bool-default"),
    addNote: document.getElementById("add-note"),
    addModalErr: document.getElementById("add-modal-err"),
    addCancel: document.getElementById("add-cancel"),
    addConfirm: document.getElementById("add-confirm"),
  };

  function t(key, vars) {
    if (typeof StudioLocale === "undefined") return "";
    const path = key.startsWith("variables.") ? key : `variables.${key}`;
    return StudioLocale.getText(path, vars);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function setStatus(text, kind) {
    els.statusLine.textContent = text || "";
    els.statusLine.className = `vp-status${kind ? ` vp-status-${kind}` : ""}`;
  }

  function typeClass(type) {
    return `vp-type vp-type-${type}`;
  }

  function applyAddModalLabels() {
    const typeOpts = {
      key: t("types.keyOption"),
      bool: t("types.boolOption"),
      int: t("types.intOption"),
      double: t("types.doubleOption"),
    };
    for (const opt of els.addType.options) {
      if (typeOpts[opt.value]) opt.textContent = typeOpts[opt.value];
    }
    els.addKeyDefault.options[0].textContent = t("defaults.keyNotHeldOption");
    els.addKeyDefault.options[1].textContent = t("defaults.keyHeldOption");
    els.addBoolDefault.options[0].textContent = t("defaults.boolFalseOption");
    els.addBoolDefault.options[1].textContent = t("defaults.boolTrueOption");
    onAddTypeChange();
  }

  function applyVariablesLabels() {
    if (typeof StudioLocale === "undefined") return;
    StudioLocale.syncActiveLocale();
    StudioLocale.applyDomLabels();
    if (game) {
      document.title = t("pageTitle", { name: game.name });
      els.pageTitle.textContent = t("pageTitle", { name: game.name });
    } else {
      document.title = t("documentTitle");
    }
    updateSubtitle();
    renderTable();
    applyAddModalLabels();
  }

  function bindLocaleSync() {
    window.addEventListener("storage", (e) => {
      if (e.key !== "vn_script_locale") return;
      applyVariablesLabels();
    });
  }

  async function loadVariables() {
    if (game?.folder && (await ProjectLoader.isServerMode())) {
      const data = await ProjectLoader.getVariables(game.folder);
      variables = VariableCore.normalizeVariableList(data?.variables);
      return;
    }

    const root = game ? GameStore.gameRoot(game) : null;
    if (root) {
      try {
        const res = await fetch(`${root}/project.json`);
        if (res.ok) {
          const proj = await res.json();
          variables = VariableCore.normalizeVariableList(proj.variables);
          return;
        }
      } catch { /* ignore */ }
    }
    variables = [];
  }

  function renderTable() {
    if (!variables.length) {
      els.tableHost.innerHTML = `<div class="vp-empty">${t("empty")}</div>`;
      return;
    }

    const notePh = escapeHtml(t("table.notePlaceholder"));
    const deleteLabel = escapeHtml(t("table.delete"));
    const rows = variables
      .map((v) => {
        const defaultCell = `<span class="vp-default">${escapeHtml(VariableCore.formatDefault(v))}</span>`;
        return `<tr data-id="${escapeHtml(v.id)}">
          <td><span class="vp-varname">${escapeHtml(v.name)}</span></td>
          <td><span class="${typeClass(v.type)}">${escapeHtml(VariableCore.typeDisplay(v.type))}</span></td>
          <td>${defaultCell}</td>
          <td><input type="text" class="vp-note-input" data-field="note" value="${escapeHtml(v.note || "")}" placeholder="${notePh}"></td>
          <td><button type="button" class="vp-btn-danger" data-action="delete">${deleteLabel}</button></td>
        </tr>`;
      })
      .join("");

    els.tableHost.innerHTML = `<div class="vp-table-wrap">
      <table class="vp-table">
        <thead>
          <tr>
            <th>${escapeHtml(t("table.name"))}</th>
            <th>${escapeHtml(t("table.type"))}</th>
            <th>${escapeHtml(t("table.default"))}</th>
            <th>${escapeHtml(t("table.note"))}</th>
            <th></th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;

    els.tableHost.querySelectorAll(".vp-note-input").forEach((input) => {
      input.addEventListener("change", async () => {
        const row = input.closest("tr");
        const id = row?.dataset?.id;
        const v = variables.find((x) => x.id === id);
        if (!v) return;
        const note = input.value;
        if ((await ProjectLoader.isServerMode()) && game?.folder) {
          try {
            const out = await ProjectLoader.updateVariable(game.folder, id, { note });
            variables = VariableCore.normalizeVariableList(out?.variables);
            setStatus(t("messages.noteSaved"), "ok");
          } catch (e) {
            setStatus(e.message, "err");
          }
        } else {
          v.note = note;
          setStatus(t("messages.noteUpdatedLocal"), "ok");
        }
      });
    });

    els.tableHost.querySelectorAll("[data-action=delete]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const row = btn.closest("tr");
        const id = row?.dataset?.id;
        const v = variables.find((x) => x.id === id);
        if (!v) return;
        if (!confirm(t("messages.deleteConfirm", { name: v.name }))) return;
        if ((await ProjectLoader.isServerMode()) && game?.folder) {
          try {
            const out = await ProjectLoader.deleteVariable(game.folder, id);
            variables = VariableCore.normalizeVariableList(out?.variables);
            renderTable();
            updateSubtitle();
            setStatus(t("messages.deleted", { name: v.name }), "ok");
          } catch (e) {
            setStatus(e.message, "err");
          }
        } else {
          variables = variables.filter((x) => x.id !== id);
          renderTable();
          updateSubtitle();
          setStatus(t("messages.removedLocal"), "ok");
        }
      });
    });
  }

  function updateSubtitle() {
    const counts = { key: 0, bool: 0, int: 0, double: 0 };
    for (const v of variables) {
      if (counts[v.type] !== undefined) counts[v.type] += 1;
    }
    if (variables.length) {
      els.pageSubtitle.textContent = t("pageSubtitleStats", {
        total: variables.length,
        key: counts.key,
        bool: counts.bool,
        int: counts.int,
        double: counts.double,
      });
    } else {
      els.pageSubtitle.textContent = t("pageSubtitle");
    }
  }

  function showAddModalErr(msg) {
    if (msg) {
      els.addModalErr.textContent = msg;
      els.addModalErr.hidden = false;
    } else {
      els.addModalErr.textContent = "";
      els.addModalErr.hidden = true;
    }
  }

  function openAddModal() {
    els.addName.value = "";
    els.addType.value = "key";
    els.addKeyDefault.value = "false";
    els.addNumDefault.value = "0";
    els.addBoolDefault.value = "false";
    els.addNote.value = "";
    onAddTypeChange();
    showAddModalErr("");
    els.addModal.hidden = false;
    els.addName.focus();
  }

  function closeAddModal() {
    els.addModal.hidden = true;
    showAddModalErr("");
  }

  function onAddTypeChange() {
    const type = els.addType.value;
    els.addKeyDefault.hidden = type !== "key";
    els.addNumDefault.hidden = type !== "int" && type !== "double";
    els.addBoolDefault.hidden = type !== "bool";
    if (type === "key") {
      els.addDefaultLabel.textContent = t("modal.initialState");
    } else {
      els.addDefaultLabel.textContent = t("modal.initialValue");
    }
  }

  async function confirmAddVariable() {
    const name = els.addName.value.trim();
    const type = els.addType.value;
    const note = els.addNote.value.trim();

    if (!name) {
      showAddModalErr(t("messages.enterName"));
      return;
    }
    if (!VariableCore.isValidVariableName(name)) {
      showAddModalErr(t("messages.invalidName"));
      return;
    }
    if (variables.some((v) => v.name === name)) {
      showAddModalErr(t("messages.nameExists", { name }));
      return;
    }

    const payload = { name, type, note };
    if (type === "key") {
      payload.default = els.addKeyDefault.value === "true";
    } else if (type === "bool") {
      payload.default = els.addBoolDefault.value === "true";
    } else if (type === "int" || type === "double") {
      const raw = els.addNumDefault.value.trim();
      if (raw === "") {
        showAddModalErr(t("messages.enterDefault"));
        return;
      }
      const n = Number(raw);
      if (!Number.isFinite(n)) {
        showAddModalErr(t("messages.invalidNumber"));
        return;
      }
      payload.default = type === "int" ? Math.trunc(n) : n;
    }

    if ((await ProjectLoader.isServerMode()) && game?.folder) {
      try {
        const out = await ProjectLoader.createVariable(game.folder, payload);
        variables = VariableCore.normalizeVariableList(out?.variables);
        renderTable();
        updateSubtitle();
        closeAddModal();
        setStatus(t("messages.added", { name }), "ok");
      } catch (e) {
        showAddModalErr(e.message);
      }
    } else {
      const entry = VariableCore.normalizeVariable({
        id: VariableCore.newVariableId(),
        ...payload,
      });
      if (!entry) {
        showAddModalErr(t("messages.invalidType"));
        return;
      }
      variables.push(entry);
      variables = VariableCore.normalizeVariableList(variables);
      renderTable();
      updateSubtitle();
      closeAddModal();
      setStatus(t("messages.addedLocal", { name }), "ok");
    }
  }

  function showGameNotFound() {
    document.body.innerHTML =
      `<p style="padding:20px;color:#8a9aaa">${t("messages.gameNotFound")}</p>`;
  }

  async function init() {
    bindLocaleSync();

    const diskGames = await ProjectLoader.loadFromGameProject();
    if (diskGames.length) {
      GameStore.saveRegistry(ProjectLoader.mergeWithStored(diskGames, GameStore.loadRegistry()));
    }

    game = GameStore.resolveGame(params.get("game"));
    if (!game) {
      applyVariablesLabels();
      showGameNotFound();
      return;
    }

    GameStore.setNavGame(game);
    const q = `?game=${encodeURIComponent(game.id)}`;
    els.btnBack.href = `game-hub.html${q}`;
    if (typeof WritingReturn !== "undefined") {
      WritingReturn.bindModuleBackButton(els.btnBack, game.id);
    }

    els.btnAdd.addEventListener("click", openAddModal);
    els.addCancel.addEventListener("click", closeAddModal);
    els.addConfirm.addEventListener("click", confirmAddVariable);
    els.addType.addEventListener("change", onAddTypeChange);
    els.addModal.addEventListener("click", (e) => {
      if (e.target === els.addModal) closeAddModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !els.addModal.hidden) closeAddModal();
    });
    els.addName.addEventListener("keydown", (e) => {
      if (e.key === "Enter") confirmAddVariable();
    });

    applyVariablesLabels();

    await loadVariables();
    updateSubtitle();
    renderTable();
    setStatus("");
  }

  init();
})();
