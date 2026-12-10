import {
  COMPASS,
  boxAreaM2,
  compassDegrees,
  groupPower,
  hasSlopedRoof,
  onSurface,
  outdoorCurve,
  roomArea,
  roomSurfaces,
  sunDay,
  wallCompass,
  type Climate,
  type Compass,
  type House,
  type PanelGroup,
  type PanelPlace,
  type SolarPanels,
  type SunMinute,
} from "../engine";
import { newPanelGroup } from "./defaults";
import { COMPASS_LABELS } from "./labels";

/** Finds out where solar panels give the most, from the places a house has and the shadow there. */

interface TypicalDay {
  light: SunMinute[];
  airC: number[];
  /** Days of the year it stands for. */
  days: number;
}

const typical = (season: Climate["season"], sunshineHours: number, coldestC: number, warmestC: number, days: number): TypicalDay => ({
  light: sunDay({ season, sunshineHours }),
  airC: outdoorCurve({ season, sunshineHours, coldestC, warmestC, warmFrom: "13:00", warmTo: "16:00", groundC: 10 }),
  days,
});

/** Average days of Central Europe; together one year. */
const YEAR: TypicalDay[] = [typical("winter", 2, -1, 4, 91), typical("spring", 5, 5, 14, 183), typical("summer", 8, 14, 25, 91)];

type Position = Pick<PanelGroup, "faces" | "tiltDeg" | "shadow">;

/** Electricity of 1 kW of panels in a year, in kWh. */
export function yearPerKW({ faces, tiltDeg, shadow }: Position): number {
  return YEAR.reduce((sum, d) => sum + (d.days * groupPower({ peakKW: 1, faces, tiltDeg, shadow }, d.light, d.airC).reduce((a, b) => a + b, 0)) / 60_000, 0);
}

/** Only the light that falls on the panels; much faster, for trying many directions. */
const lightOn = (faces: Compass, tiltDeg: number): number => {
  const azimuth = compassDegrees(faces);
  let sum = 0;
  for (const d of YEAR) for (let m = 0; m < d.light.length; m += 10) if (d.light[m].horizontal > 0) sum += d.days * onSurface(d.light[m], azimuth, tiltDeg);
  return sum;
};

/** The best direction and slope when panels can stand anywhere without shadow. It is the same for every house. */
export const BEST: { faces: Compass; tiltDeg: number; kWhPerKW: number } = (() => {
  let best = { faces: "S" as Compass, tiltDeg: 35, light: -1 };
  for (const faces of COMPASS) {
    for (let tiltDeg = 0; tiltDeg <= 90; tiltDeg += 5) {
      const light = lightOn(faces, tiltDeg);
      if (light > best.light * 1.0001) best = { faces, tiltDeg, light };
    }
  }
  return { faces: best.faces, tiltDeg: best.tiltDeg, kWhPerKW: yearPerKW({ ...best, shadow: "none" }) };
})();

/** What a place gives compared with the best one, 0-1. */
export const placeShare = (position: Position): number => Math.min(1, yearPerKW(position) / BEST.kWhPerKW);

export type PlaceRating = "very good" | "good" | "weak" | "not worth it";
export const ratingOf = (share: number): PlaceRating => (share >= 0.9 ? "very good" : share >= 0.72 ? "good" : share >= 0.5 ? "weak" : "not worth it");

// ---------------------------------------------------------------------------
// Space
// ---------------------------------------------------------------------------

/** Area that 1 kW of panels needs, m². On stands they need space between the rows. */
const M2_PER_KW = 5;
const M2_PER_KW_STANDS = 10;
const onStands = (place: PanelPlace): boolean => place === "flat" || place === "garden";

/** Power that fits at a place, in kW; null when its size is not known. */
export const spaceKW = (group: Pick<PanelGroup, "place" | "areaM2">): number | null =>
  group.areaM2 === null ? null : Math.floor((group.areaM2 / (onStands(group.place) ? M2_PER_KW_STANDS : M2_PER_KW)) * 10 + 1e-6) / 10;

/** Puts the wanted power on the places, the best first. Places that are not worth it stay empty. */
export function distribute(groups: PanelGroup[], totalKW: number): PanelGroup[] {
  let left = totalKW;
  const power = new Map<string, number>();
  for (const { group, share } of groups.map((group) => ({ group, share: placeShare(group) })).sort((a, b) => b.share - a.share)) {
    const kW = ratingOf(share) === "not worth it" ? 0 : Math.round(Math.min(left, spaceKW(group) ?? left) * 10) / 10;
    power.set(group.id, kW);
    left -= kW;
  }
  return groups.map((g) => ({ ...g, peakKW: power.get(g.id)! }));
}

export const totalKW = (solar: Pick<SolarPanels, "groups">): number => Math.round(solar.groups.reduce((sum, g) => sum + g.peakKW, 0) * 10) / 10;

/** How good the places with panels are on average, 0-1. */
export function solarShare(solar: Pick<SolarPanels, "groups">): number {
  const total = solar.groups.reduce((sum, g) => sum + g.peakKW, 0);
  return total > 0 ? solar.groups.reduce((sum, g) => sum + g.peakKW * placeShare(g), 0) / total : 0;
}

// ---------------------------------------------------------------------------
// Places of a house
// ---------------------------------------------------------------------------

/** What the user says about the shape of the roof. */
export const ROOF_KINDS = ["two", "four", "flat", "none"] as const;
export type RoofKind = (typeof ROOF_KINDS)[number];
export const ROOF_LABELS: Record<RoofKind, string> = { two: "Two sloped sides", four: "Four sloped sides", flat: "Flat roof", none: "No panels on the roof" };

export const roomsUnderRoof = (house: House) => house.floors.flatMap((f) => f.rooms).filter(hasSlopedRoof);

const lower = (c: Compass) => COMPASS_LABELS[c].toLowerCase();
const turned = (c: Compass, steps: number): Compass => COMPASS[(COMPASS.indexOf(c) + steps + 8) % 8];

/** The directions a roof can have. The first side says it all: the others are opposite or at right angles. */
export const roofDirections = (kind: RoofKind): Compass[] => (kind === "two" ? ["N", "NE", "E", "SE"] : kind === "four" ? ["N", "NE"] : []);
const sidesOf = (kind: RoofKind, first: Compass): Compass[] => (kind === "two" ? [0, 4] : [0, 2, 4, 6]).map((steps) => turned(first, steps));
/** "North and south" */
export const directionText = (kind: RoofKind, first: Compass): string => {
  const [one, ...rest] = sidesOf(kind, first);
  return `${COMPASS_LABELS[one]}${rest.slice(0, -1).map((c) => `, ${lower(c)}`).join("")} and ${lower(rest[rest.length - 1])}`;
};

/** The direction that belongs to some sides of a roof, or null. */
export const directionOf = (kind: RoofKind, faces: Compass[]): Compass | null =>
  faces.length === 0 ? null : (roofDirections(kind).find((first) => faces.every((f) => sidesOf(kind, first).includes(f))) ?? null);

/** How the house has to be turned so that its rooms under the roof fit to a roof with two sides; the shorter way. */
export function houseTurnedFor(house: House, first: Compass): Compass {
  const steps = (COMPASS.indexOf(first) - COMPASS.indexOf(house.topFaces) + 8) % 4;
  return turned(house.topFaces, steps > 2 ? steps - 4 : steps);
}

/** Edges, chimney and roof windows leave about this much of a roof. */
const USABLE = 0.75;
const USUAL_SLOPE = 35;
const m2 = (area: number) => Math.round(area * USABLE);

/** Area of the top floor, which is about what the roof covers. */
function topFloorArea(house: House): number {
  const top = house.floors.filter((f) => f.rooms.length > 0 && f.level >= 0).sort((a, b) => b.level - a.level)[0];
  return top ? top.rooms.reduce((sum, r) => sum + roomArea(r), 0) : 0;
}

/** The roof sides of a house as places for panels, still empty. `first`: one of roofDirections(kind). */
export function roofPlaces(house: House, kind: RoofKind, first: Compass): PanelGroup[] {
  const place = (faces: Compass, areaM2: number, tiltDeg = USUAL_SLOPE): PanelGroup =>
    newPanelGroup({ place: "roof", name: `Roof, ${lower(faces)} side`, peakKW: 0, faces, tiltDeg, areaM2: m2(areaM2) });
  const area = topFloorArea(house);
  if (kind === "none") return [];
  if (kind === "flat") return [newPanelGroup({ place: "flat", name: "Flat roof", peakKW: 0, faces: BEST.faces, tiltDeg: BEST.tiltDeg, areaM2: m2(area) })];

  const sides = sidesOf(kind, first);
  const attics = roomsUnderRoof(house);
  if (kind === "four" || attics.length === 0) return sides.map((faces) => place(faces, area / Math.cos((USUAL_SLOPE * Math.PI) / 180) / sides.length));
  // The rooms under the roof say how big and steep it is. Their upper side looks like the top wall, or nearest to it.
  const top = houseTurnedFor(house, first);
  return sides.map((faces) => {
    const parts = attics.flatMap((room) => roomSurfaces(room).filter((s) => s.kind === "roof" && wallCompass(top, s.side) === faces).map((s) => ({ s, room })));
    const free = parts.reduce((sum, { s, room }) => sum + s.areaM2 - room.walls[s.index].windows.reduce((all, w) => all + boxAreaM2(w), 0), 0);
    return place(faces, free, Math.round(parts[0]?.s.tiltDeg ?? USUAL_SLOPE));
  });
}

/** A place besides the roof, still empty. */
export function extraPlace(house: House, place: "garage" | "garden" | "wall" | "other"): PanelGroup {
  const side = [0, 1, 2, 3].sort((a, b) => lightOn(wallCompass(house.topFaces, b), 90) - lightOn(wallCompass(house.topFaces, a), 90))[0];
  const sunny = wallCompass(house.topFaces, side);
  switch (place) {
    case "garage":
      return newPanelGroup({ place, name: "Roof of the garage", peakKW: 0, faces: sunny, tiltDeg: 15, areaM2: 18 });
    case "garden":
      return newPanelGroup({ place, name: "Garden", peakKW: 0, faces: BEST.faces, tiltDeg: BEST.tiltDeg, areaM2: 20 });
    case "wall":
      return newPanelGroup({ place, name: `Wall or balcony, ${lower(sunny)} side`, peakKW: 0, faces: sunny, tiltDeg: 90, areaM2: 5, shadow: house.shadow[side].when });
    case "other":
      return newPanelGroup({ place, name: "Another place", peakKW: 0, areaM2: 20 });
  }
}

/** The best roof side of a house that stands as it is drawn, when nobody has said anything about the roof yet. */
export function bestRoofPlace(house: House): PanelGroup {
  const along = (side: number) => roofPlaces(house, "two", directionOf("two", [wallCompass(house.topFaces, side)])!);
  const places = roomsUnderRoof(house).length > 0 ? along(0) : [...along(0), ...along(1)];
  return places.sort((a, b) => placeShare(b) - placeShare(a))[0];
}
