import { useId, useState } from "react";
import {
  FUEL_UNITS,
  HEAT_SOURCE_KINDS,
  hasElectricity,
  needsElectricity,
  sourcesFor,
  type ApplianceSource,
  type HeatSource,
  type HeatSourceKind,
  type Project,
  type SolarPanels,
} from "../../engine";
import { SOURCE_LABELS } from "../../domain/catalog";
import { DEFAULT_SELL_PRICE, SMART_SETBACK_C } from "../../domain/advice";
import { newSolarPanels } from "../../domain/defaults";
import { allRooms, roomsWithoutHeating } from "../../domain/heating";
import { placeShare } from "../../domain/solarPlaces";
import { BATTERY_RANGE, EFFICIENCY_RANGE, SETBACK_RANGE } from "../../domain/validate";
import { COMPASS_LABELS } from "../glossary";
import type { ProjectAction } from "../state/projectReducer";
import { NumberField } from "./fields";
import { InfoTip } from "./InfoTip";
import { Select } from "./Select";
import { SolarQuestions } from "./SolarQuestions";

interface Props {
  project: Project;
  dispatch: (action: ProjectAction) => void;
}

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

/** Step 1 of the house: which energy there is, with prices. What uses it is chosen in the rooms. */
export function EnergyCard({ project, dispatch }: Props) {
  const { house } = project;
  const { electricity, heatSources } = house;
  const appliances = [...allRooms(project).flatMap((r) => r.appliances), ...house.garden];
  const usedBy = (kind: ApplianceSource) => appliances.filter((a) => a.source === kind).length;

  const toggleSource = (kind: HeatSourceKind, on: boolean) => {
    if (on) return dispatch({ type: "addHeatSource", kind });
    const n = usedBy(kind);
    const question = `${count(n, "object")} in your house use it: ${SOURCE_LABELS[kind].toLowerCase()}. Remove it? Radiators will run on electricity then, stoves will stay cold.`;
    if (n === 0 || window.confirm(question)) dispatch({ type: "removeHeatSource", kind });
  };
  const setElectricity = (patch: Partial<typeof electricity>) => {
    const next = { ...electricity, ...patch };
    const n = appliances.filter((a) => needsElectricity(a, heatSources)).length;
    const lost = hasElectricity(house) && !hasElectricity({ electricity: next }) && n > 0;
    if (!lost || window.confirm(`Without electricity, ${count(n, "object")} in your house will not work. Continue?`)) {
      dispatch({ type: "setElectricity", patch });
    }
  };

  return (
    <section className="card">
      <h2>
        Where does your energy come from? <InfoTip term="heatSource" />
      </h2>
      <p className="muted small">Tick everything you have. Then add radiators, stoves and other objects to your rooms, and choose for each what it runs on.</p>
      <div className="source-choice">
        <label className="check">
          <input type="checkbox" checked={electricity.grid} onChange={(e) => setElectricity({ grid: e.target.checked })} />
          Electricity from the grid
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={electricity.solar !== null}
            onChange={(e) => setElectricity({ solar: e.target.checked ? newSolarPanels() : null })}
          />
          Solar panels
        </label>
        {HEAT_SOURCE_KINDS.map((kind) => (
          <label key={kind} className="check">
            <input type="checkbox" checked={heatSources.some((s) => s.kind === kind)} onChange={(e) => toggleSource(kind, e.target.checked)} />
            {SOURCE_LABELS[kind]}
          </label>
        ))}
      </div>
      {!hasElectricity(house) && <p className="no-electricity">No electricity: lamps, fridge and other electric objects do not work. Stoves and gas heaters do.</p>}

      {electricity.solar && (
        <SolarRow project={project} solar={electricity.solar} grid={electricity.grid} onChange={(solar) => dispatch({ type: "setElectricity", patch: { solar } })} />
      )}
      {heatSources.map((source) => (
        <SourceRow key={source.kind} source={source} used={usedBy(source.kind)} dispatch={dispatch} />
      ))}
      <MissingHeating project={project} dispatch={dispatch} />
      <div className="smart-row">
        <span className="label-row">
          <label className="check">
            <input
              type="checkbox"
              checked={house.smartHeating !== null}
              onChange={(e) => dispatch({ type: "setSmartHeating", smartHeating: e.target.checked ? { setbackC: SMART_SETBACK_C } : null })}
            />
            Smart heating control
          </label>
          <InfoTip term="smartHeating" />
        </span>
        {house.smartHeating && (
          <span className="use-fields">
            <span>lowers empty rooms by</span>
            <NumberField
              label="Degrees lower in empty rooms"
              hideLabel
              unit="°C"
              value={house.smartHeating.setbackC}
              {...SETBACK_RANGE}
              step={0.5}
              onChange={(setbackC) => dispatch({ type: "setSmartHeating", smartHeating: { setbackC } })}
            />
          </span>
        )}
      </div>
    </section>
  );
}

interface SolarProps {
  project: Project;
  solar: SolarPanels;
  grid: boolean;
  onChange: (solar: SolarPanels) => void;
}

function SolarRow({ project, solar, grid, onChange }: SolarProps) {
  const used = solar.groups.filter((g) => g.peakKW > 0);
  const [asking, setAsking] = useState(false);
  return (
    <div className="source-row">
      <strong>Solar panels</strong>
      <div className="panel-list">
        {used.length === 0 && <span className="warning">No panels yet</span>}
        {used.map((g) => (
          <span key={g.id}>
            <b>{g.peakKW} kW</b> {g.name}{" "}
            <span className="muted small">
              ({COMPASS_LABELS[g.faces].toLowerCase()}, {g.tiltDeg}°{g.shadow !== "none" && ", some shadow"}; {Math.round(placeShare(g) * 100)}%)
            </span>
          </span>
        ))}
        <button type="button" className="button secondary" onClick={() => setAsking(true)}>
          {solar.groups.every((g) => g.areaM2 === null) ? "Find the best places" : "Change places"}
        </button>
      </div>
      {asking && <SolarQuestions house={project.house} solar={solar} onSave={(groups) => onChange({ ...solar, groups })} onClose={() => setAsking(false)} />}
      <NumberField label="Battery" info="battery" unit="kWh" value={solar.batteryKWh} {...BATTERY_RANGE} onChange={(batteryKWh) => onChange({ ...solar, batteryKWh })} />
      {grid && (
        <span className="sell">
          <span className="label-row">
            <label className="check">
              <input
                type="checkbox"
                checked={solar.sellPrice !== null}
                onChange={(e) => onChange({ ...solar, sellPrice: e.target.checked ? DEFAULT_SELL_PRICE : null })}
              />
              Sell what is left over
            </label>
            <InfoTip term="sellSolar" />
          </span>
          {solar.sellPrice !== null && (
            <NumberField label="Price for sold power" hideLabel unit="EUR per kWh" value={solar.sellPrice} min={0} step={0.01} onChange={(sellPrice) => onChange({ ...solar, sellPrice })} />
          )}
        </span>
      )}
      <span className="muted small">
        {grid
          ? "The whole house uses the solar power first and buys the rest. To heat one room with solar power only, choose “Solar panels only” at its radiator."
          : "The house has only this electricity. At night it needs a battery."}
      </span>
    </div>
  );
}

function SourceRow({ source, used, dispatch }: { source: HeatSource; used: number; dispatch: Props["dispatch"] }) {
  const unitId = useId();
  const units = FUEL_UNITS[source.kind];
  const update = (patch: Partial<Omit<HeatSource, "kind">>) => dispatch({ type: "updateHeatSource", kind: source.kind, patch });
  const forStoves = source.kind === "wood" || source.kind === "bottled_gas";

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
      {used > 0 ? (
        <span className="muted small">Used by {count(used, "object")} in your house.</span>
      ) : (
        <span className="warning small">
          {forStoves
            ? `Nothing burns it yet. Add a ${source.kind === "wood" ? "wood stove" : "portable gas heater"} to a room.`
            : "No radiator is connected to it yet, so it heats nothing."}
        </span>
      )}
      {!forStoves && (
        <button type="button" className="button secondary" onClick={() => dispatch({ type: "useHeatSourceEverywhere", kind: source.kind })}>
          Connect all radiators and floor heating
        </button>
      )}
    </div>
  );
}

/** Rooms without a heater, and a quick way to put a radiator into each. */
function MissingHeating({ project, dispatch }: Props) {
  const { house } = project;
  const missing = roomsWithoutHeating(project);
  const options = sourcesFor("heater").filter((s) => (s === "solar" ? house.electricity.solar !== null : house.heatSources.some((h) => h.kind === s)));
  const all: (ApplianceSource | "")[] = [...(hasElectricity(house) ? ["" as const] : []), ...options.filter((o) => o !== "solar"), ...options.filter((o) => o === "solar")];
  const [chosen, setChosen] = useState<ApplianceSource | "" | null>(null);
  if (missing.length === 0) return null;
  const central = all.find((s) => s !== "" && s !== "solar" && s !== "wood" && s !== "bottled_gas");
  const source = chosen !== null && all.includes(chosen) ? chosen : (central ?? all[0]);

  return (
    <div className="missing-heating">
      <span>
        <b>{missing.length === 1 ? "1 room has" : `${missing.length} rooms have`} no heater:</b> {missing.map((r) => r.name).join(", ")}.
      </span>
      {source !== undefined && (
        <>
          <Select
            label="A radiator gives heat that comes from"
            value={source}
            options={all}
            labels={{ "": "Electricity", ...SOURCE_LABELS }}
            onChange={(s) => setChosen(s)}
          />
          <button type="button" className="button secondary" onClick={() => dispatch({ type: "addMissingRadiators", source: source || undefined })}>
            Put a radiator in {missing.length === 1 ? "this room" : "each of them"}
          </button>
        </>
      )}
    </div>
  );
}
