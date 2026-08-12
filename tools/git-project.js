/**
 * 游戏工程 Git 操作（沙箱：仅 GameProject/<folder>/）
 */
const { execFile, execFileSync, spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const { resolveProjectDir } = require("./project-core.js");

const DEFAULT_GITIGNORE = `# VN Studio 游戏工程
*.log
*.tmp
*.bak
*~
.DS_Store
Thumbs.db
desktop.ini

# 本地缓存 / 草稿（如有）
.cache/
`;

function runGit(cwd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(
      "git",
      args,
      {
        cwd,
        windowsHide: true,
        maxBuffer: opts.maxBuffer || 12 * 1024 * 1024,
        env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
      },
      (err, stdout, stderr) => {
        if (err) {
          const msg = String(stderr || stdout || err.message || "").trim() || "git 命令失败";
          const e = new Error(msg);
          e.code = err.code;
          e.gitArgs = args;
          reject(e);
          return;
        }
        resolve(String(stdout ?? ""));
      },
    );
  });
}


/** git diff 在有差异时 exit 1，视为成功 */
function runGitDiff(cwd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(
      "git",
      args,
      {
        cwd,
        windowsHide: true,
        maxBuffer: opts.maxBuffer || 12 * 1024 * 1024,
        env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
      },
      (err, stdout, stderr) => {
        if (err) {
          const code = err.code;
          if (code === 1 || code === "1") {
            resolve(String(stdout ?? ""));
            return;
          }
          const msg = String(stderr || stdout || err.message || "").trim() || "git diff 失败";
          const e = new Error(msg);
          e.code = code;
          e.gitArgs = args;
          reject(e);
          return;
        }
        resolve(String(stdout ?? ""));
      },
    );
  });
}

function runGitSync(cwd, args) {
  try {
    return execFileSync("git", args, {
      cwd,
      windowsHide: true,
      encoding: "utf8",
      maxBuffer: 12 * 1024 * 1024,
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (err) {
    const msg = String(err.stderr || err.stdout || err.message || "").trim() || "git 命令失败";
    const e = new Error(msg);
    e.code = err.status;
    e.gitArgs = args;
    throw e;
  }
}

async function detectGit() {
  try {
    const version = (await runGit(process.cwd(), ["--version"])).trim();
    return { installed: true, version };
  } catch {
    return { installed: false, version: null };
  }
}

function isGitRepo(dir) {
  return fs.existsSync(path.join(dir, ".git"));
}

function ensureGitignore(dir) {
  const file = path.join(dir, ".gitignore");
  if (fs.existsSync(file)) return { created: false };
  fs.writeFileSync(file, DEFAULT_GITIGNORE, "utf8");
  return { created: true };
}

async function ensureLocalIdentity(dir) {
  try {
    await runGit(dir, ["config", "user.name"]);
  } catch {
    await runGit(dir, ["config", "user.name", "VN Studio"]);
  }
  try {
    await runGit(dir, ["config", "user.email"]);
  } catch {
    await runGit(dir, ["config", "user.email", "vn-studio@local"]);
  }
}

function parsePorcelain(stdout) {
  const changes = [];
  for (const raw of String(stdout || "").split(/\r?\n/)) {
    if (!raw) continue;
    const xy = raw.slice(0, 2);
    let file = raw.slice(3);
    if (file.startsWith('"') && file.endsWith('"')) {
      try {
        file = JSON.parse(file);
      } catch {
        file = file.slice(1, -1);
      }
    }
    if (file.includes(" -> ")) {
      file = file.split(" -> ").pop().trim();
    }
    changes.push({
      xy,
      path: file,
      index: xy[0] || " ",
      worktree: xy[1] || " ",
    });
  }
  return changes;
}

function assertSafeRelPath(relPath) {
  const rel = String(relPath || "").replace(/\\/g, "/").trim();
  if (!rel || rel.startsWith("/") || rel.includes("..")) {
    throw new Error("非法文件路径");
  }
  if (rel === ".git" || rel.startsWith(".git/")) {
    throw new Error("不能操作 .git 目录");
  }
  return rel;
}

async function getStatus(folder) {
  const dir = resolveProjectDir(folder);
  const git = await detectGit();
  if (!git.installed) {
    return {
      ok: true,
      gitInstalled: false,
      isRepo: false,
      branch: null,
      changes: [],
      clean: true,
      version: null,
    };
  }

  if (!isGitRepo(dir)) {
    return {
      ok: true,
      gitInstalled: true,
      isRepo: false,
      branch: null,
      changes: [],
      clean: true,
      version: git.version,
    };
  }

  const branch = (await runGit(dir, ["rev-parse", "--abbrev-ref", "HEAD"])).trim();
  const porcelain = await runGit(dir, ["status", "--porcelain=v1", "-u"]);
  const changes = parsePorcelain(porcelain);
  const base = {
    ok: true,
    gitInstalled: true,
    isRepo: true,
    branch: branch || "HEAD",
    changes,
    clean: changes.length === 0,
    version: git.version,
  };
  return enrichTracking(dir, base);
}

async function initRepo(folder) {
  const dir = resolveProjectDir(folder);
  const git = await detectGit();
  if (!git.installed) {
    throw new Error("未检测到 Git，请先安装 Git for Windows：https://git-scm.com/download/win");
  }
  if (isGitRepo(dir)) {
    return getStatus(folder);
  }

  await runGit(dir, ["init"]);
  ensureGitignore(dir);
  await ensureLocalIdentity(dir);
  await runGit(dir, ["add", "-A"]);
  try {
    await runGit(dir, ["commit", "-m", "Initial commit"]);
  } catch (e) {
    // 可能无变更；允许空仓库
    if (!/nothing to commit/i.test(e.message)) {
      try {
        await runGit(dir, ["commit", "--allow-empty", "-m", "Initial commit"]);
      } catch (e2) {
        throw e2;
      }
    }
  }
  return getStatus(folder);
}

async function commitAll(folder, message) {
  const dir = resolveProjectDir(folder);
  const git = await detectGit();
  if (!git.installed) throw new Error("未检测到 Git");
  if (!isGitRepo(dir)) throw new Error("尚未初始化 Git 仓库");

  const msg = String(message || "").trim();
  if (!msg) throw new Error("请填写提交说明");
  if (msg.length > 500) throw new Error("提交说明过长");

  await ensureLocalIdentity(dir);
  await runGit(dir, ["add", "-A"]);
  const porcelain = await runGit(dir, ["status", "--porcelain=v1", "-u"]);
  if (!String(porcelain).trim()) {
    throw new Error("没有可提交的变更");
  }
  await runGit(dir, ["commit", "-m", msg]);
  return getStatus(folder);
}

async function getLog(folder, limit = 30) {
  const dir = resolveProjectDir(folder);
  const git = await detectGit();
  if (!git.installed) throw new Error("未检测到 Git");
  if (!isGitRepo(dir)) {
    return { ok: true, commits: [] };
  }

  const n = Math.min(Math.max(Number(limit) || 30, 1), 100);
  let stdout = "";
  try {
    stdout = await runGit(dir, [
      "log",
      `-n${n}`,
      "--pretty=format:%H\t%h\t%ci\t%s",
    ]);
  } catch (e) {
    if (/does not have any commits|unknown revision|bad revision/i.test(e.message)) {
      return { ok: true, commits: [] };
    }
    throw e;
  }

  const commits = String(stdout)
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [hash, short, date, ...rest] = line.split("\t");
      return {
        hash,
        short,
        date,
        subject: rest.join("\t"),
      };
    });
  return { ok: true, commits };
}

async function restoreFile(folder, relPath) {
  const dir = resolveProjectDir(folder);
  if (!isGitRepo(dir)) throw new Error("尚未初始化 Git 仓库");
  const rel = assertSafeRelPath(relPath);
  const abs = path.join(dir, rel);
  if (!abs.startsWith(dir + path.sep) && abs !== dir) {
    throw new Error("路径越界");
  }
  await runGit(dir, ["checkout", "HEAD", "--", rel]);
  return getStatus(folder);
}

async function resetHard(folder) {
  const dir = resolveProjectDir(folder);
  if (!isGitRepo(dir)) throw new Error("尚未初始化 Git 仓库");
  await runGit(dir, ["reset", "--hard", "HEAD"]);
  await runGit(dir, ["clean", "-fd"]);
  return getStatus(folder);
}

/**
 * 回溯到指定提交：git reset --hard <commit> + clean -fd
 * （丢弃该提交之后的提交与未提交修改；不可从本界面撤销）
 */
async function resetToCommit(folder, commitHash) {
  const dir = resolveProjectDir(folder);
  if (!isGitRepo(dir)) throw new Error("尚未初始化 Git 仓库");
  const hash = String(commitHash || "").trim();
  if (!/^[0-9a-f]{7,40}$/i.test(hash)) {
    throw new Error("无效的提交哈希");
  }
  let full;
  try {
    full = (await runGit(dir, ["rev-parse", "--verify", `${hash}^{commit}`])).trim();
  } catch {
    throw new Error("找不到该提交");
  }
  await runGit(dir, ["reset", "--hard", full]);
  await runGit(dir, ["clean", "-fd"]);
  return getStatus(folder);
}

function findGitBashExe() {
  const candidates = [
    process.env.PROGRAMFILES && path.join(process.env.PROGRAMFILES, "Git", "git-bash.exe"),
    process.env["PROGRAMFILES(X86)"] && path.join(process.env["PROGRAMFILES(X86)"], "Git", "git-bash.exe"),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Programs", "Git", "git-bash.exe"),
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function spawnDetached(command, args, opts) {
  const child = spawn(command, args, {
    detached: true,
    stdio: "ignore",
    windowsHide: false,
    ...opts,
  });
  child.unref();
  return child;
}

/**
 * 在当前游戏工程目录打开交互式终端（优先 Git Bash）。
 * 不要求已 init；用户可在命令行自行操作。
 */
function openTerminal(folder) {
  const dir = resolveProjectDir(folder);
  const title = `Git · ${path.basename(dir)}`;

  if (process.platform === "win32") {
    const bash = findGitBashExe();
    if (bash) {
      spawnDetached(bash, [`--cd=${dir}`], { cwd: dir });
      return { ok: true, shell: "git-bash", cwd: dir };
    }
    spawnDetached("cmd.exe", ["/K", `title ${title}`], { cwd: dir });
    return { ok: true, shell: "cmd", cwd: dir };
  }

  if (process.platform === "darwin") {
    spawnDetached("open", ["-a", "Terminal", dir]);
    return { ok: true, shell: "Terminal", cwd: dir };
  }

  const linuxTerms = [
    ["x-terminal-emulator", []],
    ["gnome-terminal", [`--working-directory=${dir}`]],
    ["konsole", ["--workdir", dir]],
    ["xfce4-terminal", [`--working-directory=${dir}`]],
  ];
  for (const [cmd, args] of linuxTerms) {
    try {
      spawnDetached(cmd, args, { cwd: dir });
      return { ok: true, shell: cmd, cwd: dir };
    } catch {
      /* try next */
    }
  }
  throw new Error("未找到可用的终端程序");
}


const DIFF_MAX_BYTES_DEFAULT = 800 * 1024;

/**
 * 获取文本 diff。
 * - path + 无 commit：工作区相对 HEAD（未跟踪文件用 --no-index）
 * - commit：该提交相对其父提交（根提交用 show）
 */
async function getDiff(folder, opts = {}) {
  const dir = resolveProjectDir(folder);
  if (!isGitRepo(dir)) throw new Error("尚未初始化 Git 仓库");

  const maxBytes = Math.min(
    Math.max(Number(opts.maxBytes) || DIFF_MAX_BYTES_DEFAULT, 16 * 1024),
    2 * 1024 * 1024,
  );
  const relPath = opts.path ? assertSafeRelPath(opts.path) : null;
  const commitRaw = opts.commit ? String(opts.commit).trim() : "";
  if (commitRaw && !/^[0-9a-f]{7,40}$/i.test(commitRaw)) {
    throw new Error("无效的提交哈希");
  }

  const baseArgs = ["-c", "core.quotepath=false"];
  let args;
  let mode = "worktree";

  if (commitRaw) {
    mode = "commit";
    const full = (await runGit(dir, ["rev-parse", "--verify", commitRaw + "^{commit}"])).trim();
    let hasParent = true;
    try {
      await runGit(dir, ["rev-parse", "--verify", full + "^"]);
    } catch {
      hasParent = false;
    }
    if (hasParent) {
      args = [...baseArgs, "diff", "--find-renames", full + "^", full];
    } else {
      args = [...baseArgs, "show", "--format=", "--find-renames", full];
    }
    if (relPath) args.push("--", relPath);
  } else if (relPath) {
    const porcelain = await runGit(dir, ["status", "--porcelain=v1", "-u", "--", relPath]);
    const line = String(porcelain).trim().split(/\r?\n/).filter(Boolean)[0] || "";
    if (line.startsWith("??") || line.startsWith("A ")) {
      args = [...baseArgs, "diff", "--no-index", "--", "/dev/null", relPath];
    } else {
      args = [...baseArgs, "diff", "HEAD", "--", relPath];
    }
  } else {
    args = [...baseArgs, "diff", "HEAD"];
  }

  let diffText = await runGitDiff(dir, args);
  let truncated = false;
  const bytes = Buffer.byteLength(diffText, "utf8");
  if (bytes > maxBytes) {
    let cut = Math.min(diffText.length, maxBytes);
    while (cut > 0 && Buffer.byteLength(diffText.slice(0, cut), "utf8") > maxBytes) cut -= 1;
    diffText = diffText.slice(0, cut);
    truncated = true;
  }

  const binary =
    /Binary files .* differ/i.test(diffText) ||
    /GIT binary patch/i.test(diffText);

  return {
    ok: true,
    mode,
    path: relPath,
    commit: commitRaw || null,
    binary,
    truncated,
    empty: !String(diffText).trim(),
    diff: diffText,
  };
}

async function commitIfDirty(folder, message) {
  const dir = resolveProjectDir(folder);
  const git = await detectGit();
  if (!git.installed) return { ok: true, skipped: true, reason: "git-missing" };
  if (!isGitRepo(dir)) return { ok: true, skipped: true, reason: "no-repo" };

  await ensureLocalIdentity(dir);
  await runGit(dir, ["add", "-A"]);
  const porcelain = await runGit(dir, ["status", "--porcelain=v1", "-u"]);
  if (!String(porcelain).trim()) {
    return { ok: true, skipped: true, reason: "clean" };
  }
  const msg = String(message || "AI: 自动快照").trim().slice(0, 500) || "AI: 自动快照";
  await runGit(dir, ["commit", "-m", msg]);
  const short = (await runGit(dir, ["rev-parse", "--short", "HEAD"])).trim();
  return { ok: true, skipped: false, committed: true, short, message: msg };
}

function commitIfDirtySync(folder, message) {
  const dir = resolveProjectDir(folder);
  try {
    runGitSync(process.cwd(), ["--version"]);
  } catch {
    return { ok: true, skipped: true, reason: "git-missing" };
  }
  if (!isGitRepo(dir)) return { ok: true, skipped: true, reason: "no-repo" };

  try {
    try {
      runGitSync(dir, ["config", "user.name"]);
    } catch {
      runGitSync(dir, ["config", "user.name", "VN Studio"]);
    }
    try {
      runGitSync(dir, ["config", "user.email"]);
    } catch {
      runGitSync(dir, ["config", "user.email", "vn-studio@local"]);
    }
    runGitSync(dir, ["add", "-A"]);
    const porcelain = runGitSync(dir, ["status", "--porcelain=v1", "-u"]);
    if (!String(porcelain).trim()) {
      return { ok: true, skipped: true, reason: "clean" };
    }
    const msg = String(message || "AI: 自动快照").trim().slice(0, 500) || "AI: 自动快照";
    runGitSync(dir, ["commit", "-m", msg]);
    const short = String(runGitSync(dir, ["rev-parse", "--short", "HEAD"])).trim();
    return { ok: true, skipped: false, committed: true, short, message: msg };
  } catch (e) {
    return { ok: false, skipped: true, reason: "error", error: e.message || String(e) };
  }
}


function assertBranchName(name) {
  const n = String(name || "").trim();
  if (!n) throw new Error("分支名不能为空");
  if (n.length > 120) throw new Error("分支名过长");
  if (!/^[A-Za-z0-9._\/-]+$/.test(n)) {
    throw new Error("分支名仅允许字母、数字、. _ / -");
  }
  if (n.startsWith("-") || n.includes("..") || n.endsWith("/") || n.startsWith("/")) {
    throw new Error("非法分支名");
  }
  return n;
}

function assertRemoteName(name) {
  const n = String(name || "origin").trim() || "origin";
  if (!/^[A-Za-z0-9._-]+$/.test(n)) throw new Error("非法远程名");
  return n;
}

function assertRemoteUrl(url) {
  const u = String(url || "").trim();
  if (!u) throw new Error("远程地址不能为空");
  if (u.length > 500) throw new Error("远程地址过长");
  const ok =
    /^https:\/\/[^\s]+$/i.test(u) ||
    /^git@[\w.-]+:[^\s]+$/i.test(u) ||
    /^ssh:\/\/[^\s]+$/i.test(u);
  if (!ok) throw new Error("仅支持 https / git@ / ssh 远程地址");
  return u;
}

async function listBranches(folder) {
  const dir = resolveProjectDir(folder);
  if (!isGitRepo(dir)) throw new Error("尚未初始化 Git 仓库");
  const out = await runGit(dir, [
    "branch",
    "--list",
    "--format=%(refname:short)%09%(HEAD)",
  ]);
  const branches = String(out)
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [name, headMark] = line.split("\t");
      return { name, current: headMark === "*" };
    });
  return { ok: true, branches };
}

async function switchBranch(folder, branchName) {
  const dir = resolveProjectDir(folder);
  if (!isGitRepo(dir)) throw new Error("尚未初始化 Git 仓库");
  const name = assertBranchName(branchName);
  await runGit(dir, ["switch", name]);
  return getStatus(folder);
}

async function createBranch(folder, branchName, opts = {}) {
  const dir = resolveProjectDir(folder);
  if (!isGitRepo(dir)) throw new Error("尚未初始化 Git 仓库");
  const name = assertBranchName(branchName);
  const checkout = opts.checkout !== false;
  if (checkout) {
    await runGit(dir, ["switch", "-c", name]);
  } else {
    await runGit(dir, ["branch", name]);
  }
  return getStatus(folder);
}

async function listRemotes(folder) {
  const dir = resolveProjectDir(folder);
  if (!isGitRepo(dir)) throw new Error("尚未初始化 Git 仓库");
  let out = "";
  try {
    out = await runGit(dir, ["remote", "-v"]);
  } catch {
    return { ok: true, remotes: [] };
  }
  const map = new Map();
  for (const line of String(out).split(/\r?\n/)) {
    if (!line.trim()) continue;
    const m = line.match(/^(\S+)\s+(\S+)\s+\((fetch|push)\)\s*$/);
    if (!m) continue;
    if (!map.has(m[1])) map.set(m[1], { name: m[1], fetchUrl: null, pushUrl: null });
    const row = map.get(m[1]);
    if (m[3] === "fetch") row.fetchUrl = m[2];
    else row.pushUrl = m[2];
  }
  return { ok: true, remotes: [...map.values()] };
}

async function setRemote(folder, remoteName, url) {
  const dir = resolveProjectDir(folder);
  if (!isGitRepo(dir)) throw new Error("尚未初始化 Git 仓库");
  const name = assertRemoteName(remoteName);
  const remoteUrl = assertRemoteUrl(url);
  const existing = await listRemotes(folder);
  const has = (existing.remotes || []).some((r) => r.name === name);
  if (has) {
    await runGit(dir, ["remote", "set-url", name, remoteUrl]);
  } else {
    await runGit(dir, ["remote", "add", name, remoteUrl]);
  }
  return listRemotes(folder);
}

async function enrichTracking(dir, status) {
  let upstream = null;
  let ahead = 0;
  let behind = 0;
  try {
    upstream = (
      await runGit(dir, ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"])
    ).trim();
  } catch {
    upstream = null;
  }
  if (upstream) {
    try {
      const ab = (await runGit(dir, ["rev-list", "--left-right", "--count", "HEAD...@{u}"])).trim();
      const parts = ab.split(/\s+/);
      ahead = Number(parts[0]) || 0;
      behind = Number(parts[1]) || 0;
    } catch {
      /* ignore */
    }
  }
  let branches = [];
  try {
    const out = await runGit(dir, [
      "branch",
      "--list",
      "--format=%(refname:short)%09%(HEAD)",
    ]);
    branches = String(out)
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const [name, headMark] = line.split("\t");
        return { name, current: headMark === "*" };
      });
  } catch {
    branches = status.branch ? [{ name: status.branch, current: true }] : [];
  }
  let remotes = [];
  try {
    const out = await runGit(dir, ["remote", "-v"]);
    const map = new Map();
    for (const line of String(out).split(/\r?\n/)) {
      if (!line.trim()) continue;
      const m = line.match(/^(\S+)\s+(\S+)\s+\((fetch|push)\)\s*$/);
      if (!m) continue;
      if (!map.has(m[1])) map.set(m[1], { name: m[1], fetchUrl: null, pushUrl: null });
      const row = map.get(m[1]);
      if (m[3] === "fetch") row.fetchUrl = m[2];
      else row.pushUrl = m[2];
    }
    remotes = [...map.values()];
  } catch {
    remotes = [];
  }
  return { ...status, upstream, ahead, behind, branches, remotes };
}

async function pushRemote(folder, opts = {}) {
  const dir = resolveProjectDir(folder);
  if (!isGitRepo(dir)) throw new Error("尚未初始化 Git 仓库");
  const remote = assertRemoteName(opts.remote || "origin");
  const remotes = await listRemotes(folder);
  if (!(remotes.remotes || []).some((r) => r.name === remote)) {
    throw new Error("尚未配置远程 " + remote + "，请先填写 GitHub 仓库地址");
  }
  const args = ["push"];
  if (opts.setUpstream) args.push("-u");
  args.push(remote);
  if (opts.branch) args.push(assertBranchName(opts.branch));
  else args.push("HEAD");
  const stdout = await runGit(dir, args, { maxBuffer: 20 * 1024 * 1024 });
  const status = await getStatus(folder);
  return { ok: true, stdout: String(stdout || "").trim(), ...status };
}

async function pullRemote(folder, opts = {}) {
  const dir = resolveProjectDir(folder);
  if (!isGitRepo(dir)) throw new Error("尚未初始化 Git 仓库");
  const remote = assertRemoteName(opts.remote || "origin");
  const remotes = await listRemotes(folder);
  if (!(remotes.remotes || []).some((r) => r.name === remote)) {
    throw new Error("尚未配置远程 " + remote);
  }
  // 作者场景优先快进，避免默默产生合并提交
  const args = ["pull", "--ff-only", remote];
  if (opts.branch) args.push(assertBranchName(opts.branch));
  try {
    const stdout = await runGit(dir, args, { maxBuffer: 20 * 1024 * 1024 });
    const status = await getStatus(folder);
    return { ok: true, stdout: String(stdout || "").trim(), ...status };
  } catch (e) {
    const msg = e.message || String(e);
    if (/Not possible to fast-forward|diverged|need to specify/i.test(msg)) {
      throw new Error(
        "无法快进合并（本地与远程已分叉）。请用「打开命令行」手动处理，或先回溯/合并后再拉取。\n" + msg,
      );
    }
    throw e;
  }
}

/**
 * 探测远程是否可用（复用本机已有 Git/GCM 凭据；不弹登录）。
 */
async function getRemoteAuthStatus(folder) {
  const dir = resolveProjectDir(folder);
  if (!isGitRepo(dir)) {
    return { ok: true, isRepo: false, hasRemote: false, authenticated: null };
  }
  const remotes = await listRemotes(folder);
  const list = remotes.remotes || [];
  const origin = list.find((r) => r.name === "origin") || list[0] || null;
  if (!origin) {
    return {
      ok: true,
      isRepo: true,
      hasRemote: false,
      authenticated: null,
      remotes: list,
      gcmAvailable: await detectGcm(),
    };
  }
  try {
    await runGit(dir, ["ls-remote", "--heads", origin.name], {
      maxBuffer: 8 * 1024 * 1024,
    });
    return {
      ok: true,
      isRepo: true,
      hasRemote: true,
      remote: origin.name,
      url: origin.fetchUrl || origin.pushUrl,
      authenticated: true,
      remotes: list,
      gcmAvailable: await detectGcm(),
    };
  } catch (e) {
    const msg = e.message || String(e);
    const needsAuth =
      /auth|login|credential|403|401|could not read|denied|permission|Password|Username|fatal:\s*could not read/i.test(
        msg,
      );
    return {
      ok: true,
      isRepo: true,
      hasRemote: true,
      remote: origin.name,
      url: origin.fetchUrl || origin.pushUrl,
      authenticated: false,
      needsAuth,
      error: msg,
      remotes: list,
      gcmAvailable: await detectGcm(),
    };
  }
}

async function detectGcm() {
  try {
    const out = await runGit(process.cwd(), ["credential-manager", "--version"]);
    return { installed: true, version: String(out || "").trim() };
  } catch {
    return { installed: false, version: null };
  }
}

/**
 * 调起 Git Credential Manager 的 GitHub 登录（浏览器/图形界面），
 * 凭证写入系统凭据库，供后续 git push 复用。
 */
async function startGithubLogin(opts = {}) {
  const gcm = await detectGcm();
  if (!gcm.installed) {
    throw new Error(
      "未检测到 Git Credential Manager。请安装较新的 Git for Windows，或在「打开命令行」中手动配置凭据。",
    );
  }
  const args = ["credential-manager", "github", "login", "--browser"];
  if (opts.force) args.push("--force");
  // 可见窗口/浏览器；不阻塞服务端
  spawnDetached("git", args, { cwd: process.cwd() });
  return {
    ok: true,
    launched: true,
    method: "gcm-browser",
    message:
      "已打开 GitHub 登录（Git Credential Manager）。完成浏览器授权后回到版本页点「检测连接」。",
  };
}

module.exports = {
  detectGit,
  getStatus,
  initRepo,
  commitAll,
  getLog,
  restoreFile,
  resetHard,
  resetToCommit,
  openTerminal,
  getDiff,
  commitIfDirty,
  commitIfDirtySync,
  listBranches,
  switchBranch,
  createBranch,
  listRemotes,
  setRemote,
  pushRemote,
  pullRemote,
  getRemoteAuthStatus,
  startGithubLogin,
  detectGcm,
  DEFAULT_GITIGNORE,
};
