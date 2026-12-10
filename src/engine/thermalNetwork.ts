import type { Floor, House, InsulationLevel, Room } from "./types";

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
  window: number;
  roof: number;
  ground: number;
  /** Room air replaced by outdoor air per hour (leaks and airing). */
  airChangesPerHour: number;
}

/** Typical values: low = old and not renovated, high = new or well renovated. */
export const INSULATION_VALUES: Record<InsulationLevel, InsulationValues> = {
  low: { wall: 1.4, window: 2.8, roof: 1.0, ground: 0.8, airChangesPerHour: 1.0 },
  medium: { wall: 0.55, window: 1.6, roof: 0.35, ground: 0.45, airChangesPerHour: 0.6 },
  high: { wall: 0.25, window: 1.1, roof: 0.18, ground: 0.25, airChangesPerHour: 0.4 },
};

/** Share of an outside wall that is window. */
export const WINDOW_SHARE = 0.2;
/** Between rooms, W/(m²·K). */
const INSIDE_WALL_U = 1.5;
const INSIDE_CEILING_U = 0.8;
/** Heat stored by walls, furniture and air per m² of floor, J/(m²·K) (medium-weight building). */
export const ROOM_CAPACITY_PER_M2 = 165_000;
/** Heat stored by a heated floor (about 5 cm of screed), J/(m²·K). */
export const HEATED_FLOOR_CAPACITY_PER_M2 = 100_000;
/** Heat passing from a warm floor into the room, W/(m²·K). */
export const HEATED_FLOOR_TO_ROOM_U = 9;
/** Heat needed to warm 1 m³ of air by 1 degree, Wh/(m³·K). */
const AIR_HEAT_WH = 0.34;

export interface ThermalNode {
  roomId: string;
  part: "room" | "floor";
  /** J/K */
  capacity: number;
  /** W/K to the outdoor air. */
  toOutside: number;
  /** W/K to the ground. */
  toGround: number;
  /** W/K to other nodes. */
  links: { node: number; conductance: number }[];
}

export interface ThermalNetwork {
  nodes: ThermalNode[];
  roomNode: Map<string, number>;
  /** Only rooms with floor heating have one. */
  floorNode: Map<string, number>;
}

const area = (room: Room) => Math.max(room.areaM2, 0.1);
const totalArea = (rooms: Room[]) => rooms.reduce((sum, r) => sum + area(r), 0);
/** One wall of the room. Rooms are taken as square: the app has no floor plan. */
const wallArea = (room: Room) => Math.sqrt(area(room)) * room.ceilingHeightM;
const outsideWalls = (room: Room) => Math.min(4, Math.max(0, room.outsideWalls));

/** Floors with rooms, from bottom to top; floors with the same level number are one storey. */
function storeys(floors: Floor[]): { level: number; rooms: Room[] }[] {
  const byLevel = new Map<number, Room[]>();
  for (const f of floors) {
    if (f.rooms.length > 0) byLevel.set(f.level, [...(byLevel.get(f.level) ?? []), ...f.rooms]);
  }
  return [...byLevel].map(([level, rooms]) => ({ level, rooms })).sort((a, b) => a.level - b.level);
}

export function buildThermalNetwork(house: House): ThermalNetwork {
  const nodes: ThermalNode[] = [];
  const roomNode = new Map<string, number>();
  const floorNode = new Map<string, number>();
  const addNode = (roomId: string, part: ThermalNode["part"], capacity: number) =>
    nodes.push({ roomId, part, capacity, toOutside: 0, toGround: 0, links: [] }) - 1;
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
      const node = addNode(room.id, "room", area(room) * ROOM_CAPACITY_PER_M2);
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
      const walls = outsideWalls(room) * wallArea(room);
      if (level < 0) node.toGround += walls * u.wall;
      else node.toOutside += walls * (u.wall * (1 - WINDOW_SHARE) + u.window * WINDOW_SHARE);
      node.toOutside += area(room) * (1 - coveredAbove) * u.roof;
      node.toOutside += AIR_HEAT_WH * u.airChangesPerHour * area(room) * room.ceilingHeightM;

      const bottom = nodes[underside(room)];
      const openBelow = area(room) * (1 - coveredBelow) * u.ground;
      if (index === 0 || level <= 0) bottom.toGround += openBelow;
      else bottom.toOutside += openBelow;
    }

    // Inside walls: shared among the rooms of the storey in proportion to their size.
    const inner = rooms.map((r) => (4 - outsideWalls(r)) * wallArea(r));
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
        for (const upperRoom of above.rooms) {
          const shared = overlap * (area(lowerRoom) / here) * (area(upperRoom) / upper);
          link(roomNode.get(lowerRoom.id)!, underside(upperRoom), shared * INSIDE_CEILING_U);
        }
      }
    }
  });

  return { nodes, roomNode, floorNode };
}

/** Heat flowing into a node from everything around it, in watts. */
export function heatFlowInto(net: ThermalNetwork, temps: ArrayLike<number>, index: number, outsideC: number, groundC: number): number {
  const node = net.nodes[index];
  const t = temps[index];
  let flow = node.toOutside * (outsideC - t) + node.toGround * (groundC - t);
  for (const l of node.links) flow += l.conductance * (temps[l.node] - t);
  return flow;
}

/** Steps per minute that keep the calculation stable, also for very small rooms. */
export function stepsPerMinute(net: ThermalNetwork): number {
  let fastest = 0;
  for (const n of net.nodes) {
    const total = n.toOutside + n.toGround + n.links.reduce((s, l) => s + l.conductance, 0);
    fastest = Math.max(fastest, total / n.capacity);
  }
  return Math.max(1, Math.ceil((60 * fastest) / 0.1));
}

/** Moves all temperatures forward by `seconds`, with `heatW` watts put into each node. */
export function advance(
  net: ThermalNetwork,
  temps: Float64Array,
  heatW: ArrayLike<number>,
  outsideC: number,
  groundC: number,
  seconds: number,
): void {
  const change = net.nodes.map(
    (node, i) => ((heatFlowInto(net, temps, i, outsideC, groundC) + heatW[i]) * seconds) / node.capacity,
  );
  for (let i = 0; i < change.length; i++) temps[i] += change[i];
}
