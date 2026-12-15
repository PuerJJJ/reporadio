import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { RepoRadioError } from "./errors.js";
import type { ReportAssets } from "./html.js";

/**
 * Load the prebuilt browser bundle and stylesheet that sit next to the CLI.
 * Source-tree callers can pass their own assets to renderReportHtml directly.
 */
export async function loadReportAssets(baseDirectory?: string): Promise<ReportAssets> {
  const here = baseDirectory ?? dirname(fileURLToPath(import.meta.url));
  const candidates = [join(here, "report"), join(here, "..", "report"), join(here, "..", "..", "dist", "report")];
  for (const dir of candidates) {
    try {
      const [script, styles] = await Promise.all([
        readFile(join(dir, "report.js"), "utf8"),
        readFile(join(dir, "report.css"), "utf8"),
      ]);
      if (!script.trim() || !styles.trim()) continue;
      return { script, styles };
    } catch {
      // Try the next candidate directory.
    }
  }
  throw new RepoRadioError("BUILD_MISSING", "没有找到报告界面资源（dist/report/report.js 与 report.css）。", {
    hint: "如果你从源码运行，请先执行 pnpm build；如果通过 npm 安装，请重新安装完整包。",
  });
}
