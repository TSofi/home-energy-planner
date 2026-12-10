import { APPLIANCE_TYPES, INSULATION_LEVELS, SCHEMA_VERSION, timeRangeProblem, type Project } from "../engine";

export type ValidationResult = { ok: true; project: Project } | { ok: false; errors: string[] };

/** Accepted temperatures in °C; also used as limits of the input fields. */
export const OUTDOOR_RANGE = { min: -60, max: 60 };
export const ROOM_RANGE = { min: 0, max: 40 };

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

  if (!isObject(data)) return { ok: false, errors: ["the file does not contain a project object"] };

  if (typeof data.schemaVersion === "number" && data.schemaVersion > SCHEMA_VERSION) {
    return { ok: false, errors: ["it was made by a newer version of this app"] };
  }
  if (data.schemaVersion !== SCHEMA_VERSION) fail("schemaVersion", `must be ${SCHEMA_VERSION}`);

  const climate = data.climate;
  if (!isObject(climate)) fail("climate", "is missing");
  else for (const key of ["coldestC", "warmestC", "groundC"]) number(climate, key, "climate", OUTDOOR_RANGE);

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
        number(room, "areaM2", rp, { above: 0 });
        number(room, "ceilingHeightM", rp, { above: 0 });
        if (!INSULATION_LEVELS.includes(room.insulation as never)) fail(`${rp}.insulation`, `must be one of ${INSULATION_LEVELS.join(", ")}`);
        number(room, "outsideWalls", rp, { min: 0, max: 4, integer: true });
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

          list(appliance, "schedule", ap).forEach((range, s) => {
            const sp = `${ap}.schedule[${s}]`;
            if (!isObject(range) || typeof range.start !== "string" || typeof range.end !== "string") {
              return fail(sp, 'must look like { "start": "HH:MM", "end": "HH:MM" }');
            }
            const problem = timeRangeProblem({ start: range.start, end: range.end });
            if (problem) fail(sp, problem);
          });
        });
      });
    });
  }

  return errors.length > 0 ? { ok: false, errors } : { ok: true, project: data as unknown as Project };
}
