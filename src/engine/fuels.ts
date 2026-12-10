import type { Appliance, ApplianceType, HeatSource, HeatSourceKind } from "./types";

/** How a fuel is sold: name of the unit and the energy in one unit. */
export interface FuelUnit {
  unit: string;
  kWh: number;
}

/** The first unit is the usual one. A heat pump uses electricity and has none. */
export const FUEL_UNITS: Record<HeatSourceKind, readonly FuelUnit[]> = {
  gas: [
    { unit: "m³", kWh: 10 },
    { unit: "kWh", kWh: 1 },
  ],
  oil: [
    { unit: "litre", kWh: 10 },
    { unit: "kWh", kWh: 1 },
  ],
  pellets: [
    { unit: "kg", kWh: 4.8 },
    { unit: "kWh", kWh: 1 },
  ],
  wood: [
    { unit: "stacked m³", kWh: 1700 },
    { unit: "kWh", kWh: 1 },
  ],
  district: [
    { unit: "kWh", kWh: 1 },
    { unit: "MWh", kWh: 1000 },
  ],
  heat_pump: [],
};

export const unitKWh = (source: HeatSource): number => FUEL_UNITS[source.kind].find((u) => u.unit === source.unit)?.kWh ?? 1;

/** Appliances that can run on a heat source of the house instead of electricity. */
export const SOURCE_TYPES: readonly ApplianceType[] = ["heater", "garage_heater", "floor_heating", "wood_stove", "boiler"];

export const canUseSource = (type: ApplianceType): boolean => SOURCE_TYPES.includes(type);

/** The heat source an appliance runs on, or undefined for plain electricity. */
export function sourceOf(appliance: Appliance, sources: readonly HeatSource[]): HeatSource | undefined {
  return canUseSource(appliance.type) ? sources.find((s) => s.kind === appliance.source) : undefined;
}

/** Electricity and fuel used per watt of the appliance's powerW. */
export function energyPerWatt(source: HeatSource | undefined): { electric: number; fuel: number } {
  if (!source) return { electric: 1, fuel: 0 };
  if (source.kind === "heat_pump") return { electric: 1 / source.efficiency, fuel: 0 };
  return { electric: 0, fuel: 1 / source.efficiency };
}

export const fuelCost = (kWh: number, source: HeatSource): number => (kWh / unitKWh(source)) * source.pricePerUnit;
