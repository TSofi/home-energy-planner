import type { Appliance, TimeRange } from "../../engine";
import { TIMES_RANGE } from "../../domain/validate";
import { NumberField } from "./fields";
import { InfoTip } from "./InfoTip";
import { ScheduleEditor } from "./ScheduleEditor";
import { Select } from "./Select";

type Mode = "allDay" | "clock" | "times";

const ALL_DAY: TimeRange[] = [{ start: "00:00", end: "24:00" }];
const EVENING: TimeRange[] = [{ start: "17:00", end: "22:00" }];

export const isAllDay = (schedule: readonly TimeRange[]): boolean =>
  schedule.length === 1 && schedule[0].start === "00:00" && schedule[0].end === "24:00";

interface Props {
  /** Says what the times are for; read out by screen readers. */
  label: string;
  schedule: TimeRange[];
  /** With `use`, "some times a day" can be chosen too. */
  use?: Appliance["use"];
  canCount?: boolean;
  onChange: (next: { schedule: TimeRange[]; use: Appliance["use"] }) => void;
}

/** All day, at fixed times, or some times a day. Clock times appear only when they are needed. */
export function TimesField({ label, schedule, use, canCount = false, onChange }: Props) {
  const mode: Mode = use ? "times" : isAllDay(schedule) ? "allDay" : "clock";
  const change = (next: Mode) => {
    if (next === "times") return onChange({ schedule, use: { times: 1, minutes: 10 } });
    if (next === "allDay") return onChange({ schedule: ALL_DAY, use: undefined });
    onChange({ schedule: isAllDay(schedule) || schedule.length === 0 ? EVENING : schedule, use: undefined });
  };
  return (
    <div className="when">
      <Select
        label={label}
        hideLabel
        value={mode}
        options={canCount ? (["times", "clock", "allDay"] as const) : (["allDay", "clock"] as const)}
        labels={{ allDay: "All day", clock: "At fixed times", times: "Some times a day" }}
        onChange={change}
      />
      {mode === "clock" && <ScheduleEditor schedule={schedule} onChange={(next) => onChange({ schedule: next, use: undefined })} />}
      {use && (
        <span className="use-fields">
          <NumberField label="Times a day" hideLabel value={use.times} {...TIMES_RANGE} integer onChange={(times) => onChange({ schedule, use: { ...use, times } })} />
          <span>times a day, each</span>
          <NumberField
            label="Minutes each time"
            hideLabel
            value={use.minutes}
            min={0}
            max={1440}
            decimals={1}
            onChange={(minutes) => onChange({ schedule, use: { ...use, minutes } })}
          />
          <span>minutes</span>
          <InfoTip term="timesPerDay" />
        </span>
      )}
    </div>
  );
}
