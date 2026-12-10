import type { Project } from "../engine";
import { migrateProject } from "../domain/migrate";
import { validateProject, type ValidationResult } from "../domain/validate";

/** The project as pretty-printed JSON, ready to save as a file. */
export function projectToJson(project: Project): string {
  return JSON.stringify(project, null, 2);
}

/** Parses and validates the text of an imported file. Files from older versions are converted. */
export function projectFromJson(text: string): ValidationResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, errors: ["the file is not valid JSON"] };
  }
  return validateProject(migrateProject(data));
}

/** A file name such as "example-family-house.json". */
export function exportFileName(project: Project): string {
  const slug = project.house.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${slug || "house"}.json`;
}
