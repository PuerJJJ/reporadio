import type { RepoReport } from "./types.js";

export function renderTranscriptMarkdown(report: RepoReport): string {
  const { repo, narrative, cast, composition, hotspots, couplings, languages, rhythms } = report;
  const lines: string[] = [];
  lines.push(`# ${narrative.title}`, "");
  lines.push(`> ${narrative.logline}`, "");
  lines.push(
    `- 主角：${repo.name}${repo.source ? `（[原始仓库](${repo.source})）` : ""}`,
    `- 时间：${repo.firstDateLabel} 至 ${repo.lastDateLabel}（${repo.ageLabel}）`,
    `- 数据：${repo.commitsAnalyzed.toLocaleString("en-US")} 次提交 · ${cast.totalAuthors.toLocaleString("en-US")} 位作者 · +${repo.insertions.toLocaleString("en-US")} / -${repo.deletions.toLocaleString("en-US")} 行`,
    `- 类型：${narrative.genre} · 旁白约 ${narrative.runtimeLabel.replace(/^约\s*/, "")}`,
  );
  if (repo.truncated) {
    lines.push(`- 说明：只扫描了最近 ${repo.commitsAnalyzed.toLocaleString("en-US")} 次提交（仓库共 ${repo.totalCommits.toLocaleString("en-US")} 次）`);
  }
  lines.push("", "---", "");
  for (const chapter of narrative.chapters) {
    const prefix = chapter.id === "opening" ? "片头" : chapter.id === "epilogue" ? "终幕" : chapter.label;
    lines.push(`## ${prefix} · ${chapter.title}`, "", ...chapter.sentences.map((sentence) => `${sentence}\n`), "---", "");
  }
  lines.push("## 数据附录", "");
  lines.push("### 值机名单", "");
  for (const author of cast.top.slice(0, 8)) {
    lines.push(`- ${author.name}：${author.commits.toLocaleString("en-US")} 次提交（${Math.round(author.share * 100)}%）`);
  }
  lines.push("", "### 剧情构成", "");
  for (const item of composition) {
    lines.push(`- ${item.label}：${item.count.toLocaleString("en-US")} 次（${Math.round(item.share * 100)}%）`);
  }
  if (languages.length > 0) {
    lines.push("", "### 代码地貌", "");
    for (const lang of languages) {
      if (lang.bytes > 0) lines.push(`- ${lang.name}：${formatBytes(lang.bytes)}（${Math.round(lang.share * 100)}%）`);
    }
  }
  if (hotspots.length > 0) {
    lines.push("", "### 改动热区", "");
    hotspots.forEach((hot, index) => {
      lines.push(`${index + 1}. \`${hot.path}\`：${hot.touches} 次触碰，+${hot.insertions.toLocaleString("en-US")} / -${hot.deletions.toLocaleString("en-US")}`);
    });
  }
  if (couplings.length > 0) {
    lines.push("", "### 同框搭档", "");
    for (const pair of couplings) {
      lines.push(`- \`${pair.files[0]}\` 与 \`${pair.files[1]}\`：同框 ${pair.together} 次（${Math.round(pair.score * 100)}%）`);
    }
  }
  const peakWeekday = rhythms.peakWeekdayLabel;
  lines.push("", `高频时段：${peakWeekday} ${String(rhythms.peakHour).padStart(2, "0")}:00（作者本地时间，${rhythms.peakHourCommits} 次提交）`, "");
  lines.push(`---`, "", `由 [RepoRadio](https://github.com/PuerJJJ/reporadio) v${report.generator.version} 本地生成 · 没有联网，没有调用模型，所有句子均由提交数据剪辑而成。`, "");
  return lines.join("\n");
}

export function renderSummaryMarkdown(report: RepoReport): string {
  const { repo, narrative, cast, composition, languages } = report;
  const topType = composition[0];
  const topLang = languages.find((item) => item.bytes > 0);
  const lines: string[] = [];
  lines.push(`【RepoRadio 仓库电台】${narrative.title}`);
  lines.push(narrative.logline);
  lines.push(
    `${repo.firstDateLabel} 开台 · ${repo.commitsAnalyzed.toLocaleString("en-US")} 次提交 · ${cast.totalAuthors} 位作者 · ${topLang ? `${topLang.name} 主色` : narrative.genre}${topType ? ` · ${topType.label}最多` : ""}`,
  );
  lines.push(narrative.chapters.map((chapter) => `${chapter.number}《${chapter.title}》`).join(" / "));
  if (repo.source) lines.push(`原始仓库：${repo.source}`);
  lines.push(`由 RepoRadio v${report.generator.version} 本地生成，零 API Key。`);
  return lines.join("\n");
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
