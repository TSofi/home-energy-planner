import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { exampleProject } from "../../domain/exampleHouse";
import { newProject } from "../../domain/factories";
import { newId } from "../../domain/ids";
import { problemText } from "../../domain/problemText";
import type { Project } from "../../engine";
import { InvalidProjectError, type HouseRepository, type SavedHouse } from "../../storage/HouseRepository";
import { projectReducer, type ProjectAction } from "./projectReducer";

function saveProblem(project: Project, error: unknown): string {
  if (error instanceof InvalidProjectError) {
    return `Your last changes are not saved yet. Please correct this first: ${problemText(project, error.errors[0])}.`;
  }
  const reason = error instanceof Error ? error.message : String(error);
  return `Could not save in this browser: ${reason}. Save your house as a file to keep it.`;
}

/** "House (2)" when there already is a "House". */
export function freeName(name: string, houses: readonly SavedHouse[]): string {
  const taken = new Set(houses.map((h) => h.name));
  if (!taken.has(name)) return name;
  let n = 2;
  while (taken.has(`${name} (${n})`)) n++;
  return `${name} (${n})`;
}

export interface Houses {
  /** The open house. */
  project: Project;
  dispatch: (action: ProjectAction) => void;
  /** All houses in this browser, in the order they were made. */
  houses: SavedHouse[];
  /** Opens another house; the one before stays saved. */
  openHouse: (id: string) => Promise<boolean>;
  /** Adds a house next to the others and opens it. `idPrefix` marks houses made for testing. */
  addHouse: (project: Project, idPrefix?: string) => void;
  /** Deletes a house for good. */
  removeHouse: (id: string) => Promise<void>;
  ready: boolean;
  saveError: string | null;
}

/** Holds the open house in memory and saves it after every change, next to all the others. */
export function useHouses(repository: HouseRepository): Houses {
  const [project, dispatch] = useReducer(projectReducer, undefined, exampleProject);
  const [houses, setHouses] = useState<SavedHouse[]>([]);
  const [ready, setReady] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  /** The project as it is in the repository; it does not have to be saved again. */
  const saved = useRef<Project | null>(null);

  const show = useCallback((next: Project, isSaved: boolean) => {
    saved.current = isSaved ? next : null;
    setSaveError(null);
    dispatch({ type: "replace", project: next });
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { houses: list, currentId } = await repository.list();
      // The house that was open last; if it cannot be read, the first one that can.
      const order = [...list].sort((a, b) => Number(b.id === currentId) - Number(a.id === currentId));
      let found: Project | null = null;
      for (const h of order) {
        found = await repository.load(h.id);
        if (found) break;
      }
      if (cancelled) return;
      setHouses(list);
      // Nothing there yet: start with the example, which is saved like any other house.
      show(found ?? withNewId(exampleProject()), found !== null);
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [repository, show]);

  useEffect(() => {
    if (!ready || saved.current === project) return;
    repository
      .save(project)
      .then(async () => {
        saved.current = project;
        setSaveError(null);
        setHouses((await repository.list()).houses);
      })
      .catch((error: unknown) => setSaveError(saveProblem(project, error)));
  }, [project, ready, repository]);

  return {
    project,
    dispatch: dispatch as (action: ProjectAction) => void,
    houses,
    ready,
    saveError,
    async openHouse(id) {
      const next = await repository.load(id);
      if (!next) return false;
      await repository.open(id);
      show(next, true);
      return true;
    },
    addHouse(next, idPrefix) {
      const fresh = withNewId(next, idPrefix);
      show({ ...fresh, house: { ...fresh.house, name: freeName(fresh.house.name, houses) } }, false);
    },
    async removeHouse(id) {
      await repository.remove(id);
      const { houses: left } = await repository.list();
      setHouses(left);
      if (id !== project.house.id) return;
      for (const h of left) {
        const next = await repository.load(h.id);
        if (next) {
          await repository.open(h.id);
          return show(next, true);
        }
      }
      show(newProject(), false);
    },
  };
}

const withNewId = (project: Project, prefix = ""): Project => ({ ...project, house: { ...project.house, id: prefix + newId() } });
