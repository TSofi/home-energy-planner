import { describe, expect, it } from "vitest";
import { boxesOverlap, doorBox, footprint, polygonArea, reshape, roomSurfaces, sunDirection, sunPosition, type Point2, type Room } from "../../src/engine";
import { exampleProject } from "../../src/domain/exampleHouse";
import { CATALOG } from "../../src/domain/catalog";
import { newAppliance, newRoom } from "../../src/domain/factories";
import { corners, insideRoom, movedTo, onSameBeam, placeObjects, shapesOverlap } from "../../src/domain/placement";
import {
  SCENE,
  SKY_HEIGHT,
  beamThrough,
  dragAlong,
  dragOnFloor,
  dragOnSurface,
  frameFor,
  isBack,
  project,
  hull,
  sunInSky,
  sunPatch,
  temperatureColor,
  yawFacing,
} from "../../src/ui/room3d";

const base: Room = { ...newRoom(), lengthM: 5, widthM: 3, ceilingHeightM: 2.5 };
const SHAPES: Record<string, Room> = {
  rectangle: base,
  "L-shape": reshape(base, { shape: { kind: "L", corner: 1, cutLengthM: 2, cutWidthM: 1.2 } }),
  oval: reshape(base, { shape: { kind: "oval" } }),
  attic: reshape(base, { roof: { lowWallM: 1 } }),
};
const view = (yaw: number) => ({ ...frameFor(base), yaw });
const minus = (a: Point2, b: Point2): Point2 => [a[0] - b[0], a[1] - b[1]];

describe.each(Object.entries(SHAPES))("3D room view: %s", (_, room) => {
  const surfaces = roomSurfaces(room);

  it("keeps the whole room inside the picture from every side", () => {
    for (let yaw = -180; yaw < 180; yaw += 15) {
      for (const s of surfaces) {
        for (const u of [0, s.lengthM / 2, s.lengthM]) {
          for (const v of [0, s.topAt(u)]) {
            const [px, py] = project(view(yaw), room, s.point(u, v));
            expect(px).toBeGreaterThan(20);
            expect(px).toBeLessThan(SCENE.width - 20);
            expect(py).toBeGreaterThan(20);
            expect(py).toBeLessThan(SCENE.height - 10);
          }
        }
      }
    }
  });

  it("a chosen wall is shown from inside, with its left side on the left", () => {
    for (const s of surfaces) {
      const v = view(yawFacing(s));
      expect(isBack(v, s)).toBe(true);
      expect(project(v, room, s.point(s.lengthM * 0.7, 0.5))[0]).toBeGreaterThan(project(v, room, s.point(s.lengthM * 0.3, 0.5))[0]);
    }
  });

  it("dragging on a surface is the inverse of drawing", () => {
    for (const s of surfaces) {
      const v = view(yawFacing(s));
      const u = s.lengthM / 2;
      const [du, dv] = [0.002, 0.3];
      const [dx, dy] = minus(project(v, room, s.point(u + du, 0.2 + dv)), project(v, room, s.point(u, 0.2)));
      const moved = dragOnSurface(v, s, u, dx, dy)!;
      expect(moved.u).toBeCloseTo(du, 6);
      expect(moved.v).toBeCloseTo(dv, 6);
    }
  });

  it("the sunlit spot never leaves the floor", () => {
    const window = { id: "w", widthCm: 60, heightCm: 60, fromLeftCm: 20, sillCm: 20, glass: "double" as const, shade: "none" as const };
    for (let minute = 0; minute < 1440; minute += 30) {
      for (const s of surfaces) {
        for (const [x, y] of sunPatch(room, s, window, sunDirection(sunPosition("winter", minute), 45)) ?? []) {
          expect(x).toBeGreaterThanOrEqual(-1e-9);
          expect(x).toBeLessThanOrEqual(room.lengthM + 1e-9);
          expect(y).toBeGreaterThanOrEqual(-1e-9);
          expect(y).toBeLessThanOrEqual(room.widthM + 1e-9);
        }
      }
    }
  });

  it("typical furniture stands inside the room, apart from each other and from doors", () => {
    const types = ["heater", "heater", "fridge", "stove", "table", "kettle", "lighting", "tv"] as const;
    const filled = { ...room, appliances: types.map((t) => newAppliance(t)) };
    const placed = placeObjects(filled);
    expect(placed).toHaveLength(types.length);
    placed.forEach((a, i) => {
      expect(insideRoom(filled, a)).toBe(true);
      for (const b of placed.slice(i + 1)) {
        const touching = a.z < b.z + b.h - 1e-6 && b.z < a.z + a.h - 1e-6 && shapesOverlap(corners(a), corners(b));
        expect(touching).toBe(false);
      }
    });
  });
});

describe("dragging", () => {
  it("along the floor and along an axis is exact", () => {
    for (const yaw of [-140, -35, 20, 35, 100]) {
      const v = view(yaw);
      const [dx, dy] = minus(project(v, base, [4, 2.2, 0]), project(v, base, [3.5, 1, 0]));
      const [mx, my] = dragOnFloor(v, dx, dy);
      expect(mx).toBeCloseTo(0.5, 8);
      expect(my).toBeCloseTo(1.2, 8);
      const [ax, ay] = minus(project(v, base, [4, 1, 0]), project(v, base, [3.5, 1, 0]));
      expect(dragAlong(v, [1, 0, 0], ax, ay)).toBeCloseTo(0.5, 8);
    }
  });

  it("a wall seen edge-on cannot be dragged on", () => {
    expect(dragOnSurface(view(0), roomSurfaces(base)[1], 1, 10, 10)).toBeNull();
  });

  it("a radiator goes to the nearest wall, a table stays where it is put, nothing leaves the room", () => {
    const room = { ...base, appliances: [newAppliance("heater"), newAppliance("table")] };
    const [heater, table] = ["heater", "table"].map((t) => placeObjects(room).find((p) => p.appliance.type === t)!);
    expect(movedTo(room, heater, 4.6, 1.5)).toMatchObject({ turnDeg: 90 });
    expect(movedTo(room, heater, 2.5, 9)!.y).toBeLessThan(3);
    expect(movedTo(room, table, 2, 1.4)).toMatchObject({ x: 2, y: 1.4 });
    expect(movedTo(room, table, 9, 9)).toBeNull();
  });
});

describe("sunlit spot on the floor", () => {
  const window = { id: "w", widthCm: 100, heightCm: 100, fromLeftCm: 200, sillCm: 100, glass: "double" as const, shade: "none" as const };
  const noon = sunDirection(sunPosition("summer", 13 * 60), 0);
  const [north, , south] = roomSurfaces(base);

  it("the summer noon sun (60° high) lights the floor behind a south window", () => {
    const spot = sunPatch(base, south, window, noon)!;
    const distances = spot.map(([, y]) => base.widthM - y);
    expect(Math.min(...distances)).toBeCloseTo(1 / Math.tan(Math.PI / 3), 6);
    expect(Math.max(...distances)).toBeCloseTo(2 / Math.tan(Math.PI / 3), 6);
  });

  it("there is none at a north window or at night, but a roof window can have one", () => {
    expect(sunPatch(base, north, window, noon)).toBeNull();
    expect(sunPatch(base, south, window, sunDirection(sunPosition("summer", 60), 0))).toBeNull();
    const roof = roomSurfaces(SHAPES.attic).filter((s) => s.kind === "roof");
    expect(sunPatch(SHAPES.attic, roof[1], { ...window, sillCm: 20 }, noon)).not.toBeNull();
    // The low winter sun does not reach over the ridge to the north side.
    expect(sunPatch(SHAPES.attic, roof[0], { ...window, sillCm: 20 }, sunDirection(sunPosition("winter", 12 * 60), 0))).toBeNull();
  });
});

describe("objects", () => {
  it("every object of the list can be placed, and radiators stay clear of windows and doors", () => {
    const big = { ...newRoom(), lengthM: 12, widthM: 9 };
    const room = { ...big, appliances: CATALOG.filter((i) => i.type !== "pool").map((i) => newAppliance(i.type)) };
    expect(placeObjects(room)).toHaveLength(room.appliances.length - 1); // floor heating is the floor itself
    for (const r of exampleProject().house.floors.flatMap((f) => f.rooms)) {
      for (const p of placeObjects(r).filter((o) => o.appliance.type === "heater")) {
        const s = roomSurfaces(r).find((x) => Math.abs(x.facing(0) - p.turnDeg) < 1)!;
        const [wx, wy] = s.point(0, 0);
        const u = Math.hypot(p.x - wx, p.y - wy);
        const box = { fromLeftCm: (Math.sqrt(Math.max(0, u * u - 0.0081)) - p.w / 2) * 100, widthCm: p.w * 100, sillCm: p.z * 100, heightCm: p.h * 100 };
        const wall = r.walls[s.index];
        expect([...wall.windows, ...wall.doors.map(doorBox)].some((o) => boxesOverlap(o, box))).toBe(false);
      }
    }
  });

  it("two radiators and floor heating are all there", () => {
    const room = { ...base, appliances: [newAppliance("heater"), newAppliance("heater"), newAppliance("heater"), newAppliance("floor_heating")] };
    const placed = placeObjects(room);
    expect(placed).toHaveLength(3);
    expect(new Set(placed.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)).size).toBe(3);
  });

  it("colours work for any temperature, and shapes have the area they should", () => {
    for (const t of [-30, 0, 13.2, 20, 21, 40, 70]) expect(temperatureColor(t)).toMatch(/^rgb\(\d+,\d+,\d+\)$/);
    expect(polygonArea(footprint(SHAPES["L-shape"]))).toBeCloseTo(15 - 2 * 1.2, 10);
  });
});

describe("sky and lamps", () => {
  it("the sun is always in the sky above the room, from every side and at every hour", () => {
    for (const season of ["winter", "spring", "summer"] as const) {
      for (let yaw = -180; yaw < 180; yaw += 30) {
        for (let minute = 0; minute < 1440; minute += 20) {
          const position = sunPosition(season, minute);
          const at = sunInSky({ yaw }, position, 45);
          if (position.elevation <= 0) expect(at).toBeNull();
          else {
            expect(at![1]).toBeGreaterThan(20);
            expect(at![1]).toBeLessThan(SKY_HEIGHT);
            expect(at![0]).toBeGreaterThan(40);
            expect(at![0]).toBeLessThan(SCENE.width - 40);
          }
        }
      }
    }
  });

  it("the room itself never reaches into the sky", () => {
    for (const room of Object.values(SHAPES)) {
      for (let yaw = -180; yaw < 180; yaw += 20) {
        for (const s of roomSurfaces(room)) {
          for (const u of [0, s.lengthM / 2, s.lengthM]) {
            expect(project({ ...frameFor(room), yaw }, room, s.point(u, s.topAt(u)))[1]).toBeGreaterThan(SKY_HEIGHT - 1);
          }
        }
      }
    }
  });

  it("the sun moves from the east side to the west side and stands highest at noon", () => {
    const lookingNorth = { yaw: 0 };
    const at = (minute: number) => sunInSky(lookingNorth, sunPosition("summer", minute), 0)!;
    expect(at(8 * 60)[0]).toBeGreaterThan(SCENE.width / 2); // east is on the right
    expect(at(18 * 60)[0]).toBeLessThan(SCENE.width / 2);
    expect(at(13 * 60)[1]).toBeLessThan(at(8 * 60)[1]);
  });

  it("the next lamp hangs on the same beam, and a dragged one joins it when it comes near", () => {
    for (const room of Object.values(SHAPES)) {
      const lamps = placeObjects({ ...room, appliances: [newAppliance("lighting"), newAppliance("lighting")] });
      expect(beamThrough(room, lamps[0].x, lamps[0].y)).toEqual(beamThrough(room, lamps[1].x, lamps[1].y));
      expect(Math.hypot(lamps[0].x - lamps[1].x, lamps[0].y - lamps[1].y)).toBeGreaterThan(0.4);
    }
    // In this room the beams run along y, so lamps with the same x share one.
    const first = { x: 2, y: 1 };
    expect(onSameBeam(base, { x: 2.3, y: 2, turnDeg: 0 }, [first])).toEqual({ x: 2, y: 2, turnDeg: 0 });
    expect(onSameBeam(base, { x: 3.5, y: 2, turnDeg: 0 }, [first])).toEqual({ x: 3.5, y: 2, turnDeg: 0 });
    expect(onSameBeam(base, { x: 2.3, y: 2, turnDeg: 0 }, [])).toEqual({ x: 2.3, y: 2, turnDeg: 0 });
  });

  it("the room is drawn smaller with a tree, but never tiny", () => {
    const tree = { id: "t", kind: "leafy" as const, x: 2, y: 6, heightM: 7, widthM: 4 };
    const alone = frameFor(base).scale;
    const small = frameFor({ ...base, trees: [tree] }).scale;
    expect(small).toBeLessThan(alone);
    expect(frameFor({ ...base, trees: [{ ...tree, heightM: 40, y: 25 }] }).scale).toBeCloseTo(alone * 0.6, 9);
    expect(frameFor({ ...base, trees: [{ ...tree, heightM: 1, y: 4, widthM: 1 }] }).scale).toBeCloseTo(alone, 9);
  });

  it("the beam a lamp hangs from ends at two walls", () => {
    const [a, b] = beamThrough(base, 2, 1);
    expect([a, b]).toEqual([[2, 0], [2, 3]]);
    expect(beamThrough(SHAPES.attic, 2, 1.5)).toEqual([[0, 1.5], [5, 1.5]]);
    // In the narrow arm of the L-shape (its corner is missing above y = 1.2) the beam is shorter.
    expect(beamThrough(SHAPES["L-shape"], 4, 2)[0][1]).toBeCloseTo(1.2, 8);
  });

  it("hull keeps only the outer points", () => {
    expect(hull([[0, 0], [4, 0], [4, 4], [0, 4], [2, 2], [1, 3]])).toHaveLength(4);
  });
});
