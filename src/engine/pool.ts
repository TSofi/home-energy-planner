import type { Pool } from "./types";

/**
 * Heat of a swimming pool: the water is one big heat store. It loses heat to the
 * air, by evaporation (usually the largest part) and to the ground.
 */

const WATER_HEAT_J_PER_M3 = 4_186_000;
/** Heat passing from the water to the air (outdoors also to the cold sky), W/(m²·K). */
const TO_AIR = { indoor: 8, outdoor: 20 };
/** Evaporation, W per m² and kPa of vapour pressure difference; more with wind. */
const EVAPORATION = { indoor: 48, outdoor: 110 };
const HUMIDITY = { indoor: 0.55, outdoor: 0.65 };
/** Share that is left under a closed cover. */
const COVERED = { air: 0.5, evaporation: 0.08, sun: 0.6 };
const TO_GROUND = 0.5;
const SUN_ABSORBED = 0.75;

export const poolArea = (p: Pool): number => p.lengthM * p.widthM;
export const poolVolume = (p: Pool): number => poolArea(p) * p.depthM;
export const poolCapacity = (p: Pool): number => poolVolume(p) * WATER_HEAT_J_PER_M3;

/** Pressure of water vapour in air that cannot hold more, kPa. */
export const vapourPressure = (celsius: number): number => 0.6108 * Math.exp((17.27 * celsius) / (celsius + 237.3));

export interface PoolFlows {
  /** All in watts; positive = the water loses heat. */
  toAir: number;
  evaporation: number;
  toGround: number;
  /** Heat from the sun. */
  sun: number;
}

export function poolFlows(p: Pool, waterC: number, airC: number, groundC: number, covered: boolean, outdoor: boolean, sunWm2: number): PoolFlows {
  const area = poolArea(p);
  const place = outdoor ? "outdoor" : "indoor";
  const missingVapour = Math.max(0, vapourPressure(waterC) - HUMIDITY[place] * vapourPressure(airC));
  const sides = 2 * (p.lengthM + p.widthM) * p.depthM + area;
  return {
    toAir: area * TO_AIR[place] * (waterC - airC) * (covered ? COVERED.air : 1),
    evaporation: area * EVAPORATION[place] * missingVapour * (covered ? COVERED.evaporation : 1),
    toGround: sides * TO_GROUND * (waterC - groundC),
    sun: outdoor ? area * SUN_ABSORBED * sunWm2 * (covered ? COVERED.sun : 1) : 0,
  };
}
