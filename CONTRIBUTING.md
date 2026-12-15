# 参与 RepoRadio

谢谢你愿意一起把这台电台做得更好。无论是修一个字、补一个边界测试、加一门旁白语言，还是提出不同意见，都欢迎。

## 先跑起来

需要 Node.js 20+、pnpm 10+ 与 Git。

```bash
git clone https://github.com/PuerJJJ/reporadio.git
cd reporadio
pnpm install
pnpm check          # 类型检查 + 单元/集成测试
pnpm build:all      # CLI、内联报告资源与官网
pnpm exec playwright install chromium
pnpm test:browser   # 真实 Chromium 验收
```

本地看官网：

```bash
pnpm dev:site
```

本地看成片：

```bash
node bin/reporadio.mjs /path/to/a/git/repo -o /tmp/demo.html --open
```

## 代码地图

| 路径 | 职责 |
| --- | --- |
| `src/core/git.ts` | 调用本机 Git、解析日志/numstat/文件树/标签、克隆远程 URL、错误归一 |
| `src/core/analyzer.ts` | 从 `RawRepo` 计算核心统计（纯函数，不读盘） |
| `src/core/narrative.ts` | 把核心统计剪成五幕旁白（纯函数） |
| `src/core/html.ts`、`markdown.ts` | 单文件模板、文字稿与摘要导出 |
| `src/report/` | 成片 React 界面：旁白状态机、图表、场景、海报、主题与样式 |
| `src/cli.ts` | 命令行与终端输出 |
| `site/` | 独立官网（Vite React），数据来自已提交的 Hono 样片 JSON |
| `tests/` | Vitest 测试；Git 夹具为真实临时仓库 |
| `scripts/test-browser.mjs` | Chromium 端到端验收 |
| `scripts/build-demo.mjs` | 用本地 Hono 克隆刷新 `demo/` 与官网样片数据 |

## 改动约定

1. **先开 Issue 对齐方向**（大改动）：新的一幕、数据口径变化、CLI 行为变化尤其建议先讨论，避免返工。
2. **数据口径先写清楚**：新增或改变一个统计时，同时更新 `docs/methodology.md` 与相关测试；不要只改页面数字。
3. **保持确定性**：`analyzer.ts` 与 `narrative.ts` 不读时钟、不随机、不联网；时钟只从 `options.now` 注入。
4. **保持离线**：报告运行时不得引入网络请求、外部字体、远程图片或分析脚本。所有颜色与字体走 CSS 变量。
5. **旁白分支要完整**：只有一次提交、单作者、无标签、无同框、被截断、路径含中文……请为新句子补上对应分支与断言。
6. **别抛下键盘与手机**：新交互要有可读名称、`:focus-visible`、`aria-*` 状态；窄屏不许横向溢出。
7. **控制依赖**：CLI 核心保持 0 运行时依赖；新的构建期依赖请说明理由与体积影响。
8. **提交信息**：推荐 Conventional Commits（`feat:`、`fix:`、`docs:`、`test:`、`refactor:`、`chore:`），中文或英文皆可。PR 标题尽量能直接当成变更日志条目。

## 测试与验收清单

提交 PR 前至少运行：

```bash
pnpm check
pnpm build:all
pnpm test:browser
```

如果改了 UI，请附一张改动前/后的截图或短视频；如果改了数据口径，请附一个构造出来的反例或一个真实仓库上的前后对比。

- UI 变更：桌面（1440 × 1000）与手机（390 × 844）都不应出现横向滚动；键盘 Tab 顺序完整。
- 旁白变更：确认 `npx` / 本地 HTML 里断网可播放；没有中文系统语音时点击播放应有清晰提示，其他功能不受影响。
- 安全相关：确认内联数据仍然转义、CSP 未被放宽、没有新增外部请求。
- 文档变更：保持中文口径一致；英文 README 是可选的概览，不要求逐句同步。

## 好的 PR 长什么样

- 标题短而具体，例如 `fix(report): keep long repo names inside the hero on mobile`。
- 描述里写清楚：动机、改了什么、怎么验证、有什么已知取舍。
- 一次 PR 只做一件事。顺手的格式清理请分开提。
- 新测试能证明改动前失败、改动后通过（Git 夹具相关尤其欢迎）。

## 发布流程（维护者）

1. 更新 `package.json`、`src/core/meta.ts` 与 `CHANGELOG.md` 的版本号。
2. `pnpm check && pnpm build:all && pnpm test:browser`。
3. 如果 Hono 样片数据或当前版本有变化：`node scripts/build-demo.mjs /path/to/hono` 并同步官网写死的数字与截图。
4. `git commit`、打 tag、推送、创建 Release；上传 `npm pack` 生成的 tarball。
5. 如改了官网或样片：`pnpm pages:stage && pnpm pages:publish`，提交更新后的 `site-dist/`，等待 Pages 从 `gh-pages` 分支根目录发布，再确认线上官网与样片可访问。
6. 在具有 `workflow` 权限的环境中，启用 `docs/automation/ci.yml` 作为 PR 检查。

## 行为准则

参与本项目即表示同意遵守 [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)。我们希望这里是一个可以安心提问、认真争论技术细节、不嘲笑初学者的地方。

不需要 CLA；你的贡献按仓库的 MIT License 发布。
