import type { RepoReport } from "../core/types.js";
import { downloadBlob, fmt, safeFileName } from "./util.js";

const WIDTH = 1080;
const HEIGHT = 1350;

const PALETTE = {
  paper: "#f1e8d8",
  paperDeep: "#e7dbc7",
  ink: "#1c1b18",
  cream: "#f6efe1",
  soft: "#6d6458",
  accent: "#cb442c",
  gold: "#d5a047",
  line: "rgba(28, 27, 24, 0.22)",
  faint: "rgba(28, 27, 24, 0.08)",
  creamSoft: "rgba(246, 239, 225, 0.68)",
};

const SERIF = '"Songti SC", "STSong", "Noto Serif CJK SC", "Source Han Serif SC", "SimSun", Georgia, serif';
const SANS = '"Bricolage Grotesque Variable", "Bricolage Grotesque", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
const MONO = '"Geist Mono Variable", "SFMono-Regular", Menlo, monospace';

function setFont(ctx: CanvasRenderingContext2D, size: number, family: string, weight = 400): void {
  ctx.font = `${weight} ${size}px ${family}`;
}

function fitSingleLine(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, family: string, weight: number, sizes: number[]): number {
  for (const size of sizes) {
    setFont(ctx, size, family, weight);
    if (ctx.measureText(text).width <= maxWidth) return size;
  }
  return sizes[sizes.length - 1] ?? 48;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  const hasSpaces = /\s/.test(text);
  if (hasSpaces) {
    const words = text.split(/\s+/);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth || !current) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  } else {
    let current = "";
    for (const char of Array.from(text)) {
      const candidate = current + char;
      if (ctx.measureText(candidate).width <= maxWidth || !current) {
        current = candidate;
      } else {
        lines.push(current);
        current = char;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

/** Character-aware wrapping that works for CJK, Latin and mixed repository names. */
function wrapMixed(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let current = "";
  const tokens = text.match(/[A-Za-z0-9_+.#-]+|\s+|[\s\S]/gu) ?? [];
  for (const token of tokens) {
    const candidate = current + token;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
      continue;
    }
    if (/^\s+$/.test(token)) {
      lines.push(current.trimEnd());
      current = "";
      continue;
    }
    if (ctx.measureText(token).width > maxWidth) {
      for (const char of Array.from(token)) {
        if (ctx.measureText(current + char).width <= maxWidth || !current) {
          current += char;
        } else {
          lines.push(current);
          current = char;
        }
      }
    } else {
      lines.push(current.trimEnd());
      current = token;
    }
  }
  if (current.trim()) lines.push(current.trimEnd());
  return lines.length ? lines : [""];
}

function fitTitle(ctx: CanvasRenderingContext2D, name: string, maxWidth: number): { size: number; lines: string[] } {
  // Prefer one dramatic line; only wrap when the name genuinely needs it.
  for (const size of [132, 118, 104, 92, 80, 70, 62, 56, 50, 44]) {
    setFont(ctx, size, SERIF, 900);
    if (ctx.measureText(name).width <= maxWidth) return { size, lines: [name] };
  }
  for (const size of [118, 104, 92, 80, 70, 62, 56, 50, 44]) {
    setFont(ctx, size, SERIF, 900);
    const lines = wrapMixed(ctx, name, maxWidth);
    if (lines.length <= 2) return { size, lines };
  }
  setFont(ctx, 46, SERIF, 900);
  return { size: 46, lines: wrapMixed(ctx, name, maxWidth).slice(0, 3) };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function drawBrandMark(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(x, y, 5, 0, Math.PI * 2);
  ctx.fill();
  for (const radius of [17, 29]) {
    ctx.beginPath();
    ctx.arc(x, y, radius, -Math.PI * 0.25, Math.PI * 0.25);
    ctx.stroke();
  }
  ctx.restore();
}

export async function renderPoster(report: RepoReport): Promise<HTMLCanvasElement> {
  try {
    await document.fonts.ready;
  } catch {
    // Font loading is best-effort; system fallbacks keep the poster readable.
  }
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context is unavailable");

  const { repo, narrative, cast, timeline, composition, hotspots, initialCommit } = report;
  const margin = 72;
  const contentWidth = WIDTH - margin * 2;

  // Paper and a restrained printed frame.
  ctx.fillStyle = PALETTE.paper;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = PALETTE.faint;
  for (let i = 0; i < 90; i += 1) {
    const seedX = (i * 197 + 13) % WIDTH;
    const seedY = (i * 419 + 67) % HEIGHT;
    ctx.fillRect(seedX, seedY, 2, 2);
  }
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(36, 36, WIDTH - 72, HEIGHT - 72);

  // Masthead.
  drawBrandMark(ctx, margin + 12, 84, PALETTE.accent);
  setFont(ctx, 38, SANS, 750);
  ctx.fillStyle = PALETTE.ink;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillText("RepoRadio", margin + 58, 97);
  setFont(ctx, 22, SANS, 500);
  ctx.fillStyle = PALETTE.soft;
  ctx.textAlign = "right";
  ctx.fillText("仓库电台 · 离线特辑", WIDTH - margin, 94);
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(margin, 128);
  ctx.lineTo(WIDTH - margin, 128);
  ctx.stroke();

  // Kicker and display title.
  let cursorY = 198;
  ctx.textAlign = "left";
  setFont(ctx, 23, SANS, 650);
  ctx.fillStyle = PALETTE.accent;
  ctx.fillText(`仓库纪录片 · ${narrative.genre}`, margin, cursorY);
  cursorY += 28;

  const title = fitTitle(ctx, repo.name, contentWidth);
  setFont(ctx, title.size, SERIF, 900);
  ctx.fillStyle = PALETTE.ink;
  const titleLineHeight = Math.round(title.size * 1.03);
  for (const line of title.lines) {
    cursorY += titleLineHeight;
    ctx.fillText(line, margin - 4, cursorY);
  }
  cursorY += 14;

  setFont(ctx, 38, SERIF, 700);
  ctx.fillStyle = PALETTE.ink;
  ctx.fillText(`一部${narrative.genre}`, margin, cursorY + 38);
  cursorY += 82;

  setFont(ctx, 26, SANS, 430);
  ctx.fillStyle = PALETTE.soft;
  const summaryLine = `从 ${repo.firstDateLabel} 到 ${repo.lastDateLabel}，${fmt(repo.commitsAnalyzed)} 次提交剪成五幕。`;
  const loglineLines = wrapMixed(ctx, summaryLine, contentWidth - 24).slice(0, 2);
  for (const line of loglineLines) {
    ctx.fillText(line, margin, cursorY);
    cursorY += 38;
  }

  // Four real metrics.
  const statsTop = Math.max(cursorY + 24, 528);
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(margin, statsTop);
  ctx.lineTo(WIDTH - margin, statsTop);
  ctx.stroke();
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(margin, statsTop + 140);
  ctx.lineTo(WIDTH - margin, statsTop + 140);
  ctx.stroke();

  const stats: Array<{ label: string; value: string }> = [
    { label: "次提交", value: fmt(repo.commitsAnalyzed) },
    { label: "位作者", value: fmt(cast.totalAuthors) },
    { label: "个活跃日", value: fmt(repo.activeDays) },
    { label: "时间跨度", value: repo.ageLabel },
  ];
  const columnWidth = contentWidth / stats.length;
  stats.forEach((stat, index) => {
    const x = margin + index * columnWidth + (index === 0 ? 0 : 24);
    if (index > 0) {
      ctx.strokeStyle = PALETTE.line;
      ctx.beginPath();
      ctx.moveTo(margin + index * columnWidth, statsTop + 24);
      ctx.lineTo(margin + index * columnWidth, statsTop + 116);
      ctx.stroke();
    }
    setFont(ctx, 20, SANS, 520);
    ctx.fillStyle = PALETTE.soft;
    ctx.textAlign = "left";
    ctx.fillText(stat.label, x, statsTop + 42);
    const valueSize = fitSingleLine(ctx, stat.value, columnWidth - 34, SANS, 720, [44, 40, 36, 32, 28]);
    setFont(ctx, valueSize, SANS, 720);
    ctx.fillStyle = PALETTE.ink;
    ctx.fillText(stat.value, x, statsTop + 102);
  });

  // Activity histogram from real timeline buckets.
  const chartTop = statsTop + 184;
  setFont(ctx, 21, SANS, 620);
  ctx.fillStyle = PALETTE.soft;
  ctx.textAlign = "left";
  ctx.fillText("活动时间线", margin, chartTop);
  const peak = timeline.buckets.find((bucket) => bucket.key === timeline.peakKey);
  ctx.textAlign = "right";
  ctx.fillText(
    peak ? `峰值 ${fmt(peak.commits)} 次 · ${peak.fullLabel}` : timeline.unitLabel,
    WIDTH - margin,
    chartTop,
  );
  const chartHeight = 100;
  const chartBaseline = chartTop + 30 + chartHeight;
  const buckets = timeline.buckets.length ? timeline.buckets : [{ key: "empty", label: "", fullLabel: "", commits: 0, insertions: 0, deletions: 0, authors: 0 }];
  const maxCommit = Math.max(1, ...buckets.map((bucket) => bucket.commits));
  const slot = contentWidth / buckets.length;
  const barWidth = Math.max(2.5, Math.min(16, slot * 0.64));
  ctx.strokeStyle = PALETTE.line;
  ctx.beginPath();
  ctx.moveTo(margin, chartBaseline);
  ctx.lineTo(WIDTH - margin, chartBaseline);
  ctx.stroke();
  buckets.forEach((bucket, index) => {
    const x = margin + index * slot + (slot - barWidth) / 2;
    const ratio = bucket.commits / maxCommit;
    const height = bucket.commits > 0 ? Math.max(4, ratio * chartHeight) : 2;
    ctx.fillStyle = bucket.key === timeline.peakKey ? PALETTE.accent : PALETTE.ink;
    ctx.globalAlpha = bucket.key === timeline.peakKey ? 1 : 0.76;
    roundRect(ctx, x, chartBaseline - height, barWidth, height, Math.min(3, barWidth / 2));
    ctx.fill();
  });
  ctx.globalAlpha = 1;
  setFont(ctx, 18, MONO, 450);
  ctx.fillStyle = PALETTE.soft;
  ctx.textAlign = "left";
  ctx.fillText(repo.firstDateLabel, margin, chartBaseline + 26);
  ctx.textAlign = "right";
  ctx.fillText(repo.lastDateLabel, WIDTH - margin, chartBaseline + 26);

  // Opening quote on an ink panel.
  const quoteTop = chartBaseline + 54;
  const quoteHeight = 166;
  ctx.fillStyle = PALETTE.ink;
  roundRect(ctx, margin, quoteTop, contentWidth, quoteHeight, 18);
  ctx.fill();
  ctx.fillStyle = PALETTE.accent;
  roundRect(ctx, margin, quoteTop, 7, quoteHeight, 4);
  ctx.fill();
  setFont(ctx, 19, SANS, 620);
  ctx.fillStyle = PALETTE.gold;
  ctx.textAlign = "left";
  ctx.fillText("第一帧", margin + 30, quoteTop + 37);
  setFont(ctx, 31, SERIF, 700);
  ctx.fillStyle = PALETTE.cream;
  const quoteText = `“${initialCommit.subject.length > 52 ? `${initialCommit.subject.slice(0, 52)}…` : initialCommit.subject}”`;
  const quoteLines = wrapMixed(ctx, quoteText, contentWidth - 62).slice(0, 2);
  quoteLines.forEach((line, index) => ctx.fillText(line, margin + 30, quoteTop + 82 + index * 41));
  setFont(ctx, 19, SANS, 450);
  ctx.fillStyle = PALETTE.creamSoft;
  ctx.textAlign = "right";
  ctx.fillText(`${initialCommit.author} · ${initialCommit.dateLabel} · ${initialCommit.shortSha}`, WIDTH - margin - 28, quoteTop + quoteHeight - 22);

  // Footer line with the most active file.
  const footerY = 1238;
  ctx.strokeStyle = PALETTE.line;
  ctx.beginPath();
  ctx.moveTo(margin, footerY);
  ctx.lineTo(WIDTH - margin, footerY);
  ctx.stroke();
  setFont(ctx, 22, SANS, 680);
  ctx.fillStyle = PALETTE.ink;
  ctx.textAlign = "left";
  ctx.fillText("RepoRadio", margin, footerY + 42);
  setFont(ctx, 19, SANS, 450);
  ctx.fillStyle = PALETTE.soft;
  ctx.fillText("给每个仓库，一部有声传记。", margin + 134, footerY + 42);
  ctx.textAlign = "right";
  const hot = hotspots[0];
  const hotText = hot ? `最热角落 ${hot.path} · +${fmt(hot.insertions)} / -${fmt(hot.deletions)}` : `${composition[0]?.label ?? "记录"}最多`;
  ctx.fillText(hotText.length > 54 ? `${hotText.slice(0, 53)}…` : hotText, WIDTH - margin, footerY + 42);
  setFont(ctx, 15, MONO, 450);
  ctx.fillStyle = PALETTE.soft;
  ctx.fillText(`REPORADIO v${report.generator.version} · 数据截至 ${repo.lastDateLabel}`, WIDTH - margin, footerY + 64);
  ctx.textAlign = "left";
  ctx.fillText(`HEAD ${repo.headShort}`, margin, footerY + 64);

  return canvas;
}

export async function downloadPoster(report: RepoReport): Promise<void> {
  const canvas = await renderPoster(report);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Poster export failed");
  downloadBlob(`reporadio-${safeFileName(report.repo.name)}-poster.png`, blob);
}

export const POSTER_DIMENSIONS = { width: WIDTH, height: HEIGHT } as const;
