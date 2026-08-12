/**
 * 界面 WYSIWYG 预览 — 动画编辑器 / UI 编辑器共用
 */
(function (global) {
  "use strict";

  const PREVIEW_CSS_GAME = "GameProject/_template/css/game.css";
  const PREVIEW_CSS_TITLE = "GameProject/_template/css/style.css";
  const PREVIEW_W = typeof UICore !== "undefined" ? UICore.CANVAS_W : 1920;
  const PREVIEW_H = typeof UICore !== "undefined" ? UICore.CANVAS_H : 1080;
  const MOTION_PROPS = ["position", "left", "top", "width", "height", "opacity", "transform"];

  function previewBaseHref() {
    try {
      if (typeof location !== "undefined" && location.href) {
        return new URL("./", location.href).href;
      }
    } catch {
      /* ignore */
    }
    return "";
  }

  function toAbsoluteAssetUrl(url) {
    const raw = String(url || "").trim();
    if (!raw) return "";
    if (/^(https?:|data:|blob:)/i.test(raw)) return raw;
    try {
      if (typeof location !== "undefined" && location.href) {
        return new URL(raw.replace(/^\//, ""), previewBaseHref()).href;
      }
    } catch {
      /* ignore */
    }
    return raw;
  }

  function previewCssForScreen(screenId) {
    const sid = UICore.resolveScreenId(screenId);
    if (
      UICore.screenUsesGameRuntime(sid)
      || UICore.screenUsesSaveRuntime(sid)
      || UICore.screenUsesSettingsRuntime(sid)
      || UICore.screenUsesHistoryRuntime(sid)
    ) {
      return PREVIEW_CSS_GAME;
    }
    return PREVIEW_CSS_TITLE;
  }

  function previewBodyHtml(screenId) {
    const sid = UICore.resolveScreenId(screenId);
    if (UICore.screenUsesGameRuntime(sid)) {
      return `<div id="game-container">
    <div id="scene-shake-host" class="scene-shake-host">
      <div id="scene-stack" class="scene-stack">
        <div id="bg-layer" class="bg-layer">
          <div id="bg-placeholder" class="bg-placeholder"></div>
          <p id="bg-label" class="bg-label">林间小道</p>
        </div>
        <div id="image-layer" class="image-layer"></div>
        <div id="video-layer" class="video-layer"></div>
        <div id="sprite-layer" class="sprite-layer"></div>
        <div id="scene-banner" class="scene-banner">
          <p id="scene-location" class="scene-location">林间小道</p>
          <p id="scene-time" class="scene-time">午后</p>
        </div>
      </div>
    </div>
    <div id="effect-layer" class="effect-layer" hidden></div>
    <div id="dialogue-box" class="dialogue-box ui-component-root"></div>
    <div id="choice-box" class="choice-box ui-component-root" hidden></div>
    <div id="game-hud" class="game-hud ui-component-root"></div>
    <nav class="game-toolbar" aria-hidden="true">
      <button type="button" class="toolbar-btn" disabled>存档</button>
      <button type="button" class="toolbar-btn" disabled>读档</button>
      <button type="button" class="toolbar-btn" disabled>设置</button>
      <button type="button" class="toolbar-btn" disabled>历史</button>
      <button type="button" class="toolbar-btn" disabled>菜单</button>
      <button type="button" class="toolbar-btn" disabled>日志</button>
      <button type="button" class="toolbar-btn" disabled>全屏</button>
    </nav>
  </div>`;
    }
    if (UICore.screenUsesSaveRuntime(sid)) {
      return `<div id="game-container">
    <div id="save-screen" class="save-screen">
      <div id="save-overlay" class="ui-component-root"></div>
      <div id="save-header" class="ui-component-root"></div>
      <div id="save-slot-grid" class="ui-component-root"></div>
      <div id="save-slot-template" class="ui-component-root" aria-hidden="true"></div>
      <div id="save-hint" class="ui-component-root"></div>
      <div id="save-toast" class="ui-component-root" hidden></div>
    </div>
  </div>`;
    }
    if (UICore.screenUsesSettingsRuntime(sid)) {
      return `<div id="game-container">
    <div id="settings-screen" class="settings-screen">
      <div id="settings-overlay" class="ui-component-root"></div>
      <div id="settings-header" class="ui-component-root"></div>
      <div id="settings-body" class="ui-component-root"></div>
    </div>
  </div>`;
    }
    if (UICore.screenUsesHistoryRuntime(sid)) {
      return `<div id="game-container">
    <div id="history-screen" class="history-screen">
      <div id="history-overlay" class="ui-component-root"></div>
      <div id="history-header" class="ui-component-root"></div>
      <div id="history-list" class="ui-component-root"></div>
      <div id="history-entry-template" class="ui-component-root" aria-hidden="true"></div>
    </div>
  </div>`;
    }
    return `<div id="game-container">
    <div id="bg-layer" class="bg-layer">
      <div id="bg-placeholder" class="bg-placeholder"></div>
    </div>
    <div id="image-layer" class="image-layer"></div>
    <div id="title-header" class="title-header ui-component-root"></div>
    <div id="menu-panel" class="menu-panel ui-component-root"></div>
    <div id="title-footer" class="title-footer ui-component-root"></div>
  </div>`;
  }

  function buildPreviewHtml(screenId) {
    const sid = UICore.resolveScreenId(screenId);
    const css = previewCssForScreen(sid);
    const body = previewBodyHtml(sid);
    const gameToolbarPreviewCss = UICore.screenUsesGameRuntime(sid)
      ? `
    .game-toolbar { pointer-events: none; }
    .game-toolbar .toolbar-btn { cursor: default; }`
      : "";
    const historyPreviewCss = UICore.screenUsesHistoryRuntime(sid)
      ? `
    #history-entry-template { visibility: visible !important; pointer-events: none !important; }
    #history-list { overflow: hidden !important; }`
      : "";
    const baseHref = previewBaseHref();
    const baseTag = baseHref ? `<base href="${baseHref}">` : "";
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  ${baseTag}
  <link rel="stylesheet" href="${css}">
  <style>
    html, body, #game-container { width: ${PREVIEW_W}px; height: ${PREVIEW_H}px; overflow: hidden; margin: 0; position: relative; }
    #game-container { background: #0d1117; }${gameToolbarPreviewCss}${historyPreviewCss}
  </style>
</head>
<body>
  ${body}
</body>
</html>`;
  }

  function writePreviewFrame(iframeEl, screenId) {
    if (!iframeEl?.contentDocument) return;
    const doc = iframeEl.contentDocument;
    doc.open();
    doc.write(buildPreviewHtml(screenId));
    doc.close();
  }

  function clearLayerInlineMotion(el) {
    if (!el) return;
    for (const prop of MOTION_PROPS) {
      el.style.removeProperty(prop);
    }
    el.querySelectorAll?.(".ui-sprite__img, .ui-image__img, img").forEach((img) => {
      img.style.removeProperty("object-fit");
      img.style.removeProperty("width");
      img.style.removeProperty("height");
    });
  }

  function applyLayerMotion(el, sampled) {
    // sampled 为画布绝对坐标（相对关键帧需在调用方 compose）
    if (!el || !sampled) return;
    el.style.setProperty("position", "absolute", "important");
    el.style.setProperty("left", `${sampled.x}px`, "important");
    el.style.setProperty("top", `${sampled.y}px`, "important");
    el.style.setProperty("width", `${sampled.w}px`, "important");
    el.style.setProperty("height", `${sampled.h}px`, "important");
    const cssOpacity =
      typeof AnimationCore !== "undefined" && AnimationCore.transparencyToCssOpacity
        ? AnimationCore.transparencyToCssOpacity(sampled.opacity)
        : 1 - sampled.opacity;
    el.style.setProperty("opacity", String(cssOpacity), "important");
    el.style.setProperty("transform", `rotate(${sampled.rotation}deg)`, "important");
    // 单轴改 w/h 时用 fill 拉伸内容，避免 contain 只拉大框、图不动
    el.querySelectorAll(".ui-sprite__img, .ui-image__img, img").forEach((img) => {
      img.style.setProperty("width", "100%", "important");
      img.style.setProperty("height", "100%", "important");
      img.style.setProperty("object-fit", "fill", "important");
    });
  }

  /** 场景镜头：对 #scene-stack 整体施加平移/缩放/旋转 */
  function applySceneCameraMotion(stackEl, sampled) {
    if (!stackEl || !sampled) return;
    if (typeof AnimationCore !== "undefined" && AnimationCore.applySceneCameraPoseToElement) {
      AnimationCore.applySceneCameraPoseToElement(stackEl, sampled);
      return;
    }
    const panX = Number(sampled.panX) || 0;
    const panY = Number(sampled.panY) || 0;
    const zoom = Number(sampled.zoom) || 1;
    const rotation = Number(sampled.rotation) || 0;
    const originX = sampled.originX != null ? Number(sampled.originX) : 50;
    const originY = sampled.originY != null ? Number(sampled.originY) : 50;
    stackEl.style.setProperty("transform-origin", `${originX}% ${originY}%`, "important");
    stackEl.style.setProperty(
      "transform",
      `translate(${panX}px, ${panY}px) scale(${zoom}) rotate(${rotation}deg)`,
      "important",
    );
  }

  function resolveRegistryImage(registry, name) {
    if (!registry || typeof ResourceCore === "undefined") return null;
    return ResourceCore.resolveImage(registry, name);
  }

  function resolveRegistrySprite(registry, character, expression) {
    const ch = String(character || "").trim();
    const ex = String(expression || "").trim();
    const sprites = registry?.sprites || [];
    return sprites.find((s) => s.character === ch && s.expression === ex) || null;
  }

  function getPreviewSprite(registry, ui, screenId) {
    const preview = UICore.getEditorPreview(ui);
    // 仅使用界面编辑器明确选中的预览角色/表情；勿回退资源表首项
    if (preview.character && preview.expression) {
      return {
        character: preview.character,
        expression: preview.expression,
        entry: resolveRegistrySprite(registry, preview.character, preview.expression),
      };
    }
    return { character: "", expression: "", entry: null };
  }

  function applyChoiceSamples(doc, ui, screenId) {
    const choiceBox = doc.getElementById("choice-box");
    if (!choiceBox || choiceBox.hidden) return;

    choiceBox.querySelector(".choice-runtime-list")?.remove();
    const btnLayer = UICore.getInternalLayer(ui, "choice-box", "ch_hit", screenId);
    const btnRect = btnLayer?.rect || { x: 660, y: 400, w: 600, h: 48 };
    const gap = 10;
    const samples = ["左边的小径", "右边的大路", "返回"];
    const list = doc.createElement("div");
    list.className = "choice-runtime-list";
    list.style.cssText = "position:absolute;inset:0;pointer-events:none;z-index:9999;";

    for (const [index, label] of samples.entries()) {
      const btn = doc.createElement("div");
      btn.className = "choice-btn choice-runtime-btn";
      btn.textContent = label;
      btn.style.position = "absolute";
      btn.style.left = `${btnRect.x}px`;
      btn.style.top = `${btnRect.y + index * (btnRect.h + gap)}px`;
      btn.style.width = `${btnRect.w}px`;
      btn.style.height = `${btnRect.h}px`;
      btn.style.pointerEvents = "none";
      list.appendChild(btn);
    }
    choiceBox.appendChild(list);

    for (const role of ["choice-hit", "choice-deco-bg", "choice-deco-label"]) {
      const el = choiceBox.querySelector(`[data-internal-role="${role}"]`);
      if (el) el.style.visibility = "hidden";
    }
  }

  function applySaveTexts(doc, ui, loadMode) {
    const copy = UICore.getSaveRuntimeCopy(ui);
    const titleEl = doc.querySelector('[data-internal-role="save-title"]');
    const hintEl = doc.querySelector('[data-internal-role="save-hint-text"]');
    if (titleEl) titleEl.textContent = loadMode ? copy.titleLoad : copy.titleSave;
    if (hintEl) hintEl.textContent = loadMode ? copy.hintLoad : copy.hintSave;
  }

  function applySaveSamples(doc, ui, screenId) {
    const grid = doc.getElementById("save-slot-grid");
    const template = doc.getElementById("save-slot-template");
    if (!grid || !template) return;

    grid.innerHTML = "";
    const copy = UICore.getSaveRuntimeCopy(ui);
    const emptyLabel =
      UICore.getSaveInternalPreviewText(ui, "save-slot-template", "save-slot-empty") || copy.emptySlot;
    const gridCfg = UICore.getSaveGrid(ui);
    const pageSize = Math.min(gridCfg.cols * gridCfg.rows, 6);
    const samples = [
      { slot: 1, hasData: true, label: "示例章节 · 步骤 3", savedAt: new Date().toISOString() },
      { slot: 2, hasData: true, label: "第二章 · 步骤 8", savedAt: new Date().toISOString() },
      { slot: 3, hasData: false },
      { slot: 4, hasData: false },
    ].slice(0, pageSize);

    for (const item of samples) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "save-runtime-slot";
      btn.style.pointerEvents = "none";
      btn.innerHTML = template.innerHTML;

      const noEl = btn.querySelector('[data-internal-role="save-slot-no"]');
      const labelEl = btn.querySelector('[data-internal-role="save-slot-label"]');
      const timeEl = btn.querySelector('[data-internal-role="save-slot-time"]');
      const emptyEl = btn.querySelector('[data-internal-role="save-slot-empty"]');

      if (noEl) noEl.textContent = `${item.slot} 号`;
      btn.classList.remove("save-runtime-slot--filled", "save-runtime-slot--empty");

      if (item.hasData) {
        btn.classList.add("save-runtime-slot--filled");
        if (labelEl) labelEl.textContent = item.label;
        if (timeEl) {
          timeEl.textContent = new Date(item.savedAt).toLocaleString("zh-CN", {
            month: "numeric",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          });
        }
        if (emptyEl) emptyEl.hidden = true;
      } else {
        btn.classList.add("save-runtime-slot--empty");
        if (labelEl) labelEl.textContent = "";
        if (timeEl) timeEl.textContent = "";
        if (emptyEl) {
          emptyEl.hidden = false;
          emptyEl.textContent = emptyLabel;
        }
      }
      grid.appendChild(btn);
    }

    template.style.visibility = "hidden";
    applySaveTexts(doc, ui, false);
  }

  function applySettingsTexts(doc, ui) {
    const copy = UICore.getSettingsRuntimeCopy(ui);
    const map = {
      "settings-title": copy.title,
      "settings-close-deco-label": copy.closeLabel,
      "settings-bgm-label": copy.bgmLabel,
      "settings-se-label": copy.seLabel,
      "settings-text-speed-label": copy.textSpeedLabel,
    };
    for (const [role, text] of Object.entries(map)) {
      const el = doc.querySelector(`[data-internal-role="${role}"]`);
      if (el) el.textContent = text;
    }
  }

  function applySettingsSamples(doc, ui) {
    const defs = [
      { role: "settings-bgm-control", min: 0, max: 100, value: 80 },
      { role: "settings-se-control", min: 0, max: 100, value: 80 },
      { role: "settings-text-speed-control", min: 1, max: 10, value: 5 },
    ];
    for (const def of defs) {
      const host = doc.querySelector(`[data-internal-role="${def.role}"]`);
      if (!host) continue;
      host.innerHTML = "";
      const input = doc.createElement("input");
      input.type = "range";
      input.className = "settings-runtime-range";
      input.min = String(def.min);
      input.max = String(def.max);
      input.value = String(def.value);
      input.style.pointerEvents = "none";
      host.appendChild(input);
    }
    applySettingsTexts(doc, ui);
  }

  function applyHistorySamples(doc, ui) {
    const list = doc.getElementById("history-list");
    const template = doc.getElementById("history-entry-template");
    if (!list || !template) return;

    const copy = UICore.getHistoryRuntimeCopy(ui);
    const titleEl = doc.querySelector('[data-internal-role="history-title"]');
    if (titleEl) titleEl.textContent = copy.title;

    list.innerHTML = "";
    template.removeAttribute("aria-hidden");
    template.style.setProperty("visibility", "visible", "important");

    const avatarEl = template.querySelector('[data-internal-role="history-entry-avatar"]');
    if (avatarEl) {
      avatarEl.innerHTML = "";
      const placeholder = doc.createElement("span");
      placeholder.className = "history-avatar-placeholder";
      placeholder.textContent = "头像";
      avatarEl.appendChild(placeholder);
    }
  }

  function applySpriteLayers(doc, ui, registry, assetUrl, options = {}) {
    const container = doc.getElementById("sprite-layer");
    if (!container || typeof UICore === "undefined") return;

    const visibleLayerIds = Array.isArray(options.visibleLayerIds)
      ? options.visibleLayerIds
      : null;

    // 保留脚本立绘 .sprite；清掉编辑器用的 .ui-sprite 后重建
    container.querySelectorAll(".ui-sprite").forEach((el) => el.remove());

    for (const layer of UICore.getSpriteLayers(ui)) {
      const layerKey = UICore.spriteLayerLayerId(layer.id);
      // 有显隐白名单时，非列表内立绘不挂载（如对话框 UI 动画勿出立绘）
      if (visibleLayerIds && visibleLayerIds.length && !visibleLayerIds.includes(layerKey)) {
        continue;
      }
      const wrap = doc.createElement("div");
      wrap.className = "ui-sprite";
      wrap.dataset.spriteId = layer.id;
      const character = String(layer.character || "").trim();
      const expression = String(layer.expression || "").trim();
      if (character && expression) {
        wrap.dataset.spriteAsset = UICore.spriteAssetKey(character, expression);
        const entry = resolveRegistrySprite(registry, character, expression);
        if (entry?.file && assetUrl) {
          const img = doc.createElement("img");
          img.className = "ui-sprite__img";
          img.src = toAbsoluteAssetUrl(assetUrl(entry.file));
          img.alt = character;
          wrap.appendChild(img);
        } else {
          const ph = doc.createElement("span");
          ph.className = "ui-sprite__placeholder";
          ph.textContent = layer.name || character;
          wrap.appendChild(ph);
        }
      } else {
        const ph = doc.createElement("span");
        ph.className = "ui-sprite__placeholder";
        ph.textContent = layer.name || layer.id;
        wrap.appendChild(ph);
      }
      container.appendChild(wrap);
    }
  }

  function applyImageLayers(doc, ui, screenId, imageResolver, options = {}) {
    let container = doc.getElementById("image-layer");
    if (!container) return;
    container.innerHTML = "";

    const visibleLayerIds = Array.isArray(options.visibleLayerIds)
      ? options.visibleLayerIds
      : null;

    for (const layer of UICore.getImageLayers(ui, screenId)) {
      const layerKey = UICore.imageLayerLayerId(layer.id);
      if (UICore.isSystemBackgroundImageLayerId?.(layerKey)) continue;
      if (visibleLayerIds && visibleLayerIds.length && !visibleLayerIds.includes(layerKey)) {
        continue;
      }
      const assetName = String(layer.assetName || "").trim();
      if (!assetName) continue;
      const url = imageResolver?.(assetName) || layer.file || "";
      const wrap = doc.createElement("div");
      wrap.className = "ui-image";
      wrap.dataset.imageAsset = assetName;
      wrap.dataset.imageId = layer.id;

      if (url) {
        const img = doc.createElement("img");
        img.className = "ui-image__img";
        img.src = toAbsoluteAssetUrl(url);
        img.alt = assetName;
        wrap.appendChild(img);
      } else {
        const ph = doc.createElement("span");
        ph.className = "ui-image__placeholder";
        ph.textContent = assetName;
        wrap.appendChild(ph);
      }
      container.appendChild(wrap);
    }
  }

  function clearBackgroundImages(doc) {
    doc
      .getElementById("bg-placeholder")
      ?.querySelectorAll(".bg-image, .bg-group, .se-preview-bg-error")
      .forEach((el) => el.remove());
  }

  function resolveBackgroundGroup(name, options = {}) {
    const trimmed = String(name || "").trim();
    if (!trimmed || !options.registry) return null;
    if (typeof ResourceCore !== "undefined" && ResourceCore.resolveBackground) {
      return ResourceCore.resolveBackground(options.registry, trimmed);
    }
    return null;
  }

  function resolveBackgroundAssetUrl(name, options = {}) {
    const trimmed = String(name || "").trim();
    if (!trimmed) return "";
    const group = resolveBackgroundGroup(trimmed, options);
    if (group?.layers?.[0]?.assetFile && options.assetUrl) {
      return toAbsoluteAssetUrl(options.assetUrl(group.layers[0].assetFile));
    }
    let url = options.imageResolver?.(trimmed) || "";
    if (!url && options.registry && options.assetUrl) {
      const hit = resolveRegistryImage(options.registry, trimmed);
      if (hit?.file) url = options.assetUrl(hit.file);
    }
    return toAbsoluteAssetUrl(url);
  }

  function resolveEffectivePreviewBackground(scene, ui, screenId = "game") {
    const picked = String(scene?.background || "").trim();
    if (picked) return picked;
    if (typeof UICore === "undefined") return "";
    const sysId = UICore.SYSTEM_BG_IMAGE_ID || "img_bg";
    const layer = UICore.getImageLayers(ui, screenId).find((item) => item.id === sysId);
    return String(layer?.assetName || "").trim();
  }

  function clearSystemBackgroundImageLayer(doc) {
    const imageLayer = doc.getElementById("image-layer");
    if (!imageLayer || typeof UICore === "undefined") return;
    const sysId = UICore.SYSTEM_BG_IMAGE_ID || "img_bg";
    imageLayer
      .querySelectorAll(`.ui-image[data-image-id="${sysId}"]`)
      .forEach((el) => el.remove());
  }

  function applyPreviewSceneBackground(doc, ui, scene, options = {}) {
    const name = resolveEffectivePreviewBackground(scene, ui);
    // 背景组走 .bg-group / .bg-plane；勿再用已弃用的 .bg-image（game.css 里 display:none）
    return applySystemBackgroundPreview(doc, name, options);
  }

  function applySystemBackgroundPreview(doc, backgroundName, options = {}) {
    const SYSTEM_BG_ID = typeof UICore !== "undefined" ? UICore.SYSTEM_BG_IMAGE_ID : "img_bg";
    const ERROR_STYLE = [
      "position:absolute",
      "inset:0",
      "display:flex",
      "align-items:center",
      "justify-content:center",
      "padding:24px",
      "box-sizing:border-box",
      "color:#ffb4b4",
      "font:600 22px/1.4 sans-serif",
      "text-align:center",
      "background:#142018",
      "z-index:8",
      "pointer-events:none",
    ].join(";");

    const name = String(backgroundName || "").trim();
    const imageLayer = doc.getElementById("image-layer");
    const placeholder = doc.getElementById("bg-placeholder");
    const label = doc.getElementById("bg-label");
    const bgLayer = doc.getElementById("bg-layer");
    const container = doc.getElementById("game-container");

    clearBackgroundImages(doc);
    imageLayer?.querySelectorAll(".se-preview-bg-error").forEach((el) => el.remove());

    if (bgLayer) {
      bgLayer.hidden = false;
      bgLayer.classList.remove("is-hidden");
      bgLayer.style.removeProperty("opacity");
    }

    if (!name) {
      if (placeholder) placeholder.style.removeProperty("background");
      if (label) {
        label.hidden = false;
        label.textContent = "";
      }
      container?.classList.remove("se-preview-has-bg");
      imageLayer?.querySelectorAll(`.ui-image[data-image-id="${SYSTEM_BG_ID}"]`).forEach((el) => el.remove());
      return { ok: true, message: "" };
    }

    if (label) label.hidden = true;
    imageLayer?.querySelectorAll(`.ui-image[data-image-id="${SYSTEM_BG_ID}"]`).forEach((el) => el.remove());

    const group = resolveBackgroundGroup(name, options);
    if (!group?.layers?.length) {
      if (placeholder) placeholder.style.setProperty("background", "#142018", "important");
      const err = doc.createElement("div");
      err.className = "se-preview-bg-error";
      err.textContent = `未找到背景组：${name}`;
      err.style.cssText = ERROR_STYLE;
      placeholder?.appendChild(err);
      return { ok: false, message: `未找到背景组：${name}` };
    }

    if (!placeholder) {
      return { ok: false, message: "预览缺少 bg-layer" };
    }

    placeholder.style.setProperty("background", "#0a0e12", "important");
    const host = doc.createElement("div");
    host.className = "bg-group";
    host.dataset.bgGroup = name;
    for (const layer of group.layers) {
      const plane = doc.createElement("div");
      plane.className = "bg-plane";
      plane.dataset.planeId = layer.id;
      plane.dataset.bgGroup = name;
      plane.dataset.depth = String(layer.depth ?? 1);
      const img = doc.createElement("img");
      img.className = "bg-plane__img";
      img.alt = layer.assetName || layer.id;
      img.src = toAbsoluteAssetUrl(
        options.assetUrl ? options.assetUrl(layer.assetFile) : layer.assetFile,
      );
      plane.appendChild(img);
      host.appendChild(plane);
    }
    placeholder.appendChild(host);

    container?.classList.add("se-preview-has-bg");
    options.onStatus?.("");
    return { ok: true, message: "" };
  }

  function applyBackgroundAsset(doc, ui, backgroundName, options = {}) {
    clearBackgroundImages(doc);
    const name = String(backgroundName || "").trim();
    const placeholder = doc.getElementById("bg-placeholder");
    const label = doc.getElementById("bg-label");
    const bgLayer = doc.getElementById("bg-layer");
    if (!placeholder) return { ok: false, message: "预览缺少 bg-layer" };

    if (bgLayer) {
      bgLayer.hidden = false;
      bgLayer.classList.remove("is-hidden");
      bgLayer.style.removeProperty("display");
    }

    if (!name) {
      if (label) {
        label.hidden = false;
        label.textContent = "";
      }
      placeholder.style.removeProperty("background");
      return { ok: true, message: "" };
    }

    const url = resolveBackgroundAssetUrl(name, options);
    if (label) {
      label.textContent = name;
      label.hidden = Boolean(url);
    }

    if (!url) {
      placeholder.style.setProperty("background", "#1e3028", "important");
      if (label) {
        label.hidden = false;
        label.textContent = `${name}（未找到资源文件）`;
      }
      const message = `未找到资源：${name}`;
      options.onStatus?.(message);
      return { ok: false, message };
    }

    const img = doc.createElement("img");
    img.className = "bg-image";
    img.dataset.bgAsset = name;
    img.alt = name;
    img.addEventListener("load", () => {
      options.onStatus?.("");
    }, { once: true });
    img.addEventListener("error", () => {
      img.remove();
      placeholder.style.setProperty("background", "#1e3028", "important");
      if (label) {
        label.hidden = false;
        label.textContent = `${name}（图片加载失败）`;
      }
      const message = `背景加载失败：${name}`;
      options.onStatus?.(message);
    }, { once: true });
    placeholder.style.setProperty("background", "#0a0e12", "important");
    placeholder.appendChild(img);
    img.src = url;
    return { ok: true, message: "" };
  }

  function applySpriteSelection(doc, ui, character, expression, registry, assetUrl) {
    const slotLayer = doc.getElementById("sprite-layer");
    if (!slotLayer) return;
    slotLayer.innerHTML = "";

    const ch = String(character || "").trim();
    const ex = String(expression || "").trim();
    if (!ch || !ex) return;

    const entry = resolveRegistrySprite(registry, ch, ex);
    if (!entry?.file || !assetUrl) return;

    const slots = UICore.getSpriteSlots(ui);
    const slot = slots[0];
    if (!slot) return;

    const el = doc.createElement("div");
    el.className = "sprite";
    el.dataset.slotId = slot.id;
    el.dataset.spriteAsset = UICore.spriteAssetKey(ch, ex);

    const img = doc.createElement("img");
    img.className = "sprite-image";
    img.src = toAbsoluteAssetUrl(assetUrl(entry.file));
    img.alt = ch;
    el.appendChild(img);
    slotLayer.appendChild(el);
  }

  function applySpritePreview(doc, ui, screenId, registry, assetUrl) {
    const slotLayer = doc.getElementById("sprite-layer");
    if (!slotLayer) return;
    slotLayer.innerHTML = "";

    const active = getPreviewSprite(registry, ui, screenId);
    const entry = active.entry;
    if (!entry?.file || !assetUrl) return;

    const slots = UICore.getSpriteSlots(ui);
    const slot = slots[0];
    if (!slot) return;

    const el = doc.createElement("div");
    el.className = "sprite";
    el.dataset.slotId = slot.id;
    el.dataset.spriteAsset = UICore.spriteAssetKey(active.character, active.expression);

    const img = doc.createElement("img");
    img.className = "sprite-image";
    img.src = toAbsoluteAssetUrl(assetUrl(entry.file));
    img.alt = active.character;
    el.appendChild(img);
    slotLayer.appendChild(el);
  }

  function applyGameHudState(doc) {
    const hud = doc.getElementById("game-hud");
    if (!hud) return;
    if (typeof UICore !== "undefined" && UICore.applyGameHudToggleVisibility) {
      UICore.applyGameHudToggleVisibility(hud, { autoOn: false, skipOn: false });
    }
  }

  /**
   * @param {Document} doc
   * @param {object} options
   * @param {object} options.ui
   * @param {string} options.screenId
   * @param {(name:string)=>string} [options.imageResolver]
   * @param {object} [options.registry]
   * @param {(file:string)=>string} [options.assetUrl]
   * @param {string} [options.targetLayerId]
   * @param {string[]} [options.visibleLayerIds]
   */
  function applyPreview(doc, options) {
    if (!doc || !options?.ui || typeof UICore === "undefined") return;

    const ui = UICore.normalizeUi(options.ui);
    const screenId = UICore.resolveScreenId(options.screenId);
    const targetLayerId = String(options.targetLayerId || "").trim();
    const visibleLayerIds = Array.isArray(options.visibleLayerIds)
      ? options.visibleLayerIds
      : [];
    const imageResolver = options.imageResolver;
    const registry = options.registry;
    const assetUrl = options.assetUrl;

    UICore.applyToDocument(doc, ui, { screenId, imageResolver });

    if (UICore.screenUsesGameRuntime(screenId)) {
      const choiceBox = doc.getElementById("choice-box");
      const dialogueBox = doc.getElementById("dialogue-box");
      const gameHud = doc.getElementById("game-hud");
      const showChoice = targetLayerId === "choice-box";

      if (choiceBox && dialogueBox) {
        const dlgEd = UICore.getLayerEditor(ui, "dialogue-box", screenId);
        const chEd = UICore.getLayerEditor(ui, "choice-box", screenId);
        const dlgVisible = visibleLayerIds.length
          ? visibleLayerIds.includes("dialogue-box") && dlgEd.visible
          : dlgEd.visible;
        const chVisible = visibleLayerIds.length
          ? visibleLayerIds.includes("choice-box") && chEd.visible
          : chEd.visible;
        choiceBox.hidden = !showChoice || !chVisible;
        dialogueBox.hidden = showChoice || !dlgVisible;
      }

      if (gameHud) {
        const hudEd = UICore.getLayerEditor(ui, "game-hud", screenId);
        const hudVisible = visibleLayerIds.length
          ? visibleLayerIds.includes("game-hud") && hudEd.visible
          : hudEd.visible;
        gameHud.hidden = !hudVisible;
        applyGameHudState(doc);
      }

      const banner = doc.getElementById("scene-banner");
      if (banner) {
        const ed = UICore.getLayerEditor(ui, "scene-banner", screenId);
        const visible = visibleLayerIds.length
          ? visibleLayerIds.includes("scene-banner") && ed.visible
          : ed.visible;
        banner.hidden = !visible;
      }

      if (showChoice) applyChoiceSamples(doc, ui, screenId);
      clearBackgroundImages(doc);
      const layerPreviewOpts = { visibleLayerIds, targetLayerId };
      applyImageLayers(doc, ui, screenId, imageResolver, layerPreviewOpts);
      // 点位预览图：仅在无明确目标、或目标就是点位时填充（对话框 UI 动画勿出立绘）
      const wantSlotPreview =
        !targetLayerId || targetLayerId.startsWith("sprite-slot:");
      if (assetUrl && wantSlotPreview) {
        applySpritePreview(doc, ui, screenId, registry, assetUrl);
      } else {
        const slotLayer = doc.getElementById("sprite-layer");
        if (slotLayer) {
          slotLayer.querySelectorAll(".sprite").forEach((el) => el.remove());
        }
      }
      // 在 slot 预览之后挂载立绘图层，避免被 innerHTML 清空
      applySpriteLayers(doc, ui, registry, assetUrl, layerPreviewOpts);
    } else if (UICore.screenUsesSaveRuntime(screenId)) {
      applySaveSamples(doc, ui, screenId);
    } else if (UICore.screenUsesSettingsRuntime(screenId)) {
      applySettingsSamples(doc, ui);
    } else if (UICore.screenUsesHistoryRuntime(screenId)) {
      applyHistorySamples(doc, ui);
    } else {
      applyImageLayers(doc, ui, screenId, imageResolver, { visibleLayerIds, targetLayerId });
    }

    const layerIds = UICore.screenUsesGameRuntime(screenId)
      ? ["bg-layer", ...UICore.listLayerIds(ui, screenId)]
      : UICore.listLayerIds(ui, screenId);

    const gameHandled = new Set(["dialogue-box", "choice-box", "scene-banner", "game-hud"]);

    for (const id of layerIds) {
      const domId = UICore.getLayerDomId(id, screenId);
      if (!domId) continue;
      const el = doc.getElementById(domId);
      if (!el) continue;

      if (UICore.screenUsesGameRuntime(screenId) && gameHandled.has(id)) {
        if (visibleLayerIds.includes(id)) {
          clearLayerInlineMotion(el);
        }
        continue;
      }

      if (visibleLayerIds.includes(id)) {
        clearLayerInlineMotion(el);
      }

      if (visibleLayerIds.length && !visibleLayerIds.includes(id)) {
        continue;
      }

      const editor = UICore.getLayerEditor(ui, id, screenId);
      if (!editor.visible) {
        el.hidden = true;
        continue;
      }

      el.hidden = false;
      el.classList.remove("is-hidden");
      // 目标图层由 applyLayerMotion 写入动画透明度，避免 ui.json 静态 opacity 覆盖
      if (id !== targetLayerId) {
        el.style.opacity = String(editor.opacity);
      }
    }
  }

  function getLayerElement(doc, layerId, screenId, ui) {
    if (typeof UICore !== "undefined" && UICore.queryLayerElement) {
      return UICore.queryLayerElement(doc, layerId, ui || null, screenId);
    }
    const domId = UICore?.getLayerDomId?.(layerId, screenId) || layerId;
    return doc.getElementById(domId);
  }

  global.UiPreviewHost = {
    PREVIEW_W,
    PREVIEW_H,
    buildPreviewHtml,
    writePreviewFrame,
    applyPreview,
    applyBackgroundAsset,
    applyPreviewSceneBackground,
    applySystemBackgroundPreview,
    resolveEffectivePreviewBackground,
    applySpriteSelection,
    clearBackgroundImages,
    toAbsoluteAssetUrl,
    resolveBackgroundAssetUrl,
    applyLayerMotion,
    applySceneCameraMotion,
    clearLayerInlineMotion,
    getLayerElement,
  };
})(typeof window !== "undefined" ? window : globalThis);
