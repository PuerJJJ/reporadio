import {
  RepoRadioError,
  VERSION,
  analyzeRepository,
  loadReportAssets,
  renderReportHtml,
  renderTranscriptMarkdown
} from "./chunk-6AX3OTNP.js";

// src/cli.ts
import { spawn } from "child_process";
import { mkdir, writeFile } from "fs/promises";
import { dirname, relative, resolve } from "path";
function parseArgs(argv) {
  const options = {
    input: ".",
    output: "reporadio.html",
    open: false,
    json: false,
    transcript: false,
    maxCommits: 4e3,
    quiet: false,
    help: false,
    version: false
  };
  const positional = [];
  let endOfFlags = false;
  const takeValue = (flag, index, inline) => {
    if (inline !== void 0) return { value: inline, nextIndex: index };
    const value = argv[index + 1];
    if (value === void 0 || value === "") {
      throw new RepoRadioError("INVALID_OPTION", `${flag} \u540E\u9762\u9700\u8981\u4E00\u4E2A\u503C\u3002`);
    }
    return { value, nextIndex: index + 1 };
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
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
    const inline = eq >= 0 ? arg.slice(eq + 1) : void 0;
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
          throw new RepoRadioError("INVALID_OPTION", "--max-commits \u9700\u8981\u4E00\u4E2A\u5927\u4E8E\u7B49\u4E8E 0 \u7684\u6574\u6570\u3002");
        }
        const value = Number.parseInt(taken.value, 10);
        if (!Number.isSafeInteger(value)) {
          throw new RepoRadioError("INVALID_OPTION", "--max-commits \u7684\u6570\u503C\u8FC7\u5927\u3002");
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
        throw new RepoRadioError("INVALID_OPTION", `\u4E0D\u8BA4\u8BC6\u7684\u9009\u9879\uFF1A${flag}`, {
          hint: "\u8FD0\u884C reporadio --help \u67E5\u770B\u53EF\u7528\u9009\u9879\u3002"
        });
    }
  }
  if (positional.length > 1) {
    throw new RepoRadioError("INVALID_OPTION", "\u4E00\u6B21\u53EA\u80FD\u5206\u6790\u4E00\u4E2A\u4ED3\u5E93\u3002", {
      hint: "\u5982\u679C\u8DEF\u5F84\u91CC\u6709\u7A7A\u683C\uFF0C\u8BF7\u7528\u5F15\u53F7\u628A\u5B83\u5305\u8D77\u6765\u3002"
    });
  }
  if (positional[0]) options.input = positional[0];
  if (options.json && options.transcript) {
    throw new RepoRadioError("INVALID_OPTION", "--json \u4E0E --transcript \u4E00\u6B21\u53EA\u80FD\u9009\u4E00\u4E2A\u3002");
  }
  return options;
}
var HELP_TEXT = `RepoRadio \xB7 \u4ED3\u5E93\u7535\u53F0 v${VERSION}
\u7ED9\u6BCF\u4E2A\u4ED3\u5E93\uFF0C\u4E00\u90E8\u6709\u58F0\u4F20\u8BB0\u3002

\u7528\u6CD5
  reporadio [\u4ED3\u5E93\u8DEF\u5F84\u6216 Git URL] [\u9009\u9879]

\u9009\u9879
  -o, --output <file>       HTML \u8F93\u51FA\u4F4D\u7F6E\uFF08\u9ED8\u8BA4 reporadio.html\uFF09
      --open                \u751F\u6210\u540E\u7528\u9ED8\u8BA4\u6D4F\u89C8\u5668\u6253\u5F00
      --max-commits <n>     \u5206\u6790\u6700\u8FD1 n \u6B21\u63D0\u4EA4\uFF1B0 \u8868\u793A\u5168\u90E8\uFF08\u9ED8\u8BA4 4000\uFF09
      --title <name>        \u81EA\u5B9A\u4E49\u7247\u4E2D\u7684\u4ED3\u5E93\u540D
      --source <url>        \u5728\u7247\u5C3E\u6807\u6CE8\u539F\u59CB\u4ED3\u5E93\u94FE\u63A5
      --transcript          \u628A\u5B8C\u6574\u65C1\u767D\u6587\u5B57\u7A3F\uFF08Markdown\uFF09\u6253\u5370\u5230\u6807\u51C6\u8F93\u51FA
      --json                \u628A\u5B8C\u6574\u5206\u6790\u6570\u636E\uFF08JSON\uFF09\u6253\u5370\u5230\u6807\u51C6\u8F93\u51FA
  -q, --quiet               \u4E0D\u6253\u5370\u7EC8\u7AEF\u5236\u4F5C\u8FDB\u5EA6
  -h, --help                \u663E\u793A\u8FD9\u4EFD\u5E2E\u52A9
  -v, --version             \u663E\u793A\u7248\u672C\u53F7

\u793A\u4F8B
  reporadio .                              \u4E3A\u5F53\u524D\u4ED3\u5E93\u5236\u4F5C\u7EAA\u5F55\u7247
  reporadio . --open                       \u751F\u6210\u5E76\u7ACB\u523B\u6253\u5F00
  reporadio https://github.com/honojs/hono \u5206\u6790\u4E00\u4E2A\u8FDC\u7A0B\u4ED3\u5E93
  reporadio . --transcript > script.md     \u5BFC\u51FA\u65C1\u767D\u6587\u5B57\u7A3F
  reporadio . --max-commits 0 --json       \u8F93\u51FA\u5B8C\u6574 JSON

\u6240\u6709\u5206\u6790\u90FD\u5728\u672C\u673A\u5B8C\u6210\uFF1A\u4E0D\u8054\u7F51\u3001\u4E0D\u8C03\u7528\u6A21\u578B\u3001\u4E0D\u4E0A\u4F20\u4EE3\u7801\u3002
\u751F\u6210\u7684 HTML \u662F\u5355\u4E2A\u79BB\u7EBF\u6587\u4EF6\uFF0C\u53EF\u4EE5\u76F4\u63A5\u53D1\u7ED9\u670B\u53CB\u6216\u653E\u8FDB Pages\u3002
`;
async function main(argv) {
  const options = parseArgs(argv);
  if (options.help) {
    process.stdout.write(HELP_TEXT);
    return;
  }
  if (options.version) {
    process.stdout.write(`${VERSION}
`);
    return;
  }
  const report = await analyzeRepository(options.input, {
    maxCommits: options.maxCommits,
    title: options.title,
    source: options.source
  });
  if (options.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}
`);
    return;
  }
  if (options.transcript) {
    process.stdout.write(renderTranscriptMarkdown(report));
    return;
  }
  const quiet = options.quiet || process.env.REPORADIO_QUIET === "1";
  const say = (text = "") => {
    if (!quiet) process.stderr.write(`${text}
`);
  };
  const color = process.stderr.isTTY && !process.env.NO_COLOR;
  const accent = (text) => color ? `\x1B[38;5;166m${text}\x1B[0m` : text;
  const dim = (text) => color ? `\x1B[2m${text}\x1B[0m` : text;
  const bold = (text) => color ? `\x1B[1m${text}\x1B[0m` : text;
  const rule = "\u2500".repeat(54);
  if (!quiet) {
    say("");
    say(`${accent("\u25C9")} ${bold("RepoRadio")} ${dim(`\u4ED3\u5E93\u7535\u53F0 \xB7 v${VERSION}`)}`);
    say(dim(rule));
    say(`  ${dim("\u5236\u7247\u4EBA")}  ${report.repo.name}`);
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
    throw new RepoRadioError("IO_FAILED", `\u5199\u5165 ${outputPath} \u5931\u8D25\uFF1A${error.message}`, {
      hint: "\u8BF7\u68C0\u67E5\u76EE\u6807\u76EE\u5F55\u662F\u5426\u5B58\u5728\u5199\u5165\u6743\u9650\u3002"
    });
  }
  if (!quiet) {
    say(`  ${dim("\u80F6\u7247\u76D8")}  ${fmt(report.repo.commitsAnalyzed)} \u6B21\u63D0\u4EA4 \xB7 ${fmt(report.cast.totalAuthors)} \u4F4D\u4F5C\u8005 \xB7 ${report.repo.ageLabel}`);
    say(`  ${dim("\u6210\u54C1\u58F0")}  ${report.narrative.chapters.length} \u5E55 \xB7 \u65C1\u767D${report.narrative.runtimeLabel}`);
    say(`  ${dim("\u8F93\u51FA")}    ${outputPath} ${dim(`(${formatBytes(Buffer.byteLength(html, "utf8"))})`)}`);
    say(dim(rule));
    const relativePath = relative(process.cwd(), outputPath);
    const displayPath = relativePath && !relativePath.startsWith("..") ? relativePath : outputPath;
    say(`${accent("\u25C9")} ${bold("\u9996\u6620\u5C31\u7EEA")}  ${dim(displayPath)}`);
    say(dim("  \u5355\u4E2A HTML\uFF0C\u65AD\u7F51\u4E5F\u80FD\u542C\u3001\u80FD\u770B\u3001\u80FD\u751F\u6210\u6D77\u62A5\u3002"));
    say("");
  }
  if (options.open) {
    openInBrowser(outputPath);
  }
}
function openInBrowser(filePath) {
  try {
    let command;
    let args;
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
      process.stderr.write("\u63D0\u793A\uFF1A\u6CA1\u80FD\u81EA\u52A8\u6253\u5F00\u6D4F\u89C8\u5668\uFF0C\u8BF7\u624B\u52A8\u6253\u5F00\u751F\u6210\u7684 HTML \u6587\u4EF6\u3002\n");
    });
    child.unref();
  } catch {
    process.stderr.write("\u63D0\u793A\uFF1A\u6CA1\u80FD\u81EA\u52A8\u6253\u5F00\u6D4F\u89C8\u5668\uFF0C\u8BF7\u624B\u52A8\u6253\u5F00\u751F\u6210\u7684 HTML \u6587\u4EF6\u3002\n");
  }
}
function fmt(value) {
  return value.toLocaleString("en-US");
}
function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
function summarizeForTerminal(report) {
  return `${report.repo.name} \xB7 ${report.narrative.runtimeLabel} \xB7 ${report.narrative.genre}`;
}
export {
  HELP_TEXT,
  main,
  parseArgs,
  summarizeForTerminal
};
