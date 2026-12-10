import { useId } from "react";
import { FUEL_UNITS, HEAT_SOURCE_KINDS, type HeatSource, type HeatSourceKind, type Project } from "../../engine";
import { allRooms, roomsWithoutHeating } from "../../domain/heating";
import { SOURCE_LABELS } from "../../domain/presets";
import { EFFICIENCY_RANGE } from "../../domain/validate";
import type { ProjectAction } from "../state/projectReducer";
import { NumberField } from "./fields";
import { InfoTip } from "./InfoTip";

interface Props {
  project: Project;
  dispatch: (action: ProjectAction) => void;
}

/** What heats the house, with prices; and shortcuts to connect the rooms to it. */
export function HeatSourcesCard({ project, dispatch }: Props) {
  const { heatSources } = project.house;
  const appliances = allRooms(project).flatMap((r) => r.appliances);
  const usedBy = (kind: HeatSourceKind) => appliances.filter((a) => a.source === kind).length;
  const missing = roomsWithoutHeating(project);

  const toggle = (kind: HeatSourceKind, on: boolean) => {
    if (on) return dispatch({ type: "addHeatSource", kind });
    const count = usedBy(kind);
    const question = `${count} heating appliance(s) run on ${SOURCE_LABELS[kind].toLowerCase()}. Remove it and let them run on electricity?`;
    if (count === 0 || window.confirm(question)) dispatch({ type: "removeHeatSource", kind });
  };

  return (
    <section className="card">
      <h2>
        What heats your house? <InfoTip term="heatSource" />
      </h2>
      <div className="source-choice">
        <label className="check muted">
          <input type="checkbox" checked disabled />
          Electricity (always available)
        </label>
        {HEAT_SOURCE_KINDS.map((kind) => (
          <label key={kind} className="check">
            <input type="checkbox" checked={heatSources.some((s) => s.kind === kind)} onChange={(e) => toggle(kind, e.target.checked)} />
            {SOURCE_LABELS[kind]}
          </label>
        ))}
      </div>

      {heatSources.map((source) => (
        <SourceRow key={source.kind} source={source} count={usedBy(source.kind)} dispatch={dispatch} />
      ))}

      {missing.length > 0 && (
        <div className="missing-heating">
          <span>
            {missing.length === 1 ? "1 room has" : `${missing.length} rooms have`} no heating: {missing.map((r) => r.name).join(", ")}.
          </span>
          <AddRadiators sources={heatSources.filter((s) => s.kind !== "wood")} dispatch={dispatch} />
        </div>
      )}
    </section>
  );
}

function AddRadiators({ sources, dispatch }: { sources: HeatSource[]; dispatch: Props["dispatch"] }) {
  const kinds: (HeatSourceKind | undefined)[] = [...sources.map((s) => s.kind), undefined];
  return (
    <>
      {kinds.map((kind) => (
        <button key={kind ?? "electric"} type="button" className="button secondary" onClick={() => dispatch({ type: "addMissingRadiators", kind })}>
          Add radiators ({kind ? SOURCE_LABELS[kind].toLowerCase() : "electric"})
        </button>
      ))}
    </>
  );
}

function SourceRow({ source, count, dispatch }: { source: HeatSource; count: number; dispatch: Props["dispatch"] }) {
  const unitId = useId();
  const units = FUEL_UNITS[source.kind];
  const update = (patch: Partial<Omit<HeatSource, "kind">>) => dispatch({ type: "updateHeatSource", kind: source.kind, patch });

  /** Changing the unit converts the price, so the cost stays the same. */
  const changeUnit = (unit: string) => {
    const factor = units.find((u) => u.unit === unit)!.kWh / units.find((u) => u.unit === source.unit)!.kWh;
    update({ unit, pricePerUnit: Number((source.pricePerUnit * factor).toPrecision(6)) });
  };

  return (
    <div className="source-row">
      <strong>{SOURCE_LABELS[source.kind]}</strong>
      {source.kind === "heat_pump" ? (
        <NumberField
          label="Heat from 1 kWh of electricity"
          info="heatPump"
          unit="kWh"
          value={source.efficiency}
          min={1}
          max={EFFICIENCY_RANGE.max}
          step={0.1}
          onChange={(efficiency) => update({ efficiency })}
        />
      ) : (
        <>
          <NumberField label="Price" unit="EUR per" value={source.pricePerUnit} min={0} step={0.01} onChange={(pricePerUnit) => update({ pricePerUnit })} />
          <span className="field">
            <label htmlFor={unitId}>Unit</label>
            <select id={unitId} value={source.unit} onChange={(e) => changeUnit(e.target.value)}>
              {units.map((u) => (
                <option key={u.unit}>{u.unit}</option>
              ))}
            </select>
          </span>
          <NumberField
            label="Efficiency"
            info="efficiency"
            unit="%"
            decimals={1}
            value={source.efficiency * 100}
            min={EFFICIENCY_RANGE.min * 100}
            max={110}
            onChange={(percent) => update({ efficiency: percent / 100 })}
          />
        </>
      )}
      <span className="muted small">{count === 0 ? "Not used by any appliance yet" : `Used by ${count} appliance${count === 1 ? "" : "s"}`}</span>
      {source.kind !== "wood" && (
        <button type="button" className="button secondary" onClick={() => dispatch({ type: "useHeatSourceEverywhere", kind: source.kind })}>
          Use for all radiators and floor heating
        </button>
      )}
    </div>
  );
}
