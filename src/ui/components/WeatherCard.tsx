import { useMemo } from "react";
import { EARLIEST_WARM_MINUTE, SEASONS, daylightHours, formatTime, outdoorCurve, parseTime, type Climate, type Season } from "../../engine";
import { OUTDOOR_RANGE, SUNSHINE_RANGE } from "../../domain/validate";
import { SEASON_LABELS } from "../glossary";
import type { ProjectAction } from "../state/projectReducer";
import { NumberField, TimeField } from "./fields";
import { InfoTip } from "./InfoTip";
import { Select } from "./Select";

const W = 360;
const H = 90;

/** The weather of the day, with a small picture of the temperature so that the numbers explain themselves. */
export function WeatherCard({ climate, dispatch }: { climate: Climate; dispatch: (action: ProjectAction) => void }) {
  const set = (patch: Partial<Climate>) => dispatch({ type: "setClimate", patch });
  const curve = useMemo(() => outdoorCurve(climate), [climate]);
  const low = Math.min(climate.coldestC, climate.warmestC);
  const high = Math.max(climate.coldestC, climate.warmestC);
  const span = Math.max(1, high - low);
  const x = (minute: number) => 8 + (minute / 1440) * (W - 16);
  const y = (t: number) => H - 22 - ((t - low) / span) * (H - 42);
  const from = parseTime(climate.warmFrom);
  const to = parseTime(climate.warmTo);
  const early = from < EARLIEST_WARM_MINUTE;
  const [start, end] = [Math.max(from, EARLIEST_WARM_MINUTE), Math.max(to, from, EARLIEST_WARM_MINUTE)];

  return (
    <section className="card">
      <h2>Weather on the day you want to look at</h2>
      <div className="weather">
        <div className="climate-fields">
          <NumberField label="Coldest, in the night" info="outdoorTemp" unit="°C" value={climate.coldestC} {...OUTDOOR_RANGE} onChange={(coldestC) => set({ coldestC })} />
          <NumberField label="Warmest, in the day" unit="°C" value={climate.warmestC} {...OUTDOOR_RANGE} onChange={(warmestC) => set({ warmestC })} />
          <span className="field">
            <span className="label-row">
              It is {climate.warmestC} °C <InfoTip term="warmTimes" />
            </span>
            <span className="field-input">
              from
              <TimeField label="Warmest from" value={climate.warmFrom} onChange={(warmFrom) => set({ warmFrom })} />
              until
              <TimeField label="Warmest until" value={climate.warmTo} onChange={(warmTo) => set({ warmTo })} />
            </span>
          </span>
          <NumberField
            label="Sunshine"
            info="sunshine"
            unit="hours"
            value={climate.sunshineHours}
            {...SUNSHINE_RANGE}
            onChange={(sunshineHours) => set({ sunshineHours })}
          />
          <Select label="Time of year" info="season" value={climate.season} options={SEASONS} labels={SEASON_LABELS} onChange={(season: Season) => set({ season })} />
          <NumberField label="Ground" info="groundTemp" unit="°C" value={climate.groundC} {...OUTDOOR_RANGE} onChange={(groundC) => set({ groundC })} />
        </div>
        <figure className="weather-curve">
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Outdoor temperature over the day">
            <path className="warm-time" d={`M${x(start)},${H - 16}V${y(high)}H${x(end)}V${H - 16}Z`} />
            <path className="temp-line series-outside" d={curve.map((t, m) => (m % 10 === 0 || m === 1439 ? `${m === 0 ? "M" : "L"}${x(m).toFixed(1)},${y(t).toFixed(1)}` : "")).join("")} />
            <text x={(x(start) + x(end)) / 2} y={y(high) - 6} textAnchor="middle">
              {climate.warmestC} °C
            </text>
            <text x={x(300)} y={y(low) - 6} textAnchor="middle">
              {climate.coldestC} °C
            </text>
            {[0, 6, 12, 18, 24].map((h) => (
              <text key={h} className="hour" x={x(h * 60)} y={H - 2} textAnchor={h === 0 ? "start" : h === 24 ? "end" : "middle"}>
                {String(h).padStart(2, "0")}:00
              </text>
            ))}
          </svg>
        </figure>
      </div>
      {climate.coldestC > climate.warmestC && <p className="warning small">The coldest temperature is higher than the warmest one.</p>}
      {to < from && <p className="warning small">“Until” is earlier than “from”, so the app uses only the moment {formatTime(start)}.</p>}
      {early && <p className="warning small">The warmest time can start at {formatTime(EARLIEST_WARM_MINUTE)} or later.</p>}
      {climate.sunshineHours > daylightHours(climate.season) && (
        <p className="muted small">
          At this time of year the day has only about {Math.round(daylightHours(climate.season))} hours of light, so the app uses a completely clear day.
        </p>
      )}
    </section>
  );
}
