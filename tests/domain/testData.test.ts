import { describe, expect, it } from "vitest";
import { isClimateAppliance, simulateDay } from "../../src/engine";
import { exampleProject } from "../../src/domain/exampleHouse";
import { SCENARIOS, fillTestData, randomHouse } from "../../src/domain/testData";
import { validateProject } from "../../src/domain/validate";

const seeds = Array.from({ length: 15 }, (_, i) => i + 1);

describe("admin test data", () => {
  it.each(SCENARIOS)("random %s houses are valid, heated in every room and simulate to sensible numbers", (season) => {
    for (const seed of seeds) {
      const house = randomHouse(season, seed);
      const check = validateProject(house);
      expect(check.ok ? [] : check.errors).toEqual([]);
      const rooms = house.house.floors.flatMap((f) => f.rooms);
      expect(rooms.every((r) => r.appliances.some((a) => isClimateAppliance(a.type)))).toBe(true);
      const day = simulateDay(house);
      expect(day.totalW.every((w) => Number.isFinite(w) && w >= 0)).toBe(true);
      for (const r of day.rooms) {
        expect(r.heat.minC).toBeGreaterThan(0);
        expect(r.heat.maxC).toBeLessThan(60);
      }
    }
  });

  it("the same number gives the same data", () => {
    const strip = (seed: number) => JSON.stringify(randomHouse("winter", seed)).replace(/"id":"[^"]*"/g, "");
    expect(strip(7)).toBe(strip(7));
    expect(strip(7)).not.toBe(strip(8));
  });

  it("filling an existing house keeps rooms, sizes and price, and adds heating once", () => {
    const before = exampleProject();
    const snapshot = structuredClone(before);
    const once = fillTestData(before, "winter", 3);
    const twice = fillTestData(once, "winter", 4);
    expect(before).toEqual(snapshot);
    const shape = (p: typeof before) => p.house.floors.map((f) => [f.name, f.rooms.map((r) => [r.id, r.name, r.lengthM, r.widthM, r.ceilingHeightM])]);
    expect(shape(twice)).toEqual(shape(before));
    expect(twice.tariff).toEqual(before.tariff);
    const count = (p: typeof before) => p.house.floors.flatMap((f) => f.rooms).flatMap((r) => r.appliances).length;
    expect(count(twice)).toBe(count(once));
    expect(validateProject(twice).ok).toBe(true);
  });
});
