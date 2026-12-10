import { DEFAULT_DAYS_PER_MONTH, energyCost, monthlyFromDaily, wattMinutesToKWh } from "./cost";
import { outdoorCurve } from "./climate";
import { availableHeatW, heatDemandW, simulateHeatDay } from "./heat";
import { isClimateAppliance } from "./heatSources";
import { MINUTES_PER_DAY, scheduleMask } from "./time";
import type { Appliance, ApplianceResult, DayResult, Project, RoomResult } from "./types";

export interface SimulationOptions {
  /** Days per month for the monthly estimate. Default 30. */
  daysPerMonth?: number;
}

/**
 * Power of one appliance for every minute of the day, in watts:
 * powerW while its schedule says on, standbyW otherwise. With a thermostat,
 * `duty` says for each minute which share of the time (0-1) it is really on.
 */
export function applianceProfile(appliance: Appliance, duty?: readonly number[]): number[] {
  if (duty) return duty.map((share) => share * appliance.powerW + (1 - share) * appliance.standbyW);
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
  const { tariff, house, climate } = project;
  const daysPerMonth = options.daysPerMonth ?? DEFAULT_DAYS_PER_MONTH;

  const appliances: ApplianceResult[] = [];
  const rooms: RoomResult[] = [];

  // Room temperatures come first: they decide how much thermostat heaters run.
  const outsideC = outdoorCurve(climate);
  const heatDay = simulateHeatDay(house, outsideC, climate.groundC);
  const demand = heatDemandW(house, Math.min(...outsideC), climate.groundC);
  const worstCaseW = new Array<number>(MINUTES_PER_DAY).fill(0);
  let heatingKWh = 0;

  for (const floor of house.floors) {
    for (const room of floor.rooms) {
      let roomKWh = 0;
      let roomHeatingKWh = 0;
      for (const appliance of room.appliances) {
        const duty = heatDay.duty.get(appliance.id);
        const profileW = applianceProfile(appliance, duty);
        const kWh = profileEnergyKWh(profileW);
        const onMinutes = (duty ?? Array.from(scheduleMask(appliance.schedule))).reduce((sum, on) => sum + on, 0);
        roomKWh += kWh;
        if (isClimateAppliance(appliance.type)) roomHeatingKWh += kWh;
        profileW.forEach((watts, minute) => {
          worstCaseW[minute] += duty && duty[minute] > 0 ? appliance.powerW : watts;
        });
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
      heatingKWh += roomHeatingKWh;
      const tempC = heatDay.tempC.get(room.id)!;
      rooms.push({
        id: room.id,
        name: room.name,
        floorId: floor.id,
        floorName: floor.name,
        kWh: roomKWh,
        cost: energyCost(roomKWh, tariff),
        heat: {
          targetTempC: room.targetTempC,
          tempC,
          minC: Math.min(...tempC),
          maxC: Math.max(...tempC),
          heatingKWh: roomHeatingKWh,
          neededHeatW: demand.get(room.id)!,
          availableHeatW: availableHeatW(room),
        },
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
    outsideC,
    appliances,
    rooms,
    totalKWh,
    heatingKWh,
    peakW,
    peakMinute,
    worstCasePeakW: Math.max(...worstCaseW),
    dailyCost,
    monthlyCost: monthlyFromDaily(dailyCost, daysPerMonth),
    daysPerMonth,
    currency: tariff.currency,
  };
}
