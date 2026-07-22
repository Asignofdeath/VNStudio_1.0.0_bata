(function () {
  "use strict";

  const params = new URLSearchParams(location.search);
  let game = null;
  let resources = ResourceCore.defaultRegistry();
  let activeTab = "image";
  let characters = [];
  let expressions = [];
  let pendingResourceId = null;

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
    fieldFileLabel: document.querySelector("#field-file > span"),
    characterList: document.getElementById("character-list"),
    expressionList: document.getElementById("expression-list"),
    listHost: document.getElementById("list-host"),
    statusLine: document.getElementById("status-line"),
  };

  const TAB_ACCEPT = {
    sprite: "image/png,image/jpeg,image/webp,image/gif",
    spine: ".json,.skel,.atlas,.png,.jpg,.jpeg,.webp",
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
    if (!game?.folder) return;
    try {
      const res = await fetch(`${GameStore.gameRoot(game)}/project.json`);
      if (!res.ok) return;
      const proj = await res.json();
      characters = Array.isArray(proj.characters) ? proj.characters : [];
      expressions = Array.isArray(proj.expressions) ? proj.expressions : [];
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

  function updateUploadForm() {
    const isSprite = activeTab === "sprite";
    const isSpine = activeTab === "spine";
    const isVideo = activeTab === "video";

    els.fieldName.hidden = isSprite || isSpine;
    els.fieldCharacter.hidden = !isSprite && !isSpine;
    els.fieldExpression.hidden = !isSprite;
    if (els.fieldDefaultAnimation) els.fieldDefaultAnimation.hidden = !isSpine;
    if (els.fieldSpineExpressions) els.fieldSpineExpressions.hidden = !isSpine;
    if (els.spineLicenseNote) els.spineLicenseNote.hidden = !isSpine;
    if (els.fieldVideoLoop) els.fieldVideoLoop.hidden = !isVideo;

    els.inputName.required = !isSprite && !isSpine;
    els.inputCharacter.required = isSprite || isSpine;
    els.inputExpression.required = isSprite;
    if (els.inputDefaultAnimation) els.inputDefaultAnimation.required = false;
    els.inputFile.required = isSpine ? false : true;
    els.inputFile.multiple = isSpine;

    if (!isSprite && !isSpine) {
      els.fieldNameLabel.textContent = t(`tabsMeta.${activeTab}.nameLabel`);
      els.inputName.placeholder = t(`tabsMeta.${activeTab}.namePlaceholder`);
    }

    if (els.fieldFileLabel) {
      els.fieldFileLabel.textContent = t(`tabsMeta.${activeTab}.fileLabel`);
    }
    els.inputFile.accept = TAB_ACCEPT[activeTab] || TAB_ACCEPT.image;

    if (isSpine) {
      renderSpineExpressionRows();
    }

    if (els.hint) {
      els.hint.innerHTML = `${t(`tabsMeta.${activeTab}.hint`)} ${t("hintCompile")}`;
    }
  }

  function renderList() {
    let items = [];

    if (activeTab === "sprite") {
      items = resources.sprites;
    } else if (activeTab === "spine") {
      items = resources.spineCharacters || [];
    } else if (activeTab === "image") {
      items = resources.images;
    } else if (activeTab === "video") {
      items = resources.videos || [];
    } else if (activeTab === "bgm") {
      items = resources.audio.filter((a) => a.kind === "bgm");
    } else if (activeTab === "se") {
      items = resources.audio.filter((a) => a.kind === "se");
    } else if (activeTab === "voice") {
      items = resources.audio.filter((a) => a.kind === "voice");
    }

    if (!items.length) {
      els.listHost.innerHTML = `<div class="rp-empty">${escapeHtml(t(`empty.${activeTab}`))}</div>`;
      return;
    }

    const deleteLabel = escapeHtml(t("delete"));
    const cards = items
      .map((item) => {
        const url = assetUrl(item.file);
        let preview = "";
        let title = "";
        let meta = escapeHtml(item.file);

        if (activeTab === "image") {
          title = escapeHtml(item.name);
          preview = `<img src="${escapeHtml(url)}" alt="">`;
        } else if (activeTab === "video") {
          title = escapeHtml(item.name);
          const loopLabel = item.loop ? ` · ${escapeHtml(t("videoLoop"))}` : "";
          meta = escapeHtml(item.file) + loopLabel;
          preview = `<video preload="metadata" src="${escapeHtml(url)}" style="width:100%;height:100%;background:#000;"></video>`;
        } else if (activeTab === "sprite") {
          title = `${escapeHtml(item.character)} · ${escapeHtml(item.expression)}`;
          preview = `<img src="${escapeHtml(url)}" alt="">`;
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
            : activeTab === "spine"
              ? "rp-card-preview rp-card-preview--spine"
              : "rp-card-preview";

        const editBtn = activeTab === "spine"
          ? `<button type="button" class="rp-btn" data-action="edit-spine">${escapeHtml(t("editSpine"))}</button>`
          : "";

        return `<article class="rp-card" data-id="${escapeHtml(item.id)}"${activeTab === "spine" ? ` data-character="${escapeHtml(item.character)}"` : ""}>
          <div class="${previewClass}">${preview}</div>
          <div class="rp-card-body">
            <div class="rp-card-title">${title}</div>
            <div class="rp-card-meta">${meta}</div>
            <div class="rp-card-actions">
              ${editBtn}
              <button type="button" class="rp-btn rp-btn-danger" data-action="delete">${deleteLabel}</button>
            </div>
          </div>
        </article>`;
      })
      .join("");

    els.listHost.innerHTML = `<div class="rp-grid">${cards}</div>`;
    if (pendingResourceId) {
      highlightResourceCard(pendingResourceId);
      pendingResourceId = null;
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

  function setActiveTab(tab) {
    activeTab = tab;
    els.tabBar.querySelectorAll(".rp-tab").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.tab === tab);
    });
    els.uploadForm.reset();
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

  async function handleUpload(e) {
    e.preventDefault();
    if (!(await ProjectLoader.isServerMode())) {
      alert(t("messages.needServerUpload"));
      return;
    }
    if (!game?.folder) {
      alert(t("messages.noFolder"));
      return;
    }

    const file = els.inputFile.files?.[0];
    if (activeTab !== "spine" && !file) {
      setStatus(t("messages.selectFile"), "err");
      return;
    }
    if (activeTab === "spine" && !file && !els.inputFile.files?.length) {
      const character = els.inputCharacter.value.trim();
      const existing = (resources.spineCharacters || []).find((item) => item.character === character);
      if (!existing) {
        setStatus(t("messages.selectSpineFiles"), "err");
        return;
      }
    }

    const payload = {
      folder: game.folder,
      kind: activeTab,
    };

    if (activeTab === "spine") {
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
    } else {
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
      els.uploadForm.reset();
      renderList();
      setStatus(t("messages.uploadSuccess"), "ok");
    } catch (err) {
      setStatus(err.message || t("messages.uploadFailed"), "err");
    }
  }

  async function handleDelete(id) {
    if (!confirm(t("messages.deleteConfirm"))) return;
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
      renderList();
      setStatus(t("messages.deleted"), "ok");
    } catch (err) {
      setStatus(err.message || t("messages.deleteFailed"), "err");
    }
  }

  function bindEvents() {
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
      const editBtn = e.target.closest('[data-action="edit-spine"]');
      if (editBtn) {
        const card = editBtn.closest(".rp-card");
        const id = card?.dataset?.id;
        const item = (resources.spineCharacters || []).find((row) => row.id === id);
        if (!item) return;
        setActiveTab("spine");
        els.inputCharacter.value = item.character;
        if (els.inputDefaultAnimation) els.inputDefaultAnimation.value = item.defaultAnimation || "";
        fillSpineExpressionRowsFromItem(item);
        els.inputFile.required = false;
        els.uploadForm.scrollIntoView({ behavior: "smooth", block: "start" });
        setStatus(t("messages.spineEditHint"), "ok");
        return;
      }

      const btn = e.target.closest('[data-action="delete"]');
      if (!btn) return;
      const card = btn.closest(".rp-card");
      const id = card?.dataset?.id;
      if (id) handleDelete(id);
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

    await loadProjectMeta();
    await loadResources();
    fillDatalists();
    bindEvents();
    applyResourcesLabels();
    const tabParam = params.get("tab");
    const validTabs = ["sprite", "spine", "image", "video", "bgm", "se"];
    pendingResourceId = params.get("resource") || null;
    if (validTabs.includes(tabParam)) {
      setActiveTab(tabParam);
    } else {
      setActiveTab("image");
    }
  }

  init();
})();
