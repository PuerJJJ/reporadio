import { useId, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import type { RepoReport, TimelineBucket } from "../../core/types.js";
import { fmt, pct } from "../util.js";

type Metric = "commits" | "churn";

const CHART_W = 720;
const CHART_H = 268;
const PAD = { left: 46, right: 14, top: 18, bottom: 38 };

function niceCeil(value: number): number {
  if (value <= 4) return 4;
  const exponent = 10 ** Math.floor(Math.log10(value));
  const fraction = value / exponent;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return nice * exponent;
}

function compact(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`;
  if (value >= 1000) return `${(value / 1000).toFixed(value >= 10_000 ? 0 : 1)}k`;
  return String(Math.round(value));
}

function axisLabel(bucket: TimelineBucket, unit: string): string {
  if (unit === "month") {
    const match = /^(\d{4})年(\d{1,2})月$/.exec(bucket.fullLabel);
    if (match) return `${match[1]}.${String(match[2]).padStart(2, "0")}`;
  }
  return bucket.label;
}

export function RhythmScene({ report }: { report: RepoReport }) {
  const [metric, setMetric] = useState<Metric>("commits");
  const [hovered, setHovered] = useState<number | null>(null);
  const gradientId = useId().replace(/:/g, "");
  const { timeline, rhythms } = report;
  const buckets = timeline.buckets;
  const count = buckets.length;
  const values = useMemo(
    () => buckets.map((bucket) => (metric === "commits" ? bucket.commits : bucket.insertions + bucket.deletions)),
    [buckets, metric],
  );
  const maxValue = niceCeil(Math.max(1, ...values));
  const plotWidth = CHART_W - PAD.left - PAD.right;
  const plotHeight = CHART_H - PAD.top - PAD.bottom;
  const slot = plotWidth / Math.max(1, count);
  const barWidth = Math.max(2, Math.min(22, slot * 0.62));
  let metricPeakIndex = 0;
  for (let index = 1; index < values.length; index += 1) {
    if ((values[index] ?? 0) > (values[metricPeakIndex] ?? 0)) metricPeakIndex = index;
  }
  const peakValue = values[metricPeakIndex] ?? 0;
  const activeIndex = hovered !== null && hovered < count ? hovered : metricPeakIndex;
  const activeBucket = buckets[activeIndex] ?? buckets[0];
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((fraction) => Math.round(maxValue * fraction));

  const tickCount = Math.min(6, count);
  const tickIndexes = Array.from({ length: tickCount }, (_, i) =>
    tickCount === 1 ? 0 : Math.round((i * (count - 1)) / (tickCount - 1)),
  ).filter((value, index, list) => list.indexOf(value) === index);

  const heatMax = Math.max(1, ...rhythms.weekday, ...rhythms.hour);
  const totalWeekday = rhythms.weekday.reduce((sum, value) => sum + value, 0) || 1;

  const chartLabel =
    metric === "commits"
      ? `提交活动柱状图，共 ${fmt(report.repo.commitsAnalyzed)} 次提交，${count} 个时间段，峰值 ${fmt(peakValue)} 次`
      : `代码改动行数柱状图，${count} 个时间段，峰值 ${fmt(peakValue)} 行`;

  return (
    <div className="rhythm-scene">
      <section className="panel chart-panel" aria-label="活动时间线">
        <header className="panel-head chart-head">
          <div>
            <h3>活动时间线</h3>
            <span>
              {timeline.unitLabel}归档 · {report.repo.firstDateLabel} 至 {report.repo.lastDateLabel}
            </span>
          </div>
          <div className="chart-toggle" role="group" aria-label="切换图表指标">
            <button type="button" aria-pressed={metric === "commits"} onClick={() => setMetric("commits")}>
              提交次数
            </button>
            <button type="button" aria-pressed={metric === "churn"} onClick={() => setMetric("churn")}>
              改动行数
            </button>
          </div>
        </header>

        <div className="chart-readout" aria-live="polite">
          <span className="chart-readout-label">{activeBucket?.fullLabel ?? "—"}</span>
          <strong>{fmt(activeBucket?.commits ?? 0)} 次提交</strong>
          <span>
            <span className="diff-add">+{fmt(activeBucket?.insertions ?? 0)}</span>{" "}
            <span className="diff-del">−{fmt(activeBucket?.deletions ?? 0)}</span>
          </span>
        </div>

        <div className="chart-wrap">
          <svg viewBox={`0 0 ${CHART_W} ${CHART_H}`} role="img" aria-label={chartLabel} onMouseLeave={() => setHovered(null)}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--chart-bar-top)" />
                <stop offset="100%" stopColor="var(--chart-bar-bottom)" />
              </linearGradient>
            </defs>
            {yTicks.map((tick) => {
              const y = PAD.top + plotHeight - (tick / maxValue) * plotHeight;
              return (
                <g key={tick}>
                  <line className="chart-grid" x1={PAD.left} x2={CHART_W - PAD.right} y1={y} y2={y} />
                  <text className="chart-tick" x={PAD.left - 9} y={y + 4} textAnchor="end">
                    {compact(tick)}
                  </text>
                </g>
              );
            })}
            {tickIndexes.map((index) => {
              const bucket = buckets[index];
              if (!bucket) return null;
              const x = PAD.left + index * slot + slot / 2;
              return (
                <text
                  key={bucket.key}
                  className="chart-tick chart-tick-x"
                  x={x}
                  y={CHART_H - 11}
                  textAnchor={index === 0 && count > 1 ? "start" : index === count - 1 && count > 1 ? "end" : "middle"}
                >
                  {axisLabel(bucket, timeline.unit)}
                </text>
              );
            })}
            {buckets.map((bucket, index) => {
              const value = values[index] ?? 0;
              const height = value > 0 ? Math.max(4, (value / maxValue) * plotHeight) : 2;
              const x = PAD.left + index * slot + (slot - barWidth) / 2;
              const y = PAD.top + plotHeight - height;
              const isPeak = index === metricPeakIndex;
              const isHovered = hovered === index;
              return (
                <g
                  key={bucket.key}
                  className={`chart-bar-group${isPeak ? " is-peak" : ""}${isHovered ? " is-hovered" : ""}`}
                  onMouseEnter={() => setHovered(index)}
                >
                  <title>
                    {bucket.fullLabel}：{fmt(bucket.commits)} 次提交，+{fmt(bucket.insertions)} / −{fmt(bucket.deletions)} 行
                  </title>
                  <rect
                    className="chart-bar-hit"
                    x={PAD.left + index * slot}
                    y={PAD.top}
                    width={Math.max(1, slot)}
                    height={plotHeight}
                  />
                  <rect
                    className="chart-bar"
                    x={x}
                    y={y}
                    width={barWidth}
                    height={height}
                    rx={Math.min(3, barWidth / 2)}
                    fill={isPeak ? "var(--accent)" : `url(#${gradientId})`}
                  />
                </g>
              );
            })}
          </svg>
        </div>

        <dl className="glance-grid">
          <div>
            <dt>最密集时段</dt>
            <dd>{buckets.find((bucket) => bucket.key === timeline.peakKey)?.fullLabel ?? "—"}</dd>
            <span>{fmt(timeline.peakCommits)} 次提交</span>
          </div>
          <div>
            <dt>单日最高纪录</dt>
            <dd>{timeline.busiestDay?.label ?? "—"}</dd>
            <span>{fmt(timeline.busiestDay?.commits ?? 0)} 次提交</span>
          </div>
          <div>
            <dt>高峰档期</dt>
            <dd>
              {rhythms.peakWeekdayLabel} {String(rhythms.peakHour).padStart(2, "0")}:00
            </dd>
            <span>
              {fmt(rhythms.peakHourCommits)} 次提交 · {pct(rhythms.peakHourCommits / Math.max(1, report.repo.commitsAnalyzed))}
            </span>
          </div>
          <div>
            <dt>最长停播</dt>
            <dd>
              {rhythms.longestGapDays > 0
                ? `${Number.isInteger(rhythms.longestGapDays) ? rhythms.longestGapDays : rhythms.longestGapDays.toFixed(1)} 天`
                : "无空档"}
            </dd>
            <span>
              {rhythms.longestGapDays > 0
                ? `${rhythms.longestGapFromLabel} → ${rhythms.longestGapToLabel}`
                : "每一次提交都紧接着上一次"}
            </span>
          </div>
        </dl>
      </section>

      <section className="panel clock-panel" aria-label="创作时钟">
        <header className="panel-head">
          <div>
            <h3>创作时钟</h3>
            <span>按作者本地时间（{report.repo.timezoneLabel}）归档的提交热度</span>
          </div>
          <div className="heat-legend" aria-hidden="true">
            <span>少</span>
            {[0.14, 0.36, 0.62, 1].map((level) => (
              <i key={level} style={{ "--level": level } as CSSProperties} />
            ))}
            <span>多</span>
          </div>
        </header>
        <div className="heatmap-scroll">
          <div
            className="heatmap"
            role="img"
            aria-label={`创作时钟：${rhythms.peakWeekdayLabel} ${String(rhythms.peakHour).padStart(2, "0")} 点提交最多，共 ${fmt(rhythms.peakHourCommits)} 次`}
          >
            <span aria-hidden="true" />
            {Array.from({ length: 24 }, (_, hour) => (
              <span key={hour} className="heat-hour" aria-hidden="true">
                {hour % 3 === 0 ? String(hour).padStart(2, "0") : ""}
              </span>
            ))}
            {rhythms.weekdayLabels.map((day, weekday) => {
              const commitsOnDay = rhythms.weekday[weekday] ?? 0;
              return (
                <div key={day} className="heat-row" style={{ display: "contents" }}>
                  <span className="heat-day">
                    {day}
                    <small>{pct(commitsOnDay / totalWeekday)}</small>
                  </span>
                  {Array.from({ length: 24 }, (_, hour) => {
                    const value = rhythms.hour[hour] ?? 0;
                    const weight = value > 0 ? Math.max(0.12, value / heatMax) : 0;
                    return (
                      <span
                        key={`${weekday}-${hour}`}
                        className={`heat-cell${value === 0 ? " is-empty" : ""}`}
                        style={{ "--heat": weight } as CSSProperties}
                        title={`${day} ${String(hour).padStart(2, "0")}:00 · ${fmt(value)} 次提交`}
                      />
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
        <p className="heat-note">颜色越深，那个小时收到的提交越多；时间按作者提交时记录的时区偏移换算为 {report.repo.timezoneLabel}。</p>
      </section>
    </div>
  );
}
