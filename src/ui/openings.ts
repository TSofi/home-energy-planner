import { boxesOverlap, doorBox, fitBox, roomSurfaces, wallLengthCm, type Box, type Room, type Surface } from "../engine";

/** Everything else on a wall that takes up space. */
export const otherBoxes = (wall: Room["walls"][number], exceptId: string): Box[] => [
  ...wall.windows.filter((o) => o.id !== exceptId),
  ...wall.doors.filter((o) => o.id !== exceptId).map(doorBox),
];

/** First free place on a wall from the left, with the largest of the widths that fits. */
function freePlace(room: Room, s: Surface, widths: number[], heightCm: number, sillCm: number): Box | null {
  for (const widthCm of widths) {
    for (let fromLeftCm = 20; fromLeftCm + widthCm <= wallLengthCm(s); fromLeftCm += 10) {
      const box = fitBox({ widthCm, heightCm, fromLeftCm, sillCm }, s);
      if (!otherBoxes(room.walls[s.index], "").some((o) => boxesOverlap(o, box))) return box;
    }
  }
  return null;
}

export const placeForWindow = (room: Room, s: Surface): Box | null => {
  if (!room.walls[s.index].outside) return null;
  return s.kind === "roof" ? freePlace(room, s, [100, 60, 30], 120, 60) : freePlace(room, s, [140, 100, 60, 30], 130, 90);
};

export const placeForDoor = (room: Room, s: Surface): Box | null =>
  s.kind === "roof" ? null : freePlace(room, s, room.walls[s.index].outside ? [100, 80] : [80, 70], 200, 0);

/** The wall a new window or door goes to: the chosen one if it has space, else the first one that has. */
export function wallFor(room: Room, chosen: number | null, place: (room: Room, s: Surface) => Box | null): { surface: Surface; box: Box } | null {
  const surfaces = roomSurfaces(room);
  const order = [...(chosen !== null && surfaces[chosen] ? [surfaces[chosen]] : []), ...surfaces];
  for (const surface of order) {
    const box = place(room, surface);
    if (box) return { surface, box };
  }
  return null;
}
