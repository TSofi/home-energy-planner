import type { Appliance, ApplianceType } from "./types";

/** Heat an air conditioner moves per unit of electricity, heating or cooling. */
export const AC_HEAT_PER_WATT = 3;

/**
 * Share of the electricity of ordinary appliances that ends up as heat in the
 * room. Hot water mostly leaves through the drain.
 */
const WASTE_HEAT_SHARE: Partial<Record<ApplianceType, number>> = {
  lighting: 1,
  tv: 1,
  computer: 1,
  console: 1,
  fridge: 1,
  stove: 0.8,
  oven: 0.9,
  air_fryer: 0.9,
  toaster: 0.9,
  microwave: 0.7,
  mixer: 1,
  coffee: 0.5,
  kettle: 0.5,
  dishwasher: 0.5,
  washing_machine: 0.3,
  dryer: 0.5,
  hair_dryer: 1,
  boiler: 0.1,
};

/** Heat one person gives to the room air and walls, in watts (sitting adult, playing child). */
export const ADULT_HEAT_W = 80;
export const CHILD_HEAT_W = 60;

const CLIMATE_TYPES: readonly ApplianceType[] = ["heater", "garage_heater", "wood_stove", "gas_heater", "floor_heating", "ac"];
const FURNITURE_TYPES: readonly ApplianceType[] = ["island", "table", "sofa", "bed", "cupboard"];

/** Appliances whose job is to change the room temperature. */
export const isClimateAppliance = (type: ApplianceType): boolean => CLIMATE_TYPES.includes(type);

/** Things that use no energy and are only drawn in the room. */
export const isFurniture = (type: ApplianceType): boolean => FURNITURE_TYPES.includes(type);

export const isCooling = (a: Appliance): boolean => a.type === "ac" && a.acMode !== "heat";

/** True when a temperature decides how much the appliance runs. */
export const hasThermostat = (a: Appliance): boolean => (isClimateAppliance(a.type) && a.thermostat === true) || a.type === "pool";

/** Heat put into the room per watt of powerW; negative when cooling. */
export function heatPerWatt(a: Appliance): number {
  if (a.type === "ac") return isCooling(a) ? -AC_HEAT_PER_WATT : AC_HEAT_PER_WATT;
  if (isClimateAppliance(a.type)) return 1;
  if (a.type === "other") return a.heatShare ?? 0;
  return WASTE_HEAT_SHARE[a.type] ?? 0;
}
