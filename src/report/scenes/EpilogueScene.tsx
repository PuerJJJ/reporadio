import { ArrowUpRight, Copy, DownloadSimple } from "@phosphor-icons/react";
import type { RepoReport } from "../../core/types.js";
import { fmt, pct } from "../util.js";

interface EpilogueSceneProps {
  report: RepoReport;
  onPoster: () => void;
  onCopy: () => void;
  copying?: boolean;
  posterBusy?: boolean;
}

export function EpilogueScene({ report, onPoster, onCopy, copying = false, posterBusy = false }: EpilogueSceneProps) {
  const { composition, observations, repo, generator } = report;
  const generatedDate = repo.lastDateLabel;
  const tags = repo.tags.slice(0, 6);
  return (
    <div className="epilogue-scene">
      <section className="panel composition-panel" aria-label="剧情构成">
        <header className="panel-head">
          <div>
            <h3>剧情构成</h3>
            <span>按提交信息的类型切片，显示所有出现的类型</span>
          </div>
          <span className="panel-meta">{fmt(repo.commitsAnalyzed)} 次提交</span>
        </header>
        {composition.length > 0 ? (
          <>
            <div
              className="composition-strip"
              role="img"
              aria-label={`提交类型占比：${composition.map((item) => `${item.label} ${pct(item.share)}`).join("，")}`}
            >
              {composition.map((item, index) => (
                <span
                  key={item.type}
                  data-tone={index % 6}
                  style={{ flexGrow: Math.max(item.share, 0.004), flexBasis: 0 }}
                  title={`${item.label} ${fmt(item.count)} 次 · ${pct(item.share)}`}
                />
              ))}
            </div>
            <ul className="composition-legend">
              {composition.map((item, index) => (
                <li key={item.type}>
                  <i data-tone={index % 6} aria-hidden="true" />
                  <span>{item.label}</span>
                  <strong>{fmt(item.count)}</strong>
                  <small>{pct(item.share)}</small>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="empty-note">提交类型暂时无法分类。</p>
        )}
      </section>

      <section className="observations" aria-label="剪辑手记">
        <header className="panel-head">
          <div>
            <h3>剪辑手记</h3>
            <span>数据自己开口说的四件事</span>
          </div>
        </header>
        <div className="observation-grid">
          {observations.map((observation, index) => (
            <article key={observation.id} className="observation" data-tone={observation.tone} data-index={index}>
              <span className="observation-value">{observation.value}</span>
              <h4>{observation.title}</h4>
              <p>{observation.body}</p>
            </article>
          ))}
        </div>
      </section>

      {tags.length > 0 ? (
        <section className="tag-shelf" aria-label="最近标签">
          <h3>片尾标签</h3>
          <div className="tag-list">
            {tags.map((tag) => (
              <span key={tag.name} className="tag-stamp" title={tag.dateLabel}>
                {tag.name}
              </span>
            ))}
          </div>
        </section>
      ) : (
        <section className="tag-shelf" aria-label="最近标签">
          <h3>片尾标签</h3>
          <p className="empty-note">仓库还没有贴标签，片名仍然写着未完待续。</p>
        </section>
      )}

      <section className="credits-box" aria-label="制作信息">
        <div className="credits-copy">
          <p className="credits-lead">
            本片由 <strong>RepoRadio v{generator.version}</strong> 在本机离线剪辑。
          </p>
          <p>
            {repo.truncated
              ? `只扫描了最近 ${fmt(repo.commitsAnalyzed)} 次提交（仓库共 ${fmt(repo.totalCommits)} 次），所有统计都基于这一段历史。`
              : `完整读完了全部 ${fmt(repo.commitsAnalyzed)} 次提交，所有数字都来自这段 Git 历史。`}
            作者邮箱已隐去，时间按 {repo.timezoneLabel} 归档，数据截至 {generatedDate}。
          </p>
          <div className="credits-links">
            {repo.source ? (
              <a href={repo.source} target="_blank" rel="noreferrer noopener">
                原始仓库 <ArrowUpRight size={16} aria-hidden="true" />
              </a>
            ) : null}
            <a href="https://github.com/PuerJJJ/reporadio" target="_blank" rel="noreferrer noopener">
              RepoRadio 源码 <ArrowUpRight size={16} aria-hidden="true" />
            </a>
          </div>
        </div>
        <div className="credits-actions">
          <button type="button" className="button button-primary" onClick={onPoster} disabled={posterBusy}>
            <DownloadSimple size={18} weight="bold" aria-hidden="true" />
            {posterBusy ? "正在制图" : "保存海报"}
          </button>
          <button type="button" className="button button-ghost" onClick={onCopy}>
            <Copy size={18} aria-hidden="true" />
            {copying ? "已复制" : "复制摘要"}
          </button>
        </div>
      </section>
    </div>
  );
}
