import { useState } from "react";
import {
  APPLIANCE_TYPES,
  SEASONS,
  canUseSource,
  daylightHours,
  isClimateAppliance,
  roomArea,
  type AcMode,
  type HeatSource,
  type HeatSourceKind,
  type Season,
  type Appliance, type ApplianceType, type Floor, type Project, type Room } from "../../engine";
import { PRESETS, SOURCE_LABELS, TYPE_LABELS } from "../../domain/presets";
import { HEIGHT_RANGE, OUTDOOR_RANGE, SUNSHINE_RANGE, WALL_RANGE, WARM_HOURS_RANGE } from "../../domain/validate";
import type { ProjectAction } from "../state/projectReducer";
import { NumberField, TextField } from "../components/fields";
import { HeatSourcesCard } from "../components/HeatSourcesCard";
import { InfoTip } from "../components/InfoTip";
import { RoomHeatFields, wallsText } from "../components/RoomHeatFields";
import { ScheduleEditor } from "../components/ScheduleEditor";
import { SEASON_LABELS } from "../glossary";

interface Props {
  project: Project;
  dispatch: (action: ProjectAction) => void;
  onOpenRoom: (roomId: string) => void;
}

export function HouseEditorPage({ project, dispatch, onOpenRoom }: Props) {
  const { house } = project;
  const floors = [...house.floors].sort((a, b) => b.level - a.level);

  return (
    <div className="page">
      <section className="card house-name">
        <TextField label="House name" value={house.name} onChange={(name) => dispatch({ type: "renameHouse", name })} />
        <span className="muted small">
          {house.floors.length} floor(s), {house.floors.reduce((n, f) => n + f.rooms.length, 0)} room(s),{" "}
          {house.floors.reduce((m2, f) => m2 + f.rooms.reduce((s, r) => s + roomArea(r), 0), 0).toFixed(1)} m²
        </span>
      </section>

      <ClimateCard climate={project.climate} dispatch={dispatch} />
      <HeatSourcesCard project={project} dispatch={dispatch} />

      {floors.length === 0 && <p className="empty">This house has no floors yet. Add one to start.</p>}
      {floors.map((floor) => (
        <FloorCard key={floor.id} floor={floor} floors={floors} sources={house.heatSources} dispatch={dispatch} onOpenRoom={onOpenRoom} />
      ))}

      <button type="button" className="button" onClick={() => dispatch({ type: "addFloor" })}>
        + Add floor
      </button>
    </div>
  );
}

function ClimateCard({ climate, dispatch }: { climate: Project["climate"]; dispatch: Props["dispatch"] }) {
  const set = (patch: Partial<Project["climate"]>) => dispatch({ type: "setClimate", patch });
  return (
    <section className="card">
      <h2>Weather on the day you want to look at</h2>
      <div className="climate-fields">
        <NumberField label="Coldest of the day" info="outdoorTemp" unit="°C" value={climate.coldestC} {...OUTDOOR_RANGE} onChange={(coldestC) => set({ coldestC })} />
        <NumberField label="Warmest of the day" unit="°C" value={climate.warmestC} {...OUTDOOR_RANGE} onChange={(warmestC) => set({ warmestC })} />
        <NumberField
          label="Stays that warm for"
          info="warmHours"
          unit="h"
          value={climate.warmHours}
          {...WARM_HOURS_RANGE}
          onChange={(warmHours) => set({ warmHours })}
        />
        <NumberField
          label="Sunshine"
          info="sunshine"
          unit="h"
          value={climate.sunshineHours}
          {...SUNSHINE_RANGE}
          onChange={(sunshineHours) => set({ sunshineHours })}
        />
        <span className="field">
          <span className="label-row">
            <label htmlFor="season">Time of year</label>
            <InfoTip term="season" />
          </span>
          <select id="season" value={climate.season} onChange={(e) => set({ season: e.target.value as Season })}>
            {SEASONS.map((s) => (
              <option key={s} value={s}>
                {SEASON_LABELS[s]}
              </option>
            ))}
          </select>
        </span>
        <NumberField label="Ground" info="groundTemp" unit="°C" value={climate.groundC} {...OUTDOOR_RANGE} onChange={(groundC) => set({ groundC })} />
      </div>
      {climate.coldestC > climate.warmestC && <p className="warning small">The coldest temperature is higher than the warmest one.</p>}
      {climate.sunshineHours > daylightHours(climate.season) && (
        <p className="muted small">
          At this time of year the day has only about {Math.round(daylightHours(climate.season))} hours of light, so the app uses a completely clear day.
        </p>
      )}
    </section>
  );
}

function confirmDelete(what: string, name: string, children: number, childName: string): boolean {
  if (children === 0) return true;
  return window.confirm(`Delete ${what} "${name}" with its ${children} ${childName}?`);
}

interface FloorProps extends Omit<Props, "project"> {
  floor: Floor;
  floors: Floor[];
  sources: HeatSource[];
}

function FloorCard({ floor, floors, sources, dispatch, onOpenRoom }: FloorProps) {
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

      {floor.rooms.length === 0 && <p className="empty">No rooms on this floor.</p>}
      <div className="rooms">
        {floor.rooms.map((room) => (
          <RoomCard key={room.id} room={room} floors={floors} sources={sources} dispatch={dispatch} onOpenRoom={onOpenRoom} />
        ))}
      </div>

      <button type="button" className="button secondary" onClick={() => dispatch({ type: "addRoom", floorId: floor.id })}>
        + Add room
      </button>
    </section>
  );
}

function RoomCard({ room, floors, sources, dispatch, onOpenRoom }: Omit<FloorProps, "floor"> & { room: Room }) {
  const [presetType, setPresetType] = useState<ApplianceType>("kettle");
  const updateRoom = (patch: Partial<Omit<Room, "id" | "appliances">>) =>
    dispatch({ type: "updateRoom", roomId: room.id, patch });

  return (
    <article className="room">
      <header className="room-header">
        <TextField label="Room name" className="grow" value={room.name} onChange={(name) => updateRoom({ name })} />
        <NumberField label="Length" unit="m" value={room.lengthM} {...WALL_RANGE} step={0.1} decimals={2} onChange={(lengthM) => updateRoom({ lengthM })} />
        <NumberField label="Width" unit="m" value={room.widthM} {...WALL_RANGE} step={0.1} decimals={2} onChange={(widthM) => updateRoom({ widthM })} />
        <NumberField
          label="Wall height"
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
            confirmDelete("room", room.name, room.appliances.length, "appliance(s)") && dispatch({ type: "deleteRoom", roomId: room.id })
          }
        >
          Delete room
        </button>
      </header>

      <div className="room-open">
        <button type="button" className="button" onClick={() => onOpenRoom(room.id)}>
          Open room view
        </button>
        <span className="muted small">{wallsText(room)}. Change walls, windows and people there.</span>
      </div>

      <RoomHeatFields room={room} floors={floors} dispatch={dispatch} />

      {room.appliances.length > 0 ? (
        <table className="appliances">
          <thead>
            <tr>
              <th>Appliance</th>
              <th>Type</th>
              <th>
                Power <InfoTip term="power" />
              </th>
              <th>
                Standby <InfoTip term="standby" />
              </th>
              <th>On during the day</th>
              <th>
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {room.appliances.map((appliance) => (
              <ApplianceRow key={appliance.id} appliance={appliance} sources={sources} dispatch={dispatch} />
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

interface ApplianceProps {
  appliance: Appliance;
  sources: HeatSource[];
  dispatch: Props["dispatch"];
}

function ApplianceRow({ appliance, sources, dispatch }: ApplianceProps) {
  const update = (patch: Partial<Omit<Appliance, "id">>) => dispatch({ type: "updateAppliance", applianceId: appliance.id, patch });
  const changeType = (type: ApplianceType) =>
    update({ type, ...(isClimateAppliance(type) && appliance.thermostat === undefined && { thermostat: true }) });

  return (
    <tr>
      <td data-label="Appliance">
        <TextField label="Appliance name" hideLabel value={appliance.name} onChange={(name) => update({ name })} />
      </td>
      <td data-label="Type">
        <select aria-label="Appliance type" value={appliance.type} onChange={(e) => changeType(e.target.value as ApplianceType)}>
          {APPLIANCE_TYPES.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABELS[t]}
            </option>
          ))}
        </select>
        {canUseSource(appliance.type) && sources.length > 0 && (
          <select
            aria-label="Runs on"
            className="ac-mode"
            value={appliance.source ?? ""}
            onChange={(e) => update({ source: (e.target.value || undefined) as HeatSourceKind | undefined })}
          >
            <option value="">on electricity</option>
            {sources.map((s) => (
              <option key={s.kind} value={s.kind}>
                on {SOURCE_LABELS[s.kind].toLowerCase()}
              </option>
            ))}
          </select>
        )}
        {appliance.type === "ac" && (
          <select
            aria-label="Air conditioner heats or cools"
            className="ac-mode"
            value={appliance.acMode ?? "cool"}
            onChange={(e) => update({ acMode: e.target.value as AcMode })}
          >
            <option value="cool">cools the room</option>
            <option value="heat">heats the room</option>
          </select>
        )}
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
        {isClimateAppliance(appliance.type) && (
          <span className="thermostat">
            <label className="check">
              <input type="checkbox" checked={appliance.thermostat === true} onChange={(e) => update({ thermostat: e.target.checked })} />
              Stops at the wanted temperature
            </label>
            <InfoTip term="thermostat" />
          </span>
        )}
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
