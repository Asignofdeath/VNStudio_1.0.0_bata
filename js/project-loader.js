/**
 * 从 GameProject/ 加载游戏（优先走本地服务 API）
 */
(function (global) {
  "use strict";

  const GAMEPROJECT = "GameProject";

  async function fetchJson(url, options) {
    try {
      const res = await fetch(url, options);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        return { error: err.error || res.statusText, status: res.status };
      }
      return { data: await res.json() };
    } catch (e) {
      return { error: e.message };
    }
  }

  async function isServerMode() {
    try {
      const res = await fetch("/api/health");
      return res.ok;
    } catch {
      return false;
    }
  }

  async function loadProjectFromStatic(folder) {
    const proj = await fetchJson(`${GAMEPROJECT}/${encodeURIComponent(folder)}/project.json`);
    if (!proj.data) return null;
    const p = proj.data;
    const scripts = Array.isArray(p.scripts) ? p.scripts : [];
    return {
      id: p.id || `game_${folder}`,
      name: p.name || folder,
      tagline: p.tagline || "",
      description: p.description || "",
      version: p.version || "0.1.0",
      scriptCount: scripts.length,
      lastEdited: p.lastEdited || "",
      root: `${GAMEPROJECT}/${folder}`,
      folder,
      fromDisk: true,
    };
  }

  async function loadFromGameProject() {
    if (await isServerMode()) {
      const result = await fetchJson("/api/projects");
      if (result.data) return result.data;
    }
    return [];
  }

  async function createProject(payload) {
    const result = await fetchJson("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function compileScript(payload) {
    const result = await fetchJson("/api/compile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function compileAll(folder, scripts) {
    const payload = { folder };
    if (Array.isArray(scripts) && scripts.length) payload.scripts = scripts;
    const result = await fetchJson("/api/compile-all", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function exportGameHtml(folder, options = {}) {
    const { onProgress, ...exportOptions } = options;
    const start = await fetchJson("/api/export/html", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, ...exportOptions }),
    });
    if (start.error) throw new Error(start.error);

    const { jobId, steps } = start.data || {};
    if (!jobId) throw new Error("导出未返回任务 ID");

    if (onProgress) {
      onProgress({ step: 0, totalSteps: steps?.length || 0, stepId: null, steps });
    }

    const pollMs = 450;
    while (true) {
      const status = await fetchJson(`/api/export/jobs/${encodeURIComponent(jobId)}`);
      if (status.error) throw new Error(status.error);

      const job = status.data;
      if (onProgress && job) {
        onProgress({
          step: job.step,
          totalSteps: job.totalSteps,
          stepId: job.stepId,
          steps: job.steps || steps,
          done: job.done,
          error: job.error,
        });
      }

      if (job?.done) {
        if (job.error) throw new Error(job.error);
        return job.result;
      }

      await new Promise((resolve) => setTimeout(resolve, pollMs));
    }
  }

  async function getExportJob(jobId) {
    const result = await fetchJson(`/api/export/jobs/${encodeURIComponent(jobId)}`);
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function getElectronExportStatus() {
    const result = await fetchJson("/api/export/electron-status");
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function downloadElectronRuntime() {
    const result = await fetchJson("/api/export/electron-download", { method: "POST" });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function getPublish(folder) {
    const result = await fetchJson(
      `/api/publish?folder=${encodeURIComponent(folder)}`,
    );
    if (result.error) throw new Error(result.error);
    return result.data?.publish;
  }

  async function savePublish(folder, publish) {
    const result = await fetchJson("/api/publish", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, publish }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function uploadPublishIcon(folder, payload) {
    const result = await fetchJson("/api/publish/icon", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, ...payload }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function uploadPublishSplashVideo(folder, payload) {
    const result = await fetchJson("/api/publish/splash-video", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, ...payload }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || "");
        const comma = dataUrl.indexOf(",");
        resolve(comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl);
      };
      reader.onerror = () => reject(reader.error || new Error("读取文件失败"));
      reader.readAsDataURL(file);
    });
  }

  async function addCharacter(folder, name) {
    const result = await fetchJson("/api/characters", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, name }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function addExpression(folder, name) {
    const result = await fetchJson("/api/expressions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, name }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function removeCharacter(folder, name) {
    const result = await fetchJson("/api/characters/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, name }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function removeExpression(folder, name) {
    const result = await fetchJson("/api/expressions/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, name }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function syncFlowJumps(folder) {
    if (await isServerMode()) {
      const result = await fetchJson("/api/flow/sync-jumps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ folder }),
      });
      if (result.error) throw new Error(result.error);
      return result.data;
    }
    return null;
  }

  async function getScripts(folder) {
    if (await isServerMode()) {
      const result = await fetchJson(
        `/api/scripts?folder=${encodeURIComponent(folder)}`,
      );
      if (result.error) throw new Error(result.error);
      return result.data;
    }
    return null;
  }

  async function putScripts(folder, scripts) {
    const result = await fetchJson("/api/scripts", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, scripts }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function getScriptSource(folder, name) {
    if (await isServerMode()) {
      const result = await fetchJson(
        `/api/scripts/source?folder=${encodeURIComponent(folder)}&name=${encodeURIComponent(name)}`,
      );
      if (result.error) throw new Error(result.error);
      return result.data;
    }
    return null;
  }

  async function saveScriptSource(folder, name, text) {
    const result = await fetchJson("/api/scripts/source", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, name, text }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function getScriptLan(folder, name, locale) {
    const result = await fetchJson(
      `/api/scripts/lan?folder=${encodeURIComponent(folder)}&name=${encodeURIComponent(name)}&locale=${encodeURIComponent(locale)}`,
    );
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function saveScriptLan(folder, name, locale, text) {
    const result = await fetchJson("/api/scripts/lan", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, name, locale, text }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function buildScriptLanSkeleton(folder, name, locale) {
    const result = await fetchJson("/api/scripts/lan/skeleton", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, name, locale }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function createScript(folder, name, text) {
    const result = await fetchJson("/api/scripts/create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, name, text }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function renameScript(folder, oldName, newName) {
    const result = await fetchJson("/api/scripts/rename", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, oldName, newName }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function deleteScript(folder, name) {
    const result = await fetchJson("/api/scripts/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, name }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function getVariables(folder) {
    if (await isServerMode()) {
      const result = await fetchJson(
        `/api/variables?folder=${encodeURIComponent(folder)}`,
      );
      if (result.error) throw new Error(result.error);
      return result.data;
    }
    try {
      const res = await fetch(`${GAMEPROJECT}/${encodeURIComponent(folder)}/project.json`);
      if (!res.ok) return { variables: [] };
      const proj = await res.json();
      return { variables: Array.isArray(proj.variables) ? proj.variables : [] };
    } catch {
      return { variables: [] };
    }
  }


  async function createVariable(folder, payload) {
    const result = await fetchJson("/api/variables/create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, ...payload }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function updateVariable(folder, id, patch) {
    const result = await fetchJson("/api/variables/update", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, id, ...patch }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function deleteVariable(folder, id) {
    const result = await fetchJson("/api/variables/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, id }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function getResources(folder) {
    if (await isServerMode()) {
      const result = await fetchJson(
        `/api/resources?folder=${encodeURIComponent(folder)}`,
      );
      if (result.error) throw new Error(result.error);
      return result.data;
    }
    try {
      const res = await fetch(`${GAMEPROJECT}/${encodeURIComponent(folder)}/resources.json`);
      if (!res.ok) {
        return { resources: { version: 1, sprites: [], images: [], videos: [], audio: [], backgroundGroups: [] } };
      }
      return { resources: await res.json() };
    } catch {
      return { resources: { version: 1, sprites: [], images: [], videos: [], audio: [], backgroundGroups: [] } };
    }
  }

  async function saveResources(folder, resources) {
    const result = await fetchJson("/api/resources", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, resources }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function uploadResource(payload) {
    const result = await fetchJson("/api/resources/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function deleteResource(payload) {
    const result = await fetchJson("/api/resources/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function getUi(folder) {
    if (await isServerMode()) {
      const result = await fetchJson(`/api/ui?folder=${encodeURIComponent(folder)}`);
      if (result.error) throw new Error(result.error);
      return result.data;
    }
    try {
      const res = await fetch(`${GAMEPROJECT}/${encodeURIComponent(folder)}/ui.json`);
      if (!res.ok) {
        return { ui: typeof UICore !== "undefined" ? UICore.defaultUi() : null };
      }
      return { ui: await res.json() };
    } catch {
      return { ui: typeof UICore !== "undefined" ? UICore.defaultUi() : null };
    }
  }

  async function saveUi(folder, ui) {
    const result = await fetchJson("/api/ui", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, ui }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function getAnimationOverview(folder, animId) {
    let url = `/api/animation?folder=${encodeURIComponent(folder)}`;
    if (animId) url += `&animId=${encodeURIComponent(animId)}`;
    if (await isServerMode()) {
      const result = await fetchJson(url);
      if (result.error) throw new Error(result.error);
      return result.data;
    }
    const base = `${GAMEPROJECT}/${encodeURIComponent(folder)}/${AnimationCore.ANIMATIONS_DIR}`;
    let index = AnimationCore.defaultIndex();
    let indexExists = false;
    try {
      const res = await fetch(`${base}/${AnimationCore.INDEX_FILE}`);
      if (res.ok) {
        index = AnimationCore.normalizeIndex(await res.json());
        indexExists = true;
      }
    } catch {
      /* ignore */
    }
    const activeId = animId || index.activeAnimationId || null;
    let animation = null;
    let animationExists = false;
    if (activeId) {
      try {
        const res = await fetch(`${base}/${encodeURIComponent(activeId)}/${AnimationCore.ANIMATION_FILE}`);
        if (res.ok) {
          animation = AnimationCore.normalizeAnimation(await res.json());
          animationExists = true;
        } else {
          animation = AnimationCore.defaultAnimation();
        }
      } catch {
        animation = AnimationCore.defaultAnimation();
      }
    }
    return {
      index,
      exists: indexExists,
      animation,
      activeAnimationId: activeId,
      animationExists,
    };
  }

  async function saveAnimationIndex(folder, index) {
    const result = await fetchJson("/api/animation", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, index }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function saveAnimationFile(folder, animId, animation) {
    const result = await fetchJson("/api/animation", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, animId, animation }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function createAnimation(folder, nameOrOptions) {
    const opts =
      typeof nameOrOptions === "string"
        ? { name: nameOrOptions }
        : (nameOrOptions && typeof nameOrOptions === "object" ? nameOrOptions : {});
    const result = await fetchJson("/api/animation/create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        folder,
        name: opts.name,
        kind: opts.kind,
        targetLayerId: opts.targetLayerId,
        targetScreenId: opts.targetScreenId,
      }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function renameAnimation(folder, animId, name) {
    const result = await fetchJson("/api/animation/rename", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, animId, name }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function deleteAnimation(folder, animId) {
    const result = await fetchJson("/api/animation/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, animId }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function getScreenEffectOverview(folder, effectId) {
    let url = `/api/screen-effect?folder=${encodeURIComponent(folder)}`;
    if (effectId) url += `&effectId=${encodeURIComponent(effectId)}`;
    if (await isServerMode()) {
      const result = await fetchJson(url);
      if (result.error) throw new Error(result.error);
      return result.data;
    }
    const base = `${GAMEPROJECT}/${encodeURIComponent(folder)}/${ScreenEffectCore.SCREEN_EFFECTS_DIR}`;
    let index = ScreenEffectCore.defaultIndex();
    let indexExists = false;
    try {
      const res = await fetch(`${base}/${ScreenEffectCore.INDEX_FILE}`);
      if (res.ok) {
        index = ScreenEffectCore.normalizeIndex(await res.json());
        indexExists = true;
      }
    } catch {
      /* ignore */
    }
    const activeId = effectId || index.activeEffectId || null;
    let effect = null;
    let effectExists = false;
    if (activeId) {
      try {
        const res = await fetch(`${base}/${encodeURIComponent(activeId)}/${ScreenEffectCore.EFFECT_FILE}`);
        if (res.ok) {
          effect = ScreenEffectCore.normalizeEffect(await res.json());
          effectExists = true;
        } else {
          effect = ScreenEffectCore.defaultEffect();
        }
      } catch {
        effect = ScreenEffectCore.defaultEffect();
      }
    }
    return {
      index,
      exists: indexExists,
      effect,
      activeEffectId: activeId,
      effectExists,
    };
  }

  async function saveScreenEffectIndex(folder, index) {
    const result = await fetchJson("/api/screen-effect", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, index }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function saveScreenEffectFile(folder, effectId, effect) {
    const result = await fetchJson("/api/screen-effect", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, effectId, effect }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function createScreenEffect(folder, nameOrOptions) {
    const opts =
      typeof nameOrOptions === "string"
        ? { name: nameOrOptions }
        : (nameOrOptions && typeof nameOrOptions === "object" ? nameOrOptions : {});
    const result = await fetchJson("/api/screen-effect/create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        folder,
        name: opts.name,
        presetId: opts.presetId,
      }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function renameScreenEffect(folder, effectId, name) {
    const result = await fetchJson("/api/screen-effect/rename", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, effectId, name }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function deleteScreenEffect(folder, effectId) {
    const result = await fetchJson("/api/screen-effect/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, effectId }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  /** 转场预设：服务端 API 或静态 transitions/ 目录 */
  async function getTransitionOverview(folder, transitionId) {
    let url = `/api/transition?folder=${encodeURIComponent(folder)}`;
    if (transitionId) url += `&transitionId=${encodeURIComponent(transitionId)}`;
    if (await isServerMode()) {
      const result = await fetchJson(url);
      if (result.error) throw new Error(result.error);
      return result.data;
    }
    const base = `${GAMEPROJECT}/${encodeURIComponent(folder)}/${TransitionCore.TRANSITIONS_DIR}`;
    let index = TransitionCore.defaultIndex();
    let indexExists = false;
    try {
      const res = await fetch(`${base}/${TransitionCore.INDEX_FILE}`);
      if (res.ok) {
        index = TransitionCore.normalizeIndex(await res.json());
        indexExists = true;
      }
    } catch {
      /* ignore */
    }
    const activeId = transitionId || index.activeTransitionId || null;
    let transition = null;
    let transitionExists = false;
    if (activeId) {
      try {
        const res = await fetch(`${base}/${encodeURIComponent(activeId)}/${TransitionCore.TRANSITION_FILE}`);
        if (res.ok) {
          transition = TransitionCore.normalizeTransition(await res.json());
          transitionExists = true;
        } else {
          transition = TransitionCore.defaultTransition();
        }
      } catch {
        transition = TransitionCore.defaultTransition();
      }
    }
    return {
      index,
      exists: indexExists,
      transition,
      activeTransitionId: activeId,
      transitionExists,
    };
  }

  async function saveTransitionIndex(folder, index) {
    const result = await fetchJson("/api/transition", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, index }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function saveTransitionFile(folder, transitionId, transition) {
    const result = await fetchJson("/api/transition", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, transitionId, transition }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function createTransition(folder, nameOrOptions) {
    const opts =
      typeof nameOrOptions === "string"
        ? { name: nameOrOptions }
        : (nameOrOptions && typeof nameOrOptions === "object" ? nameOrOptions : {});
    const result = await fetchJson("/api/transition/create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        folder,
        name: opts.name,
        presetId: opts.presetId,
      }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function renameTransition(folder, transitionId, name) {
    const result = await fetchJson("/api/transition/rename", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, transitionId, name }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function deleteTransition(folder, transitionId) {
    const result = await fetchJson("/api/transition/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, transitionId }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function getFlow(folder) {
    if (await isServerMode()) {
      const result = await fetchJson(
        `/api/flow?folder=${encodeURIComponent(folder)}`,
      );
      if (result.error) throw new Error(result.error);
      return result.data;
    }
    try {
      const res = await fetch(
        `${GAMEPROJECT}/${encodeURIComponent(folder)}/flow.json`,
      );
      if (!res.ok) return { graph: null, exists: false };
      const graph = await res.json();
      return { graph, exists: true };
    } catch {
      return { graph: null, exists: false };
    }
  }

  async function saveFlow(folder, graph) {
    const result = await fetchJson("/api/flow", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, graph }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function getWritingOverview(folder, bookId) {
    let url = `/api/writing?folder=${encodeURIComponent(folder)}`;
    if (bookId) url += `&bookId=${encodeURIComponent(bookId)}`;
    const result = await fetchJson(url);
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function saveWritingIndex(folder, index) {
    const result = await fetchJson("/api/writing", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, index }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function saveWritingBook(folder, book) {
    const result = await fetchJson("/api/writing", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, book }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function createWritingBook(folder, title) {
    const result = await fetchJson("/api/writing/books/create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, title }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function renameWritingBook(folder, bookId, title) {
    const result = await fetchJson("/api/writing/books/rename", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, bookId, title }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function deleteWritingBook(folder, bookId) {
    const result = await fetchJson("/api/writing/books/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, bookId }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function getChapterSource(folder, bookId, chapterId) {
    const result = await fetchJson(
      `/api/writing/chapters/source?folder=${encodeURIComponent(folder)}&bookId=${encodeURIComponent(bookId)}&chapterId=${encodeURIComponent(chapterId)}`,
    );
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function saveChapterSource(folder, bookId, chapterId, text) {
    const result = await fetchJson("/api/writing/chapters/source", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, bookId, chapterId, text }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function createWritingChapter(folder, bookId, title) {
    const result = await fetchJson("/api/writing/chapters/create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, bookId, title }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function renameWritingChapter(folder, bookId, chapterId, title) {
    const result = await fetchJson("/api/writing/chapters/rename", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, bookId, chapterId, title }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function deleteWritingChapter(folder, bookId, chapterId) {
    const result = await fetchJson("/api/writing/chapters/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, bookId, chapterId }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function uploadWritingAsset(folder, bookId, payload) {
    const result = await fetchJson("/api/writing/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, bookId, ...payload }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function getWritingTasks(folder, bookId) {
    const result = await fetchJson(
      `/api/writing/tasks?folder=${encodeURIComponent(folder)}&bookId=${encodeURIComponent(bookId)}`,
    );
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  async function saveWritingTasks(folder, bookId, tasks) {
    const result = await fetchJson("/api/writing/tasks", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, bookId, tasks }),
    });
    if (result.error) throw new Error(result.error);
    return result.data;
  }

  function mergeWithStored(diskGames, storedGames) {
    const byId = new Map();
    for (const g of diskGames) byId.set(g.id, { ...g });
    for (const g of storedGames) {
      if (byId.has(g.id)) continue;
      if (String(g.root || "").startsWith(`${GAMEPROJECT}/`)) continue;
      byId.set(g.id, { ...g });
    }
    return Array.from(byId.values());
  }

  async function listProjectFiles(folder, relPath = "") {
    if (!(await isServerMode())) {
      return { error: "需要通过 start.bat 启动本地服务" };
    }
    const q = new URLSearchParams({
      folder: String(folder || ""),
      path: String(relPath || ""),
    });
    return fetchJson(`/api/project/files?${q}`);
  }

  async function readProjectFile(folder, relPath) {
    if (!(await isServerMode())) {
      return { error: "需要通过 start.bat 启动本地服务" };
    }
    const q = new URLSearchParams({
      folder: String(folder || ""),
      path: String(relPath || ""),
    });
    return fetchJson(`/api/project/file?${q}`);
  }

  async function writeProjectFile(folder, relPath, content) {
    if (!(await isServerMode())) {
      return { error: "需要通过 start.bat 启动本地服务" };
    }
    return fetchJson("/api/project/file", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        folder: String(folder || ""),
        path: String(relPath || ""),
        content: content ?? "",
      }),
    });
  }

  global.ProjectLoader = {
    GAMEPROJECT,
    isServerMode,
    loadFromGameProject,
    listProjectFiles,
    readProjectFile,
    writeProjectFile,
    createProject,
    compileScript,
    compileAll,
    exportGameHtml,
    getElectronExportStatus,
    downloadElectronRuntime,
    getPublish,
    savePublish,
    uploadPublishIcon,
    uploadPublishSplashVideo,
    readFileAsBase64,
    addCharacter,
    addExpression,
    removeCharacter,
    removeExpression,
    getFlow,
    saveFlow,
    syncFlowJumps,
    getScripts,
    putScripts,
    getScriptSource,
    saveScriptSource,
    getScriptLan,
    saveScriptLan,
    buildScriptLanSkeleton,
    createScript,
    renameScript,
    deleteScript,
    getVariables,
    createVariable,
    updateVariable,
    deleteVariable,
    getResources,
    saveResources,
    uploadResource,
    deleteResource,
    getUi,
    saveUi,
    getAnimationOverview,
    saveAnimationIndex,
    saveAnimationFile,
    createAnimation,
    renameAnimation,
    deleteAnimation,
    getScreenEffectOverview,
    saveScreenEffectIndex,
    saveScreenEffectFile,
    createScreenEffect,
    renameScreenEffect,
    deleteScreenEffect,
    getTransitionOverview,
    saveTransitionIndex,
    saveTransitionFile,
    createTransition,
    renameTransition,
    deleteTransition,
    getWritingOverview,
    saveWritingIndex,
    saveWritingBook,
    createWritingBook,
    renameWritingBook,
    deleteWritingBook,
    getChapterSource,
    saveChapterSource,
    createWritingChapter,
    renameWritingChapter,
    deleteWritingChapter,
    uploadWritingAsset,
    getWritingTasks,
    saveWritingTasks,
    mergeWithStored,
    projectPath(folder) {
      return `${GAMEPROJECT}/${folder}`;
    },
  };
})(window);
