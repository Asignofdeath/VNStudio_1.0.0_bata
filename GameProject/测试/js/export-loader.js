/**
 * 导出包运行时 — 加密章节剧本加载器（第二期 2.4）
 *
 * 读取 export-build.json 与 data/<章节>.vnenc，用 Web Crypto 解密后挂载 window[章节名]。
 * 非加密导出包不会生成 export-build.json，game.js 仍走 js/<章节>.js。
 */
(function (g) {
  "use strict";

  const BUILD_FILE = "export-build.json";

  function b64ToBytes(b64) {
    const bin = atob(String(b64 || ""));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function importAesKey(base64Key) {
    const raw = b64ToBytes(base64Key);
    return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
  }

  async function decryptPayload(payload, cryptoKey) {
    if (!payload || payload.v !== 1) {
      throw new Error("不支持的加密载荷版本");
    }
    const iv = b64ToBytes(payload.iv);
    const tag = b64ToBytes(payload.tag);
    const data = b64ToBytes(payload.data);
    const combined = new Uint8Array(data.length + tag.length);
    combined.set(data, 0);
    combined.set(tag, data.length);
    const plainBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      cryptoKey,
      combined,
    );
    return new TextDecoder().decode(plainBuf);
  }

  const ExportLoader = {
    _config: null,
    _configPromise: null,
    _key: null,

    async ensureConfig() {
      if (this._config) return this._config;
      if (this._configPromise) return this._configPromise;
      this._configPromise = (async () => {
        try {
          const res = await fetch(BUILD_FILE, { cache: "no-store" });
          if (!res.ok) {
            this._config = null;
            return null;
          }
          const json = await res.json();
          this._config = json && typeof json === "object" ? json : null;
          if (this._config?.encryptedScripts && this._config.scriptKey) {
            this._key = await importAesKey(this._config.scriptKey);
          }
          return this._config;
        } catch (e) {
          console.warn("[export-loader] 读取 export-build.json 失败:", e);
          this._config = null;
          return null;
        } finally {
          this._configPromise = null;
        }
      })();
      return this._configPromise;
    },

    isEncrypted() {
      return this._config?.encryptedScripts === true && !!this._key;
    },

    async loadChapter(chapterId) {
      const id = String(chapterId || "").trim();
      if (!id) throw new Error("缺少章节 ID");

      await this.ensureConfig();
      if (!this.isEncrypted()) {
        throw new Error("当前导出包未启用剧本加密");
      }

      const res = await fetch(`data/${encodeURIComponent(id)}.vnenc`, {
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error(`无法加载 data/${id}.vnenc`);
      }

      const payload = await res.json();
      const plain = await decryptPayload(payload, this._key);
      const data = JSON.parse(plain);
      g[id] = data;
      return data;
    },
  };

  g.ExportLoader = ExportLoader;
})(typeof window !== "undefined" ? window : globalThis);
