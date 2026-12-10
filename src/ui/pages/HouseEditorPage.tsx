import { useState } from "react";
import { APPLIANCE_TYPES, type Appliance, type ApplianceType, type Floor, type Project, type Room } from "../../engine";
import { PRESETS, TYPE_LABELS } from "../../domain/presets";
import type { ProjectAction } from "../state/projectReducer";
import { NumberField, TextField } from "../components/fields";
import { ScheduleEditor } from "../components/ScheduleEditor";

interface Props {
  project: Project;
  dispatch: (action: ProjectAction) => void;
}

export function HouseEditorPage({ project, dispatch }: Props) {
  const { house } = project;
  const floors = [...house.floors].sort((a, b) => b.level - a.level);

  return (
    <div className="page">
      <section className="card house-name">
        <TextField label="House name" value={house.name} onChange={(name) => dispatch({ type: "renameHouse", name })} />
        <span className="muted small">
          {house.floors.length} floor(s), {house.floors.reduce((n, f) => n + f.rooms.length, 0)} room(s),{" "}
          {house.floors.reduce((m2, f) => m2 + f.rooms.reduce((s, r) => s + r.areaM2, 0), 0)} m²
        </span>
      </section>

      {floors.length === 0 && <p className="empty">This house has no floors yet. Add one to start.</p>}
      {floors.map((floor) => (
        <FloorCard key={floor.id} floor={floor} dispatch={dispatch} />
      ))}

      <button type="button" className="button" onClick={() => dispatch({ type: "addFloor" })}>
        + Add floor
      </button>
    </div>
  );
}

function confirmDelete(what: string, name: string, children: number, childName: string): boolean {
  if (children === 0) return true;
  return window.confirm(`Delete ${what} "${name}" with its ${children} ${childName}?`);
}

function FloorCard({ floor, dispatch }: { floor: Floor; dispatch: Props["dispatch"] }) {
  return (
    <section className="card floor">
      <header className="floor-header">
        <TextField
          label="Floor name"
          className="grow"
          value={floor.name}
          onChange={(name) => dispatch({ type: "updateFloor", floorId: floor.id, patch: { name } })}
        />
        <NumberField
          label="Level"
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

      {floor.rooms.length === 0 && <p className="empty">No rooms on this floor.</p>}
      <div className="rooms">
        {floor.rooms.map((room) => (
          <RoomCard key={room.id} room={room} dispatch={dispatch} />
        ))}
      </div>

      <button type="button" className="button secondary" onClick={() => dispatch({ type: "addRoom", floorId: floor.id })}>
        + Add room
      </button>
    </section>
  );
}

function RoomCard({ room, dispatch }: { room: Room; dispatch: Props["dispatch"] }) {
  const [presetType, setPresetType] = useState<ApplianceType>("kettle");
  const updateRoom = (patch: Partial<Pick<Room, "name" | "areaM2" | "ceilingHeightM">>) =>
    dispatch({ type: "updateRoom", roomId: room.id, patch });

  return (
    <article className="room">
      <header className="room-header">
        <TextField label="Room name" className="grow" value={room.name} onChange={(name) => updateRoom({ name })} />
        <NumberField label="Area" unit="m²" value={room.areaM2} above={0} step={0.5} onChange={(areaM2) => updateRoom({ areaM2 })} />
        <NumberField
          label="Ceiling height"
          unit="m"
          value={room.ceilingHeightM}
          above={0}
          step={0.1}
          onChange={(ceilingHeightM) => updateRoom({ ceilingHeightM })}
        />
        <span className="muted small volume">{(room.areaM2 * room.ceilingHeightM).toFixed(1)} m³</span>
        <button
          type="button"
          className="button danger small-button"
          onClick={() =>
            confirmDelete("room", room.name, room.appliances.length, "appliance(s)") && dispatch({ type: "deleteRoom", roomId: room.id })
          }
        >
          Delete room
        </button>
      </header>

      {room.appliances.length > 0 ? (
        <table className="appliances">
          <thead>
            <tr>
              <th>Appliance</th>
              <th>Type</th>
              <th>Power</th>
              <th>Standby</th>
              <th>On during the day</th>
              <th>
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {room.appliances.map((appliance) => (
              <ApplianceRow key={appliance.id} appliance={appliance} dispatch={dispatch} />
            ))}
          </tbody>
        </table>
      ) : (
        <p className="empty">No appliances in this room.</p>
      )}

      <div className="add-appliance">
        <label>
          <span className="visually-hidden">Appliance preset</span>
          <select value={presetType} onChange={(e) => setPresetType(e.target.value as ApplianceType)}>
            {PRESETS.map((p) => (
              <option key={p.type} value={p.type}>
                {p.label} — {p.powerW} W
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="button secondary"
          onClick={() => dispatch({ type: "addAppliance", roomId: room.id, applianceType: presetType })}
        >
          + Add appliance
        </button>
      </div>
    </article>
  );
}

function ApplianceRow({ appliance, dispatch }: { appliance: Appliance; dispatch: Props["dispatch"] }) {
  const update = (patch: Partial<Omit<Appliance, "id">>) => dispatch({ type: "updateAppliance", applianceId: appliance.id, patch });

  return (
    <tr>
      <td data-label="Appliance">
        <TextField label="Appliance name" hideLabel value={appliance.name} onChange={(name) => update({ name })} />
      </td>
      <td data-label="Type">
        <select aria-label="Appliance type" value={appliance.type} onChange={(e) => update({ type: e.target.value as ApplianceType })}>
          {APPLIANCE_TYPES.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABELS[t]}
            </option>
          ))}
        </select>
      </td>
      <td data-label="Power">
        <NumberField label="Power" hideLabel unit="W" value={appliance.powerW} min={0} step={10} onChange={(powerW) => update({ powerW })} />
      </td>
      <td data-label="Standby">
        <NumberField
          label="Standby power"
          hideLabel
          unit="W"
          value={appliance.standbyW}
          min={0}
          step={0.5}
          onChange={(standbyW) => update({ standbyW })}
        />
      </td>
      <td data-label="On during the day">
        <ScheduleEditor schedule={appliance.schedule} onChange={(schedule) => update({ schedule })} />
      </td>
      <td>
        <button
          type="button"
          className="button danger small-button"
          onClick={() => dispatch({ type: "deleteAppliance", applianceId: appliance.id })}
        >
          Delete
        </button>
      </td>
    </tr>
  );
}
