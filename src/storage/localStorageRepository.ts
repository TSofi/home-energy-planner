import type { Project } from "../engine";
import { migrateProject } from "../domain/migrate";
import { validateProject } from "../domain/validate";
import { InvalidProjectError, type HouseRepository, type SavedHouse } from "./HouseRepository";

/** The list of houses and which one is open. */
export const INDEX_KEY = "home-energy-planner/houses";
/** Each house has its own entry, so a problem with one never touches the others. */
export const houseKey = (id: string): string => `home-energy-planner/house/${id}`;
/** Added to the key for a copy of saved data that was converted from an older version. */
export const BACKUP_SUFFIX = "/backup";
/** Until version 5 of the data there was only one house. The entry is read once and then left alone. */
export const SINGLE_HOUSE_KEY = "home-energy-planner/project";

/** Minimal part of the Web Storage API we need, so tests can pass a fake. */
export type KeyValueStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

interface Index {
  currentId: string | null;
  houses: SavedHouse[];
}

export function createLocalStorageRepository(storage: KeyValueStorage = window.localStorage): HouseRepository {
  /** Converts and checks stored text. Null when it is not a house. */
  const read = (raw: string, where: string): { project: Project; converted: boolean } | null => {
    try {
      const data: unknown = JSON.parse(raw);
      const migrated = migrateProject(data);
      const result = validateProject(migrated);
      if (result.ok) return { project: result.project, converted: migrated !== data };
      console.warn(`The house saved under "${where}" is not valid and was left as it is:`, result.errors);
    } catch (error) {
      console.warn(`The house saved under "${where}" could not be read and was left as it is:`, error);
    }
    return null;
  };

  const writeIndex = (index: Index) => storage.setItem(INDEX_KEY, JSON.stringify(index));

  const readIndex = (): Index => {
    const raw = storage.getItem(INDEX_KEY);
    if (raw !== null) {
      try {
        const index = JSON.parse(raw) as Partial<Index>;
        if (Array.isArray(index.houses)) {
          const houses = index.houses.filter((h) => typeof h?.id === "string" && typeof h.name === "string");
          return { houses, currentId: index.currentId ?? null };
        }
      } catch (error) {
        console.warn("The list of houses could not be read:", error);
      }
    }
    // The first start with several houses: take over the only house of before.
    const old = storage.getItem(SINGLE_HOUSE_KEY);
    const found = old === null ? null : read(old, SINGLE_HOUSE_KEY);
    if (!found) return { houses: [], currentId: null };
    const { id, name } = found.project.house;
    storage.setItem(houseKey(id), JSON.stringify(found.project));
    const index: Index = { houses: [{ id, name }], currentId: id };
    writeIndex(index);
    return index;
  };

  return {
    async list() {
      return readIndex();
    },
    async load(id) {
      const key = houseKey(id);
      const raw = storage.getItem(key);
      const found = raw === null ? null : read(raw, key);
      if (!found) return null;
      if (found.converted) {
        try {
          // The app saves over the old data soon after loading, so keep the original.
          storage.setItem(key + BACKUP_SUFFIX, raw!);
        } catch (error) {
          console.warn("Could not keep a backup of the saved house:", error);
        }
      }
      return found.project;
    },
    async save(project) {
      // Data that load() would reject must never replace the last good save.
      const result = validateProject(project);
      if (!result.ok) throw new InvalidProjectError(result.errors);
      const { id, name } = project.house;
      storage.setItem(houseKey(id), JSON.stringify(project));
      const { houses } = readIndex();
      const known = houses.some((h) => h.id === id);
      writeIndex({ currentId: id, houses: known ? houses.map((h) => (h.id === id ? { id, name } : h)) : [...houses, { id, name }] });
    },
    async open(id) {
      writeIndex({ ...readIndex(), currentId: id });
    },
    async remove(id) {
      const index = readIndex();
      const houses = index.houses.filter((h) => h.id !== id);
      writeIndex({ houses, currentId: index.currentId === id ? (houses[0]?.id ?? null) : index.currentId });
      storage.removeItem(houseKey(id));
      storage.removeItem(houseKey(id) + BACKUP_SUFFIX);
    },
  };
}
