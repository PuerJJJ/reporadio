# 工程拆解：一部离线仓库纪录片是怎么剪出来的

RepoRadio 的目标不是「再做一个统计面板」，而是把 Git 历史变成一份有叙事、有声音、有质感、同时每个数字都经得起追问的成片。这份文档说明代码为什么这样拆、有哪些取舍，以及如何扩展。

## 1. 一张图看完

```text
                   本地 git（唯一外部依赖）
                            │
       ┌────────────────────┼─────────────────────┐
       ▼                    ▼                     ▼
 git log metadata     git log --numstat     ls-tree + for-each-ref
       │                    │                     │
       └──────────┬─────────┴──────────┬──────────┘
                  ▼                    ▼
          core/git.ts  (解析、临时克隆、错误归一、远程 URL 清理)
                  │
                  ▼
          core/analyzer.ts  ─────────────►  core/narrative.ts
          CoreAnalysis                      Narrative (5 acts)
          │       │       │                  │
          │       │       └─► markdown.ts ◄──┘
          │       │            摘要 / 文字稿
          ▼       ▼
         JSON     HTML 模板 core/html.ts
                        │
                        ├── dist/report/report.css（含内联字体）
                        └── dist/report/report.js（React IIFE bundle）
                        ▼
              reporadio.html（单文件，CSP 离线）
                        │
          ┌─────────────┴────────────────┐
          ▼                              ▼
   浏览器朗读 / 图表 / 海报       --json / --transcript 进一步使用
```

## 2. 读取层：`src/core/git.ts`

### 为什么直接调用 `git` 而不是解析 `.git`

- 不用为 packfile、alternates、worktree、submodule、浅克隆等格式写兼容层；Git 本身就是最完整的实现。
- 参数经过 `execFile` 传递，不经过 shell，避免路径与参数注入。
- 读取并行化：元数据、numstat、ls-tree、tags 四个命令 `Promise.all` 执行，减少等待时间。

### 解析契约

- **元数据**：每条记录以 `\x1e` 开头，字段以 `\x1f` 分隔，取 `%H %h %an %ae %aI %cI %P %s %b`。`body` 可包含多行；其他控制字符会被清理。
- **numstat**：以 commit hash 为键，与元数据分开读取，再按 SHA 关联；支持 `-\t-\t` 二进制标记、带空格的路径、`{old => new}` 重命名记法。`core.quotepath=false` 保证中文路径可读。
- **文件树**：`ls-tree -r -l -z HEAD` 用 NUL 分隔，能妥善处理多数异常文件名；子模块与符号链接不参与语言体积。
- **标签**：`for-each-ref --sort=-creatordate --count=12`，轻量与附注标签都兼容。
- **空仓库**：`git rev-parse HEAD` 在未诞生分支上会失败却把字面量 `HEAD` 写到 stdout，因此必须校验 40/64 位十六进制，否则会把空仓库当正常提交。
- **远程 URL**：从 URL 解析出仓库目录名（`git@github.com:owner/foo.git` → `foo`），克隆到系统临时目录，`finally` 中清理；报错信息里会去掉 `https://user:token@host` 的凭据段。
- **测试中的真实 Git**：`tests/helpers/repo.ts` 不使用 mock，而是在临时目录真实执行 `git init/commit/branch/merge/mv/clone --bare`，用固定的作者、邮箱与带时区日期构造可复现的历史。

## 3. 分析层：`src/core/analyzer.ts`

`analyzeRawRepo(raw, options)` 是纯函数：给定相同的 `RawRepo`、选项与时钟，结果完全确定。它把读取结果拼成 `CoreAnalysis`，再与版本、生成时间、旁白合成 `RepoReport`。

### 单次扫描

提交按时间顺序遍历一次，同时累积：

- 全局增删行与触碰路径；
- 每个作者的提交、增删行、活跃日期集合、首末时间；
- 每个路径的触碰次数、增删行、作者集合、首末时间；
- 每条提交的增删行、文件数（供高光与时间线使用）。

之后才做需要全局信息的计算：时间线补零、值机排序与 bus factor、同框计数、语言地图、类型构成、主题词、观察规则。团队规模下 O(commits × changed_files)，同框对只在前 220 个候选文件内计算，单次提交最多 32 个候选路径，避免巨型迁移提交产生平方级开销。

### 为什么噪声要被排除

第一版样片在 Hono 上试跑时，「语言地形」被两个 `.pxm` 图像文件占掉 20%，「热区」几乎全是 `yarn.lock` 与 `pnpm-lock.yaml`。这些是真实的改动，却不是代码地貌的好镜头。最终规则：

- **语言地形**只统计可识别语言/文本文件，跳过资产扩展名、锁文件、压缩产物、source map。
- **热区与同框**跳过锁文件、资产、压缩产物与 source map，但全局增删行与作者贡献仍然包含它们——所以「总共写下 26 万行」不缩水，只是镜头不盯着锁文件。
- 未知扩展名归为「其他」，不擅自当语言展示；`.txt`、`.rst` 这类可读文本被纳入。

### 作者键：为什么按显示名

按邮箱聚合会把同一位作者的多邮箱拆成多个名字（Hono 样片初跑时前十里出现了两个 `Yusuke Wada`）。按显示名聚合更符合读者对「谁」的直觉，也让邮箱完全没有进入报告的机会。代价已知并写进口径文档：同名不同人会被合并，同一人换笔名会被拆开。

### 错误模型

`RepoRadioError` 带稳定的 `code`（`NOT_A_REPOSITORY`、`EMPTY_REPOSITORY`、`CLONE_FAILED`、`INVALID_OPTION`、`BUILD_MISSING`、`IO_FAILED` 等）与可选 `hint`。CLI 只打印用户能行动的信息；`REPORADIO_DEBUG=1` 才显示堆栈。

## 4. 旁白层：`src/core/narrative.ts`

`buildNarrative(core)` 是另一个纯函数，输入只有 `CoreAnalysis`，不读磁盘、不联网、不随机。

- **五幕固定骨架**：片头 → 时间的形状 → 值机名单 → 代码地貌 → 未完待续。
- **事实句子**：每个数字都从入参格式化而来；`quoteSubject` 对超长主题截断；路径在过长时只保留末两段，同时避免破坏短路径。
- **分支写全**：
  - 只有 1 次提交：不硬说「最密集的月份」，改成「时间线短得像一张刚洗出来的底片」；
  - 单作者：解释「一个人的频道」，不虚构建队叙事；
  - 没有同框、没有标签、时间跨度小于 2 天、标题被截断：各有对应说法；
  - 200+ 位作者、中文/英文混合标题：依靠字符串与数组操作，不依赖模型。
- **时长估算**：按汉字、英文词与其他字符加权，章节求和；播放器只做句子级高亮，不做假的时间轴。
- **戏剧化但不下判决**：类型片标签、剪辑手记是娱乐化的数据观察，不是项目质量评分；口径文档明确写了这一点。

## 5. 打包层：为什么是单文件且能断网

### 两阶段构建

1. `vite build --config vite.report.config.ts`：把 `src/report/` 的 React 应用打成 IIFE `dist/report/report.js` 与单份 CSS `dist/report/report.css`。`assetsInlineLimit` 足够大，两个 WOFF2 拉丁子集直接以 base64 写入 CSS；`inlineDynamicImports` 把图标与组件收进一个文件。
2. `tsup`：把 CLI、分析器、导出函数打成 Node ESM（Node 20 target），与 `dist/report/` 并列。报告资源通过 `import.meta.url` 相对定位，所以包安装在任何位置都能找到。

`bin/reporadio.mjs` 只是一层薄包装：动态导入 `dist/cli.js`，统一错误出口。核心与报告界面共享 `src/core/types.ts` 的类型；报告端只读取内联 JSON，不引用任何 Node 模块。

### 内联安全

- 报告数据写入 `<script id="reporadio-data" type="application/json">`：`JSON.stringify` 后替换 `< > &`、U+2028/U+2029，防止 `</script>` 逃逸。
- 内联 JS 与 CSS 中的 `</script`、`</style` 再做一次转义。
- 标题与 `no-script` 降级内容使用 HTML 转义。
- CSP：`default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src blob: data:; connect-src 'none'; base-uri 'none'; form-action 'none'`。这使浏览器层面不存在外联请求，只有点击 `<a>` 时才导航。
- 成片里没有 `fetch`、`XMLHttpRequest`、分析脚本或外部字体；端到端测试监听所有请求，发现 http(s) 请求即失败。

## 6. 报告运行时：`src/report/`

### 状态机 `useNarrator.ts`

- **句子是单位**：每次只把一个 `SpeechSynthesisUtterance` 交给浏览器，句尾触发 `onend` 后再交给下一句，章节边界自动续播，全部完成进入 `hasCompleted`。
- **防竞态**：每次 `playFrom` 增加 `runId`；旧语音的 `onend/onerror` 因 `runId` 不匹配被忽略。取消后延迟约 70ms 才 `speak`，避开部分引擎在 `cancel()` 后立即入队被吞的问题。
- **暂停/继续**：调用 `synth.pause()/resume()`，状态只在用户操作或引擎回调时变化。
- **优雅降级**：浏览器没有 `speechSynthesis` 或 `SpeechSynthesisUtterance` 时，点击播放显示一次性提示；文字稿、复制、海报、Markdown 导出仍可用。引擎报错（非 canceled/interrupted）也会回到待机并提示重试。
- **声音选择**：列出系统声音，中文优先；切换在下一次 `speak` 生效，不打断当前句。
- **估算进度**：按章节秒数和句内位置计算 `scaleX` 进度条，只动 `transform`。

### UI 结构

```text
<App>
  Header (copy / poster / theme)
  Hero (headline, facts, tuner ticket, schedule)
  Ticker
  5 × ChapterSection(scene + transcript)
  Report footer
  PlayerDock (fixed, outside main)
  TranscriptDrawer (dialog, focus + Esc + body scroll lock)
  Toast (aria-live)
</App>
```

每个场景是独立小组件：`OpeningScene`、`RhythmScene`、`CastScene`、`TerrainScene`、`EpilogueScene`。SVG 图表不依赖图表库，纯 React 计算坐标；`热力图`用 CSS 变量控制每格透明度，避免为 168 个格子写内联颜色。

### 海报 `poster.ts`

- 1080 × 1350 Canvas，2D 手工排版；标题在所有候选中文字号里挑能放下 1–2 行（必要时 3 行）的最大值，让短仓库名有海报感、长仓库名不溢出。
- 柱状图直接使用 `timeline.buckets` 的真实提交数；第一帧引用真实初始提交；页脚引用真实最热文件。
- `toBlob("image/png")` 后通过 object URL 触发下载，测试检查 PNG magic、宽高（1080、1350）与实际字节数。
- 全部画布字体走系统字体回退（宋体/Noto Serif CJK + 内联 Latin 字体）；离线、无跨域图片污染问题。

### 可访问性与细节

- 标题层级、按钮可读名称、`aria-pressed`、`aria-current`、`role="progressbar"`、SVG `role="img"` + 文本摘要齐备；
- 章节导航是真实锚点，`scroll-margin-top` 避开吸顶导航；
- 主题切换写入 `localStorage`，并在 `file://` 受限时静默降级；`<html>` 的 `color-scheme` 随主题切换；
- `prefers-reduced-motion` 下关闭旋转、波形、跑马灯、渐变入场，并保留进度条最终状态；
- 打印样式隐藏播放器与按钮，展开双栏章节，去掉阴影与交互背景。

## 7. 官网与演示

- `site/` 是独立的 Vite React 项目。它直接 import `site/src/demo-report.json` 呈现真实章节原文、真实时间线与统计；不存在手填的假数字。
- 首屏右侧的票面与播控使用真实的 `audio/reporadio-trailer.mp3`（48 秒，静态预渲染），点击后是真实 `<audio>` 播放状态，进度、波形、时间均由 `timeupdate` 驱动。
- 「成片」区域的两张图都是真实产物：由样片页面点击「保存海报」导出的 PNG，以及成片夜间模式的 Chromium 截图。
- `scripts/build-demo.mjs` 用本地 Hono 克隆刷新 `demo/`、`site/src/demo-report.json`、`site/public/demo/`；样片数字在官网写死了若干处（3,063、396、139、135 等），刷新仓库快照时需要同步修改 `site/src/App.tsx`。这是为了让首屏零运行时请求、SEO 文本真实可读，而不是在客户端动态分析仓库。
- 部署：GitHub Pages 采用 branch source，从独立的 `gh-pages` 分支根目录发布。`pnpm pages:stage`（`scripts/stage-pages.mjs`）把 `site/dist` 复制到 `site-dist/` 并写入 `.nojekyll`，`site/dist` 本身保持被忽略；`pnpm pages:publish`（`scripts/publish-pages.mjs`）在临时 orphan 仓库里生成单提交并推到 `gh-pages`，`site-dist/` 同步保存在 `main` 中便于核对。`base: "./"` 让所有资源使用相对路径，Pages 子路径与本地静态服务器都能工作。

## 8. 质量策略

- **单元与集成（Vitest）**：42+ 断言分布在 `tests/analyzer.test.ts`、`tests/parsers.test.ts`、`tests/html.test.ts`，覆盖真实 Git 夹具（合并、重命名、裸仓库、多邮箱同名、锁文件噪声）、解析器边界、时间辅助、旁白与 HTML 安全。
- **浏览器验收（Playwright + Chromium）**：`scripts/test-browser.mjs` 从零建仓库 → 跑 CLI → 打开 file:// HTML，用假 `speechSynthesis` 驱动「播放→暂停→继续→句子前进→下一幕」，再验图表切换、复制摘要、抽屉、主题、海报 PNG、移动端零溢出、零外部请求；随后起本地静态服务器验收官网 tabs、键盘、复制、真实音频播放、真实图片与演示链接。
- **自动化**：`docs/automation/ci.yml` 是等价于本地三件套的 GitHub Actions 模板（Node 22 + pnpm 10：`pnpm check` → `pnpm build:all` → 安装 Chromium → `pnpm test:browser`）。当前发布 token 不含 `workflow` scope，模板尚未放入 `.github/workflows/`；启用方法见 [`docs/automation/README.md`](automation/README.md)。

## 9. 扩展点

- **新增语言**：`narrative.ts` 按章节返回 `sentences`，可以在不改分析层的前提下引入 locale 模板；CLI 加 `--lang` 并选择模板即可。
- **新增一幕**：在 `NarrativeChapter["id"]` 里加 id，写纯函数场景组件与 `ChapterSection` 分支；分析结果类型加字段，保持 JSON 可序列化与确定性。
- **新的 Git 托管站**：当前远程 URL 走通用 `git clone`，不依赖 GitHub API；私有仓库用本地克隆路径即可。
- **新的导出物**：`--json` 已是完整契约；海报是独立的 Canvas 模块，可以平行加 OG 图/SVG/分享卡。

## 10. 已知取舍

- 没有真实的云端 TTS 回退：免费与离线是底线，代价是系统语音音色差异较大。
- 浏览器语音不可能做到音频波形级的精确歌词同步；RepoRadio 选择诚实的句子级朗读，不伪造时间轴。
- 默认 4,000 次提交上限兼顾 10 万级仓库的可用性；无上限模式可能耗时较久。
- 作者按显示名聚合具有不可消除的歧义，我们选择让口径显式，而不是偷偷用邮箱做黑盒归一。
