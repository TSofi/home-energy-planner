import { useState } from "react";
import { SEASONS, fillTestData, randomHouse, type Season } from "../../domain/testData";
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
}

export function AdminPanel({ project, onReplace }: Props) {
  const [season, setSeason] = useState<Season>("winter");
  const [history, setHistory] = useState<Project[]>([]);
  const apply = (make: (season: Season, seed: number) => Project) => {
    setHistory([...history, project]);
    onReplace(make(season, 1 + Math.floor(Math.random() * 9999)));
  };

  return (
    <section className="admin" aria-label="Admin tools">
      <strong>Admin</strong>
      <label>
        Season{" "}
        <select value={season} onChange={(e) => setSeason(e.target.value as Season)}>
          {SEASONS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="button secondary" onClick={() => apply((s, seed) => fillTestData(project, s, seed))}>
        Fill this house with test data
      </button>
      <button type="button" className="button secondary" onClick={() => apply(randomHouse)}>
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
