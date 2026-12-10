import {
  GLASS_TYPES,
  HEAT_SOURCE_KINDS,
  fitRoomWindows,
  isClimateAppliance,
  wallLengthM,
  type ApplianceType,
  type Climate,
  type Floor,
  type InsulationLevel,
  type Project,
  type Room,
  type Wall,
} from "../engine";
import { newHeatSource, newWindow } from "./defaults";
import { newAppliance, newFloor, newProject, newRoom } from "./factories";
import { allRooms, hasHeating, radiatorPowerW } from "./heating";

/** Synthetic data for trying the app out quickly. Used by the admin panel only. */

export const SCENARIOS = ["winter", "spring", "summer", "heatwave"] as const;
export type Scenario = (typeof SCENARIOS)[number];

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

function climateFor(scenario: Scenario, random: Random): Climate {
  const day = (coldestC: number, swing: number, warmHours: number, sunshineHours: number, season: Climate["season"], groundC: number): Climate => ({
    coldestC,
    warmestC: coldestC + swing,
    warmHours,
    sunshineHours,
    season,
    groundC,
  });
  switch (scenario) {
    case "winter":
      return day(random.whole(-15, -3), random.whole(3, 8), 0, random.whole(0, 7), "winter", 8);
    case "spring":
      return day(random.whole(2, 8), random.whole(6, 12), 2, random.whole(2, 10), "spring", 10);
    case "summer":
      return day(random.whole(14, 18), random.whole(8, 13), 4, random.whole(6, 14), "summer", 14);
    case "heatwave":
      // +40 °C for 9 hours under a clear sky.
      return day(25, 15, 9, 14, "summer", 16);
  }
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

const isHot = (scenario: Scenario) => scenario === "summer" || scenario === "heatwave";

/** Outside walls in random directions, most of them with a window that fits. */
function randomWalls(kind: RoomKind, room: Room, random: Random): Wall[] {
  const count = kind === "garage" ? 3 : random.whole(1, 3);
  const first = random.whole(0, 3);
  const glass = random.pick(GLASS_TYPES);
  return room.walls.map((_, i) => {
    const outside = (i - first + 4) % 4 < count;
    if (!outside || !random.chance(i === first ? 1 : 0.5)) return { outside, windows: [] };
    const small = kind === "garage" || kind === "bathroom";
    const widthCm = small ? 70 : random.whole(8, 20) * 10;
    const length = wallLengthM(room, i) * 100;
    return {
      outside,
      windows: [
        newWindow({
          widthCm,
          heightCm: small ? 70 : 130,
          sillCm: small ? 140 : 90,
          fromLeftCm: Math.round((length - widthCm) / 2),
          glass,
          shade: random.pick(["none", "inside", "outside"] as const),
        }),
      ],
    };
  });
}

/**
 * Fills in weather, walls, windows, people, insulation, temperatures and heat
 * sources of an existing house, and gives rooms without heating a heater.
 * Floors, rooms, sizes, schedules and the electricity price stay as they are.
 */
export function fillTestData(project: Project, scenario: Scenario, seed: number): Project {
  const random = randomFrom(seed);
  const climate = climateFor(scenario, random);
  const houseLevel = random.pick<InsulationLevel>(["low", "medium", "high"]);
  // Half of the houses are heated with electricity only.
  const central = random.chance(0.5) ? random.pick(HEAT_SOURCE_KINDS.filter((k) => k !== "wood")) : undefined;
  const heatSources = [...project.house.heatSources];
  if (central && !heatSources.some((s) => s.kind === central)) heatSources.push(newHeatSource(central));

  const floors = project.house.floors.map((floor): Floor => ({
    ...floor,
    rooms: floor.rooms.map((room): Room => {
      const kind = kindOf(room);
      const filled: Room = {
        ...room,
        insulation: kind === "garage" ? "low" : random.chance(0.75) ? houseLevel : random.pick(["low", "medium", "high"] as const),
        walls: randomWalls(kind, room, random),
        people: {
          garage: { adults: 0, children: 0, schedule: [] },
          bathroom: { adults: 1, children: 0, schedule: [{ start: "07:00", end: "07:30" }] },
          bedroom: { adults: 2, children: 0, schedule: [{ start: "22:30", end: "06:30" }] },
          living: { adults: 2, children: random.whole(0, 3), schedule: [{ start: "17:00", end: "22:00" }] },
        }[kind],
        targetTempC: { garage: random.whole(5, 10), bathroom: random.whole(22, 24), bedroom: random.whole(17, 20), living: random.whole(20, 22) }[kind],
        appliances: room.appliances.map((a) =>
          isClimateAppliance(a.type)
            ? { ...a, thermostat: true, ...(a.type === "ac" && { acMode: isHot(scenario) ? ("cool" as const) : ("heat" as const) }) }
            : a,
        ),
      };
      if (isHot(scenario) && kind !== "garage") filled.targetTempC = Math.max(filled.targetTempC, 24);
      if (!hasHeating(filled)) {
        const type = HEATER_FOR[kind];
        filled.appliances.push({ ...newAppliance(type), ...(central && type !== "garage_heater" && { source: central }) });
      }
      return fitRoomWindows(filled);
    }),
  }));
  return { ...project, climate, options: { sun: true, people: true }, house: { ...project.house, heatSources, floors } };
}

/** A complete random house: one to three storeys, a garage and appliances in every room. */
export function randomHouse(scenario: Scenario, seed: number): Project {
  const random = randomFrom(seed);
  const room = (name: string, min: number, max: number, types: ApplianceType[]): Room => {
    const lengthM = random.whole(min, max) / 10;
    return { ...newRoom(name), lengthM, widthM: random.whole(min, max) / 10, appliances: types.map((t) => newAppliance(t)) };
  };

  const ground = newFloor(0);
  ground.rooms = [
    room("Kitchen", 30, 42, ["fridge", "kettle", "stove", "lighting"]),
    room("Living room", 42, 64, ["tv", "lighting", "ac"]),
    room("Bathroom", 20, 30, ["boiler", "washing_machine", "lighting"]),
    room("Garage", 35, 60, ["lighting"]),
  ];
  const floors = [ground];
  const upperFloors = random.whole(0, 2);
  for (let level = 1; level <= upperFloors; level++) {
    const floor = newFloor(level);
    floor.rooms = [
      room(`Bedroom ${level}`, 30, 45, ["lighting"]),
      room(`Office ${level}`, 28, 40, ["lighting"]),
      room(`Bathroom ${level}`, 20, 28, ["lighting"]),
    ];
    floors.push(floor);
  }

  const base = newProject();
  const house = { ...base.house, name: `Test house ${seed} (${scenario})`, topFaces: random.pick(["N", "NE", "E", "S"] as const), floors };
  const project = fillTestData({ ...base, house }, scenario, seed);
  for (const r of allRooms(project)) {
    for (const a of r.appliances) {
      if (a.type === "heater" || a.type === "garage_heater") a.powerW = radiatorPowerW(project, r.id);
      // The air conditioner is the living room's only heating in winter and works against the heat in summer.
      if (a.type === "ac") a.schedule = [{ start: "00:00", end: "24:00" }];
    }
  }
  return project;
}
