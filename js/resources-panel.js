(function () {
  "use strict";

  const params = new URLSearchParams(location.search);
  let game = null;
  let resources = ResourceCore.defaultRegistry();
  let activeTab = "image";
  let skeletalBackend = "dragonBones";
  let characters = [];
  let expressions = [];
  let pendingResourceId = null;
  let editingBgGroupId = null;
  /** @type {Record<string, Set<string>>} */
  let collapsedGroupsByTab = {};
  let uploadTargetGroupId = "";

  const els = {
    btnBack: document.getElementById("btn-back"),
    pageTitle: document.getElementById("page-title"),
    pageSubtitle: document.getElementById("page-subtitle"),
    hint: document.getElementById("page-hint"),
    tabBar: document.getElementById("tab-bar"),
    uploadForm: document.getElementById("upload-form"),
    fieldName: document.getElementById("field-name"),
    fieldNameLabel: document.querySelector("#field-name > span"),
    fieldCharacter: document.getElementById("field-character"),
    fieldExpression: document.getElementById("field-expression"),
    fieldExpression: document.getElementById("field-expression"),
    fieldDefaultAnimation: document.getElementById("field-default-animation"),
    fieldSpineExpressions: document.getElementById("field-spine-expressions"),
    spineExprRows: document.getElementById("spine-expr-rows"),
    btnAddSpineExpr: document.getElementById("btn-add-spine-expr"),
    inputDefaultAnimation: document.getElementById("input-default-animation"),
    spineLicenseNote: document.getElementById("spine-license-note"),
    inputName: document.getElementById("input-name"),
    inputCharacter: document.getElementById("input-character"),
    inputExpression: document.getElementById("input-expression"),
    fieldVideoLoop: document.getElementById("field-video-loop"),
    inputVideoLoop: document.getElementById("input-video-loop"),
    inputFile: document.getElementById("input-file"),
    fieldFile: document.getElementById("field-file"),
    fieldFileLabel: document.querySelector("#field-file > span"),
    fieldBgGroupLayers: document.getElementById("field-bg-group-layers"),
    bgGroupLayerRows: document.getElementById("bg-group-layer-rows"),
    btnAddBgLayer: document.getElementById("btn-add-bg-layer"),
    btnUpload: document.getElementById("btn-upload"),
    characterList: document.getElementById("character-list"),
    expressionList: document.getElementById("expression-list"),
    listHost: document.getElementById("list-host"),
    listToolbar: document.getElementById("list-toolbar"),
    btnNewGroup: document.getElementById("btn-new-group"),
    uploadGroupSelect: document.getElementById("upload-group-select"),
    statusLine: document.getElementById("status-line"),
  };

  const TAB_ACCEPT = {
    sprite: "image/png,image/jpeg,image/webp,image/gif",
    spine: ".json,.skel,.atlas,.png,.jpg,.jpeg,.webp",
    dragonBones: ".json,.dbbin,.png,.jpg,.jpeg,.webp",
    image: "image/png,image/jpeg,image/webp,image/gif",
    video: "video/mp4,video/webm,video/quicktime,video/x-msvideo",
    bgm: "audio/mpeg,audio/ogg,audio/wav,audio/mp4,audio/x-wav",
    se: "audio/mpeg,audio/ogg,audio/wav,audio/mp4,audio/x-wav",
    voice: "audio/mpeg,audio/ogg,audio/wav,audio/mp4,audio/x-wav",
  };

  function t(key, vars) {
    if (typeof StudioLocale === "undefined") return "";
    const path = key.startsWith("resources.") ? key : `resources.${key}`;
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
    els.statusLine.className = `rp-status${kind ? ` rp-status-${kind}` : ""}`;
  }

  function applyResourcesLabels() {
    if (typeof StudioLocale === "undefined") return;
    StudioLocale.syncActiveLocale();
    StudioLocale.applyDomLabels();
    if (game) {
      document.title = t("pageTitle", { name: game.name });
      els.pageTitle.textContent = t("pageTitle", { name: game.name });
      els.pageSubtitle.textContent = game.tagline || t("pageSubtitle");
    } else {
      document.title = t("documentTitle");
    }
    updateUploadForm();
    renderList();
  }

  function bindLocaleSync() {
    window.addEventListener("storage", (e) => {
      if (e.key !== "vn_script_locale") return;
      applyResourcesLabels();
    });
  }

  function assetUrl(file) {
    if (!game?.folder || !file) return "";
    return `${ProjectLoader.projectPath(game.folder)}/${file}`;
  }

  async function loadProjectMeta() {
    characters = [];
    expressions = [];
    skeletalBackend = "dragonBones";
    if (!game?.folder) return;
    try {
      if (await ProjectLoader.isServerMode()) {
        const st = await fetch(`/api/project/skeletal-backend?folder=${encodeURIComponent(game.folder)}`);
        if (st.ok) {
          const data = await st.json();
          if (data.skeletalBackend) skeletalBackend = data.skeletalBackend;
        }
      }
      const res = await fetch(`${GameStore.gameRoot(game)}/project.json`);
      if (!res.ok) return;
      const proj = await res.json();
      characters = Array.isArray(proj.characters) ? proj.characters : [];
      expressions = Array.isArray(proj.expressions) ? proj.expressions : [];
      if (typeof SkeletalBackend !== "undefined") {
        skeletalBackend = SkeletalBackend.inferSkeletalBackend(proj, resources);
      } else if (proj.skeletalBackend === "spine" || proj.skeletalBackend === "dragonBones") {
        skeletalBackend = proj.skeletalBackend;
      }
    } catch { /* ignore */ }
  }

  async function loadResources() {
    if (game?.folder && (await ProjectLoader.isServerMode())) {
      const data = await ProjectLoader.getResources(game.folder);
      resources = ResourceCore.normalizeRegistry(data?.resources);
      return;
    }
    if (game?.folder) {
      try {
        const res = await fetch(`${GameStore.gameRoot(game)}/resources.json`);
        if (res.ok) {
          resources = ResourceCore.normalizeRegistry(await res.json());
          return;
        }
      } catch { /* ignore */ }
    }
    resources = ResourceCore.defaultRegistry();
  }

  function fillDatalists() {
    els.characterList.innerHTML = characters
      .map((c) => `<option value="${escapeHtml(c)}"></option>`)
      .join("");
    els.expressionList.innerHTML = expressions
      .map((e) => `<option value="${escapeHtml(e)}"></option>`)
      .join("");
  }

  function renderSpineExpressionRows(rows) {
    if (!els.spineExprRows) return;
    const source = Array.isArray(rows) && rows.length
      ? rows
      : [{ expression: "", animation: "", loop: true }];
    els.spineExprRows.innerHTML = source
      .map((row, index) => {
        const expr = escapeHtml(row.expression || "");
        const anim = escapeHtml(row.animation || "");
        const checked = row.loop !== false ? "checked" : "";
        return `<div class="rp-spine-expr-row" data-index="${index}">
          <input type="text" class="rp-spine-expr-input" data-field="expression" list="expression-list" value="${expr}" autocomplete="off">
          <input type="text" class="rp-spine-expr-input" data-field="animation" value="${anim}" autocomplete="off">
          <label class="rp-spine-expr-loop"><input type="checkbox" data-field="loop" ${checked}></label>
          <button type="button" class="rp-btn rp-btn-ghost rp-spine-expr-remove" data-action="remove-spine-expr" title="${escapeHtml(t("form.removeSpineExpression"))}">×</button>
        </div>`;
      })
      .join("");
  }

  function readSpineExpressionRows() {
    if (!els.spineExprRows) return [];
    const out = [];
    for (const rowEl of els.spineExprRows.querySelectorAll(".rp-spine-expr-row")) {
      const expression = rowEl.querySelector('[data-field="expression"]')?.value?.trim() || "";
      const animation = rowEl.querySelector('[data-field="animation"]')?.value?.trim() || "";
      const loop = rowEl.querySelector('[data-field="loop"]')?.checked !== false;
      if (!expression && !animation) continue;
      out.push({ expression, animation, loop });
    }
    return out;
  }

  function fillSpineExpressionRowsFromItem(item) {
    const rows = Object.entries(item?.expressions || {}).map(([expression, cfg]) => ({
      expression,
      animation: cfg?.animation || "",
      loop: cfg?.loop !== false,
    }));
    if (!rows.length && expressions.length) {
      renderSpineExpressionRows(expressions.map((expr) => ({
        expression: expr,
        animation: "",
        loop: true,
      })));
      return;
    }
    renderSpineExpressionRows(rows);
  }

  function imageNameOptionsHtml(selected) {
    const names = (resources.images || []).map((img) => img.name);
    if (!names.length) {
      return `<option value="">${escapeHtml(t("messages.noImagesForBgLayer"))}</option>`;
    }
    const sel = String(selected || "").trim();
    return names
      .map(
        (name) =>
          `<option value="${escapeHtml(name)}"${name === sel ? " selected" : ""}>${escapeHtml(name)}</option>`,
      )
      .join("");
  }

  function readBgGroupLayers() {
    if (!els.bgGroupLayerRows) return [];
    const out = [];
    for (const rowEl of els.bgGroupLayerRows.querySelectorAll(".rp-bg-layer-row")) {
      const id = rowEl.querySelector('[data-field="id"]')?.value?.trim() || "";
      const assetName = rowEl.querySelector('[data-field="assetName"]')?.value?.trim() || "";
      const z = Number(rowEl.querySelector('[data-field="z"]')?.value);
      const depth = Number(rowEl.querySelector('[data-field="depth"]')?.value);
      if (!id && !assetName) continue;
      out.push({
        id,
        assetName,
        z: Number.isFinite(z) ? z : out.length,
        depth: Number.isFinite(depth) ? depth : 1,
      });
    }
    return out;
  }

  function renderBgGroupLayerRows(rows) {
    if (!els.bgGroupLayerRows) return;
    const list =
      Array.isArray(rows) && rows.length
        ? rows
        : [{ id: "far", assetName: "", z: 0, depth: 0.3 }];
    els.bgGroupLayerRows.innerHTML = list
      .map((row, index) => {
        const id = escapeHtml(row.id || `layer_${index + 1}`);
        const z = Number.isFinite(Number(row.z)) ? Number(row.z) : index;
        const depth = Number.isFinite(Number(row.depth)) ? Number(row.depth) : 1;
        return `<div class="rp-bg-layer-row" data-index="${index}">
          <input type="text" data-field="id" value="${id}" autocomplete="off">
          <select data-field="assetName">${imageNameOptionsHtml(row.assetName)}</select>
          <input type="number" data-field="z" step="1" value="${z}">
          <input type="number" data-field="depth" step="0.05" min="0" max="5" value="${depth}">
          <button type="button" class="rp-btn rp-btn-ghost rp-spine-expr-remove" data-action="remove-bg-layer" title="${escapeHtml(t("form.removeBgLayer"))}">×</button>
        </div>`;
      })
      .join("");
  }

  function resetBgGroupEditor() {
    editingBgGroupId = null;
    renderBgGroupLayerRows([{ id: "far", assetName: "", z: 0, depth: 0.3 }]);
  }

  function loadBgGroupIntoForm(item) {
    if (!item) return;
    editingBgGroupId = item.id;
    els.inputName.value = item.name || "";
    renderBgGroupLayerRows(
      (item.layers || []).map((layer, i) => ({
        id: layer.id || `layer_${i + 1}`,
        assetName: layer.assetName || "",
        z: layer.z,
        depth: layer.depth,
      })),
    );
    setStatus(t("messages.bgGroupEditHint"), "ok");
  }

  function updateUploadForm() {
    const isSprite = activeTab === "sprite";
    const isSpine = activeTab === "spine";
    const isDragonBones = activeTab === "dragonBones";
    const isSkeletal = isSpine || isDragonBones;
    const isVideo = activeTab === "video";
    const isBgGroup = activeTab === "bgGroup";

    els.fieldName.hidden = isSprite || isSkeletal;
    els.fieldCharacter.hidden = !isSprite && !isSkeletal;
    els.fieldExpression.hidden = !isSprite;
    if (els.fieldDefaultAnimation) els.fieldDefaultAnimation.hidden = !isSkeletal;
    if (els.fieldSpineExpressions) els.fieldSpineExpressions.hidden = !isSkeletal;
    if (els.spineLicenseNote) els.spineLicenseNote.hidden = !isSpine;
    const uploadBtn = document.getElementById("btn-upload");
    if (uploadBtn) uploadBtn.hidden = false;
    if (els.fieldVideoLoop) els.fieldVideoLoop.hidden = !isVideo;
    if (els.fieldFile) els.fieldFile.hidden = isBgGroup;
    if (els.fieldBgGroupLayers) els.fieldBgGroupLayers.hidden = !isBgGroup;

    els.inputName.required = !isSprite && !isSkeletal;
    els.inputCharacter.required = isSprite || isSkeletal;
    els.inputExpression.required = isSprite;
    if (els.inputDefaultAnimation) els.inputDefaultAnimation.required = false;
    els.inputFile.required = isBgGroup ? false : isSkeletal ? false : true;
    els.inputFile.multiple = isSkeletal;

    if (!isSprite && !isSkeletal) {
      els.fieldNameLabel.textContent = t(`tabsMeta.${activeTab}.nameLabel`);
      els.inputName.placeholder = t(`tabsMeta.${activeTab}.namePlaceholder`);
    }

    if (els.fieldFileLabel && !isBgGroup) {
      els.fieldFileLabel.textContent = t(`tabsMeta.${activeTab}.fileLabel`);
    }
    if (!isBgGroup) {
      els.inputFile.accept = TAB_ACCEPT[activeTab] || TAB_ACCEPT.image;
    }

    const exprLabel = els.fieldSpineExpressions?.querySelector(".rp-field-label");
    if (exprLabel) {
      exprLabel.textContent = isDragonBones
        ? t("form.dragonBonesExpressions") || t("form.spineExpressions")
        : t("form.spineExpressions");
    }

    if (els.btnUpload) {
      els.btnUpload.textContent = isBgGroup ? t("form.saveBgGroup") : t("form.upload");
    }

    if (isSkeletal) {
      renderSpineExpressionRows();
    }
    if (isBgGroup) {
      if (!els.bgGroupLayerRows?.children?.length) resetBgGroupEditor();
      else renderBgGroupLayerRows(readBgGroupLayers());
    } else {
      editingBgGroupId = null;
    }

    if (els.hint) {
      const compileHint = isBgGroup ? t("hintBgGroupSave") : t("hintCompile");
      els.hint.innerHTML = `${t(`tabsMeta.${activeTab}.hint`)} ${compileHint}`;
    }
  }

  function getCollapsedGroups() {
    if (!collapsedGroupsByTab[activeTab]) collapsedGroupsByTab[activeTab] = new Set();
    return collapsedGroupsByTab[activeTab];
  }

  function isGroupCollapsed(groupId) {
    return getCollapsedGroups().has(groupId);
  }

  function toggleGroupCollapsed(groupId) {
    const set = getCollapsedGroups();
    if (set.has(groupId)) set.delete(groupId);
    else set.add(groupId);
  }

  function getTabGroups() {
    return ResourceCore.getResourceGroups(resources, activeTab);
  }

  function getTabItems() {
    return ResourceCore.getRegistryItemsForTab(resources, activeTab);
  }

  async function persistResources(nextRegistry, statusMsg, statusKind) {
    if (!(await ProjectLoader.isServerMode())) {
      alert(t("messages.needServerUpload"));
      return false;
    }
    if (!game?.folder) {
      alert(t("messages.noFolder"));
      return false;
    }
    try {
      const result = await ProjectLoader.saveResources(game.folder, nextRegistry);
      resources = ResourceCore.normalizeRegistry(result?.resources || nextRegistry);
      renderList();
      if (statusMsg) setStatus(statusMsg, statusKind || "ok");
      return true;
    } catch (err) {
      setStatus(err.message || t("messages.saveGroupsFailed"), "err");
      return false;
    }
  }

  function buildGroupSelectOptions(groups, selectedId, { includeRoot = true } = {}) {
    const tree = ResourceCore.buildResourceGroupTree(groups);
    let html = "";
    if (includeRoot) {
      html += `<option value="">${escapeHtml(t("ungrouped"))}</option>`;
    }
    for (const { group, depth } of tree) {
      const prefix = depth ? `${"　".repeat(depth)}└ ` : "";
      const sel = group.id === selectedId ? " selected" : "";
      html += `<option value="${escapeHtml(group.id)}"${sel}>${escapeHtml(prefix + group.name)}</option>`;
    }
    return html;
  }

  function syncUploadGroupSelect() {
    if (!els.uploadGroupSelect) return;
    const groups = getTabGroups();
    els.uploadGroupSelect.innerHTML = buildGroupSelectOptions(groups, uploadTargetGroupId);
    els.uploadGroupSelect.value = uploadTargetGroupId || "";
  }

  function buildResourceCardHtml(item) {
    const url = assetUrl(item.file);
    let preview = "";
    let title = "";
    let meta = escapeHtml(item.file || "");

    if (activeTab === "image") {
      title = escapeHtml(item.name);
      preview = `<img src="${escapeHtml(url)}" alt="">`;
    } else if (activeTab === "bgGroup") {
      title = escapeHtml(item.name);
      const planes = (item.layers || [])
        .map((layer) => `${layer.id}→${layer.assetName}`)
        .join(" · ");
      meta = escapeHtml(t("bgGroupCard.layers", { count: (item.layers || []).length }));
      preview = `<div class="rp-bg-group-badge">BG GROUP</div><div class="rp-bg-group-planes">${escapeHtml(planes || "—")}</div>`;
    } else if (activeTab === "video") {
      title = escapeHtml(item.name);
      const loopLabel = item.loop ? ` · ${escapeHtml(t("videoLoop"))}` : "";
      meta = escapeHtml(item.file) + loopLabel;
      preview = `<video preload="metadata" src="${escapeHtml(url)}" style="width:100%;height:100%;background:#000;"></video>`;
    } else if (activeTab === "sprite") {
      title = `${escapeHtml(item.character)} · ${escapeHtml(item.expression)}`;
      preview = `<img src="${escapeHtml(url)}" alt="">`;
    } else if (activeTab === "dragonBones") {
      title = escapeHtml(item.character || item.name || "—");
      const exprCount = Object.keys(item.expressions || {}).length;
      meta = `${escapeHtml(item.skeleton || "")}<br>${escapeHtml(item.textureJson || "")}<br>${escapeHtml(t("spineCard.expressions", { count: exprCount }))}`;
      preview = `<div class="rp-spine-card-icon">DragonBones</div>`;
    } else if (activeTab === "spine") {
      title = escapeHtml(item.character);
      const exprCount = Object.keys(item.expressions || {}).length;
      meta = `${escapeHtml(item.skeleton)}<br>${escapeHtml(item.atlas)}<br>${escapeHtml(t("spineCard.expressions", { count: exprCount }))}`;
      preview = `<div class="rp-spine-card-icon">Spine 3.8</div>`;
    } else {
      title = escapeHtml(item.name);
      preview = `<audio controls preload="none" src="${escapeHtml(url)}"></audio>`;
    }

    const previewClass =
      activeTab === "sprite"
        ? "rp-card-preview rp-card-preview--sprite"
        : activeTab === "spine" || activeTab === "dragonBones"
          ? "rp-card-preview rp-card-preview--spine"
          : activeTab === "bgGroup"
            ? "rp-card-preview rp-card-preview--bg-group"
            : "rp-card-preview";

    const editBtn =
      activeTab === "spine" || activeTab === "dragonBones"
        ? `<button type="button" class="rp-btn" data-action="edit-spine">${escapeHtml(
            activeTab === "dragonBones" ? t("editDragonBones") || t("editSpine") : t("editSpine"),
          )}</button>`
        : activeTab === "bgGroup"
          ? `<button type="button" class="rp-btn" data-action="edit-bg-group">${escapeHtml(t("editBgGroup"))}</button>`
          : "";

    const groups = getTabGroups();
    const moveSelect = groups.length
      ? `<label class="rp-card-move"><span>${escapeHtml(t("moveToGroup"))}</span><select data-action="move-to-group">${buildGroupSelectOptions(groups, item.groupId || "")}</select></label>`
      : "";

    return `<article class="rp-card" data-id="${escapeHtml(item.id)}"${
      activeTab === "spine" || activeTab === "dragonBones"
        ? ` data-character="${escapeHtml(item.character)}"`
        : ""
    }>
      <div class="${previewClass}">${preview}</div>
      <div class="rp-card-body">
        <div class="rp-card-title">${title}</div>
        <div class="rp-card-meta">${meta}</div>
        <div class="rp-card-actions">
          ${moveSelect}
          ${editBtn}
          <button type="button" class="rp-btn rp-btn-danger" data-action="delete">${escapeHtml(t("delete"))}</button>
        </div>
      </div>
    </article>`;
  }

  function buildFolderSectionHtml(group, depth, items) {
    const collapsed = isGroupCollapsed(group.id);
    const indent = depth * 16;
    const groupItems = items.filter((item) => (item.groupId || "") === group.id);
    const cards = groupItems.map((item) => buildResourceCardHtml(item)).join("");
    const bodyClass = collapsed ? "rp-folder-body is-collapsed" : "rp-folder-body";
    const toggleLabel = collapsed ? "▸" : "▾";

    return `<section class="rp-folder" data-group-id="${escapeHtml(group.id)}">
      <div class="rp-folder-head" style="padding-left:${indent}px">
        <button type="button" class="rp-folder-toggle" data-action="toggle-folder" aria-expanded="${collapsed ? "false" : "true"}">${toggleLabel}</button>
        <span class="rp-folder-icon" aria-hidden="true"></span>
        <span class="rp-folder-name">${escapeHtml(group.name)}</span>
        <span class="rp-folder-count">${escapeHtml(t("groupItemCount", { count: groupItems.length }))}</span>
        <div class="rp-folder-actions">
          <button type="button" class="rp-btn rp-btn-ghost rp-btn-xs" data-action="new-subgroup">${escapeHtml(t("newSubGroup"))}</button>
          <button type="button" class="rp-btn rp-btn-ghost rp-btn-xs" data-action="rename-group">${escapeHtml(t("renameGroup"))}</button>
          <button type="button" class="rp-btn rp-btn-ghost rp-btn-xs rp-btn-danger" data-action="delete-group">${escapeHtml(t("deleteGroup"))}</button>
        </div>
      </div>
      <div class="${bodyClass}">
        ${cards ? `<div class="rp-grid">${cards}</div>` : `<div class="rp-folder-empty">${escapeHtml(t("groupEmpty"))}</div>`}
      </div>
    </section>`;
  }

  function renderList() {
    syncUploadGroupSelect();

    const items = getTabItems();
    const groups = getTabGroups();
    const tree = ResourceCore.buildResourceGroupTree(groups);
    const ungrouped = items.filter((item) => !(item.groupId || ""));

    if (!items.length && !groups.length) {
      els.listHost.innerHTML = `<div class="rp-empty">${escapeHtml(t(`empty.${activeTab}`))}</div>`;
      return;
    }

    const parts = [];
    for (const { group, depth } of tree) {
      parts.push(buildFolderSectionHtml(group, depth, items));
    }

    if (ungrouped.length) {
      const cards = ungrouped.map((item) => buildResourceCardHtml(item)).join("");
      parts.push(`<section class="rp-folder rp-folder--ungrouped">
        <div class="rp-folder-head">
          <span class="rp-folder-name">${escapeHtml(t("ungrouped"))}</span>
          <span class="rp-folder-count">${escapeHtml(t("groupItemCount", { count: ungrouped.length }))}</span>
        </div>
        <div class="rp-folder-body"><div class="rp-grid">${cards}</div></div>
      </section>`);
    } else if (!groups.length && items.length) {
      parts.push(`<div class="rp-grid">${items.map((item) => buildResourceCardHtml(item)).join("")}</div>`);
    }

    els.listHost.innerHTML = parts.join("");
    if (pendingResourceId) {
      const card = els.listHost.querySelector(`.rp-card[data-id="${CSS.escape(pendingResourceId)}"]`);
      if (card) {
        card.classList.add("is-highlighted");
        card.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
      pendingResourceId = null;
    }
  }

  async function handleNewGroup(parentId) {
    const name = prompt(t("promptNewGroupName"));
    if (name == null) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setStatus(t("messages.groupNameRequired"), "err");
      return;
    }
    try {
      const { registry, group } = ResourceCore.addResourceGroup(resources, activeTab, {
        name: trimmed,
        parentId: parentId || "",
      });
      await persistResources(registry, t("messages.groupCreated", { name: group.name }), "ok");
    } catch (err) {
      setStatus(err.message || t("messages.saveGroupsFailed"), "err");
    }
  }

  async function handleRenameGroup(groupId) {
    const groups = getTabGroups();
    const group = groups.find((g) => g.id === groupId);
    if (!group) return;
    const name = prompt(t("promptRenameGroupName"), group.name);
    if (name == null) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setStatus(t("messages.groupNameRequired"), "err");
      return;
    }
    try {
      const registry = ResourceCore.renameResourceGroup(resources, activeTab, groupId, trimmed);
      await persistResources(registry, t("messages.groupRenamed", { name: trimmed }), "ok");
    } catch (err) {
      setStatus(err.message || t("messages.saveGroupsFailed"), "err");
    }
  }

  async function handleDeleteGroup(groupId) {
    if (!confirm(t("messages.deleteGroupConfirm"))) return;
    try {
      const registry = ResourceCore.deleteResourceGroup(resources, activeTab, groupId);
      getCollapsedGroups().delete(groupId);
      await persistResources(registry, t("messages.groupDeleted"), "ok");
    } catch (err) {
      setStatus(err.message || t("messages.saveGroupsFailed"), "err");
    }
  }

  async function handleMoveItem(itemId, groupId) {
    const nextGroupId = groupId || "";
    const item = getTabItems().find((row) => row.id === itemId);
    if (item && (item.groupId || "") === nextGroupId) return;
    try {
      const registry = ResourceCore.setResourceItemGroupId(resources, activeTab, itemId, nextGroupId);
      await persistResources(registry, t("messages.itemMoved"), "ok");
    } catch (err) {
      setStatus(err.message || t("messages.saveGroupsFailed"), "err");
    }
  }

  function highlightResourceCard(id) {
    if (!id) return;
    requestAnimationFrame(() => {
      const card = els.listHost.querySelector(`.rp-card[data-id="${CSS.escape(id)}"]`);
      if (!card) return;
        card.classList.add("is-highlighted");
      card.scrollIntoView({ block: "center", behavior: "smooth" });
    });
  }


  function applySkeletalBackendUi() {
    const isSpine = skeletalBackend === "spine";
    document.querySelectorAll('.rp-tab[data-tab="spine"]').forEach((el) => {
      el.hidden = !isSpine;
    });
    document.querySelectorAll('.rp-tab[data-tab="dragonBones"]').forEach((el) => {
      el.hidden = isSpine;
    });
    const radioDb = document.getElementById("skel-backend-db");
    const radioSpine = document.getElementById("skel-backend-spine");
    if (radioDb) radioDb.checked = !isSpine;
    if (radioSpine) radioSpine.checked = isSpine;
    if (activeTab === "spine" && !isSpine) setActiveTab("dragonBones");
    if (activeTab === "dragonBones" && isSpine) setActiveTab("spine");
  }

  async function saveSkeletalBackend(next) {
    const value =
      typeof SkeletalBackend !== "undefined"
        ? SkeletalBackend.normalizeSkeletalBackend(next)
        : next === "spine"
          ? "spine"
          : "dragonBones";
    if (!(await ProjectLoader.isServerMode())) {
      alert(t("skeletal.needServer") || "请通过 start.bat 启动后再切换骨骼后端。");
      applySkeletalBackendUi();
      return;
    }
    try {
      const res = await fetch("/api/project/skeletal-backend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ folder: game.folder, skeletalBackend: value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) throw new Error(data.error || res.statusText);
      skeletalBackend = data.skeletalBackend || value;
      applySkeletalBackendUi();
      updateUploadForm();
      renderList();
    } catch (e) {
      alert((t("skeletal.saveFailed") || "保存失败：") + (e.message || e));
      applySkeletalBackendUi();
    }
  }

  function setActiveTab(tab) {
    activeTab = tab;
    uploadTargetGroupId = "";
    els.tabBar.querySelectorAll(".rp-tab").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.tab === tab);
    });
    els.uploadForm.reset();
    if (tab === "bgGroup") resetBgGroupEditor();
    else editingBgGroupId = null;
    updateUploadForm();
    renderList();
  }

  function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const raw = String(reader.result || "");
        const comma = raw.indexOf(",");
        resolve(comma >= 0 ? raw.slice(comma + 1) : raw);
      };
      reader.onerror = () => reject(new Error(t("messages.readFileFailed")));
      reader.readAsDataURL(file);
    });
  }

  async function handleSaveBgGroup(e) {
    e.preventDefault();
    if (!(await ProjectLoader.isServerMode())) {
      alert(t("messages.needServerUpload"));
      return;
    }
    if (!game?.folder) {
      alert(t("messages.noFolder"));
      return;
    }

    const name = els.inputName.value.trim();
    if (!name) {
      setStatus(t("messages.fillDisplayName"), "err");
      return;
    }
    const layers = readBgGroupLayers().filter((layer) => layer.id && layer.assetName);
    if (!layers.length) {
      setStatus(t("messages.bgGroupNeedLayers"), "err");
      return;
    }
    for (const layer of layers) {
      if (!(resources.images || []).some((img) => img.name === layer.assetName)) {
        setStatus(t("messages.bgGroupUnknownImage", { name: layer.assetName }), "err");
        return;
      }
    }

    setStatus(t("messages.savingBgGroup"));
    try {
      const draft = {
        id: editingBgGroupId || undefined,
        name,
        layers,
      };
      const { registry } = ResourceCore.upsertBackgroundGroup(resources, draft);
      let nextRegistry = registry;
      const result = await ProjectLoader.saveResources(game.folder, nextRegistry);
      resources = ResourceCore.normalizeRegistry(result?.resources || nextRegistry);
      const saved = (resources.backgroundGroups || []).find((g) => g.name === name);
      if (uploadTargetGroupId && saved?.id) {
        nextRegistry = ResourceCore.setResourceItemGroupId(resources, "bgGroup", saved.id, uploadTargetGroupId);
        const grouped = await ProjectLoader.saveResources(game.folder, nextRegistry);
        resources = ResourceCore.normalizeRegistry(grouped?.resources || nextRegistry);
      }
      pendingResourceId = saved?.id || null;
      els.uploadForm.reset();
      resetBgGroupEditor();
      updateUploadForm();
      renderList();
      setStatus(t("messages.bgGroupSaved"), "ok");
    } catch (err) {
      setStatus(err.message || t("messages.saveBgGroupFailed"), "err");
    }
  }

  async function handleUpload(e) {
    e.preventDefault();
    if (activeTab === "bgGroup") {
      return handleSaveBgGroup(e);
    }
    if (!(await ProjectLoader.isServerMode())) {
      alert(t("messages.needServerUpload"));
      return;
    }
    if (!game?.folder) {
      alert(t("messages.noFolder"));
      return;
    }

    const file = els.inputFile.files?.[0];
    const isSkeletalUpload = activeTab === "spine" || activeTab === "dragonBones";
    if (!isSkeletalUpload && !file) {
      setStatus(t("messages.selectFile"), "err");
      return;
    }
    if (isSkeletalUpload && !file && !els.inputFile.files?.length) {
      const character = els.inputCharacter.value.trim();
      const list =
        activeTab === "spine"
          ? resources.spineCharacters || []
          : resources.dragonBonesCharacters || [];
      const existing = list.find((item) => item.character === character);
      if (!existing) {
        setStatus(
          t(activeTab === "spine" ? "messages.selectSpineFiles" : "messages.selectDragonBonesFiles"),
          "err",
        );
        return;
      }
    }

    const payload = {
      folder: game.folder,
      kind: activeTab,
    };

    if (isSkeletalUpload) {
      payload.character = els.inputCharacter.value.trim();
      payload.defaultAnimation = els.inputDefaultAnimation?.value?.trim() || "";
      payload.expressions = readSpineExpressionRows();
      if (!payload.character) {
        setStatus(t("messages.fillCharacter"), "err");
        return;
      }
      const exprRows = payload.expressions.filter((row) => row.expression && row.animation);
      if (!payload.defaultAnimation && !exprRows.length) {
        setStatus(t("messages.fillSpineMapping"), "err");
        return;
      }
      payload.expressions = exprRows;

      const files = [...(els.inputFile.files || [])];
      if (files.length) {
        payload.files = [];
        for (const entry of files) {
          payload.files.push({
            fileName: entry.name,
            base64: await readFileAsBase64(entry),
          });
        }
      }
    } else {
      if (!file) {
        setStatus(t("messages.selectFile"), "err");
        return;
      }
      payload.fileName = file.name;
      payload.base64 = await readFileAsBase64(file);
    }

    if (activeTab === "sprite") {
      payload.character = els.inputCharacter.value.trim();
      payload.expression = els.inputExpression.value.trim();
      if (!payload.character || !payload.expression) {
        setStatus(t("messages.fillCharacterExpression"), "err");
        return;
      }
    } else if (!isSkeletalUpload) {
      payload.name = els.inputName.value.trim();
      if (!payload.name) {
        setStatus(t("messages.fillDisplayName"), "err");
        return;
      }
      if (activeTab === "video") {
        payload.loop = els.inputVideoLoop?.checked || false;
      }
    }

    setStatus(t("messages.uploading"));
    try {
      const result = await ProjectLoader.uploadResource(payload);
      resources = ResourceCore.normalizeRegistry(result?.resources);
      if (uploadTargetGroupId) {
        let itemId = "";
        if (activeTab === "sprite") {
          const hit = resources.sprites.find(
            (s) => s.character === payload.character && s.expression === payload.expression,
          );
          itemId = hit?.id || "";
        } else if (activeTab === "spine") {
          const hit = (resources.spineCharacters || []).find((s) => s.character === payload.character);
          itemId = hit?.id || "";
        } else if (activeTab === "dragonBones") {
          const hit = (resources.dragonBonesCharacters || []).find(
            (s) => s.character === payload.character,
          );
          itemId = hit?.id || "";
        } else if (activeTab === "bgm" || activeTab === "se" || activeTab === "voice") {
          const hit = resources.audio.find((a) => a.kind === activeTab && a.name === payload.name);
          itemId = hit?.id || "";
        } else if (activeTab === "image") {
          const hit = resources.images.find((img) => img.name === payload.name);
          itemId = hit?.id || "";
        } else if (activeTab === "video") {
          const hit = (resources.videos || []).find((v) => v.name === payload.name);
          itemId = hit?.id || "";
        }
        if (itemId) {
          const grouped = ResourceCore.setResourceItemGroupId(resources, activeTab, itemId, uploadTargetGroupId);
          const saved = await ProjectLoader.saveResources(game.folder, grouped);
          resources = ResourceCore.normalizeRegistry(saved?.resources || grouped);
        }
      }
      els.uploadForm.reset();
      renderList();
      setStatus(t("messages.uploadSuccess"), "ok");
    } catch (err) {
      setStatus(err.message || t("messages.uploadFailed"), "err");
    }
  }

  async function handleDelete(id) {
    const confirmKey =
      activeTab === "bgGroup" ? "messages.deleteBgGroupConfirm" : "messages.deleteConfirm";
    if (!confirm(t(confirmKey))) return;
    if (!(await ProjectLoader.isServerMode())) {
      alert(t("messages.needServerDelete"));
      return;
    }
    try {
      const result = await ProjectLoader.deleteResource({
        folder: game.folder,
        kind: activeTab,
        id,
      });
      resources = ResourceCore.normalizeRegistry(result?.resources);
      if (activeTab === "bgGroup" && editingBgGroupId === id) {
        els.uploadForm.reset();
        resetBgGroupEditor();
        updateUploadForm();
      }
      renderList();
      setStatus(t("messages.deleted"), "ok");
    } catch (err) {
      setStatus(err.message || t("messages.deleteFailed"), "err");
    }
  }

  function bindEvents() {
    document.getElementById("skel-backend-db")?.addEventListener("change", (e) => {
      if (e.target.checked) saveSkeletalBackend("dragonBones");
    });
    document.getElementById("skel-backend-spine")?.addEventListener("change", (e) => {
      if (e.target.checked) saveSkeletalBackend("spine");
    });
    els.tabBar.addEventListener("click", (e) => {
      const btn = e.target.closest(".rp-tab");
      if (!btn) return;
      setActiveTab(btn.dataset.tab);
    });

    els.uploadForm.addEventListener("submit", handleUpload);

    els.btnAddSpineExpr?.addEventListener("click", () => {
      const rows = readSpineExpressionRows();
      rows.push({ expression: "", animation: "", loop: true });
      renderSpineExpressionRows(rows);
    });

    els.btnAddBgLayer?.addEventListener("click", () => {
      const rows = readBgGroupLayers();
      rows.push({
        id: `layer_${rows.length + 1}`,
        assetName: "",
        z: rows.length,
        depth: 1,
      });
      renderBgGroupLayerRows(rows);
    });

    els.bgGroupLayerRows?.addEventListener("click", (e) => {
      const btn = e.target.closest('[data-action="remove-bg-layer"]');
      if (!btn) return;
      const rows = readBgGroupLayers();
      const rowEl = btn.closest(".rp-bg-layer-row");
      const index = Number(rowEl?.dataset?.index);
      if (Number.isFinite(index)) rows.splice(index, 1);
      renderBgGroupLayerRows(rows.length ? rows : [{ id: "far", assetName: "", z: 0, depth: 0.3 }]);
    });

    els.spineExprRows?.addEventListener("click", (e) => {
      const btn = e.target.closest('[data-action="remove-spine-expr"]');
      if (!btn) return;
      const rowEl = btn.closest(".rp-spine-expr-row");
      const rows = readSpineExpressionRows();
      const index = Number(rowEl?.dataset?.index);
      if (Number.isFinite(index)) rows.splice(index, 1);
      else {
        const expr = rowEl?.querySelector('[data-field="expression"]')?.value || "";
        const anim = rowEl?.querySelector('[data-field="animation"]')?.value || "";
        const idx = rows.findIndex((row) => row.expression === expr && row.animation === anim);
        if (idx >= 0) rows.splice(idx, 1);
      }
      renderSpineExpressionRows(rows.length ? rows : [{ expression: "", animation: "", loop: true }]);
    });

    els.listHost.addEventListener("click", (e) => {
      const toggleBtn = e.target.closest('[data-action="toggle-folder"]');
      if (toggleBtn) {
        const folder = toggleBtn.closest(".rp-folder");
        const groupId = folder?.dataset?.groupId;
        if (groupId) {
          toggleGroupCollapsed(groupId);
          renderList();
        }
        return;
      }

      const newSubBtn = e.target.closest('[data-action="new-subgroup"]');
      if (newSubBtn) {
        const groupId = newSubBtn.closest(".rp-folder")?.dataset?.groupId;
        if (groupId) void handleNewGroup(groupId);
        return;
      }

      const renameBtn = e.target.closest('[data-action="rename-group"]');
      if (renameBtn) {
        const groupId = renameBtn.closest(".rp-folder")?.dataset?.groupId;
        if (groupId) void handleRenameGroup(groupId);
        return;
      }

      const deleteGroupBtn = e.target.closest('[data-action="delete-group"]');
      if (deleteGroupBtn) {
        const groupId = deleteGroupBtn.closest(".rp-folder")?.dataset?.groupId;
        if (groupId) void handleDeleteGroup(groupId);
        return;
      }

      const editBgBtn = e.target.closest('[data-action="edit-bg-group"]');
      if (editBgBtn) {
        const card = editBgBtn.closest(".rp-card");
        const id = card?.dataset?.id;
        const item = (resources.backgroundGroups || []).find((row) => row.id === id);
        if (!item) return;
        setActiveTab("bgGroup");
        loadBgGroupIntoForm(item);
        updateUploadForm();
        els.uploadForm.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }

      const editBtn = e.target.closest('[data-action="edit-spine"]');
      if (editBtn) {
        const card = editBtn.closest(".rp-card");
        const id = card?.dataset?.id;
        const isDb = activeTab === "dragonBones";
        const item = isDb
          ? (resources.dragonBonesCharacters || []).find((row) => row.id === id)
          : (resources.spineCharacters || []).find((row) => row.id === id);
        if (!item) return;
        setActiveTab(isDb ? "dragonBones" : "spine");
        els.inputCharacter.value = item.character;
        if (els.inputDefaultAnimation) els.inputDefaultAnimation.value = item.defaultAnimation || "";
        fillSpineExpressionRowsFromItem(item);
        els.inputFile.required = false;
        els.uploadForm.scrollIntoView({ behavior: "smooth", block: "start" });
        setStatus(
          t(isDb ? "messages.dragonBonesEditHint" : "messages.spineEditHint") ||
            t("messages.spineEditHint"),
          "ok",
        );
        return;
      }

      const btn = e.target.closest('[data-action="delete"]');
      if (!btn) return;
      const card = btn.closest(".rp-card");
      const id = card?.dataset?.id;
      if (id) handleDelete(id);
    });

    els.listHost.addEventListener("change", (e) => {
      const select = e.target.closest('[data-action="move-to-group"]');
      if (!select) return;
      const card = select.closest(".rp-card");
      const id = card?.dataset?.id;
      if (!id) return;
      void handleMoveItem(id, select.value);
    });

    els.btnNewGroup?.addEventListener("click", () => {
      void handleNewGroup("");
    });

    els.uploadGroupSelect?.addEventListener("change", () => {
      uploadTargetGroupId = els.uploadGroupSelect.value || "";
    });
  }

  function showGameNotFound() {
    document.querySelector(".rp-main").innerHTML =
      `<p style="color:#8a9aaa;padding:20px">${t("messages.gameNotFound")}</p>`;
  }

  async function init() {
    bindLocaleSync();

    game = GameStore.resolveGame(params.get("game"));
    if (!game) {
      applyResourcesLabels();
      showGameNotFound();
      return;
    }

    const q = `?game=${encodeURIComponent(game.id)}`;
    els.btnBack.href = `game-hub.html${q}`;
    if (typeof WritingReturn !== "undefined") {
      WritingReturn.bindModuleBackButton(els.btnBack, game.id);
    }

    await loadResources();
    await loadProjectMeta();
    fillDatalists();
    bindEvents();
    applyResourcesLabels();
    applySkeletalBackendUi();
    const tabParam = params.get("tab");
    const validTabs = ["sprite", "spine", "dragonBones", "image", "bgGroup", "video", "bgm", "se", "voice"];
    pendingResourceId = params.get("resource") || null;
    if (validTabs.includes(tabParam)) {
      setActiveTab(tabParam);
    } else {
      setActiveTab("image");
    }
  }

  init();
})();
