import type { Appliance, ApplianceType, Climate, Floor, Project, Room } from "../../engine";
import { newAppliance, newFloor, newRoom } from "../../domain/factories";

/** The fields that describe how a room keeps its heat; they can be copied between rooms. */
export type RoomHeatField = "insulation" | "outsideWalls" | "targetTempC";

/** Every change the UI can make to a project. The reducer is pure and immutable. */
export type ProjectAction =
  | { type: "replace"; project: Project }
  | { type: "renameHouse"; name: string }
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
  | { type: "setClimate"; patch: Partial<Climate> };

type House = Project["house"];

const mapFloors = (house: House, fn: (floor: Floor) => Floor): House => ({ ...house, floors: house.floors.map(fn) });

const mapRooms = (house: House, fn: (room: Room) => Room): House =>
  mapFloors(house, (floor) => ({ ...floor, rooms: floor.rooms.map(fn) }));

const mapAppliances = (house: House, fn: (appliance: Appliance) => Appliance): House =>
  mapRooms(house, (room) => ({ ...room, appliances: room.appliances.map(fn) }));

function updateHouse(house: House, action: ProjectAction): House {
  switch (action.type) {
    case "renameHouse":
      return { ...house, name: action.name };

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
      return mapRooms(house, (r) => (r.id === action.roomId ? { ...r, ...action.patch } : r));
    case "copyRoomHeat": {
      const from = house.floors.flatMap((f) => f.rooms).find((r) => r.id === action.fromRoomId);
      if (!from) return house;
      const patch = Object.fromEntries(action.fields.map((field) => [field, from[field]]));
      return mapRooms(house, (r) => (action.toRoomIds.includes(r.id) ? { ...r, ...patch } : r));
    }
    case "deleteRoom":
      return mapFloors(house, (f) => ({ ...f, rooms: f.rooms.filter((r) => r.id !== action.roomId) }));

    case "addAppliance":
      return mapRooms(house, (r) =>
        r.id === action.roomId ? { ...r, appliances: [...r.appliances, newAppliance(action.applianceType)] } : r,
      );
    case "updateAppliance":
      return mapAppliances(house, (a) => (a.id === action.applianceId ? { ...a, ...action.patch } : a));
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
    default:
      return { ...project, house: updateHouse(project.house, action) };
  }
}
