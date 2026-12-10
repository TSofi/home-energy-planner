import {
  footprint,
  sunDirection,
  type Point2,
  type Point3,
  type Room,
  type RoomWindow,
  type SunPosition,
  type Surface,
  type Tree,
} from "../engine";

import { beamAlongX } from "../domain/placement";

/**
 * Geometry of the 3D room view. The picture is a parallel projection: no
 * perspective, so lengths can be dragged with the mouse and turned back into
 * centimetres exactly. Room coordinates are those of engine/geometry.ts.
 */

export const SCENE = { width: 900, height: 620 };
/** The sky: the sun and the moon stay in this band above the room. */
export const SKY_HEIGHT = 150;
const BOTTOM_MARGIN = 70;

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
/** Picture height of something one metre tall, in units of view.scale. */
export const UPRIGHT = COS;

/** With trees around it the room is drawn smaller, but never smaller than this share. */
const SMALLEST = 0.6;

/** Fits the room into the picture, whatever way it is turned, with the trees around it. */
export function frameFor(room: Pick<Room, "lengthM" | "widthM" | "ceilingHeightM"> & { trees?: Tree[] }, groundM = 0): Frame {
  const diagonal = Math.hypot(room.lengthM, room.widthM);
  const free = SCENE.height - SKY_HEIGHT - BOTTOM_MARGIN;
  const alone = Math.min((SCENE.width - 200) / diagonal, free / (diagonal * SIN + room.ceilingHeightM * COS));
  const above = SKY_HEIGHT + free / 2 - 12;
  const scale = (room.trees ?? []).reduce((size, t) => {
    const away = Math.hypot(t.x - room.lengthM / 2, t.y - room.widthM / 2);
    const top = Math.max(0, t.heightM + groundM - room.ceilingHeightM / 2);
    return Math.min(size, Math.max(SMALLEST * alone, Math.min(above / (away * SIN + top * COS), (SCENE.width / 2 - 10) / (away + t.widthM / 2))));
  }, alone);
  return { lengthM: room.lengthM, widthM: room.widthM, heightM: room.ceilingHeightM, scale };
}

function turn(view: Pick<View, "yaw">, x: number, y: number): Point2 {
  const a = (view.yaw * Math.PI) / 180;
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
}

/** How near a direction or place is to the viewer; larger = nearer. */
export const depth = (view: Pick<View, "yaw">, x: number, y: number): number => turn(view, x, y)[1];

/** Picture position of a direction (a difference of two points). */
export function projectVector(view: View, [x, y, z]: Point3): Point2 {
  const [tx, ty] = turn(view, x, y);
  return [tx * view.scale, (ty * SIN - z * COS) * view.scale];
}

/** Picture position of a point of `room`; the middle of the floor stays in place. */
export function project(view: View, room: Pick<Room, "lengthM" | "widthM">, [x, y, z]: Point3): Point2 {
  const [px, py] = projectVector(view, [x - room.lengthM / 2, y - room.widthM / 2, z]);
  const middle = SKY_HEIGHT + (SCENE.height - SKY_HEIGHT - BOTTOM_MARGIN) / 2;
  return [SCENE.width / 2 + px, middle + (view.heightM * COS * view.scale) / 2 + py];
}

/** True when we look at the inside of the surface at `u`; otherwise it is in front of the room and drawn see-through. */
export function isBack(view: Pick<View, "yaw">, s: Surface, u = s.lengthM / 2): boolean {
  const tilt = (s.tiltDeg * Math.PI) / 180;
  return depth(view, ...s.inward(u)) * Math.sin(tilt) * COS - Math.cos(tilt) * SIN > 1e-9;
}

/** The rotation that shows a surface at the back, slightly from the side. */
export const yawFacing = (s: Surface): number => ((((-s.facing(s.lengthM / 2) + 20) % 360) + 540) % 360) - 180;

const minus = (a: Point3, b: Point3): Point3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Solves the mouse movement (dx, dy) as a * first + b * second. Null when both point the same way. */
function solve([ax, ay]: Point2, [bx, by]: Point2, dx: number, dy: number, smallest: number): [number, number] | null {
  const det = ax * by - ay * bx;
  if (Math.abs(det) < smallest) return null;
  return [(dx * by - dy * bx) / det, (ax * dy - ay * dx) / det];
}

/** Turns a mouse movement into metres along and up a surface, near position `u`. Null when it is seen edge-on. */
export function dragOnSurface(view: View, s: Surface, u: number, dx: number, dy: number): { u: number; v: number } | null {
  const at = Math.max(0, Math.min(s.lengthM - 0.01, u));
  const base = s.point(at, 0);
  const along = minus(s.point(at + 0.01, 0), base).map((x) => x * 100) as Point3;
  const up = minus(s.point(at, 0.01), base).map((x) => x * 100) as Point3;
  const result = solve(projectVector(view, along), projectVector(view, up), dx, dy, view.scale * view.scale * 0.1);
  return result && { u: result[0], v: result[1] };
}

/** Turns a mouse movement into metres on the floor (or any level above it). */
export function dragOnFloor(view: View, dx: number, dy: number): Point2 {
  return solve(projectVector(view, [1, 0, 0]), projectVector(view, [0, 1, 0]), dx, dy, 0)!;
}

/** Metres moved along a room axis for a mouse movement in the picture. */
export function dragAlong(view: View, axis: Point3, dx: number, dy: number): number {
  const [ax, ay] = projectVector(view, axis);
  return (dx * ax + dy * ay) / (ax * ax + ay * ay);
}

/**
 * Where the sun is drawn: always in the sky above the room, higher when it
 * stands higher, and to the side it really shines from. Null at night.
 */
export function sunInSky(view: Pick<View, "yaw">, sun: SunPosition, topAzimuth: number): Point2 | null {
  if (sun.elevation <= 0) return null;
  const [x, y, z] = sunDirection(sun, topAzimuth);
  const flat = Math.hypot(x, y);
  const side = flat > 0 ? turn(view, x / flat, y / flat)[0] : 0;
  return [SCENE.width / 2 + side * (SCENE.width / 2 - 60), SKY_HEIGHT - 38 - Math.min(1, z / 0.9) * (SKY_HEIGHT - 78)];
}

/** Smallest convex shape around some points of the picture. */
export function hull(points: Point2[]): Point2[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: Point2[]) => {
    const chain: Point2[] = [];
    for (const p of list) {
      while (chain.length >= 2) {
        const [a, b] = [chain[chain.length - 2], chain[chain.length - 1]];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        chain.pop();
      }
      chain.push(p);
    }
    return chain.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** The two ends of a beam under the ceiling that runs through a point of the room. */
export function beamThrough(room: Room, x: number, y: number): [Point2, Point2] {
  const outline = footprint(room);
  const along = beamAlongX(room);
  const [at, fixed] = along ? [0, 1] : [1, 0];
  const line = along ? y : x;
  const from = along ? x : y;
  let low = -Infinity;
  let high = Infinity;
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length];
    if (a[fixed] > line === b[fixed] > line) return;
    const cross = a[at] + ((line - a[fixed]) / (b[fixed] - a[fixed])) * (b[at] - a[at]);
    if (cross <= from) low = Math.max(low, cross);
    else high = Math.min(high, cross);
  });
  if (!Number.isFinite(low) || !Number.isFinite(high)) return [[x, y], [x, y]];
  return along ? [[low, y], [high, y]] : [[x, low], [x, high]];
}

/** Outline of something on a surface; follows the curve of an oval room. */
export function outlineOn(s: Surface, u: number, v: number, w: number, h: number): Point3[] {
  const steps = s.parts.length > 1 ? 6 : 1;
  const along = Array.from({ length: steps + 1 }, (_, i) => u + (w * i) / steps);
  return [...along.map((x) => s.point(x, v)), ...along.reverse().map((x) => s.point(x, v + h))];
}

/** The sunlit spot a window throws on the floor (corner points), or null when there is none. */
export function sunPatch(room: Room, s: Surface, window: RoomWindow, sun: Point3): Point2[] | null {
  const middle = (window.fromLeftCm + window.widthCm / 2) / 100;
  const [ix, iy] = s.inward(middle);
  const tilt = (s.tiltDeg * Math.PI) / 180;
  // The light has to come from outside, through the glass.
  const through = -(sun[0] * ix + sun[1] * iy) * Math.sin(tilt) + sun[2] * Math.cos(tilt);
  if (sun[2] <= 0.01 || through <= 0) return null;
  const spot = outlineOn(s, window.fromLeftCm / 100, window.sillCm / 100, window.widthCm / 100, window.heightCm / 100).map(
    ([x, y, z]): Point2 => [x - (sun[0] * z) / sun[2], y - (sun[1] * z) / sun[2]],
  );
  const clipped = clip(spot, room);
  return clipped.length >= 3 ? clipped : null;
}

/** Cuts a shape to the floor of the room (for an L-shaped room only to its outer rectangle; the rest is masked in the picture). */
function clip(shape: Point2[], room: Room): Point2[] {
  const outline: Point2[] =
    room.shape.kind === "oval" ? footprint(room) : [[0, 0], [room.lengthM, 0], [room.lengthM, room.widthM], [0, room.widthM]];
  let points = shape;
  outline.forEach(([ax, ay], i) => {
    const [bx, by] = outline[(i + 1) % outline.length];
    const inside = ([x, y]: Point2) => (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    const next: Point2[] = [];
    points.forEach((b, k) => {
      const a = points[(k + points.length - 1) % points.length];
      const [da, db] = [inside(a), inside(b)];
      if (da >= 0 !== db >= 0) {
        const t = da / (da - db);
        next.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      }
      if (db >= 0) next.push(b);
    });
    points = next;
  });
  return points;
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
