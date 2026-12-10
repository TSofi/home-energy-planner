import type { ModelOptions } from "../../engine";
import type { ProjectAction } from "../state/projectReducer";
import { InfoTip } from "./InfoTip";

/** Switches for heat that can be counted or left out. */
export function ModelOptionsBar({ options, dispatch }: { options: ModelOptions; dispatch: (action: ProjectAction) => void }) {
  return (
    <div className="model-options" role="group" aria-label="Count in the simulation">
      <span>Count in the simulation:</span>
      <span className="label-row">
        <label className="check">
          <input type="checkbox" checked={options.sun} onChange={(e) => dispatch({ type: "setOptions", patch: { sun: e.target.checked } })} />
          Sunshine
        </label>
        <InfoTip term="sun" />
      </span>
      <span className="label-row">
        <label className="check">
          <input type="checkbox" checked={options.people} onChange={(e) => dispatch({ type: "setOptions", patch: { people: e.target.checked } })} />
          Body heat
        </label>
        <InfoTip term="people" />
      </span>
    </div>
  );
}
