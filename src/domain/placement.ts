import {
  boxesOverlap,
  ceilingAt,
  doorBox,
  footprint,
  insidePolygon,
  roomSurfaces,
  type Appliance,
  type Place,
  type Point2,
  type Room,
  type Surface,
} from "../engine";
import { catalogItem, type Mount } from "./catalog";

/** Where every object of a room stands. The picture shows it, and placeEffects.ts calculates what it changes. */
export interface PlacedObject {
  appliance: Appliance;
  mount: Mount;
  /** Middle of the object on the floor plan, and its lower edge, in metres. */
  x: number;
  y: number;
  z: number;
  turnDeg: number;
  /** Width, depth and height. */
  w: number;
  d: number;
  h: number;
  /** A small thing without a table under it: a shelf is drawn. */
  shelf: boolean;
}

type Spot = Pick<PlacedObject, "x" | "y" | "z" | "turnDeg" | "w" | "d" | "h">;

const GAP = 0.03;
/** Free floor in front of a door. */
const DOOR_SPACE = 0.7;
const SHELF_HEIGHT = 0.9;

/** Corners on the floor plan, clockwise. Turned by 0 the back of an object looks to the top wall. */
export function corners({ x, y, turnDeg, w, d }: Pick<Spot, "x" | "y" | "turnDeg" | "w" | "d">): Point2[] {
  const a = (turnDeg * Math.PI) / 180;
  const [cos, sin] = [Math.cos(a), Math.sin(a)];
  return ([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]] as Point2[]).map(([u, v]) => [
    x + u * cos - v * sin,
    y + u * sin + v * cos,
  ]);
}

/** Two convex shapes overlap unless a straight line fits between them. */
export function shapesOverlap(a: Point2[], b: Point2[]): boolean {
  for (const shape of [a, b]) {
    for (let i = 0; i < shape.length; i++) {
      const [p, q] = [shape[i], shape[(i + 1) % shape.length]];
      const [nx, ny] = [q[1] - p[1], p[0] - q[0]];
      const range = (points: Point2[]) => {
        const values = points.map(([x, y]) => x * nx + y * ny);
        return [Math.min(...values), Math.max(...values)];
      };
      const [a0, a1] = range(a);
      const [b0, b1] = range(b);
      if (a1 <= b0 + 1e-9 || b1 <= a0 + 1e-9) return false;
    }
  }
  return true;
}

/** True when the whole object stands inside the room. */
export function insideRoom(room: Room, spot: Pick<Spot, "x" | "y" | "turnDeg" | "w" | "d">): boolean {
  const outline = footprint(room);
  const own = corners({ ...spot, w: spot.w - 0.02, d: spot.d - 0.02 });
  return own.every((c) => insidePolygon(c, outline)) && !outline.some((c) => insidePolygon(c, own));
}

/** An object with its back against a wall, its middle at `u`. */
function atWall(s: Surface, u: number, d: number): Place {
  const [x, y] = s.point(u, 0);
  const [ix, iy] = s.inward(u);
  const off = d / 2 + GAP;
  return { x: x + ix * off, y: y + iy * off, turnDeg: s.facing(u) };
}

/** Size of an object; a pool has its own. */
export function sizeOf(a: Appliance): [w: number, d: number, h: number] {
  return a.type === "pool" && a.pool ? [a.pool.lengthM, a.pool.widthM, a.pool.depthM] : catalogItem(a.type).size;
}

/** Height of the lower edge of an object that hangs or stands at (x, y). */
function liftOf(room: Room, a: Appliance, x: number, y: number): number {
  const item = catalogItem(a.type);
  const top = ceilingAt(room, x, y);
  const h = sizeOf(a)[2];
  if (item.mount === "ceiling") return top - h;
  const lift = item.lift ?? 0;
  return Math.max(0, Math.min(lift < 0 ? top + lift : lift, top - h));
}

/** At a curved wall a straight object needs some distance, so that its corners stay inside. */
function againstWall(room: Room, s: Surface, u: number, w: number, d: number): Place {
  const place = atWall(s, u, d);
  if (s.parts.length === 1) return place;
  const [ix, iy] = s.inward(u);
  for (let extra = 0; extra <= 0.6; extra += 0.03) {
    const moved = { ...place, x: place.x + ix * extra, y: place.y + iy * extra };
    if (insideRoom(room, { ...moved, w, d })) return moved;
  }
  return place;
}

/** Free places for people to stand, near the middle of the room. Fewer than asked for in a full room. */
export function standingPlaces(room: Room, objects: PlacedObject[], count: number): Point2[] {
  const outline = footprint(room);
  const places: Point2[] = [];
  const all: Point2[] = [];
  for (let x = 0.3; x < room.lengthM; x += 0.2) for (let y = 0.3; y < room.widthM; y += 0.2) if (insidePolygon([x, y], outline)) all.push([x, y]);
  const far = ([x, y]: Point2) => Math.hypot(x - room.lengthM / 2, y - room.widthM / 2);
  all.sort((a, b) => far(a) - far(b));
  for (const [x, y] of all) {
    if (places.length >= count) break;
    const body = { x, y, turnDeg: 0, w: 0.5, d: 0.5 };
    const free =
      insideRoom(room, body) &&
      places.every(([px, py]) => Math.hypot(px - x, py - y) >= 0.6) &&
      !objects.some((o) => o.z < 1.7 && o.mount !== "pool" && shapesOverlap(corners(body), corners(o)));
    if (free) places.push([x, y]);
  }
  return places;
}

/**
 * Moves an object to a point of the floor. Things that belong to a wall go to the
 * nearest wall. Null when it would not be inside the room.
 */
export function movedTo(room: Room, p: PlacedObject, x: number, y: number, turnDeg = p.turnDeg): Place | null {
  if (p.mount !== "wall") {
    const place = { x, y, turnDeg };
    return insideRoom(room, { ...place, w: p.w, d: p.d }) ? place : null;
  }
  let best: { place: Place; distance: number } | null = null;
  for (const s of roomSurfaces(room)) {
    if (s.kind === "roof" || s.lengthM < p.w) continue;
    for (let u = p.w / 2; u <= s.lengthM - p.w / 2 + 1e-9; u += 0.05) {
      const place = againstWall(room, s, u, p.w, p.d);
      const distance = Math.hypot(place.x - x, place.y - y);
      if ((!best || distance < best.distance) && insideRoom(room, { ...place, w: p.w, d: p.d })) best = { place, distance };
    }
  }
  return best?.place ?? null;
}

/** Lamps hang from a beam. It runs along x (true) or y: under a sloped roof with the ridge, otherwise the shorter way. */
export const beamAlongX = (room: Pick<Room, "roof" | "lengthM" | "widthM">): boolean => room.roof !== null || room.lengthM < room.widthM;

/** A lamp that comes so near to the beam of another one hangs on the same beam. */
const SAME_BEAM_M = 0.4;
/** The place of a lamp, moved to the beam of another lamp when that is near. */
export function onSameBeam(room: Room, place: Place, others: Pick<PlacedObject, "x" | "y">[]): Place {
  const across = beamAlongX(room) ? "y" : "x";
  const near = others.map((o) => o[across]).sort((a, b) => Math.abs(a - place[across]) - Math.abs(b - place[across]))[0];
  return near !== undefined && Math.abs(near - place[across]) <= SAME_BEAM_M ? { ...place, [across]: near } : place;
}

/** Places all objects: first those the user has moved, then the others where there is space. */
export function placeObjects(room: Room): PlacedObject[] {
  const walls = roomSurfaces(room).filter((s) => s.kind === "wall");
  const placed: PlacedObject[] = [];
  const visible = room.appliances.filter((a) => a.type !== "floor_heating");
  const doors = walls.flatMap((s) =>
    room.walls[s.index].doors.map((door) => {
      const w = door.widthCm / 100;
      return corners({ ...atWall(s, door.fromLeftCm / 100 + w / 2, DOOR_SPACE), w, d: DOOR_SPACE });
    }),
  );

  const isFree = (spot: Spot, margin = 0): boolean => {
    if (!insideRoom(room, spot)) return false;
    const own = corners({ ...spot, w: spot.w + margin, d: spot.d + margin });
    if (spot.z < 2 && doors.some((door) => shapesOverlap(own, door))) return false;
    return !placed.some((p) => spot.z < p.z + p.h && p.z < spot.z + spot.h && shapesOverlap(own, corners(p)));
  };
  const add = (a: Appliance, place: Place, z: number, shelf = false) => {
    const [w, d, h] = sizeOf(a);
    placed.push({ appliance: a, mount: catalogItem(a.type).mount, ...place, z, w, d, h, shelf });
  };

  /** First free place along the walls; windows and doors stay free. */
  const findAtWall = (a: Appliance, z?: number): { place: Place; z: number } | null => {
    const [w, d, h] = sizeOf(a);
    const spots: [Surface, number][] = [];
    if (a.type === "heater") {
      // Radiators belong under windows.
      for (const s of walls) for (const win of room.walls[s.index].windows) spots.push([s, (win.fromLeftCm + win.widthCm / 2) / 100]);
    }
    const insideFirst = [...walls].sort((p, q) => Number(room.walls[p.index].outside) - Number(room.walls[q.index].outside));
    for (const s of insideFirst) for (let u = w / 2 + 0.05; u <= s.lengthM - w / 2 - 0.05; u += 0.1) spots.push([s, u]);
    for (const [s, u] of spots) {
      if (u - w / 2 < 0 || u + w / 2 > s.lengthM) continue;
      const place = againstWall(room, s, u, w, d);
      const lift = z ?? liftOf(room, a, place.x, place.y);
      const box = { fromLeftCm: (u - w / 2) * 100, widthCm: w * 100, sillCm: lift * 100, heightCm: h * 100 };
      const { windows, doors: wallDoors } = room.walls[s.index];
      if ([...windows, ...wallDoors.map(doorBox)].some((o) => boxesOverlap(box, o))) continue;
      if (lift + h > Math.min(s.topAt(u - w / 2), s.topAt(u + w / 2)) + 1e-9) continue;
      if (isFree({ ...place, z: lift, w, d, h })) return { place, z: lift };
    }
    return null;
  };

  /** Free place nearest to the middle of the room. */
  const findInRoom = (a: Appliance): Place => {
    const [w, d, h] = sizeOf(a);
    const outline = footprint(room);
    const middle: Point2 = [room.lengthM / 2, room.widthM / 2];
    const spots: Point2[] = [];
    for (let x = 0.2; x < room.lengthM; x += 0.2) for (let y = 0.2; y < room.widthM; y += 0.2) if (insidePolygon([x, y], outline)) spots.push([x, y]);
    const far = ([x, y]: Point2) => Math.hypot(x - middle[0], y - middle[1]);
    spots.sort((p, q) => far(p) - far(q));
    const turns = room.lengthM >= room.widthM ? [0, 90] : [90, 0];
    const z = liftOf(room, a, ...middle);
    for (const margin of [1, 0.4, 0]) {
      for (const turnDeg of turns) {
        for (const [x, y] of spots) if (isFree({ x, y, turnDeg, z, w, d, h }, margin)) return { x, y, turnDeg };
      }
    }
    // No space left: the middle of the room, where the user sees it and can move it.
    const [x, y] = spots[0] ?? middle;
    return { x, y, turnDeg: turns[0] };
  };

  /** A free spot on a kitchen island or table. */
  const findOnTable = (a: Appliance): { place: Place; z: number } | null => {
    const [w, d, h] = sizeOf(a);
    const tables = placed.filter((p) => p.appliance.type === "island" || p.appliance.type === "table");
    // With some space between them if possible, so that their names can be read.
    for (const [table, margin] of [0.5, 0.25, 0].flatMap((m) => tables.map((t) => [t, m] as const))) {
      const angle = (table.turnDeg * Math.PI) / 180;
      for (let v = -table.d / 2 + d / 2 + 0.04; v <= table.d / 2 - d / 2; v += 0.1) {
        for (let u = -table.w / 2 + w / 2 + 0.04; u <= table.w / 2 - w / 2; u += 0.08) {
          const place = {
            x: table.x + u * Math.cos(angle) - v * Math.sin(angle),
            y: table.y + u * Math.sin(angle) + v * Math.cos(angle),
            turnDeg: table.turnDeg,
          };
          const z = table.z + table.h;
          if (isFree({ ...place, z, w, d, h }, margin)) return { place, z };
        }
      }
    }
    return null;
  };

  /** Height for a small thing at a place the user chose: on the table there, or on a shelf. */
  const surfaceAt = ({ x, y }: Place): { z: number; shelf: boolean } => {
    const table = placed.find((p) => (p.appliance.type === "island" || p.appliance.type === "table") && insidePolygon([x, y], corners(p)));
    return table ? { z: table.z + table.h, shelf: false } : { z: SHELF_HEIGHT, shelf: true };
  };

  const rank = (a: Appliance) => {
    const { mount, lift } = catalogItem(a.type);
    const order: Record<Mount, number> = { pool: 0, wall: lift === undefined ? 2 : 3, free: 4, counter: 5, ceiling: 6, floor: 7 };
    return a.type === "heater" ? 1 : order[mount];
  };
  const byRank = [...visible].sort((a, b) => rank(a) - rank(b));
  const fits = (a: Appliance) => {
    const [w, d] = sizeOf(a);
    return a.place !== undefined && insideRoom(room, { ...a.place, w, d });
  };
  for (const a of byRank.filter(fits)) {
    const { z, shelf } = catalogItem(a.type).mount === "counter" ? surfaceAt(a.place!) : { z: liftOf(room, a, a.place!.x, a.place!.y), shelf: false };
    add(a, a.place!, z, shelf);
  }
  for (const a of byRank.filter((x) => !fits(x))) {
    const { mount } = catalogItem(a.type);
    const lamp = mount === "ceiling" && placed.find((p) => p.mount === "ceiling");
    if (lamp) {
      // The next lamp hangs beside the first one, on the same beam.
      const [w, d, h] = sizeOf(a);
      const beside = [0.8, -0.8, 1.6, -1.6, 0.5, -0.5, 2.4, -2.4].map((by) => (beamAlongX(room) ? { x: lamp.x + by, y: lamp.y } : { x: lamp.x, y: lamp.y + by }));
      const spot = beside.find((p) => isFree({ ...p, turnDeg: 0, z: liftOf(room, a, p.x, p.y), w, d, h }));
      if (spot) {
        add(a, { ...spot, turnDeg: 0 }, liftOf(room, a, spot.x, spot.y));
        continue;
      }
    }
    if (mount === "wall" || mount === "counter") {
      const onTable = mount === "counter" ? findOnTable(a) : null;
      const spot = onTable ?? findAtWall(a, mount === "counter" ? SHELF_HEIGHT : undefined);
      if (spot) {
        add(a, spot.place, spot.z, mount === "counter" && !onTable);
        continue;
      }
    }
    const place = findInRoom(a);
    add(a, place, mount === "counter" ? SHELF_HEIGHT : liftOf(room, a, place.x, place.y), mount === "counter");
  }
  return placed;
}
