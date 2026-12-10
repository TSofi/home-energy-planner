import { describe, expect, it } from "vitest";
import { GLASS_U, INSULATION_VALUES, simulateDay, type PanelGroup, type Project, type Room } from "../../src/engine";
import { ideasFor, judge } from "../../src/domain/advice";
import { newPanelGroup, newSolarPanels, newWindow } from "../../src/domain/defaults";
import { exampleProject } from "../../src/domain/exampleHouse";
import { addedFloor, newAppliance, newRoom } from "../../src/domain/factories";
import { placeEffects, placeNote } from "../../src/domain/placeEffects";
import { simulateHouse } from "../../src/domain/simulateHouse";
import { BEST, bestRoofPlace, directionOf, directionText, distribute, houseTurnedFor, placeShare, ratingOf, roofPlaces, spaceKW } from "../../src/domain/solarPlaces";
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

describe("the best places for solar panels", () => {
  const { house } = exampleProject();
  const at = (faces: PanelGroup["faces"], tiltDeg: number, shadow: PanelGroup["shadow"] = "none") => placeShare({ faces, tiltDeg, shadow });

  it("over the year south with 30-40° is best, and 1 kW gives about 1000 kWh", () => {
    expect(BEST.faces).toBe("S");
    expect(BEST.tiltDeg).toBeGreaterThanOrEqual(30);
    expect(BEST.tiltDeg).toBeLessThanOrEqual(40);
    expect(BEST.kWhPerKW).toBeGreaterThan(850);
    expect(BEST.kWhPerKW).toBeLessThan(1150);
    for (const faces of ["N", "E", "SE", "SW", "W"] as const) for (const tilt of [0, 20, 45, 70, 90]) expect(at(faces, tilt)).toBeLessThan(1);
  });

  it("trees take away sun: in the east they hurt an east roof most, in the west a west roof", () => {
    expect(at("E", 35, "morning")).toBeLessThan(at("E", 35, "afternoon"));
    expect(at("W", 35, "afternoon")).toBeLessThan(at("W", 35, "morning"));
    for (const faces of ["E", "S", "W"] as const) {
      expect(at(faces, 35, "most")).toBeLessThan(at(faces, 35, "morning"));
      expect(at(faces, 35, "morning")).toBeLessThan(at(faces, 35));
    }
    expect(ratingOf(at("S", 35, "most"))).toBe("not worth it");
    expect(ratingOf(at("N", 60))).toBe("not worth it");
  });

  it("several groups give exactly the sum of each", () => {
    const groups = [newPanelGroup({ faces: "E", peakKW: 2 }), newPanelGroup({ faces: "W", peakKW: 3, shadow: "afternoon" }), newPanelGroup({ faces: "S", peakKW: 0 })];
    const run = (list: PanelGroup[]) => {
      const p = exampleProject();
      p.house.electricity.solar = { ...newSolarPanels(), groups: list };
      return simulateDay(p).solarKWh;
    };
    expect(run(groups)).toBeCloseTo(run([groups[0]]) + run([groups[1]]), 8);
    expect(run([groups[2]])).toBe(0);
  });

  it("makes the places from what the user says about the roof", () => {
    expect(roofPlaces(house, "two", "N").map((g) => g.faces)).toEqual(["N", "S"]);
    expect(roofPlaces(house, "two", "SE").map((g) => g.faces)).toEqual(["SE", "NW"]);
    expect(roofPlaces(house, "four", "NE").map((g) => g.faces)).toEqual(["NE", "SE", "SW", "NW"]);
    expect(roofPlaces(house, "none", "N")).toEqual([]);
    // 28 m² of top floor, half of it as a 35° slope, three quarters usable, 5 m² per kW.
    expect(spaceKW(roofPlaces(house, "two", "N")[1])!).toBeCloseTo(((14 / Math.cos((35 * Math.PI) / 180)) * 0.75) / 5, 0);
    expect(bestRoofPlace(house).faces).toBe("S");
    expect(directionText("two", "NE")).toBe("North-east and south-west");
    expect(directionText("four", "N")).toBe("North, east, south and west");
    expect(directionOf("two", ["S", "N"])).toBe("N");
    expect(directionOf("four", ["W", "S", "E", "N"])).toBe("N");
    expect(directionOf("two", ["S", "E"])).toBeNull();
  });

  it("takes size and slope from rooms under the roof, and turns the house the shorter way", () => {
    const attic = { ...house, topFaces: "E" as const, floors: [...house.floors, addedFloor(house, "attic")] };
    for (const first of ["N", "NE", "E", "SE"] as const) {
      const places = roofPlaces(attic, "two", first);
      expect(places).toHaveLength(2);
      expect(places.every((g) => g.tiltDeg > 35 && g.tiltDeg < 50 && g.areaM2! > 5)).toBe(true);
    }
    expect(["N", "NE", "E", "SE"].map((c) => houseTurnedFor(attic, c as "N"))).toEqual(["S", "NE", "E", "SE"]);
    expect(houseTurnedFor({ ...house, topFaces: "S" }, "N")).toBe("S");
    expect(bestRoofPlace(attic).faces).toBe("E");
  });

  it("fills the best places first and leaves out what is not worth it", () => {
    const south = newPanelGroup({ id: "south", areaM2: 10 });
    const east = newPanelGroup({ id: "east", faces: "E", areaM2: 20 });
    const trees = newPanelGroup({ id: "trees", shadow: "most", areaM2: 100 });
    const kW = (total: number) => distribute([trees, east, south], total).map((g) => g.peakKW);
    expect(kW(1)).toEqual([0, 0, 1]);
    expect(kW(5)).toEqual([0, 3, 2]);
    expect(kW(50)).toEqual([0, 4, 2]);
  });

  it("panels on stands need twice the space", () => {
    expect(spaceKW({ place: "garden", areaM2: 20 })).toBe(2);
    expect(spaceKW({ place: "garage", areaM2: 20 })).toBe(4);
    expect(spaceKW({ place: "roof", areaM2: null })).toBeNull();
  });
});

describe("the advice about panels", () => {
  const withGroups = (groups: PanelGroup[]) => {
    const p = exampleProject();
    p.climate = { ...p.climate, season: "spring", coldestC: 5, warmestC: 14, sunshineHours: 8 };
    p.house.electricity.solar = { ...newSolarPanels(), groups };
    const result = simulateHouse(p);
    return { ideas: ideasFor(p, result).map((i) => i.id), verdict: judge(p, result).find((v) => v.topic === "panels") };
  };
  it("uses a better place that is free", () => {
    const { ideas, verdict } = withGroups([newPanelGroup({ name: "Roof east", faces: "E", peakKW: 2, shadow: "morning", areaM2: 20 }), newPanelGroup({ name: "Garage", peakKW: 0, areaM2: 18 })]);
    expect(ideas).toContain("move-panels");
    expect(verdict).toMatchObject({ grade: "poor" });
    expect(verdict!.text).toContain("There is shadow at: Roof east");
  });
  it("turns panels in the garden, but not a roof", () => {
    expect(withGroups([newPanelGroup({ place: "garden", faces: "E", tiltDeg: 60, peakKW: 2, areaM2: 20 })]).ideas).toContain("turn-panels");
    expect(withGroups([newPanelGroup({ place: "roof", faces: "E", tiltDeg: 60, peakKW: 2, areaM2: 10 })]).ideas).not.toContain("turn-panels");
  });
});
