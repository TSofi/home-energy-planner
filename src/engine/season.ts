import { isClimateAppliance } from "./applianceHeat";
import type { Appliance, House, Project, SeasonPlan } from "./types";

/** The plan of the season that is shown; undefined = the house is used exactly as its rooms say. */
export const currentPlan = (project: Project): SeasonPlan | undefined => project.seasons[project.climate.season];

/** Without heating in the season people still want at least this, in °C. */
export const SUMMER_LOW_C = 18;

const off = (a: Appliance): Appliance => ({ ...a, powerW: 0, standbyW: 0, schedule: [], use: undefined });

/**
 * The house as it is used in a season: heaters, stoves, air conditioners and the
 * outdoor pool are switched by the plan, everything else stays as it is.
 */
export function withSeason(house: House, plan: SeasonPlan | undefined): House {
  if (!plan) return house;
  const change = (a: Appliance): Appliance => {
    if (a.type === "wood_stove") return plan.stoves || !a.fire ? a : { ...a, fire: { ...a.fire, daysPerWeek: 0 } };
    if (a.type === "ac") {
      if (plan.ac === "asSet") return a;
      return plan.ac === "off" ? off(a) : { ...a, acMode: plan.ac, thermostat: true };
    }
    return isClimateAppliance(a.type) && !plan.heating ? off(a) : a;
  };
  const outside = (a: Appliance): Appliance => (a.type === "pool" && !plan.outdoorPool ? { ...off(a), pool: a.pool && { ...a.pool, pumpW: 0 } } : a);
  return {
    ...house,
    floors: house.floors.map((f) => ({ ...f, rooms: f.rooms.map((r) => ({ ...r, appliances: r.appliances.map(change) })) })),
    garden: house.garden.map(outside),
  };
}
