/**
 * Electron 主进程 — 为导出包提供本地 HTTP 静态服务（第二期 2.5）
 *
 * 游戏资源在 game/ 子目录；用 http 而非 file://，保证 fetch 与 WebGL 正常。
 */
const { app, BrowserWindow } = require("electron");
const http = require("http");
const fs = require("fs");
const path = require("path");

const GAME_ROOT = path.join(__dirname, "game");
const HOST = "127.0.0.1";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "text/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".wasm": "application/wasm",
  ".atlas": "text/plain; charset=utf-8",
  ".vnenc": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".bat": "text/plain; charset=utf-8",
};

function mimeFor(filePath) {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream";
}

function createStaticServer() {
  return http.createServer((req, res) => {
    try {
      const url = new URL(req.url, `http://${HOST}`);
      let rel = decodeURIComponent(url.pathname);
      if (rel === "/") rel = "/index.html";
      const filePath = path.normalize(path.join(GAME_ROOT, rel));
      if (!filePath.startsWith(GAME_ROOT)) {
        res.statusCode = 403;
        res.end("Forbidden");
        return;
      }
      fs.readFile(filePath, (err, data) => {
        if (err) {
          res.statusCode = 404;
          res.end("Not Found");
          return;
        }
        res.setHeader("Content-Type", mimeFor(filePath));
        res.end(data);
      });
    } catch (e) {
      res.statusCode = 500;
      res.end("Internal Server Error");
    }
  });
}

let server = null;
let mainWindow = null;

function openGameWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 540,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.loadURL(`http://${HOST}:${port}/index.html`);
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  server = createStaticServer();
  server.listen(0, HOST, () => {
    const port = server.address().port;
    openGameWindow(port);
  });
});

app.on("window-all-closed", () => {
  if (server) {
    server.close();
    server = null;
  }
  app.quit();
});

app.on("activate", () => {
  if (!mainWindow && server?.address()) {
    openGameWindow(server.address().port);
  }
});
