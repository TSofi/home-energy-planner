import { useMemo, type ReactNode } from "react";
import { formatTime, simulateDay, type Project } from "../../engine";
import { SOURCE_LABELS, TYPE_LABELS } from "../../domain/presets";
import type { ProjectAction } from "../state/projectReducer";
import { HeatResults } from "../components/HeatResults";
import { InfoTip } from "../components/InfoTip";
import { LoadCurveChart } from "../components/LoadCurveChart";
import { formatHours, formatKWh, formatMoney, formatPercent, formatWatts } from "../format";

export function ResultsPage({ project, dispatch }: { project: Project; dispatch: (action: ProjectAction) => void }) {
  const result = useMemo(() => simulateDay(project), [project]);
  const roomNames = new Map(result.rooms.map((r) => [r.id, `${r.name} (${r.floorName})`]));
  const energy = (x: { kWh: number; fuelKWh: number }) => x.kWh + x.fuelKWh;
  const appliances = [...result.appliances].sort((a, b) => energy(b) - energy(a));
  const rooms = [...result.rooms].sort((a, b) => energy(b) - energy(a));
  const fuelKWh = result.fuels.reduce((sum, f) => sum + f.kWh, 0);
  const allKWh = result.totalKWh + fuelKWh;

  const hourly = useMemo(
    () =>
      Array.from({ length: 24 }, (_, hour) => {
        const slice = result.totalW.slice(hour * 60, hour * 60 + 60);
        return { hour, kWh: slice.reduce((s, w) => s + w, 0) / 60 / 1000, maxW: Math.max(...slice) };
      }),
    [result],
  );

  return (
    <div className="page">
      <section className="stats">
        <Stat
          label="Electricity per day"
          info={<InfoTip term="kWh" />}
          value={formatKWh(result.totalKWh)}
          note={result.heatingKWh > 0 ? `${formatKWh(result.heatingKWh)} of it for heating and cooling` : undefined}
        />
        {result.fuels.map((f) => (
          <Stat
            key={f.kind}
            label={`${SOURCE_LABELS[f.kind]} per day`}
            value={`${f.amount.toFixed(f.amount < 10 ? 2 : 1)} ${f.unit}`}
            note={`${f.unit === "kWh" ? "" : `${formatKWh(f.kWh)}, `}${formatMoney(f.cost)}`}
          />
        ))}
        <Stat
          label="Cost per day"
          value={formatMoney(result.dailyCost)}
          note={fuelKWh > 0 ? `${formatMoney(result.electricityCost)} of it for electricity` : undefined}
        />
        <Stat
          label={`Cost per month (${result.daysPerMonth} days)`}
          value={formatMoney(result.monthlyCost)}
          note="if every day is like this one"
        />
        <Stat
          label="Peak electric power"
          info={<InfoTip term="peakPower" />}
          value={formatWatts(result.peakW)}
          note={
            result.peakW > 0
              ? `at ${formatTime(result.peakMinute)}${
                  result.worstCasePeakW > result.peakW + 1 ? `; up to ${formatWatts(result.worstCasePeakW)} if all heaters switch on together` : ""
                }`
              : undefined
          }
        />
      </section>

      <section className="card">
        <LoadCurveChart totalW={result.totalW} />
        <p className="muted small">
          Price {formatMoney(project.tariff.pricePerKWh)} per kWh. Every day is assumed to be the same: schedules and weather.
        </p>
        <details>
          <summary>Hour-by-hour values</summary>
          <table className="data-table compact">
            <thead>
              <tr>
                <th>Hour</th>
                <th className="num">Energy</th>
                <th className="num">Highest power</th>
              </tr>
            </thead>
            <tbody>
              {hourly.map((h) => (
                <tr key={h.hour}>
                  <td>
                    {formatTime(h.hour * 60)}–{formatTime(h.hour * 60 + 60)}
                  </td>
                  <td className="num">{formatKWh(h.kWh)}</td>
                  <td className="num">{formatWatts(h.maxW)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>

      {result.rooms.length > 0 && <HeatResults project={project} result={result} dispatch={dispatch} />}

      <section className="card">
        <h2>Per appliance</h2>
        {appliances.length === 0 ? (
          <p className="empty">No appliances yet. Add some in the House tab.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Appliance</th>
                <th>Room</th>
                <th className="num">
                  On per day <InfoTip term="onPerDay" />
                </th>
                <th className="num">Energy per day</th>
                <th className="num">Cost per day</th>
                <th className="num">Cost per month</th>
                <th className="num">Share</th>
              </tr>
            </thead>
            <tbody>
              {appliances.map((a) => (
                <tr key={a.id}>
                  <td>
                    {a.name}{" "}
                    {TYPE_LABELS[a.type] !== a.name && <span className="muted small">{TYPE_LABELS[a.type]}</span>}{" "}
                    {a.source && <span className="muted small">on {SOURCE_LABELS[a.source].toLowerCase()}</span>}
                  </td>
                  <td>{roomNames.get(a.roomId)}</td>
                  <td className="num">{formatHours(a.onMinutes)}</td>
                  <td className="num">{formatKWh(energy(a))}</td>
                  <td className="num">{formatMoney(a.cost)}</td>
                  <td className="num">{formatMoney(a.cost * result.daysPerMonth)}</td>
                  <td className="num">{formatPercent(energy(a), allKWh)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card">
        <h2>Per room</h2>
        {rooms.length === 0 ? (
          <p className="empty">No rooms yet.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Room</th>
                <th>Floor</th>
                <th className="num">Energy per day</th>
                <th className="num">Cost per day</th>
                <th className="num">Cost per month</th>
                <th className="num">Share</th>
              </tr>
            </thead>
            <tbody>
              {rooms.map((r) => (
                <tr key={r.id}>
                  <td>{r.name}</td>
                  <td>{r.floorName}</td>
                  <td className="num">{formatKWh(energy(r))}</td>
                  <td className="num">{formatMoney(r.cost)}</td>
                  <td className="num">{formatMoney(r.cost * result.daysPerMonth)}</td>
                  <td className="num">{formatPercent(energy(r), allKWh)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th colSpan={2}>Whole house</th>
                <th className="num">{formatKWh(allKWh)}</th>
                <th className="num">{formatMoney(result.dailyCost)}</th>
                <th className="num">{formatMoney(result.monthlyCost)}</th>
                <th className="num">100 %</th>
              </tr>
            </tfoot>
          </table>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value, note, info }: { label: string; value: string; note?: string; info?: ReactNode }) {
  return (
    <div className="stat">
      <div className="stat-label">
        {label} {info}
      </div>
      <div className="stat-value">{value}</div>
      {note && <div className="muted small">{note}</div>}
    </div>
  );
}
