import { describe, expect, it } from "vitest";
import { simulateDay } from "../../src/engine";
import { exampleProject } from "../../src/domain/exampleHouse";
import { newHeatSource } from "../../src/domain/defaults";
import { newAppliance, newProject, newRoom } from "../../src/domain/factories";
import { CATALOG } from "../../src/domain/catalog";
import { validateProject } from "../../src/domain/validate";
import { projectFromJson, projectToJson } from "../../src/storage/jsonTransfer";

describe("example house and presets", () => {
  it("the example house is a valid project with a plausible use on a cold day", () => {
    const project = exampleProject();
    expect(validateProject(project).ok).toBe(true);
    const result = simulateDay(project);
    expect(result.totalKWh).toBeGreaterThan(15);
    expect(result.totalKWh).toBeLessThan(80);
    expect(result.fuels).toHaveLength(1);
    expect(result.fuels[0].kWh).toBeGreaterThan(5);
  });

  it("every object in the catalogue is valid", () => {
    const project = newProject();
    const room = newRoom();
    project.house.heatSources = [newHeatSource("wood"), newHeatSource("bottled_gas")];
    room.appliances = [...CATALOG.map((p) => newAppliance(p.type)), newAppliance("other")];
    project.house.floors[0].rooms.push(room);
    const result = validateProject(project);
    expect(result.ok ? [] : result.errors).toEqual([]);
  });

  it("an added appliance gets its own copy of the preset schedule", () => {
    const first = newAppliance("tv");
    first.schedule[0].start = "09:00";
    expect(newAppliance("tv").schedule[0].start).toBe("19:00");
  });
});

describe("validation", () => {
  it("reports bad values with their path", () => {
    const project = exampleProject();
    project.house.floors[0].rooms[0].lengthM = 0;
    project.house.floors[0].rooms[0].appliances[0].powerW = -5;
    project.house.floors[0].rooms[0].appliances[0].schedule = [{ start: "08:00", end: "08:00" }];
    const result = validateProject(project);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toEqual(
        expect.arrayContaining([
          expect.stringContaining("house.floors[0].rooms[0].lengthM"),
          expect.stringContaining("appliances[0].powerW"),
          expect.stringContaining("appliances[0].schedule[0]"),
        ]),
      );
    }
  });

  it("rejects things that are not a project", () => {
    expect(validateProject(null).ok).toBe(false);
    expect(validateProject({ schemaVersion: 1 }).ok).toBe(false);
    expect(projectFromJson("{ not json").ok).toBe(false);
  });
});

describe("JSON export / import", () => {
  it("export then import gives the same project", () => {
    const project = exampleProject();
    const result = projectFromJson(projectToJson(project));
    expect(result.ok && result.project).toEqual(project);
  });
});
