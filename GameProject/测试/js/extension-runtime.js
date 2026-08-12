/**
 * 项目扩展运行时宿主 — 加载 script 扩展、注册指令与 HUD 行为。
 * 扩展脚本在加载时调用 VNExtension.activate(id, setup)。
 */
(function (global) {
  "use strict";

  /** commandId → { handler, blocking, extensionId } */
  const commandHandlers = new Map();
  /** actionId → handler */
  const hudHandlers = new Map();

  let getEngineRef = () => null;

  function createCommandContext(engine, cmd) {
    const vars = engine?.vars && typeof engine.vars === "object" ? engine.vars : {};
    return {
      engine,
      vars,
      commandId: cmd.commandId,
      args: cmd.args || "",
      getVar(name) {
        return vars[String(name ?? "").trim()];
      },
      setVar(name, value) {
        const key = String(name ?? "").trim();
        if (!key || !engine) return;
        if (!engine.vars || typeof engine.vars !== "object") engine.vars = {};
        engine.vars[key] = value;
      },
    };
  }

  function createApi(extensionId) {
    return {
      extensionId,
      registerCommand(commandId, handler, options = {}) {
        const id = String(commandId ?? "").trim();
        if (!id || typeof handler !== "function") return;
        commandHandlers.set(id, {
          handler,
          blocking: options.blocking !== false,
          extensionId,
        });
      },
      registerHudAction(actionId, handler) {
        const id = String(actionId ?? "").trim();
        if (!id || typeof handler !== "function") return;
        hudHandlers.set(id, handler);
      },
      getVar(name) {
        const engine = getEngineRef();
        return engine?.vars?.[String(name ?? "").trim()];
      },
      setVar(name, value) {
        const engine = getEngineRef();
        const key = String(name ?? "").trim();
        if (!key || !engine) return;
        if (!engine.vars || typeof engine.vars !== "object") engine.vars = {};
        engine.vars[key] = value;
      },
    };
  }

  /**
   * 扩展入口：在 extensions/<id>/index.js 顶层调用。
   * @param {string} extensionId 须与 manifest 中 script 扩展 id 一致
   * @param {(api: object) => void} setup
   */
  function activate(extensionId, setup) {
    const id = String(extensionId ?? "").trim();
    if (!id || typeof setup !== "function") return;
    try {
      setup(createApi(id));
    } catch (e) {
      console.error(`[VNExtension] activate("${id}") 失败:`, e);
    }
  }

  function injectScript(src) {
    return new Promise((resolve, reject) => {
      const url = String(src ?? "").trim();
      if (!url) {
        resolve();
        return;
      }
      const el = document.createElement("script");
      el.src = url;
      el.async = false;
      el.onload = () => resolve();
      el.onerror = () => reject(new Error(`扩展脚本加载失败: ${url}`));
      document.head.appendChild(el);
    });
  }

  /**
   * 按 manifest 顺序加载 type=script 扩展。
   * @param {object} manifest ExtensionCore 归一化后的 manifest
   */
  async function loadScriptExtensions(manifest) {
    if (!manifest || typeof ExtensionCore === "undefined") return;
    const scripts = ExtensionCore.listByType(manifest, "script");
    for (const ext of scripts) {
      try {
        await injectScript(ext.entry);
      } catch (e) {
        console.error(`[VNExtension] 加载 ${ext.id} 失败:`, e);
      }
    }
  }

  /**
   * 执行剧本 [扩展：commandId] 指令。
   * @param {object} cmd
   * @param {object} engine ScriptEngine 实例
   */
  async function executeExtensionCall(cmd, engine) {
    const commandId = String(cmd?.commandId ?? "").trim();
    const entry = commandHandlers.get(commandId);
    if (!entry) {
      console.warn("[VNExtension] 未注册的扩展指令:", commandId);
      return;
    }
    const ctx = createCommandContext(engine, cmd);
    try {
      const result = entry.handler(ctx);
      if (result && typeof result.then === "function") {
        await result;
      }
    } catch (e) {
      console.error(`[VNExtension] 指令 ${commandId} 执行失败:`, e);
    }
  }

  function isExtensionCallBlocking(cmd) {
    const commandId = String(cmd?.commandId ?? "").trim();
    const entry = commandHandlers.get(commandId);
    if (!entry) return true;
    return entry.blocking !== false;
  }

  function getHudHandler(actionId) {
    return hudHandlers.get(String(actionId ?? "").trim()) || null;
  }

  /**
   * 在 game-hud 挂载 manifest 声明的 HUD 按钮。
   * @param {object} manifest
   * @param {object} engine
   */
  function mountHudExtensions(manifest, engine) {
    if (!manifest || typeof ExtensionCore === "undefined") return;
    const hudRoot = document.getElementById("game-hud");
    if (!hudRoot) return;

    let bar = hudRoot.querySelector(".vn-ext-hud-bar");
    if (!bar) {
      bar = document.createElement("div");
      bar.className = "vn-ext-hud-bar";
      hudRoot.appendChild(bar);
    }
    bar.innerHTML = "";

    const items = ExtensionCore.listByType(manifest, "hud");
    for (const ext of items) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "vn-ext-hud-btn";
      btn.textContent = ext.label || ext.name || ext.action;
      btn.title = ext.name || ext.action;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const handler = getHudHandler(ext.action);
        if (!handler) {
          console.warn("[VNExtension] 未注册的 HUD 行为:", ext.action);
          return;
        }
        try {
          const ctx = createCommandContext(engine, { commandId: ext.action, args: "" });
          handler(ctx);
        } catch (err) {
          console.error(`[VNExtension] HUD ${ext.action} 失败:`, err);
        }
      });
      bar.appendChild(btn);
    }
    bar.hidden = items.length === 0;
  }

  function bindEngine(getEngine) {
    getEngineRef = typeof getEngine === "function" ? getEngine : () => null;
  }

  function resetForTests() {
    commandHandlers.clear();
    hudHandlers.clear();
    getEngineRef = () => null;
  }

  const api = {
    activate,
    loadScriptExtensions,
    executeExtensionCall,
    isExtensionCallBlocking,
    mountHudExtensions,
    bindEngine,
    getHudHandler,
    resetForTests,
  };

  global.VNExtension = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
