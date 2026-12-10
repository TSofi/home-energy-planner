import { FUEL_UNITS, type Climate, type Door, type DoorKind, type HeatSource, type HeatSourceKind, type House, type Fire, type ModelOptions, type PanelGroup, type People, type Pool, type RoomWindow, type SolarPanels } from "../engine";
import { newId } from "./ids";

/** Starting values where the user has not entered anything yet. */
export const DEFAULT_CLIMATE: Climate = {
  coldestC: 0,
  warmestC: 8,
  warmFrom: "14:00",
  warmTo: "16:00",
  sunshineHours: 3,
  season: "winter",
  groundC: 10,
};

export const noShadow = (): House["shadow"] => [0, 1, 2, 3].map(() => ({ when: "none", by: "leafy" })) as House["shadow"];

/** How long it stays at the warmest temperature of the day: short in winter, long in summer, longest in a heatwave. */
export function usualWarmTimes({ season, warmestC }: Pick<Climate, "season" | "warmestC">): Pick<Climate, "warmFrom" | "warmTo"> {
  if (warmestC >= 35) return { warmFrom: "10:30", warmTo: "19:30" };
  if (season === "summer") return { warmFrom: "12:00", warmTo: "18:00" };
  return season === "spring" ? { warmFrom: "13:00", warmTo: "16:00" } : { warmFrom: "14:00", warmTo: "15:00" };
}

export const DEFAULT_OPTIONS: ModelOptions = { sun: true, people: true };

export const nobody = (): People => ({ adults: 0, children: 0, schedule: [{ start: "17:00", end: "22:00" }] });

export function newWindow(patch: Partial<RoomWindow> = {}): RoomWindow {
  return { id: newId(), widthCm: 140, heightCm: 130, fromLeftCm: 100, sillCm: 90, glass: "double", shade: "none", ...patch };
}

const DOOR_SIZES: Record<DoorKind, [widthCm: number, heightCm: number]> = {
  inside: [80, 200],
  front: [100, 210],
  front_old: [100, 210],
  garage: [250, 210],
  garage_insulated: [250, 210],
};

export function newDoor(kind: DoorKind = "inside", patch: Partial<Door> = {}): Door {
  const [widthCm, heightCm] = DOOR_SIZES[kind];
  return { id: newId(), kind, widthCm, heightCm, fromLeftCm: 30, ...patch };
}

export const newPanelGroup = (patch: Partial<PanelGroup> = {}): PanelGroup => ({
  id: newId(),
  place: "roof",
  name: "Roof",
  peakKW: 5,
  faces: "S",
  tiltDeg: 35,
  shadow: "none",
  areaM2: null,
  ...patch,
});

export const newSolarPanels = (group: Partial<PanelGroup> = {}): SolarPanels => ({ groups: [newPanelGroup(group)], batteryKWh: 0, sellPrice: null });

export const newFire = (): Fire => ({ start: "17:00", hours: 5, woodKg: 6, daysPerWeek: 3 });

export const newPool = (): Pool => ({
  lengthM: 6,
  widthM: 3,
  depthM: 1.4,
  waterC: 27,
  cover: true,
  swimming: [{ start: "16:00", end: "18:00" }],
  pumpW: 300,
});

/** Rough European prices and typical efficiencies; the user changes them. */
const SOURCE_DEFAULTS: Record<HeatSourceKind, { pricePerUnit: number; efficiency: number }> = {
  gas: { pricePerUnit: 1.1, efficiency: 0.92 },
  bottled_gas: { pricePerUnit: 2.5, efficiency: 1 },
  oil: { pricePerUnit: 1.1, efficiency: 0.88 },
  pellets: { pricePerUnit: 0.35, efficiency: 0.85 },
  wood: { pricePerUnit: 0.25, efficiency: 0.7 },
  district: { pricePerUnit: 0.11, efficiency: 1 },
  heat_pump: { pricePerUnit: 0, efficiency: 3 },
};

export const newHeatSource = (kind: HeatSourceKind): HeatSource => ({
  kind,
  ...SOURCE_DEFAULTS[kind],
  unit: FUEL_UNITS[kind][0]?.unit ?? "",
});
