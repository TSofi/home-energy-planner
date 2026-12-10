import { wallCompass, type Compass, type Room, type Surface, roomSurfaces } from "../engine";
import { COMPASS_LABELS } from "./glossary";

/** "South", or "South (inner)" for the walls at the inner corner of an L-shaped room. */
export const surfaceName = (topFaces: Compass, s: Surface): string =>
  `${COMPASS_LABELS[wallCompass(topFaces, s.side)]}${s.inner ? " (inner)" : ""}`;

/** "South wall", "North roof side". */
export const surfaceTitle = (topFaces: Compass, s: Surface): string => `${surfaceName(topFaces, s)} ${s.kind === "roof" ? "roof side" : "wall"}`;

const plural = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

/** For example "2 outside walls, 1 window, 1 door". */
export function wallsText(room: Room): string {
  const walls = roomSurfaces(room).filter((s) => s.kind === "wall");
  return [
    plural(walls.filter((s) => room.walls[s.index].outside).length, "outside wall"),
    plural(room.walls.reduce((n, w) => n + w.windows.length, 0), "window"),
    plural(room.walls.reduce((n, w) => n + w.doors.length, 0), "door"),
  ].join(", ");
}
