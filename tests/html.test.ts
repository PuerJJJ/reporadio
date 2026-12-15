import { afterAll, describe, expect, it } from "vitest";
import { analyzeRepository } from "../src/core/analyzer.js";
import { escapeHtml, renderReportHtml, serializeForInlineScript } from "../src/core/html.js";
import { cleanupTempDirs, makeDemoFixture } from "./helpers/repo.js";

afterAll(() => cleanupTempDirs());

const assets = {
  styles: "body{color:red}/* </style><script>bad()</script> */",
  script: 'window.fixture = "</script><script>bad()</script>";',
};

describe("offline HTML template", () => {
  it("embeds data, styles and the client bundle into one self-contained document", async () => {
    const { repo } = makeDemoFixture();
    const report = await analyzeRepository(repo, { title: "Signal Garden", source: "https://example.com/signal-garden" });
    const html = renderReportHtml(report, assets);

    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain('<html lang="zh-CN" data-theme="paper">');
    expect(html).toContain("Content-Security-Policy");
    expect(html).toContain("default-src 'none'");
    expect(html).toContain("connect-src 'none'");
    expect(html).toContain("font-src data:");
    expect(html).toContain('<div id="root">');
    expect(html).toContain('<script id="reporadio-data" type="application/json">');
    expect(html).toContain("window.fixture");
    expect(html).not.toContain("<link rel=\"stylesheet\"");
    expect(html).not.toContain("<script src=");
    // Closing tags inside embedded assets are defused.
    expect(html).not.toContain('window.fixture = "</script>');
    expect(html).not.toContain("/* </style><script>");
    expect(html).toContain("<\\/script>");
  });

  it("round-trips embedded report JSON and includes pre-rendered markdown", async () => {
    const { repo } = makeDemoFixture();
    const report = await analyzeRepository(repo, { title: "Signal Garden" });
    const html = renderReportHtml(report, assets);
    const match = /<script id="reporadio-data" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
    expect(match).not.toBeNull();
    const payload = JSON.parse(match![1]!);
    expect(payload.report.schemaVersion).toBe(1);
    expect(payload.report.repo.name).toBe("Signal Garden");
    expect(payload.report.narrative.chapters).toHaveLength(5);
    expect(payload.summaryMarkdown).toContain("Signal Garden");
    expect(payload.transcriptMarkdown).toContain("## 第二幕 · 值机名单");
  });

  it("includes readable no-script content and escapes HTML-sensitive titles", async () => {
    const { repo } = makeDemoFixture();
    const tricky = `</title><script>alert("x")</script> & friends`;
    const report = await analyzeRepository(repo, { title: tricky });
    const html = renderReportHtml(report, assets);
    const head = html.slice(0, html.indexOf("</head>"));
    expect(head).not.toContain('<script>alert("x")</script>');
    expect(head).toContain("&lt;/title&gt;");
    expect(html).toContain('class="noscript"');
    expect(html).toContain("开启 JavaScript 后可以收听旁白");
    // Raw closing script from the title must not exist inside the JSON block.
    const data = /<script id="reporadio-data" type="application\/json">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
    expect(data).not.toContain("</script>");
    expect(data).not.toContain("<script>alert");
    expect(JSON.parse(data).report.repo.name).toBe(tricky);
  });

  it("escapes standalone helpers correctly", () => {
    expect(escapeHtml(`<a href="x">'&`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;");
    expect(serializeForInlineScript({ text: "</script><!-- & \u2028\u2029" })).toBe(
      '{"text":"\\u003c/script\\u003e\\u003c!-- \\u0026 \\u2028\\u2029"}',
    );
  });
});
