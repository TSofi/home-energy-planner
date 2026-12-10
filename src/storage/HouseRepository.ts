import type { Project } from "../engine";

export interface SavedHouse {
  id: string;
  name: string;
}

/**
 * Where the houses are kept. The UI only talks to this interface, so the
 * localStorage implementation can be swapped for a server/SQLite one later.
 * Methods are async for that reason, even though localStorage is not.
 */
export interface HouseRepository {
  /** All saved houses, and the one that was open last. */
  list(): Promise<{ houses: SavedHouse[]; currentId: string | null }>;
  /** A house by its id (project.house.id), or null when it is not there or cannot be read. */
  load(id: string): Promise<Project | null>;
  /**
   * Saves the house under its own id and remembers it as the open one. Rejects
   * with InvalidProjectError when load() would not accept the project.
   */
  save(project: Project): Promise<void>;
  /** Remembers which house is open. */
  open(id: string): Promise<void>;
  remove(id: string): Promise<void>;
}

/** Thrown by save() when the project is unfinished, e.g. a room without a name. The last good save is kept. */
export class InvalidProjectError extends Error {
  constructor(readonly errors: string[]) {
    super(errors.join("; "));
    this.name = "InvalidProjectError";
  }
}
