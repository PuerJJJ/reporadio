import type { TimelineUnit } from "./types.js";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

export function parseIsoOffset(iso: string): number {
  if (iso.endsWith("Z") || iso.endsWith("z")) return 0;
  const match = /([+-])(\d{2}):?(\d{2})$/.exec(iso);
  if (!match) return 0;
  const sign = match[1] === "-" ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3]));
}

export function formatTimezoneLabel(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  const hh = String(Math.floor(abs / 60)).padStart(2, "0");
  const mm = String(abs % 60).padStart(2, "0");
  return `UTC${sign}${hh}:${mm}`;
}

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  /** Monday = 0 ... Sunday = 6 */
  weekday: number;
  dateKey: string;
  pseudoMs: number;
}

/** Wall-clock parts for a fixed UTC offset. */
export function zonedParts(date: Date | string | number, offsetMinutes: number): ZonedParts {
  const ms = typeof date === "number" ? date : new Date(date).getTime();
  const shifted = new Date(ms + offsetMinutes * 60_000);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const weekday = (shifted.getUTCDay() + 6) % 7;
  const pseudoMs = Date.UTC(year, month - 1, day, hour, minute);
  return {
    year,
    month,
    day,
    hour,
    minute,
    weekday,
    dateKey: `${year}-${pad(month)}-${pad(day)}`,
    pseudoMs,
  };
}

export function formatDateLabel(date: Date | string | number, offsetMinutes: number): string {
  const p = zonedParts(date, offsetMinutes);
  return `${p.year}年${p.month}月${p.day}日`;
}

export function formatDateTimeLabel(date: Date | string | number, offsetMinutes: number): string {
  const p = zonedParts(date, offsetMinutes);
  return `${p.year}年${p.month}月${p.day}日 ${pad(p.hour)}:${pad(p.minute)}`;
}

export function formatShortDateLabel(date: Date | string | number, offsetMinutes: number): string {
  const p = zonedParts(date, offsetMinutes);
  return `${p.year}.${pad(p.month)}.${pad(p.day)}`;
}

export function formatAgeLabel(diffMs: number): string {
  const safe = Math.max(0, diffMs);
  if (safe < HOUR_MS) {
    const minutes = Math.max(1, Math.round(safe / 60_000));
    return `不到 ${minutes === 1 ? "1 分钟" : `${minutes} 分钟`}`.replace("不到 不到", "不到");
  }
  if (safe < DAY_MS) {
    return `${Math.round(safe / HOUR_MS)} 小时`;
  }
  const days = Math.floor(safe / DAY_MS);
  if (days < 60) return `${days} 天`;
  if (days < 365) return `${Math.floor(days / 30)} 个月`;
  const years = safe / (DAY_MS * 365.2425);
  const rounded = Math.round(years * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded} 年`;
}

export function formatAgePhrase(diffMs: number): string {
  const safe = Math.max(0, diffMs);
  if (safe < HOUR_MS) return "不到一个小时";
  if (safe < DAY_MS) return `${Math.round(safe / HOUR_MS)} 个小时`;
  const days = Math.floor(safe / DAY_MS);
  if (days < 60) return `${days} 天`;
  if (days < 365) return `${Math.floor(days / 30)} 个月`;
  const years = safe / (DAY_MS * 365.2425);
  const rounded = Math.round(years * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded} 年`;
}

export function chooseTimelineUnit(spanDays: number): TimelineUnit {
  if (spanDays <= 3) return "hour";
  if (spanDays <= 45) return "day";
  if (spanDays <= 420) return "week";
  if (spanDays <= 2000) return "month";
  return "quarter";
}

export const TIMELINE_UNIT_LABELS: Record<TimelineUnit, string> = {
  hour: "每小时",
  day: "每天",
  week: "每周",
  month: "每月",
  quarter: "每季度",
};

export interface BucketDescriptor {
  key: string;
  startPseudoMs: number;
  label: string;
  fullLabel: string;
}

/** Local wall-clock pseudo timestamp aligned to the start of its bucket. */
export function bucketStartPseudoMs(parts: ZonedParts, unit: TimelineUnit): number {
  const { year, month, day, hour } = parts;
  switch (unit) {
    case "hour":
      return Date.UTC(year, month - 1, day, hour);
    case "day":
      return Date.UTC(year, month - 1, day);
    case "week":
      return Date.UTC(year, month - 1, day) - parts.weekday * DAY_MS;
    case "month":
      return Date.UTC(year, month - 1, 1);
    case "quarter":
      return Date.UTC(year, Math.floor((month - 1) / 3) * 3, 1);
  }
}

export function nextBucketPseudoMs(pseudoMs: number, unit: TimelineUnit): number {
  const d = new Date(pseudoMs);
  switch (unit) {
    case "hour":
      return pseudoMs + HOUR_MS;
    case "day":
      return pseudoMs + DAY_MS;
    case "week":
      return pseudoMs + 7 * DAY_MS;
    case "month":
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
    case "quarter":
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 3, 1);
  }
}

export function describeBucket(pseudoMs: number, unit: TimelineUnit): BucketDescriptor {
  const d = new Date(pseudoMs);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const hour = d.getUTCHours();
  let label: string;
  let fullLabel: string;
  switch (unit) {
    case "hour":
      label = `${pad(hour)}:00`;
      fullLabel = `${year}年${month}月${day}日 ${pad(hour)}:00`;
      break;
    case "day":
      label = `${month}/${day}`;
      fullLabel = `${year}年${month}月${day}日`;
      break;
    case "week":
      label = `${month}/${day}`;
      fullLabel = `${year}年${month}月${day}日开始的一周`;
      break;
    case "month":
      label = `${month}月`;
      fullLabel = `${year}年${month}月`;
      break;
    case "quarter": {
      const q = Math.floor((month - 1) / 3) + 1;
      label = `${year} Q${q}`;
      fullLabel = `${year}年第${q}季度`;
      break;
    }
  }
  const key = `${unit}-${pseudoMs}`;
  return { key, startPseudoMs: pseudoMs, label, fullLabel };
}

export function formatSpokenDuration(seconds: number): string {
  const rounded = Math.max(5, Math.round(seconds / 5) * 5);
  const minutes = Math.floor(rounded / 60);
  const secs = rounded % 60;
  if (minutes === 0) return `约 ${secs} 秒`;
  if (secs === 0) return `约 ${minutes} 分钟`;
  return `约 ${minutes} 分 ${secs} 秒`;
}

export function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${pad(m)}:${pad(s)}`;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}
