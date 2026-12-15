import type { CSSProperties } from "react";
import { ArrowDown, Pause, Play } from "@phosphor-icons/react";
import type { RepoReport } from "../../core/types.js";
import type { Narrator } from "../useNarrator.js";
import { fmt } from "../util.js";

const WAVE_HEIGHTS = [24, 48, 34, 66, 42, 84, 58, 96, 38, 72, 30, 54, 88, 44, 64, 26, 76, 50, 92, 36, 60, 82, 46, 28, 68, 40, 56, 78, 32, 48, 22, 62, 36, 52, 30, 44];

export function Hero({ report, narrator }: { report: RepoReport; narrator: Narrator }) {
  const { repo, narrative } = report;
  const { status, position, hasCompleted } = narrator;
  const playing = status === "playing";
  const paused = status === "paused";
  const playLabel = playing ? "暂停一下" : paused ? "继续收听" : hasCompleted ? "重新听一遍" : "开始收听";
  const statusLabel = playing ? "正在播出" : paused ? "已暂停" : hasCompleted ? "播放完毕" : "本期已录制";

  return (
    <section className="hero" id="top" aria-labelledby="hero-title">
      <div className="hero-grid container">
        <div className="hero-copy">
          <div className={`onair-chip${playing ? " is-live" : ""}`}>
            <span className="onair-pip" aria-hidden="true" />
            <span>{statusLabel}</span>
            <span className="onair-genre">一部{narrative.genre}</span>
          </div>

          <h1 className="hero-title" id="hero-title">
            <span className="hero-title-bracket">《</span>
            <span className="hero-title-name">{repo.name}</span>
            <span className="hero-title-bracket">》</span>
          </h1>
          <p className="hero-sub">仓库纪录片 · 数据截至 {repo.lastDateLabel}</p>
          <p className="hero-logline">{narrative.logline}</p>

          <div className="hero-actions">
            <button type="button" className="button button-primary hero-play" onClick={narrator.toggle}>
              {playing ? <Pause size={20} weight="fill" aria-hidden="true" /> : <Play size={20} weight="fill" aria-hidden="true" />}
              <span>{playLabel}</span>
              <em>{narrative.runtimeLabel}</em>
            </button>
            <a className="button button-ghost hero-read" href="#chapter-opening">
              阅读文字稿
              <ArrowDown size={17} aria-hidden="true" />
            </a>
          </div>

          <dl className="hero-facts">
            <div>
              <dt>提交</dt>
              <dd>{fmt(repo.commitsAnalyzed)}</dd>
              <span>{repo.truncated ? `全库 ${fmt(repo.totalCommits)} 次` : "完整历史"}</span>
            </div>
            <div>
              <dt>作者</dt>
              <dd>{fmt(report.cast.totalAuthors)}</dd>
              <span>{report.cast.passersby > 0 ? `${fmt(report.cast.passersby)} 位只来一次` : "都是常驻班底"}</span>
            </div>
            <div>
              <dt>活跃日</dt>
              <dd>{fmt(repo.activeDays)}</dd>
              <span>都有新镜头</span>
            </div>
            <div>
              <dt>时间跨度</dt>
              <dd>{repo.ageLabel}</dd>
              <span>从 {repo.firstDateLabel} 起</span>
            </div>
          </dl>
        </div>

        <aside className="tuner" aria-label="节目播出单">
          <header className="tuner-head">
            <span className="tuner-brand">
              <svg viewBox="0 0 32 32" width="24" height="24" aria-hidden="true">
                <circle cx="5" cy="16" r="3" fill="currentColor" />
                <path d="M11 9a10 10 0 0 1 0 14M18 5a16 16 0 0 1 0 22" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
              </svg>
              RepoRadio <small>仓库电台</small>
            </span>
            <span className="tuner-edition">离线特辑</span>
          </header>

          <div className="tuner-stage">
            <div className={`tuner-disc${playing ? " is-spinning" : ""}${paused ? " is-paused" : ""}`} aria-hidden="true">
              <div className="disc-ring">
                <span className="disc-label">ON AIR</span>
                <small>仓库电台</small>
              </div>
            </div>
            <div className="tuner-meta">
              <span className="tuner-meta-label">本期主角</span>
              <h2>{repo.name}</h2>
              <p>
                <code>{report.initialCommit.shortSha}</code>
                <span aria-hidden="true"> → </span>
                <code>{repo.headShort}</code>
              </p>
              <p>
                {repo.branch ? `${repo.branch} 频道` : "独立频道"} · {repo.lastDateLabel} 截稿
              </p>
            </div>
          </div>

          <div className={`waveform${playing ? " is-live" : ""}`} aria-hidden="true">
            {WAVE_HEIGHTS.map((height, index) => (
              <span key={index} style={{ "--h": height, "--i": index } as CSSProperties} />
            ))}
          </div>

          <ol className="program">
            {narrative.chapters.map((chapter, index) => {
              const current = position.chapter === index && status !== "idle";
              return (
                <li key={chapter.id}>
                  <button
                    type="button"
                    className={`program-button${current ? " is-active" : ""}`}
                    onClick={() => narrator.playChapter(index)}
                    aria-label={`播放${chapter.label}：${chapter.title}`}
                  >
                    <span className="program-num">{chapter.number}</span>
                    <span className="program-copy">
                      <strong>{chapter.label}</strong>
                      <span>{chapter.title}</span>
                    </span>
                    <span className="program-dur">{chapter.estimatedSeconds >= 60 ? `${Math.floor(chapter.estimatedSeconds / 60)}:${String(chapter.estimatedSeconds % 60).padStart(2, "0")}` : `${chapter.estimatedSeconds}″`}</span>
                  </button>
                </li>
              );
            })}
          </ol>

          <footer className="tuner-foot">
            <span>{narrative.chapters.length} 幕 · {narrative.runtimeLabel}</span>
            <span>单文件 · 不联网</span>
          </footer>
        </aside>
      </div>
    </section>
  );
}
