import { MINUTES_PER_DAY } from "./time";
import type { Climate } from "./types";

export const COLDEST_MINUTE = 5 * 60;
export const WARMEST_MINUTE = 15 * 60;

/**
 * Outdoor temperature for each minute: a smooth curve from the coldest value at
 * 05:00 up to the warmest at 15:00 and back. Swapped values are tolerated.
 */
export function outdoorCurve(climate: Climate): number[] {
  const low = Math.min(climate.coldestC, climate.warmestC);
  const high = Math.max(climate.coldestC, climate.warmestC);
  const rise = WARMEST_MINUTE - COLDEST_MINUTE;
  const fall = MINUTES_PER_DAY - rise;
  return Array.from({ length: MINUTES_PER_DAY }, (_, minute) => {
    const sinceColdest = (minute - COLDEST_MINUTE + MINUTES_PER_DAY) % MINUTES_PER_DAY;
    const phase = sinceColdest <= rise ? sinceColdest / rise : 1 + (sinceColdest - rise) / fall;
    return low + ((high - low) * (1 - Math.cos(Math.PI * phase))) / 2;
  });
}
