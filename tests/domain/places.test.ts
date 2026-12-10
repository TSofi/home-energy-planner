import { describe, expect, it } from "vitest";
import { GLASS_U, INSULATION_VALUES, simulateDay, type Project, type Room } from "../../src/engine";
import { newWindow } from "../../src/domain/defaults";
import { exampleProject } from "../../src/domain/exampleHouse";
import { addedFloor, newAppliance, newRoom } from "../../src/domain/factories";
import { placeEffects, placeNote } from "../../src/domain/placeEffects";
import { simulateHouse } from "../../src/domain/simulateHouse";
import { SOLAR_GOALS, bestDirection, goalDays, solarPlaces, solarShare, yieldPerKW } from "../../src/domain/solarPlaces";
import { climate, project } from "../engine/helpers";

const OUTSIDE_Y = 0.09;

/** One room, 5 × 4 m; the top wall is outside and has a window, the bottom wall is inside. */
function houseWith(appliances: Room["appliances"], patch: Partial<Room> = {}): Project {
  const room: Room = {
    ...newRoom(),
    id: "r",
    lengthM: 5,
    widthM: 4,
    insulation: "low",
    walls: [
      { outside: true, windows: [newWindow({ id: "w", fromLeftCm: 300, widthCm: 150, sillCm: 0, heightCm: 200, glass: "single" })], doors: [] },
      { outside: true, windows: [], doors: [] },
      { outside: false, windows: [], doors: [] },
      { outside: false, windows: [], doors: [] },
    ],
    appliances,
    ...patch,
  };
  return { ...project([room]), climate: climate({ coldestC: -5, warmestC: 0 }) };
}
const radiator = (x: number, y: number) => ({ ...newAppliance("heater"), id: "heater", powerW: 3000, place: { x, y, turnDeg: y < 2 ? 0 : 180 } });
const lost = (p: Project) => placeEffects(p).get("heater")?.lostHeat ?? 0;

describe("the place of a radiator", () => {
  const atWall = houseWith([radiator(1, OUTSIDE_Y)]);
  const atWindow = houseWith([radiator(3.75, OUTSIDE_Y)]);
  const inside = houseWith([radiator(1, 4 - OUTSIDE_Y)]);

  it("loses heat through an outside wall, more through a window, nothing at an inside wall", () => {
    const area = 0.9 * 0.6;
    expect(lost(atWall)).toBeCloseTo((area * INSULATION_VALUES.low.wall * 25) / 3000, 8);
    expect(lost(atWindow)).toBeCloseTo((area * GLASS_U.single * 25) / 3000, 8);
    expect(lost(inside)).toBe(0);
  });

  it("the room needs exactly that much more energy", () => {
    const base = simulateDay(inside).totalKWh;
    expect(simulateHouse(inside).totalKWh).toBeCloseTo(base, 8);
    expect(simulateHouse(atWall).totalKWh).toBeCloseTo(base / (1 - lost(atWall)), 4);
    expect(simulateHouse(atWindow).totalKWh).toBeGreaterThan(simulateHouse(atWall).totalKWh);
    expect(simulateHouse(atWindow).rooms[0].heat.minC).toBeGreaterThan(20.9);
  });

  it("says so in words", () => {
    const note = (p: Project) => placeNote(p, p.house.floors[0].rooms[0], p.house.floors[0].rooms[0].appliances[0]);
    expect(note(atWindow)).toContain("about 2% of its heat goes straight outdoors");
    expect(note(inside)).toContain("all its heat stays in the house");
  });
});

describe("the place of a fridge", () => {
  const at = (type: "fridge" | "oven" | "stove", id: string, x: number) => ({ ...newAppliance(type), id, place: { x, y: 4 - 0.36, turnDeg: 180 } });
  const used = (stoveX: number) =>
    simulateHouse(houseWith([at("fridge", "fridge", 1), { ...at("stove", "stove", stoveX), schedule: [{ start: "12:00", end: "18:00" }] }])).appliances[0].kWh;

  it("next to a working stove it uses more, far away it does not", () => {
    const far = used(4.5);
    expect(far).toBeCloseTo(45 * 0.024, 8);
    // 8 °C warmer for 6 hours, 5% per degree.
    expect(used(1.65) / far).toBeCloseTo(1 + (0.4 * 6) / 24, 3);
    expect(used(2.0)).toBeGreaterThan(far);
    expect(used(2.0)).toBeLessThan(used(1.65));
  });

  it("names the warm neighbour", () => {
    const p = houseWith([at("fridge", "fridge", 1), at("stove", "stove", 1.65)]);
    const room = p.house.floors[0].rooms[0];
    expect(placeNote(p, room, room.appliances[0])).toContain("It stands near Electric stove");
    const alone = houseWith([at("fridge", "fridge", 1)]);
    expect(placeNote(alone, alone.house.floors[0].rooms[0], alone.house.floors[0].rooms[0].appliances[0])).toContain("Nothing warm");
  });
});

describe("the best place for solar panels", () => {
  const { house, climate: weather } = exampleProject();

  it("over the year it is south with 30-40°, and 1 kW gives about 1000 kWh", () => {
    const best = bestDirection("year", weather);
    expect(best.faces).toBe("S");
    expect(best.tiltDeg).toBeGreaterThanOrEqual(30);
    expect(best.tiltDeg).toBeLessThanOrEqual(40);
    expect(best.kWhPerKW).toBeGreaterThan(850);
    expect(best.kWhPerKW).toBeLessThan(1150);
  });

  it("steeper in winter, flatter in summer", () => {
    expect(bestDirection("winter", weather).tiltDeg).toBeGreaterThan(bestDirection("year", weather).tiltDeg);
    expect(bestDirection("summer", weather).tiltDeg).toBeLessThan(bestDirection("year", weather).tiltDeg);
  });

  it("no other direction and slope is better than the best one", () => {
    for (const goal of SOLAR_GOALS) {
      const best = bestDirection(goal, weather);
      const days = goalDays(goal, weather);
      for (const faces of ["E", "SE", "S", "SW", "W", "N"] as const) {
        for (const tilt of [0, 20, 45, 70, 90]) expect(yieldPerKW(faces, tilt, days)).toBeLessThan(best.kWhPerKW * 1.005);
      }
    }
  });

  it("lists the places of this house, the best first, with the space they have", () => {
    const places = solarPlaces(house, "year", weather);
    expect(places.map((p) => p.share)).toEqual([...places.map((p) => p.share)].sort((a, b) => b - a));
    const south = places.find((p) => p.id === "roof-S")!;
    expect(south.share).toBeGreaterThan(0.97);
    expect(places.find((p) => p.id === "roof-E")!.share).toBeLessThan(0.85);
    // 28 m² of top floor: half of it, as a 35° slope, three quarters usable, 5 m² per kW.
    expect(south.maxKW).toBeCloseTo((14 / Math.cos((35 * Math.PI) / 180)) * 0.75 / 5, 1);
  });

  it("uses the real roof of an attic, turned with the house", () => {
    const turned = { ...house, topFaces: "E" as const, floors: [...house.floors, addedFloor(house, "attic")] };
    const roofs = solarPlaces(turned, "year", weather).filter((p) => p.id.startsWith("roof"));
    expect(roofs.map((p) => p.faces).sort()).toEqual(["E", "W"]);
    expect(roofs.every((p) => p.tiltDeg > 35 && p.tiltDeg < 50)).toBe(true);
  });

  it("a house without rooms still has a garden and a wall", () => {
    expect(solarPlaces({ ...house, floors: [] }, "year", weather).map((p) => p.id).sort()).toEqual(["garden", "wall"]);
  });

  it("tells how good the present direction is", () => {
    const panels = (faces: "S" | "N", tiltDeg: number) => solarShare({ peakKW: 5, faces, tiltDeg, batteryKWh: 0, sellPrice: null }, weather);
    expect(panels("S", 35)).toBeGreaterThan(0.99);
    expect(panels("N", 60)).toBeLessThan(0.5);
  });
});
