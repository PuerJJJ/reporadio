import { useEffect, useMemo, useRef } from "react";
import { DownloadSimple, Printer, SpeakerHigh, X } from "@phosphor-icons/react";
import type { RepoReport } from "../../core/types.js";
import type { Narrator } from "../useNarrator.js";

interface TranscriptDrawerProps {
  open: boolean;
  onClose: () => void;
  report: RepoReport;
  narrator: Narrator;
  onDownloadScript: () => void;
  onPrint: () => void;
}

export function TranscriptDrawer({ open, onClose, report, narrator, onDownloadScript, onPrint }: TranscriptDrawerProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusTimer = window.setTimeout(() => closeRef.current?.focus(), 30);
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocusRef.current?.focus?.();
    };
  }, [onClose, open]);

  const sortedVoices = useMemo(() => {
    return [...narrator.voices].sort((a, b) => {
      const az = /^zh/i.test(a.lang) ? 0 : 1;
      const bz = /^zh/i.test(b.lang) ? 0 : 1;
      return az - bz || a.name.localeCompare(b.name);
    });
  }, [narrator.voices]);

  if (!open) return null;
  const { narrative, repo } = report;
  const highlight = narrator.status !== "idle";

  return (
    <div className="drawer-layer">
      <button type="button" className="drawer-backdrop" aria-label="关闭完整文字稿" onClick={onClose} tabIndex={-1} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
        <header className="drawer-head">
          <div>
            <p className="drawer-kicker">RepoRadio · {repo.name}</p>
            <h2 id="drawer-title">完整文字稿</h2>
          </div>
          <button ref={closeRef} type="button" className="icon-button drawer-close" onClick={onClose} aria-label="关闭文字稿">
            <X size={22} aria-hidden="true" />
          </button>
        </header>

        <div className="drawer-tools">
          <label className="voice-picker" htmlFor="voice-select">
            <span>
              <SpeakerHigh size={17} aria-hidden="true" /> 朗读声音
            </span>
            <select
              id="voice-select"
              value={narrator.voiceURI}
              onChange={(event) => narrator.setVoiceURI(event.target.value)}
              disabled={sortedVoices.length === 0}
            >
              <option value="auto">自动选择中文声音</option>
              {sortedVoices.map((voice) => (
                <option key={voice.voiceURI} value={voice.voiceURI}>
                  {voice.name}（{voice.lang}）
                </option>
              ))}
            </select>
            {sortedVoices.length === 0 ? <small>使用浏览器默认声音</small> : null}
          </label>
          <div className="drawer-tool-buttons">
            <button type="button" className="chip-button" onClick={onDownloadScript}>
              <DownloadSimple size={17} aria-hidden="true" />
              导出 .md
            </button>
            <button type="button" className="chip-button" onClick={onPrint}>
              <Printer size={17} aria-hidden="true" />
              打印 / PDF
            </button>
          </div>
        </div>

        <div className="drawer-body">
          <p className="drawer-hint">
            共 {narrative.chapters.length} 幕 · {narrative.wordCount.toLocaleString("en-US")} 字 · 旁白{narrative.runtimeLabel}。点击任意一句，从那里开始朗读。
          </p>
          <div className="drawer-script">
            {narrative.chapters.map((chapter, chapterIndex) => (
              <section key={chapter.id} className="drawer-chapter">
                <h3>
                  <span>{chapter.id === "opening" ? "片头" : chapter.id === "epilogue" ? "终幕" : chapter.label}</span>
                  {chapter.title}
                </h3>
                {chapter.sentences.map((sentence, sentenceIndex) => {
                  const active = highlight && narrator.position.chapter === chapterIndex && narrator.position.sentence === sentenceIndex;
                  return (
                    <button
                      key={`${chapter.id}-${sentenceIndex}`}
                      type="button"
                      className={`drawer-sentence${active ? " is-speaking" : ""}`}
                      onClick={() => narrator.playFrom(chapterIndex, sentenceIndex)}
                    >
                      <span>{sentence}</span>
                    </button>
                  );
                })}
              </section>
            ))}
          </div>
        </div>

        <footer className="drawer-foot">
          <span>离线单文件 · 所有旁白由真实提交数据剪辑而成</span>
          <button type="button" className="chip-button" onClick={onClose}>
            回到影片
          </button>
        </footer>
      </aside>
    </div>
  );
}
