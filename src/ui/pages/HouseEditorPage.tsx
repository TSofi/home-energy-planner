import { useEffect, useState } from "react";
import { roomArea, type Appliance, type Floor, type House, type Project, type Room } from "../../engine";
import { TYPE_LABELS, catalogItem, groupOf, type ObjectGroup } from "../../domain/catalog";
import { addedFloor, type FloorKind } from "../../domain/factories";
import { HEIGHT_RANGE, WALL_RANGE } from "../../domain/validate";
import { AddObjectButton } from "../components/AddObjectDialog";
import { EnergyCard } from "../components/EnergyCard";
import { NumberField, TextField } from "../components/fields";
import { InfoTip } from "../components/InfoTip";
import { BulbFields, HeatShareField, PoolFields, SourceField, WhenField, fireText } from "../components/ObjectFields";
import { PoolCard } from "../components/PoolCard";
import { RoomHeatFields } from "../components/RoomHeatFields";
import { ShadowRow } from "../components/ShadowQuestions";
import type { SeasonQuestion } from "../components/SeasonBar";
import { WeatherCard } from "../components/WeatherCard";
import type { ProjectAction } from "../state/projectReducer";
import { wallsText } from "../surfaceNames";

interface Props {
  project: Project;
  dispatch: (action: ProjectAction) => void;
  onOpenRoom: (roomId: string) => void;
  onSeason: (question: SeasonQuestion) => void;
  onPrices: () => void;
}

/** From the ground floor up, then the basements: a new floor always appears right above the buttons that add it. */
const floorOrder = (a: Floor, b: Floor) => Number(a.level < 0) - Number(b.level < 0) || Math.abs(a.level) - Math.abs(b.level);

export function HouseEditorPage({ project, dispatch, onOpenRoom, onSeason, onPrices }: Props) {
  const { house } = project;
  const floors = [...house.floors].sort(floorOrder);
  const [added, setAdded] = useState<string | null>(null);

  // Show the new floor and let the user name it at once.
  useEffect(() => {
    if (!added) return;
    const card = document.getElementById(`floor-${added}`);
    card?.scrollIntoView({ behavior: "smooth", block: "center" });
    card?.querySelector("input")?.select();
    const timer = setTimeout(() => setAdded(null), 2500);
    return () => clearTimeout(timer);
  }, [added]);

  const addFloor = (kind: FloorKind) => {
    const floor = addedFloor(house, kind);
    dispatch({ type: "addFloor", floor });
    setAdded(floor.id);
  };

  return (
    <div className="page">
      <section className="card house-name">
        <TextField label="House name" value={house.name} onChange={(name) => dispatch({ type: "renameHouse", name })} />
        <span className="muted small">
          {house.floors.length} floor(s), {house.floors.reduce((n, f) => n + f.rooms.length, 0)} room(s),{" "}
          {house.floors.reduce((m2, f) => m2 + f.rooms.reduce((s, r) => s + roomArea(r), 0), 0).toFixed(1)} m²
        </span>
        <ShadowRow house={house} onSave={(shadow, topFaces) => {
            dispatch({ type: "setShadow", shadow });
            if (topFaces !== house.topFaces) dispatch({ type: "setTopFaces", topFaces });
          }} />
      </section>

      <WeatherCard climate={project.climate} dispatch={dispatch} onAsk={onSeason} />
      <EnergyCard project={project} dispatch={dispatch} onPrices={onPrices} />

      {floors.length === 0 && <p className="empty">This house has no floors yet. Add one to start.</p>}
      {floors.map((floor) => (
        <FloorCard key={floor.id} floor={floor} floors={floors} house={house} isNew={floor.id === added} dispatch={dispatch} onOpenRoom={onOpenRoom} />
      ))}

      <section className="card add-floor" aria-label="Add a floor">
        <span>
          Add a floor <InfoTip term="addFloor" />
        </span>
        <button type="button" className="button" onClick={() => addFloor("rooms")}>
          + Floor with rooms
        </button>
        <button type="button" className="button secondary" onClick={() => addFloor("open")}>
          + One big room on a whole floor
        </button>
        <button type="button" className="button secondary" onClick={() => addFloor("attic")}>
          + One big room under the roof
        </button>
        <button type="button" className="button secondary" onClick={() => addFloor("basement")}>
          + Basement
        </button>
      </section>

      <PoolCard project={project} dispatch={dispatch} onOpenRoom={onOpenRoom} />

      {house.garden.length > 0 && (
        <section className="card">
          <h2>Outside the house</h2>
          <ObjectTables list={house.garden} house={house} dispatch={dispatch} />
          <AddObjectButton house={house} roomName={null} onAdd={(appliance) => dispatch({ type: "addAppliance", roomId: null, appliance })} />
        </section>
      )}
    </div>
  );
}

function confirmDelete(what: string, name: string, children: number, childName: string): boolean {
  if (children === 0) return true;
  return window.confirm(`Delete ${what} "${name}" with its ${children} ${childName}?`);
}

interface FloorProps extends Omit<Props, "project" | "onSeason" | "onPrices"> {
  floor: Floor;
  floors: Floor[];
  house: House;
  isNew: boolean;
}

function FloorCard({ floor, floors, house, isNew, dispatch, onOpenRoom }: FloorProps) {
  return (
    <section id={`floor-${floor.id}`} className={`card floor ${isNew ? "just-added" : ""}`}>
      <header className="floor-header">
        <TextField
          label="Floor name"
          className="grow"
          value={floor.name}
          onChange={(name) => dispatch({ type: "updateFloor", floorId: floor.id, patch: { name } })}
        />
        <NumberField
          label="Level"
          info="level"
          value={floor.level}
          step={1}
          onChange={(level) => dispatch({ type: "updateFloor", floorId: floor.id, patch: { level: Math.round(level) } })}
        />
        <button
          type="button"
          className="button danger"
          onClick={() => confirmDelete("floor", floor.name, floor.rooms.length, "room(s)") && dispatch({ type: "deleteFloor", floorId: floor.id })}
        >
          Delete floor
        </button>
      </header>

      {floor.rooms.length === 0 && <p className="empty">No rooms on this floor yet.</p>}
      <div className="rooms">
        {floor.rooms.map((room) => (
          <RoomCard key={room.id} room={room} floors={floors} house={house} dispatch={dispatch} onOpenRoom={onOpenRoom} />
        ))}
      </div>

      <button type="button" className="button secondary" onClick={() => dispatch({ type: "addRoom", floorId: floor.id })}>
        + Add room
      </button>
    </section>
  );
}

function RoomCard({ room, floors, house, dispatch, onOpenRoom }: Omit<FloorProps, "floor" | "isNew"> & { room: Room }) {
  const updateRoom = (patch: Partial<Omit<Room, "id" | "appliances">>) => dispatch({ type: "updateRoom", roomId: room.id, patch });

  return (
    <article className="room">
      <header className="room-header">
        <TextField label="Room name" className="grow" value={room.name} onChange={(name) => updateRoom({ name })} />
        <NumberField label="Length" unit="m" value={room.lengthM} {...WALL_RANGE} step={0.1} decimals={2} onChange={(lengthM) => updateRoom({ lengthM })} />
        <NumberField label="Width" unit="m" value={room.widthM} {...WALL_RANGE} step={0.1} decimals={2} onChange={(widthM) => updateRoom({ widthM })} />
        <NumberField
          label={room.roof ? "Height in the middle" : "Wall height"}
          unit="m"
          value={room.ceilingHeightM}
          {...HEIGHT_RANGE}
          step={0.1}
          decimals={2}
          onChange={(ceilingHeightM) => updateRoom({ ceilingHeightM })}
        />
        <span className="muted small volume">{roomArea(room).toFixed(1)} m²</span>
        <button
          type="button"
          className="button danger small-button"
          onClick={() =>
            confirmDelete("room", room.name, room.appliances.length, "object(s)") && dispatch({ type: "deleteRoom", roomId: room.id })
          }
        >
          Delete room
        </button>
      </header>

      <div className="room-open">
        <button type="button" className="button" onClick={() => onOpenRoom(room.id)}>
          Open room view
        </button>
        <span className="muted small">{wallsText(room)}. Change the shape, walls, windows, doors and people there.</span>
      </div>

      <RoomHeatFields room={room} floors={floors} dispatch={dispatch} />

      {room.appliances.length === 0 && <p className="empty">No objects in this room yet.</p>}
      <ObjectTables list={room.appliances} house={house} dispatch={dispatch} />
      <AddObjectButton house={house} roomName={room.name || "the room"} onAdd={(appliance) => dispatch({ type: "addAppliance", roomId: room.id, appliance })} />
    </article>
  );
}

interface TablesProps {
  list: Appliance[];
  house: House;
  dispatch: Props["dispatch"];
}

/** Heating and all other objects in separate lists, so that nobody takes a lamp for a heater. */
function ObjectTables({ list, house, dispatch }: TablesProps) {
  const of = (group: ObjectGroup) => list.filter((a) => groupOf(a) === group);
  const furniture = of("furniture");
  return (
    <>
      <ObjectTable title="Heating and cooling" term="heatingList" fromTitle="Its heat comes from" whenTitle="When it may heat or cool" list={of("climate")} house={house} dispatch={dispatch} />
      <ObjectTable title="Other objects that use energy" term="otherList" fromTitle="Runs on" whenTitle="How long it is used" list={of("energy")} house={house} dispatch={dispatch} />
      {furniture.length > 0 && (
        <p className="furniture small">
          <span className="muted">Furniture:</span>{" "}
          {furniture.map((a) => (
            <span key={a.id} className="furniture-item">
              {a.name}
              <button
                type="button"
                className="icon-button"
                aria-label={`Remove ${a.name}`}
                onClick={() => dispatch({ type: "deleteAppliance", applianceId: a.id })}
              >
                ×
              </button>
            </span>
          ))}
        </p>
      )}
    </>
  );
}

interface TableProps extends TablesProps {
  title: string;
  term: "heatingList" | "otherList";
  fromTitle: string;
  whenTitle: string;
}

function ObjectTable({ title, term, fromTitle, whenTitle, list, house, dispatch }: TableProps) {
  if (list.length === 0) return null;
  return (
    <div className="object-table">
      <h3>
        {title} <InfoTip term={term} />
      </h3>
      <table className="appliances">
        <thead>
          <tr>
            <th>Object</th>
            <th>{fromTitle}</th>
            <th>
              Power <InfoTip term="power" />
            </th>
            <th>{whenTitle}</th>
            <th>
              <span className="visually-hidden">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {list.map((a) => (
            <ObjectRow key={a.id} appliance={a} house={house} dispatch={dispatch} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ObjectRow({ appliance, house, dispatch }: { appliance: Appliance; house: House; dispatch: Props["dispatch"] }) {
  const update = (patch: Partial<Omit<Appliance, "id">>) => dispatch({ type: "updateAppliance", applianceId: appliance.id, patch });
  const props = { appliance, house, update, hideLabel: true };
  const label = TYPE_LABELS[appliance.type];
  // Most things use nothing when they are off; only the others get a second field.
  const standby = appliance.standbyW > 0 || catalogItem(appliance.type).standbyW > 0 || appliance.type === "other";

  return (
    <>
      <tr>
        <td data-label="Object">
          <TextField label="Name" hideLabel value={appliance.name} onChange={(name) => update({ name })} />
          {label !== appliance.name && <div className="muted small">{label}</div>}
        </td>
        <td data-label="Runs on">
          <SourceField {...props} />
          {appliance.type === "other" && (
            <div className="warms">
              <span className="small muted">Warms the room?</span>
              <HeatShareField {...props} />
            </div>
          )}
        </td>
        <td data-label="Power">
          {appliance.type === "wood_stove" ? (
            <span className="muted">{fireText(appliance, house)}</span>
          ) : appliance.type === "lighting" ? (
            <BulbFields {...props} />
          ) : (
            <NumberField
              label={appliance.type === "pool" ? "Power of the heater" : "Power"}
              hideLabel
              unit="W"
              value={appliance.powerW}
              min={0}
              step={10}
              onChange={(powerW) => update({ powerW })}
            />
          )}
          {appliance.type === "pool" && <div className="muted small">heater; 0 = none</div>}
          {standby && (
            <div className="standby small">
              <span className="muted">when off</span>
              <NumberField label="Standby power" hideLabel unit="W" value={appliance.standbyW} min={0} step={0.5} onChange={(standbyW) => update({ standbyW })} />
              <InfoTip term="standby" />
            </div>
          )}
        </td>
        <td data-label="When">
          <WhenField {...props} />
        </td>
        <td>
          <button type="button" className="button danger small-button" onClick={() => dispatch({ type: "deleteAppliance", applianceId: appliance.id })}>
            Delete
          </button>
        </td>
      </tr>
      {appliance.type === "pool" && (
        <tr className="pool-row">
          <td colSpan={5}>
            <PoolFields {...props} />
          </td>
        </tr>
      )}
    </>
  );
}
