import { useState, type PointerEvent } from "react";
import type { RoomHeatResult } from "../../engine";
import { comfortRange } from "../../domain/comfort";
import { formatTemp } from "../format";

export interface TemperatureSeries {
  label: string;
  kind: "room" | "outside" | "wanted";
  values: number[];
}

/** The wanted temperature of a room, or in a warm season the two limits of what is comfortable. */
export function wantedSeries(heat: RoomHeatResult): TemperatureSeries[] {
  const range = comfortRange(heat);
  if (!range) return [{ label: "Wanted", kind: "wanted", values: heat.wantedLowC }];
  return [
    { label: "Comfortable up to", kind: "wanted", values: range.high },
    { label: "Comfortable from", kind: "wanted", values: range.low },
  ];
}

interface Props {
  title: string;
  /** Values are evenly spread over `minutes`, all series have the same length. */
  series: TemperatureSeries[];
  minutes: number;
  /** Marks on the time axis, in hours. */
  hourTicks: number[];
  formatMinute: (minute: number) => string;
  /** Marks a time, and reports clicks on the chart. */
  cursorMinute?: number;
  onPick?: (minute: number) => void;
}

const WIDTH = 900;
const HEIGHT = 260;
const PAD = { top: 16, right: 16, bottom: 28, left: 56 };
const PLOT_W = WIDTH - PAD.left - PAD.right;
const PLOT_H = HEIGHT - PAD.top - PAD.bottom;

/** Temperatures over time as lines, with a crosshair that shows all values. */
export function TemperatureChart({ title, series, minutes, hourTicks, formatMinute, cursorMinute, onPick }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const count = series[0].values.length;
  const all = series.flatMap((s) => s.values);
  const low = Math.min(...all);
  const high = Math.max(...all);
  const step = high - low > 25 ? 10 : high - low > 8 ? 5 : 2;
  const bottom = Math.floor((low - 0.5) / step) * step;
  const top = Math.ceil((high + 0.5) / step) * step;

  const x = (index: number) => PAD.left + (index / (count - 1)) * PLOT_W;
  const y = (temp: number) => PAD.top + PLOT_H - ((temp - bottom) / (top - bottom)) * PLOT_H;
  const path = (values: number[]) => {
    const every = Math.max(1, Math.floor(count / 450));
    let d = "";
    for (let i = 0; i < count; i += every) d += `${d ? "L" : "M"}${x(i).toFixed(1)},${y(values[i]).toFixed(1)}`;
    return `${d}L${x(count - 1).toFixed(1)},${y(values[count - 1]).toFixed(1)}`;
  };

  const yTicks: number[] = [];
  for (let v = bottom; v <= top; v += step) yTicks.push(v);

  const onPointerMove = (event: PointerEvent<SVGRectElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const fraction = (event.clientX - box.left) / box.width;
    setHover(Math.min(count - 1, Math.max(0, Math.round(fraction * (count - 1)))));
  };
  const hoverX = hover === null ? 0 : x(Math.min(hover, count - 1));

  return (
    <figure className="chart">
      <figcaption className="chart-title">{title}</figcaption>
      <div className="legend">
        {series.map((s) => (
          <span key={s.label} className={`legend-item series-${s.kind}`}>
            {s.label}
          </span>
        ))}
      </div>
      <div className="chart-frame">
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`${title}: ${formatTemp(low)} to ${formatTemp(high)}`}>
          {yTicks.map((v) => (
            <g key={v}>
              <line className="grid" x1={PAD.left} x2={WIDTH - PAD.right} y1={y(v)} y2={y(v)} />
              <text className="axis-label" x={PAD.left - 8} y={y(v)} textAnchor="end" dominantBaseline="middle">
                {v} °C
              </text>
            </g>
          ))}
          {hourTicks.map((h) => (
            <text key={h} className="axis-label" x={PAD.left + ((h * 60) / minutes) * PLOT_W} y={HEIGHT - 8} textAnchor="middle">
              {formatMinute(h * 60)}
            </text>
          ))}
          {series.map((s) => (
            <path key={s.label} className={`temp-line series-${s.kind}`} d={path(s.values)} />
          ))}
          {cursorMinute !== undefined && (
            <line
              className="time-cursor"
              x1={PAD.left + (cursorMinute / minutes) * PLOT_W}
              x2={PAD.left + (cursorMinute / minutes) * PLOT_W}
              y1={PAD.top}
              y2={PAD.top + PLOT_H}
            />
          )}
          {hover !== null && (
            <g pointerEvents="none">
              <line className="crosshair" x1={hoverX} x2={hoverX} y1={PAD.top} y2={PAD.top + PLOT_H} />
              {series.map((s) => s.kind !== "wanted" && <circle key={s.label} className={`temp-marker series-${s.kind}`} cx={hoverX} cy={y(s.values[Math.min(hover, count - 1)])} r={4} />)}
            </g>
          )}
          <rect
            x={PAD.left}
            y={PAD.top}
            width={PLOT_W}
            height={PLOT_H}
            fill="transparent"
            onPointerMove={onPointerMove}
            onClick={onPick && (() => hover !== null && onPick((hover / (count - 1)) * minutes))}
            onPointerLeave={() => setHover(null)}
          />
        </svg>
        {hover !== null && (
          <div
            className="tooltip"
            style={{
              left: `${(hoverX / WIDTH) * 100}%`,
              transform: hover > count * 0.7 ? "translateX(calc(-100% - 12px))" : "translateX(12px)",
            }}
          >
            <div className="tooltip-time">{formatMinute(Math.round((hover / (count - 1)) * minutes))}</div>
            {series.map((s) => (
              <div key={s.label}>
                {s.label}: <b>{formatTemp(s.values[Math.min(hover, count - 1)])}</b>
              </div>
            ))}
          </div>
        )}
      </div>
    </figure>
  );
}
