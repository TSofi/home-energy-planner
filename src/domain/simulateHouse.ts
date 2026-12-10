import { simulateDay, type DayResult, type Project } from "../engine";
import { placeEffects } from "./placeEffects";

/** The day as the app shows it: with everything that depends on where objects stand. */
export const simulateHouse = (project: Project): DayResult => simulateDay(project, { places: placeEffects(project) });
