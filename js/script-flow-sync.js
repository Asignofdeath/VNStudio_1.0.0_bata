/**
 * 剧本列表 ↔ 剧本导图节点 双向同步
 */
(function (global) {
  "use strict";

  const SCENE_BORDER = "═══════════════════════════════════════";

  function editorText(key, vars) {
    if (typeof StudioLocale !== "undefined") {
      const text = StudioLocale.getText(`scriptEditor.${key}`, vars);
      if (text) return text;
    }
    const zh = {
      "flowHints.draftNoDisk": "本地草稿（未找到磁盘文件）",
      "flowHints.template": "未找到磁盘文件，已用模板",
      "flowHints.fromDisk": "已从磁盘加载",
      "flowHints.synced": "已与磁盘同步",
      "flowHints.fromDiskExternal": "已从磁盘加载（检测到外部修改）",
      "flowHints.draftUnsynced": "本地草稿（与磁盘不同，可点「重载磁盘」）",
      "flowWarnings.noNode": "含跳转剧本，但导图里没有「{name}」节点",
      "flowWarnings.noJumpEdge": "跳转「{jump}」在导图无对应 jump 连线（编译或打开导图同步）",
    };
    const template = zh[key] || "";
    if (!vars) return template;
    return template.replace(/\{(\w+)\}/g, (_, k) => (vars[k] == null ? "" : String(vars[k])));
  }

  function flowKey(gameId) {
    return `vn_flow_${gameId}`;
  }

  function listKey(gameId) {
    return `vn_scripts_list_${gameId}`;
  }

  function draftKey(gameId, name) {
    return `vn_script_draft_${gameId}_${name}`;
  }

  function draftMetaKey(gameId, name) {
    return `vn_script_draft_meta_${gameId}_${name}`;
  }

  function readDraftMeta(gameId, name) {
    try {
      const raw = localStorage.getItem(draftMetaKey(gameId, name));
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function writeDraftMeta(gameId, name, meta) {
    localStorage.setItem(draftMetaKey(gameId, name), JSON.stringify(meta));
  }

  function clearDraftMeta(gameId, name) {
    localStorage.removeItem(draftMetaKey(gameId, name));
  }

  function newScriptTemplate(name) {
    if (typeof global.ScriptCommands !== "undefined") {
      return global.ScriptCommands.newScriptTemplate(
        name,
        global.ScriptCommands.getActiveLocale(),
      );
    }
    return `${SCENE_BORDER}
场景：${name}
时间：
${SCENE_BORDER}

`;
  }

  function readScriptList(gameId, fallback = []) {
    try {
      const raw = localStorage.getItem(listKey(gameId));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) return parsed;
      }
    } catch { /* ignore */ }
    return [...fallback];
  }

  function writeScriptList(gameId, scripts) {
    localStorage.setItem(listKey(gameId), JSON.stringify(scripts));
  }

  async function persistScriptList(folder, scripts) {
    const list = Array.isArray(scripts) ? scripts : [];
    if (folder && global.ProjectLoader) {
      try {
        if (await ProjectLoader.isServerMode()) {
          const result = await ProjectLoader.putScripts(folder, list);
          return result?.scripts || list;
        }
      } catch (e) {
        console.warn("[script-flow-sync] 保存剧本列表到磁盘失败:", e);
      }
    }
    return list;
  }

  async function writeScriptListToDisk(gameId, folder, scripts) {
    const list = await persistScriptList(folder, scripts);
    writeScriptList(gameId, list);
    return list;
  }

  function uniqueScriptName(scripts, base = "新剧本") {
    if (!scripts.includes(base)) return base;
    let i = 2;
    while (scripts.includes(`${base}${i}`)) i++;
    return `${base}${i}`;
  }

  async function loadFlow(gameId, folder) {
    const key = flowKey(gameId);
    let localGraph = null;
    try {
      const raw = localStorage.getItem(key);
      if (raw) localGraph = FlowGraphCore.normalizeGraphPayload(JSON.parse(raw));
    } catch { /* ignore */ }

    if (folder && global.ProjectLoader) {
      try {
        const server = await ProjectLoader.isServerMode();
        if (server) {
          const result = await ProjectLoader.getFlow(folder);
          if (result?.graph) {
            let graph = FlowGraphCore.normalizeGraphPayload(result.graph);
            if (
              !result.exists &&
              localGraph &&
              FlowGraphCore.graphHasUserContent(localGraph)
            ) {
              graph = localGraph;
              await saveFlow(gameId, folder, graph);
            } else {
              localStorage.setItem(key, JSON.stringify(graph));
            }
            return graph;
          }
        }
      } catch (e) {
        console.warn("[script-flow-sync] 读取 flow 失败:", e);
      }
    }

    if (localGraph) return localGraph;
    return FlowGraphCore.defaultGraph();
  }

  async function saveFlow(gameId, folder, graph) {
    const data = FlowGraphCore.normalizeGraphPayload(graph);
    localStorage.setItem(flowKey(gameId), JSON.stringify(data));
    if (folder && global.ProjectLoader) {
      try {
        const server = await ProjectLoader.isServerMode();
        if (server) await ProjectLoader.saveFlow(folder, data);
      } catch (e) {
        console.warn("[script-flow-sync] 保存 flow 失败:", e);
      }
    }
    return data;
  }

  async function mutateFlow(gameId, folder, mutator) {
    const graph = await loadFlow(gameId, folder);
    const next = mutator(FlowGraphCore.normalizeGraphPayload(graph));
    await saveFlow(gameId, folder, next);
    return next;
  }

  function ensureScriptDraft(gameId, name, template) {
    const key = draftKey(gameId, name);
    if (localStorage.getItem(key) === null) {
      localStorage.setItem(key, template ?? newScriptTemplate(name));
    }
  }

  function renameScriptDraft(gameId, oldName, newName) {
    const oldKey = draftKey(gameId, oldName);
    const draft = localStorage.getItem(oldKey);
    if (draft !== null) {
      localStorage.setItem(draftKey(gameId, newName), draft);
      localStorage.removeItem(oldKey);
    } else {
      ensureScriptDraft(gameId, newName);
    }
    const oldMeta = readDraftMeta(gameId, oldName);
    if (oldMeta) {
      writeDraftMeta(gameId, newName, oldMeta);
      clearDraftMeta(gameId, oldName);
    }
  }

  function removeScriptDraft(gameId, name) {
    localStorage.removeItem(draftKey(gameId, name));
    clearDraftMeta(gameId, name);
  }

  function addScriptLocal(gameId, name, template) {
    const trimmed = String(name).trim();
    if (!trimmed) return readScriptList(gameId);
    const scripts = readScriptList(gameId, []);
    if (!scripts.includes(trimmed)) {
      scripts.push(trimmed);
      writeScriptList(gameId, scripts);
      ensureScriptDraft(gameId, trimmed, template);
    }
    return scripts;
  }

  async function addScript(gameId, folder, name, template) {
    const trimmed = String(name).trim();
    if (!trimmed) return readScriptList(gameId, []);

    if (folder && global.ProjectLoader && (await ProjectLoader.isServerMode())) {
      try {
        const result = await ProjectLoader.createScript(
          folder,
          trimmed,
          template ?? newScriptTemplate(trimmed),
        );
        const scripts = result?.scripts || [trimmed];
        writeScriptList(gameId, scripts);
        ensureScriptDraft(gameId, trimmed, template);
        return scripts;
      } catch (e) {
        console.warn("[script-flow-sync] 创建剧本失败:", e);
        throw e;
      }
    }

    return addScriptLocal(gameId, trimmed, template);
  }

  function removeScriptLocal(gameId, name) {
    const trimmed = String(name).trim();
    if (!trimmed) return readScriptList(gameId);
    const scripts = readScriptList(gameId, []).filter((s) => s !== trimmed);
    writeScriptList(gameId, scripts);
    removeScriptDraft(gameId, trimmed);
    return scripts;
  }

  async function removeScript(gameId, folder, name) {
    const trimmed = String(name).trim();
    if (!trimmed) return readScriptList(gameId, []);

    if (folder && global.ProjectLoader && (await ProjectLoader.isServerMode())) {
      try {
        const result = await ProjectLoader.deleteScript(folder, trimmed);
        const scripts = result?.scripts || [];
        writeScriptList(gameId, scripts);
        removeScriptDraft(gameId, trimmed);
        return scripts;
      } catch (e) {
        console.warn("[script-flow-sync] 删除剧本失败:", e);
        throw e;
      }
    }

    return removeScriptLocal(gameId, trimmed);
  }

  function renameScriptLocal(gameId, oldName, newName) {
    const oldN = String(oldName).trim();
    const newN = String(newName).trim();
    if (!oldN || !newN || oldN === newN) return readScriptList(gameId);
    const scripts = readScriptList(gameId, []);
    const idx = scripts.indexOf(oldN);
    if (idx === -1) return scripts;
    if (scripts.includes(newN)) return scripts;
    scripts[idx] = newN;
    writeScriptList(gameId, scripts);
    renameScriptDraft(gameId, oldN, newN);
    return scripts;
  }

  async function renameScript(gameId, folder, oldName, newName) {
    const oldN = String(oldName).trim();
    const newN = String(newName).trim();
    if (!oldN || !newN || oldN === newN) return readScriptList(gameId, []);

    if (folder && global.ProjectLoader && (await ProjectLoader.isServerMode())) {
      try {
        const result = await ProjectLoader.renameScript(folder, oldN, newN);
        const scripts = result?.scripts || readScriptList(gameId, []);
        writeScriptList(gameId, scripts);
        renameScriptDraft(gameId, oldN, newN);
        return scripts;
      } catch (e) {
        console.warn("[script-flow-sync] 重命名剧本失败:", e);
        throw e;
      }
    }

    return renameScriptLocal(gameId, oldN, newN);
  }

  function collectScriptNamesForJumpScan(scriptList, graph) {
    const names = new Set(Array.isArray(scriptList) ? scriptList : []);
    for (const node of graph?.nodes || []) {
      if (!FlowGraphCore.isScriptNode(node)) continue;
      const binding = FlowGraphCore.scriptBinding(node);
      if (binding) names.add(binding);
    }
    return [...names];
  }

  async function readDiskScript(game, folder, name) {
    if (folder && global.ProjectLoader) {
      try {
        if (await ProjectLoader.isServerMode()) {
          const result = await ProjectLoader.getScriptSource(folder, name);
          if (result?.exists && result.text != null) {
            return { text: result.text, mtimeMs: result.mtimeMs ?? null };
          }
          return { text: null, mtimeMs: null };
        }
      } catch { /* fall through */ }
    }

    const root = game?.root || (folder ? `GameProject/${folder}` : null);
    if (!root) return { text: null, mtimeMs: null };

    try {
      const url = `${root}/文本/${encodeURIComponent(name)}.script.txt?t=${Date.now()}`;
      const res = await fetch(url);
      if (!res.ok) return { text: null, mtimeMs: null };
      const text = await res.text();
      const lm = res.headers.get("Last-Modified");
      const mtimeMs = lm ? Date.parse(lm) || null : null;
      return { text, mtimeMs };
    } catch {
      return { text: null, mtimeMs: null };
    }
  }

  async function resolveScriptContent(gameId, folder, game, name) {
    const draft = localStorage.getItem(draftKey(gameId, name));
    const meta = readDraftMeta(gameId, name);
    const disk = await readDiskScript(game, folder, name);

    if (disk.text == null) {
      if (draft !== null && draft !== "") {
        return { text: draft, source: "draft", hint: editorText("flowHints.draftNoDisk") };
      }
      return { text: newScriptTemplate(name), source: "template", hint: editorText("flowHints.template") };
    }

    if (draft === null || draft === "") {
      return { text: disk.text, source: "disk", hint: editorText("flowHints.fromDisk") };
    }

    if (draft === disk.text) {
      return { text: disk.text, source: "disk", hint: editorText("flowHints.synced") };
    }

    const diskChanged =
      disk.mtimeMs != null &&
      meta?.diskMtime != null &&
      disk.mtimeMs > meta.diskMtime;

    // 草稿优先：仅当磁盘在外部被改动（mtime 晚于上次写入磁盘时记录的值）才覆盖草稿
    if (diskChanged) {
      return {
        text: disk.text,
        source: "disk",
        hint: editorText("flowHints.fromDiskExternal"),
        overwriteDraft: true,
      };
    }

    return {
      text: draft,
      source: "draft",
      hint: editorText("flowHints.draftUnsynced"),
    };
  }

  async function readScriptText(gameId, folder, game, name) {
    const resolved = await resolveScriptContent(gameId, folder, game, name);
    return resolved.text;
  }

  async function buildJumpMap(gameId, folder, game, scriptList, graph) {
    const map = {};
    let scriptsRead = 0;
    if (typeof ScriptCompiler === "undefined") {
      return { map, scriptsRead };
    }

    const scripts = collectScriptNamesForJumpScan(scriptList, graph);
    for (const name of scripts) {
      const text = await readScriptText(gameId, folder, game, name);
      if (!text) continue;
      scriptsRead++;
      const result = ScriptCompiler.compileSafe(text, {
        id: name,
        title: name,
        scripts,
      });
      if (!result.ok) continue;
      const targets = ScriptCompiler.collectJumpTargets(result.script.steps);
      if (targets.length) map[name] = targets;
    }
    return { map, scriptsRead };
  }

  async function applyJumpConnections(graph, gameId, folder, game, scriptList) {
    let g = FlowGraphCore.normalizeGraphPayload(graph);

    if (typeof ScriptCompiler === "undefined") {
      if (folder && global.ProjectLoader) {
        try {
          if (await ProjectLoader.isServerMode()) {
            const synced = await ProjectLoader.syncFlowJumps(folder);
            if (synced?.graph) {
              const reconciled = FlowGraphCore.reconcileScriptsAndGraph(
                synced.graph,
                scriptList,
              );
              return reconciled.graph;
            }
          }
        } catch (e) {
          console.warn("[script-flow-sync] 服务端同步 jump 连线失败:", e);
        }
      }
      return g;
    }

    const { map: jumpMap, scriptsRead } = await buildJumpMap(
      gameId,
      folder,
      game,
      scriptList,
      g,
    );

    const hasScriptJumps = g.connections.some(
      (c) => isJumpConnection(c),
    );
    if (scriptsRead === 0 && hasScriptJumps) return g;

    return FlowGraphCore.syncJumpConnections(g, jumpMap);
  }

  async function reconcile(gameId, folder, scriptList, game) {
    const graph = await loadFlow(gameId, folder);
    const result = FlowGraphCore.reconcileScriptsAndGraph(graph, scriptList);
    result.graph = await applyJumpConnections(
      result.graph,
      gameId,
      folder,
      game,
      result.scripts,
    );
    const listChanged =
      JSON.stringify(result.scripts) !== JSON.stringify(scriptList);
    const graphChanged = JSON.stringify(result.graph) !== JSON.stringify(graph);
    if (listChanged || graphChanged) {
      await writeScriptListToDisk(gameId, folder, result.scripts);
    } else if (folder) {
      writeScriptList(gameId, result.scripts);
    }
    if (graphChanged) await saveFlow(gameId, folder, result.graph);
    return result;
  }

  async function syncFlowJumps(gameId, folder, scriptList, game) {
    const graph = await loadFlow(gameId, folder);
    const next = await applyJumpConnections(
      graph,
      gameId,
      folder,
      game,
      scriptList,
    );
    await saveFlow(gameId, folder, next);
    return next;
  }

  async function onScriptCreated(gameId, folder, scriptName, text) {
    const name = String(scriptName).trim();
    if (!name) return;
    try {
      await addScript(gameId, folder, name, text);
    } catch {
      ensureScriptDraft(gameId, name, text);
    }
    await mutateFlow(gameId, folder, (g) => FlowGraphCore.ensureScriptNode(g, name));
  }

  async function onScriptDeleted(gameId, folder, scriptName) {
    const name = String(scriptName).trim();
    if (!name) return;
    const server =
      folder && global.ProjectLoader && (await ProjectLoader.isServerMode());
    if (server) {
      await removeScript(gameId, folder, name);
      return;
    }
    removeScriptLocal(gameId, name);
    await mutateFlow(gameId, folder, (g) => FlowGraphCore.removeScriptNode(g, name));
  }

  async function onScriptRenamed(gameId, folder, oldName, newName) {
    const oldN = String(oldName).trim();
    const newN = String(newName).trim();
    if (!oldN || !newN || oldN === newN) return;
    const server =
      folder && global.ProjectLoader && (await ProjectLoader.isServerMode());
    if (server) {
      await renameScript(gameId, folder, oldN, newN);
      return;
    }
    renameScriptLocal(gameId, oldN, newN);
    await mutateFlow(gameId, folder, (g) =>
      FlowGraphCore.renameScriptBinding(g, oldN, newN),
    );
  }

  async function loadDefaultScripts(game) {
    const root = game?.root || (game?.folder ? `GameProject/${game.folder}` : null);
    if (root) {
      try {
        const res = await fetch(`${root}/project.json`);
        if (res.ok) {
          const proj = await res.json();
          if (Array.isArray(proj.scripts) && proj.scripts.length) return proj.scripts;
        }
      } catch { /* file:// or missing */ }
      try {
        const res = await fetch(`${root}/js/scripts-manifest.js`);
        if (res.ok) {
          const text = await res.text();
          const m = text.match(/VN_SCRIPTS_MANIFEST\s*=\s*(\[[^\]]*\])/);
          if (m) {
            const list = JSON.parse(m[1]);
            if (Array.isArray(list) && list.length) return list;
          }
        }
      } catch { /* ignore */ }
    }
    return [];
  }

  async function loadScriptRegistry(gameId, game) {
    const folder = game?.folder;

    if (folder && global.ProjectLoader) {
      try {
        if (await ProjectLoader.isServerMode()) {
          const result = await ProjectLoader.getScripts(folder);
          if (Array.isArray(result?.scripts) && result.scripts.length) {
            writeScriptList(gameId, result.scripts);
            return result.scripts;
          }
        }
      } catch (e) {
        console.warn("[script-flow-sync] 读取磁盘剧本列表失败:", e);
      }
    }

    const defaults = await loadDefaultScripts(game);
    const cached = readScriptList(gameId, []);
    if (cached.length) return cached;
    writeScriptList(gameId, defaults);
    return defaults;
  }

  function isJumpConnection(conn) {
    return conn?.type === "jump";
  }

  function jumpTargetsForScript(graph, scriptName) {
    const g = FlowGraphCore.normalizeGraphPayload(graph);
    const node = g.nodes.find(
      (n) =>
        FlowGraphCore.isScriptNode(n) &&
        FlowGraphCore.scriptBinding(n) === scriptName,
    );
    if (!node) return { node: null, targets: [] };

    const nodeById = new Map(g.nodes.map((n) => [n.id, n]));
    const targets = g.connections
      .filter(
        (c) => isJumpConnection(c) && c.fromNodeId === node.id,
      )
      .map((c) => {
        const to = nodeById.get(c.toNodeId);
        return (
          c.caption ||
          (to && FlowGraphCore.isScriptNode(to)
            ? FlowGraphCore.scriptBinding(to)
            : "")
        );
      })
      .filter(Boolean);

    return { node, targets: [...new Set(targets)] };
  }

  function checkJumpWarnings(scriptName, jumpTargets, graph) {
    const warnings = [];
    const name = String(scriptName || "").trim();
    const jumps = [
      ...new Set((jumpTargets || []).map((t) => String(t).trim()).filter(Boolean)),
    ];
    if (!jumps.length) return warnings;

    const { node, targets } = jumpTargetsForScript(graph, name);
    if (!node) {
      warnings.push(editorText("flowWarnings.noNode", { name }));
      return warnings;
    }

    for (const jump of jumps) {
      if (!targets.includes(jump)) {
        warnings.push(editorText("flowWarnings.noJumpEdge", { jump }));
      }
    }
    return warnings;
  }

  async function onScriptNodeAdded(gameId, folder, scriptName) {
    await addScript(gameId, folder, scriptName);
  }

  async function onScriptNodeDeleted(gameId, folder, scriptName) {
    const name = String(scriptName).trim();
    if (!name) return;
    const scripts = readScriptList(gameId, []);
    if (scripts.length <= 1) return;
    await removeScript(gameId, folder, name);
  }

  async function onNodeBindingChanged(gameId, folder, oldName, newName) {
    const oldN = String(oldName ?? "").trim();
    const newN = String(newName ?? "").trim();
    if (!newN) return;

    const scripts = readScriptList(gameId, []);
    if (oldN && oldN !== newN) {
      if (scripts.includes(oldN) && !scripts.includes(newN)) {
        await renameScript(gameId, folder, oldN, newN);
      } else if (!scripts.includes(newN)) {
        await addScript(gameId, folder, newN);
      }
      return;
    }

    if (!scripts.includes(newN)) {
      await addScript(gameId, folder, newN);
    }
  }

  global.ScriptFlowSync = {
    flowKey,
    listKey,
    draftKey,
    draftMetaKey,
    readDraftMeta,
    writeDraftMeta,
    clearDraftMeta,
    readDiskScript,
    resolveScriptContent,
    newScriptTemplate,
    readScriptList,
    writeScriptList,
    writeScriptListToDisk,
    persistScriptList,
    uniqueScriptName,
    loadFlow,
    saveFlow,
    loadDefaultScripts,
    loadScriptRegistry,
    reconcile,
    syncFlowJumps,
    buildJumpMap,
    readScriptText,
    onScriptCreated,
    onScriptDeleted,
    onScriptRenamed,
    onScriptNodeAdded,
    onScriptNodeDeleted,
    onNodeBindingChanged,
    checkJumpWarnings,
    jumpTargetsForScript,
    addScript,
    removeScript,
    renameScript,
  };
})(window);
