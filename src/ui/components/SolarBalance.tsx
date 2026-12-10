import { formatKWh, formatMoney } from "../format";
import { SEASON_LABELS } from "../glossary";
import { useSeasons, type Simulation } from "../simulation/useSimulation";
import { InfoTip } from "./InfoTip";

const DAYS = 30;

/** How much solar power is made, used and left over, per day and per month, in every season. */
export function SolarBalance({ simulation }: { simulation: Simulation }) {
  const seasons = useSeasons(simulation);
  const { project } = simulation;
  const { grid, solar } = project.house.electricity;
  if (!solar) return null;
  const price = grid ? solar.sellPrice : null;
  return (
    <div className="solar-balance">
      <h3>
        How much of your solar power is left over? <InfoTip term="solarBalance" />
      </h3>
      {!seasons ? (
        <p className="calculating" role="status">
          Calculating all seasons…
        </p>
      ) : (
        <table className="data-table">
          <thead>
            <tr>
              <th>Season</th>
              <th className="num">Your panels make</th>
              <th className="num">Your house uses</th>
              <th className="num">Left over per day</th>
              <th className="num">Left over per month</th>
              {price !== null && <th className="num">You earn per month</th>}
            </tr>
          </thead>
          <tbody>
            {seasons.map((s) => (
              <tr key={s.season}>
                <td>
                  {SEASON_LABELS[s.season]} {s.season === project.climate.season && <span className="muted small">shown now</span>}
                </td>
                <td className="num">{formatKWh(s.solarKWh)}</td>
                <td className="num">{formatKWh(s.solarKWh - s.solarUnusedKWh)}</td>
                <td className="num">
                  <b>{formatKWh(s.solarUnusedKWh)}</b>
                  {s.solarKWh > 0 && <span className="muted small"> {Math.round((s.solarUnusedKWh / s.solarKWh) * 100)}%</span>}
                </td>
                <td className="num">
                  <b>{formatKWh(s.solarUnusedKWh * DAYS)}</b>
                </td>
                {price !== null && <td className="num">{formatMoney(s.solarUnusedKWh * DAYS * price)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {price === null && (
        <p className="muted small">
          {grid ? "Power that is left over is lost now. You can sell it (tick it above), or use more of it with a battery (House tab)." : "Power that is left over is lost. A bigger battery (House tab) keeps more of it for the night."}
        </p>
      )}
    </div>
  );
}
