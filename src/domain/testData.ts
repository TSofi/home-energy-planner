import { isClimateAppliance, heatDemandW, type Appliance, type ApplianceType, type Climate, type Floor, type InsulationLevel, type Project, type Room } from "../engine";
import { newAppliance, newFloor, newProject, newRoom } from "./factories";

/** Synthetic data for trying the app out quickly. Used by the admin panel only. */

export const SEASONS = ["winter", "spring", "summer"] as const;
export type Season = (typeof SEASONS)[number];

/** Repeatable random numbers (mulberry32): the same seed always gives the same data. */
function randomFrom(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    chance: (p: number) => next() < p,
    whole: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T,>(items: readonly T[]): T => items[Math.floor(next() * items.length)],
  };
}
type Random = ReturnType<typeof randomFrom>;

function climateFor(season: Season, random: Random): Climate {
  const [coldest, swing, groundC] = {
    winter: [random.whole(-15, -3), random.whole(3, 8), 8],
    spring: [random.whole(2, 8), random.whole(6, 12), 10],
    summer: [random.whole(16, 22), random.whole(8, 14), 14],
  }[season];
  return { coldestC: coldest, warmestC: coldest + swing, groundC };
}

type RoomKind = "garage" | "bathroom" | "bedroom" | "living";
function kindOf(room: Room): RoomKind {
  const name = room.name.toLowerCase();
  if (name.includes("garage")) return "garage";
  if (/bath|shower|toilet|wc/.test(name)) return "bathroom";
  if (/bed|sleep/.test(name)) return "bedroom";
  return "living";
}

const HEATER_FOR: Record<RoomKind, ApplianceType> = {
  garage: "garage_heater",
  bathroom: "floor_heating",
  bedroom: "heater",
  living: "heater",
};

const isHeating = (a: Appliance, season: Season) => isClimateAppliance(a.type) && (a.type !== "ac" || season !== "summer");

/**
 * Fills in every temperature and heating field of an existing house and gives
 * rooms without heating a heater that is strong enough. Floors, rooms, sizes,
 * schedules and the electricity price stay as they are.
 */
export function fillTestData(project: Project, season: Season, seed: number): Project {
  const random = randomFrom(seed);
  const climate = climateFor(season, random);
  const houseLevel = random.pick<InsulationLevel>(["low", "medium", "high"]);

  const floors = project.house.floors.map((floor): Floor => ({
    ...floor,
    rooms: floor.rooms.map((room): Room => {
      const kind = kindOf(room);
      const filled: Room = {
        ...room,
        insulation: kind === "garage" ? "low" : random.chance(0.75) ? houseLevel : random.pick(["low", "medium", "high"] as const),
        outsideWalls: kind === "garage" ? 3 : random.whole(1, 3),
        targetTempC: { garage: random.whole(5, 10), bathroom: random.whole(22, 24), bedroom: random.whole(17, 20), living: random.whole(20, 22) }[kind],
        appliances: room.appliances.map((a) =>
          isClimateAppliance(a.type)
            ? { ...a, thermostat: true, ...(a.type === "ac" && { acMode: season === "summer" ? ("cool" as const) : ("heat" as const) }) }
            : a,
        ),
      };
      if (!filled.appliances.some((a) => isHeating(a, season))) filled.appliances.push(newAppliance(HEATER_FOR[kind]));
      return filled;
    }),
  }));
  return { ...project, climate, house: { ...project.house, floors } };
}

/** A complete random house: one to three storeys, a garage and appliances in every room. */
export function randomHouse(season: Season, seed: number): Project {
  const random = randomFrom(seed);
  const room = (name: string, min: number, max: number, types: ApplianceType[]): Room => ({
    ...newRoom(name),
    areaM2: random.whole(min, max),
    appliances: types.map(newAppliance),
  });

  const ground = newFloor(0);
  ground.rooms = [
    room("Kitchen", 9, 18, ["fridge", "kettle", "stove", "lighting"]),
    room("Living room", 18, 40, ["tv", "lighting", "ac"]),
    room("Bathroom", 4, 9, ["boiler", "washing_machine", "lighting"]),
    room("Garage", 15, 36, ["lighting"]),
  ];
  const floors = [ground];
  const upperFloors = random.whole(0, 2);
  for (let level = 1; level <= upperFloors; level++) {
    const floor = newFloor(level);
    floor.rooms = [
      room(`Bedroom ${level}`, 10, 20, ["lighting"]),
      room(`Office ${level}`, 8, 16, ["lighting"]),
      room(`Bathroom ${level}`, 4, 8, ["lighting"]),
    ];
    floors.push(floor);
  }

  const base = newProject();
  const project = fillTestData({ ...base, house: { ...base.house, name: `Test house ${seed} (${season})`, floors } }, season, seed);
  sizeHeaters(project);
  if (season !== "summer") {
    // Here the air conditioner is the living room's only heating.
    for (const a of project.house.floors.flatMap((f) => f.rooms).flatMap((r) => r.appliances)) {
      if (a.type === "ac") a.schedule = [{ start: "00:00", end: "24:00" }];
    }
  }
  return project;
}

/** Gives radiators of a random house about 1.5 times the power the coldest hour needs. */
function sizeHeaters(project: Project): void {
  const demand = heatDemandW(project.house, project.climate.coldestC, project.climate.groundC);
  for (const room of project.house.floors.flatMap((f) => f.rooms)) {
    for (const a of room.appliances) {
      if (a.type === "heater" || a.type === "garage_heater") {
        a.powerW = Math.max(500, Math.ceil(((demand.get(room.id) ?? 0) * 1.5) / 250) * 250);
      }
    }
  }
}
