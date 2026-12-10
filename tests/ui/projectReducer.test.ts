import { describe, expect, it } from "vitest";
import { exampleProject } from "../../src/domain/exampleHouse";
import { newProject } from "../../src/domain/factories";
import { projectReducer } from "../../src/ui/state/projectReducer";

describe("projectReducer", () => {
  it("adds and deletes floors, rooms and appliances", () => {
    let p = newProject();
    p = projectReducer(p, { type: "addFloor" });
    expect(p.house.floors.map((f) => f.level)).toEqual([0, 1]);

    const floorId = p.house.floors[1].id;
    p = projectReducer(p, { type: "addRoom", floorId });
    const roomId = p.house.floors[1].rooms[0].id;
    p = projectReducer(p, { type: "addAppliance", roomId, applianceType: "boiler" });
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
    const renamed = projectReducer(priced, { type: "updateRoom", roomId: "r-bath", patch: { areaM2: 7.5 } });
    expect(renamed.house.floors[0].rooms[2].areaM2).toBe(7.5);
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

  it("sets outdoor temperatures one at a time", () => {
    const p = projectReducer(exampleProject(), { type: "setClimate", patch: { coldestC: -12 } });
    expect(p.climate).toEqual({ coldestC: -12, warmestC: 6, groundC: 10 });
  });
});
