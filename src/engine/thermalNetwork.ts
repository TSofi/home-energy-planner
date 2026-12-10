import { boxAreaM2, hasSlopedRoof, roomArea, roomSurfaces, roomVolume } from "./geometry";
import { GLASS_U } from "./sun";
import type { DoorKind, Floor, House, InsulationLevel, Room } from "./types";

/**
 * The house as a thermal network: every room is one heat store, a room with
 * floor heating has a second one (the warm floor), and they exchange heat with
 * each other, the outdoor air and the ground:
 *
 *     C * dT/dt = sum( G * (T_other - T) ) + heating power
 *
 * With heating off and a constant temperature outside, one room alone follows
 *     T(t) = T_out + (T_start - T_out) * exp(-t / tau),   tau = C / G
 * i.e. it loses heat fast at first and then slower and slower.
 */

/** Heat passing through 1 m² per degree of difference (U-value), in W/(m²·K). */
export interface InsulationValues {
  wall: number;
  roof: number;
  ground: number;
  /** Room air replaced by outdoor air per hour (leaks and airing). */
  airChangesPerHour: number;
  /** Heat stored by walls, furniture and air per m² of floor, J/(m²·K). */
  capacityPerM2: number;
}

/** A brick house stores a lot of heat (medium-weight building), a tent almost none. */
const HOUSE_CAPACITY = 165_000;
const TENT_CAPACITY = 25_000;

/** Heat through 1 m² of door per degree, W/(m²·K); a simple garage door also leaks air. Doors between rooms count as wall. */
export const DOOR_U: Record<DoorKind, number> = { inside: 0, front: 1.6, front_old: 3, garage: 6.5, garage_insulated: 2 };

/** Typical values: none = canvas tent, low = old and not renovated, high = new or well renovated. */
export const INSULATION_VALUES: Record<InsulationLevel, InsulationValues> = {
  none: { wall: 5, roof: 5, ground: 2, airChangesPerHour: 2.5, capacityPerM2: TENT_CAPACITY },
  low: { wall: 1.4, roof: 1.0, ground: 0.8, airChangesPerHour: 1.0, capacityPerM2: HOUSE_CAPACITY },
  medium: { wall: 0.55, roof: 0.35, ground: 0.45, airChangesPerHour: 0.6, capacityPerM2: HOUSE_CAPACITY },
  high: { wall: 0.25, roof: 0.18, ground: 0.25, airChangesPerHour: 0.4, capacityPerM2: HOUSE_CAPACITY },
};

/** Between rooms, W/(m²·K). */
const INSIDE_WALL_U = 1.5;
const INSIDE_CEILING_U = 0.8;
/** Heat stored by a heated floor (about 5 cm of screed), J/(m²·K). */
export const HEATED_FLOOR_CAPACITY_PER_M2 = 100_000;
/** Heat passing from a warm floor into the room, W/(m²·K). */
export const HEATED_FLOOR_TO_ROOM_U = 9;
/** Heat needed to warm 1 m³ of air by 1 degree, Wh/(m³·K). */
const AIR_HEAT_WH = 0.34;

/** Where a room loses heat, for showing it to the user. */
export const LOSS_PARTS = ["walls", "windows", "doors", "roof", "floor", "air"] as const;
export type LossPart = (typeof LOSS_PARTS)[number];

export interface Loss {
  part: LossPart;
  to: "outside" | "ground";
  /** W/K */
  conductance: number;
}

export interface ThermalNode {
  roomId: string;
  part: "room" | "floor";
  /** J/K */
  capacity: number;
  /** W/K to the outdoor air: sum of the losses to "outside". */
  toOutside: number;
  /** W/K to the ground: sum of the losses to "ground". */
  toGround: number;
  losses: Loss[];
  /** W/K to other nodes. */
  links: { node: number; conductance: number }[];
}

export interface ThermalNetwork {
  nodes: ThermalNode[];
  roomNode: Map<string, number>;
  /** Only rooms with floor heating have one. */
  floorNode: Map<string, number>;
  /** W/K through the solid part of each surface of the room, to the outdoor air. */
  solidLoss: Map<string, number[]>;
  /** W/K through a flat roof. */
  flatRoofLoss: Map<string, number>;
}

const area = (room: Room) => Math.max(roomArea(room), 0.1);
const totalArea = (rooms: Room[]) => rooms.reduce((sum, r) => sum + area(r), 0);
const insideWallArea = (room: Room) => roomSurfaces(room).reduce((sum, s) => sum + (room.walls[s.index].outside ? 0 : s.areaM2), 0);

/** Floors with rooms, from bottom to top; floors with the same level number are one storey. */
function storeys(floors: Floor[]): { level: number; rooms: Room[] }[] {
  const byLevel = new Map<number, Room[]>();
  for (const f of floors) {
    if (f.rooms.length > 0) byLevel.set(f.level, [...(byLevel.get(f.level) ?? []), ...f.rooms]);
  }
  return [...byLevel].map(([level, rooms]) => ({ level, rooms })).sort((a, b) => a.level - b.level);
}

/**
 * Heat that warm air carries through an open door, W/K per m² of door. The real
 * flow grows with the difference (about 100 W/K at 1 °C, 200 W/K at 5 °C for a
 * whole door); this is a careful average for a door that is open most of the time.
 */
export const OPEN_DOOR_U = 60;

/** Open doors between two rooms: "roomA|roomB" -> W/K. A door that is drawn in both rooms counts once. */
function openDoors(house: House): Map<string, number> {
  const rooms = house.floors.flatMap((f) => f.rooms);
  const ids = new Set(rooms.map((r) => r.id));
  const fromEach = new Map<string, number>();
  for (const room of rooms) {
    for (const door of room.walls.flatMap((w) => (w.outside ? [] : w.doors))) {
      if (!door.open || !door.leadsTo || door.leadsTo === room.id || !ids.has(door.leadsTo)) continue;
      const key = `${room.id}>${door.leadsTo}`;
      fromEach.set(key, (fromEach.get(key) ?? 0) + boxAreaM2(door) * OPEN_DOOR_U);
    }
  }
  const pairs = new Map<string, number>();
  for (const [key, conductance] of fromEach) {
    const pair = key.split(">").sort().join("|");
    pairs.set(pair, Math.max(pairs.get(pair) ?? 0, conductance));
  }
  return pairs;
}

export function buildThermalNetwork(house: House): ThermalNetwork {
  const nodes: ThermalNode[] = [];
  const roomNode = new Map<string, number>();
  const floorNode = new Map<string, number>();
  const solidLoss = new Map<string, number[]>();
  const flatRoofLoss = new Map<string, number>();
  const addLoss = (node: ThermalNode, part: LossPart, to: Loss["to"], conductance: number) => {
    if (conductance <= 0) return;
    node.losses.push({ part, to, conductance });
    if (to === "outside") node.toOutside += conductance;
    else node.toGround += conductance;
  };
  const addNode = (roomId: string, part: ThermalNode["part"], capacity: number) =>
    nodes.push({ roomId, part, capacity, toOutside: 0, toGround: 0, losses: [], links: [] }) - 1;
  const link = (a: number, b: number, conductance: number) => {
    if (conductance <= 0) return;
    nodes[a].links.push({ node: b, conductance });
    nodes[b].links.push({ node: a, conductance });
  };
  /** The node that touches what is below the room: the warm floor if there is one. */
  const underside = (room: Room) => floorNode.get(room.id) ?? roomNode.get(room.id)!;

  const levels = storeys(house.floors);

  for (const { rooms } of levels) {
    for (const room of rooms) {
      const node = addNode(room.id, "room", area(room) * INSULATION_VALUES[room.insulation].capacityPerM2);
      roomNode.set(room.id, node);
      if (room.appliances.some((a) => a.type === "floor_heating")) {
        const floor = addNode(room.id, "floor", area(room) * HEATED_FLOOR_CAPACITY_PER_M2);
        floorNode.set(room.id, floor);
        link(node, floor, area(room) * HEATED_FLOOR_TO_ROOM_U);
      }
    }
  }

  levels.forEach(({ level, rooms }, index) => {
    const here = totalArea(rooms);
    const above = levels[index + 1];
    const below = levels[index - 1];
    // Share of this storey's ceiling / floor that has rooms above / below it.
    const coveredAbove = above ? Math.min(1, totalArea(above.rooms) / here) : 0;
    const coveredBelow = below ? Math.min(1, totalArea(below.rooms) / here) : 0;

    for (const room of rooms) {
      const u = INSULATION_VALUES[room.insulation];
      const node = nodes[roomNode.get(room.id)!];

      const solid = roomSurfaces(room).map((s) => {
        const wall = room.walls[s.index];
        if (!wall.outside) return 0;
        const openings = [...wall.windows, ...wall.doors].reduce((sum, w) => sum + boxAreaM2(w), 0);
        // Windows and doors can never be larger than the wall they are in.
        const scale = openings > s.areaM2 ? s.areaM2 / openings : 1;
        for (const w of wall.windows) addLoss(node, "windows", "outside", boxAreaM2(w) * scale * GLASS_U[w.glass]);
        for (const d of wall.doors) addLoss(node, "doors", "outside", boxAreaM2(d) * scale * (DOOR_U[d.kind] || u.wall));
        const loss = Math.max(0, s.areaM2 - openings) * (s.kind === "roof" ? u.roof : u.wall);
        // Basement walls touch the ground, so the sun does not reach them either.
        const buried = level < 0 && s.kind === "wall";
        addLoss(node, s.kind === "roof" ? "roof" : "walls", buried ? "ground" : "outside", loss);
        return buried ? 0 : loss;
      });
      solidLoss.set(room.id, solid);

      // Under a sloped roof the roof sides above are already counted.
      const roof = hasSlopedRoof(room) ? 0 : area(room) * (1 - coveredAbove) * u.roof;
      addLoss(node, "roof", "outside", roof);
      flatRoofLoss.set(room.id, roof);
      addLoss(node, "air", "outside", AIR_HEAT_WH * u.airChangesPerHour * roomVolume(room));
      addLoss(nodes[underside(room)], "floor", index === 0 || level <= 0 ? "ground" : "outside", area(room) * (1 - coveredBelow) * u.ground);
    }

    // Inside walls: shared among the rooms of the storey in proportion to their size.
    const inner = rooms.map(insideWallArea);
    const innerTotal = inner.reduce((s, w) => s + w, 0);
    for (let i = 0; i < rooms.length; i++) {
      for (let j = i + 1; j < rooms.length; j++) {
        if (innerTotal === 0) continue;
        link(roomNode.get(rooms[i].id)!, roomNode.get(rooms[j].id)!, (INSIDE_WALL_U * inner[i] * inner[j]) / innerTotal);
      }
    }

    // Ceilings: each room lies partly under every room of the next storey.
    if (above) {
      const upper = totalArea(above.rooms);
      const overlap = Math.min(here, upper);
      for (const lowerRoom of rooms) {
        if (hasSlopedRoof(lowerRoom)) continue;
        for (const upperRoom of above.rooms) {
          const shared = overlap * (area(lowerRoom) / here) * (area(upperRoom) / upper);
          link(roomNode.get(lowerRoom.id)!, underside(upperRoom), shared * INSIDE_CEILING_U);
        }
      }
    }
  });

  for (const [pair, conductance] of openDoors(house)) {
    const [a, b] = pair.split("|").map((id) => roomNode.get(id)!);
    link(a, b, conductance);
  }

  return { nodes, roomNode, floorNode, solidLoss, flatRoofLoss };
}

/** Heat flowing into a node from everything around it, in watts. */
export function heatFlowInto(net: ThermalNetwork, temps: ArrayLike<number>, index: number, outsideC: number, groundC: number): number {
  const node = net.nodes[index];
  const t = temps[index];
  let flow = node.toOutside * (outsideC - t) + node.toGround * (groundC - t);
  for (const l of node.links) flow += l.conductance * (temps[l.node] - t);
  return flow;
}

/** Steps per minute that keep the calculation exact, also for tents and very small rooms. */
export function stepsPerMinute(net: ThermalNetwork): number {
  let fastest = 0;
  for (const n of net.nodes) {
    const total = n.toOutside + n.toGround + n.links.reduce((s, l) => s + l.conductance, 0);
    fastest = Math.max(fastest, total / n.capacity);
  }
  return Math.max(1, Math.ceil((60 * fastest) / 0.01));
}

/** The network as plain arrays, for the many small steps of a simulation. */
export interface FastNetwork {
  capacity: Float64Array;
  toOutside: Float64Array;
  toGround: Float64Array;
  /** Links of node i are at linkStart[i] .. linkStart[i + 1] - 1. */
  linkStart: Int32Array;
  linkNode: Int32Array;
  linkConductance: Float64Array;
}

export function toFastNetwork(net: ThermalNetwork): FastNetwork {
  const links = net.nodes.flatMap((n) => n.links);
  const linkStart = new Int32Array(net.nodes.length + 1);
  net.nodes.forEach((n, i) => (linkStart[i + 1] = linkStart[i] + n.links.length));
  return {
    capacity: Float64Array.from(net.nodes, (n) => n.capacity),
    toOutside: Float64Array.from(net.nodes, (n) => n.toOutside),
    toGround: Float64Array.from(net.nodes, (n) => n.toGround),
    linkStart,
    linkNode: Int32Array.from(links, (l) => l.node),
    linkConductance: Float64Array.from(links, (l) => l.conductance),
  };
}

/** Writes the heat flowing into every node from its surroundings, in watts, into `flows`. */
export function heatFlows(net: FastNetwork, temps: Float64Array, outsideC: number, groundC: number, flows: Float64Array): void {
  for (let i = 0; i < temps.length; i++) {
    const t = temps[i];
    let flow = net.toOutside[i] * (outsideC - t) + net.toGround[i] * (groundC - t);
    for (let l = net.linkStart[i]; l < net.linkStart[i + 1]; l++) flow += net.linkConductance[l] * (temps[net.linkNode[l]] - t);
    flows[i] = flow;
  }
}

/** Moves all temperatures forward by `seconds`, with `heatW` watts put into each node. */
export function advance(net: FastNetwork, temps: Float64Array, flows: Float64Array, heatW: ArrayLike<number>, seconds: number): void {
  for (let i = 0; i < temps.length; i++) temps[i] += ((flows[i] + heatW[i]) * seconds) / net.capacity[i];
}
