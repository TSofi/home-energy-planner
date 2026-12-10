/**
 * Data model of the planner. Plain, JSON-serialisable objects only:
 * this is exactly what is stored and what an exported file contains.
 */

export const SCHEMA_VERSION = 1;

export interface Project {
  schemaVersion: typeof SCHEMA_VERSION;
  house: House;
  tariff: Tariff;
}

export interface House {
  id: string;
  name: string;
  floors: Floor[];
}

export interface Floor {
  id: string;
  name: string;
  /** 0 = ground floor, 1 = first floor, -1 = basement. */
  level: number;
  rooms: Room[];
}

export interface Room {
  id: string;
  name: string;
  areaM2: number;
  ceilingHeightM: number;
  appliances: Appliance[];
}

export const APPLIANCE_TYPES = [
  "kettle",
  "boiler",
  "fridge",
  "ac",
  "stove",
  "washing_machine",
  "tv",
  "lighting",
  "floor_heating",
  "other",
] as const;

export type ApplianceType = (typeof APPLIANCE_TYPES)[number];

export interface Appliance {
  id: string;
  name: string;
  type: ApplianceType;
  /** Power drawn while switched on, in watts. */
  powerW: number;
  /** Power drawn while switched off (standby), in watts. */
  standbyW: number;
  /** When the appliance is on. Outside these ranges it draws standbyW. */
  schedule: TimeRange[];
}

/**
 * A daily on-period, "HH:MM" to "HH:MM".
 * - The start minute is included, the end minute is not.
 * - If end is earlier than start, the range crosses midnight ("22:00"-"02:00").
 * - "00:00"-"24:00" means the whole day. "24:00" is only valid as an end.
 * - start === end is a zero-length range: invalid in a saved project, ignored by the engine.
 */
export interface TimeRange {
  start: string;
  end: string;
}

export interface Tariff {
  /** Flat price per kWh. */
  pricePerKWh: number;
  currency: "EUR";
}

// ---------------------------------------------------------------------------
// Simulation results
// ---------------------------------------------------------------------------

export interface ApplianceResult {
  id: string;
  name: string;
  type: ApplianceType;
  roomId: string;
  floorId: string;
  /** Minutes per day the appliance is on (after merging overlapping ranges). */
  onMinutes: number;
  kWh: number;
  cost: number;
  /** Power per minute of the day, 1440 values in watts. */
  profileW: number[];
}

export interface RoomResult {
  id: string;
  name: string;
  floorId: string;
  floorName: string;
  kWh: number;
  cost: number;
}

export interface DayResult {
  /** Total house power per minute of the day, 1440 values in watts. */
  totalW: number[];
  appliances: ApplianceResult[];
  rooms: RoomResult[];
  totalKWh: number;
  peakW: number;
  /** Minute of the day (0-1439) when peakW is first reached. */
  peakMinute: number;
  dailyCost: number;
  monthlyCost: number;
  daysPerMonth: number;
  currency: Tariff["currency"];
}
