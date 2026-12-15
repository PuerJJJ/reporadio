import type { RepoReport } from "../core/types.js";

export interface ReportPayload {
  report: RepoReport;
  summaryMarkdown: string;
  transcriptMarkdown: string;
}

export type Theme = "paper" | "night";
