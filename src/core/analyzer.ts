import { createHash } from "node:crypto";
import { RepoRadioError } from "./errors.js";
import { cloneRemoteRepository, isRemoteSource, readRepository } from "./git.js";
import { detectLanguage, isChurnNoise, isLanguageFile } from "./language.js";
import { buildNarrative } from "./narrative.js";
import {
  chooseTimelineUnit,
  bucketStartPseudoMs,
  describeBucket,
  formatAgeLabel,
  formatAgePhrase,
  formatDateLabel,
  formatShortDateLabel,
  formatTimezoneLabel,
  nextBucketPseudoMs,
  parseIsoOffset,
  TIMELINE_UNIT_LABELS,
  zonedParts,
} from "./time.js";
import {
  GENERATOR_NAME,
  SCHEMA_VERSION,
  type AuthorSummary,
  type CastSummary,
  type CommitHighlight,
  type CommitTypeSummary,
  type Coupling,
  type Hotspot,
  type LanguageSummary,
  type Motif,
  type Narrative,
  type Observation,
  type RawCommit,
  type RawRepo,
  type RepoRadioOptions,
  type RepoReport,
  type Rhythms,
  type TimelineBucket,
  type TimelineSummary,
} from "./types.js";
import { VERSION } from "./meta.js";

const DAY_MS = 86_400_000;
const TIMELINE_UNIT_LABEL: Record<string, string> = TIMELINE_UNIT_LABELS;
const WEEKDAY_LABELS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

const TYPE_LABELS: Record<string, string> = {
  feat: "功能",
  fix: "修复",
  docs: "文档",
  refactor: "重构",
  test: "测试",
  chore: "维护",
  perf: "性能",
  style: "样式",
  build: "构建",
  ci: "持续集成",
  revert: "回滚",
  merge: "合并",
  other: "其他",
};
const TYPE_ORDER = ["feat", "fix", "docs", "refactor", "test", "chore", "perf", "style", "build", "ci", "revert", "merge", "other"];

const STOP_WORDS = new Set(
  `the and for with from this that into when then than feat fix docs chore refactor test tests style perf build ci revert merge
  add adds added update updates updated remove removes removed use uses used using support supports supported new more some not are was were has have had its
  you your our can will all one out off how why via only also just make makes made don't doesn't isn't should would could
  enable enabled allow allows handle handles handling improve improves improved changed change changes changing default defaults`
    .split(/\s+/)
    .filter(Boolean),
);

const CN_STOP_PHRASES = [
  "修复",
  "新增",
  "更新",
  "修改",
  "调整",
  "添加",
  "删除",
  "支持",
  "优化",
  "重构",
  "文档",
  "测试",
  "代码",
  "功能",
  "问题",
  "项目",
  "文件",
  "版本",
  "相关",
  "使用",
  "通过",
  "以及",
  "进行",
  "一个",
  "这个",
  "我们",
  "可以",
  "实现",
  "处理",
  "完善",
  "改进",
  "增加",
  "移除",
  "合并",
  "提交",
  "升级",
  "变更",
  "配置",
  "默认",
  "类型",
  "格式",
  "日志",
  "错误",
  "内容",
  "方法",
  "参数",
  "返回",
  "用户",
  "接口",
  "组件",
  "页面",
  "数据",
  "系统",
  "服务",
  "没有",
  "现在",
  "如果",
  "需要",
  "时候",
  "仍然",
  "已经",
  "还是",
];

interface IdentityAccumulator {
  key: string;
  names: Map<string, number>;
  commits: number;
  insertions: number;
  deletions: number;
  activeDays: Set<string>;
  firstMs: number;
  lastMs: number;
}

interface PathAccumulator {
  path: string;
  touches: number;
  insertions: number;
  deletions: number;
  authors: Set<string>;
  firstMs: number;
  lastMs: number;
}

interface CoreAnalysis {
  repo: RepoReport["repo"];
  initialCommit: CommitHighlight;
  highlights: CommitHighlight[];
  timeline: TimelineSummary;
  rhythms: Rhythms;
  cast: CastSummary;
  languages: LanguageSummary[];
  hotspots: Hotspot[];
  couplings: Coupling[];
  composition: CommitTypeSummary[];
  motifs: Motif[];
  observations: Observation[];
}

export async function analyzeRepository(input: string, options: RepoRadioOptions = {}): Promise<RepoReport> {
  const maxCommits = normalizeMaxCommits(options.maxCommits);
  let root = input || ".";
  let cleanup: (() => Promise<void>) | null = null;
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

function normalizeMaxCommits(value: number | undefined): number {
  const maxCommits = value ?? 4000;
  if (!Number.isInteger(maxCommits) || maxCommits < 0) {
    throw new RepoRadioError("INVALID_OPTION", "--max-commits 必须是大于等于 0 的整数。");
  }
  return maxCommits;
}

export function analyzeRawRepo(raw: RawRepo, options: RepoRadioOptions = {}): RepoReport {
  const commits = raw.commits;
  if (commits.length === 0) {
    throw new RepoRadioError("EMPTY_REPOSITORY", "这个仓库还没有可分析的提交。", {
      hint: "完成第一次 git commit 之后，再来为它制作纪录片。",
    });
  }
  const maxCommits = normalizeMaxCommits(options.maxCommits);
  const core = buildCoreAnalysis(raw, options);
  const narrative = buildNarrative(core);
  return {
    schemaVersion: SCHEMA_VERSION,
    generator: { name: GENERATOR_NAME, version: VERSION },
    generatedAt: (options.now ?? new Date()).toISOString(),
    options: { maxCommits },
    ...core,
    narrative,
  };
}

function buildCoreAnalysis(raw: RawRepo, options: RepoRadioOptions): CoreAnalysis {
  const commits = raw.commits;
  const first = commits[0]!;
  const last = commits[commits.length - 1]!;
  const offsetMinutes = parseIsoOffset(last.authorDate);
  const firstMs = new Date(first.authorDate).getTime();
  const lastMs = new Date(last.authorDate).getTime();
  const allTimes = commits.map((c) => new Date(c.authorDate).getTime()).filter(Number.isFinite);
  const minMs = Math.min(...allTimes);
  const maxMs = Math.max(...allTimes);
  const spanMs = Math.max(0, maxMs - minMs);
  const ageDays = Math.floor(spanMs / DAY_MS);
  const activeDateKeys = new Set(commits.map((c) => zonedParts(c.authorDate, offsetMinutes).dateKey));

  const repoName = sanitizeDisplayName(options.title) ?? raw.name ?? "unnamed-repository";

  let insertions = 0;
  let deletions = 0;
  const identities = new Map<string, IdentityAccumulator>();
  const pathStats = new Map<string, PathAccumulator>();
  const commitStats = new Map<string, { insertions: number; deletions: number; files: number }>();

  for (const commit of commits) {
    const ms = new Date(commit.authorDate).getTime();
    const parts = zonedParts(commit.authorDate, offsetMinutes);
    // Aggregate by display name so one person using several emails is not listed twice.
    // The raw email never enters the report.
    const identityKey =
      commit.authorName.replace(/\s+/g, " ").trim().toLocaleLowerCase("en-US") || commit.authorEmail || "anonymous";
    let author = identities.get(identityKey);
    if (!author) {
      author = {
        key: identityKey,
        names: new Map(),
        commits: 0,
        insertions: 0,
        deletions: 0,
        activeDays: new Set(),
        firstMs: ms,
        lastMs: ms,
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
    const touchedInCommit = new Set<string>();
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
          authors: new Set(),
          firstMs: ms,
          lastMs: ms,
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

  const toHighlight = (commit: RawCommit, isInitial: boolean): CommitHighlight => {
    const stat = commitStats.get(commit.sha) ?? { insertions: 0, deletions: 0, files: 0 };
    return {
      sha: commit.sha,
      shortSha: commit.shortSha,
      date: commit.authorDate,
      dateLabel: formatDateLabel(commit.authorDate, offsetMinutes),
      author: commit.authorName,
      subject: commit.subject || "（没有提交信息）",
      body: commit.body.slice(0, 800),
      insertions: stat.insertions,
      deletions: stat.deletions,
      files: stat.files,
      isInitial,
    };
  };

  const initialCommit = toHighlight(first, true);
  const highlights = commits
    .map((commit, index) => ({ commit, index }))
    .filter(({ commit }) => commit.sha !== first.sha && !commit.isMerge)
    .map(({ commit, index }) => ({
      commit,
      index,
      churn: (commitStats.get(commit.sha)?.insertions ?? 0) + (commitStats.get(commit.sha)?.deletions ?? 0),
    }))
    .filter((entry) => entry.churn > 0)
    .sort((a, b) => b.churn - a.churn || b.index - a.index)
    .slice(0, 2)
    .map(({ commit }) => toHighlight(commit, false));

  // ---- cast -------------------------------------------------------------
  const authors: AuthorSummary[] = [...identities.values()]
    .map((identity) => {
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
        lastDateLabel: formatDateLabel(identity.lastMs, offsetMinutes),
      };
    })
    .sort((a, b) => b.commits - a.commits || b.insertions + b.deletions - (a.insertions + a.deletions) || a.name.localeCompare(b.name));

  let cumulative = 0;
  let busFactor = 0;
  for (const author of authors) {
    cumulative += author.commits;
    busFactor += 1;
    if (cumulative >= commits.length / 2) break;
  }
  const cast: CastSummary = {
    totalAuthors: authors.length,
    top: authors.slice(0, 12),
    busFactor,
    busFactorShare: cumulative / commits.length,
    topAuthorShare: authors[0]?.share ?? 0,
    passersby: authors.filter((a) => a.commits === 1).length,
  };

  // ---- timeline ---------------------------------------------------------
  const unit = chooseTimelineUnit(spanMs / DAY_MS);
  const bucketMap = new Map<
    string,
    { commits: number; insertions: number; deletions: number; authors: Set<string> }
  >();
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
      entry = { commits: 0, insertions: 0, deletions: 0, authors: new Set() };
      bucketMap.set(descriptor.key, entry);
    }
    const stat = commitStats.get(commit.sha) ?? { insertions: 0, deletions: 0, files: 0 };
    entry.commits += 1;
    entry.insertions += stat.insertions;
    entry.deletions += stat.deletions;
    entry.authors.add(commit.authorEmail || commit.authorName);
  }
  const buckets: TimelineBucket[] = [];
  let cursor = startPseudo;
  let guard = 0;
  while (cursor <= endPseudo && guard < 20_000) {
    const descriptor = describeBucket(cursor, unit);
    const entry = bucketMap.get(descriptor.key);
    buckets.push({
      key: descriptor.key,
      label: descriptor.label,
      fullLabel: descriptor.fullLabel,
      commits: entry?.commits ?? 0,
      insertions: entry?.insertions ?? 0,
      deletions: entry?.deletions ?? 0,
      authors: entry?.authors.size ?? 0,
    });
    cursor = nextBucketPseudoMs(cursor, unit);
    guard += 1;
  }
  let peakBucket: TimelineBucket | null = null;
  for (const bucket of buckets) {
    if (!peakBucket || bucket.commits > peakBucket.commits) peakBucket = bucket;
  }
  const dayCounts = new Map<string, { date: string; label: string; commits: number }>();
  for (const commit of commits) {
    const parts = zonedParts(commit.authorDate, offsetMinutes);
    const current = dayCounts.get(parts.dateKey);
    if (current) current.commits += 1;
    else dayCounts.set(parts.dateKey, { date: parts.dateKey, label: `${parts.year}年${parts.month}月${parts.day}日`, commits: 1 });
  }
  let busiestDay: TimelineSummary["busiestDay"] = null;
  for (const entry of dayCounts.values()) {
    if (!busiestDay || entry.commits > busiestDay.commits || (entry.commits === busiestDay.commits && entry.date < busiestDay.date)) {
      busiestDay = entry;
    }
  }
  const timeline: TimelineSummary = {
    unit,
    unitLabel: TIMELINE_UNIT_LABEL[unit] ?? unit,
    buckets,
    peakKey: peakBucket?.key ?? null,
    peakCommits: peakBucket?.commits ?? 0,
    busiestDay,
  };

  // ---- rhythms ----------------------------------------------------------
  const weekday = Array<number>(7).fill(0);
  const hour = Array<number>(24).fill(0);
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
  const rhythms: Rhythms = {
    weekday,
    hour,
    weekdayLabels: WEEKDAY_LABELS,
    peakWeekday,
    peakWeekdayLabel: WEEKDAY_LABELS[peakWeekday] ?? "周一",
    peakHour,
    peakHourCommits: hour[peakHour] ?? 0,
    longestGapDays: Math.round((longestGapMs / DAY_MS) * 10) / 10,
    longestGapFromLabel: formatDateLabel(gapFrom, offsetMinutes),
    longestGapToLabel: formatDateLabel(gapTo, offsetMinutes),
  };

  // ---- languages --------------------------------------------------------
  const languageMap = new Map<string, { bytes: number; files: number; churn: number }>();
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
  const allLanguages = [...languageMap.entries()]
    .map(([name, entry]) => ({
      name,
      bytes: entry.bytes,
      files: entry.files,
      churn: entry.churn,
      share: totalBytes > 0 ? entry.bytes / totalBytes : 0,
    }))
    .sort((a, b) => b.bytes - a.bytes || b.files - a.files || a.name.localeCompare(b.name));
  let languages: LanguageSummary[];
  if (allLanguages.length > 7) {
    const head = allLanguages.slice(0, 6);
    const tail = allLanguages.slice(6);
    const tailBytes = tail.reduce((sum, item) => sum + item.bytes, 0);
    const tailFiles = tail.reduce((sum, item) => sum + item.files, 0);
    const tailChurn = tail.reduce((sum, item) => sum + item.churn, 0);
    const rest: LanguageSummary = {
      name: "其余语言",
      bytes: tailBytes,
      files: tailFiles,
      churn: tailChurn,
      share: totalBytes > 0 ? tailBytes / totalBytes : 0,
    };
    languages = [...head, rest];
  } else {
    languages = allLanguages;
  }

  // ---- hotspots & coupling ---------------------------------------------
  const allPathStats = [...pathStats.values()];
  const hotspots: Hotspot[] = allPathStats
    .filter((stat) => !isChurnNoise(stat.path))
    .map((stat) => ({
      path: stat.path,
      touches: stat.touches,
      insertions: stat.insertions,
      deletions: stat.deletions,
      churn: stat.insertions + stat.deletions,
      authors: stat.authors.size,
      firstDateLabel: formatDateLabel(stat.firstMs, offsetMinutes),
      lastDateLabel: formatDateLabel(stat.lastMs, offsetMinutes),
    }))
    .sort((a, b) => b.churn - a.churn || b.touches - a.touches || a.path.localeCompare(b.path))
    .slice(0, 8);

  const couplingCandidates = new Set(
    allPathStats
      .filter((stat) => stat.touches >= 2 && !isChurnNoise(stat.path))
      .sort((a, b) => b.touches - a.touches || a.path.localeCompare(b.path))
      .slice(0, 220)
      .map((stat) => stat.path),
  );
  const pairCounts = new Map<string, { a: string; b: string; together: number }>();
  for (const commit of commits) {
    if (commit.isMerge) continue;
    const paths = [...new Set(commit.changes.map((change) => change.path))]
      .filter((path) => couplingCandidates.has(path))
      .sort();
    if (paths.length < 2 || paths.length > 32) continue;
    for (let i = 0; i < paths.length; i += 1) {
      for (let j = i + 1; j < paths.length; j += 1) {
        const a = paths[i]!;
        const b = paths[j]!;
        if (a === b) continue;
        const key = `${a}\0${b}`;
        const current = pairCounts.get(key);
        if (current) current.together += 1;
        else pairCounts.set(key, { a, b, together: 1 });
      }
    }
  }
  const couplings: Coupling[] = [...pairCounts.values()]
    .map((pair) => {
      const touchesA = pathStats.get(pair.a)?.touches ?? 1;
      const touchesB = pathStats.get(pair.b)?.touches ?? 1;
      return {
        files: [pair.a, pair.b] as [string, string],
        together: pair.together,
        score: pair.together / Math.max(1, Math.min(touchesA, touchesB)),
      };
    })
    .filter((pair) => pair.together >= 2 && pair.score >= 0.25)
    .sort((a, b) => b.together - a.together || b.score - a.score || a.files[0].localeCompare(b.files[0]))
    .slice(0, 5);

  // ---- composition & motifs -------------------------------------------
  const typeCounts = new Map<string, number>();
  const motifCounts = new Map<string, number>();
  for (const commit of commits) {
    const type = classifyCommit(commit);
    typeCounts.set(type, (typeCounts.get(type) ?? 0) + 1);
    collectMotifs(commit.subject, type, motifCounts);
  }
  const composition: CommitTypeSummary[] = [...typeCounts.entries()]
    .map(([type, count]) => ({
      type,
      label: TYPE_LABELS[type] ?? type,
      count,
      share: count / commits.length,
    }))
    .sort((a, b) => b.count - a.count || TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type));
  const minMotifCount = commits.length >= 40 ? 3 : 2;
  const motifs: Motif[] = [...motifCounts.entries()]
    .filter(([, count]) => count >= minMotifCount)
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
    .slice(0, 8);

  // ---- repo meta --------------------------------------------------------
  const totalInsertions = insertions;
  const totalDeletions = deletions;
  const repo: RepoReport["repo"] = {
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
      dateLabel: tag.date ? formatDateLabel(tag.date, offsetMinutes) : "未注明日期",
    })),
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
    commitsAnalyzed: commits.length,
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
    observations,
  };
}

function sanitizeDisplayName(title: string | undefined): string | undefined {
  if (!title) return undefined;
  const cleaned = title.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return cleaned || undefined;
}

function sanitizeSourceUrl(source: string | undefined): string | null {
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

function pickAuthorName(names: Map<string, number>): string {
  let best = "";
  let bestCount = -1;
  for (const [name, count] of names) {
    if (count > bestCount || (count === bestCount && (best === "" || name.localeCompare(best) < 0))) {
      best = name;
      bestCount = count;
    }
  }
  return best || "匿名作者";
}

export function classifyCommit(commit: RawCommit): string {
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

function collectMotifs(subject: string, type: string, counts: Map<string, number>): void {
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

function buildObservations(input: {
  repo: RepoReport["repo"];
  cast: CastSummary;
  rhythms: Rhythms;
  composition: CommitTypeSummary[];
  couplings: Coupling[];
  hotspots: Hotspot[];
  insertions: number;
  deletions: number;
  commitsAnalyzed: number;
}): Observation[] {
  const { repo, cast, rhythms, composition, couplings, hotspots, insertions, deletions, commitsAnalyzed } = input;
  const observations: Observation[] = [];
  const top = cast.top[0];

  if (cast.totalAuthors === 1 && top) {
    observations.push({
      id: "bus-factor",
      tone: "signal",
      title: "独角戏",
      value: "1 位作者",
      body: `截至目前，${top.name} 完成了全部 ${top.commits} 次提交。一个人的电台，也要记得备份。`,
    });
  } else if (top) {
    const caution = cast.busFactor === 1 || cast.topAuthorShare >= 0.65;
    observations.push({
      id: "bus-factor",
      tone: caution ? "caution" : "signal",
      title: caution ? "单麦克风时刻" : "值机名单很稳",
      value: `${cast.busFactor} 人撑起一半`,
      body: caution
        ? `${top.name} 完成了 ${pct(top.share)} 的提交。高产的另一面，是仓库记忆高度集中。`
        : `需要 ${cast.busFactor} 位作者才能覆盖一半提交，${pct(cast.busFactorShare)} 的产出由他们完成。`,
    });
  }

  const feat = composition.find((item) => item.type === "feat");
  const fix = composition.find((item) => item.type === "fix");
  if (fix && fix.share >= 0.25 && (!feat || fix.count >= feat.count)) {
    observations.push({
      id: "story-genre",
      tone: "caution",
      title: "边拍边修",
      value: `${pct(fix.share)} 是修复`,
      body: `修复类提交有 ${fix.count} 次，排在所有类型的第一位。稳定，是这个仓库反复拍摄的主题。`,
    });
  } else if (feat) {
    observations.push({
      id: "story-genre",
      tone: "delight",
      title: "功能先行",
      value: `${pct(feat.share)} 在开疆`,
      body: `功能类提交有 ${feat.count} 次，是仓库最常出现的镜头${fix ? `；修复类提交有 ${fix.count} 次` : ""}。`,
    });
  } else if (composition[0]) {
    observations.push({
      id: "story-genre",
      tone: "signal",
      title: "幕后功夫",
      value: `${composition[0].label} ${pct(composition[0].share)}`,
      body: `${composition[0].label}类提交有 ${composition[0].count} 次，构成了这个仓库最稳定的底色。`,
    });
  }

  observations.push({
    id: "prime-time",
    tone: "signal",
    title: "常驻时段",
    value: `${rhythms.peakWeekdayLabel} ${String(rhythms.peakHour).padStart(2, "0")} 时`,
    body: `按作者本地时间统计，${rhythms.peakWeekdayLabel} ${String(rhythms.peakHour).padStart(2, "0")}:00 这一格最常亮起，共收到 ${rhythms.peakHourCommits} 次提交。`,
  });

  if (couplings[0]) {
    const [a, b] = couplings[0].files;
    observations.push({
      id: "co-change",
      tone: "delight",
      title: "固定搭档",
      value: `同框 ${couplings[0].together} 次`,
      body: `${shortPath(a)} 与 ${shortPath(b)} 经常一起被改动，约占两者中较少触碰次数的 ${pct(couplings[0].score)}。`,
    });
  } else if (hotspots[0]) {
    const hot = hotspots[0];
    observations.push({
      id: "hotspot",
      tone: "signal",
      title: "最忙的角落",
      value: `${hot.touches} 次触碰`,
      body: `${shortPath(hot.path)} 是改动最密集的文件：共写入 ${hot.insertions.toLocaleString("en-US")} 行、删去 ${hot.deletions.toLocaleString("en-US")} 行。`,
    });
  } else if (insertions + deletions > 0) {
    observations.push({
      id: "churn",
      tone: "signal",
      title: "增删之间",
      value: `+${insertions.toLocaleString("en-US")} / -${deletions.toLocaleString("en-US")}`,
      body: `${commitsAnalyzed} 次提交一共写下 ${insertions.toLocaleString("en-US")} 行，也删去 ${deletions.toLocaleString("en-US")} 行。`,
    });
  } else {
    observations.push({
      id: "quiet-archive",
      tone: "signal",
      title: "尚待落笔",
      value: `${commitsAnalyzed} 次提交`,
      body: `${repo.name} 的胶片才刚刚装好，更多画面要等下一次提交。`,
    });
  }
  return observations;
}

function shortPath(path: string): string {
  const segments = path.split("/");
  if (path.length <= 36 || segments.length <= 2) return path;
  return `…/${segments.slice(-2).join("/")}`;
}

function pct(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}

/** Exposed for narrative tests. */
export function describeSpan(ms: number): string {
  return formatAgePhrase(Math.max(0, ms));
}

export function formatShortDate(iso: string | number | Date, offsetMinutes: number): string {
  return formatShortDateLabel(iso, offsetMinutes);
}
