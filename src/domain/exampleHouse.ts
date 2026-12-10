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

export function exampleProject(): Project {
  return {
    schemaVersion: 1,
    tariff: { pricePerKWh: 0.28, currency: "EUR" },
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
              appliances: [
                a("a-fridge", "Fridge", "fridge", 45, 0, [{ start: "00:00", end: "24:00" }]),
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
              appliances: [
                a("a-tv", "TV", "tv", 110, 0.5, [{ start: "19:00", end: "23:30" }]),
                a("a-ac-living", "Air conditioner", "ac", 1300, 2, [{ start: "14:00", end: "18:00" }]),
                a("a-living-lights", "Ceiling lights", "lighting", 60, 0, [{ start: "18:00", end: "23:30" }]),
              ],
            },
            {
              id: "r-bath",
              name: "Bathroom",
              areaM2: 6,
              ceilingHeightM: 2.5,
              appliances: [
                a("a-boiler", "Water boiler", "boiler", 2000, 0, [
                  { start: "06:00", end: "07:30" },
                  { start: "21:00", end: "21:45" },
                ]),
                a("a-washer", "Washing machine", "washing_machine", 500, 1, [{ start: "10:00", end: "11:30" }]),
                a("a-floor-heating", "Floor heating", "floor_heating", 900, 0, [
                  { start: "05:30", end: "08:00" },
                  { start: "22:00", end: "00:30" },
                ]),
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
              appliances: [
                a("a-ac-bedroom", "Air conditioner", "ac", 900, 2, [{ start: "22:00", end: "02:00" }]),
                a("a-bedroom-lights", "Lights", "lighting", 30, 0, [{ start: "21:30", end: "23:30" }]),
              ],
            },
            {
              id: "r-kids",
              name: "Kids' room",
              areaM2: 12,
              ceilingHeightM: 2.5,
              appliances: [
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
