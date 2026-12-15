import type { CSSProperties } from "react";
import type { RepoReport } from "../../core/types.js";
import { fmt, initials, pct } from "../util.js";

export function CastScene({ report }: { report: RepoReport }) {
  const { cast } = report;
  const listed = cast.top.slice(0, 10);
  const hiddenCount = Math.max(0, cast.totalAuthors - listed.length);
  const remainingShare = listed.length > 0 ? listed.reduce((sum, author) => sum + author.share, 0) : 0;

  return (
    <div className="cast-scene">
      <section className="panel cast-panel" aria-label="值机名单">
        <header className="cast-summary">
          <div>
            <strong>{fmt(cast.totalAuthors)}</strong>
            <span>位作者登场</span>
          </div>
          <div>
            <strong>{fmt(cast.busFactor)}</strong>
            <span>人覆盖一半提交</span>
          </div>
          <div>
            <strong>{fmt(cast.passersby)}</strong>
            <span>位只出现一次</span>
          </div>
          <div>
            <strong>{pct(cast.topAuthorShare)}</strong>
            <span>来自第一位作者</span>
          </div>
        </header>

        {listed.length > 0 ? (
          <ol className="cast-list">
            {listed.map((author, index) => (
              <li key={author.id} className={`cast-row${index === 0 ? " is-lead" : ""}`}>
                <span className="cast-rank" aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="cast-avatar" data-tone={index % 6} aria-hidden="true">
                  {initials(author.name)}
                </span>
                <div className="cast-person">
                  <div className="cast-person-head">
                    <strong>{author.name}</strong>
                    <span>
                      {fmt(author.commits)} 次 <em>{pct(author.share)}</em>
                    </span>
                  </div>
                  <div className="share-track" aria-hidden="true">
                    <span style={{ "--share": author.share } as CSSProperties} />
                  </div>
                  {index === 0 ? (
                    <p className="cast-lead-meta">
                      活跃 {fmt(author.activeDays)} 天 · 首次 {author.firstDateLabel} · 最近 {author.lastDateLabel}
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="empty-note">作者名单暂时空白。</p>
        )}

        <footer className="cast-foot">
          {hiddenCount > 0 ? (
            <p>
              其余 <strong>{fmt(hiddenCount)}</strong> 位作者没有挤进前十，他们合计贡献了 {pct(Math.max(0, 1 - remainingShare))} 的提交。
            </p>
          ) : (
            <p>所有作者都已在这张名单里出现。</p>
          )}
        </footer>
      </section>
    </div>
  );
}
