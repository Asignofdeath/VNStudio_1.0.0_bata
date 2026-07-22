/**
 * Windows 下用 PowerShell 下载文件（走系统证书库，避免 Node fetch TLS 失败）
 * 进度会打印到当前 CMD / 控制台。
 */
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");

function formatBytes(n) {
  const num = Number(n) || 0;
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * @param {string} url
 * @param {string} destPath
 * @param {{ label?: string }} [options]
 * @returns {Promise<{ path: string, bytes: number }>}
 */
function downloadFileWindows(url, destPath, options = {}) {
  return new Promise((resolve, reject) => {
    if (process.platform !== "win32") {
      reject(new Error("当前仅支持在 Windows 上下载此文件"));
      return;
    }

    const label = options.label || path.basename(destPath);
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    if (fs.existsSync(destPath)) {
      try {
        fs.unlinkSync(destPath);
      } catch {
        /* ignore */
      }
    }

    console.log("");
    console.log("========================================");
    console.log(`  Downloading: ${label}`);
    console.log(`  From: ${url}`);
    console.log(`  To:   ${destPath}`);
    console.log("========================================");

    // Stream download + print PROGRESS lines (pct read total)
    const psScript = `
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$uri = $env:VN_DL_URL
$out = $env:VN_DL_OUT
$request = [System.Net.HttpWebRequest]::Create($uri)
$request.AllowAutoRedirect = $true
$request.UserAgent = 'VNStudio-Downloader'
$response = $request.GetResponse()
try {
  $total = [int64]$response.ContentLength
  $stream = $response.GetResponseStream()
  $fs = [System.IO.File]::Create($out)
  try {
    $buffer = New-Object byte[] 262144
    $readTotal = [int64]0
    $lastPct = -1
    $lastReport = [DateTime]::UtcNow
    while (($n = $stream.Read($buffer, 0, $buffer.Length)) -gt 0) {
      $fs.Write($buffer, 0, $n)
      $readTotal += $n
      $now = [DateTime]::UtcNow
      if ($total -gt 0) {
        $pct = [int](($readTotal * 100) / $total)
        if ($pct -ne $lastPct -and (($pct - $lastPct) -ge 1 -or ($now - $lastReport).TotalMilliseconds -ge 500 -or $pct -eq 100)) {
          Write-Output ("PROGRESS {0} {1} {2}" -f $pct, $readTotal, $total)
          $lastPct = $pct
          $lastReport = $now
        }
      } elseif (($now - $lastReport).TotalMilliseconds -ge 800) {
        Write-Output ("PROGRESS -1 {0} -1" -f $readTotal)
        $lastReport = $now
      }
    }
    if ($total -lt 0) { Write-Output ("PROGRESS 100 {0} {0}" -f $readTotal) }
    elseif ($lastPct -ne 100 -and $total -gt 0) { Write-Output ("PROGRESS 100 {0} {1}" -f $readTotal, $total) }
  } finally {
    $fs.Close()
  }
  $stream.Close()
} finally {
  $response.Close()
}
`;

    const child = spawn(
      "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", psScript],
      {
        env: { ...process.env, VN_DL_URL: url, VN_DL_OUT: destPath },
        windowsHide: true,
      },
    );

    let stderr = "";
    let lastBar = "";

    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      const lines = String(chunk).split(/\r?\n/);
      for (const line of lines) {
        const m = /^PROGRESS\s+(-?\d+)\s+(\d+)\s+(-?\d+)\s*$/.exec(line.trim());
        if (!m) continue;
        const pct = Number(m[1]);
        const read = Number(m[2]);
        const total = Number(m[3]);
        let bar;
        if (pct >= 0 && total > 0) {
          const width = 28;
          const filled = Math.max(0, Math.min(width, Math.round((pct * width) / 100)));
          bar = `[${"#".repeat(filled)}${"-".repeat(width - filled)}] ${pct}%  ${formatBytes(read)} / ${formatBytes(total)}`;
        } else {
          bar = `[..........] ${formatBytes(read)} downloaded`;
        }
        if (bar !== lastBar) {
          process.stdout.write(`\r  ${bar}   `);
          lastBar = bar;
        }
      }
    });

    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });

    child.on("error", (err) => {
      reject(new Error(err.message || String(err)));
    });

    child.on("close", (code) => {
      process.stdout.write("\n");
      if (code !== 0) {
        const detail = stderr.trim() || `PowerShell exited with code ${code}`;
        console.log(`  [FAIL] ${label}: ${detail}`);
        console.log("");
        reject(new Error(detail));
        return;
      }
      if (!fs.existsSync(destPath) || fs.statSync(destPath).size <= 0) {
        console.log(`  [FAIL] ${label}: empty file`);
        console.log("");
        reject(new Error("下载完成但文件为空或不存在"));
        return;
      }
      const bytes = fs.statSync(destPath).size;
      console.log(`  [OK] Saved ${formatBytes(bytes)}`);
      console.log(`  [OK] ${destPath}`);
      console.log("========================================");
      console.log("");
      resolve({ path: destPath, bytes });
    });
  });
}

module.exports = { downloadFileWindows, formatBytes };
