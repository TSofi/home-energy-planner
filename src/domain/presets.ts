import type { AcMode, ApplianceType, HeatSourceKind, TimeRange } from "../engine";

export interface AppliancePreset {
  type: ApplianceType;
  label: string;
  powerW: number;
  standbyW: number;
  schedule: TimeRange[];
  thermostat?: boolean;
  acMode?: AcMode;
}

/**
 * Typical values for common household appliances. They are starting points:
 * after adding an appliance the user edits its own copy of these values.
 * Appliances that cycle (fridge, washing machine) use an average power.
 */
export const PRESETS: readonly AppliancePreset[] = [
  {
    type: "kettle",
    label: "Kettle",
    powerW: 2000,
    standbyW: 0,
    schedule: [
      { start: "07:00", end: "07:05" },
      { start: "19:00", end: "19:05" },
    ],
  },
  {
    type: "boiler",
    label: "Water boiler",
    powerW: 2000,
    standbyW: 0,
    schedule: [{ start: "06:00", end: "07:30" }],
  },
  {
    type: "fridge",
    label: "Fridge (average)",
    powerW: 45,
    standbyW: 0,
    schedule: [{ start: "00:00", end: "24:00" }],
  },
  {
    type: "ac",
    label: "Air conditioner",
    powerW: 1200,
    standbyW: 2,
    schedule: [{ start: "13:00", end: "17:00" }],
    thermostat: true,
    acMode: "cool",
  },
  {
    type: "stove",
    label: "Electric stove",
    powerW: 2500,
    standbyW: 2,
    schedule: [{ start: "18:00", end: "19:00" }],
  },
  {
    type: "washing_machine",
    label: "Washing machine (average)",
    powerW: 500,
    standbyW: 1,
    schedule: [{ start: "10:00", end: "11:30" }],
  },
  {
    type: "tv",
    label: "TV",
    powerW: 100,
    standbyW: 0.5,
    schedule: [{ start: "19:00", end: "23:00" }],
  },
  {
    type: "lighting",
    label: "Lights",
    powerW: 60,
    standbyW: 0,
    schedule: [
      { start: "06:30", end: "07:30" },
      { start: "18:00", end: "23:00" },
    ],
  },
  {
    type: "floor_heating",
    label: "Floor heating",
    powerW: 1000,
    standbyW: 0,
    schedule: [{ start: "00:00", end: "24:00" }],
    thermostat: true,
  },
  {
    type: "heater",
    label: "Radiator",
    powerW: 1500,
    standbyW: 0,
    schedule: [{ start: "00:00", end: "24:00" }],
    thermostat: true,
  },
  {
    type: "garage_heater",
    label: "Garage heater",
    powerW: 2000,
    standbyW: 0,
    schedule: [{ start: "00:00", end: "24:00" }],
    thermostat: true,
  },
  {
    type: "wood_stove",
    label: "Wood stove / fireplace",
    powerW: 5000,
    standbyW: 0,
    schedule: [{ start: "17:00", end: "22:00" }],
    thermostat: true,
  },
  {
    type: "other",
    label: "Other appliance",
    powerW: 100,
    standbyW: 0,
    schedule: [{ start: "12:00", end: "13:00" }],
  },
];

export const TYPE_LABELS: Record<ApplianceType, string> = {
  kettle: "Kettle",
  boiler: "Water boiler",
  fridge: "Fridge",
  ac: "Air conditioner",
  stove: "Electric stove",
  washing_machine: "Washing machine",
  tv: "TV",
  lighting: "Lights",
  floor_heating: "Floor heating",
  heater: "Radiator",
  wood_stove: "Wood stove",
  garage_heater: "Garage heater",
  other: "Other",
};

export function presetFor(type: ApplianceType): AppliancePreset {
  return PRESETS.find((p) => p.type === type) ?? PRESETS[PRESETS.length - 1];
}

export const SOURCE_LABELS: Record<HeatSourceKind, string> = {
  gas: "Gas boiler",
  oil: "Oil boiler",
  pellets: "Pellet boiler",
  wood: "Wood",
  district: "District heating",
  heat_pump: "Heat pump",
};
