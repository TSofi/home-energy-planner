import { useMemo, useState } from "react";
import type { Climate, House, SolarPanels } from "../../engine";
import { SOLAR_GOALS, bestDirection, solarPlaces, type SolarGoal } from "../../domain/solarPlaces";
import { COMPASS_LABELS } from "../glossary";
import { InfoTip } from "./InfoTip";
import { Select } from "./Select";

interface Props {
  house: House;
  climate: Climate;
  solar: SolarPanels;
  onChange: (solar: SolarPanels) => void;
}

const GOAL_LABELS: Record<SolarGoal, string> = { year: "the whole year", winter: "the winter", summer: "the summer", today: "the weather above" };

const GOAL_PERIODS: Record<SolarGoal, string> = { year: "a year", winter: "in winter", summer: "in summer", today: "a day" };

const amount = (kWh: number) => (kWh < 20 ? kWh.toFixed(1) : String(Math.round(kWh)));

/** Shows where the panels of this house would give the most, and puts them there. */
export function SolarPlaceFinder({ house, climate, solar, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [goal, setGoal] = useState<SolarGoal>("year");
  return (
    <div className="solar-finder">
      <button type="button" className="button secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Close" : "Find the best place"}
      </button>
      {open && (
        <div className="finder-box">
          <Select label="Best for" info="solarPlace" value={goal} options={SOLAR_GOALS} labels={GOAL_LABELS} onChange={setGoal} />
          <Places house={house} climate={climate} solar={solar} goal={goal} onChange={onChange} />
        </div>
      )}
    </div>
  );
}

function Places({ house, climate, solar, goal, onChange }: Props & { goal: SolarGoal }) {
  const places = useMemo(() => solarPlaces(house, goal, climate), [house, goal, climate]);
  const best = useMemo(() => bestDirection(goal, climate), [goal, climate]);
  if (best.kWhPerKW <= 0) return <p>There is no light on this day.</p>;
  return (
    <>
      <p>
        Panels give the most when they face <b>{COMPASS_LABELS[best.faces].toLowerCase()}</b> with a slope of <b>{best.tiltDeg}°</b>.
      </p>
      <table className="data-table finder">
        <thead>
          <tr>
            <th>Place</th>
            <th>Direction and slope</th>
            <th className="num">Space for</th>
            <th className="num">Gives</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {places.map((p) => {
            const chosen = solar.faces === p.faces && solar.tiltDeg === p.tiltDeg;
            const peakKW = p.maxKW === null ? solar.peakKW : Math.max(0.1, Math.min(solar.peakKW, p.maxKW));
            return (
              <tr key={p.id}>
                <td>{p.label}</td>
                <td>
                  {COMPASS_LABELS[p.faces]}, {p.tiltDeg}°
                </td>
                <td className="num">{p.maxKW === null ? "–" : `${p.maxKW} kW`}</td>
                <td className="num">
                  <b>{Math.round(p.share * 100)}%</b>{" "}
                  <span className="muted small">
                    {amount(p.kWhPerKW * peakKW)} kWh {GOAL_PERIODS[goal]} with {Math.round(peakKW * 10) / 10} kW
                  </span>
                </td>
                <td>
                  <button
                    type="button"
                    className="button secondary small-button"
                    disabled={chosen && peakKW === solar.peakKW}
                    onClick={() => onChange({ ...solar, faces: p.faces, tiltDeg: p.tiltDeg, peakKW })}
                  >
                    {chosen ? "Chosen" : "Use"}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="muted small">
        1 kW of panels needs about 5 m² on a sloped roof and 10 m² on a flat one. Shadow of trees, chimneys or other houses is not included: look where the sun really
        shines. <InfoTip term="solarPower" />
      </p>
    </>
  );
}
