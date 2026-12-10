import { useRef, useState } from "react";
import type { Project, Season } from "../engine";
import type { HouseRepository } from "../storage/HouseRepository";
import { exportFileName, projectFromJson, projectToJson } from "../storage/jsonTransfer";
import { AdminPanel, adminEnabled } from "./components/AdminPanel";
import { HouseMenu } from "./components/HouseMenu";
import { Menu } from "./components/Menu";
import { SeasonBar, SeasonDialog, type SeasonQuestion } from "./components/SeasonBar";
import { HouseEditorPage } from "./pages/HouseEditorPage";
import { ResultsPage } from "./pages/ResultsPage";
import { RoomPage } from "./pages/RoomPage";
import { TariffPage } from "./pages/TariffPage";
import { useSimulation } from "./simulation/useSimulation";
import { useHouses } from "./state/useHouses";

const TABS = [
  { id: "house", label: "House" },
  { id: "room", label: "Room view" },
  { id: "tariff", label: "Tariff" },
  { id: "results", label: "Results" },
] as const;

/** Ids of houses that the admin tools made start with this. */
const TEST_HOUSE = "test-";

type TabId = (typeof TABS)[number]["id"];

export function App({ repository }: { repository: HouseRepository }) {
  const houses = useHouses(repository);
  const { project, dispatch, ready, saveError } = houses;
  const [tab, setTab] = useState<TabId>("house");
  const [roomId, setRoomId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: "info" | "error"; text: string; undo?: Project } | null>(null);
  const background = useSimulation(ready ? project : null);
  // After a change of house the numbers of the one before must not be shown.
  const simulation = background.simulation?.project.house.id === project.house.id ? background.simulation : null;
  const { pending } = background;
  const [seasonQuestion, setSeasonQuestion] = useState<SeasonQuestion | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  /** Rooms, messages and undo belong to the house that was open before. */
  const switched = () => {
    setRoomId(null);
    setMessage(null);
  };

  const exportJson = () => {
    const blob = new Blob([projectToJson(project)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = exportFileName(project);
    link.click();
    URL.revokeObjectURL(url);
  };

  const importJson = async (file: File) => {
    const result = projectFromJson(await file.text());
    if (result.ok) {
      houses.addHouse(result.project);
      switched();
      setMessage({ kind: "info", text: `Opened "${result.project.house.name}" as a new house. Your other houses stay saved.` });
    } else {
      const shown = result.errors.slice(0, 5).join("; ");
      const more = result.errors.length > 5 ? ` (and ${result.errors.length - 5} more)` : "";
      setMessage({ kind: "error", text: `Could not import ${file.name}: ${shown}${more}` });
    }
  };

  /** Shows another season; the first time the user is asked what changes. */
  const showSeason = (season: Season) =>
    project.seasons[season] ? dispatch({ type: "setSeason", season }) : setSeasonQuestion({ season });

  /** Makes a suggested change; the message offers to take it back. */
  const tryChange = (next: Project, what: string) => {
    setMessage({ kind: "info", text: `Changed: ${what}.`, undo: project });
    dispatch({ type: "replace", project: next });
  };

  /** Random houses share one place in the list and never replace a house of the user. */
  const showRandom = (next: Project) => {
    const { id } = project.house;
    if (id.startsWith(TEST_HOUSE)) dispatch({ type: "replace", project: { ...next, house: { ...next.house, id } } });
    else houses.addHouse(next, TEST_HOUSE);
    setRoomId(null);
  };

  if (!ready) return <p className="loading">Loading…</p>;

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <h1>Home Energy Planner</h1>
          <HouseMenu state={houses} onSwitch={switched} onMessage={(text, kind = "info") => setMessage({ kind, text })} />
        </div>
        <nav className="tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className="tab" onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
        <div className="file-actions">
          <Menu label="File">
            <button type="button" onClick={exportJson}>
              Save this house as a file
            </button>
            <button type="button" onClick={() => fileInput.current?.click()}>
              Open a house from a file
            </button>
          </Menu>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void importJson(file);
              e.target.value = "";
            }}
          />
        </div>
      </header>

      {message && (
        <div className={`banner ${message.kind}`} role="status">
          <span>
            {message.text}{" "}
            {message.undo && (
              <button
                type="button"
                className="button secondary small-button"
                onClick={() => {
                  dispatch({ type: "replace", project: message.undo! });
                  setMessage(null);
                }}
              >
                Undo
              </button>
            )}
          </span>
          <button type="button" className="icon-button" aria-label="Close message" onClick={() => setMessage(null)}>
            ×
          </button>
        </div>
      )}
      {saveError && (
        <div className="banner error" role="alert">
          {saveError}
        </div>
      )}

      <SeasonBar project={project} dispatch={dispatch} onAsk={setSeasonQuestion} />
      {seasonQuestion && <SeasonDialog project={project} question={seasonQuestion} dispatch={dispatch} onClose={() => setSeasonQuestion(null)} />}

      {adminEnabled() && (
        <AdminPanel key={project.house.id} project={project} onReplace={(next) => dispatch({ type: "replace", project: next })} onRandom={showRandom} />
      )}

      <main>
        {tab === "house" && (
          <HouseEditorPage
            project={project}
            dispatch={dispatch}
            onSeason={setSeasonQuestion}
            onPrices={() => {
              setTab("tariff");
              window.scrollTo(0, 0);
            }}
            onOpenRoom={(id) => {
              setRoomId(id);
              setTab("room");
              window.scrollTo(0, 0);
            }}
          />
        )}
        {tab === "room" && <RoomPage project={project} dispatch={dispatch} simulation={simulation} pending={pending} roomId={roomId} onRoom={setRoomId} />}
        {tab === "tariff" && <TariffPage project={project} simulation={simulation} dispatch={dispatch} />}
        {tab === "results" &&
          (simulation ? (
            <ResultsPage simulation={simulation} pending={pending} dispatch={dispatch} onTry={tryChange} onSeason={showSeason} />
          ) : (
            <p className="card calculating" role="status">
              Calculating your house…
            </p>
          ))}
      </main>

      <footer className="app-footer muted small">All houses are saved automatically in this browser.</footer>
    </div>
  );
}
