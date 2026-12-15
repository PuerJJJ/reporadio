#!/usr/bin/env node
import { main } from "../dist/cli.js";

main(process.argv.slice(2)).catch((error) => {
  const debug = process.env.REPORADIO_DEBUG === "1";
  if (debug && error?.stack) {
    console.error(error.stack);
  } else {
    console.error(`错误：${error?.message ?? String(error)}`);
    if (error?.hint) console.error(`提示：${error.hint}`);
  }
  process.exitCode = typeof error?.exitCode === "number" ? error.exitCode : 1;
});
