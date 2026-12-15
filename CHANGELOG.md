# Changelog

所有值得注意的变更都会记录在这里。格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)。

## [0.1.0] — 2026-12-15

首个公开版本。

### Added

- `reporadio` CLI：本地仓库 / 裸仓库 / Git URL 输入，终端制作进度，`--open` 自动打开成片。
- 五幕仓库纪录片：片头、时间的形状、值机名单、代码地貌、未完待续；旁白完全由真实提交数据确定性生成。
- 离线单文件 HTML 成片：内置逐句浏览器朗读（播放/暂停/上一幕/下一幕/声音选择/字幕高亮）、五幕文字稿抽屉、活动时间线（提交次数/改动行数切换）、创作时钟热力图、值机名单、语言地形、热区档案、同框搭档、剧情构成、剪辑手记。
- 一键导出：1080 × 1350 Canvas 海报、复制摘要、导出 Markdown 文字稿、打印 / PDF。
- 纸张与夜间双主题、响应式布局、键盘操作、焦点样式、`prefers-reduced-motion`、no-script 降级与打印样式。
- 严格离线 CSP：所有 JS、CSS、字体与报告数据内联；`connect-src 'none'`。
- `--json` 与 `--transcript` 导出；`--max-commits`（0 为不限）与 `--title`、`--source`。
- 防御式 Git 解析：重命名归一、二进制文件、带时区日期、标签、裸仓库、合并提交、空仓库与非仓库友好错误。
- 数据降噪：显示名合并作者且不输出邮箱；语言地形排除资产、锁文件、压缩产物与未知扩展；热区/同框排除锁文件与生成物。
- 项目官网与 Hono 真实样片：可交互章节切换、真实 48 秒预告音频、真实海报与夜间模式截图、可复制的 GitHub 安装命令。
- 42 项 Vitest 单元/集成测试 + Chromium 端到端验收脚本；`docs/automation/ci.yml` 提供 GitHub Actions 验证模板，GitHub Pages 由 `gh-pages` 分支根目录直接发布，`site-dist/` 同时保存在 `main`。
- 文档：中文 README、英文概览、工程拆解、数据口径、贡献指南、安全策略、行为准则。

### Known limitations

- 旁白仅中文。
- 朗读时长按字数估算；系统语音引擎的可用性与音色因浏览器和操作系统而异。
- 默认只分析最近 4,000 次提交；大型仓库全量分析会较慢。
- 尚未发布到 npm；通过 `npx github:PuerJJJ/reporadio .` 或源码构建使用。

[0.1.0]: https://github.com/PuerJJJ/reporadio/releases/tag/v0.1.0
