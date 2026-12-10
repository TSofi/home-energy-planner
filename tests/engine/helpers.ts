import type { Appliance, Project, Room, TimeRange } from "../../src/engine";

let counter = 0;
const nextId = (prefix: string) => `${prefix}-${++counter}`;

export function appliance(powerW: number, schedule: TimeRange[], standbyW = 0, name = "Test"): Appliance {
  return { id: nextId("a"), name, type: "other", powerW, standbyW, schedule };
}

export function room(appliances: Appliance[], name = "Room"): Room {
  return { id: nextId("r"), name, areaM2: 10, ceilingHeightM: 2.5, insulation: "medium", outsideWalls: 2, targetTempC: 21, appliances };
}

/** A project with one floor holding the given rooms. */
export function project(rooms: Room[], pricePerKWh = 0.3): Project {
  return {
    schemaVersion: 2,
    house: { id: "h", name: "Test house", floors: [{ id: "f", name: "Ground floor", level: 0, rooms }] },
    tariff: { pricePerKWh, currency: "EUR" },
    climate: { coldestC: 0, warmestC: 8, groundC: 10 },
  };
}
