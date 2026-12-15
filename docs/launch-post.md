# Linux.do 发布帖草稿

> 可直接复制到 L 站「开源」或「搞七捻三」节点；配图建议用 `docs/assets/landing-wide.png`、`docs/assets/report-hero.png`、`docs/assets/poster-hono.png`。发布前可按自己的语气删改。

## 标题候选

1. 我把任意 Git 仓库剪成了一部能听的离线纪录片：RepoRadio 仓库电台
2. 给代码留一部有声传记：一条命令，把 Git 历史做成五幕离线成片
3. 不调 API、不花钱：我把 Hono 的 3,063 次提交做成了一部能听的仓库纪录片

## 正文

佬们好，我是 PuerJJJ。

最近做了个开源小工具 **RepoRadio · 仓库电台**：给任意 Git 仓库做一部五幕纪录片。不是又一个 commit 折线图面板，而是一个能听、能读、能生成海报、能直接发给别人的 **单文件离线 HTML**。

- 官网（图多，建议先看这个）：https://puerjjj.github.io/reporadio/
- Hono 完整样片（打开就能点播放）：https://puerjjj.github.io/reporadio/demo/
- 源码（MIT，欢迎 star / 拷打）：https://github.com/PuerJJJ/reporadio
- Release（含 tgz）：https://github.com/PuerJJJ/reporadio/releases/tag/v0.1.0

### 一条命令

```bash
npx github:PuerJJJ/reporadio . --open
```

只要 Node 20+ 和 Git。默认生成 `reporadio.html`，不到 0.5 MB；也可以直接传远程仓库 URL：

```bash
npx github:PuerJJJ/reporadio https://github.com/honojs/hono \
  --title Hono --source https://github.com/honojs/hono -o hono.html
```

### 它到底剪了什么

拿 Hono 当了样片：3,063 次提交、396 位作者、5 年、958 个活跃日。成片是五幕：

1. **片头**：第一次按下录音键的提交、作者、起点哈希与首帧改动量，加两个按单次改动行数选出的高光镜头。
2. **时间的形状**：可按提交次数 / 改动行数切换的活动柱状图，加上 7×24 的「创作时钟」热力图；最密集的月份是 2024 年 1 月（139 次），最长停播 14 天。
3. **值机名单**：作者份额条、半数值机人数、只来一次的人。Hono 里一个人完成 61% 的提交，292 位作者只出现一次——这是数据，不是评分。
4. **代码地貌**：语言地形（TypeScript 占 97%，图片和锁文件被排除）、热区文件，还有经常在同一次提交里一起出现的「同框搭档」：`deno_dist/context.ts` 与 `src/context.ts` 同框 109 次。
5. **未完待续**：按提交类型生成一个有点好笑的类型片标签（修复最多就是「不断对焦的悬疑片」），加上最近标签和制作信息。

### 几个我觉得值得拿出来的细节

- **不调用大模型**：旁白是分析结果的确定性拼装，每个数字都能在 JSON 里对上。没有 API Key，没有云端 TTS，没有遥测。
- **真的能离线播**：React 界面、图表、字体、旁白数据全部打进一个 HTML；CSP 是 `default-src 'none'`、`connect-src 'none'`，端到端测试监听所有网络请求，发现外联直接失败。
- **能听也能带走**：浏览器内置语音逐句朗读与高亮、完整文字稿抽屉、导出 Markdown、复制摘要、打印 / PDF、纸张 / 夜间模式；还能在页面里点一下生成 1080 × 1350 的海报（样片里那张就是网页直接导出的）。
- **数据口径写明白了**：默认只读最近 4,000 次提交，截断时成片与旁白会明说；作者按显示名聚合、不输出邮箱；时间按最后一次提交的时区偏移归档；合并提交计次但不计 diff 行；热区与语言排除锁文件、图片和压缩产物。完整的口径与代价在 `docs/methodology.md`。
- **有测试**：42 项 Vitest（Git 夹具是真实 `git init/commit/merge/mv/clone --bare`，不是 mock）+ Playwright 真实 Chromium 验收（旁白状态机、真实 MP3、海报 PNG 尺寸、移动端零横向溢出、官网联动）。仓库里也放了 CI 模板。
- **真的面向手机**：390 × 844 下没有横向溢出，底部播放条收成紧凑电台条；`prefers-reduced-motion`、键盘 tabs、焦点样式、no-script 降级都做了。

### 话也说在前面

- 目前旁白只有中文；英文模板欢迎 PR。
- 系统语音音色因操作系统/浏览器差异很大，时长只是按字数估算；播放器诚实地做句子级高亮，不伪造精确音频时间轴。
- 作者按显示名聚合，同名不同人会被合并；这是为了不让同一人的多邮箱重复上榜，代价已写进文档。
- 默认 4,000 次提交上限是速度与完整性的折中；`--max-commits 0` 可以全量读。
- 当前发布 token 缺 `workflow` scope，所以 GitHub Actions 的 CI 模板先放在 `docs/automation/ci.yml`，网页上拷进 `.github/workflows` 就能用；本地与发布前的检查全部跑过。

如果拿它跑了自己的仓库，欢迎把生成的类型片标签和热区文件贴在楼里；也欢迎直接对数据口径、动效和排版开火。觉得有意思的话，给个 star 就是最大的支持。
