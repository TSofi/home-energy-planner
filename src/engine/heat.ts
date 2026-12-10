import { ADULT_HEAT_W, CHILD_HEAT_W, hasThermostat, heatPerWatt, isClimateAppliance, isCooling } from "./applianceHeat";
import { roomArea } from "./room";
import { shadeClosed, sunOnRoom, type RoomSun, type SunMinute } from "./sun";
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
import type { Appliance, DayResult, House, Room, RoomGains } from "./types";

/**
 * A thermostat keeps a heated floor at most this much warmer than the wanted room
 * temperature (29 °C in a 20 °C room); more is unpleasant to walk on.
 */
export const MAX_FLOOR_ABOVE_ROOM_C = 9;
/** A heated floor reacts slowly, so it aims to reach the wanted temperature over this time. */
const FLOOR_RESPONSE_SECONDS = 30 * 60;
const MAX_DAYS = 120;
const SETTLED_C = 0.005;

export interface HeatDay {
  /** Room temperature at the end of each minute, by room id. */
  tempC: Map<string, number[]>;
  /** Warm-floor temperature at the end of each minute, for rooms with floor heating. */
  floorTempC: Map<string, number[]>;
  /** Share of full power per minute (0-1), by appliance id, for thermostat appliances only. */
  duty: Map<string, number[]>;
  /** Heat entering each room, by room id. */
  gains: Map<string, RoomGains>;
}

/** Heat besides the appliances. Leave a part out and it is not counted. */
export interface HeatDayOptions {
  sun?: SunMinute[];
  people?: boolean;
}

interface Controlled {
  appliance: Appliance;
  /** Heat at full power, always positive. */
  heatW: number;
  mask: Uint8Array;
  duty: number[];
}

interface RoomPlan {
  room: Room;
  node: number;
  floor: number | undefined;
  /** W/K between the warm floor and the room. */
  floorToRoom: number;
  /** Heating appliances without thermostat, per minute; part of fixedRoomW / fixedFloorW. */
  plainHeatW: number[];
  gains: RoomGains;
  sun: RoomSun | undefined;
  /** Heat that does not depend on the room temperature, per minute. */
  fixedRoomW: number[];
  fixedFloorW: number[];
  heaters: Controlled[];
  floorHeaters: Controlled[];
  coolers: Controlled[];
  /** Cooling without thermostat: uses full power, but never cools below the wanted temperature. */
  plainCoolers: Controlled[];
}

const zeros = () => new Array<number>(MINUTES_PER_DAY).fill(0);

/** Heat given by the people in a room, per minute. */
export function peopleHeatW(room: Room): number[] {
  const watts = room.people.adults * ADULT_HEAT_W + room.people.children * CHILD_HEAT_W;
  return Array.from(scheduleMask(room.people.schedule), (here) => here * watts);
}

function planRoom(room: Room, house: House, net: ThermalNetwork, options: HeatDayOptions): RoomPlan {
  const node = net.roomNode.get(room.id)!;
  const floor = net.floorNode.get(room.id);
  const gains: RoomGains = {
    heatersW: zeros(),
    appliancesW: zeros(),
    peopleW: options.people ? peopleHeatW(room) : zeros(),
    sunW: zeros(),
  };
  const plan: RoomPlan = {
    room,
    node,
    floor,
    floorToRoom: net.nodes[node].links.find((l) => l.node === floor)?.conductance ?? 0,
    plainHeatW: zeros(),
    gains,
    sun: options.sun && sunOnRoom(room, house.topFaces, options.sun, net.wallLoss.get(room.id)!, net.roofLoss.get(room.id)!),
    fixedRoomW: [...gains.peopleW],
    fixedFloorW: zeros(),
    heaters: [],
    floorHeaters: [],
    coolers: [],
    plainCoolers: [],
  };
  for (const appliance of room.appliances) {
    const mask = scheduleMask(appliance.schedule);
    const heatW = appliance.powerW * heatPerWatt(appliance);
    const controlled = { appliance, heatW: Math.abs(heatW), mask, duty: zeros() };
    if (isCooling(appliance)) {
      (hasThermostat(appliance) ? plan.coolers : plan.plainCoolers).push(controlled);
    } else if (hasThermostat(appliance)) {
      (appliance.type === "floor_heating" ? plan.floorHeaters : plan.heaters).push(controlled);
    } else {
      const target = appliance.type === "floor_heating" ? plan.fixedFloorW : plan.fixedRoomW;
      // Standby power of lamps, TVs etc. is heat as well.
      const idle = isClimateAppliance(appliance.type) ? 0 : appliance.standbyW * heatPerWatt(appliance);
      const group = isClimateAppliance(appliance.type) ? plan.plainHeatW : gains.appliancesW;
      for (let m = 0; m < MINUTES_PER_DAY; m++) {
        const watts = mask[m] ? heatW : idle;
        target[m] += watts;
        group[m] += watts;
      }
    }
  }
  return plan;
}

/** Runs a group of appliances just enough to give `neededW`; returns the heat they give. */
function run(group: Controlled[], neededW: number, minute: number, weight: number): number {
  if (group.length === 0 || neededW <= 0) return 0;
  let available = 0;
  for (const c of group) if (c.mask[minute]) available += c.heatW;
  if (available <= 0) return 0;
  const duty = Math.min(1, neededW / available);
  for (const c of group) if (c.mask[minute]) c.duty[minute] += duty * weight;
  return duty * available;
}

/**
 * Room temperatures and thermostat behaviour over one day. Every day is taken to
 * be the same, so days are repeated until one starts and ends at the same
 * temperatures; that day is returned. This way a starting temperature does not
 * give or take "free" heat.
 *
 * Thermostats are modelled as running at partial power (the average of a real
 * one that switches on and off).
 */
export function simulateHeatDay(house: House, outsideC: readonly number[], groundC: number, options: HeatDayOptions = {}): HeatDay {
  const net = buildThermalNetwork(house);
  const fast = toFastNetwork(net);
  const plans = house.floors.flatMap((f) => f.rooms).map((room) => planRoom(room, house, net, options));
  const temps = new Float64Array(net.nodes.length);
  for (const p of plans) {
    temps[p.node] = p.room.targetTempC;
    if (p.floor !== undefined) temps[p.floor] = p.room.targetTempC;
  }

  const tempC = new Map(plans.map((p) => [p.room.id, zeros()]));
  const floorTempC = new Map(plans.filter((p) => p.floor !== undefined).map((p) => [p.room.id, zeros()]));
  const steps = stepsPerMinute(net);
  const seconds = 60 / steps;
  const heatW = new Float64Array(net.nodes.length);
  const flows = new Float64Array(net.nodes.length);

  for (let day = 0; day < MAX_DAYS && plans.length > 0; day++) {
    const start = Float64Array.from(temps);
    for (const p of plans) {
      for (const c of [...p.heaters, ...p.floorHeaters, ...p.coolers]) c.duty.fill(0);
      p.gains.heatersW.fill(0);
      p.gains.sunW.fill(0);
    }

    for (let minute = 0; minute < MINUTES_PER_DAY; minute++) {
      for (let step = 0; step < steps; step++) {
        heatFlows(fast, temps, outsideC[minute], groundC, flows);
        for (const p of plans) controlRoom(p, fast.capacity, temps, flows, heatW, outsideC[minute], minute, seconds, 1 / steps);
        advance(fast, temps, flows, heatW, seconds);
      }
      for (const p of plans) {
        tempC.get(p.room.id)![minute] = temps[p.node];
        if (p.floor !== undefined) floorTempC.get(p.room.id)![minute] = temps[p.floor];
      }
    }
    if (temps.every((t, i) => Math.abs(t - start[i]) < SETTLED_C)) break;
  }

  const duty = new Map<string, number[]>();
  for (const p of plans) {
    for (const c of [...p.heaters, ...p.floorHeaters, ...p.coolers]) duty.set(c.appliance.id, c.duty);
  }
  return { tempC, floorTempC, duty, gains: new Map(plans.map((p) => [p.room.id, p.gains])) };
}

/** Decides the heat put into the room (and its warm floor) for the next step. */
function controlRoom(
  p: RoomPlan,
  capacity: Float64Array,
  temps: Float64Array,
  flows: Float64Array,
  heatW: Float64Array,
  outsideC: number,
  minute: number,
  seconds: number,
  weight: number,
): void {
  const roomCapacity = capacity[p.node];
  const t = temps[p.node];
  const missing = p.room.targetTempC - t;
  let sun = 0;
  if (p.sun) {
    const closed = shadeClosed(t, outsideC, p.room.targetTempC);
    sun = p.sun.shellW[minute] + (1 - closed) * p.sun.openW[minute] + closed * p.sun.closedW[minute];
    p.gains.sunW[minute] += sun * weight;
  }
  const given = p.fixedRoomW[minute] + sun;
  const flow = flows[p.node] + given;
  let fromHeaters = p.plainHeatW[minute];

  if (p.floor !== undefined) {
    const floorT = temps[p.floor];
    const toRoom = p.floorToRoom;
    // Heat the floor has to give the room, and how warm it must be for that.
    const withoutFloor = flow - toRoom * (floorT - t);
    const wanted = (roomCapacity * missing) / FLOOR_RESPONSE_SECONDS - withoutFloor;
    const floorTarget = Math.min(p.room.targetTempC + MAX_FLOOR_ABOVE_ROOM_C, t + Math.max(0, wanted) / toRoom);
    const floorFlow = flows[p.floor] + p.fixedFloorW[minute];
    const needed = wanted > 0 ? (capacity[p.floor] * (floorTarget - floorT)) / seconds - floorFlow : 0;
    const heat = run(p.floorHeaters, needed, minute, weight);
    heatW[p.floor] = p.fixedFloorW[minute] + heat;
    fromHeaters += heat;
  }

  // Heat that brings the room exactly to the wanted temperature in this step.
  const needed = (roomCapacity * missing) / seconds - flow;
  let heat = run(p.heaters, needed, minute, weight);
  if (needed < 0) {
    const cooled = run(p.coolers, -needed, minute, weight);
    heat -= cooled + run(p.plainCoolers, -needed - cooled, minute, 0);
  }
  heatW[p.node] = given + heat;
  p.gains.heatersW[minute] += (fromHeaters + heat) * weight;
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
export function availableHeatW(room: Room): number {
  let air = 0;
  let floor = 0;
  let floorLimited = true;
  for (const a of room.appliances) {
    if (!isClimateAppliance(a.type) || isCooling(a)) continue;
    const watts = a.powerW * heatPerWatt(a);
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
export const availableCoolW = (room: Room): number =>
  room.appliances.filter(isCooling).reduce((sum, a) => sum - a.powerW * heatPerWatt(a), 0);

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
  part: "heaters" | "sun" | "people" | "appliances" | LossPart | "neighbours";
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
    ...LOSS_PARTS.map((part): BalanceItem => ({ part, watts: outside.get(part) ?? 0 })),
    { part: "neighbours", watts: neighbours },
  ];
}
