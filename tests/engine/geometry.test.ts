import { describe, expect, it } from "vitest";
import {
  buildThermalNetwork,
  doorBox,
  boxesOverlap,
  fitRoom,
  freeHeightCm,
  heatDemandW,
  reshape,
  roomArea,
  roomSurfaces,
  roomVolume,
  surfaceCount,
  wallLengthCm,
  type Room,
} from "../../src/engine";
import { newDoor, newWindow } from "../../src/domain/defaults";
import { addedFloor, newRoom } from "../../src/domain/factories";
import { validateProject } from "../../src/domain/validate";
import { houseOf, project, squareRoom } from "./helpers";

const base: Room = { ...newRoom(), lengthM: 6, widthM: 4, ceilingHeightM: 2.5 };
const corner = (c: 0 | 1 | 2 | 3) => reshape(base, { shape: { kind: "L", corner: c, cutLengthM: 2, cutWidthM: 1.5 } });
const oval = reshape(base, { shape: { kind: "oval" } });
const attic = reshape({ ...base, ceilingHeightM: 3 }, { roof: { lowWallM: 1 } });

describe("room shapes", () => {
  it("an L-shape has the area without the corner, six walls, and the same outline length as the rectangle", () => {
    for (const c of [0, 1, 2, 3] as const) {
      const room = corner(c);
      expect(roomArea(room)).toBeCloseTo(24 - 3, 10);
      expect(room.walls).toHaveLength(6);
      const walls = roomSurfaces(room);
      expect(walls.reduce((sum, s) => sum + s.lengthM, 0)).toBeCloseTo(20, 10);
      expect(walls.filter((s) => s.inner)).toHaveLength(2);
      // Every wall starts where the one before it ends.
      walls.forEach((s, i) => {
        const next = walls[(i + 1) % walls.length];
        s.point(s.lengthM, 0).forEach((v, k) => expect(v).toBeCloseTo(next.point(0, 0)[k], 10));
      });
    }
  });

  it("an oval comes within 1% of the exact ellipse, and its walls face all directions once", () => {
    expect(Math.abs(roomArea(oval) / (Math.PI * 3 * 2) - 1)).toBeLessThan(0.01);
    const circle = reshape({ ...base, lengthM: 5, widthM: 5 }, { shape: { kind: "oval" } });
    expect(Math.abs(roomSurfaces(circle).reduce((sum, s) => sum + s.lengthM, 0) / (Math.PI * 5) - 1)).toBeLessThan(0.01);
    roomSurfaces(circle).forEach((s) => {
      expect(s.facing(s.lengthM / 2 + 0.01)).toBeGreaterThan(s.side * 90 - 12);
      expect(s.facing(s.lengthM / 2 + 0.01)).toBeLessThan(s.side * 90 + 12);
    });
  });

  it("a room under a sloped roof has the volume and surfaces of its cross-section", () => {
    expect(roomVolume(attic)).toBeCloseTo((24 * (1 + 3)) / 2, 10);
    const [north, east, south, west, roofA, roofB] = roomSurfaces(attic);
    expect([north, south].map((s) => s.areaM2)).toEqual([6, 6]);
    for (const s of [east, west]) expect(s.areaM2).toBeCloseTo(4 * 2, 10);
    for (const s of [roofA, roofB]) {
      expect(s.areaM2).toBeCloseTo(6 * Math.hypot(2, 2), 10);
      expect(s.tiltDeg).toBeCloseTo(45, 10);
    }
  });

  it("changing the shape and back keeps windows, doors and outside walls", () => {
    for (const shape of [{ kind: "oval" }, { kind: "L", corner: 2, cutLengthM: 1, cutWidthM: 1 }] as const) {
      const there = reshape(base, { shape });
      expect(there.walls).toHaveLength(surfaceCount(there));
      const back = reshape(there, { shape: { kind: "rect" } });
      expect(back.walls.map((w) => [w.outside, w.windows.length, w.doors.length])).toEqual(
        base.walls.map((w) => [w.outside, w.windows.length, w.doors.length]),
      );
    }
  });

  it("windows and doors always fit, also under a slope and in a tiny room", () => {
    const full: Room = {
      ...attic,
      walls: attic.walls.map((_, i) => ({
        outside: true,
        windows: [newWindow({ widthCm: 900, heightCm: 900, fromLeftCm: 500, sillCm: 300 })],
        doors: i < 4 ? [newDoor("front", { fromLeftCm: 0 })] : [],
      })),
    };
    for (const room of [full, { ...full, lengthM: 0.5, widthM: 0.5, ceilingHeightM: 1.2 }].map(fitRoom)) {
      roomSurfaces(room).forEach((s) => {
        const wall = room.walls[s.index];
        for (const b of [...wall.windows, ...wall.doors.map(doorBox)]) {
          expect(b.fromLeftCm).toBeGreaterThanOrEqual(0);
          expect(b.fromLeftCm + b.widthCm).toBeLessThanOrEqual(wallLengthCm(s));
          expect(b.sillCm + b.heightCm).toBeLessThanOrEqual(freeHeightCm(s, b.fromLeftCm, b.widthCm));
        }
      });
    }
  });

  it("joining two walls into one drops what would overlap", () => {
    const L = corner(1);
    const w = () => ({ outside: true, windows: [newWindow({ widthCm: 150, fromLeftCm: 20 })], doors: [] });
    const joined = reshape({ ...L, walls: L.walls.map(w) }, { shape: { kind: "rect" } });
    for (const wall of joined.walls) wall.windows.forEach((a, i) => wall.windows.slice(i + 1).forEach((b) => expect(boxesOverlap(a, b)).toBe(false)));
  });
});

describe("heat loss of shapes", () => {
  const need = (room: Room) => heatDemandW(houseOf([room]), -5, 5).get(room.id)!;
  const allOutside = (room: Room): Room => ({ ...room, walls: room.walls.map(() => ({ outside: true, windows: [], doors: [] })) });

  it("a round room loses less than a square one of the same size, an L-shape more", () => {
    const side = 4;
    const square = allOutside({ ...base, lengthM: side, widthM: side });
    const d = (2 * side) / Math.sqrt(Math.PI);
    const round = allOutside(reshape({ ...base, lengthM: d, widthM: d }, { shape: { kind: "oval" } }));
    const l = allOutside(reshape({ ...base, lengthM: 5, widthM: 5 }, { shape: { kind: "L", corner: 0, cutLengthM: 3, cutWidthM: 3 } }));
    expect(need(round)).toBeLessThan(need(square));
    expect(roomArea(l)).toBeCloseTo(16, 10);
    expect(need(l)).toBeGreaterThan(need(square));
  });

  it("the doors of a garage matter: a simple metal door loses about three times as much as an insulated one", () => {
    const withDoor = (kind: "garage" | "garage_insulated") => {
      const room = allOutside({ ...base, insulation: "low" });
      room.walls[0] = { outside: true, windows: [], doors: [newDoor(kind, { fromLeftCm: 50 })] };
      const net = buildThermalNetwork(houseOf([room]));
      return net.nodes[0].losses.filter((x) => x.part === "doors").reduce((sum, x) => sum + x.conductance, 0);
    };
    expect(withDoor("garage") / withDoor("garage_insulated")).toBeCloseTo(6.5 / 2, 10);
    // 2.5 m × 2.1 m of simple metal door at 20 °C difference: almost 700 W.
    expect(withDoor("garage") * 20).toBeCloseTo(682.5, 6);
  });

  it("a door to another room does not change the calculation", () => {
    const a = squareRoom({ outsideWalls: 2 });
    const b = { ...a, walls: a.walls.map((w, i) => (i === 3 ? { ...w, doors: [newDoor("inside")] } : w)) };
    expect(need(b)).toBe(need(a));
  });
});

describe("floors added with one click", () => {
  it("one big room has the size of the floor below; all kinds are valid", () => {
    const house = houseOf([squareRoom({ areaM2: 30 }), squareRoom({ areaM2: 20 })]);
    const open = addedFloor(house, "open");
    expect(open.level).toBe(1);
    expect(Math.abs(roomArea(open.rooms[0]) - 50)).toBeLessThan(1);
    const under = addedFloor(house, "attic");
    expect(under.rooms[0].roof).not.toBeNull();
    expect(addedFloor(house, "basement").level).toBe(-1);
    for (const floor of [open, under, addedFloor(house, "rooms"), addedFloor(house, "basement")]) {
      const p = project([]);
      const check = validateProject({ ...p, house: { ...house, floors: [...house.floors, floor] } });
      expect(check.ok ? [] : check.errors).toEqual([]);
    }
    expect(addedFloor(houseOf(), "rooms").level).toBe(0);
  });
});
