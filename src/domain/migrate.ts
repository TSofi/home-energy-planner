import type { Climate, InsulationLevel } from "../engine";

/** Starting values where the user has not entered anything yet. */
export const DEFAULT_CLIMATE: Climate = { coldestC: 0, warmestC: 8, groundC: 10 };
export const DEFAULT_ROOM_HEAT: { insulation: InsulationLevel; outsideWalls: number; targetTempC: number } = {
  insulation: "medium",
  outsideWalls: 2,
  targetTempC: 21,
};

type Obj = Record<string, unknown>;
const isObject = (value: unknown): value is Obj => typeof value === "object" && value !== null && !Array.isArray(value);
const mapList = (value: unknown, fn: (item: Obj) => Obj) =>
  Array.isArray(value) ? value.map((item) => (isObject(item) ? fn(item) : item)) : value;

/**
 * Version 1 had no heat model. Rooms get the default heat values. Appliances are
 * left alone: without `thermostat` they keep running exactly by their schedule,
 * so an old house shows the same energy and cost as before.
 */
function v1ToV2(project: Obj): Obj {
  const house = project.house;
  return {
    ...project,
    schemaVersion: 2,
    climate: { ...DEFAULT_CLIMATE },
    house: isObject(house)
      ? {
          ...house,
          floors: mapList(house.floors, (floor) => ({
            ...floor,
            rooms: mapList(floor.rooms, (room) => ({ ...DEFAULT_ROOM_HEAT, ...room })),
          })),
        }
      : house,
  };
}

/** One step per old version. A new version adds one line here. */
const STEPS: Record<number, (project: Obj) => Obj> = {
  1: v1ToV2,
};

/**
 * Brings saved or imported data from any older version to the current one.
 * Does not check the data: run validateProject on the result.
 */
export function migrateProject(data: unknown): unknown {
  let current = data;
  while (isObject(current) && typeof current.schemaVersion === "number" && Object.hasOwn(STEPS, current.schemaVersion)) {
    current = STEPS[current.schemaVersion](current);
  }
  return current;
}
