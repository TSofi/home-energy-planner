import {
  canUseSource,
  fitRoomWindows,
  type Appliance,
  type ApplianceType,
  type Climate,
  type Compass,
  type Floor,
  type HeatSource,
  type HeatSourceKind,
  type ModelOptions,
  type Project,
  type Room,
} from "../../engine";
import { newHeatSource } from "../../domain/defaults";
import { newAppliance, newFloor, newRoom } from "../../domain/factories";
import { addMissingRadiators } from "../../domain/heating";
import { newId } from "../../domain/ids";

/** The fields that describe how a room keeps its heat; they can be copied between rooms. */
export type RoomHeatField = "insulation" | "walls" | "targetTempC";

/** Every change the UI can make to a project. The reducer is pure and immutable. */
export type ProjectAction =
  | { type: "replace"; project: Project }
  | { type: "renameHouse"; name: string }
  | { type: "setTopFaces"; topFaces: Compass }
  | { type: "addHeatSource"; kind: HeatSourceKind }
  | { type: "updateHeatSource"; kind: HeatSourceKind; patch: Partial<Omit<HeatSource, "kind">> }
  /** Appliances that used it run on electricity afterwards. */
  | { type: "removeHeatSource"; kind: HeatSourceKind }
  /** Lets all radiators and floor heating run on it. */
  | { type: "useHeatSourceEverywhere"; kind: HeatSourceKind }
  | { type: "addMissingRadiators"; kind?: HeatSourceKind }
  | { type: "addFloor" }
  | { type: "updateFloor"; floorId: string; patch: Partial<Pick<Floor, "name" | "level">> }
  | { type: "deleteFloor"; floorId: string }
  | { type: "addRoom"; floorId: string }
  | { type: "updateRoom"; roomId: string; patch: Partial<Omit<Room, "id" | "appliances">> }
  | { type: "copyRoomHeat"; fromRoomId: string; toRoomIds: string[]; fields: RoomHeatField[] }
  | { type: "deleteRoom"; roomId: string }
  | { type: "addAppliance"; roomId: string; applianceType: ApplianceType }
  | { type: "updateAppliance"; applianceId: string; patch: Partial<Omit<Appliance, "id">> }
  | { type: "deleteAppliance"; applianceId: string }
  | { type: "setPrice"; pricePerKWh: number }
  | { type: "setClimate"; patch: Partial<Climate> }
  | { type: "setOptions"; patch: Partial<ModelOptions> };

type House = Project["house"];

const mapFloors = (house: House, fn: (floor: Floor) => Floor): House => ({ ...house, floors: house.floors.map(fn) });

const mapRooms = (house: House, fn: (room: Room) => Room): House =>
  mapFloors(house, (floor) => ({ ...floor, rooms: floor.rooms.map(fn) }));

const mapAppliances = (house: House, fn: (appliance: Appliance) => Appliance): House =>
  mapRooms(house, (room) => ({ ...room, appliances: room.appliances.map(fn) }));

const withSource = (house: House, kind: HeatSourceKind): House =>
  house.heatSources.some((s) => s.kind === kind) ? house : { ...house, heatSources: [...house.heatSources, newHeatSource(kind)] };

/** Central heating of the house, which new radiators are connected to. */
const centralSource = (house: House) => house.heatSources.find((s) => s.kind !== "wood")?.kind;

/** What a new appliance of this type runs on; undefined = electricity. */
function sourceForNew(house: House, type: ApplianceType): HeatSourceKind | undefined {
  if (type === "wood_stove") return "wood";
  return type === "heater" || type === "floor_heating" ? centralSource(house) : undefined;
}

function withoutSource(appliance: Appliance): Appliance {
  const { source: _, ...rest } = appliance;
  return rest;
}

function updateHouse(house: House, action: ProjectAction): House {
  switch (action.type) {
    case "renameHouse":
      return { ...house, name: action.name };

    case "setTopFaces":
      return { ...house, topFaces: action.topFaces };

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

    case "addFloor": {
      const level = house.floors.length === 0 ? 0 : Math.max(...house.floors.map((f) => f.level)) + 1;
      return { ...house, floors: [...house.floors, newFloor(level)] };
    }
    case "updateFloor":
      return mapFloors(house, (f) => (f.id === action.floorId ? { ...f, ...action.patch } : f));
    case "deleteFloor":
      return { ...house, floors: house.floors.filter((f) => f.id !== action.floorId) };

    case "addRoom":
      return mapFloors(house, (f) => (f.id === action.floorId ? { ...f, rooms: [...f.rooms, newRoom()] } : f));
    case "updateRoom":
      return mapRooms(house, (r) => {
        if (r.id !== action.roomId) return r;
        const next = { ...r, ...action.patch };
        const resized = next.lengthM !== r.lengthM || next.widthM !== r.widthM || next.ceilingHeightM !== r.ceilingHeightM;
        return resized ? fitRoomWindows(next) : next;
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
        // Every window needs its own id, and has to fit into the other room.
        next.walls = from.walls.map((wall) => ({ ...wall, windows: wall.windows.map((w) => ({ ...w, id: newId() })) }));
        return fitRoomWindows(next);
      });
    }
    case "deleteRoom":
      return mapFloors(house, (f) => ({ ...f, rooms: f.rooms.filter((r) => r.id !== action.roomId) }));

    case "addAppliance": {
      const source = sourceForNew(house, action.applianceType);
      const appliance = { ...newAppliance(action.applianceType), ...(source && { source }) };
      return mapRooms(source ? withSource(house, source) : house, (r) =>
        r.id === action.roomId ? { ...r, appliances: [...r.appliances, appliance] } : r,
      );
    }
    case "updateAppliance": {
      const becomesStove = action.patch.type === "wood_stove";
      return mapAppliances(becomesStove ? withSource(house, "wood") : house, (a) => {
        if (a.id !== action.applianceId) return a;
        const next = { ...a, ...action.patch };
        if (becomesStove) next.source = "wood";
        return next.source === undefined || !canUseSource(next.type) ? withoutSource(next) : next;
      });
    }
    case "deleteAppliance":
      return mapRooms(house, (r) => ({ ...r, appliances: r.appliances.filter((a) => a.id !== action.applianceId) }));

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
    case "setClimate":
      return { ...project, climate: { ...project.climate, ...action.patch } };
    case "setOptions":
      return { ...project, options: { ...project.options, ...action.patch } };
    case "addMissingRadiators":
      return addMissingRadiators(project, action.kind);
    default:
      return { ...project, house: updateHouse(project.house, action) };
  }
}
