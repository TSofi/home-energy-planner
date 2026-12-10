import type { Project } from "../engine";

/**
 * Where the project is kept. The UI only talks to this interface, so the
 * localStorage implementation can be swapped for a server/SQLite one later.
 * Methods are async for that reason, even though localStorage is not.
 */
export interface HouseRepository {
  /** The saved project, or null when nothing (valid) is saved yet. */
  load(): Promise<Project | null>;
  save(project: Project): Promise<void>;
  clear(): Promise<void>;
}
