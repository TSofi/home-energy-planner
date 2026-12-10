import type { Project } from "../engine";
import { validateProject } from "../domain/validate";
import type { HouseRepository } from "./HouseRepository";

export const STORAGE_KEY = "home-energy-planner/project";

/** Minimal part of the Web Storage API we need, so tests can pass a fake. */
export type KeyValueStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function createLocalStorageRepository(storage: KeyValueStorage = window.localStorage, key = STORAGE_KEY): HouseRepository {
  return {
    async load() {
      const raw = storage.getItem(key);
      if (raw === null) return null;
      try {
        const result = validateProject(JSON.parse(raw));
        if (result.ok) return result.project;
        console.warn("Saved project is invalid and was ignored:", result.errors);
      } catch (error) {
        console.warn("Saved project could not be read:", error);
      }
      return null;
    },
    async save(project: Project) {
      storage.setItem(key, JSON.stringify(project));
    },
    async clear() {
      storage.removeItem(key);
    },
  };
}
