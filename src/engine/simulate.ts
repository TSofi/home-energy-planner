import { DEFAULT_DAYS_PER_MONTH, energyCost, monthlyFromDaily, wattMinutesToKWh } from "./cost";
import { outdoorCurve } from "./climate";
import { availableCoolW, availableHeatW, heatDemandW, simulateHeatDay } from "./heat";
import { energyPerWatt, fuelCost, sourceOf, unitKWh } from "./fuels";
import { sunDay } from "./sun";
import { isClimateAppliance } from "./applianceHeat";
import { MINUTES_PER_DAY, scheduleMask } from "./time";
import type { Appliance, ApplianceResult, DayResult, HeatSourceKind, Project, RoomResult } from "./types";

export interface SimulationOptions {
  /** Days per month for the monthly estimate. Default 30. */
  daysPerMonth?: number;
}

/**
 * Electric power of one appliance for every minute of the day, in watts:
 * powerW while its schedule says on, standbyW otherwise. With a thermostat,
 * `duty` says for each minute which share of the time (0-1) it is really on.
 * `electricShare` is the electricity per watt of powerW (0 for a gas radiator).
 */
export function applianceProfile(appliance: Appliance, duty?: readonly number[], electricShare = 1): number[] {
  const onW = appliance.powerW * electricShare;
  if (duty) return duty.map((share) => share * onW + (1 - share) * appliance.standbyW);
  const mask = scheduleMask(appliance.schedule);
  const profile = new Array<number>(MINUTES_PER_DAY);
  for (let minute = 0; minute < MINUTES_PER_DAY; minute++) {
    profile[minute] = mask[minute] ? onW : appliance.standbyW;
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
  const { tariff, house, climate, options: include } = project;
  const daysPerMonth = options.daysPerMonth ?? DEFAULT_DAYS_PER_MONTH;

  const appliances: ApplianceResult[] = [];
  const rooms: RoomResult[] = [];

  // Room temperatures come first: they decide how much thermostat heaters run.
  const outsideC = outdoorCurve(climate);
  const heatDay = simulateHeatDay(house, outsideC, climate.groundC, {
    sun: include.sun ? sunDay(climate) : undefined,
    people: include.people,
  });
  const demand = heatDemandW(house, Math.min(...outsideC), climate.groundC);
  const worstCaseW = new Array<number>(MINUTES_PER_DAY).fill(0);
  let heatingKWh = 0;
  const fuelKWhByKind = new Map<HeatSourceKind, number>();

  for (const floor of house.floors) {
    for (const room of floor.rooms) {
      let roomKWh = 0;
      let roomHeatingKWh = 0;
      let roomFuelKWh = 0;
      let roomHeatingFuelKWh = 0;
      let roomCost = 0;
      for (const appliance of room.appliances) {
        const duty = heatDay.duty.get(appliance.id);
        const source = sourceOf(appliance, house.heatSources);
        const use = energyPerWatt(source);
        const profileW = applianceProfile(appliance, duty, use.electric);
        const kWh = profileEnergyKWh(profileW);
        const share = duty ?? Array.from(scheduleMask(appliance.schedule));
        const onMinutes = share.reduce((sum, on) => sum + on, 0);
        const fuelKWh = wattMinutesToKWh(onMinutes * appliance.powerW * use.fuel);
        const cost = energyCost(kWh, tariff) + (source && fuelKWh > 0 ? fuelCost(fuelKWh, source) : 0);
        if (source && source.kind !== "heat_pump") fuelKWhByKind.set(source.kind, (fuelKWhByKind.get(source.kind) ?? 0) + fuelKWh);
        roomKWh += kWh;
        roomFuelKWh += fuelKWh;
        roomCost += cost;
        if (isClimateAppliance(appliance.type)) {
          roomHeatingKWh += kWh;
          roomHeatingFuelKWh += fuelKWh;
        }
        profileW.forEach((watts, minute) => {
          worstCaseW[minute] += duty && duty[minute] > 0 ? appliance.powerW * use.electric : watts;
        });
        appliances.push({
          id: appliance.id,
          name: appliance.name,
          type: appliance.type,
          roomId: room.id,
          floorId: floor.id,
          onMinutes,
          ...(source && { source: source.kind }),
          kWh,
          fuelKWh,
          cost,
          share,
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
        fuelKWh: roomFuelKWh,
        cost: roomCost,
        heat: {
          targetTempC: room.targetTempC,
          tempC,
          ...(heatDay.floorTempC.has(room.id) && { floorTempC: heatDay.floorTempC.get(room.id) }),
          minC: Math.min(...tempC),
          maxC: Math.max(...tempC),
          heatingKWh: roomHeatingKWh,
          heatingFuelKWh: roomHeatingFuelKWh,
          gains: heatDay.gains.get(room.id)!,
          neededHeatW: demand.get(room.id)!,
          availableHeatW: availableHeatW(room),
          availableCoolW: availableCoolW(room),
        },
      });
    }
  }

  // The house load is the sum of all consumers. When solar or a battery are
  // added, they contribute further (signed) series to this sum.
  const totalW = sumSeries(appliances.map((a) => a.profileW));
  const totalKWh = profileEnergyKWh(totalW);
  const electricityCost = energyCost(totalKWh, tariff);
  const fuels = house.heatSources
    .filter((s) => s.kind !== "heat_pump")
    .map((s) => {
      const kWh = fuelKWhByKind.get(s.kind) ?? 0;
      return { kind: s.kind, kWh, amount: kWh / unitKWh(s), unit: s.unit, cost: fuelCost(kWh, s) };
    });
  const dailyCost = electricityCost + fuels.reduce((sum, f) => sum + f.cost, 0);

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
    fuels,
    electricityCost,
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
