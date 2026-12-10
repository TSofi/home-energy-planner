import { useState } from "react";
import { SEASONS, isClimateAppliance, type Climate, type Project, type Season, type SeasonPlan } from "../../engine";
import { allRooms } from "../../domain/heating";
import { plainPlan, suggestedPlan, usualClimate } from "../../domain/seasons";
import { COOL_RANGE, OUTDOOR_RANGE, SUNSHINE_RANGE } from "../../domain/validate";
import { SEASON_LABELS } from "../glossary";
import type { ProjectAction } from "../state/projectReducer";
import { Dialog } from "./Dialog";
import { NumberField } from "./fields";
import { InfoTip } from "./InfoTip";
import { Select } from "./Select";

/** A season the user is asked about, with the weather it should have. */
export interface SeasonQuestion {
  season: Season;
  climate?: Climate;
}

interface Props {
  project: Project;
  dispatch: (action: ProjectAction) => void;
  onAsk: (question: SeasonQuestion) => void;
}

/** Buttons to switch the whole house to another season. The first time the user is asked what changes. */
export function SeasonBar({ project, dispatch, onAsk }: Props) {
  const shown = project.climate.season;
  const choose = (season: Season) => {
    if (season === shown) return;
    if (project.seasons[season]) dispatch({ type: "setSeason", season });
    else onAsk({ season });
  };
  return (
    <div className="season-bar" role="group" aria-label="Season">
      <span className="season-label">
        Season <InfoTip term="season" />
      </span>
      <div className="tabs">
        {SEASONS.map((s) => (
          <button key={s} type="button" className="tab" aria-pressed={s === shown} onClick={() => choose(s)}>
            {SEASON_LABELS[s]}
          </button>
        ))}
      </div>
      <button type="button" className="link-button" onClick={() => onAsk({ season: shown })}>
        Settings for {SEASON_LABELS[shown].toLowerCase()}
      </button>
    </div>
  );
}

const AC_LABELS: Record<SeasonPlan["ac"], string> = { cool: "Cool", heat: "Heat", off: "Are off", asSet: "As set in each room" };

interface DialogProps {
  project: Project;
  question: SeasonQuestion;
  dispatch: (action: ProjectAction) => void;
  onClose: () => void;
}

/** Asks what changes in the house in a season. Only things the house has are shown. */
export function SeasonDialog({ project, question, dispatch, onClose }: DialogProps) {
  const { season } = question;
  const name = SEASON_LABELS[season].toLowerCase();
  const isShown = season === project.climate.season;
  const isNew = !project.seasons[season];
  const [plan, setPlan] = useState<SeasonPlan>(() => {
    const climate = question.climate ?? (isShown ? project.climate : (project.seasons[season]?.climate ?? usualClimate(season)));
    return { ...(project.seasons[season] ?? (isShown ? plainPlan(climate) : suggestedPlan(project, season, climate))), climate };
  });
  const set = (patch: Partial<SeasonPlan>) => setPlan({ ...plan, ...patch });
  const weather = (patch: Partial<Climate>) => set({ climate: { ...plan.climate, ...patch } });

  const appliances = allRooms(project).flatMap((r) => r.appliances);
  const has = {
    heaters: appliances.some((a) => isClimateAppliance(a.type) && a.type !== "ac" && a.type !== "wood_stove"),
    stoves: appliances.some((a) => a.type === "wood_stove"),
    ac: appliances.some((a) => a.type === "ac"),
    pool: project.house.garden.some((a) => a.type === "pool"),
    windows: allRooms(project).some((r) => r.walls.some((w) => w.outside && w.windows.length > 0)),
  };
  const use = (next: SeasonPlan) => {
    dispatch({ type: "setSeason", season, plan: next, weatherMoves: question.climate !== undefined });
    onClose();
  };
  const check = (key: "heating" | "stoves" | "airing" | "outdoorPool", label: string, note: string) => (
    <label className="season-choice">
      <input type="checkbox" checked={plan[key]} onChange={(e) => set({ [key]: e.target.checked })} />
      <span>
        {label}
        <span className="muted small">{note}</span>
      </span>
    </label>
  );

  return (
    <Dialog title={isNew && !isShown ? `Change your house for ${name}?` : `Your house in ${name}`} onClose={onClose}>
      {isNew && !isShown && (
        <p>
          People use a house differently in {name}. These are suggestions: change what does not fit. Your settings for{" "}
          {SEASON_LABELS[project.climate.season].toLowerCase()} are kept, and you can switch back at any time.
        </p>
      )}
      <h3>Weather</h3>
      <div className="climate-fields">
        <NumberField label="At night" unit="°C" value={plan.climate.coldestC} {...OUTDOOR_RANGE} onChange={(coldestC) => weather({ coldestC })} />
        <NumberField label="In the day" unit="°C" value={plan.climate.warmestC} {...OUTDOOR_RANGE} onChange={(warmestC) => weather({ warmestC })} />
        <NumberField label="Sunshine" unit="hours" value={plan.climate.sunshineHours} {...SUNSHINE_RANGE} onChange={(sunshineHours) => weather({ sunshineHours })} />
      </div>
      <h3>How the house is used</h3>
      <div className="season-choices">
        {has.heaters && check("heating", "The heating is on", "Radiators, floor heating and other heaters may work.")}
        {has.stoves && check("stoves", "Wood stoves are lit", "On the days you entered for each stove.")}
        {has.windows && check("airing", "Windows are opened when a room is too warm", "Only while it is cooler outside, for example in the evening and at night.")}
        {has.pool && check("outdoorPool", "The pool outside is in use", "Its pump and heater work.")}
        {has.ac && (
          <div className="climate-fields">
            <Select label="Air conditioners" value={plan.ac} options={["cool", "heat", "off", "asSet"] as const} labels={AC_LABELS} onChange={(ac) => set({ ac })} />
            {plan.ac === "cool" && <NumberField label="Cool to" unit="°C" value={plan.coolToC} {...COOL_RANGE} onChange={(coolToC) => set({ coolToC })} />}
          </div>
        )}
      </div>
      <div className="dialog-actions">
        <button type="button" className="button" onClick={() => use(plan)}>
          {isShown ? "Save" : `Yes, change to ${name}`}
        </button>
        {isNew && !isShown && (
          <button type="button" className="button secondary" onClick={() => use(plainPlan(plan.climate))}>
            Change only the weather
          </button>
        )}
        <button type="button" className="button secondary" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}
