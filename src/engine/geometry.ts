import type { Door, Room, RoomWindow, Wall } from "./types";

/**
 * The shape of a room. Plan coordinates in metres: x along the room's length
 * (0 = left), y along its width (0 = top), z up from the floor. Walls go
 * clockwise around the plan; seen from inside, the left end of a wall comes first.
 */

export type Point2 = [x: number, y: number];
export type Point3 = [x: number, y: number, z: number];

/** Which way a wall looks on the plan. */
export type Side = 0 | 1 | 2 | 3; // top, right, bottom, left
const SIDES: Side[] = [0, 1, 2, 3];

export interface Surface {
  /** Position in room.walls. */
  index: number;
  kind: "wall" | "roof";
  side: Side;
  /** 90 = upright wall, 0 = flat. */
  tiltDeg: number;
  /** Size along the surface (u) and up (v), in metres. */
  lengthM: number;
  heightM: number;
  areaM2: number;
  /** One of the two walls that form the inner corner of an L-shaped room. */
  inner: boolean;
  /** How far up the surface goes at u; lower than heightM under a sloped roof. */
  topAt(u: number): number;
  point(u: number, v: number): Point3;
  /** Horizontal direction into the room at u. */
  inward(u: number): Point2;
  /** Where it faces, degrees clockwise from the top of the plan. */
  facing(u: number): number;
  /** The surface in parts that face one direction each; only curved walls have more than one. */
  parts: { facing: number; areaM2: number }[];
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** Smallest arm of an L-shaped room. */
export const MIN_ARM_M = 0.5;
const OVAL_PARTS_PER_WALL = 8;

interface Edge {
  from: Point2;
  to: Point2;
  side: Side;
  inner?: boolean;
}

const sideOf = ([ax, ay]: Point2, [bx, by]: Point2): Side =>
  Math.abs(bx - ax) >= Math.abs(by - ay) ? (bx > ax ? 0 : 2) : by > ay ? 1 : 3;

/** Cut-out of an L-shaped room, kept small enough to leave both arms. */
export function cutOut(room: Pick<Room, "shape" | "lengthM" | "widthM">): { cx: number; cy: number } {
  if (room.shape.kind !== "L") return { cx: 0, cy: 0 };
  const limit = (cut: number, size: number) => clamp(cut, Math.min(0.1, size / 4), Math.max(size / 4, size - MIN_ARM_M));
  return { cx: limit(room.shape.cutLengthM, room.lengthM), cy: limit(room.shape.cutWidthM, room.widthM) };
}

type Plan = Pick<Room, "shape" | "lengthM" | "widthM">;

function straightEdges(room: Plan): Edge[] {
  const { lengthM: l, widthM: w } = room;
  let corners: Point2[] = [[0, 0], [l, 0], [l, w], [0, w]];
  let inner: number[] = [];
  if (room.shape.kind === "L") {
    const { cx, cy } = cutOut(room);
    // Clockwise; the numbers are the two edges at the inner corner.
    [corners, inner] = (
      [
        [[[cx, 0], [l, 0], [l, w], [0, w], [0, cy], [cx, cy]], [4, 5]],
        [[[0, 0], [l - cx, 0], [l - cx, cy], [l, cy], [l, w], [0, w]], [1, 2]],
        [[[0, 0], [l, 0], [l, w - cy], [l - cx, w - cy], [l - cx, w], [0, w]], [2, 3]],
        [[[0, 0], [l, 0], [l, w], [cx, w], [cx, w - cy], [0, w - cy]], [3, 4]],
      ] as [Point2[], number[]][]
    )[room.shape.corner];
  }
  return corners.map((from, i) => {
    const to = corners[(i + 1) % corners.length];
    return { from, to, side: sideOf(from, to), inner: inner.includes(i) };
  });
}

/** The four curved walls of an oval room, each as a row of points. */
function ovalWalls({ lengthM: l, widthM: w }: Plan): Point2[][] {
  return SIDES.map((side) =>
    Array.from({ length: OVAL_PARTS_PER_WALL + 1 }, (_, i): Point2 => {
      const angle = ((-135 + side * 90 + (i * 90) / OVAL_PARTS_PER_WALL) * Math.PI) / 180;
      return [l / 2 + (l / 2) * Math.cos(angle), w / 2 + (w / 2) * Math.sin(angle)];
    }),
  );
}

/** Outline of the floor, clockwise. */
export function footprint(room: Plan): Point2[] {
  const known = outlines.get(room);
  if (known) return known;
  const made = room.shape.kind === "oval" ? ovalWalls(room).flatMap((wall) => wall.slice(0, -1)) : straightEdges(room).map((e) => e.from);
  outlines.set(room, made);
  return made;
}
/** Rooms are never changed in place, so an outline stays right for as long as its room exists. */
const outlines = new WeakMap<Plan, Point2[]>();

export function polygonArea(points: Point2[]): number {
  let twice = 0;
  points.forEach(([x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length];
    twice += x * ny - nx * y;
  });
  return Math.abs(twice) / 2;
}

export function insidePolygon([x, y]: Point2, points: Point2[]): boolean {
  let inside = false;
  points.forEach(([ax, ay], i) => {
    const [bx, by] = points[(i + points.length - 1) % points.length];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  });
  return inside;
}

export const roomArea = (room: Plan): number => polygonArea(footprint(room));

/** Only rectangular rooms can have a sloped roof. */
export const hasSlopedRoof = (room: Pick<Room, "shape" | "roof">): boolean => room.roof !== null && room.shape.kind === "rect";

export const lowWallM = (room: Pick<Room, "roof" | "ceilingHeightM">): number =>
  clamp(room.roof?.lowWallM ?? room.ceilingHeightM, 0, room.ceilingHeightM);

export const roomVolume = (room: Room): number =>
  roomArea(room) * (hasSlopedRoof(room) ? (lowWallM(room) + room.ceilingHeightM) / 2 : room.ceilingHeightM);

/** Number of entries in room.walls: the walls, and two roof sides under a sloped roof. */
export const surfaceCount = (room: Pick<Room, "shape" | "roof">): number => (room.shape.kind === "L" ? 6 : 4) + (hasSlopedRoof(room) ? 2 : 0);

const cache = new WeakMap<Room, Surface[]>();

/** All walls, and the sides of a sloped roof, in the order of room.walls. */
export function roomSurfaces(room: Room): Surface[] {
  const known = cache.get(room);
  if (known) return known;
  const made = makeSurfaces(room);
  cache.set(room, made);
  return made;
}

function makeSurfaces(room: Room): Surface[] {
  const ridge = room.ceilingHeightM;
  if (room.shape.kind === "oval") return ovalWalls(room).map((points, i) => curvedWall(i as Side, points, ridge));
  const sloped = hasSlopedRoof(room);
  const low = sloped ? lowWallM(room) : ridge;

  const walls = straightEdges(room).map((edge, index): Surface => {
    const [ax, ay] = edge.from;
    const lengthM = Math.hypot(edge.to[0] - ax, edge.to[1] - ay);
    const along: Point2 = [(edge.to[0] - ax) / lengthM, (edge.to[1] - ay) / lengthM];
    // The ridge runs along the length of the room, so the left and right wall are pointed.
    const pointed = sloped && edge.side % 2 === 1;
    const topAt = pointed ? (u: number) => low + (ridge - low) * (1 - Math.abs(2 * u - lengthM) / lengthM) : () => low;
    const areaM2 = lengthM * (pointed ? (low + ridge) / 2 : low);
    return {
      index,
      kind: "wall",
      side: edge.side,
      tiltDeg: 90,
      lengthM,
      heightM: pointed ? ridge : low,
      areaM2,
      inner: edge.inner ?? false,
      topAt,
      point: (u, v) => [ax + along[0] * u, ay + along[1] * u, v],
      inward: () => [-along[1], along[0]],
      facing: () => edge.side * 90,
      parts: [{ facing: edge.side * 90, areaM2 }],
    };
  });
  if (!sloped) return walls;

  const half = room.widthM / 2;
  const slope = Math.hypot(half, ridge - low);
  const roof = ([0, 2] as Side[]).map((side, i): Surface => {
    const top = side === 0;
    const areaM2 = room.lengthM * slope;
    return {
      index: walls.length + i,
      kind: "roof",
      side,
      tiltDeg: (Math.atan2(ridge - low, half) * 180) / Math.PI,
      lengthM: room.lengthM,
      heightM: slope,
      areaM2,
      inner: false,
      topAt: () => slope,
      point: (u, v) => [
        top ? u : room.lengthM - u,
        top ? (v / slope) * half : room.widthM - (v / slope) * half,
        low + (v / slope) * (ridge - low),
      ],
      inward: () => [0, top ? 1 : -1],
      facing: () => side * 90,
      parts: [{ facing: side * 90, areaM2 }],
    };
  });
  return [...walls, ...roof];
}

function curvedWall(side: Side, points: Point2[], height: number): Surface {
  const starts = [0];
  for (let i = 1; i < points.length; i++) {
    starts.push(starts[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  }
  const lengthM = starts[starts.length - 1];
  const partAt = (u: number) => {
    let i = 0;
    while (i < points.length - 2 && starts[i + 1] < u) i++;
    return i;
  };
  const direction = (i: number): Point2 => {
    const size = starts[i + 1] - starts[i];
    return [(points[i + 1][0] - points[i][0]) / size, (points[i + 1][1] - points[i][1]) / size];
  };
  // Outward is to the left of the walking direction; 0° is the top of the plan (-y).
  const facingOf = (i: number) => {
    const [dx, dy] = direction(i);
    return ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
  };
  return {
    index: side,
    kind: "wall",
    side,
    tiltDeg: 90,
    lengthM,
    heightM: height,
    areaM2: lengthM * height,
    inner: false,
    topAt: () => height,
    point: (u, v) => {
      const i = partAt(u);
      const [dx, dy] = direction(i);
      return [points[i][0] + dx * (u - starts[i]), points[i][1] + dy * (u - starts[i]), v];
    },
    inward: (u) => {
      const [dx, dy] = direction(partAt(u));
      return [-dy, dx];
    },
    facing: (u) => facingOf(partAt(u)),
    parts: points.slice(1).map((_, i) => ({ facing: facingOf(i), areaM2: (starts[i + 1] - starts[i]) * height })),
  };
}

/** Height of the ceiling or the sloped roof above a point of the floor. */
export function ceilingAt(room: Room, x: number, y: number): number {
  const roof = roomSurfaces(room).filter((s) => s.kind === "roof");
  if (roof.length === 0 || !insidePolygon([x, y], footprint(room))) return room.ceilingHeightM;
  const low = roof[0].point(0, 0)[2];
  return low + (room.ceilingHeightM - low) * (1 - Math.abs((2 * y) / room.widthM - 1));
}

// ---------------------------------------------------------------------------
// Windows and doors
// ---------------------------------------------------------------------------

export const MIN_WINDOW_CM = 20;

/** A rectangle on a wall, in centimetres. */
export interface Box {
  fromLeftCm: number;
  widthCm: number;
  sillCm: number;
  heightCm: number;
}

export const boxAreaM2 = (b: Pick<Box, "widthCm" | "heightCm">): number => (b.widthCm * b.heightCm) / 10_000;

export const doorBox = (d: Door): Box => ({ fromLeftCm: d.fromLeftCm, widthCm: d.widthCm, sillCm: 0, heightCm: d.heightCm });

export const boxesOverlap = (a: Box, b: Box): boolean =>
  a.fromLeftCm < b.fromLeftCm + b.widthCm &&
  b.fromLeftCm < a.fromLeftCm + a.widthCm &&
  a.sillCm < b.sillCm + b.heightCm &&
  b.sillCm < a.sillCm + a.heightCm;

export const wallLengthCm = (s: Surface): number => Math.floor(s.lengthM * 100 + 1e-6);

/** Height that is free over the whole width of something on the wall, in centimetres. */
export const freeHeightCm = (s: Surface, fromLeftCm: number, widthCm: number): number =>
  Math.floor(Math.min(s.topAt(fromLeftCm / 100), s.topAt((fromLeftCm + widthCm) / 100)) * 100 + 1e-6);

/** The box made small enough for the surface and moved inside it. */
export function fitBox(box: Box, s: Surface): Box {
  const length = wallLengthCm(s);
  const widthCm = clamp(box.widthCm, Math.min(MIN_WINDOW_CM, length), length);
  let fromLeftCm = clamp(box.fromLeftCm, 0, length - widthCm);
  const wanted = Math.max(box.heightCm, Math.min(MIN_WINDOW_CM, s.heightM * 100));
  // Under a sloped roof there may be more room towards the middle of the wall.
  const middle = (length - widthCm) / 2;
  while (freeHeightCm(s, fromLeftCm, widthCm) < wanted && Math.abs(fromLeftCm - middle) > 0.5) {
    fromLeftCm += clamp(middle - fromLeftCm, -5, 5);
  }
  const free = freeHeightCm(s, fromLeftCm, widthCm);
  const heightCm = Math.min(wanted, free);
  return { fromLeftCm, widthCm, heightCm, sillCm: clamp(box.sillCm, 0, free - heightCm) };
}

export const fitWindow = (window: RoomWindow, s: Surface): RoomWindow => ({ ...window, ...fitBox(window, s) });

export function fitDoor(door: Door, s: Surface): Door {
  const { fromLeftCm, widthCm, heightCm } = fitBox(doorBox(door), s);
  return { ...door, fromLeftCm, widthCm, heightCm };
}

/** The room with all windows and doors fitted into its walls; call after changing the room's size. */
export function fitRoom(room: Room): Room {
  const surfaces = roomSurfaces(room);
  return {
    ...room,
    walls: surfaces.map((s, i) => {
      const wall = room.walls[i] ?? emptyWall(s.kind === "roof");
      return { ...wall, windows: wall.windows.map((w) => fitWindow(w, s)), doors: wall.doors.map((d) => fitDoor(d, s)) };
    }),
  };
}

export const emptyWall = (outside: boolean): Wall => ({ outside, windows: [], doors: [] });

/**
 * The room with another shape or roof. Every wall keeps its windows and doors as
 * far as there is a wall on the same side; what no longer fits beside the others is dropped.
 */
export function reshape(room: Room, patch: Partial<Pick<Room, "shape" | "roof">>): Room {
  const before = roomSurfaces(room);
  const next = { ...room, ...patch };
  if (next.shape.kind !== "rect") next.roof = null;
  const used = new Set<string>();
  const walls = roomSurfaces({ ...next, walls: [] }).map((s): Wall => {
    const key = `${s.kind}${s.side}`;
    const same = before.filter((b) => b.kind === s.kind && b.side === s.side).map((b) => room.walls[b.index]);
    if (s.kind === "roof" && same.length === 0) return emptyWall(true);
    const outside = same.some((w) => w.outside);
    if (used.has(key)) return emptyWall(outside);
    used.add(key);
    const shadow = same.find((w) => w.shadow)?.shadow;
    const taken: Box[] = [];
    const free = (box: Box) => !taken.some((t) => boxesOverlap(t, box)) && taken.push(box) > 0;
    return {
      outside,
      doors: same.flatMap((w) => w.doors).map((d) => fitDoor(d, s)).filter((d) => free(doorBox(d))),
      windows: same.flatMap((w) => w.windows).map((w) => fitWindow(w, s)).filter(free),
      ...(shadow && { shadow }),
    };
  });
  return { ...next, walls };
}
