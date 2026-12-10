import { isFurniture } from "./applianceHeat";
import type { Appliance, ApplianceSource, ApplianceType, House, HeatSource, HeatSourceKind } from "./types";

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
  bottled_gas: [
    { unit: "kg", kWh: 12.8 },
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
    { unit: "kg", kWh: 4.1 },
    { unit: "kWh", kWh: 1 },
  ],
  district: [
    { unit: "kWh", kWh: 1 },
    { unit: "MWh", kWh: 1000 },
  ],
  heat_pump: [],
};

export const unitKWh = (source: HeatSource): number => FUEL_UNITS[source.kind].find((u) => u.unit === source.unit)?.kWh ?? 1;

const CENTRAL: readonly HeatSourceKind[] = ["gas", "bottled_gas", "oil", "pellets", "wood", "district", "heat_pump"];

/** What each type can run on besides the electricity of the house. "solar" = only the solar panels. */
const SOURCES_BY_TYPE: Partial<Record<ApplianceType, readonly ApplianceSource[]>> = {
  heater: ["solar", ...CENTRAL],
  floor_heating: ["solar", ...CENTRAL],
  garage_heater: ["solar", ...CENTRAL],
  boiler: ["solar", ...CENTRAL],
  pool: ["solar", ...CENTRAL],
  ac: ["solar"],
  wood_stove: ["wood", "pellets"],
  gas_heater: ["bottled_gas", "gas"],
};

export const sourcesFor = (type: ApplianceType): readonly ApplianceSource[] => SOURCES_BY_TYPE[type] ?? [];

/** Stoves and gas heaters burn something; they have no electric version. */
export const burnsFuelOnly = (type: ApplianceType): boolean => type === "wood_stove" || type === "gas_heater";

export const hasElectricity = (house: Pick<House, "electricity">): boolean => house.electricity.grid || house.electricity.solar !== null;

/** The heat source of the house an appliance runs on, or undefined for electricity. */
export function sourceOf(appliance: Appliance, sources: readonly HeatSource[]): HeatSource | undefined {
  return sourcesFor(appliance.type).includes(appliance.source!) ? sources.find((s) => s.kind === appliance.source) : undefined;
}

/** A stove without its fuel: it stays cold. */
export const missesFuel = (a: Appliance, sources: readonly HeatSource[]): boolean => burnsFuelOnly(a.type) && !sourceOf(a, sources);

/** True when the appliance uses only what the solar panels (and their battery) give. */
export const solarOnly = (a: Appliance): boolean => a.source === "solar" && sourcesFor(a.type).includes("solar");

/** Electricity and fuel used per watt of the appliance's powerW. */
export function energyPerWatt(source: HeatSource | undefined): { electric: number; fuel: number } {
  if (!source) return { electric: 1, fuel: 0 };
  if (source.kind === "heat_pump") return { electric: 1 / source.efficiency, fuel: 0 };
  return { electric: 0, fuel: 1 / source.efficiency };
}

/** True when the appliance cannot work without electricity. */
export function needsElectricity(appliance: Appliance, sources: readonly HeatSource[]): boolean {
  if (isFurniture(appliance.type) || burnsFuelOnly(appliance.type)) return false;
  return energyPerWatt(sourceOf(appliance, sources)).electric > 0 && (appliance.powerW > 0 || appliance.standbyW > 0);
}

export const fuelCost = (kWh: number, source: HeatSource): number => (kWh / unitKWh(source)) * source.pricePerUnit;
