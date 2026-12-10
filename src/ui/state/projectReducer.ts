import {
  fitRoom,
  reshape,
  roomArea,
  sourcesFor,
  type Appliance,
  type ApplianceSource,
  type ApplianceType,
  type Climate,
  type Compass,
  type ElectricitySupply,
  type Floor,
  type HeatSource,
  type HeatSourceKind,
  type ModelOptions,
  type Project,
  type Room,
  type Season,
  type SeasonPlan,
} from "../../engine";
import { newHeatSource, usualWarmTimes } from "../../domain/defaults";
import { newAppliance, newRoom } from "../../domain/factories";
import { addMissingRadiators, radiatorPowerW } from "../../domain/heating";
import { addPool, fittedFor, type PoolPlace } from "../../domain/pools";
import { inSeason } from "../../domain/seasons";
import { treesAfterResize } from "../../domain/trees";
import { newId } from "../../domain/ids";

/** The fields that describe how a room keeps its heat; they can be copied between rooms. */
export type RoomHeatField = "insulation" | "walls" | "targetTempC";

/** Every change the UI can make to a project. The reducer is pure and immutable. */
export type ProjectAction =
  | { type: "replace"; project: Project }
  | { type: "renameHouse"; name: string }
  | { type: "setTopFaces"; topFaces: Compass }
  /** Without solar panels, appliances that used only them run on the electricity of the house. */
  | { type: "setElectricity"; patch: Partial<ElectricitySupply> }
  | { type: "setShadow"; shadow: House["shadow"] }
  | { type: "setSmartHeating"; smartHeating: House["smartHeating"] }
  | { type: "addHeatSource"; kind: HeatSourceKind }
  | { type: "updateHeatSource"; kind: HeatSourceKind; patch: Partial<Omit<HeatSource, "kind">> }
  /** Appliances that used it run on electricity afterwards. */
  | { type: "removeHeatSource"; kind: HeatSourceKind }
  /** Lets all radiators and floor heating run on it. */
  | { type: "useHeatSourceEverywhere"; kind: HeatSourceKind }
  | { type: "addMissingRadiators"; source?: ApplianceSource }
  | { type: "addFloor"; floor: Floor }
  | { type: "updateFloor"; floorId: string; patch: Partial<Pick<Floor, "name" | "level">> }
  | { type: "deleteFloor"; floorId: string }
  | { type: "addRoom"; floorId: string }
  /** Walls, windows and doors are fitted when the size changes. */
  | { type: "updateRoom"; roomId: string; patch: Partial<Omit<Room, "id">> }
  | { type: "copyRoomHeat"; fromRoomId: string; toRoomIds: string[]; fields: RoomHeatField[] }
  | { type: "deleteRoom"; roomId: string }
  /** roomId null = the garden. A fuel the appliance needs is added to the house. */
  | { type: "addAppliance"; roomId: string | null; appliance: Appliance }
  /** In the garden, in a room, or in a new pool room. */
  | { type: "addPool"; place: PoolPlace }
  | { type: "updateAppliance"; applianceId: string; patch: Partial<Omit<Appliance, "id">> }
  | { type: "deleteAppliance"; applianceId: string }
  | { type: "setPrice"; pricePerKWh: number }
  /** The hours around the warmest moment follow from the season and the temperature. */
  | { type: "setClimate"; patch: Partial<Climate> }
  /** Shows the house in a season. Without a plan the one of before (or the suggested one) is used. */
  | { type: "setSeason"; season: Season; plan?: SeasonPlan; weatherMoves?: boolean }
  | { type: "setOptions"; patch: Partial<ModelOptions> };

type House = Project["house"];

const mapFloors = (house: House, fn: (floor: Floor) => Floor): House => ({ ...house, floors: house.floors.map(fn) });

const mapRooms = (house: House, fn: (room: Room) => Room): House =>
  mapFloors(house, (floor) => ({ ...floor, rooms: floor.rooms.map(fn) }));

/** Changes every appliance in the rooms and in the garden. */
const mapAppliances = (house: House, fn: (appliance: Appliance) => Appliance): House => ({
  ...mapRooms(house, (room) => ({ ...room, appliances: room.appliances.map(fn) })),
  garden: house.garden.map(fn),
});

/** Doors that led to a room that is gone lead nowhere in particular again. */
function withoutDoorsTo(house: House): House {
  const ids = new Set(house.floors.flatMap((f) => f.rooms).map((r) => r.id));
  return mapRooms(house, (room) => ({
    ...room,
    walls: room.walls.map((w) => ({
      ...w,
      doors: w.doors.map((d) => {
        if (d.leadsTo === undefined || ids.has(d.leadsTo)) return d;
        const { leadsTo: _, open: __, ...rest } = d;
        return rest;
      }),
    })),
  }));
}

const withSource = (house: House, kind: HeatSourceKind): House =>
  house.heatSources.some((s) => s.kind === kind) ? house : { ...house, heatSources: [...house.heatSources, newHeatSource(kind)] };

function withoutSource(appliance: Appliance): Appliance {
  const { source: _, ...rest } = appliance;
  return rest;
}

/** The appliance without a source it cannot use or the house does not have. */
function withValidSource(a: Appliance, house: House): Appliance {
  if (a.source === undefined) return "source" in a ? withoutSource(a) : a;
  const there = a.source === "solar" ? house.electricity.solar !== null : house.heatSources.some((s) => s.kind === a.source);
  return there && sourcesFor(a.type).includes(a.source) ? a : withoutSource(a);
}

/** Heating that serves the whole house; new radiators are connected to it. */
const CENTRAL: readonly HeatSourceKind[] = ["gas", "oil", "pellets", "district", "heat_pump"];

const centralSource = (house: House) => house.heatSources.find((s) => CENTRAL.includes(s.kind))?.kind;

/** A new object that already runs on what fits best to the house. */
export function newApplianceFor(house: House, type: ApplianceType): Appliance {
  const appliance = newAppliance(type);
  const source =
    type === "wood_stove"
      ? "wood"
      : type === "gas_heater"
        ? "bottled_gas"
        : type === "heater" || type === "floor_heating"
          ? centralSource(house)
          : undefined;
  return source ? { ...appliance, source } : appliance;
}

/** One more radiator for a room, strong enough to heat it alone. */
export function extraRadiator(project: Project, room: Room): Appliance {
  const radiator = newApplianceFor(project.house, "heater");
  const names = new Set(room.appliances.map((a) => a.name));
  let name = radiator.name;
  for (let n = 2; names.has(name); n++) name = `${radiator.name} ${n}`;
  return { ...radiator, name, powerW: radiatorPowerW(project, room.id) };
}

/** Floor heating cannot give more than this per m², or the floor gets too warm to walk on. */
const FLOOR_HEATING_W_PER_M2 = 100;

/** Floor heating for a room, as strong as it needs. */
export function floorHeatingFor(project: Project, room: Room): Appliance {
  const most = Math.max(100, Math.floor((roomArea(room) * FLOOR_HEATING_W_PER_M2) / 50) * 50);
  return { ...newApplianceFor(project.house, "floor_heating"), powerW: Math.min(most, radiatorPowerW(project, room.id)) };
}

function updateHouse(house: House, action: ProjectAction): House {
  switch (action.type) {
    case "renameHouse":
      return { ...house, name: action.name };
    case "setTopFaces":
      return { ...house, topFaces: action.topFaces };

    case "setElectricity": {
      const next = { ...house, electricity: { ...house.electricity, ...action.patch } };
      return next.electricity.solar ? next : mapAppliances(next, (a) => (a.source === "solar" ? withoutSource(a) : a));
    }
    case "setShadow":
      return { ...house, shadow: action.shadow };
    case "setSmartHeating":
      return { ...house, smartHeating: action.smartHeating };
    case "addHeatSource":
      return withSource(house, action.kind);
    case "updateHeatSource":
      return { ...house, heatSources: house.heatSources.map((s) => (s.kind === action.kind ? { ...s, ...action.patch } : s)) };
    case "removeHeatSource":
      return mapAppliances({ ...house, heatSources: house.heatSources.filter((s) => s.kind !== action.kind) }, (a) =>
        a.source === action.kind ? withoutSource(a) : a,
      );
    case "useHeatSourceEverywhere":
      return mapAppliances(withSource(house, action.kind), (a) =>
        a.type === "heater" || a.type === "floor_heating" ? { ...a, source: action.kind } : a,
      );

    case "addFloor":
      return { ...house, floors: [...house.floors, action.floor] };
    case "updateFloor":
      return mapFloors(house, (f) => (f.id === action.floorId ? { ...f, ...action.patch } : f));
    case "deleteFloor":
      return withoutDoorsTo({ ...house, floors: house.floors.filter((f) => f.id !== action.floorId) });

    case "addRoom":
      return mapFloors(house, (f) => (f.id === action.floorId ? { ...f, rooms: [...f.rooms, newRoom()] } : f));
    case "updateRoom":
      return mapRooms(house, (r) => {
        if (r.id !== action.roomId) return r;
        const next = { ...r, ...action.patch };
        if (action.patch.appliances) next.appliances = next.appliances.map((a) => withValidSource(a, house));
        const resized =
          next.lengthM !== r.lengthM ||
          next.widthM !== r.widthM ||
          next.ceilingHeightM !== r.ceilingHeightM ||
          next.roof !== r.roof ||
          next.shape !== r.shape;
        if (!resized) return next;
        if (!action.patch.trees) next.trees = treesAfterResize(r, next);
        return fitRoom(next);
      });
    case "copyRoomHeat": {
      const from = house.floors.flatMap((f) => f.rooms).find((r) => r.id === action.fromRoomId);
      if (!from) return house;
      return mapRooms(house, (r) => {
        if (!action.toRoomIds.includes(r.id)) return r;
        const next = { ...r };
        if (action.fields.includes("insulation")) next.insulation = from.insulation;
        if (action.fields.includes("targetTempC")) next.targetTempC = from.targetTempC;
        if (!action.fields.includes("walls")) return next;
        // The same walls in the shape of the other room; every window and door needs its own id.
        const { walls } = reshape(from, { shape: r.shape, roof: r.roof });
        next.walls = walls.map((wall) => ({
          ...wall,
          windows: wall.windows.map((w) => ({ ...w, id: newId() })),
          // Behind the doors of the other room are other rooms.
          doors: wall.doors.map(({ leadsTo: _, open: __, ...d }) => ({ ...d, id: newId() })),
        }));
        return fitRoom(next);
      });
    }
    case "deleteRoom":
      return withoutDoorsTo(mapFloors(house, (f) => ({ ...f, rooms: f.rooms.filter((r) => r.id !== action.roomId) })));

    case "addAppliance": {
      const { appliance, roomId } = action;
      const fuel = appliance.source !== undefined && appliance.source !== "solar" ? appliance.source : undefined;
      const next = fuel ? withSource(house, fuel) : house;
      if (roomId === null) return { ...next, garden: [...next.garden, appliance] };
      return mapRooms(next, (r) => (r.id === roomId ? { ...r, appliances: [...r.appliances, fittedFor(appliance, r)] } : r));
    }
    case "updateAppliance":
      return mapAppliances(house, (a) => (a.id === action.applianceId ? withValidSource({ ...a, ...action.patch }, house) : a));
    case "deleteAppliance":
      return {
        ...mapRooms(house, (r) => ({ ...r, appliances: r.appliances.filter((a) => a.id !== action.applianceId) })),
        garden: house.garden.filter((a) => a.id !== action.applianceId),
      };

    default:
      return house;
  }
}

export function projectReducer(project: Project, action: ProjectAction): Project {
  switch (action.type) {
    case "replace":
      return action.project;
    case "setPrice":
      return { ...project, tariff: { ...project.tariff, pricePerKWh: action.pricePerKWh } };
    case "setClimate": {
      const climate = { ...project.climate, ...action.patch };
      const decides = action.patch.season !== undefined || action.patch.warmestC !== undefined;
      return { ...project, climate: decides ? { ...climate, ...usualWarmTimes(climate) } : climate };
    }
    case "addPool":
      return addPool(project, action.place, centralSource(project.house));
    case "setSeason":
      return inSeason(project, action.season, action.plan, action.weatherMoves);
    case "setOptions":
      return { ...project, options: { ...project.options, ...action.patch } };
    case "addMissingRadiators":
      return addMissingRadiators(project, action.source);
    default:
      return { ...project, house: updateHouse(project.house, action) };
  }
}
