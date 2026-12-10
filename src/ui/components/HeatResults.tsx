import { useMemo, useState } from "react";
import { formatTime, simulateCooling, type DayResult, type Project, type RoomHeatResult, type RoomResult } from "../../engine";
import { comfortOf, comfortRange } from "../../domain/comfort";
import { OUTDOOR_RANGE } from "../../domain/validate";
import { formatKWh, formatTemp, formatWatts } from "../format";
import type { ProjectAction } from "../state/projectReducer";
import { NumberField } from "./fields";
import { InfoTip } from "./InfoTip";
import { ModelOptionsBar } from "./ModelOptionsBar";
import { TemperatureChart, wantedSeries } from "./TemperatureChart";

/** "21.0 °C", or "18 – 28 °C" in a warm season. */
function wantedText(heat: RoomHeatResult): string {
  const range = comfortRange(heat);
  if (!range) return formatTemp(heat.targetTempC);
  return `${Math.round(Math.min(...range.low))} – ${Math.round(Math.max(...range.high))} °C`;
}

/** One sentence on whether the room reaches its wanted temperature, and why not. */
export function comfortText({ heat }: Pick<RoomResult, "heat">): { ok: boolean; text: string } {
  const coldest = `drops to ${formatTemp(heat.minC)}`;
  const upTo = `up to ${formatTemp(heat.maxC)}`;
  const isRange = comfortRange(heat) !== null;
  switch (comfortOf(heat)) {
    case "noHeating":
      return { ok: false, text: `No heating: ${coldest}` };
    case "weakHeating":
      return { ok: false, text: `Heating too weak: ${coldest}` };
    case "shortHeating":
      return { ok: false, text: `Heating is not on long enough: ${coldest}` };
    case "hot":
      return { ok: false, text: `Gets too warm: ${upTo}${heat.availableCoolW > 0 ? ", cooling is too weak or not on long enough" : ""}` };
    case "warm":
      return { ok: true, text: isRange ? `Comfortable, for a short time ${upTo}` : `Warmer than wanted: ${upTo}` };
    default:
      return { ok: true, text: isRange ? "Comfortable" : "Stays at the wanted temperature" };
  }
}

const COOLING_HOURS = 96;
const TABLE_HOURS = [1, 6, 12, 24, 48];

interface Props {
  project: Project;
  result: DayResult;
  dispatch: (action: ProjectAction) => void;
}

export function HeatResults({ project, result, dispatch }: Props) {
  const [roomId, setRoomId] = useState(result.rooms[0].id);
  // Follows the coldest temperature of the house until the user enters another one here.
  const [ownOutsideC, setOwnOutsideC] = useState<number | null>(null);
  const coolingOutsideC = ownOutsideC ?? Math.min(project.climate.coldestC, project.climate.warmestC);
  const [days, setDays] = useState(2);
  const room = result.rooms.find((r) => r.id === roomId) ?? result.rooms[0];
  const { groundC } = project.climate;

  const cooling = useMemo(
    () => simulateCooling(project.house, { outsideC: coolingOutsideC, groundC, hours: COOLING_HOURS }),
    [project.house, coolingOutsideC, groundC],
  );
  const curve = cooling.get(room.id)!.slice(0, days * 1440 + 1);
  const lostIn = (from: number, to: number) => curve[from * 60] - curve[to * 60];
  const lastHour = days * 24;

  const roomPicker = (
    <label className="room-picker">
      Room{" "}
      <select value={room.id} onChange={(e) => setRoomId(e.target.value)}>
        {result.rooms.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name} ({r.floorName})
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <>
      <section className="card">
        <h2>Room temperatures</h2>
        <ModelOptionsBar options={project.options} dispatch={dispatch} />
        {roomPicker}
        <TemperatureChart
          title={`${room.name} over the day`}
          minutes={1440}
          hourTicks={[0, 3, 6, 9, 12, 15, 18, 21, 24]}
          formatMinute={formatTime}
          series={[
            { label: room.name, kind: "room", values: room.heat.tempC },
            ...wantedSeries(room.heat),
            { label: "Outdoors", kind: "outside", values: result.outsideC },
          ]}
        />
        <table className="data-table">
          <thead>
            <tr>
              <th>Room</th>
              <th className="num">Wanted</th>
              <th className="num">Lowest – highest</th>
              <th className="num">
                Heat needed <InfoTip term="heatNeeded" />
              </th>
              <th className="num">Used for heating / cooling</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>
            {result.rooms.map((r) => {
              const comfort = comfortText(r);
              const { neededHeatW, availableHeatW } = r.heat;
              return (
                <tr key={r.id}>
                  <td>
                    {r.name} <span className="muted small">{r.floorName}</span>
                  </td>
                  <td className="num">{wantedText(r.heat)}</td>
                  <td className="num">
                    {formatTemp(r.heat.minC)} – {formatTemp(r.heat.maxC)}
                  </td>
                  <td className="num">
                    {formatWatts(neededHeatW)}
                    {availableHeatW > 0 && (
                      <span className="muted small"> {Math.round((neededHeatW / availableHeatW) * 100)}% of heaters</span>
                    )}
                  </td>
                  <td className="num">{formatKWh(r.heat.heatingKWh + r.heat.heatingFuelKWh)}</td>
                  <td className={comfort.ok ? undefined : "warning"}>{comfort.text}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="muted small">
          Lamps, TV, fridge and cooking warm the rooms too and are always counted.
        </p>
      </section>

      <section className="card">
        <h2>
          If all heating stops <InfoTip term="cooling" />
        </h2>
        <div className="cooling-options">
          {roomPicker}
          <NumberField
            label="Outdoor temperature"
            unit="°C"
            value={coolingOutsideC}
            {...OUTDOOR_RANGE}
            onChange={setOwnOutsideC}
          />
          <label className="field">
            Show
            <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
              <option value={1}>1 day</option>
              <option value={2}>2 days</option>
              <option value={4}>4 days</option>
            </select>
          </label>
        </div>
        <TemperatureChart
          title={`${room.name} without heating`}
          minutes={days * 1440}
          hourTicks={Array.from({ length: 9 }, (_, i) => i * days * 3)}
          formatMinute={(m) => (m % 60 === 0 ? `${m / 60} h` : `${Math.floor(m / 60)} h ${m % 60} min`)}
          series={[
            { label: room.name, kind: "room", values: curve },
            { label: "Outdoors", kind: "outside", values: curve.map(() => coolingOutsideC) },
          ]}
        />
        {lostIn(0, 6) > 0.05 && (
          <p>
            {room.name} loses {lostIn(0, 6).toFixed(1)}° in the first 6 hours, but only {Math.max(0, lostIn(lastHour - 6, lastHour)).toFixed(1)}° in the
            last 6 hours shown.
          </p>
        )}
        <table className="data-table">
          <thead>
            <tr>
              <th>Room</th>
              <th className="num">At the start</th>
              {TABLE_HOURS.map((h) => (
                <th key={h} className="num">
                  After {h} h
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.rooms.map((r) => (
              <tr key={r.id}>
                <td>
                  {r.name} <span className="muted small">{r.floorName}</span>
                </td>
                {[0, ...TABLE_HOURS].map((h) => (
                  <td key={h} className="num">
                    {formatTemp(cooling.get(r.id)![h * 60])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
