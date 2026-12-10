import type { Room, RoomWindow } from "./types";

/** Walls in the order of room.walls: clockwise on the plan. */
export const WALL_INDEXES = [0, 1, 2, 3] as const;

export const roomArea = (room: Pick<Room, "lengthM" | "widthM">): number => room.lengthM * room.widthM;

/** Top and bottom wall (0, 2) have the room's length, right and left (1, 3) its width. */
export const wallLengthM = (room: Pick<Room, "lengthM" | "widthM">, wall: number): number =>
  wall % 2 === 0 ? room.lengthM : room.widthM;

export const windowAreaM2 = (w: Pick<RoomWindow, "widthCm" | "heightCm">): number => (w.widthCm * w.heightCm) / 10_000;

export const MIN_WINDOW_CM = 20;

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** The window made small enough for the wall and moved inside it. */
export function fitWindow(window: RoomWindow, wallLengthCm: number, wallHeightCm: number): RoomWindow {
  const widthCm = clamp(window.widthCm, Math.min(MIN_WINDOW_CM, wallLengthCm), wallLengthCm);
  const heightCm = clamp(window.heightCm, Math.min(MIN_WINDOW_CM, wallHeightCm), wallHeightCm);
  return {
    ...window,
    widthCm,
    heightCm,
    fromLeftCm: clamp(window.fromLeftCm, 0, wallLengthCm - widthCm),
    sillCm: clamp(window.sillCm, 0, wallHeightCm - heightCm),
  };
}

/** The room with all windows fitted into its walls; call after changing the room's size. */
export function fitRoomWindows(room: Room): Room {
  const height = Math.floor(room.ceilingHeightM * 100);
  return {
    ...room,
    walls: room.walls.map((wall, i) => ({
      ...wall,
      windows: wall.windows.map((w) => fitWindow(w, Math.floor(wallLengthM(room, i) * 100), height)),
    })),
  };
}

export function windowsOverlap(a: RoomWindow, b: RoomWindow): boolean {
  return (
    a.fromLeftCm < b.fromLeftCm + b.widthCm &&
    b.fromLeftCm < a.fromLeftCm + a.widthCm &&
    a.sillCm < b.sillCm + b.heightCm &&
    b.sillCm < a.sillCm + a.heightCm
  );
}
