import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export interface FixtureCommit {
  path: string;
  content: string;
  message: string;
  author?: string;
  email?: string;
  date: string;
}

export const tempDirs: string[] = [];

export function makeTempDir(prefix = "reporadio-test-"): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

export function cleanupTempDirs(): void {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function runGit(cwd: string, args: string[], env: Record<string, string> = {}): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_TERMINAL_PROMPT: "0",
      ...env,
    },
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

export function initFixtureRepo(dir = makeTempDir(), branch = "main"): string {
  runGit(dir, ["init", "-q", "-b", branch]);
  runGit(dir, ["config", "user.name", "Fixture Bot"]);
  runGit(dir, ["config", "user.email", "fixture@example.com"]);
  runGit(dir, ["config", "commit.gpgsign", "false"]);
  runGit(dir, ["config", "core.autocrlf", "false"]);
  return dir;
}

export function commitFile(repo: string, commit: FixtureCommit): string {
  const fullPath = join(repo, commit.path);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, commit.content, "utf8");
  runGit(repo, ["add", "--", commit.path]);
  return runCommit(repo, commit, []);
}

export function commitFiles(repo: string, files: Array<{ path: string; content: string }>, commit: Omit<FixtureCommit, "path" | "content">): string {
  for (const file of files) {
    const fullPath = join(repo, file.path);
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, file.content, "utf8");
    runGit(repo, ["add", "--", file.path]);
  }
  return runCommit(repo, { ...commit, path: "", content: "" }, []);
}

function runCommit(repo: string, commit: FixtureCommit, extraArgs: string[]): string {
  const author = commit.author ?? "Alice";
  const email = commit.email ?? `${author.toLowerCase()}@example.com`;
  runGit(repo, ["commit", "-q", "-m", commit.message, ...extraArgs], {
    GIT_AUTHOR_NAME: author,
    GIT_AUTHOR_EMAIL: email,
    GIT_AUTHOR_DATE: commit.date,
    GIT_COMMITTER_NAME: author,
    GIT_COMMITTER_EMAIL: email,
    GIT_COMMITTER_DATE: commit.date,
  });
  return runGit(repo, ["rev-parse", "HEAD"]);
}

export interface DemoFixture {
  repo: string;
  commits: string[];
}

/** Deterministic seven-commit, three-author, multi-language fixture. */
export function makeDemoFixture(): DemoFixture {
  const repo = initFixtureRepo(makeTempDir(), "main");
  const commits: string[] = [];
  commits.push(
    commitFile(repo, {
      path: "README.md",
      content: "# Signal Garden\n\nA tiny fixture for RepoRadio.\n",
      message: "feat: initial scaffold",
      author: "Alice",
      date: "2026-01-05T09:00:00+08:00",
    }),
  );
  commits.push(
    commitFiles(
      repo,
      [
        { path: "src/index.ts", content: "export function greet(name: string): string {\n  return `hello ${name}`;\n}\n" },
        { path: "src/util.ts", content: "export function trim(value: string): string {\n  return value.trim();\n}\n" },
        { path: "package.json", content: '{\n  "name": "signal-garden",\n  "version": "0.1.0"\n}\n' },
      ],
      { message: "feat(core): add entry point", author: "Bob", date: "2026-01-05T10:00:00+08:00" },
    ),
  );
  commits.push(
    commitFile(repo, {
      path: "src/index.ts",
      content: "import { trim } from './util';\n\nexport function greet(name: string): string {\n  const clean = trim(name);\n  return `hello ${clean || 'world'}`;\n}\n",
      message: "fix(core): handle empty input",
      author: "Alice",
      date: "2026-01-06T11:30:00+08:00",
    }),
  );
  commits.push(
    commitFile(repo, {
      path: "tests/index.test.ts",
      content: "import { greet } from '../src/index';\n\nif (greet('') !== 'hello world') throw new Error('broken');\n",
      message: "test: cover empty input",
      author: "Bob",
      date: "2026-01-10T14:00:00+08:00",
    }),
  );
  // Also touch util and package.json so the co-change pair is unambiguous.
  commits.push(
    commitFiles(
      repo,
      [
        { path: "src/util.ts", content: "export function trim(value: string): string {\n  return value == null ? '' : value.trim();\n}\n" },
        { path: "README.md", content: "# Signal Garden\n\nA tiny fixture for RepoRadio.\n\n## Install\n\nRun it locally.\n" },
        { path: "docs/guide.md", content: "# Guide\n\nStart with the README.\n" },
      ],
      { message: "docs: explain installation", author: "Alice", date: "2026-01-12T16:15:00+08:00" },
    ),
  );
  commits.push(
    commitFiles(
      repo,
      [
        { path: "style.css", content: "body {\n  color: #222;\n  background: #f5efe2;\n}\n" },
        { path: "src/index.ts", content: "import { trim } from './util';\n\nexport function greet(name: string): string {\n  const clean = trim(name);\n  return `hello ${clean || 'world'}`;\n}\n\nexport const theme = 'paper';\n" },
      ],
      { message: "feat(ui): add night styles", author: "Charlie", date: "2026-02-01T20:45:00+08:00" },
    ),
  );
  commits.push(
    commitFiles(
      repo,
      [
        { path: "src/index.ts", content: "import { trim } from './util';\n\nexport function greet(name: string): string {\n  const clean = trim(name);\n  return `hello ${clean || 'world'}`;\n}\n\nexport const theme = 'paper';\nexport const version = 1;\n" },
        { path: "src/util.ts", content: "export function trim(value: string): string {\n  if (value == null) return '';\n  return value.trim();\n}\nexport const utilVersion = 1;\n" },
      ],
      { message: "refactor(core): extract helper", author: "Alice", date: "2026-03-05T09:35:00+08:00" },
    ),
  );
  return { repo, commits };
}
