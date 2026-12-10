import {
  APPLIANCE_TYPES,
  COMPASS,
  DOOR_KINDS,
  FUEL_UNITS,
  GLASS_TYPES,
  HEAT_SOURCE_KINDS,
  INSULATION_LEVELS,
  SCHEMA_VERSION,
  PANEL_PLACES,
  SEASONS,
  SHADOWS,
  SHADOW_MAKERS,
  TREE_KINDS,
  SHADE_TYPES,
  timeRangeProblem,
  isValidTime,
  sourcesFor,
  surfaceCount,
  type ApplianceSource,
  type ApplianceType,
  type HeatSourceKind,
  type Project,
  type Room,
} from "../engine";

export type ValidationResult = { ok: true; project: Project } | { ok: false; errors: string[] };

/** Accepted temperatures in °C; also used as limits of the input fields. */
export const OUTDOOR_RANGE = { min: -60, max: 60 };
export const ROOM_RANGE = { min: 0, max: 40 };
export const SUNSHINE_RANGE = { min: 0, max: 24 };
/** Walls in metres. */
export const WALL_RANGE = { min: 0.5, max: 50 };
export const HEIGHT_RANGE = { min: 1, max: 15 };
export const LOW_WALL_RANGE = { min: 0, max: 5 };
export const POOL_RANGE = { min: 1, max: 50 };
export const POOL_DEPTH_RANGE = { min: 0.3, max: 5 };
export const WATER_RANGE = { min: 5, max: 42 };
export const SOLAR_RANGE = { min: 0, max: 200 };
export const BATTERY_RANGE = { min: 0, max: 500 };
export const FIRE_HOURS_RANGE = { min: 0.5, max: 24 };
export const FIRE_WOOD_RANGE = { min: 0, max: 500 };
export const COOL_RANGE = { min: 18, max: 32 };
export const SETBACK_RANGE = { min: 0, max: 10 };
export const TIMES_RANGE = { min: 0, max: 100 };
export const TREE_HEIGHT_RANGE = { min: 1, max: 40 };
export const TREE_WIDTH_RANGE = { min: 0.5, max: 25 };
export const BULBS_RANGE = { min: 1, max: 200 };
export const PEOPLE_RANGE = { min: 0, max: 50 };
export const EFFICIENCY_RANGE = { min: 0.1, max: 8 };

type Obj = Record<string, unknown>;

const isObject = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Checks that unknown data (an imported file, stored data) is a valid Project.
 * Returns every problem found, with a path such as "house.floors[0].rooms[1].areaM2".
 */
export function validateProject(data: unknown): ValidationResult {
  const errors: string[] = [];
  const fail = (path: string, message: string) => errors.push(`${path}: ${message}`);

  const text = (obj: Obj, key: string, path: string) => {
    if (typeof obj[key] !== "string" || (obj[key] as string).trim() === "") fail(`${path}.${key}`, "must be a non-empty text");
  };
  const number = (obj: Obj, key: string, path: string, opts: { min?: number; max?: number; above?: number; integer?: boolean } = {}) => {
    const value = obj[key];
    if (typeof value !== "number" || !Number.isFinite(value)) return fail(`${path}.${key}`, "must be a number");
    if (opts.integer && !Number.isInteger(value)) fail(`${path}.${key}`, "must be a whole number");
    if (opts.min !== undefined && value < opts.min) fail(`${path}.${key}`, `must be at least ${opts.min}`);
    if (opts.max !== undefined && value > opts.max) fail(`${path}.${key}`, `must be at most ${opts.max}`);
    if (opts.above !== undefined && value <= opts.above) fail(`${path}.${key}`, `must be greater than ${opts.above}`);
  };
  const list = (obj: Obj, key: string, path: string): unknown[] => {
    if (!Array.isArray(obj[key])) {
      fail(`${path}.${key}`, "must be a list");
      return [];
    }
    return obj[key] as unknown[];
  };

  const oneOf = (obj: Obj, key: string, path: string, allowed: readonly string[]) => {
    if (!allowed.includes(obj[key] as string)) fail(`${path}.${key}`, `must be one of ${allowed.join(", ")}`);
  };
  const bool = (obj: Obj, key: string, path: string) => {
    if (typeof obj[key] !== "boolean") fail(`${path}.${key}`, "must be true or false");
  };
  const schedule = (obj: Obj, path: string, key = "schedule") =>
    list(obj, key, path).forEach((range, s) => {
      const sp = `${path}.${key}[${s}]`;
      if (!isObject(range) || typeof range.start !== "string" || typeof range.end !== "string") {
        return fail(sp, 'must look like { "start": "HH:MM", "end": "HH:MM" }');
      }
      const problem = timeRangeProblem({ start: range.start, end: range.end });
      if (problem) fail(sp, problem);
    });

  if (!isObject(data)) return { ok: false, errors: ["the file does not contain a project object"] };

  if (typeof data.schemaVersion === "number" && data.schemaVersion > SCHEMA_VERSION) {
    return { ok: false, errors: ["it was made by a newer version of this app"] };
  }
  if (data.schemaVersion !== SCHEMA_VERSION) fail("schemaVersion", `must be ${SCHEMA_VERSION}`);

  const checkClimate = (climate: unknown, cp: string) => {
    if (!isObject(climate)) return fail(cp, "is missing");
    for (const key of ["coldestC", "warmestC", "groundC"]) number(climate, key, cp, OUTDOOR_RANGE);
    for (const key of ["warmFrom", "warmTo"]) {
      if (typeof climate[key] !== "string" || !isValidTime(climate[key] as string)) fail(`${cp}.${key}`, "must be a time HH:MM");
    }
    number(climate, "sunshineHours", cp, SUNSHINE_RANGE);
    oneOf(climate, "season", cp, SEASONS);
  };
  checkClimate(data.climate, "climate");

  const seasons = data.seasons;
  if (!isObject(seasons)) fail("seasons", "is missing");
  else {
    for (const [season, plan] of Object.entries(seasons)) {
      const pp = `seasons.${season}`;
      if (!SEASONS.includes(season as never)) fail(pp, "is not a season");
      else if (!isObject(plan)) fail(pp, "must be an object");
      else {
        checkClimate(plan.climate, `${pp}.climate`);
        if (isObject(plan.climate) && plan.climate.season !== season) fail(`${pp}.climate.season`, `must be ${season}`);
        for (const key of ["heating", "stoves", "airing", "outdoorPool"]) bool(plan, key, pp);
        oneOf(plan, "ac", pp, ["asSet", "heat", "cool", "off"]);
        number(plan, "coolToC", pp, COOL_RANGE);
      }
    }
  }

  if (!isObject(data.options)) fail("options", "is missing");
  else for (const key of ["sun", "people"]) bool(data.options, key, "options");

  const tariff = data.tariff;
  if (!isObject(tariff)) fail("tariff", "is missing");
  else {
    number(tariff, "pricePerKWh", "tariff", { min: 0 });
    if (tariff.currency !== "EUR") fail("tariff.currency", 'must be "EUR"');
  }

  const house = data.house;
  if (!isObject(house)) fail("house", "is missing");
  else {
    text(house, "id", "house");
    if (typeof house.name !== "string") fail("house.name", "must be a text");
    const ids = new Set<string>();
    const uniqueId = (obj: Obj, path: string) => {
      text(obj, "id", path);
      if (typeof obj.id === "string") {
        if (ids.has(obj.id)) fail(`${path}.id`, `"${obj.id}" is used twice`);
        ids.add(obj.id);
      }
    };

    oneOf(house, "topFaces", "house", COMPASS);
    const wallShadow = (shadow: unknown, path: string) => {
      if (!isObject(shadow)) return fail(path, "must be an object");
      oneOf(shadow, "when", path, SHADOWS);
      oneOf(shadow, "by", path, SHADOW_MAKERS);
    };
    const sides = list(house, "shadow", "house");
    if (sides.length !== 4) fail("house.shadow", "must have 4 entries");
    sides.forEach((s, i) => wallShadow(s, `house.shadow[${i}]`));
    const electricity = house.electricity;
    if (!isObject(electricity)) fail("house.electricity", "is missing");
    else {
      bool(electricity, "grid", "house.electricity");
      const solar = electricity.solar;
      if (isObject(solar)) {
        list(solar, "groups", "house.electricity.solar").forEach((group, g) => {
          const gp = `house.electricity.solar.groups[${g}]`;
          if (!isObject(group)) return fail(gp, "must be an object");
          uniqueId(group, gp);
          text(group, "name", gp);
          oneOf(group, "place", gp, PANEL_PLACES);
          number(group, "peakKW", gp, SOLAR_RANGE);
          oneOf(group, "faces", gp, COMPASS);
          number(group, "tiltDeg", gp, { min: 0, max: 90 });
          oneOf(group, "shadow", gp, SHADOWS);
          if (group.areaM2 !== null) number(group, "areaM2", gp, { min: 0 });
        });
        number(solar, "batteryKWh", "house.electricity.solar", BATTERY_RANGE);
        if (solar.sellPrice !== null) number(solar, "sellPrice", "house.electricity.solar", { min: 0 });
      } else if (solar !== null) fail("house.electricity.solar", "must be an object or null");
    }

    const smart = house.smartHeating;
    if (isObject(smart)) number(smart, "setbackC", "house.smartHeating", SETBACK_RANGE);
    else if (smart !== null) fail("house.smartHeating", "must be an object or null");

    const sources = new Set<unknown>();
    list(house, "heatSources", "house").forEach((source, s) => {
      const sp = `house.heatSources[${s}]`;
      if (!isObject(source)) return fail(sp, "must be an object");
      oneOf(source, "kind", sp, HEAT_SOURCE_KINDS);
      if (sources.has(source.kind)) fail(`${sp}.kind`, "is listed twice");
      sources.add(source.kind);
      number(source, "pricePerUnit", sp, { min: 0 });
      number(source, "efficiency", sp, EFFICIENCY_RANGE);
      const units = FUEL_UNITS[source.kind as HeatSourceKind] ?? [];
      oneOf(source, "unit", sp, units.length > 0 ? units.map((u) => u.unit) : [""]);
    });

    const appliance = (a: unknown, ap: string) => {
      if (!isObject(a)) return fail(ap, "must be an object");
      uniqueId(a, ap);
      text(a, "name", ap);
      oneOf(a, "type", ap, APPLIANCE_TYPES);
      number(a, "powerW", ap, { min: 0 });
      number(a, "standbyW", ap, { min: 0 });
      schedule(a, ap);
      if (a.thermostat !== undefined) bool(a, "thermostat", ap);
      if (a.acMode !== undefined) oneOf(a, "acMode", ap, ["cool", "heat"]);
      if (a.bulbs !== undefined) number(a, "bulbs", ap, { ...BULBS_RANGE, integer: true });
      if (a.heatShare !== undefined) number(a, "heatShare", ap, { min: 0, max: 1 });
      if (a.source !== undefined) {
        if (!sourcesFor(a.type as ApplianceType).includes(a.source as ApplianceSource)) fail(`${ap}.source`, "does not fit this appliance");
        else if (a.source !== "solar" && !sources.has(a.source)) fail(`${ap}.source`, "is not a heat source of this house");
      }
      if (a.use !== undefined) {
        if (!isObject(a.use)) fail(`${ap}.use`, "must be an object");
        else {
          number(a.use, "times", `${ap}.use`, { ...TIMES_RANGE, integer: true });
          number(a.use, "minutes", `${ap}.use`, { min: 0, max: 1440 });
        }
      }
      if (a.place !== undefined) {
        if (!isObject(a.place)) fail(`${ap}.place`, "must be an object");
        else for (const key of ["x", "y", "turnDeg"]) number(a.place, key, `${ap}.place`);
      }
      if (a.type === "wood_stove") {
        if (!isObject(a.fire)) return fail(`${ap}.fire`, "is missing");
        if (typeof a.fire.start !== "string" || !isValidTime(a.fire.start)) fail(`${ap}.fire.start`, "must be a time HH:MM");
        number(a.fire, "hours", `${ap}.fire`, FIRE_HOURS_RANGE);
        number(a.fire, "woodKg", `${ap}.fire`, FIRE_WOOD_RANGE);
        number(a.fire, "daysPerWeek", `${ap}.fire`, { min: 0, max: 7, integer: true });
      }
      if (a.type !== "pool") return;
      if (!isObject(a.pool)) return fail(`${ap}.pool`, "is missing");
      number(a.pool, "lengthM", `${ap}.pool`, POOL_RANGE);
      number(a.pool, "widthM", `${ap}.pool`, POOL_RANGE);
      number(a.pool, "depthM", `${ap}.pool`, POOL_DEPTH_RANGE);
      number(a.pool, "waterC", `${ap}.pool`, WATER_RANGE);
      number(a.pool, "pumpW", `${ap}.pool`, { min: 0 });
      bool(a.pool, "cover", `${ap}.pool`);
      schedule(a.pool, `${ap}.pool`, "swimming");
    };
    list(house, "garden", "house").forEach((a, i) => appliance(a, `house.garden[${i}]`));

    list(house, "floors", "house").forEach((floor, f) => {
      const fp = `house.floors[${f}]`;
      if (!isObject(floor)) return fail(fp, "must be an object");
      uniqueId(floor, fp);
      text(floor, "name", fp);
      number(floor, "level", fp, { integer: true });

      list(floor, "rooms", fp).forEach((room, r) => {
        const rp = `${fp}.rooms[${r}]`;
        if (!isObject(room)) return fail(rp, "must be an object");
        uniqueId(room, rp);
        text(room, "name", rp);
        // Houses from older versions can have rooms outside the limits of the input fields.
        number(room, "lengthM", rp, { above: 0 });
        number(room, "widthM", rp, { above: 0 });
        number(room, "ceilingHeightM", rp, { above: 0 });
        oneOf(room, "insulation", rp, INSULATION_LEVELS);
        if (room.roof !== null) {
          if (!isObject(room.roof)) fail(`${rp}.roof`, "must be an object or null");
          else number(room.roof, "lowWallM", `${rp}.roof`, { min: 0 });
        }
        const shape = room.shape;
        if (!isObject(shape)) fail(`${rp}.shape`, "is missing");
        else {
          oneOf(shape, "kind", `${rp}.shape`, ["rect", "L", "oval"]);
          if (shape.kind === "L") {
            number(shape, "corner", `${rp}.shape`, { min: 0, max: 3, integer: true });
            number(shape, "cutLengthM", `${rp}.shape`, { above: 0 });
            number(shape, "cutWidthM", `${rp}.shape`, { above: 0 });
          }
        }
        list(room, "trees", rp).forEach((tree, t) => {
          const tp = `${rp}.trees[${t}]`;
          if (!isObject(tree)) return fail(tp, "must be an object");
          uniqueId(tree, tp);
          oneOf(tree, "kind", tp, TREE_KINDS);
          for (const key of ["x", "y"]) number(tree, key, tp);
          number(tree, "heightM", tp, TREE_HEIGHT_RANGE);
          number(tree, "widthM", tp, TREE_WIDTH_RANGE);
        });
        const walls = list(room, "walls", rp);
        if (Array.isArray(room.walls) && isObject(shape) && walls.length !== surfaceCount(room as unknown as Room)) {
          fail(`${rp}.walls`, `must have ${surfaceCount(room as unknown as Room)} entries for this shape`);
        }
        walls.forEach((wall, w) => {
          const wp = `${rp}.walls[${w}]`;
          if (!isObject(wall)) return fail(wp, "must be an object");
          bool(wall, "outside", wp);
          if (wall.shadow !== undefined) wallShadow(wall.shadow, `${wp}.shadow`);
          list(wall, "windows", wp).forEach((window, n) => {
            const np = `${wp}.windows[${n}]`;
            if (!isObject(window)) return fail(np, "must be an object");
            uniqueId(window, np);
            number(window, "widthCm", np, { above: 0 });
            number(window, "heightCm", np, { above: 0 });
            number(window, "fromLeftCm", np, { min: 0 });
            number(window, "sillCm", np, { min: 0 });
            oneOf(window, "glass", np, GLASS_TYPES);
            oneOf(window, "shade", np, SHADE_TYPES);
          });
          list(wall, "doors", wp).forEach((door, n) => {
            const np = `${wp}.doors[${n}]`;
            if (!isObject(door)) return fail(np, "must be an object");
            uniqueId(door, np);
            oneOf(door, "kind", np, DOOR_KINDS);
            number(door, "widthCm", np, { above: 0 });
            number(door, "heightCm", np, { above: 0 });
            number(door, "fromLeftCm", np, { min: 0 });
            if (door.leadsTo !== undefined) text(door, "leadsTo", np);
            if (door.open !== undefined) bool(door, "open", np);
          });
        });
        if (!isObject(room.people)) fail(`${rp}.people`, "is missing");
        else {
          number(room.people, "adults", `${rp}.people`, { ...PEOPLE_RANGE, integer: true });
          number(room.people, "children", `${rp}.people`, { ...PEOPLE_RANGE, integer: true });
          schedule(room.people, `${rp}.people`);
        }
        number(room, "targetTempC", rp, ROOM_RANGE);

        list(room, "appliances", rp).forEach((a, i) => appliance(a, `${rp}.appliances[${i}]`));
      });
    });
  }

  return errors.length > 0 ? { ok: false, errors } : { ok: true, project: data as unknown as Project };
}
