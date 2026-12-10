import { scheduleMask, type TimeRange } from "../engine";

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

/** "HH:MM" for a number of minutes, kept within a day. */
const clock = (minutes: number) => {
  const m = Math.max(0, Math.min(1439, Math.round(minutes)));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/**
 * Version 4 added doors, room shapes, roofs, solar panels, houses without
 * electricity, the garden and "times per day". Old houses get the plain variant
 * of each, which gives the same results. Every room gets a door to its neighbour
 * where there is one; doors between rooms do not change the calculation.
 */
function v3ToV4(project: Obj): Obj {
  let climate = project.climate;
  if (isObject(climate)) {
    const { warmHours, ...rest } = climate;
    const half = (isNumber(warmHours) ? Math.max(0, Math.min(16, warmHours)) : 0) * 30;
    climate = { ...rest, warmFrom: clock(15 * 60 - half), warmTo: clock(15 * 60 + half) };
  }
  return {
    ...project,
    schemaVersion: 4,
    climate,
    house: isObject(project.house)
      ? { electricity: { grid: true, solar: null }, garden: [], ...mapRooms(project.house, roomV3ToV4) }
      : project.house,
  };
}

function roomV3ToV4(room: Obj): Obj {
  let needsDoor = true;
  const walls = Array.isArray(room.walls)
    ? room.walls.map((wall: unknown, i) => {
        if (!isObject(wall)) return wall;
        const length = i % 2 === 0 ? room.lengthM : room.widthM;
        const height = room.ceilingHeightM;
        if (!needsDoor || wall.outside !== false || !isNumber(length) || !isNumber(height) || length < 1) return { ...wall, doors: [] };
        needsDoor = false;
        const heightCm = Math.min(200, Math.floor(height * 100));
        const door = { id: `${String(room.id)}-door`, kind: "inside", widthCm: 80, heightCm, fromLeftCm: Math.min(20, Math.floor(length * 100) - 80) };
        return { ...wall, doors: [door] };
      })
    : room.walls;
  return { shape: { kind: "rect" }, roof: null, ...room, walls, appliances: mapList(room.appliances, kettleV3ToV4) };
}

/** A kettle is now described by how often it is used; the total time stays the same. */
function kettleV3ToV4(appliance: Obj): Obj {
  if (appliance.type !== "kettle" || !Array.isArray(appliance.schedule) || appliance.schedule.length === 0) return appliance;
  const ranges = appliance.schedule as TimeRange[];
  try {
    const minutes = scheduleMask(ranges).reduce((sum, on) => sum + on, 0);
    return minutes > 0 ? { ...appliance, use: { times: ranges.length, minutes: minutes / ranges.length } } : appliance;
  } catch {
    return appliance; // The validation reports the broken time.
  }
}

/**
 * Version 5 describes wood stoves by the kilos of wood instead of watts. The
 * amount is chosen so that the fire gives the same power at the same time; it is
 * lit every day as before. Solar power was not sold before.
 */
function v4ToV5(project: Obj): Obj {
  const house = project.house;
  if (!isObject(house)) return { ...project, schemaVersion: 5 };
  const sources = Array.isArray(house.heatSources) ? house.heatSources.filter(isObject) : [];
  const stove = (a: Obj): Obj => {
    if (a.type !== "wood_stove") return a;
    let start = "17:00";
    let minutes = 0;
    try {
      const ranges = a.schedule as TimeRange[];
      minutes = scheduleMask(ranges).reduce((sum, on) => sum + on, 0);
      if (ranges.length > 0) start = ranges[0].start;
    } catch {
      return a; // The validation reports the broken time.
    }
    const source = sources.find((s) => s.kind === a.source);
    const perKg = (a.source === "pellets" ? 4.8 : 4.1) * (isNumber(source?.efficiency) ? source.efficiency : 0.7);
    const hours = Math.max(0.5, minutes / 60);
    const woodKg = isNumber(a.powerW) ? Math.min(500, Math.round((a.powerW / 1000) * (hours / perKg) * 10) / 10) : 6;
    const { thermostat: _, ...rest } = a;
    return { ...rest, powerW: 0, standbyW: 0, schedule: [], fire: { start, hours, woodKg, daysPerWeek: minutes > 0 ? 7 : 0 } };
  };
  const electricity = isObject(house.electricity) && isObject(house.electricity.solar)
    ? { ...house.electricity, solar: { sellPrice: null, ...house.electricity.solar } }
    : house.electricity;
  return {
    ...project,
    schemaVersion: 5,
    house: { ...mapRooms(house, (room) => ({ ...room, appliances: mapList(room.appliances, stove) })), electricity },
  };
}

/** Version 6 added smart heating control and doors that lead to a certain room. Both are off in old houses. */
const v5ToV6 = (project: Obj): Obj => ({
  ...project,
  schemaVersion: 6,
  house: isObject(project.house) ? { smartHeating: null, ...project.house } : project.house,
});

/** Version 7 allows panels in several places, and added a plan for every season. Old houses have none, so nothing changes. */
function v6ToV7(project: Obj): Obj {
  const house = project.house;
  const electricity = isObject(house) ? house.electricity : undefined;
  const solar = isObject(electricity) ? electricity.solar : undefined;
  const next = { ...project, schemaVersion: 7, seasons: {} };
  if (!isObject(house) || !isObject(electricity) || !isObject(solar)) return next;
  const { peakKW, faces, tiltDeg, ...rest } = solar;
  const group = { id: "panels-1", place: "roof", name: "Roof", peakKW, faces, tiltDeg, shadow: "none", areaM2: null };
  return { ...next, house: { ...house, electricity: { ...electricity, solar: { ...rest, groups: [group] } } } };
}

/** Version 8 added the shadow of trees on the walls. Old houses have none. */
const v7ToV8 = (project: Obj): Obj => ({
  ...project,
  schemaVersion: 8,
  house: isObject(project.house) ? { shadow: { sides: ["none", "none", "none", "none"], bareInWinter: true }, ...project.house } : project.house,
});

/** Version 9 says what makes the shadow, and has single trees outside a room. The results stay the same. */
function v8ToV9(project: Obj): Obj {
  const house = project.house;
  if (!isObject(house)) return { ...project, schemaVersion: 9 };
  const shadow = isObject(house.shadow) ? house.shadow : {};
  const by = shadow.bareInWinter === false ? "evergreen" : "leafy";
  const wall = (w: Obj): Obj => (w.shadow === undefined ? w : { ...w, shadow: { when: w.shadow, by } });
  return {
    ...project,
    schemaVersion: 9,
    house: {
      ...mapRooms(house, (room) => ({ trees: [], ...room, walls: mapList(room.walls, wall) })),
      shadow: Array.isArray(shadow.sides) ? shadow.sides.map((when: unknown) => ({ when, by })) : house.shadow,
    },
  };
}

/** One step per old version. A new version adds one line here. */
const STEPS: Record<number, (project: Obj) => Obj> = {
  1: v1ToV2,
  2: v2ToV3,
  3: v3ToV4,
  4: v4ToV5,
  5: v5ToV6,
  6: v6ToV7,
  7: v7ToV8,
  8: v8ToV9,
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
