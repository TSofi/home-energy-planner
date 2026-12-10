import { FUEL_UNITS, type Climate, type HeatSource, type HeatSourceKind, type ModelOptions, type People, type RoomWindow } from "../engine";
import { newId } from "./ids";

/** Starting values where the user has not entered anything yet. */
export const DEFAULT_CLIMATE: Climate = {
  coldestC: 0,
  warmestC: 8,
  warmHours: 0,
  sunshineHours: 3,
  season: "winter",
  groundC: 10,
};

export const DEFAULT_OPTIONS: ModelOptions = { sun: true, people: true };

export const nobody = (): People => ({ adults: 0, children: 0, schedule: [{ start: "17:00", end: "22:00" }] });

export function newWindow(patch: Partial<RoomWindow> = {}): RoomWindow {
  return { id: newId(), widthCm: 140, heightCm: 130, fromLeftCm: 100, sillCm: 90, glass: "double", shade: "none", ...patch };
}

/** Rough European prices and typical efficiencies; the user changes them. */
const SOURCE_DEFAULTS: Record<HeatSourceKind, { pricePerUnit: number; efficiency: number }> = {
  gas: { pricePerUnit: 1.1, efficiency: 0.92 },
  oil: { pricePerUnit: 1.1, efficiency: 0.88 },
  pellets: { pricePerUnit: 0.35, efficiency: 0.85 },
  wood: { pricePerUnit: 90, efficiency: 0.7 },
  district: { pricePerUnit: 0.11, efficiency: 1 },
  heat_pump: { pricePerUnit: 0, efficiency: 3 },
};

export const newHeatSource = (kind: HeatSourceKind): HeatSource => ({
  kind,
  ...SOURCE_DEFAULTS[kind],
  unit: FUEL_UNITS[kind][0]?.unit ?? "",
});
