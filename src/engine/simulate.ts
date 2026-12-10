import { heatPerWatt, isClimateAppliance } from "./applianceHeat";
import { outdoorCurve } from "./climate";
import { DEFAULT_DAYS_PER_MONTH, wattMinutesToKWh } from "./cost";
import { energyPerWatt, fuelCost, hasElectricity, missesFuel, needsElectricity, solarOnly, sourceOf, unitKWh } from "./fuels";
import { availableCoolW, availableHeatW, heatDemandW, simulateHouseDay, wantedLimits, type PlaceEffects } from "./heat";
import { currentPlan, withSeason } from "./season";
import { fireDays, withFires } from "./stove";
import { sunDay } from "./sun";
import { MINUTES_PER_DAY } from "./time";
import type { Appliance, ApplianceResult, DayResult, HeatSourceKind, House, Project, RoomResult } from "./types";

export interface SimulationOptions {
  /** Days per month for the monthly estimate. Default 30. */
  daysPerMonth?: number;
  /** How the places of objects change what they do; see domain/placeEffects.ts. */
  places?: PlaceEffects;
}

/** Energy of a per-minute power profile (each value lasts one minute), in kWh. */
export function profileEnergyKWh(profileW: readonly number[]): number {
  let wattMinutes = 0;
  for (const watts of profileW) wattMinutes += watts;
  return wattMinutesToKWh(wattMinutes);
}

/** Adds per-minute series into one. */
export function sumSeries(series: readonly (readonly number[])[]): number[] {
  const total = new Array<number>(MINUTES_PER_DAY).fill(0);
  for (const values of series) {
    for (let minute = 0; minute < MINUTES_PER_DAY; minute++) total[minute] += values[minute];
  }
  return total;
}

/** Room and floor id of things in the garden. */
export const GARDEN_ID = "garden";

/**
 * Simulates one day minute by minute (1440 steps) and returns energy and cost
 * per appliance, per room and for the whole house. Pure: no I/O, no UI.
 *
 * The day is one on which all stoves are lit. When they are not lit every day,
 * the other days of the week are simulated too, for the monthly cost.
 */
export function simulateDay(project: Project, options: SimulationOptions = {}): DayResult {
  const daysPerMonth = options.daysPerMonth ?? DEFAULT_DAYS_PER_MONTH;
  const house = withSmartHeating(withSeason(project.house, currentPlan(project)));
  const day = simulateOneDay(project, withFires(house), options.places);
  const kinds = fireDays(house);
  const others = kinds.slice(1).map((kind) => ({ days: kind.days, result: simulateOneDay(project, withFires(house, kind.isLit), options.places) }));
  const share = daysPerMonth / 7;
  /** Cost of a month from the cost on each kind of day. */
  const month = (cost: (r: DayResult) => number) =>
    share * (kinds[0].days * cost(day) + others.reduce((sum, o) => sum + o.days * cost(o.result), 0));

  day.appliances.forEach((a, i) => (a.monthlyCost = month((r) => r.appliances[i].cost)));
  day.rooms.forEach((room, i) => (room.monthlyCost = month((r) => r.rooms[i].cost)));
  if (day.garden) day.garden.monthlyCost = month((r) => r.garden!.cost);
  return { ...day, daysPerMonth, monthlyCost: month((r) => r.dailyCost) };
}

/** A smart control switches every heater off in time; only a fire cannot be controlled. */
const withSmartHeating = (house: House): House =>
  house.smartHeating === null
    ? house
    : {
        ...house,
        floors: house.floors.map((f) => ({
          ...f,
          rooms: f.rooms.map((r) => ({
            ...r,
            appliances: r.appliances.map((a) =>
              isClimateAppliance(a.type) && a.type !== "wood_stove" && a.type !== "gas_heater" ? { ...a, thermostat: true } : a,
            ),
          })),
        })),
      };

/** One day of a house whose stoves are already turned into power and time. Monthly costs are filled in by simulateDay. */
function simulateOneDay(project: Project, house: House, places?: PlaceEffects): DayResult {
  const { tariff, climate, options: include } = project;
  const plan = currentPlan(project);

  const outsideC = outdoorCurve(climate);
  const day = simulateHouseDay(house, outsideC, climate.groundC, {
    light: sunDay(climate),
    sunSeason: climate.season,
    sunInRooms: include.sun,
    people: include.people,
    places,
    season: plan,
  });
  const meanOutsideC = outsideC.reduce((a, b) => a + b, 0) / outsideC.length;
  const demand = heatDemandW(house, Math.min(...outsideC), climate.groundC);

  const totalW = sumSeries([...day.electricW.values()]);
  // Share of each bought kWh: what solar-only appliances use never comes from the grid.
  const gridShare = totalW.map((w, m) => (w - day.solarOnlyW[m] > 1e-9 ? Math.min(1, day.gridW[m] / (w - day.solarOnlyW[m])) : 0));
  const worstCaseW = [...totalW];
  const electricity = hasElectricity(house);
  const works = (a: Appliance) => !missesFuel(a, house.heatSources) && (electricity || !needsElectricity(a, house.heatSources));

  const appliances: ApplianceResult[] = [];
  const fuelKWhByKind = new Map<HeatSourceKind, number>();
  let heatingKWh = 0;

  /** Adds the results of all appliances in one place and returns their sums. */
  const addAppliances = (list: readonly Appliance[], roomId: string, floorId: string) => {
    const sum = { kWh: 0, fuelKWh: 0, cost: 0, heatingKWh: 0, heatingFuelKWh: 0 };
    for (const appliance of list) {
      const source = sourceOf(appliance, house.heatSources);
      const use = energyPerWatt(source);
      const share = day.share.get(appliance.id)!;
      const profileW = day.electricW.get(appliance.id)!;
      const onMinutes = share.reduce((total, on) => total + on, 0);
      const kWh = profileEnergyKWh(profileW);
      const onlySolar = solarOnly(appliance);
      const boughtKWh = onlySolar ? 0 : profileEnergyKWh(profileW.map((w, m) => w * gridShare[m]));
      const fuelKWh = wattMinutesToKWh(onMinutes * appliance.powerW * use.fuel);
      const cost = boughtKWh * tariff.pricePerKWh + (source && fuelKWh > 0 ? fuelCost(fuelKWh, source) : 0);
      if (source && source.kind !== "heat_pump") fuelKWhByKind.set(source.kind, (fuelKWhByKind.get(source.kind) ?? 0) + fuelKWh);

      if ((isClimateAppliance(appliance.type) && appliance.thermostat) || appliance.type === "pool") {
        const fullW = Math.max(0, appliance.powerW * use.electric - appliance.standbyW);
        share.forEach((on, m) => on > 0 && (worstCaseW[m] += (1 - on) * fullW));
      }
      sum.kWh += kWh;
      sum.fuelKWh += fuelKWh;
      sum.cost += cost;
      if (isClimateAppliance(appliance.type)) {
        sum.heatingKWh += kWh;
        sum.heatingFuelKWh += fuelKWh;
      }
      const waterC = day.waterC.get(appliance.id);
      appliances.push({
        id: appliance.id,
        name: appliance.name,
        type: appliance.type,
        roomId,
        floorId,
        onMinutes,
        ...(onlySolar ? { source: "solar" as const } : source && { source: source.kind }),
        noPower: !works(appliance),
        kWh,
        fuelKWh,
        cost,
        monthlyCost: 0,
        fullHeatW: appliance.powerW * heatPerWatt(appliance) * (1 - (places?.get(appliance.id)?.lostHeat ?? 0)),
        share,
        profileW,
        ...(waterC && { waterC }),
      });
    }
    heatingKWh += sum.heatingKWh;
    return sum;
  };

  const rooms: RoomResult[] = [];
  for (const floor of house.floors) {
    for (const room of floor.rooms) {
      const sum = addAppliances(room.appliances, room.id, floor.id);
      const tempC = day.tempC.get(room.id)!;
      const limits = wantedLimits(room, house, plan, meanOutsideC);
      rooms.push({
        id: room.id,
        name: room.name,
        floorId: floor.id,
        floorName: floor.name,
        kWh: sum.kWh,
        fuelKWh: sum.fuelKWh,
        cost: sum.cost,
        monthlyCost: 0,
        heat: {
          targetTempC: room.targetTempC,
          wantedLowC: limits.low,
          wantedHighC: limits.high,
          tempC,
          ...(day.floorTempC.has(room.id) && { floorTempC: day.floorTempC.get(room.id) }),
          minC: Math.min(...tempC),
          maxC: Math.max(...tempC),
          heatingKWh: sum.heatingKWh,
          heatingFuelKWh: sum.heatingFuelKWh,
          gains: day.gains.get(room.id)!,
          neededHeatW: demand.get(room.id)!,
          availableHeatW: availableHeatW(room, works, places),
          availableCoolW: availableCoolW(room, works),
        },
      });
    }
  }
  const garden = house.garden.length > 0 ? addAppliances(house.garden, GARDEN_ID, GARDEN_ID) : null;

  const gridKWh = profileEnergyKWh(day.gridW);
  const electricityCost = gridKWh * tariff.pricePerKWh;
  const fuels = house.heatSources
    .filter((s) => s.kind !== "heat_pump")
    .map((s) => {
      const kWh = fuelKWhByKind.get(s.kind) ?? 0;
      return { kind: s.kind, kWh, amount: kWh / unitKWh(s), unit: s.unit, cost: fuelCost(kWh, s) };
    });
  const solarUnusedKWh = profileEnergyKWh(day.solarUnusedW);
  const { grid, solar } = house.electricity;
  const soldIncome = grid && solar && solar.sellPrice !== null ? solarUnusedKWh * solar.sellPrice : 0;
  const dailyCost = electricityCost + fuels.reduce((sum, f) => sum + f.cost, 0) - soldIncome;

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
    garden: garden && { kWh: garden.kWh, fuelKWh: garden.fuelKWh, cost: garden.cost, monthlyCost: 0 },
    totalKWh: profileEnergyKWh(totalW),
    fuels,
    electricityCost,
    gridKWh,
    solarW: day.solarW,
    solarKWh: profileEnergyKWh(day.solarW),
    solarUnusedKWh,
    soldIncome,
    shortMinutes: day.shortMinutes,
    heatingKWh,
    peakW,
    peakMinute,
    worstCasePeakW: Math.max(...worstCaseW),
    dailyCost,
    monthlyCost: 0,
    daysPerMonth: DEFAULT_DAYS_PER_MONTH,
    currency: tariff.currency,
  };
}
