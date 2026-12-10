import { MINUTES_PER_DAY, formatTime, parseTime } from "./time";
import type { Appliance, Fire, HeatSource, House } from "./types";

/**
 * Nobody knows the watts of a wood stove, but everybody knows how much wood goes
 * into it. The heat follows from the kilos, the stove's efficiency and how long
 * the fire burns. It has no thermostat: it gives its heat, wanted or not.
 */

/** Energy in 1 kg of dry fuel, kWh. */
const KWH_PER_KG: Partial<Record<string, number>> = { wood: 4.1, pellets: 4.8 };

const burnMinutes = (fire: Fire): number => Math.max(1, Math.min(MINUTES_PER_DAY, Math.round(fire.hours * 60)));

/** Heat the stove gives while the fire burns, in watts. */
export function fireHeatW(fire: Fire, source: Pick<HeatSource, "kind" | "efficiency"> | undefined): number {
  if (!source) return 0;
  return (fire.woodKg * (KWH_PER_KG[source.kind] ?? 0) * source.efficiency * 60_000) / burnMinutes(fire);
}

/** The house with every stove turned into an appliance with fixed power and time; unlit stoves stay cold. */
export function withFires(house: House, isLit: (fire: Fire) => boolean = (fire) => fire.daysPerWeek > 0): House {
  const convert = (a: Appliance): Appliance => {
    if (a.type !== "wood_stove" || !a.fire) return a;
    const minutes = burnMinutes(a.fire);
    const start = parseTime(a.fire.start) % MINUTES_PER_DAY;
    const schedule =
      minutes >= MINUTES_PER_DAY
        ? [{ start: "00:00", end: "24:00" }]
        : [{ start: formatTime(start), end: formatTime((start + minutes) % MINUTES_PER_DAY || MINUTES_PER_DAY) }];
    const source = house.heatSources.find((s) => s.kind === a.source);
    return { ...a, powerW: fireHeatW(a.fire, source), standbyW: 0, thermostat: false, schedule: isLit(a.fire) ? schedule : [] };
  };
  return {
    ...house,
    floors: house.floors.map((f) => ({ ...f, rooms: f.rooms.map((r) => ({ ...r, appliances: r.appliances.map(convert) })) })),
  };
}

/**
 * The different kinds of days in a week, with their number. Stoves that are lit
 * on fewer days are taken to be lit on the same days as the others.
 */
export function fireDays(house: House): { days: number; isLit: (fire: Fire) => boolean }[] {
  const fires = house.floors.flatMap((f) => f.rooms).flatMap((r) => r.appliances).flatMap((a) => (a.type === "wood_stove" && a.fire ? [a.fire] : []));
  const steps = [...new Set(fires.map((f) => Math.max(0, Math.min(7, f.daysPerWeek))))].filter((d) => d > 0).sort((a, b) => a - b);
  const kinds = steps.map((step, i) => ({ days: step - (steps[i - 1] ?? 0), isLit: (fire: Fire) => fire.daysPerWeek >= step }));
  const rest = 7 - (steps[steps.length - 1] ?? 0);
  return rest > 0 ? [...kinds, { days: rest, isLit: () => false }] : kinds;
}
