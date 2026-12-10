import { timeRangeProblem, type TimeRange } from "../../engine";
import { IconButton, TimeField } from "./fields";

interface Props {
  schedule: TimeRange[];
  onChange: (schedule: TimeRange[]) => void;
  emptyText?: string;
}

/** Edits the list of daily on-periods of one appliance. */
export function ScheduleEditor({ schedule, onChange, emptyText = "Always off (standby only)" }: Props) {
  const update = (index: number, patch: Partial<TimeRange>) =>
    onChange(schedule.map((range, i) => (i === index ? { ...range, ...patch } : range)));

  return (
    <div className="schedule">
      {schedule.length === 0 && <span className="muted small">{emptyText}</span>}
      {schedule.map((range, index) => {
        const problem = timeRangeProblem(range);
        return (
          <span key={index} className="range" title={problem ?? undefined}>
            <TimeField label={`On from (period ${index + 1})`} value={range.start} onChange={(start) => update(index, { start })} />
            <span aria-hidden>–</span>
            <TimeField label={`Off at (period ${index + 1})`} value={range.end} allow24 onChange={(end) => update(index, { end })} />
            <IconButton label={`Remove period ${index + 1}`} onClick={() => onChange(schedule.filter((_, i) => i !== index))}>
              ×
            </IconButton>
            {problem && <span className="warning small">{problem}</span>}
          </span>
        );
      })}
      <span className="schedule-actions">
        <button type="button" className="link-button" onClick={() => onChange([...schedule, { start: "12:00", end: "13:00" }])}>
          + period
        </button>
        <button type="button" className="link-button" onClick={() => onChange([{ start: "00:00", end: "24:00" }])}>
          all day
        </button>
      </span>
    </div>
  );
}
