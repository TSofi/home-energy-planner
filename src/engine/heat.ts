import { ADULT_HEAT_W, CHILD_HEAT_W, hasThermostat, heatPerWatt, isClimateAppliance, isCooling } from "./applianceHeat";
import { energyPerWatt, hasElectricity, missesFuel, solarOnly, sourceOf } from "./fuels";
import { boxAreaM2, roomArea, roomVolume } from "./geometry";
import { poolCapacity, poolFlows } from "./pool";
import { shadeClosed, solarPower, sunOnRoom, surroundingsOf, type RoomSun, type SunMinute } from "./sun";
import {
  HEATED_FLOOR_TO_ROOM_U,
  LOSS_PARTS,
  advance,
  buildThermalNetwork,
  heatFlowInto,
  heatFlows,
  stepsPerMinute,
  toFastNetwork,
  type LossPart,
  type ThermalNetwork,
} from "./thermalNetwork";
import { MINUTES_PER_DAY, scheduleMask } from "./time";
import { SUMMER_LOW_C } from "./season";
import type { Appliance, DayResult, House, Pool, Room, RoomGains, Season, SeasonPlan } from "./types";
import { operation } from "./usage";

/**
 * A thermostat keeps a heated floor at most this much warmer than the wanted room
 * temperature (29 °C in a 20 °C room); more is unpleasant to walk on.
 */
export const MAX_FLOOR_ABOVE_ROOM_C = 9;
/** A heated floor reacts slowly, so it aims to reach the wanted temperature over this time. */
const FLOOR_RESPONSE_SECONDS = 30 * 60;
const MAX_DAYS = 120;
const SETTLED_C = 0.005;
/** Part of the energy that is lost when charging a battery, and again when using it. */
const BATTERY_EFFICIENCY = 0.95;

export interface HouseDay {
  /** Room temperature at the end of each minute, by room id. */
  tempC: Map<string, number[]>;
  /** Warm-floor temperature at the end of each minute, for rooms with floor heating. */
  floorTempC: Map<string, number[]>;
  /** Water temperature at the end of each minute, by appliance id of the pool. */
  waterC: Map<string, number[]>;
  /** Heat entering each room, by room id. */
  gains: Map<string, RoomGains>;
  /** How much each appliance really ran per minute (0-1), by appliance id. */
  share: Map<string, number[]>;
  /** Electric power of each appliance per minute, by appliance id. */
  electricW: Map<string, number[]>;
  /** Electricity of the whole house per minute. */
  solarW: number[];
  solarUnusedW: number[];
  gridW: number[];
  batteryKWh: number[];
  /** Appliances that may only use solar power are not part of what the grid has to deliver. */
  solarOnlyW: number[];
  /** Minutes with less electricity than wanted. */
  shortMinutes: number;
}

/** How the place of an object changes what it does. */
export interface PlaceEffect {
  /** Share of the heat of a radiator that goes straight out through the wall or window behind it. */
  lostHeat?: number;
  /** Extra electricity per minute as a share, for a fridge next to something hot. */
  extraPower?: number[];
}
export type PlaceEffects = ReadonlyMap<string, PlaceEffect>;

/** Weather and people. Leave a part out and it is not counted as heat in the rooms. */
export interface HouseDayOptions {
  /** Sunlight for the solar panels and the pool. */
  light?: SunMinute[];
  /** Time of year of `light`: trees around the house have leaves or not. */
  sunSeason?: Season;
  /** Whether the sun warms the rooms too. */
  sunInRooms?: boolean;
  people?: boolean;
  /** By appliance id; left out = the place of objects does not matter. */
  places?: PlaceEffects;
  /** How the house is used in this season. */
  season?: SeasonPlan;
}

/** Smart heating starts this long before somebody comes, so that the room is warm in time. */
const PREHEAT_MINUTES = 120;

/** Limits of the temperature a room should have, per minute, and those the heating works with. */
export interface WantedLimits {
  /** Limits of what people find pleasant. */
  low: number[];
  high: number[];
  /** What the thermostats of heaters and air conditioners aim for. */
  heatTo: number[];
  coolTo: number[];
}

/**
 * With open windows people are content with more warmth the warmer it is
 * outside: 0.33 × outdoor mean + 20.8 °C (EN 16798-1, best category), here
 * between 26 and 30 °C. The rooms count as too hot 3 °C above `high`.
 */
const pleasantHigh = (meanOutsideC: number): number => Math.max(26, Math.min(30, 0.33 * meanOutsideC + 20.8)) - 3;

export function wantedLimits(room: Room, house: House, season?: SeasonPlan, meanOutsideC = 0): WantedLimits {
  const target = room.targetTempC;
  const constant = (value = target) => new Array<number>(MINUTES_PER_DAY).fill(value);
  // Whoever opens the windows or cools expects warm rooms, not exactly the temperature of winter.
  const isWarm = season && (season.airing || season.ac === "cool" || !season.heating);
  const cool = isWarm ? Math.max(target, season.coolToC) : target;
  const warm = isWarm ? Math.max(cool, season.airing ? pleasantHigh(meanOutsideC) : 0) : target;
  if (season && !season.heating) return { low: constant(Math.min(target, SUMMER_LOW_C)), high: constant(warm), heatTo: constant(), coolTo: constant(cool) };
  const { people } = room;
  // A room without people in the plan may still be used, so it keeps its temperature.
  if (!house.smartHeating || people.adults + people.children === 0) return { low: constant(), high: constant(warm), heatTo: constant(), coolTo: constant(cool) };
  const { setbackC } = house.smartHeating;
  const here = scheduleMask(people.schedule);
  let next = Infinity;
  const soon = new Uint8Array(MINUTES_PER_DAY);
  for (let m = 2 * MINUTES_PER_DAY - 1; m >= 0; m--) {
    if (here[m % MINUTES_PER_DAY]) next = m;
    soon[m % MINUTES_PER_DAY] = next - m <= PREHEAT_MINUTES ? 1 : 0;
  }
  return {
    low: Array.from(here, (x) => (x ? target : target - setbackC)),
    high: Array.from(here, (x) => (x ? warm : warm + setbackC)),
    heatTo: Array.from(soon, (x) => (x ? target : target - setbackC)),
    coolTo: Array.from(here, (x) => (x ? cool : cool + setbackC)),
  };
}

/**
 * Who gets electricity when there is not enough:
 * - free:    the grid delivers whatever is missing; fuel heaters are always free
 * - first:   no grid; lamps, fridge, cooking share the solar power first
 * - limited: heating without grid, and everything set to "solar panels only"
 */
type Tier = "free" | "first" | "limited";

/** One value per minute. Typed arrays make the many small steps several times faster. */
type Series = Float64Array;
const zeros = (): Series => new Float64Array(MINUTES_PER_DAY);
const list = (series: Series): number[] => Array.from(series);
const perTier = <T,>(make: () => T): Record<Tier, T> => ({ free: make(), first: make(), limited: make() });

/** An appliance that a temperature switches on and off. */
interface Controlled {
  appliance: Appliance;
  /** Heat at full power, always positive. */
  heatW: number;
  /** Electricity at full power, beyond standby. */
  electricW: number;
  limited: boolean;
  mask: Series;
  duty: Series;
}

/** Thermostat appliances of one kind: fed by limited solar power, or by anything else. */
interface Group {
  limited: Controlled[];
  free: Controlled[];
}

interface RoomPlan {
  room: Room;
  node: number;
  floor: number | undefined;
  /** W/K between the warm floor and the room. */
  floorToRoom: number;
  /** Heat that leaves through wide open windows, W/K; 0 when nobody opens them. */
  airing: number;
  /** Windows are closed again at this temperature. */
  airTo: number;
  /** Temperatures the thermostats aim for, per minute. */
  heatTo: Series;
  coolTo: Series;
  gains: Record<keyof RoomGains, Series>;
  sun: Record<keyof RoomSun, Series> | undefined;
  /** Heat of appliances without thermostat, per minute, by who feeds them. */
  plainRoom: Record<Tier, Series>;
  plainFloor: Record<Tier, Series>;
  waste: Record<Tier, Series>;
  /** True when some of the heat above depends on solar power. */
  scaled: boolean;
  heaters: Group;
  floorHeaters: Group;
  coolers: Group;
  /** Cooling without thermostat: uses full power, but never cools below the wanted temperature. */
  plainCoolers: Controlled[];
  pools: PoolPlan[];
}

interface PoolPlan {
  pool: Pool;
  /** Undefined = in the garden. */
  room: RoomPlan | undefined;
  heater: Controlled;
  swimming: Uint8Array;
  capacity: number;
  waterC: number;
  record: Series;
}

/** Heat given by the people in a room, per minute. */
export function peopleHeatW(room: Room): number[] {
  const watts = room.people.adults * ADULT_HEAT_W + room.people.children * CHILD_HEAT_W;
  return Array.from(scheduleMask(room.people.schedule), (here) => here * watts);
}

interface Delivered {
  heat: number;
  electric: number;
}
const NOTHING: Delivered = { heat: 0, electric: 0 };

/** Runs a group of appliances just enough to give `neededW`; returns the heat they give. */
function run(group: Controlled[], neededW: number, minute: number, scale: number, weight: number): Delivered {
  if (group.length === 0 || neededW <= 0) return NOTHING;
  let available = 0;
  for (const c of group) available += c.heatW * c.mask[minute];
  if (available <= 0) return NOTHING;
  const duty = Math.min(1, neededW / available) * scale;
  let electric = 0;
  for (const c of group) {
    const share = duty * c.mask[minute];
    c.duty[minute] += share * weight;
    electric += share * c.electricW;
  }
  return { heat: duty * available, electric };
}

/** Electricity a group would like to have to give `neededW`. */
function wish(group: Controlled[], neededW: number, minute: number): Delivered {
  return run(group, neededW, minute, 1, 0);
}

/**
 * One day of the whole house: room and pool temperatures, thermostats, solar
 * panels and battery, minute by minute. Every day is taken to be the same, so
 * days are repeated until one starts and ends in the same state; that day is
 * returned. This way the start does not give or take "free" heat.
 *
 * Thermostats are modelled as running at partial power (the average of a real
 * one that switches on and off).
 */
export function simulateHouseDay(house: House, outsideC: readonly number[], groundC: number, options: HouseDayOptions = {}): HouseDay {
  const net = buildThermalNetwork(house);
  const fast = toFastNetwork(net);
  const { grid, solar } = house.electricity;
  const powered = hasElectricity(house);
  const solarW = solar && options.light ? Float64Array.from(solarPower(solar, options.light, outsideC)) : zeros();
  const batteryWh = (solar?.batteryKWh ?? 0) * 1000;
  const sunWm2 = options.light ? Float64Array.from(options.light, (s) => s.horizontal) : zeros();
  const outsideSeries = Float64Array.from(outsideC);

  /** Electricity of appliances without thermostat, and standby, per minute. */
  const load = perTier(zeros);
  const scale = perTier(() => zeros().fill(1));
  const plain: { appliance: Appliance; tier: Tier; base: Series; wishW: Series }[] = [];
  const controlled: { item: Controlled; standby: Tier; pump: Series | undefined }[] = [];
  const pools: PoolPlan[] = [];

  const tierOf = (a: Appliance, electric: boolean): Tier => {
    if (!electric) return "free";
    if (solarOnly(a)) return "limited";
    if (grid) return "free";
    return isClimateAppliance(a.type) || a.type === "pool" ? "limited" : "first";
  };

  const addAppliance = (a: Appliance, plan: RoomPlan | undefined) => {
    const use = energyPerWatt(sourceOf(a, house.heatSources));
    const onW = a.powerW * use.electric;
    const base = missesFuel(a, house.heatSources) ? zeros() : Float64Array.from(operation(a));
    const tier = tierOf(a, onW > 0);
    // Standby and pumps are small: without grid they belong to the first group.
    const small: Tier = grid ? "free" : "first";
    const place = options.places?.get(a.id);
    const heat = heatPerWatt(a) * (1 - (place?.lostHeat ?? 0));

    if (hasThermostat(a) || isCooling(a)) {
      const item: Controlled = {
        appliance: a,
        heatW: Math.abs(a.powerW * (a.type === "pool" ? 1 : heat)),
        electricW: Math.max(0, onW - a.standbyW),
        limited: tier === "limited",
        mask: base,
        duty: zeros(),
      };
      if (a.type === "pool" && a.pool) {
        const pumpW = a.pool.pumpW;
        const pump = base.map((on) => on * pumpW);
        pump.forEach((w, m) => (load[small][m] += w + a.standbyW));
        controlled.push({ item, standby: small, pump });
        const planned: PoolPlan = {
          pool: a.pool,
          room: plan,
          heater: item,
          swimming: scheduleMask(a.pool.swimming),
          capacity: poolCapacity(a.pool),
          waterC: a.pool.waterC,
          record: zeros(),
        };
        pools.push(planned);
        plan?.pools.push(planned);
        return;
      }
      if (hasThermostat(a)) {
        for (let m = 0; m < MINUTES_PER_DAY; m++) load[small][m] += a.standbyW;
        controlled.push({ item, standby: small, pump: undefined });
        if (plan) {
          const group = isCooling(a) ? plan.coolers : a.type === "floor_heating" ? plan.floorHeaters : plan.heaters;
          group[item.limited ? "limited" : "free"].push(item);
        }
        return;
      }
      plan?.plainCoolers.push(item);
    }

    const extra = (m: number) => 1 + (place?.extraPower?.[m] ?? 0);
    const wishW = base.map((on, m) => on * onW * extra(m) + (1 - on) * a.standbyW);
    wishW.forEach((w, m) => (load[tier][m] += w));
    plain.push({ appliance: a, tier, base, wishW });
    if (!plan || isCooling(a)) return;
    const climate = isClimateAppliance(a.type);
    if (tier !== "free") plan.scaled = true;
    const target = (climate ? (a.type === "floor_heating" ? plan.plainFloor : plan.plainRoom) : plan.waste)[tier];
    for (let m = 0; m < MINUTES_PER_DAY; m++) target[m] += heat * (base[m] * a.powerW * extra(m) + (climate ? 0 : (1 - base[m]) * a.standbyW));
  };

  const plans = house.floors
    .flatMap((f) => f.rooms)
    .map((room): RoomPlan => {
      const plan = emptyPlan(room, house, net, options);
      for (const a of room.appliances) addAppliance(a, plan);
      return plan;
    });
  for (const a of house.garden) addAppliance(a, undefined);

  const temps = new Float64Array(net.nodes.length);
  for (const p of plans) {
    temps[p.node] = p.room.targetTempC;
    if (p.floor !== undefined) temps[p.floor] = p.room.targetTempC;
  }
  const tempC = new Map(plans.map((p) => [p.room.id, zeros()]));
  const floorTempC = new Map(plans.filter((p) => p.floor !== undefined).map((p) => [p.room.id, zeros()]));
  const gridW = zeros();
  const solarUnusedW = zeros();
  const batteryKWh = zeros();
  const solarOnlyW = zeros();

  const steps = stepsPerMinute(net);
  const seconds = 60 / steps;
  const hours = seconds / 3600;
  const weight = 1 / steps;
  const heatW = new Float64Array(net.nodes.length);
  const flows = new Float64Array(net.nodes.length);
  const needs = plans.map((): Needs => ({ heat: 0, cool: 0, floor: 0 }));
  let storedWh = batteryWh / 2;
  let lastScale = 1;
  // Without anything that remembers the day before, one day is enough.
  const days = plans.length > 0 || pools.length > 0 || batteryWh > 0 ? MAX_DAYS : 1;
  const short = new Uint8Array(MINUTES_PER_DAY);
  /** How much each temperature changed over the last day, for skipping ahead. */
  let lastChange: number[] = [];

  for (let day = 0; day < days; day++) {
    const start = Float64Array.from(temps);
    const startWater = pools.map((p) => p.waterC);
    const startWh = storedWh;
    short.fill(0);
    for (const c of controlled) c.item.duty.fill(0);
    for (const p of plans) for (const x of [p.gains.heatersW, p.gains.appliancesW, p.gains.sunW, p.gains.poolW, p.gains.airingW]) x.fill(0);
    for (const x of [gridW, solarUnusedW, solarOnlyW, scale.first, scale.limited]) x.fill(0);

    for (let minute = 0; minute < MINUTES_PER_DAY; minute++) {
      const outside = outsideSeries[minute];
      for (let step = 0; step < steps; step++) {
        heatFlows(fast, temps, outside, groundC, flows);

        // 1. Electricity that is there: sun first, then the battery.
        let sunLeft = solarW[minute];
        let batteryLeft = (storedWh * BATTERY_EFFICIENCY) / hours;
        const take = (watts: number) => {
          const fromSun = Math.min(sunLeft, watts);
          const fromBattery = Math.min(batteryLeft, watts - fromSun);
          sunLeft -= fromSun;
          batteryLeft -= fromBattery;
          storedWh -= (fromBattery * hours) / BATTERY_EFFICIENCY;
          return fromSun + fromBattery;
        };
        const firstW = load.first[minute];
        const firstScale = firstW > 0 ? take(firstW) / firstW : powered ? 1 : 0;
        scale.first[minute] += firstScale * weight;

        // 2. What every room needs, and what its solar-fed heating would like to use.
        let limitedWish = load.limited[minute];
        plans.forEach((p, i) => {
          const need = roomNeeds(p, fast.capacity, temps, flows, heatW, outside, groundC, minute, seconds, weight, firstScale, lastScale);
          needs[i] = need;
          const floor = wish(p.floorHeaters.limited, need.floor, minute);
          const air = wish(p.heaters.limited, need.heat, minute);
          const cool = wish(p.coolers.limited, need.cool, minute);
          limitedWish += floor.electric + air.electric + cool.electric;
        });
        const poolNeeds = pools.map((p) => poolNeed(p, temps, outside, groundC, sunWm2[minute], minute, seconds));
        pools.forEach((p, i) => {
          if (p.heater.limited) limitedWish += wish([p.heater], poolNeeds[i], minute).electric;
        });
        const limitedScale = limitedWish > 0 ? take(limitedWish) / limitedWish : powered ? 1 : 0;
        if ((firstW > 0 && firstScale < 0.99) || (limitedWish > 1 && limitedScale < 0.99)) short[minute] = 1;
        lastScale = limitedScale;
        scale.limited[minute] += limitedScale * weight;
        solarOnlyW[minute] += limitedWish * limitedScale * weight;

        // 3. Heat: first what solar power gives, then the other appliances add what is missing.
        let freeW = load.free[minute];
        plans.forEach((p, i) => {
          const need = needs[i];
          let heaters = 0;
          if (p.floor !== undefined) {
            const a = run(p.floorHeaters.limited, need.floor, minute, limitedScale, weight);
            const b = run(p.floorHeaters.free, need.floor - a.heat, minute, 1, weight);
            heatW[p.floor] += a.heat + b.heat;
            heaters += a.heat + b.heat;
            freeW += b.electric;
          }
          const a = run(p.heaters.limited, need.heat, minute, limitedScale, weight);
          const b = run(p.heaters.free, need.heat - a.heat, minute, 1, weight);
          const c = run(p.coolers.limited, need.cool, minute, limitedScale, weight);
          const d = run(p.coolers.free, need.cool - c.heat, minute, 1, weight);
          freeW += b.electric + d.electric;
          let cooling = c.heat + d.heat;
          for (const x of p.plainCoolers) {
            cooling += run([x], need.cool - cooling, minute, x.limited ? limitedScale : powered ? 1 : 0, 0).heat;
          }
          const heat = a.heat + b.heat - cooling;
          heatW[p.node] += heat;
          p.gains.heatersW[minute] += (heaters + heat) * weight;
        });
        pools.forEach((p, i) => {
          const heat = run([p.heater], poolNeeds[i], minute, p.heater.limited ? limitedScale : 1, weight);
          if (!p.heater.limited) freeW += heat.electric;
          p.waterC += ((heat.heat - poolNeeds[i] + (p.capacity * (p.pool.waterC - p.waterC)) / seconds) * seconds) / p.capacity;
        });
        gridW[minute] += (freeW - take(freeW)) * weight;

        // 4. Sunshine that is left over charges the battery.
        const charge = Math.min(sunLeft, (batteryWh - storedWh) / BATTERY_EFFICIENCY / hours);
        if (charge > 0) storedWh += charge * hours * BATTERY_EFFICIENCY;
        solarUnusedW[minute] += (sunLeft - Math.max(0, charge)) * weight;

        advance(fast, temps, flows, heatW, seconds);
      }
      batteryKWh[minute] = storedWh / 1000;
      for (const p of plans) {
        tempC.get(p.room.id)![minute] = temps[p.node];
        if (p.floor !== undefined) floorTempC.get(p.room.id)![minute] = temps[p.floor];
      }
      for (const p of pools) p.record[minute] = p.waterC;
    }
    if (
      temps.every((t, i) => Math.abs(t - start[i]) < SETTLED_C) &&
      pools.every((p, i) => Math.abs(p.waterC - startWater[i]) < SETTLED_C) &&
      Math.abs(storedWh - startWh) <= 0.002 * batteryWh
    ) {
      break;
    }

    // Heavy rooms and pools come closer to their final temperature by about the same
    // factor every day. From two days in a row the end of that road can be estimated;
    // the days after it correct what the estimate got wrong.
    const change = [...temps.map((t, i) => t - start[i]), ...pools.map((p, i) => p.waterC - startWater[i])];
    if (day % 3 === 2) {
      const dot = (a: number[], b: number[]) => a.reduce((sum, x, i) => sum + x * b[i], 0);
      const factor = Math.min(0.98, Math.max(0, dot(change, lastChange) / (dot(lastChange, lastChange) || 1)));
      const ahead = factor / (1 - factor);
      temps.forEach((_, i) => (temps[i] += change[i] * ahead));
      pools.forEach((p, i) => (p.waterC += change[temps.length + i] * ahead));
    }
    lastChange = change;
  }

  const share = new Map<string, Series>();
  const electricW = new Map<string, Series>();
  if (!powered) for (const tier of ["first", "limited"] as const) scale[tier].fill(0);
  for (const { appliance, tier, base, wishW } of plain) {
    share.set(appliance.id, base.map((on, m) => on * scale[tier][m]));
    electricW.set(appliance.id, wishW.map((w, m) => w * scale[tier][m]));
  }
  for (const { item, standby, pump } of controlled) {
    share.set(item.appliance.id, item.duty);
    electricW.set(
      item.appliance.id,
      item.duty.map((on, m) => on * item.electricW + (item.appliance.standbyW + (pump?.[m] ?? 0)) * scale[standby][m]),
    );
  }
  const lists = <K,>(map: Map<K, Series>) => new Map([...map].map(([key, series]) => [key, list(series)]));
  return {
    tempC: lists(tempC),
    floorTempC: lists(floorTempC),
    waterC: new Map(pools.map((p) => [p.heater.appliance.id, list(p.record)])),
    gains: new Map(
      plans.map(({ room, gains: g }) => [
        room.id,
        { heatersW: list(g.heatersW), appliancesW: list(g.appliancesW), peopleW: list(g.peopleW), sunW: list(g.sunW), poolW: list(g.poolW), airingW: list(g.airingW) },
      ]),
    ),
    share: lists(share),
    electricW: lists(electricW),
    solarW: list(solarW),
    solarUnusedW: list(solarUnusedW),
    gridW: list(gridW),
    batteryKWh: list(batteryKWh),
    solarOnlyW: list(solarOnlyW),
    shortMinutes: short.reduce((sum, s) => sum + s, 0),
  };
}

function emptyPlan(room: Room, house: House, net: ThermalNetwork, options: HouseDayOptions): RoomPlan {
  const node = net.roomNode.get(room.id)!;
  const floor = net.floorNode.get(room.id);
  const sun =
    options.sunInRooms && options.light
      ? sunOnRoom(room, surroundingsOf(house, room.id, options.sunSeason ?? "summer"), options.light, net.solidLoss.get(room.id)!, net.flatRoofLoss.get(room.id)!)
      : undefined;
  const limits = wantedLimits(room, house, options.season);
  return {
    room,
    node,
    floor,
    heatTo: Float64Array.from(limits.heatTo),
    coolTo: Float64Array.from(limits.coolTo),
    airing: options.season?.airing ? openWindowsWK(room) : 0,
    airTo: Math.max(SUMMER_LOW_C, room.targetTempC),
    floorToRoom: net.nodes[node].links.find((l) => l.node === floor)?.conductance ?? 0,
    gains: {
      heatersW: zeros(),
      appliancesW: zeros(),
      peopleW: options.people ? Float64Array.from(peopleHeatW(room)) : zeros(),
      sunW: zeros(),
      poolW: zeros(),
      airingW: zeros(),
    },
    sun: sun && { openW: Float64Array.from(sun.openW), closedW: Float64Array.from(sun.closedW), shellW: Float64Array.from(sun.shellW) },
    scaled: false,
    plainRoom: perTier(zeros),
    plainFloor: perTier(zeros),
    waste: perTier(zeros),
    heaters: { limited: [], free: [] },
    floorHeaters: { limited: [], free: [] },
    coolers: { limited: [], free: [] },
    plainCoolers: [],
    pools: [],
  };
}

/** Heat the thermostats of a room should give, take out, and put into a warm floor, in watts. */
interface Needs {
  heat: number;
  cool: number;
  floor: number;
}

/**
 * What the thermostats of a room have to do in this step.
 * Also writes the heat that comes anyway into heatW and the record of the day.
 */
function roomNeeds(
  p: RoomPlan,
  capacity: Float64Array,
  temps: Float64Array,
  flows: Float64Array,
  heatW: Float64Array,
  outsideC: number,
  groundC: number,
  minute: number,
  seconds: number,
  weight: number,
  firstScale: number,
  limitedScale: number,
): Needs {
  const t = temps[p.node];
  const missing = p.heatTo[minute] - t;
  let sun = 0;
  if (p.sun) {
    const closed = shadeClosed(t, outsideC, p.room.targetTempC);
    sun = p.sun.shellW[minute] + (1 - closed) * p.sun.openW[minute] + closed * p.sun.closedW[minute];
    p.gains.sunW[minute] += sun * weight;
  }
  let plainRoom = p.plainRoom.free[minute];
  let plainFloor = p.plainFloor.free[minute];
  let waste = p.waste.free[minute];
  if (p.scaled) {
    plainRoom += p.plainRoom.first[minute] * firstScale + p.plainRoom.limited[minute] * limitedScale;
    plainFloor += p.plainFloor.first[minute] * firstScale + p.plainFloor.limited[minute] * limitedScale;
    waste += p.waste.first[minute] * firstScale + p.waste.limited[minute] * limitedScale;
  }
  let pool = 0;
  for (const x of p.pools) {
    pool += poolFlows(x.pool, x.waterC, t, groundC, isCovered(x, minute), false, 0).toAir;
  }
  p.gains.appliancesW[minute] += waste * weight;
  p.gains.heatersW[minute] += (plainRoom + plainFloor) * weight;
  p.gains.poolW[minute] += pool * weight;

  let airing = 0;
  if (p.airing > 0 && t > p.airTo && t > outsideC) {
    // Opened a little when it is a little too warm, wide when it is hot.
    airing = -p.airing * Math.min(1, t - p.airTo) * (t - outsideC);
    p.gains.airingW[minute] += airing * weight;
  }
  const given = p.gains.peopleW[minute] + sun + plainRoom + waste + pool + airing;
  heatW[p.node] = given;
  const flow = flows[p.node] + given;
  let floor = 0;
  if (p.floor !== undefined) {
    heatW[p.floor] = plainFloor;
    const floorT = temps[p.floor];
    // Heat the floor has to give the room, and how warm it must be for that.
    const withoutFloor = flow - p.floorToRoom * (floorT - t);
    const wanted = (capacity[p.node] * missing) / FLOOR_RESPONSE_SECONDS - withoutFloor;
    const floorTarget = Math.min(p.heatTo[minute] + MAX_FLOOR_ABOVE_ROOM_C, t + Math.max(0, wanted) / p.floorToRoom);
    if (wanted > 0) floor = (capacity[p.floor] * (floorTarget - floorT)) / seconds - flows[p.floor] - plainFloor;
  }
  // Heat that brings the room exactly to the wanted temperature in this step.
  return {
    heat: (capacity[p.node] * missing) / seconds - flow,
    cool: flow - (capacity[p.node] * (p.coolTo[minute] - t)) / seconds,
    floor,
  };
}

/**
 * Heat carried out by fresh air through open windows, W/K: about 150 m³ an hour
 * for every m² of window, at most ten times the air of the room. A room without
 * outside windows cannot be aired.
 */
export function openWindowsWK(room: Room): number {
  const m2 = room.walls.reduce((sum, w) => sum + (w.outside ? w.windows.reduce((all, x) => all + boxAreaM2(x), 0) : 0), 0);
  return 0.34 * Math.min(150 * m2, 10 * roomVolume(room));
}

const isCovered = (p: PoolPlan, minute: number) => p.pool.cover && p.swimming[minute] === 0;

/** Heat that brings the water exactly to the wanted temperature in this step. */
function poolNeed(p: PoolPlan, temps: Float64Array, outsideC: number, groundC: number, sunWm2: number, minute: number, seconds: number): number {
  const airC = p.room ? temps[p.room.node] : outsideC;
  const f = poolFlows(p.pool, p.waterC, airC, groundC, isCovered(p, minute), !p.room, sunWm2);
  return (p.capacity * (p.pool.waterC - p.waterC)) / seconds + f.toAir + f.evaporation + f.toGround - f.sun;
}

/** Heat needed to hold every room at its wanted temperature at a given outdoor temperature, by room id. */
export function heatDemandW(house: House, outsideC: number, groundC: number): Map<string, number> {
  const net = buildThermalNetwork(house);
  const target = new Map(house.floors.flatMap((f) => f.rooms).map((r) => [r.id, r.targetTempC]));
  const temps = net.nodes.map((n) => target.get(n.roomId)!);
  const demand = new Map<string, number>();
  net.nodes.forEach((n, i) => {
    demand.set(n.roomId, (demand.get(n.roomId) ?? 0) - heatFlowInto(net, temps, i, outsideC, groundC));
  });
  for (const [id, watts] of demand) demand.set(id, Math.max(0, watts));
  return demand;
}

/** Heat all heating appliances of a room can give together, ignoring their schedules. */
export function availableHeatW(room: Room, works: (a: Appliance) => boolean = () => true, places?: PlaceEffects): number {
  let air = 0;
  let floor = 0;
  let floorLimited = true;
  for (const a of room.appliances) {
    if (!isClimateAppliance(a.type) || isCooling(a) || !works(a)) continue;
    const watts = a.powerW * heatPerWatt(a) * (1 - (places?.get(a.id)?.lostHeat ?? 0));
    if (a.type === "floor_heating") {
      floor += watts;
      if (!hasThermostat(a)) floorLimited = false;
    } else air += watts;
  }
  if (floorLimited) {
    floor = Math.min(floor, MAX_FLOOR_ABOVE_ROOM_C * roomArea(room) * HEATED_FLOOR_TO_ROOM_U);
  }
  return air + floor;
}

/** Heat the air conditioners of a room can take out together, ignoring their schedules. */
export const availableCoolW = (room: Room, works: (a: Appliance) => boolean = () => true): number =>
  room.appliances.filter((a) => isCooling(a) && works(a)).reduce((sum, a) => sum - a.powerW * heatPerWatt(a), 0);

export interface CoolingOptions {
  outsideC: number;
  groundC: number;
  hours: number;
}

/**
 * What happens when all heating stops: every room starts at its wanted
 * temperature and cools towards a constant outdoor temperature. Nothing else
 * gives heat. Returns hours * 60 + 1 values per room, the first one at the start.
 */
export function simulateCooling(house: House, { outsideC, groundC, hours }: CoolingOptions): Map<string, number[]> {
  const net = buildThermalNetwork(house);
  const rooms = house.floors.flatMap((f) => f.rooms);
  const target = new Map(rooms.map((r) => [r.id, r.targetTempC]));
  const temps = Float64Array.from(net.nodes, (n) => target.get(n.roomId)!);
  const fast = toFastNetwork(net);
  const flows = new Float64Array(net.nodes.length);
  const noHeat = new Float64Array(net.nodes.length);
  const steps = stepsPerMinute(net);
  const result = new Map(rooms.map((r) => [r.id, [r.targetTempC]]));
  for (let minute = 0; minute < hours * 60; minute++) {
    for (let s = 0; s < steps; s++) {
      heatFlows(fast, temps, outsideC, groundC, flows);
      advance(fast, temps, flows, noHeat, 60 / steps);
    }
    for (const r of rooms) result.get(r.id)!.push(temps[net.roomNode.get(r.id)!]);
  }
  return result;
}

/** One line of the heat balance of a room: positive = heat comes in, negative = heat goes out. */
export interface BalanceItem {
  part: "heaters" | "sun" | "people" | "appliances" | "pool" | "airing" | LossPart | "neighbours";
  watts: number;
}

/** Where the heat of a room comes from and goes to in one minute of a simulated day. */
export function heatBalance(house: House, result: DayResult, groundC: number, roomId: string, minute: number): BalanceItem[] {
  const net = buildThermalNetwork(house);
  const temp = new Map(result.rooms.map((r) => [r.id, r.heat]));
  const heat = temp.get(roomId);
  if (!heat) return [];
  const tempOf = (index: number) => {
    const { roomId: id, part } = net.nodes[index];
    const h = temp.get(id)!;
    return (part === "floor" ? (h.floorTempC ?? h.tempC) : h.tempC)[minute];
  };
  const outside = new Map<LossPart, number>();
  let neighbours = 0;
  for (const index of [net.roomNode.get(roomId), net.floorNode.get(roomId)]) {
    if (index === undefined) continue;
    const t = tempOf(index);
    for (const l of net.nodes[index].losses) {
      const other = l.to === "ground" ? groundC : result.outsideC[minute];
      outside.set(l.part, (outside.get(l.part) ?? 0) + l.conductance * (other - t));
    }
    for (const l of net.nodes[index].links) {
      if (net.nodes[l.node].roomId !== roomId) neighbours += l.conductance * (tempOf(l.node) - t);
    }
  }
  return [
    { part: "heaters", watts: heat.gains.heatersW[minute] },
    { part: "sun", watts: heat.gains.sunW[minute] },
    { part: "people", watts: heat.gains.peopleW[minute] },
    { part: "appliances", watts: heat.gains.appliancesW[minute] },
    { part: "pool", watts: heat.gains.poolW[minute] },
    { part: "airing", watts: heat.gains.airingW[minute] },
    ...LOSS_PARTS.map((part): BalanceItem => ({ part, watts: outside.get(part) ?? 0 })),
    { part: "neighbours", watts: neighbours },
  ];
}
