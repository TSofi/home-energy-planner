import type { Appliance, ApplianceType } from "./types";

/** Heat an air conditioner moves per unit of electricity, heating or cooling. */
export const AC_HEAT_PER_WATT = 3;

/**
 * Share of the electricity of ordinary appliances that ends up as heat in the
 * room. Hot water mostly leaves through the drain. "other" can be anything (a
 * pump, a car charger), so it is left out rather than guessed.
 */
const WASTE_HEAT_SHARE: Partial<Record<ApplianceType, number>> = {
  lighting: 1,
  tv: 1,
  fridge: 1,
  stove: 0.8,
  kettle: 0.5,
  washing_machine: 0.3,
  boiler: 0.1,
};

/** Heat one person gives to the room air and walls, in watts (sitting adult, playing child). */
export const ADULT_HEAT_W = 80;
export const CHILD_HEAT_W = 60;

/** Appliances whose job is to change the room temperature. */
export function isClimateAppliance(type: ApplianceType): boolean {
  return type === "heater" || type === "garage_heater" || type === "wood_stove" || type === "floor_heating" || type === "ac";
}

export const isCooling = (a: Appliance): boolean => a.type === "ac" && a.acMode !== "heat";

/** True when the room temperature decides how much the appliance runs. */
export const hasThermostat = (a: Appliance): boolean => isClimateAppliance(a.type) && a.thermostat === true;

/** Heat put into the room per watt of powerW; negative when cooling. */
export function heatPerWatt(a: Appliance): number {
  if (a.type === "ac") return isCooling(a) ? -AC_HEAT_PER_WATT : AC_HEAT_PER_WATT;
  if (isClimateAppliance(a.type)) return 1;
  return WASTE_HEAT_SHARE[a.type] ?? 0;
}
