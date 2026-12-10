import { isClimateAppliance, isCooling, type Climate, type Project, type Season, type SeasonPlan } from "../engine";
import { usualWarmTimes } from "./defaults";
import { allRooms } from "./heating";

/** A normal day in Central Europe for each season. */
const USUAL: Record<Season, Omit<Climate, "season" | "warmFrom" | "warmTo">> = {
  winter: { coldestC: -2, warmestC: 6, sunshineHours: 3, groundC: 8 },
  spring: { coldestC: 6, warmestC: 16, sunshineHours: 6, groundC: 10 },
  summer: { coldestC: 15, warmestC: 27, sunshineHours: 10, groundC: 14 },
};

export const usualClimate = (season: Season): Climate => {
  const climate = { ...USUAL[season], season };
  return { ...climate, ...usualWarmTimes(climate) };
};

/** Weather of a season with temperatures that were entered while another one was shown. */
export const withTemperatures = (season: Season, { coldestC, warmestC }: Pick<Climate, "coldestC" | "warmestC">): Climate => {
  const climate = { ...USUAL[season], season, coldestC, warmestC };
  return { ...climate, ...usualWarmTimes(climate) };
};

/** Pleasant temperature in a warm season. */
const PLEASANT_C = 24;

/** A season in which nothing about the use of the house changes: only the weather is different. */
export const plainPlan = (climate: Climate): SeasonPlan => ({
  climate,
  heating: true,
  stoves: true,
  ac: "asSet",
  coolToC: PLEASANT_C,
  airing: false,
  outdoorPool: true,
});

/** How most people use a house like this one in a season. The user is asked before it is used. */
export function suggestedPlan(project: Project, season: Season, climate: Climate = usualClimate(season)): SeasonPlan {
  const machines = allRooms(project).flatMap((r) => r.appliances).filter((a) => a.type === "ac");
  const otherHeat = allRooms(project).every((r) => r.appliances.every((a) => a.type !== "ac") || r.appliances.some((a) => isClimateAppliance(a.type) && a.type !== "ac"));
  switch (season) {
    case "summer":
      return { climate, heating: false, stoves: false, ac: machines.length > 0 ? "cool" : "asSet", coolToC: PLEASANT_C, airing: true, outdoorPool: true };
    case "spring":
    case "winter":
      return {
        climate,
        heating: true,
        stoves: true,
        // Machines that only cool have nothing to do; where they are the only heating they heat.
        ac: machines.some(isCooling) ? (otherHeat ? "off" : "heat") : "asSet",
        coolToC: PLEASANT_C,
        airing: season === "spring",
        outdoorPool: false,
      };
  }
}

/** The season the entered temperatures belong to. */
export function seasonOf({ coldestC, warmestC }: Pick<Climate, "coldestC" | "warmestC">): Season {
  const mean = (coldestC + warmestC) / 2;
  return mean >= 16 ? "summer" : mean <= 5 ? "winter" : "spring";
}

/**
 * The project in another season. The weather and the plan of the season that was
 * shown are kept, so going back brings back exactly the same house.
 *
 * `weatherMoves`: the entered weather belongs to the new season, so the one that
 * was shown gets its former (or the usual) weather back.
 */
export function inSeason(
  project: Project,
  season: Season,
  plan: SeasonPlan = project.seasons[season] ?? suggestedPlan(project, season),
  weatherMoves = false,
): Project {
  const shown = project.climate.season;
  const climate = weatherMoves && season !== shown ? (project.seasons[shown]?.climate ?? usualClimate(shown)) : project.climate;
  const kept = { ...project.seasons, [shown]: { ...(project.seasons[shown] ?? plainPlan(climate)), climate } };
  return { ...project, climate: plan.climate, seasons: { ...kept, [season]: plan } };
}
