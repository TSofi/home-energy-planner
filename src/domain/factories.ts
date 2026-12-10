import {
  SCHEMA_VERSION,
  fitRoom,
  isClimateAppliance,
  isCooling,
  roomArea,
  type Appliance,
  type ApplianceType,
  type Floor,
  type House,
  type Project,
  type Room,
} from "../engine";
import { CUSTOM_ITEM, catalogItem } from "./catalog";
import { DEFAULT_CLIMATE, DEFAULT_OPTIONS, newDoor, newFire, newPool, newWindow, noShadow, nobody } from "./defaults";
import { newId } from "./ids";

export const DEFAULT_PRICE_PER_KWH = 0.3;

export function floorName(level: number): string {
  if (level === 0) return "Ground floor";
  return level < 0 ? `Basement ${-level}` : `Floor ${level}`;
}

export const newFloor = (level: number): Floor => ({ id: newId(), name: floorName(level), level, rooms: [] });

export function newRoom(name = "New room"): Room {
  return {
    id: newId(),
    name,
    shape: { kind: "rect" },
    lengthM: 4,
    widthM: 3,
    ceilingHeightM: 2.6,
    roof: null,
    insulation: "medium",
    walls: [
      { outside: true, windows: [newWindow({ fromLeftCm: 130 })], doors: [] },
      { outside: true, windows: [], doors: [] },
      { outside: false, windows: [], doors: [newDoor("inside")] },
      { outside: false, windows: [], doors: [] },
    ],
    people: nobody(),
    targetTempC: 21,
    appliances: [],
    trees: [],
  };
}

/** What can be added with one click: a floor with rooms, or one big room on the whole floor. */
export const FLOOR_KINDS = ["rooms", "open", "attic", "basement"] as const;
export type FloorKind = (typeof FLOOR_KINDS)[number];

/** A new storey on top of the house, or below it for a basement. */
export function addedFloor(house: House, kind: FloorKind): Floor {
  const levels = house.floors.map((f) => f.level);
  if (kind === "basement") return newFloor(Math.min(0, ...levels) - 1);
  const floor = newFloor(levels.length === 0 ? 0 : Math.max(-1, ...levels) + 1);
  if (kind === "rooms") return floor;

  // One room as big as the floor below it.
  const below = house.floors.filter((f) => f.level < floor.level && f.rooms.length > 0).sort((a, b) => b.level - a.level)[0];
  const area = below ? below.rooms.reduce((sum, r) => sum + roomArea(r), 0) : 48;
  const lengthM = Math.round(Math.sqrt(area * 1.4) * 10) / 10;
  const attic = kind === "attic";
  const outside = (withWindow: boolean) => ({ outside: true, windows: withWindow ? [newWindow()] : [], doors: [] });
  const room = fitRoom({
    ...newRoom(attic ? "Attic room" : "Big room"),
    lengthM,
    widthM: Math.round((area / lengthM) * 10) / 10,
    ceilingHeightM: attic ? 3 : 2.6,
    roof: attic ? { lowWallM: 1 } : null,
    walls: [outside(!attic), outside(true), outside(!attic), outside(true), ...(attic ? [outside(true), outside(true)] : [])],
  });
  return { ...floor, name: attic ? "Attic" : floor.name, rooms: [room] };
}

/** A new object with its own copy of the typical values. */
export function newAppliance(type: ApplianceType): Appliance {
  const item = catalogItem(type);
  return {
    id: newId(),
    name: item.label,
    type,
    powerW: item.powerW,
    standbyW: item.standbyW,
    schedule: item.schedule.map((range) => ({ ...range })),
    ...(item.use && { use: { ...item.use } }),
    ...(item.thermostat !== undefined && { thermostat: item.thermostat }),
    ...(item.acMode !== undefined && { acMode: item.acMode }),
    ...(type === "pool" && { pool: newPool() }),
    ...(type === "wood_stove" && { fire: newFire() }),
    ...(item === CUSTOM_ITEM && { heatShare: 1 }),
  };
}

/** True for appliances that make a room warm on purpose. */
export const heats = (a: Appliance): boolean => isClimateAppliance(a.type) && !isCooling(a);

export function newProject(): Project {
  return {
    schemaVersion: SCHEMA_VERSION,
    house: {
      id: newId(),
      name: "My house",
      topFaces: "N",
      shadow: noShadow(),
      electricity: { grid: true, solar: null },
      heatSources: [],
      smartHeating: null,
      floors: [newFloor(0)],
      garden: [],
    },
    tariff: { pricePerKWh: DEFAULT_PRICE_PER_KWH, currency: "EUR" },
    climate: { ...DEFAULT_CLIMATE },
    options: { ...DEFAULT_OPTIONS },
    seasons: {},
  };
}
