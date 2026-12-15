import rawDemo from "./demo-report.json";
import type { RepoReport } from "../../src/core/types.js";

export const demo = rawDemo as unknown as RepoReport;
export const demoChapters = demo.narrative.chapters;
export const INSTALL_COMMAND = "npx github:PuerJJJ/reporadio .";
export const REPO_URL = "https://github.com/PuerJJJ/reporadio";
export const DEMO_URL = "./demo/index.html";
