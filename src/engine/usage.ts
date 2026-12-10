import { MINUTES_PER_DAY, scheduleMask } from "./time";
import type { Appliance } from "./types";

/** Appliances used "so many times a day" are spread over these hours. */
export const DAY_START = 7 * 60;
export const DAY_END = 22 * 60;

/** A number between 0 and 1 that is always the same for the same text. */
function fixedRandom(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0) / 4294967296;
}

/** Minutes per day the appliance is used, from its times per day. */
export const useMinutes = (use: NonNullable<Appliance["use"]>): number => Math.min(MINUTES_PER_DAY, Math.max(0, use.times * use.minutes));

/**
 * How much the appliance is meant to run in each minute, 0-1: from its
 * schedule, or spread over the day when only "times per day" is known. Every
 * appliance gets its own moments, so they do not all start together.
 */
export function operation(appliance: Appliance): number[] {
  if (!appliance.use) return Array.from(scheduleMask(appliance.schedule));
  const result = new Array<number>(MINUTES_PER_DAY).fill(0);
  const total = useMinutes(appliance.use);
  const times = Math.round(appliance.use.times);
  if (total <= 0 || times <= 0) return result;
  const each = total / times;
  const window = Math.max(DAY_END - DAY_START, total);
  const first = window > DAY_END - DAY_START ? Math.max(0, Math.min(DAY_START, MINUTES_PER_DAY - window)) : DAY_START;
  const slot = window / times;
  const shift = fixedRandom(appliance.id) * (slot - each);
  for (let i = 0; i < times; i++) {
    const start = first + i * slot + shift;
    const end = start + each;
    for (let m = Math.floor(start); m < end && m < MINUTES_PER_DAY; m++) {
      result[m] = Math.min(1, result[m] + Math.min(end, m + 1) - Math.max(start, m));
    }
  }
  return result;
}
