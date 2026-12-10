import type { Project } from "../engine";
import { migrateProject } from "../domain/migrate";
import { validateProject } from "../domain/validate";
import { InvalidProjectError, type HouseRepository } from "./HouseRepository";

export const STORAGE_KEY = "home-energy-planner/project";
/** Added to the key for a copy of saved data that was converted or could not be read. */
export const BACKUP_SUFFIX = "/backup";

/** Minimal part of the Web Storage API we need, so tests can pass a fake. */
export type KeyValueStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function createLocalStorageRepository(storage: KeyValueStorage = window.localStorage, key = STORAGE_KEY): HouseRepository {
  /** The app saves over the old data soon after loading, so keep the original. */
  const keepBackup = (raw: string) => {
    try {
      storage.setItem(key + BACKUP_SUFFIX, raw);
    } catch (error) {
      console.warn("Could not keep a backup of the saved project:", error);
    }
  };

  return {
    async load() {
      const raw = storage.getItem(key);
      if (raw === null) return null;
      try {
        const data: unknown = JSON.parse(raw);
        const migrated = migrateProject(data);
        const result = validateProject(migrated);
        if (result.ok) {
          if (migrated !== data) keepBackup(raw);
          return result.project;
        }
        console.warn(`Saved project is invalid and was ignored (kept under "${key + BACKUP_SUFFIX}"):`, result.errors);
      } catch (error) {
        console.warn(`Saved project could not be read (kept under "${key + BACKUP_SUFFIX}"):`, error);
      }
      keepBackup(raw);
      return null;
    },
    async save(project: Project) {
      // Data that load() would reject must never replace the last good save.
      const result = validateProject(project);
      if (!result.ok) throw new InvalidProjectError(result.errors);
      storage.setItem(key, JSON.stringify(project));
    },
    async clear() {
      storage.removeItem(key);
    },
  };
}
