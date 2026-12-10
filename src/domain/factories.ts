import { SCHEMA_VERSION, type Appliance, type ApplianceType, type Floor, type Project, type Room } from "../engine";
import { newId } from "./ids";
import { DEFAULT_CLIMATE, DEFAULT_ROOM_HEAT } from "./migrate";
import { presetFor } from "./presets";

export const DEFAULT_PRICE_PER_KWH = 0.3;

export function newFloor(level: number): Floor {
  const name = level === 0 ? "Ground floor" : level < 0 ? `Basement ${-level}` : `Floor ${level}`;
  return { id: newId(), name, level, rooms: [] };
}

export function newRoom(name = "New room"): Room {
  return { id: newId(), name, areaM2: 12, ceilingHeightM: 2.6, ...DEFAULT_ROOM_HEAT, appliances: [] };
}

/** A new appliance with its own copy of the preset values. */
export function newAppliance(type: ApplianceType): Appliance {
  const preset = presetFor(type);
  return {
    id: newId(),
    name: preset.label,
    type,
    powerW: preset.powerW,
    standbyW: preset.standbyW,
    schedule: preset.schedule.map((range) => ({ ...range })),
    ...(preset.thermostat !== undefined && { thermostat: preset.thermostat }),
    ...(preset.acMode !== undefined && { acMode: preset.acMode }),
  };
}

export function newProject(): Project {
  return {
    schemaVersion: SCHEMA_VERSION,
    house: { id: newId(), name: "My house", floors: [newFloor(0)] },
    tariff: { pricePerKWh: DEFAULT_PRICE_PER_KWH, currency: "EUR" },
    climate: { ...DEFAULT_CLIMATE },
  };
}
