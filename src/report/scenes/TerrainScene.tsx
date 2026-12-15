import type { CSSProperties } from "react";
import { LinkSimple } from "@phosphor-icons/react";
import type { RepoReport } from "../../core/types.js";
import { formatBytes, fmt, pct } from "../util.js";

export function TerrainScene({ report }: { report: RepoReport }) {
  const languages = report.languages.filter((language) => language.bytes > 0 && language.share > 0);
  const topLanguages = languages.slice(0, 6);
  const hotspots = report.hotspots.slice(0, 6);
  const maxChurn = Math.max(1, ...hotspots.map((hot) => hot.churn));
  const couplings = report.couplings.slice(0, 4);

  return (
    <div className="terrain-scene">
      <section className="panel language-panel" aria-label="语言地形">
        <header className="panel-head">
          <div>
            <h3>语言地形</h3>
            <span>按当前版本文件体积计算，图像、锁文件与生成物已排除</span>
          </div>
          <span className="panel-meta">{fmt(report.repo.trackedFiles)} 个文件</span>
        </header>
        {topLanguages.length > 0 ? (
          <>
            <div className="language-strip" role="img" aria-label={`语言占比：${topLanguages.map((lang) => `${lang.name} ${pct(lang.share)}`).join("，")}`}>
              {topLanguages.map((language, index) => (
                <span
                  key={language.name}
                  data-tone={index % 6}
                  style={{ flexGrow: Math.max(language.share, 0.004), flexBasis: 0 }}
                  title={`${language.name} ${pct(language.share, 1)}`}
                />
              ))}
            </div>
            <ul className="language-legend">
              {topLanguages.map((language, index) => (
                <li key={language.name}>
                  <i data-tone={index % 6} aria-hidden="true" />
                  <span className="language-name">{language.name}</span>
                  <strong>{pct(language.share)}</strong>
                  <small>{formatBytes(language.bytes)}</small>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="empty-note">当前版本树里没有可识别的代码或文本文件。</p>
        )}
      </section>

      <section className="panel hotspot-panel" aria-label="改动热区">
        <header className="panel-head">
          <div>
            <h3>热区档案</h3>
            <span>被改动行数最多的文件，锁文件、图片与压缩产物不参与排名</span>
          </div>
          <span className="panel-meta">按改动行数</span>
        </header>
        {hotspots.length > 0 ? (
          <ol className="hotspot-list">
            {hotspots.map((hot, index) => (
              <li key={hot.path} className="hotspot-row">
                <span className="hotspot-rank">{String(index + 1).padStart(2, "0")}</span>
                <div className="hotspot-main">
                  <div className="hotspot-head">
                    <code className="hotspot-path">{hot.path}</code>
                    <span className="hotspot-touches">{fmt(hot.touches)} 次触碰</span>
                  </div>
                  <div className="hotspot-meter" aria-hidden="true">
                    <span style={{ "--share": hot.churn / maxChurn } as CSSProperties} />
                  </div>
                </div>
                <div className="hotspot-stat">
                  <span className="diff-add">+{fmt(hot.insertions)}</span>
                  <span className="diff-del">−{fmt(hot.deletions)}</span>
                  <small>{fmt(hot.authors)} 位作者</small>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="empty-note">没有文件留下可统计的改动行数。</p>
        )}
      </section>

      <section className="couplings" aria-label="同框搭档">
        <header className="panel-head">
          <div>
            <h3>同框搭档</h3>
            <span>经常在同一次提交里一起被改动的文件组合</span>
          </div>
          <LinkSimple size={22} aria-hidden="true" />
        </header>
        {couplings.length > 0 ? (
          <ol className="coupling-list">
            {couplings.map((pair, index) => (
              <li key={`${pair.files[0]}-${pair.files[1]}`}>
                <span className="coupling-rank">{index + 1}</span>
                <div className="coupling-pair">
                  <code>{pair.files[0]}</code>
                  <span className="coupling-x" aria-hidden="true">
                    ×
                  </span>
                  <code>{pair.files[1]}</code>
                </div>
                <div className="coupling-stat">
                  <strong>{fmt(pair.together)} 次同框</strong>
                  <small>同步率 {pct(pair.score)}</small>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="empty-note">样本还不够多，暂时没有哪两个文件稳定地一起出现。</p>
        )}
      </section>
    </div>
  );
}
