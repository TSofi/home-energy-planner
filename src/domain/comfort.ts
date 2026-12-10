import type { RoomHeatResult, RoomResult } from "../engine";

/** How far from the wanted temperature still counts as reached. */
const TOLERANCE_C = 0.5;
const WARMER_C = 3;
/** Only a room that is really hot is a problem; a garage above its minimum is not. */
const HOT_ROOM_C = 26;
/** A room may be too hot for this long, for example after cooking. */
const SHORT_MINUTES = 60;

export type Comfort = "ok" | "warm" | "noHeating" | "weakHeating" | "shortHeating" | "hot";

type Temperatures = Pick<RoomHeatResult, "tempC" | "wantedLowC" | "wantedHighC">;

/** Degrees below the wanted temperature in one minute, 0 when it is reached. */
const tooCold = (h: Temperatures, m: number) => Math.max(0, h.wantedLowC[m] - TOLERANCE_C - h.tempC[m]);
const hotLimit = (h: Temperatures, m: number) => Math.max(HOT_ROOM_C, h.wantedHighC[m] + WARMER_C);
const tooHot = (h: Temperatures, m: number) => Math.max(0, h.tempC[m] - hotLimit(h, m));

/** Highest temperature that still counts as comfortable. */
export const comfortLimit = (targetC: number): number => Math.max(HOT_ROOM_C, targetC + WARMER_C);

/**
 * In a warm season a room has a range that is comfortable, not one wanted
 * temperature; null = the room has a wanted temperature, as in winter.
 */
export function comfortRange(heat: Temperatures): { low: number[]; high: number[] } | null {
  if (heat.wantedLowC.some((low, m) => heat.wantedHighC[m] <= low)) return null;
  return { low: heat.wantedLowC, high: heat.wantedHighC.map((_, m) => hotLimit(heat, m)) };
}

/** Whether a room reaches its wanted temperature, and if not, why. */
export function comfortOf(heat: RoomHeatResult): Comfort {
  const minutes = heat.tempC.map((_, m) => m);
  if (minutes.some((m) => tooCold(heat, m) > 0)) {
    if (heat.availableHeatW === 0) return "noHeating";
    return heat.availableHeatW < heat.neededHeatW ? "weakHeating" : "shortHeating";
  }
  if (minutes.filter((m) => tooHot(heat, m) > 0).length > Math.min(SHORT_MINUTES, minutes.length / 24)) return "hot";
  return minutes.some((m) => heat.tempC[m] > heat.wantedHighC[m] + WARMER_C) ? "warm" : "ok";
}

export const isComfortable = (room: Pick<RoomResult, "heat">): boolean => ["ok", "warm"].includes(comfortOf(room.heat));

/** How uncomfortable a room is over the day: degrees too cold or too hot, added up over the hours. */
export const discomfort = (heat: RoomHeatResult): number => heat.tempC.reduce((sum, _, m) => sum + tooCold(heat, m) + tooHot(heat, m), 0) / 60;
