import { SEASONS, type Project, type Season } from "../engine";
import { isComfortable } from "./comfort";
import { inSeason } from "./seasons";
import { simulateHouse } from "./simulateHouse";

/** The house in one season, in a few numbers. */
export interface SeasonResult {
  season: Season;
  coldestC: number;
  warmestC: number;
  comfortable: number;
  rooms: number;
  monthlyCost: number;
  /** The user has not been asked about this season yet. */
  suggested: boolean;
}

export function compareSeasons(project: Project): SeasonResult[] {
  return SEASONS.map((season) => {
    const shown = season === project.climate.season;
    const there = shown ? project : inSeason(project, season);
    const result = simulateHouse(there);
    return {
      season,
      coldestC: there.climate.coldestC,
      warmestC: there.climate.warmestC,
      comfortable: result.rooms.filter(isComfortable).length,
      rooms: result.rooms.length,
      monthlyCost: result.monthlyCost,
      suggested: !shown && !project.seasons[season],
    };
  });
}
