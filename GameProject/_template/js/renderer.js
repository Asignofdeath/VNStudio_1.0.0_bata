(function (global) {
  "use strict";

  const CHAR_CLASS = {};

  const BG_COLORS = [
    { match: /林间|森林|小道/, color: "#243828" },
    { match: /缆车|站台|铁轨/, color: "#3a3028" },
    { match: /车厢/, color: "#2a2418" },
    { match: /空地/, color: "#2e3a30" },
  ];

  function guessBgColor(desc) {
    for (const rule of BG_COLORS) {
      if (rule.match.test(desc)) return rule.color;
    }
    return "#1e2830";
  }

  function readDesc(input) {
    if (input && typeof input === "object") return String(input.desc || "");
    return String(input || "");
  }

  function readAssetFile(input) {
    if (input && typeof input === "object") return String(input.assetFile || "").trim();
    return "";
  }

  function readBgLayers(input) {
    if (!input || typeof input !== "object") return [];
    if (!Array.isArray(input.layers)) return [];
    return input.layers
      .map((layer, i) => ({
        id: String(layer?.id || `layer_${i + 1}`).trim(),
        assetName: String(layer?.assetName || "").trim(),
        assetFile: String(layer?.assetFile || "").trim(),
        z: Number.isFinite(Number(layer?.z)) ? Number(layer.z) : i,
        depth: Number.isFinite(Number(layer?.depth)) ? Number(layer.depth) : 1,
      }))
      .filter((layer) => layer.assetFile);
  }

  class GameRenderer {
    constructor(root) {
      this.root = root;
      this.bgLayer = root.querySelector("#bg-layer");
      this.bgPlaceholder = root.querySelector("#bg-placeholder");
      this.bgLabel = root.querySelector("#bg-label");
      this.effectLayer = root.querySelector("#effect-layer");
      this.spriteLeft = root.querySelector("#sprite-left");
      this.spriteRight = root.querySelector("#sprite-right");
      this.sceneBanner = root.querySelector("#scene-banner");
      this.sceneLocation = root.querySelector("#scene-location");
      this.sceneTime = root.querySelector("#scene-time");
      this.audioLog = root.querySelector("#audio-log");
      this.dialogueBox = root.querySelector("#dialogue-box");
      this.dialogueSpeaker = root.querySelector("#dialogue-speaker");
      this.dialogueText = root.querySelector("#dialogue-text");
      this.choiceBox = root.querySelector("#choice-box");
      this.choicePrompt = root.querySelector("#choice-prompt");
      this.choiceList = root.querySelector("#choice-list");
      this.overlay = root.querySelector("#overlay");
      this.overlayText = root.querySelector("#overlay-text");

      this.sprites = {};
      this.audioEntries = [];
      this.logVisible = false;
      this.audio = typeof VNAudio !== "undefined" ? new VNAudio() : null;
      this.ui = null;
      this._typewriterToken = 0;
      this._typing = false;
      this._typewriterState = null;
      this._bgGroupEl = null;
      this._currentBgDesc = "";
    }

    _sleep(ms) {
      return new Promise((resolve) => setTimeout(resolve, ms));
    }

    _getTextReveal() {
      if (this.ui && typeof UICore !== "undefined") {
        return UICore.getTextReveal(this.ui);
      }
      if (typeof UICore !== "undefined") {
        return UICore.normalizeTextReveal(null);
      }
      return {
        mode: "instant",
        respectGlobalTextSpeed: true,
        showHintAfterComplete: true,
        clickSkipsReveal: true,
      };
    }

    _getCharDelayMs(textReveal) {
      if (textReveal.mode === "instant") return 0;
      if (textReveal.respectGlobalTextSpeed !== false && typeof VNSettings !== "undefined") {
        return VNSettings.textSpeedToCharDelayMs(VNSettings.read().textSpeed);
      }
      return 50;
    }

    _cancelTypewriter() {
      this._typewriterToken += 1;
      const st = this._typewriterState;
      if (st?.resolve) st.resolve();
      this._typing = false;
      this._typewriterState = null;
    }

    isTyping() {
      return !!this._typing;
    }

    skipTypewriterReveal() {
      const st = this._typewriterState;
      if (!st || !this._typing) return false;
      if (st.textReveal.clickSkipsReveal === false) return false;
      st.cancelled = true;
      this._typewriterToken += 1;
      if (st.textEl) st.textEl.textContent = st.fullText;
      this._setDialogueHintVisible(st.hintEl, st.textReveal, true);
      this._typing = false;
      this._typewriterState = null;
      if (st.resolve) st.resolve();
      return true;
    }

    _setDialogueHintVisible(hintEl, textReveal, revealComplete) {
      if (!hintEl) return;
      if (textReveal.showHintAfterComplete === false) return;
      hintEl.hidden = !revealComplete;
    }

    _resolveDialogueElements() {
      const speakerEl =
        this.dialogueBox?.querySelector('[data-internal-role="speaker"]') || this.dialogueSpeaker;
      const textEl =
        this.dialogueBox?.querySelector('[data-internal-role="text"]') || this.dialogueText;
      const hintEl = this.dialogueBox?.querySelector('[data-internal-role="hint"]') || null;
      return { speakerEl, textEl, hintEl };
    }

    _clearBgGroup() {
      this.bgPlaceholder?.querySelectorAll(".bg-group").forEach((el) => el.remove());
      this._bgGroupEl = null;
    }

    _mountBgGroup(desc, layers) {
      this._clearBgGroup();
      const host = this.bgPlaceholder;
      if (!host) return null;
      const sorted = [...layers].sort((a, b) => a.z - b.z || a.id.localeCompare(b.id));
      const group = document.createElement("div");
      group.className = "bg-group";
      if (desc) group.dataset.bgGroup = desc;
      for (const layer of sorted) {
        const plane = document.createElement("div");
        plane.className = "bg-plane";
        plane.dataset.planeId = layer.id;
        if (desc) plane.dataset.bgGroup = desc;
        plane.dataset.depth = String(layer.depth);
        const img = document.createElement("img");
        img.className = "bg-plane__img";
        img.alt = layer.assetName || layer.id;
        img.src = layer.assetFile;
        plane.appendChild(img);
        group.appendChild(plane);
      }
      host.appendChild(group);
      this._bgGroupEl = group;
      return group;
    }

    /** 全场景双缓冲：转场期间克隆 #scene-stack（背景+图片+立绘），并隐藏 UI */
    _sceneStackEl() {
      return this.root?.querySelector("#scene-stack") || null;
    }

    _ensureSceneCompositor() {
      if (this._sceneCompositorEl) return;
      const stack = this._sceneStackEl();
      if (!stack) return;

      const comp = document.createElement("div");
      comp.id = "scene-compositor";
      comp.className = "scene-compositor";
      comp.hidden = true;

      const slotA = document.createElement("div");
      slotA.className = "scene-slot scene-slot--from";
      const slotB = document.createElement("div");
      slotB.className = "scene-slot scene-slot--to";
      comp.appendChild(slotA);
      comp.appendChild(slotB);
      stack.appendChild(comp);

      this._sceneCompositorEl = comp;
      this._sceneSlotFrom = slotA;
      this._sceneSlotTo = slotB;
    }

    _stripDomIds(root) {
      if (!root) return;
      if (root.id) root.removeAttribute("id");
      root.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
    }

    _cloneSceneStackSnapshot() {
      const stack = this._sceneStackEl();
      if (!stack) return null;
      const clone = stack.cloneNode(true);
      clone.querySelector("#scene-compositor")?.remove();
      this._stripDomIds(clone);
      clone.classList.add("scene-stack-clone");
      return clone;
    }

    _cmdToBgVisualState(input) {
      const desc = readDesc(input);
      const layers = readBgLayers(input);
      if (layers.length) {
        return { desc, layers, kind: "group" };
      }
      return { desc, layers: [], kind: "color", color: guessBgColor(desc) };
    }

    _readBgVisualState() {
      const desc = this.bgLabel?.textContent || this._currentBgDesc || "";
      const group = this._bgGroupEl || this.bgPlaceholder?.querySelector(".bg-group");
      if (group) {
        const layers = [...group.querySelectorAll(".bg-plane")].map((plane, i) => {
          const img = plane.querySelector(".bg-plane__img");
          return {
            id: plane.dataset.planeId || `layer_${i + 1}`,
            assetName: img?.alt || "",
            assetFile: img?.getAttribute("src") || "",
            z: i,
            depth: Number(plane.dataset.depth) || 1,
          };
        }).filter((l) => l.assetFile);
        if (layers.length) return { desc, layers, kind: "group" };
      }
      const color =
        this.bgPlaceholder?.style?.background ||
        (this.bgPlaceholder ? getComputedStyle(this.bgPlaceholder).backgroundColor : "") ||
        guessBgColor(desc);
      return { desc, layers: [], kind: "color", color };
    }

    _applyBgStateToSnapshot(snapshotRoot, state) {
      if (!snapshotRoot || !state) return;
      const placeholder = snapshotRoot.querySelector(".bg-placeholder");
      if (!placeholder) return;
      placeholder.querySelectorAll(".bg-group").forEach((el) => el.remove());
      const legacyImg = placeholder.querySelector(".bg-image");
      if (legacyImg) {
        legacyImg.hidden = true;
        legacyImg.removeAttribute("src");
      }
      const systemBg = snapshotRoot.querySelector('.ui-image[data-image-id="img_bg"]');
      if (systemBg) systemBg.hidden = true;

      if (state.kind === "group" && Array.isArray(state.layers) && state.layers.length) {
        placeholder.style.background = "#0a0e12";
        const group = document.createElement("div");
        group.className = "bg-group";
        if (state.desc) group.dataset.bgGroup = state.desc;
        const sorted = [...state.layers].sort((a, b) => (a.z || 0) - (b.z || 0));
        sorted.forEach((layer, i) => {
          if (!layer.assetFile) return;
          const plane = document.createElement("div");
          plane.className = "bg-plane";
          plane.dataset.planeId = layer.id || `layer_${i + 1}`;
          if (state.desc) plane.dataset.bgGroup = state.desc;
          plane.dataset.depth = String(layer.depth ?? 1);
          const img = document.createElement("img");
          img.className = "bg-plane__img";
          img.alt = layer.assetName || plane.dataset.planeId;
          img.src = layer.assetFile;
          plane.appendChild(img);
          group.appendChild(plane);
        });
        placeholder.appendChild(group);
        return;
      }

      placeholder.style.background = state.color || guessBgColor(state.desc);
    }

    _setSceneStackLiveHidden(hidden) {
      const stack = this._sceneStackEl();
      if (!stack) return;
      for (const child of stack.children) {
        if (child === this._sceneCompositorEl) continue;
        child.style.visibility = hidden ? "hidden" : "";
      }
    }

    /** 转场期间隐藏对话框、选项、HUD 等非场景 UI */
    _suppressTransitionUi() {
      this.hideDialogue();
      this.hideChoice();
      this._transitionUiSnapshot = {};
      for (const id of ["dialogue-box", "choice-box", "game-hud"]) {
        const el = this.root?.querySelector(`#${id}`);
        if (!el) continue;
        this._transitionUiSnapshot[id] = el.hidden;
        el.hidden = true;
      }
    }

    _restoreTransitionUi() {
      if (!this._transitionUiSnapshot) return;
      for (const [id, wasHidden] of Object.entries(this._transitionUiSnapshot)) {
        const el = this.root?.querySelector(`#${id}`);
        if (el) el.hidden = wasHidden;
      }
      this._transitionUiSnapshot = null;
    }

    _onCompositorBegin() {
      this._suppressTransitionUi();
      this._setSceneStackLiveHidden(true);
    }

    _onCompositorEnd() {
      this._setSceneStackLiveHidden(false);
      this._restoreTransitionUi();
      if (this._sceneCompositorEl) this._sceneCompositorEl.hidden = true;
      if (this._sceneSlotFrom) {
        this._sceneSlotFrom.innerHTML = "";
        this._sceneSlotFrom.style.opacity = "1";
        this._sceneSlotFrom.style.clipPath = "none";
        this._sceneSlotFrom.style.webkitClipPath = "none";
        this._sceneSlotFrom.style.maskImage = "none";
        this._sceneSlotFrom.style.webkitMaskImage = "none";
      }
      if (this._sceneSlotTo) {
        this._sceneSlotTo.innerHTML = "";
        this._sceneSlotTo.style.opacity = "1";
        this._sceneSlotTo.style.clipPath = "none";
        this._sceneSlotTo.style.webkitClipPath = "none";
        this._sceneSlotTo.style.maskImage = "none";
        this._sceneSlotTo.style.webkitMaskImage = "none";
      }
    }

    getSceneCompositor() {
      this._ensureSceneCompositor();
      if (!this._sceneCompositorEl || !this._sceneSlotFrom || !this._sceneSlotTo) return null;

      const self = this;
      let activeToken = 0;

      return {
        begin(fromBgState, toBgState) {
          const token = ++activeToken;
          const fromClone = self._cloneSceneStackSnapshot();
          const toClone = self._cloneSceneStackSnapshot();
          if (!fromClone || !toClone) return token;

          self._applyBgStateToSnapshot(toClone, toBgState);

          self._sceneSlotFrom.innerHTML = "";
          self._sceneSlotTo.innerHTML = "";
          self._sceneSlotFrom.appendChild(fromClone);
          self._sceneSlotTo.appendChild(toClone);

          self._onCompositorBegin();
          self._sceneCompositorEl.hidden = false;
          return token;
        },

        applyFrame(token, frame) {
          if (token !== activeToken) return;
          const fromEl = self._sceneSlotFrom;
          const toEl = self._sceneSlotTo;
          if (!fromEl || !toEl) return;
          if (typeof VNTransition !== "undefined" && VNTransition.applyCompositorFrame) {
            VNTransition.applyCompositorFrame(fromEl, toEl, frame);
            return;
          }
          const t = Math.min(1, Math.max(0, Number(frame?.progress) || 0));
          toEl.style.opacity = String(t);
        },

        commit(cmd, token) {
          if (token !== activeToken) return;
          self.setBackground(cmd);
          self._onCompositorEnd();
        },

        cancel(token) {
          if (token != null && token !== activeToken) return;
          activeToken += 1;
          self._onCompositorEnd();
        },
      };
    }

    /** @deprecated 使用 getSceneCompositor */
    getBgCompositor() {
      return this.getSceneCompositor();
    }

    _ensureSpriteImage(el) {
      let img = el.querySelector(".sprite-image");
      if (!img) {
        img = document.createElement("img");
        img.className = "sprite-image";
        el.insertBefore(img, el.firstChild);
      }
      return img;
    }

    showOverlay(text) {
      this.overlayText.textContent = text;
      this.overlay.classList.remove("is-hidden");
    }

    hideOverlay() {
      this.overlay.classList.add("is-hidden");
    }

    setScene(cmd) {
      const isChange = cmd.action === "change";
      this.sceneLocation.textContent = isChange ? cmd.location : cmd.location;
      this.sceneTime.textContent = cmd.time ? cmd.time : "";
      this.sceneTime.hidden = !cmd.time;

      this.sceneBanner.hidden = false;
      this.sceneBanner.style.animation = "none";
      void this.sceneBanner.offsetWidth;
      this.sceneBanner.style.animation = "";

      clearTimeout(this._bannerTimer);
      this._bannerTimer = setTimeout(() => {
        this.sceneBanner.hidden = true;
      }, 2200);
    }

    setBackground(input) {
      const desc = readDesc(input);
      const layers = readBgLayers(input);
      this._currentBgDesc = desc;
      if (this.bgLabel) this.bgLabel.textContent = desc;

      if (layers.length) {
        if (this.bgPlaceholder) this.bgPlaceholder.style.background = "#0a0e12";
        this._mountBgGroup(desc, layers);
        this.onBackgroundApplied?.(desc, layers);
        return;
      }

      this._clearBgGroup();
      if (this.bgPlaceholder) {
        this.bgPlaceholder.style.background = guessBgColor(desc);
      }
      this.onBackgroundApplied?.(desc, []);
    }

    logAudio(tag, desc) {
      const entry = `[${tag}] ${desc}`;
      this.audioEntries.push(entry);
      if (this.audioEntries.length > 6) this.audioEntries.shift();
      this.audioLog.innerHTML = this.audioEntries
        .map((e) => `<p>${e}</p>`)
        .join("");
    }

    playBgm(cmd) {
      const desc = readDesc(cmd);
      const played = this.audio?.playBgm(cmd);
      this.logAudio("BGM", played ? `${desc} ▶` : `${desc}（无文件）`);
    }

    stopBgm() {
      this.audio?.stopBgm();
      this.logAudio("BGM", "关闭");
    }

    playSe(cmd) {
      const desc = readDesc(cmd);
      const played = this.audio?.playSe(cmd);
      this.logAudio("音效", played ? `${desc} ▶` : `${desc}（无文件）`);
    }

    playVoice(cmd) {
      const name = cmd?.voice || readDesc(cmd);
      const played = this.audio?.playVoice(cmd);
      this.logAudio("语音", played ? `${name} ▶` : `${name}（无文件）`);
    }

    stopSe(target) {
      this.audio?.stopSe(target);
      this.logAudio("音效停止", target || "全部");
    }

    toggleLog() {
      this.logVisible = !this.logVisible;
      this.audioLog.classList.toggle("is-visible", this.logVisible);
      return this.logVisible;
    }

    _getSpriteEl(pos) {
      return pos === "右" ? this.spriteRight : this.spriteLeft;
    }

    _resolvePos(char, pos) {
      if (pos) return pos;
      const existing = this.sprites[char];
      return existing ? existing.pos : "左";
    }

    _applySpriteVisual(el, char, expr, assetFile) {
      const nameEl = el.querySelector(".sprite-name");
      const exprEl = el.querySelector(".sprite-expr");
      const img = this._ensureSpriteImage(el);

      if (assetFile) {
        img.src = assetFile;
        img.hidden = false;
        if (nameEl) nameEl.hidden = true;
        if (exprEl) exprEl.hidden = true;
      } else {
        img.hidden = true;
        img.removeAttribute("src");
        if (nameEl) {
          nameEl.hidden = false;
          nameEl.textContent = char;
        }
        if (exprEl) {
          exprEl.hidden = false;
          exprEl.textContent = expr;
        }
      }
    }

    showSprite(char, pos, expr, assetFile) {
      const resolvedPos = this._resolvePos(char, pos);
      const el = this._getSpriteEl(resolvedPos);
      const charClass = CHAR_CLASS[char] || "";

      el.className = `sprite sprite--${resolvedPos === "右" ? "right" : "left"} sprite--${charClass} is-entering`;
      const file = assetFile || "";
      this._applySpriteVisual(el, char, expr, file);
      el.hidden = false;

      this.sprites[char] = { pos: resolvedPos, expr, el, assetFile: file };

      clearTimeout(el._enterTimer);
      el._enterTimer = setTimeout(() => el.classList.remove("is-entering"), 450);
    }

    showSpriteFromCmd(cmd) {
      this.showSprite(cmd.char, cmd.pos, cmd.expr, cmd.assetFile);
    }

    changeSprite(char, expr, assetFile) {
      const data = this.sprites[char];
      const file = assetFile ?? data?.assetFile ?? "";
      if (!data) {
        this.showSprite(char, null, expr, file);
        return;
      }
      data.expr = expr;
      if (assetFile) data.assetFile = assetFile;
      this._applySpriteVisual(data.el, char, expr, file);
      data.el.classList.add("is-entering");
      clearTimeout(data.el._enterTimer);
      data.el._enterTimer = setTimeout(() => data.el.classList.remove("is-entering"), 450);
    }

    changeSpriteFromCmd(cmd) {
      this.changeSprite(cmd.char, cmd.expr, cmd.assetFile);
    }

    hideSprite(char) {
      const data = this.sprites[char];
      if (!data) return;

      const el = data.el;
      el.classList.add("is-leaving");
      clearTimeout(el._leaveTimer);
      el._leaveTimer = setTimeout(() => {
        el.hidden = true;
        el.classList.remove("is-leaving");
      }, 400);

      delete this.sprites[char];
    }

    async showDialogue(speaker, text) {
      this.hideChoice();
      this._cancelTypewriter();

      const charClass = CHAR_CLASS[speaker] || "";
      const { speakerEl, textEl, hintEl } = this._resolveDialogueElements();
      const fullText = String(text ?? "");
      const textReveal = this._getTextReveal();

      if (speakerEl) {
        speakerEl.textContent = speaker;
        if (speakerEl.classList) {
          speakerEl.className = `ui-internal ui-internal--text${charClass ? ` dialogue-speaker--${charClass}` : ""}`;
          speakerEl.dataset.internalRole = "speaker";
        }
      }

      this.dialogueBox.hidden = false;
      this.dialogueBox.classList.remove("is-hidden");
      this._setDialogueHintVisible(hintEl, textReveal, false);

      const delayMs = this._getCharDelayMs(textReveal);
      if (textReveal.mode === "instant" || delayMs === 0 || !textEl) {
        if (textEl) textEl.textContent = fullText;
        this._setDialogueHintVisible(hintEl, textReveal, true);
        return;
      }

      const token = this._typewriterToken;
      this._typing = true;
      textEl.textContent = "";

      await new Promise((resolve) => {
        this._typewriterState = {
          token,
          fullText,
          textEl,
          hintEl,
          textReveal,
          resolve,
          cancelled: false,
        };

        const run = async () => {
          const chars = [...fullText];
          for (let i = 0; i < chars.length; i++) {
            if (token !== this._typewriterToken || this._typewriterState?.cancelled) return;
            textEl.textContent += chars[i];
            if (i < chars.length - 1) await this._sleep(delayMs);
          }
          if (token !== this._typewriterToken || this._typewriterState?.cancelled) return;
          this._typing = false;
          this._typewriterState = null;
          this._setDialogueHintVisible(hintEl, textReveal, true);
          resolve();
        };

        run();
      });
    }

    hideDialogue() {
      this._cancelTypewriter();
      this.dialogueBox.hidden = true;
      this.dialogueBox.classList.add("is-hidden");
    }

    showChoice(prompt, options) {
      return new Promise((resolve) => {
        this.hideDialogue();
        if (!this.choiceBox) {
          resolve(0);
          return;
        }

        const promptEl = this.choiceBox.querySelector('[data-internal-role="prompt"]') || this.choicePrompt;
        if (promptEl) promptEl.textContent = prompt || "";

        let list = this.choiceBox.querySelector(".choice-runtime-list");
        if (!list) {
          list = document.createElement("div");
          list.className = "choice-runtime-list";
          this.choiceBox.appendChild(list);
        }
        list.innerHTML = "";

        const templateHit = this.choiceBox.querySelector('[data-internal-role="choice-hit"]');
        const gap = 10;
        const baseTop = templateHit?.offsetTop ?? 400;
        const baseLeft = templateHit?.offsetLeft ?? 660;
        const btnW = templateHit?.offsetWidth ?? 600;
        const btnH = templateHit?.offsetHeight ?? 48;

        options.forEach((opt, index) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "choice-btn choice-runtime-btn";
          btn.textContent = opt.label || `选项 ${index + 1}`;
          btn.style.position = "absolute";
          btn.style.left = `${baseLeft}px`;
          btn.style.width = `${btnW}px`;
          btn.style.height = `${btnH}px`;
          btn.style.top = `${baseTop + index * (btnH + gap)}px`;
          btn.addEventListener("click", (e) => {
            e.stopPropagation();
            this.hideChoice();
            resolve(index);
          });
          list.appendChild(btn);
        });

        this.choiceBox.hidden = false;
      });
    }

    hideChoice() {
      if (this.choiceBox) this.choiceBox.hidden = true;
      const list = this.choiceBox?.querySelector(".choice-runtime-list");
      if (list) list.innerHTML = "";
    }

    applyVisualState(state) {
      if (!state) return;
      this.hideOverlay();
      this.hideDialogue();
      this.hideChoice();

      if (state.bg) {
        this.setBackground(
          typeof state.bg === "object"
            ? state.bg
            : { desc: state.bg, assetFile: state.bgAssetFile || "" },
        );
      }

      if (state.scene) {
        this.sceneLocation.textContent = state.scene.location || "";
        this.sceneTime.textContent = state.scene.time || "";
        this.sceneTime.hidden = !state.scene.time;
        this.sceneBanner.hidden = true;
        clearTimeout(this._bannerTimer);
      }

      for (const el of [this.spriteLeft, this.spriteRight]) {
        if (el) {
          el.hidden = true;
          el.classList.remove("is-entering", "is-leaving");
        }
      }
      this.sprites = {};

      for (const [char, data] of Object.entries(state.sprites || {})) {
        const resolvedPos = data.pos || "左";
        const el = this._getSpriteEl(resolvedPos);
        const charClass = CHAR_CLASS[char] || "";
        el.className = `sprite sprite--${resolvedPos === "右" ? "right" : "left"} sprite--${charClass}`;
        this._applySpriteVisual(el, char, data.expr || "", data.assetFile || "");
        el.hidden = false;
        el.classList.remove("is-entering", "is-leaving");
        this.sprites[char] = {
          pos: resolvedPos,
          expr: data.expr || "",
          el,
          assetFile: data.assetFile || "",
        };
      }

      if (Array.isArray(state.audioLog) && state.audioLog.length) {
        this.audioEntries = state.audioLog.slice(-6);
        this.audioLog.innerHTML = this.audioEntries
          .map((e) => `<p>${e}</p>`)
          .join("");
      }
    }

    playBgWithTransition(cmd) {
      if (typeof VNTransition !== "undefined" && this._transition) {
        const compositor = this.getSceneCompositor?.() || null;
        return this._transition.playFromCommand(cmd, {
          onSwap: () => this.setBackground(cmd),
          compositor,
          fromState: compositor ? this._readBgVisualState() : null,
          toState: compositor ? this._cmdToBgVisualState(cmd) : null,
          cmd,
          suppressUi: () => this._suppressTransitionUi(),
          restoreUi: () => this._restoreTransitionUi(),
        });
      }
      this.setBackground(cmd);
      return Promise.resolve();
    }

    playEffect(cmd) {
      if (typeof VNScreenEffect !== "undefined" && this._screenEffect) {
        if (cmd && typeof cmd === "object") {
          return this._screenEffect.playFromCommand(cmd);
        }
        return this._screenEffect.playByScript(cmd);
      }
      return Promise.resolve();
    }

    setScreenEffect(api) {
      this._screenEffect = api || null;
    }

    setTransition(api) {
      this._transition = api || null;
    }
  }

  global.GameRenderer = GameRenderer;
})(window);
