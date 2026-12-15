import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, DownloadSimple, Moon, Printer, Sun } from "@phosphor-icons/react";
import { ChapterSection } from "./components/ChapterSection.js";
import { Hero } from "./components/Hero.js";
import { PlayerDock } from "./components/PlayerDock.js";
import { TranscriptDrawer } from "./components/TranscriptDrawer.js";
import { downloadPoster } from "./poster.js";
import type { ReportPayload, Theme } from "./types.js";
import { useNarrator } from "./useNarrator.js";
import { copyText, downloadBlob, safeFileName } from "./util.js";

function initialTheme(): Theme {
  try {
    const saved = window.localStorage.getItem("reporadio-theme");
    if (saved === "night" || saved === "paper") return saved;
  } catch {
    // Storage can be disabled for file:// documents; paper remains the default.
  }
  return "paper";
}

function SignalMark() {
  return (
    <svg viewBox="0 0 34 34" width="26" height="26" aria-hidden="true" className="brand-mark">
      <circle cx="5.5" cy="17" r="3.4" fill="currentColor" />
      <path d="M11.5 9.5a10.6 10.6 0 0 1 0 15M18.5 5.2a17 17 0 0 1 0 23.6M25.5 1.4a23 23 0 0 1 0 31.2" fill="none" stroke="currentColor" strokeWidth="2.7" strokeLinecap="round" />
    </svg>
  );
}

export function App({ payload }: { payload: ReportPayload }) {
  const { report } = payload;
  const { narrative, repo } = report;
  const chapters = narrative.chapters;
  const narrator = useNarrator(chapters);

  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [posterBusy, setPosterBusy] = useState(false);
  const toastTimer = useRef<number | null>(null);
  const copiedTimer = useRef<number | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem("reporadio-theme", theme);
    } catch {
      // The theme still applies for this view when storage is unavailable.
    }
  }, [theme]);

  useEffect(() => {
    if (!narrator.notice) return undefined;
    const timer = window.setTimeout(() => narrator.clearNotice(), 7000);
    return () => window.clearTimeout(timer);
  }, [narrator.clearNotice, narrator.notice]);

  useEffect(() => {
    return () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
      if (copiedTimer.current !== null) window.clearTimeout(copiedTimer.current);
    };
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3400);
  }, []);

  const handleCopy = useCallback(async () => {
    const okay = await copyText(payload.summaryMarkdown);
    if (okay) {
      setCopied(true);
      showToast("摘要已复制，去分享给朋友吧。");
      if (copiedTimer.current !== null) window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopied(false), 2200);
    } else {
      showToast("复制没有成功，请打开完整文字稿手动选择。");
    }
  }, [payload.summaryMarkdown, showToast]);

  const handlePoster = useCallback(async () => {
    if (posterBusy) return;
    setPosterBusy(true);
    try {
      await downloadPoster(report);
      showToast("海报已保存（1080 × 1350 PNG）。");
    } catch {
      showToast("海报没有成功生成，请再试一次。");
    } finally {
      setPosterBusy(false);
    }
  }, [posterBusy, report, showToast]);

  const handleDownloadScript = useCallback(() => {
    const blob = new Blob([payload.transcriptMarkdown], { type: "text/markdown;charset=utf-8" });
    downloadBlob(`reporadio-${safeFileName(repo.name)}-script.md`, blob);
    showToast("旁白文字稿已导出为 Markdown。");
  }, [payload.transcriptMarkdown, repo.name, showToast]);

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  const openDrawer = useCallback(() => setDrawerOpen(true), []);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const toggleTheme = useCallback(() => setTheme((current) => (current === "paper" ? "night" : "paper")), []);

  const tickerItems = [
    ...chapters.map((chapter) => `${chapter.id === "opening" ? "片头" : chapter.id === "epilogue" ? "终幕" : chapter.label} · ${chapter.title}`),
    "零 API Key · 完全离线",
    "可听 · 可读 · 可分享",
    "一个 HTML，带得走",
  ];
  const visibleToast = toast ?? narrator.notice;
  const generatedDate = report.generatedAt.slice(0, 10);

  return (
    <div className="app">
      <a className="skip-link" href="#chapter-opening">
        跳到正文
      </a>

      <header className="masthead">
        <div className="masthead-inner container">
          <a className="brand" href="#top" aria-label="RepoRadio 仓库电台，回到顶部">
            <SignalMark />
            <span className="brand-word">RepoRadio</span>
            <span className="brand-cn">仓库电台</span>
          </a>

          <nav className="mast-nav" aria-label="章节导航">
            {chapters.map((chapter) => (
              <a key={chapter.id} href={`#chapter-${chapter.id}`}>
                {chapter.id === "opening" ? "片头" : chapter.id === "epilogue" ? "终幕" : chapter.title}
              </a>
            ))}
          </nav>

          <div className="mast-actions">
            <button type="button" className="header-action" onClick={() => void handleCopy()} aria-label="复制本片摘要" title="复制本片摘要">
              <Copy size={18} aria-hidden="true" />
              <span>{copied ? "已复制" : "复制摘要"}</span>
            </button>
            <button
              type="button"
              className="header-action"
              onClick={() => void handlePoster()}
              disabled={posterBusy}
              aria-label="保存海报为 PNG"
              title="保存海报为 PNG"
            >
              <DownloadSimple size={18} aria-hidden="true" />
              <span>{posterBusy ? "正在制图" : "保存海报"}</span>
            </button>
            <button
              type="button"
              className="icon-button theme-toggle"
              onClick={toggleTheme}
              aria-label={theme === "paper" ? "切换到夜间模式" : "切换到纸张模式"}
              title={theme === "paper" ? "切换到夜间模式" : "切换到纸张模式"}
            >
              {theme === "paper" ? <Moon size={19} aria-hidden="true" /> : <Sun size={19} aria-hidden="true" />}
            </button>
          </div>
        </div>
      </header>

      <main>
        <Hero report={report} narrator={narrator} />

        <div className="ticker" aria-hidden="true">
          <div className="ticker-track">
            {[0, 1].map((copyIndex) => (
              <div className="ticker-group" key={copyIndex}>
                {tickerItems.map((item, index) => (
                  <span key={`${copyIndex}-${index}`} className="ticker-item">
                    <span className="ticker-mark" aria-hidden="true" />
                    {item}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>

        <div className="chapters">
          {chapters.map((chapter, index) => (
            <ChapterSection
              key={chapter.id}
              report={report}
              index={index}
              narrator={narrator}
              onPoster={() => void handlePoster()}
              onCopy={() => void handleCopy()}
              copied={copied}
              posterBusy={posterBusy}
            />
          ))}
        </div>

        <footer className="report-footer">
          <div className="container footer-grid">
            <div className="footer-brand">
              <p className="footer-wordmark">
                RepoRadio <span>仓库电台</span>
              </p>
              <p className="footer-tagline">给每个仓库，一部有声传记。</p>
            </div>
            <div className="footer-actions">
              <button type="button" className="chip-button" onClick={() => void handleCopy()}>
                <Copy size={16} aria-hidden="true" />
                复制摘要
              </button>
              <button type="button" className="chip-button" onClick={() => void handlePoster()} disabled={posterBusy}>
                <DownloadSimple size={16} aria-hidden="true" />
                保存海报
              </button>
              <button type="button" className="chip-button" onClick={openDrawer}>
                完整文字稿
              </button>
              <button type="button" className="chip-button" onClick={handlePrint}>
                <Printer size={16} aria-hidden="true" />
                打印 / PDF
              </button>
            </div>
            <p className="footer-meta">
              离线生成于 {generatedDate} · 没有联网 · 没有调用模型 ·{" "}
              <a href="https://github.com/PuerJJJ/reporadio" target="_blank" rel="noreferrer noopener">
                GitHub
              </a>{" "}
              · MIT License
            </p>
          </div>
        </footer>
      </main>

      <PlayerDock chapters={chapters} narrator={narrator} onOpenScript={openDrawer} />

      <TranscriptDrawer
        open={drawerOpen}
        onClose={closeDrawer}
        report={report}
        narrator={narrator}
        onDownloadScript={handleDownloadScript}
        onPrint={handlePrint}
      />

      {visibleToast ? (
        <div className="toast" role="status" aria-live="polite">
          {visibleToast}
        </div>
      ) : null}
    </div>
  );
}
