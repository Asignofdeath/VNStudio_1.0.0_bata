/**
 * 导出发行图标 — PNG 转 ICO、Windows 启动快捷方式
 *
 * publish.json 的 icon 用于 EXE 图标与 .lnk（指向 .bat）的自定义图标。
 */
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const EXPORT_ICON_FILE = "game-icon.ico";

/** 解析导出包内 publish.icon 对应的绝对路径 */
function resolvePublishIconInPackage(packageDir, publish) {
  const rel = String(publish?.icon || "").trim().replace(/\\/g, "/");
  if (!rel || !rel.startsWith("assets/") || rel.includes("..")) return null;
  const abs = path.join(packageDir, rel.split("/").join(path.sep));
  if (!fs.existsSync(abs)) return null;
  return abs;
}

/** PNG/JPG/WebP 等位图转 ICO，写入导出包根目录 */
async function materializeExportLauncherIcon(packageDir, publish) {
  const sourcePath = resolvePublishIconInPackage(packageDir, publish);
  if (!sourcePath) return null;

  const icoPath = path.join(packageDir, EXPORT_ICON_FILE);
  try {
    const pngToIco = require("png-to-ico");
    const buf = await pngToIco(sourcePath);
    fs.writeFileSync(icoPath, buf);
    return { icoPath, sourcePath };
  } catch (e) {
    throw new Error(`发行图标转 ICO 失败: ${e.message}`);
  }
}

/**
 * 创建带自定义图标的 .lnk，指向同目录下的 .bat（仅 Windows）
 * @returns {boolean} 是否成功创建
 */
function createWindowsBatShortcut({ outDir, batName, lnkName, icoPath }) {
  if (process.platform !== "win32") return false;
  if (!icoPath || !fs.existsSync(icoPath)) return false;

  const batPath = path.join(outDir, batName);
  const lnkPath = path.join(outDir, lnkName);
  if (!fs.existsSync(batPath)) return false;

  const ps1 = path.join(outDir, ".vn-create-shortcut.ps1");
  const esc = (p) => String(p).replace(/'/g, "''");
  const script = `$Wsh = New-Object -ComObject WScript.Shell
$S = $Wsh.CreateShortcut('${esc(lnkPath)}')
$S.TargetPath = '${esc(batPath)}'
$S.WorkingDirectory = '${esc(outDir)}'
$S.IconLocation = '${esc(icoPath)},0'
$S.Save()
`;
  try {
    fs.writeFileSync(ps1, script, "utf8");
    execFileSync(
      "powershell",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps1],
      { stdio: "pipe" },
    );
    return fs.existsSync(lnkPath);
  } catch {
    return false;
  } finally {
    try {
      fs.unlinkSync(ps1);
    } catch {
      /* ignore */
    }
  }
}

module.exports = {
  EXPORT_ICON_FILE,
  resolvePublishIconInPackage,
  materializeExportLauncherIcon,
  createWindowsBatShortcut,
};
