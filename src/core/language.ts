const EXTENSION_LANGUAGES: Record<string, string> = {
  ts: "TypeScript",
  tsx: "TypeScript",
  mts: "TypeScript",
  cts: "TypeScript",
  js: "JavaScript",
  jsx: "JavaScript",
  mjs: "JavaScript",
  cjs: "JavaScript",
  rs: "Rust",
  go: "Go",
  py: "Python",
  pyi: "Python",
  rb: "Ruby",
  java: "Java",
  kt: "Kotlin",
  kts: "Kotlin",
  swift: "Swift",
  c: "C",
  h: "C",
  cc: "C++",
  cpp: "C++",
  cxx: "C++",
  hpp: "C++",
  hh: "C++",
  cs: "C#",
  php: "PHP",
  vue: "Vue",
  svelte: "Svelte",
  html: "HTML",
  htm: "HTML",
  css: "CSS",
  scss: "CSS",
  sass: "CSS",
  less: "CSS",
  md: "Markdown",
  mdx: "Markdown",
  json: "JSON",
  jsonc: "JSON",
  yml: "YAML",
  yaml: "YAML",
  toml: "TOML",
  xml: "XML",
  sh: "Shell",
  bash: "Shell",
  zsh: "Shell",
  fish: "Shell",
  ps1: "PowerShell",
  sql: "SQL",
  zig: "Zig",
  lua: "Lua",
  dart: "Dart",
  ex: "Elixir",
  exs: "Elixir",
  erl: "Erlang",
  hs: "Haskell",
  scala: "Scala",
  clj: "Clojure",
  cljs: "Clojure",
  r: "R",
  jl: "Julia",
  sol: "Solidity",
  tex: "TeX",
  proto: "Protocol Buffers",
  graphql: "GraphQL",
  gql: "GraphQL",
  prisma: "Prisma",
  nix: "Nix",
  tf: "Terraform",
  hcl: "HCL",
  txt: "文本",
  rst: "reStructuredText",
  vim: "Vim Script",
  wasm: "WebAssembly",
  wat: "WebAssembly",
  bat: "Batchfile",
  cmd: "Batchfile",
};

const BASENAME_LANGUAGES: Record<string, string> = {
  dockerfile: "Dockerfile",
  makefile: "Makefile",
  gnumakefile: "Makefile",
  cmakelists: "CMake",
  "cmakelists.txt": "CMake",
  justfile: "Just",
  rakefile: "Ruby",
  gemfile: "Ruby",
  podfile: "Ruby",
  vagrantfile: "Ruby",
  "cargo.lock": "TOML",
  "go.mod": "Go Module",
  "go.sum": "Go Module",
};

/** Map a repository-relative path to a friendly language name. */
export function detectLanguage(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/").toLowerCase();
  const base = normalized.slice(normalized.lastIndexOf("/") + 1);
  if (BASENAME_LANGUAGES[base]) return BASENAME_LANGUAGES[base]!;
  if (base.startsWith("dockerfile.")) return "Dockerfile";
  if (base.startsWith("makefile.")) return "Makefile";

  const lastDot = base.lastIndexOf(".");
  if (lastDot <= 0) return "其他";
  const ext = base.slice(lastDot + 1);
  return EXTENSION_LANGUAGES[ext] ?? "其他";
}

/** Languages conventionally treated as documentation or data for display grouping. */
export const DATA_LANGUAGES = new Set(["JSON", "YAML", "TOML", "XML", "Markdown"]);

const ASSET_EXTENSIONS = new Set([
  "png", "jpg", "jpeg", "gif", "webp", "avif", "ico", "bmp", "tiff", "tif", "psd", "ai", "eps", "svg",
  "woff", "woff2", "ttf", "otf", "eot", "mp3", "mp4", "wav", "ogg", "webm", "mov", "avi", "mkv",
  "pdf", "zip", "gz", "tgz", "bz2", "xz", "7z", "rar", "jar", "class",
]);

const LOCKFILE_NAMES = new Set([
  "package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb",
  "go.sum", "uv.lock", "poetry.lock", "cargo.lock", "composer.lock", "gemfile.lock", "flake.lock",
  "pipfile.lock", "podfile.lock", "mix.lock", "pubspec.lock", "gradle.lockfile",
]);

function baseName(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/").toLowerCase();
  return normalized.slice(normalized.lastIndexOf("/") + 1);
}

function extensionOf(base: string): string {
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot + 1) : "";
}

/** Binary assets, fonts, media and archives are left out of the "code terrain". */
export function isAssetFile(filePath: string): boolean {
  return ASSET_EXTENSIONS.has(extensionOf(baseName(filePath)));
}

/** Dependency lockfiles are real churn, but they are noise in a story about code. */
export function isLockfile(filePath: string): boolean {
  const base = baseName(filePath);
  return LOCKFILE_NAMES.has(base) || base.endsWith(".lock") || base.endsWith(".lockb");
}

export function isMinifiedFile(filePath: string): boolean {
  const base = baseName(filePath);
  return /\.min\.(?:js|mjs|cjs|css)$/.test(base) || base.endsWith(".map");
}

/** Files counted in the language map and language churn. */
export function isLanguageFile(filePath: string): boolean {
  if (isAssetFile(filePath) || isLockfile(filePath) || isMinifiedFile(filePath)) return false;
  // Unknown extensions are usually binaries or project-specific data, not code terrain.
  return detectLanguage(filePath) !== "其他";
}

/** Files ignored when ranking hotspots and file co-change pairs. */
export function isChurnNoise(filePath: string): boolean {
  return isLockfile(filePath) || isAssetFile(filePath) || isMinifiedFile(filePath);
}
