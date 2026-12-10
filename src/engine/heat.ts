import { hasThermostat, heatPerWatt, isClimateAppliance, isCooling } from "./heatSources";
import {
  HEATED_FLOOR_TO_ROOM_U,
  advance,
  buildThermalNetwork,
  heatFlowInto,
  stepsPerMinute,
  type ThermalNetwork,
} from "./thermalNetwork";
import { MINUTES_PER_DAY, scheduleMask } from "./time";
import type { Appliance, House, Room } from "./types";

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
  /** Heat that does not depend on the room temperature, per minute. */
  fixedRoomW: number[];
  fixedFloorW: number[];
  heaters: Controlled[];
  floorHeaters: Controlled[];
  coolers: Controlled[];
  /** Cooling without thermostat: uses full power, but never cools below the wanted temperature. */
  plainCoolers: Controlled[];
}

function planRoom(room: Room, net: ThermalNetwork): RoomPlan {
  const plan: RoomPlan = {
    room,
    node: net.roomNode.get(room.id)!,
    floor: net.floorNode.get(room.id),
    fixedRoomW: new Array<number>(MINUTES_PER_DAY).fill(0),
    fixedFloorW: new Array<number>(MINUTES_PER_DAY).fill(0),
    heaters: [],
    floorHeaters: [],
    coolers: [],
    plainCoolers: [],
  };
  for (const appliance of room.appliances) {
    const mask = scheduleMask(appliance.schedule);
    const heatW = appliance.powerW * heatPerWatt(appliance);
    const controlled = { appliance, heatW: Math.abs(heatW), mask, duty: new Array<number>(MINUTES_PER_DAY).fill(0) };
    if (isCooling(appliance)) {
      (hasThermostat(appliance) ? plan.coolers : plan.plainCoolers).push(controlled);
    } else if (hasThermostat(appliance)) {
      (appliance.type === "floor_heating" ? plan.floorHeaters : plan.heaters).push(controlled);
    } else {
      const target = appliance.type === "floor_heating" ? plan.fixedFloorW : plan.fixedRoomW;
      // Standby power of lamps, TVs etc. is heat as well.
      const idle = isClimateAppliance(appliance.type) ? 0 : appliance.standbyW * heatPerWatt(appliance);
      for (let m = 0; m < MINUTES_PER_DAY; m++) target[m] += mask[m] ? heatW : idle;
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
export function simulateHeatDay(house: House, outsideC: readonly number[], groundC: number): HeatDay {
  const net = buildThermalNetwork(house);
  const plans = house.floors.flatMap((f) => f.rooms).map((room) => planRoom(room, net));
  const temps = new Float64Array(net.nodes.length);
  for (const p of plans) {
    temps[p.node] = p.room.targetTempC;
    if (p.floor !== undefined) temps[p.floor] = p.room.targetTempC;
  }

  const tempC = new Map(plans.map((p) => [p.room.id, new Array<number>(MINUTES_PER_DAY).fill(0)]));
  const floorTempC = new Map(
    plans.filter((p) => p.floor !== undefined).map((p) => [p.room.id, new Array<number>(MINUTES_PER_DAY).fill(0)]),
  );
  const steps = stepsPerMinute(net);
  const seconds = 60 / steps;
  const heatW = new Float64Array(net.nodes.length);

  for (let day = 0; day < MAX_DAYS && plans.length > 0; day++) {
    const start = Float64Array.from(temps);
    for (const p of plans) for (const c of [...p.heaters, ...p.floorHeaters, ...p.coolers]) c.duty.fill(0);

    for (let minute = 0; minute < MINUTES_PER_DAY; minute++) {
      for (let step = 0; step < steps; step++) {
        for (const p of plans) controlRoom(p, net, temps, heatW, outsideC[minute], groundC, minute, seconds, 1 / steps);
        advance(net, temps, heatW, outsideC[minute], groundC, seconds);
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
  return { tempC, floorTempC, duty };
}

/** Decides the heat put into the room (and its warm floor) for the next step. */
function controlRoom(
  p: RoomPlan,
  net: ThermalNetwork,
  temps: Float64Array,
  heatW: Float64Array,
  outsideC: number,
  groundC: number,
  minute: number,
  seconds: number,
  weight: number,
): void {
  const room = net.nodes[p.node];
  const t = temps[p.node];
  const missing = p.room.targetTempC - t;
  const flow = heatFlowInto(net, temps, p.node, outsideC, groundC) + p.fixedRoomW[minute];

  if (p.floor !== undefined) {
    const floor = net.nodes[p.floor];
    const floorT = temps[p.floor];
    const toRoom = floorConductance(net, p);
    // Heat the floor has to give the room, and how warm it must be for that.
    const withoutFloor = flow - toRoom * (floorT - t);
    const wanted = (room.capacity * missing) / FLOOR_RESPONSE_SECONDS - withoutFloor;
    const floorTarget = Math.min(p.room.targetTempC + MAX_FLOOR_ABOVE_ROOM_C, t + Math.max(0, wanted) / toRoom);
    const floorFlow = heatFlowInto(net, temps, p.floor, outsideC, groundC) + p.fixedFloorW[minute];
    const needed = wanted > 0 ? (floor.capacity * (floorTarget - floorT)) / seconds - floorFlow : 0;
    heatW[p.floor] = p.fixedFloorW[minute] + run(p.floorHeaters, needed, minute, weight);
  }

  // Heat that brings the room exactly to the wanted temperature in this step.
  const needed = (room.capacity * missing) / seconds - flow;
  let heat = p.fixedRoomW[minute] + run(p.heaters, needed, minute, weight);
  if (needed < 0) {
    const cooled = run(p.coolers, -needed, minute, weight);
    heat -= cooled + run(p.plainCoolers, -needed - cooled, minute, 0);
  }
  heatW[p.node] = heat;
}

function floorConductance(net: ThermalNetwork, p: RoomPlan): number {
  return net.nodes[p.node].links.find((l) => l.node === p.floor)!.conductance;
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
    floor = Math.min(floor, MAX_FLOOR_ABOVE_ROOM_C * room.areaM2 * HEATED_FLOOR_TO_ROOM_U);
  }
  return air + floor;
}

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
  const noHeat = new Float64Array(net.nodes.length);
  const steps = stepsPerMinute(net);
  const result = new Map(rooms.map((r) => [r.id, [r.targetTempC]]));
  for (let minute = 0; minute < hours * 60; minute++) {
    for (let s = 0; s < steps; s++) advance(net, temps, noHeat, outsideC, groundC, 60 / steps);
    for (const r of rooms) result.get(r.id)!.push(temps[net.roomNode.get(r.id)!]);
  }
  return result;
}
