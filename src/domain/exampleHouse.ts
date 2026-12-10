import type { Appliance, ApplianceType, Project, TimeRange } from "../engine";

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
const heating = (id: string, name: string, type: ApplianceType, powerW: number, schedule = ALL_DAY): Appliance => ({
  ...a(id, name, type, powerW, type === "ac" ? 2 : 0, schedule),
  thermostat: true,
  ...(type === "ac" && { acMode: "heat" as const }),
});

export function exampleProject(): Project {
  return {
    schemaVersion: 2,
    tariff: { pricePerKWh: 0.28, currency: "EUR" },
    climate: { coldestC: -2, warmestC: 6, groundC: 10 },
    house: {
      id: "example-house",
      name: "Example family house",
      floors: [
        {
          id: "f-ground",
          name: "Ground floor",
          level: 0,
          rooms: [
            {
              id: "r-kitchen",
              name: "Kitchen",
              areaM2: 14,
              ceilingHeightM: 2.6,
              insulation: "medium",
              outsideWalls: 2,
              targetTempC: 20,
              appliances: [
                a("a-fridge", "Fridge", "fridge", 45, 0, [{ start: "00:00", end: "24:00" }]),
                heating("a-heater-kitchen", "Radiator", "heater", 1000),
                a("a-kettle", "Kettle", "kettle", 2000, 0, [
                  { start: "07:00", end: "07:05" },
                  { start: "16:30", end: "16:35" },
                  { start: "20:00", end: "20:05" },
                ]),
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
              name: "Living room",
              areaM2: 24,
              ceilingHeightM: 2.6,
              insulation: "medium",
              outsideWalls: 2,
              targetTempC: 21,
              appliances: [
                a("a-tv", "TV", "tv", 110, 0.5, [{ start: "19:00", end: "23:30" }]),
                heating("a-ac-living", "Air conditioner", "ac", 700),
                a("a-living-lights", "Ceiling lights", "lighting", 60, 0, [{ start: "18:00", end: "23:30" }]),
              ],
            },
            {
              id: "r-bath",
              name: "Bathroom",
              areaM2: 6,
              ceilingHeightM: 2.5,
              insulation: "medium",
              outsideWalls: 1,
              targetTempC: 23,
              appliances: [
                a("a-boiler", "Water boiler", "boiler", 2000, 0, [
                  { start: "06:00", end: "07:30" },
                  { start: "21:00", end: "21:45" },
                ]),
                a("a-washer", "Washing machine", "washing_machine", 500, 1, [{ start: "10:00", end: "11:30" }]),
                heating("a-floor-heating", "Floor heating", "floor_heating", 900),
              ],
            },
            {
              id: "r-garage",
              name: "Garage",
              areaM2: 18,
              ceilingHeightM: 2.5,
              insulation: "low",
              outsideWalls: 3,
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
              name: "Bedroom",
              areaM2: 16,
              ceilingHeightM: 2.5,
              insulation: "high",
              outsideWalls: 2,
              targetTempC: 19,
              appliances: [
                heating("a-heater-bedroom", "Radiator", "heater", 800),
                a("a-bedroom-lights", "Lights", "lighting", 30, 0, [{ start: "21:30", end: "23:30" }]),
              ],
            },
            {
              id: "r-kids",
              name: "Kids' room",
              areaM2: 12,
              ceilingHeightM: 2.5,
              insulation: "high",
              outsideWalls: 2,
              targetTempC: 21,
              appliances: [
                heating("a-heater-kids", "Radiator", "heater", 800),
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
