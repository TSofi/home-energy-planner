import { describe, expect, it, vi } from "vitest";
import { fitRoom, roomArea, simulateDay } from "../../src/engine";
import { exampleProject } from "../../src/domain/exampleHouse";
import { migrateProject } from "../../src/domain/migrate";
import { problemText } from "../../src/domain/problemText";
import { projectFromJson } from "../../src/storage/jsonTransfer";
import { InvalidProjectError } from "../../src/storage/HouseRepository";
import { BACKUP_SUFFIX, STORAGE_KEY, createLocalStorageRepository } from "../../src/storage/localStorageRepository";
// The example house as version 1 of the app saved it.
import v1 from "../fixtures/project-v1.json";
// The version 2 example house with an extra basement.
import v2 from "../fixtures/project-v2.json";
// The version 3 example house, with gas heating, sunshine and people.
import v3 from "../fixtures/project-v3.json";

function storageWith(raw?: string) {
  const data = new Map<string, string>(raw === undefined ? [] : [[STORAGE_KEY, raw]]);
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

describe("houses saved by version 1", () => {
  it("import with everything the user entered, plus default heat values", () => {
    const result = projectFromJson(JSON.stringify(v1));
    if (!result.ok) throw new Error(result.errors.join("\n"));
    expect(result.project.schemaVersion).toBe(4);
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

  it("load from the browser, and the original is kept as a backup", async () => {
    const raw = JSON.stringify(v1);
    const storage = storageWith(raw);
    const repo = createLocalStorageRepository(storage);
    const project = await repo.load();
    expect(project?.house.name).toBe(v1.house.name);
    await repo.save(project!);
    expect(storage.data.get(STORAGE_KEY + BACKUP_SUFFIX)).toBe(raw);
    expect(await repo.load()).toEqual(project);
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

describe("a saved house is never lost", () => {
  it("an unfinished edit does not replace the last good save", async () => {
    const storage = storageWith();
    const repo = createLocalStorageRepository(storage);
    const good = exampleProject();
    await repo.save(good);
    const unfinished = structuredClone(good);
    unfinished.house.floors[0].rooms[0].name = "";
    const error = await repo.save(unfinished).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InvalidProjectError);
    expect(await repo.load()).toEqual(good);
    expect(problemText(unfinished, (error as InvalidProjectError).errors[0])).toBe(
      "Ground floor › room without a name: the name must be a non-empty text",
    );
  });

  it("unreadable data is kept as a backup before the app saves over it", async () => {
    const storage = storageWith("{broken");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await createLocalStorageRepository(storage).load()).toBeNull();
    warn.mockRestore();
    expect(storage.data.get(STORAGE_KEY + BACKUP_SUFFIX)).toBe("{broken");
  });
});
