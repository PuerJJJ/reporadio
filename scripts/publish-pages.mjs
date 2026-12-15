#!/usr/bin/env node
/**
 * Publish the pre-staged site-dist/ folder (see pages:stage) to an orphan
 * gh-pages branch. GitHub Pages uses gh-pages / root as its branch source.
 * Generated artifact branch: each deploy is one fresh commit (force-pushed).
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const stage = join(root, "site-dist");
if (!existsSync(join(stage, "index.html"))) {
  console.error("site-dist/ is missing — run pnpm run pages:stage first.");
  process.exit(1);
}
const run = (cwd, args) => execFileSync("git", args, { cwd, stdio: "inherit" });
let remote = process.env.REPORADIO_PAGES_REMOTE;
if (!remote) {
  try {
    remote = execFileSync("git", ["remote", "get-url", "origin"], { cwd: root, encoding: "utf8" }).trim();
  } catch {
    remote = "https://github.com/PuerJJJ/reporadio.git";
  }
}
const work = mkdtempSync(join(tmpdir(), "reporadio-pages-"));
try {
  cpSync(stage, work, { recursive: true });
  writeFileSync(join(work, ".nojekyll"), "");
  run(work, ["init", "-q", "-b", "gh-pages"]);
  run(work, ["add", "-A"]);
  const message = `deploy: RepoRadio site ${new Date().toISOString().slice(0, 10)}`;
  run(work, ["-c", "user.name=RepoRadio Deploy", "-c", "user.email=noreply@users.noreply.github.com", "commit", "-q", "-m", message]);
  run(work, ["push", "--force", remote, "gh-pages"]);
  console.log("Published site-dist/ to gh-pages.");
} finally {
  rmSync(work, { recursive: true, force: true });
}
