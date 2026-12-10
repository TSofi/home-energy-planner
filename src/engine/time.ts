import type { TimeRange } from "./types";

export const MINUTES_PER_DAY = 1440;

const TIME_PATTERN = /^(\d{2}):(\d{2})$/;

/** True for "00:00" to "23:59", and for "24:00" when allow24 is set. */
export function isValidTime(text: string, allow24 = false): boolean {
  const match = TIME_PATTERN.exec(text);
  if (!match) return false;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (allow24 && hours === 24 && minutes === 0) return true;
  return hours <= 23 && minutes <= 59;
}

/** "HH:MM" to minutes after midnight (0-1440). Throws on bad input. */
export function parseTime(text: string): number {
  if (!isValidTime(text, true)) {
    throw new Error(`Invalid time "${text}", expected HH:MM`);
  }
  const [hours, minutes] = text.split(":").map(Number);
  return hours * 60 + minutes;
}

/** Minutes after midnight to "HH:MM". 1440 becomes "24:00". */
export function formatTime(minuteOfDay: number): string {
  const m = Math.max(0, Math.min(MINUTES_PER_DAY, Math.round(minuteOfDay)));
  const hours = Math.floor(m / 60);
  const minutes = m % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/** Why a range is not valid, or null when it is. */
export function timeRangeProblem(range: TimeRange): string | null {
  if (!isValidTime(range.start)) return `start "${range.start}" must be HH:MM between 00:00 and 23:59`;
  if (!isValidTime(range.end, true)) return `end "${range.end}" must be HH:MM between 00:00 and 24:00`;
  if (parseTime(range.start) === parseTime(range.end)) return "start and end are the same (zero length)";
  return null;
}

/**
 * Turns a schedule into a per-minute on/off mask of 1440 entries (1 = on).
 * Ranges crossing midnight wrap around; overlapping ranges are merged, so a
 * minute is never counted twice. Zero-length ranges are ignored.
 */
export function scheduleMask(schedule: readonly TimeRange[]): Uint8Array {
  const mask = new Uint8Array(MINUTES_PER_DAY);
  for (const range of schedule) {
    const start = parseTime(range.start) % MINUTES_PER_DAY;
    const end = parseTime(range.end);
    if (start === end % MINUTES_PER_DAY && end !== MINUTES_PER_DAY) continue;
    if (start < end) {
      mask.fill(1, start, end);
    } else {
      // Crosses midnight: start..23:59, then 00:00..end.
      mask.fill(1, start, MINUTES_PER_DAY);
      mask.fill(1, 0, end);
    }
  }
  return mask;
}
