import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  COMPASS,
  DOOR_KINDS,
  GLASS_TYPES,
  INSULATION_LEVELS,
  SHADE_TYPES,
  boxesOverlap,
  fitDoor,
  fitWindow,
  outdoorCurve,
  formatTime,
  hasElectricity,
  heatBalance,
  isFurniture,
  reshape,
  roomArea,
  roomSurfaces,
  scheduleMask,
  shadowOf,
  sunDay,
  sunShareOn,
  surroundingsOf,
  windowPoints,
  compassDegrees,
  onSurface,
  wallCompass,
  daylightHours,
  sunPosition,
  wallLengthCm,
  freeHeightCm,
  type Appliance,
  type BalanceItem,
  type Door,
  type DoorKind,
  type House,
  type InsulationLevel,
  type Project,
  type Room,
  type RoomWindow,
  type WallShadow,
  type Surface,
} from "../../engine";
import { TYPE_LABELS } from "../../domain/catalog";
import { newDoor, newWindow } from "../../domain/defaults";
import { placeNote } from "../../domain/placeEffects";
import { HEIGHT_RANGE, LOW_WALL_RANGE, PEOPLE_RANGE, ROOM_RANGE, WALL_RANGE } from "../../domain/validate";
import { AddObjectButton } from "../components/AddObjectDialog";
import { NumberField, TextField } from "../components/fields";
import { comfortText } from "../components/HeatResults";
import { InfoTip } from "../components/InfoTip";
import { ModelOptionsBar } from "../components/ModelOptionsBar";
import { BulbFields, HeatShareField, PoolFields, SourceField, WhenField } from "../components/ObjectFields";
import { RoomScene, type Selection } from "../components/RoomScene";
import { Select } from "../components/Select";
import { TemperatureChart, wantedSeries } from "../components/TemperatureChart";
import { ShadowFields } from "../components/ShadowQuestions";
import { TreeEditor } from "../components/TreeEditor";
import { TimesField } from "../components/TimesField";
import { formatKWh, formatTemp, formatWatts } from "../format";
import { COMPASS_LABELS, DOOR_LABELS, GLASS_LABELS, INSULATION_LABELS, INSULATION_NOTES, SHADE_LABELS } from "../glossary";
import { otherBoxes, placeForDoor, placeForWindow, wallFor } from "../openings";
import { movedTo, placeObjects } from "../../domain/placement";
import { newTree, treeSide } from "../../domain/trees";
import { yawFacing } from "../room3d";
import type { Simulation } from "../simulation/useSimulation";
import { extraRadiator, floorHeatingFor, newApplianceFor, type ProjectAction } from "../state/projectReducer";
import { surfaceTitle } from "../surfaceNames";

interface Props {
  project: Project;
  dispatch: (action: ProjectAction) => void;
  /** Calculated in the background; null until the first result is there. */
  simulation: Simulation | null;
  pending: boolean;
  roomId: string | null;
  onRoom: (roomId: string) => void;
}

/** 3D view of one room: change it directly in the picture and watch the day go by. */
export function RoomPage({ project, dispatch, simulation, pending, roomId, onRoom }: Props) {
  const rooms = project.house.floors.flatMap((f) => f.rooms.map((room) => ({ room, floor: f })));
  const current = rooms.find((r) => r.room.id === roomId) ?? rooms[0];
  if (!current) {
    return (
      <div className="page">
        <p className="empty">There are no rooms yet. Add one in the House tab.</p>
      </div>
    );
  }
  return (
    <div className="page">
      <section className="card room-toolbar">
        <label className="room-picker">
          Room{" "}
          <select value={current.room.id} onChange={(e) => onRoom(e.target.value)}>
            {project.house.floors.map((f) => (
              <optgroup key={f.id} label={f.name}>
                {f.rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <ModelOptionsBar options={project.options} dispatch={dispatch} />
      </section>
      <RoomSimulation key={current.room.id} room={current.room} project={project} simulation={simulation} pending={pending} dispatch={dispatch} />
    </div>
  );
}

const DAY_SECONDS = 24;
type SimulationProps = Pick<Props, "project" | "simulation" | "pending" | "dispatch"> & { room: Room };

function RoomSimulation({ room, project, simulation, pending, dispatch }: SimulationProps) {
  const surfaces = roomSurfaces(room);
  const { topFaces } = project.house;
  const [selection, setSelection] = useState<Selection>({ kind: "room" });
  const [yaw, setYaw] = useState(() => yawFacing(surfaces[Math.max(0, room.walls.findIndex((w) => w.windows.length > 0))]) + 15);
  const [minute, setMinute] = useState(18 * 60 + 30);
  const [playing, setPlaying] = useState(false);
  const [showNames, setShowNames] = useState(() => window.innerWidth > 600); // too crowded on a phone
  const [history, setHistory] = useState<Room[]>([]);

  const sunMinutes = useMemo(() => sunDay(project.climate), [project.climate]);
  const outsideC = useMemo(() => outdoorCurve(project.climate), [project.climate]);
  const sunPath = useMemo(
    () => Array.from({ length: 96 }, (_, i) => sunPosition(project.climate.season, i * 15)),
    [project.climate.season],
  );
  const around = surroundingsOf(project.house, room.id, project.climate.season);
  const sideShadow = surfaces.map((s) => {
    const shadow = shadowOf(room.walls[s.index], s, project.house);
    return room.walls[s.index].outside && shadow.when !== "none" ? shadow.by : null;
  });
  /** Share of the direct sun that reaches each window now. */
  const sunNow = sunMinutes[minute];
  const sunShare = new Map(
    surfaces.flatMap((s) => (room.walls[s.index].outside ? room.walls[s.index].windows.map((win) => [win.id, sunShareOn(room, s, windowPoints(s, win), sunNow, around)] as const) : [])),
  );
  /** Windows the sun would shine on now, if nothing stood there. */
  const sunny = surfaces.flatMap((s) => {
    const azimuth = (win: RoomWindow) => compassDegrees(topFaces) + s.facing((win.fromLeftCm + win.widthCm / 2) / 100);
    const isLit = (win: RoomWindow) => sunNow.beam > 0 && onSurface({ ...sunNow, diffuse: 0, horizontal: 1e-9 }, azimuth(win), s.tiltDeg) > 5;
    return room.walls[s.index].outside ? room.walls[s.index].windows.filter(isLit) : [];
  });
  const hasShadow = room.trees.length > 0 || sideShadow.some((x) => x !== null);
  const keptNow = sunny.length > 0 ? 1 - sunny.reduce((sum, win) => sum + sunShare.get(win.id)!, 0) / sunny.length : null;
  const heat = simulation?.result.rooms.find((r) => r.id === room.id)?.heat;
  const balance = useMemo(
    () => (simulation ? heatBalance(simulation.project.house, simulation.result, simulation.project.climate.groundC, room.id, minute) : []),
    [simulation, room.id, minute],
  );
  const here = simulation?.result.appliances.filter((a) => a.roomId === room.id) ?? [];
  const running = new Map(here.map((a) => [a.id, a.share[minute]]));
  const present = project.options.people && scheduleMask(room.people.schedule)[minute] === 1;

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setMinute((m) => (m + 5) % 1440), (DAY_SECONDS * 1000) / 288);
    return () => clearInterval(timer);
  }, [playing]);

  const remember = useCallback(() => setHistory((h) => [...h.slice(-49), room]), [room]);
  const change = (patch: Partial<Omit<Room, "id">>) => dispatch({ type: "updateRoom", roomId: room.id, patch });
  const edit = (patch: Partial<Omit<Room, "id">>) => {
    remember();
    change(patch);
  };
  const undo = () => {
    const { id: _id, ...before } = history[history.length - 1];
    change(before);
    setHistory(history.slice(0, -1));
  };
  const show = (next: Selection) => {
    setSelection(next);
    if ("wall" in next && surfaces[next.wall]) setYaw(yawFacing(surfaces[next.wall]));
  };
  /** The wall that is selected, or that the selected window or door is in. */
  const chosenWall = "wall" in selection ? selection.wall : null;
  const forWindow = wallFor(room, chosenWall, placeForWindow);
  const forDoor = wallFor(room, chosenWall, placeForDoor);
  const setWall = (index: number, wall: Room["walls"][number]) => edit({ walls: room.walls.map((w, i) => (i === index ? wall : w)) });
  const addWindow = () => {
    const { surface, box } = forWindow!;
    const wall = room.walls[surface.index];
    const window = newWindow(box);
    setWall(surface.index, { ...wall, windows: [...wall.windows, window] });
    show({ kind: "window", wall: surface.index, id: window.id });
  };
  const addDoor = () => {
    const { surface, box } = forDoor!;
    const wall = room.walls[surface.index];
    const door = newDoor(wall.outside ? "front" : "inside", { widthCm: box.widthCm, heightCm: box.heightCm, fromLeftCm: box.fromLeftCm });
    setWall(surface.index, { ...wall, doors: [...wall.doors, door] });
    show({ kind: "door", wall: surface.index, id: door.id });
  };
  const nextTree = newTree(room, topFaces, chosenWall);
  const addTree = () => {
    edit({ trees: [...room.trees, nextTree!] });
    setSelection({ kind: "tree", id: nextTree!.id });
    // Turn the room so that the tree stands behind it, where it can be seen well.
    const wall = surfaces.find((s) => s.kind === "wall" && !s.inner && s.side === treeSide(room, nextTree!).side);
    if (wall) setYaw(yawFacing(wall) + 15);
  };
  const addObject = (appliance: Appliance) => {
    remember();
    dispatch({ type: "addAppliance", roomId: room.id, appliance });
    setSelection({ kind: "object", id: appliance.id });
  };

  const canHaveRadiator = hasElectricity(project.house) || newApplianceFor(project.house, "heater").source !== undefined;
  const comfort = heat && comfortText({ heat });
  const isSelected = (next: Selection) => JSON.stringify(next) === JSON.stringify(selection);

  return (
    <div className="room-layout">
      <div className="room-main">
        <section className="card scene-card">
          <div className="add-bar" role="group" aria-label="Add to this room">
            <span>Add:</span>
            <button type="button" className="button secondary" disabled={!forWindow} onClick={addWindow} title={forWindow ? undefined : "Only walls with outdoors behind them can have windows"}>
              + Window
            </button>
            <button type="button" className="button secondary" disabled={!forDoor} onClick={addDoor}>
              + Door
            </button>
            {canHaveRadiator && (
              <button type="button" className="button secondary" onClick={() => addObject(extraRadiator(project, room))}>
                + Radiator
              </button>
            )}
            {canHaveRadiator && (
              <button
                type="button"
                className="button secondary"
                disabled={room.appliances.some((a) => a.type === "floor_heating")}
                title={room.appliances.some((a) => a.type === "floor_heating") ? "This room has floor heating already" : undefined}
                onClick={() => addObject(floorHeatingFor(project, room))}
              >
                + Floor heating
              </button>
            )}
            <button type="button" className="button secondary" disabled={!nextTree} title={nextTree ? undefined : "This room has no outside wall"} onClick={addTree}>
              + Tree outside
            </button>
            <AddObjectButton house={project.house} roomName={room.name || "the room"} onAdd={addObject} label="+ Other object" />
          </div>
          <div className="scene-status" aria-live="off">
            <strong>{formatTime(minute)}</strong>
            <span>Room {heat ? formatTemp(heat.tempC[minute]) : "–"}</span>
            <span>Outdoors {formatTemp(outsideC[minute])}</span>
            {pending && <span className="calculating">Calculating…</span>}
            <span className="spacer" />
            <label className="check">
              <input type="checkbox" checked={showNames} onChange={(e) => setShowNames(e.target.checked)} />
              Names
            </label>
            <button type="button" className="button secondary small-button" onClick={() => setYaw(yaw + 45)} aria-label="Turn the room to the left">
              ⟲
            </button>
            <button type="button" className="button secondary small-button" onClick={() => setYaw(yaw - 45)} aria-label="Turn the room to the right">
              ⟳
            </button>
            <button type="button" className="button secondary small-button" disabled={history.length === 0} onClick={undo}>
              Undo
            </button>
          </div>
          <RoomScene
            room={room}
            topFaces={topFaces}
            groundM={around.groundM}
            bareSeason={project.climate.season === "winter"}
            sideShadow={sideShadow}
            sunShare={sunShare}
            yaw={yaw}
            onYaw={setYaw}
            selection={selection}
            onSelect={setSelection}
            onDragStart={remember}
            onChange={change}
            showNames={showNames}
            roomC={heat?.tempC[minute] ?? room.targetTempC}
            sun={sunMinutes[minute]}
            sunPath={sunPath}
            beam={project.options.sun ? sunMinutes[minute].beam : 0}
            clear={Math.min(1, project.climate.sunshineHours / daylightHours(project.climate.season))}
            running={running}
            windowsOpen={(heat?.gains.airingW[minute] ?? 0) < -1}
            adults={present ? room.people.adults : 0}
            children={present ? room.people.children : 0}
          />
          {hasShadow && (
            <p className="tree-status">
              {sunNow.beam <= 0
                ? "Trees and houses outside: there is no sun now."
                : keptNow === null
                  ? "Trees and houses outside: the sun does not shine on a window of this room now."
                  : `Trees and houses outside keep ${Math.round(keptNow * 100)}% of the sun away from the windows now.`}
            </p>
          )}
          <div className="scene-legend small">
            <span className="heats">Heater, giving heat now</span>
            <span className="cools">Cooling now</span>
            <span className="on">Other object, switched on</span>
            <span className="off">Off</span>
            <InfoTip term="colors" />
          </div>
          <div className="time-controls">
            <button type="button" className="button" onClick={() => setPlaying(!playing)}>
              {playing ? "Pause" : "Play the day"}
            </button>
            <input
              type="range"
              min={0}
              max={1435}
              step={5}
              value={minute}
              aria-label="Time of day"
              aria-valuetext={formatTime(minute)}
              onChange={(e) => setMinute(Number(e.target.value))}
            />
          </div>
          <p className="muted small">
            Drag the picture to turn the room. Drag objects, trees, windows and doors to move them, the corners of a window to resize it, and the arrows to
            pull a wall or the ceiling. Click anything to change it on the right.
          </p>
        </section>

        {heat && (
          <section className="card">
            <TemperatureChart
              title="Temperature over the day"
              minutes={1440}
              hourTicks={[0, 3, 6, 9, 12, 15, 18, 21, 24]}
              formatMinute={formatTime}
              cursorMinute={minute}
              onPick={(m) => setMinute(Math.min(1435, Math.round(m / 5) * 5))}
              series={[
                { label: room.name || "Room", kind: "room", values: heat.tempC },
                ...wantedSeries(heat),
                { label: "Outdoors", kind: "outside", values: outsideC },
              ]}
            />
            <p className={comfort!.ok ? undefined : "warning"}>
              {comfort!.text}. Heating and cooling use {formatKWh(heat.heatingKWh + heat.heatingFuelKWh)} per day.
            </p>
          </section>
        )}
      </div>

      <div className="room-side">
        <section className="card">
          <nav className="part-list" aria-label="Parts of the room">
            <PartButton active={selection.kind === "room"} onClick={() => show({ kind: "room" })}>
              Whole room
            </PartButton>
            {surfaces.map((s) => (
              <span key={s.index} className="part-group">
                <PartButton active={isSelected({ kind: "wall", wall: s.index })} onClick={() => show({ kind: "wall", wall: s.index })}>
                  {surfaceTitle(topFaces, s)}
                </PartButton>
                {room.walls[s.index].windows.map((w, n) => (
                  <PartButton key={w.id} active={isSelected({ kind: "window", wall: s.index, id: w.id })} onClick={() => show({ kind: "window", wall: s.index, id: w.id })}>
                    Window {n + 1}
                  </PartButton>
                ))}
                {room.walls[s.index].doors.map((d, n) => (
                  <PartButton key={d.id} active={isSelected({ kind: "door", wall: s.index, id: d.id })} onClick={() => show({ kind: "door", wall: s.index, id: d.id })}>
                    Door {room.walls[s.index].doors.length > 1 ? n + 1 : ""}
                  </PartButton>
                ))}
              </span>
            ))}
            <span className="part-title">Objects</span>
            <span className="part-group">
              {room.appliances.map((a) => (
                <PartButton key={a.id} active={isSelected({ kind: "object", id: a.id })} onClick={() => show({ kind: "object", id: a.id })}>
                  {a.name || TYPE_LABELS[a.type]}
                </PartButton>
              ))}
            </span>
            {room.trees.length > 0 && (
              <>
                <span className="part-title">Outside</span>
                <span className="part-group">
                  {room.trees.map((t, n) => (
                    <PartButton key={t.id} active={isSelected({ kind: "tree", id: t.id })} onClick={() => show({ kind: "tree", id: t.id })}>
                      Tree {room.trees.length > 1 ? n + 1 : ""}
                    </PartButton>
                  ))}
                </span>
              </>
            )}
          </nav>
          <PartEditor room={room} project={project} house={project.house} selection={selection} onSelect={show} edit={edit} dispatch={dispatch} />
        </section>
        <BalanceCard items={balance} minute={minute} objects={here.map((a) => ({ name: a.name, type: a.type, watts: a.share[minute] * a.fullHeatW }))} />
      </div>
    </div>
  );
}

function PartButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="part-button" aria-pressed={active} onClick={onClick}>
      {children}
    </button>
  );
}

interface EditorProps {
  project: Project;
  room: Room;
  house: House;
  selection: Selection;
  onSelect: (selection: Selection) => void;
  edit: (patch: Partial<Omit<Room, "id">>) => void;
  dispatch: Props["dispatch"];
}

function PartEditor(props: EditorProps) {
  const { room, selection } = props;
  if (selection.kind === "object") {
    const appliance = room.appliances.find((a) => a.id === selection.id);
    if (appliance) return <ObjectEditor {...props} appliance={appliance} />;
  }
  if (selection.kind === "tree") {
    const tree = room.trees.find((t) => t.id === selection.id);
    if (tree) {
      const remove = () => {
        props.edit({ trees: room.trees.filter((t) => t.id !== tree.id) });
        props.onSelect({ kind: "room" });
      };
      return <TreeEditor project={props.project} room={room} tree={tree} onChange={(trees) => props.edit({ trees })} onDelete={remove} dispatch={props.dispatch} />;
    }
  }
  const surface = "wall" in selection ? roomSurfaces(room)[selection.wall] : undefined;
  if (surface) {
    const wall = room.walls[surface.index];
    if (selection.kind === "wall") return <WallEditor {...props} surface={surface} />;
    const window = selection.kind === "window" && wall.windows.find((w) => w.id === selection.id);
    if (window) return <WindowEditor {...props} surface={surface} window={window} />;
    const door = selection.kind === "door" && wall.doors.find((d) => d.id === selection.id);
    if (door) return <DoorEditor {...props} surface={surface} door={door} />;
  }
  return <WholeRoomEditor {...props} />;
}

const SHAPES = ["rect", "L", "oval"] as const;
const CORNERS = ["0", "1", "2", "3"] as const;

function WholeRoomEditor({ room, house, edit }: EditorProps) {
  const { people, shape } = room;
  const walls = (side: number) => COMPASS_LABELS[wallCompass(house.topFaces, side)].toLowerCase();
  const changeShape = (kind: (typeof SHAPES)[number]) => {
    const half = (x: number) => Math.round(x * 5) / 10;
    const next: Room["shape"] = kind === "L" ? { kind, corner: 1, cutLengthM: half(room.lengthM), cutWidthM: half(room.widthM) } : { kind };
    edit(reshape(room, { shape: next }));
  };
  return (
    <div className="part-editor">
      <TextField label="Room name" value={room.name} onChange={(name) => edit({ name })} />
      <Select
        label="Shape"
        info="roomShape"
        value={shape.kind}
        options={SHAPES}
        labels={{ rect: "Rectangle", L: "L-shape", oval: "Oval or round" }}
        onChange={changeShape}
      />
      <div className="field-grid">
        <NumberField label="Length" unit="m" value={room.lengthM} {...WALL_RANGE} step={0.05} decimals={2} onChange={(lengthM) => edit({ lengthM })} />
        <NumberField label="Width" unit="m" value={room.widthM} {...WALL_RANGE} step={0.05} decimals={2} onChange={(widthM) => edit({ widthM })} />
        <NumberField
          label={room.roof ? "Height in the middle" : "Wall height"}
          unit="m"
          value={room.ceilingHeightM}
          {...HEIGHT_RANGE}
          step={0.05}
          decimals={2}
          onChange={(ceilingHeightM) => edit({ ceilingHeightM })}
        />
        <span className="muted small volume">{roomArea(room).toFixed(1)} m²</span>
      </div>
      {shape.kind === "L" && (
        <div className="field-grid">
          <Select
            label="Missing corner"
            value={String(shape.corner) as (typeof CORNERS)[number]}
            options={CORNERS}
            labels={{
              "0": `${walls(0)}–${walls(3)}`,
              "1": `${walls(0)}–${walls(1)}`,
              "2": `${walls(2)}–${walls(1)}`,
              "3": `${walls(2)}–${walls(3)}`,
            }}
            onChange={(corner) => edit(reshape(room, { shape: { ...shape, corner: Number(corner) as 0 | 1 | 2 | 3 } }))}
          />
          <span />
          <NumberField
            label="Its length"
            unit="m"
            value={shape.cutLengthM}
            min={0.1}
            max={Math.max(0.1, room.lengthM - 0.5)}
            step={0.1}
            decimals={2}
            onChange={(cutLengthM) => edit({ shape: { ...shape, cutLengthM } })}
          />
          <NumberField
            label="Its width"
            unit="m"
            value={shape.cutWidthM}
            min={0.1}
            max={Math.max(0.1, room.widthM - 0.5)}
            step={0.1}
            decimals={2}
            onChange={(cutWidthM) => edit({ shape: { ...shape, cutWidthM } })}
          />
        </div>
      )}
      {shape.kind === "rect" && (
        <span className="label-row">
          <label className="check">
            <input type="checkbox" checked={room.roof !== null} onChange={(e) => edit(reshape(room, { roof: e.target.checked ? { lowWallM: 1 } : null }))} />
            Directly under a sloped roof
          </label>
          <InfoTip term="slopedRoof" />
        </span>
      )}
      {room.roof && (
        <NumberField
          label="Height of the low walls"
          unit="m"
          value={room.roof.lowWallM}
          min={LOW_WALL_RANGE.min}
          max={Math.min(LOW_WALL_RANGE.max, room.ceilingHeightM)}
          step={0.1}
          decimals={2}
          onChange={(lowWallM) => edit({ roof: { lowWallM } })}
        />
      )}
      <Select
        label="Insulation"
        info="insulation"
        value={room.insulation}
        options={INSULATION_LEVELS}
        labels={INSULATION_LABELS}
        onChange={(insulation: InsulationLevel) => edit({ insulation })}
      />
      <p className="muted small">{INSULATION_NOTES[room.insulation]}</p>
      <NumberField
        label="Wanted temperature"
        info="targetTemp"
        unit="°C"
        value={room.targetTempC}
        {...ROOM_RANGE}
        step={0.5}
        onChange={(targetTempC) => edit({ targetTempC })}
      />
      <h3>
        People in this room <InfoTip term="people" />
      </h3>
      <div className="field-grid">
        <NumberField label="Adults" value={people.adults} {...PEOPLE_RANGE} integer onChange={(adults) => edit({ people: { ...people, adults } })} />
        <NumberField label="Children" value={people.children} {...PEOPLE_RANGE} integer onChange={(children) => edit({ people: { ...people, children } })} />
      </div>
      <TimesField label="When they are here" schedule={people.schedule} onChange={({ schedule }) => edit({ people: { ...people, schedule } })} />
    </div>
  );
}

function ObjectEditor({ project, room, house, appliance, onSelect, edit }: EditorProps & { appliance: Appliance }) {
  const update = (patch: Partial<Omit<Appliance, "id">>) =>
    edit({ appliances: room.appliances.map((a) => (a.id === appliance.id ? { ...a, ...patch } : a)) });
  const props = { appliance, house, update };
  const placed = placeObjects(room).find((o) => o.appliance.id === appliance.id);
  const canTurn = placed && placed.mount !== "wall" && placed.mount !== "ceiling";
  const turned = canTurn ? movedTo(room, placed, placed.x, placed.y, (placed.turnDeg + 90) % 360) : null;

  return (
    <div className="part-editor">
      <h3>{TYPE_LABELS[appliance.type]}</h3>
      <TextField label="Name" value={appliance.name} onChange={(name) => update({ name })} />
      {!isFurniture(appliance.type) && (
        <>
          <SourceField {...props} />
          {appliance.type === "lighting" && <BulbFields {...props} />}
          {appliance.type !== "wood_stove" && appliance.type !== "lighting" && (
            <NumberField
              label={appliance.type === "pool" ? "Power of the heater" : "Power"}
              info="power"
              unit="W"
              value={appliance.powerW}
              min={0}
              step={10}
              onChange={(powerW) => update({ powerW })}
            />
          )}
          {appliance.type === "other" && <HeatShareField {...props} />}
          <WhenField {...props} />
          {appliance.type === "pool" && <PoolFields {...props} />}
        </>
      )}
      {placeNote(project, room, appliance) && (
        <p className="place-note small">
          {placeNote(project, room, appliance)} <InfoTip term="place" />
        </p>
      )}
      <div className="editor-actions">
        {canTurn && (
          <button type="button" className="button secondary" disabled={!turned} onClick={() => turned && update({ place: turned })}>
            Turn
          </button>
        )}
        <button
          type="button"
          className="button danger"
          onClick={() => {
            edit({ appliances: room.appliances.filter((a) => a.id !== appliance.id) });
            onSelect({ kind: "room" });
          }}
        >
          Delete
        </button>
      </div>
      {appliance.type === "floor_heating" && <p className="muted small">Floor heating warms the whole floor. In the picture its pipes turn red while it works.</p>}
    </div>
  );
}

function WallEditor({ room, house, surface, edit, dispatch }: EditorProps & { surface: Surface }) {
  const wall = room.walls[surface.index];
  const { topFaces } = house;
  const roof = surface.kind === "roof";
  const setWall = (next: Room["walls"][number]) => edit({ walls: room.walls.map((w, i) => (i === surface.index ? next : w)) });
  // Only walls over the full length or width can be changed here; the others follow from the shape.
  const key = surface.side % 2 === 0 ? "lengthM" : "widthM";
  const whole = room.shape.kind !== "oval" && Math.abs(surface.lengthM - room[key]) < 0.001;

  /** A wall keeps its own shadow only while it differs from the rest of this side of the house. */
  const setShadow = (shadow: WallShadow) => {
    const { shadow: _, ...rest } = wall;
    const usual = shadowOf(rest, surface, house);
    setWall(shadow.when === usual.when && (shadow.when === "none" || shadow.by === usual.by) ? rest : { ...rest, shadow });
  };

  const setOutside = (outside: boolean) =>
    setWall({
      outside,
      windows: outside ? wall.windows : [],
      doors: wall.doors.map(({ leadsTo: _, open: __, ...d }) => ({ ...d, kind: outside ? ("front" as const) : ("inside" as const) })),
    });

  return (
    <div className="part-editor">
      <h3>{surfaceTitle(topFaces, surface)}</h3>
      {whole && !roof ? (
        <div className="field-grid">
          <NumberField label="Length" unit="m" value={surface.lengthM} {...WALL_RANGE} step={0.05} decimals={2} onChange={(value) => edit({ [key]: value })} />
          {!room.roof && (
            <NumberField
              label="Height"
              unit="m"
              value={room.ceilingHeightM}
              {...HEIGHT_RANGE}
              step={0.05}
              decimals={2}
              onChange={(ceilingHeightM) => edit({ ceilingHeightM })}
            />
          )}
        </div>
      ) : (
        <p className="muted small">
          {surface.lengthM.toFixed(2)} m long, {surface.heightM.toFixed(2)} m {roof ? "up the slope" : "high"}. Change it under “Whole room”.
        </p>
      )}
      <Select
        label={roof ? "This side faces" : "This wall faces"}
        info="topFaces"
        value={wallCompass(topFaces, surface.side)}
        options={COMPASS}
        labels={COMPASS_LABELS}
        // The house is stored by the direction of the top wall; each next side is two steps (90°) further.
        onChange={(value) => dispatch({ type: "setTopFaces", topFaces: wallCompass(value, 4 - surface.side) })}
      />
      <p className="muted small">Turns the whole house: the other walls and rooms follow.</p>
      {!roof && (
        <span className="label-row">
          <label className="check">
            <input type="checkbox" checked={wall.outside} onChange={(e) => setOutside(e.target.checked)} />
            Outdoors is behind this wall
          </label>
          <InfoTip term="outsideWalls" />
        </span>
      )}
      {wall.outside && (
        <>
          <ShadowFields label={`This whole ${roof ? "roof side" : "wall"} is in shadow`} value={shadowOf(wall, surface, house)} onChange={setShadow} />
          <p className="muted small">For a single tree press “+ Tree outside” above the picture.</p>
        </>
      )}
      <p className="muted small">Use “+ Window” and “+ Door” above the picture to add one to this wall.</p>
      {!wall.outside && <p className="muted small">There is another room behind it, so it has no windows.</p>}
    </div>
  );
}

function WindowEditor({ room, house, surface, window, onSelect, edit }: EditorProps & { surface: Surface; window: RoomWindow }) {
  const wall = room.walls[surface.index];
  const length = wallLengthCm(surface);
  const height = freeHeightCm(surface, window.fromLeftCm, window.widthCm);
  const setWindows = (windows: RoomWindow[]) => edit({ walls: room.walls.map((w, i) => (i === surface.index ? { ...w, windows } : w)) });
  const update = (patch: Partial<RoomWindow>) => setWindows(wall.windows.map((w) => (w.id === window.id ? fitWindow({ ...w, ...patch }, surface) : w)));

  return (
    <div className="part-editor">
      <h3>Window, {surfaceTitle(house.topFaces, surface).toLowerCase()}</h3>
      <div className="field-grid">
        <NumberField label="Width" unit="cm" value={window.widthCm} min={20} max={length} integer onChange={(widthCm) => update({ widthCm })} />
        <NumberField label="Height" unit="cm" value={window.heightCm} min={20} max={height} integer onChange={(heightCm) => update({ heightCm })} />
        <NumberField
          label="From left corner"
          info="fromLeft"
          unit="cm"
          value={window.fromLeftCm}
          min={0}
          max={Math.max(0, length - window.widthCm)}
          integer
          onChange={(fromLeftCm) => update({ fromLeftCm })}
        />
        <NumberField
          label={surface.kind === "roof" ? "Up the slope" : "Above floor"}
          unit="cm"
          value={window.sillCm}
          min={0}
          max={Math.max(0, height - window.heightCm)}
          integer
          onChange={(sillCm) => update({ sillCm })}
        />
      </div>
      {otherBoxes(wall, window.id).some((o) => boxesOverlap(o, window)) && <p className="warning small">This window overlaps another window or a door.</p>}
      <Select label="Glass" info="glass" value={window.glass} options={GLASS_TYPES} labels={GLASS_LABELS} onChange={(glass) => update({ glass })} />
      <Select label="Sun protection" info="shade" value={window.shade} options={SHADE_TYPES} labels={SHADE_LABELS} onChange={(shade) => update({ shade })} />
      <button
        type="button"
        className="button danger"
        onClick={() => {
          setWindows(wall.windows.filter((w) => w.id !== window.id));
          onSelect({ kind: "wall", wall: surface.index });
        }}
      >
        Delete window
      </button>
    </div>
  );
}

function DoorEditor({ room, house, surface, door, onSelect, edit }: EditorProps & { surface: Surface; door: Door }) {
  const wall = room.walls[surface.index];
  const length = wallLengthCm(surface);
  const setDoors = (doors: Door[]) => edit({ walls: room.walls.map((w, i) => (i === surface.index ? { ...w, doors } : w)) });
  const update = (patch: Partial<Door>) => setDoors(wall.doors.map((d) => (d.id === door.id ? fitDoor({ ...d, ...patch }, surface) : d)));
  const box = { fromLeftCm: door.fromLeftCm, widthCm: door.widthCm, sillCm: 0, heightCm: door.heightCm };
  /** A garage door is much wider than a front door. */
  const changeKind = (kind: DoorKind) => {
    const garage = (k: DoorKind) => k.startsWith("garage");
    const { widthCm, heightCm } = newDoor(kind);
    update({ kind, ...(garage(kind) !== garage(door.kind) && { widthCm, heightCm }) });
  };

  return (
    <div className="part-editor">
      <h3>Door, {surfaceTitle(house.topFaces, surface).toLowerCase()}</h3>
      {wall.outside ? (
        <Select label="Kind" info="doorKind" value={door.kind} options={DOOR_KINDS.filter((k) => k !== "inside")} labels={DOOR_LABELS} onChange={changeKind} />
      ) : (
        <DoorTarget room={room} house={house} door={door} update={update} />
      )}
      <div className="field-grid">
        <NumberField label="Width" unit="cm" value={door.widthCm} min={50} max={length} integer onChange={(widthCm) => update({ widthCm })} />
        <NumberField label="Height" unit="cm" value={door.heightCm} min={50} max={Math.floor(surface.heightM * 100)} integer onChange={(heightCm) => update({ heightCm })} />
        <NumberField
          label="From left corner"
          info="fromLeft"
          unit="cm"
          value={door.fromLeftCm}
          min={0}
          max={Math.max(0, length - door.widthCm)}
          integer
          onChange={(fromLeftCm) => update({ fromLeftCm })}
        />
      </div>
      {otherBoxes(wall, door.id).some((o) => boxesOverlap(o, box)) && <p className="warning small">This door overlaps a window or another door.</p>}
      <button
        type="button"
        className="button danger"
        onClick={() => {
          setDoors(wall.doors.filter((d) => d.id !== door.id));
          onSelect({ kind: "wall", wall: surface.index });
        }}
      >
        Delete door
      </button>
    </div>
  );
}

/** Which room is behind an inside door, and whether it is usually open. */
function DoorTarget({ room, house, door, update }: { room: Room; house: House; door: Door; update: (patch: Partial<Door>) => void }) {
  const own = house.floors.find((f) => f.rooms.some((x) => x.id === room.id));
  // Rooms on the same floor first; another floor can be reached over the stairs.
  const floors = [...house.floors].sort((a, b) => Number(b === own) - Number(a === own));
  const others = floors.flatMap((f) => f.rooms.filter((x) => x.id !== room.id).map((x) => ({ id: x.id, label: f === own ? x.name : `${x.name} (${f.name})` })));
  return (
    <>
      <Select
        label="It leads to"
        info="openDoor"
        value={door.leadsTo ?? ""}
        options={["", ...others.map((o) => o.id)]}
        labels={{ "": "Not chosen", ...Object.fromEntries(others.map((o) => [o.id, o.label])) }}
        onChange={(id) => update(id ? { leadsTo: id } : { leadsTo: undefined, open: undefined })}
      />
      {door.leadsTo && (
        <label className="check">
          <input type="checkbox" checked={door.open === true} onChange={(e) => update({ open: e.target.checked })} />
          Usually open
        </label>
      )}
    </>
  );
}

const BALANCE_LABELS: Record<BalanceItem["part"], string> = {
  heaters: "Heating",
  sun: "Sunshine",
  people: "People",
  appliances: "Other objects",
  pool: "Pool",
  airing: "Open windows",
  walls: "Walls",
  windows: "Windows",
  doors: "Doors",
  roof: "Roof",
  floor: "Floor",
  air: "Fresh air",
  neighbours: "Other rooms",
};

interface BalanceProps {
  items: BalanceItem[];
  minute: number;
  /** Heat each object gives at this moment. */
  objects: { name: string; type: Appliance["type"]; watts: number }[];
}

/** Where the heat comes from and where it goes at the chosen time. */
function BalanceCard({ items, minute, objects }: BalanceProps) {
  const shown = items.filter((i) => Math.abs(i.watts) >= 0.5);
  const largest = Math.max(1, ...shown.map((i) => Math.abs(i.watts)));
  const giving = objects.filter((o) => o.watts >= 0.5).sort((a, b) => b.watts - a.watts);
  const group = (sign: 1 | -1) => {
    const list = shown.filter((i) => Math.sign(i.watts) === sign).sort((a, b) => Math.abs(b.watts) - Math.abs(a.watts));
    const total = list.reduce((sum, i) => sum + Math.abs(i.watts), 0);
    return (
      <div className={sign === 1 ? "balance in" : "balance out"}>
        <div className="balance-head">
          <span>{sign === 1 ? "Heat coming in" : "Heat going out"}</span>
          <b>{formatWatts(total)}</b>
        </div>
        {list.map((i) => (
          <div key={i.part} className="balance-row">
            <span>{i.part === "heaters" && sign === -1 ? "Air conditioner" : BALANCE_LABELS[i.part]}</span>
            <span className="balance-bar">
              <span style={{ width: `${(Math.abs(i.watts) / largest) * 100}%` }} />
            </span>
            <span className="num">{formatWatts(Math.abs(i.watts))}</span>
          </div>
        ))}
      </div>
    );
  };
  return (
    <section className="card">
      <h2>
        Heat at {formatTime(minute)} <InfoTip term="balance" />
      </h2>
      {group(1)}
      {group(-1)}
      <div className="balance objects">
        <div className="balance-head">
          <span>Objects giving heat now</span>
        </div>
        {giving.length === 0 && <div className="muted small">None at this time.</div>}
        {giving.map((o, i) => (
          <div key={i} className="balance-row">
            <span className="object-heat">{o.name}</span>
            <span className="num">{formatWatts(o.watts)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
