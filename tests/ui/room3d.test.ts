import { describe, expect, it } from "vitest";
import { sunPosition, wallAzimuth, wallLengthM, windowsOverlap } from "../../src/engine";
import { exampleProject } from "../../src/domain/exampleHouse";
import {
  SCENE,
  dragAlong,
  dragOnWall,
  frameFor,
  isBackWall,
  onWallPoint,
  placeAppliances,
  project,
  sunDirection,
  sunPatch,
  temperatureColor,
  yawFacing,
  type Point2,
} from "../../src/ui/room3d";
import { squareRoom } from "../engine/helpers";

const room = { ...squareRoom({ outsideWalls: 4 }), lengthM: 5, widthM: 3, ceilingHeightM: 2.5 };
const view = (yaw: number) => ({ ...frameFor(room), yaw });
const minus = (a: Point2, b: Point2): Point2 => [a[0] - b[0], a[1] - b[1]];

describe("3D room view", () => {
  it("keeps the whole room inside the picture from every side", () => {
    for (let yaw = -180; yaw < 180; yaw += 15) {
      for (const x of [0, 5]) for (const y of [0, 3]) for (const z of [0, 2.5]) {
        const [px, py] = project(view(yaw), room, [x, y, z]);
        expect(px).toBeGreaterThan(20);
        expect(px).toBeLessThan(SCENE.width - 20);
        expect(py).toBeGreaterThan(20);
        expect(py).toBeLessThan(SCENE.height - 10);
      }
    }
  });

  it("shows one or two walls from inside, and the chosen one is at the back with its left side on the left", () => {
    for (let yaw = -180; yaw < 180; yaw += 7) {
      const back = [0, 1, 2, 3].filter((w) => isBackWall({ yaw }, w)).length;
      expect(back === 1 || back === 2).toBe(true);
    }
    for (const wall of [0, 1, 2, 3]) {
      const v = view(yawFacing(wall));
      expect(isBackWall(v, wall)).toBe(true);
      expect(project(v, room, onWallPoint(room, wall, 1, 1))[0]).toBeGreaterThan(project(v, room, onWallPoint(room, wall, 0, 1))[0]);
    }
  });

  it("dragging is the exact inverse of drawing", () => {
    for (const yaw of [-140, -35, 20, 35, 100]) {
      const v = view(yaw);
      for (const wall of [0, 1, 2, 3]) {
        const [dx, dy] = minus(project(v, room, onWallPoint(room, wall, 1.7, 1.4)), project(v, room, onWallPoint(room, wall, 0.5, 0.8)));
        const moved = dragOnWall(v, wall, dx, dy)!;
        expect(moved.u).toBeCloseTo(1.2, 8);
        expect(moved.z).toBeCloseTo(0.6, 8);
      }
      const [dx, dy] = minus(project(v, room, [4, 1, 0]), project(v, room, [3.5, 1, 0]));
      expect(dragAlong(v, [1, 0, 0], dx, dy)).toBeCloseTo(0.5, 8);
    }
  });

  it("a wall seen edge-on cannot be dragged on", () => {
    expect(dragOnWall(view(0), 1, 10, 10)).toBeNull();
  });
});

describe("sunlit spot on the floor", () => {
  const window = { id: "w", widthCm: 100, heightCm: 100, fromLeftCm: 200, sillCm: 100, glass: "double" as const, shade: "none" as const };
  const noon = sunDirection(sunPosition("summer", 13 * 60), wallAzimuth("N", 0));

  it("the summer noon sun (60° high) lights the floor behind a south window", () => {
    const spot = sunPatch(room, 2, window, noon)!;
    // The light falls height / tan(60°) into the room.
    const distances = spot.map(([, y]) => room.widthM - y);
    expect(Math.min(...distances)).toBeCloseTo(1 / Math.tan(Math.PI / 3), 6);
    expect(Math.max(...distances)).toBeCloseTo(2 / Math.tan(Math.PI / 3), 6);
    expect(Math.max(...spot.map(([x]) => x)) - Math.min(...spot.map(([x]) => x))).toBeCloseTo(1, 6);
  });

  it("there is none at a north window, at night, or when all light lands on a wall", () => {
    expect(sunPatch(room, 0, window, noon)).toBeNull();
    expect(sunPatch(room, 2, window, sunDirection(sunPosition("summer", 60), 0))).toBeNull();
    const low = sunDirection({ elevation: 5, azimuth: 180 }, 0);
    expect(sunPatch(room, 2, window, low)).toBeNull();
  });

  it("never leaves the floor", () => {
    for (let minute = 0; minute < 1440; minute += 20) {
      const sun = sunDirection(sunPosition("winter", minute), 45);
      for (const wall of [0, 1, 2, 3]) {
        for (const [x, y] of sunPatch(room, wall, window, sun) ?? []) {
          expect(x).toBeGreaterThanOrEqual(-1e-9);
          expect(x).toBeLessThanOrEqual(room.lengthM + 1e-9);
          expect(y).toBeGreaterThanOrEqual(-1e-9);
          expect(y).toBeLessThanOrEqual(room.widthM + 1e-9);
        }
      }
    }
  });
});

describe("placing heating appliances", () => {
  it("every one gets its own place on a wall, not over a window", () => {
    const rooms = exampleProject().house.floors.flatMap((f) => f.rooms);
    let count = 0;
    for (const r of rooms) {
      for (const p of placeAppliances(r)) {
        count++;
        expect(p.u).toBeGreaterThanOrEqual(0);
        expect(p.u + p.w).toBeLessThanOrEqual(wallLengthM(r, p.wall) + 1e-9);
        const box = { fromLeftCm: p.u * 100, sillCm: p.z * 100, widthCm: p.w * 100, heightCm: p.h * 100, id: "", glass: "double", shade: "none" } as const;
        expect(r.walls[p.wall].windows.some((w) => windowsOverlap(box, w))).toBe(false);
      }
    }
    expect(count).toBe(5); // all but the floor heating in the bathroom
  });

  it("colours work for any temperature", () => {
    for (const t of [-30, 0, 13.2, 20, 21, 40, 70]) expect(temperatureColor(t)).toMatch(/^rgb\(\d+,\d+,\d+\)$/);
  });
});
