#!/usr/bin/env node
/**
 * End-to-end verification with real Chromium:
 *  - builds a tiny Git fixture, runs the CLI, opens the offline HTML
 *  - drives the narrator with a fake SpeechSynthesis engine and checks UI state
 *  - verifies chart switching, copy, drawer, theme, poster PNG, mobile overflow
 *  - serves site/dist and checks the landing page (tabs, copy, real audio, images)
 *
 * Run `pnpm build:all` first. Requires `pnpm exec playwright install chromium`.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, createReadStream } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const bin = join(root, "bin", "reporadio.mjs");
const tmp = mkdtempSync(join(tmpdir(), "reporadio-e2e-"));
let browser;
let server;

function git(cwd, args, env = {}) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0", ...env },
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function makeFixture() {
  const repo = join(tmp, "signal-garden");
  mkdirSync(repo, { recursive: true });
  git(repo, ["init", "-q", "-b", "main"]);
  git(repo, ["config", "user.name", "Fixture"]);
  git(repo, ["config", "user.email", "fixture@example.com"]);
  git(repo, ["config", "commit.gpgsign", "false"]);
  const commit = (file, content, message, author, date) => {
    const full = join(repo, file);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content, "utf8");
    git(repo, ["add", "--", file]);
    git(repo, ["commit", "-q", "-m", message], {
      GIT_AUTHOR_NAME: author,
      GIT_AUTHOR_EMAIL: `${author.toLowerCase()}@example.com`,
      GIT_AUTHOR_DATE: date,
      GIT_COMMITTER_NAME: author,
      GIT_COMMITTER_EMAIL: `${author.toLowerCase()}@example.com`,
      GIT_COMMITTER_DATE: date,
    });
  };
  // Jan 1 owns the churn peak; Jan 8 owns the commit-count peak (7-day span → daily buckets).
  commit("src/engine.ts", Array.from({ length: 30 }, (_, i) => `export const signal${i} = ${i};`).join("\n") + "\n", "feat(core): seed the signal engine", "Alice", "2026-01-01T09:00:00+08:00");
  commit("README.md", "# Signal Garden\n", "docs: add readme", "Alice", "2026-01-01T15:00:00+08:00");
  commit("src/voice.ts", "export const voice = 'warm';\n", "feat(voice): add warm voice", "Bob", "2026-01-08T10:00:00+08:00");
  commit("src/voice.ts", "export const voice = 'warm';\nexport const rate = 1.04;\n", "fix(voice): tune rate", "Carol", "2026-01-08T11:00:00+08:00");
  commit("tests/voice.test.ts", "export const tests = true;\n", "test: cover voice settings", "Dave", "2026-01-08T12:00:00+08:00");
  return repo;
}

const speechStub = () => {
  window.__copied = "";
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: async (text) => { window.__copied = text; } },
  });
  class FakeUtterance {
    constructor(text) { this.text = text; this.lang = ""; this.rate = 1; this.pitch = 1; this.volume = 1; }
  }
  const fake = {
    paused: false, speaking: false, _timer: null, __spoken: [],
    getVoices() { return [{ name: "测试中文", lang: "zh-CN", voiceURI: "test-zh", localService: true, default: true }]; },
    addEventListener() {}, removeEventListener() {},
    cancel() { clearTimeout(this._timer); this.paused = false; this.speaking = false; window.__lastUtterance = null; },
    pause() { this.paused = true; },
    resume() { this.paused = false; },
    speak(utterance) {
      window.__speakCount = (window.__speakCount || 0) + 1;
      window.__lastUtterance = utterance;
      this.speaking = true;
      this._timer = setTimeout(() => { utterance.onstart?.({}); (window.__spoken ||= []).push(utterance.text); }, 25);
    },
  };
  Object.defineProperty(window, "speechSynthesis", { value: fake, configurable: true });
  Object.defineProperty(window, "SpeechSynthesisUtterance", { value: FakeUtterance, configurable: true });
};

async function verifyReport(context) {
  const repo = makeFixture();
  const reportPath = join(tmp, "signal-report.html");
  execFileSync(process.execPath, [bin, repo, "--title", "E2E Signal", "--source", "https://example.com/signal-garden", "-o", reportPath, "--quiet"], {
    cwd: root,
    stdio: "pipe",
  });
  const html = readFileSync(reportPath, "utf8");
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /default-src 'none'/);

  const page = await context.newPage();
  await page.addInitScript(speechStub);
  const errors = [];
  const external = [];
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", (error) => errors.push(`PAGE ${error.message}`));
  page.on("request", (request) => { if (/^https?:/i.test(request.url())) external.push(request.url()); });

  await page.goto(pathToFileURL(reportPath).href, { waitUntil: "load" });
  await page.waitForSelector(".hero-title");
  assert.match(await page.locator(".hero-title").innerText(), /E2E Signal/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "desktop report overflows horizontally");

  // Narrator: play → highlight first sentence → pause → resume → next sentence → next chapter.
  await page.locator(".hero-play").click();
  await page.waitForTimeout(260);
  assert.equal(await page.locator(".player-state").innerText(), "正在播出");
  assert.equal(await page.locator(".chapter-opening .sentence.is-speaking").count(), 1);
  await page.locator(".player-play").click();
  assert.equal(await page.locator(".player-state").innerText(), "已暂停");
  assert.equal(await page.locator(".player-play").getAttribute("aria-label"), "继续朗读");
  await page.locator(".player-play").click();
  assert.equal(await page.locator(".player-state").innerText(), "正在播出");
  const spokenBefore = await page.evaluate(() => window.__speakCount || 0);
  await page.evaluate(() => window.__lastUtterance.onend());
  await page.waitForTimeout(160);
  assert.ok((await page.evaluate(() => window.__speakCount || 0)) > spokenBefore, "sentence did not advance");
  await page.locator('.player-step[aria-label="下一幕"]').click();
  await page.waitForTimeout(180);
  assert.match(await page.locator(".player-chapter").innerText(), /时间的形状/);
  assert.equal(await page.locator(".chapter-rhythm .sentence.is-speaking").count(), 1);

  // Chart metric changes both toggle state and default readout.
  const commitsReadout = await page.locator(".chart-readout").innerText();
  assert.match(commitsReadout, /2026年1月8日/);
  await page.locator(".chart-toggle button", { hasText: "改动行数" }).click();
  assert.equal(await page.locator('.chart-toggle button[aria-pressed="true"]').innerText(), "改动行数");
  assert.match(await page.locator(".chart-readout").innerText(), /2026年1月1日/);

  // Copy summary via the stubbed clipboard.
  await page.locator('.header-action[aria-label="复制本片摘要"]').click();
  await page.waitForTimeout(120);
  assert.match(await page.locator(".toast").innerText(), /摘要已复制/);
  assert.match(await page.evaluate(() => window.__copied), /RepoRadio 仓库电台/);

  // Transcript drawer: opens, is labelled, closes with Escape.
  await page.locator(".player-script").click();
  await page.waitForSelector(".drawer");
  assert.equal(await page.locator("#drawer-title").innerText(), "完整文字稿");
  assert.ok((await page.locator(".drawer-sentence").count()) >= 15);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(100);
  assert.equal(await page.locator(".drawer").count(), 0);

  // Theme toggle persists to localStorage.
  await page.locator(".theme-toggle").click();
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "night");
  assert.equal(await page.evaluate(() => localStorage.getItem("reporadio-theme")), "night");

  // Poster export is a real 1080 × 1350 PNG.
  const posterWait = page.waitForEvent("download");
  await page.locator('.header-action[aria-label="保存海报为 PNG"]').click();
  const poster = await posterWait;
  const posterPath = join(tmp, "poster.png");
  await poster.saveAs(posterPath);
  const png = readFileSync(posterPath);
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], "poster is not a PNG");
  assert.equal(png.readUInt32BE(16), 1080);
  assert.equal(png.readUInt32BE(20), 1350);

  // Mobile has no horizontal overflow.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "mobile report overflows horizontally");

  assert.deepEqual(errors, [], `report console errors: ${errors.join(" | ")}`);
  assert.deepEqual(external, [], `report requested external resources: ${external.join(" | ")}`);
  await page.close();
  console.log("  report: narrator, charts, copy, drawer, theme, poster, offline + mobile checks passed");
}

function contentType(path) {
  return {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".svg": "image/svg+xml",
    ".mp3": "audio/mpeg",
    ".woff2": "font/woff2",
  }[extname(path).toLowerCase()] || "application/octet-stream";
}

function startSiteServer(directory) {
  return new Promise((resolvePromise) => {
    const srv = createServer((request, response) => {
      try {
        const pathname = decodeURIComponent(new URL(request.url || "/", "http://localhost").pathname);
        const relativePath = pathname === "/" ? "index.html" : pathname.endsWith("/") ? `${pathname.slice(1)}index.html` : pathname.slice(1);
        const filePath = resolve(directory, relativePath);
        if (filePath !== directory && !filePath.startsWith(directory + sep)) {
          response.writeHead(403).end("forbidden");
          return;
        }
        if (!existsSync(filePath) || !statSync(filePath).isFile()) {
          response.writeHead(404).end("not found");
          return;
        }
        const stat = statSync(filePath);
        const headers = { "Content-Type": contentType(filePath), "Accept-Ranges": "bytes", "Cache-Control": "no-store" };
        const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range || "");
        if (range) {
          const start = range[1] ? Number(range[1]) : 0;
          const end = range[2] ? Math.min(Number(range[2]), stat.size - 1) : stat.size - 1;
          response.writeHead(206, { ...headers, "Content-Range": `bytes ${start}-${end}/${stat.size}`, "Content-Length": end - start + 1 });
          if (request.method === "HEAD") response.end();
          else createReadStream(filePath, { start, end }).pipe(response);
        } else {
          response.writeHead(200, { ...headers, "Content-Length": stat.size });
          if (request.method === "HEAD") response.end();
          else createReadStream(filePath).pipe(response);
        }
      } catch {
        response.writeHead(500).end("error");
      }
    });
    srv.listen(0, "127.0.0.1", () => {
      server = srv;
      resolvePromise(`http://127.0.0.1:${srv.address().port}/`);
    });
  });
}

async function verifySite(context) {
  const dist = join(root, "site", "dist");
  assert.ok(existsSync(join(dist, "index.html")), "site/dist is missing — run pnpm build:site first");
  const origin = await startSiteServer(dist);

  const page = await context.newPage();
  await page.addInitScript(() => {
    window.__copied = "";
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text) => { window.__copied = text; } } });
  });
  const errors = [];
  const external = [];
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", (error) => errors.push(`PAGE ${error.message}`));
  page.on("request", (request) => { if (/^https?:/i.test(request.url()) && !request.url().startsWith(origin)) external.push(request.url()); });

  await page.goto(origin, { waitUntil: "networkidle" });
  await page.waitForSelector(".hero-title");
  assert.match(await page.title(), /RepoRadio/);
  assert.match(await page.locator(".hero-title").innerText(), /有声传记/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "desktop landing overflows horizontally");

  // Copy the install command.
  await page.locator(".hero-copy .copy-button").click();
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => window.__copied), "npx github:PuerJJJ/reporadio .");
  assert.match(await page.locator(".hero-copy .copy-button").innerText(), /已复制/);

  // Chapter tabs: click, then keyboard navigation.
  await page.locator("#how").scrollIntoViewIfNeeded();
  assert.equal(await page.locator("#tab-opening").getAttribute("aria-selected"), "true");
  await page.locator("#tab-rhythm").click();
  assert.equal(await page.locator(".preview-title").innerText(), "时间的形状");
  await page.locator("#tab-rhythm").press("ArrowDown");
  assert.equal(await page.locator("#tab-cast").getAttribute("aria-selected"), "true");
  assert.equal(await page.locator(".preview-title").innerText(), "值机名单");
  assert.equal(await page.evaluate(() => document.activeElement?.id), "tab-cast");

  // The hero trailer is real, local audio.
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.locator(".trailer-play").click();
  await page.waitForFunction(() => {
    const audio = document.querySelector("audio");
    return audio && audio.currentTime > 0.05 && !audio.paused;
  }, undefined, { timeout: 8000 });
  assert.equal(await page.locator(".trailer-play").getAttribute("aria-label"), "暂停预告片");
  assert.equal(await page.locator(".trailer-wave").evaluate((node) => node.classList.contains("is-playing")), true);
  await page.locator(".trailer-play").click();
  await page.waitForFunction(() => document.querySelector("audio")?.paused === true);

  // Real generated artifacts load.
  await page.locator("#artifacts").scrollIntoViewIfNeeded();
  await page.waitForFunction(() => [...document.querySelectorAll(".artifacts-visual img")].every((img) => img.complete && img.naturalWidth > 0), undefined, { timeout: 8000 });
  const imageWidths = await page.evaluate(() => [...document.querySelectorAll(".artifacts-visual img")].map((img) => img.naturalWidth));
  assert.deepEqual(imageWidths, [1080, 1440]);

  // Demo link is a real self-contained report with the Hono title.
  const demoPage = await context.newPage();
  await demoPage.goto(`${origin}demo/index.html`, { waitUntil: "load" });
  await demoPage.waitForSelector(".hero-title");
  assert.match(await demoPage.locator(".hero-title").innerText(), /Hono/);
  assert.equal(await demoPage.locator(".timeline-bar, .chart-bar").count() > 0, true);
  await demoPage.close();

  // Mobile landing has no horizontal overflow.
  const mobile = await context.newPage();
  await mobile.setViewportSize({ width: 390, height: 844 });
  await mobile.goto(origin, { waitUntil: "networkidle" });
  await mobile.waitForSelector(".hero-title");
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "mobile landing overflows horizontally");
  await mobile.close();

  assert.deepEqual(errors, [], `landing console errors: ${errors.join(" | ")}`);
  assert.deepEqual(external, [], `landing requested external resources: ${external.join(" | ")}`);
  await page.close();
  console.log("  landing: tabs, copy, real trailer audio, generated assets, demo link + mobile checks passed");
}

async function main() {
  if (!existsSync(join(root, "dist", "report", "report.js")) || !existsSync(join(root, "dist", "cli.js"))) {
    throw new Error("dist assets are missing — run pnpm build first");
  }
  try {
    browser = await chromium.launch({ headless: true });
  } catch (error) {
    throw new Error(`Chromium could not start. Run "pnpm exec playwright install chromium" once.\n${error.message}`);
  }
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  console.log("RepoRadio browser verification");
  await verifyReport(context);
  await verifySite(context);
  await context.close();
  console.log("All browser checks passed.");
}

try {
  await main();
} catch (error) {
  console.error(`\nBrowser verification failed:\n${error.stack || error.message || error}`);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => undefined);
  if (server) await new Promise((resolvePromise) => server.close(resolvePromise));
  rmSync(tmp, { recursive: true, force: true });
}
