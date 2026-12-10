import { DEFAULT_SELL_PRICE, judge, solarAdvice, type Advice, type Grade } from "../../domain/advice";
import type { Project } from "../../engine";
import { formatKWh, formatMoney } from "../format";
import { useAdvice, type Simulation } from "../simulation/useSimulation";
import type { ProjectAction } from "../state/projectReducer";
import { InfoTip } from "./InfoTip";

interface Props {
  simulation: Simulation;
  dispatch: (action: ProjectAction) => void;
  /** Puts the changed house into the app; it can be undone. */
  onTry: (project: Project, what: string) => void;
}

const GRADE_LABELS: Record<Grade, string> = { good: "Good", fair: "Fair", poor: "Poor", info: "Note" };

/** What is good about the house and what is not, and changes that were tried out and help. */
export function AdvicePanel({ simulation, dispatch, onTry }: Props) {
  const { project, result } = simulation;
  const state = useAdvice(simulation);
  const solar = solarAdvice(project, result);
  const busy = !state || state.done < state.total;

  return (
    <section className="card advice" aria-label="Judgement and improvements">
      <h2>
        How good is your house? <InfoTip term="verdict" />
      </h2>
      <ul className="verdicts">
        {judge(project, result).map((v) => (
          <li key={v.topic}>
            <span className={`grade ${v.grade}`}>{GRADE_LABELS[v.grade]}</span>
            {v.text}
          </li>
        ))}
      </ul>

      {solar === "sell" && (
        <div className="solar-note">
          <span>
            <b>Your solar panels make a lot more than you need.</b> {formatKWh(result.solarUnusedKWh)} a day are left over, more than a home battery can
            store. Do you want to sell it?
          </span>
          <button
            type="button"
            className="button"
            onClick={() =>
              dispatch({ type: "setElectricity", patch: { solar: { ...project.house.electricity.solar!, sellPrice: DEFAULT_SELL_PRICE } } })
            }
          >
            Yes, sell it
          </button>
        </div>
      )}
      {solar === "store" && (
        <p className="solar-note">
          {formatKWh(result.solarUnusedKWh)} of solar power a day are left over. That is a small amount, so it is better to store it in a battery than to sell it.
        </p>
      )}

      <h3>What you can improve</h3>
      {state && state.advice.length > 0 && (
        <ol className="ideas">
          {state.advice.map((a) => (
            <li key={a.id}>
              <div>
                <b>{a.title}</b>
                {a.now && (
                  <div className="small">
                    <span className="now">Now:</span> {a.now}
                  </div>
                )}
                <div className="muted small">{a.why}</div>
              </div>
              <Effect advice={a} />
              <button type="button" className="button secondary small-button" onClick={() => onTry(a.project, a.title)}>
                Try it
              </button>
            </li>
          ))}
        </ol>
      )}
      {state && state.advice.length > 0 && (
        <p className="muted small">Amounts are for a month with this weather. They do not include what the work or the new equipment costs.</p>
      )}
      {busy ? (
        <p className="calculating" role="status">
          Trying out improvements… {state ? `${state.done} of ${state.total}` : ""}
        </p>
      ) : (
        state.advice.length === 0 && <p>Nothing that would help much in this weather. Try a colder or hotter day.</p>
      )}
    </section>
  );
}

function Effect({ advice }: { advice: Advice }) {
  const { savedPerMonth, fixedRooms, forComfort } = advice;
  return (
    <div className="effect">
      {fixedRooms.length > 0 ? (
        <span className="good">makes {fixedRooms.length === 1 ? fixedRooms[0] : `${fixedRooms.length} rooms`} comfortable</span>
      ) : (
        forComfort && <span className="good">more comfortable</span>
      )}
      {savedPerMonth >= 1 && <span className="good">saves {formatMoney(Math.round(savedPerMonth)).replace(".00", "")} a month</span>}
      {savedPerMonth <= -1 && <span className="muted">costs {formatMoney(Math.round(-savedPerMonth)).replace(".00", "")} more a month</span>}
    </div>
  );
}
