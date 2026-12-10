import {
  GLASS_TYPES,
  HEAT_SOURCE_KINDS,
  TREE_KINDS,
  fitRoom,
  isClimateAppliance,
  reshape,
  roomSurfaces,
  type ApplianceType,
  type Climate,
  type Floor,
  type InsulationLevel,
  type Project,
  type Room,
  type Wall,
} from "../engine";
import { newDoor, newHeatSource, newWindow } from "./defaults";
import { suggestedPlan } from "./seasons";
import { addedFloor, newAppliance, newFloor, newProject, newRoom } from "./factories";
import { allRooms, hasHeating, radiatorPowerW } from "./heating";
import { newTree } from "./trees";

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
  const day = (coldestC: number, swing: number, [warmFrom, warmTo]: [string, string], sunshineHours: number, season: Climate["season"], groundC: number): Climate => ({
    coldestC,
    warmestC: coldestC + swing,
    warmFrom,
    warmTo,
    sunshineHours,
    season,
    groundC,
  });
  switch (scenario) {
    case "winter":
      return day(random.whole(-15, -3), random.whole(3, 8), ["15:00", "15:00"], random.whole(0, 7), "winter", 8);
    case "spring":
      return day(random.whole(2, 8), random.whole(6, 12), ["14:00", "16:00"], random.whole(2, 10), "spring", 10);
    case "summer":
      return day(random.whole(14, 18), random.whole(8, 13), ["13:00", "17:00"], random.whole(6, 14), "summer", 14);
    case "heatwave":
      // +40 °C for 9 hours under a clear sky.
      return day(25, 15, ["10:30", "19:30"], 14, "summer", 16);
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

/** Outside walls in random directions, most of them with a window that fits. */
function randomWalls(kind: RoomKind, room: Room, random: Random): Wall[] {
  const count = kind === "garage" ? 3 : random.whole(1, 3);
  const first = random.whole(0, 3);
  const glass = random.pick(GLASS_TYPES);
  let door = false;
  return roomSurfaces(room).map((s) => {
    const outside = s.kind === "roof" || (s.side - first + 4) % 4 < count;
    if (!outside && !door) {
      door = true;
      return { outside, windows: [], doors: [newDoor("inside")] };
    }
    const gate = kind === "garage" && s.side === first ? [newDoor("garage", { fromLeftCm: 40 })] : [];
    if (!outside || gate.length > 0 || !random.chance(s.side === first ? 1 : 0.5)) return { outside, windows: [], doors: gate };
    const small = kind === "garage" || kind === "bathroom";
    const widthCm = small ? 70 : random.whole(8, 20) * 10;
    const length = s.lengthM * 100;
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
      doors: [],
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
  const central = random.chance(0.5) ? random.pick(HEAT_SOURCE_KINDS.filter((k) => k !== "wood" && k !== "bottled_gas")) : undefined;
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
          isClimateAppliance(a.type) && a.type !== "wood_stove"
            ? { ...a, thermostat: true, ...(a.type === "ac" && { acMode: "heat" as const }) }
            : a,
        ),
      };
      if (!hasHeating(filled)) {
        const type = HEATER_FOR[kind];
        filled.appliances.push({ ...newAppliance(type), ...(central && type !== "garage_heater" && { source: central }) });
      }
      return fitRoom(filled);
    }),
  }));
  const next: Project = { ...project, climate, options: { sun: true, people: true }, seasons: {}, house: { ...project.house, heatSources, floors } };
  // The house is used as most people do in this season.
  return { ...next, seasons: { [climate.season]: suggestedPlan(next, climate.season, climate) } };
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
  // Some variety: an L-shaped living room, an oval office, an open room under the roof.
  if (random.chance(0.4)) {
    ground.rooms[1] = reshape(ground.rooms[1], { shape: { kind: "L", corner: random.pick([0, 1, 2, 3] as const), cutLengthM: 2, cutWidthM: 1.8 } });
  }
  if (floors.length > 1 && random.chance(0.4)) floors[1].rooms[1] = reshape(floors[1].rooms[1], { shape: { kind: "oval" } });

  const base = newProject();
  if (random.chance(0.4)) floors.push(addedFloor({ ...base.house, floors }, "attic"));
  const house = { ...base.house, name: `Test house ${seed} (${scenario})`, topFaces: random.pick(["N", "NE", "E", "S"] as const), floors };
  const project = fillTestData({ ...base, house }, scenario, seed);
  for (const r of allRooms(project)) {
    for (const a of r.appliances) {
      if (a.type === "heater" || a.type === "garage_heater") a.powerW = radiatorPowerW(project, r.id);
      // The air conditioner is the living room's only heating in winter and works against the heat in summer.
      if (a.type === "ac") a.schedule = [{ start: "00:00", end: "24:00" }];
    }
  }
  // Often a tree stands in front of the living room.
  const shaded = allRooms(project).find((r) => r.name === "Living room");
  const tree = shaded && random.chance(0.5) ? newTree(shaded, house.topFaces, null) : null;
  if (shaded && tree) shaded.trees = [{ ...tree, kind: random.pick(TREE_KINDS), heightM: random.pick([5, 8, 11]) }];
  return project;
}

/** Two tents and a wooden hut without any electricity; heated with wood and bottled gas. */
export function glampingSite(): Project {
  const base = newProject();
  const floor = { ...newFloor(0), name: "Camp" };
  const evening = [{ start: "18:00", end: "08:00" }];
  const tent = (name: string, adults: number, children: number, oval: boolean): Room => {
    const plain: Room = {
      ...newRoom(name),
      lengthM: 5,
      widthM: 5,
      ceilingHeightM: 2.8,
      insulation: "none",
      targetTempC: 18,
      people: { adults, children, schedule: evening },
      walls: [0, 1, 2, 3].map((i) => ({ outside: true, windows: [], doors: i === 2 ? [newDoor("front_old", { fromLeftCm: 150 })] : [] })),
    };
    return fitRoom(oval ? reshape(plain, { shape: { kind: "oval" } }) : plain);
  };
  const round = tent("Round tent", 2, 0, true);
  round.appliances = [{ ...newAppliance("wood_stove"), source: "wood", fire: { start: "18:00", hours: 14, woodKg: 16, daysPerWeek: 7 } }, newAppliance("bed")];
  const family = tent("Family tent", 2, 2, false);
  family.appliances = [{ ...newAppliance("gas_heater"), powerW: 4200, schedule: evening, source: "bottled_gas" }, newAppliance("bed")];
  const hut = { ...tent("Wooden hut", 2, 0, false), insulation: "medium" as const, lengthM: 4, widthM: 4 };
  hut.walls = hut.walls.map((w, i) => (i === 0 ? { ...w, windows: [newWindow()] } : w));
  hut.appliances = [{ ...newAppliance("wood_stove"), source: "wood", fire: { start: "18:00", hours: 5, woodKg: 2, daysPerWeek: 7 } }, newAppliance("table")];
  floor.rooms = [round, family, fitRoom(hut)];
  return {
    ...base,
    climate: { coldestC: 6, warmestC: 17, warmFrom: "13:00", warmTo: "16:00", sunshineHours: 7, season: "spring", groundC: 11 },
    house: {
      ...base.house,
      name: "Glamping site",
      electricity: { grid: false, solar: null },
      heatSources: [newHeatSource("wood"), newHeatSource("bottled_gas")],
      floors: [floor],
    },
  };
}
