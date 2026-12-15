import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

export default defineConfig({
  plugins: [react()],
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
  },
  build: {
    outDir: "dist/report",
    emptyOutDir: true,
    cssCodeSplit: false,
    assetsInlineLimit: 20_000_000,
    target: "es2020",
    lib: {
      entry: resolve(__dirname, "src/report/main.tsx"),
      name: "RepoRadioReport",
      formats: ["iife"],
      fileName: () => "report.js",
      cssFileName: "report",
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
