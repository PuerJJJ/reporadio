import { ListBullets, Pause, Play, SkipBack, SkipForward } from "@phosphor-icons/react";
import type { NarrativeChapter } from "../../core/types.js";
import type { Narrator } from "../useNarrator.js";
import { clock } from "../util.js";

interface PlayerDockProps {
  chapters: NarrativeChapter[];
  narrator: Narrator;
  onOpenScript: () => void;
}

export function PlayerDock({ chapters, narrator, onOpenScript }: PlayerDockProps) {
  const { status, position, elapsedSeconds, totalSeconds, progress, hasCompleted } = narrator;
  const chapter = chapters[position.chapter];
  const sentence = chapter?.sentences[position.sentence] ?? "";
  const playing = status === "playing";
  const paused = status === "paused";
  const stateLabel = playing ? "正在播出" : paused ? "已暂停" : hasCompleted ? "播放完毕" : "待机";

  return (
    <div className="player-dock" role="region" aria-label="旁白播放器">
      <div className="player-inner">
        <button
          type="button"
          className={`player-play${playing ? " is-playing" : ""}`}
          onClick={narrator.toggle}
          aria-label={playing ? "暂停朗读" : paused ? "继续朗读" : hasCompleted ? "重新播放旁白" : "播放旁白"}
        >
          {playing ? <Pause size={24} weight="fill" aria-hidden="true" /> : <Play size={24} weight="fill" aria-hidden="true" />}
        </button>

        <div className="player-now">
          <div className="player-now-head">
            <span className="player-chapter">
              {chapter ? `${chapter.label} · ${chapter.title}` : "RepoRadio"}
            </span>
            <span className={`player-state${playing ? " is-live" : ""}`}>{stateLabel}</span>
          </div>
          <p className="player-sentence" title={sentence}>
            {sentence || "点击播放，开始收听这部仓库纪录片。"}
          </p>
          <div className="player-progress-row">
            <div
              className="player-progress"
              role="progressbar"
              aria-label="旁白播放进度"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
            >
              <span style={{ transform: `scaleX(${Math.max(0, Math.min(1, progress))})` }} />
            </div>
            <span className="player-time">
              {clock(elapsedSeconds)} <span>/</span> {clock(totalSeconds)}
            </span>
          </div>
        </div>

        <div className="player-controls">
          <button type="button" className="player-step" onClick={narrator.previousChapter} aria-label="上一幕" title="上一幕">
            <SkipBack size={20} weight="fill" aria-hidden="true" />
          </button>
          <button type="button" className="player-step" onClick={narrator.nextChapter} aria-label="下一幕" title="下一幕">
            <SkipForward size={20} weight="fill" aria-hidden="true" />
          </button>
          <button type="button" className="player-script" onClick={onOpenScript} aria-label="打开完整文字稿">
            <ListBullets size={19} weight="bold" aria-hidden="true" />
            <span>文字稿</span>
          </button>
        </div>
      </div>
    </div>
  );
}
