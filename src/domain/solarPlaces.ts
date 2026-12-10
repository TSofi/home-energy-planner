import {
  COMPASS,
  boxAreaM2,
  compassDegrees,
  hasSlopedRoof,
  onSurface,
  outdoorCurve,
  roomArea,
  roomSurfaces,
  solarPower,
  sunDay,
  wallCompass,
  type Climate,
  type Compass,
  type House,
  type SolarPanels,
  type SunMinute,
} from "../engine";

/** Finds out where solar panels give the most: direction, slope, and the places a house offers. */

export const SOLAR_GOALS = ["year", "winter", "summer", "today"] as const;
export type SolarGoal = (typeof SOLAR_GOALS)[number];

interface TypicalDay {
  light: SunMinute[];
  airC: number[];
  /** Days it stands for. */
  days: number;
}

const typical = (season: Climate["season"], sunshineHours: number, coldestC: number, warmestC: number, days: number): TypicalDay => ({
  light: sunDay({ season, sunshineHours }),
  airC: outdoorCurve({ season, sunshineHours, coldestC, warmestC, warmFrom: "13:00", warmTo: "16:00", groundC: 10 }),
  days,
});

/** Average days of Central Europe. */
const WINTER = typical("winter", 2, -1, 4, 91);
const SPRING = typical("spring", 5, 5, 14, 183);
const SUMMER = typical("summer", 8, 14, 25, 91);

export function goalDays(goal: SolarGoal, climate: Climate): TypicalDay[] {
  if (goal === "winter") return [WINTER];
  if (goal === "summer") return [SUMMER];
  if (goal === "today") return [{ light: sunDay(climate), airC: outdoorCurve(climate), days: 1 }];
  return [WINTER, SPRING, SUMMER];
}

/** Electricity of 1 kW of panels over all days of the goal, in kWh. */
export function yieldPerKW(faces: Compass, tiltDeg: number, days: TypicalDay[]): number {
  return days.reduce((sum, d) => sum + (d.days * solarPower({ peakKW: 1, faces, tiltDeg }, d.light, d.airC).reduce((a, b) => a + b, 0)) / 60_000, 0);
}

/** Only the light that falls on the panels; ten times faster, for trying many directions. */
const lightOn = (faces: Compass, tiltDeg: number, days: TypicalDay[]): number => {
  const azimuth = compassDegrees(faces);
  let sum = 0;
  for (const d of days) for (let m = 0; m < d.light.length; m += 10) if (d.light[m].horizontal > 0) sum += d.days * onSurface(d.light[m], azimuth, tiltDeg);
  return sum;
};

/** The best direction and slope when the panels can stand anywhere. */
export function bestDirection(goal: SolarGoal, climate: Climate): { faces: Compass; tiltDeg: number; kWhPerKW: number } {
  const days = goalDays(goal, climate);
  let best = { faces: "S" as Compass, tiltDeg: 35, light: -1 };
  for (const faces of COMPASS) {
    for (let tiltDeg = 0; tiltDeg <= 90; tiltDeg += 5) {
      const light = lightOn(faces, tiltDeg, days);
      if (light > best.light * 1.0001) best = { faces, tiltDeg, light };
    }
  }
  return { faces: best.faces, tiltDeg: best.tiltDeg, kWhPerKW: yieldPerKW(best.faces, best.tiltDeg, days) };
}

/** Roof area that 1 kW of panels covers, m². On a flat roof they need space between the rows. */
const M2_PER_KW = 5;
const M2_PER_KW_FLAT = 10;
/** Edges, chimney and roof windows leave about this much of a roof side. */
const USABLE = 0.75;

export interface SolarPlace {
  id: string;
  label: string;
  faces: Compass;
  tiltDeg: number;
  /** Power that fits there; null = only limited by the garden. */
  maxKW: number | null;
  kWhPerKW: number;
  /** Compared with the best direction and slope, 0-1. */
  share: number;
}

const COMPASS_WORDS: Record<Compass, string> = {
  N: "north",
  NE: "north-east",
  E: "east",
  SE: "south-east",
  S: "south",
  SW: "south-west",
  W: "west",
  NW: "north-west",
};

/** Slope of a roof the app knows nothing about. */
const USUAL_SLOPE = 35;

/** All places for panels at this house, the best first. */
export function solarPlaces(house: House, goal: SolarGoal, climate: Climate): SolarPlace[] {
  const days = goalDays(goal, climate);
  const best = bestDirection(goal, climate);
  const places: Omit<SolarPlace, "kWhPerKW" | "share">[] = [];
  const fits = (m2: number, perKW: number) => Math.round((m2 / perKW) * 10) / 10;

  const attics = house.floors.flatMap((f) => f.rooms).filter(hasSlopedRoof);
  const top = house.floors.filter((f) => f.rooms.length > 0 && f.level >= 0).sort((a, b) => b.level - a.level)[0];
  const topArea = top ? top.rooms.reduce((sum, r) => sum + roomArea(r), 0) : 0;

  if (attics.length > 0) {
    for (const side of [0, 2]) {
      const surfaces = attics.flatMap((room) =>
        roomSurfaces(room)
          .filter((s) => s.kind === "roof" && s.side === side)
          .map((s) => ({ s, free: s.areaM2 - room.walls[s.index].windows.reduce((sum, w) => sum + boxAreaM2(w), 0) })),
      );
      const faces = wallCompass(house.topFaces, side);
      places.push({
        id: `roof-${faces}`,
        label: `Your roof, side facing ${COMPASS_WORDS[faces]}`,
        faces,
        tiltDeg: Math.round(surfaces[0].s.tiltDeg),
        maxKW: fits(surfaces.reduce((sum, x) => sum + x.free, 0) * USABLE, M2_PER_KW),
      });
    }
  } else if (topArea > 0) {
    // The shape of the roof is not known: a sloped roof can face either pair of sides.
    const half = topArea / 2 / Math.cos((USUAL_SLOPE * Math.PI) / 180);
    for (const side of [0, 1, 2, 3]) {
      const faces = wallCompass(house.topFaces, side);
      places.push({ id: `roof-${faces}`, label: `Sloped roof, side facing ${COMPASS_WORDS[faces]}`, faces, tiltDeg: USUAL_SLOPE, maxKW: fits(half * USABLE, M2_PER_KW) });
    }
    places.push({ id: "flat", label: "Flat roof, on stands", faces: best.faces, tiltDeg: best.tiltDeg, maxKW: fits(topArea * USABLE, M2_PER_KW_FLAT) });
  }
  places.push({ id: "garden", label: "Garden, on stands", faces: best.faces, tiltDeg: best.tiltDeg, maxKW: null });
  const sunny = [0, 1, 2, 3].map((side) => wallCompass(house.topFaces, side)).sort((a, b) => lightOn(b, 90, days) - lightOn(a, 90, days))[0];
  places.push({ id: "wall", label: `Wall or balcony facing ${COMPASS_WORDS[sunny]}`, faces: sunny, tiltDeg: 90, maxKW: null });

  return places
    .map((p) => {
      const kWhPerKW = yieldPerKW(p.faces, p.tiltDeg, days);
      return { ...p, kWhPerKW, share: best.kWhPerKW > 0 ? Math.min(1, kWhPerKW / best.kWhPerKW) : 0 };
    })
    .sort((a, b) => b.share - a.share);
}

/** The best place on the roof for the whole year; used when the app suggests panels. */
export function bestRoofPlace(house: House, climate: Climate): SolarPlace {
  const places = solarPlaces(house, "year", climate);
  return places.find((p) => p.id.startsWith("roof")) ?? places[0];
}

/** How much of the possible electricity the panels give as they are now, 0-1, over the year. */
export function solarShare(solar: SolarPanels, climate: Climate): number {
  const best = bestDirection("year", climate);
  return Math.min(1, yieldPerKW(solar.faces, solar.tiltDeg, goalDays("year", climate)) / best.kWhPerKW);
}
