import { useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import {
  MIN_WINDOW_CM,
  WALL_INDEXES,
  compassDegrees,
  fitRoomWindows,
  fitWindow,
  wallCompass,
  wallLengthM,
  windowsOverlap,
  type Compass,
  type Room,
  type RoomWindow,
  type SunPosition,
} from "../../engine";
import { HEIGHT_RANGE, WALL_RANGE } from "../../domain/validate";
import { COMPASS_LABELS } from "../glossary";
import {
  SCENE,
  dragAlong,
  dragOnWall,
  frameFor,
  isBackWall,
  onWallPoint,
  placeAppliances,
  project,
  projectVector,
  sunDirection,
  sunPatch,
  temperatureColor,
  type Frame,
  type Point2,
  type Point3,
  type View,
} from "../room3d";

export type Selection = { kind: "room" } | { kind: "wall"; wall: number } | { kind: "window"; wall: number; id: string };

type SizeKey = "lengthM" | "widthM" | "ceilingHeightM";
type Corner = { right: boolean; top: boolean };

type DragStart =
  /** Turning the room; `select` is what a click without movement selects. */
  | { kind: "turn"; select?: Selection }
  | { kind: "size"; key: SizeKey; axis: Point3; factor: number }
  | { kind: "window"; wall: number; id: string; corner?: Corner };
type Drag = DragStart & { x: number; y: number; room: Room; view: View; moved: boolean };

/** Smaller movements (in picture pixels) are a click. */
const CLICK_DISTANCE = 5;

interface Props {
  room: Room;
  topFaces: Compass;
  yaw: number;
  onYaw: (yaw: number) => void;
  selection: Selection;
  onSelect: (selection: Selection) => void;
  /** Called once before a drag changes the room, so it can be undone as one step. */
  onDragStart: () => void;
  onChange: (patch: Partial<Room>) => void;
  /** What is going on in the room at the chosen time. */
  roomC: number;
  sun: SunPosition;
  /** Direct sunlight, W/m²; 0 when overcast or not counted. */
  beam: number;
  /** Share of full power by appliance id, 0-1. */
  running: Map<string, number>;
  adults: number;
  children: number;
}

const snap = (metres: number) => Math.round(metres * 20) / 20;
const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));
const points = (list: Point2[]) => list.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

export function RoomScene(props: Props) {
  const { room, topFaces, yaw, selection, roomC, sun, beam } = props;
  const svg = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  // While a wall is dragged the picture keeps its scale, so the wall stays under the mouse.
  const frame: Frame = drag && drag.kind !== "turn" ? drag.view : frameFor(room);
  const view: View = { ...frame, yaw };
  const at = (p: Point3) => project(view, room, p);
  const wallPoint = (wall: number, u: number, z: number) => at(onWallPoint(room, wall, u, z));
  const rect = (wall: number, u: number, z: number, w: number, h: number) =>
    [wallPoint(wall, u, z), wallPoint(wall, u + w, z), wallPoint(wall, u + w, z + h), wallPoint(wall, u, z + h)];

  const { lengthM: l, widthM: w, ceilingHeightM: h } = room;
  const walls = WALL_INDEXES.map((i) => ({ i, back: isBackWall(view, i), ...room.walls[i] }));
  const placed = useMemo(() => placeAppliances(room), [room]);
  const direction = sunDirection(sun, compassDegrees(topFaces));
  const floorHeating = room.appliances.filter((a) => a.type === "floor_heating");
  const floorShare = Math.max(0, ...floorHeating.map((a) => props.running.get(a.id) ?? 0));

  const toScene = (e: PointerEvent): Point2 => {
    const box = svg.current!.getBoundingClientRect();
    return [((e.clientX - box.left) / box.width) * SCENE.width, ((e.clientY - box.top) / box.height) * SCENE.height];
  };
  const start = (what: DragStart) => (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    svg.current!.setPointerCapture(e.pointerId);
    const [x, y] = toScene(e);
    if (what.kind === "window") props.onSelect({ kind: "window", wall: what.wall, id: what.id });
    setDrag({ ...what, x, y, room, view, moved: false });
  };

  const onMove = (e: PointerEvent) => {
    if (!drag) return;
    const [x, y] = toScene(e);
    const [dx, dy] = [x - drag.x, y - drag.y];
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < CLICK_DISTANCE) return;
      if (drag.kind !== "turn") props.onDragStart();
      setDrag({ ...drag, moved: true });
    }
    if (drag.kind === "turn") {
      props.onYaw(((((drag.view.yaw - dx * 0.4) % 360) + 540) % 360) - 180);
    } else if (drag.kind === "size") {
      const range = drag.key === "ceilingHeightM" ? HEIGHT_RANGE : WALL_RANGE;
      const size = clamp(snap(drag.room[drag.key] + drag.factor * dragAlong(drag.view, drag.axis, dx, dy)), range.min, range.max);
      // Always from the room as it was at the start: windows get their size back when the wall grows again.
      const next = fitRoomWindows({ ...drag.room, [drag.key]: size });
      props.onChange({ [drag.key]: size, walls: next.walls });
    } else {
      const moved = dragOnWall(drag.view, drag.wall, dx, dy);
      const old = drag.room.walls[drag.wall].windows.find((o) => o.id === drag.id);
      if (!moved || !old) return;
      const next = dragWindow(drag.room, drag.wall, old, Math.round(moved.u * 20) * 5, Math.round(moved.z * 20) * 5, drag.corner);
      if (drag.room.walls[drag.wall].windows.some((o) => o.id !== old.id && windowsOverlap(o, next))) return;
      props.onChange({
        walls: drag.room.walls.map((wall, i) => (i === drag.wall ? { ...wall, windows: wall.windows.map((o) => (o.id === old.id ? next : o)) } : wall)),
      });
    }
  };

  const onUp = () => {
    if (drag?.kind === "turn" && !drag.moved && drag.select) props.onSelect(drag.select);
    setDrag(null);
  };

  const drawWindow = (wall: number, win: RoomWindow, back: boolean) => {
    const [u, z, ww, wh] = [win.fromLeftCm / 100, win.sillCm / 100, win.widthCm / 100, win.heightCm / 100];
    const selected = selection.kind === "window" && selection.id === win.id;
    const shape = rect(wall, u, z, ww, wh);
    return (
      <g key={win.id} className={`scene-window ${back ? "back" : "front"} ${selected ? "selected" : ""}`}>
        <polygon className="glass" points={points(shape)} onPointerDown={start({ kind: "window", wall, id: win.id })}>
          <title>{`Window ${win.widthCm} × ${win.heightCm} cm. Drag to move it.`}</title>
        </polygon>
        <polyline className="frame" points={points([wallPoint(wall, u + ww / 2, z), wallPoint(wall, u + ww / 2, z + wh)])} />
      </g>
    );
  };

  /** Drawn last, so that the handles are never covered. */
  const windowHandles = () => {
    if (selection.kind !== "window") return null;
    const win = room.walls[selection.wall]?.windows.find((o) => o.id === selection.id);
    if (!win) return null;
    const corners: Corner[] = [{ right: false, top: false }, { right: true, top: false }, { right: true, top: true }, { right: false, top: true }];
    return corners.map((corner) => {
      const [x, y] = wallPoint(
        selection.wall,
        (win.fromLeftCm + (corner.right ? win.widthCm : 0)) / 100,
        (win.sillCm + (corner.top ? win.heightCm : 0)) / 100,
      );
      return (
        <rect
          key={`${corner.right}${corner.top}`}
          className="handle"
          x={x - 7}
          y={y - 7}
          width={14}
          height={14}
          rx={3}
          onPointerDown={start({ kind: "window", wall: selection.wall, id: win.id, corner })}
        >
          <title>Drag to change the window size</title>
        </rect>
      );
    });
  };

  /** A double arrow that pulls a wall (or the ceiling) along `axis`. */
  const sizeHandle = (key: SizeKey, position: Point3, axis: Point3, factor: number, label: string) => {
    const [x, y] = at(position);
    const [ax, ay] = projectVector(view, axis);
    const angle = (Math.atan2(ay, ax) * 180) / Math.PI;
    return (
      <g key={key} className="size-handle" data-size={key} transform={`translate(${x} ${y}) rotate(${angle})`} onPointerDown={start({ kind: "size", key, axis, factor })}>
        <title>{`Drag to change the ${label}`}</title>
        <circle r={15} />
        <path d="M-9,0H9M-9,0l4,-4M-9,0l4,4M9,0l-4,-4M9,0l-4,4" />
      </g>
    );
  };

  const sizeLabel = (key: string, metres: number, position: Point3) => {
    const [x, y] = at(position);
    return (
      <text key={key} className="size-label" x={x} y={y + 5} textAnchor="middle">
        {metres.toFixed(2)} m
      </text>
    );
  };

  // Every edge nearest to the viewer shows its own length and has an arrow to pull that wall.
  const frontX = isBackWall(view, 1) ? 0 : l;
  const frontY = isBackWall(view, 2) ? 0 : w;
  const [backX, backY] = [l - frontX, w - frontY];
  const near = (front: number, size: number) => (front === 0 ? size * 0.8 : size * 0.2);
  // The room stays centred, so a wall moves only half as far as the room grows.
  const handles: ReactNode[] = [
    sizeLabel("width", w, [frontX, w / 2, 0]),
    sizeLabel("length", l, [l / 2, frontY, 0]),
    sizeLabel("height", h, [backX, backY, h / 2]),
    sizeHandle("lengthM", [frontX, near(frontY, w), 0], [frontX === l ? 1 : -1, 0, 0], 2, "length of the room"),
    sizeHandle("widthM", [near(frontX, l), frontY, 0], [0, frontY === w ? 1 : -1, 0], 2, "width of the room"),
    sizeHandle("ceilingHeightM", [backX, backY, h], [0, 0, 1], 1, "height of the room"),
  ];

  const drawWall = ({ i, back, outside, windows }: (typeof walls)[number]) => {
    const length = wallLengthM(room, i);
    const selected = selection.kind === "wall" && selection.wall === i;
    const [x, y] = back ? wallPoint(i, length / 2, h) : wallPoint(i, length / 2, 0);
    return (
      <g key={i} className={`scene-wall ${back ? "back" : "front"} ${outside ? "outside" : "inside"} ${selected ? "selected" : ""}`}>
        <polygon points={points(rect(i, 0, 0, length, h))} onPointerDown={start({ kind: "turn", select: { kind: "wall", wall: i } })}>
          {back && <title>{`${COMPASS_LABELS[wallCompass(topFaces, i)]} wall, ${outside ? "outdoors behind it" : "a room behind it"}`}</title>}
        </polygon>
        {back && placed.filter((p) => p.wall === i).map(drawAppliance)}
        {outside && windows.map((win) => drawWindow(i, win, back))}
        <text className="wall-name" x={x} y={back ? y - 12 : y + 34} textAnchor="middle" onPointerDown={start({ kind: "turn", select: { kind: "wall", wall: i } })}>
          {COMPASS_LABELS[wallCompass(topFaces, i)]}
        </text>
      </g>
    );
  };

  const drawAppliance = (p: (typeof placed)[number]) => {
    const share = props.running.get(p.appliance.id) ?? 0;
    const cool = p.appliance.type === "ac" && p.appliance.acMode !== "heat";
    return (
      <polygon
        key={p.appliance.id}
        className={`scene-appliance ${cool ? "cool" : "heat"}`}
        style={{ ["--share" as string]: `${Math.round(share * 100)}%` }}
        points={points(rect(p.wall, p.u, p.z, p.w, p.h))}
      >
        <title>{`${p.appliance.name}: ${Math.round(share * 100)}% of full power`}</title>
      </polygon>
    );
  };

  const people = [...Array<number>(Math.min(props.adults, 6)).fill(1.7), ...Array<number>(Math.min(props.children, 6)).fill(1.1)];
  const sunAt = (() => {
    const far = Math.min(420, SCENE.height) / view.scale;
    const [x, y] = at([l / 2 + direction[0] * far, w / 2 + direction[1] * far, h / 2 + direction[2] * far]);
    return [clamp(x, 40, SCENE.width - 40), clamp(y, 40, SCENE.height - 40)];
  })();
  const daylight = clamp((sun.elevation + 6) / 20, 0, 1);

  return (
    <svg
      ref={svg}
      className={`room-scene ${drag ? "dragging" : ""}`}
      viewBox={`0 0 ${SCENE.width} ${SCENE.height}`}
      role="group"
      aria-label={`3D view of ${room.name}, ${roomC.toFixed(1)} °C. All sizes can also be changed in the fields next to it.`}
      style={{ ["--daylight" as string]: `${Math.round(daylight * 100)}%`, ["--room-color" as string]: temperatureColor(roomC) }}
      onPointerDown={start({ kind: "turn" })}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => setDrag(null)}
    >
      <rect className="sky" width={SCENE.width} height={SCENE.height} />
      {sun.elevation > 0 && (
        <g className={beam > 0 ? "sun" : "sun hidden-sun"}>
          <circle cx={sunAt[0]} cy={sunAt[1]} r={20} />
          <circle className="glow" cx={sunAt[0]} cy={sunAt[1]} r={32} />
        </g>
      )}

      <polygon className="scene-floor" points={points([at([0, 0, 0]), at([l, 0, 0]), at([l, w, 0]), at([0, w, 0])])} onPointerDown={start({ kind: "turn", select: { kind: "room" } })} />
      {floorHeating.length > 0 && (
        <g className="floor-pipes" style={{ ["--share" as string]: `${Math.round(floorShare * 100)}%` }}>
          {Array.from({ length: 9 }, (_, k) => ((k + 0.5) / 9) * w).map((y) => (
            <polyline key={y} points={points([at([l * 0.06, y, 0]), at([l * 0.94, y, 0])])} />
          ))}
        </g>
      )}
      {beam > 0 &&
        walls.flatMap(({ i, outside, windows }) =>
          outside
            ? windows.map((win) => {
                const spot = sunPatch(room, i, win, direction);
                return spot && <polygon key={win.id} className="sun-patch" points={points(spot.map(([x, y]) => at([x, y, 0])))} />;
              })
            : [],
        )}
      {walls.filter((x) => x.back).map(drawWall)}
      {people.map((height, k) => {
        const [x, y] = at([(l * (k + 1)) / (people.length + 1), w * 0.6, 0]);
        const tall = height * Math.cos((32 * Math.PI) / 180) * view.scale;
        return (
          <g key={k} className="scene-person">
            <circle cx={x} cy={y - tall * 0.87} r={tall * 0.12} />
            <rect x={x - tall * 0.14} y={y - tall * 0.72} width={tall * 0.28} height={tall * 0.72} rx={tall * 0.13} />
          </g>
        );
      })}
      {walls.filter((x) => !x.back).map(drawWall)}
      {handles}
      {windowHandles()}
    </svg>
  );
}

/** The window after dragging it, or one of its corners, by `du` / `dz` centimetres. */
export function dragWindow(room: Room, wall: number, old: RoomWindow, du: number, dz: number, corner?: Corner): RoomWindow {
  const length = Math.floor(wallLengthM(room, wall) * 100);
  const height = Math.floor(room.ceilingHeightM * 100);
  if (!corner) return fitWindow({ ...old, fromLeftCm: old.fromLeftCm + du, sillCm: old.sillCm + dz }, length, height);
  const next = { ...old };
  const right = old.fromLeftCm + old.widthCm;
  const top = old.sillCm + old.heightCm;
  if (corner.right) next.widthCm = clamp(old.widthCm + du, MIN_WINDOW_CM, length - old.fromLeftCm);
  else {
    next.fromLeftCm = clamp(old.fromLeftCm + du, 0, right - MIN_WINDOW_CM);
    next.widthCm = right - next.fromLeftCm;
  }
  if (corner.top) next.heightCm = clamp(old.heightCm + dz, MIN_WINDOW_CM, height - old.sillCm);
  else {
    next.sillCm = clamp(old.sillCm + dz, 0, top - MIN_WINDOW_CM);
    next.heightCm = top - next.sillCm;
  }
  return next;
}
