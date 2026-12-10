import { useId, useState } from "react";
import { INSULATION_LEVELS, type Floor, type InsulationLevel, type Room } from "../../engine";
import { ROOM_RANGE } from "../../domain/validate";
import { INSULATION_LABELS, INSULATION_NOTES } from "../glossary";
import type { ProjectAction, RoomHeatField } from "../state/projectReducer";
import { NumberField } from "./fields";
import { InfoTip } from "./InfoTip";

interface Props {
  room: Room;
  floors: Floor[];
  dispatch: (action: ProjectAction) => void;
}

/** Insulation, outside walls and wanted temperature of one room, and copying them to other rooms. */
export function RoomHeatFields({ room, floors, dispatch }: Props) {
  const insulationId = useId();
  const wallsId = useId();
  const [copying, setCopying] = useState(false);
  const update = (patch: Partial<Pick<Room, RoomHeatField>>) => dispatch({ type: "updateRoom", roomId: room.id, patch });
  const hasOtherRooms = floors.some((f) => f.rooms.some((r) => r.id !== room.id));

  return (
    <div className="room-heat">
      <div className="room-heat-fields">
        <span className="field">
          <span className="label-row">
            <label htmlFor={insulationId}>Insulation</label>
            <InfoTip term="insulation" />
          </span>
          <select id={insulationId} value={room.insulation} onChange={(e) => update({ insulation: e.target.value as InsulationLevel })}>
            {INSULATION_LEVELS.map((level) => (
              <option key={level} value={level}>
                {INSULATION_LABELS[level]}
              </option>
            ))}
          </select>
        </span>
        <span className="field">
          <span className="label-row">
            <label htmlFor={wallsId}>Outside walls</label>
            <InfoTip term="outsideWalls" />
          </span>
          <select id={wallsId} value={room.outsideWalls} onChange={(e) => update({ outsideWalls: Number(e.target.value) })}>
            {[0, 1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </span>
        <NumberField
          label="Wanted temperature"
          info="targetTemp"
          unit="°C"
          value={room.targetTempC}
          {...ROOM_RANGE}
          step={0.5}
          onChange={(targetTempC) => update({ targetTempC })}
        />
        {hasOtherRooms && !copying && (
          <button type="button" className="button secondary" onClick={() => setCopying(true)}>
            Copy to other rooms…
          </button>
        )}
      </div>
      <p className="muted small insulation-note">
        {INSULATION_LABELS[room.insulation]} insulation: {INSULATION_NOTES[room.insulation]}
      </p>
      {copying && <CopyPanel room={room} floors={floors} dispatch={dispatch} onClose={() => setCopying(false)} />}
    </div>
  );
}

const COPY_FIELDS: { field: RoomHeatField; label: string; text: (room: Room) => string }[] = [
  { field: "insulation", label: "Insulation", text: (r) => INSULATION_LABELS[r.insulation] },
  { field: "outsideWalls", label: "Outside walls", text: (r) => String(r.outsideWalls) },
  { field: "targetTempC", label: "Wanted temperature", text: (r) => `${r.targetTempC} °C` },
];

function CopyPanel({ room, floors, dispatch, onClose }: Props & { onClose: () => void }) {
  // Rooms on the same floor are often alike, so they start ticked.
  const [rooms, setRooms] = useState(
    () => new Set(floors.find((f) => f.rooms.some((r) => r.id === room.id))?.rooms.map((r) => r.id).filter((id) => id !== room.id)),
  );
  const [fields, setFields] = useState(() => new Set<RoomHeatField>(["insulation", "outsideWalls", "targetTempC"]));
  const toggle = <T,>(set: Set<T>, item: T) => {
    const next = new Set(set);
    if (!next.delete(item)) next.add(item);
    return next;
  };
  const chosen = floors.flatMap((f) => f.rooms).filter((r) => rooms.has(r.id));

  return (
    <div className="copy-panel" role="group" aria-label={`Copy from ${room.name}`}>
      <fieldset>
        <legend>What to copy from {room.name}</legend>
        {COPY_FIELDS.map(({ field, label, text }) => (
          <label key={field} className="check">
            <input type="checkbox" checked={fields.has(field)} onChange={() => setFields(toggle(fields, field))} />
            {label}: {text(room)}
          </label>
        ))}
      </fieldset>
      {floors.map((floor) => {
        const others = floor.rooms.filter((r) => r.id !== room.id);
        if (others.length === 0) return null;
        return (
          <fieldset key={floor.id}>
            <legend>{floor.name}</legend>
            {others.map((r) => (
              <label key={r.id} className="check">
                <input type="checkbox" checked={rooms.has(r.id)} onChange={() => setRooms(toggle(rooms, r.id))} />
                {r.name}
              </label>
            ))}
          </fieldset>
        );
      })}
      <div className="copy-actions">
        <button
          type="button"
          className="button"
          disabled={chosen.length === 0 || fields.size === 0}
          onClick={() => {
            dispatch({ type: "copyRoomHeat", fromRoomId: room.id, toRoomIds: chosen.map((r) => r.id), fields: [...fields] });
            onClose();
          }}
        >
          Copy to {chosen.length} room{chosen.length === 1 ? "" : "s"}
        </button>
        <button type="button" className="button secondary" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}
