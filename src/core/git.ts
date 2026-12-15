import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { RepoRadioError } from "./errors.js";
import type { RawCommit, RawFileChange, RawRepo, RawTag, RawTreeFile } from "./types.js";

const execFileAsync = promisify(execFile);
const MAX_BUFFER = 512 * 1024 * 1024;

interface GitOutput {
  stdout: string;
  stderr: string;
}

export interface ReadRepositoryOptions {
  /** 0 = unlimited. Defaults to 4000. */
  maxCommits?: number;
}

export interface ResolvedRepo {
  root: string;
  gitDir: string;
  branch: string | null;
  head: string;
  totalCommits: number;
  name: string;
}

export function isRemoteSource(input: string): boolean {
  return /^(https?:\/\/|ssh:\/\/|git:\/\/|git@[^:]+:)/i.test(input.trim());
}

async function git(cwd: string, args: string[], options: { allowFailure?: boolean; timeout?: number } = {}): Promise<GitOutput> {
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
        LC_ALL: "C",
      },
    });
    return { stdout, stderr };
  } catch (error) {
    const err = error as NodeJS.ErrnoException & { stdout?: string; stderr?: string; killed?: boolean; signal?: string };
    if (err.code === "ENOENT") {
      throw new RepoRadioError("GIT_NOT_FOUND", "没有找到 git 命令。", {
        hint: "请先安装 Git，并确认 git 在 PATH 中。",
      });
    }
    if (options.allowFailure) {
      return { stdout: err.stdout ?? "", stderr: err.stderr ?? "" };
    }
    const detail = sanitizeGitError(err.stderr || err.message || String(error));
    if (err.killed) {
      throw new RepoRadioError("GIT_FAILED", "git 命令执行超时。", { hint: detail });
    }
    throw new RepoRadioError("GIT_FAILED", `git 执行失败：${detail || "未知错误"}`, {
      hint: "确认目标是一个包含提交记录的 Git 仓库，然后重试。",
    });
  }
}

export async function resolveRepository(inputPath: string): Promise<ResolvedRepo> {
  const cwd = inputPath || ".";
  const inside = await git(cwd, ["rev-parse", "--is-inside-work-tree"], { allowFailure: true });
  const bare = await git(cwd, ["rev-parse", "--is-bare-repository"], { allowFailure: true });
  const isWorkTree = inside.stdout.trim() === "true";
  const isBare = bare.stdout.trim() === "true";
  if (!isWorkTree && !isBare) {
    throw new RepoRadioError("NOT_A_REPOSITORY", `“${inputPath || "."}”不是一个 Git 仓库。`, {
      hint: "请把路径指向 Git 仓库目录，或直接传入 Git 仓库 URL。",
    });
  }

  const rootResult = isWorkTree
    ? await git(cwd, ["rev-parse", "--show-toplevel"], { allowFailure: true })
    : await git(cwd, ["rev-parse", "--absolute-git-dir"], { allowFailure: true });
  const gitDirPath = await git(cwd, ["rev-parse", "--absolute-git-dir"], { allowFailure: true });
  const root = rootResult.stdout.trim() || cwd;
  const gitDir = gitDirPath.stdout.trim() || root;

  const headResult = await git(root, ["rev-parse", "HEAD"], { allowFailure: true });
  const head = headResult.stdout.trim();
  // On an unborn branch `git rev-parse HEAD` prints the literal "HEAD" to stdout while failing.
  if (!head || !/^[0-9a-f]{40,64}$/i.test(head)) {
    throw new RepoRadioError("EMPTY_REPOSITORY", "这个仓库还没有任何提交。", {
      hint: "完成第一次 git commit 之后，再来为它制作纪录片。",
    });
  }

  const branchResult = await git(root, ["symbolic-ref", "--quiet", "--short", "HEAD"], { allowFailure: true });
  const branch = branchResult.stdout.trim() || null;
  const countResult = await git(root, ["rev-list", "--count", "HEAD"]);
  const totalCommits = Number.parseInt(countResult.stdout.trim(), 10) || 0;
  const name = repositoryName(root, gitDir);

  return { root, gitDir, branch, head, totalCommits, name };
}

function repositoryName(root: string, gitDir: string): string {
  const base = basename(root).replace(/\.git$/i, "");
  if (base && base !== "." && base !== "/") return base;
  return basename(gitDir).replace(/\.git$/i, "") || "unnamed-repository";
}

export interface ClonedRepository {
  root: string;
  cleanup: () => Promise<void>;
}

/** Best-effort repository name from an HTTP(S) or SCP-style Git URL. */
export function repositoryNameFromRemote(remote: string): string {
  let cleaned: string;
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
  const name = cleaned
    .replace(/\.git$/i, "")
    .replace(/[\u0000-\u001f<>:"/\\|?*]/g, "-")
    .replace(/\s+/g, "-")
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 80);
  return name && name !== "." && name !== ".." ? name : "repo";
}

export async function cloneRemoteRepository(remote: string, timeoutMs = 300_000): Promise<ClonedRepository> {
  const tempRoot = await mkdtemp(join(tmpdir(), "reporadio-clone-"));
  const target = join(tempRoot, repositoryNameFromRemote(remote));
  try {
    await git(tempRoot, ["-c", "advice.detachedHead=false", "clone", "--quiet", "--", remote, target], {
      timeout: timeoutMs,
    });
  } catch (error) {
    await rm(tempRoot, { recursive: true, force: true }).catch(() => undefined);
    const message = error instanceof Error ? error.message : String(error);
    throw new RepoRadioError("CLONE_FAILED", `克隆远程仓库失败：${stripUrlCredentials(remote)}`, {
      hint: `${message} 请检查仓库地址、网络连接，或在本地先 git clone 后再传入目录。`,
    });
  }
  return {
    root: target,
    cleanup: async () => {
      await rm(tempRoot, { recursive: true, force: true }).catch(() => undefined);
    },
  };
}

export async function readRepository(root: string, options: ReadRepositoryOptions = {}): Promise<RawRepo> {
  const maxCommits = options.maxCommits ?? 4000;
  if (!Number.isInteger(maxCommits) || maxCommits < 0) {
    throw new RepoRadioError("INVALID_OPTION", "maxCommits 必须是大于等于 0 的整数。");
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
      "--format=%x1e%H%x1f%h%x1f%an%x1f%ae%x1f%aI%x1f%cI%x1f%P%x1f%s%x1f%b",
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
      "--format=%x1e%H",
    ]),
    git(resolved.root, ["-c", "core.quotepath=false", "ls-tree", "-r", "-l", "-z", "HEAD"]),
    git(resolved.root, [
      "for-each-ref",
      "--sort=-creatordate",
      "--count=12",
      "--format=%(refname:short)%09%(creatordate:iso-strict)",
      "refs/tags",
    ]).catch(() => ({ stdout: "", stderr: "" })),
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
    name: resolved.name,
  };
}

function cleanText(value: string): string {
  // Keep newlines and tabs in commit bodies, strip other control characters.
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ").trim();
}

export function parseCommitMetadata(stdout: string): RawCommit[] {
  const blocks = stdout.split("\x1e");
  const commits: RawCommit[] = [];
  for (const block of blocks) {
    if (!block.trim()) continue;
    const fields = block.split("\x1f");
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
      body: cleanText((fields.slice(8).join("\x1f") ?? "").replace(/\r\n/g, "\n")),
      changes: [],
      isMerge: parents.length > 1,
    });
  }
  return commits;
}

function cleanAuthorName(value: string): string {
  const cleaned = cleanText(value).replace(/\s+/g, " ");
  return cleaned || "匿名作者";
}

function normalizeNumstatPath(rawPath: string): string {
  let p = rawPath.trim();
  if (p.startsWith('"') && p.endsWith('"')) {
    // Git may quote unusual paths. Unescape the common C-style escapes.
    try {
      p = JSON.parse(p) as string;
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

export function parseNumstat(stdout: string): Map<string, RawFileChange[]> {
  const map = new Map<string, RawFileChange[]>();
  for (const block of stdout.split("\x1e")) {
    if (!block.trim()) continue;
    const lines = block.replace(/\r\n/g, "\n").split("\n");
    const sha = (lines[0] ?? "").trim();
    if (!/^[0-9a-f]{40,64}$/i.test(sha)) continue;
    const changes: RawFileChange[] = [];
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
        binary,
      });
    }
    map.set(sha, changes);
  }
  return map;
}

export function parseTree(stdout: string): RawTreeFile[] {
  const files: RawTreeFile[] = [];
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

export function parseTags(stdout: string): RawTag[] {
  const tags: RawTag[] = [];
  for (const line of stdout.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [name, date] = line.split("\t");
    if (!name) continue;
    tags.push({ name: cleanText(name), date: date?.trim() || null });
  }
  return tags;
}

function sanitizeGitError(input: string): string {
  return stripUrlCredentials(input)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500);
}

function stripUrlCredentials(value: string): string {
  return value.replace(/(https?:\/\/)[^/@\s]+@/gi, "$1***@");
}
