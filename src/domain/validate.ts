import {
  APPLIANCE_TYPES,
  COMPASS,
  FUEL_UNITS,
  GLASS_TYPES,
  HEAT_SOURCE_KINDS,
  INSULATION_LEVELS,
  MAX_WARM_HOURS,
  SCHEMA_VERSION,
  SEASONS,
  SHADE_TYPES,
  timeRangeProblem,
  type HeatSourceKind,
  type Project,
} from "../engine";

export type ValidationResult = { ok: true; project: Project } | { ok: false; errors: string[] };

/** Accepted temperatures in °C; also used as limits of the input fields. */
export const OUTDOOR_RANGE = { min: -60, max: 60 };
export const ROOM_RANGE = { min: 0, max: 40 };
export const WARM_HOURS_RANGE = { min: 0, max: MAX_WARM_HOURS };
export const SUNSHINE_RANGE = { min: 0, max: 24 };
/** Walls in metres. */
export const WALL_RANGE = { min: 0.5, max: 50 };
export const HEIGHT_RANGE = { min: 1, max: 15 };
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
  const schedule = (obj: Obj, path: string) =>
    list(obj, "schedule", path).forEach((range, s) => {
      const sp = `${path}.schedule[${s}]`;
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

  const climate = data.climate;
  if (!isObject(climate)) fail("climate", "is missing");
  else {
    for (const key of ["coldestC", "warmestC", "groundC"]) number(climate, key, "climate", OUTDOOR_RANGE);
    number(climate, "warmHours", "climate", WARM_HOURS_RANGE);
    number(climate, "sunshineHours", "climate", SUNSHINE_RANGE);
    oneOf(climate, "season", "climate", SEASONS);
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
        const walls = list(room, "walls", rp);
        if (Array.isArray(room.walls) && walls.length !== 4) fail(`${rp}.walls`, "must have four walls");
        walls.forEach((wall, w) => {
          const wp = `${rp}.walls[${w}]`;
          if (!isObject(wall)) return fail(wp, "must be an object");
          bool(wall, "outside", wp);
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
        });
        if (!isObject(room.people)) fail(`${rp}.people`, "is missing");
        else {
          number(room.people, "adults", `${rp}.people`, { ...PEOPLE_RANGE, integer: true });
          number(room.people, "children", `${rp}.people`, { ...PEOPLE_RANGE, integer: true });
          schedule(room.people, `${rp}.people`);
        }
        number(room, "targetTempC", rp, ROOM_RANGE);

        list(room, "appliances", rp).forEach((appliance, i) => {
          const ap = `${rp}.appliances[${i}]`;
          if (!isObject(appliance)) return fail(ap, "must be an object");
          uniqueId(appliance, ap);
          text(appliance, "name", ap);
          if (!APPLIANCE_TYPES.includes(appliance.type as never)) fail(`${ap}.type`, `must be one of ${APPLIANCE_TYPES.join(", ")}`);
          number(appliance, "powerW", ap, { min: 0 });
          number(appliance, "standbyW", ap, { min: 0 });
          if (appliance.thermostat !== undefined && typeof appliance.thermostat !== "boolean") fail(`${ap}.thermostat`, "must be true or false");
          if (appliance.acMode !== undefined && appliance.acMode !== "cool" && appliance.acMode !== "heat") {
            fail(`${ap}.acMode`, "must be cool or heat");
          }

          if (appliance.source !== undefined && !sources.has(appliance.source)) fail(`${ap}.source`, "is not a heat source of this house");
          schedule(appliance, ap);
        });
      });
    });
  }

  return errors.length > 0 ? { ok: false, errors } : { ok: true, project: data as unknown as Project };
}
