/**
 * Data model of the planner. Plain, JSON-serialisable objects only:
 * this is exactly what is stored and what an exported file contains.
 */

export const SCHEMA_VERSION = 2;

export interface Project {
  schemaVersion: typeof SCHEMA_VERSION;
  house: House;
  tariff: Tariff;
  climate: Climate;
}

/** Temperatures outside the house, entered by the user, in °C. */
export interface Climate {
  /** Coldest outdoor temperature of the day (reached around 05:00). */
  coldestC: number;
  /** Warmest outdoor temperature of the day (reached around 15:00). */
  warmestC: number;
  /** Ground under the house; nearly constant over a day. */
  groundC: number;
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
  insulation: InsulationLevel;
  /** How many of the room's four walls face outdoors, 0-4. */
  outsideWalls: number;
  /** The temperature the user wants in this room; thermostats aim for it. */
  targetTempC: number;
  appliances: Appliance[];
}

export const INSULATION_LEVELS = ["low", "medium", "high"] as const;
export type InsulationLevel = (typeof INSULATION_LEVELS)[number];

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
  "heater",
  "garage_heater",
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
  /**
   * Only for heating and cooling appliances. true: within its schedule it only
   * runs as much as needed to hold the room's targetTempC. false or absent: it
   * runs at full power for the whole schedule.
   */
  thermostat?: boolean;
  /** Only for type "ac". Absent means "cool". */
  acMode?: AcMode;
}

export type AcMode = "cool" | "heat";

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
  /**
   * Minutes per day at full power. With a thermostat this is the equivalent
   * time: 24 h at half power counts as 12 h, so it can be a fraction.
   */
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
  heat: RoomHeatResult;
}

export interface RoomHeatResult {
  targetTempC: number;
  /** Room temperature at the end of each minute, 1440 values in °C. */
  tempC: number[];
  minC: number;
  maxC: number;
  /** Electricity used by this room's heating and cooling appliances. */
  heatingKWh: number;
  /** Heat needed to hold targetTempC at the coldest moment of the day, in watts. */
  neededHeatW: number;
  /** Heat all the room's heating appliances can give together, in watts. */
  availableHeatW: number;
}

export interface DayResult {
  /** Total house power per minute of the day, 1440 values in watts. */
  totalW: number[];
  /** Outdoor temperature per minute, 1440 values in °C. */
  outsideC: number[];
  appliances: ApplianceResult[];
  rooms: RoomResult[];
  totalKWh: number;
  /** Part of totalKWh used for heating and cooling rooms. */
  heatingKWh: number;
  peakW: number;
  /** Minute of the day (0-1439) when peakW is first reached. */
  peakMinute: number;
  /**
   * Highest power if all thermostat heaters that are working in a minute switch
   * on at the same moment. totalW uses their average, so this can be higher than peakW.
   */
  worstCasePeakW: number;
  dailyCost: number;
  monthlyCost: number;
  daysPerMonth: number;
  currency: Tariff["currency"];
}
