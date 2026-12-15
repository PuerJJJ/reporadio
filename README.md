<div align="center">

<img src="docs/assets/landing-wide.png" alt="RepoRadio 仓库电台官网：给代码，留一部有声传记" width="100%" />

<h1>RepoRadio · 仓库电台</h1>

<p><strong>给每个仓库，一部有声传记。</strong></p>

<p>把任意 Git 仓库，剪成一部可听、可读、可带走的离线纪录片。</p>

<p>
  <a href="https://puerjjj.github.io/reporadio/">在线体验</a> ·
  <a href="https://puerjjj.github.io/reporadio/demo/">Hono 完整样片</a> ·
  <a href="docs/architecture.md">工程拆解</a> ·
  <a href="docs/methodology.md">数据口径</a>
</p>

<p>
  <a href="tests/analyzer.test.ts"><img src="https://img.shields.io/badge/tests-42%20passing-3f5d49" alt="42 tests passing" /></a>
  <img src="https://img.shields.io/badge/browser%20checks-Chromium%20passed-1c1b18" alt="Chromium browser checks" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-1c1b18" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/Node.js-%E2%89%A520-1c1b18" alt="Node.js >= 20" />
  <img src="https://img.shields.io/badge/runtime%20dependencies-0-c94229" alt="Zero runtime dependencies" />
</p>

<p><sub>中文说明 · <a href="README.en.md">English overview</a></sub></p>

</div>

---

## 它是什么

RepoRadio 是一个本地运行的命令行工具：读完一个 Git 仓库的提交历史，把它剪成 **五幕仓库纪录片**，最后打包成 **一个可以离线播放的 HTML 文件**。

不需要 API Key，不调用大模型，不上传代码，也没有追踪脚本。旁白、图表、海报都由真实的提交数据长出来。

样片主角是 [`honojs/hono`](https://github.com/honojs/hono)：3,063 次提交、396 位作者、5 年、958 个活跃日。成片不到 0.5 MB，双击就能听。

![RepoRadio 生成的 Hono 样片](docs/assets/report-hero.png)

<details>
<summary><strong>展开看看：除了能听，还能带走什么</strong></summary>

<br />

<img src="docs/assets/poster-hono.png" alt="由成片生成的 Hono 仓库纪录片海报，1080 × 1350" width="360" align="right" />

- **内置逐句朗读**：调用浏览器自带语音引擎，当前句子高亮，支持暂停、继续、上一幕、下一幕；不花一分钱 TTS。
- **可读的完整文字稿**：抽屉式文稿、声音选择、一键导出 Markdown、打印或存成 PDF。
- **一张能发的海报**：在成片里点一下，生成 1080 × 1350 的纸刊海报，带真实时间线、第一帧和热区数字。
- **可复用的数据**：`--json` 输出完整分析报告，`--transcript` 输出 Markdown 旁白；摘要也能一键复制。
- **两种气质**：纸张模式与夜间模式；支持手机、键盘操作、减少动态效果与打印样式。
- **离线与透明**：样式、脚本、字体全部内联；报告页 CSP 为 `default-src 'none'`、`connect-src 'none'`，断网也能完整播放。

</details>

## 三步上手

只需要 **Node.js 20+** 和 **Git**。

```bash
# 在任意 Git 仓库目录里运行
npx github:PuerJJJ/reporadio .

# 生成后立刻在浏览器打开
npx github:PuerJJJ/reporadio . --open
```

默认会在当前目录生成 `reporadio.html`。把这一个文件发给朋友、放进博客或 GitHub Pages，断网也能听。

远程仓库同样可以，RepoRadio 会临时克隆、分析，然后自动清理：

```bash
npx github:PuerJJJ/reporadio https://github.com/honojs/hono \
  --title Hono --source https://github.com/honojs/hono -o hono.html --open
```

<details>
<summary>从源码安装</summary>

```bash
git clone https://github.com/PuerJJJ/reporadio.git
cd reporadio
pnpm install
pnpm build
node bin/reporadio.mjs . --open
```

</details>

## 一部片子里有什么

RepoRadio 不按模板套数据。旁白的每一个数字、每一句话，都从同一份分析结果生成。

| 幕 | 你看/听到的 | 背后在算什么 |
| --- | --- | --- |
| **片头 · 第一次按下录音键** | 首播档案、第一条提交信息、第一作者与首帧改动量；按单次改动行数选出的两个高光镜头 | 初始提交、作者、增删行、非合并提交的最高改动 |
| **第一幕 · 时间的形状** | 可切换「提交次数 / 改动行数」的活动柱状图、创作时钟热力图、最密时段、单日纪录、最长停播 | 按时间跨度自动选择小时/天/周/月/季度归档；作者本地时区固定偏移换算；周一至周日 × 24 小时矩阵 |
| **第二幕 · 值机名单** | 作者排行、份额条、半数值机人数、只出现一次的人 | 按显示名合并同一作者；计算 bus factor（覆盖一半提交所需人数）、头部集中度与一次性贡献者 |
| **第三幕 · 代码地貌** | 语言地形条、热区文件档案、同框搭档（暗线） | 当前 HEAD 文件体积（排除图片、字体、锁文件、压缩产物、source map 与未识别扩展名）；逐文件触碰次数与增删行；同一次提交内共变对的次数与同步率 |
| **终幕 · 未完待续** | 剧情类型、提交类型构成、四条剪辑手记、片尾标签与制作信息 | 提交类型分布（Conventional Commits + 中文关键词回退）；bus factor、修复占比、高峰档期、共变搭档等规则化观察；最近 12 个标签 |

三件让数据「活起来」的小事：

1. **提交类型变成类型片**：修复最多是「不断对焦的悬疑片」，功能最多是「一路向前的公路片」，测试最多是「反复排练的推理片」。
2. **暗线**：两个经常在同一次提交里一起出现的文件，会被写成「固定搭档」。例如 Hono 样片里 `deno_dist/context.ts` 与 `src/context.ts` 同框 109 次。
3. **能闭嘴**：如果仓库只有一次提交、没有标签、没有明显热区，旁白会照实说「故事才刚开机」，不硬编。

## 命令行

```text
reporadio [仓库路径或 Git URL] [选项]
```

| 选项 | 说明 |
| --- | --- |
| `-o, --output <file>` | HTML 输出位置，默认 `reporadio.html` |
| `--open` | 生成后用默认浏览器打开 |
| `--max-commits <n>` | 最多分析最近 n 次提交；`0` 表示全部，默认 `4000` |
| `--title <name>` | 自定义片中的仓库名 |
| `--source <url>` | 在片尾与摘要中标注原始仓库链接（会去掉 URL 里的账号与密码） |
| `--transcript` | 把五幕旁白 + 数据附录以 Markdown 输出到 stdout |
| `--json` | 把完整分析数据以 JSON 输出到 stdout |
| `-q, --quiet` | 不打印终端制作进度 |
| `-h, --help` / `-v, --version` | 帮助 / 版本号 |

一些好用的组合：

```bash
# 导出文字稿
node bin/reporadio.mjs . --transcript > script.md

# 导出完整 JSON，自己接图表或知识库
node bin/reporadio.mjs . --json > report.json

# 小仓库想完整读完，不受 4000 次上限影响
node bin/reporadio.mjs . --max-commits 0 -o docs/radio.html

# 给别人的仓库做一期节目
node bin/reporadio.mjs https://github.com/tw93/Pake --title Pake --source https://github.com/tw93/Pake -o pake.html --open
```

也可以在 Node 里直接调用（通过 GitHub 安装或从源码构建后）：

```js
import { analyzeRepository, renderTranscriptMarkdown } from "reporadio";

const report = await analyzeRepository(".");
console.log(renderTranscriptMarkdown(report));
```

## 数据口径速查

完整定义、公式和边界见 [`docs/methodology.md`](docs/methodology.md)。几条最容易被问到的事先写在这里：

- **扫描范围**：默认读最近 4,000 次提交；`--max-commits 0` 读全部。发生截断时，报告、旁白和 CLI 都会明写「只扫描了最近 N 次」，不会把部分历史说成全部。
- **作者身份**：按作者显示名聚合，同一人用多个邮箱不会重复上榜；邮箱从不进入报告。代价是不同人同名会被合并，同一人用不同笔名会被拆开。
- **时间**：按**最后一次提交**记录的时区偏移统一归档，报告里会标明 `UTC+xx:xx`。跨时区仓库的凌晨归属可能因此偏移。
- **改动行数**：来自 `git log --numstat -M`；合并提交计入提交次数与类型构成，但不产生行数统计；重命名提交按新路径归并。
- **语言地形**：只看当前 HEAD 的文件体积，跳过图片、字体、音视频、压缩包、依赖锁文件、`.min.*`、`.map` 与未知扩展名。Hono 样片里占比最大的就是 TypeScript，而不是 logo 图片或依赖锁。
- **热区与同框**：排名时同样排除锁文件、图片和生成物。同框搭档要求两个文件各被触碰至少 2 次、同框至少 2 次、同步率 ≥ 25%。
- **观察是描述，不是评分**：没有「健康分」「XX 指数」。bus factor、修复占比、高峰时段只是帮助讲故事的镜头，不构成对项目质量的判决。
- **旁白是确定性生成**：同样的输入与版本会生成同样的数字与文本（`generatedAt` 除外）。没有任何模型参与写作。

## 隐私与离线

- **本地优先**：分析全部在机器上完成，只调用本机 `git` 与 Node 内置模块；运行时依赖为 0。
- **唯一可能联网的场景**：你主动传入一个 Git URL，CLI 用 `git clone` 获取它；本地路径与裸仓库不会触发联网。
- **报告不联网**：生成的 HTML 内联所有 JS、CSS 与字体（Bricolage Grotesque + Geist Mono 的拉丁子集），并用 CSP 禁止脚本、网络请求与外部字体。页脚的外部链接只有你点击时才会打开。
- **敏感仓库请先审阅**：成片会包含作者名、提交信息、文件路径与统计数据。为私有/公司仓库生成成片并准备外发前，请先检查旁白与图表内容；作者邮箱不会出现，但提交信息里可能包含敏感信息。

## 工程拆解

```text
src/core/git.ts         git log / numstat / ls-tree / tags 的防御式读取与解析；远程 URL 临时克隆
src/core/analyzer.ts    主体统计：时间线、生物钟、值机名单、语言、热区、共变、类型、主题、观察
src/core/narrative.ts   把统计剪成五幕旁白：口语化、分支完整、按长度估算朗读时长
src/core/markdown.ts    --transcript 文字稿与复制摘要
src/core/html.ts        单文件模板：转义、CSP、内联资源、no-script 降级内容
src/report/             React 互动成片：播放器、图表、场景、海报 Canvas、夜间主题（Vite 打成 IIFE）
src/cli.ts              参数解析、输出、终端进度
site/                   项目官网（独立 Vite React 应用，部署到 GitHub Pages）
demo/                   可复现的 Hono 样片：分析 JSON、文字稿、单文件成片
scripts/build-demo.mjs  用本地 Hono 克隆刷新 demo/ 与 site 数据
scripts/test-browser.mjs Chromium 端到端验收（旁白状态机、真实音频、海报、移动端溢出等）
```

更多设计取舍、数据流图和扩展方式在 [`docs/architecture.md`](docs/architecture.md)。

## 本地开发

```bash
pnpm install
pnpm check                 # 核心 TypeScript 类型检查 + 站点类型检查 + Vitest 单元/集成测试
pnpm build                 # 打包 CLI、报告界面资源（dist/）
pnpm build:all             # 同时构建项目官网（site/dist/）
pnpm dev:site              # 启动官网开发服务器
pnpm exec playwright install chromium
pnpm test:browser          # 真实 Chromium 验收成片与官网
```

刷新 Hono 样片（需要本地有一份完整的 Hono 克隆）：

```bash
git clone https://github.com/honojs/hono.git /tmp/hono
pnpm build
node scripts/build-demo.mjs /tmp/hono
```

这会更新 `demo/`、`site/src/demo-report.json` 与 `site/public/demo/`；官网中写死的样片数字与文案如需变化请同步更新。

### 测试覆盖

- **Git 夹具集成测试**：在临时目录里真实执行 `git init/commit/branch/merge/mv/clone --bare`，用真实历史验证作者、时间线、语言、热区、同框、截断、裸仓库、重命名、合并与错误分支。
- **解析器与边界测试**：numstat 重命名记法、二进制、异常提交信息、时间偏移、中文 commit fallback、0 次提交仓库、只有一次提交的仓库。
- **离线模板安全测试**：内联脚本注入、标题转义、CSP、no-script 内容、JSON 往返。
- **Chromium 端到端**：用假语音引擎驱动播放器状态机；校验图表切换、复制、抽屉、夜间主题、海报 PNG 尺寸（1080 × 1350）、桌面/移动端零横向溢出、零外部请求；官网检查真实 MP3 预告、章节切换与键盘导航。
- **可复现的流水线**：`pnpm check`、`pnpm build:all`、`pnpm test:browser` 覆盖全部检查；[`docs/automation/ci.yml`](docs/automation/ci.yml) 提供等价的 GitHub Actions 模板（复制到 `.github/workflows/ci.yml` 并赋予 `workflow` 权限即可启用）。线上官网由 Pages 的 branch source 从 `gh-pages` 分支根目录发布，`pnpm pages:stage && pnpm pages:publish` 一键更新。

## 样片与素材说明

- 官网与演示成片的主角是 [`honojs/hono`](https://github.com/honojs/hono)（MIT License），数据快照为 `aa9467bc`（2026-12-14，3,063 次提交）。成片只包含从其公开 Git 历史派生的统计与短提交信息，不包含源代码；RepoRadio 与 Hono 项目没有关联或背书关系。
- 官网首屏的 48 秒预告是一段为样片预渲染的真实中文旁白（Edge TTS `zh-CN-YunxiNeural`），随站点静态分发，以便在浏览器没有中文语音时也能试听。生成任意仓库的成片时 **不会** 上传文本到云端 TTS，而是使用浏览器本地语音。
- 字体：Bricolage Grotesque、Geist Mono（通过 Fontsource 自托管，SIL OFL 1.1）；图标：Phosphor Icons（MIT）；界面：React（MIT）；构建：Vite、tsup、Vitest。

## 已知边界与下一步

- 旁白目前只有中文；[`src/core/narrative.ts`](src/core/narrative.ts) 的章节构建已经是纯函数，欢迎加入英文或其他语言模板。
- 朗读时长是按字数估算的，真实语速取决于系统声音；逐句高亮以 `speechSynthesis` 的句子生命周期为准，不会假装有精确到字的音频时间轴。
- 超大仓库（数万次提交）的全量 `--max-commits 0` 会花更久时间，受本机 Git 与磁盘速度影响；默认 4,000 次提交是速度与完整性的折中。
- 纯静态报告，不包含服务端、账号、数据库或在线评论；它是一份可以带走的成片，不是 SaaS。
- 想法、bug、新的旁白分支与设计改进都欢迎提 Issue / PR；参与方式见 [`CONTRIBUTING.md`](CONTRIBUTING.md)。

## License

[MIT © 2026 hanjz (PuerJJJ)](LICENSE)
