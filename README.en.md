# RepoRadio · 仓库电台

**Every repository deserves a documentary.**

RepoRadio is a local-first CLI that turns any Git repository into a self-contained, interactive documentary: five acts of grounded narration, real data visualisations, a transcript, a printable poster, and optional browser speech.

No API keys. No LLM. No telemetry. One HTML file that works offline.

[Live site](https://puerjjj.github.io/reporadio/) · [Hono sample](https://puerjjj.github.io/reporadio/demo/) · [中文 README](README.md)

![RepoRadio sample documentary for Hono](docs/assets/report-hero.png)

## Try it

Requires Node.js 20+ and Git. Run inside any Git repository:

```bash
npx github:PuerJJJ/reporadio .
npx github:PuerJJJ/reporadio . --open
```

The output is `reporadio.html`. To analyse a remote repository, pass its URL:

```bash
npx github:PuerJJJ/reporadio https://github.com/honojs/hono \
  --title Hono --source https://github.com/honojs/hono -o hono.html --open
```

<details>
<summary>Run from source</summary>

```bash
git clone https://github.com/PuerJJJ/reporadio.git
cd reporadio
pnpm install
pnpm build
node bin/reporadio.mjs . --open
```

</details>

## What is inside

- **Opening** — the first commit, its author and subject, plus two highlight commits selected by real churn.
- **Act one: the shape of time** — an adaptive activity timeline (hourly/daily/weekly/monthly/quarterly), a weekday × hour “creation clock” heatmap, busiest period, longest silence and prime-time slot.
- **Act two: the call sheet** — contributors ranked by commits, share bars, bus factor (people needed to cover half of all commits) and one-commit passers-by. Emails are never included in the report.
- **Act three: code terrain** — languages by current `HEAD` bytes (assets, lockfiles, minified files and source maps excluded), hotspot files, and co-change pairs that keep appearing together in the same commits.
- **Finale** — a playful genre label derived from commit types, composition, recent tags, four data-backed observations and full provenance.

The generated page includes:

- a per-sentence browser narrator with play, pause, chapter skipping, voice selection and live highlighting;
- a full transcript drawer, Markdown export, print/PDF styles and summary copying;
- a 1080 × 1350 share poster generated in the browser from the same data;
- paper and night themes, responsive layout, keyboard controls, reduced-motion support and a strict offline Content Security Policy.

## CLI

```text
reporadio [path-or-git-url] [options]

-o, --output <file>     output HTML (default: reporadio.html)
    --open              open the result in the default browser
    --max-commits <n>   analyse the latest n commits; 0 = all (default: 4000)
    --title <name>      override the repository name shown in the film
    --source <url>      public source link shown in the credits / summary
    --transcript        print the five-act script + data appendix as Markdown
    --json              print the full analysis report as JSON
-q, --quiet             hide terminal progress
-h, --help / -v, --version
```

```js
import { analyzeRepository, renderTranscriptMarkdown } from "reporadio";

const report = await analyzeRepository(".");
console.log(renderTranscriptMarkdown(report));
```

## Design principles

- **Grounded, deterministic narration.** Sentences are assembled from computed facts; no generative model writes them. A one-commit repository gets a one-frame story instead of invented drama.
- **Zero runtime dependencies.** The CLI uses only Node built-ins and the local `git` binary. React, icons and fonts are bundled at build time into two inline assets.
- **Offline by construction.** The report allows no network connections: `default-src 'none'; connect-src 'none'`. Fonts are base64-inlined. External links only open when you click them.
- **Honest sampling.** Truncated histories are labelled in the CLI, report metadata and narration. Time is bucketed using the fixed UTC offset of the latest commit and disclosed in the UI.
- **Craft in the small things.** Paper grain, editorial typography, a tuned empty state, keyboard-accessible tabs, a real tested player state machine and a real PNG export — not a mockup.

Full metric definitions and caveats live in [docs/methodology.md](docs/methodology.md); the implementation overview is in [docs/architecture.md](docs/architecture.md).

## Sample and credits

The bundled sample analyses [`honojs/hono`](https://github.com/honojs/hono) (MIT) at commit `aa9467bc` (2026-12-14): 3,063 commits, 396 authors, five years. Only derived statistics and short commit messages are included; no source code is redistributed. This project is not affiliated with or endorsed by Hono.

The 48-second trailer on the landing page is pre-rendered with Edge TTS (`zh-CN-YunxiNeural`) and shipped as static audio so visitors can preview the experience without Chinese system voices. Generated reports never call a cloud TTS service; they use the browser’s local speech engine.

Fonts: Bricolage Grotesque and Geist Mono via Fontsource (SIL OFL 1.1). Icons: Phosphor Icons (MIT). Built with React, Vite, tsup and Vitest.

## Development

```bash
pnpm install
pnpm check              # typecheck core + site + unit/integration tests
pnpm build              # CLI and inline report assets
pnpm build:all          # also build the landing site
pnpm exec playwright install chromium
pnpm test:browser       # Chromium checks for the report and landing page
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for the full workflow.

## License

[MIT © 2026 hanjz (PuerJJJ)](LICENSE)
