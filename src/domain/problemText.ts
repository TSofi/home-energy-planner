import type { Project } from "../engine";

const FIELD_NAMES: Record<string, string> = {
  name: "the name",
  schedule: "an on-period",
  swimming: "a swimming time",
  warmFrom: "the warmest time",
  warmTo: "the warmest time",
  lengthM: "the length",
  widthM: "the width",
  ceilingHeightM: "the ceiling height",
};

/**
 * Turns a validation error such as "house.floors[0].rooms[1].name: must be ..."
 * into words: "Ground floor › Kitchen: the name must be ...".
 */
export function problemText(project: Project, error: string): string {
  const split = error.indexOf(": ");
  const path = error.slice(0, split);
  const message = error.slice(split + 2);
  const index = (list: string) => {
    const match = new RegExp(`${list}\\[(\\d+)\\]`).exec(path);
    return match ? Number(match[1]) : -1;
  };
  const floor = project.house.floors[index("floors")];
  const room = floor?.rooms[index("rooms")];
  const appliance = room?.appliances[index("appliances")] ?? project.house.garden[index("garden")];
  const place = [floor && (floor.name || "floor without a name"), room && (room.name || "room without a name"), appliance && (appliance.name || "appliance without a name")]
    .filter(Boolean)
    .join(" › ");
  const field = path.split(".").pop()!.replace(/\[\d+\]$/, "");
  return `${place ? `${place}: ` : ""}${FIELD_NAMES[field] ?? field} ${message}`;
}
