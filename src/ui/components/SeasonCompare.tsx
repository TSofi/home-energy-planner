import type { Season } from "../../engine";
import { formatMoney, formatTemp } from "../format";
import { SEASON_LABELS } from "../glossary";
import { useSeasons, type Simulation } from "../simulation/useSimulation";
import { InfoTip } from "./InfoTip";

interface Props {
  simulation: Simulation;
  onSeason: (season: Season) => void;
}

/** The same house in all three seasons, so that nobody judges it by one kind of weather only. */
export function SeasonCompare({ simulation, onSeason }: Props) {
  const seasons = useSeasons(simulation);
  const shown = simulation.project.climate.season;
  return (
    <section className="card">
      <h2>
        Your house in every season <InfoTip term="seasonCompare" />
      </h2>
      {!seasons ? (
        <p className="calculating" role="status">
          Calculating the other seasons…
        </p>
      ) : (
        <table className="data-table">
          <thead>
            <tr>
              <th>Season</th>
              <th className="num">Night – day</th>
              <th className="num">Comfortable rooms</th>
              <th className="num">Cost per month</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {seasons.map((s) => (
              <tr key={s.season}>
                <td>
                  {SEASON_LABELS[s.season]} {s.suggested && <span className="muted small">with suggested settings</span>}
                </td>
                <td className="num">
                  {formatTemp(s.coldestC)} – {formatTemp(s.warmestC)}
                </td>
                <td className={`num ${s.comfortable < s.rooms ? "warning" : ""}`}>
                  {s.comfortable} of {s.rooms}
                </td>
                <td className="num">{formatMoney(s.monthlyCost)}</td>
                <td>
                  {s.season === shown ? (
                    <span className="muted small">shown now</span>
                  ) : (
                    <button type="button" className="button secondary small-button" onClick={() => onSeason(s.season)}>
                      Show
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
