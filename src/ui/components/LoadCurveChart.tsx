import { useMemo, useState, type PointerEvent } from "react";
import { MINUTES_PER_DAY, formatTime } from "../../engine";
import { formatWatts } from "../format";

interface Props {
  /** 1440 values in watts, one per minute. */
  totalW: number[];
  /** Solar power for the same minutes; drawn as a second line. */
  solarW?: number[];
}

const WIDTH = 900;
const HEIGHT = 280;
const PAD = { top: 16, right: 16, bottom: 28, left: 56 };
const PLOT_W = WIDTH - PAD.left - PAD.right;
const PLOT_H = HEIGHT - PAD.top - PAD.bottom;

/** A "nice" axis maximum and step: 1, 2 or 5 times a power of ten. */
function niceScale(max: number): { top: number; step: number } {
  if (max <= 0) return { top: 100, step: 25 };
  const rough = max / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rough) ?? 10 * magnitude;
  return { top: Math.ceil(max / step) * step, step };
}

/** Total house power over the day as a stepped area, with a crosshair tooltip. */
export function LoadCurveChart({ totalW, solarW }: Props) {
  const [hoverMinute, setHoverMinute] = useState<number | null>(null);
  const peak = Math.max(0, ...totalW);
  const { top, step } = niceScale(Math.max(peak, ...(solarW ?? [])));

  const x = (minute: number) => PAD.left + (minute / MINUTES_PER_DAY) * PLOT_W;
  const y = (watts: number) => PAD.top + PLOT_H - (watts / top) * PLOT_H;

  const { line, area } = useMemo(() => {
    // Each minute's value holds until the next minute: draw horizontal steps,
    // and only emit points where the value changes.
    let d = `M${x(0)},${y(totalW[0] ?? 0)}`;
    for (let m = 1; m < MINUTES_PER_DAY; m++) {
      if (totalW[m] !== totalW[m - 1]) d += `H${x(m)}V${y(totalW[m])}`;
    }
    d += `H${x(MINUTES_PER_DAY)}`;
    return { line: d, area: `${d}V${y(0)}H${x(0)}Z` };
  }, [totalW, top]);

  const yTicks: number[] = [];
  for (let v = 0; v <= top + 1e-9; v += step) yTicks.push(v);
  const xTicks = [0, 3, 6, 9, 12, 15, 18, 21, 24];

  const onPointerMove = (event: PointerEvent<SVGRectElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const fraction = (event.clientX - box.left) / box.width;
    setHoverMinute(Math.min(MINUTES_PER_DAY - 1, Math.max(0, Math.floor(fraction * MINUTES_PER_DAY))));
  };

  const hoverX = hoverMinute === null ? 0 : x(hoverMinute);
  const tooltipLeft = hoverMinute !== null && hoverMinute > MINUTES_PER_DAY * 0.75;

  return (
    <figure className="chart">
      <figcaption className="chart-title">Electric power over the day</figcaption>
      {solarW && (
        <div className="legend">
          <span className="legend-item series-use">Used in the house</span>
          <span className="legend-item series-solar">Made by the solar panels</span>
        </div>
      )}
      <div className="chart-frame">
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`Load curve, peak ${formatWatts(peak)}`}>
          {yTicks.map((v) => (
            <g key={v}>
              <line className="grid" x1={PAD.left} x2={WIDTH - PAD.right} y1={y(v)} y2={y(v)} />
              <text className="axis-label" x={PAD.left - 8} y={y(v)} textAnchor="end" dominantBaseline="middle">
                {formatWatts(v)}
              </text>
            </g>
          ))}
          {xTicks.map((h) => (
            <text key={h} className="axis-label" x={x(h * 60)} y={HEIGHT - 8} textAnchor="middle">
              {String(h).padStart(2, "0")}:00
            </text>
          ))}

          <path className="area" d={area} />
          <path className="line" d={line} />
          {solarW && (
            <path
              className="solar-line"
              d={solarW.map((v, m) => (m % 5 === 0 || m === MINUTES_PER_DAY - 1 ? `${m === 0 ? "M" : "L"}${x(m).toFixed(1)},${y(v).toFixed(1)}` : "")).join("")}
            />
          )}
          <line className="baseline" x1={PAD.left} x2={WIDTH - PAD.right} y1={y(0)} y2={y(0)} />

          {hoverMinute !== null && (
            <g pointerEvents="none">
              <line className="crosshair" x1={hoverX} x2={hoverX} y1={PAD.top} y2={y(0)} />
              <circle className="marker" cx={hoverX} cy={y(totalW[hoverMinute])} r={4} />
            </g>
          )}

          <rect
            x={PAD.left}
            y={PAD.top}
            width={PLOT_W}
            height={PLOT_H}
            fill="transparent"
            onPointerMove={onPointerMove}
            onPointerLeave={() => setHoverMinute(null)}
          />
        </svg>

        {hoverMinute !== null && (
          <div
            className="tooltip"
            style={{
              left: `${(hoverX / WIDTH) * 100}%`,
              transform: tooltipLeft ? "translateX(calc(-100% - 12px))" : "translateX(12px)",
            }}
          >
            <div className="tooltip-time">{formatTime(hoverMinute)}</div>
            <div className="tooltip-value">{formatWatts(totalW[hoverMinute])}</div>
            {solarW && <div>solar {formatWatts(solarW[hoverMinute])}</div>}
          </div>
        )}
      </div>
    </figure>
  );
}
