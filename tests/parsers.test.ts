import { describe, expect, it } from "vitest";
import { parseArgs, HELP_TEXT, summarizeForTerminal } from "../src/cli.js";
import { classifyCommit } from "../src/core/analyzer.js";
import { RepoRadioError } from "../src/core/errors.js";
import { parseCommitMetadata, parseNumstat, parseTags, parseTree, repositoryNameFromRemote } from "../src/core/git.js";
import { detectLanguage, isChurnNoise, isLanguageFile, isLockfile } from "../src/core/language.js";
import { renderSummaryMarkdown, renderTranscriptMarkdown } from "../src/core/markdown.js";
import {
  bucketStartPseudoMs,
  chooseTimelineUnit,
  describeBucket,
  formatAgeLabel,
  formatAgePhrase,
  formatClock,
  formatDateLabel,
  formatDateTimeLabel,
  formatSpokenDuration,
  formatTimezoneLabel,
  nextBucketPseudoMs,
  parseIsoOffset,
  zonedParts,
} from "../src/core/time.js";
import type { RawCommit } from "../src/core/types.js";
import { analyzeRepository } from "../src/core/analyzer.js";
import { afterAll } from "vitest";
import { cleanupTempDirs, makeDemoFixture } from "./helpers/repo.js";

afterAll(() => cleanupTempDirs());

describe("git output parsers", () => {
  it("parses commit metadata with control characters and bodies", () => {
    const sha = "a".repeat(40);
    const other = "b".repeat(40);
    const stdout =
      `\x1e${sha}\x1fabc1234\x1fAlice\x1fALICE@example.com\x1f2026-01-05T09:00:00+08:00\x1f2026-01-05T09:01:00+08:00\x1f${other}\x1fSubject one\x1fBody line 1\nBody line 2\n` +
      `\x1e${"c".repeat(40)}\x1fdef5678\x1fBob\x1fbob@example.com\x1f2026-01-06T10:00:00Z\x1f2026-01-06T10:00:00Z\x1f\x1fSecond subject\x1f`;
    const commits = parseCommitMetadata(stdout);
    expect(commits).toHaveLength(2);
    expect(commits[0]).toMatchObject({
      sha,
      shortSha: "abc1234",
      authorName: "Alice",
      authorEmail: "alice@example.com",
      subject: "Subject one",
      isMerge: false,
    });
    expect(commits[0]?.body).toBe("Body line 1\nBody line 2");
    expect(commits[1]?.isMerge).toBe(false);
    expect(commits[1]?.body).toBe("");
  });

  it("drops malformed metadata blocks", () => {
    const commits = parseCommitMetadata("garbage\n\x1e" + "z".repeat(40) + "\x1fnot-enough");
    expect(commits).toEqual([]);
  });

  it("parses numstat add/delete, binaries and rename notation", () => {
    const sha1 = "1".repeat(40);
    const sha2 = "2".repeat(40);
    const stdout =
      `\x1e${sha1}\n12\t3\tsrc/app.ts\n-\t-\tassets/logo.png\n4\t0\tdocs/{old => new}/guide.md\n` +
      `\x1e${sha2}\n1\t1\told name.ts => new name.ts\n`;
    const changes = parseNumstat(stdout);
    expect(changes.get(sha1)).toEqual([
      { path: "src/app.ts", insertions: 12, deletions: 3, binary: false },
      { path: "assets/logo.png", insertions: 0, deletions: 0, binary: true },
      { path: "docs/new/guide.md", insertions: 4, deletions: 0, binary: false },
    ]);
    expect(changes.get(sha2)?.[0]?.path).toBe("new name.ts");
  });

  it("parses ls-tree -l -z output", () => {
    const stdout =
      `100644 blob aaaaaaa      123\tsrc/index.ts\0` +
      `100755 blob bbbbbbb       45\tscripts/run.sh\0` +
      `120000 blob ccccccc        9\tlatest-link\0` +
      `160000 commit ddddddd        -\tsubmodule\0`;
    const tree = parseTree(stdout);
    expect(tree).toEqual([
      { path: "src/index.ts", size: 123 },
      { path: "scripts/run.sh", size: 45 },
      { path: "latest-link", size: 9 },
      { path: "submodule", size: 0 },
    ]);
  });

  it("parses tags and tolerates missing dates", () => {
    expect(parseTags("v1.0.0\t2026-01-01T00:00:00+08:00\nv0.9.0\t\nexperimental\n")).toEqual([
      { name: "v1.0.0", date: "2026-01-01T00:00:00+08:00" },
      { name: "v0.9.0", date: null },
      { name: "experimental", date: null },
    ]);
  });
});

describe("time helpers", () => {
  it("parses ISO offsets", () => {
    expect(parseIsoOffset("2026-01-01T10:00:00+08:00")).toBe(480);
    expect(parseIsoOffset("2026-01-01T10:00:00-05:30")).toBe(-330);
    expect(parseIsoOffset("2026-01-01T10:00:00Z")).toBe(0);
    expect(parseIsoOffset("2026-01-01T10:00:00")).toBe(0);
    expect(formatTimezoneLabel(480)).toBe("UTC+08:00");
    expect(formatTimezoneLabel(-330)).toBe("UTC-05:30");
  });

  it("formats wall clock parts in a fixed offset", () => {
    const iso = "2026-01-05T01:30:00Z";
    expect(formatDateLabel(iso, 480)).toBe("2026年1月5日");
    expect(formatDateTimeLabel(iso, 480)).toBe("2026年1月5日 09:30");
    const parts = zonedParts(iso, 480);
    expect(parts).toMatchObject({ year: 2026, month: 1, day: 5, hour: 9, minute: 30, weekday: 0, dateKey: "2026-01-05" });
    expect(zonedParts(iso, 0)).toMatchObject({ day: 5, hour: 1, weekday: 0 });
    // Sunday in UTC, Monday in +08:00.
    expect(zonedParts("2026-01-04T20:00:00Z", 480).weekday).toBe(0);
  });

  it("formats relative ages with a readable scale", () => {
    const minute = 60_000;
    const hour = 60 * minute;
    const day = 24 * hour;
    expect(formatAgeLabel(0)).toBe("不到 1 分钟");
    expect(formatAgeLabel(5 * minute)).toBe("不到 5 分钟");
    expect(formatAgeLabel(3 * hour)).toBe("3 小时");
    expect(formatAgeLabel(10 * day)).toBe("10 天");
    expect(formatAgeLabel(90 * day)).toBe("3 个月");
    expect(formatAgeLabel(800 * day)).toMatch(/^2\.\d 年$/);
    expect(formatAgePhrase(0)).toBe("不到一个小时");
    expect(formatAgePhrase(3 * day)).toBe("3 天");
  });

  it("chooses sensible timeline units", () => {
    expect(chooseTimelineUnit(0)).toBe("hour");
    expect(chooseTimelineUnit(3)).toBe("hour");
    expect(chooseTimelineUnit(4)).toBe("day");
    expect(chooseTimelineUnit(45)).toBe("day");
    expect(chooseTimelineUnit(46)).toBe("week");
    expect(chooseTimelineUnit(400)).toBe("week");
    expect(chooseTimelineUnit(1000)).toBe("month");
    expect(chooseTimelineUnit(4000)).toBe("quarter");
  });

  it("aligns and iterates buckets across unit types", () => {
    const parts = zonedParts("2026-01-07T13:45:00+08:00", 480); // Wednesday
    const hour = bucketStartPseudoMs(parts, "hour");
    expect(describeBucket(hour, "hour").fullLabel).toBe("2026年1月7日 13:00");
    const day = bucketStartPseudoMs(parts, "day");
    expect(describeBucket(day, "day").fullLabel).toBe("2026年1月7日");
    const week = bucketStartPseudoMs(parts, "week");
    expect(describeBucket(week, "week").fullLabel).toBe("2026年1月5日开始的一周");
    const month = bucketStartPseudoMs(parts, "month");
    expect(describeBucket(month, "month").fullLabel).toBe("2026年1月");
    const quarter = bucketStartPseudoMs(parts, "quarter");
    expect(describeBucket(quarter, "quarter").label).toBe("2026 Q1");
    expect(new Date(nextBucketPseudoMs(month, "month")).toISOString().slice(0, 10)).toBe("2026-02-01");
    expect(new Date(nextBucketPseudoMs(quarter, "quarter")).toISOString().slice(0, 10)).toBe("2026-04-01");
    expect(new Date(nextBucketPseudoMs(week, "week")).toISOString().slice(0, 10)).toBe("2026-01-12");
  });

  it("formats spoken durations and clock values", () => {
    expect(formatSpokenDuration(20)).toBe("约 20 秒");
    expect(formatSpokenDuration(60)).toBe("约 1 分钟");
    expect(formatSpokenDuration(185)).toBe("约 3 分 5 秒");
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(754)).toBe("12:34");
  });
});

describe("language detection", () => {
  it("maps common extensions and special basenames", () => {
    expect(detectLanguage("src/app.tsx")).toBe("TypeScript");
    expect(detectLanguage("src/main.rs")).toBe("Rust");
    expect(detectLanguage("Dockerfile")).toBe("Dockerfile");
    expect(detectLanguage("docker/Dockerfile.prod")).toBe("Dockerfile");
    expect(detectLanguage("Makefile")).toBe("Makefile");
    expect(detectLanguage("Cargo.lock")).toBe("TOML");
    expect(detectLanguage("docs/readme.MD")).toBe("Markdown");
    expect(detectLanguage("weird.foo")).toBe("其他");
    expect(detectLanguage("weird.someextension")).toBe("其他");
    expect(detectLanguage("LICENSE")).toBe("其他");
  });

  it("keeps generated, binary and lockfile noise out of the terrain and hotspots", () => {
    expect(isLanguageFile("src/index.ts")).toBe(true);
    expect(isLanguageFile("assets/logo.png")).toBe(false);
    expect(isLanguageFile("fonts/inter.woff2")).toBe(false);
    expect(isLanguageFile("pnpm-lock.yaml")).toBe(false);
    expect(isLanguageFile("Cargo.lock")).toBe(false);
    expect(isLanguageFile("dist/app.min.js")).toBe(false);
    expect(isLanguageFile("dist/app.js.map")).toBe(false);
    expect(isLanguageFile("docs/images/logo.pxm")).toBe(false);
    expect(isLanguageFile("LICENSE")).toBe(false);
    expect(isLockfile("yarn.lock")).toBe(true);
    expect(isLockfile("src/clock.ts")).toBe(false);
    expect(isChurnNoise("package-lock.json")).toBe(true);
    expect(isChurnNoise("src/main.ts")).toBe(false);
  });
});

describe("remote repository names", () => {
  it("extracts a safe folder name from common Git URLs", () => {
    expect(repositoryNameFromRemote("https://github.com/honojs/hono.git")).toBe("hono");
    expect(repositoryNameFromRemote("https://github.com/honojs/hono/")).toBe("hono");
    expect(repositoryNameFromRemote("git@github.com:owner/cool-project.git")).toBe("cool-project");
    expect(repositoryNameFromRemote("ssh://git@example.com:2222/team/thing.git?ref=main")).toBe("thing");
    expect(repositoryNameFromRemote("https://example.com/")).toBe("repo");
    expect(repositoryNameFromRemote("https://example.com/a/..")).toBe("repo");
    expect(repositoryNameFromRemote("https://example.com/a/weird:name")).toBe("weird-name");
  });
});

describe("commit classification", () => {
  const base = (subject: string, overrides: Partial<RawCommit> = {}): RawCommit => ({
    sha: "a".repeat(40),
    shortSha: "aaaaaaa",
    authorName: "A",
    authorEmail: "a@example.com",
    authorDate: "2026-01-01T00:00:00Z",
    committerDate: "2026-01-01T00:00:00Z",
    parents: ["x"],
    subject,
    body: "",
    changes: [],
    isMerge: false,
    ...overrides,
  });

  it("understands Conventional Commits types and aliases", () => {
    expect(classifyCommit(base("feat(core): add a thing"))).toBe("feat");
    expect(classifyCommit(base("feature!: breaking"))).toBe("feat");
    expect(classifyCommit(base("fix(ui): correct alignment"))).toBe("fix");
    expect(classifyCommit(base("bugfix: patch"))).toBe("fix");
    expect(classifyCommit(base("docs: update guide"))).toBe("docs");
    expect(classifyCommit(base("doc: typo"))).toBe("docs");
    expect(classifyCommit(base("perf: faster path"))).toBe("perf");
    expect(classifyCommit(base("ci: bump action"))).toBe("ci");
    expect(classifyCommit(base("release: v1.0.0"))).toBe("chore");
    expect(classifyCommit(base("custom: unknown type"))).toBe("other");
  });

  it("understands merges and Chinese phrasing fallbacks", () => {
    expect(classifyCommit(base("Merge pull request #1", { isMerge: true, parents: ["a", "b"] }))).toBe("merge");
    expect(classifyCommit(base("Merge branch 'main'"))).toBe("merge");
    expect(classifyCommit(base("修复登录页崩溃"))).toBe("fix");
    expect(classifyCommit(base("新增深色模式"))).toBe("feat");
    expect(classifyCommit(base("重构缓存模块"))).toBe("refactor");
    expect(classifyCommit(base("更新设计文档"))).toBe("docs");
    expect(classifyCommit(base("添加单元测试"))).toBe("feat");
    expect(classifyCommit(base("随便写一句"))).toBe("other");
  });
});

describe("CLI argument parsing", () => {
  it("exposes helpful text with examples", () => {
    expect(HELP_TEXT).toContain("RepoRadio");
    expect(HELP_TEXT).toContain("--max-commits");
    expect(HELP_TEXT).toContain("不联网");
  });

  it("parses defaults and positional input", () => {
    const options = parseArgs([]);
    expect(options).toMatchObject({ input: ".", output: "reporadio.html", maxCommits: 4000, json: false, transcript: false, open: false });
    expect(parseArgs(["./repo"]).input).toBe("./repo");
    expect(parseArgs(["--", "-strange-dir"]).input).toBe("-strange-dir");
  });

  it("supports inline and separate values", () => {
    const options = parseArgs(["-o", "out/film.html", "--max-commits=25", "--title=My Film", "--source=https://example.com/a", "--open", "--quiet", "repo"]);
    expect(options).toMatchObject({
      input: "repo",
      output: "out/film.html",
      maxCommits: 25,
      title: "My Film",
      source: "https://example.com/a",
      open: true,
      quiet: true,
    });
    expect(parseArgs(["--max-commits", "0"]).maxCommits).toBe(0);
    expect(parseArgs(["-h"]).help).toBe(true);
    expect(parseArgs(["-v"]).version).toBe(true);
    expect(parseArgs(["--json"]).json).toBe(true);
    expect(parseArgs(["--transcript"]).transcript).toBe(true);
  });

  it("rejects invalid or conflicting flags with an actionable error", () => {
    const cases: string[][] = [
      ["--unknown"],
      ["--max-commits", "-3"],
      ["--max-commits=1.5"],
      ["--max-commits"],
      ["-o"],
      ["--title"],
      ["--json", "--transcript"],
      ["one", "two"],
      ["--max-commits=99999999999999999999999999999999999"],
    ];
    for (const argv of cases) {
      expect(() => parseArgs(argv)).toThrow(RepoRadioError);
      try {
        parseArgs(argv);
      } catch (error) {
        expect((error as RepoRadioError).code).toBe("INVALID_OPTION");
      }
    }
  });
});

describe("markdown exports", () => {
  it("renders a transcript and summary containing grounded facts", async () => {
    const { repo } = makeDemoFixture();
    const report = await analyzeRepository(repo, {
      title: "Signal Garden",
      source: "https://example.com/signal-garden",
    });
    const transcript = renderTranscriptMarkdown(report);
    expect(transcript).toContain("# 《Signal Garden》仓库纪录片");
    expect(transcript).toContain("## 片头 · 第一次按下录音键");
    expect(transcript).toContain("## 终幕 · 未完待续");
    expect(transcript).toContain("src/index.ts");
    expect(transcript).toContain("[原始仓库](https://example.com/signal-garden)");
    expect(transcript).toContain("由 [RepoRadio]");
    expect(transcript).toContain("数据附录");
    expect(transcript).not.toContain("@example.com");

    const summary = renderSummaryMarkdown(report);
    expect(summary).toContain("【RepoRadio 仓库电台】");
    expect(summary).toContain("Signal Garden");
    expect(summary).toContain("原始仓库：https://example.com/signal-garden");
    expect(summary).toContain("零 API Key");
    expect(summarizeForTerminal(report)).toContain("Signal Garden");
  });
});
