import { MINUTES_PER_DAY, parseTime } from "./time";
import type { Climate } from "./types";

export const COLDEST_MINUTE = 5 * 60;
/** The warmest time can start here at the earliest. */
export const EARLIEST_WARM_MINUTE = 6 * 60;

/**
 * Outdoor temperature for each minute: a smooth curve from the coldest value at
 * 05:00 up to the warmest, where it stays from warmFrom to warmTo, and back.
 * Swapped temperatures are tolerated; a warmTo before warmFrom counts as a moment.
 */
export function outdoorCurve(climate: Climate): number[] {
  const low = Math.min(climate.coldestC, climate.warmestC);
  const high = Math.max(climate.coldestC, climate.warmestC);
  const from = Math.max(EARLIEST_WARM_MINUTE, parseTime(climate.warmFrom));
  const warm = Math.max(0, parseTime(climate.warmTo) - from);
  const rise = from - COLDEST_MINUTE;
  const fall = MINUTES_PER_DAY - rise - warm;
  return Array.from({ length: MINUTES_PER_DAY }, (_, minute) => {
    const sinceColdest = (minute - COLDEST_MINUTE + MINUTES_PER_DAY) % MINUTES_PER_DAY;
    const phase = sinceColdest <= rise ? sinceColdest / rise : 1 + Math.max(0, sinceColdest - rise - warm) / fall;
    return low + ((high - low) * (1 - Math.cos(Math.PI * phase))) / 2;
  });
}
