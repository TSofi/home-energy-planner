import type { Appliance, ApplianceType, DoorKind, HeatSourceKind, People, Project, RoomWindow, TimeRange, Wall } from "../engine";
import { newDoor, newHeatSource, noShadow } from "./defaults";

/** Made-up example: a two-storey family house. Loaded on first start. */

const a = (
  id: string,
  name: string,
  type: ApplianceType,
  powerW: number,
  standbyW: number,
  schedule: TimeRange[],
): Appliance => ({ id, name, type, powerW, standbyW, schedule });

const ALL_DAY: TimeRange[] = [{ start: "00:00", end: "24:00" }];

/** A heating appliance that stops at the room's wanted temperature. */
const heating = (id: string, name: string, type: ApplianceType, powerW: number, source?: HeatSourceKind): Appliance => ({
  ...a(id, name, type, powerW, type === "ac" ? 2 : 0, ALL_DAY),
  thermostat: true,
  ...(type === "ac" && { acMode: "heat" as const }),
  ...(source && { source }),
});

const win = (id: string, widthCm: number, heightCm: number, fromLeftCm: number, sillCm: number, shade: RoomWindow["shade"] = "none"): RoomWindow => ({
  id,
  widthCm,
  heightCm,
  fromLeftCm,
  sillCm,
  glass: "double",
  shade,
});
const outside = (...windows: RoomWindow[]): Wall => ({ outside: true, windows, doors: [] });
const inside: Wall = { outside: false, windows: [], doors: [] };
const door = (id: string, fromLeftCm: number, kind: DoorKind = "inside"): Wall["doors"][number] => newDoor(kind, { id, fromLeftCm });
const withDoor = (wall: Wall, ...doors: Wall["doors"]): Wall => ({ ...wall, doors });

const used = (id: string, name: string, type: ApplianceType, powerW: number, times: number, minutes: number): Appliance => ({
  ...a(id, name, type, powerW, 0, []),
  use: { times, minutes },
});
const furniture = (id: string, name: string, type: ApplianceType): Appliance => a(id, name, type, 0, 0, []);

const people = (adults: number, children: number, ...schedule: [string, string][]): People => ({
  adults,
  children,
  schedule: schedule.map(([start, end]) => ({ start, end })),
});

export function exampleProject(): Project {
  return {
    schemaVersion: 9,
    seasons: {},
    tariff: { pricePerKWh: 0.28, currency: "EUR" },
    climate: { coldestC: -2, warmestC: 6, warmFrom: "14:00", warmTo: "16:00", sunshineHours: 4, season: "winter", groundC: 10 },
    options: { sun: true, people: true },
    house: {
      id: "example-house",
      name: "Example family house",
      topFaces: "N",
      shadow: noShadow(),
      electricity: { grid: true, solar: null },
      heatSources: [newHeatSource("gas")],
      smartHeating: null,
      garden: [],
      floors: [
        {
          id: "f-ground",
          name: "Ground floor",
          level: 0,
          rooms: [
            {
              id: "r-kitchen",
              trees: [],
              name: "Kitchen",
              shape: { kind: "rect" },
              roof: null,
              lengthM: 5,
              widthM: 3.5,
              ceilingHeightM: 2.6,
              insulation: "medium",
              walls: [outside(win("w-kitchen", 140, 120, 180, 100)), inside, withDoor(inside, door("d-kitchen", 60)), outside()],
              people: people(1, 0, ["07:00", "07:45"], ["17:30", "19:00"]),
              targetTempC: 20,
              appliances: [
                a("a-fridge", "Fridge", "fridge", 45, 0, [{ start: "00:00", end: "24:00" }]),
                heating("a-heater-kitchen", "Radiator", "heater", 1000, "gas"),
                used("a-kettle", "Kettle", "kettle", 2000, 4, 4),
                used("a-air-fryer", "Air fryer", "air_fryer", 1500, 1, 20),
                used("a-mixer", "Mixer", "mixer", 400, 1, 5),
                used("a-dishwasher", "Dishwasher", "dishwasher", 700, 1, 90),
                furniture("a-island", "Kitchen island", "island"),
                a("a-stove", "Electric stove", "stove", 2500, 2, [
                  { start: "07:15", end: "07:30" },
                  { start: "18:00", end: "19:00" },
                ]),
                a("a-kitchen-lights", "Kitchen lights", "lighting", 40, 0, [
                  { start: "06:30", end: "07:45" },
                  { start: "17:30", end: "22:00" },
                ]),
              ],
            },
            {
              id: "r-living",
              trees: [],
              name: "Living room",
              shape: { kind: "rect" },
              roof: null,
              lengthM: 6,
              widthM: 4,
              ceilingHeightM: 2.6,
              insulation: "medium",
              walls: [withDoor(inside, door("d-living", 60)), outside(win("w-living-side", 120, 130, 140, 90)), outside(win("w-living-door", 240, 220, 180, 0, "outside")), inside],
              people: people(2, 2, ["19:00", "22:00"]),
              targetTempC: 21,
              appliances: [
                a("a-tv", "TV", "tv", 110, 0.5, [{ start: "19:00", end: "23:30" }]),
                heating("a-ac-living", "Air conditioner", "ac", 700),
                furniture("a-sofa", "Sofa", "sofa"),
                furniture("a-table", "Table", "table"),
                a("a-living-lights", "Ceiling lights", "lighting", 60, 0, [{ start: "18:00", end: "23:30" }]),
              ],
            },
            {
              id: "r-bath",
              trees: [],
              name: "Bathroom",
              shape: { kind: "rect" },
              roof: null,
              lengthM: 2.4,
              widthM: 2.5,
              ceilingHeightM: 2.5,
              insulation: "medium",
              walls: [outside(win("w-bath", 60, 80, 90, 130)), withDoor(inside, door("d-bath", 40)), inside, inside],
              people: people(1, 0, ["06:30", "07:15"], ["21:00", "21:45"]),
              targetTempC: 23,
              appliances: [
                a("a-boiler", "Water boiler", "boiler", 2000, 0, [
                  { start: "06:00", end: "07:30" },
                  { start: "21:00", end: "21:45" },
                ]),
                used("a-washer", "Washing machine", "washing_machine", 500, 1, 90),
                heating("a-floor-heating", "Floor heating", "floor_heating", 900),
              ],
            },
            {
              id: "r-garage",
              trees: [],
              name: "Garage",
              shape: { kind: "rect" },
              roof: null,
              lengthM: 3.6,
              widthM: 5,
              ceilingHeightM: 2.5,
              insulation: "low",
              walls: [withDoor(outside(), door("d-garage-gate", 55, "garage")), withDoor(inside, door("d-garage", 60)), outside(), outside(win("w-garage", 80, 60, 210, 150))],
              people: people(0, 0, ["07:45", "08:00"]),
              targetTempC: 7,
              appliances: [
                heating("a-garage-heater", "Garage heater", "garage_heater", 2000),
                a("a-garage-lights", "Lights", "lighting", 40, 0, [{ start: "07:45", end: "08:00" }]),
              ],
            },
          ],
        },
        {
          id: "f-first",
          name: "First floor",
          level: 1,
          rooms: [
            {
              id: "r-bedroom",
              trees: [],
              name: "Bedroom",
              shape: { kind: "rect" },
              roof: null,
              lengthM: 4,
              widthM: 4,
              ceilingHeightM: 2.5,
              insulation: "high",
              walls: [withDoor(inside, door("d-bedroom", 40)), outside(win("w-bedroom", 150, 130, 125, 90, "inside")), outside(), inside],
              people: people(2, 0, ["22:30", "06:30"]),
              targetTempC: 19,
              appliances: [
                heating("a-heater-bedroom", "Radiator", "heater", 800, "gas"),
                furniture("a-bed", "Bed", "bed"),
                a("a-bedroom-lights", "Lights", "lighting", 30, 0, [{ start: "21:30", end: "23:30" }]),
              ],
            },
            {
              id: "r-kids",
              trees: [],
              name: "Kids' room",
              shape: { kind: "rect" },
              roof: null,
              lengthM: 4,
              widthM: 3,
              ceilingHeightM: 2.5,
              insulation: "high",
              walls: [withDoor(inside, door("d-kids", 40)), inside, outside(win("w-kids", 140, 130, 130, 90, "inside")), outside()],
              people: people(0, 2, ["15:00", "19:00"], ["21:00", "07:00"]),
              targetTempC: 21,
              appliances: [
                heating("a-heater-kids", "Radiator", "heater", 800, "gas"),
                a("a-kids-lights", "Lights", "lighting", 30, 0, [
                  { start: "07:00", end: "07:45" },
                  { start: "18:00", end: "21:00" },
                ]),
              ],
            },
          ],
        },
      ],
    },
  };
}
