import {
  GLASS_U,
  INSULATION_VALUES,
  operation,
  roomSurfaces,
  withFires,
  type Appliance,
  type ApplianceType,
  type PlaceEffect,
  type PlaceEffects,
  type Point2,
  type Project,
  type Room,
  type Surface,
} from "../engine";
import { corners, placeObjects, type PlacedObject } from "./placement";

/**
 * Where an object stands changes a little what it uses:
 * - A radiator warms the wall behind it. When that is an outside wall, or even a
 *   window, a part of this heat goes straight outdoors.
 * - A fridge next to a stove, an oven or a radiator has to cool against warmer air.
 */

/** How much warmer than the room the wall behind a working radiator gets. */
const WALL_BEHIND_C = 25;

/** How much warmer the air right beside a working appliance is, in °C. */
const WARMTH_BESIDE: Partial<Record<ApplianceType, number>> = {
  wood_stove: 12,
  oven: 10,
  gas_heater: 10,
  stove: 8,
  heater: 6,
  dryer: 5,
  dishwasher: 4,
};
/** A fridge uses about 5% more electricity for every degree around it. */
const FRIDGE_PER_DEGREE = 0.05;
/** Full effect up to this gap, none from the larger one on. */
const BESIDE_M = 0.15;
const FAR_M = 0.8;
/** A radiator with a thermostat is warm for a part of the time; the exact part is not known beforehand. */
const RADIATOR_SHARE = 0.4;

/** The wall an object stands at, and where its middle is on it; null when it stands free. */
export function wallBehind(room: Room, o: Pick<PlacedObject, "x" | "y" | "d">): { surface: Surface; u: number } | null {
  let best: { surface: Surface; u: number; distance: number } | null = null;
  for (const surface of roomSurfaces(room)) {
    if (surface.kind === "roof") continue;
    for (let u = 0; u <= surface.lengthM; u += 0.05) {
      const [x, y] = surface.point(u, 0);
      const distance = Math.hypot(o.x - x, o.y - y) - o.d / 2;
      if (!best || distance < best.distance - 1e-9) best = { surface, u, distance };
    }
  }
  return best && best.distance < 0.25 ? best : null;
}

/** Share of a radiator's heat that goes straight out through what is behind it. */
export function lostBehind(room: Room, o: PlacedObject): number {
  const at = wallBehind(room, o);
  if (!at || !room.walls[at.surface.index].outside || o.appliance.powerW <= 0) return 0;
  const [left, right, low, high] = [at.u - o.w / 2, at.u + o.w / 2, o.z, o.z + o.h];
  const glass = room.walls[at.surface.index].windows.map((w) => {
    const [a, b] = [w.fromLeftCm / 100, w.sillCm / 100];
    const wide = Math.min(right, a + w.widthCm / 100) - Math.max(left, a);
    const tall = Math.min(high, b + w.heightCm / 100) - Math.max(low, b);
    return { area: wide > 0 && tall > 0 ? wide * tall : 0, u: GLASS_U[w.glass] };
  });
  const glassArea = glass.reduce((sum, g) => sum + g.area, 0);
  const solid = Math.max(0, o.w * o.h - glassArea) * INSULATION_VALUES[room.insulation].wall;
  const watts = (solid + glass.reduce((sum, g) => sum + g.area * g.u, 0)) * WALL_BEHIND_C;
  return Math.min(0.5, watts / o.appliance.powerW);
}

/** Shortest distance between the outlines of two objects on the floor plan. */
function gap(a: PlacedObject, b: PlacedObject): number {
  const [p, q] = [corners(a), corners(b)];
  const toEdge = ([x, y]: Point2, shape: Point2[]) =>
    Math.min(
      ...shape.map(([ax, ay], i) => {
        const [bx, by] = shape[(i + 1) % shape.length];
        const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
        return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
      }),
    );
  return Math.min(...p.map((c) => toEdge(c, q)), ...q.map((c) => toEdge(c, p)));
}

export interface WarmNeighbour {
  appliance: Appliance;
  /** 1 = right beside it, 0 = too far to matter. */
  closeness: number;
}

/** Warm appliances near a fridge. */
export function warmNeighbours(fridge: PlacedObject, placed: PlacedObject[]): WarmNeighbour[] {
  return placed.flatMap((o) => {
    if (!WARMTH_BESIDE[o.appliance.type] || o.z >= fridge.z + fridge.h || fridge.z >= o.z + o.h) return [];
    const closeness = Math.max(0, Math.min(1, (FAR_M - gap(fridge, o)) / (FAR_M - BESIDE_M)));
    return closeness > 0 ? [{ appliance: o.appliance, closeness }] : [];
  });
}

/** Extra electricity of a fridge per minute, as a share. */
function extraPower(neighbours: WarmNeighbour[]): number[] {
  const extra = new Array<number>(1440).fill(0);
  for (const { appliance, closeness } of neighbours) {
    const warm = WARMTH_BESIDE[appliance.type]! * closeness * FRIDGE_PER_DEGREE;
    const share = appliance.type === "heater" && appliance.thermostat ? RADIATOR_SHARE : 1;
    operation(appliance).forEach((on, m) => (extra[m] += on * warm * share));
  }
  return extra;
}

export function roomPlaceEffects(room: Room): Map<string, PlaceEffect> {
  const effects = new Map<string, PlaceEffect>();
  const placed = placeObjects(room);
  for (const o of placed) {
    if (o.appliance.type === "heater") {
      const lostHeat = lostBehind(room, o);
      if (lostHeat > 0) effects.set(o.appliance.id, { lostHeat });
    } else if (o.appliance.type === "fridge") {
      const neighbours = warmNeighbours(o, placed);
      if (neighbours.length > 0) effects.set(o.appliance.id, { extraPower: extraPower(neighbours) });
    }
  }
  return effects;
}

/** The effects of all places in the house. */
export const placeEffects = (project: Project): PlaceEffects =>
  new Map(withFires(project.house).floors.flatMap((f) => f.rooms).flatMap((room) => [...roomPlaceEffects(room)]));

const percent = (share: number) => (share < 0.005 ? "less than 1%" : `about ${Math.round(share * 100)}%`);

/** What the place of an object means, in words; null when it does not matter. */
export function placeNote(project: Project, room: Room, appliance: Appliance): string | null {
  if (appliance.type !== "heater" && appliance.type !== "fridge") return null;
  const lit = withFires(project.house).floors.flatMap((f) => f.rooms).find((r) => r.id === room.id);
  if (!lit) return null;
  const effect = roomPlaceEffects(lit).get(appliance.id);
  if (appliance.type === "heater") {
    if (!effect?.lostHeat) return "It is not at an outside wall, so all its heat stays in the house.";
    return `It stands at an outside wall: ${percent(effect.lostHeat)} of its heat goes straight outdoors. At an inside wall nothing would be lost.`;
  }
  const placed = placeObjects(lit);
  const self = placed.find((o) => o.appliance.id === appliance.id);
  const near = self ? warmNeighbours(self, placed) : [];
  if (!effect?.extraPower || near.length === 0) return "Nothing warm stands near it. That is good for a fridge.";
  const average = effect.extraPower.reduce((a, b) => a + b, 0) / effect.extraPower.length;
  return `It stands near ${near.map((n) => n.appliance.name).join(" and ")}: it uses ${percent(average)} more electricity over the day.`;
}
