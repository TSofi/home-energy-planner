import type { Project } from "../engine";

/**
 * Where the project is kept. The UI only talks to this interface, so the
 * localStorage implementation can be swapped for a server/SQLite one later.
 * Methods are async for that reason, even though localStorage is not.
 */
export interface HouseRepository {
  /** The saved project, or null when nothing (valid) is saved yet. */
  load(): Promise<Project | null>;
  /** Rejects with InvalidProjectError when load() would not accept the project. */
  save(project: Project): Promise<void>;
  clear(): Promise<void>;
}

/** Thrown by save() when the project is unfinished, e.g. a room without a name. The last good save is kept. */
export class InvalidProjectError extends Error {
  constructor(readonly errors: string[]) {
    super(errors.join("; "));
    this.name = "InvalidProjectError";
  }
}
