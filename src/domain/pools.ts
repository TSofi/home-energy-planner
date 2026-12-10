import { fitRoom, type Appliance, type Pool, type Project, type Room } from "../engine";
import { newDoor, newWindow } from "./defaults";
import { addedFloor, newAppliance, newFloor, newRoom } from "./factories";
import { mapProjectRooms, radiatorPowerW } from "./heating";

/** Where a pool can be: outside, in a room, or in a new pool room on one of these floors. */
export type PoolPlace = "garden" | "basement" | "ground" | { roomId: string };

/** Free floor around a pool. */
const AROUND_M = 0.6;

/** The pool made small enough for the room it is in. */
export function fitPool(pool: Pool, room: Room): Pool {
  const [long, short] = [Math.max(room.lengthM, room.widthM), Math.min(room.lengthM, room.widthM)];
  // Only a part of an L-shaped or oval room is free.
  const part = room.shape.kind === "rect" ? 1 : 0.65;
  const limit = (size: number, space: number) => Math.min(size, Math.max(1, Math.floor((space * part - 2 * AROUND_M) * 2) / 2));
  return { ...pool, lengthM: limit(pool.lengthM, long), widthM: limit(pool.widthM, short) };
}

/** The appliance as it fits into a room; only pools change. */
export const fittedFor = (a: Appliance, room: Room): Appliance => (a.pool ? { ...a, pool: fitPool(a.pool, room) } : a);

/** The project with a pool at the chosen place, and with a pool room if one is wanted. */
export function addPool(project: Project, place: PoolPlace, source?: Appliance["source"]): Project {
  const pool: Appliance = { ...newAppliance("pool"), ...(source && { source }) };
  const { house } = project;
  if (place === "garden") return { ...project, house: { ...house, garden: [...house.garden, pool] } };
  if (typeof place === "object") {
    return mapProjectRooms(project, (r) => (r.id === place.roomId ? { ...r, appliances: [...r.appliances, fittedFor(pool, r)] } : r));
  }

  const basement = place === "basement";
  const heater: Appliance = { ...newAppliance("heater"), ...(source && { source }) };
  const room: Room = fitRoom({
    ...newRoom("Pool room"),
    lengthM: 9,
    widthM: 6,
    ceilingHeightM: 2.8,
    targetTempC: 27,
    walls: [0, 1, 2, 3].map((i) => ({
      outside: i !== 2,
      windows: !basement && i < 2 ? [newWindow({ widthCm: 200 })] : [],
      doors: i === 2 ? [newDoor("inside")] : [],
    })),
    appliances: [pool, heater],
  });
  const existing = house.floors.find((f) => (basement ? f.level < 0 : f.level === 0));
  const floor = existing ?? (basement ? addedFloor(house, "basement") : newFloor(0));
  const withRoom = { ...floor, rooms: [...floor.rooms, room] };
  const floors = existing ? house.floors.map((f) => (f.id === floor.id ? withRoom : f)) : [...house.floors, withRoom];
  const next = { ...project, house: { ...house, floors } };
  const powerW = radiatorPowerW(next, room.id);
  return mapProjectRooms(next, (r) =>
    r.id === room.id ? { ...r, appliances: r.appliances.map((a) => (a.id === heater.id ? { ...a, powerW } : a)) } : r,
  );
}
