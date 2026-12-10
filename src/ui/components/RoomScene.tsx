import { useId, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import {
  MIN_WINDOW_CM,
  compassDegrees,
  doorBox,
  fitBox,
  fitRoom,
  fitWindow,
  footprint,
  freeHeightCm,
  isCooling,
  boxesOverlap,
  crownOf,
  roomSurfaces,
  sunDirection,
  wallLengthCm,
  type Box,
  type Compass,
  type Door,
  type Point2,
  type Point3,
  type Room,
  type RoomWindow,
  type SunPosition,
  type ShadowMaker,
  type Surface,
  type Tree,
} from "../../engine";
import { groupOf } from "../../domain/catalog";
import { HEIGHT_RANGE, WALL_RANGE } from "../../domain/validate";
import { treePlace } from "../../domain/trees";
import { otherBoxes } from "../openings";
import { corners, movedTo, onSameBeam, placeObjects, standingPlaces, type PlacedObject } from "../../domain/placement";
import {
  SCENE,
  SKY_HEIGHT,
  UPRIGHT,
  beamThrough,
  depth,
  dragAlong,
  dragOnFloor,
  dragOnSurface,
  frameFor,
  hull,
  isBack,
  outlineOn,
  project,
  projectVector,
  sunInSky,
  sunPatch,
  temperatureColor,
  type Frame,
  type View,
} from "../room3d";
import { surfaceName } from "../surfaceNames";

export type Selection =
  | { kind: "room" }
  | { kind: "wall"; wall: number }
  | { kind: "window"; wall: number; id: string }
  | { kind: "door"; wall: number; id: string }
  | { kind: "object"; id: string }
  | { kind: "tree"; id: string };

type SizeKey = "lengthM" | "widthM" | "ceilingHeightM";
type Corner = { right: boolean; top: boolean };

type DragStart =
  /** Turning the room; `select` is what a click without movement selects. */
  | { kind: "turn"; select?: Selection }
  | { kind: "size"; key: SizeKey; axis: Point3; factor: number }
  | { kind: "window"; surface: Surface; id: string; corner?: Corner }
  | { kind: "door"; surface: Surface; id: string }
  | { kind: "object"; object: PlacedObject }
  | { kind: "tree"; tree: Tree };
type Drag = DragStart & { x: number; y: number; room: Room; view: View; moved: boolean };

/** Smaller movements (in picture pixels) are a click. */
const CLICK_DISTANCE = 5;

interface Props {
  room: Room;
  topFaces: Compass;
  /** Height of the ground outside, seen from the floor of the room. */
  groundM: number;
  /** Trees have no leaves now. */
  bareSeason: boolean;
  /** By index of the wall: what stands in front of this whole side of the house. */
  sideShadow: (ShadowMaker | null)[];
  /** Share of the direct sun that reaches each window now, past trees and houses, by id of the window. */
  sunShare: Map<string, number>;
  yaw: number;
  onYaw: (yaw: number) => void;
  selection: Selection;
  onSelect: (selection: Selection) => void;
  /** Called once before a drag changes the room, so it can be undone as one step. */
  onDragStart: () => void;
  onChange: (patch: Partial<Room>) => void;
  showNames: boolean;
  /** What is going on in the room at the chosen time. */
  roomC: number;
  sun: SunPosition;
  /** The way of the sun over the whole day. */
  sunPath: SunPosition[];
  /** Direct sunlight, W/m²; 0 when overcast or not counted. */
  beam: number;
  /** Share of the day without clouds, 0-1. */
  clear: number;
  /** Share of full power by appliance id, 0-1. */
  running: Map<string, number>;
  /** Somebody has opened the windows to let cool air in. */
  windowsOpen: boolean;
  adults: number;
  children: number;
}

/** Branches of a tree, as shares of the size of its crown around its middle. */
const BRANCHES = [
  [0, 0.7, -0.8, 0.1], [0, 0.55, 0.85, -0.05], [0, 0.3, -0.5, -0.6], [0, 0.15, 0.5, -0.65], [0, 0, 0, -0.95],
  [-0.4, 0.4, -0.95, 0.45], [-0.4, 0.4, -0.45, -0.15], [0.42, 0.25, 0.95, 0.35], [0.42, 0.25, 0.5, -0.3], [-0.3, -0.24, -0.15, -0.8], [0.3, -0.33, 0.2, -0.85],
] as const;

const snap = (metres: number) => Math.round(metres * 20) / 20;
const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));
const points = (list: Point2[]) => list.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
const percent = (share: number) => `${Math.round(share * 100)}%`;

/** The left half of a window, turned into the room. */
function openSash(s: Surface, u: number, v: number, w: number, h: number): Point3[] {
  const [ix, iy] = s.inward(u);
  const into = ([x, y, z]: Point3): Point3 => [x + ix * w * 0.4, y + iy * w * 0.4, z];
  const hinge = w * 0.12;
  return [s.point(u, v), into(s.point(u + hinge, v)), into(s.point(u + hinge, v + h)), s.point(u, v + h)];
}

export function RoomScene(props: Props) {
  const { room, topFaces, yaw, selection, roomC, sun, beam, running } = props;
  const svg = useRef<SVGSVGElement>(null);
  const floorClip = useId();
  const groundClip = useId();
  const skyId = useId();
  const [drag, setDrag] = useState<Drag | null>(null);
  // While a wall is dragged the picture keeps its scale, so the wall stays under the mouse.
  const frame: Frame = drag?.kind === "size" || drag?.kind === "tree" ? drag.view : frameFor(room, props.groundM);
  const view: View = { ...frame, yaw };
  const at = (p: Point3) => project(view, room, p);
  const onWall = (s: Surface, u: number, v: number, w: number, h: number) => outlineOn(s, u, v, w, h).map(at);

  const { lengthM: l, widthM: w, ceilingHeightM: h } = room;
  const surfaces = roomSurfaces(room);
  const outline = footprint(room);
  const placed = useMemo(() => placeObjects(room), [room]);
  const direction = sunDirection(sun, compassDegrees(topFaces));

  const toScene = (e: PointerEvent): Point2 => {
    const box = svg.current!.getBoundingClientRect();
    return [((e.clientX - box.left) / box.width) * SCENE.width, ((e.clientY - box.top) / box.height) * SCENE.height];
  };
  const start = (what: DragStart) => (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    svg.current!.setPointerCapture(e.pointerId);
    const [x, y] = toScene(e);
    if (what.kind === "window" || what.kind === "door") props.onSelect({ kind: what.kind, wall: what.surface.index, id: what.id });
    if (what.kind === "tree") props.onSelect({ kind: "tree", id: what.tree.id });
    if (what.kind === "object") props.onSelect({ kind: "object", id: what.object.appliance.id });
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
    // Changes are always made to the room as it was at the start of the drag, so
    // windows get their size back when a wall is pushed in and pulled out again.
    const before = drag.room;
    switch (drag.kind) {
      case "turn":
        return props.onYaw(((((drag.view.yaw - dx * 0.4) % 360) + 540) % 360) - 180);
      case "size": {
        const range = drag.key === "ceilingHeightM" ? HEIGHT_RANGE : WALL_RANGE;
        const size = clamp(snap(before[drag.key] + drag.factor * dragAlong(drag.view, drag.axis, dx, dy)), range.min, range.max);
        return props.onChange({ [drag.key]: size, walls: fitRoom({ ...before, [drag.key]: size }).walls });
      }
      case "object": {
        const [mx, my] = dragOnFloor(drag.view, dx, dy);
        const { id } = drag.object.appliance;
        const moved = movedTo(before, drag.object, drag.object.x + mx, drag.object.y + my);
        if (!moved) return;
        // The other lamps stay where they are, also those for which the app had found a place.
        const lamps = drag.object.mount === "ceiling" ? placeObjects(before).filter((o) => o.mount === "ceiling" && o.appliance.id !== id) : [];
        const place = onSameBeam(before, moved, lamps);
        const stay = new Map(lamps.map(({ appliance, x, y, turnDeg }) => [appliance.id, { x, y, turnDeg }]));
        return props.onChange({
          appliances: before.appliances.map((a) => (a.id === id ? { ...a, place } : stay.has(a.id) ? { ...a, place: stay.get(a.id) } : a)),
        });
      }
      case "tree": {
        const [mx, my] = dragOnFloor(drag.view, dx, dy);
        const { id } = drag.tree;
        const place = treePlace(before, drag.tree.x + mx, drag.tree.y + my);
        return place && props.onChange({ trees: before.trees.map((t) => (t.id === id ? { ...t, x: place[0], y: place[1] } : t)) });
      }
      case "window":
      case "door": {
        const wall = before.walls[drag.surface.index];
        const old = drag.kind === "window" ? wall.windows.find((o) => o.id === drag.id) : wall.doors.find((o) => o.id === drag.id);
        if (!old) return;
        const moved = dragOnSurface(drag.view, drag.surface, (old.fromLeftCm + old.widthCm / 2) / 100, dx, dy);
        if (!moved) return;
        const [du, dv] = [Math.round(moved.u * 20) * 5, Math.round(moved.v * 20) * 5];
        const next =
          drag.kind === "window"
            ? dragWindow(drag.surface, old as RoomWindow, du, dv, drag.corner)
            : { ...old, fromLeftCm: clamp(old.fromLeftCm + du, 0, Math.max(0, wallLengthCm(drag.surface) - old.widthCm)) };
        const box: Box = "sillCm" in next ? next : doorBox(next as Door);
        if (otherBoxes(wall, old.id).some((o) => boxesOverlap(o, box))) return;
        const swap = <T extends { id: string }>(list: T[]) => list.map((o) => (o.id === old.id ? (next as unknown as T) : o));
        const changed = { ...wall, windows: swap(wall.windows), doors: swap(wall.doors) };
        return props.onChange({ walls: before.walls.map((x2, i) => (i === drag.surface.index ? changed : x2)) });
      }
    }
  };
  const onUp = () => {
    if (drag?.kind === "turn" && !drag.moved && drag.select) props.onSelect(drag.select);
    setDrag(null);
  };

  // ---- Walls and roof -----------------------------------------------------

  const drawOpenings = (s: Surface) => {
    const wall = room.walls[s.index];
    const side = (box: Box) => (isBack(view, s, (box.fromLeftCm + box.widthCm / 2) / 100) ? "back" : "front");
    return (
      <>
        {wall.doors.map((door) => {
          const box = doorBox(door);
          const [u, dw, dh] = [box.fromLeftCm / 100, box.widthCm / 100, box.heightCm / 100];
          const selected = selection.kind === "door" && selection.id === door.id;
          const [hx, hy] = at(s.point(u + dw * 0.85, dh * 0.48));
          return (
            <g key={door.id} className={`scene-door ${side(box)} ${door.kind} ${selected ? "selected" : ""}`}>
              <polygon points={points(onWall(s, u, 0, dw, dh))} onPointerDown={start({ kind: "door", surface: s, id: door.id })}>
                <title>{`Door ${door.widthCm} × ${door.heightCm} cm. Drag to move it.`}</title>
              </polygon>
              {door.kind.startsWith("garage")
                ? [0.25, 0.5, 0.75].map((f) => <polyline key={f} points={points([at(s.point(u, dh * f)), at(s.point(u + dw, dh * f))])} />)
                : side(box) === "back" && <circle cx={hx} cy={hy} r={3} />}
            </g>
          );
        })}
        {wall.windows.map((win) => {
          const [u, v, ww, wh] = [win.fromLeftCm / 100, win.sillCm / 100, win.widthCm / 100, win.heightCm / 100];
          const selected = selection.kind === "window" && selection.id === win.id;
          return (
            <g key={win.id} className={`scene-window ${side(win)} ${selected ? "selected" : ""}`}>
              <polygon className="glass" points={points(onWall(s, u, v, ww, wh))} onPointerDown={start({ kind: "window", surface: s, id: win.id })}>
                <title>{`Window ${win.widthCm} × ${win.heightCm} cm. Drag to move it.`}</title>
              </polygon>
              {beam > 0 && (props.sunShare.get(win.id) ?? 1) < 0.99 && (
                <polygon className="in-shadow" style={{ opacity: 0.6 * (1 - props.sunShare.get(win.id)!) }} points={points(onWall(s, u, v, ww, wh))} />
              )}
              <polyline className="frame" points={points([at(s.point(u + ww / 2, v)), at(s.point(u + ww / 2, v + wh))])} />
              {props.windowsOpen && <polygon className="sash" points={points(openSash(s, u, v, ww, wh).map(at))} />}
            </g>
          );
        })}
      </>
    );
  };

  /** Outline of a surface, or of one flat part of a curved wall. */
  const parts = (s: Surface): { u: number; shape: Point2[] }[] => {
    if (s.parts.length > 1) {
      const size = s.lengthM / s.parts.length;
      return s.parts.map((_, i) => ({
        u: (i + 0.5) * size,
        shape: ([[i * size, 0], [(i + 1) * size, 0], [(i + 1) * size, s.heightM], [i * size, s.heightM]] as Point2[]).map(([u, v]) => at(s.point(u, v))),
      }));
    }
    const half = s.lengthM / 2;
    const top: Point2[] = [[s.lengthM, s.topAt(s.lengthM)], ...(s.topAt(half) > s.topAt(0) ? [[half, s.topAt(half)] as Point2] : []), [0, s.topAt(0)]];
    return [{ u: half, shape: ([[0, 0], [s.lengthM, 0], ...top] as Point2[]).map(([u, v]) => at(s.point(u, v))) }];
  };

  const drawSurface = (s: Surface, which: "back" | "front") => {
    /** Stretches of a curved wall that belong together: [from, to] in metres. */
    const runs = (middles: number[]): [number, number][] => {
      const half = s.lengthM / s.parts.length / 2;
      const result: [number, number][] = [];
      for (const u of middles) {
        const last = result[result.length - 1];
        if (last && Math.abs(last[1] - (u - half)) < 0.001) last[1] = u + half;
        else result.push([u - half, u + half]);
      }
      return result;
    };
    const wall = room.walls[s.index];
    const shown = parts(s).filter((p) => (isBack(view, s, p.u) ? "back" : "front") === which);
    const middleBack = isBack(view, s) ? "back" : "front";
    const selected = selection.kind === "wall" && selection.wall === s.index;
    const name = surfaceName(topFaces, s);
    const [x, y] = at(s.point(s.lengthM / 2, which === "back" ? s.topAt(s.lengthM / 2) : 0));
    return (
      <g key={`${which}${s.index}`} className={`scene-wall ${which} ${s.kind} ${wall.outside ? "outside" : "inside"} ${selected ? "selected" : ""}`}>
        {shown.map((p) => (
          <polygon
            key={p.u}
            className={s.parts.length > 1 ? "surface curved" : "surface"}
            points={points(p.shape)}
            onPointerDown={which === "back" ? start({ kind: "turn", select: { kind: "wall", wall: s.index } }) : undefined}
          />
        ))}
        {s.parts.length > 1 &&
          runs(shown.map((p) => p.u)).map(([from, to]) =>
            [0, s.heightM].map((v) => (
              <polyline
                key={`${from}${v}`}
                className="edge"
                points={points(Array.from({ length: 13 }, (_, i) => at(s.point(from + ((to - from) * i) / 12, v))))}
              />
            )),
          )}
        {middleBack === which && drawOpenings(s)}
        {middleBack === which && s.kind === "wall" && !s.inner && (
          <text
            className="wall-name"
            x={x}
            y={which === "back" ? y - (s.topAt(s.lengthM / 2) > s.topAt(0) ? 28 : 12) : y + 34}
            textAnchor="middle"
            onPointerDown={start({ kind: "turn", select: { kind: "wall", wall: s.index } })}
          >
            {name}
          </text>
        )}
      </g>
    );
  };

  // ---- Objects ------------------------------------------------------------

  const drawBox = (o: PlacedObject) => {
    const share = running.get(o.appliance.id) ?? 0;
    const group = groupOf(o.appliance);
    const state = share <= 0.005 || group === "furniture" ? "off" : isCooling(o.appliance) ? "cools" : group === "climate" ? "heats" : "on";
    const base = corners(o);
    const low = base.map(([x, y]) => at([x, y, o.z]));
    const high = base.map(([x, y]) => at([x, y, o.z + o.h]));
    const selected = selection.kind === "object" && selection.id === o.appliance.id;
    // Things stand on a table, so its name is on its front instead.
    const isTable = o.appliance.type === "island" || o.appliance.type === "table";
    const front = base
      .map((p, i): Point2 => [(p[0] + base[(i + 1) % 4][0]) / 2, (p[1] + base[(i + 1) % 4][1]) / 2])
      .reduce((a, b) => (depth(view, ...b) > depth(view, ...a) ? b : a));
    const [lx, ly] = isTable ? at([...front, o.z + o.h * 0.35]) : at([o.x, o.y, o.z + o.h]);
    return (
      <g
        key={o.appliance.id}
        className={`scene-object ${group} ${o.appliance.type} ${state} ${selected ? "selected" : ""}`}
        style={{ ["--share" as string]: percent(0.35 + 0.65 * share) }}
        onPointerDown={start({ kind: "object", object: o })}
      >
        <title>{`${o.appliance.name}${group === "furniture" ? "" : share > 0.005 ? `: working at ${percent(share)}` : ": off now"}. Drag to move it.`}</title>
        {o.shelf && <polyline className="shelf" points={points([...base, base[0]].map(([x, y]) => at([x, y, o.z - 0.02])))} />}
        {base.map((p, i) => {
          const q = base[(i + 1) % 4];
          // Only the two sides that look towards the viewer can be seen.
          if (depth(view, q[1] - p[1], p[0] - q[0]) <= 0) return null;
          return <polygon key={i} className={`side side${i % 2}`} points={points([low[i], low[(i + 1) % 4], high[(i + 1) % 4], high[i]])} />;
        })}
        <polygon className="top" points={points(high)} />
        {(props.showNames || selected) && (
          <text className="object-name" x={lx} y={ly - 5} textAnchor="middle">
            {o.appliance.name}
          </text>
        )}
      </g>
    );
  };

  const drawPool = (o: PlacedObject) => {
    const edge = corners(o);
    const water = corners({ ...o, w: o.w - 0.16, d: o.d - 0.16 });
    const selected = selection.kind === "object" && selection.id === o.appliance.id;
    const [x, y] = at([o.x, o.y, 0]);
    return (
      <g key={o.appliance.id} className={`scene-pool ${selected ? "selected" : ""}`} onPointerDown={start({ kind: "object", object: o })}>
        <title>{`${o.appliance.name}. Drag to move it.`}</title>
        <polygon className="edge" points={points(edge.map(([px, py]) => at([px, py, 0])))} />
        <polygon className="water" points={points(water.map(([px, py]) => at([px, py, 0])))} />
        <text className="object-name" x={x} y={y} textAnchor="middle">
          {o.appliance.name}
        </text>
      </g>
    );
  };

  const heights = [...Array<number>(Math.min(props.adults, 6)).fill(1.7), ...Array<number>(Math.min(props.children, 6)).fill(1.1)];
  const places = useMemo(() => standingPlaces(room, placed, heights.length), [room, placed, heights.length]);
  const people = heights.flatMap((height, k) => (places[k] ? [{ height, x: places[k][0], y: places[k][1], k }] : []));
  const drawPerson = ({ height, x: px, y: py, k }: (typeof people)[number]) => {
    const [x, y] = at([px, py, 0]);
    const tall = height * UPRIGHT * view.scale;
    return (
      <g key={`person${k}`} className="scene-person">
        <circle cx={x} cy={y - tall * 0.87} r={tall * 0.12} />
        <rect x={x - tall * 0.14} y={y - tall * 0.72} width={tall * 0.28} height={tall * 0.72} rx={tall * 0.13} />
      </g>
    );
  };

  /** The beams under the ceiling that carry the lamps; they show from every side that a lamp hangs up there. */
  const drawBeams = () => {
    const drawn = new Map<string, ReactNode>();
    for (const o of lamps) {
      const ceiling = o.z + o.h;
      const [a, b] = beamThrough(room, o.x, o.y);
      const [from, to] = [at([...a, ceiling]), at([...b, ceiling])];
      // Lamps on one line share their beam.
      const key = [...a, ...b].map((v) => v.toFixed(2)).join();
      drawn.set(
        key,
        <g key={key} className="scene-beam">
          <line className="beam-edge" x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} />
          <line className="beam" x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} />
        </g>,
      );
    }
    return [...drawn.values()];
  };

  /** A lamp on a cord. */
  const drawLamp = (o: PlacedObject) => {
    const share = running.get(o.appliance.id) ?? 0;
    const on = share > 0.005;
    const selected = selection.kind === "object" && selection.id === o.appliance.id;
    const ceiling = o.z + o.h;
    const bottom = ceiling - Math.min(0.6, ceiling * 0.25);
    const top = bottom + 0.2;
    const hook = at([o.x, o.y, ceiling]);
    const [cx, cy] = at([o.x, o.y, bottom]);
    const [tx, ty] = at([o.x, o.y, top]);
    const wide = 0.24 * view.scale;
    const narrow = 0.08 * view.scale;
    const flat = Math.sqrt(1 - UPRIGHT * UPRIGHT);
    return (
      <g key={o.appliance.id} className={`scene-lamp ${on ? "on" : "off"} ${selected ? "selected" : ""}`} onPointerDown={start({ kind: "object", object: o })}>
        <title>{`${o.appliance.name}: ${on ? "on" : "off now"}. Drag to move it; near another lamp it hangs in the same line.`}</title>
        {/* A bigger place to grab it. */}
        <circle className="grip" cx={cx} cy={cy - 4} r={22} />
        <line className="cord" x1={hook[0]} y1={hook[1]} x2={tx} y2={ty} />
        <path className="shade" d={`M${tx - narrow},${ty}L${cx - wide},${cy}A${wide},${wide * flat} 0 0 0 ${cx + wide},${cy}L${tx + narrow},${ty}A${narrow},${narrow * flat} 0 0 0 ${tx - narrow},${ty}Z`} />
        {on && <ellipse className="bulb" cx={cx} cy={cy + wide * flat * 0.55} rx={wide * 0.45} ry={wide * 0.3} />}
      </g>
    );
  };

  /** Light of a lamp on the floor, under everything that stands there. */
  const drawLampLight = (o: PlacedObject) => {
    if ((running.get(o.appliance.id) ?? 0) <= 0.005) return null;
    const [x, y] = at([o.x, o.y, 0]);
    const radius = Math.min(1.4, Math.min(l, w) * 0.42) * view.scale;
    return <ellipse key={o.appliance.id} className="lamp-light" cx={x} cy={y} rx={radius} ry={radius * Math.sqrt(1 - UPRIGHT * UPRIGHT)} />;
  };

  // ---- Trees --------------------------------------------------------------

  const middle: Point2 = [l / 2, w / 2];
  const isBehindRoom = (t: Tree) => depth(view, t.x, t.y) < depth(view, ...middle);

  /** The shadow of a crown on the ground outside. */
  const drawTreeShadow = (t: Tree) => {
    if (beam <= 0 || direction[2] < 0.08) return null;
    const { middle: [mx, my, mz], radius, half } = crownOf(t, 0);
    const onGround = (x: number, y: number, z: number) => at([x - (direction[0] * z) / direction[2], y - (direction[1] * z) / direction[2], 0]);
    const ring = Array.from({ length: 16 }, (_, i) => (i / 16) * 2 * Math.PI).flatMap((a) =>
      [-0.7, 0, 0.7].map((v) => onGround(mx + Math.cos(a) * radius * Math.sqrt(1 - v * v), my + Math.sin(a) * radius * Math.sqrt(1 - v * v), mz + v * half)),
    );
    return <polygon key={`shadow${t.id}`} className="tree-shadow" points={points(hull(ring))} />;
  };

  const drawTree = (t: Tree) => {
    const { middle: [mx, my, mz], radius, half } = crownOf(t, props.groundM);
    const foot = at([t.x, t.y, 0]);
    const [cx, cy] = at([mx, my, mz]);
    const rx = radius * view.scale;
    const ry = Math.hypot(half * UPRIGHT, radius * Math.sqrt(1 - UPRIGHT * UPRIGHT)) * view.scale;
    const selected = selection.kind === "tree" && selection.id === t.id;
    const bare = props.bareSeason && t.kind !== "evergreen";
    const trunk = clamp(0.05 * t.heightM * view.scale, 4, 16);
    const at2 = ([x, y]: readonly [number, number]): Point2 => [cx + x * rx, cy + y * ry];
    return (
      <g
        key={t.id}
        className={`scene-tree ${t.kind} ${isBehindRoom(t) ? "behind" : "before"} ${bare ? "bare" : ""} ${selected ? "selected" : ""}`}
        onPointerDown={start({ kind: "tree", tree: t })}
      >
        <title>{`Tree, ${t.heightM} m high. Drag to move it.`}</title>
        <line className="trunk" strokeWidth={trunk} x1={foot[0]} y1={foot[1]} x2={cx} y2={cy + (bare ? ry * 0.1 : 0)} />
        {t.kind === "evergreen" ? (
          <polygon className="crown" points={points([[0, -1], [0.45, -0.3], [0.28, -0.3], [0.75, 0.35], [0.5, 0.35], [1, 1], [-1, 1], [-0.5, 0.35], [-0.75, 0.35], [-0.28, -0.3], [-0.45, -0.3]].map(([x, y]) => at2([x, y])))} />
        ) : (
          <>
            {bare &&
              BRANCHES.map(([ax, ay, bx, by], k) => {
                const [[x1, y1], [x2, y2]] = [at2([ax, ay]), at2([bx, by])];
                return <line key={k} className="branch" strokeWidth={trunk * 0.45} x1={x1} y1={y1} x2={x2} y2={y2} />;
              })}
            <ellipse className="crown" cx={cx} cy={cy} rx={rx} ry={ry} />
            {!bare && [[-0.35, -0.2, 0.5], [0.35, 0.05, 0.45], [-0.1, 0.45, 0.4]].map(([x, y, size], k) => <ellipse key={k} className="leaves" cx={cx + x * rx} cy={cy + y * ry} rx={size * rx} ry={size * ry} />)}
          </>
        )}
        <g className="tree-grip" transform={`translate(${foot[0]} ${foot[1]})`}>
          <circle r={11} />
          <path d="M-7,0H7M0,-7V7" />
        </g>
      </g>
    );
  };

  /** What the House tab says about a whole side: small pictures behind a wall at the back. */
  const drawSide = (s: Surface) => {
    const by = props.sideShadow[s.index];
    if (!by || s.inner || s.kind !== "wall" || !isBack(view, s)) return null;
    const out = (u: number, away: number, z: number): Point2 => {
      const [ix, iy] = s.inward(u);
      const [px, py] = s.point(u, 0);
      return at([px - ix * away, py - iy * away, z]);
    };
    const tall = h + 1.4;
    return (
      <g key={s.index} className={`side-shadow ${by}`} onPointerDown={start({ kind: "turn", select: { kind: "wall", wall: s.index } })}>
        <title>Stands in front of this whole side of the house. Click to change it.</title>
        {by === "building" ? (
          <polygon points={points([out(s.lengthM * 0.1, 1.2, 0), out(s.lengthM * 0.9, 1.2, 0), out(s.lengthM * 0.9, 1.2, tall), out(s.lengthM / 2, 1.2, tall + 1), out(s.lengthM * 0.1, 1.2, tall)])} />
        ) : (
          [0.12, 0.37, 0.63, 0.88].map((share) => {
            const [foot, top] = [out(s.lengthM * share, 1.2, 0), out(s.lengthM * share, 1.2, tall)];
            const size = Math.min(0.8, s.lengthM * 0.14) * view.scale;
            return (
              <g key={share}>
                <line x1={foot[0]} y1={foot[1]} x2={top[0]} y2={top[1]} />
                {by === "evergreen" ? (
                  <polygon points={points([[top[0], top[1] - size * 1.4], [top[0] + size, top[1] + size], [top[0] - size, top[1] + size]])} />
                ) : (
                  <ellipse cx={top[0]} cy={top[1]} rx={size} ry={size * 1.2} />
                )}
              </g>
            );
          })
        )}
      </g>
    );
  };

  const boxes = placed.filter((o) => o.mount !== "pool" && o.mount !== "ceiling");
  const lamps = placed.filter((o) => o.mount === "ceiling");
  const innerWalls = surfaces.filter((s) => s.inner && isBack(view, s));
  /** Behind one of the two walls that stick into an L-shaped room, as seen by the viewer. */
  const hiddenPart = (x: number, y: number) =>
    innerWalls.some((s) => {
      const [wx, wy] = s.point(s.lengthM / 2, 0);
      const [ix, iy] = s.inward(0);
      return (x - wx) * ix + (y - wy) * iy < 0;
    });
  // Far things first. Small things are drawn right after the table they stand on.
  const things = [
    ...boxes.map((o) => ({ x: o.x, y: o.y, near: depth(view, o.x, o.y) + (o.z > 0.3 ? 0.01 : 0), draw: () => drawBox(o) })),
    ...people.map((p) => ({ x: p.x, y: p.y, near: depth(view, p.x, p.y), draw: () => drawPerson(p) })),
  ];
  for (const o of boxes.filter((b) => b.mount === "counter" && !b.shelf)) {
    const table = boxes.find((t) => t !== o && Math.abs(t.z + t.h - o.z) < 0.01 && Math.hypot(t.x - o.x, t.y - o.y) < t.w);
    const thing = things[boxes.indexOf(o)];
    if (table) thing.near = Math.max(thing.near, depth(view, table.x, table.y) + 0.02 + thing.near * 0.0001);
  }
  things.sort((a, b) => a.near - b.near);

  const floorHeating = room.appliances.filter((a) => a.type === "floor_heating");
  const floorShare = Math.max(0, ...floorHeating.map((a) => running.get(a.id) ?? 0));

  // ---- Handles ------------------------------------------------------------

  const windowHandles = () => {
    if (selection.kind !== "window") return null;
    const s = surfaces[selection.wall];
    const win = room.walls[selection.wall]?.windows.find((o) => o.id === selection.id);
    if (!win || !s) return null;
    const all: Corner[] = [{ right: false, top: false }, { right: true, top: false }, { right: true, top: true }, { right: false, top: true }];
    return all.map((corner) => {
      const [x, y] = at(s.point((win.fromLeftCm + (corner.right ? win.widthCm : 0)) / 100, (win.sillCm + (corner.top ? win.heightCm : 0)) / 100));
      return (
        <rect
          key={`${corner.right}${corner.top}`}
          className="handle"
          x={x - 7}
          y={y - 7}
          width={14}
          height={14}
          rx={3}
          onPointerDown={start({ kind: "window", surface: s, id: win.id, corner })}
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

  // Every edge nearest to the viewer shows the size of the room in its direction and has an arrow to pull that wall.
  const rightIsFront = depth(view, -1, 0) <= 0;
  const bottomIsFront = depth(view, 0, -1) <= 0;
  const frontX = rightIsFront ? l : 0;
  const frontY = bottomIsFront ? w : 0;
  const backX = l - frontX;
  const outer = (side: number) => surfaces.find((s) => s.kind === "wall" && s.side === side && !s.inner)!;
  const wallX = outer(rightIsFront ? 1 : 3);
  const wallY = outer(bottomIsFront ? 2 : 0);
  /** A place on a front wall, a bit away from the corner nearest to the viewer. */
  const beside = (s: Surface): Point3 => {
    const [a, b] = [s.point(s.lengthM * 0.2, 0), s.point(s.lengthM * 0.8, 0)];
    return depth(view, a[0], a[1]) < depth(view, b[0], b[1]) ? a : b;
  };
  const ridge = surfaces.some((s) => s.kind === "roof");
  const oval = room.shape.kind === "oval";
  const farthest = outline.reduce((a, b) => (depth(view, ...b) < depth(view, ...a) ? b : a));
  const topSpot: Point3 = ridge ? [backX, w / 2, h] : [...farthest, h];
  // The room stays centred, so a wall moves only half as far as the room grows.
  const handles: ReactNode[] = [
    sizeLabel("width", oval ? w : wallX.lengthM, oval ? [frontX, w / 2, 0] : wallX.point(wallX.lengthM / 2, 0)),
    sizeLabel("length", oval ? l : wallY.lengthM, oval ? [l / 2, frontY, 0] : wallY.point(wallY.lengthM / 2, 0)),
    sizeLabel("height", h, [topSpot[0], topSpot[1], h / 2]),
    sizeHandle("lengthM", oval ? [frontX, w * 0.35, 0] : beside(wallX), [rightIsFront ? 1 : -1, 0, 0], 2, "length of the room"),
    sizeHandle("widthM", oval ? [l * 0.35, frontY, 0] : beside(wallY), [0, bottomIsFront ? 1 : -1, 0], 2, "width of the room"),
    sizeHandle("ceilingHeightM", topSpot, [0, 0, 1], 1, "height of the room"),
  ];

  const topAzimuth = compassDegrees(topFaces);
  const sunAt = sunInSky(view, sun, topAzimuth);
  const path = props.sunPath.map((p) => sunInSky(view, p, topAzimuth)).filter((p): p is Point2 => p !== null);
  /** Orange light while the sun is near the horizon. */
  const dusk = clamp(1 - Math.abs(sun.elevation - 2) / 9, 0, 1);
  const daylight = clamp((sun.elevation + 6) / 20, 0, 1);
  const floorShape = points(outline.map(([x, y]) => at([x, y, 0])));

  return (
    <svg
      ref={svg}
      className={`room-scene ${drag ? "dragging" : ""}`}
      viewBox={`0 0 ${SCENE.width} ${SCENE.height}`}
      role="group"
      aria-label={`3D view of ${room.name}, ${roomC.toFixed(1)} °C. Everything can also be changed in the fields next to it.`}
      style={{ ["--daylight" as string]: percent(daylight), ["--dusk" as string]: percent(dusk), ["--room-color" as string]: temperatureColor(roomC) }}
      onPointerDown={start({ kind: "turn" })}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => setDrag(null)}
    >
      <clipPath id={floorClip}>
        <polygon points={floorShape} />
      </clipPath>
      <linearGradient id={skyId} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" className="sky-top" />
        <stop offset="1" className="sky-low" />
      </linearGradient>
      <rect width={SCENE.width} height={SKY_HEIGHT} fill={`url(#${CSS.escape(skyId)})`} />
      {daylight < 0.35 && (
        <g className="night-sky">
          {[[90, 40], [190, 85], [300, 28], [420, 70], [530, 36], [640, 92], [700, 30], [850, 75]].map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r={1.6} />
          ))}
          <path d="M782,34a19,19 0 1 0 16,30a15,15 0 0 1 -16,-30Z" />
        </g>
      )}
      {sunAt && path.length > 1 && <polyline className="sun-path" points={points(path)} />}
      {sunAt && (
        <g className={beam > 0 ? "sun" : "sun hidden-sun"}>
          <circle className="glow" cx={sunAt[0]} cy={sunAt[1]} r={36} />
          <circle cx={sunAt[0]} cy={sunAt[1]} r={19} />
        </g>
      )}
      {props.clear < 0.75 && (
        <g className="clouds">
          {(props.clear < 0.35 ? [160, 400, 640, 810] : [250, 690]).map((x, i) => (
            <path key={x} d={`M${x - 48},${78 + (i % 2) * 14}a16,16 0 0 1 6,-31a26,26 0 0 1 47,-9a20,20 0 0 1 36,12a15,15 0 0 1 -3,28Z`} />
          ))}
        </g>
      )}
      <rect className="ground" y={SKY_HEIGHT} width={SCENE.width} height={SCENE.height - SKY_HEIGHT} />
      <clipPath id={groundClip}>
        <rect y={SKY_HEIGHT} width={SCENE.width} height={SCENE.height - SKY_HEIGHT} />
      </clipPath>
      <g clipPath={`url(#${CSS.escape(groundClip)})`}>{room.trees.map(drawTreeShadow)}</g>
      {surfaces.map(drawSide)}
      {room.trees.filter(isBehindRoom).sort((a, b) => depth(view, a.x, a.y) - depth(view, b.x, b.y)).map(drawTree)}
      <polygon className="scene-floor" points={floorShape} onPointerDown={start({ kind: "turn", select: { kind: "room" } })} />
      <g clipPath={`url(#${CSS.escape(floorClip)})`}>
        {floorHeating.length > 0 && (
          <g
            className={`floor-pipes ${selection.kind === "object" && floorHeating.some((a) => a.id === selection.id) ? "selected" : ""}`}
            style={{ ["--share" as string]: percent(floorShare) }}
            onPointerDown={start({ kind: "turn", select: { kind: "object", id: floorHeating[0].id } })}
          >
            <title>{`${floorHeating.map((a) => a.name).join(", ")}: working at ${percent(floorShare)}`}</title>
            {Array.from({ length: 9 }, (_, k) => ((k + 0.5) / 9) * w).map((y) => (
              <polyline key={y} points={points([at([l * 0.04, y, 0]), at([l * 0.96, y, 0])])} />
            ))}
          </g>
        )}
        {beam > 0 &&
          surfaces.flatMap((s) =>
            room.walls[s.index].outside
              ? room.walls[s.index].windows.map((win) => {
                  const spot = sunPatch(room, s, win, direction);
                  return spot && <polygon key={win.id} className="sun-patch" style={{ opacity: 0.75 * (props.sunShare.get(win.id) ?? 1) }} points={points(spot.map(([x, y]) => at([x, y, 0])))} />;
                })
              : [],
          )}
      </g>
      <g clipPath={`url(#${CSS.escape(floorClip)})`}>{lamps.map(drawLampLight)}</g>
      {placed.filter((o) => o.mount === "pool").map(drawPool)}
      {surfaces.filter((s) => !s.inner && s.kind === "wall").map((s) => drawSurface(s, "back"))}
      {surfaces.filter((s) => s.kind === "roof").map((s) => isBack(view, s) && drawSurface(s, "back"))}
      {things.filter((t) => hiddenPart(t.x, t.y)).map((t) => t.draw())}
      {innerWalls.map((s) => drawSurface(s, "back"))}
      {things.filter((t) => !hiddenPart(t.x, t.y)).map((t) => t.draw())}
      {drawBeams()}
      {lamps.map(drawLamp)}
      {beam > 0 &&
        surfaces.flatMap((s) =>
          room.walls[s.index].outside
            ? room.walls[s.index].windows.map((win) => {
                const spot = sunPatch(room, s, win, direction);
                if (!spot) return null;
                const glass = onWall(s, win.fromLeftCm / 100, win.sillCm / 100, win.widthCm / 100, win.heightCm / 100);
                return <polygon key={win.id} className="sun-shaft" style={{ opacity: 0.2 * (props.sunShare.get(win.id) ?? 1) }} points={points(hull([...glass, ...spot.map(([x, y]) => at([x, y, 0]))]))} />;
              })
            : [],
        )}
      {surfaces.map((s) => drawSurface(s, "front"))}
      {room.trees.filter((t) => !isBehindRoom(t)).sort((a, b) => depth(view, a.x, a.y) - depth(view, b.x, b.y)).map(drawTree)}
      {handles}
      {windowHandles()}
    </svg>
  );
}

/** The window after dragging it, or one of its corners, by `du` / `dv` centimetres. */
export function dragWindow(s: Surface, old: RoomWindow, du: number, dv: number, corner?: Corner): RoomWindow {
  if (!corner) return { ...old, ...fitBox({ ...old, fromLeftCm: old.fromLeftCm + du, sillCm: old.sillCm + dv }, s) };
  const next = { ...old };
  const right = old.fromLeftCm + old.widthCm;
  const top = old.sillCm + old.heightCm;
  if (corner.right) next.widthCm = clamp(old.widthCm + du, MIN_WINDOW_CM, wallLengthCm(s) - old.fromLeftCm);
  else {
    next.fromLeftCm = clamp(old.fromLeftCm + du, 0, right - MIN_WINDOW_CM);
    next.widthCm = right - next.fromLeftCm;
  }
  if (corner.top) next.heightCm = clamp(old.heightCm + dv, MIN_WINDOW_CM, freeHeightCm(s, next.fromLeftCm, next.widthCm) - old.sillCm);
  else {
    next.sillCm = clamp(old.sillCm + dv, 0, top - MIN_WINDOW_CM);
    next.heightCm = top - next.sillCm;
  }
  return fitWindow(next, s);
}
