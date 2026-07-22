/**
 * 自由写作数据模型（浏览器 + Node 共用）
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.WritingCore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const WRITING_VERSION = 1;
  const BOOK_VERSION = 1;
  const TASKS_VERSION = 1;
  const MINDMAP_GRAPH_VERSION = 1;

  const WRITING_DIR = "写作";
  const CHAPTERS_DIR = "章节";
  const ASSETS_IMG_DIR = "素材/img";
  const ASSETS_AUDIO_DIR = "素材/audio";
  const TASKS_FILE = "待办.json";
  const INDEX_FILE = "index.json";
  const BOOK_FILE = "book.json";

  const CHAPTER_STATUSES = ["draft", "revising", "done"];

  function newId(prefix) {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function todayStr() {
    return new Date().toLocaleDateString("zh-CN");
  }

  function defaultIndex() {
    return { version: WRITING_VERSION, books: [], activeBookId: null };
  }

  function defaultBook(title) {
    const id = newId("book");
    const chapter = defaultChapter("第一页", 0);
    return {
      version: BOOK_VERSION,
      id,
      title: String(title || "未命名").trim() || "未命名",
      description: "",
      chapters: [chapter],
      createdAt: todayStr(),
      lastEdited: todayStr(),
    };
  }

  function defaultChapter(title, order) {
    return {
      id: newId("ch"),
      title: String(title || "未命名页面").trim() || "未命名页面",
      status: "draft",
      wordCount: 0,
      order: typeof order === "number" ? order : 0,
    };
  }

  function defaultChapterMarkdown(title) {
    const t = String(title || "未命名页面").trim() || "未命名页面";
    return `---\ntitle: ${t}\nstatus: draft\n---\n\n`;
  }

  function defaultTasks() {
    return { version: TASKS_VERSION, tasks: [] };
  }

  function defaultMindmapGraph() {
    const rootId = newId("mn");
    return {
      version: MINDMAP_GRAPH_VERSION,
      nodes: [
        {
          id: rootId,
          parentId: null,
          text: "",
          x: 0,
          y: 0,
          w: 160,
          h: 44,
        },
      ],
    };
  }

  function normalizeMindmapNode(node, index) {
    if (!node || typeof node !== "object") return null;
    const id = String(node.id || newId("mn")).trim();
    const parentId = node.parentId == null || node.parentId === "" ? null : String(node.parentId).trim();
    const fontSize = Number(node.fontSize);
    return {
      id,
      parentId,
      text: String(node.text ?? ""),
      x: Math.max(0, Number(node.x) || 0),
      y: Math.max(0, Number(node.y) || 0),
      w: Math.max(80, Number(node.w) || 160),
      h: Math.max(32, Number(node.h) || 44),
      ...(Number.isFinite(fontSize) && fontSize >= 10 && fontSize < 14 ? { fontSize } : {}),
      order: typeof node.order === "number" ? node.order : index,
    };
  }

  function normalizeMindmapGraph(input) {
    if (!input || typeof input !== "object") return defaultMindmapGraph();
    const nodes = (Array.isArray(input.nodes) ? input.nodes : [])
      .map(normalizeMindmapNode)
      .filter(Boolean);
    if (!nodes.length) return defaultMindmapGraph();
    const ids = new Set(nodes.map((n) => n.id));
    for (const node of nodes) {
      if (node.parentId && !ids.has(node.parentId)) node.parentId = null;
    }
    if (!nodes.some((n) => n.parentId == null)) {
      nodes[0].parentId = null;
    }
    return { version: MINDMAP_GRAPH_VERSION, nodes };
  }

  function mindmapBounds(nodes) {
    let w = 240;
    let h = 120;
    for (const n of nodes || []) {
      w = Math.max(w, n.x + n.w + 48);
      h = Math.max(h, n.y + n.h + 48);
    }
    return { w, h };
  }

  function mindmapDescendants(nodes, nodeId) {
    const out = [];
    const walk = (pid) => {
      for (const n of nodes) {
        if (n.parentId === pid) {
          out.push(n.id);
          walk(n.id);
        }
      }
    };
    walk(nodeId);
    return out;
  }

  function normalizeChapter(ch, index) {
    if (!ch || typeof ch !== "object") return null;
    const status = CHAPTER_STATUSES.includes(ch.status) ? ch.status : "draft";
    return {
      id: String(ch.id || newId("ch")).trim(),
      title: String(ch.title || "未命名页面").trim() || "未命名页面",
      status,
      wordCount: Math.max(0, Number(ch.wordCount) || 0),
      order: typeof ch.order === "number" ? ch.order : index,
    };
  }

  function normalizeBook(input) {
    if (!input || typeof input !== "object") return defaultBook("未命名");
    const chapters = (Array.isArray(input.chapters) ? input.chapters : [])
      .map(normalizeChapter)
      .filter(Boolean)
      .sort((a, b) => a.order - b.order)
      .map((ch, i) => ({ ...ch, order: i }));
    if (chapters.length === 0) chapters.push(defaultChapter("第一页", 0));
    return {
      version: BOOK_VERSION,
      id: String(input.id || newId("book")).trim(),
      title: String(input.title || "未命名").trim() || "未命名",
      description: String(input.description ?? ""),
      chapters,
      createdAt: String(input.createdAt || todayStr()),
      lastEdited: String(input.lastEdited || todayStr()),
    };
  }

  function normalizeIndex(input) {
    if (!input || typeof input !== "object") return defaultIndex();
    const books = (Array.isArray(input.books) ? input.books : [])
      .filter((b) => b && typeof b === "object" && b.id)
      .map((b) => ({
        id: String(b.id).trim(),
        title: String(b.title || "未命名").trim() || "未命名",
        description: String(b.description ?? ""),
        createdAt: String(b.createdAt || todayStr()),
        lastEdited: String(b.lastEdited || todayStr()),
      }));
    let activeBookId = input.activeBookId ? String(input.activeBookId).trim() : null;
    if (activeBookId && !books.some((b) => b.id === activeBookId)) activeBookId = null;
    return { version: WRITING_VERSION, books, activeBookId };
  }

  function normalizeTasks(input) {
    if (!input || typeof input !== "object") return defaultTasks();
    const tasks = (Array.isArray(input.tasks) ? input.tasks : [])
      .filter((t) => t && typeof t === "object")
      .map((t) => ({
        id: String(t.id || newId("task")).trim(),
        title: String(t.title || "").trim() || "未命名待办",
        status: t.status === "done" ? "done" : t.status === "doing" ? "doing" : "todo",
        priority: t.priority === "high" ? "high" : t.priority === "low" ? "low" : "normal",
        chapterId: t.chapterId ? String(t.chapterId).trim() : null,
        dueDate: t.dueDate ? String(t.dueDate) : null,
        createdAt: String(t.createdAt || todayStr()),
      }));
    return { version: TASKS_VERSION, tasks };
  }

  function parseFrontmatter(text) {
    const src = String(text ?? "");
    const match = src.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
    if (!match) return { frontmatter: {}, body: src };
    const fm = {};
    for (const line of match[1].split(/\r?\n/)) {
      const idx = line.indexOf(":");
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim();
      const val = line.slice(idx + 1).trim();
      if (key) fm[key] = val;
    }
    return { frontmatter: fm, body: src.slice(match[0].length) };
  }

  function buildChapterFile(frontmatter, body) {
    const fm = frontmatter || {};
    const lines = ["---"];
    if (fm.title) lines.push(`title: ${fm.title}`);
    if (fm.status) lines.push(`status: ${fm.status}`);
    lines.push("---", "");
    const content = String(body ?? "").replace(/^\n+/, "");
    return `${lines.join("\n")}${content}`;
  }

  function stripEmbedsForCount(text) {
    return String(text ?? "")
      .replace(/^---[\s\S]*?---\r?\n?/, "")
      .replace(/:::text\{[^}]*\}:::[\s\S]*?:::end:::/g, "")
      .replace(/:::mindmap\{[^}]*\}:::[\s\S]*?:::end:::/g, "")
      .replace(/:::table\{[^}]*\}:::[\s\S]*?:::end:::/g, "")
      .replace(/:::image\{[^}]*\}:::/g, "")
      .replace(/:::audio\{[^}]*\}:::/g, "")
      .replace(/:::task\{[^}]*\}:::/g, "")
      .replace(/:::shape\{[^}]*\}:::/g, "");
  }

  function countWords(text) {
    const plain = stripEmbedsForCount(text).replace(/\s+/g, "");
    if (!plain) return 0;
    const cjk = plain.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g);
    const cjkCount = cjk ? cjk.length : 0;
    const latin = plain.replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, " ");
    const words = latin.split(/\s+/).filter(Boolean);
    return cjkCount + words.length;
  }

  function parseEmbedAttrs(raw) {
    const attrs = {};
    const re = /(\w+)="([^"]*)"/g;
    let m;
    while ((m = re.exec(raw))) attrs[m[1]] = m[2];
    return attrs;
  }

  function findEmbeds(text) {
    const src = String(text ?? "");
    const re = /:::(image|audio|task|mindmap|shape|table)\{([^}]*)\}:::/g;
    const out = [];
    let m;
    while ((m = re.exec(src))) {
      out.push({ type: m[1], attrs: parseEmbedAttrs(m[2]), index: m.index, raw: m[0] });
    }
    return out;
  }

  function bookDir(bookId) {
    return `${WRITING_DIR}/${bookId}`;
  }

  function chapterFileName(chapterId) {
    return `${chapterId}.md`;
  }

  return {
    WRITING_VERSION,
    BOOK_VERSION,
    TASKS_VERSION,
    WRITING_DIR,
    CHAPTERS_DIR,
    ASSETS_IMG_DIR,
    ASSETS_AUDIO_DIR,
    TASKS_FILE,
    INDEX_FILE,
    BOOK_FILE,
    CHAPTER_STATUSES,
    newId,
    todayStr,
    defaultIndex,
    defaultBook,
    defaultChapter,
    defaultChapterMarkdown,
    defaultTasks,
    defaultMindmapGraph,
    normalizeMindmapGraph,
    mindmapBounds,
    mindmapDescendants,
    normalizeIndex,
    normalizeBook,
    normalizeTasks,
    parseFrontmatter,
    buildChapterFile,
    countWords,
    findEmbeds,
    parseEmbedAttrs,
    bookDir,
    chapterFileName,
  };
});
