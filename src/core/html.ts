import { renderSummaryMarkdown, renderTranscriptMarkdown } from "./markdown.js";
import type { RepoReport } from "./types.js";

export interface ReportAssets {
  script: string;
  styles: string;
}

/** Serialize JSON so it can sit safely inside an inline <script>. */
export function serializeForInlineScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function renderReportHtml(report: RepoReport, assets: ReportAssets): string {
  const { repo, narrative, cast, languages, composition, hotspots, rhythms } = report;
  const title = `${repo.name} · RepoRadio 仓库电台`;
  const description = narrative.logline.replace(/"/g, "&quot;");
  const safeStyles = assets.styles.replace(/<\/style/gi, "<\\/style");
  const safeScript = assets.script.replace(/<\/script/gi, "<\\/script");
  const payload = {
    report,
    summaryMarkdown: renderSummaryMarkdown(report),
    transcriptMarkdown: renderTranscriptMarkdown(report),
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

function buildNoScript(report: RepoReport): string {
  const { repo, narrative } = report;
  const chapters = narrative.chapters
    .map(
      (chapter) =>
        `<section><h2>${escapeHtml(chapter.number)} · ${escapeHtml(chapter.title)}</h2>${chapter.sentences
          .map((sentence) => `<p>${escapeHtml(sentence)}</p>`)
          .join("")}</section>`,
    )
    .join("");
  return `<main class="noscript"><p>RepoRadio · 仓库电台</p><h1>${escapeHtml(narrative.title)}</h1><p>${escapeHtml(
    narrative.logline,
  )}</p><p>${repo.commitsAnalyzed.toLocaleString("en-US")} 次提交，${repo.totalCommits.toLocaleString("en-US")} 次提交总量。</p>${chapters}<p>开启 JavaScript 后可以收听旁白、查看互动图表并生成海报。</p></main>`;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
