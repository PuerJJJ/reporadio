# Hono 样片

这里保存着官网站点与演示使用的真实样片，全部由 RepoRadio 在本地分析 [`honojs/hono`](https://github.com/honojs/hono) 得到。

- 分析快照：`aa9467bc`（2026-12-14），共 3,063 次提交、396 位作者。
- `hono-report.json`：`--json` 输出的完整分析数据，可用来核对成片里的每个数字。
- `hono-script.md`：`--transcript` 输出的五幕旁白与数据附录。
- `reporadio-demo.html`：可直接离线打开的单文件成片（官网 `demo/` 页面即此文件）。
- `source.json`：本次快照的摘要信息，方便核对版本。

## 复现 / 刷新

```bash
# 在仓库根目录、已执行过 pnpm build 的前提下
git clone https://github.com/honojs/hono.git /tmp/hono
node scripts/build-demo.mjs /tmp/hono
```

脚本会同时更新 `site/src/demo-report.json`、`site/public/demo/` 与 `site/public/demo/report.json`。官网文案中有若干写死的样片数字（3,063 次提交、396 位作者、139 次峰值等）与截图；如果 Hono 的历史已前进，请同步修改 `site/src/App.tsx` 与截图。

## 许可与归属

Hono 以 MIT License 发布，版权归其贡献者所有。本目录只包含从公开 Git 历史派生的统计数据与短提交信息，不包含 Hono 源代码。RepoRadio 与 Hono 项目没有关联或背书关系。
