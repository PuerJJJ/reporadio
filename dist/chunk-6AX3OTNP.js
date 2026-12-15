// src/core/errors.ts
var RepoRadioError = class extends Error {
  code;
  exitCode;
  hint;
  constructor(code, message, options = {}) {
    super(message);
    this.name = "RepoRadioError";
    this.code = code;
    this.exitCode = options.exitCode ?? 1;
    this.hint = options.hint;
  }
};

// src/core/git.ts
import { execFile } from "child_process";
import { promisify } from "util";
import { mkdtemp, rm } from "fs/promises";
import { tmpdir } from "os";
import { basename, join } from "path";
var execFileAsync = promisify(execFile);
var MAX_BUFFER = 512 * 1024 * 1024;
function isRemoteSource(input) {
  return /^(https?:\/\/|ssh:\/\/|git:\/\/|git@[^:]+:)/i.test(input.trim());
}
async function git(cwd, args, options = {}) {
  try {
    const { stdout, stderr } = await execFileAsync("git", args, {
      cwd,
      encoding: "utf8",
      maxBuffer: MAX_BUFFER,
      timeout: options.timeout ?? 0,
      windowsHide: true,
      env: {
        ...process.env,
        GIT_OPTIONAL_LOCKS: "0",
        GIT_PAGER: "cat",
        LC_ALL: "C"
      }
    });
    return { stdout, stderr };
  } catch (error) {
    const err = error;
    if (err.code === "ENOENT") {
      throw new RepoRadioError("GIT_NOT_FOUND", "\u6CA1\u6709\u627E\u5230 git \u547D\u4EE4\u3002", {
        hint: "\u8BF7\u5148\u5B89\u88C5 Git\uFF0C\u5E76\u786E\u8BA4 git \u5728 PATH \u4E2D\u3002"
      });
    }
    if (options.allowFailure) {
      return { stdout: err.stdout ?? "", stderr: err.stderr ?? "" };
    }
    const detail = sanitizeGitError(err.stderr || err.message || String(error));
    if (err.killed) {
      throw new RepoRadioError("GIT_FAILED", "git \u547D\u4EE4\u6267\u884C\u8D85\u65F6\u3002", { hint: detail });
    }
    throw new RepoRadioError("GIT_FAILED", `git \u6267\u884C\u5931\u8D25\uFF1A${detail || "\u672A\u77E5\u9519\u8BEF"}`, {
      hint: "\u786E\u8BA4\u76EE\u6807\u662F\u4E00\u4E2A\u5305\u542B\u63D0\u4EA4\u8BB0\u5F55\u7684 Git \u4ED3\u5E93\uFF0C\u7136\u540E\u91CD\u8BD5\u3002"
    });
  }
}
async function resolveRepository(inputPath) {
  const cwd = inputPath || ".";
  const inside = await git(cwd, ["rev-parse", "--is-inside-work-tree"], { allowFailure: true });
  const bare = await git(cwd, ["rev-parse", "--is-bare-repository"], { allowFailure: true });
  const isWorkTree = inside.stdout.trim() === "true";
  const isBare = bare.stdout.trim() === "true";
  if (!isWorkTree && !isBare) {
    throw new RepoRadioError("NOT_A_REPOSITORY", `\u201C${inputPath || "."}\u201D\u4E0D\u662F\u4E00\u4E2A Git \u4ED3\u5E93\u3002`, {
      hint: "\u8BF7\u628A\u8DEF\u5F84\u6307\u5411 Git \u4ED3\u5E93\u76EE\u5F55\uFF0C\u6216\u76F4\u63A5\u4F20\u5165 Git \u4ED3\u5E93 URL\u3002"
    });
  }
  const rootResult = isWorkTree ? await git(cwd, ["rev-parse", "--show-toplevel"], { allowFailure: true }) : await git(cwd, ["rev-parse", "--absolute-git-dir"], { allowFailure: true });
  const gitDirPath = await git(cwd, ["rev-parse", "--absolute-git-dir"], { allowFailure: true });
  const root = rootResult.stdout.trim() || cwd;
  const gitDir = gitDirPath.stdout.trim() || root;
  const headResult = await git(root, ["rev-parse", "HEAD"], { allowFailure: true });
  const head = headResult.stdout.trim();
  if (!head || !/^[0-9a-f]{40,64}$/i.test(head)) {
    throw new RepoRadioError("EMPTY_REPOSITORY", "\u8FD9\u4E2A\u4ED3\u5E93\u8FD8\u6CA1\u6709\u4EFB\u4F55\u63D0\u4EA4\u3002", {
      hint: "\u5B8C\u6210\u7B2C\u4E00\u6B21 git commit \u4E4B\u540E\uFF0C\u518D\u6765\u4E3A\u5B83\u5236\u4F5C\u7EAA\u5F55\u7247\u3002"
    });
  }
  const branchResult = await git(root, ["symbolic-ref", "--quiet", "--short", "HEAD"], { allowFailure: true });
  const branch = branchResult.stdout.trim() || null;
  const countResult = await git(root, ["rev-list", "--count", "HEAD"]);
  const totalCommits = Number.parseInt(countResult.stdout.trim(), 10) || 0;
  const name = repositoryName(root, gitDir);
  return { root, gitDir, branch, head, totalCommits, name };
}
function repositoryName(root, gitDir) {
  const base = basename(root).replace(/\.git$/i, "");
  if (base && base !== "." && base !== "/") return base;
  return basename(gitDir).replace(/\.git$/i, "") || "unnamed-repository";
}
function repositoryNameFromRemote(remote) {
  let cleaned;
  const trimmed = remote.trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) {
    try {
      const pathname = new URL(trimmed).pathname.replace(/\/+$/, "");
      cleaned = pathname.slice(pathname.lastIndexOf("/") + 1);
    } catch {
      cleaned = "";
    }
  } else {
    let tail = trimmed.replace(/\/+$/, "");
    const delimiter = Math.max(tail.lastIndexOf("/"), tail.lastIndexOf(":"));
    cleaned = delimiter >= 0 ? tail.slice(delimiter + 1) : tail;
  }
  const name = cleaned.replace(/\.git$/i, "").replace(/[\u0000-\u001f<>:"/\\|?*]/g, "-").replace(/\s+/g, "-").replace(/^\.+|\.+$/g, "").slice(0, 80);
  return name && name !== "." && name !== ".." ? name : "repo";
}
async function cloneRemoteRepository(remote, timeoutMs = 3e5) {
  const tempRoot = await mkdtemp(join(tmpdir(), "reporadio-clone-"));
  const target = join(tempRoot, repositoryNameFromRemote(remote));
  try {
    await git(tempRoot, ["-c", "advice.detachedHead=false", "clone", "--quiet", "--", remote, target], {
      timeout: timeoutMs
    });
  } catch (error) {
    await rm(tempRoot, { recursive: true, force: true }).catch(() => void 0);
    const message = error instanceof Error ? error.message : String(error);
    throw new RepoRadioError("CLONE_FAILED", `\u514B\u9686\u8FDC\u7A0B\u4ED3\u5E93\u5931\u8D25\uFF1A${stripUrlCredentials(remote)}`, {
      hint: `${message} \u8BF7\u68C0\u67E5\u4ED3\u5E93\u5730\u5740\u3001\u7F51\u7EDC\u8FDE\u63A5\uFF0C\u6216\u5728\u672C\u5730\u5148 git clone \u540E\u518D\u4F20\u5165\u76EE\u5F55\u3002`
    });
  }
  return {
    root: target,
    cleanup: async () => {
      await rm(tempRoot, { recursive: true, force: true }).catch(() => void 0);
    }
  };
}
async function readRepository(root, options = {}) {
  const maxCommits = options.maxCommits ?? 4e3;
  if (!Number.isInteger(maxCommits) || maxCommits < 0) {
    throw new RepoRadioError("INVALID_OPTION", "maxCommits \u5FC5\u987B\u662F\u5927\u4E8E\u7B49\u4E8E 0 \u7684\u6574\u6570\u3002");
  }
  const resolved = await resolveRepository(root);
  const limitArgs = maxCommits > 0 && maxCommits < resolved.totalCommits ? ["-n", String(maxCommits)] : [];
  const truncated = limitArgs.length > 0;
  const [metaOutput, numstatOutput, treeOutput, tagsOutput] = await Promise.all([
    git(resolved.root, [
      "-c",
      "core.quotepath=false",
      "log",
      "HEAD",
      ...limitArgs,
      "--no-show-signature",
      "--no-color",
      "--encoding=UTF-8",
      "--format=%x1e%H%x1f%h%x1f%an%x1f%ae%x1f%aI%x1f%cI%x1f%P%x1f%s%x1f%b"
    ]),
    git(resolved.root, [
      "-c",
      "core.quotepath=false",
      "log",
      "HEAD",
      ...limitArgs,
      "--no-show-signature",
      "--no-color",
      "--no-ext-diff",
      "--encoding=UTF-8",
      "--numstat",
      "-M",
      "--format=%x1e%H"
    ]),
    git(resolved.root, ["-c", "core.quotepath=false", "ls-tree", "-r", "-l", "-z", "HEAD"]),
    git(resolved.root, [
      "for-each-ref",
      "--sort=-creatordate",
      "--count=12",
      "--format=%(refname:short)%09%(creatordate:iso-strict)",
      "refs/tags"
    ]).catch(() => ({ stdout: "", stderr: "" }))
  ]);
  const commits = parseCommitMetadata(metaOutput.stdout).reverse();
  const changesBySha = parseNumstat(numstatOutput.stdout);
  for (const commit of commits) {
    commit.changes = changesBySha.get(commit.sha) ?? [];
  }
  const treeFiles = parseTree(treeOutput.stdout);
  const tags = parseTags(tagsOutput.stdout);
  return {
    root: resolved.root,
    gitDir: resolved.gitDir,
    branch: resolved.branch,
    head: resolved.head,
    totalCommits: resolved.totalCommits,
    commits,
    tags,
    treeFiles,
    truncated,
    name: resolved.name
  };
}
function cleanText(value) {
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ").trim();
}
function parseCommitMetadata(stdout) {
  const blocks = stdout.split("");
  const commits = [];
  for (const block of blocks) {
    if (!block.trim()) continue;
    const fields = block.split("");
    if (fields.length < 8) continue;
    const sha = (fields[0] ?? "").trim();
    if (!/^[0-9a-f]{40,64}$/i.test(sha)) continue;
    const parents = (fields[6] ?? "").trim().split(/\s+/).filter(Boolean);
    commits.push({
      sha,
      shortSha: (fields[1] ?? sha.slice(0, 7)).trim(),
      authorName: cleanAuthorName(fields[2] ?? ""),
      authorEmail: (fields[3] ?? "").trim().toLowerCase(),
      authorDate: (fields[4] ?? "").trim(),
      committerDate: (fields[5] ?? fields[4] ?? "").trim(),
      parents,
      subject: cleanText((fields[7] ?? "").replace(/\r?\n/g, " ")),
      body: cleanText((fields.slice(8).join("") ?? "").replace(/\r\n/g, "\n")),
      changes: [],
      isMerge: parents.length > 1
    });
  }
  return commits;
}
function cleanAuthorName(value) {
  const cleaned = cleanText(value).replace(/\s+/g, " ");
  return cleaned || "\u533F\u540D\u4F5C\u8005";
}
function normalizeNumstatPath(rawPath) {
  let p = rawPath.trim();
  if (p.startsWith('"') && p.endsWith('"')) {
    try {
      p = JSON.parse(p);
    } catch {
      p = p.slice(1, -1);
    }
  }
  if (p.includes(" => ")) {
    const braces = /^(.*)\{([^{}]*) => ([^{}]*)\}(.*)$/.exec(p);
    if (braces) {
      p = `${braces[1]}${braces[3]}${braces[4]}`;
    } else {
      p = p.slice(p.lastIndexOf(" => ") + 4);
    }
  }
  return p.trim();
}
function parseNumstat(stdout) {
  const map = /* @__PURE__ */ new Map();
  for (const block of stdout.split("")) {
    if (!block.trim()) continue;
    const lines = block.replace(/\r\n/g, "\n").split("\n");
    const sha = (lines[0] ?? "").trim();
    if (!/^[0-9a-f]{40,64}$/i.test(sha)) continue;
    const changes = [];
    for (let i = 1; i < lines.length; i += 1) {
      const line = lines[i] ?? "";
      if (!line) continue;
      const match = /^(\d+|-)\t(\d+|-)\t([\s\S]+)$/.exec(line);
      if (!match) continue;
      const rawPath = normalizeNumstatPath(match[3] ?? "");
      if (!rawPath) continue;
      const binary = match[1] === "-" || match[2] === "-";
      changes.push({
        path: rawPath,
        insertions: binary ? 0 : Number(match[1]),
        deletions: binary ? 0 : Number(match[2]),
        binary
      });
    }
    map.set(sha, changes);
  }
  return map;
}
function parseTree(stdout) {
  const files = [];
  for (const record of stdout.split("\0")) {
    if (!record) continue;
    const match = /^(\d+) (\w+) ([0-9a-f]+) +(\d+|-)\t([\s\S]+)$/.exec(record);
    if (!match) continue;
    const sizeText = match[4] ?? "-";
    const size = sizeText === "-" ? 0 : Number(sizeText);
    files.push({ path: normalizeNumstatPath(match[5] ?? ""), size: Number.isFinite(size) ? size : 0 });
  }
  return files;
}
function parseTags(stdout) {
  const tags = [];
  for (const line of stdout.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [name, date] = line.split("	");
    if (!name) continue;
    tags.push({ name: cleanText(name), date: date?.trim() || null });
  }
  return tags;
}
function sanitizeGitError(input) {
  return stripUrlCredentials(input).replace(/\s+/g, " ").trim().slice(0, 500);
}
function stripUrlCredentials(value) {
  return value.replace(/(https?:\/\/)[^/@\s]+@/gi, "$1***@");
}

// src/core/time.ts
var DAY_MS = 864e5;
var HOUR_MS = 36e5;
function parseIsoOffset(iso) {
  if (iso.endsWith("Z") || iso.endsWith("z")) return 0;
  const match = /([+-])(\d{2}):?(\d{2})$/.exec(iso);
  if (!match) return 0;
  const sign = match[1] === "-" ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3]));
}
function formatTimezoneLabel(offsetMinutes) {
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  const hh = String(Math.floor(abs / 60)).padStart(2, "0");
  const mm = String(abs % 60).padStart(2, "0");
  return `UTC${sign}${hh}:${mm}`;
}
function zonedParts(date, offsetMinutes) {
  const ms = typeof date === "number" ? date : new Date(date).getTime();
  const shifted = new Date(ms + offsetMinutes * 6e4);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const weekday = (shifted.getUTCDay() + 6) % 7;
  const pseudoMs = Date.UTC(year, month - 1, day, hour, minute);
  return {
    year,
    month,
    day,
    hour,
    minute,
    weekday,
    dateKey: `${year}-${pad(month)}-${pad(day)}`,
    pseudoMs
  };
}
function formatDateLabel(date, offsetMinutes) {
  const p = zonedParts(date, offsetMinutes);
  return `${p.year}\u5E74${p.month}\u6708${p.day}\u65E5`;
}
function formatAgeLabel(diffMs) {
  const safe = Math.max(0, diffMs);
  if (safe < HOUR_MS) {
    const minutes = Math.max(1, Math.round(safe / 6e4));
    return `\u4E0D\u5230 ${minutes === 1 ? "1 \u5206\u949F" : `${minutes} \u5206\u949F`}`.replace("\u4E0D\u5230 \u4E0D\u5230", "\u4E0D\u5230");
  }
  if (safe < DAY_MS) {
    return `${Math.round(safe / HOUR_MS)} \u5C0F\u65F6`;
  }
  const days = Math.floor(safe / DAY_MS);
  if (days < 60) return `${days} \u5929`;
  if (days < 365) return `${Math.floor(days / 30)} \u4E2A\u6708`;
  const years = safe / (DAY_MS * 365.2425);
  const rounded = Math.round(years * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded} \u5E74`;
}
function formatAgePhrase(diffMs) {
  const safe = Math.max(0, diffMs);
  if (safe < HOUR_MS) return "\u4E0D\u5230\u4E00\u4E2A\u5C0F\u65F6";
  if (safe < DAY_MS) return `${Math.round(safe / HOUR_MS)} \u4E2A\u5C0F\u65F6`;
  const days = Math.floor(safe / DAY_MS);
  if (days < 60) return `${days} \u5929`;
  if (days < 365) return `${Math.floor(days / 30)} \u4E2A\u6708`;
  const years = safe / (DAY_MS * 365.2425);
  const rounded = Math.round(years * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded} \u5E74`;
}
function chooseTimelineUnit(spanDays) {
  if (spanDays <= 3) return "hour";
  if (spanDays <= 45) return "day";
  if (spanDays <= 420) return "week";
  if (spanDays <= 2e3) return "month";
  return "quarter";
}
var TIMELINE_UNIT_LABELS = {
  hour: "\u6BCF\u5C0F\u65F6",
  day: "\u6BCF\u5929",
  week: "\u6BCF\u5468",
  month: "\u6BCF\u6708",
  quarter: "\u6BCF\u5B63\u5EA6"
};
function bucketStartPseudoMs(parts, unit) {
  const { year, month, day, hour } = parts;
  switch (unit) {
    case "hour":
      return Date.UTC(year, month - 1, day, hour);
    case "day":
      return Date.UTC(year, month - 1, day);
    case "week":
      return Date.UTC(year, month - 1, day) - parts.weekday * DAY_MS;
    case "month":
      return Date.UTC(year, month - 1, 1);
    case "quarter":
      return Date.UTC(year, Math.floor((month - 1) / 3) * 3, 1);
  }
}
function nextBucketPseudoMs(pseudoMs, unit) {
  const d = new Date(pseudoMs);
  switch (unit) {
    case "hour":
      return pseudoMs + HOUR_MS;
    case "day":
      return pseudoMs + DAY_MS;
    case "week":
      return pseudoMs + 7 * DAY_MS;
    case "month":
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
    case "quarter":
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 3, 1);
  }
}
function describeBucket(pseudoMs, unit) {
  const d = new Date(pseudoMs);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const hour = d.getUTCHours();
  let label;
  let fullLabel;
  switch (unit) {
    case "hour":
      label = `${pad(hour)}:00`;
      fullLabel = `${year}\u5E74${month}\u6708${day}\u65E5 ${pad(hour)}:00`;
      break;
    case "day":
      label = `${month}/${day}`;
      fullLabel = `${year}\u5E74${month}\u6708${day}\u65E5`;
      break;
    case "week":
      label = `${month}/${day}`;
      fullLabel = `${year}\u5E74${month}\u6708${day}\u65E5\u5F00\u59CB\u7684\u4E00\u5468`;
      break;
    case "month":
      label = `${month}\u6708`;
      fullLabel = `${year}\u5E74${month}\u6708`;
      break;
    case "quarter": {
      const q = Math.floor((month - 1) / 3) + 1;
      label = `${year} Q${q}`;
      fullLabel = `${year}\u5E74\u7B2C${q}\u5B63\u5EA6`;
      break;
    }
  }
  const key = `${unit}-${pseudoMs}`;
  return { key, startPseudoMs: pseudoMs, label, fullLabel };
}
function formatSpokenDuration(seconds) {
  const rounded = Math.max(5, Math.round(seconds / 5) * 5);
  const minutes = Math.floor(rounded / 60);
  const secs = rounded % 60;
  if (minutes === 0) return `\u7EA6 ${secs} \u79D2`;
  if (secs === 0) return `\u7EA6 ${minutes} \u5206\u949F`;
  return `\u7EA6 ${minutes} \u5206 ${secs} \u79D2`;
}
function pad(n) {
  return String(n).padStart(2, "0");
}

// src/core/narrative.ts
var UNIT_PHRASES = {
  hour: "\u5C0F\u65F6",
  day: "\u4E00\u5929",
  week: "\u4E00\u5468",
  month: "\u6708\u4EFD",
  quarter: "\u5B63\u5EA6"
};
var TYPE_GENRES = {
  feat: "\u4E00\u8DEF\u5411\u524D\u7684\u516C\u8DEF\u7247",
  fix: "\u4E0D\u65AD\u5BF9\u7126\u7684\u60AC\u7591\u7247",
  docs: "\u6162\u6761\u65AF\u7406\u7684\u8BF4\u660E\u6563\u6587",
  refactor: "\u706F\u706B\u901A\u660E\u7684\u88C5\u4FEE\u7EAA\u5B9E",
  test: "\u53CD\u590D\u6392\u7EC3\u7684\u63A8\u7406\u7247",
  chore: "\u85CF\u5728\u7247\u5C3E\u7684\u5E55\u540E\u82B1\u7D6E",
  perf: "\u548C\u79D2\u8868\u8D5B\u8DD1\u7684\u7ADE\u901F\u7247",
  style: "\u8BB2\u7A76\u6784\u56FE\u7684\u65F6\u88C5\u77ED\u7247",
  build: "\u7CBE\u5BC6\u8FD0\u8F6C\u7684\u5DE5\u4E1A\u7EAA\u5F55\u7247",
  ci: "\u5B88\u5728\u6797\u7ACB\u7684\u8D28\u68C0\u7247",
  revert: "\u5141\u8BB8\u91CD\u62CD\u7684\u5B9E\u9A8C\u7535\u5F71",
  merge: "\u591A\u7EBF\u5E76\u8FDB\u7684\u7FA4\u50CF\u5267",
  other: "\u81EA\u7531\u751F\u957F\u7684\u72EC\u7ACB\u77ED\u7247"
};
var TYPE_CODA = {
  feat: "\u65B0\u7684\u529F\u80FD\u4E0D\u65AD\u628A\u955C\u5934\u63A8\u5411\u66F4\u8FDC\u7684\u5730\u65B9\uFF0C\u6545\u4E8B\u8FD8\u5728\u5411\u5916\u751F\u957F\u3002",
  fix: "\u6BCF\u4E00\u6B21\u4FEE\u8865\u90FD\u5728\u8FFD\u95EE\u4E0A\u4E00\u5E55\u54EA\u91CC\u4E0D\u5BF9\uFF0C\u76F4\u5230\u753B\u9762\u91CD\u65B0\u5BF9\u4E0A\u7126\u3002",
  docs: "\u5B83\u82B1\u4E86\u5F88\u591A\u65F6\u95F4\u89E3\u91CA\u81EA\u5DF1\uFF0C\u8BA9\u540E\u6765\u7684\u4EBA\u80FD\u770B\u61C2\u6BCF\u4E00\u53E5\u53F0\u8BCD\u3002",
  refactor: "\u5B83\u4E0D\u505C\u62C6\u6389\u5E03\u666F\u518D\u91CD\u65B0\u642D\u597D\uFF0C\u89C2\u4F17\u770B\u5230\u7684\u53D8\u5316\u4E0D\u591A\uFF0C\u5E55\u540E\u5374\u706F\u706B\u901A\u660E\u3002",
  test: "\u5B83\u53CD\u590D\u6392\u7EC3\u540C\u4E00\u573A\u620F\uFF0C\u53EA\u4E3A\u5728\u5173\u952E\u65F6\u523B\u4E0D\u51FA\u9519\u3002",
  chore: "\u5F88\u591A\u955C\u5934\u672A\u5FC5\u88AB\u89C2\u4F17\u8BB0\u4F4F\uFF0C\u4F46\u6CA1\u6709\u5B83\u4EEC\uFF0C\u8FD9\u90E8\u7247\u5B50\u5C31\u8F6C\u4E0D\u8D77\u6765\u3002",
  perf: "\u5B83\u603B\u5728\u6390\u7740\u79D2\u8868\u91CD\u62CD\u540C\u4E00\u6761\u955C\u5934\uFF0C\u53EA\u4E3A\u8BA9\u4E0B\u4E00\u6B21\u64AD\u653E\u66F4\u987A\u7545\u3002",
  style: "\u5B83\u5728\u610F\u6BCF\u4E00\u5E27\u7684\u6392\u7248\u4E0E\u5149\u7EBF\uFF0C\u54EA\u6015\u6545\u4E8B\u5E76\u6CA1\u6709\u6539\u53D8\u3002",
  build: "\u5B83\u4E00\u904D\u904D\u6821\u51C6\u673A\u5668\uFF0C\u8BA9\u6BCF\u4E00\u6B21\u6253\u5305\u90FD\u50CF\u51C6\u70B9\u53D1\u51FA\u7684\u8282\u76EE\u3002",
  ci: "\u5B83\u628A\u8D28\u68C0\u5458\u8BF7\u8FDB\u7247\u573A\uFF0C\u5728\u706F\u5149\u4EAE\u8D77\u4E4B\u524D\u5148\u68C0\u67E5\u6BCF\u4E00\u5377\u80F6\u7247\u3002",
  revert: "\u5B83\u5E76\u4E0D\u5BB3\u6015\u558A\u505C\u91CD\u6765\uFF0C\u6709\u4E9B\u955C\u5934\u53EA\u6709\u5728\u64A4\u56DE\u4E4B\u540E\u624D\u770B\u5F97\u6E05\u695A\u3002",
  merge: "\u8BB8\u591A\u6761\u6545\u4E8B\u7EBF\u88AB\u526A\u8FDB\u540C\u4E00\u5377\u80F6\u7247\uFF0C\u5206\u6B67\u6700\u7EC8\u53D8\u6210\u4E86\u65B0\u7684\u753B\u9762\u3002",
  other: "\u5F88\u591A\u955C\u5934\u672A\u5FC5\u6709\u9192\u76EE\u7684\u6807\u9898\uFF0C\u4F46\u5B83\u4EEC\u4E00\u8D77\u6491\u8D77\u4E86\u6574\u90E8\u7247\u5B50\u3002"
};
function buildNarrative(input) {
  const { repo, initialCommit, timeline, rhythms, cast, languages, hotspots, couplings, composition } = input;
  const commits = repo.commitsAnalyzed;
  const top = cast.top[0];
  const second = cast.top[1];
  const third = cast.top[2];
  const genre = chooseGenre(input);
  const firstName = top?.name ?? initialCommit.author;
  const durationMs = Math.max(0, new Date(repo.lastCommitAt).getTime() - new Date(repo.firstCommitAt).getTime());
  const agePhrase = formatAgePhrase(durationMs);
  const opening = ["\u8FD9\u91CC\u662F RepoRadio\uFF0C\u4ED3\u5E93\u7535\u53F0\u3002"];
  opening.push(
    `${repo.firstDateLabel}\uFF0C${initialCommit.author} \u6309\u4E0B\u7B2C\u4E00\u6B21\u5F55\u97F3\u952E\uFF0C\u63D0\u4EA4\u4FE1\u606F\u5199\u7740\uFF1A\u201C${quoteSubject(initialCommit.subject)}\u201D\u3002`
  );
  const scopeSentence = repo.truncated ? `\u672C\u6B21\u526A\u8F91\u626B\u63CF\u4E86\u6700\u8FD1 ${fmt(commits)} \u6B21\u63D0\u4EA4\uFF0C\u5B83\u4EEC\u6765\u81EA\u5168\u90E8 ${fmt(repo.totalCommits)} \u6B21\u63D0\u4EA4\u4E2D\u7684\u6700\u540E\u4E00\u6BB5\u3002` : `\u672C\u6B21\u526A\u8F91\u5B8C\u6574\u8BFB\u5B8C\u4E86\u5168\u90E8 ${fmt(commits)} \u6B21\u63D0\u4EA4\u3002`;
  const ageGap = agePhrase.startsWith("\u4E0D\u5230") ? "" : " ";
  opening.push(
    `${scopeSentence}\u4ECE\u7B2C\u4E00\u5E27\u5230\u6700\u540E\u4E00\u5E27\uFF0C\u65F6\u95F4\u8D70\u4E86${ageGap}${agePhrase}\uFF0C${fmt(commits)} \u6B21\u63D0\u4EA4\u843D\u5728 ${fmt(repo.activeDays)} \u4E2A\u6709\u8BB0\u5F55\u7684\u65E5\u5B50\u91CC\u3002`
  );
  if (cast.totalAuthors === 1) {
    opening.push(`\u8FD9\u6BB5\u65C5\u7A0B\u76EE\u524D\u53EA\u6709\u4E00\u4E2A\u58F0\u97F3\uFF0C\u6765\u81EA ${firstName}\u3002\u4E00\u4E2A\u4EBA\u7684\u9891\u9053\uFF0C\u4E5F\u503C\u5F97\u88AB\u8BA4\u771F\u8BB0\u5F55\u3002`);
  } else {
    opening.push(`${cast.totalAuthors} \u4F4D\u4F5C\u8005\u9646\u7EED\u8D70\u8FDB\u8FD9\u95F4\u5F55\u97F3\u68DA\uFF0C\u628A\u81EA\u5DF1\u7684\u540D\u5B57\u5199\u8FDB\u540C\u4E00\u5377\u80F6\u7247\u3002`);
  }
  opening.push(`\u5148\u8BB0\u4F4F\u8FD9\u4E2A\u5750\u6807\uFF1A${repo.headShort}\u3002\u6240\u6709\u6545\u4E8B\uFF0C\u90FD\u662F\u4ECE\u4E00\u4E32\u54C8\u5E0C\u5F00\u59CB\u7684\u3002`);
  const rhythm = [];
  if (commits === 1) {
    rhythm.push("\u5148\u770B\u65F6\u95F4\u8F74\u3002\u76EE\u524D\u8FD9\u91CC\u53EA\u6709\u4E00\u6B21\u63D0\u4EA4\uFF0C\u65F6\u95F4\u7EBF\u77ED\u5F97\u50CF\u4E00\u5F20\u521A\u6D17\u51FA\u6765\u7684\u5E95\u7247\u3002");
    rhythm.push(
      `\u8FD9\u6B21\u63D0\u4EA4\u5199\u4E0B ${fmt(repo.insertions)} \u884C\uFF0C\u5220\u53BB ${fmt(repo.deletions)} \u884C\uFF0C\u89E6\u78B0\u4E86 ${fmt(repo.trackedFiles)} \u4E2A\u6587\u4EF6\u3002`
    );
    rhythm.push("\u5355\u65E5\u3001\u5355\u5C0F\u65F6\u3001\u5355\u6587\u4EF6\uFF0C\u6240\u6709\u7EAA\u5F55\u90FD\u7531\u540C\u4E00\u5E27\u4FDD\u6301\u3002\u5148\u522B\u6025\u7740\u4E0B\u7ED3\u8BBA\uFF0C\u7B49\u7B2C\u4E8C\u6B21\u63D0\u4EA4\u54CD\u8D77\uFF0C\u65F6\u95F4\u7684\u5F62\u72B6\u624D\u4F1A\u6162\u6162\u51FA\u73B0\u3002");
  } else {
    rhythm.push(
      `\u5148\u770B\u65F6\u95F4\u8F74\u3002${fmt(commits)} \u6B21\u63D0\u4EA4\u4E00\u5171\u5199\u4E0B ${fmt(repo.insertions)} \u884C\uFF0C\u4E5F\u5220\u53BB ${fmt(repo.deletions)} \u884C\u3002`
    );
    const peak = timeline.buckets.find((bucket) => bucket.key === timeline.peakKey);
    if (peak) {
      if (timeline.peakCommits <= 1) {
        rhythm.push(`\u6BCF\u4E00\u4E2A\u65F6\u6BB5\u90FD\u4E0D\u7B97\u62E5\u6324\uFF0C\u6700\u5FD9\u7684${UNIT_PHRASES[timeline.unit] ?? "\u4E00\u683C\u65F6\u95F4"}\u662F ${peak.fullLabel}\uFF0C\u4E5F\u53EA\u6709\u4E00\u6B21\u63D0\u4EA4\u3002`);
      } else {
        rhythm.push(
          `\u6700\u5BC6\u96C6\u7684${UNIT_PHRASES[timeline.unit] ?? "\u4E00\u683C\u65F6\u95F4"}\u662F ${peak.fullLabel}\uFF0C\u4E00\u53E3\u6C14\u5F55\u4E0B ${fmt(peak.commits)} \u6B21\u63D0\u4EA4\u3002`
        );
      }
    }
    if (timeline.busiestDay && timeline.unit !== "day") {
      rhythm.push(`\u5355\u65E5\u6700\u9AD8\u7EAA\u5F55\u51FA\u73B0\u5728 ${timeline.busiestDay.label}\uFF0C\u4E00\u5929\u4E4B\u5185\u63D0\u4EA4\u4E86 ${fmt(timeline.busiestDay.commits)} \u6B21\u3002`);
    }
    if (rhythms.longestGapDays >= 2) {
      rhythm.push(
        `\u6700\u957F\u7684\u9759\u9ED8\u4ECE ${rhythms.longestGapFromLabel}\u5EF6\u7EED\u5230 ${rhythms.longestGapToLabel}\uFF0C\u5927\u7EA6 ${fmtDecimal(rhythms.longestGapDays)} \u5929\u3002\u9891\u9053\u6CA1\u6709\u5173\uFF0C\u53EA\u662F\u5728\u7B49\u4E0B\u4E00\u6B21\u53D1\u5C04\u3002`
      );
    } else {
      rhythm.push("\u955C\u5934\u4E4B\u95F4\u6CA1\u6709\u8D85\u8FC7\u4E24\u5929\u7684\u7A7A\u767D\uFF0C\u8FD9\u4E2A\u9891\u9053\u7684\u8282\u594F\u76F8\u5F53\u8FDE\u8D2F\u3002");
    }
    rhythm.push(
      `\u628A\u65F6\u533A\u62E8\u56DE\u4F5C\u8005\u672C\u5730\u65F6\u95F4\uFF0C${rhythms.peakWeekdayLabel} ${padHour(rhythms.peakHour)}:00 \u662F\u6700\u5E38\u4EAE\u8D77\u7EA2\u706F\u7684\u65F6\u6BB5\uFF0C\u5171\u6536\u5230 ${fmt(rhythms.peakHourCommits)} \u6B21\u63D0\u4EA4\u3002`
    );
  }
  const castLines = [];
  if (cast.totalAuthors === 1 && top) {
    castLines.push(`\u7247\u5C3E\u5B57\u5E55\u5F00\u59CB\u6EDA\u52A8\uFF0C\u8FD9\u90E8\u7247\u5B50\u6682\u65F6\u53EA\u6709\u4E00\u4E2A\u540D\u5B57\uFF1A${top.name}\u3002`);
    castLines.push(
      `${fmt(top.commits)} \u6B21\u63D0\u4EA4\u3001${fmt(top.insertions)} \u884C\u5199\u5165\u3001${fmt(top.deletions)} \u884C\u5220\u53BB\uFF0C\u5168\u90E8\u51FA\u81EA\u540C\u4E00\u53CC\u624B\u3002`
    );
    castLines.push("\u72EC\u7ACB\u662F\u4E00\u79CD\u81EA\u7531\uFF0C\u4E5F\u610F\u5473\u7740\u8FD9\u53F0\u7535\u53F0\u7684\u6BCF\u4E00\u76D8\u78C1\u5E26\u90FD\u8981\u81EA\u5DF1\u4FDD\u7BA1\u3002");
    castLines.push("\u5982\u679C\u4EE5\u540E\u6709\u65B0\u540D\u5B57\u51FA\u73B0\uFF0C\u8BF7\u8BB0\u5F97\uFF0C\u90A3\u4F1A\u662F\u8FD9\u4E2A\u6545\u4E8B\u7B2C\u4E00\u6B21\u51FA\u73B0\u5BF9\u767D\u3002");
  } else if (top) {
    castLines.push(`\u7247\u5C3E\u5B57\u5E55\u5F00\u59CB\u6EDA\u52A8\uFF0C\u6700\u5148\u51FA\u73B0\u7684\u662F ${top.name}\uFF1A${fmt(top.commits)} \u6B21\u63D0\u4EA4\uFF0C\u5360\u5168\u7247\u7684 ${pct(top.share)}\u3002`);
    if (second) {
      const thirdText = third ? `\uFF0C${third.name} \u4EE5 ${fmt(third.commits)} \u6B21\u8DDF\u4E0A` : "";
      castLines.push(`\u7D27\u968F\u5176\u540E\u7684\u662F ${second.name}\uFF0C\u5E26\u6765 ${fmt(second.commits)} \u6B21\u63D0\u4EA4${thirdText}\u3002`);
    }
    castLines.push(
      `\u7EDF\u8BA1\u544A\u8BC9\u6211\u4EEC\uFF0C\u53EA\u9700\u8981 ${cast.busFactor} \u4F4D\u4F5C\u8005\uFF0C\u5C31\u80FD\u8986\u76D6\u4E00\u534A\u7684\u63D0\u4EA4\uFF0C\u5408\u8BA1\u8D21\u732E\u4E86 ${pct(cast.busFactorShare)} \u7684\u955C\u5934\u3002`
    );
    if (cast.busFactor === 1) {
      castLines.push("\u8FD9\u65E2\u662F\u9AD8\u4EA7\uFF0C\u4E5F\u662F\u4E00\u6761\u5355\u70B9\u7EBF\u7D22\uFF1A\u5982\u679C\u4E3B\u9EA6\u6682\u65F6\u79BB\u5E2D\uFF0C\u9891\u9053\u53EF\u80FD\u4F1A\u5B89\u9759\u5F88\u4E45\u3002");
    } else if (cast.busFactor <= Math.max(2, Math.ceil(Math.sqrt(cast.totalAuthors)))) {
      castLines.push("\u540D\u5355\u7684\u5206\u5E03\u76F8\u5BF9\u96C6\u4E2D\uFF0C\u6838\u5FC3\u503C\u673A\u5458\u7684\u540D\u5B57\u503C\u5F97\u88AB\u8BB0\u4F4F\u3002");
    } else {
      castLines.push("\u503C\u673A\u540D\u5355\u76F8\u5F53\u5206\u6563\uFF0C\u4ED3\u5E93\u7684\u8BB0\u5FC6\u6CA1\u6709\u53EA\u653E\u5728\u4E00\u4E2A\u62BD\u5C49\u91CC\u3002");
    }
    if (cast.passersby > 0) {
      castLines.push(
        `\u53E6\u5916\uFF0C\u6709 ${fmt(cast.passersby)} \u4F4D\u4F5C\u8005\u53EA\u51FA\u73B0\u8FC7\u4E00\u6B21\uFF0C\u50CF\u7247\u5C3E\u4E00\u95EA\u800C\u8FC7\u7684\u7279\u522B\u9E23\u8C22\uFF0C\u4E5F\u771F\u5B9E\u5730\u6539\u53D8\u4E86\u8FD9\u90E8\u7535\u5F71\u3002`
      );
    } else {
      castLines.push("\u6240\u6709\u4F5C\u8005\u90FD\u4E0D\u6B62\u4E00\u6B21\u56DE\u6765\uFF0C\u50CF\u662F\u8FD9\u652F\u961F\u4F0D\u7684\u5E38\u9A7B\u73ED\u5E95\u3002");
    }
  } else {
    castLines.push("\u7247\u5C3E\u540D\u5355\u6682\u65F6\u7A7A\u767D\uFF0C\u63D0\u4EA4\u8BB0\u5F55\u91CC\u6CA1\u6709\u7559\u4E0B\u4F5C\u8005\u540D\u5B57\u3002");
  }
  const terrain = [];
  if (languages.length > 0 && languages[0] && languages[0].bytes > 0) {
    const topLanguages = languages.filter((item) => item.bytes > 0).slice(0, 3);
    const listed = topLanguages.map((item) => `${item.name}\uFF08${pct(item.share)}\uFF09`);
    terrain.push(`\u628A\u5F53\u524D\u7248\u672C\u644A\u5F00\u6210\u4E00\u5F20\u5730\u56FE\uFF0C\u5360\u9762\u79EF\u6700\u5927\u7684\u662F ${joinWithAnd(listed)}\u3002`);
    const leadLanguage = topLanguages[0];
    const secondLanguage = topLanguages[1];
    if (topLanguages.length === 1) {
      terrain.push(`${leadLanguage.name} \u51E0\u4E4E\u94FA\u6EE1\u4E86\u6574\u5F20\u5730\u56FE\uFF0C\u662F\u8FD9\u91CC\u6700\u9192\u76EE\u7684\u5730\u8C8C\u3002`);
    } else if (secondLanguage && leadLanguage.share >= 0.8) {
      terrain.push(`${leadLanguage.name} \u51E0\u4E4E\u94FA\u6EE1\u4E86\u6574\u5F20\u5730\u56FE\uFF0C${secondLanguage.name} \u53EA\u5728\u8FB9\u7F18\u7559\u4E0B\u7A84\u7A84\u7684\u4E00\u6761\u6CE8\u811A\u3002`);
    } else if (secondLanguage && leadLanguage.share - secondLanguage.share < 0.12) {
      terrain.push(`${leadLanguage.name} \u4E0E ${secondLanguage.name} \u65D7\u9F13\u76F8\u5F53\uFF0C\u5171\u540C\u6491\u8D77\u4E86\u753B\u9762\u7684\u4E3B\u8272\uFF0C\u5176\u4F59\u8BED\u8A00\u6563\u843D\u5728\u8FB9\u7F18\u3002`);
    } else if (secondLanguage) {
      terrain.push(`${leadLanguage.name} \u94FA\u5F00\u6700\u5BBD\u7684\u4E3B\u8272\uFF0C${secondLanguage.name} \u5728\u8FB9\u7F18\u63A5\u7EED\uFF0C\u5176\u4F59\u8BED\u8A00\u50CF\u96F6\u661F\u7684\u8DEF\u6807\u3002`);
    }
  } else {
    terrain.push("\u5F53\u524D\u7248\u672C\u6811\u91CC\u6CA1\u6709\u53EF\u8BFB\u53D6\u7684\u6587\u4EF6\u5927\u5C0F\uFF0C\u955C\u5934\u53EA\u597D\u8F6C\u5411\u6539\u52A8\u672C\u8EAB\u3002");
  }
  const hot = hotspots[0];
  if (hot) {
    terrain.push(
      `\u6539\u52A8\u6700\u5BC6\u96C6\u7684\u89D2\u843D\u662F ${spokenPath(hot.path)}\uFF1A\u88AB ${fmt(hot.touches)} \u6B21\u63D0\u4EA4\u89E6\u78B0\uFF0C\u5199\u5165 ${fmt(hot.insertions)} \u884C\uFF0C\u5220\u53BB ${fmt(hot.deletions)} \u884C\u3002`
    );
    if (hotspots[1]) {
      terrain.push(`${spokenPath(hotspots[1].path)} \u662F\u7B2C\u4E8C\u70ED\u533A\uFF0C\u4E24\u5904\u5408\u8BA1\u5360\u636E\u4E86\u672C\u7247\u6700\u591A\u7684\u526A\u8F91\u65F6\u95F4\u3002`);
    }
  } else {
    terrain.push("\u6CA1\u6709\u6587\u4EF6\u7559\u4E0B\u6539\u52A8\u884C\u6570\uFF0C\u5730\u56FE\u4E0A\u8FD8\u770B\u4E0D\u5230\u660E\u663E\u7684\u70ED\u533A\u3002");
  }
  const couple = couplings[0];
  if (couple) {
    terrain.push(
      `\u8FD8\u6709\u4E00\u6761\u6697\u7EBF\uFF1A${spokenPath(couple.files[0])} \u4E0E ${spokenPath(couple.files[1])} \u5728 ${fmt(couple.together)} \u6B21\u63D0\u4EA4\u91CC\u540C\u65F6\u51FA\u73B0\u3002`
    );
    terrain.push("\u5B83\u4EEC\u50CF\u4E00\u5BF9\u603B\u88AB\u4E00\u8D77\u70B9\u540D\u7684\u642D\u6863\uFF0C\u6539\u52A8\u5176\u4E2D\u4E00\u4E2A\uFF0C\u5F80\u5F80\u4E5F\u4F1A\u7275\u52A8\u53E6\u4E00\u4E2A\u3002");
  } else if (commits < 5) {
    terrain.push("\u6837\u672C\u8FD8\u5C11\uFF0C\u6682\u65F6\u770B\u4E0D\u51FA\u6587\u4EF6\u4E4B\u95F4\u7684\u56FA\u5B9A\u642D\u6863\uFF1B\u6BCF\u4E00\u6B21\u6539\u52A8\u90FD\u66F4\u50CF\u72EC\u7ACB\u7684\u77ED\u955C\u5934\u3002");
  } else {
    terrain.push("\u5230\u76EE\u524D\u4E3A\u6B62\uFF0C\u8FD8\u6CA1\u6709\u54EA\u4E24\u4E2A\u6587\u4EF6\u7A33\u5B9A\u5730\u4E00\u8D77\u51FA\u73B0\uFF1B\u6539\u52A8\u66F4\u50CF\u5404\u81EA\u72EC\u7ACB\u7684\u77ED\u955C\u5934\u3002");
  }
  const epilogue = [];
  const typeTop = composition[0];
  const typeSecond = composition[1];
  if (typeTop) {
    const secondText = typeSecond ? `\uFF0C${typeSecond.label}\u7C7B\u4EE5 ${fmt(typeSecond.count)} \u6B21\u7D27\u968F\u5176\u540E` : "";
    epilogue.push(`\u7FFB\u5230\u7247\u5C3E\u7684\u7EDF\u8BA1\u9875\uFF1A${typeTop.label}\u7C7B\u63D0\u4EA4\u4EE5 ${fmt(typeTop.count)} \u6B21\u3001${pct(typeTop.share)} \u5360\u636E\u9996\u4F4D${secondText}\u3002`);
  }
  if (commits === 1) {
    epilogue.push("\u5982\u679C\u4E00\u5B9A\u8981\u7ED9\u8FD9\u90E8\u7247\u5B50\u5F52\u7C7B\uFF0C\u5B83\u76EE\u524D\u662F\u4E00\u90E8\u521A\u521A\u5F00\u673A\u7684\u82B1\u7D6E\u3002");
    epilogue.push("\u4E00\u5E27\u753B\u9762\u8FD8\u770B\u4E0D\u51FA\u6574\u90E8\u7535\u5F71\u7684\u7C7B\u578B\uFF0C\u4F46\u6240\u6709\u957F\u7247\uFF0C\u90FD\u662F\u4ECE\u8FD9\u4E00\u5E27\u5F00\u59CB\u7684\u3002");
  } else {
    epilogue.push(`\u5982\u679C\u4E00\u5B9A\u8981\u7ED9\u8FD9\u90E8\u7247\u5B50\u5F52\u7C7B\uFF0C\u5B83\u66F4\u50CF\u4E00\u90E8${genre}\u3002`);
    epilogue.push(TYPE_CODA[typeTop?.type ?? "other"] ?? TYPE_CODA.other);
  }
  if (repo.tags.length > 0) {
    const latestTag = repo.tags[0];
    epilogue.push(
      `\u76EE\u524D\u6700\u65B0\u7684\u6807\u7B7E\u662F ${latestTag.name}\uFF0C\u50CF\u4E00\u679A\u76D6\u5728\u80F6\u7247\u76D2\u4E0A\u7684\u90AE\u6233\uFF1B\u7247\u5C3E\u5217\u51FA\u4E86\u6700\u8FD1\u7684 ${fmt(repo.tags.length)} \u4E2A\u6807\u7B7E\u3002`
    );
  } else {
    epilogue.push("\u4ED3\u5E93\u8FD8\u6CA1\u6709\u8D34\u4E0A\u6807\u7B7E\uFF0C\u7247\u540D\u4ECD\u7136\u5199\u7740\u672A\u5B8C\u5F85\u7EED\u3002");
  }
  epilogue.push(
    `\u6570\u636E\u622A\u81F3 ${repo.lastDateLabel}\uFF0C\u5F53\u524D HEAD \u505C\u5728 ${repo.headShort}\u3002${repo.name} \u7684\u6545\u4E8B\u5148\u64AD\u5230\u8FD9\u91CC\uFF1B\u4E0B\u4E00\u6B21\u63D0\u4EA4\uFF0C\u5C31\u662F\u4E0B\u4E00\u96C6\u3002`
  );
  epilogue.push("\u8FD9\u91CC\u662F RepoRadio\uFF0C\u611F\u8C22\u6536\u542C\u3002");
  const drafts = [
    {
      id: "opening",
      number: "\u7247\u5934",
      label: "\u5F00\u573A",
      title: "\u7B2C\u4E00\u6B21\u6309\u4E0B\u5F55\u97F3\u952E",
      deck: `\u4ECE ${repo.headShort} \u51FA\u53D1`,
      sentences: opening
    },
    {
      id: "rhythm",
      number: "01",
      label: "\u7B2C\u4E00\u5E55",
      title: "\u65F6\u95F4\u7684\u5F62\u72B6",
      deck: `${timeline.unitLabel}\u5F52\u6863\uFF0C\u5171 ${fmt(timeline.buckets.length)} \u683C\u65F6\u95F4`,
      sentences: rhythm
    },
    {
      id: "cast",
      number: "02",
      label: "\u7B2C\u4E8C\u5E55",
      title: "\u503C\u673A\u540D\u5355",
      deck: `${fmt(cast.totalAuthors)} \u4F4D\u4F5C\u8005\uFF0C\u534A\u573A\u9700\u8981 ${fmt(cast.busFactor)} \u4EBA`,
      sentences: castLines
    },
    {
      id: "terrain",
      number: "03",
      label: "\u7B2C\u4E09\u5E55",
      title: "\u4EE3\u7801\u5730\u8C8C",
      deck: `${languages[0]?.name ?? "\u672A\u8BC6\u522B\u8BED\u8A00"}\u9886\u8854\uFF0C${fmt(hotspots.length)} \u5904\u70ED\u533A`,
      sentences: terrain
    },
    {
      id: "epilogue",
      number: "\u7EC8\u5E55",
      label: "\u7247\u5C3E",
      title: "\u672A\u5B8C\u5F85\u7EED",
      deck: `${genre}\uFF0C\u6570\u636E\u622A\u81F3 ${repo.lastDateLabel}`,
      sentences: epilogue
    }
  ];
  let runtimeSeconds = 0;
  let wordCount = 0;
  const chapters = drafts.map((draft) => {
    const text = draft.sentences.join("");
    const estimatedSeconds = draft.sentences.reduce((sum, sentence) => sum + estimateSentenceSeconds(sentence), 0);
    runtimeSeconds += estimatedSeconds;
    wordCount += Array.from(text.replace(/\s/g, "")).length;
    return {
      ...draft,
      estimatedSeconds: Math.max(1, Math.round(estimatedSeconds)),
      estimatedLabel: formatSpokenDuration(estimatedSeconds)
    };
  });
  runtimeSeconds = Math.round(runtimeSeconds);
  const runtimeLabel = formatSpokenDuration(runtimeSeconds);
  const spoken = formatSpokenDuration(runtimeSeconds);
  const logline = `\u7531 ${firstName}${cast.totalAuthors > 1 ? ` \u4E0E\u53E6\u5916 ${fmt(cast.totalAuthors - 1)} \u4F4D\u4F5C\u8005` : ""}\u5171\u540C\u64AD\u51FA\uFF0C${fmt(commits)} \u6B21\u63D0\u4EA4\uFF0C\u526A\u6210\u4E94\u5E55\uFF0C${spoken}\u7684\u79BB\u7EBF\u9996\u6620\u3002`;
  return {
    title: `\u300A${repo.name}\u300B\u4ED3\u5E93\u7EAA\u5F55\u7247`,
    subtitle: `${fmt(repo.totalCommits)} \u6B21\u63D0\u4EA4\uFF0C${fmt(cast.totalAuthors)} \u4F4D\u4F5C\u8005\uFF0C\u4E00\u6BB5\u4ECE ${repo.firstDateLabel} \u5F00\u59CB\u7684\u65F6\u95F4\u3002`,
    logline,
    genre,
    runtimeSeconds,
    runtimeLabel,
    wordCount,
    chapters
  };
}
function chooseGenre(input) {
  const { repo, composition, cast } = input;
  if (repo.commitsAnalyzed === 1) return "\u521A\u5F00\u673A\u7684\u82B1\u7D6E";
  const top = composition[0];
  const second = composition[1];
  if (!top) return TYPE_GENRES.other;
  if (second && top.share - second.share < 0.06 && top.share < 0.4 && cast.totalAuthors >= 4) {
    return "\u591A\u7EBF\u5E76\u8FDB\u7684\u7FA4\u50CF\u5267";
  }
  return TYPE_GENRES[top.type] ?? TYPE_GENRES.other;
}
function estimateSentenceSeconds(sentence) {
  const cjk = (sentence.match(/[\u3400-\u9fff]/g) ?? []).length;
  const latinWords = (sentence.match(/[A-Za-z0-9][A-Za-z0-9._/-]*/g) ?? []).length;
  const otherChars = Array.from(sentence).length - cjk;
  return Math.max(1.4, cjk / 4.5 + latinWords * 0.32 + otherChars * 0.025 + 0.35);
}
function quoteSubject(subject) {
  const flat = subject.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
  const chars = Array.from(flat);
  if (chars.length <= 72) return flat;
  return `${chars.slice(0, 72).join("")}\u2026`;
}
function joinWithAnd(items) {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]}\u548C ${items[1]}`;
  return `${items.slice(0, -1).join("\u3001")}\u548C ${items[items.length - 1]}`;
}
function spokenPath(path) {
  const chars = Array.from(path);
  if (chars.length <= 38) return path;
  const segments = path.split("/");
  if (segments.length <= 2) return `${chars.slice(0, 37).join("")}\u2026`;
  return `\u2026/${segments.slice(-2).join("/")}`;
}
function fmt(value) {
  return value.toLocaleString("en-US");
}
function fmtDecimal(value) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}
function pct(fraction) {
  return `${Math.round(fraction * 100)}%`;
}
function padHour(hour) {
  return String(hour).padStart(2, "0");
}

// src/core/meta.ts
var VERSION = "0.1.0";

// src/core/analyzer.ts
import { createHash } from "crypto";

// src/core/language.ts
var EXTENSION_LANGUAGES = {
  ts: "TypeScript",
  tsx: "TypeScript",
  mts: "TypeScript",
  cts: "TypeScript",
  js: "JavaScript",
  jsx: "JavaScript",
  mjs: "JavaScript",
  cjs: "JavaScript",
  rs: "Rust",
  go: "Go",
  py: "Python",
  pyi: "Python",
  rb: "Ruby",
  java: "Java",
  kt: "Kotlin",
  kts: "Kotlin",
  swift: "Swift",
  c: "C",
  h: "C",
  cc: "C++",
  cpp: "C++",
  cxx: "C++",
  hpp: "C++",
  hh: "C++",
  cs: "C#",
  php: "PHP",
  vue: "Vue",
  svelte: "Svelte",
  html: "HTML",
  htm: "HTML",
  css: "CSS",
  scss: "CSS",
  sass: "CSS",
  less: "CSS",
  md: "Markdown",
  mdx: "Markdown",
  json: "JSON",
  jsonc: "JSON",
  yml: "YAML",
  yaml: "YAML",
  toml: "TOML",
  xml: "XML",
  sh: "Shell",
  bash: "Shell",
  zsh: "Shell",
  fish: "Shell",
  ps1: "PowerShell",
  sql: "SQL",
  zig: "Zig",
  lua: "Lua",
  dart: "Dart",
  ex: "Elixir",
  exs: "Elixir",
  erl: "Erlang",
  hs: "Haskell",
  scala: "Scala",
  clj: "Clojure",
  cljs: "Clojure",
  r: "R",
  jl: "Julia",
  sol: "Solidity",
  tex: "TeX",
  proto: "Protocol Buffers",
  graphql: "GraphQL",
  gql: "GraphQL",
  prisma: "Prisma",
  nix: "Nix",
  tf: "Terraform",
  hcl: "HCL",
  txt: "\u6587\u672C",
  rst: "reStructuredText",
  vim: "Vim Script",
  wasm: "WebAssembly",
  wat: "WebAssembly",
  bat: "Batchfile",
  cmd: "Batchfile"
};
var BASENAME_LANGUAGES = {
  dockerfile: "Dockerfile",
  makefile: "Makefile",
  gnumakefile: "Makefile",
  cmakelists: "CMake",
  "cmakelists.txt": "CMake",
  justfile: "Just",
  rakefile: "Ruby",
  gemfile: "Ruby",
  podfile: "Ruby",
  vagrantfile: "Ruby",
  "cargo.lock": "TOML",
  "go.mod": "Go Module",
  "go.sum": "Go Module"
};
function detectLanguage(filePath) {
  const normalized = filePath.replace(/\\/g, "/").toLowerCase();
  const base = normalized.slice(normalized.lastIndexOf("/") + 1);
  if (BASENAME_LANGUAGES[base]) return BASENAME_LANGUAGES[base];
  if (base.startsWith("dockerfile.")) return "Dockerfile";
  if (base.startsWith("makefile.")) return "Makefile";
  const lastDot = base.lastIndexOf(".");
  if (lastDot <= 0) return "\u5176\u4ED6";
  const ext = base.slice(lastDot + 1);
  return EXTENSION_LANGUAGES[ext] ?? "\u5176\u4ED6";
}
var ASSET_EXTENSIONS = /* @__PURE__ */ new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "avif",
  "ico",
  "bmp",
  "tiff",
  "tif",
  "psd",
  "ai",
  "eps",
  "svg",
  "woff",
  "woff2",
  "ttf",
  "otf",
  "eot",
  "mp3",
  "mp4",
  "wav",
  "ogg",
  "webm",
  "mov",
  "avi",
  "mkv",
  "pdf",
  "zip",
  "gz",
  "tgz",
  "bz2",
  "xz",
  "7z",
  "rar",
  "jar",
  "class"
]);
var LOCKFILE_NAMES = /* @__PURE__ */ new Set([
  "package-lock.json",
  "npm-shrinkwrap.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
  "go.sum",
  "uv.lock",
  "poetry.lock",
  "cargo.lock",
  "composer.lock",
  "gemfile.lock",
  "flake.lock",
  "pipfile.lock",
  "podfile.lock",
  "mix.lock",
  "pubspec.lock",
  "gradle.lockfile"
]);
function baseName(filePath) {
  const normalized = filePath.replace(/\\/g, "/").toLowerCase();
  return normalized.slice(normalized.lastIndexOf("/") + 1);
}
function extensionOf(base) {
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot + 1) : "";
}
function isAssetFile(filePath) {
  return ASSET_EXTENSIONS.has(extensionOf(baseName(filePath)));
}
function isLockfile(filePath) {
  const base = baseName(filePath);
  return LOCKFILE_NAMES.has(base) || base.endsWith(".lock") || base.endsWith(".lockb");
}
function isMinifiedFile(filePath) {
  const base = baseName(filePath);
  return /\.min\.(?:js|mjs|cjs|css)$/.test(base) || base.endsWith(".map");
}
function isLanguageFile(filePath) {
  if (isAssetFile(filePath) || isLockfile(filePath) || isMinifiedFile(filePath)) return false;
  return detectLanguage(filePath) !== "\u5176\u4ED6";
}
function isChurnNoise(filePath) {
  return isLockfile(filePath) || isAssetFile(filePath) || isMinifiedFile(filePath);
}

// src/core/types.ts
var SCHEMA_VERSION = 1;
var GENERATOR_NAME = "reporadio";

// src/core/analyzer.ts
var DAY_MS2 = 864e5;
var TIMELINE_UNIT_LABEL = TIMELINE_UNIT_LABELS;
var WEEKDAY_LABELS = ["\u5468\u4E00", "\u5468\u4E8C", "\u5468\u4E09", "\u5468\u56DB", "\u5468\u4E94", "\u5468\u516D", "\u5468\u65E5"];
var TYPE_LABELS = {
  feat: "\u529F\u80FD",
  fix: "\u4FEE\u590D",
  docs: "\u6587\u6863",
  refactor: "\u91CD\u6784",
  test: "\u6D4B\u8BD5",
  chore: "\u7EF4\u62A4",
  perf: "\u6027\u80FD",
  style: "\u6837\u5F0F",
  build: "\u6784\u5EFA",
  ci: "\u6301\u7EED\u96C6\u6210",
  revert: "\u56DE\u6EDA",
  merge: "\u5408\u5E76",
  other: "\u5176\u4ED6"
};
var TYPE_ORDER = ["feat", "fix", "docs", "refactor", "test", "chore", "perf", "style", "build", "ci", "revert", "merge", "other"];
var STOP_WORDS = new Set(
  `the and for with from this that into when then than feat fix docs chore refactor test tests style perf build ci revert merge
  add adds added update updates updated remove removes removed use uses used using support supports supported new more some not are was were has have had its
  you your our can will all one out off how why via only also just make makes made don't doesn't isn't should would could
  enable enabled allow allows handle handles handling improve improves improved changed change changes changing default defaults`.split(/\s+/).filter(Boolean)
);
var CN_STOP_PHRASES = [
  "\u4FEE\u590D",
  "\u65B0\u589E",
  "\u66F4\u65B0",
  "\u4FEE\u6539",
  "\u8C03\u6574",
  "\u6DFB\u52A0",
  "\u5220\u9664",
  "\u652F\u6301",
  "\u4F18\u5316",
  "\u91CD\u6784",
  "\u6587\u6863",
  "\u6D4B\u8BD5",
  "\u4EE3\u7801",
  "\u529F\u80FD",
  "\u95EE\u9898",
  "\u9879\u76EE",
  "\u6587\u4EF6",
  "\u7248\u672C",
  "\u76F8\u5173",
  "\u4F7F\u7528",
  "\u901A\u8FC7",
  "\u4EE5\u53CA",
  "\u8FDB\u884C",
  "\u4E00\u4E2A",
  "\u8FD9\u4E2A",
  "\u6211\u4EEC",
  "\u53EF\u4EE5",
  "\u5B9E\u73B0",
  "\u5904\u7406",
  "\u5B8C\u5584",
  "\u6539\u8FDB",
  "\u589E\u52A0",
  "\u79FB\u9664",
  "\u5408\u5E76",
  "\u63D0\u4EA4",
  "\u5347\u7EA7",
  "\u53D8\u66F4",
  "\u914D\u7F6E",
  "\u9ED8\u8BA4",
  "\u7C7B\u578B",
  "\u683C\u5F0F",
  "\u65E5\u5FD7",
  "\u9519\u8BEF",
  "\u5185\u5BB9",
  "\u65B9\u6CD5",
  "\u53C2\u6570",
  "\u8FD4\u56DE",
  "\u7528\u6237",
  "\u63A5\u53E3",
  "\u7EC4\u4EF6",
  "\u9875\u9762",
  "\u6570\u636E",
  "\u7CFB\u7EDF",
  "\u670D\u52A1",
  "\u6CA1\u6709",
  "\u73B0\u5728",
  "\u5982\u679C",
  "\u9700\u8981",
  "\u65F6\u5019",
  "\u4ECD\u7136",
  "\u5DF2\u7ECF",
  "\u8FD8\u662F"
];
async function analyzeRepository(input, options = {}) {
  const maxCommits = normalizeMaxCommits(options.maxCommits);
  let root = input || ".";
  let cleanup = null;
  if (isRemoteSource(input)) {
    const cloned = await cloneRemoteRepository(input.trim());
    root = cloned.root;
    cleanup = cloned.cleanup;
  }
  try {
    const raw = await readRepository(root, { maxCommits });
    return analyzeRawRepo(raw, options);
  } finally {
    if (cleanup) await cleanup();
  }
}
function normalizeMaxCommits(value) {
  const maxCommits = value ?? 4e3;
  if (!Number.isInteger(maxCommits) || maxCommits < 0) {
    throw new RepoRadioError("INVALID_OPTION", "--max-commits \u5FC5\u987B\u662F\u5927\u4E8E\u7B49\u4E8E 0 \u7684\u6574\u6570\u3002");
  }
  return maxCommits;
}
function analyzeRawRepo(raw, options = {}) {
  const commits = raw.commits;
  if (commits.length === 0) {
    throw new RepoRadioError("EMPTY_REPOSITORY", "\u8FD9\u4E2A\u4ED3\u5E93\u8FD8\u6CA1\u6709\u53EF\u5206\u6790\u7684\u63D0\u4EA4\u3002", {
      hint: "\u5B8C\u6210\u7B2C\u4E00\u6B21 git commit \u4E4B\u540E\uFF0C\u518D\u6765\u4E3A\u5B83\u5236\u4F5C\u7EAA\u5F55\u7247\u3002"
    });
  }
  const maxCommits = normalizeMaxCommits(options.maxCommits);
  const core = buildCoreAnalysis(raw, options);
  const narrative = buildNarrative(core);
  return {
    schemaVersion: SCHEMA_VERSION,
    generator: { name: GENERATOR_NAME, version: VERSION },
    generatedAt: (options.now ?? /* @__PURE__ */ new Date()).toISOString(),
    options: { maxCommits },
    ...core,
    narrative
  };
}
function buildCoreAnalysis(raw, options) {
  const commits = raw.commits;
  const first = commits[0];
  const last = commits[commits.length - 1];
  const offsetMinutes = parseIsoOffset(last.authorDate);
  const firstMs = new Date(first.authorDate).getTime();
  const lastMs = new Date(last.authorDate).getTime();
  const allTimes = commits.map((c) => new Date(c.authorDate).getTime()).filter(Number.isFinite);
  const minMs = Math.min(...allTimes);
  const maxMs = Math.max(...allTimes);
  const spanMs = Math.max(0, maxMs - minMs);
  const ageDays = Math.floor(spanMs / DAY_MS2);
  const activeDateKeys = new Set(commits.map((c) => zonedParts(c.authorDate, offsetMinutes).dateKey));
  const repoName = sanitizeDisplayName(options.title) ?? raw.name ?? "unnamed-repository";
  let insertions = 0;
  let deletions = 0;
  const identities = /* @__PURE__ */ new Map();
  const pathStats = /* @__PURE__ */ new Map();
  const commitStats = /* @__PURE__ */ new Map();
  for (const commit of commits) {
    const ms = new Date(commit.authorDate).getTime();
    const parts = zonedParts(commit.authorDate, offsetMinutes);
    const identityKey = commit.authorName.replace(/\s+/g, " ").trim().toLocaleLowerCase("en-US") || commit.authorEmail || "anonymous";
    let author = identities.get(identityKey);
    if (!author) {
      author = {
        key: identityKey,
        names: /* @__PURE__ */ new Map(),
        commits: 0,
        insertions: 0,
        deletions: 0,
        activeDays: /* @__PURE__ */ new Set(),
        firstMs: ms,
        lastMs: ms
      };
      identities.set(identityKey, author);
    }
    author.commits += 1;
    author.names.set(commit.authorName, (author.names.get(commit.authorName) ?? 0) + 1);
    author.activeDays.add(parts.dateKey);
    author.firstMs = Math.min(author.firstMs, ms);
    author.lastMs = Math.max(author.lastMs, ms);
    let cIns = 0;
    let cDel = 0;
    const touchedInCommit = /* @__PURE__ */ new Set();
    for (const change of commit.changes) {
      cIns += change.insertions;
      cDel += change.deletions;
      insertions += change.insertions;
      deletions += change.deletions;
      if (touchedInCommit.has(change.path)) continue;
      touchedInCommit.add(change.path);
      let stat = pathStats.get(change.path);
      if (!stat) {
        stat = {
          path: change.path,
          touches: 0,
          insertions: 0,
          deletions: 0,
          authors: /* @__PURE__ */ new Set(),
          firstMs: ms,
          lastMs: ms
        };
        pathStats.set(change.path, stat);
      }
      stat.touches += 1;
      stat.insertions += change.insertions;
      stat.deletions += change.deletions;
      stat.authors.add(identityKey);
      stat.firstMs = Math.min(stat.firstMs, ms);
      stat.lastMs = Math.max(stat.lastMs, ms);
    }
    author.insertions += cIns;
    author.deletions += cDel;
    commitStats.set(commit.sha, { insertions: cIns, deletions: cDel, files: touchedInCommit.size });
  }
  const toHighlight = (commit, isInitial) => {
    const stat = commitStats.get(commit.sha) ?? { insertions: 0, deletions: 0, files: 0 };
    return {
      sha: commit.sha,
      shortSha: commit.shortSha,
      date: commit.authorDate,
      dateLabel: formatDateLabel(commit.authorDate, offsetMinutes),
      author: commit.authorName,
      subject: commit.subject || "\uFF08\u6CA1\u6709\u63D0\u4EA4\u4FE1\u606F\uFF09",
      body: commit.body.slice(0, 800),
      insertions: stat.insertions,
      deletions: stat.deletions,
      files: stat.files,
      isInitial
    };
  };
  const initialCommit = toHighlight(first, true);
  const highlights = commits.map((commit, index) => ({ commit, index })).filter(({ commit }) => commit.sha !== first.sha && !commit.isMerge).map(({ commit, index }) => ({
    commit,
    index,
    churn: (commitStats.get(commit.sha)?.insertions ?? 0) + (commitStats.get(commit.sha)?.deletions ?? 0)
  })).filter((entry) => entry.churn > 0).sort((a, b) => b.churn - a.churn || b.index - a.index).slice(0, 2).map(({ commit }) => toHighlight(commit, false));
  const authors = [...identities.values()].map((identity) => {
    const name = pickAuthorName(identity.names);
    return {
      id: createHash("sha256").update(identity.key).digest("hex").slice(0, 10),
      name,
      commits: identity.commits,
      share: identity.commits / commits.length,
      insertions: identity.insertions,
      deletions: identity.deletions,
      activeDays: identity.activeDays.size,
      firstDateLabel: formatDateLabel(identity.firstMs, offsetMinutes),
      lastDateLabel: formatDateLabel(identity.lastMs, offsetMinutes)
    };
  }).sort((a, b) => b.commits - a.commits || b.insertions + b.deletions - (a.insertions + a.deletions) || a.name.localeCompare(b.name));
  let cumulative = 0;
  let busFactor = 0;
  for (const author of authors) {
    cumulative += author.commits;
    busFactor += 1;
    if (cumulative >= commits.length / 2) break;
  }
  const cast = {
    totalAuthors: authors.length,
    top: authors.slice(0, 12),
    busFactor,
    busFactorShare: cumulative / commits.length,
    topAuthorShare: authors[0]?.share ?? 0,
    passersby: authors.filter((a) => a.commits === 1).length
  };
  const unit = chooseTimelineUnit(spanMs / DAY_MS2);
  const bucketMap = /* @__PURE__ */ new Map();
  let startPseudo = Infinity;
  let endPseudo = -Infinity;
  for (const commit of commits) {
    const parts = zonedParts(commit.authorDate, offsetMinutes);
    const pseudo = bucketStartPseudoMs(parts, unit);
    const descriptor = describeBucket(pseudo, unit);
    startPseudo = Math.min(startPseudo, pseudo);
    endPseudo = Math.max(endPseudo, pseudo);
    let entry = bucketMap.get(descriptor.key);
    if (!entry) {
      entry = { commits: 0, insertions: 0, deletions: 0, authors: /* @__PURE__ */ new Set() };
      bucketMap.set(descriptor.key, entry);
    }
    const stat = commitStats.get(commit.sha) ?? { insertions: 0, deletions: 0, files: 0 };
    entry.commits += 1;
    entry.insertions += stat.insertions;
    entry.deletions += stat.deletions;
    entry.authors.add(commit.authorEmail || commit.authorName);
  }
  const buckets = [];
  let cursor = startPseudo;
  let guard = 0;
  while (cursor <= endPseudo && guard < 2e4) {
    const descriptor = describeBucket(cursor, unit);
    const entry = bucketMap.get(descriptor.key);
    buckets.push({
      key: descriptor.key,
      label: descriptor.label,
      fullLabel: descriptor.fullLabel,
      commits: entry?.commits ?? 0,
      insertions: entry?.insertions ?? 0,
      deletions: entry?.deletions ?? 0,
      authors: entry?.authors.size ?? 0
    });
    cursor = nextBucketPseudoMs(cursor, unit);
    guard += 1;
  }
  let peakBucket = null;
  for (const bucket of buckets) {
    if (!peakBucket || bucket.commits > peakBucket.commits) peakBucket = bucket;
  }
  const dayCounts = /* @__PURE__ */ new Map();
  for (const commit of commits) {
    const parts = zonedParts(commit.authorDate, offsetMinutes);
    const current = dayCounts.get(parts.dateKey);
    if (current) current.commits += 1;
    else dayCounts.set(parts.dateKey, { date: parts.dateKey, label: `${parts.year}\u5E74${parts.month}\u6708${parts.day}\u65E5`, commits: 1 });
  }
  let busiestDay = null;
  for (const entry of dayCounts.values()) {
    if (!busiestDay || entry.commits > busiestDay.commits || entry.commits === busiestDay.commits && entry.date < busiestDay.date) {
      busiestDay = entry;
    }
  }
  const timeline = {
    unit,
    unitLabel: TIMELINE_UNIT_LABEL[unit] ?? unit,
    buckets,
    peakKey: peakBucket?.key ?? null,
    peakCommits: peakBucket?.commits ?? 0,
    busiestDay
  };
  const weekday = Array(7).fill(0);
  const hour = Array(24).fill(0);
  for (const commit of commits) {
    const parts = zonedParts(commit.authorDate, offsetMinutes);
    weekday[parts.weekday] = (weekday[parts.weekday] ?? 0) + 1;
    hour[parts.hour] = (hour[parts.hour] ?? 0) + 1;
  }
  let peakWeekday = 0;
  let peakHour = 0;
  for (let i = 1; i < weekday.length; i += 1) if ((weekday[i] ?? 0) > (weekday[peakWeekday] ?? 0)) peakWeekday = i;
  for (let i = 1; i < hour.length; i += 1) if ((hour[i] ?? 0) > (hour[peakHour] ?? 0)) peakHour = i;
  const sortedTimes = [...allTimes].sort((a, b) => a - b);
  let longestGapMs = 0;
  let gapFrom = sortedTimes[0] ?? firstMs;
  let gapTo = sortedTimes[0] ?? firstMs;
  for (let i = 1; i < sortedTimes.length; i += 1) {
    const gap = (sortedTimes[i] ?? 0) - (sortedTimes[i - 1] ?? 0);
    if (gap > longestGapMs) {
      longestGapMs = gap;
      gapFrom = sortedTimes[i - 1] ?? gapFrom;
      gapTo = sortedTimes[i] ?? gapTo;
    }
  }
  const rhythms = {
    weekday,
    hour,
    weekdayLabels: WEEKDAY_LABELS,
    peakWeekday,
    peakWeekdayLabel: WEEKDAY_LABELS[peakWeekday] ?? "\u5468\u4E00",
    peakHour,
    peakHourCommits: hour[peakHour] ?? 0,
    longestGapDays: Math.round(longestGapMs / DAY_MS2 * 10) / 10,
    longestGapFromLabel: formatDateLabel(gapFrom, offsetMinutes),
    longestGapToLabel: formatDateLabel(gapTo, offsetMinutes)
  };
  const languageMap = /* @__PURE__ */ new Map();
  let totalBytes = 0;
  for (const file of raw.treeFiles) {
    if (!isLanguageFile(file.path)) continue;
    const language = detectLanguage(file.path);
    const entry = languageMap.get(language) ?? { bytes: 0, files: 0, churn: 0 };
    entry.bytes += Math.max(0, file.size);
    entry.files += 1;
    languageMap.set(language, entry);
    totalBytes += Math.max(0, file.size);
  }
  for (const stat of pathStats.values()) {
    if (!isLanguageFile(stat.path)) continue;
    const language = detectLanguage(stat.path);
    const entry = languageMap.get(language);
    if (entry) entry.churn += stat.insertions + stat.deletions;
    else languageMap.set(language, { bytes: 0, files: 0, churn: stat.insertions + stat.deletions });
  }
  const allLanguages = [...languageMap.entries()].map(([name, entry]) => ({
    name,
    bytes: entry.bytes,
    files: entry.files,
    churn: entry.churn,
    share: totalBytes > 0 ? entry.bytes / totalBytes : 0
  })).sort((a, b) => b.bytes - a.bytes || b.files - a.files || a.name.localeCompare(b.name));
  let languages;
  if (allLanguages.length > 7) {
    const head = allLanguages.slice(0, 6);
    const tail = allLanguages.slice(6);
    const tailBytes = tail.reduce((sum, item) => sum + item.bytes, 0);
    const tailFiles = tail.reduce((sum, item) => sum + item.files, 0);
    const tailChurn = tail.reduce((sum, item) => sum + item.churn, 0);
    const rest = {
      name: "\u5176\u4F59\u8BED\u8A00",
      bytes: tailBytes,
      files: tailFiles,
      churn: tailChurn,
      share: totalBytes > 0 ? tailBytes / totalBytes : 0
    };
    languages = [...head, rest];
  } else {
    languages = allLanguages;
  }
  const allPathStats = [...pathStats.values()];
  const hotspots = allPathStats.filter((stat) => !isChurnNoise(stat.path)).map((stat) => ({
    path: stat.path,
    touches: stat.touches,
    insertions: stat.insertions,
    deletions: stat.deletions,
    churn: stat.insertions + stat.deletions,
    authors: stat.authors.size,
    firstDateLabel: formatDateLabel(stat.firstMs, offsetMinutes),
    lastDateLabel: formatDateLabel(stat.lastMs, offsetMinutes)
  })).sort((a, b) => b.churn - a.churn || b.touches - a.touches || a.path.localeCompare(b.path)).slice(0, 8);
  const couplingCandidates = new Set(
    allPathStats.filter((stat) => stat.touches >= 2 && !isChurnNoise(stat.path)).sort((a, b) => b.touches - a.touches || a.path.localeCompare(b.path)).slice(0, 220).map((stat) => stat.path)
  );
  const pairCounts = /* @__PURE__ */ new Map();
  for (const commit of commits) {
    if (commit.isMerge) continue;
    const paths = [...new Set(commit.changes.map((change) => change.path))].filter((path) => couplingCandidates.has(path)).sort();
    if (paths.length < 2 || paths.length > 32) continue;
    for (let i = 0; i < paths.length; i += 1) {
      for (let j = i + 1; j < paths.length; j += 1) {
        const a = paths[i];
        const b = paths[j];
        if (a === b) continue;
        const key = `${a}\0${b}`;
        const current = pairCounts.get(key);
        if (current) current.together += 1;
        else pairCounts.set(key, { a, b, together: 1 });
      }
    }
  }
  const couplings = [...pairCounts.values()].map((pair) => {
    const touchesA = pathStats.get(pair.a)?.touches ?? 1;
    const touchesB = pathStats.get(pair.b)?.touches ?? 1;
    return {
      files: [pair.a, pair.b],
      together: pair.together,
      score: pair.together / Math.max(1, Math.min(touchesA, touchesB))
    };
  }).filter((pair) => pair.together >= 2 && pair.score >= 0.25).sort((a, b) => b.together - a.together || b.score - a.score || a.files[0].localeCompare(b.files[0])).slice(0, 5);
  const typeCounts = /* @__PURE__ */ new Map();
  const motifCounts = /* @__PURE__ */ new Map();
  for (const commit of commits) {
    const type = classifyCommit(commit);
    typeCounts.set(type, (typeCounts.get(type) ?? 0) + 1);
    collectMotifs(commit.subject, type, motifCounts);
  }
  const composition = [...typeCounts.entries()].map(([type, count]) => ({
    type,
    label: TYPE_LABELS[type] ?? type,
    count,
    share: count / commits.length
  })).sort((a, b) => b.count - a.count || TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type));
  const minMotifCount = commits.length >= 40 ? 3 : 2;
  const motifs = [...motifCounts.entries()].filter(([, count]) => count >= minMotifCount).map(([word, count]) => ({ word, count })).sort((a, b) => b.count - a.count || a.word.localeCompare(b.word)).slice(0, 8);
  const totalInsertions = insertions;
  const totalDeletions = deletions;
  const repo = {
    name: repoName,
    head: raw.head,
    headShort: raw.head.slice(0, 7),
    branch: raw.branch,
    source: sanitizeSourceUrl(options.source),
    firstCommitAt: first.authorDate,
    lastCommitAt: last.authorDate,
    firstDateLabel: formatDateLabel(first.authorDate, offsetMinutes),
    lastDateLabel: formatDateLabel(last.authorDate, offsetMinutes),
    ageDays,
    ageLabel: formatAgeLabel(spanMs),
    timezoneLabel: formatTimezoneLabel(offsetMinutes),
    timezoneOffsetMinutes: offsetMinutes,
    totalCommits: raw.totalCommits,
    commitsAnalyzed: commits.length,
    truncated: raw.truncated || raw.totalCommits > commits.length,
    insertions: totalInsertions,
    deletions: totalDeletions,
    filesTouched: pathStats.size,
    trackedFiles: raw.treeFiles.length,
    activeDays: activeDateKeys.size,
    tags: raw.tags.map((tag) => ({
      name: tag.name,
      date: tag.date,
      dateLabel: tag.date ? formatDateLabel(tag.date, offsetMinutes) : "\u672A\u6CE8\u660E\u65E5\u671F"
    }))
  };
  const observations = buildObservations({
    repo,
    cast,
    rhythms,
    composition,
    couplings,
    hotspots,
    insertions,
    deletions,
    commitsAnalyzed: commits.length
  });
  return {
    repo,
    initialCommit,
    highlights,
    timeline,
    rhythms,
    cast,
    languages,
    hotspots,
    couplings,
    composition,
    motifs,
    observations
  };
}
function sanitizeDisplayName(title) {
  if (!title) return void 0;
  const cleaned = title.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return cleaned || void 0;
}
function sanitizeSourceUrl(source) {
  if (!source) return null;
  const trimmed = source.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const url = new URL(trimmed);
    url.username = "";
    url.password = "";
    return url.toString();
  } catch {
    return null;
  }
}
function pickAuthorName(names) {
  let best = "";
  let bestCount = -1;
  for (const [name, count] of names) {
    if (count > bestCount || count === bestCount && (best === "" || name.localeCompare(best) < 0)) {
      best = name;
      bestCount = count;
    }
  }
  return best || "\u533F\u540D\u4F5C\u8005";
}
function classifyCommit(commit) {
  if (commit.isMerge || /^merge\b/i.test(commit.subject)) return "merge";
  const conventional = /^([a-zA-Z]+)(?:\([^)]*\))?!?:\s*/.exec(commit.subject);
  if (conventional) {
    const rawType = (conventional[1] ?? "").toLowerCase();
    if (rawType === "feat" || rawType === "feature") return "feat";
    if (rawType === "fix" || rawType === "bugfix") return "fix";
    if (rawType === "doc" || rawType === "docs") return "docs";
    if (rawType === "refactor") return "refactor";
    if (rawType === "test" || rawType === "tests") return "test";
    if (rawType === "chore" || rawType === "deps" || rawType === "release") return "chore";
    if (rawType === "perf") return "perf";
    if (rawType === "style") return "style";
    if (rawType === "build") return "build";
    if (rawType === "ci") return "ci";
    if (rawType === "revert") return "revert";
    return "other";
  }
  const subject = commit.subject;
  if (/修复|修正|解决.{0,8}(问题|错误|缺陷)|\bfix(es|ed)?\b/i.test(subject)) return "fix";
  if (/新增|添加|加入|引入|支持|实现|增加|\badd(s|ed)?\b|\bimplement(s|ed)?\b/i.test(subject)) return "feat";
  if (/重构|重写|拆分|整理|\brefactor\b|\brewrite\b/i.test(subject)) return "refactor";
  if (/文档|说明|指南|\bdocs?\b|\breadme\b/i.test(subject)) return "docs";
  if (/测试|\btests?\b|\bspecs?\b/i.test(subject)) return "test";
  if (/优化|性能|提速|\bperf(ormance)?\b|\boptimi[sz]e\b/i.test(subject)) return "perf";
  return "other";
}
function collectMotifs(subject, type, counts) {
  const prefix = /^([a-zA-Z]+)\(([^)]+)\)!?:\s*/.exec(subject);
  let rest = subject;
  if (prefix) {
    rest = subject.slice(prefix[0].length);
    for (const rawScope of (prefix[2] ?? "").split(/[,/]/)) {
      const scope = rawScope.trim().toLowerCase();
      if (scope.length >= 2 && scope.length <= 24 && !STOP_WORDS.has(scope)) {
        counts.set(scope, (counts.get(scope) ?? 0) + 1);
      }
    }
  }
  const latin = rest.match(/[A-Za-z][A-Za-z0-9+#.-]{2,}/g) ?? [];
  for (const token of latin) {
    const word = token.toLowerCase().replace(/^[.-]+|[.-]+$/g, "");
    if (word.length < 3 || STOP_WORDS.has(word) || word === type) continue;
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  const cjkRuns = rest.match(/[\u3400-\u9fff]{2,}/g) ?? [];
  for (const run of cjkRuns) {
    const maxLen = Math.min(4, run.length);
    for (let len = 2; len <= maxLen; len += 1) {
      for (let i = 0; i + len <= run.length; i += 1) {
        const gram = run.slice(i, i + len);
        if (CN_STOP_PHRASES.some((stop) => gram.includes(stop))) continue;
        counts.set(gram, (counts.get(gram) ?? 0) + 1);
      }
    }
  }
}
function buildObservations(input) {
  const { repo, cast, rhythms, composition, couplings, hotspots, insertions, deletions, commitsAnalyzed } = input;
  const observations = [];
  const top = cast.top[0];
  if (cast.totalAuthors === 1 && top) {
    observations.push({
      id: "bus-factor",
      tone: "signal",
      title: "\u72EC\u89D2\u620F",
      value: "1 \u4F4D\u4F5C\u8005",
      body: `\u622A\u81F3\u76EE\u524D\uFF0C${top.name} \u5B8C\u6210\u4E86\u5168\u90E8 ${top.commits} \u6B21\u63D0\u4EA4\u3002\u4E00\u4E2A\u4EBA\u7684\u7535\u53F0\uFF0C\u4E5F\u8981\u8BB0\u5F97\u5907\u4EFD\u3002`
    });
  } else if (top) {
    const caution = cast.busFactor === 1 || cast.topAuthorShare >= 0.65;
    observations.push({
      id: "bus-factor",
      tone: caution ? "caution" : "signal",
      title: caution ? "\u5355\u9EA6\u514B\u98CE\u65F6\u523B" : "\u503C\u673A\u540D\u5355\u5F88\u7A33",
      value: `${cast.busFactor} \u4EBA\u6491\u8D77\u4E00\u534A`,
      body: caution ? `${top.name} \u5B8C\u6210\u4E86 ${pct2(top.share)} \u7684\u63D0\u4EA4\u3002\u9AD8\u4EA7\u7684\u53E6\u4E00\u9762\uFF0C\u662F\u4ED3\u5E93\u8BB0\u5FC6\u9AD8\u5EA6\u96C6\u4E2D\u3002` : `\u9700\u8981 ${cast.busFactor} \u4F4D\u4F5C\u8005\u624D\u80FD\u8986\u76D6\u4E00\u534A\u63D0\u4EA4\uFF0C${pct2(cast.busFactorShare)} \u7684\u4EA7\u51FA\u7531\u4ED6\u4EEC\u5B8C\u6210\u3002`
    });
  }
  const feat = composition.find((item) => item.type === "feat");
  const fix = composition.find((item) => item.type === "fix");
  if (fix && fix.share >= 0.25 && (!feat || fix.count >= feat.count)) {
    observations.push({
      id: "story-genre",
      tone: "caution",
      title: "\u8FB9\u62CD\u8FB9\u4FEE",
      value: `${pct2(fix.share)} \u662F\u4FEE\u590D`,
      body: `\u4FEE\u590D\u7C7B\u63D0\u4EA4\u6709 ${fix.count} \u6B21\uFF0C\u6392\u5728\u6240\u6709\u7C7B\u578B\u7684\u7B2C\u4E00\u4F4D\u3002\u7A33\u5B9A\uFF0C\u662F\u8FD9\u4E2A\u4ED3\u5E93\u53CD\u590D\u62CD\u6444\u7684\u4E3B\u9898\u3002`
    });
  } else if (feat) {
    observations.push({
      id: "story-genre",
      tone: "delight",
      title: "\u529F\u80FD\u5148\u884C",
      value: `${pct2(feat.share)} \u5728\u5F00\u7586`,
      body: `\u529F\u80FD\u7C7B\u63D0\u4EA4\u6709 ${feat.count} \u6B21\uFF0C\u662F\u4ED3\u5E93\u6700\u5E38\u51FA\u73B0\u7684\u955C\u5934${fix ? `\uFF1B\u4FEE\u590D\u7C7B\u63D0\u4EA4\u6709 ${fix.count} \u6B21` : ""}\u3002`
    });
  } else if (composition[0]) {
    observations.push({
      id: "story-genre",
      tone: "signal",
      title: "\u5E55\u540E\u529F\u592B",
      value: `${composition[0].label} ${pct2(composition[0].share)}`,
      body: `${composition[0].label}\u7C7B\u63D0\u4EA4\u6709 ${composition[0].count} \u6B21\uFF0C\u6784\u6210\u4E86\u8FD9\u4E2A\u4ED3\u5E93\u6700\u7A33\u5B9A\u7684\u5E95\u8272\u3002`
    });
  }
  observations.push({
    id: "prime-time",
    tone: "signal",
    title: "\u5E38\u9A7B\u65F6\u6BB5",
    value: `${rhythms.peakWeekdayLabel} ${String(rhythms.peakHour).padStart(2, "0")} \u65F6`,
    body: `\u6309\u4F5C\u8005\u672C\u5730\u65F6\u95F4\u7EDF\u8BA1\uFF0C${rhythms.peakWeekdayLabel} ${String(rhythms.peakHour).padStart(2, "0")}:00 \u8FD9\u4E00\u683C\u6700\u5E38\u4EAE\u8D77\uFF0C\u5171\u6536\u5230 ${rhythms.peakHourCommits} \u6B21\u63D0\u4EA4\u3002`
  });
  if (couplings[0]) {
    const [a, b] = couplings[0].files;
    observations.push({
      id: "co-change",
      tone: "delight",
      title: "\u56FA\u5B9A\u642D\u6863",
      value: `\u540C\u6846 ${couplings[0].together} \u6B21`,
      body: `${shortPath(a)} \u4E0E ${shortPath(b)} \u7ECF\u5E38\u4E00\u8D77\u88AB\u6539\u52A8\uFF0C\u7EA6\u5360\u4E24\u8005\u4E2D\u8F83\u5C11\u89E6\u78B0\u6B21\u6570\u7684 ${pct2(couplings[0].score)}\u3002`
    });
  } else if (hotspots[0]) {
    const hot = hotspots[0];
    observations.push({
      id: "hotspot",
      tone: "signal",
      title: "\u6700\u5FD9\u7684\u89D2\u843D",
      value: `${hot.touches} \u6B21\u89E6\u78B0`,
      body: `${shortPath(hot.path)} \u662F\u6539\u52A8\u6700\u5BC6\u96C6\u7684\u6587\u4EF6\uFF1A\u5171\u5199\u5165 ${hot.insertions.toLocaleString("en-US")} \u884C\u3001\u5220\u53BB ${hot.deletions.toLocaleString("en-US")} \u884C\u3002`
    });
  } else if (insertions + deletions > 0) {
    observations.push({
      id: "churn",
      tone: "signal",
      title: "\u589E\u5220\u4E4B\u95F4",
      value: `+${insertions.toLocaleString("en-US")} / -${deletions.toLocaleString("en-US")}`,
      body: `${commitsAnalyzed} \u6B21\u63D0\u4EA4\u4E00\u5171\u5199\u4E0B ${insertions.toLocaleString("en-US")} \u884C\uFF0C\u4E5F\u5220\u53BB ${deletions.toLocaleString("en-US")} \u884C\u3002`
    });
  } else {
    observations.push({
      id: "quiet-archive",
      tone: "signal",
      title: "\u5C1A\u5F85\u843D\u7B14",
      value: `${commitsAnalyzed} \u6B21\u63D0\u4EA4`,
      body: `${repo.name} \u7684\u80F6\u7247\u624D\u521A\u521A\u88C5\u597D\uFF0C\u66F4\u591A\u753B\u9762\u8981\u7B49\u4E0B\u4E00\u6B21\u63D0\u4EA4\u3002`
    });
  }
  return observations;
}
function shortPath(path) {
  const segments = path.split("/");
  if (path.length <= 36 || segments.length <= 2) return path;
  return `\u2026/${segments.slice(-2).join("/")}`;
}
function pct2(fraction) {
  return `${Math.round(fraction * 100)}%`;
}

// src/core/assets.ts
import { readFile } from "fs/promises";
import { fileURLToPath } from "url";
import { dirname, join as join2 } from "path";
async function loadReportAssets(baseDirectory) {
  const here = baseDirectory ?? dirname(fileURLToPath(import.meta.url));
  const candidates = [join2(here, "report"), join2(here, "..", "report"), join2(here, "..", "..", "dist", "report")];
  for (const dir of candidates) {
    try {
      const [script, styles] = await Promise.all([
        readFile(join2(dir, "report.js"), "utf8"),
        readFile(join2(dir, "report.css"), "utf8")
      ]);
      if (!script.trim() || !styles.trim()) continue;
      return { script, styles };
    } catch {
    }
  }
  throw new RepoRadioError("BUILD_MISSING", "\u6CA1\u6709\u627E\u5230\u62A5\u544A\u754C\u9762\u8D44\u6E90\uFF08dist/report/report.js \u4E0E report.css\uFF09\u3002", {
    hint: "\u5982\u679C\u4F60\u4ECE\u6E90\u7801\u8FD0\u884C\uFF0C\u8BF7\u5148\u6267\u884C pnpm build\uFF1B\u5982\u679C\u901A\u8FC7 npm \u5B89\u88C5\uFF0C\u8BF7\u91CD\u65B0\u5B89\u88C5\u5B8C\u6574\u5305\u3002"
  });
}

// src/core/markdown.ts
function renderTranscriptMarkdown(report) {
  const { repo, narrative, cast, composition, hotspots, couplings, languages, rhythms } = report;
  const lines = [];
  lines.push(`# ${narrative.title}`, "");
  lines.push(`> ${narrative.logline}`, "");
  lines.push(
    `- \u4E3B\u89D2\uFF1A${repo.name}${repo.source ? `\uFF08[\u539F\u59CB\u4ED3\u5E93](${repo.source})\uFF09` : ""}`,
    `- \u65F6\u95F4\uFF1A${repo.firstDateLabel} \u81F3 ${repo.lastDateLabel}\uFF08${repo.ageLabel}\uFF09`,
    `- \u6570\u636E\uFF1A${repo.commitsAnalyzed.toLocaleString("en-US")} \u6B21\u63D0\u4EA4 \xB7 ${cast.totalAuthors.toLocaleString("en-US")} \u4F4D\u4F5C\u8005 \xB7 +${repo.insertions.toLocaleString("en-US")} / -${repo.deletions.toLocaleString("en-US")} \u884C`,
    `- \u7C7B\u578B\uFF1A${narrative.genre} \xB7 \u65C1\u767D\u7EA6 ${narrative.runtimeLabel.replace(/^约\s*/, "")}`
  );
  if (repo.truncated) {
    lines.push(`- \u8BF4\u660E\uFF1A\u53EA\u626B\u63CF\u4E86\u6700\u8FD1 ${repo.commitsAnalyzed.toLocaleString("en-US")} \u6B21\u63D0\u4EA4\uFF08\u4ED3\u5E93\u5171 ${repo.totalCommits.toLocaleString("en-US")} \u6B21\uFF09`);
  }
  lines.push("", "---", "");
  for (const chapter of narrative.chapters) {
    const prefix = chapter.id === "opening" ? "\u7247\u5934" : chapter.id === "epilogue" ? "\u7EC8\u5E55" : chapter.label;
    lines.push(`## ${prefix} \xB7 ${chapter.title}`, "", ...chapter.sentences.map((sentence) => `${sentence}
`), "---", "");
  }
  lines.push("## \u6570\u636E\u9644\u5F55", "");
  lines.push("### \u503C\u673A\u540D\u5355", "");
  for (const author of cast.top.slice(0, 8)) {
    lines.push(`- ${author.name}\uFF1A${author.commits.toLocaleString("en-US")} \u6B21\u63D0\u4EA4\uFF08${Math.round(author.share * 100)}%\uFF09`);
  }
  lines.push("", "### \u5267\u60C5\u6784\u6210", "");
  for (const item of composition) {
    lines.push(`- ${item.label}\uFF1A${item.count.toLocaleString("en-US")} \u6B21\uFF08${Math.round(item.share * 100)}%\uFF09`);
  }
  if (languages.length > 0) {
    lines.push("", "### \u4EE3\u7801\u5730\u8C8C", "");
    for (const lang of languages) {
      if (lang.bytes > 0) lines.push(`- ${lang.name}\uFF1A${formatBytes(lang.bytes)}\uFF08${Math.round(lang.share * 100)}%\uFF09`);
    }
  }
  if (hotspots.length > 0) {
    lines.push("", "### \u6539\u52A8\u70ED\u533A", "");
    hotspots.forEach((hot, index) => {
      lines.push(`${index + 1}. \`${hot.path}\`\uFF1A${hot.touches} \u6B21\u89E6\u78B0\uFF0C+${hot.insertions.toLocaleString("en-US")} / -${hot.deletions.toLocaleString("en-US")}`);
    });
  }
  if (couplings.length > 0) {
    lines.push("", "### \u540C\u6846\u642D\u6863", "");
    for (const pair of couplings) {
      lines.push(`- \`${pair.files[0]}\` \u4E0E \`${pair.files[1]}\`\uFF1A\u540C\u6846 ${pair.together} \u6B21\uFF08${Math.round(pair.score * 100)}%\uFF09`);
    }
  }
  const peakWeekday = rhythms.peakWeekdayLabel;
  lines.push("", `\u9AD8\u9891\u65F6\u6BB5\uFF1A${peakWeekday} ${String(rhythms.peakHour).padStart(2, "0")}:00\uFF08\u4F5C\u8005\u672C\u5730\u65F6\u95F4\uFF0C${rhythms.peakHourCommits} \u6B21\u63D0\u4EA4\uFF09`, "");
  lines.push(`---`, "", `\u7531 [RepoRadio](https://github.com/PuerJJJ/reporadio) v${report.generator.version} \u672C\u5730\u751F\u6210 \xB7 \u6CA1\u6709\u8054\u7F51\uFF0C\u6CA1\u6709\u8C03\u7528\u6A21\u578B\uFF0C\u6240\u6709\u53E5\u5B50\u5747\u7531\u63D0\u4EA4\u6570\u636E\u526A\u8F91\u800C\u6210\u3002`, "");
  return lines.join("\n");
}
function renderSummaryMarkdown(report) {
  const { repo, narrative, cast, composition, languages } = report;
  const topType = composition[0];
  const topLang = languages.find((item) => item.bytes > 0);
  const lines = [];
  lines.push(`\u3010RepoRadio \u4ED3\u5E93\u7535\u53F0\u3011${narrative.title}`);
  lines.push(narrative.logline);
  lines.push(
    `${repo.firstDateLabel} \u5F00\u53F0 \xB7 ${repo.commitsAnalyzed.toLocaleString("en-US")} \u6B21\u63D0\u4EA4 \xB7 ${cast.totalAuthors} \u4F4D\u4F5C\u8005 \xB7 ${topLang ? `${topLang.name} \u4E3B\u8272` : narrative.genre}${topType ? ` \xB7 ${topType.label}\u6700\u591A` : ""}`
  );
  lines.push(narrative.chapters.map((chapter) => `${chapter.number}\u300A${chapter.title}\u300B`).join(" / "));
  if (repo.source) lines.push(`\u539F\u59CB\u4ED3\u5E93\uFF1A${repo.source}`);
  lines.push(`\u7531 RepoRadio v${report.generator.version} \u672C\u5730\u751F\u6210\uFF0C\u96F6 API Key\u3002`);
  return lines.join("\n");
}
function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// src/core/html.ts
function serializeForInlineScript(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}
function renderReportHtml(report, assets) {
  const { repo, narrative, cast, languages, composition, hotspots, rhythms } = report;
  const title = `${repo.name} \xB7 RepoRadio \u4ED3\u5E93\u7535\u53F0`;
  const description = narrative.logline.replace(/"/g, "&quot;");
  const safeStyles = assets.styles.replace(/<\/style/gi, "<\\/style");
  const safeScript = assets.script.replace(/<\/script/gi, "<\\/script");
  const payload = {
    report,
    summaryMarkdown: renderSummaryMarkdown(report),
    transcriptMarkdown: renderTranscriptMarkdown(report)
  };
  const json = serializeForInlineScript(payload);
  const noscript = buildNoScript(report);
  return `<!doctype html>
<html lang="zh-CN" data-theme="paper">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="generator" content="RepoRadio v${report.generator.version}">
<meta name="description" content="${description}">
<meta name="theme-color" content="#f1e8d8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src blob: data:; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>${escapeHtml(title)}</title>
<style>${safeStyles}</style>
</head>
<body>
<div id="root">${noscript}</div>
<script id="reporadio-data" type="application/json">${json}</script>
<script>${safeScript}</script>
</body>
</html>
`;
}
function buildNoScript(report) {
  const { repo, narrative } = report;
  const chapters = narrative.chapters.map(
    (chapter) => `<section><h2>${escapeHtml(chapter.number)} \xB7 ${escapeHtml(chapter.title)}</h2>${chapter.sentences.map((sentence) => `<p>${escapeHtml(sentence)}</p>`).join("")}</section>`
  ).join("");
  return `<main class="noscript"><p>RepoRadio \xB7 \u4ED3\u5E93\u7535\u53F0</p><h1>${escapeHtml(narrative.title)}</h1><p>${escapeHtml(
    narrative.logline
  )}</p><p>${repo.commitsAnalyzed.toLocaleString("en-US")} \u6B21\u63D0\u4EA4\uFF0C${repo.totalCommits.toLocaleString("en-US")} \u6B21\u63D0\u4EA4\u603B\u91CF\u3002</p>${chapters}<p>\u5F00\u542F JavaScript \u540E\u53EF\u4EE5\u6536\u542C\u65C1\u767D\u3001\u67E5\u770B\u4E92\u52A8\u56FE\u8868\u5E76\u751F\u6210\u6D77\u62A5\u3002</p></main>`;
}
function escapeHtml(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export {
  RepoRadioError,
  resolveRepository,
  readRepository,
  buildNarrative,
  VERSION,
  analyzeRepository,
  analyzeRawRepo,
  classifyCommit,
  loadReportAssets,
  renderTranscriptMarkdown,
  renderSummaryMarkdown,
  serializeForInlineScript,
  renderReportHtml
};
