import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";
import {
  Article,
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Check,
  Code,
  Copy,
  GithubLogo,
  Image as ImageIcon,
  Pause,
  Play,
  SpeakerHigh,
} from "@phosphor-icons/react";
import type { NarrativeChapter, RepoReport } from "../../src/core/types.js";
import { DEMO_URL, INSTALL_COMMAND, REPO_URL, demo, demoChapters } from "./data.js";
import { copyText, fmt, formatClock } from "./util.js";

const TRAILER_SRC = "./audio/reporadio-trailer.mp3";
const TRAILER_FALLBACK_SECONDS = 48.336;
const WAVE_HEIGHTS = [22, 46, 30, 68, 38, 82, 52, 94, 40, 76, 34, 60, 90, 46, 66, 28, 74, 50, 88, 42, 62, 80, 48, 30, 70, 44, 58, 78, 36, 52, 26, 64, 38, 54, 32, 48];

type CopyState = "idle" | "copied" | "failed";

function SignalMark() {
  return (
    <svg viewBox="0 0 34 34" width="27" height="27" aria-hidden="true" className="brand-mark">
      <circle cx="5.5" cy="17" r="3.4" fill="currentColor" />
      <path d="M11.5 9.5a10.6 10.6 0 0 1 0 15M18.5 5.2a17 17 0 0 1 0 23.6M25.5 1.4a23 23 0 0 1 0 31.2" fill="none" stroke="currentColor" strokeWidth="2.7" strokeLinecap="round" />
    </svg>
  );
}

function useCopy(text: string) {
  const [state, setState] = useState<CopyState>("idle");
  const timerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);
  const copy = useCallback(async () => {
    const okay = await copyText(text);
    setState(okay ? "copied" : "failed");
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setState("idle"), 2200);
  }, [text]);
  return { state, copy };
}

function Header() {
  return (
    <header className="site-header">
      <div className="container header-inner">
        <a className="site-brand" href="#top" aria-label="RepoRadio 仓库电台，回到顶部">
          <SignalMark />
          <span className="site-brand-word">RepoRadio</span>
          <span className="site-brand-cn">仓库电台</span>
        </a>
        <nav className="site-nav" aria-label="页面导航">
          <a href="#how">五幕</a>
          <a href="#details">镜头</a>
          <a href="#artifacts">成片</a>
          <a href="#run">一条命令</a>
        </nav>
        <div className="header-actions">
          <a className="github-link" href={REPO_URL} target="_blank" rel="noreferrer noopener" aria-label="在 GitHub 查看 RepoRadio 源码">
            <GithubLogo size={19} aria-hidden="true" />
            <span>GitHub</span>
          </a>
          <a className="nav-demo" href={DEMO_URL}>
            打开样片
            <ArrowUpRight size={15} aria-hidden="true" />
          </a>
        </div>
      </div>
    </header>
  );
}

function InstallBar({ large = false }: { large?: boolean }) {
  const { state, copy } = useCopy(INSTALL_COMMAND);
  const label = state === "copied" ? "已复制" : state === "failed" ? "复制失败" : "复制命令";
  return (
    <div className={`install-bar${large ? " is-large" : ""}`} role="group" aria-label="安装命令">
      <span className="install-prompt" aria-hidden="true">$</span>
      <code>{INSTALL_COMMAND}</code>
      <button type="button" className={`copy-button state-${state}`} onClick={() => void copy()} aria-label={label}>
        {state === "copied" ? <Check size={16} weight="bold" aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
        <span>{label}</span>
      </button>
    </div>
  );
}

function TrailerPlayer() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(TRAILER_FALLBACK_SECONDS);
  const [error, setError] = useState<string | null>(null);

  const toggle = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    setError(null);
    if (audio.paused) {
      try {
        await audio.play();
      } catch {
        setPlaying(false);
        setError("预告片没有成功播放，可以直接打开样片收听完整朗读。");
      }
    } else {
      audio.pause();
    }
  };

  const progress = duration > 0 ? Math.min(1, time / duration) : 0;
  const total = duration > 0 ? duration : TRAILER_FALLBACK_SECONDS;

  return (
    <div className="trailer-wrap">
      <div className="ticket-player">
        <button
          type="button"
          className={`trailer-play${playing ? " is-playing" : ""}`}
          onClick={() => void toggle()}
          aria-label={playing ? "暂停预告片" : "播放预告片"}
        >
          {playing ? <Pause size={21} weight="fill" aria-hidden="true" /> : <Play size={21} weight="fill" aria-hidden="true" />}
        </button>
        <div className="trailer-body">
          <div className="trailer-head">
            <strong>{playing ? "正在播出" : "预告片"}</strong>
            <span>
              {formatClock(time)} / {formatClock(total)}
            </span>
          </div>
          <div className={`trailer-wave${playing ? " is-playing" : ""}`} aria-hidden="true">
            {WAVE_HEIGHTS.map((height, index) => (
              <span key={index} style={{ "--h": height, "--i": index } as CSSProperties} />
            ))}
          </div>
          <div
            className="trailer-progress"
            role="progressbar"
            aria-label="预告片播放进度"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
          >
            <span style={{ transform: `scaleX(${progress})` }} />
          </div>
        </div>
        <audio
          ref={audioRef}
          src={TRAILER_SRC}
          preload="metadata"
          onLoadedMetadata={(event) => {
            const value = event.currentTarget.duration;
            if (Number.isFinite(value) && value > 0) setDuration(value);
          }}
          onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setTime(0);
          }}
          onError={() => setError("预告片音频没有加载成功，可以直接打开样片收听完整朗读。")}
        />
      </div>
      {error ? (
        <p className="trailer-error" role="status">
          {error}
        </p>
      ) : (
        <p className="trailer-caption">预渲染旁白 · 48 秒 · Hono 真实提交数据</p>
      )}
    </div>
  );
}

function Hero() {
  return (
    <section className="hero" id="top" aria-labelledby="hero-title">
      <div className="container hero-grid">
        <div className="hero-copy">
          <h1 className="hero-title" id="hero-title">
            给代码，留一部
            <br />
            <span className="title-accent">有声</span>传记<span className="title-period">。</span>
          </h1>
          <p className="hero-lede">RepoRadio 把任意 Git 仓库，剪成一部可听、可读、可带走的离线纪录片。</p>
          <div className="hero-actions">
            <a className="btn btn-primary" href={DEMO_URL}>
              <Play size={18} weight="fill" aria-hidden="true" />
              先听 Hono 成片
            </a>
            <a className="text-link" href="#how">
              看看它怎么剪
              <ArrowDown size={16} aria-hidden="true" />
            </a>
          </div>
          <InstallBar />
          <p className="hero-fineprint">零 API Key · 数据留在本机 · 一条命令，产出一个 HTML</p>
        </div>

        <div className="hero-art" aria-label="Hono 样片预览与真实预告片">
          <div className="art-orbit" aria-hidden="true" />
          <article className="ticket">
            <header className="ticket-head">
              <span className="ticket-onair">
                <SignalMark /> ON AIR
              </span>
              <span>第 001 期 · 离线特辑</span>
            </header>
            <div className="ticket-main">
              <p className="ticket-kind">仓库纪录片</p>
              <h2>Hono</h2>
              <p className="ticket-genre">一部{narrativeGenre(demo)}</p>
              <p className="ticket-meta">2021.12.15 — 2026.12.14 · 5 年 · 3,063 次提交 · 396 位作者</p>
            </div>
            <TrailerPlayer />
            <footer className="ticket-foot">
              <span>真实样片 · 由 RepoRadio 生成</span>
              <a href={DEMO_URL}>
                听完整版
                <ArrowUpRight size={14} aria-hidden="true" />
              </a>
            </footer>
          </article>
          <figure className="poster-slip">
            <img src="./assets/poster-hono.png" width={1080} height={1350} alt="Hono 仓库纪录片海报：3,063 次提交，396 位作者" />
            <figcaption>还能带走一张海报</figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}

function narrativeGenre(report: RepoReport): string {
  return report.narrative.genre;
}

function TickerBand() {
  const items = ["五幕仓库纪录片", "零 API Key", "单文件 HTML", "内置逐句朗读", "1080 × 1350 海报", "本地优先", "MIT 开源"];
  return (
    <div className="band-ticker" aria-hidden="true">
      <div className="band-track">
        {[0, 1].map((copyIndex) => (
          <div className="band-group" key={copyIndex}>
            {items.map((item) => (
              <span className="band-item" key={`${copyIndex}-${item}`}>
                <i className="band-mark" />
                {item}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function HowSection() {
  const [selected, setSelected] = useState(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const chapter: NarrativeChapter | undefined = demoChapters[selected] ?? demoChapters[0];

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next = index;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") next = (index + 1) % demoChapters.length;
    else if (event.key === "ArrowUp" || event.key === "ArrowLeft") next = (index - 1 + demoChapters.length) % demoChapters.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = demoChapters.length - 1;
    else return;
    event.preventDefault();
    setSelected(next);
    tabRefs.current[next]?.focus();
  };

  if (!chapter) return null;
  const prefix = chapter.id === "opening" ? "片头" : chapter.id === "epilogue" ? "终幕" : chapter.label;

  return (
    <section className="section how" id="how" aria-labelledby="how-title">
      <div className="container how-grid">
        <div className="how-copy">
          <h2 className="section-title" id="how-title">
            五幕，
            <br />
            把仓库剪成
            <br />
            一部片子。
          </h2>
          <p>没有模型替你编故事。每一句旁白、每一个数字，都是从真实提交历史里剪出来的。</p>

          <div className="chapter-tabs" role="tablist" aria-label="五幕样片" aria-orientation="vertical">
            {demoChapters.map((item, index) => (
              <button
                key={item.id}
                ref={(node) => {
                  tabRefs.current[index] = node;
                }}
                type="button"
                role="tab"
                id={`tab-${item.id}`}
                aria-selected={selected === index}
                aria-controls="chapter-preview"
                tabIndex={selected === index ? 0 : -1}
                className="chapter-tab"
                onClick={() => setSelected(index)}
                onKeyDown={(event) => onTabKeyDown(event, index)}
              >
                <span className="tab-num">{item.number}</span>
                <span className="tab-title">{item.title}</span>
                <ArrowRight className="tab-arrow" size={16} aria-hidden="true" />
              </button>
            ))}
          </div>
          <p className="how-foot">点击标题切换片段，右侧都是 Hono 样片的原文。</p>
        </div>

        <div
          className="preview-board"
          id="chapter-preview"
          role="tabpanel"
          aria-labelledby={`tab-${chapter.id}`}
          tabIndex={0}
          key={chapter.id}
        >
          <span className="preview-big-number" aria-hidden="true">
            {chapter.number}
          </span>
          <div className="preview-meta">
            <span>
              {prefix} · 约 {Math.round(chapter.estimatedSeconds)} 秒
            </span>
            <span>{chapter.sentences.length} 句旁白</span>
          </div>
          <h3 className="preview-title">{chapter.title}</h3>
          <div className="preview-lines">
            {chapter.sentences.slice(0, 3).map((sentence, index) => (
              <p key={index}>{sentence}</p>
            ))}
          </div>
          <div className="preview-footer">
            <span>{chapter.deck}</span>
            <a href={`${DEMO_URL}#chapter-${chapter.id}`}>
              在完整样片里听这一幕
              <ArrowUpRight size={15} aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

function MiniChart({ report }: { report: RepoReport }) {
  const buckets = report.timeline.buckets;
  const values = buckets.map((bucket) => bucket.commits);
  const max = Math.max(1, ...values);
  const width = 600;
  const height = 148;
  const top = 8;
  const bottom = 118;
  const plotHeight = bottom - top;
  const slot = width / Math.max(1, buckets.length);
  const barWidth = Math.max(2.5, Math.min(18, slot * 0.62));
  const peak = buckets.find((bucket) => bucket.key === report.timeline.peakKey);
  const peakText = peak ? `${peak.fullLabel} · ${fmt(peak.commits)} 次提交` : "";
  return (
    <svg
      className="mini-chart"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Hono 每月提交活动时间线，峰值出现在 ${peakText}`}
    >
      {buckets.map((bucket, index) => {
        const ratio = bucket.commits / max;
        const barHeight = bucket.commits > 0 ? Math.max(3, ratio * plotHeight) : 2;
        const x = index * slot + (slot - barWidth) / 2;
        const y = bottom - barHeight;
        return (
          <rect
            key={bucket.key}
            className={`mini-bar${bucket.key === report.timeline.peakKey ? " is-peak" : ""}`}
            x={x}
            y={y}
            width={barWidth}
            height={barHeight}
            rx={Math.min(2, barWidth / 2)}
          />
        );
      })}
      <line className="mini-baseline" x1={0} x2={width} y1={bottom + 1} y2={bottom + 1} />
      <text className="mini-axis" x={0} y={height - 6}>
        2021.12
      </text>
      <text className="mini-axis" x={width} y={height - 6} textAnchor="end">
        2026.12
      </text>
    </svg>
  );
}

function DetailsSection() {
  const topCoupling = demo.couplings[0];
  const gapDays = Math.round(demo.rhythms.longestGapDays);
  return (
    <section className="section details" id="details" aria-labelledby="details-title">
      <div className="container details-grid">
        <div className="details-visual">
          <div className="minichart-card">
            <header className="mini-head">
              <div>
                <h3>Hono 的五年</h3>
                <p>每月提交活动时间线</p>
              </div>
              <div className="mini-peak">
                <span>峰值</span>
                <strong>139 次 · 2024年1月</strong>
              </div>
            </header>
            <MiniChart report={demo} />
            <dl className="mini-stats">
              <div>
                <dt>最长停播</dt>
                <dd>{gapDays} 天</dd>
              </div>
              <div>
                <dt>覆盖一半提交</dt>
                <dd>{demo.cast.busFactor} 人</dd>
              </div>
              <div>
                <dt>最默契的搭档</dt>
                <dd>{topCoupling ? fmt(topCoupling.together) : 0} 次</dd>
              </div>
            </dl>
          </div>
          <blockquote className="paper-note">
            <p>“改动最密集的角落是 src/types.ts，被 135 次提交触碰。”</p>
            <cite>—— 第三幕「代码地貌」样片原文</cite>
          </blockquote>
        </div>

        <div className="details-copy">
          <h2 className="section-title" id="details-title">
            数字不堆砌，
            <br />
            要剪成镜头。
          </h2>
          <p>RepoRadio 不只会数提交。它看时间、看人、看代码地貌，也看哪些文件总是一起出现。</p>
          <ol className="detail-list">
            <li>
              <span className="detail-index">01</span>
              <div>
                <h3>时间的形状</h3>
                <p>按每月、每周或每小时归档，找出最密集的一段、最长的一次停播，以及团队最常亮灯的时段。</p>
              </div>
            </li>
            <li>
              <span className="detail-index">02</span>
              <div>
                <h3>值机名单</h3>
                <p>作者邮箱隐去，按显示名聚合身份；谁撑起一半提交、多少名字只来过一次，都在片尾名单里。</p>
              </div>
            </li>
            <li>
              <span className="detail-index">03</span>
              <div>
                <h3>代码地貌与暗线</h3>
                <p>排除图片、锁文件与压缩产物后，再看语言地形、热区文件，以及经常在同一次提交里并肩出现的搭档。</p>
              </div>
            </li>
          </ol>
          <p className="details-aside">每一个数字都留着口径：时间按作者提交偏移归档，扫描上限会明写，结果可复现，不靠拍脑袋。</p>
        </div>
      </div>
    </section>
  );
}

function ArtifactsSection() {
  const artifacts = [
    {
      icon: <SpeakerHigh size={19} aria-hidden="true" />,
      title: "开口就能播",
      text: "调用浏览器内置语音逐句朗读，字幕跟着声音走；不请求云端 TTS，也不花一分钱。",
    },
    {
      icon: <Article size={19} aria-hidden="true" />,
      title: "完整文字稿",
      text: "五幕旁白、数据附录、摘要都能一键带走。导出 Markdown，或直接打印成 PDF。",
    },
    {
      icon: <ImageIcon size={19} aria-hidden="true" />,
      title: "一张能发的海报",
      text: "在成片里点一下，生成 1080 × 1350 的纸刊海报：真实时间线、第一帧、热区数字都在上面。",
    },
    {
      icon: <Code size={19} aria-hidden="true" />,
      title: "随时带走全部数据",
      text: "一条 --json 输出完整报告，--transcript 拿走旁白文字稿。想接入自己的页面，随你。",
    },
  ];
  return (
    <section className="section artifacts" id="artifacts" aria-labelledby="artifacts-title">
      <div className="container artifacts-grid">
        <div className="artifacts-copy">
          <h2 className="section-title" id="artifacts-title">
            有声音，
            <br />
            也摸得着。
          </h2>
          <p>互动网页只是起点。同一份提交数据，还能长成海报、文字稿、摘要，以及一块随时可复用的 JSON。</p>
          <div className="artifact-list">
            {artifacts.map((artifact) => (
              <article key={artifact.title} className="artifact-row">
                <span className="artifact-icon">{artifact.icon}</span>
                <div>
                  <h3>{artifact.title}</h3>
                  <p>{artifact.text}</p>
                </div>
              </article>
            ))}
          </div>
        </div>

        <div className="artifacts-visual">
          <figure className="poster-figure">
            <img
              src="./assets/poster-hono.png"
              width={1080}
              height={1350}
              loading="lazy"
              alt="Hono 仓库纪录片海报：标题 Hono，一篇不断对焦的悬疑片，3,063 次提交、396 位作者和一条活动时间线"
            />
            <figcaption>同一份数据的 1080 × 1350 海报</figcaption>
          </figure>
          <figure className="night-figure">
            <img
              src="./assets/report-night.png"
              width={1440}
              height={1000}
              loading="lazy"
              alt="RepoRadio 成片的夜间模式界面，显示 Hono 标题、试听台与五幕节目单"
            />
            <figcaption>成片 · 夜间模式</figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}

function TerminalSample() {
  return (
    <pre className="terminal-code" aria-label="终端运行示例">
      <code>
        <span className="t-prompt">$</span> npx github:PuerJJJ/reporadio .{"\n\n"}
        <span className="t-accent">◉ RepoRadio</span> 仓库电台 · v0.1.0{"\n"}
        <span className="t-dim">────────────────────────────────────────</span>
        {"\n"}
        {"  "}
        <span className="t-dim">制片人</span>  hono{"\n"}
        {"  "}
        <span className="t-dim">胶片盘</span>  3,063 次提交 · 396 位作者 · 5 年{"\n"}
        {"  "}
        <span className="t-dim">成品声</span>  5 幕 · 旁白约 3 分 10 秒{"\n"}
        {"  "}
        <span className="t-dim">输出</span>    reporadio.html{"\n"}
        <span className="t-dim">────────────────────────────────────────</span>
        {"\n"}
        <span className="t-accent">◉ 首映就绪</span>  reporadio.html{"\n"}
        <span className="t-dim">  单个 HTML，断网也能听、能看、能生成海报。</span>
      </code>
    </pre>
  );
}

function RunSection() {
  const { state, copy } = useCopy(INSTALL_COMMAND);
  const label = state === "copied" ? "已复制" : state === "failed" ? "复制失败" : "复制命令";
  return (
    <section className="section run" id="run" aria-labelledby="run-title">
      <div className="container run-grid">
        <div className="run-copy">
          <h2 className="section-title" id="run-title">
            一条命令，
            <br />
            剩下的交给磁带。
          </h2>
          <p>只需要 Node 20+ 和 Git。CLI 零运行时依赖，不联网、不需要 API Key，所有数字都在这台机器上剪出来。</p>
          <ol className="run-steps">
            <li>
              <span className="run-step-num">01</span>
              <div>
                <h3>指向仓库</h3>
                <p>本地目录、裸仓库，或一个公开的 Git URL。</p>
              </div>
            </li>
            <li>
              <span className="run-step-num">02</span>
              <div>
                <h3>离线剪辑</h3>
                <p>读完提交历史，按真实数据生成旁白、图表和画面。</p>
              </div>
            </li>
            <li>
              <span className="run-step-num">03</span>
              <div>
                <h3>收下成片</h3>
                <p>一个 HTML，发到聊天窗口、博客或 Pages，断网也能播。</p>
              </div>
            </li>
          </ol>
        </div>

        <div className="terminal-wrap">
          <div className="terminal">
            <header className="terminal-head">
              <span>终端示例 · 输出已节选</span>
              <button type="button" className="terminal-copy" onClick={() => void copy()} aria-label={label}>
                {state === "copied" ? <Check size={14} weight="bold" aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                {label}
              </button>
            </header>
            <TerminalSample />
          </div>
          <div className="terminal-chips" aria-label="更多命令行选项">
            <span>--open</span>
            <span>--transcript</span>
            <span>--json</span>
            <span>--max-commits 0</span>
            <span>Node 20+</span>
          </div>
          <p className="terminal-note">写入完成后终端会告诉你输出位置；加 --open 直接打开成片。</p>
        </div>
      </div>
    </section>
  );
}

function FinalSection() {
  return (
    <section className="section final" aria-labelledby="final-title">
      <div className="container final-inner">
        <h2 id="final-title">
          下一部片子，
          <br />
          <span>拍你的仓库。</span>
        </h2>
        <p>本地跑一条命令，或者把 RepoRadio 转给那个总在深夜提交的朋友。</p>
        <div className="final-actions">
          <a className="btn btn-primary" href={DEMO_URL}>
            <Play size={18} weight="fill" aria-hidden="true" />
            打开 Hono 成片
          </a>
          <a className="btn btn-outline" href={REPO_URL} target="_blank" rel="noreferrer noopener">
            <GithubLogo size={19} aria-hidden="true" />
            在 GitHub 看源码
          </a>
        </div>
        <div className="final-install">
          <InstallBar large />
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <div className="footer-brand">
          <SignalMark />
          <span>RepoRadio</span>
          <small>仓库电台</small>
        </div>
        <nav className="footer-links" aria-label="页脚链接">
          <a href={REPO_URL} target="_blank" rel="noreferrer noopener">
            GitHub
          </a>
          <a href={`${REPO_URL}/issues`} target="_blank" rel="noreferrer noopener">
            问题反馈
          </a>
          <a href={`${REPO_URL}/blob/main/LICENSE`} target="_blank" rel="noreferrer noopener">
            MIT License
          </a>
          <a href="https://github.com/PuerJJJ" target="_blank" rel="noreferrer noopener">
            PuerJJJ
          </a>
        </nav>
        <p className="footer-note">
          <span>给每个仓库，一部有声传记。样片主角为 honojs/hono（MIT），数据截至 2026年12月14日。</span>
          <span>所有统计均由真实 Git 历史生成，页面不加载追踪脚本。</span>
        </p>
      </div>
    </footer>
  );
}

export function App() {
  return (
    <div className="site">
      <a className="skip-link" href="#main">
        跳到正文
      </a>
      <Header />
      <main id="main">
        <Hero />
        <TickerBand />
        <HowSection />
        <DetailsSection />
        <ArtifactsSection />
        <RunSection />
        <FinalSection />
      </main>
      <Footer />
    </div>
  );
}
