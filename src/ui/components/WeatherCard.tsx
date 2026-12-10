import { useMemo } from "react";
import { daylightHours, outdoorCurve, type Climate } from "../../engine";
import { seasonOf, withTemperatures } from "../../domain/seasons";
import { OUTDOOR_RANGE, SUNSHINE_RANGE } from "../../domain/validate";
import { SEASON_LABELS } from "../glossary";
import type { ProjectAction } from "../state/projectReducer";
import { NumberField } from "./fields";
import type { SeasonQuestion } from "./SeasonBar";

const W = 320;
const H = 84;

/** The weather of the day: three fields, and a small picture of what the app makes of them. */
interface Props {
  climate: Climate;
  dispatch: (action: ProjectAction) => void;
  onAsk: (question: SeasonQuestion) => void;
}

export function WeatherCard({ climate, dispatch, onAsk }: Props) {
  const looksLike = seasonOf(climate);
  const set = (patch: Partial<Climate>) => dispatch({ type: "setClimate", patch });
  const curve = useMemo(() => outdoorCurve(climate), [climate]);
  const low = Math.min(climate.coldestC, climate.warmestC);
  const high = Math.max(climate.coldestC, climate.warmestC);
  const x = (minute: number) => 8 + (minute / 1440) * (W - 16);
  const y = (t: number) => H - 22 - ((t - low) / Math.max(1, high - low)) * (H - 42);
  const warmest = curve.indexOf(Math.max(...curve));
  const lastWarm = curve.lastIndexOf(Math.max(...curve));

  return (
    <section className="card">
      <h2>Weather in {SEASON_LABELS[climate.season].toLowerCase()}</h2>
      <div className="weather">
        <div className="climate-fields">
          <NumberField label="At night" info="outdoorTemp" unit="°C" value={climate.coldestC} {...OUTDOOR_RANGE} onChange={(coldestC) => set({ coldestC })} />
          <NumberField label="In the day" unit="°C" value={climate.warmestC} {...OUTDOOR_RANGE} onChange={(warmestC) => set({ warmestC })} />
          <NumberField
            label="Sunshine"
            info="sunshine"
            unit="hours"
            value={climate.sunshineHours}
            {...SUNSHINE_RANGE}
            onChange={(sunshineHours) => set({ sunshineHours })}
          />
        </div>
        <figure className="weather-curve">
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Outdoor temperature over the day">
            <path
              className="temp-line series-outside"
              d={curve.map((t, m) => (m % 10 === 0 || m === 1439 ? `${m === 0 ? "M" : "L"}${x(m).toFixed(1)},${y(t).toFixed(1)}` : "")).join("")}
            />
            <text x={x((warmest + lastWarm) / 2)} y={y(high) - 6} textAnchor="middle">
              {high} °C
            </text>
            <text x={x(300)} y={y(low) - 6} textAnchor="middle">
              {low} °C
            </text>
            {[0, 6, 12, 18, 24].map((h) => (
              <text key={h} className="hour" x={x(h * 60)} y={H - 2} textAnchor={h === 0 ? "start" : h === 24 ? "end" : "middle"}>
                {String(h).padStart(2, "0")}:00
              </text>
            ))}
          </svg>
        </figure>
      </div>
      {looksLike !== climate.season && (
        <p className="season-hint">
          <span>
            These temperatures look like <b>{SEASON_LABELS[looksLike].toLowerCase()}</b>, but the house is used as in {SEASON_LABELS[climate.season].toLowerCase()}.
          </span>
          <button type="button" className="button secondary small-button" onClick={() => onAsk({ season: looksLike, climate: withTemperatures(looksLike, climate) })}>
            Change the house to {SEASON_LABELS[looksLike].toLowerCase()}
          </button>
        </p>
      )}
      {climate.coldestC > climate.warmestC && <p className="warning small">The night is warmer than the day.</p>}
      {climate.sunshineHours > daylightHours(climate.season) && (
        <p className="muted small">
          At this time of year the day has only about {Math.round(daylightHours(climate.season))} hours of light, so the app uses a completely clear day.
        </p>
      )}
      <details className="more-weather">
        <summary>Ground temperature</summary>
        <NumberField label="Under the house" info="groundTemp" unit="°C" value={climate.groundC} {...OUTDOOR_RANGE} onChange={(groundC) => set({ groundC })} />
      </details>
    </section>
  );
}
