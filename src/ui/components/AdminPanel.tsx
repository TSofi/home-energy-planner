import { useState } from "react";
import { SCENARIOS, fillTestData, randomHouse, type Scenario } from "../../domain/testData";
import type { Project } from "../../engine";

/**
 * Shown with "npm run dev", or with ?admin in the address of a built app
 * (?admin=0 hides it). It only keeps the tools out of the way of normal users:
 * it is not a login, and there is nothing secret behind it.
 */
export function adminEnabled(): boolean {
  const flag = new URLSearchParams(window.location.search).get("admin");
  return flag === null ? import.meta.env.DEV : flag !== "0";
}

interface Props {
  project: Project;
  onReplace: (project: Project) => void;
  /** Shows a random house next to the houses of the user. */
  onRandom: (project: Project) => void;
}

export function AdminPanel({ project, onReplace, onRandom }: Props) {
  const [scenario, setScenario] = useState<Scenario>("winter");
  const [history, setHistory] = useState<Project[]>([]);
  const seed = () => 1 + Math.floor(Math.random() * 9999);
  const fill = () => {
    setHistory([...history, project]);
    onReplace(fillTestData(project, scenario, seed()));
  };

  return (
    <section className="admin" aria-label="Admin tools">
      <strong>Admin</strong>
      <label>
        Weather{" "}
        <select value={scenario} onChange={(e) => setScenario(e.target.value as Scenario)}>
          {SCENARIOS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="button secondary" onClick={fill}>
        Fill this house with test data
      </button>
      <button type="button" className="button secondary" onClick={() => onRandom(randomHouse(scenario, seed()))}>
        New random house
      </button>
      {history.length > 0 && (
        <button
          type="button"
          className="button secondary"
          onClick={() => {
            onReplace(history[history.length - 1]);
            setHistory(history.slice(0, -1));
          }}
        >
          Undo
        </button>
      )}
    </section>
  );
}
