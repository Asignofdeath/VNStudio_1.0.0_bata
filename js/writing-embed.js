/**
 * 自由写作：嵌入块解析与预览渲染
 */
(function (global) {
  "use strict";

  const IMG_HANDLES = ["nw", "ne", "sw", "se"];

  function normalizeRotation(deg) {
    let r = Number(deg) || 0;
    r = ((r % 360) + 360) % 360;
    return Math.round(r * 10) / 10;
  }

  function mediaRotationStyle(rotate) {
    const rot = normalizeRotation(rotate);
    if (!rot) return "";
    return `transform:rotate(${rot}deg);transform-origin:center center`;
  }
  const CANVAS_MIN_W = 6000;
  const CANVAS_MIN_H = 6000;
  const TEXT_DEFAULT_W = 360;

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function assetUrl(gameFolder, relPath) {
    if (!relPath) return "";
    const clean = String(relPath).replace(/\\/g, "/");
    return `GameProject/${encodeURIComponent(gameFolder)}/${clean.split("/").map(encodeURIComponent).join("/")}`;
  }

  function renderMarkdownLine(line) {
    const trimmed = line.trim();
    if (!trimmed) return "";
    if (trimmed.startsWith("### ")) {
      return `<h3>${escapeHtml(trimmed.slice(4))}</h3>`;
    }
    if (trimmed.startsWith("## ")) {
      return `<h2>${escapeHtml(trimmed.slice(3))}</h2>`;
    }
    if (trimmed.startsWith("# ")) {
      return `<h1>${escapeHtml(trimmed.slice(2))}</h1>`;
    }
    let html = escapeHtml(trimmed);
    html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    html = html.replace(/\*(.+?)\*/g, "<em>$1</em>");
    return `<p>${html}</p>`;
  }

  function parseMediaLayout(attrs, defaults) {
    const d = defaults || { w: 360, h: 240 };
    return {
      x: Math.max(0, Number(attrs.x) || 0),
      y: Math.max(0, Number(attrs.y) || 0),
      w: Math.max(48, Number(attrs.w) || d.w),
      h: Math.max(48, Number(attrs.h) || d.h),
      rotate: normalizeRotation(attrs.rotate ?? attrs.rotation ?? 0),
    };
  }

  function parseImageLayout(attrs) {
    return parseMediaLayout(attrs, { w: 360, h: 240 });
  }

  function parseAudioLayout(attrs) {
    return parseMediaLayout(attrs, { w: 320, h: 72 });
  }

  function attrsFromRaw(raw, type) {
    const m = String(raw || "").match(new RegExp(`:::${type}\\{([^}]*)\\}:::`));
    if (!m) return {};
    return WritingCore.parseEmbedAttrs(m[1]);
  }

  function imageAttrsFromRaw(raw) {
    return attrsFromRaw(raw, "image");
  }

  function audioAttrsFromRaw(raw) {
    return attrsFromRaw(raw, "audio");
  }

  function readLayoutFromDom(embed) {
    return {
      x: Math.max(0, Number(embed.dataset.x) || 0),
      y: Math.max(0, Number(embed.dataset.y) || 0),
      w: Math.max(48, Number(embed.dataset.w) || 360),
      h: Math.max(48, Number(embed.dataset.h) || 240),
      rotate: normalizeRotation(embed.dataset.rotate || 0),
    };
  }

  function readImageLayoutFromDom(embed) {
    return readLayoutFromDom(embed);
  }

  function mergeLayoutAttrsFromDom(embed, type) {
    const attrs = attrsFromRaw(embed.getAttribute("data-embed-raw"), type);
    const layout = readLayoutFromDom(embed);
    const merged = {
      ...attrs,
      x: String(Math.round(layout.x)),
      y: String(Math.round(layout.y)),
      w: String(Math.round(layout.w)),
      h: String(Math.round(layout.h)),
    };
    if (layout.rotate) merged.rotate = String(layout.rotate);
    return merged;
  }

  function applyMediaRotation(embed, rotate) {
    if (!embed) return;
    const rot = normalizeRotation(rotate);
    if (rot) embed.dataset.rotate = String(rot);
    else delete embed.dataset.rotate;
    const body = embed.querySelector(".we-img-body");
    if (!body) return;
    body.style.transform = rot ? `rotate(${rot}deg)` : "";
    body.style.transformOrigin = rot ? "center center" : "";
  }

  function mergeImageAttrsFromDom(embed) {
    return mergeLayoutAttrsFromDom(embed, "image");
  }

  function mergeAudioAttrsFromDom(embed) {
    return mergeLayoutAttrsFromDom(embed, "audio");
  }

  function applyCanvasItemLayout(el, layout) {
    if (!el) return;
    el.dataset.x = String(Math.round(layout.x));
    el.dataset.y = String(Math.round(layout.y));
    if (layout.w != null) el.dataset.w = String(Math.round(layout.w));
    if (layout.h != null) el.dataset.h = String(Math.round(layout.h));
    el.style.left = `${Math.round(layout.x)}px`;
    el.style.top = `${Math.round(layout.y)}px`;
    if (layout.w != null) el.style.width = `${Math.round(layout.w)}px`;
  }

  function applyImageLayout(embed, layout) {
    applyCanvasItemLayout(embed, layout);
    const body = embed.querySelector(".we-img-body");
    const caption = embed.querySelector(".we-embed-caption");
    if (body) {
      body.style.marginLeft = "";
      body.style.marginTop = "";
      body.style.width = "100%";
      body.style.height = `${Math.round(layout.h)}px`;
    }
    if (caption) {
      caption.style.marginLeft = "";
      caption.style.marginTop = "6px";
      caption.style.width = "100%";
    }
    applyMediaRotation(embed, layout.rotate ?? embed.dataset.rotate ?? 0);
  }

  function parseTextLayout(attrs) {
    return {
      x: Math.max(0, Number(attrs.x) || 0),
      y: Math.max(0, Number(attrs.y) || 0),
      w: Math.max(160, Number(attrs.w) || TEXT_DEFAULT_W),
    };
  }

  function parseCanvasLayout(attrs, defaults) {
    return {
      x: Math.max(0, Number(attrs.x) || 0),
      y: Math.max(0, Number(attrs.y) || 0),
      w: Math.max(120, Number(attrs.w) || defaults?.w || 280),
    };
  }

  function estimateLegacyTextHeight(content) {
    const lines = String(content || "").split(/\r?\n/).filter((l) => l.trim());
    return Math.max(48, lines.length * 28 + 24);
  }

  function convertLegacyToCanvasItems(src) {
    const items = [];
    let y = 48;
    const embedRe = /:::(image|audio|task|shape|link)\{([^}]*)\}:::/g;
    let last = 0;
    let m;
    while ((m = embedRe.exec(src))) {
      const before = src.slice(last, m.index).trim();
      if (before) {
        items.push({
          type: "text",
          attrs: { id: WritingCore.newId("tb"), x: "48", y: String(y), w: String(TEXT_DEFAULT_W) },
          content: before,
        });
        y += estimateLegacyTextHeight(before) + 32;
      }
      const attrs = WritingCore.parseEmbedAttrs(m[2]);
      if (attrs.x == null || attrs.x === "") attrs.x = "48";
      if (attrs.y == null || attrs.y === "") attrs.y = String(y);
      items.push({ type: m[1], attrs, raw: m[0] });
      last = m.index + m[0].length;
      y += m[1] === "image" ? Number(attrs.h) || 240 : m[1] === "audio" ? Number(attrs.h) || 72 : 80;
      y += 32;
    }
    const tail = src.slice(last).trim();
    if (tail) {
      items.push({
        type: "text",
        attrs: { id: WritingCore.newId("tb"), x: "48", y: String(y), w: String(TEXT_DEFAULT_W) },
        content: tail,
      });
    }
    return items;
  }

  function parseCanvasBody(body) {
    const src = String(body ?? "").trim();
    if (!src) return [];
    if (!src.includes(":::text{") && !src.includes(":::mindmap{") && !src.includes(":::table{") && !src.includes(":::link{")) {
      return convertLegacyToCanvasItems(src);
    }

    const items = [];
    let i = 0;
    while (i < src.length) {
      const rest = src.slice(i);
      if (/^\s+/.test(rest) && !rest.startsWith("\n")) {
        i += rest.match(/^\s+/)[0].length;
        continue;
      }
      if (rest.startsWith("\n")) {
        i += 1;
        continue;
      }

      const textMatch = rest.match(/^:::text\{([^}]*)\}:::\r?\n?/);
      const tableMatch = rest.match(/^:::table\{([^}]*)\}:::\r?\n?/);
      const mindmapMatch = rest.match(/^:::mindmap\{([^}]*)\}:::\r?\n?/);
      const embedMatch = rest.match(/^:::(image|audio|task|shape|link)\{([^}]*)\}:::/);
      if (mindmapMatch) {
        const attrs = WritingCore.parseEmbedAttrs(mindmapMatch[1]);
        i += mindmapMatch[0].length;
        const endMarker = ":::end:::";
        const endIdx = src.indexOf(endMarker, i);
        const content = endIdx === -1 ? src.slice(i) : src.slice(i, endIdx);
        items.push({ type: "mindmap", attrs, content: content.replace(/\n$/, "") });
        i = endIdx === -1 ? src.length : endIdx + endMarker.length;
        continue;
      }
      if (tableMatch) {
        const attrs = WritingCore.parseEmbedAttrs(tableMatch[1]);
        i += tableMatch[0].length;
        const endMarker = ":::end:::";
        const endIdx = src.indexOf(endMarker, i);
        const content = endIdx === -1 ? src.slice(i) : src.slice(i, endIdx);
        items.push({ type: "table", attrs, content: content.replace(/\n$/, "") });
        i = endIdx === -1 ? src.length : endIdx + endMarker.length;
        continue;
      }
      if (textMatch) {
        const attrs = WritingCore.parseEmbedAttrs(textMatch[1]);
        i += textMatch[0].length;
        const endMarker = ":::end:::";
        const endIdx = src.indexOf(endMarker, i);
        const content = endIdx === -1 ? src.slice(i) : src.slice(i, endIdx);
        items.push({ type: "text", attrs, content: content.replace(/\n$/, "") });
        i = endIdx === -1 ? src.length : endIdx + endMarker.length;
        continue;
      }
      if (embedMatch) {
        items.push({
          type: embedMatch[1],
          attrs: WritingCore.parseEmbedAttrs(embedMatch[2]),
          raw: embedMatch[0],
        });
        i += embedMatch[0].length;
        continue;
      }
      if (/^\s/.test(rest)) {
        i += rest.match(/^\s/)[0].length;
        continue;
      }
      if (items.length) return items;
      return convertLegacyToCanvasItems(src);
    }
    return items;
  }

  function renderMarkdownContent(content) {
    const lines = String(content ?? "").split(/\r?\n/);
    const html = lines.map((line) => renderMarkdownLine(line)).join("");
    return html || "<p><br></p>";
  }

  function renderTextInnerContent(content) {
    const rich = typeof WritingFormat !== "undefined" ? WritingFormat.renderRichContent(content) : null;
    if (rich) return rich;
    return renderMarkdownContent(content);
  }

  function renderTextBlock(attrs, content) {
    const id = String(attrs.id || WritingCore.newId("tb")).trim();
    const layout = parseTextLayout({ ...attrs, id });
    const inner = renderTextInnerContent(content);
    return `<div class="we-text-block we-canvas-item" data-canvas-item="text" data-text-id="${escapeHtml(id)}" data-x="${layout.x}" data-y="${layout.y}" data-w="${layout.w}" style="left:${layout.x}px;top:${layout.y}px;width:${layout.w}px">
      <div class="we-text-inner" contenteditable="false">${inner}</div>
    </div>`;
  }

  function canvasStyle(layout) {
    return `left:${layout.x}px;top:${layout.y}px;width:${layout.w}px`;
  }

  function mindmapHandleHtml() {
    return IMG_HANDLES.map(
      (h) => `<span class="we-mm-handle" data-handle="${h}" contenteditable="false"></span>`,
    ).join("");
  }

  function parseMindmapContent(content) {
    try {
      return WritingCore.normalizeMindmapGraph(JSON.parse(String(content || "{}")));
    } catch (_) {
      return WritingCore.defaultMindmapGraph();
    }
  }

  function renderMindmapNode(node) {
    const fontAttr = node.fontSize ? ` data-font-size="${node.fontSize}"` : "";
    const fontStyle = node.fontSize ? ` style="font-size:${node.fontSize}px"` : "";
    let inner;
    if (node.text && typeof WritingFormat !== "undefined" && WritingFormat.looksLikeHtml(node.text)) {
      inner = WritingFormat.sanitizeHtml(node.text) || "<br>";
    } else {
      inner = node.text ? escapeHtml(node.text) : "<br>";
    }
    return `<div class="we-mm-node" data-node-id="${escapeHtml(node.id)}" data-parent-id="${escapeHtml(node.parentId || "")}" data-x="${node.x}" data-y="${node.y}" data-w="${node.w}" data-h="${node.h}"${fontAttr} style="left:${node.x}px;top:${node.y}px;width:${node.w}px;height:${node.h}px">
      <div class="we-mm-node-text" contenteditable="false"${fontStyle}>${inner}</div>
      ${mindmapHandleHtml()}
    </div>`;
  }

  function parseTableContent(content) {
    try {
      return WritingTable.normalizeTableData(JSON.parse(String(content || "{}")));
    } catch (_) {
      return WritingTable.defaultTableData();
    }
  }

  function renderTableRows(data) {
    return data.cells
      .map(
        (row, ri) =>
          `<tr>${row
            .map((text, ci) => {
              const rich =
                typeof WritingFormat !== "undefined" ? WritingFormat.renderRichContent(text) : null;
              const inner = rich || (text ? escapeHtml(text) : "<br>");
              return `<td class="we-table-td"><div class="we-table-cell" contenteditable="true" data-row="${ri}" data-col="${ci}">${inner}</div></td>`;
            })
            .join("")}</tr>`,
      )
      .join("");
  }

  function tableHandleHtml() {
    return IMG_HANDLES.map(
      (h) => `<span class="we-table-handle" data-handle="${h}" contenteditable="false"></span>`,
    ).join("");
  }

  function renderTableBlock(attrs, content) {
    const id = String(attrs.id || WritingCore.newId("tbl")).trim();
    const data = parseTableContent(content);
    const size = WritingTable.defaultTableSize(data);
    const x = Math.max(0, Number(attrs.x) || 0);
    const y = Math.max(0, Number(attrs.y) || 0);
    const w = Math.max(size.w, Number(attrs.w) || size.w);
    const h = Math.max(size.h, Number(attrs.h) || size.h);
    const bodyH = Math.max(48, h - 12);
    return `<div class="we-embed we-embed-table we-canvas-item" data-embed="table" data-canvas-item="table" data-id="${escapeHtml(id)}" data-x="${x}" data-y="${y}" data-w="${w}" data-h="${h}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px" contenteditable="false">
      <div class="we-table-drag-bar" contenteditable="false" title="拖动">⋮⋮</div>
      <div class="we-table-body" style="height:${bodyH}px">
        <table class="we-table-grid"><tbody>${renderTableRows(data)}</tbody></table>
      </div>
      <button type="button" class="we-table-add-row" contenteditable="false" title="添加行">+</button>
      <button type="button" class="we-table-add-col" contenteditable="false" title="添加列">+</button>
      ${tableHandleHtml()}
    </div>`;
  }

  function buildTableSnippet(attrs, data) {
    const id = String(attrs.id || WritingCore.newId("tbl")).trim();
    const x = String(attrs.x ?? 0);
    const y = String(attrs.y ?? 0);
    const w = String(attrs.w ?? WritingTable.defaultTableSize(data).w);
    const h = String(attrs.h ?? WritingTable.defaultTableSize(data).h);
    const normalized = WritingTable.normalizeTableData(data);
    const json = JSON.stringify(normalized);
    return `:::table{id="${id}" x="${x}" y="${y}" w="${w}" h="${h}"}:::\n${json}\n:::end:::`;
  }

  function serializeTableEmbed(el) {
    const data =
      typeof WritingTableInteract !== "undefined"
        ? WritingTableInteract.collectTableData(el)
        : parseTableContent("");
    return buildTableSnippet(
      {
        id: el.dataset.id,
        x: el.dataset.x,
        y: el.dataset.y,
        w: el.dataset.w,
        h: el.dataset.h,
      },
      data,
    );
  }

  function renderMindmapBlock(attrs, content) {
    const id = String(attrs.id || WritingCore.newId("mm")).trim();
    const graph = parseMindmapContent(content);
    const bounds = WritingCore.mindmapBounds(graph.nodes);
    const x = Math.max(0, Number(attrs.x) || 0);
    const y = Math.max(0, Number(attrs.y) || 0);
    const nodesHtml = graph.nodes.map((n) => renderMindmapNode(n)).join("");
    return `<div class="we-embed we-embed-mindmap we-canvas-item" data-embed="mindmap" data-canvas-item="mindmap" data-id="${escapeHtml(id)}" data-x="${x}" data-y="${y}" data-w="${bounds.w}" data-h="${bounds.h}" style="left:${x}px;top:${y}px;width:${bounds.w}px;height:${bounds.h}px" contenteditable="false">
      <svg class="we-mm-edges" xmlns="http://www.w3.org/2000/svg"></svg>
      <div class="we-mm-nodes">${nodesHtml}</div>
    </div>`;
  }

  function buildMindmapSnippet(attrs, graph) {
    const id = String(attrs.id || WritingCore.newId("mm")).trim();
    const x = String(attrs.x ?? 0);
    const y = String(attrs.y ?? 0);
    const normalized = WritingCore.normalizeMindmapGraph(graph);
    const json = JSON.stringify(normalized);
    return `:::mindmap{id="${id}" x="${x}" y="${y}"}:::\n${json}\n:::end:::`;
  }

  function collectMindmapGraph(embed) {
    const nodes = [];
    embed.querySelectorAll(".we-mm-node").forEach((el) => {
      const textEl = el.querySelector(".we-mm-node-text");
      const fontSize = Number(el.dataset.fontSize);
      nodes.push({
        id: el.dataset.nodeId,
        parentId: el.dataset.parentId || null,
        text: (() => {
          if (typeof WritingFormat !== "undefined") {
            const html = WritingFormat.serializeEditableHtml(textEl?.innerHTML || "");
            if (html) return html;
          }
          return (textEl?.textContent || "").replace(/\n/g, " ").trim();
        })(),
        x: Math.round(Number(el.dataset.x) || 0),
        y: Math.round(Number(el.dataset.y) || 0),
        w: Math.round(Number(el.dataset.w) || 160),
        h: Math.round(Number(el.dataset.h) || 44),
        ...(Number.isFinite(fontSize) && fontSize >= 10 && fontSize < 14 ? { fontSize } : {}),
      });
    });
    return WritingCore.normalizeMindmapGraph({ nodes });
  }

  function serializeMindmapEmbed(el) {
    const graph = collectMindmapGraph(el);
    return buildMindmapSnippet(
      {
        id: el.dataset.id,
        x: el.dataset.x,
        y: el.dataset.y,
      },
      graph,
    );
  }

  function buildTextBlockSnippet(attrs, content) {
    const id = String(attrs.id || WritingCore.newId("tb")).trim();
    const x = String(attrs.x ?? 0);
    const y = String(attrs.y ?? 0);
    const w = String(attrs.w ?? TEXT_DEFAULT_W);
    const body = String(content ?? "");
    return `:::text{id="${id}" x="${x}" y="${y}" w="${w}"}:::\n${body}\n:::end:::`;
  }

  function parseShapeLayout(attrs) {
    const kind = WritingShapes.normalizeKind(attrs.kind);
    const defaults = WritingShapes.defaultSize(kind);
    return parseMediaLayout(
      { ...attrs, w: attrs.w ?? defaults.w, h: attrs.h ?? defaults.h },
      defaults,
    );
  }

  function mergeShapeAttrsFromDom(embed) {
    const attrs = mergeLayoutAttrsFromDom(embed, "shape");
    attrs.kind = embed.dataset.kind || attrs.kind || "rect";
    if (embed.dataset.color) attrs.color = embed.dataset.color;
    return attrs;
  }

  function applyShapeLayout(embed, layout) {
    applyCanvasItemLayout(embed, layout);
    const body = embed.querySelector(".we-img-body");
    if (body) {
      body.style.marginLeft = "";
      body.style.marginTop = "";
      body.style.width = "100%";
      body.style.height = `${Math.round(layout.h)}px`;
    }
    applyMediaRotation(embed, layout.rotate ?? embed.dataset.rotate ?? 0);
  }

  function resizeHandleHtml() {
    return IMG_HANDLES.map(
      (h) => `<span class="we-img-handle" data-handle="${h}" contenteditable="false"></span>`,
    ).join("");
  }

  function rotateHandleHtml() {
    return `<span class="we-img-rotate-stem" contenteditable="false"></span><span class="we-img-handle" data-handle="rotate" contenteditable="false"></span>`;
  }

  function mediaHandleHtml(options = {}) {
    const resize = resizeHandleHtml();
    return options.rotate ? `${resize}${rotateHandleHtml()}` : resize;
  }

  function imageHandleHtml() {
    return mediaHandleHtml();
  }

  function normalizeLinkUrl(url) {
    const s = String(url || "").trim();
    if (!s) return "";
    if (/^writing:/i.test(s)) return s;
    if (/^(https?:\/\/|mailto:|tel:)/i.test(s)) return s;
    return `https://${s}`;
  }

  const WRITING_LINK_PREFIX = "writing:";
  const RESOURCE_TABS = ["sprite", "image", "bgm", "se"];
  const UI_SCREEN_IDS = ["game", "title", "save", "settings"];

  function isResourceTab(tab) {
    return RESOURCE_TABS.includes(String(tab || "").toLowerCase());
  }

  function isUiScreenId(screenId) {
    return UI_SCREEN_IDS.includes(String(screenId || "").toLowerCase());
  }

  function resolveResourceItem(registry, tab, resourceId) {
    if (!registry || !resourceId || !isResourceTab(tab)) return null;
    const t = tab.toLowerCase();
    if (t === "sprite") return registry.sprites?.find((s) => s.id === resourceId) || null;
    if (t === "image") return registry.images?.find((i) => i.id === resourceId) || null;
    if (t === "bgm" || t === "se") {
      return registry.audio?.find((a) => a.id === resourceId && a.kind === t) || null;
    }
    return null;
  }

  function listResourcesForTab(registry, tab) {
    if (!registry || !isResourceTab(tab)) return [];
    const t = tab.toLowerCase();
    if (t === "sprite") return registry.sprites || [];
    if (t === "image") return registry.images || [];
    if (t === "bgm") return (registry.audio || []).filter((a) => a.kind === "bgm");
    if (t === "se") return (registry.audio || []).filter((a) => a.kind === "se");
    return [];
  }

  function formatResourceItemLabel(tab, item) {
    if (!item) return "";
    if (tab === "sprite") return `${item.character} · ${item.expression}`;
    return item.name || "";
  }

  function parseWritingLinkUrl(url) {
    const s = String(url || "").trim();
    if (!s.toLowerCase().startsWith(WRITING_LINK_PREFIX)) return null;
    const rest = s.slice(WRITING_LINK_PREFIX.length);
    const pageMatch = rest.match(/^page\/([^/]+)\/([^/]+)$/i);
    if (pageMatch) {
      return { kind: "page", bookId: pageMatch[1], chapterId: pageMatch[2] };
    }
    const bookMatch = rest.match(/^book\/([^/]+)$/i);
    if (bookMatch) {
      return { kind: "book", bookId: bookMatch[1] };
    }
    const moduleMatch = rest.match(/^module\/([a-z0-9-]+)$/i);
    if (moduleMatch && (global.WritingReturn?.getModule?.(moduleMatch[1]) || moduleMatch[1])) {
      return { kind: "module", moduleId: moduleMatch[1] };
    }
    const saveMatch = rest.match(/^save\/(\d+|latest)$/i);
    if (saveMatch) {
      const raw = saveMatch[1].toLowerCase();
      return { kind: "save", slot: raw === "latest" ? "latest" : Number(raw) };
    }
    const scriptMatch = rest.match(/^script\/([^/]+)(?:\/(\d+))?$/i);
    if (scriptMatch) {
      let script = scriptMatch[1];
      try {
        script = decodeURIComponent(script);
      } catch {
        /* keep raw */
      }
      const line = scriptMatch[2] ? Number(scriptMatch[2]) : null;
      return { kind: "script", script, line: line > 0 ? line : null };
    }
    const resourceMatch = rest.match(/^resource\/(sprite|image|bgm|se)(?:\/([^/]+))?$/i);
    if (resourceMatch) {
      return {
        kind: "resource",
        tab: resourceMatch[1].toLowerCase(),
        resourceId: resourceMatch[2] ? decodeURIComponent(resourceMatch[2]) : null,
      };
    }
    const uiMatch = rest.match(/^ui\/(game|title|save|settings)$/i);
    if (uiMatch) {
      return { kind: "ui", screenId: uiMatch[1].toLowerCase() };
    }
    const flowMatch = rest.match(/^flow\/([^/]+)$/i);
    if (flowMatch) {
      let nodeId = flowMatch[1];
      try {
        nodeId = decodeURIComponent(nodeId);
      } catch {
        /* keep raw */
      }
      return { kind: "flow", nodeId };
    }
    return null;
  }

  function buildWritingModuleLink(moduleId) {
    return `${WRITING_LINK_PREFIX}module/${moduleId}`;
  }

  function buildWritingSaveLink(slot) {
    const s = slot === "latest" ? "latest" : String(slot);
    return `${WRITING_LINK_PREFIX}save/${s}`;
  }

  function buildWritingScriptLink(script, line) {
    const name = encodeURIComponent(String(script || "").trim());
    const n = Number(line);
    if (Number.isInteger(n) && n > 0) {
      return `${WRITING_LINK_PREFIX}script/${name}/${n}`;
    }
    return `${WRITING_LINK_PREFIX}script/${name}`;
  }

  function buildWritingResourceLink(tab, resourceId) {
    const t = String(tab || "").toLowerCase();
    if (!isResourceTab(t)) return `${WRITING_LINK_PREFIX}module/resources`;
    if (resourceId) {
      return `${WRITING_LINK_PREFIX}resource/${t}/${encodeURIComponent(resourceId)}`;
    }
    return `${WRITING_LINK_PREFIX}resource/${t}`;
  }

  function buildWritingUiLink(screenId) {
    const id = String(screenId || "").toLowerCase();
    if (!isUiScreenId(id)) return `${WRITING_LINK_PREFIX}module/ui`;
    return `${WRITING_LINK_PREFIX}ui/${id}`;
  }

  function buildWritingFlowLink(nodeId) {
    const id = String(nodeId || "").trim();
    if (!id) return `${WRITING_LINK_PREFIX}module/flow`;
    return `${WRITING_LINK_PREFIX}flow/${encodeURIComponent(id)}`;
  }

  function renderResourceLinkPreview(internal, ctx) {
    if (!internal?.resourceId || !ctx?.resourcesRegistry) return "";
    const item = resolveResourceItem(ctx.resourcesRegistry, internal.tab, internal.resourceId);
    if (!item?.file) return "";
    const src = assetUrl(ctx.gameFolder, item.file);
    if (!src) return "";
    if (internal.tab === "sprite" || internal.tab === "image") {
      return `<div class="we-link-resource-preview"><img src="${escapeHtml(src)}" alt="" loading="lazy"></div>`;
    }
    return `<div class="we-link-resource-preview we-link-resource-preview--audio"><audio controls preload="none" src="${escapeHtml(src)}"></audio></div>`;
  }

  function buildWritingPageLink(bookId, chapterId) {
    return `${WRITING_LINK_PREFIX}page/${bookId}/${chapterId}`;
  }

  function buildWritingBookLink(bookId) {
    return `${WRITING_LINK_PREFIX}book/${bookId}`;
  }

  function isWritingLinkUrl(url) {
    return !!parseWritingLinkUrl(url);
  }

  function resolveInternalLinkTitle(internal, ctx) {
    if (!internal) return "";
    if (internal.kind === "module") {
      const labels = ctx?.moduleLabels || {};
      return labels[internal.moduleId] || internal.moduleId || "";
    }
    if (internal.kind === "save") {
      const labels = ctx?.saveSlotLabels || {};
      const key = internal.slot === "latest" ? "latest" : String(internal.slot);
      return labels[key] || (internal.slot === "latest" ? "最新存档" : `存档 ${internal.slot}`);
    }
    if (internal.kind === "script") {
      const labels = ctx?.scriptLinkLabels || {};
      const key = internal.line ? `${internal.script}/${internal.line}` : internal.script;
      if (labels[key]) return labels[key];
      if (internal.line > 0) return `${internal.script} › ${internal.line}`;
      return internal.script || "";
    }
    if (internal.kind === "resource") {
      const labels = ctx?.resourceLinkLabels || {};
      const key = internal.resourceId
        ? `${internal.tab}/${internal.resourceId}`
        : internal.tab;
      if (labels[key]) return labels[key];
      if (internal.resourceId && ctx?.resourcesRegistry) {
        const item = resolveResourceItem(
          ctx.resourcesRegistry,
          internal.tab,
          internal.resourceId,
        );
        if (item) return formatResourceItemLabel(internal.tab, item);
      }
      return internal.tab || "资源";
    }
    if (internal.kind === "ui") {
      const labels = ctx?.uiLinkLabels || {};
      if (labels[internal.screenId]) return labels[internal.screenId];
      return internal.screenId || "界面";
    }
    if (internal.kind === "flow") {
      const labels = ctx?.flowLinkLabels || {};
      if (labels[internal.nodeId]) return labels[internal.nodeId];
      return internal.nodeId || "导图";
    }
    const books = ctx?.writingBooks || [];
    const book = books.find((b) => b.id === internal.bookId);
    if (internal.kind === "book") return book?.title || "";
    if (ctx?.book?.id === internal.bookId) {
      const ch = ctx.book.chapters?.find((c) => c.id === internal.chapterId);
      if (ch && book) return `${book.title} › ${ch.title}`;
      if (ch) return ch.title;
    }
    return book?.title || "";
  }

  function mergeLinkAttrsFromDom(embed) {
    const attrs = attrsFromRaw(embed.getAttribute("data-embed-raw"), "link");
    return {
      ...attrs,
      id: embed.dataset.id || attrs.id || "",
      url: embed.dataset.url || attrs.url || "",
      title: embed.dataset.title || attrs.title || "",
      x: String(Math.round(Number(embed.dataset.x) || 0)),
      y: String(Math.round(Number(embed.dataset.y) || 0)),
      w: String(Math.round(Number(embed.dataset.w) || 280)),
    };
  }

  function renderEmbed(type, attrs, ctx, raw) {
    const rawAttr = raw ? ` data-embed-raw="${escapeHtml(raw)}"` : "";
    const ce = ' contenteditable="false"';
    if (type === "image") {
      const src = attrs.path
        ? assetUrl(ctx.gameFolder, attrs.path)
        : assetUrl(ctx.gameFolder, `${WritingCore.WRITING_DIR}/${ctx.bookId}/${WritingCore.ASSETS_IMG_DIR}/${attrs.id || ""}`);
      const caption = attrs.caption || attrs.title || "";
      const layout = parseImageLayout(attrs);
      const imgHtml =
        attrs.path || attrs.id
          ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(caption)}" draggable="false">`
          : `<div class="we-embed-label">[图片]</div>`;
      const captionHtml = caption
        ? `<div class="we-embed-caption">${escapeHtml(caption)}</div>`
        : "";
      const rotAttr = layout.rotate ? ` data-rotate="${layout.rotate}"` : "";
      const bodyStyle = `height:${layout.h}px;${mediaRotationStyle(layout.rotate)}`;
      return `<div class="we-embed we-embed-image we-canvas-item" data-embed="image" data-id="${escapeHtml(attrs.id || "")}" data-x="${layout.x}" data-y="${layout.y}" data-w="${layout.w}" data-h="${layout.h}"${rotAttr} style="${canvasStyle({ x: layout.x, y: layout.y, w: layout.w })}"${rawAttr}${ce}>
        <div class="we-img-body" style="${bodyStyle}">
          ${imgHtml}
          ${mediaHandleHtml({ rotate: true })}
        </div>
        ${captionHtml}
      </div>`;
    }
    if (type === "audio") {
      const src = attrs.path
        ? assetUrl(ctx.gameFolder, attrs.path)
        : assetUrl(
            ctx.gameFolder,
            `${WritingCore.WRITING_DIR}/${ctx.bookId}/${WritingCore.ASSETS_AUDIO_DIR}/${attrs.id || ""}`,
          );
      const title = attrs.title || "音频";
      const layout = parseAudioLayout(attrs);
      const audioHtml = src
        ? `<audio controls preload="none" src="${escapeHtml(src)}"></audio>`
        : `<div class="we-embed-label">[音频]</div>`;
      const captionHtml = title
        ? `<div class="we-embed-caption">${escapeHtml(title)}</div>`
        : "";
      return `<div class="we-embed we-embed-audio we-canvas-item" data-embed="audio" data-id="${escapeHtml(attrs.id || "")}" data-x="${layout.x}" data-y="${layout.y}" data-w="${layout.w}" data-h="${layout.h}" style="${canvasStyle({ x: layout.x, y: layout.y, w: layout.w })}"${rawAttr}${ce}>
        <div class="we-img-body" style="height:${layout.h}px;">
          <div class="we-audio-drag-bar" contenteditable="false" title="拖动">⋮⋮</div>
          ${audioHtml}
          ${imageHandleHtml()}
        </div>
        ${captionHtml}
      </div>`;
    }
    if (type === "link") {
      const internal = parseWritingLinkUrl(attrs.url);
      const layout = parseCanvasLayout(attrs, { w: 280 });
      const id = String(attrs.id || WritingCore.newId("ln")).trim();
      const storedTitle = String(attrs.title || "").trim();
      let title = storedTitle;
      let icon = "🔗";
      let anchorClass = "we-link-anchor";
      let href = normalizeLinkUrl(attrs.url);
      let linkKind = "external";

      if (internal) {
        linkKind = internal.kind;
        if (internal.kind === "module") {
          icon =
            (typeof WritingReturn !== "undefined" ? WritingReturn.getModuleIcon(internal.moduleId) : null) || "⚒";
        } else if (internal.kind === "resource") {
          icon = "⊞";
        } else if (internal.kind === "save") {
          icon = "⊡";
        } else if (internal.kind === "script") {
          icon = "¶";
        } else if (internal.kind === "ui") {
          icon = "◐";
        } else if (internal.kind === "flow") {
          icon = "◆";
        } else if (internal.kind === "book") {
          icon = "⊟";
        } else {
          icon = "≡";
        }
        anchorClass += " we-link-internal";
        href = "#";
        if (!title) {
          title =
            resolveInternalLinkTitle(internal, ctx) ||
            (internal.kind === "book"
              ? "分区"
              : internal.kind === "module"
                ? "工作台"
                : internal.kind === "resource"
                  ? "资源"
                  : internal.kind === "script"
                    ? "剧本"
                    : internal.kind === "ui"
                      ? "界面"
                      : internal.kind === "flow"
                        ? "导图"
                        : internal.kind === "save"
                          ? "存档"
                          : "页面");
        }
      } else {
        title = title || href || "链接";
      }

      const resourcePreview =
        internal?.kind === "resource" && internal.resourceId
          ? renderResourceLinkPreview(internal, ctx)
          : "";
      const linkLayout =
        internal?.kind === "resource" && resourcePreview
          ? { ...layout, w: Math.max(layout.w, 300) }
          : layout;

      return `<div class="we-embed we-embed-link we-canvas-item we-embed-link--${escapeHtml(linkKind)}${resourcePreview ? " we-embed-link--has-preview" : ""}" data-embed="link" data-id="${escapeHtml(id)}" data-url="${escapeHtml(attrs.url || "")}" data-title="${escapeHtml(title)}" data-link-kind="${escapeHtml(linkKind)}" data-x="${linkLayout.x}" data-y="${linkLayout.y}" data-w="${linkLayout.w}" style="${canvasStyle(linkLayout)}"${rawAttr}${ce}>
        <div class="we-card-drag-bar" contenteditable="false" title="拖动">⋮⋮</div>
        <span class="we-link-icon" aria-hidden="true">${icon}</span>
        ${resourcePreview}
        <a class="${anchorClass}" href="${escapeHtml(href)}"${linkKind === "external" ? ' target="_blank" rel="noopener noreferrer"' : ""}>${escapeHtml(title)}</a>
      </div>`;
    }
    if (type === "task") {
      const title = attrs.title || "待办";
      const done = ctx.taskStatus && ctx.taskStatus[attrs.id] === "done";
      const layout = parseCanvasLayout(attrs, { w: 280 });
      return `<div class="we-embed we-embed-task we-canvas-item" data-embed="task" data-id="${escapeHtml(attrs.id || "")}" data-x="${layout.x}" data-y="${layout.y}" data-w="${layout.w}" style="${canvasStyle(layout)}"${rawAttr}${ce}>
        <input type="checkbox" ${done ? "checked" : ""}>
        <span class="we-embed-label">${escapeHtml(title)}</span>
      </div>`;
    }
    if (type === "shape") {
      const kind = WritingShapes.normalizeKind(attrs.kind);
      const color = attrs.color || WritingShapes.defaultColor(kind);
      const layout = parseShapeLayout({ ...attrs, kind });
      const id = String(attrs.id || WritingCore.newId("sh")).trim();
      const rotAttr = layout.rotate ? ` data-rotate="${layout.rotate}"` : "";
      const bodyStyle = `height:${layout.h}px;${mediaRotationStyle(layout.rotate)}`;
      return `<div class="we-embed we-embed-shape we-canvas-item" data-embed="shape" data-kind="${escapeHtml(kind)}" data-id="${escapeHtml(id)}" data-color="${escapeHtml(color)}" data-x="${layout.x}" data-y="${layout.y}" data-w="${layout.w}" data-h="${layout.h}"${rotAttr} style="${canvasStyle({ x: layout.x, y: layout.y, w: layout.w })}"${rawAttr}${ce}>
        <div class="we-img-body" style="${bodyStyle}">
          ${WritingShapes.renderSvg(kind, color)}
          ${mediaHandleHtml({ rotate: true })}
        </div>
      </div>`;
    }
    return "";
  }

  function renderPreview(text, ctx) {
    const { body } = WritingCore.parseFrontmatter(text);
    const items = parseCanvasBody(body);
    let html = items
      .map((item) => {
        if (item.type === "text") return renderTextBlock(item.attrs, item.content);
        if (item.type === "table") return renderTableBlock(item.attrs, item.content);
        if (item.type === "mindmap") return renderMindmapBlock(item.attrs, item.content);
        return renderEmbed(item.type, item.attrs, ctx || {}, item.raw);
      })
      .join("");
    const hint = escapeHtml(ctx?.emptyHint || "");
    const emptyClass = items.length ? "" : " we-canvas-empty";
    return `<div class="we-canvas${emptyClass}" data-empty-hint="${hint}" style="width:${CANVAS_MIN_W}px;height:${CANVAS_MIN_H}px">${html}<div class="we-canvas-hint">${hint || "点击任意位置开始写作"}</div></div>`;
  }

  function canvasItemKey(itemOrEl) {
    if (itemOrEl && itemOrEl.nodeType === 1) {
      const el = itemOrEl;
      if (el.classList.contains("we-text-block")) return `text:${el.dataset.textId || ""}`;
      if (el.classList.contains("we-mm-node")) return `mmnode:${el.dataset.nodeId || ""}`;
      const type = el.dataset.embed || el.dataset.canvasItem || "embed";
      return `${type}:${el.dataset.id || ""}`;
    }
    const item = itemOrEl;
    return `${item.type}:${item.attrs?.id || ""}`;
  }

  function itemToSnippet(item) {
    if (item.type === "text") return buildTextBlockSnippet(item.attrs, item.content);
    if (item.type === "table") {
      return buildTableSnippet(item.attrs, parseTableContent(item.content));
    }
    if (item.type === "mindmap") {
      return buildMindmapSnippet(item.attrs, parseMindmapContent(item.content));
    }
    return buildEmbedSnippet(item.type, item.attrs).trim();
  }

  function buildCanvasBodyFromItems(items) {
    if (!items?.length) return "";
    return `${items.map((item) => itemToSnippet(item)).filter((s) => s && s.trim()).join("\n\n")}\n`;
  }

  function canonicalizeCanvasBody(body) {
    const items = parseCanvasBody(body);
    return buildCanvasBodyFromItems(items);
  }

  function inlineToMarkdown(node) {
    let out = "";
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        out += child.textContent;
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const tag = child.tagName;
        if (tag === "STRONG" || tag === "B") out += `**${child.textContent}**`;
        else if (tag === "EM" || tag === "I") out += `*${child.textContent}*`;
        else if (tag === "BR") out += "\n";
        else out += inlineToMarkdown(child);
      }
    }
    return out;
  }

  function blockToMarkdown(el) {
    const text = inlineToMarkdown(el).replace(/\n+/g, " ").trim();
    const tag = el.tagName;
    if (tag === "H1") return text ? `# ${text}` : "";
    if (tag === "H2") return text ? `## ${text}` : "";
    if (tag === "H3") return text ? `### ${text}` : "";
    return text;
  }

  function serializeTextInner(innerEl) {
    if (!innerEl) return "";
    if (typeof WritingFormat !== "undefined") {
      return WritingFormat.serializeEditableHtml(innerEl.innerHTML);
    }
    const parts = [];
    for (const child of innerEl.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = child.textContent.replace(/\n+/g, " ").trim();
        if (text) parts.push(text);
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const md = blockToMarkdown(child);
      if (md || child.tagName === "P") parts.push(md);
    }
    return parts.join("\n");
  }

  function serializeTextBlock(el) {
    const inner = el.querySelector(".we-text-inner");
    const content = serializeTextInner(inner);
    if (!content.trim()) return "";
    return buildTextBlockSnippet(
      {
        id: el.dataset.textId,
        x: el.dataset.x,
        y: el.dataset.y,
        w: el.dataset.w,
      },
      content,
    );
  }

  function serializeCanvasItem(el) {
    if (!el) return "";
    if (el.dataset.canvasItem === "text" || el.classList.contains("we-text-block")) {
      return serializeTextBlock(el).trim();
    }
    if (el.dataset.canvasItem === "mindmap" || el.classList.contains("we-embed-mindmap")) {
      return serializeMindmapEmbed(el).trim();
    }
    if (el.dataset.canvasItem === "table" || el.classList.contains("we-embed-table")) {
      return serializeTableEmbed(el).trim();
    }
    if (el.classList.contains("we-embed-image")) {
      return buildEmbedSnippet("image", mergeImageAttrsFromDom(el)).trim();
    }
    if (el.classList.contains("we-embed-audio")) {
      return buildEmbedSnippet("audio", mergeAudioAttrsFromDom(el)).trim();
    }
    if (el.classList.contains("we-embed-shape")) {
      return buildEmbedSnippet("shape", mergeShapeAttrsFromDom(el)).trim();
    }
    if (el.classList.contains("we-embed-link")) {
      return buildEmbedSnippet("link", mergeLinkAttrsFromDom(el)).trim();
    }
    if (el.classList.contains("we-embed-task")) {
      const type = el.dataset.embed || "task";
      const attrs = attrsFromRaw(el.getAttribute("data-embed-raw"), type);
      return buildEmbedSnippet(
        type,
        {
          ...attrs,
          x: String(Math.round(Number(el.dataset.x) || 0)),
          y: String(Math.round(Number(el.dataset.y) || 0)),
          w: String(Math.round(Number(el.dataset.w) || 280)),
        },
      ).trim();
    }
    const raw = el.getAttribute("data-embed-raw");
    return raw ? raw.trim() : "";
  }

  function serializePreviewBody(previewEl) {
    if (!previewEl) return "";
    const canvas = previewEl.querySelector(".we-canvas") || previewEl;
    const parts = [];
    for (const child of canvas.children) {
      if (child.classList.contains("we-canvas-hint") || child.classList.contains("we-marquee")) continue;
      const snippet = serializeCanvasItem(child).trim();
      if (snippet) parts.push(snippet);
    }
    if (!parts.length) return "";
    return `${parts.join("\n\n")}\n`;
  }

  function appendSnippetToBody(text, snippet) {
    const { frontmatter, body } = WritingCore.parseFrontmatter(text);
    const base = String(body ?? "").trimEnd();
    const piece = String(snippet ?? "").trim();
    const nextBody = base ? `${base}\n\n${piece}\n` : `${piece}\n`;
    return WritingCore.buildChapterFile(frontmatter, nextBody);
  }

  function insertAtCursor(textarea, snippet) {
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const val = textarea.value;
    const next = val.slice(0, start) + snippet + val.slice(end);
    textarea.value = next;
    const pos = start + snippet.length;
    textarea.selectionStart = textarea.selectionEnd = pos;
    textarea.focus();
    return next;
  }

  function buildEmbedSnippet(type, attrs) {
    const parts = Object.entries(attrs)
      .filter(([, v]) => v != null && String(v).trim() !== "")
      .map(([k, v]) => `${k}="${String(v).replace(/"/g, "")}"`);
    return `:::${type}{${parts.join(" ")}}:::`;
  }

  global.WritingEmbed = {
    escapeHtml,
    assetUrl,
    renderPreview,
    serializePreviewBody,
    serializeCanvasItem,
    serializeTextBlock,
    appendSnippetToBody,
    insertAtCursor,
    buildEmbedSnippet,
    applyImageLayout,
    applyCanvasItemLayout,
    mergeImageAttrsFromDom,
    mergeAudioAttrsFromDom,
    mergeShapeAttrsFromDom,
    mergeLinkAttrsFromDom,
    normalizeLinkUrl,
    parseWritingLinkUrl,
    buildWritingPageLink,
    buildWritingBookLink,
    buildWritingModuleLink,
    buildWritingSaveLink,
    buildWritingScriptLink,
    buildWritingResourceLink,
    buildWritingUiLink,
    buildWritingFlowLink,
    RESOURCE_TABS,
    UI_SCREEN_IDS,
    isUiScreenId,
    isResourceTab,
    resolveResourceItem,
    listResourcesForTab,
    formatResourceItemLabel,
    renderResourceLinkPreview,
    isWritingLinkUrl,
    applyShapeLayout,
    applyMediaRotation,
    normalizeRotation,
    mediaHandleHtml,
    parseShapeLayout,
    parseImageLayout,
    parseAudioLayout,
    parseCanvasBody,
    buildCanvasBodyFromItems,
    canvasItemKey,
    itemToSnippet,
    canonicalizeCanvasBody,
    buildTextBlockSnippet,
    buildMindmapSnippet,
    buildTableSnippet,
    collectMindmapGraph,
    parseMindmapContent,
    parseTableContent,
    serializeTableEmbed,
  };
})(window);
