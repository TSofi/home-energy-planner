import type { Appliance, Climate, GlassType, House, Project, Room, TimeRange } from "../../src/engine";
import { noShadow } from "../../src/domain/defaults";

let counter = 0;
const nextId = (prefix: string) => `${prefix}-${++counter}`;

export function appliance(powerW: number, schedule: TimeRange[], standbyW = 0, name = "Test"): Appliance {
  return { id: nextId("a"), name, type: "other", powerW, standbyW, schedule };
}

export interface SquareRoom extends Partial<Omit<Room, "lengthM" | "widthM" | "walls">> {
  areaM2?: number;
  outsideWalls?: number;
  glass?: GlassType;
}

/** A square room where 20% of every outside wall (top first, then clockwise) is window. */
export function squareRoom({ areaM2 = 10, outsideWalls = 2, glass = "double", ...rest }: SquareRoom = {}): Room {
  const side = Math.sqrt(areaM2);
  const height = rest.ceilingHeightM ?? 2.5;
  return {
    id: nextId("r"),
    name: "Room",
    shape: { kind: "rect" },
    roof: null,
    lengthM: side,
    widthM: side,
    ceilingHeightM: height,
    insulation: "medium",
    walls: [0, 1, 2, 3].map((i) => ({
      outside: i < outsideWalls,
      windows:
        i < outsideWalls
          ? [{ id: nextId("w"), widthCm: side * 40, heightCm: height * 50, fromLeftCm: side * 30, sillCm: height * 35, glass, shade: "none" as const }]
          : [],
      doors: [],
    })),
    people: { adults: 0, children: 0, schedule: [] },
    targetTempC: 21,
    appliances: [],
    trees: [],
    ...rest,
  };
}

export const room = (appliances: Appliance[], name = "Room"): Room => squareRoom({ appliances, name });

export function houseOf(...storeys: Room[][]): House {
  const floors = storeys.map((rooms, level) => ({ id: `f${level}`, name: `F${level}`, level, rooms }));
  return { id: "h", name: "H", topFaces: "N", shadow: noShadow(), electricity: { grid: true, solar: null }, heatSources: [], smartHeating: null, floors, garden: [] };
}

export const climate = (patch: Partial<Climate> = {}): Climate => ({
  coldestC: 0,
  warmestC: 8,
  warmFrom: "15:00",
  warmTo: "15:00",
  sunshineHours: 0,
  season: "winter",
  groundC: 10,
  ...patch,
});

/** A project with one floor holding the given rooms. */
export function project(rooms: Room[], pricePerKWh = 0.3): Project {
  return {
    schemaVersion: 9,
    seasons: {},
    house: { ...houseOf(), floors: [{ id: "f", name: "Ground floor", level: 0, rooms }] },
    tariff: { pricePerKWh, currency: "EUR" },
    climate: climate(),
    options: { sun: false, people: true },
  };
}
