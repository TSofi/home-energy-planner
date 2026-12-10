import { useEffect, useReducer, useRef, useState } from "react";
import { exampleProject } from "../../domain/exampleHouse";
import { problemText } from "../../domain/problemText";
import type { Project } from "../../engine";
import { InvalidProjectError, type HouseRepository } from "../../storage/HouseRepository";
import { projectReducer, type ProjectAction } from "./projectReducer";

export type LoadState = "loading" | "ready";

function saveProblem(project: Project, error: unknown): string {
  if (error instanceof InvalidProjectError) {
    return `Your last changes are not saved yet. Please correct this first: ${problemText(project, error.errors[0])}.`;
  }
  const reason = error instanceof Error ? error.message : String(error);
  return `Could not save in this browser: ${reason}. Export your house as JSON to keep it.`;
}

/**
 * Holds the project in memory, loads it from the repository on start
 * (or the example house the first time) and saves it after every change.
 */
export function useProject(repository: HouseRepository) {
  const [project, dispatch] = useReducer(projectReducer, undefined, exampleProject);
  const [state, setState] = useState<LoadState>("loading");
  const [saveError, setSaveError] = useState<string | null>(null);
  const skipNextSave = useRef(true);

  useEffect(() => {
    let cancelled = false;
    repository.load().then((saved) => {
      if (cancelled) return;
      if (saved) {
        dispatch({ type: "replace", project: saved });
      } else {
        // First start: keep the example house and save it, so it survives a reload.
        skipNextSave.current = false;
      }
      setState("ready");
    });
    return () => {
      cancelled = true;
    };
  }, [repository]);

  useEffect(() => {
    if (state !== "ready") return;
    if (skipNextSave.current) {
      skipNextSave.current = false;
      return;
    }
    repository
      .save(project)
      .then(() => setSaveError(null))
      .catch((error: unknown) => setSaveError(saveProblem(project, error)));
  }, [project, state, repository]);

  return { project, dispatch: dispatch as (action: ProjectAction) => void, state, saveError };
}
