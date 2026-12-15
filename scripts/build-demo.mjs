#!/usr/bin/env node
/**
 * Refresh the checked-in Hono sample from a local clone (or a Git URL).
 * Usage: node scripts/build-demo.mjs /path/to/hono
 */
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const bin = join(root, "bin", "reporadio.mjs");
const repo = process.argv[2] || process.env.REPORADIO_DEMO_REPO || "/tmp/reporadio-hono-sample";

if (!existsSync(join(root, "dist", "cli.js")) || !existsSync(join(root, "dist", "report", "report.js"))) {
  console.error("先运行 pnpm build 生成 CLI 和报告界面资源。");
  process.exit(1);
}
if (!existsSync(repo) && !/^(https?:\/\/|git@)/.test(repo)) {
  console.error(`找不到演示仓库：${repo}`);
  console.error("用法：node scripts/build-demo.mjs /path/to/honojs/hono");
  process.exit(1);
}

const title = "Hono";
const source = "https://github.com/honojs/hono";
const demoDir = join(root, "demo");
const sitePublicDemo = join(root, "site", "public", "demo");
mkdirSync(demoDir, { recursive: true });
mkdirSync(sitePublicDemo, { recursive: true });

const run = (args) =>
  execFileSync(process.execPath, [bin, ...args], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

console.log("→ 生成分析数据与文字稿");
const json = run([repo, "--json", "--title", title, "--source", source, "--max-commits", "4000"]);
const report = JSON.parse(json);
const script = run([repo, "--transcript", "--title", title, "--source", source, "--max-commits", "4000"]);
writeFileSync(join(demoDir, "hono-report.json"), `${JSON.stringify(report, null, 2)}\n`);
writeFileSync(join(demoDir, "hono-script.md"), script);
writeFileSync(join(root, "site", "src", "demo-report.json"), `${JSON.stringify(report, null, 2)}\n`);
copyFileSync(join(demoDir, "hono-report.json"), join(sitePublicDemo, "report.json"));

console.log("→ 打包单文件离线纪录片");
run([repo, "--title", title, "--source", source, "--max-commits", "4000", "-o", join(demoDir, "reporadio-demo.html"), "--quiet"]);
copyFileSync(join(demoDir, "reporadio-demo.html"), join(sitePublicDemo, "index.html"));

// The demo trailer and poster are generated separately (browser/audio tools) and
// live under docs/assets and site/public; this script never touches them.
const summary = {
  source,
  title,
  head: report.repo.head,
  headShort: report.repo.headShort,
  commits: report.repo.commitsAnalyzed,
  authors: report.cast.totalAuthors,
  firstDate: report.repo.firstDateLabel,
  lastDate: report.repo.lastDateLabel,
  generatedAt: report.generatedAt,
  runtime: report.narrative.runtimeLabel,
};
writeFileSync(join(demoDir, "source.json"), `${JSON.stringify(summary, null, 2)}\n`);
console.log(`完成：${report.repo.commitsAnalyzed.toLocaleString("en-US")} 次提交 · ${report.cast.totalAuthors} 位作者 · ${report.narrative.runtimeLabel}`);
