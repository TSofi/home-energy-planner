import {
  burnsFuelOnly,
  hasElectricity,
  isClimateAppliance,
  missesFuel,
  needsElectricity,
  sourcesFor,
  type AcMode,
  type Appliance,
  type ApplianceSource,
  type House,
  type Pool,
} from "../../engine";
import { SOURCE_LABELS } from "../../domain/catalog";
import { POOL_DEPTH_RANGE, POOL_RANGE, TIMES_RANGE, WATER_RANGE } from "../../domain/validate";
import { NumberField } from "./fields";
import { InfoTip } from "./InfoTip";
import { ScheduleEditor } from "./ScheduleEditor";
import { Select } from "./Select";

export interface ObjectProps {
  appliance: Appliance;
  house: House;
  update: (patch: Partial<Omit<Appliance, "id">>) => void;
  /** Labels are hidden in tables that have a heading. */
  hideLabel?: boolean;
}

/** What a thing can run on in this house. "" = the electricity of the house. */
export function sourceOptions(appliance: Appliance, house: House): (ApplianceSource | "")[] {
  const there = sourcesFor(appliance.type).filter((s) =>
    s === "solar" ? house.electricity.solar !== null : house.heatSources.some((h) => h.kind === s),
  );
  const electric = !burnsFuelOnly(appliance.type) && (hasElectricity(house) || appliance.source === undefined);
  return [...(electric ? ["" as const] : []), ...there];
}

/** Where the heat (or the power) of an object comes from. */
export function SourceField({ appliance, house, update, hideLabel }: ObjectProps) {
  const options = sourceOptions(appliance, house);
  const dead = !hasElectricity(house) && needsElectricity(appliance, house.heatSources);
  return (
    <span className="source-field">
      {options.length > 1 ? (
        <Select
          label={isClimateAppliance(appliance.type) ? "Its heat comes from" : "It runs on"}
          hideLabel={hideLabel}
          value={appliance.source ?? ""}
          options={options}
          labels={{ "": "Electricity", ...SOURCE_LABELS }}
          onChange={(source) => update({ source: source || undefined })}
        />
      ) : (
        <span>{appliance.source ? SOURCE_LABELS[appliance.source] : burnsFuelOnly(appliance.type) ? "" : "Electricity"}</span>
      )}
      {dead && <span className="warning small">Does not work: this house has no electricity.</span>}
      {missesFuel(appliance, house.heatSources) && (
        <span className="warning small">Stays cold: tick {appliance.type === "wood_stove" ? "wood" : "bottled gas"} under “Where does your energy come from?”.</span>
      )}
      {appliance.type === "ac" && (
        <Select
          label="It"
          hideLabel
          value={appliance.acMode ?? "cool"}
          options={["cool", "heat"] as const}
          labels={{ cool: "cools the room", heat: "heats the room" }}
          onChange={(acMode: AcMode) => update({ acMode })}
        />
      )}
    </span>
  );
}

/** When an object works: clock times for heating, "times a day" or clock times for the rest. */
export function WhenField({ appliance, update }: ObjectProps) {
  if (isClimateAppliance(appliance.type) || appliance.type === "pool") {
    return (
      <div className="when">
        <span className="label-row small muted">
          {appliance.type === "pool" ? "Pump and heater may run" : "May be on"} <InfoTip term="heatingTimes" />
        </span>
        <ScheduleEditor schedule={appliance.schedule} emptyText="Never on" onChange={(schedule) => update({ schedule })} />
        {appliance.type !== "pool" && (
          <span className="label-row">
            <label className="check">
              <input type="checkbox" checked={appliance.thermostat === true} onChange={(e) => update({ thermostat: e.target.checked })} />
              Stops at the wanted temperature
            </label>
            <InfoTip term="thermostat" />
          </span>
        )}
      </div>
    );
  }
  const { use } = appliance;
  return (
    <div className="when">
      <Select
        label="How it is used"
        hideLabel
        value={use ? "times" : "clock"}
        options={["times", "clock"] as const}
        labels={{ times: "Some times a day", clock: "At fixed times" }}
        onChange={(mode) => update({ use: mode === "times" ? { times: 1, minutes: 10 } : undefined })}
      />
      {use ? (
        <span className="use-fields">
          <NumberField label="Times a day" hideLabel value={use.times} {...TIMES_RANGE} integer onChange={(times) => update({ use: { ...use, times } })} />
          <span>times a day, each</span>
          <NumberField
            label="Minutes each time"
            hideLabel
            value={use.minutes}
            min={0}
            max={1440}
            decimals={1}
            onChange={(minutes) => update({ use: { ...use, minutes } })}
          />
          <span>minutes</span>
          <InfoTip term="timesPerDay" />
        </span>
      ) : (
        <ScheduleEditor schedule={appliance.schedule} onChange={(schedule) => update({ schedule })} />
      )}
    </div>
  );
}

const HEAT_SHARES = ["0", "0.5", "1"] as const;

/** Does an object the user made up warm the room? */
export function HeatShareField({ appliance, update, hideLabel }: ObjectProps) {
  const share = appliance.heatShare ?? 0;
  const value = share < 0.25 ? "0" : share < 0.75 ? "0.5" : "1";
  return (
    <Select
      label="Does it warm the room?"
      info="heatShare"
      hideLabel={hideLabel}
      value={value}
      options={HEAT_SHARES}
      labels={{ "0": "No", "0.5": "Half of its power", "1": "Yes, all its power" }}
      onChange={(next) => update({ heatShare: Number(next) })}
    />
  );
}

/** Size, water and cover of a swimming pool. */
export function PoolFields({ appliance, update }: ObjectProps) {
  const { pool } = appliance;
  if (!pool) return null;
  const set = (patch: Partial<Pool>) => update({ pool: { ...pool, ...patch } });
  return (
    <div className="pool-fields">
      <NumberField label="Length" unit="m" value={pool.lengthM} {...POOL_RANGE} step={0.5} onChange={(lengthM) => set({ lengthM })} />
      <NumberField label="Width" unit="m" value={pool.widthM} {...POOL_RANGE} step={0.5} onChange={(widthM) => set({ widthM })} />
      <NumberField label="Depth" unit="m" value={pool.depthM} {...POOL_DEPTH_RANGE} step={0.1} onChange={(depthM) => set({ depthM })} />
      <NumberField label="Water" unit="°C" value={pool.waterC} {...WATER_RANGE} onChange={(waterC) => set({ waterC })} />
      <NumberField label="Pump" unit="W" value={pool.pumpW} min={0} step={10} onChange={(pumpW) => set({ pumpW })} />
      <span className="field">
        <span className="label-row">
          Swimming times <InfoTip term="poolCover" />
        </span>
        <ScheduleEditor schedule={pool.swimming} emptyText="Nobody swims" onChange={(swimming) => set({ swimming })} />
        <label className="check">
          <input type="checkbox" checked={pool.cover} onChange={(e) => set({ cover: e.target.checked })} />
          Covered when nobody swims
        </label>
      </span>
    </div>
  );
}
