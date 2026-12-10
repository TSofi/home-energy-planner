import { useRef, useState } from "react";
import { exampleProject } from "../domain/exampleHouse";
import { newProject } from "../domain/factories";
import { glampingSite } from "../domain/testData";
import type { HouseRepository } from "../storage/HouseRepository";
import { exportFileName, projectFromJson, projectToJson } from "../storage/jsonTransfer";
import { AdminPanel, adminEnabled } from "./components/AdminPanel";
import { HouseEditorPage } from "./pages/HouseEditorPage";
import { ResultsPage } from "./pages/ResultsPage";
import { RoomPage } from "./pages/RoomPage";
import { TariffPage } from "./pages/TariffPage";
import { useProject } from "./state/useProject";

const TABS = [
  { id: "house", label: "House" },
  { id: "room", label: "Room view" },
  { id: "tariff", label: "Tariff" },
  { id: "results", label: "Results" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export function App({ repository }: { repository: HouseRepository }) {
  const { project, dispatch, state, saveError } = useProject(repository);
  const [tab, setTab] = useState<TabId>("house");
  const [roomId, setRoomId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: "info" | "error"; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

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
      dispatch({ type: "replace", project: result.project });
      setMessage({ kind: "info", text: `Imported "${result.project.house.name}".` });
    } else {
      const shown = result.errors.slice(0, 5).join("; ");
      const more = result.errors.length > 5 ? ` (and ${result.errors.length - 5} more)` : "";
      setMessage({ kind: "error", text: `Could not import ${file.name}: ${shown}${more}` });
    }
  };

  const replaceWith = (next: typeof project, what: string) => {
    if (window.confirm(`Replace the current house with ${what}? Export it first if you want to keep it.`)) {
      dispatch({ type: "replace", project: next });
      setMessage({ kind: "info", text: `Loaded ${what}.` });
    }
  };

  if (state === "loading") return <p className="loading">Loading…</p>;

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <h1>Home Energy Planner</h1>
          <span className="muted">{project.house.name}</span>
        </div>
        <nav className="tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className="tab" onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
        <div className="file-actions">
          <button type="button" className="button secondary" onClick={exportJson}>
            Export JSON
          </button>
          <button type="button" className="button secondary" onClick={() => fileInput.current?.click()}>
            Import JSON
          </button>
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
          <details className="menu" onClick={(e) => (e.target as Element).closest(".menu-items") && e.currentTarget.removeAttribute("open")}>
            <summary className="button secondary">More</summary>
            <div className="menu-items">
              <button type="button" onClick={() => replaceWith(exampleProject(), "the example house")}>
                Load example house
              </button>
              <button type="button" onClick={() => replaceWith(glampingSite(), "the glamping example")}>
                Load glamping example (no electricity)
              </button>
              <button type="button" onClick={() => replaceWith(newProject(), "an empty house")}>
                Start an empty house
              </button>
            </div>
          </details>
        </div>
      </header>

      {message && (
        <div className={`banner ${message.kind}`} role="status">
          <span>{message.text}</span>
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

      {adminEnabled() && <AdminPanel project={project} onReplace={(next) => dispatch({ type: "replace", project: next })} />}

      <main>
        {tab === "house" && (
          <HouseEditorPage
            project={project}
            dispatch={dispatch}
            onOpenRoom={(id) => {
              setRoomId(id);
              setTab("room");
              window.scrollTo(0, 0);
            }}
          />
        )}
        {tab === "room" && <RoomPage project={project} dispatch={dispatch} roomId={roomId} onRoom={setRoomId} />}
        {tab === "tariff" && <TariffPage project={project} dispatch={dispatch} />}
        {tab === "results" && <ResultsPage project={project} dispatch={dispatch} />}
      </main>

      <footer className="app-footer muted small">Saved automatically in this browser.</footer>
    </div>
  );
}
