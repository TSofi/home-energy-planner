import { useDeferredValue, useEffect, useId, useMemo, useState } from "react";
import {
  GLASS_TYPES,
  INSULATION_LEVELS,
  SHADE_TYPES,
  WALL_INDEXES,
  COMPASS,
  fitWindow,
  formatTime,
  heatBalance,
  roomArea,
  scheduleMask,
  simulateDay,
  sunDay,
  wallCompass,
  wallLengthM,
  windowsOverlap,
  type BalanceItem,
  type Compass,
  type GlassType,
  type InsulationLevel,
  type Project,
  type Room,
  type RoomWindow,
  type ShadeType,
} from "../../engine";
import { newWindow } from "../../domain/defaults";
import { HEIGHT_RANGE, PEOPLE_RANGE, ROOM_RANGE, WALL_RANGE } from "../../domain/validate";
import { NumberField, TextField } from "../components/fields";
import { comfortText } from "../components/HeatResults";
import { InfoTip } from "../components/InfoTip";
import { ModelOptionsBar } from "../components/ModelOptionsBar";
import { RoomScene, type Selection } from "../components/RoomScene";
import { ScheduleEditor } from "../components/ScheduleEditor";
import { TemperatureChart } from "../components/TemperatureChart";
import { formatKWh, formatTemp, formatWatts } from "../format";
import { COMPASS_LABELS, GLASS_LABELS, INSULATION_LABELS, INSULATION_NOTES, SHADE_LABELS, type Term } from "../glossary";
import { yawFacing } from "../room3d";
import type { ProjectAction } from "../state/projectReducer";

interface Props {
  project: Project;
  dispatch: (action: ProjectAction) => void;
  roomId: string | null;
  onRoom: (roomId: string) => void;
}

/** 3D view of one room: change it directly in the picture and watch the day go by. */
export function RoomPage({ project, dispatch, roomId, onRoom }: Props) {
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
      <RoomSimulation key={current.room.id} room={current.room} project={project} dispatch={dispatch} />
    </div>
  );
}

const DAY_SECONDS = 24;

function RoomSimulation({ room, project, dispatch }: { room: Room; project: Project; dispatch: Props["dispatch"] }) {
  const [selection, setSelection] = useState<Selection>({ kind: "room" });
  const [yaw, setYaw] = useState(() => yawFacing(Math.max(0, room.walls.findIndex((w) => w.windows.length > 0))) + 15);
  const [minute, setMinute] = useState(14 * 60);
  const [playing, setPlaying] = useState(false);
  const [history, setHistory] = useState<Room[]>([]);

  // The picture follows the mouse at once; the calculation may lag a moment behind.
  const simulated = useDeferredValue(project);
  const result = useMemo(() => simulateDay(simulated), [simulated]);
  const sunMinutes = useMemo(() => sunDay(project.climate), [project.climate]);
  const heat = result.rooms.find((r) => r.id === room.id)?.heat;
  const balance = useMemo(
    () => heatBalance(simulated.house, result, simulated.climate.groundC, room.id, minute),
    [simulated, result, room.id, minute],
  );
  const running = new Map(result.appliances.filter((a) => a.roomId === room.id).map((a) => [a.id, a.share[minute]]));
  const present = project.options.people && scheduleMask(room.people.schedule)[minute] === 1;

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setMinute((m) => (m + 5) % 1440), (DAY_SECONDS * 1000) / 288);
    return () => clearInterval(timer);
  }, [playing]);

  const remember = () => setHistory((h) => [...h.slice(-49), room]);
  const change = (patch: Partial<Room>) => dispatch({ type: "updateRoom", roomId: room.id, patch });
  const edit = (patch: Partial<Room>) => {
    remember();
    change(patch);
  };
  const undo = () => {
    const { id: _id, appliances: _appliances, ...before } = history[history.length - 1];
    change(before);
    setHistory(history.slice(0, -1));
  };
  const select = (next: Selection) => {
    setSelection(next);
  };
  const show = (next: Selection) => {
    setSelection(next);
    if (next.kind !== "room") setYaw(yawFacing(next.wall));
  };

  const comfort = heat && comfortText({ heat });

  return (
    <div className="room-layout">
      <div className="room-main">
        <section className="card scene-card">
          <div className="scene-status" aria-live="off">
            <strong>{formatTime(minute)}</strong>
            <span>Room {heat ? formatTemp(heat.tempC[minute]) : "–"}</span>
            <span>Outdoors {formatTemp(result.outsideC[minute])}</span>
            <span className="spacer" />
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
            topFaces={project.house.topFaces}
            yaw={yaw}
            onYaw={setYaw}
            selection={selection}
            onSelect={select}
            onDragStart={remember}
            onChange={change}
            roomC={heat?.tempC[minute] ?? room.targetTempC}
            sun={sunMinutes[minute]}
            beam={project.options.sun ? sunMinutes[minute].beam : 0}
            running={running}
            adults={present ? room.people.adults : 0}
            children={present ? room.people.children : 0}
          />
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
            Drag the picture to turn the room. Drag a window to move it, its corners to resize it, and the arrows to pull a wall or the
            ceiling. Click a wall to select it, for example to add a window or to say which way it faces.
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
                { label: "Wanted", kind: "wanted", values: heat.tempC.map(() => heat.targetTempC) },
                { label: "Outdoors", kind: "outside", values: result.outsideC },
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
            {WALL_INDEXES.map((i) => (
              <span key={i} className="part-group">
                <PartButton active={selection.kind === "wall" && selection.wall === i} onClick={() => show({ kind: "wall", wall: i })}>
                  {COMPASS_LABELS[wallCompass(project.house.topFaces, i)]} wall
                </PartButton>
                {room.walls[i].windows.map((w, n) => (
                  <PartButton
                    key={w.id}
                    active={selection.kind === "window" && selection.id === w.id}
                    onClick={() => show({ kind: "window", wall: i, id: w.id })}
                  >
                    Window {n + 1}
                  </PartButton>
                ))}
              </span>
            ))}
          </nav>
          <PartEditor room={room} topFaces={project.house.topFaces} selection={selection} onSelect={show} edit={edit} dispatch={dispatch} />
        </section>
        <BalanceCard items={balance} minute={minute} />
      </div>
    </div>
  );
}

function PartButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className="part-button" aria-pressed={active} onClick={onClick}>
      {children}
    </button>
  );
}

interface EditorProps {
  room: Room;
  topFaces: Compass;
  selection: Selection;
  onSelect: (selection: Selection) => void;
  edit: (patch: Partial<Room>) => void;
  dispatch: Props["dispatch"];
}

function PartEditor(props: EditorProps) {
  const { room, selection } = props;
  if (selection.kind === "wall") return <WallEditor {...props} wall={selection.wall} />;
  if (selection.kind === "window") {
    const window = room.walls[selection.wall].windows.find((w) => w.id === selection.id);
    if (window) return <WindowEditor {...props} wall={selection.wall} window={window} />;
  }
  return <WholeRoomEditor {...props} />;
}

function WholeRoomEditor({ room, edit }: EditorProps) {
  const { people } = room;
  return (
    <div className="part-editor">
      <TextField label="Room name" value={room.name} onChange={(name) => edit({ name })} />
      <div className="field-grid">
        <NumberField label="Length" unit="m" value={room.lengthM} {...WALL_RANGE} step={0.05} decimals={2} onChange={(lengthM) => edit({ lengthM })} />
        <NumberField label="Width" unit="m" value={room.widthM} {...WALL_RANGE} step={0.05} decimals={2} onChange={(widthM) => edit({ widthM })} />
        <NumberField
          label="Wall height"
          unit="m"
          value={room.ceilingHeightM}
          {...HEIGHT_RANGE}
          step={0.05}
          decimals={2}
          onChange={(ceilingHeightM) => edit({ ceilingHeightM })}
        />
        <span className="muted small volume">{roomArea(room).toFixed(1)} m²</span>
      </div>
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
        <NumberField
          label="Adults"
          value={people.adults}
          {...PEOPLE_RANGE}
          integer
          onChange={(adults) => edit({ people: { ...people, adults } })}
        />
        <NumberField
          label="Children"
          value={people.children}
          {...PEOPLE_RANGE}
          integer
          onChange={(children) => edit({ people: { ...people, children } })}
        />
      </div>
      <ScheduleEditor schedule={people.schedule} emptyText="Nobody is ever here" onChange={(schedule) => edit({ people: { ...people, schedule } })} />
    </div>
  );
}

function WallEditor({ room, topFaces, wall, onSelect, edit, dispatch }: EditorProps & { wall: number }) {
  const { outside, windows } = room.walls[wall];
  const lengthKey = wall % 2 === 0 ? "lengthM" : "widthM";
  const setWall = (next: Room["walls"][number]) => edit({ walls: room.walls.map((w, i) => (i === wall ? next : w)) });

  const addWindow = () => {
    const length = Math.floor(wallLengthM(room, wall) * 100);
    const height = Math.floor(room.ceilingHeightM * 100);
    // The first free place from the left, with a smaller window if needed.
    for (const widthCm of [140, 100, 60, 30]) {
      for (let fromLeftCm = Math.min(30, Math.max(0, length - widthCm)); fromLeftCm + widthCm <= length; fromLeftCm += 10) {
        const window = fitWindow(newWindow({ widthCm, fromLeftCm }), length, height);
        if (windows.some((w) => windowsOverlap(w, window))) continue;
        setWall({ outside, windows: [...windows, window] });
        return onSelect({ kind: "window", wall, id: window.id });
      }
    }
  };

  return (
    <div className="part-editor">
      <h3>{COMPASS_LABELS[wallCompass(topFaces, wall)]} wall</h3>
      <div className="field-grid">
        <NumberField
          label="Length"
          unit="m"
          value={wallLengthM(room, wall)}
          {...WALL_RANGE}
          step={0.05}
          decimals={2}
          onChange={(value) => edit({ [lengthKey]: value })}
        />
        <NumberField
          label="Height"
          unit="m"
          value={room.ceilingHeightM}
          {...HEIGHT_RANGE}
          step={0.05}
          decimals={2}
          onChange={(ceilingHeightM) => edit({ ceilingHeightM })}
        />
      </div>
      <Select
        label="This wall faces"
        info="topFaces"
        value={wallCompass(topFaces, wall)}
        options={COMPASS}
        labels={COMPASS_LABELS}
        // The house is stored by the direction of the first wall; each next wall is two steps (90°) further.
        onChange={(value) => dispatch({ type: "setTopFaces", topFaces: wallCompass(value, 4 - wall) })}
      />
      <p className="muted small">Turns the whole house: the other walls and rooms follow.</p>
      <span className="label-row">
        <label className="check">
          <input
            type="checkbox"
            checked={outside}
            onChange={(e) => setWall({ outside: e.target.checked, windows: e.target.checked ? windows : [] })}
          />
          Outdoors is behind this wall
        </label>
        <InfoTip term="outsideWalls" />
      </span>
      {outside ? (
        <button type="button" className="button secondary" onClick={addWindow}>
          + Add window
        </button>
      ) : (
        <p className="muted small">There is another room behind it, so it has no windows.</p>
      )}
    </div>
  );
}

function WindowEditor({ room, topFaces, wall, window, onSelect, edit }: EditorProps & { wall: number; window: RoomWindow }) {
  const length = Math.floor(wallLengthM(room, wall) * 100);
  const height = Math.floor(room.ceilingHeightM * 100);
  const others = room.walls[wall].windows.filter((w) => w.id !== window.id);
  const setWindows = (windows: RoomWindow[]) => edit({ walls: room.walls.map((w, i) => (i === wall ? { ...w, windows } : w)) });
  const update = (patch: Partial<RoomWindow>) =>
    setWindows(room.walls[wall].windows.map((w) => (w.id === window.id ? fitWindow({ ...w, ...patch }, length, height) : w)));

  return (
    <div className="part-editor">
      <h3>Window in the {COMPASS_LABELS[wallCompass(topFaces, wall)].toLowerCase()} wall</h3>
      <div className="field-grid">
        <NumberField label="Width" unit="cm" value={window.widthCm} min={20} max={length} integer onChange={(widthCm) => update({ widthCm })} />
        <NumberField label="Height" unit="cm" value={window.heightCm} min={20} max={height} integer onChange={(heightCm) => update({ heightCm })} />
        <NumberField
          label="From left corner"
          info="fromLeft"
          unit="cm"
          value={window.fromLeftCm}
          min={0}
          max={length - window.widthCm}
          integer
          onChange={(fromLeftCm) => update({ fromLeftCm })}
        />
        <NumberField
          label="Above floor"
          unit="cm"
          value={window.sillCm}
          min={0}
          max={height - window.heightCm}
          integer
          onChange={(sillCm) => update({ sillCm })}
        />
      </div>
      {others.some((w) => windowsOverlap(w, window)) && <p className="warning small">This window overlaps another one.</p>}
      <Select
        label="Glass"
        info="glass"
        value={window.glass}
        options={GLASS_TYPES}
        labels={GLASS_LABELS}
        onChange={(glass: GlassType) => update({ glass })}
      />
      <Select
        label="Sun protection"
        info="shade"
        value={window.shade}
        options={SHADE_TYPES}
        labels={SHADE_LABELS}
        onChange={(shade: ShadeType) => update({ shade })}
      />
      <button
        type="button"
        className="button danger"
        onClick={() => {
          setWindows(others);
          onSelect({ kind: "wall", wall });
        }}
      >
        Delete window
      </button>
    </div>
  );
}

interface SelectProps<T extends string> {
  label: string;
  info?: Term;
  value: T;
  options: readonly T[];
  labels: Record<T, string>;
  onChange: (value: T) => void;
}

function Select<T extends string>({ label, info, value, options, labels, onChange }: SelectProps<T>) {
  const id = useId();
  return (
    <span className="field">
      <span className="label-row">
        <label htmlFor={id}>{label}</label>
        {info && <InfoTip term={info} />}
      </span>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o} value={o}>
            {labels[o]}
          </option>
        ))}
      </select>
    </span>
  );
}

const BALANCE_LABELS: Record<BalanceItem["part"], string> = {
  heaters: "Heating",
  sun: "Sunshine",
  people: "People",
  appliances: "Appliances",
  walls: "Walls",
  windows: "Windows",
  roof: "Roof",
  floor: "Floor",
  air: "Fresh air",
  neighbours: "Other rooms",
};

/** Where the heat comes from and where it goes at the chosen time. */
function BalanceCard({ items, minute }: { items: BalanceItem[]; minute: number }) {
  const shown = items.filter((i) => Math.abs(i.watts) >= 0.5);
  const largest = Math.max(1, ...shown.map((i) => Math.abs(i.watts)));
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
    </section>
  );
}
