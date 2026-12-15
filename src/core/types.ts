export const SCHEMA_VERSION = 1 as const;
export const GENERATOR_NAME = "reporadio" as const;

export type ObservationTone = "signal" | "delight" | "caution";
export type TimelineUnit = "hour" | "day" | "week" | "month" | "quarter";

export interface RepoRadioOptions {
  /** Maximum number of most recent commits to analyze. 0 means all commits. */
  maxCommits?: number;
  /** Override the repository display name. */
  title?: string;
  /** Optional public URL of the analyzed repository. */
  source?: string;
  /** Injected for deterministic builds and tests. */
  now?: Date;
}

export interface GeneratorInfo {
  name: typeof GENERATOR_NAME;
  version: string;
}

export interface CommitHighlight {
  sha: string;
  shortSha: string;
  date: string;
  dateLabel: string;
  author: string;
  subject: string;
  body: string;
  insertions: number;
  deletions: number;
  files: number;
  isInitial: boolean;
}

export interface RepoTag {
  name: string;
  date: string | null;
  dateLabel: string;
}

export interface RepoMeta {
  name: string;
  head: string;
  headShort: string;
  branch: string | null;
  source: string | null;
  firstCommitAt: string;
  lastCommitAt: string;
  firstDateLabel: string;
  lastDateLabel: string;
  ageDays: number;
  ageLabel: string;
  timezoneLabel: string;
  timezoneOffsetMinutes: number;
  totalCommits: number;
  commitsAnalyzed: number;
  truncated: boolean;
  insertions: number;
  deletions: number;
  filesTouched: number;
  trackedFiles: number;
  activeDays: number;
  tags: RepoTag[];
}

export interface TimelineBucket {
  key: string;
  label: string;
  fullLabel: string;
  commits: number;
  insertions: number;
  deletions: number;
  authors: number;
}

export interface TimelineSummary {
  unit: TimelineUnit;
  unitLabel: string;
  buckets: TimelineBucket[];
  peakKey: string | null;
  peakCommits: number;
  busiestDay: { date: string; label: string; commits: number } | null;
}

export interface Rhythms {
  /** Monday-first, 7 entries. */
  weekday: number[];
  /** 24 entries, author-local wall clock. */
  hour: number[];
  weekdayLabels: string[];
  peakWeekday: number;
  peakWeekdayLabel: string;
  peakHour: number;
  peakHourCommits: number;
  longestGapDays: number;
  longestGapFromLabel: string;
  longestGapToLabel: string;
}

export interface AuthorSummary {
  id: string;
  name: string;
  commits: number;
  share: number;
  insertions: number;
  deletions: number;
  activeDays: number;
  firstDateLabel: string;
  lastDateLabel: string;
}

export interface CastSummary {
  totalAuthors: number;
  top: AuthorSummary[];
  busFactor: number;
  busFactorShare: number;
  topAuthorShare: number;
  /** Number of authors who contributed exactly one commit. */
  passersby: number;
}

export interface LanguageSummary {
  name: string;
  bytes: number;
  files: number;
  churn: number;
  share: number;
}

export interface Hotspot {
  path: string;
  touches: number;
  insertions: number;
  deletions: number;
  churn: number;
  authors: number;
  firstDateLabel: string;
  lastDateLabel: string;
}

export interface Coupling {
  files: [string, string];
  together: number;
  /** Confidence: co-changes divided by the lesser touch count of the pair. */
  score: number;
}

export interface CommitTypeSummary {
  type: string;
  label: string;
  count: number;
  share: number;
}

export interface Motif {
  word: string;
  count: number;
}

export interface Observation {
  id: string;
  tone: ObservationTone;
  title: string;
  body: string;
  value: string;
}

export type ChapterId = "opening" | "rhythm" | "cast" | "terrain" | "epilogue";

export interface NarrativeChapter {
  id: ChapterId;
  number: string;
  label: string;
  title: string;
  deck: string;
  sentences: string[];
  estimatedSeconds: number;
  estimatedLabel: string;
}

export interface Narrative {
  title: string;
  subtitle: string;
  logline: string;
  genre: string;
  runtimeSeconds: number;
  runtimeLabel: string;
  wordCount: number;
  chapters: NarrativeChapter[];
}

export interface RepoReport {
  schemaVersion: typeof SCHEMA_VERSION;
  generator: GeneratorInfo;
  generatedAt: string;
  options: {
    maxCommits: number;
  };
  repo: RepoMeta;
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
  narrative: Narrative;
}

/** Raw commit shape shared between the Git reader and the analyzer. */
export interface RawCommit {
  sha: string;
  shortSha: string;
  authorName: string;
  authorEmail: string;
  authorDate: string;
  committerDate: string;
  parents: string[];
  subject: string;
  body: string;
  changes: RawFileChange[];
  isMerge: boolean;
}

export interface RawFileChange {
  path: string;
  insertions: number;
  deletions: number;
  binary: boolean;
}

export interface RawTag {
  name: string;
  date: string | null;
}

export interface RawTreeFile {
  path: string;
  size: number;
}

export interface RawRepo {
  root: string;
  gitDir: string;
  branch: string | null;
  head: string;
  totalCommits: number;
  commits: RawCommit[];
  tags: RawTag[];
  treeFiles: RawTreeFile[];
  truncated: boolean;
  name: string;
}
