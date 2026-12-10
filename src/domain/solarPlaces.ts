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

/** What the user says about the roof. `known` = the house has rooms under a sloped roof, so the app knows it. */
export const ROOF_KINDS = ["known", "sidesA", "sidesB", "four", "flat", "none"] as const;
export type RoofKind = (typeof ROOF_KINDS)[number];

export const isRoofKnown = (house: House): boolean => house.floors.some((f) => f.rooms.some(hasSlopedRoof));

const lower = (c: Compass) => COMPASS_LABELS[c].toLowerCase();

/** The question about the roof, with the directions of this house. */
export function roofKindLabels(house: House): Partial<Record<RoofKind, string>> {
  const side = (i: number) => lower(wallCompass(house.topFaces, i));
  const rest = { flat: "Flat", none: "No panels on the roof" };
  if (isRoofKnown(house)) return { known: "Sloped, as in your rooms under the roof", ...rest };
  return {
    sidesA: `Sloped, two sides: ${side(0)} and ${side(2)}`,
    sidesB: `Sloped, two sides: ${side(1)} and ${side(3)}`,
    four: "Sloped, four sides",
    ...rest,
  };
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

/** The roof sides of a house as places for panels, still empty. */
export function roofPlaces(house: House, kind: RoofKind): PanelGroup[] {
  const place = (side: number, areaM2: number, tiltDeg: number): PanelGroup => {
    const faces = wallCompass(house.topFaces, side);
    return newPanelGroup({ place: "roof", name: `Roof, ${lower(faces)} side`, peakKW: 0, faces, tiltDeg, areaM2: m2(areaM2) });
  };
  const area = topFloorArea(house);
  const sloped = area / Math.cos((USUAL_SLOPE * Math.PI) / 180);
  switch (kind) {
    case "known": {
      const attics = house.floors.flatMap((f) => f.rooms).filter(hasSlopedRoof);
      return [0, 2].map((side) => {
        const sides = attics.flatMap((room) => roomSurfaces(room).filter((s) => s.kind === "roof" && s.side === side).map((s) => ({ s, room })));
        const free = sides.reduce((sum, { s, room }) => sum + s.areaM2 - room.walls[s.index].windows.reduce((all, w) => all + boxAreaM2(w), 0), 0);
        return place(side, free, Math.round(sides[0]?.s.tiltDeg ?? USUAL_SLOPE));
      });
    }
    case "sidesA":
      return [0, 2].map((side) => place(side, sloped / 2, USUAL_SLOPE));
    case "sidesB":
      return [1, 3].map((side) => place(side, sloped / 2, USUAL_SLOPE));
    case "four":
      return [0, 1, 2, 3].map((side) => place(side, sloped / 4, USUAL_SLOPE));
    case "flat":
      return [newPanelGroup({ place: "flat", name: "Flat roof", peakKW: 0, faces: BEST.faces, tiltDeg: BEST.tiltDeg, areaM2: m2(area) })];
    case "none":
      return [];
  }
}

/** A place besides the roof, still empty. */
export function extraPlace(house: House, place: "garage" | "garden" | "wall" | "other"): PanelGroup {
  const sunny = [0, 1, 2, 3].map((side) => wallCompass(house.topFaces, side)).sort((a, b) => lightOn(b, 90) - lightOn(a, 90))[0];
  switch (place) {
    case "garage":
      return newPanelGroup({ place, name: "Roof of the garage", peakKW: 0, faces: sunny, tiltDeg: 15, areaM2: 18 });
    case "garden":
      return newPanelGroup({ place, name: "Garden", peakKW: 0, faces: BEST.faces, tiltDeg: BEST.tiltDeg, areaM2: 20 });
    case "wall":
      return newPanelGroup({ place, name: `Wall or balcony, ${lower(sunny)} side`, peakKW: 0, faces: sunny, tiltDeg: 90, areaM2: 5 });
    case "other":
      return newPanelGroup({ place, name: "Another place", peakKW: 0, areaM2: 20 });
  }
}

/** The best roof side when nobody has said anything about the roof yet. */
export function bestRoofPlace(house: House): PanelGroup {
  const places = isRoofKnown(house) ? roofPlaces(house, "known") : [...roofPlaces(house, "sidesA"), ...roofPlaces(house, "sidesB")];
  return places.sort((a, b) => placeShare(b) - placeShare(a))[0];
}
