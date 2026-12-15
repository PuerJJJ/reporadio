#!/usr/bin/env node
/**
 * Copy the built landing site to site-dist/ for GitHub Pages' branch source
 * (main → /site-dist). Keeps source and deployed artifacts separate.
 */
import { cpSync, existsSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "site", "dist");
const target = join(root, "site-dist");
if (!existsSync(join(source, "index.html"))) {
  console.error("site/dist is missing — run pnpm run build:site first.");
  process.exit(1);
}
rmSync(target, { recursive: true, force: true });
cpSync(source, target, { recursive: true });
writeFileSync(join(target, ".nojekyll"), "");
console.log("site-dist/ is ready for GitHub Pages.");
