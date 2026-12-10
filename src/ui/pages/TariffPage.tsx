import { useId } from "react";
import { FUEL_UNITS, energyPerWatt, unitKWh, type HeatSource, type Project } from "../../engine";
import { DEFAULT_SELL_PRICE } from "../../domain/advice";
import { totalKW } from "../../domain/solarPlaces";
import { SOURCE_LABELS } from "../../domain/catalog";
import type { ProjectAction } from "../state/projectReducer";
import { NumberField } from "../components/fields";
import { SolarBalance } from "../components/SolarBalance";
import type { Simulation } from "../simulation/useSimulation";
import { InfoTip } from "../components/InfoTip";

interface Props {
  project: Project;
  /** Calculated in the background; null until the first result is there. */
  simulation: Simulation | null;
  dispatch: (action: ProjectAction) => void;
}

/** Price of 1 kWh of heat in the room, whatever it is made from. */
export function heatPrice(source: HeatSource | undefined, pricePerKWh: number): number {
  const { electric, fuel } = energyPerWatt(source);
  return electric * pricePerKWh + (source && fuel > 0 ? (fuel * source.pricePerUnit) / unitKWh(source) : 0);
}

/** All prices in one place: electricity, sold solar power, and every fuel the house uses. */
export function TariffPage({ project, simulation, dispatch }: Props) {
  const { electricity, heatSources } = project.house;
  const { pricePerKWh } = project.tariff;
  const { solar } = electricity;
  const heat = (source?: HeatSource) => `${heatPrice(source, pricePerKWh).toFixed(2)} EUR`;

  return (
    <div className="page">
      <section className="card tariffs">
        <h2>Prices of your energy</h2>
        <p className="muted small">Everything you ticked in the House tab under “Where does your energy come from?”. Enter prices with taxes and fees, as on your bill.</p>
        <table className="data-table price-table">
          <thead>
            <tr>
              <th>Energy</th>
              <th>Price</th>
              <th className="num">
                1 kWh of heat costs <InfoTip term="heatPrice" />
              </th>
            </tr>
          </thead>
          <tbody>
            {electricity.grid && (
              <tr>
                <td>Electricity from the grid</td>
                <td>
                  <span className="price">
                    <NumberField
                      label="Price of electricity"
                      hideLabel
                      unit="EUR per"
                      value={pricePerKWh}
                      min={0}
                      step={0.01}
                      onChange={(value) => dispatch({ type: "setPrice", pricePerKWh: value })}
                    />
                    <span>kWh</span>
                    <InfoTip term="kWh" />
                  </span>
                </td>
                <td className="num">{heat()}</td>
              </tr>
            )}
            {heatSources.map((source) => (
              <SourceRow key={source.kind} source={source} heat={electricity.grid || source.kind !== "heat_pump" ? heat(source) : "–"} dispatch={dispatch} />
            ))}
            {solar && (
              <tr>
                <td>Power of your solar panels</td>
                <td>Free</td>
                <td className="num">–</td>
              </tr>
            )}
          </tbody>
        </table>
        {!electricity.grid && !solar && heatSources.length === 0 && <p className="empty">Your house has no energy yet. Tick what you have in the House tab.</p>}

        {solar && electricity.grid && (
          <div className="sell-row">
            <label className="check">
              <input
                type="checkbox"
                checked={solar.sellPrice !== null}
                onChange={(e) => dispatch({ type: "setElectricity", patch: { solar: { ...solar, sellPrice: e.target.checked ? DEFAULT_SELL_PRICE : null } } })}
              />
              I sell the solar power that is left over
            </label>
            <InfoTip term="sellSolar" />
            {solar.sellPrice !== null && (
              <NumberField
                label="Price for sold power"
                hideLabel
                unit="EUR per kWh"
                value={solar.sellPrice}
                min={0}
                step={0.01}
                onChange={(sellPrice) => dispatch({ type: "setElectricity", patch: { solar: { ...solar, sellPrice } } })}
              />
            )}
          </div>
        )}
        {solar && totalKW(solar) > 0 && simulation && <SolarBalance simulation={simulation} />}
        {solar && totalKW(solar) === 0 && <p className="muted small">You have not placed any solar panels yet. Do it in the House tab.</p>}
      </section>
    </div>
  );
}

function SourceRow({ source, heat, dispatch }: { source: HeatSource; heat: string; dispatch: Props["dispatch"] }) {
  const unitId = useId();
  const units = FUEL_UNITS[source.kind];
  const update = (patch: Partial<Omit<HeatSource, "kind">>) => dispatch({ type: "updateHeatSource", kind: source.kind, patch });
  /** Changing the unit converts the price, so the cost stays the same. */
  const changeUnit = (unit: string) => {
    const factor = units.find((u) => u.unit === unit)!.kWh / unitKWh(source);
    update({ unit, pricePerUnit: Number((source.pricePerUnit * factor).toPrecision(6)) });
  };
  return (
    <tr>
      <td>{SOURCE_LABELS[source.kind]}</td>
      <td>
        {source.kind === "heat_pump" ? (
          <span className="muted">uses electricity</span>
        ) : (
          <span className="price">
            <NumberField
              label={`Price: ${SOURCE_LABELS[source.kind]}`}
              hideLabel
              unit="EUR per"
              value={source.pricePerUnit}
              min={0}
              step={0.01}
              onChange={(pricePerUnit) => update({ pricePerUnit })}
            />
            <label htmlFor={unitId} className="visually-hidden">
              Unit
            </label>
            <select id={unitId} value={source.unit} onChange={(e) => changeUnit(e.target.value)}>
              {units.map((u) => (
                <option key={u.unit}>{u.unit}</option>
              ))}
            </select>
          </span>
        )}
      </td>
      <td className="num">{heat}</td>
    </tr>
  );
}
