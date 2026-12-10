import {
  burnsFuelOnly,
  fireHeatW,
  hasElectricity,
  isClimateAppliance,
  missesFuel,
  needsElectricity,
  sourcesFor,
  type AcMode,
  type Appliance,
  type ApplianceSource,
  type Fire,
  type House,
  type Pool,
} from "../../engine";
import { SOURCE_LABELS } from "../../domain/catalog";
import { BULBS_RANGE, FIRE_HOURS_RANGE, FIRE_WOOD_RANGE, POOL_DEPTH_RANGE, POOL_RANGE, WATER_RANGE } from "../../domain/validate";
import { NumberField, TimeField } from "./fields";
import { InfoTip } from "./InfoTip";
import { Select } from "./Select";
import { TimesField } from "./TimesField";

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

/** Power of a lamp: so many bulbs of so many watts. One bulb, until the user says that there are more. */
export function BulbFields({ appliance, update, hideLabel }: ObjectProps) {
  const bulbs = appliance.bulbs ?? 1;
  const eachW = appliance.powerW / bulbs;
  const set = (n: number, watts: number) => update({ bulbs: n, powerW: Math.round(n * watts * 100) / 100 });
  return (
    <span className="bulb-fields">
      <NumberField label="Light bulbs" info={hideLabel ? undefined : "bulbs"} hideLabel={hideLabel} value={bulbs} {...BULBS_RANGE} integer onChange={(n) => set(n, eachW)} />
      <span className="times">{hideLabel && "bulbs "}×</span>
      <NumberField label="Each bulb" hideLabel={hideLabel} unit="W" value={eachW} min={0} step={1} decimals={1} onChange={(watts) => set(bulbs, watts)} />
    </span>
  );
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

/** When an object works. A wood stove has fields of its own. */
export function WhenField({ appliance, house, update, hideLabel }: ObjectProps) {
  if (appliance.type === "wood_stove") return <FireFields appliance={appliance} house={house} update={update} hideLabel={hideLabel} />;
  const climate = isClimateAppliance(appliance.type);
  const pool = appliance.type === "pool";
  const title = pool ? "Pump and heater run" : climate ? "May be on" : "It is used";
  return (
    <div className="when">
      {!hideLabel && (
        <span className="label-row small muted">
          {title} {(climate || pool) && <InfoTip term="heatingTimes" />}
        </span>
      )}
      <TimesField label={title} schedule={appliance.schedule} use={appliance.use} canCount={!climate && !pool} onChange={update} />
      {climate && (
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

/** Heat of a fire in words, for example "about 3.4 kW". Empty without wood. */
export function fireText(appliance: Appliance, house: House): string {
  const watts = appliance.fire ? fireHeatW(appliance.fire, house.heatSources.find((s) => s.kind === appliance.source)) : 0;
  return watts > 0 ? `about ${(watts / 1000).toFixed(1)} kW` : "";
}

/** A wood stove: how much wood, when, and how often. The heat follows from that. */
function FireFields({ appliance, house, update, hideLabel }: ObjectProps) {
  const { fire } = appliance;
  if (!fire) return null;
  const set = (patch: Partial<Fire>) => update({ fire: { ...fire, ...patch } });
  const fuel = appliance.source === "pellets" ? "pellets" : "wood";
  return (
    <div className="fire-fields">
      <span className="use-fields">
        <NumberField label={`Kilos of ${fuel}`} hideLabel value={fire.woodKg} {...FIRE_WOOD_RANGE} step={0.5} onChange={(woodKg) => set({ woodKg })} />
        <span>kg of {fuel}</span>
        <InfoTip term="fire" />
      </span>
      <span className="use-fields">
        <span>lit at</span>
        <TimeField label="Lit at" value={fire.start} onChange={(start) => set({ start })} />
        <span>burns for</span>
        <NumberField label="Hours it burns" hideLabel value={fire.hours} {...FIRE_HOURS_RANGE} step={0.5} onChange={(hours) => set({ hours })} />
        <span>hours</span>
      </span>
      <span className="use-fields">
        <span>on</span>
        <NumberField label="Days a week" hideLabel value={fire.daysPerWeek} min={0} max={7} integer onChange={(daysPerWeek) => set({ daysPerWeek })} />
        <span>days a week</span>
      </span>
      {!hideLabel && fireText(appliance, house) && <span className="muted small">Gives {fireText(appliance, house)} of heat while it burns.</span>}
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
        <TimesField label="Swimming times" schedule={pool.swimming} onChange={({ schedule }) => set({ swimming: schedule })} />
        <label className="check">
          <input type="checkbox" checked={pool.cover} onChange={(e) => set({ cover: e.target.checked })} />
          Covered when nobody swims
        </label>
      </span>
    </div>
  );
}
