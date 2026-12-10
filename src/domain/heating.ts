import { heatDemandW, isClimateAppliance, isCooling, type HeatSourceKind, type Project, type Room } from "../engine";
import { newAppliance } from "./factories";

export const allRooms = (project: Project): Room[] => project.house.floors.flatMap((f) => f.rooms);

export const hasHeating = (room: Room): boolean => room.appliances.some((a) => isClimateAppliance(a.type) && !isCooling(a));

export const roomsWithoutHeating = (project: Project): Room[] => allRooms(project).filter((r) => !hasHeating(r));

/** Power for a new radiator: 1.5 times what the coldest hour needs, in steps of 250 W, at least 500 W. */
export function radiatorPowerW(project: Project, roomId: string): number {
  const demand = heatDemandW(project.house, Math.min(project.climate.coldestC, project.climate.warmestC), project.climate.groundC).get(roomId) ?? 0;
  return Math.max(500, Math.ceil((demand * 1.5) / 250) * 250);
}

/** Adds a radiator of fitting size to every room that has no heating yet. */
export function addMissingRadiators(project: Project, source?: HeatSourceKind): Project {
  const missing = new Map(roomsWithoutHeating(project).map((r) => [r.id, radiatorPowerW(project, r.id)]));
  return mapProjectRooms(project, (room) => {
    const powerW = missing.get(room.id);
    if (powerW === undefined) return room;
    return { ...room, appliances: [...room.appliances, { ...newAppliance("heater"), powerW, ...(source && { source }) }] };
  });
}

export const mapProjectRooms = (project: Project, fn: (room: Room) => Room): Project => ({
  ...project,
  house: { ...project.house, floors: project.house.floors.map((f) => ({ ...f, rooms: f.rooms.map(fn) })) },
});
