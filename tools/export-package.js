/**
 * 导出包二次打包 — 将组装好的文件夹压缩为 ZIP（第二期 2.1）
 *
 * 依赖 archiver@7：工具链为 CommonJS，v8 起为纯 ESM，暂不升级。
 */
const fs = require("fs");
const path = require("path");
const archiver = require("archiver");

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

/**
 * 将目录内容打成 ZIP（根目录为 sourceDir 内文件，不额外包一层父文件夹名）
 * @param {string} sourceDir 已组装的导出目录
 * @param {string} zipPath 目标 .zip 路径
 * @returns {Promise<{ zipPath: string, bytes: number }>}
 */
function zipDirectory(sourceDir, zipPath) {
  if (!fs.existsSync(sourceDir)) {
    return Promise.reject(new Error(`导出目录不存在: ${sourceDir}`));
  }

  return new Promise((resolve, reject) => {
    ensureDir(path.dirname(zipPath));
    const output = fs.createWriteStream(zipPath);
    const archive = archiver("zip", { zlib: { level: 9 } });

    output.on("close", () => {
      resolve({ zipPath, bytes: archive.pointer() });
    });
    archive.on("error", reject);
    output.on("error", reject);

    archive.pipe(output);
    // false = 不把 sourceDir 文件夹名作为 ZIP 内顶层目录
    archive.directory(sourceDir, false);
    archive.finalize();
  });
}

module.exports = {
  zipDirectory,
};
