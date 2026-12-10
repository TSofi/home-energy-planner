import { describe, expect, it } from "vitest";
import { fitRoom, roomArea, simulateDay } from "../../src/engine";
import { exampleProject } from "../../src/domain/exampleHouse";
import { noShadow } from "../../src/domain/defaults";
import { migrateProject } from "../../src/domain/migrate";
import { simulateHouse } from "../../src/domain/simulateHouse";
import { projectFromJson } from "../../src/storage/jsonTransfer";
// The example house as version 1 of the app saved it.
import v1 from "../fixtures/project-v1.json";
// The version 2 example house with an extra basement.
import v2 from "../fixtures/project-v2.json";
// The version 3 example house, with gas heating, sunshine and people.
import v3 from "../fixtures/project-v3.json";
// The version 4 example house with solar panels and a battery.
import v4 from "../fixtures/project-v4.json";
// The version 5 example house with a wood stove.
import v5 from "../fixtures/project-v5.json";
// The version 6 example house with solar panels, a battery, sold power and smart heating.
import v6 from "../fixtures/project-v6.json";
// The version 7 example house in summer, with solar panels in two places.
import v7 from "../fixtures/project-v7.json";
// The version 8 example house with trees on two sides, one wall without them, and a lamp with 5 bulbs.
import v8 from "../fixtures/project-v8.json";

describe("houses saved by version 1", () => {
  it("import with everything the user entered, plus default heat values", () => {
    const result = projectFromJson(JSON.stringify(v1));
    if (!result.ok) throw new Error(result.errors.join("\n"));
    expect(result.project.schemaVersion).toBe(9);
    expect(result.project.tariff).toEqual(v1.tariff);
    expect(result.project.climate).toMatchObject({ coldestC: 0, warmestC: 8, groundC: 10 });
    result.project.house.floors.forEach((floor, f) =>
      floor.rooms.forEach((room, r) => {
        const old = v1.house.floors[f].rooms[r];
        expect(roomArea(room)).toBeCloseTo(old.areaM2, 10);
        expect(room).toMatchObject({ id: old.id, name: old.name, ceilingHeightM: old.ceilingHeightM, appliances: old.appliances.map((a) => (a.type === "kettle" ? expect.objectContaining(a) : a)) });
        expect(room).toMatchObject({ insulation: "medium", targetTempC: 21 });
        expect(room.walls.map((w) => w.outside)).toEqual([true, true, false, false]);
      }),
    );
  });

  it("keep the energy, cost and peak that version 1 calculated", () => {
    const result = projectFromJson(JSON.stringify(v1));
    if (!result.ok) throw new Error(result.errors.join("\n"));
    const day = simulateDay(result.project);
    // Recorded from the version 1 engine.
    expect(day.totalKWh).toBeCloseTo(24.64025, 8);
    expect(day.dailyCost).toBeCloseTo(6.89927, 8);
    // The kettle now boils "3 times a day" instead of at fixed times, so only the rest has a comparable peak.
    for (const a of result.project.house.floors.flatMap((f) => f.rooms).flatMap((r) => r.appliances)) if (a.type === "kettle") a.powerW = 0;
    const rest = simulateDay(result.project);
    expect(rest.peakW).toBeCloseTo(5520.5, 8);
    expect(rest.peakMinute).toBe(435);
  });

  it("do not change the original data, and current data passes through untouched", () => {
    const before = structuredClone(v1);
    migrateProject(v1);
    expect(v1).toEqual(before);
    const current = exampleProject();
    expect(migrateProject(current)).toBe(current);
  });

  it("damaged old data is reported instead of crashing", () => {
    for (const bad of [{ schemaVersion: 1 }, { schemaVersion: 1, house: { floors: [null, { rooms: "x" }] } }, { schemaVersion: "1" }, [], null]) {
      expect(projectFromJson(JSON.stringify(bad)).ok).toBe(false);
    }
  });

  it("a file from a newer version says so", () => {
    const result = projectFromJson(JSON.stringify({ ...exampleProject(), schemaVersion: 99 }));
    expect(result.ok ? [] : result.errors).toEqual([expect.stringContaining("newer version")]);
  });
});

describe("houses saved by version 2", () => {
  it("give the same results: only rounding windows to whole centimetres may differ", () => {
    const result = projectFromJson(JSON.stringify(v2));
    if (!result.ok) throw new Error(result.errors.join("\n"));
    const day = simulateDay(result.project);
    // Recorded from the version 2 engine: total, cost, then room id -> heating kWh, highest °C, heat needed W.
    expect(Math.abs(day.totalKWh / 57.05320741923336 - 1)).toBeLessThan(0.002);
    expect(Math.abs(day.dailyCost / 15.974898077385342 - 1)).toBeLessThan(0.002);
    const recorded: Record<string, [number, number, number]> = {
      "r-cellar": [4.866998604715788, 12, 273.18181702796386],
      "r-kitchen": [9.206898190790518, 22.408810789673552, 642.7226680939444],
      "r-living": [6.997353158243144, 21, 1057.9915709273919],
      "r-bath": [7.809694581375854, 23.531859023184484, 373.2971700181146],
      "r-garage": [2.5987217630977053, 8.17915911585145, 377.05626810811293],
      "r-bedroom": [6.68234933954703, 19, 350.1126127691541],
      "r-kids": [7.620941781463317, 21, 378.01123717748334],
    };
    expect(day.rooms.map((r) => r.id).sort()).toEqual(Object.keys(recorded).sort());
    for (const { id, heat } of day.rooms) {
      const [kWh, maxC, neededW] = recorded[id];
      expect(Math.abs(heat.heatingKWh / kWh - 1)).toBeLessThan(0.005);
      expect(Math.abs(heat.maxC - maxC)).toBeLessThan(0.01);
      expect(Math.abs(heat.neededHeatW / neededW - 1)).toBeLessThan(0.005);
    }
  });
});

describe("houses saved by version 3", () => {
  const migrated = () => {
    const result = projectFromJson(JSON.stringify(v3));
    if (!result.ok) throw new Error(result.errors.join("\n"));
    return result.project;
  };

  it("give the same results", () => {
    const day = simulateDay(migrated());
    // Recorded from the version 3 engine.
    expect(Math.abs(day.totalKWh / 24.551203534904168 - 1)).toBeLessThan(0.001);
    expect(Math.abs(day.dailyCost / 8.780237759631486 - 1)).toBeLessThan(0.001);
    expect(Math.abs(day.fuels[0].kWh / 17.326370635075616 - 1)).toBeLessThan(0.005);
    const recorded: Record<string, [number, number, number]> = {
      "r-kitchen": [8.2846273094009, 22.595310524003917, 591.9304979127133],
      "r-living": [5.24447634908345, 21.025745576859535, 1101.8189821631881],
      "r-bath": [7.063022462253469, 23.735563513624268, 354.93557874762814],
      "r-garage": [0.9734547235672606, 9.146192126066405, 260.9927476280834],
      "r-bedroom": [4.642524320060111, 19, 333.84120967741933],
      "r-kids": [4.399219005614604, 21.025475903911147, 367.9850322580645],
    };
    for (const { id, heat } of day.rooms) {
      const [kWh, maxC, neededW] = recorded[id];
      expect(Math.abs((heat.heatingKWh + heat.heatingFuelKWh) / kWh - 1)).toBeLessThan(0.01);
      // The kettle now boils at other moments of the day.
      expect(Math.abs(heat.maxC - maxC)).toBeLessThan(0.15);
      expect(Math.abs(heat.neededHeatW / neededW - 1)).toBeLessThan(0.0001);
    }
  });

  it("rooms get one door where there is a neighbour, kettles become 'times per day'", () => {
    const rooms = migrated().house.floors.flatMap((f) => f.rooms);
    for (const r of rooms) {
      expect(r.walls.flatMap((w) => w.doors)).toHaveLength(r.walls.some((w) => !w.outside) ? 1 : 0);
      expect(fitRoom(r)).toEqual(r);
    }
    expect(rooms[0].appliances.find((a) => a.type === "kettle")!.use).toEqual({ times: 3, minutes: 5 });
  });

  it("hours at the warmest temperature become clock times", () => {
    const result = projectFromJson(JSON.stringify({ ...v3, climate: { ...v3.climate, warmHours: 9 } }));
    expect(result.ok && result.project.climate).toMatchObject({ warmFrom: "10:30", warmTo: "19:30" });
  });
});

describe("houses saved by version 4", () => {
  it("give the same results", () => {
    const result = projectFromJson(JSON.stringify(v4));
    if (!result.ok) throw new Error(result.errors.join("\n"));
    const day = simulateDay(result.project);
    // Recorded from the version 4 engine.
    expect(day.totalKWh).toBeCloseTo(28.400171435763756, 6);
    // Solar panels are now calculated with their temperature, and give more on a cold day.
    expect(day.gridKWh).toBeLessThan(23.219856688590127);
    expect(day.gridKWh).toBeGreaterThan(0.95 * 23.219856688590127);
    expect(day.dailyCost).toBeGreaterThan(0.95 * 8.48883415665599);
  });

  it("a stove keeps its power and time, now described by kilos of wood", () => {
    const old = structuredClone(v4) as unknown as { house: { heatSources: unknown[]; floors: { rooms: { appliances: unknown[] }[] }[] } };
    old.house.heatSources.push({ kind: "wood", pricePerUnit: 90, unit: "stacked m³", efficiency: 0.7 });
    old.house.floors[0].rooms[1].appliances.push({ id: "stove", name: "Stove", type: "wood_stove", powerW: 5000, standbyW: 0, schedule: [{ start: "17:00", end: "22:00" }], thermostat: true, source: "wood" });
    const result = projectFromJson(JSON.stringify(old));
    if (!result.ok) throw new Error(result.errors.join("\n"));
    const stove = result.project.house.floors[0].rooms[1].appliances.at(-1)!;
    expect(stove.fire).toEqual({ start: "17:00", hours: 5, woodKg: 8.7, daysPerWeek: 7 });
    expect(stove.thermostat).toBeUndefined();
    expect(Math.abs(simulateDay(result.project).appliances.find((a) => a.id === "stove")!.fullHeatW - 5000)).toBeLessThan(30);
  });
});

describe("houses saved by version 5", () => {
  it("give the same results", () => {
    const result = projectFromJson(JSON.stringify(v5));
    if (!result.ok) throw new Error(result.errors.join("\n"));
    const day = simulateDay(result.project);
    // Recorded from the version 5 engine.
    expect(day.totalKWh).toBeCloseTo(23.677198854522338, 6);
    expect(day.dailyCost).toBeCloseTo(9.957752620071824, 6);
    expect(day.monthlyCost).toBeCloseTo(298.41663001574534, 6);
    expect(day.fuels.map((f) => f.kWh)).toEqual([expect.closeTo(16.619426734596082, 6), expect.closeTo(24.6, 6)]);
  });
});

describe("houses saved by version 6", () => {
  it("give the same results; the panels become one group on the roof", () => {
    const result = projectFromJson(JSON.stringify(v6));
    if (!result.ok) throw new Error(result.errors.join("\n"));
    expect(result.project.house.electricity.solar).toMatchObject({ batteryKWh: 3, sellPrice: 0.08, groups: [{ peakKW: 4, faces: "SE", tiltDeg: 30, shadow: "none" }] });
    expect(result.project.seasons).toEqual({});
    const day = simulateDay(result.project);
    // Recorded from the version 6 engine.
    expect(day.totalKWh).toBeCloseTo(27.020595794541475, 6);
    expect(day.monthlyCost).toBeCloseTo(242.30332085595037, 6);
    expect(day.solarKWh).toBeCloseTo(4.994085630545009, 6);
  });
});

describe("houses saved by version 7", () => {
  it("give the same results; there are no trees around the house", () => {
    const result = projectFromJson(JSON.stringify(v7));
    if (!result.ok) throw new Error(result.errors.join("\n"));
    expect(result.project.house.shadow).toEqual(noShadow());
    expect(result.project.climate.season).toBe("summer");
    expect(result.project.house.electricity.solar!.groups.map((g) => g.shadow)).toEqual(["morning", "none"]);
    const day = simulateHouse(result.project);
    // Recorded from the version 7 engine.
    expect(day.totalKWh).toBeCloseTo(13.718063695895323, 6);
    expect(day.dailyCost).toBeCloseTo(2.564558081278861, 6);
    expect(day.solarKWh).toBeCloseTo(21.905908632695905, 6);
    expect(day.rooms[0].heat.maxC).toBeCloseTo(27.89487089832195, 6);
  });
});

describe("houses saved by version 8", () => {
  const sunOf = (bareInWinter: boolean) => {
    const result = projectFromJson(JSON.stringify({ ...v8, house: { ...v8.house, shadow: { ...v8.house.shadow, bareInWinter } } }));
    if (!result.ok) throw new Error(result.errors.join("\n"));
    const day = simulateHouse(result.project);
    return { project: result.project, day, sunW: day.rooms[1].heat.gains.sunW.reduce((a, b) => a + b, 0) };
  };

  it("give the same results; the shadow now says which trees make it", () => {
    // Recorded from the version 8 engine.
    const leafy = sunOf(true);
    expect(leafy.day.monthlyCost).toBeCloseTo(306.0889841773891, 6);
    expect(leafy.sunW).toBeCloseTo(215426.8075313251, 3);
    const green = sunOf(false);
    expect(green.day.monthlyCost).toBeCloseTo(313.7716367254878, 6);
    expect(green.sunW).toBeCloseTo(119064.54750415494, 3);

    const { house } = leafy.project;
    expect(house.shadow.map((s) => s.when)).toEqual(["none", "morning", "most", "none"]);
    expect(house.shadow[2].by).toBe("leafy");
    expect(green.project.house.shadow[2].by).toBe("evergreen");
    expect(house.floors[0].rooms[1].walls[1].shadow).toEqual({ when: "none", by: "leafy" });
    expect(house.floors[0].rooms[0].trees).toEqual([]);
  });
});
