import { MINUTES_PER_DAY } from "./time";
import type { Climate } from "./types";

export const COLDEST_MINUTE = 5 * 60;
export const WARMEST_MINUTE = 15 * 60;

export const MAX_WARM_HOURS = 16;

/**
 * Outdoor temperature for each minute: a smooth curve from the coldest value at
 * 05:00 up to the warmest around 15:00, where it stays for warmHours, and back.
 * Swapped values are tolerated.
 */
export function outdoorCurve(climate: Climate): number[] {
  const low = Math.min(climate.coldestC, climate.warmestC);
  const high = Math.max(climate.coldestC, climate.warmestC);
  const warm = Math.min(MAX_WARM_HOURS, Math.max(0, climate.warmHours)) * 60;
  const rise = WARMEST_MINUTE - warm / 2 - COLDEST_MINUTE;
  const fall = MINUTES_PER_DAY - rise - warm;
  return Array.from({ length: MINUTES_PER_DAY }, (_, minute) => {
    const sinceColdest = (minute - COLDEST_MINUTE + MINUTES_PER_DAY) % MINUTES_PER_DAY;
    const phase = sinceColdest <= rise ? sinceColdest / rise : 1 + Math.max(0, sinceColdest - rise - warm) / fall;
    return low + ((high - low) * (1 - Math.cos(Math.PI * phase))) / 2;
  });
}
