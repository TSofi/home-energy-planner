/**
 * Data model of the planner. Plain, JSON-serialisable objects only:
 * this is exactly what is stored and what an exported file contains.
 */

export const SCHEMA_VERSION = 9;

export interface Project {
  schemaVersion: typeof SCHEMA_VERSION;
  house: House;
  tariff: Tariff;
  /** Weather of the season that is shown. */
  climate: Climate;
  options: ModelOptions;
  /** How the house is used in each season. A season without a plan uses everything exactly as the rooms say. */
  seasons: Partial<Record<Season, SeasonPlan>>;
}

/** What people change in a house when the season changes. */
export interface SeasonPlan {
  /** Weather of this season, kept while another season is shown. */
  climate: Climate;
  /** Radiators, floor heating and other heaters may work. */
  heating: boolean;
  /** Wood stoves are lit. */
  stoves: boolean;
  /** All air conditioners: as set in the rooms, or the same for all. */
  ac: "asSet" | "heat" | "cool" | "off";
  /** Temperature that is pleasant when it is warm; air conditioners cool to it. */
  coolToC: number;
  /** Windows are opened while a room is too warm and it is cooler outside. */
  airing: boolean;
  /** A pool outside the house is in use. */
  outdoorPool: boolean;
}

/** Heat the user can include in the simulation or leave out. */
export interface ModelOptions {
  sun: boolean;
  people: boolean;
}

/** Weather on the simulated day, entered by the user. Temperatures in °C. */
export interface Climate {
  /** Coldest outdoor temperature of the day (reached around 05:00). */
  coldestC: number;
  /** Warmest outdoor temperature of the day. */
  warmestC: number;
  /** "HH:MM": it is at its warmest between these times. The same time twice = only a moment. */
  warmFrom: string;
  warmTo: string;
  /** Hours of sunshine, as in a weather forecast. 0 = overcast all day. */
  sunshineHours: number;
  /** Decides how high the sun stands and how long the day is. */
  season: Season;
  /** Ground under the house; nearly constant over a day. */
  groundC: number;
}

export const SEASONS = ["winter", "spring", "summer"] as const;
/** "spring" stands for spring and autumn: the sun is equally high. */
export type Season = (typeof SEASONS)[number];

export const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
export type Compass = (typeof COMPASS)[number];

export const HEAT_SOURCE_KINDS = ["gas", "bottled_gas", "oil", "pellets", "wood", "district", "heat_pump"] as const;
export type HeatSourceKind = (typeof HEAT_SOURCE_KINDS)[number];

/** What an appliance can run on: a heat source of the house, or only the solar panels. */
export type ApplianceSource = HeatSourceKind | "solar";

/** Where the house gets electricity from. Both can be missing, for example in a tent. */
export interface ElectricitySupply {
  grid: boolean;
  solar: SolarPanels | null;
}

export const SHADOWS = ["none", "morning", "afternoon", "most"] as const;
/** When trees, hills or other houses keep the sun away. */
export type Shadow = (typeof SHADOWS)[number];

export const TREE_KINDS = ["leafy", "light", "evergreen"] as const;
/** Loses its leaves (oak, maple, apple); loses them and lets more sun through (birch, willow); green all year (fir, pine). */
export type TreeKind = (typeof TREE_KINDS)[number];
export const SHADOW_MAKERS = [...TREE_KINDS, "building"] as const;
export type ShadowMaker = (typeof SHADOW_MAKERS)[number];

/** The shadow on a wall, from what stands in front of it and will stay. */
export interface WallShadow {
  when: Shadow;
  by: ShadowMaker;
}

/** A tree outside a room, at its real place. */
export interface Tree {
  id: string;
  kind: TreeKind;
  /** Middle of the trunk on the plan of the room, in metres; outside its walls. */
  x: number;
  y: number;
  /** From the ground outside. */
  heightM: number;
  /** Of the crown. */
  widthM: number;
}

export const PANEL_PLACES = ["roof", "flat", "garage", "garden", "wall", "other"] as const;
export type PanelPlace = (typeof PANEL_PLACES)[number];

/** One place where panels are, or could be. */
export interface PanelGroup {
  id: string;
  place: PanelPlace;
  name: string;
  /** Power of the panels there in full sun ("kWp" on the offer); 0 = a place without panels. */
  peakKW: number;
  faces: Compass;
  /** 0 = flat, 90 = upright. */
  tiltDeg: number;
  shadow: Shadow;
  /** Free space there; null = not known. */
  areaM2: number | null;
}

export interface SolarPanels {
  groups: PanelGroup[];
  /** Usable size of the battery; 0 = none. */
  batteryKWh: number;
  /** EUR per kWh for power that is sold to the grid; null = it is not sold. */
  sellPrice: number | null;
}

/** A heat source of the house besides plain electric heating. At most one of each kind. */
export interface HeatSource {
  kind: HeatSourceKind;
  /** Price of one `unit` of fuel in EUR. Not used for a heat pump, which runs on electricity. */
  pricePerUnit: number;
  /** One of FUEL_UNITS[kind], e.g. "m³" or "kWh" for gas. Empty for a heat pump. */
  unit: string;
  /** Heat that reaches the rooms per kWh of fuel (or of electricity, for a heat pump). */
  efficiency: number;
}

export interface House {
  id: string;
  name: string;
  /** Where the top wall of every room plan faces; the other walls follow clockwise. */
  topFaces: Compass;
  /** On the walls that look like the top, right, bottom and left wall of a room plan. */
  shadow: [WallShadow, WallShadow, WallShadow, WallShadow];
  electricity: ElectricitySupply;
  heatSources: HeatSource[];
  /** Lowers rooms nobody uses by so many degrees, and stops every heater in time; null = no such control. */
  smartHeating: { setbackC: number } | null;
  floors: Floor[];
  /** Things outside the house, such as a swimming pool. */
  garden: Appliance[];
}

export interface Floor {
  id: string;
  name: string;
  /** 0 = ground floor, 1 = first floor, -1 = basement. */
  level: number;
  rooms: Room[];
}

export interface Room {
  id: string;
  name: string;
  shape: RoomShape;
  /** Inside size from left to right and from top to bottom, over the widest parts. */
  lengthM: number;
  widthM: number;
  /** Up to the ceiling, or to the highest point under a sloped roof. */
  ceilingHeightM: number;
  /** Sloped roof right above the room, or null for a flat ceiling. Rectangular rooms only. */
  roof: SlopedRoof | null;
  insulation: InsulationLevel;
  /** Clockwise from the top of the plan; four walls, six in an L-shaped room. A sloped roof adds its two sides. */
  walls: Wall[];
  people: People;
  /** The temperature the user wants in this room; thermostats aim for it. */
  targetTempC: number;
  appliances: Appliance[];
  trees: Tree[];
}

export type RoomShape =
  | { kind: "rect" }
  /** A rectangle without one corner: 0 top left, 1 top right, 2 bottom right, 3 bottom left. */
  | { kind: "L"; corner: 0 | 1 | 2 | 3; cutLengthM: number; cutWidthM: number }
  | { kind: "oval" };

export interface SlopedRoof {
  /** Height of the two long walls, where the roof begins. */
  lowWallM: number;
}

export interface Wall {
  /** Outdoors on the other side; false = another room. Only outside walls can have windows. */
  outside: boolean;
  windows: RoomWindow[];
  doors: Door[];
  /** Only when it differs from the rest of this side of the house. Roof sides have no other. */
  shadow?: WallShadow;
}

/** "inside" leads to another room; the others are in outside walls. */
export const DOOR_KINDS = ["inside", "front", "front_old", "garage", "garage_insulated"] as const;
export type DoorKind = (typeof DOOR_KINDS)[number];

export interface Door {
  id: string;
  kind: DoorKind;
  widthCm: number;
  heightCm: number;
  /** From the left corner of the wall, seen from inside. */
  fromLeftCm: number;
  /** Only for "inside": the room on the other side, when the user has said which one. */
  leadsTo?: string;
  /** Usually open: air and heat pass to that room. */
  open?: boolean;
}

export const GLASS_TYPES = ["single", "double_old", "double", "triple"] as const;
export type GlassType = (typeof GLASS_TYPES)[number];
export const SHADE_TYPES = ["none", "inside", "outside"] as const;
export type ShadeType = (typeof SHADE_TYPES)[number];

/** Sizes and position in centimetres, seen from inside the room. */
export interface RoomWindow {
  id: string;
  widthCm: number;
  heightCm: number;
  /** From the left corner of the wall to the window. */
  fromLeftCm: number;
  /** From the floor to the bottom of the window. */
  sillCm: number;
  glass: GlassType;
  /** Curtains or blinds inside, or shutters outside. Closed when it gets too warm. */
  shade: ShadeType;
}

/** People who are usually in the room, and when. */
export interface People {
  adults: number;
  children: number;
  schedule: TimeRange[];
}

export const INSULATION_LEVELS = ["none", "low", "medium", "high"] as const;
export type InsulationLevel = (typeof INSULATION_LEVELS)[number];

export const APPLIANCE_TYPES = [
  "kettle",
  "boiler",
  "fridge",
  "ac",
  "stove",
  "washing_machine",
  "tv",
  "lighting",
  "floor_heating",
  "heater",
  "garage_heater",
  "wood_stove",
  "gas_heater",
  "microwave",
  "oven",
  "air_fryer",
  "mixer",
  "coffee",
  "toaster",
  "dishwasher",
  "dryer",
  "hair_dryer",
  "computer",
  "console",
  "pool",
  "island",
  "table",
  "sofa",
  "bed",
  "cupboard",
  "other",
] as const;

export type ApplianceType = (typeof APPLIANCE_TYPES)[number];

export interface Appliance {
  id: string;
  name: string;
  type: ApplianceType;
  /**
   * Power while switched on, in watts. Electricity, unless the appliance runs on
   * a heat source of the house: then it is the heat it gives.
   */
  powerW: number;
  /** Power drawn while switched off (standby), in watts. */
  standbyW: number;
  /** When the appliance is on (or, with a thermostat, may be on). Outside these ranges it draws standbyW. */
  schedule: TimeRange[];
  /** Used so many times a day instead of at fixed times; the schedule is ignored then. */
  use?: { times: number; minutes: number };
  /**
   * Only for heating and cooling appliances. true: within its schedule it only
   * runs as much as needed to hold the room's targetTempC. false or absent: it
   * runs at full power for the whole schedule.
   */
  thermostat?: boolean;
  /** Only for type "ac". Absent means "cool". */
  acMode?: AcMode;
  /** Only for appliances in SOURCE_TYPES: what it runs on. Absent means electricity. */
  source?: ApplianceSource;
  /** Only for lamps: how many light bulbs share powerW. */
  bulbs?: number;
  /** Only for type "other": share of its power that warms the room, 0-1. */
  heatShare?: number;
  /** Where it stands in the room view. Absent = the app finds a place. */
  place?: Place;
  /** Only for type "wood_stove", which has no power, schedule or thermostat of its own. */
  fire?: Fire;
  /** Only for type "pool". powerW is the power of its heater. */
  pool?: Pool;
}

/** How a wood stove is used. */
export interface Fire {
  /** "HH:MM" when it is lit. */
  start: string;
  /** How long it burns. */
  hours: number;
  /** Wood (or pellets) for this time. */
  woodKg: number;
  daysPerWeek: number;
}

/** Centre of an object on the floor plan in metres, turned clockwise. */
export interface Place {
  x: number;
  y: number;
  turnDeg: number;
}

export interface Pool {
  lengthM: number;
  widthM: number;
  depthM: number;
  /** Wanted water temperature. */
  waterC: number;
  /** A cover lies on the water except at swimming times. */
  cover: boolean;
  swimming: TimeRange[];
  /** Power of the filter pump, which runs during the schedule of the pool. */
  pumpW: number;
}

export type AcMode = "cool" | "heat";

/**
 * A daily on-period, "HH:MM" to "HH:MM".
 * - The start minute is included, the end minute is not.
 * - If end is earlier than start, the range crosses midnight ("22:00"-"02:00").
 * - "00:00"-"24:00" means the whole day. "24:00" is only valid as an end.
 * - start === end is a zero-length range: invalid in a saved project, ignored by the engine.
 */
export interface TimeRange {
  start: string;
  end: string;
}

export interface Tariff {
  /** Flat price per kWh. */
  pricePerKWh: number;
  currency: "EUR";
}

// ---------------------------------------------------------------------------
// Simulation results
// ---------------------------------------------------------------------------

export interface ApplianceResult {
  id: string;
  name: string;
  type: ApplianceType;
  roomId: string;
  floorId: string;
  /**
   * Minutes per day at full power. With a thermostat this is the equivalent
   * time: 24 h at half power counts as 12 h, so it can be a fraction.
   */
  onMinutes: number;
  /** What it runs on when that is not plain electricity. */
  source?: ApplianceSource;
  /** It cannot work: the house has no electricity, or not the fuel it burns. */
  noPower: boolean;
  /** Electricity. */
  kWh: number;
  /** Energy in the fuel it burns (or district heat it takes). */
  fuelKWh: number;
  /** Electricity and fuel together. */
  cost: number;
  /** Cost of a month; a stove that is not lit every day costs less than 30 times `cost`. */
  monthlyCost: number;
  /** Heat it gives to the room at full power, in watts; negative when it cools. */
  fullHeatW: number;
  /** Share of full power per minute, 0-1; 1440 values. */
  share: number[];
  /** Electric power per minute of the day, 1440 values in watts. */
  profileW: number[];
  /** Water temperature of a pool per minute. */
  waterC?: number[];
}

export interface RoomResult {
  id: string;
  name: string;
  floorId: string;
  floorName: string;
  kWh: number;
  fuelKWh: number;
  cost: number;
  monthlyCost: number;
  heat: RoomHeatResult;
}

export interface RoomHeatResult {
  targetTempC: number;
  /** Limits of the wanted temperature per minute. With smart heating they are wider while nobody is there. */
  wantedLowC: number[];
  wantedHighC: number[];
  /** Room temperature at the end of each minute, 1440 values in °C. */
  tempC: number[];
  /** Temperature of the warm floor, for rooms with floor heating. */
  floorTempC?: number[];
  minC: number;
  maxC: number;
  /** Electricity used by this room's heating and cooling appliances. */
  heatingKWh: number;
  /** Fuel energy used by them. */
  heatingFuelKWh: number;
  /** Heat entering the room per minute, 1440 values in watts each. */
  gains: RoomGains;
  /** Heat needed to hold targetTempC at the coldest moment of the day, in watts. */
  neededHeatW: number;
  /** Heat all the room's heating appliances can give together, in watts. */
  availableHeatW: number;
  /** Heat its air conditioners can take out of the room together, in watts. */
  availableCoolW: number;
}

export interface RoomGains {
  /** From heating appliances; negative while an air conditioner cools. */
  heatersW: number[];
  /** Waste heat of lamps, TV, fridge, cooking. */
  appliancesW: number[];
  peopleW: number[];
  /** Through the windows, and through walls and roof warmed by the sun. */
  sunW: number[];
  /** From the water of a pool in the room; negative when the water is colder. */
  poolW: number[];
  /** Through windows that are opened to cool the room; never positive. */
  airingW: number[];
}

export interface FuelResult {
  kind: HeatSourceKind;
  kWh: number;
  /** In `unit`, e.g. 4.2 m³. */
  amount: number;
  unit: string;
  cost: number;
}

export interface DayResult {
  /** Total house power per minute of the day, 1440 values in watts. */
  totalW: number[];
  /** Outdoor temperature per minute, 1440 values in °C. */
  outsideC: number[];
  appliances: ApplianceResult[];
  rooms: RoomResult[];
  /** Electricity. */
  totalKWh: number;
  /** Fuels and district heat; a heat pump is part of totalKWh. */
  fuels: FuelResult[];
  /** Bought from the grid. */
  electricityCost: number;
  gridKWh: number;
  /** What the solar panels make, per minute in watts; all 0 without panels. */
  solarW: number[];
  solarKWh: number;
  /** Part of solarKWh that the house (or its battery) could not use. */
  solarUnusedKWh: number;
  /** Money for the unused part, when it is sold. */
  soldIncome: number;
  /** Minutes of the day in which there was less electricity than the house needed. */
  shortMinutes: number;
  /** Things in the garden; null when there are none. */
  garden: { kWh: number; fuelKWh: number; cost: number; monthlyCost: number } | null;
  /** Part of totalKWh used for heating and cooling rooms. */
  heatingKWh: number;
  peakW: number;
  /** Minute of the day (0-1439) when peakW is first reached. */
  peakMinute: number;
  /**
   * Highest power if all thermostat heaters that are working in a minute switch
   * on at the same moment. totalW uses their average, so this can be higher than peakW.
   */
  worstCasePeakW: number;
  /** Electricity and fuels, minus the money for sold solar power. All stoves of the house are lit on this day. */
  dailyCost: number;
  /** Takes into account on how many days a week the stoves are lit. */
  monthlyCost: number;
  daysPerMonth: number;
  currency: Tariff["currency"];
}
