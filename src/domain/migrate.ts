type Obj = Record<string, unknown>;
const isObject = (value: unknown): value is Obj => typeof value === "object" && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const mapList = (value: unknown, fn: (item: Obj) => Obj) =>
  Array.isArray(value) ? value.map((item) => (isObject(item) ? fn(item) : item)) : value;

const mapRooms = (house: Obj, fn: (room: Obj, floor: Obj) => Obj): Obj => ({
  ...house,
  floors: mapList(house.floors, (floor) => ({ ...floor, rooms: mapList(floor.rooms, (room) => fn(room, floor)) })),
});

// Every step is written with fixed values instead of today's defaults, so old
// files keep giving the same result when the defaults change later.

/**
 * Version 1 had no heat model. Rooms get average heat values. Appliances are
 * left alone: without `thermostat` they keep running exactly by their schedule,
 * so an old house shows the same energy and cost as before.
 */
function v1ToV2(project: Obj): Obj {
  return {
    ...project,
    schemaVersion: 2,
    climate: { coldestC: 0, warmestC: 8, groundC: 10 },
    house: isObject(project.house)
      ? mapRooms(project.house, (room) => ({ insulation: "medium", outsideWalls: 2, targetTempC: 21, ...room }))
      : project.house,
  };
}

/** Version 2 chose the glass by insulation level. */
const V2_GLASS: Record<string, string> = { low: "double_old", medium: "double", high: "triple" };

/**
 * Version 2 had square rooms described by their area, and took 20% of every
 * outside wall as window. The same room is now written out with real walls and
 * windows. Sunshine stays off, so the results do not change by themselves.
 */
function v2ToV3(project: Obj): Obj {
  const climate = isObject(project.climate) ? project.climate : {};
  const warmest = isNumber(climate.warmestC) ? climate.warmestC : 8;
  return {
    ...project,
    schemaVersion: 3,
    options: { sun: false, people: true },
    climate: isObject(project.climate)
      ? { warmHours: 0, sunshineHours: 5, season: warmest >= 22 ? "summer" : warmest >= 12 ? "spring" : "winter", ...climate }
      : project.climate,
    house: isObject(project.house) ? { topFaces: "N", heatSources: [], ...mapRooms(project.house, roomV2ToV3) } : project.house,
  };
}

function roomV2ToV3(room: Obj, floor: Obj): Obj {
  const { areaM2, outsideWalls, ...rest } = room;
  if (!isNumber(areaM2) || !isNumber(outsideWalls) || !isNumber(room.ceilingHeightM)) return room;
  const side = Math.sqrt(areaM2);
  const lengthM = Math.round(side * 100) / 100 || side;
  const widthM = areaM2 / lengthM;
  const height = room.ceilingHeightM;
  const basement = isNumber(floor.level) && floor.level < 0;
  const walls = [lengthM, widthM, lengthM, widthM].map((length, i) => {
    const outside = i < outsideWalls;
    if (!outside || basement) return { outside, windows: [] };
    // 40% of the length times 50% of the height = 20% of the wall.
    const widthCm = Math.round(length * 40);
    const window = {
      id: `${String(room.id)}-window-${i + 1}`,
      widthCm,
      heightCm: Math.round(height * 50),
      fromLeftCm: Math.round(length * 30),
      sillCm: Math.round(height * 35),
      glass: V2_GLASS[String(room.insulation)] ?? "double",
      shade: "none",
    };
    return { outside, windows: [window] };
  });
  return { ...rest, lengthM, widthM, walls, people: { adults: 0, children: 0, schedule: [{ start: "17:00", end: "22:00" }] } };
}

/** One step per old version. A new version adds one line here. */
const STEPS: Record<number, (project: Obj) => Obj> = {
  1: v1ToV2,
  2: v2ToV3,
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
