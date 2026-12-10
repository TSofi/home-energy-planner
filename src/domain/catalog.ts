import { isClimateAppliance, isFurniture, type AcMode, type Appliance, type ApplianceSource, type ApplianceType, type TimeRange } from "../engine";

/** Where an object stands in the room view. */
export type Mount =
  /** With its back against a wall, on the floor or hanging. */
  | "wall"
  /** Free in the room. */
  | "free"
  /** Small things on a kitchen island, a table, or else on a shelf at the wall. */
  | "counter"
  | "ceiling"
  /** Part of the floor: floor heating. */
  | "floor"
  | "pool";

export interface CatalogItem {
  type: ApplianceType;
  label: string;
  category: Category;
  /** Typical values; after adding an object the user edits its own copy. */
  powerW: number;
  standbyW: number;
  schedule: TimeRange[];
  /** Used a few times a day; otherwise it follows the schedule. */
  use?: { times: number; minutes: number };
  thermostat?: boolean;
  acMode?: AcMode;
  mount: Mount;
  /** Width along the wall, depth and height in metres. */
  size: [w: number, d: number, h: number];
  /** Height of its lower edge above the floor; negative = below the ceiling. */
  lift?: number;
}

export const CATEGORIES = ["Heating and cooling", "Kitchen", "Bathroom and laundry", "Light and electronics", "Furniture (uses no energy)", "Pool"] as const;
export type Category = (typeof CATEGORIES)[number];

const ALL_DAY: TimeRange[] = [{ start: "00:00", end: "24:00" }];
const EVENING: TimeRange[] = [{ start: "17:00", end: "22:00" }];

const [HEATING, KITCHEN, BATHROOM, ELECTRONICS, FURNITURE, POOL] = CATEGORIES;

type Extra = Partial<Omit<CatalogItem, "type" | "label" | "category" | "powerW" | "mount" | "size">>;
const item = (
  category: Category,
  type: ApplianceType,
  label: string,
  powerW: number,
  mount: Mount,
  size: CatalogItem["size"],
  extra: Extra = {},
): CatalogItem => ({ type, label, category, powerW, standbyW: 0, schedule: ALL_DAY, mount, size, ...extra });

const times = (n: number, minutes: number): Extra => ({ use: { times: n, minutes } });
const warm: Extra = { thermostat: true };

export const CATALOG: readonly CatalogItem[] = [
  item(HEATING, "heater", "Radiator", 1500, "wall", [0.9, 0.12, 0.6], { ...warm, lift: 0.12 }),
  item(HEATING, "floor_heating", "Floor heating", 1000, "floor", [0, 0, 0], warm),
  item(HEATING, "wood_stove", "Wood stove / fireplace", 5000, "wall", [0.6, 0.5, 1], { ...warm, schedule: EVENING }),
  item(HEATING, "gas_heater", "Portable gas heater", 3000, "free", [0.45, 0.4, 0.75], { ...warm, schedule: EVENING }),
  item(HEATING, "garage_heater", "Garage heater", 2000, "wall", [0.6, 0.35, 0.4], { ...warm, lift: -0.6 }),
  item(HEATING, "ac", "Air conditioner", 1200, "wall", [0.9, 0.22, 0.3], { ...warm, standbyW: 2, acMode: "cool", lift: -0.4 }),

  item(KITCHEN, "fridge", "Fridge", 45, "wall", [0.6, 0.65, 1.8]),
  item(KITCHEN, "stove", "Electric stove", 2500, "wall", [0.6, 0.6, 0.9], { standbyW: 2, schedule: [{ start: "18:00", end: "19:00" }] }),
  item(KITCHEN, "oven", "Oven", 2200, "wall", [0.6, 0.6, 0.6], { ...times(1, 45), standbyW: 1, lift: 0.9 }),
  item(KITCHEN, "microwave", "Microwave", 1200, "counter", [0.5, 0.35, 0.3], { ...times(3, 4), standbyW: 1 }),
  item(KITCHEN, "air_fryer", "Air fryer", 1500, "counter", [0.3, 0.35, 0.33], times(1, 20)),
  item(KITCHEN, "kettle", "Kettle", 2000, "counter", [0.18, 0.18, 0.25], times(4, 4)),
  item(KITCHEN, "coffee", "Coffee machine", 1300, "counter", [0.25, 0.35, 0.35], times(3, 5)),
  item(KITCHEN, "toaster", "Toaster", 900, "counter", [0.3, 0.18, 0.2], times(1, 4)),
  item(KITCHEN, "mixer", "Mixer", 400, "counter", [0.22, 0.3, 0.35], times(1, 5)),
  item(KITCHEN, "dishwasher", "Dishwasher", 700, "wall", [0.6, 0.6, 0.85], times(1, 90)),

  item(BATHROOM, "boiler", "Water boiler", 2000, "wall", [0.5, 0.5, 0.9], { schedule: [{ start: "06:00", end: "07:30" }], lift: 1.2 }),
  item(BATHROOM, "washing_machine", "Washing machine", 500, "wall", [0.6, 0.55, 0.85], { ...times(1, 90), standbyW: 1 }),
  item(BATHROOM, "dryer", "Tumble dryer", 900, "wall", [0.6, 0.6, 0.85], times(1, 90)),
  item(BATHROOM, "hair_dryer", "Hair dryer", 1800, "counter", [0.2, 0.1, 0.2], times(1, 6)),

  item(ELECTRONICS, "lighting", "Lights", 30, "ceiling", [0.35, 0.35, 0.15], { schedule: [{ start: "18:00", end: "23:00" }] }),
  item(ELECTRONICS, "tv", "TV", 100, "wall", [1.2, 0.08, 0.7], { standbyW: 0.5, schedule: [{ start: "19:00", end: "23:00" }], lift: 0.9 }),
  item(ELECTRONICS, "computer", "Computer", 150, "counter", [0.55, 0.25, 0.45], { standbyW: 2, schedule: [{ start: "17:00", end: "20:00" }] }),
  item(ELECTRONICS, "console", "Game console", 180, "counter", [0.35, 0.25, 0.1], { standbyW: 1, schedule: [{ start: "19:00", end: "21:00" }] }),

  item(FURNITURE, "island", "Kitchen island", 0, "free", [1.8, 0.9, 0.9]),
  item(FURNITURE, "table", "Table", 0, "free", [1.4, 0.8, 0.75]),
  item(FURNITURE, "sofa", "Sofa", 0, "wall", [2, 0.9, 0.75]),
  item(FURNITURE, "bed", "Bed", 0, "wall", [1.6, 2, 0.5]),
  item(FURNITURE, "cupboard", "Cupboard", 0, "wall", [1.2, 0.5, 1.9]),

  item(POOL, "pool", "Swimming pool", 6000, "pool", [6, 3, 1.4], { ...warm, schedule: [{ start: "08:00", end: "18:00" }] }),
];

/** An object the user describes completely. Not in the list: the "Add object" window has a form for it. */
export const CUSTOM_ITEM: CatalogItem = item(ELECTRONICS, "other", "My own object", 100, "wall", [0.5, 0.5, 0.6], times(1, 60));

export const catalogItem = (type: ApplianceType): CatalogItem => CATALOG.find((i) => i.type === type) ?? CUSTOM_ITEM;

export const TYPE_LABELS = Object.fromEntries([...CATALOG, { ...CUSTOM_ITEM, label: "Own object" }].map((i) => [i.type, i.label])) as Record<
  ApplianceType,
  string
>;

/** Things that can stand in the garden. */
export const GARDEN_TYPES: readonly ApplianceType[] = ["pool", "lighting"];

/** Heats or cools, uses energy for something else, or is only furniture. */
export type ObjectGroup = "climate" | "energy" | "furniture";
export const groupOf = (a: Pick<Appliance, "type">): ObjectGroup =>
  isClimateAppliance(a.type) ? "climate" : isFurniture(a.type) ? "furniture" : "energy";

export const SOURCE_LABELS: Record<ApplianceSource, string> = {
  solar: "Solar panels only",
  gas: "Gas boiler",
  bottled_gas: "Bottled gas",
  oil: "Oil boiler",
  pellets: "Pellets",
  wood: "Wood",
  district: "District heating",
  heat_pump: "Heat pump",
};
