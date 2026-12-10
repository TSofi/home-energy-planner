import { isClimateAppliance, wallLengthM, windowsOverlap, type Appliance, type Room, type RoomWindow, type SunPosition } from "../engine";

/**
 * Geometry of the 3D room view. Room coordinates in metres: x along the top wall
 * (0 = left), y from the top wall (0) to the bottom wall, z up from the floor.
 * The picture is a parallel projection: no perspective, so lengths can be
 * dragged with the mouse and turned back into centimetres exactly.
 */

export type Point3 = [x: number, y: number, z: number];
export type Point2 = [x: number, y: number];

export const SCENE = { width: 900, height: 560 };

/** Size and centre of the picture; kept fixed while something is dragged. */
export interface Frame {
  lengthM: number;
  widthM: number;
  heightM: number;
  /** Pixels per metre. */
  scale: number;
}

export interface View extends Frame {
  /** Rotation around the vertical axis, degrees. 0 = looking at the top wall. */
  yaw: number;
}

const PITCH = (32 * Math.PI) / 180;
const SIN = Math.sin(PITCH);
const COS = Math.cos(PITCH);

/** Fits the room into the picture, whatever way it is turned. */
export function frameFor(room: Pick<Room, "lengthM" | "widthM" | "ceilingHeightM">): Frame {
  const diagonal = Math.hypot(room.lengthM, room.widthM);
  const scale = Math.min((SCENE.width - 200) / diagonal, (SCENE.height - 130) / (diagonal * SIN + room.ceilingHeightM * COS));
  return { lengthM: room.lengthM, widthM: room.widthM, heightM: room.ceilingHeightM, scale };
}

function turn(view: Pick<View, "yaw">, x: number, y: number): Point2 {
  const a = (view.yaw * Math.PI) / 180;
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
}

/** Picture position of a direction (a difference of two points). */
export function projectVector(view: View, [x, y, z]: Point3): Point2 {
  const [tx, ty] = turn(view, x, y);
  return [tx * view.scale, (ty * SIN - z * COS) * view.scale];
}

/** Picture position of a point of `room`; the middle of the floor stays in place. */
export function project(view: View, room: Pick<Room, "lengthM" | "widthM">, [x, y, z]: Point3): Point2 {
  const [px, py] = projectVector(view, [x - room.lengthM / 2, y - room.widthM / 2, z]);
  return [SCENE.width / 2 + px, SCENE.height / 2 + 20 + (view.heightM * COS * view.scale) / 2 + py];
}

/** Point on a wall: `u` metres from its left corner as seen from inside, `z` metres up. */
export function onWallPoint(room: Pick<Room, "lengthM" | "widthM">, wall: number, u: number, z: number): Point3 {
  const { lengthM: l, widthM: w } = room;
  return ([[u, 0, z], [l, u, z], [l - u, w, z], [0, w - u, z]] as Point3[])[wall];
}

/** Direction of growing `u` on a wall. */
const ALONG: Point3[] = [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0]];
/** Direction from a wall into the room. */
const INWARD: Point2[] = [[0, 1], [-1, 0], [0, -1], [1, 0]];

/** True when we see the inside of this wall; the others are in front of the room and drawn see-through. */
export const isBackWall = (view: Pick<View, "yaw">, wall: number): boolean => turn(view, ...INWARD[wall])[1] > 1e-9;

/** The rotation that shows a wall at the back, slightly from the side. */
export const yawFacing = (wall: number): number => ((((-wall * 90 + 20) % 360) + 540) % 360) - 180;

/** Turns a mouse movement in the picture into metres along and up a wall. Null when the wall is seen edge-on. */
export function dragOnWall(view: View, wall: number, dx: number, dy: number): { u: number; z: number } | null {
  const [ax, ay] = projectVector(view, ALONG[wall]);
  if (Math.abs(ax) < view.scale * 0.12) return null;
  const u = dx / ax;
  return { u, z: (u * ay - dy) / (COS * view.scale) };
}

/** Metres moved along a room axis for a mouse movement in the picture. */
export function dragAlong(view: View, axis: Point3, dx: number, dy: number): number {
  const [ax, ay] = projectVector(view, axis);
  return (dx * ax + dy * ay) / (ax * ax + ay * ay);
}

/** Direction towards the sun in room coordinates. `topAzimuth` is where the top wall faces. */
export function sunDirection(sun: SunPosition, topAzimuth: number): Point3 {
  const relative = ((sun.azimuth - topAzimuth) * Math.PI) / 180;
  const height = (sun.elevation * Math.PI) / 180;
  return [Math.sin(relative) * Math.cos(height), -Math.cos(relative) * Math.cos(height), Math.sin(height)];
}

/** The sunlit spot a window throws on the floor (corner points), or null when there is none. */
export function sunPatch(room: Room, wall: number, window: RoomWindow, sun: Point3): Point2[] | null {
  const [ix, iy] = INWARD[wall];
  if (sun[2] <= 0.01 || sun[0] * ix + sun[1] * iy >= 0) return null;
  const left = window.fromLeftCm / 100;
  const right = left + window.widthCm / 100;
  const low = window.sillCm / 100;
  const high = low + window.heightCm / 100;
  const spot = ([[left, low], [right, low], [right, high], [left, high]] as Point2[]).map(([u, z]): Point2 => {
    const [x, y] = onWallPoint(room, wall, u, z);
    return [x - (sun[0] * z) / sun[2], y - (sun[1] * z) / sun[2]];
  });
  const clipped = clipToRoom(spot, room.lengthM, room.widthM);
  return clipped.length >= 3 ? clipped : null;
}

/** Cuts a convex shape to the floor (Sutherland-Hodgman). */
function clipToRoom(shape: Point2[], lengthM: number, widthM: number): Point2[] {
  const edges: ((p: Point2) => number)[] = [(p) => p[0], (p) => lengthM - p[0], (p) => p[1], (p) => widthM - p[1]];
  let points = shape;
  for (const inside of edges) {
    const next: Point2[] = [];
    points.forEach((b, i) => {
      const a = points[(i + points.length - 1) % points.length];
      const [da, db] = [inside(a), inside(b)];
      if (da >= 0 !== db >= 0) {
        const t = da / (da - db);
        next.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      }
      if (db >= 0) next.push(b);
    });
    points = next;
  }
  return points;
}

/** Where a heating appliance is drawn, in metres on a wall. The app does not know the real place. */
export interface PlacedAppliance {
  appliance: Appliance;
  wall: number;
  u: number;
  z: number;
  w: number;
  h: number;
}

/** Places the heating appliances on the walls: radiators under windows, nothing over a window or another one. */
export function placeAppliances(room: Room): PlacedAppliance[] {
  const placed: PlacedAppliance[] = [];
  const order = [0, 1, 2, 3].sort((a, b) => Number(room.walls[a].outside) - Number(room.walls[b].outside));
  const blocked = (wall: number, u: number, z: number, w: number, h: number) => {
    const box = { fromLeftCm: u * 100, sillCm: z * 100, widthCm: w * 100, heightCm: h * 100 } as RoomWindow;
    const others = placed
      .filter((p) => p.wall === wall)
      .map((p) => ({ fromLeftCm: p.u * 100 - 15, sillCm: p.z * 100, widthCm: p.w * 100 + 30, heightCm: p.h * 100 }) as RoomWindow);
    return [...room.walls[wall].windows, ...others].some((o) => windowsOverlap(box, o));
  };

  for (const appliance of room.appliances) {
    if (!isClimateAppliance(appliance.type) || appliance.type === "floor_heating") continue;
    const top = room.ceilingHeightM;
    const [w, h, z] = {
      ac: [0.9, 0.3, top - 0.4],
      garage_heater: [0.6, 0.4, top - 0.6],
      wood_stove: [0.6, 1, 0],
    }[appliance.type as string] ?? [0.9, 0.6, 0.12];
    const spots: [number, number][] = [];
    if (appliance.type === "heater") {
      room.walls.forEach((wall, i) => wall.windows.forEach((win) => spots.push([i, (win.fromLeftCm + win.widthCm / 2) / 100 - w / 2])));
    }
    for (const wall of order) for (let u = 0.3; u + w <= wallLengthM(room, wall) - 0.1; u += 0.1) spots.push([wall, u]);
    const spot = spots.find(([wall, u]) => u >= 0 && u + w <= wallLengthM(room, wall) && !blocked(wall, u, Math.max(0, z), w, h));
    if (spot) placed.push({ appliance, wall: spot[0], u: spot[1], z: Math.max(0, z), w, h });
  }
  return placed;
}

const COLORS: [number, number[]][] = [
  [0, [93, 143, 214]],
  [14, [174, 205, 230]],
  [20, [236, 232, 216]],
  [24, [244, 214, 160]],
  [30, [236, 146, 84]],
  [40, [200, 62, 44]],
];

/** Blue for cold, beige for comfortable, red for hot. */
export function temperatureColor(celsius: number): string {
  const t = Math.max(0, Math.min(40, celsius));
  const i = Math.max(1, COLORS.findIndex(([limit]) => t <= limit));
  const [[t0, a], [t1, b]] = [COLORS[i - 1], COLORS[i]];
  const mix = (t - t0) / (t1 - t0);
  return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * mix)).join(",")})`;
}
