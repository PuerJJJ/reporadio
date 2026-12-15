import { Quotes } from "@phosphor-icons/react";
import type { RepoReport } from "../../core/types.js";
import { fmt } from "../util.js";

export function OpeningScene({ report }: { report: RepoReport }) {
  const initial = report.initialCommit;
  return (
    <div className="opening-scene">
      <article className="opening-card" aria-label="首播档案">
        <header className="opening-ribbon">
          <span>首播档案</span>
          <span>{initial.dateLabel}</span>
        </header>
        <blockquote className="opening-quote">
          <Quotes size={40} weight="fill" aria-hidden="true" />
          <p>{initial.subject}</p>
        </blockquote>
        {initial.body ? <p className="opening-body">{initial.body.split("\n").slice(0, 3).join(" ")}</p> : null}
        <dl className="opening-meta">
          <div>
            <dt>第一作者</dt>
            <dd>{initial.author}</dd>
          </div>
          <div>
            <dt>起点</dt>
            <dd>
              <code>{initial.shortSha}</code>
            </dd>
          </div>
          <div>
            <dt>首帧改动</dt>
            <dd>
              <span className="diff-add">+{fmt(initial.insertions)}</span>{" "}
              <span className="diff-del">−{fmt(initial.deletions)}</span>
            </dd>
          </div>
        </dl>
        <div className="opening-seal" aria-hidden="true">
          <span>REC</span>
          <small>FIRST TAKE</small>
        </div>
      </article>

      {report.highlights.length > 0 ? (
        <div className="highlights">
          <div className="highlights-head">
            <span>高光镜头</span>
            <span>按单次改动行数选出</span>
          </div>
          <ol className="highlight-list">
            {report.highlights.map((item, index) => (
              <li key={item.sha} className="highlight-item">
                <span className="highlight-rank">{String(index + 1).padStart(2, "0")}</span>
                <div className="highlight-copy">
                  <p>{item.subject}</p>
                  <span>
                    {item.author} · {item.dateLabel} · <code>{item.shortSha}</code>
                  </span>
                </div>
                <div className="highlight-stat">
                  <strong>+{fmt(item.insertions)}</strong>
                  <span>−{fmt(item.deletions)}</span>
                </div>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  );
}
