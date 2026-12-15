import { afterAll, describe, expect, it } from "vitest";
import { analyzeRepository } from "../src/core/analyzer.js";
import { RepoRadioError } from "../src/core/errors.js";
import { readRepository, resolveRepository } from "../src/core/git.js";
import { cleanupTempDirs, commitFile, commitFiles, initFixtureRepo, makeDemoFixture, makeTempDir, runGit } from "./helpers/repo.js";

afterAll(() => cleanupTempDirs());

describe("analyzeRepository on a real git fixture", () => {
  it("reads the full history and identifies the cast", async () => {
    const { repo } = makeDemoFixture();
    const report = await analyzeRepository(repo);

    expect(report.schemaVersion).toBe(1);
    expect(report.generator.name).toBe("reporadio");
    expect(report.repo.name).toMatch(/^reporadio-test-/);
    expect(report.repo.totalCommits).toBe(7);
    expect(report.repo.commitsAnalyzed).toBe(7);
    expect(report.repo.truncated).toBe(false);
    expect(report.repo.branch).toBe("main");
    expect(report.repo.activeDays).toBe(6);
    expect(report.repo.trackedFiles).toBe(7);
    expect(report.repo.insertions).toBeGreaterThan(0);
    expect(report.repo.deletions).toBeGreaterThan(0);

    expect(report.cast.totalAuthors).toBe(3);
    expect(report.cast.top.map((a) => [a.name, a.commits])).toEqual([
      ["Alice", 4],
      ["Bob", 2],
      ["Charlie", 1],
    ]);
    expect(report.cast.busFactor).toBe(1);
    expect(report.cast.topAuthorShare).toBeCloseTo(4 / 7, 5);
    expect(report.cast.passersby).toBe(1);
    expect(report.cast.top[0]?.id).toMatch(/^[0-9a-f]{10}$/);
    // Emails never enter the public report.
    expect(JSON.stringify(report)).not.toContain("@example.com");
  });

  it("extracts timeline, rhythms, languages, hotspots and couplings from the same history", async () => {
    const { repo } = makeDemoFixture();
    const report = await analyzeRepository(repo);

    expect(report.timeline.unit).toBe("week");
    expect(report.timeline.buckets.reduce((sum, b) => sum + b.commits, 0)).toBe(7);
    expect(report.timeline.peakCommits).toBe(4);
    expect(report.timeline.buckets.some((b) => b.commits === 0)).toBe(true);
    expect(report.timeline.busiestDay?.commits).toBe(2);
    expect(report.timeline.busiestDay?.date).toMatch(/^2026-/);

    expect(report.rhythms.weekday).toHaveLength(7);
    expect(report.rhythms.hour).toHaveLength(24);
    expect(report.rhythms.weekday.reduce((a, b) => a + b, 0)).toBe(7);
    expect(report.rhythms.hour.reduce((a, b) => a + b, 0)).toBe(7);
    expect(report.rhythms.longestGapDays).toBeGreaterThan(0);
    expect(report.repo.timezoneLabel).toBe("UTC+08:00");

    const languageNames = report.languages.map((lang) => lang.name);
    expect(languageNames[0]).toBe("TypeScript");
    expect(languageNames).toContain("Markdown");
    expect(languageNames).toContain("CSS");
    expect(languageNames).toContain("JSON");
    expect(report.languages.reduce((sum, l) => sum + l.share, 0)).toBeCloseTo(1, 5);

    expect(report.hotspots[0]?.path).toBe("src/index.ts");
    expect(report.hotspots[0]?.touches).toBe(4);
    expect(report.hotspots[0]?.authors).toBe(3);
    expect(report.couplings[0]?.files).toEqual(["src/index.ts", "src/util.ts"]);
    expect(report.couplings[0]?.together).toBe(2);
    expect(report.couplings[0]?.score).toBeCloseTo(2 / 3, 5);
  });

  it("classifies commit messages and builds observations", async () => {
    const { repo } = makeDemoFixture();
    const report = await analyzeRepository(repo);
    const counts = Object.fromEntries(report.composition.map((item) => [item.type, item.count]));
    expect(counts).toMatchObject({ feat: 3, fix: 1, test: 1, docs: 1, refactor: 1 });
    expect(report.composition[0]).toMatchObject({ type: "feat", label: "功能", count: 3 });
    expect(report.composition.reduce((sum, item) => sum + item.count, 0)).toBe(7);

    const observationIds = report.observations.map((item) => item.id);
    expect(observationIds).toContain("bus-factor");
    expect(observationIds).toContain("story-genre");
    expect(observationIds).toContain("prime-time");
    expect(observationIds).toContain("co-change");
    expect(report.observations.find((item) => item.id === "bus-factor")?.tone).toBe("caution");
    expect(report.motifs.some((item) => item.word === "core")).toBe(true);
  });

  it("chooses highlights without repeating the initial commit", async () => {
    const { repo, commits } = makeDemoFixture();
    const report = await analyzeRepository(repo);
    expect(report.initialCommit.sha).toBe(commits[0]);
    expect(report.initialCommit.isInitial).toBe(true);
    expect(report.initialCommit.subject).toBe("feat: initial scaffold");
    expect(report.highlights.length).toBeGreaterThan(0);
    expect(report.highlights.every((item) => !item.isInitial && item.sha !== commits[0])).toBe(true);
    expect(report.highlights.length).toBeLessThanOrEqual(2);
  });

  it("sanitizes title and source options", async () => {
    const { repo } = makeDemoFixture();
    const report = await analyzeRepository(repo, {
      title: "  Signal   Garden\n",
      source: "https://secret:token@example.com/owner/repo.git",
    });
    expect(report.repo.name).toBe("Signal Garden");
    expect(report.repo.source).toBe("https://example.com/owner/repo.git");
    expect(JSON.stringify(report)).not.toContain("secret");
    expect(JSON.stringify(report)).not.toContain("token");
  });
});

describe("narrative generation", () => {
  it("produces five grounded chapters with real names, dates and estimates", async () => {
    const { repo } = makeDemoFixture();
    const report = await analyzeRepository(repo);
    const { narrative } = report;

    expect(narrative.chapters.map((chapter) => chapter.id)).toEqual(["opening", "rhythm", "cast", "terrain", "epilogue"]);
    expect(narrative.chapters).toHaveLength(5);
    expect(narrative.wordCount).toBeGreaterThan(250);
    expect(narrative.runtimeSeconds).toBeGreaterThan(30);
    expect(narrative.runtimeLabel).toMatch(/约/);
    expect(narrative.genre).toContain("公路片");
    expect(narrative.title).toContain(report.repo.name);
    expect(narrative.logline).toContain("Alice");
    expect(narrative.logline).toContain("7 次提交");

    const all = narrative.chapters.flatMap((chapter) => chapter.sentences).join("");
    expect(all).toContain("2026年1月5日");
    expect(all).toContain("Alice");
    expect(all).toContain("Bob");
    expect(all).toContain("src/index.ts");
    expect(all).toContain("TypeScript");
    expect(all).toContain("7 次提交");
    expect(all).toContain("这里是 RepoRadio，感谢收听。");
    expect(all).not.toContain("undefined");
    expect(all).not.toContain("NaN");
    for (const chapter of narrative.chapters) {
      expect(chapter.estimatedSeconds).toBeGreaterThan(0);
      expect(chapter.estimatedLabel).toMatch(/约/);
      expect(chapter.sentences.length).toBeGreaterThan(0);
    }
  });

  it("adapts to a single-commit repository without breaking the plot", async () => {
    const dir = initFixtureRepo(makeTempDir(), "main");
    commitFile(dir, {
      path: "hello.txt",
      content: "hello\n",
      message: "chore: first frame",
      author: "Solo Dev",
      date: "2026-12-01T12:00:00+08:00",
    });
    const report = await analyzeRepository(dir);
    expect(report.repo.commitsAnalyzed).toBe(1);
    expect(report.repo.ageDays).toBe(0);
    expect(report.timeline.buckets).toHaveLength(1);
    expect(report.timeline.unit).toBe("hour");
    expect(report.couplings).toHaveLength(0);
    expect(report.cast.busFactor).toBe(1);
    expect(report.narrative.genre).toBe("刚开机的花絮");
    expect(report.observations.find((item) => item.id === "bus-factor")?.title).toBe("独角戏");
    const all = report.narrative.chapters.flatMap((chapter) => chapter.sentences).join("");
    expect(all).toContain("Solo Dev");
    expect(all).toContain("只有一次提交");
    expect(all).not.toContain("undefined");
  });

  it("is deterministic apart from generatedAt", async () => {
    const { repo } = makeDemoFixture();
    const a = await analyzeRepository(repo, { now: new Date("2026-12-15T00:00:00Z") });
    const b = await analyzeRepository(repo, { now: new Date("2026-12-16T00:00:00Z") });
    expect({ ...a, generatedAt: "" }).toEqual({ ...b, generatedAt: "" });
    expect(a.generatedAt).not.toBe(b.generatedAt);
  });
});

describe("commit limits and error states", () => {
  it("analyzes only the most recent N commits and marks the report as truncated", async () => {
    const { repo, commits } = makeDemoFixture();
    const report = await analyzeRepository(repo, { maxCommits: 2 });
    expect(report.repo.totalCommits).toBe(7);
    expect(report.repo.commitsAnalyzed).toBe(2);
    expect(report.repo.truncated).toBe(true);
    expect(report.initialCommit.sha).toBe(commits[5]);
    expect(report.options.maxCommits).toBe(2);
    expect(report.timeline.buckets.reduce((sum, b) => sum + b.commits, 0)).toBe(2);
    expect(report.narrative.chapters[0]?.sentences.join("")).toContain("最近 2 次提交");
  });

  it("treats maxCommits 0 as unlimited", async () => {
    const { repo } = makeDemoFixture();
    const report = await analyzeRepository(repo, { maxCommits: 0 });
    expect(report.repo.commitsAnalyzed).toBe(7);
    expect(report.repo.truncated).toBe(false);
  });

  it("rejects directories that are not git repositories", async () => {
    const dir = makeTempDir();
    await expect(analyzeRepository(dir)).rejects.toMatchObject({ code: "NOT_A_REPOSITORY" });
    await expect(resolveRepository(dir)).rejects.toBeInstanceOf(RepoRadioError);
  });

  it("rejects an initialized repository with no commits", async () => {
    const dir = initFixtureRepo(makeTempDir());
    await expect(analyzeRepository(dir)).rejects.toMatchObject({ code: "EMPTY_REPOSITORY" });
  });

  it("rejects invalid commit limits before reading", async () => {
    await expect(analyzeRepository(".", { maxCommits: -1 })).rejects.toMatchObject({ code: "INVALID_OPTION" });
    await expect(analyzeRepository(".", { maxCommits: 1.5 })).rejects.toMatchObject({ code: "INVALID_OPTION" });
  });
});

describe("git edge cases", () => {
  it("records a real rename under its new path", async () => {
    const dir = initFixtureRepo(makeTempDir());
    const original = [
      "export function add(a: number, b: number) {",
      "  return a + b;",
      "}",
      "",
      "export const marker = 'rename-me';",
      "export const keepOne = 1;",
      "export const keepTwo = 2;",
      "export const keepThree = 3;",
      "export const keepFour = 4;",
      "export const keepFive = 5;",
      "",
    ].join("\n");
    commitFile(dir, { path: "src/old.ts", content: original, message: "feat: initial", author: "Alice", date: "2026-04-01T10:00:00+08:00" });
    runGit(dir, ["mv", "src/old.ts", "src/new.ts"]);
    commitFile(dir, { path: "src/new.ts", content: `${original}\nexport const extra = true;\n`, message: "refactor: rename file", author: "Alice", date: "2026-04-02T10:00:00+08:00" });
    const raw = await readRepository(dir);
    expect(raw.truncated).toBe(false);
    const last = raw.commits.at(-1);
    expect(last?.changes.map((c) => c.path)).toContain("src/new.ts");
    const report = await analyzeRepository(dir);
    expect(report.hotspots.map((h) => h.path)).toContain("src/new.ts");
    // The rename commit is attributed to the new path; the old path may still
    // appear from the commit that originally created it.
    expect(report.hotspots.some((h) => h.path.includes("=>") || h.path.includes("{"))).toBe(false);
  });

  it("handles a merge commit and counts it in composition", async () => {
    const dir = initFixtureRepo(makeTempDir());
    commitFile(dir, { path: "README.md", content: "# Base\n", message: "feat: base", author: "Alice", date: "2026-05-01T09:00:00+08:00" });
    runGit(dir, ["checkout", "-q", "-b", "feature"]);
    commitFile(dir, { path: "feature.ts", content: "export const feature = true;\n", message: "feat: add feature", author: "Bob", date: "2026-05-02T09:00:00+08:00" });
    runGit(dir, ["checkout", "-q", "main"]);
    commitFile(dir, { path: "main.ts", content: "export const main = true;\n", message: "fix: update main", author: "Alice", date: "2026-05-03T09:00:00+08:00" });
    runGit(dir, ["merge", "--no-ff", "-m", "Merge branch 'feature'", "feature"], {
      GIT_AUTHOR_NAME: "Alice",
      GIT_AUTHOR_EMAIL: "alice@example.com",
      GIT_AUTHOR_DATE: "2026-05-04T09:00:00+08:00",
      GIT_COMMITTER_NAME: "Alice",
      GIT_COMMITTER_EMAIL: "alice@example.com",
      GIT_COMMITTER_DATE: "2026-05-04T09:00:00+08:00",
    });
    const raw = await readRepository(dir);
    expect(raw.commits).toHaveLength(4);
    expect(raw.commits.at(-1)?.isMerge).toBe(true);
    const report = await analyzeRepository(dir);
    expect(report.repo.totalCommits).toBe(4);
    expect(report.composition.find((item) => item.type === "merge")?.count).toBe(1);
    expect(report.hotspots.map((h) => h.path)).toEqual(expect.arrayContaining(["feature.ts", "main.ts", "README.md"]));
  });

  it("merges one author using multiple emails and ignores lockfile noise in hotspots", async () => {
    const dir = initFixtureRepo(makeTempDir());
    commitFile(dir, { path: "src/app.ts", content: "export const app = 1;\n", message: "feat: app", author: "Mina", email: "mina@one.dev", date: "2026-06-01T09:00:00+08:00" });
    commitFile(dir, { path: "package-lock.json", content: '{"lockfileVersion":3,"packages":{"a":"1"}}\n'.repeat(30), message: "chore: lock deps", author: "Mina", email: "mina@two.dev", date: "2026-06-02T09:00:00+08:00" });
    commitFile(dir, { path: "package-lock.json", content: '{"lockfileVersion":3,"packages":{"a":"2","b":"3"}}\n'.repeat(80), message: "chore: lock deps again", author: "Mina", email: "mina@one.dev", date: "2026-06-03T09:00:00+08:00" });
    commitFile(dir, { path: "assets/logo.png", content: "not really a png but binary-ish huge file\n".repeat(100), message: "feat: add logo", author: "Mina", email: "mina@two.dev", date: "2026-06-04T09:00:00+08:00" });
    const report = await analyzeRepository(dir);
    expect(report.cast.totalAuthors).toBe(1);
    expect(report.cast.top[0]).toMatchObject({ name: "Mina", commits: 4, share: 1 });
    expect(report.cast.top[0]?.insertions).toBeGreaterThan(100);
    expect(report.hotspots.map((h) => h.path)).toEqual(["src/app.ts"]);
    expect(report.languages.map((l) => l.name)).not.toContain("PNG");
    expect(report.languages.map((l) => l.name)).not.toContain("LOCK");
    expect(report.languages.map((l) => l.name)).not.toContain("JSON");
    expect(report.hotspots.some((h) => h.path.includes("lock") || h.path.includes("logo"))).toBe(false);
    expect(JSON.stringify(report)).not.toContain("mina@");
  });

  it("supports a bare repository", async () => {
    const { repo } = makeDemoFixture();
    const bare = makeTempDir();
    runGit(bare, ["clone", "--quiet", "--bare", repo, joinBare(bare)]);
    const report = await analyzeRepository(joinBare(bare));
    expect(report.repo.totalCommits).toBe(7);
    expect(report.cast.totalAuthors).toBe(3);
  });
});

function joinBare(dir: string): string {
  return `${dir}/mirror.git`;
}
