/**
 * VNAudio — 模板示例用音频播放（BGM / SE）
 */
(function (global) {
  "use strict";

  class VNAudio {
    constructor() {
      this.bgmEl = null;
      this.seEls = [];
      this.maxSe = 6;
      this.seVolumeGain = 0.8;
      this._applyStoredSettings();
    }

    _applyStoredSettings() {
      if (typeof global.VNSettings === "undefined") return;
      global.VNSettings.applyToAudio(this, global.VNSettings.read());
    }

    _makeAudio() {
      const el = new Audio();
      el.preload = "auto";
      return el;
    }

    playBgm(cmd) {
      const url = cmd?.assetFile;
      const desc = cmd?.desc || "BGM";
      if (!url) {
        console.warn("[VNAudio] BGM 无 assetFile:", desc);
        return false;
      }
      if (!this.bgmEl) this.bgmEl = this._makeAudio();
      const el = this.bgmEl;
      if (el.src !== new URL(url, location.href).href) {
        el.src = url;
      }
      el.loop = cmd.loop !== false;
      if (typeof global.VNSettings !== "undefined") {
        el.volume = global.VNSettings.volumeToGain(global.VNSettings.read().bgmVolume);
      } else {
        el.volume = 0.8;
      }
      el.play().catch((e) => console.warn("[VNAudio] BGM 播放失败:", e.message));
      return true;
    }

    stopBgm() {
      if (!this.bgmEl) return;
      this.bgmEl.pause();
      this.bgmEl.currentTime = 0;
    }

    playSe(cmd) {
      const url = cmd?.assetFile;
      const desc = cmd?.desc || "音效";
      if (!url) {
        console.warn("[VNAudio] 音效无 assetFile:", desc);
        return false;
      }
      const el = this._makeAudio();
      el.src = url;
      el.loop = false;
      el.volume = this.seVolumeGain;
      this.seEls.push(el);
      if (this.seEls.length > this.maxSe) {
        const old = this.seEls.shift();
        old.pause();
      }
      el.play().catch((e) => console.warn("[VNAudio] 音效播放失败:", e.message));
      el.addEventListener("ended", () => {
        const idx = this.seEls.indexOf(el);
        if (idx >= 0) this.seEls.splice(idx, 1);
      });
      return true;
    }

    playVoice(cmd) {
      const url = cmd?.voiceFile || cmd?.assetFile;
      const desc = cmd?.voice || cmd?.desc || "语音";
      if (!url) {
        console.warn("[VNAudio] 语音无 voiceFile:", desc);
        return false;
      }
      if (!this.voiceEl) this.voiceEl = this._makeAudio();
      const el = this.voiceEl;
      el.pause();
      el.currentTime = 0;
      el.src = url;
      el.loop = false;
      el.volume = this.seVolumeGain;
      el.play().catch((e) => console.warn("[VNAudio] 语音播放失败:", e.message));
      return true;
    }

    stopVoice() {
      if (!this.voiceEl) return;
      this.voiceEl.pause();
      this.voiceEl.currentTime = 0;
    }

    stopSe(_target) {
      for (const el of this.seEls) el.pause();
      this.seEls = [];
    }
  }

  global.VNAudio = VNAudio;
})(typeof window !== "undefined" ? window : globalThis);
