import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { analyzeRepository } from "./core/analyzer.js";
import { loadReportAssets } from "./core/assets.js";
import { RepoRadioError } from "./core/errors.js";
import { renderReportHtml } from "./core/html.js";
import { renderTranscriptMarkdown } from "./core/markdown.js";
import { VERSION } from "./core/meta.js";
import type { RepoReport } from "./core/types.js";

export interface CliOptions {
  input: string;
  output: string;
  open: boolean;
  json: boolean;
  transcript: boolean;
  maxCommits: number;
  title?: string;
  source?: string;
  quiet: boolean;
  help: boolean;
  version: boolean;
}

export function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    input: ".",
    output: "reporadio.html",
    open: false,
    json: false,
    transcript: false,
    maxCommits: 4000,
    quiet: false,
    help: false,
    version: false,
  };
  const positional: string[] = [];
  let endOfFlags = false;

  const takeValue = (flag: string, index: number, inline: string | undefined): { value: string; nextIndex: number } => {
    if (inline !== undefined) return { value: inline, nextIndex: index };
    const value = argv[index + 1];
    if (value === undefined || value === "") {
      throw new RepoRadioError("INVALID_OPTION", `${flag} 后面需要一个值。`);
    }
    return { value, nextIndex: index + 1 };
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (endOfFlags || !arg.startsWith("-") || arg === "-") {
      positional.push(arg);
      continue;
    }
    if (arg === "--") {
      endOfFlags = true;
      continue;
    }
    const eq = arg.indexOf("=");
    const flag = eq >= 0 ? arg.slice(0, eq) : arg;
    const inline = eq >= 0 ? arg.slice(eq + 1) : undefined;
    switch (flag) {
      case "-h":
      case "--help":
        options.help = true;
        break;
      case "-v":
      case "--version":
        options.version = true;
        break;
      case "--open":
        options.open = true;
        break;
      case "--json":
        options.json = true;
        break;
      case "--transcript":
        options.transcript = true;
        break;
      case "--quiet":
      case "-q":
        options.quiet = true;
        break;
      case "-o":
      case "--output": {
        const taken = takeValue(flag, i, inline);
        options.output = taken.value;
        i = taken.nextIndex;
        break;
      }
      case "--max-commits": {
        const taken = takeValue(flag, i, inline);
        if (!/^\d+$/.test(taken.value)) {
          throw new RepoRadioError("INVALID_OPTION", "--max-commits 需要一个大于等于 0 的整数。");
        }
        const value = Number.parseInt(taken.value, 10);
        if (!Number.isSafeInteger(value)) {
          throw new RepoRadioError("INVALID_OPTION", "--max-commits 的数值过大。");
        }
        options.maxCommits = value;
        i = taken.nextIndex;
        break;
      }
      case "--title": {
        const taken = takeValue(flag, i, inline);
        options.title = taken.value;
        i = taken.nextIndex;
        break;
      }
      case "--source": {
        const taken = takeValue(flag, i, inline);
        options.source = taken.value;
        i = taken.nextIndex;
        break;
      }
      default:
        throw new RepoRadioError("INVALID_OPTION", `不认识的选项：${flag}`, {
          hint: "运行 reporadio --help 查看可用选项。",
        });
    }
  }

  if (positional.length > 1) {
    throw new RepoRadioError("INVALID_OPTION", "一次只能分析一个仓库。", {
      hint: "如果路径里有空格，请用引号把它包起来。",
    });
  }
  if (positional[0]) options.input = positional[0];
  if (options.json && options.transcript) {
    throw new RepoRadioError("INVALID_OPTION", "--json 与 --transcript 一次只能选一个。");
  }
  return options;
}

export const HELP_TEXT = `RepoRadio · 仓库电台 v${VERSION}
给每个仓库，一部有声传记。

用法
  reporadio [仓库路径或 Git URL] [选项]

选项
  -o, --output <file>       HTML 输出位置（默认 reporadio.html）
      --open                生成后用默认浏览器打开
      --max-commits <n>     分析最近 n 次提交；0 表示全部（默认 4000）
      --title <name>        自定义片中的仓库名
      --source <url>        在片尾标注原始仓库链接
      --transcript          把完整旁白文字稿（Markdown）打印到标准输出
      --json                把完整分析数据（JSON）打印到标准输出
  -q, --quiet               不打印终端制作进度
  -h, --help                显示这份帮助
  -v, --version             显示版本号

示例
  reporadio .                              为当前仓库制作纪录片
  reporadio . --open                       生成并立刻打开
  reporadio https://github.com/honojs/hono 分析一个远程仓库
  reporadio . --transcript > script.md     导出旁白文字稿
  reporadio . --max-commits 0 --json       输出完整 JSON

所有分析都在本机完成：不联网、不调用模型、不上传代码。
生成的 HTML 是单个离线文件，可以直接发给朋友或放进 Pages。
`;

export async function main(argv: string[]): Promise<void> {
  const options = parseArgs(argv);
  if (options.help) {
    process.stdout.write(HELP_TEXT);
    return;
  }
  if (options.version) {
    process.stdout.write(`${VERSION}\n`);
    return;
  }

  const report = await analyzeRepository(options.input, {
    maxCommits: options.maxCommits,
    title: options.title,
    source: options.source,
  });

  if (options.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return;
  }
  if (options.transcript) {
    process.stdout.write(renderTranscriptMarkdown(report));
    return;
  }

  const quiet = options.quiet || process.env.REPORADIO_QUIET === "1";
  const say = (text = ""): void => {
    if (!quiet) process.stderr.write(`${text}\n`);
  };
  const color = process.stderr.isTTY && !process.env.NO_COLOR;
  const accent = (text: string): string => (color ? `\x1b[38;5;166m${text}\x1b[0m` : text);
  const dim = (text: string): string => (color ? `\x1b[2m${text}\x1b[0m` : text);
  const bold = (text: string): string => (color ? `\x1b[1m${text}\x1b[0m` : text);
  const rule = "─".repeat(54);

  if (!quiet) {
    say("");
    say(`${accent("◉")} ${bold("RepoRadio")} ${dim(`仓库电台 · v${VERSION}`)}`);
    say(dim(rule));
    say(`  ${dim("制片人")}  ${report.repo.name}`);
  }

  let assets;
  try {
    assets = await loadReportAssets();
  } catch (error) {
    if (error instanceof RepoRadioError && process.env.REPORADIO_DEBUG === "1") throw error;
    throw error;
  }
  const html = renderReportHtml(report, assets);
  const outputPath = resolve(process.cwd(), options.output);
  try {
    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, html, "utf8");
  } catch (error) {
    throw new RepoRadioError("IO_FAILED", `写入 ${outputPath} 失败：${(error as Error).message}`, {
      hint: "请检查目标目录是否存在写入权限。",
    });
  }

  if (!quiet) {
    say(`  ${dim("胶片盘")}  ${fmt(report.repo.commitsAnalyzed)} 次提交 · ${fmt(report.cast.totalAuthors)} 位作者 · ${report.repo.ageLabel}`);
    say(`  ${dim("成品声")}  ${report.narrative.chapters.length} 幕 · 旁白${report.narrative.runtimeLabel}`);
    say(`  ${dim("输出")}    ${outputPath} ${dim(`(${formatBytes(Buffer.byteLength(html, "utf8"))})`)}`);
    say(dim(rule));
    const relativePath = relative(process.cwd(), outputPath);
    const displayPath = relativePath && !relativePath.startsWith("..") ? relativePath : outputPath;
    say(`${accent("◉")} ${bold("首映就绪")}  ${dim(displayPath)}`);
    say(dim("  单个 HTML，断网也能听、能看、能生成海报。"));
    say("");
  }

  if (options.open) {
    openInBrowser(outputPath);
  }
}

function openInBrowser(filePath: string): void {
  try {
    let command: string;
    let args: string[];
    if (process.platform === "darwin") {
      command = "open";
      args = [filePath];
    } else if (process.platform === "win32") {
      command = "cmd";
      args = ["/c", "start", '""', filePath];
    } else {
      command = "xdg-open";
      args = [filePath];
    }
    const child = spawn(command, args, { stdio: "ignore", detached: true, windowsHide: true });
    child.on("error", () => {
      process.stderr.write("提示：没能自动打开浏览器，请手动打开生成的 HTML 文件。\n");
    });
    child.unref();
  } catch {
    process.stderr.write("提示：没能自动打开浏览器，请手动打开生成的 HTML 文件。\n");
  }
}

function fmt(value: number): string {
  return value.toLocaleString("en-US");
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** Exported for tests that want to inspect the progress/quiet path. */
export function summarizeForTerminal(report: RepoReport): string {
  return `${report.repo.name} · ${report.narrative.runtimeLabel} · ${report.narrative.genre}`;
}
