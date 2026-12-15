# 自动化模板

## GitHub Actions CI

`ci.yml` 是完整的验证流水线：安装依赖 → `pnpm check` → `pnpm build:all` → 安装 Chromium → `pnpm test:browser`。

当前仓库的发布 token 没有 `workflow` 权限，所以模板暂存在这里。拥有 `workflow` scope 的维护者可以一键启用：

```bash
mkdir -p .github/workflows
cp docs/automation/ci.yml .github/workflows/ci.yml
git add .github/workflows/ci.yml && git commit -m "ci: enable verification workflow" && git push
```

启用后，可在 README 中把静态测试徽章换成 Actions 的 `ci.yml/badge.svg`。

## GitHub Pages

线上站点从 `main` 分支的 `/site-dist` 目录直接发布（Pages 的 branch source），无需 Actions。更新站点：

```bash
pnpm run pages:stage   # build:site + 复制到 site-dist/ + 写入 .nojekyll
git add site-dist && git commit -m "chore: refresh GitHub Pages artifact" && git push
```

如果以后改用 Actions 部署，可把 Pages 的 Source 切到 GitHub Actions 并提交一个上传 `site/dist` 的工作流。
