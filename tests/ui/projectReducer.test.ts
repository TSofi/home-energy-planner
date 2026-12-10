import { describe, expect, it } from "vitest";
import { exampleProject } from "../../src/domain/exampleHouse";
import { addedFloor, newAppliance, newProject } from "../../src/domain/factories";
import { validateProject } from "../../src/domain/validate";
import { roomArea, simulateDay, type Project } from "../../src/engine";
import { extraRadiator, floorHeatingFor, newApplianceFor, projectReducer } from "../../src/ui/state/projectReducer";

describe("projectReducer", () => {
  it("adds and deletes floors, rooms and appliances", () => {
    let p = newProject();
    p = projectReducer(p, { type: "addFloor", floor: addedFloor(p.house, "rooms") });
    expect(p.house.floors.map((f) => f.level)).toEqual([0, 1]);

    const floorId = p.house.floors[1].id;
    p = projectReducer(p, { type: "addRoom", floorId });
    const roomId = p.house.floors[1].rooms[0].id;
    p = projectReducer(p, { type: "addAppliance", roomId, appliance: newAppliance("boiler") });
    const appliance = p.house.floors[1].rooms[0].appliances[0];
    expect(appliance).toMatchObject({ type: "boiler", powerW: 2000 });

    p = projectReducer(p, { type: "deleteAppliance", applianceId: appliance.id });
    expect(p.house.floors[1].rooms[0].appliances).toEqual([]);
    p = projectReducer(p, { type: "deleteRoom", roomId });
    expect(p.house.floors[1].rooms).toEqual([]);
    p = projectReducer(p, { type: "deleteFloor", floorId });
    expect(p.house.floors).toHaveLength(1);
  });

  it("edits values without mutating the previous project", () => {
    const before = exampleProject();
    const snapshot = structuredClone(before);
    const after = projectReducer(before, {
      type: "updateAppliance",
      applianceId: "a-kettle",
      patch: { powerW: 1800, schedule: [{ start: "08:00", end: "08:10" }] },
    });
    expect(before).toEqual(snapshot);
    const kettle = after.house.floors[0].rooms[0].appliances.find((a) => a.id === "a-kettle")!;
    expect(kettle.powerW).toBe(1800);
    expect(kettle.schedule).toEqual([{ start: "08:00", end: "08:10" }]);

    const priced = projectReducer(after, { type: "setPrice", pricePerKWh: 0.35 });
    expect(priced.tariff.pricePerKWh).toBe(0.35);
    const renamed = projectReducer(priced, { type: "updateRoom", roomId: "r-bath", patch: { lengthM: 7.5 } });
    expect(renamed.house.floors[0].rooms[2].lengthM).toBe(7.5);
  });

  it("copies only the chosen heat fields to only the chosen rooms", () => {
    const before = exampleProject();
    const after = projectReducer(before, {
      type: "copyRoomHeat",
      fromRoomId: "r-garage",
      toRoomIds: ["r-kitchen", "r-bedroom"],
      fields: ["insulation", "targetTempC"],
    });
    const rooms = (p: typeof before) => new Map(p.house.floors.flatMap((f) => f.rooms).map((r) => [r.id, r]));
    const [old, now] = [rooms(before), rooms(after)];
    for (const id of ["r-kitchen", "r-bedroom"]) {
      expect(now.get(id)).toEqual({ ...old.get(id)!, insulation: "low", targetTempC: 7 });
    }
    for (const id of ["r-garage", "r-bath", "r-living", "r-kids"]) expect(now.get(id)).toEqual(old.get(id));
  });

  it("the warmest hours follow from the season and the temperature", () => {
    const set = (patch: object) => projectReducer(exampleProject(), { type: "setClimate", patch }).climate;
    expect(set({ coldestC: -12 })).toMatchObject({ coldestC: -12, warmestC: 6, groundC: 10, warmFrom: "14:00", warmTo: "16:00" });
    expect(set({ season: "summer" })).toMatchObject({ warmFrom: "12:00", warmTo: "18:00" });
    // +40 °C for 9 hours.
    expect(set({ warmestC: 40 })).toMatchObject({ warmFrom: "10:30", warmTo: "19:30" });
  });

  it("adds a pool outside, in a room where it fits, or in a new pool room", () => {
    const add = (place: Parameters<typeof projectReducer>[1] extends infer A ? (A extends { type: "addPool"; place: infer P } ? P : never) : never) => {
      const p = projectReducer(exampleProject(), { type: "addPool", place });
      const check = validateProject(p);
      expect(check.ok ? [] : check.errors).toEqual([]);
      return p.house;
    };
    expect(add("garden").garden.map((a) => a.type)).toEqual(["pool"]);
    const basement = add("basement").floors.find((f) => f.level < 0)!;
    expect(basement.rooms[0].appliances.map((a) => [a.type, a.source])).toEqual([["pool", "gas"], ["heater", "gas"]]);
    expect(add("ground").floors).toHaveLength(2);
    const small = add({ roomId: "r-living" }).floors[0].rooms[1].appliances.at(-1)!.pool!;
    expect(small.lengthM).toBeLessThan(6);
    expect(small.widthM).toBeLessThan(4);
  });

  it("copies walls with their windows: new ids, and made to fit a smaller room", () => {
    const before = exampleProject();
    const after = projectReducer(before, { type: "copyRoomHeat", fromRoomId: "r-living", toRoomIds: ["r-bath"], fields: ["walls"] });
    const find = (p: typeof before, id: string) => p.house.floors.flatMap((f) => f.rooms).find((r) => r.id === id)!;
    const bath = find(after, "r-bath");
    expect(bath.walls.map((w) => w.outside)).toEqual(find(before, "r-living").walls.map((w) => w.outside));
    const window = bath.walls[2].windows[0];
    expect(window.id).not.toBe("w-living-door");
    expect(window.fromLeftCm + window.widthCm).toBeLessThanOrEqual(240);
    expect(window.sillCm + window.heightCm).toBeLessThanOrEqual(250);
    expect(bath.targetTempC).toBe(23);
    expect(validateProject(after).ok).toBe(true);
  });

  it("keeps windows inside the walls when a room gets smaller", () => {
    const after = projectReducer(exampleProject(), { type: "updateRoom", roomId: "r-living", patch: { lengthM: 3 } });
    const window = after.house.floors[0].rooms[1].walls[2].windows[0];
    expect(window).toMatchObject({ widthCm: 240, fromLeftCm: 60 });
  });

  describe("heat sources", () => {
    const withRoom = () => {
      const p = newProject();
      return projectReducer(p, { type: "addRoom", floorId: p.house.floors[0].id });
    };
    const appliances = (p: Project) => p.house.floors[0].rooms[0].appliances;

    it("new radiators use the central heating of the house, and electricity without one", () => {
      let p = withRoom();
      const roomId = p.house.floors[0].rooms[0].id;
      p = projectReducer(p, { type: "addAppliance", roomId, appliance: newApplianceFor(p.house, "heater") });
      expect(appliances(p)[0].source).toBeUndefined();
      p = projectReducer(p, { type: "addHeatSource", kind: "gas" });
      p = projectReducer(p, { type: "addAppliance", roomId, appliance: newApplianceFor(p.house, "heater") });
      p = projectReducer(p, { type: "addAppliance", roomId, appliance: newApplianceFor(p.house, "garage_heater") });
      expect(appliances(p).map((a) => a.source)).toEqual([undefined, "gas", undefined]);
      p = projectReducer(p, { type: "useHeatSourceEverywhere", kind: "gas" });
      expect(appliances(p).map((a) => a.source)).toEqual(["gas", "gas", undefined]);
      expect(validateProject(p).ok).toBe(true);
    });

    it("a wood stove brings its wood along", () => {
      let p = withRoom();
      p = projectReducer(p, { type: "addAppliance", roomId: p.house.floors[0].rooms[0].id, appliance: newApplianceFor(p.house, "wood_stove") });
      expect(p.house.heatSources.map((s) => s.kind)).toEqual(["wood"]);
      expect(appliances(p)[0].source).toBe("wood");
      p = projectReducer(p, { type: "updateAppliance", applianceId: appliances(p)[0].id, patch: { type: "tv" } });
      expect(appliances(p)[0].source).toBeUndefined();
      expect(validateProject(p).ok).toBe(true);
    });

    it("removing a source moves its appliances to electricity", () => {
      const p = projectReducer(exampleProject(), { type: "removeHeatSource", kind: "gas" });
      expect(p.house.heatSources).toEqual([]);
      expect(p.house.floors.flatMap((f) => f.rooms).flatMap((r) => r.appliances).some((a) => a.source)).toBe(false);
      expect(validateProject(p).ok).toBe(true);
    });

    it("adds strong enough radiators only where heating is missing", () => {
      let p = withRoom();
      p = projectReducer(p, { type: "addHeatSource", kind: "district" });
      const once = projectReducer(p, { type: "addMissingRadiators", source: "district" });
      expect(appliances(once)).toHaveLength(1);
      expect(appliances(once)[0]).toMatchObject({ type: "heater", source: "district", thermostat: true });
      const heat = simulateDay(once).rooms[0].heat;
      expect(heat.availableHeatW).toBeGreaterThan(heat.neededHeatW);
      expect(projectReducer(once, { type: "addMissingRadiators", source: "district" })).toEqual(once);
    });

    it("adds floor heating of fitting size to any room", () => {
      const p = exampleProject();
      for (const room of p.house.floors.flatMap((f) => f.rooms)) {
        const floor = floorHeatingFor(p, room);
        expect(floor).toMatchObject({ type: "floor_heating", source: "gas", thermostat: true });
        expect(floor.powerW).toBeLessThanOrEqual(roomArea(room) * 100);
        const next = projectReducer(p, { type: "addAppliance", roomId: room.id, appliance: floor });
        expect(validateProject(next).ok).toBe(true);
      }
    });

    it("adds one more radiator to a room that has one already", () => {
      const p = exampleProject();
      const kitchen = p.house.floors[0].rooms[0];
      const radiator = extraRadiator(p, kitchen);
      expect(radiator).toMatchObject({ name: "Radiator 2", type: "heater", source: "gas", thermostat: true });
      const next = projectReducer(p, { type: "addAppliance", roomId: kitchen.id, appliance: radiator });
      expect(validateProject(next).ok).toBe(true);
      const [before, after] = [simulateDay(p), simulateDay(next)].map((d) => d.rooms[0].heat);
      expect(after.availableHeatW).toBeCloseTo(before.availableHeatW + radiator.powerW, 6);
      // Two radiators share the work; the room still needs the same heat.
      expect(after.heatingFuelKWh / before.heatingFuelKWh).toBeCloseTo(1, 1);
    });
  });
});
