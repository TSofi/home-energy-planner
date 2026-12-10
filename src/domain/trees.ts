import { compassDegrees, footprint, insidePolygon, roomSurfaces, type Compass, type Point2, type Room, type Surface, type Tree } from "../engine";
import { newId } from "./ids";

/** Trees outside a room: where they can stand, and the same tree seen from another room. */

const USUAL_DISTANCE_M = 3;
const TO_WALL_M = 0.5;
const FARTHEST_M = 25;

/** Walls with outdoors behind them, without the two inner walls of an L-shaped room. */
const outer = (room: Room): Surface[] => roomSurfaces(room).filter((s) => s.kind === "wall" && !s.inner && room.walls[s.index].outside);

/** The nearest place where a tree can stand: outside the walls, and not out of sight. */
export function treePlace(room: Room, x: number, y: number): Point2 | null {
  const outline = footprint(room);
  const near = [-1, 0, 1].some((dx) => [-1, 0, 1].some((dy) => insidePolygon([x + dx * TO_WALL_M, y + dy * TO_WALL_M], outline)));
  const clamp = (v: number, size: number) => Math.max(-FARTHEST_M, Math.min(size + FARTHEST_M, v));
  return near ? null : [clamp(x, room.lengthM), clamp(y, room.widthM)];
}

/** A new tree in front of a window: in the chosen wall, or in the sunniest wall that has one. Null without outside walls. */
export function newTree(room: Room, topFaces: Compass, chosenWall: number | null): Tree | null {
  const fromSouth = (s: Surface) => Math.abs(((compassDegrees(topFaces) + s.facing(s.lengthM / 2)) % 360) - 180);
  const walls = outer(room).sort((a, b) => fromSouth(a) - fromSouth(b));
  const wall = walls.find((s) => s.index === chosenWall) ?? walls.find((s) => room.walls[s.index].windows.length > 0) ?? walls[0];
  if (!wall) return null;
  const window = room.walls[wall.index].windows[0];
  const middle = window ? (window.fromLeftCm + window.widthCm / 2) / 100 : wall.lengthM / 2;
  const [ix, iy] = wall.inward(middle);
  const [px, py] = wall.point(middle, 0);
  // Every further tree stands beside the ones that are there.
  for (const step of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
    const [x, y] = [px - ix * USUAL_DISTANCE_M - iy * step * 3, py - iy * USUAL_DISTANCE_M + ix * step * 3];
    if (room.trees.every((t) => Math.hypot(t.x - x, t.y - y) > 1.5)) return { id: newId(), kind: "leafy", x, y, heightM: 6, widthM: 4 };
  }
  return { id: newId(), kind: "leafy", x: px - ix * 8, y: py - iy * 8, heightM: 6, widthM: 4 };
}

/** How far a tree stands outside each side of a room (top, right, bottom, left); negative = not on that side. */
const beyond = (room: Room, t: Pick<Tree, "x" | "y">) => [-t.y, t.x - room.lengthM, t.y - room.widthM, -t.x];

/** The side of the room a tree stands on, and how far from the wall. */
export function treeSide(room: Room, tree: Pick<Tree, "x" | "y">): { side: number; distanceM: number } {
  const distances = beyond(room, tree);
  const distanceM = Math.max(...distances);
  return { side: distances.indexOf(distanceM), distanceM };
}

/** The same tree seen from another room on that side of the house. Null when the other room has no outside wall there. */
export function treeSeenFrom(tree: Tree, from: Room, to: Room): Tree | null {
  const { side, distanceM } = treeSide(from, tree);
  if (!outer(to).some((s) => s.side === side)) return null;
  // Nobody knows which room is beside which one, so it stands at the same share of the wall.
  const [along, fromSize, toSize] = side % 2 === 0 ? [tree.x, from.lengthM, to.lengthM] : [tree.y, from.widthM, to.widthM];
  const there = toSize / 2 + (along - fromSize / 2) * Math.min(1, toSize / fromSize);
  const place = [
    { x: there, y: -distanceM },
    { x: to.lengthM + distanceM, y: there },
    { x: there, y: to.widthM + distanceM },
    { x: -distanceM, y: there },
  ][side];
  return { ...tree, ...place, id: newId() };
}

/** Trees keep their distance from the walls when the room becomes longer or wider. */
export const treesAfterResize = (before: Room, after: Pick<Room, "lengthM" | "widthM">): Tree[] =>
  before.trees.map((t) => ({
    ...t,
    x: t.x > before.lengthM ? t.x + after.lengthM - before.lengthM : t.x,
    y: t.y > before.widthM ? t.y + after.widthM - before.widthM : t.y,
  }));
