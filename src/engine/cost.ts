import type { Tariff } from "./types";

/** Days used to turn a daily figure into a monthly estimate. */
export const DEFAULT_DAYS_PER_MONTH = 30;

/** Cost of an amount of energy at a flat tariff. */
export function energyCost(kWh: number, tariff: Tariff): number {
  return kWh * tariff.pricePerKWh;
}

export function monthlyFromDaily(daily: number, daysPerMonth = DEFAULT_DAYS_PER_MONTH): number {
  return daily * daysPerMonth;
}

/** Energy of a constant power over a duration: watts x minutes -> kWh. */
export function wattMinutesToKWh(wattMinutes: number): number {
  return wattMinutes / 60 / 1000;
}
