import type { ReactNode } from "react";
import { Play, Waveform } from "@phosphor-icons/react";
import type { RepoReport } from "../../core/types.js";
import type { Narrator } from "../useNarrator.js";
import { CastScene } from "../scenes/CastScene.js";
import { EpilogueScene } from "../scenes/EpilogueScene.js";
import { OpeningScene } from "../scenes/OpeningScene.js";
import { RhythmScene } from "../scenes/RhythmScene.js";
import { TerrainScene } from "../scenes/TerrainScene.js";

interface ChapterSectionProps {
  report: RepoReport;
  index: number;
  narrator: Narrator;
  onPoster: () => void;
  onCopy: () => void;
  copied: boolean;
  posterBusy: boolean;
}

export function ChapterSection({ report, index, narrator, onPoster, onCopy, copied, posterBusy }: ChapterSectionProps) {
  const chapter = report.narrative.chapters[index];
  if (!chapter) return null;
  const isActiveChapter = narrator.position.chapter === index;
  const highlight = narrator.status !== "idle";
  const chapterPlaying = isActiveChapter && narrator.status === "playing";

  let scene: ReactNode;
  switch (chapter.id) {
    case "opening":
      scene = <OpeningScene report={report} />;
      break;
    case "rhythm":
      scene = <RhythmScene report={report} />;
      break;
    case "cast":
      scene = <CastScene report={report} />;
      break;
    case "terrain":
      scene = <TerrainScene report={report} />;
      break;
    case "epilogue":
      scene = <EpilogueScene report={report} onPoster={onPoster} onCopy={onCopy} copying={copied} posterBusy={posterBusy} />;
      break;
  }

  return (
    <section
      id={`chapter-${chapter.id}`}
      className={`chapter chapter-${chapter.id}${isActiveChapter && highlight ? " is-current" : ""}`}
      aria-labelledby={`chapter-title-${chapter.id}`}
    >
      <div className="container">
        <header className="chapter-head">
          <div className="chapter-index" aria-hidden="true">
            <span className="chapter-number">{chapter.number}</span>
            <span className="chapter-label">{chapter.label}</span>
          </div>
          <div className="chapter-title-block">
            <h2 id={`chapter-title-${chapter.id}`}>{chapter.title}</h2>
            <p>{chapter.deck}</p>
          </div>
          <button
            type="button"
            className={`chapter-play${chapterPlaying ? " is-playing" : ""}`}
            onClick={() => narrator.playChapter(index)}
            aria-label={`${chapterPlaying ? "从头播放" : "播放"}${chapter.label}：${chapter.title}`}
          >
            <Play size={16} weight="fill" aria-hidden="true" />
            <span>{chapterPlaying ? "从头播放" : "听这一幕"}</span>
            <em>{chapter.estimatedLabel.replace(/^约\s*/, "")}</em>
          </button>
        </header>

        <div className="chapter-grid">
          <div className="chapter-visual">{scene}</div>
          <aside className="chapter-script" aria-label={`${chapter.title}旁白文字稿`}>
            <div className="script-head">
              <span>旁白文字稿</span>
              <span>
                {chapter.sentences.length} 句 · {chapter.estimatedLabel}
              </span>
            </div>
            <div className="script-body">
              {chapter.sentences.map((sentence, sentenceIndex) => {
                const active = highlight && isActiveChapter && narrator.position.sentence === sentenceIndex;
                return (
                  <button
                    key={`${chapter.id}-${sentenceIndex}`}
                    type="button"
                    className={`sentence${active ? " is-speaking" : ""}`}
                    aria-current={active ? "true" : undefined}
                    onClick={() => narrator.playFrom(index, sentenceIndex)}
                    title="从这一句开始朗读"
                  >
                    <span className="sentence-mark" aria-hidden="true">
                      {active ? <Waveform size={16} weight="bold" /> : <Play size={13} weight="fill" />}
                    </span>
                    <span className="sentence-text">{sentence}</span>
                  </button>
                );
              })}
            </div>
            <p className="script-hint">点击任意一句，从那里开始朗读</p>
          </aside>
        </div>
      </div>
    </section>
  );
}
