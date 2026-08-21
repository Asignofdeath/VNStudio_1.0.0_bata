/**
 * EntityBehaviour：用户脚本基类 + 注册表 + 运行时宿主
 *
 * 推荐：
 *   class Foo extends EntityBehaviour {
 *     static id = "foo";
 *     static props = { … };
 *     onAttach() { … }
 *   }
 *   EntityBehaviour.register(Foo);
 *
 * 兼容：EntityBehaviour.define(id, { props?, onAttach, … })（无 onClick）
 *
 * ctx：this.ctx — entity / props / getComponent / screen·save·settings（GameApi）
 * 点击：仅内置 Button.action。默认不提供 onUpdate。
 */
(function (root, factory) {
  const EntityBehaviour = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = EntityBehaviour;
  }
  if (root) root.EntityBehaviour = EntityBehaviour;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /** @type {Map<string, object>} */
  const registry = new Map();

  /** @type {Set<string>} */
  const loadedScriptUrls = new Set();

  /** @type {null | { doc: Document, screenId: string, entries: object[], options: object }} */
  let mountState = null;

  const DEFAULT_SCRIPT_DIR = "js/behaviours";
  const MAX_PROP_FIELDS = 24;
  let warnedLegacyOnClick = false;

  function getUICore() {
    return typeof globalThis !== "undefined" ? globalThis.UICore || null : null;
  }

  const TRANSFORM_TYPE =
    getUICore()?.COMPONENT_TYPE_TRANSFORM || "Transform";
  const SHAPE_TYPE = getUICore()?.COMPONENT_TYPE_SHAPE || "Shape";
  const TEXT_TYPE = getUICore()?.COMPONENT_TYPE_TEXT || "Text";
  const BUTTON_TYPE = getUICore()?.COMPONENT_TYPE_BUTTON || "Button";

  /**
   * 用户脚本基类（类似 Unity MonoBehaviour 的精简版）。
   * 子类用 static id / static props；实例通过 this.ctx 访问宿主能力。
   */
  class EntityBehaviour {
    /** @type {string} 稳定 behaviourId；缺省可用类名 */
    static id = "";
    /** @type {object} Inspector schema */
    static props = {};

    /**
     * @param {object|null} ctx
     */
    constructor(ctx) {
      this.ctx = ctx || null;
    }

    /** 挂载到 entity 时 */
    onAttach() {}
    /** 启用时（紧随 onAttach） */
    onEnable() {}
    /** 禁用时（卸挂前） */
    onDisable() {}
    /** 从 entity 卸挂时 */
    onDetach() {}
  }

  function isSafePropKey(key) {
    return /^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/.test(String(key || ""));
  }

  function isSafeBehaviourId(id) {
    return /^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/.test(String(id || ""));
  }

  /**
   * 规范化 props schema。
   * 支持 type: string | number | boolean | enum
   */
  function normalizePropsSchema(raw) {
    if (!raw || typeof raw !== "object") return {};
    const out = {};
    for (const [key, def] of Object.entries(raw)) {
      if (Object.keys(out).length >= MAX_PROP_FIELDS) break;
      if (!isSafePropKey(key)) continue;
      const d = def && typeof def === "object" ? def : {};
      let type = String(d.type || "string").toLowerCase();
      if (type !== "string" && type !== "number" && type !== "boolean" && type !== "enum") {
        type = "string";
      }
      const entry = {
        type: type,
        label: String(d.label != null ? d.label : key).slice(0, 64),
      };
      if (type === "string") {
        entry.default = d.default != null ? String(d.default).slice(0, 500) : "";
      } else if (type === "number") {
        const defNum = Number(d.default);
        entry.default = Number.isFinite(defNum) ? defNum : 0;
        const min = Number(d.min);
        const max = Number(d.max);
        if (Number.isFinite(min)) entry.min = min;
        if (Number.isFinite(max)) entry.max = max;
      } else if (type === "boolean") {
        entry.default = d.default === true;
      } else if (type === "enum") {
        const opts = Array.isArray(d.options)
          ? d.options.map((o) => String(o)).filter(Boolean).slice(0, 32)
          : [];
        entry.options = opts.length ? opts : [""];
        const defStr = d.default != null ? String(d.default) : entry.options[0];
        entry.default = entry.options.includes(defStr) ? defStr : entry.options[0];
      }
      out[key] = entry;
    }
    return out;
  }

  /** schema 默认值 ∪ 存盘 fields → 运行时 ctx.props */
  function resolveInstanceProps(schema, fields) {
    const sch = normalizePropsSchema(schema);
    const fld = fields && typeof fields === "object" ? fields : {};
    const out = {};
    for (const [key, def] of Object.entries(sch)) {
      if (!Object.prototype.hasOwnProperty.call(fld, key)) {
        out[key] = def.default;
        continue;
      }
      const v = fld[key];
      if (def.type === "number") {
        const n = Number(v);
        let num = Number.isFinite(n) ? n : def.default;
        if (Number.isFinite(def.min)) num = Math.max(def.min, num);
        if (Number.isFinite(def.max)) num = Math.min(def.max, num);
        out[key] = num;
      } else if (def.type === "boolean") {
        out[key] = v === true || v === "true" || v === 1 || v === "1";
      } else if (def.type === "enum") {
        const s = String(v);
        out[key] = def.options.includes(s) ? s : def.default;
      } else {
        out[key] = v != null ? String(v).slice(0, 500) : def.default;
      }
    }
    return out;
  }

  function resolveClassId(Cls) {
    if (!Cls) return "";
    const fromStatic = String(Cls.id || "").trim();
    if (fromStatic) return fromStatic;
    const name = String(Cls.name || "").trim();
    if (!name || name === "EntityBehaviour" || name === "LegacyBehaviour") return "";
    return name;
  }

  /**
   * 注册用户脚本类（必须 extends EntityBehaviour）。
   * @param {typeof EntityBehaviour} Cls
   */
  function register(Cls) {
    if (typeof Cls !== "function") {
      console.warn("[EntityBehaviour] register: class required");
      return;
    }
    if (Cls !== EntityBehaviour && !(Cls.prototype instanceof EntityBehaviour)) {
      console.warn(
        `[EntityBehaviour] register(${Cls.name || "?"}): must extend EntityBehaviour`,
      );
      return;
    }
    const id = resolveClassId(Cls);
    if (!id || !isSafeBehaviourId(id)) {
      console.warn(
        `[EntityBehaviour] register(${Cls.name || "?"}): set static id (safe behaviour id)`,
      );
      return;
    }
    registry.set(id, {
      id,
      propsSchema: normalizePropsSchema(Cls.props),
      Class: Cls,
    });
  }

  /**
   * 兼容旧写法：define(id, hooks) → 生成匿名子类并 register。
   * 忽略 onClick（点击请用内置 Button）。
   * @param {string} behaviourId
   * @param {object} hooks
   */
  function define(behaviourId, hooks) {
    const id = String(behaviourId ?? "").trim();
    if (!id || !isSafeBehaviourId(id)) {
      console.warn("[EntityBehaviour] define: invalid id");
      return;
    }
    if (!hooks || typeof hooks !== "object") {
      console.warn(`[EntityBehaviour] define("${id}"): hooks required`);
      return;
    }
    if (typeof hooks.onClick === "function" && !warnedLegacyOnClick) {
      warnedLegacyOnClick = true;
      console.warn(
        "[EntityBehaviour] onClick 已移除：点击请使用内置 Button 组件；脚本只写 onAttach/onEnable/…",
      );
    }

    class LegacyBehaviour extends EntityBehaviour {
      onAttach() {
        if (typeof hooks.onAttach === "function") hooks.onAttach(this.ctx);
      }
      onEnable() {
        if (typeof hooks.onEnable === "function") hooks.onEnable(this.ctx);
      }
      onDisable() {
        if (typeof hooks.onDisable === "function") hooks.onDisable(this.ctx);
      }
      onDetach() {
        if (typeof hooks.onDetach === "function") hooks.onDetach(this.ctx);
      }
    }
    LegacyBehaviour.id = id;
    LegacyBehaviour.props =
      hooks.props && typeof hooks.props === "object" ? hooks.props : {};
    register(LegacyBehaviour);
  }

  function get(behaviourId) {
    return registry.get(String(behaviourId ?? "").trim()) || null;
  }

  function getPropsSchema(behaviourId) {
    const def = get(behaviourId);
    return def && def.propsSchema ? { ...def.propsSchema } : {};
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
    const entities = getUICore()?.getEntities
      ? getUICore().getEntities(cfg, screenId)
      : [];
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
      el.onerror = () => reject(new Error(`Behaviour 脚本加载失败: ${url}`));
      document.head.appendChild(el);
    });
  }

  /**
   * 加载单个脚本（behaviourId 或 URL）。
   * @param {string} behaviourIdOrUrl
   */
  async function loadScript(behaviourIdOrUrl) {
    const s = String(behaviourIdOrUrl ?? "").trim();
    if (!s) return;
    const url =
      s.includes("/") || /\.js($|\?)/i.test(s) ? s : defaultScriptSrc(s);
    await injectScript(url);
  }

  /**
   * 按 ui.json entities 中的 script behaviours 加载 js/behaviours/<id>.js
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
        console.error("[EntityBehaviour]", e?.message || e);
      }
    }
    return urls;
  }

  function safeCallInstance(label, instance, methodName) {
    if (!instance || typeof instance[methodName] !== "function") return;
    try {
      instance[methodName]();
    } catch (e) {
      console.error(`[EntityBehaviour] ${label} 失败:`, e);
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

  function createScriptComponent(behaviourId, props) {
    const p = props && typeof props === "object" ? { ...props } : {};
    return {
      type: "script",
      behaviourId: String(behaviourId || ""),
      enabled: true,
      get props() {
        return { ...p };
      },
    };
  }

  function createShapeComponent(props) {
    const p = props && typeof props === "object" ? props : {};
    return {
      type: SHAPE_TYPE,
      get fill() {
        return p.fill;
      },
      get stroke() {
        return p.stroke;
      },
      get strokeWidth() {
        return Number(p.strokeWidth) || 0;
      },
      get radius() {
        return Number(p.radius) || 0;
      },
      get props() {
        return { ...p };
      },
    };
  }

  function createTextComponent(props) {
    const p = props && typeof props === "object" ? props : {};
    return {
      type: TEXT_TYPE,
      get content() {
        return p.content;
      },
      get color() {
        return p.color;
      },
      get align() {
        return p.align;
      },
      get fontSize() {
        return Number(p.fontSize) || 0;
      },
      get fontWeight() {
        return p.fontWeight;
      },
      get props() {
        return { ...p };
      },
    };
  }

  function createButtonComponent(props) {
    const p = props && typeof props === "object" ? props : {};
    return {
      type: BUTTON_TYPE,
      get action() {
        return p.action || "none";
      },
      get playId() {
        return p.playId || "";
      },
      get props() {
        return { ...p };
      },
    };
  }

  function resolveComponentKey(name) {
    const key = String(name ?? "").trim();
    if (!key) return "";
    const lower = key.toLowerCase();
    if (lower === "transform" || key === TRANSFORM_TYPE) return TRANSFORM_TYPE;
    if (lower === "shape" || key === SHAPE_TYPE) return SHAPE_TYPE;
    if (lower === "text" || key === TEXT_TYPE) return TEXT_TYPE;
    if (lower === "button" || key === BUTTON_TYPE) return BUTTON_TYPE;
    return key;
  }

  function createCtx(ent, el, options, componentMap, instanceProps) {
    const opts = options && typeof options === "object" ? options : {};
    const map = componentMap instanceof Map ? componentMap : new Map();
    const props =
      instanceProps && typeof instanceProps === "object"
        ? Object.freeze({ ...instanceProps })
        : Object.freeze({});
    const ctx = {
      entity: freezeEntityView(ent),
      element: el,
      /** 本脚本实例的 Inspector 字段（schema 默认 ∪ fields） */
      props: props,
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
      openScreen(overlayId) {
        if (typeof opts.openScreen === "function") opts.openScreen(overlayId);
      },
      closeScreen(overlayId) {
        if (typeof opts.closeScreen === "function") opts.closeScreen(overlayId);
      },
    };

    // GameApi 门面：screen / save / settings（与官方 UI 共用能力层）
    const gameApi =
      typeof globalThis !== "undefined" ? globalThis.GameApi || null : null;
    if (gameApi && typeof gameApi.attachToCtx === "function") {
      gameApi.attachToCtx(ctx, opts);
      // 与 ctx.screen 对齐，供 Button 与旧代码调用
      if (ctx.screen) {
        ctx.openScreen = function openScreen(overlayId) {
          return ctx.screen.open(overlayId);
        };
        ctx.closeScreen = function closeScreen(overlayId) {
          return ctx.screen.close(overlayId);
        };
      }
    } else {
      ctx.screen = null;
      ctx.save = null;
      ctx.settings = null;
    }

    return ctx;
  }

  function entityHasScriptBehaviour(ent) {
    const list = Array.isArray(ent?.behaviours) ? ent.behaviours : [];
    return list.some((b) => b && b.type === "script" && b.props?.behaviourId);
  }

  function entityHasButtonBehaviour(ent) {
    if (getUICore()?.entityHasButtonBehaviour) {
      return getUICore().entityHasButtonBehaviour(ent);
    }
    const list = Array.isArray(ent?.behaviours) ? ent.behaviours : [];
    return list.some((b) => b && b.type === "button");
  }

  function findBuiltinProps(ent, type) {
    const list = Array.isArray(ent?.behaviours) ? ent.behaviours : [];
    const hit = list.find((b) => b && b.type === type);
    return hit && hit.props ? hit.props : null;
  }

  function runButtonAction(ctx, buttonProps) {
    if (!buttonProps) return;
    if (buttonProps.action === "openPlay") {
      const playId = String(buttonProps.playId || "").trim();
      if (playId) ctx.openPlay(playId);
      return;
    }
    if (buttonProps.action === "openScreen") {
      const screenId = String(buttonProps.screenId || "").trim();
      if (screenId && typeof ctx.openScreen === "function") ctx.openScreen(screenId);
      return;
    }
    if (buttonProps.action === "closeScreen") {
      const screenId = String(buttonProps.screenId || "").trim();
      if (typeof ctx.closeScreen === "function") ctx.closeScreen(screenId || undefined);
    }
  }

  function findEntityElement(doc, entityId, screenId) {
    let hostId = "ui-entities";
    if (getUICore()?.uiEntitiesHostId) {
      hostId = getUICore().uiEntitiesHostId(screenId || "title") || hostId;
    }
    const host = doc.getElementById(hostId);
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
        safeCallInstance(`${inst.id}.onDisable`, inst.instance, "onDisable");
        safeCallInstance(`${inst.id}.onDetach`, inst.instance, "onDetach");
      }
    }
    mountState = null;
  }

  /**
   * 挂载当前屏 entities（脚本生命周期 + 可选 Button 点击）。
   * 调用前应已 renderUiEntities，并尽量先 loadScriptsFromUi。
   * entity 共享 componentMap；每个 script 独立实例与 ctx.props。
   * 点击：仅 Button.action（脚本不处理点击）。
   * @param {Document} doc
   * @param {object} cfg
   * @param {string} [screenId]
   * @param {object} [options] getVar / setVar / openPlay / onTransformChange
   */
  function mount(doc, cfg, screenId, options) {
    if (!doc) return;
    const sid = screenId || "title";
    if (mountState) unmount();

    const entities = getUICore()?.getEntities
      ? getUICore().getEntities(cfg, sid)
      : [];
    const entries = [];

    for (const ent of entities) {
      if (!ent || ent.editor?.visible === false) continue;
      const el = findEntityElement(doc, ent.id, sid);
      if (!el) continue;

      const scriptBehs = (ent.behaviours || []).filter(
        (b) => b && b.type === "script" && b.props?.behaviourId,
      );
      const buttonProps = findBuiltinProps(ent, "button");
      const hasButton = !!buttonProps;
      if (!scriptBehs.length && !hasButton) continue;

      const componentMap = new Map();
      componentMap.set(TRANSFORM_TYPE, createTransformComponent(ent, el, options));

      const shapeProps = findBuiltinProps(ent, "shape");
      if (shapeProps) componentMap.set(SHAPE_TYPE, createShapeComponent(shapeProps));
      const textProps = findBuiltinProps(ent, "text");
      if (textProps) componentMap.set(TEXT_TYPE, createTextComponent(textProps));
      if (buttonProps) componentMap.set(BUTTON_TYPE, createButtonComponent(buttonProps));

      const instances = [];
      const sharedCtx = createCtx(ent, el, options, componentMap);

      for (const beh of scriptBehs) {
        const id = String(beh.props.behaviourId).trim();
        const def = get(id);
        if (!def || typeof def.Class !== "function") {
          console.warn(`[EntityBehaviour] 未注册的 behaviour: ${id}`);
          continue;
        }
        const instanceProps = resolveInstanceProps(
          def.propsSchema,
          beh.props && beh.props.fields,
        );
        componentMap.set(id, createScriptComponent(id, instanceProps));
        const ctx = createCtx(ent, el, options, componentMap, instanceProps);
        let instance = null;
        try {
          instance = new def.Class(ctx);
        } catch (e) {
          console.error(`[EntityBehaviour] new ${id} 失败:`, e);
          continue;
        }
        safeCallInstance(`${id}.onAttach`, instance, "onAttach");
        safeCallInstance(`${id}.onEnable`, instance, "onEnable");
        instances.push({ id, def, ctx, instance });
      }

      if (!instances.length && !hasButton) continue;

      let clickHandler = null;
      if (hasButton) {
        clickHandler = (ev) => {
          ev.stopPropagation();
          runButtonAction(sharedCtx, buttonProps);
        };
        el.addEventListener("click", clickHandler);
        markInteractive(el, true);
      }

      entries.push({
        entityId: ent.id,
        el,
        instances,
        componentMap,
        clickHandler,
        buttonProps,
      });
    }

    mountState = { doc, screenId: sid, entries, options: options || {} };
  }

  /** 测试用 */
  function _resetForTests() {
    unmount();
    registry.clear();
    loadedScriptUrls.clear();
    warnedLegacyOnClick = false;
  }

  function _getMountStateForTests() {
    return mountState;
  }

  EntityBehaviour.register = register;
  EntityBehaviour.define = define;
  EntityBehaviour.get = get;
  EntityBehaviour.getPropsSchema = getPropsSchema;
  EntityBehaviour.has = has;
  EntityBehaviour.listIds = listIds;
  EntityBehaviour.defaultScriptSrc = defaultScriptSrc;
  EntityBehaviour.resolveScriptSrc = resolveScriptSrc;
  EntityBehaviour.collectScriptUrls = collectScriptUrls;
  EntityBehaviour.loadScript = loadScript;
  EntityBehaviour.loadScriptsFromUi = loadScriptsFromUi;
  EntityBehaviour.normalizePropsSchema = normalizePropsSchema;
  EntityBehaviour.resolveInstanceProps = resolveInstanceProps;
  EntityBehaviour.mount = mount;
  EntityBehaviour.unmount = unmount;
  EntityBehaviour.entityHasScriptBehaviour = entityHasScriptBehaviour;
  EntityBehaviour.entityHasButtonBehaviour = entityHasButtonBehaviour;
  EntityBehaviour.DEFAULT_SCRIPT_DIR = DEFAULT_SCRIPT_DIR;
  EntityBehaviour.TRANSFORM_TYPE = TRANSFORM_TYPE;
  EntityBehaviour.SHAPE_TYPE = SHAPE_TYPE;
  EntityBehaviour.TEXT_TYPE = TEXT_TYPE;
  EntityBehaviour.BUTTON_TYPE = BUTTON_TYPE;
  EntityBehaviour._resetForTests = _resetForTests;
  EntityBehaviour._getMountStateForTests = _getMountStateForTests;

  return EntityBehaviour;
});
