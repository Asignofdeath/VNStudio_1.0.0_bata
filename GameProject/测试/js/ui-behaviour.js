/**
 * UI Behaviour：注册表 + 运行时宿主
 *
 * 脚本：VNUiBehaviour.define(id, hooks)
 * 宿主：loadScriptsFromUi → mount（title entities）
 *
 * ctx：entity（只读快照）、element、getComponent / getComponents、
 *      getVar / setVar、openPlay
 * 内置组件：Transform（对应 entity.rect）
 * 默认不提供 onUpdate。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.VNUiBehaviour = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /** @type {Map<string, object>} */
  const registry = new Map();

  /** @type {Set<string>} */
  const loadedScriptUrls = new Set();

  /** @type {null | { doc: Document, screenId: string, entries: object[], options: object }} */
  let mountState = null;

  const DEFAULT_SCRIPT_DIR = "js/ui-behaviours";
  const TRANSFORM_TYPE =
    typeof UICore !== "undefined" && UICore.COMPONENT_TYPE_TRANSFORM
      ? UICore.COMPONENT_TYPE_TRANSFORM
      : "Transform";

  /**
   * 注册一种 UI Behaviour。
   * @param {string} behaviourId
   * @param {object} hooks
   */
  function define(behaviourId, hooks) {
    const id = String(behaviourId ?? "").trim();
    if (!id) {
      console.warn("[VNUiBehaviour] define: empty id");
      return;
    }
    if (!hooks || typeof hooks !== "object") {
      console.warn(`[VNUiBehaviour] define("${id}"): hooks required`);
      return;
    }
    registry.set(id, {
      id,
      onAttach: typeof hooks.onAttach === "function" ? hooks.onAttach : null,
      onEnable: typeof hooks.onEnable === "function" ? hooks.onEnable : null,
      onClick: typeof hooks.onClick === "function" ? hooks.onClick : null,
      onDisable: typeof hooks.onDisable === "function" ? hooks.onDisable : null,
      onDetach: typeof hooks.onDetach === "function" ? hooks.onDetach : null,
    });
  }

  function get(behaviourId) {
    return registry.get(String(behaviourId ?? "").trim()) || null;
  }

  function has(behaviourId) {
    return registry.has(String(behaviourId ?? "").trim());
  }

  function listIds() {
    return [...registry.keys()];
  }

  function defaultScriptSrc(behaviourId) {
    const id = String(behaviourId ?? "").trim();
    if (!id) return "";
    return `${DEFAULT_SCRIPT_DIR}/${id}.js`;
  }

  function resolveScriptSrc(behaviour) {
    if (!behaviour || behaviour.type !== "script") return "";
    const props = behaviour.props || {};
    const custom = String(props.src || "").trim();
    if (custom) return custom;
    return defaultScriptSrc(props.behaviourId);
  }

  function collectScriptUrls(cfg, screenId) {
    const urls = [];
    const seen = new Set();
    const entities =
      typeof UICore !== "undefined" && UICore.getEntities
        ? UICore.getEntities(cfg, screenId)
        : cfg?.screens?.[screenId || "title"]?.entities || [];
    for (const ent of entities) {
      const list = Array.isArray(ent?.behaviours) ? ent.behaviours : [];
      for (const beh of list) {
        if (!beh || beh.type !== "script") continue;
        const url = resolveScriptSrc(beh);
        if (!url || seen.has(url)) continue;
        seen.add(url);
        urls.push(url);
      }
    }
    return urls;
  }

  function injectScript(src) {
    return new Promise((resolve, reject) => {
      const url = String(src ?? "").trim();
      if (!url) {
        resolve();
        return;
      }
      if (loadedScriptUrls.has(url)) {
        resolve();
        return;
      }
      if (typeof document === "undefined") {
        reject(new Error("document unavailable"));
        return;
      }
      const el = document.createElement("script");
      el.src = url;
      el.async = false;
      el.onload = () => {
        loadedScriptUrls.add(url);
        resolve();
      };
      el.onerror = () => reject(new Error(`UI Behaviour 脚本加载失败: ${url}`));
      document.head.appendChild(el);
    });
  }

  /**
   * 按 ui.json entities 中的 script behaviours 加载 js/ui-behaviours/<id>.js
   * @param {object} cfg
   * @param {string} [screenId]
   */
  async function loadScriptsFromUi(cfg, screenId) {
    const sid = screenId || "title";
    const urls = collectScriptUrls(cfg, sid);
    for (const url of urls) {
      try {
        await injectScript(url);
      } catch (e) {
        console.error("[VNUiBehaviour]", e?.message || e);
      }
    }
    return urls;
  }

  function safeCall(label, fn, ctx, ev) {
    if (typeof fn !== "function") return;
    try {
      if (ev !== undefined) fn(ctx, ev);
      else fn(ctx);
    } catch (e) {
      console.error(`[VNUiBehaviour] ${label} 失败:`, e);
    }
  }

  function readRect(ent) {
    const rect = ent?.rect && typeof ent.rect === "object" ? ent.rect : {};
    return {
      x: Number(rect.x) || 0,
      y: Number(rect.y) || 0,
      w: Number(rect.w) || 0,
      h: Number(rect.h) || 0,
    };
  }

  function applyRectToElement(el, rect) {
    if (!el || !el.style) return;
    el.style.setProperty("left", `${rect.x}px`, "important");
    el.style.setProperty("top", `${rect.y}px`, "important");
    el.style.setProperty("width", `${rect.w}px`, "important");
    el.style.setProperty("height", `${rect.h}px`, "important");
  }

  function freezeEntityView(ent) {
    const rect = readRect(ent);
    return Object.freeze({
      id: String(ent?.id || ""),
      name: String(ent?.name || ""),
      rect: Object.freeze({ ...rect }),
    });
  }

  function createTransformComponent(ent, el, options) {
    const opts = options && typeof options === "object" ? options : {};
    const api = {
      type: TRANSFORM_TYPE,
      get rect() {
        return readRect(ent);
      },
      setRect(next) {
        const cur = readRect(ent);
        const src = next && typeof next === "object" ? next : {};
        const rect = {
          x: Math.round(Number(src.x != null ? src.x : cur.x) || 0),
          y: Math.round(Number(src.y != null ? src.y : cur.y) || 0),
          w: Math.max(1, Math.round(Number(src.w != null ? src.w : cur.w) || 1)),
          h: Math.max(1, Math.round(Number(src.h != null ? src.h : cur.h) || 1)),
        };
        ent.rect = rect;
        applyRectToElement(el, rect);
        if (typeof opts.onTransformChange === "function") {
          opts.onTransformChange(ent.id, { ...rect });
        }
        return { ...rect };
      },
    };
    return api;
  }

  function createScriptComponent(behaviourId) {
    return {
      type: "script",
      behaviourId: String(behaviourId || ""),
      enabled: true,
    };
  }

  function resolveComponentKey(name) {
    const key = String(name ?? "").trim();
    if (!key) return "";
    if (key === "transform" || key === TRANSFORM_TYPE) return TRANSFORM_TYPE;
    return key;
  }

  function createCtx(ent, el, options, componentMap) {
    const opts = options && typeof options === "object" ? options : {};
    const map = componentMap instanceof Map ? componentMap : new Map();
    const ctx = {
      entity: freezeEntityView(ent),
      element: el,
      getComponent(name) {
        const key = resolveComponentKey(name);
        return key ? map.get(key) || null : null;
      },
      getComponents() {
        return [...map.values()];
      },
      getVar(name) {
        if (typeof opts.getVar === "function") return opts.getVar(name);
        return undefined;
      },
      setVar(name, value) {
        if (typeof opts.setVar === "function") opts.setVar(name, value);
      },
      openPlay(playId) {
        if (typeof opts.openPlay === "function") {
          opts.openPlay(playId);
          return;
        }
        const id = String(playId ?? "").trim();
        if (!id || typeof window === "undefined") return;
        window.location.href = `play/${encodeURIComponent(id)}/index.html`;
      },
    };
    return ctx;
  }

  function entityHasScriptBehaviour(ent) {
    const list = Array.isArray(ent?.behaviours) ? ent.behaviours : [];
    return list.some((b) => b && b.type === "script" && b.props?.behaviourId);
  }

  function findEntityElement(doc, entityId) {
    const host = doc.getElementById("ui-entities");
    if (!host) return null;
    const key = String(entityId || "");
    const nodes = host.querySelectorAll(".ui-entity[data-entity-id]");
    for (let i = 0; i < nodes.length; i++) {
      if (nodes[i].dataset.entityId === key) return nodes[i];
    }
    return null;
  }

  function markInteractive(el, interactive) {
    if (!el) return;
    if (interactive) {
      el.style.pointerEvents = "auto";
      el.style.cursor = "pointer";
      el.dataset.uiInteractive = "1";
    } else {
      el.style.pointerEvents = "";
      el.style.cursor = "";
      delete el.dataset.uiInteractive;
    }
  }

  function unmount() {
    if (!mountState) return;
    const { entries } = mountState;
    for (const entry of entries) {
      if (entry.clickHandler && entry.el) {
        entry.el.removeEventListener("click", entry.clickHandler);
      }
      for (const inst of entry.instances) {
        safeCall(`${inst.id}.onDisable`, inst.def.onDisable, inst.ctx);
        safeCall(`${inst.id}.onDetach`, inst.def.onDetach, inst.ctx);
      }
    }
    mountState = null;
  }

  /**
   * 挂载当前屏 entities 上的 script behaviours。
   * 调用前应已 renderUiEntities，并尽量先 loadScriptsFromUi。
   * 每个 entity 共享一份 ctx；必含 Transform，脚本可通过 getComponent 互访。
   * @param {Document} doc
   * @param {object} cfg
   * @param {string} [screenId]
   * @param {object} [options] getVar / setVar / openPlay / onTransformChange
   */
  function mount(doc, cfg, screenId, options) {
    if (!doc) return;
    const sid = screenId || "title";
    if (mountState) unmount();

    const entities =
      typeof UICore !== "undefined" && UICore.getEntities
        ? UICore.getEntities(cfg, sid)
        : [];
    const entries = [];

    for (const ent of entities) {
      if (!ent || ent.editor?.visible === false) continue;
      const el = findEntityElement(doc, ent.id);
      if (!el) continue;

      const scriptBehs = (ent.behaviours || []).filter(
        (b) => b && b.type === "script" && b.props?.behaviourId,
      );
      if (!scriptBehs.length) continue;

      const componentMap = new Map();
      componentMap.set(TRANSFORM_TYPE, createTransformComponent(ent, el, options));

      const instances = [];
      const ctx = createCtx(ent, el, options, componentMap);

      for (const beh of scriptBehs) {
        const id = String(beh.props.behaviourId).trim();
        const def = get(id);
        if (!def) {
          console.warn(`[VNUiBehaviour] 未注册的 behaviour: ${id}`);
          continue;
        }
        componentMap.set(id, createScriptComponent(id));
        safeCall(`${id}.onAttach`, def.onAttach, ctx);
        safeCall(`${id}.onEnable`, def.onEnable, ctx);
        instances.push({ id, def, ctx });
      }

      if (!instances.length) continue;

      const clickHandler = (ev) => {
        ev.stopPropagation();
        for (const inst of instances) {
          safeCall(`${inst.id}.onClick`, inst.def.onClick, inst.ctx, ev);
        }
      };
      el.addEventListener("click", clickHandler);
      markInteractive(el, true);
      entries.push({ entityId: ent.id, el, instances, componentMap, clickHandler });
    }

    mountState = { doc, screenId: sid, entries, options: options || {} };
  }

  /** 测试用 */
  function _resetForTests() {
    unmount();
    registry.clear();
    loadedScriptUrls.clear();
  }

  function _getMountStateForTests() {
    return mountState;
  }

  return {
    define,
    get,
    has,
    listIds,
    defaultScriptSrc,
    resolveScriptSrc,
    collectScriptUrls,
    loadScriptsFromUi,
    mount,
    unmount,
    entityHasScriptBehaviour,
    DEFAULT_SCRIPT_DIR,
    TRANSFORM_TYPE,
    _resetForTests,
    _getMountStateForTests,
  };
});
