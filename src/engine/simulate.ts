import { DEFAULT_DAYS_PER_MONTH, energyCost, monthlyFromDaily, wattMinutesToKWh } from "./cost";
import { MINUTES_PER_DAY, scheduleMask } from "./time";
import type { Appliance, ApplianceResult, DayResult, Project, RoomResult } from "./types";

export interface SimulationOptions {
  /** Days per month for the monthly estimate. Default 30. */
  daysPerMonth?: number;
}

/**
 * Power of one appliance for every minute of the day, in watts:
 * powerW while its schedule says on, standbyW otherwise.
 */
export function applianceProfile(appliance: Appliance): number[] {
  const mask = scheduleMask(appliance.schedule);
  const profile = new Array<number>(MINUTES_PER_DAY);
  for (let minute = 0; minute < MINUTES_PER_DAY; minute++) {
    profile[minute] = mask[minute] ? appliance.powerW : appliance.standbyW;
  }
  return profile;
}

/** Energy of a per-minute power profile (each value lasts one minute), in kWh. */
export function profileEnergyKWh(profileW: readonly number[]): number {
  let wattMinutes = 0;
  for (const watts of profileW) wattMinutes += watts;
  return wattMinutesToKWh(wattMinutes);
}

/** Adds per-minute series into one. Future models (solar, battery) add their series here. */
export function sumSeries(series: readonly (readonly number[])[]): number[] {
  const total = new Array<number>(MINUTES_PER_DAY).fill(0);
  for (const values of series) {
    for (let minute = 0; minute < MINUTES_PER_DAY; minute++) total[minute] += values[minute];
  }
  return total;
}

/**
 * Simulates one day minute by minute (1440 steps) and returns energy and cost
 * per appliance, per room and for the whole house. Pure: no I/O, no UI.
 */
export function simulateDay(project: Project, options: SimulationOptions = {}): DayResult {
  const { tariff, house } = project;
  const daysPerMonth = options.daysPerMonth ?? DEFAULT_DAYS_PER_MONTH;

  const appliances: ApplianceResult[] = [];
  const rooms: RoomResult[] = [];

  for (const floor of house.floors) {
    for (const room of floor.rooms) {
      let roomKWh = 0;
      for (const appliance of room.appliances) {
        const profileW = applianceProfile(appliance);
        const kWh = profileEnergyKWh(profileW);
        const onMinutes = scheduleMask(appliance.schedule).reduce((sum, on) => sum + on, 0);
        roomKWh += kWh;
        appliances.push({
          id: appliance.id,
          name: appliance.name,
          type: appliance.type,
          roomId: room.id,
          floorId: floor.id,
          onMinutes,
          kWh,
          cost: energyCost(kWh, tariff),
          profileW,
        });
      }
      rooms.push({
        id: room.id,
        name: room.name,
        floorId: floor.id,
        floorName: floor.name,
        kWh: roomKWh,
        cost: energyCost(roomKWh, tariff),
      });
    }
  }

  // The house load is the sum of all consumers. When solar or a battery are
  // added, they contribute further (signed) series to this sum.
  const totalW = sumSeries(appliances.map((a) => a.profileW));
  const totalKWh = profileEnergyKWh(totalW);
  const dailyCost = energyCost(totalKWh, tariff);

  let peakW = 0;
  let peakMinute = 0;
  totalW.forEach((watts, minute) => {
    if (watts > peakW) {
      peakW = watts;
      peakMinute = minute;
    }
  });

  return {
    totalW,
    appliances,
    rooms,
    totalKWh,
    peakW,
    peakMinute,
    dailyCost,
    monthlyCost: monthlyFromDaily(dailyCost, daysPerMonth),
    daysPerMonth,
    currency: tariff.currency,
  };
}
