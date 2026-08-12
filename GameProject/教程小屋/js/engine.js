(function (global) {
  "use strict";

  const BLOCKING = new Set(["say", "wait", "effect", "choice", "ifBlock", "playEmbed", "playEmbedEnd", "extensionCall"]);

  const SKIP_FLASH_SECONDS = 0.05;

  function collectStepSourceLines(step) {
    const lines = [];
    function walk(cmd) {
      if (!cmd) return;
      if (cmd.line != null) lines.push(cmd.line);
      if (cmd.type === "choice" && Array.isArray(cmd.options)) {
        for (const opt of cmd.options) {
          for (const nested of opt.steps || []) {
            for (const nestedCmd of nested.commands || []) walk(nestedCmd);
          }
        }
      }
      if (cmd.type === "ifBlock" && Array.isArray(cmd.branches)) {
        for (const branch of cmd.branches) {
          for (const nested of branch.steps || []) {
            for (const nestedCmd of nested.commands || []) walk(nestedCmd);
          }
        }
      }
    }
    for (const cmd of step?.commands || []) walk(cmd);
    return lines;
  }

  class ScriptEngine {
    constructor(renderer, options = {}) {
      this.renderer = renderer;
      this.keys = {};
      this.vars = {};
      this.flowNodeId = "";
      this.prevConnId = "";
      this.onStepChange = options.onStepChange || (() => {});
      this.onEnd = options.onEnd || (() => {});
      this.onJumpChapter = options.onJumpChapter || null;
      this.onPlayEmbed = options.onPlayEmbed || null;
      this.onPlayEmbedStart = options.onPlayEmbedStart || null;
      this.onPlayEmbedEnd = options.onPlayEmbedEnd || null;
      this.onAnimationPlay = options.onAnimationPlay || null;
      this.onAnimationStop = options.onAnimationStop || null;
      this.onUiAnimationPlay = options.onUiAnimationPlay || null;
      this.onUiAnimationStop = options.onUiAnimationStop || null;
      this.onSceneCameraPlay = options.onSceneCameraPlay || null;
      this.onSceneCameraStop = options.onSceneCameraStop || null;
      this.onSceneCameraSnap = options.onSceneCameraSnap || null;
      this.onParallaxSet = options.onParallaxSet || null;
      this.onDebugPause = options.onDebugPause || null;
      this.onDebugRangeEnd = options.onDebugRangeEnd || null;
      this.onDebugRangeMiss = options.onDebugRangeMiss || null;
      this.script = null;
      this.stepIndex = 0;
      this.running = false;
      this.waitingClick = false;
      this.waitingChoice = false;
      this._jumpPending = false;
      this._clickResolve = null;
      this._leapState = null;
      this.playSession = null;
      this.gameId = options.gameId || "default";
      this.holdSkip = false;
      this._autoSuspended = false;
      this._loopBreak = false;
      /** 当前对白推进等待所对应的 say 指令（供 nudgePlaybackMode 判断） */
      this._pendingSayCmd = null;
      /** 场景镜头持久姿态（与 VNSceneCamera.getPose 同步；写入存档） */
      this.sceneCameraPose = null;
      /** 背景组视差开关（默认开） */
      this.parallaxEnabled = true;
      this.debug = {
        enabled: false,
        phase: "leaping",
        targetChapterId: null,
        startLine: null,
        endLine: null,
        _stopAfterStep: false,
        paused: false,
        _resumeResolve: null,
      };
    }

    _isRangeDebug() {
      return (
        this.debug.enabled &&
        this.debug.startLine != null &&
        this.debug.endLine != null
      );
    }

    _isLeaping() {
      return this._isRangeDebug() && this.debug.phase === "leaping";
    }

    _isBlockingCommand(cmd) {
      if (cmd?.type === "extensionCall") {
        if (typeof VNExtension !== "undefined" && VNExtension.isExtensionCallBlocking) {
          return VNExtension.isExtensionCallBlocking(cmd);
        }
        return true;
      }
      if (
        cmd?.type === "animationPlay" ||
        cmd?.type === "uiAnimationPlay" ||
        cmd?.type === "sceneCameraPlay" ||
        cmd?.type === "video"
      ) {
        return cmd.blocking !== false;
      }
      // 立绘/图片指令挂了 UI 动画时，默认阻塞（可用参数改 false）
      if (
        cmd?.uiAnimId &&
        (cmd.type === "spriteShow" ||
          cmd.type === "spriteChange" ||
          cmd.type === "spriteHide" ||
          cmd.type === "imageShow" ||
          cmd.type === "imageHide")
      ) {
        return cmd.uiAnimBlocking !== false;
      }
      if (cmd?.type === "bg") {
        return Boolean(cmd.transition || cmd.transitionId);
      }
      return BLOCKING.has(cmd?.type);
    }

    /**
     * 立绘/图片指令后缀 UI 动画。
     * 立绘：基准 = 点位落点 + 资源尺寸（相对关键帧叠加上去）。
     * 图片：基准 = 图片图层 / 资源布局。
     */
    async _playAttachedUiAnim(cmd, kind) {
      if (!cmd?.uiAnimId || !this.onUiAnimationPlay) return;
      const r = this.renderer;
      const ui = r?.ui;
      let layerId = String(cmd.uiAnimLayerId || "").trim();
      let hostEl = null;
      let layoutBase = null;

      if (kind === "sprite") {
        const data = r?.sprites?.[cmd.char];
        hostEl = data?.el || null;
        const slotId = data?.slotId || data?.slot || "";
        const expr = cmd.expr || data?.expr || "";
        if (ui && typeof UICore !== "undefined") {
          if (!layerId) {
            layerId = UICore.findSpriteLayerIdForCharacter(ui, cmd.char) || layerId;
          }
          if (slotId) {
            layoutBase = UICore.getSpriteRuntimeLayoutBase(ui, slotId, cmd.char, expr);
          }
        }
        // session key：无图层 id 时用角色级伪 id，避免互抢
        if (!layerId) layerId = `sprite-runtime:${cmd.char}`;
      } else if (kind === "image") {
        const name = String(cmd.desc || "").trim();
        if (ui && typeof UICore !== "undefined") {
          if (!layerId) {
            layerId = UICore.findImageLayerIdForAsset(ui, name) || layerId;
          }
        }
        if (!layerId) layerId = `image-runtime:${name}`;
        hostEl =
          r?.scriptImages?.[name] ||
          document.querySelector(
            `#image-layer .ui-image[data-image-asset="${name.replace(/"/g, '\\"')}"]`,
          );
      }

      const playCmd = {
        type: "uiAnimationPlay",
        animId: cmd.uiAnimId,
        layerId,
        screenId: "game",
        blocking: cmd.uiAnimBlocking !== false,
        loop: !!cmd.uiAnimLoop,
        duration: cmd.uiAnimDuration,
        holdLastFrame: cmd.uiAnimHoldLastFrame,
        hostEl,
        layoutBase,
        showLayer: true,
      };

      if (playCmd.blocking === false) {
        void this.onUiAnimationPlay(playCmd);
        return;
      }
      await this.onUiAnimationPlay(playCmd);
    }

    _createLeapState() {
      return {
        scene: null,
        bg: null,
        sprites: {},
        images: {},
        audioLog: [],
        sceneCamera: null,
        sceneCameraReset: false,
        parallaxEnabled: null,
      };
    }

    _stepHasLine(step, line) {
      if (line == null) return false;
      return collectStepSourceLines(step).includes(line);
    }

    _debugTargetChapterId() {
      return this.debug.targetChapterId || this.script?.id || null;
    }

    _isOnDebugTargetChapter() {
      const targetId = this._debugTargetChapterId();
      if (!targetId) return true;
      return this.script?.id === targetId;
    }

    _flushLeapStateToRenderer() {
      if (!this._leapState) return;
      this.renderer.applyVisualState(this._leapState);
      const st = this._leapState;
      if (typeof st.parallaxEnabled === "boolean") {
        this.parallaxEnabled = st.parallaxEnabled;
        if (this.onParallaxSet) {
          this.onParallaxSet({ enabled: st.parallaxEnabled });
        }
      }
      if (st.sceneCameraReset) {
        if (this.onSceneCameraSnap) void this.onSceneCameraSnap({ reset: true });
      } else if (st.sceneCamera && this.onSceneCameraSnap) {
        void this.onSceneCameraSnap(st.sceneCamera);
      }
    }

    loadData(data) {
      this.script = data;
      this._jumpPending = false;
      return this.script;
    }

    loadSave(data) {
      if (data?.keys && typeof data.keys === "object") {
        this.keys = { ...data.keys };
      }
      if (data?.vars && typeof data.vars === "object") {
        this.vars = { ...data.vars };
      }
      this.flowNodeId = String(data?.flowNodeId || "");
      this.prevConnId = String(data?.prevConnId || "");
      if (data?.sceneCamera && typeof data.sceneCamera === "object") {
        this.sceneCameraPose = { ...data.sceneCamera };
      } else {
        this.sceneCameraPose = null;
      }
      if (typeof data?.parallaxEnabled === "boolean") {
        this.parallaxEnabled = data.parallaxEnabled;
      }
    }

    initVars(defaults) {
      this.vars = {};
      for (const [name, value] of Object.entries(defaults || {})) {
        this.vars[name] = value;
      }
    }

    /** 加载 project.json 变量表，运行时写入前校验声明与类型 */
    initVariableRegistry(entries) {
      this._varRegistry = new Map();
      for (const item of entries || []) {
        const name = String(item?.name || "").trim();
        const type = String(item?.type || "").trim();
        if (name && type) this._varRegistry.set(name, type);
      }
    }

    _assertDeclaredVar(name, allowedTypes) {
      const key = String(name || "").trim();
      if (!key) throw new Error("变量名为空");
      const type = this._varRegistry?.get(key);
      if (!type) {
        throw new Error(`变量「${key}」未在项目变量表中声明`);
      }
      if (allowedTypes?.length && !allowedTypes.includes(type)) {
        throw new Error(`变量「${key}」类型为 ${type}，不能用于此操作`);
      }
      return type;
    }

    assignVar(name, value, allowedTypes) {
      this._assertDeclaredVar(name, allowedTypes);
      if (!this.vars || typeof this.vars !== "object") this.vars = {};
      this.vars[String(name).trim()] = value;
    }

    addVarDelta(name, delta) {
      const key = String(name).trim();
      const varType = this._assertDeclaredVar(key, ["int", "double"]);
      if (!this.vars || typeof this.vars !== "object") this.vars = {};
      const cur = Number(this.vars[key]);
      const base = Number.isFinite(cur) ? cur : 0;
      const next = base + delta;
      this.vars[key] = varType === "int" ? Math.trunc(next) : next;
    }

    setKeyHeld(key, held) {
      const name = String(key).trim();
      this._assertDeclaredVar(name, ["key"]);
      if (!this.keys || typeof this.keys !== "object") this.keys = {};
      if (held) this.keys[name] = true;
      else delete this.keys[name];
    }

    start(fromIndex = 0) {
      if (!this.script) throw new Error("剧本未加载");
      this.stepIndex = fromIndex;
      this.running = true;
      this._jumpPending = false;
      this.renderer.hideOverlay();

      if (this._isLeaping()) {
        this._leapState = this._createLeapState();
        this.renderer.hideDialogue();
        this.renderer.hideChoice();
      } else {
        this.renderer.hideChoice();
      }

      this._runLoop();
    }

    stop() {
      this.running = false;
      this.renderer?.hideDialogue?.();
      this._resolveClick();
      this.debugContinue();
    }

    debugContinue() {
      if (this.debug._resumeResolve) {
        const resolve = this.debug._resumeResolve;
        this.debug._resumeResolve = null;
        this.debug.paused = false;
        resolve();
      }
    }

    async _notifyDebugPause(payload) {
      this.debug.paused = true;
      if (this.onDebugPause) {
        await this.onDebugPause(payload);
        return;
      }
      await new Promise((resolve) => {
        this.debug._resumeResolve = resolve;
      });
      this.debug.paused = false;
    }

    _finishRangeDebug(reason) {
      this.debug.phase = "done";
      this.running = false;
      this._leapState = null;
      this.renderer.hideDialogue();
      this.renderer.hideChoice();
      if (reason === "end" && this.onDebugRangeEnd) {
        this.onDebugRangeEnd();
        return;
      }
      if (reason === "miss" && this.onDebugRangeMiss) {
        this.onDebugRangeMiss(this.debug.startLine);
        return;
      }
      this.renderer.showOverlay(
        reason === "end" ? "调试区间结束" : "未到达调试起点",
      );
    }

    async _enterStepping(step, context = {}) {
      this.debug.phase = "stepping";
      this._flushLeapStateToRenderer();
      this._leapState = null;
      const lines = collectStepSourceLines(step);
      const stepIndex = context.stepIndex ?? this.stepIndex;
      await this._notifyDebugPause({
        stepIndex,
        lines,
        reason: "start",
        keys: { ...(this.keys || {}) },
        vars: { ...(this.vars || {}) },
      });
    }

    async _maybeDebugBreak(step, context = {}) {
      if (!this.debug.enabled || !this._isRangeDebug()) return;
      if (this.debug.phase === "done") {
        this.running = false;
        return;
      }

      const lines = collectStepSourceLines(step);
      const stepIndex = context.stepIndex ?? this.stepIndex;

      if (this.debug.phase === "leaping") {
        if (!this._isOnDebugTargetChapter()) return;
        if (!this._stepHasLine(step, this.debug.startLine)) return;
        await this._enterStepping(step, context);
        return;
      }

      if (this.debug.phase === "stepping") {
        const isEnd = this._stepHasLine(step, this.debug.endLine);
        await this._notifyDebugPause({
          stepIndex,
          lines,
          reason: isEnd ? "end" : "step",
          keys: { ...(this.keys || {}) },
          vars: { ...(this.vars || {}) },
        });
        if (isEnd) this.debug._stopAfterStep = true;
      }
    }

    handleClick() {
      if (this.waitingChoice) return;
      if (this.renderer?.isTyping?.() && this.renderer.skipTypewriterReveal?.()) {
        return;
      }
      if (this.waitingClick && this._clickResolve) {
        this._resolveClick();
      }
    }

    _resolveClick() {
      if (this._clickResolve) {
        const resolve = this._clickResolve;
        this._clickResolve = null;
        this.waitingClick = false;
        resolve();
      }
    }

    _waitForClick() {
      return new Promise((resolve) => {
        this.waitingClick = true;
        this._clickResolve = resolve;
      });
    }

    _waitSeconds(seconds) {
      return new Promise((resolve) => setTimeout(resolve, seconds * 1000));
    }

    _readSettings() {
      if (typeof global.VNSettings !== "undefined") {
        return VNSettings.read();
      }
      return { autoMode: false, skipMode: "off", textSpeed: 5 };
    }

    _effectiveSkipMode() {
      if (this.holdSkip) return "all";
      return this._readSettings().skipMode || "off";
    }

    _isSkipEnabled() {
      return this._effectiveSkipMode() !== "off";
    }

    _shouldFastForwardCmd(cmd) {
      const mode = this._effectiveSkipMode();
      if (mode === "off" || this._isLeaping()) return false;
      if (mode === "all") return true;
      if (mode === "read") return this._isCmdRead(cmd);
      return false;
    }

    _chapterId() {
      return this.script?.id || "";
    }

    _isCmdRead(cmd) {
      if (!cmd || cmd.line == null) return false;
      if (typeof global.VNReadLog === "undefined") return false;
      return VNReadLog.isRead(this.gameId, this._chapterId(), cmd.line);
    }

    _pushDialogueHistory(cmd) {
      if (typeof global.DialogueHistoryCore === "undefined") return;
      global.DialogueHistoryCore.getHistory().push({
        speaker: cmd.speaker,
        text: cmd.text,
        chapterId: this._chapterId(),
        line: cmd.line,
        voiceFile: cmd.voiceFile || "",
        voiceName: cmd.voice || "",
      });
    }

    _markCmdRead(cmd) {
      if (!cmd || cmd.line == null) return;
      if (typeof global.VNReadLog === "undefined") return;
      VNReadLog.markRead(this.gameId, this._chapterId(), cmd.line);
    }

    _autoSaySeconds(text) {
      const chars = [...String(text ?? "")].length;
      let seconds = Math.max(1.2, chars * 0.1);
      const settings = this._readSettings();
      const max = global.VNSettings?.TEXT_SPEED_MAX ?? 10;
      const min = global.VNSettings?.TEXT_SPEED_MIN ?? 1;
      const speed = settings.textSpeed ?? 5;
      const span = Math.max(1, max - min);
      const scale = 0.45 + ((max - speed) / span) * 0.9;
      seconds *= scale;
      return Math.max(0.8, seconds);
    }

    _isAutoEnabled() {
      if (this._autoSuspended || this.waitingChoice) return false;
      return this._readSettings().autoMode === true;
    }

    setHoldSkip(active) {
      this.holdSkip = !!active;
      if (active) this.nudgePlaybackMode();
    }

    /**
     * 自动/快进开关变化后立刻生效：
     * - 正在打字且应快进：跳过打字机
     * - 正在等点击且当前行已满足自动/快进：解除等待
     */
    nudgePlaybackMode() {
      if (!this.running || this.waitingChoice || this._autoSuspended) return;
      if (this._isLeaping()) return;

      const cmd = this._pendingSayCmd;
      const wantSkip = !!(cmd && this._shouldFastForwardCmd(cmd));
      const wantAuto = this._isAutoEnabled();

      if (this.renderer?.isTyping?.()) {
        if (wantSkip) this.renderer.skipTypewriterReveal?.();
        return;
      }

      if (this.waitingClick && this._clickResolve && (wantSkip || wantAuto)) {
        this._resolveClick();
      }
    }

    _playSessionAutoSaySeconds(text) {
      const chars = [...String(text ?? "")].length;
      let seconds = Math.max(1.5, chars * 0.12);
      if (typeof global.VNSettings !== "undefined") {
        const speed = VNSettings.read().textSpeed;
        const max = VNSettings.TEXT_SPEED_MAX ?? 10;
        const min = VNSettings.TEXT_SPEED_MIN ?? 1;
        const span = Math.max(1, max - min);
        const scale = 0.45 + ((max - speed) / span) * 0.9;
        seconds *= scale;
      }
      return Math.max(1, seconds);
    }

    _waitForSayAdvance(cmd) {
      const text = typeof cmd === "string" ? cmd : cmd?.text ?? "";
      const cmdRef = typeof cmd === "object" ? cmd : null;
      this._pendingSayCmd = cmdRef;

      const finish = (promise) =>
        Promise.resolve(promise).finally(() => {
          if (this._pendingSayCmd === cmdRef) this._pendingSayCmd = null;
        });

      if (this.playSession) {
        return finish(this._waitSeconds(this._playSessionAutoSaySeconds(text)));
      }

      if (cmdRef && this._shouldFastForwardCmd(cmdRef)) {
        return finish(this._waitSeconds(SKIP_FLASH_SECONDS));
      }

      if (this._isAutoEnabled()) {
        return finish(this._waitSeconds(this._autoSaySeconds(text)));
      }

      return finish(this._waitForClick());
    }

    async _runLoop() {
      while (this.running && this.stepIndex < this.script.steps.length) {
        const step = this.script.steps[this.stepIndex];
        await this._maybeDebugBreak(step, { stepIndex: this.stepIndex });
        if (!this.running || this._jumpPending) return;
        this.onStepChange(this.stepIndex);
        await this._runStep(step);
        if (!this.running || this._jumpPending) return;

        if (this.debug._stopAfterStep) {
          this.debug._stopAfterStep = false;
          this._finishRangeDebug("end");
          return;
        }

        this.stepIndex++;
      }

      if (this.running) {
        if (
          this._isRangeDebug() &&
          this.debug.phase === "leaping" &&
          this._isOnDebugTargetChapter()
        ) {
          this._finishRangeDebug("miss");
          return;
        }
        this.running = false;
        this.renderer.hideDialogue();
        this.renderer.hideChoice();
        this.onEnd();
      }
    }

    async _runNestedSteps(steps) {
      for (const step of steps || []) {
        if (!this.running || this._jumpPending || this._loopBreak) break;
        await this._maybeDebugBreak(step);
        if (!this.running || this._jumpPending || this._loopBreak) break;
        await this._runStep(step);
        if (this.debug._stopAfterStep) {
          this.debug._stopAfterStep = false;
          this._finishRangeDebug("end");
          return;
        }
      }
    }

    async _runStep(step) {
      const cmds = step.commands || [];
      const blockers = [];

      for (const cmd of cmds) {
        const result = this._execute(cmd);
        if (result && typeof result.then === "function") {
          if (this._isBlockingCommand(cmd)) {
            blockers.push(result);
          }
        }
      }

      if (blockers.length > 0) {
        await Promise.all(blockers);
      }
    }

    async _runChoice(cmd) {
      const options = Array.isArray(cmd.options) ? cmd.options : [];
      if (!options.length) return;

      if (this._isLeaping()) {
        window.parent?.postMessage?.(
          {
            type: "vn-debug-choice-wait",
            chapterId: this.script?.id,
            prompt: cmd.prompt,
            line: cmd.line ?? null,
          },
          "*",
        );
      }

      this.waitingChoice = true;
      this._autoSuspended = true;
      this.renderer.hideDialogue();
      try {
        const index = await this.renderer.showChoice(cmd.prompt, options);
        const option = options[index];
        if (!option) return;
        this._markCmdRead(cmd);
        await this._runNestedSteps(option.steps);
      } finally {
        this.waitingChoice = false;
        this._autoSuspended = false;
        this.renderer.hideChoice();
      }
    }

    async _runIfBlock(cmd) {
      const branches = Array.isArray(cmd.branches) ? cmd.branches : [];
      if (!branches.length) return;

      const Expr = globalThis.BranchExpr;
      const ctx = { vars: this.vars, keys: this.keys };

      for (const branch of branches) {
        if (branch.kind === "else") {
          await this._runNestedSteps(branch.steps);
          return;
        }
        const expr = branch.expr;
        if (!expr) continue;
        const ok = Expr?.evalExpression ? Expr.evalExpression(expr, ctx) : false;
        if (ok) {
          await this._runNestedSteps(branch.steps);
          return;
        }
      }
    }

    async _runLoopBlock(cmd) {
      const body = Array.isArray(cmd.steps) ? cmd.steps : [];
      const maxIter = Number(cmd.maxIterations) > 0 ? Math.trunc(cmd.maxIterations) : 1000;
      const Expr = globalThis.BranchExpr;
      const ctx = { vars: this.vars, keys: this.keys };
      let iterations = 0;

      while (true) {
        if (++iterations > maxIter) {
          console.warn("循环超过上限", maxIter);
          break;
        }

        if (cmd.mode === "count") {
          if (iterations > cmd.count) break;
        } else {
          const ok = Expr?.evalExpression ? Expr.evalExpression(cmd.expr, ctx) : false;
          if (!ok) break;
        }

        this._loopBreak = false;
        await this._runNestedSteps(body);
        if (this._loopBreak || !this.running || this._jumpPending) break;
      }
    }

    _applySceneDisplay(display) {
      if (!display) return;
      if (!display.location && !display.time) return;
      this.renderer.setScene({
        action: display.action || "open",
        location: display.location || "",
        time: display.time || "",
      });
    }

    async _jumpToChapter(chapterId) {
      if (!chapterId) return;
      this.running = false;
      this._jumpPending = true;
      this.renderer.hideDialogue();
      this.renderer.hideChoice();

      if (this.onJumpChapter) {
        await this.onJumpChapter(chapterId);
        return;
      }

      const url = new URL(window.location.href);
      url.searchParams.set("chapter", chapterId);
      url.searchParams.delete("continue");
      window.location.href = url.toString();
    }

    _resolveSpriteSlot(char, slot) {
      const existing = this._leapState?.sprites?.[char];
      return slot || existing?.slot || existing?.slotId || existing?.pos || "slot_main";
    }

    _executeLeap(cmd) {
      const st = this._leapState;
      if (!st) return;

      switch (cmd.type) {
        case "scene":
          st.scene = {
            location: cmd.location || "",
            time: cmd.time || "",
            action: cmd.action || "open",
          };
          break;

        case "sceneNote":
          if (cmd.display) {
            st.scene = {
              location: cmd.display.location || "",
              time: cmd.display.time || "",
              action: cmd.display.action || "open",
            };
          }
          break;

        case "bg":
          st.bg = cmd.desc;
          st.bgAssetFile = cmd.assetFile || "";
          break;

        case "imageShow":
          if (!st.images) st.images = {};
          st.images[cmd.desc] = { assetFile: cmd.assetFile || "" };
          break;

        case "imageHide":
          if (st.images) delete st.images[cmd.desc];
          break;

        case "layerHide":
          if (!st.layerVisibility) st.layerVisibility = {};
          if (cmd.layerId) st.layerVisibility[cmd.layerId] = false;
          break;

        case "layerShow":
          if (!st.layerVisibility) st.layerVisibility = {};
          if (cmd.layerId) st.layerVisibility[cmd.layerId] = true;
          break;

        case "bgm":
          st.audioLog.push(`[BGM] ${cmd.desc}${cmd.assetFile ? " ▶" : ""}`);
          if (st.audioLog.length > 12) st.audioLog.shift();
          break;

        case "bgmStop":
          st.audioLog.push("[BGM] 关闭");
          if (st.audioLog.length > 12) st.audioLog.shift();
          break;

        case "se":
          st.audioLog.push(`[音效] ${cmd.desc}${cmd.assetFile ? " ▶" : ""}`);
          if (st.audioLog.length > 12) st.audioLog.shift();
          break;

        case "seStop":
          st.audioLog.push(`[音效停止] ${cmd.target}`);
          if (st.audioLog.length > 12) st.audioLog.shift();
          break;

        case "video":
        case "videoStop":
          // 跃进：不播视频，避免残留层
          break;

        case "spriteShow":
          st.sprites[cmd.char] = {
            slot: this._resolveSpriteSlot(cmd.char, cmd.slot || cmd.pos),
            expr: cmd.expr,
            assetFile: cmd.assetFile || "",
            spine: cmd.spine || null,
            dragonBones: cmd.dragonBones || null,
          };
          break;

        case "spriteChange":
          if (st.sprites[cmd.char]) {
            st.sprites[cmd.char].expr = cmd.expr;
            if (cmd.spine) {
              st.sprites[cmd.char].spine = cmd.spine;
              st.sprites[cmd.char].dragonBones = null;
              st.sprites[cmd.char].assetFile = "";
            } else if (cmd.dragonBones) {
              st.sprites[cmd.char].dragonBones = cmd.dragonBones;
              st.sprites[cmd.char].spine = null;
              st.sprites[cmd.char].assetFile = "";
            } else if (cmd.assetFile) {
              st.sprites[cmd.char].assetFile = cmd.assetFile;
              st.sprites[cmd.char].spine = null;
              st.sprites[cmd.char].dragonBones = null;
            }
          } else {
            st.sprites[cmd.char] = {
              slot: this._resolveSpriteSlot(cmd.char, cmd.slot || cmd.pos),
              expr: cmd.expr,
              assetFile: cmd.assetFile || "",
              spine: cmd.spine || null,
              dragonBones: cmd.dragonBones || null,
            };
          }
          break;

        case "spriteHide":
          delete st.sprites[cmd.char];
          break;

        case "say":
        case "wait":
        case "effect":
        case "animationPlay":
        case "uiAnimationPlay":
          break;

        case "sceneCameraPlay":
          st.sceneCamera = cmd;
          st.sceneCameraReset = false;
          break;

        case "sceneCameraStop":
          st.sceneCamera = null;
          st.sceneCameraReset = true;
          break;

        case "parallaxSet":
          st.parallaxEnabled = cmd.enabled !== false;
          break;

        case "animationStop":
        case "uiAnimationStop":
          break;

        case "choice":
          return this._runChoice(cmd);

        case "ifBlock":
          return this._runIfBlock(cmd);

        case "loopBlock":
          return this._runLoopBlock(cmd);

        case "loopBreak":
          this._loopBreak = true;
          break;

        case "varSet":
          this.assignVar(cmd.name, cmd.value, ["bool", "int", "double"]);
          break;

        case "varAdd":
          this.addVarDelta(cmd.name, cmd.delta);
          break;

        case "jumpChapter":
          return this._jumpToChapter(cmd.chapter);

        case "keySet":
          this.setKeyHeld(cmd.key, true);
          break;

        case "keyRemove":
          this.setKeyHeld(cmd.key, false);
          break;

        default:
          console.warn("未知指令:", cmd);
      }
    }

    _execute(cmd) {
      if (this._isLeaping()) {
        return this._executeLeap(cmd);
      }

      const r = this.renderer;

      switch (cmd.type) {
        case "scene":
          this._applySceneDisplay({
            action: cmd.action || "open",
            location: cmd.location || "",
            time: cmd.time || "",
          });
          break;

        case "sceneNote":
          this._applySceneDisplay(cmd.display);
          break;

        case "bg":
          if (this._effectiveSkipMode() === "all" && !this._isLeaping()) {
            r.setBackground(cmd);
            return this._waitSeconds(SKIP_FLASH_SECONDS);
          }
          if (cmd.transition || cmd.transitionId) {
            return r.playBgWithTransition(cmd);
          }
          r.setBackground(cmd);
          break;

        case "imageShow":
          r.showScriptImage(cmd);
          if (cmd.uiAnimId && this.onUiAnimationPlay) {
            return this._playAttachedUiAnim(cmd, "image");
          }
          break;

        case "imageHide":
          if (cmd.uiAnimId && this.onUiAnimationPlay) {
            return this._playAttachedUiAnim(cmd, "image").then(() => {
              r.hideScriptImage(cmd.desc);
            });
          }
          r.hideScriptImage(cmd.desc);
          break;

        case "layerHide":
          r.hideGameLayer?.(cmd.layerId);
          break;

        case "layerShow":
          r.showGameLayer?.(cmd.layerId);
          break;

        case "bgm":
          r.playBgm(cmd);
          break;

        case "bgmStop":
          r.stopBgm();
          break;

        case "se":
          r.playSe(cmd);
          break;

        case "seStop":
          r.stopSe(cmd.target);
          break;

        case "video":
          if (
            cmd.blocking !== false &&
            this._effectiveSkipMode() === "all" &&
            !this._isLeaping()
          ) {
            return;
          }
          // 阻塞过场时先藏对白，避免与画面叠在一起
          if (cmd.blocking !== false) {
            r.hideDialogue?.();
          }
          if (typeof r.playVideo === "function") {
            return r.playVideo(cmd);
          }
          console.warn("playVideo 未实现:", cmd);
          break;

        case "videoStop":
          r.stopVideo?.(cmd);
          break;

        case "spriteShow":
          r.showSpriteFromCmd(cmd);
          if (cmd.uiAnimId && this.onUiAnimationPlay) {
            return this._playAttachedUiAnim(cmd, "sprite");
          }
          break;

        case "spriteChange":
          r.changeSpriteFromCmd(cmd);
          if (cmd.uiAnimId && this.onUiAnimationPlay) {
            return this._playAttachedUiAnim(cmd, "sprite");
          }
          break;

        case "spriteHide":
          if (cmd.uiAnimId && this.onUiAnimationPlay) {
            return this._playAttachedUiAnim(cmd, "sprite").then(() => {
              r.hideSprite(cmd.char);
            });
          }
          r.hideSprite(cmd.char);
          break;

        case "say":
          return (async () => {
            const fast = this._shouldFastForwardCmd(cmd);
            if (cmd.voiceFile && !fast) {
              r.playVoice(cmd);
            }
            await r.showDialogue(cmd.speaker, cmd.text);
            if (fast) {
              r.skipTypewriterReveal?.();
            }
            await this._waitForSayAdvance(cmd);
            this._pushDialogueHistory(cmd);
            this._markCmdRead(cmd);
          })();

        case "wait":
          r.hideDialogue();
          if (this._effectiveSkipMode() === "all" && !this._isLeaping()) {
            return this._waitSeconds(SKIP_FLASH_SECONDS);
          }
          return this._waitSeconds(cmd.seconds);

        case "effect":
          r.hideDialogue();
          if (this._effectiveSkipMode() === "all" && !this._isLeaping()) {
            return this._waitSeconds(SKIP_FLASH_SECONDS);
          }
          return r.playEffect(cmd);

        case "choice":
          return this._runChoice(cmd);

        case "ifBlock":
          return this._runIfBlock(cmd);

        case "loopBlock":
          return this._runLoopBlock(cmd);

        case "loopBreak":
          this._loopBreak = true;
          break;

        case "varSet":
          this.assignVar(cmd.name, cmd.value, ["bool", "int", "double"]);
          break;

        case "varAdd":
          this.addVarDelta(cmd.name, cmd.delta);
          break;

        case "jumpChapter":
          return this._jumpToChapter(cmd.chapter);

        case "playEmbed":
          if (this.onPlayEmbed) {
            this.renderer.hideDialogue();
            return this.onPlayEmbed(cmd);
          }
          console.warn("playEmbed 未配置 onPlayEmbed:", cmd);
          break;

        case "playEmbedStart":
          if (this.onPlayEmbedStart) {
            this.onPlayEmbedStart(cmd);
          } else {
            console.warn("playEmbedStart 未配置 onPlayEmbedStart:", cmd);
          }
          break;

        case "playEmbedEnd":
          if (this.onPlayEmbedEnd) {
            return this.onPlayEmbedEnd(cmd);
          }
          console.warn("playEmbedEnd 未配置 onPlayEmbedEnd:", cmd);
          break;

        case "extensionCall":
          if (this.onExtensionCall) {
            return this.onExtensionCall(cmd);
          }
          console.warn("extensionCall 未配置 onExtensionCall:", cmd);
          break;

        case "animationPlay":
          if (
            cmd.blocking !== false &&
            this._effectiveSkipMode() === "all" &&
            !this._isLeaping()
          ) {
            return;
          }
          if (this.onAnimationPlay) {
            return this.onAnimationPlay(cmd);
          }
          console.warn("animationPlay 未配置 onAnimationPlay:", cmd);
          break;

        case "animationStop":
          if (this.onAnimationStop) {
            this.onAnimationStop(cmd);
          } else {
            console.warn("animationStop 未配置 onAnimationStop:", cmd);
          }
          break;

        case "uiAnimationPlay":
          if (
            cmd.blocking !== false &&
            this._effectiveSkipMode() === "all" &&
            !this._isLeaping()
          ) {
            return;
          }
          if (this.onUiAnimationPlay) {
            return this.onUiAnimationPlay(cmd);
          }
          console.warn("uiAnimationPlay 未配置 onUiAnimationPlay:", cmd);
          break;

        case "uiAnimationStop":
          if (this.onUiAnimationStop) {
            this.onUiAnimationStop(cmd);
          } else {
            console.warn("uiAnimationStop 未配置 onUiAnimationStop:", cmd);
          }
          break;

        case "sceneCameraPlay":
          if (
            cmd.blocking !== false &&
            this._effectiveSkipMode() === "all" &&
            !this._isLeaping()
          ) {
            if (this.onSceneCameraSnap) return this.onSceneCameraSnap(cmd);
            return;
          }
          if (this.onSceneCameraPlay) {
            return this.onSceneCameraPlay(cmd);
          }
          console.warn("sceneCameraPlay 未配置 onSceneCameraPlay:", cmd);
          break;

        case "sceneCameraStop":
          if (this.onSceneCameraStop) {
            this.onSceneCameraStop(cmd);
          } else {
            console.warn("sceneCameraStop 未配置 onSceneCameraStop:", cmd);
          }
          break;

        case "parallaxSet":
          this.parallaxEnabled = cmd.enabled !== false;
          if (this.onParallaxSet) this.onParallaxSet(cmd);
          break;

        case "keySet":
          this.setKeyHeld(cmd.key, true);
          break;

        case "keyRemove":
          this.setKeyHeld(cmd.key, false);
          break;

        default:
          console.warn("未知指令:", cmd);
      }
    }

    getSaveData() {
      const data = {
        chapterId: this.script?.id,
        stepIndex: this.stepIndex,
        keys: { ...(this.keys || {}) },
        vars: { ...(this.vars || {}) },
        flowNodeId: this.flowNodeId,
        prevConnId: this.prevConnId,
      };
      if (this.sceneCameraPose && typeof this.sceneCameraPose === "object") {
        data.sceneCamera = { ...this.sceneCameraPose };
      }
      if (this.parallaxEnabled === false) {
        data.parallaxEnabled = false;
      }
      return data;
    }
  }

  global.ScriptEngine = ScriptEngine;
})(window);
