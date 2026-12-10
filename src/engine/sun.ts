import { boxAreaM2, roomSurfaces } from "./geometry";
import { MINUTES_PER_DAY } from "./time";
import { COMPASS, type Climate, type Compass, type GlassType, type Room, type Season, type ShadeType, type PanelGroup, type Shadow, type SolarPanels } from "./types";

/**
 * Where the sun stands and how much heat it brings. Standard formulas for a
 * clear sky; cloudy hours keep only weak light from all directions.
 */

/** Geographic latitude used for the sun's path: Central Europe. */
export const LATITUDE_DEG = 50;
/** Angle of the sun to the equator: about January, end of March / September, and July. */
const DECLINATION_DEG: Record<Season, number> = { winter: -20, spring: 0, summer: 20 };
/** Clock time when the sun is highest; an hour later with summer time. */
const NOON_MINUTE: Record<Season, number> = { winter: 12 * 60, spring: 13 * 60, summer: 13 * 60 };

const RAD = Math.PI / 180;

export interface SunPosition {
  /** Height above the horizon in degrees; negative at night. */
  elevation: number;
  /** Direction in degrees: 0 north, 90 east, 180 south, 270 west. */
  azimuth: number;
}

export function sunPosition(season: Season, minute: number): SunPosition {
  const lat = LATITUDE_DEG * RAD;
  const dec = DECLINATION_DEG[season] * RAD;
  const hour = ((minute - NOON_MINUTE[season]) / 4) * RAD;
  const up = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(hour);
  const east = -Math.cos(dec) * Math.sin(hour);
  const north = Math.cos(lat) * Math.sin(dec) - Math.sin(lat) * Math.cos(dec) * Math.cos(hour);
  return { elevation: Math.asin(up) / RAD, azimuth: (Math.atan2(east, north) / RAD + 360) % 360 };
}

/** Hours between sunrise and sunset. */
export function daylightHours(season: Season): number {
  return (2 * Math.acos(-Math.tan(LATITUDE_DEG * RAD) * Math.tan(DECLINATION_DEG[season] * RAD))) / RAD / 15;
}

export interface SunMinute extends SunPosition {
  /** Direct sunlight on a surface facing the sun, W/m². */
  beam: number;
  /** Light from the whole sky on flat ground, W/m². */
  diffuse: number;
  /** Everything on flat ground, W/m². */
  horizontal: number;
}

/** Share of clear-sky light that comes through thick clouds. */
const OVERCAST_SHARE = 0.25;

/**
 * The sun for every minute. The sunshine hours are spread evenly over the day:
 * 8 of 16 possible hours means half of the direct sunlight all day long.
 */
export function sunDay(climate: Pick<Climate, "season" | "sunshineHours">): SunMinute[] {
  const sunny = Math.min(1, Math.max(0, climate.sunshineHours) / daylightHours(climate.season));
  return Array.from({ length: MINUTES_PER_DAY }, (_, minute) => {
    const position = sunPosition(climate.season, minute);
    const height = Math.sin(position.elevation * RAD);
    if (height <= 0) return { ...position, beam: 0, diffuse: 0, horizontal: 0 };
    // Meinel's clear-sky formula: the longer the way through the air, the weaker the sun.
    const airMass = 1 / (height + 0.50572 * (position.elevation + 6.07995) ** -1.6364);
    const clearBeam = 1353 * 0.7 ** (airMass ** 0.678);
    const clearDiffuse = 0.1 * clearBeam;
    const clearHorizontal = clearBeam * height + clearDiffuse;
    const beam = sunny * clearBeam;
    const diffuse = sunny * clearDiffuse + (1 - sunny) * OVERCAST_SHARE * clearHorizontal;
    return { ...position, beam, diffuse, horizontal: beam * height + diffuse };
  });
}

export const compassDegrees = (c: Compass): number => COMPASS.indexOf(c) * 45;

/** Direction a wall of a room faces, in degrees. */
export const wallAzimuth = (topFaces: Compass, wall: number): number => (compassDegrees(topFaces) + wall * 90) % 360;

/** Name of the direction a wall faces. `wall` counts quarter turns from the top wall. */
export const wallCompass = (topFaces: Compass, wall: number): Compass => COMPASS[(COMPASS.indexOf(topFaces) + wall * 2) % 8];

const GROUND_REFLECTION = 0.2;

/** Sunlight on 1 m² that faces `azimuth` and is tilted by `tiltDeg` (0 flat, 90 upright), W/m². */
export function onSurface(sun: SunMinute, azimuth: number, tiltDeg = 90): number {
  if (sun.horizontal <= 0) return 0;
  const [sinTilt, cosTilt] = [Math.sin(tiltDeg * RAD), Math.cos(tiltDeg * RAD)];
  const facing =
    Math.sin(sun.elevation * RAD) * cosTilt + Math.cos(sun.elevation * RAD) * sinTilt * Math.cos((sun.azimuth - azimuth) * RAD);
  return (
    sun.beam * Math.max(0, facing) + (sun.diffuse * (1 + cosTilt)) / 2 + (GROUND_REFLECTION * sun.horizontal * (1 - cosTilt)) / 2
  );
}

/** Sunlight on 1 m² of a wall. */
export const onWall = (sun: SunMinute, azimuth: number): number => onSurface(sun, azimuth);

/** What is left after cables, inverter and dust. */
const SOLAR_SYSTEM_YIELD = 0.86;
/** Panels give 0.4% less for every degree above 25 °C, and the sun makes them hotter than the air. */
const LOSS_PER_DEGREE = 0.004;
const HEATING_BY_SUN = 0.03;

/** Share of the direct sun that still comes through trees. */
const THROUGH_TREES = 0.2;
/** Trees and houses only hide the sun while it is lower than this. */
const SHADOW_HEIGHT_DEG = 45;

/** The light at a place where something stands in the way at some times. */
export function inShadow(sun: SunMinute, shadow: Shadow): SunMinute {
  if (shadow === "none" || sun.beam <= 0) return sun;
  const hidden = shadow === "most" || (sun.elevation < SHADOW_HEIGHT_DEG && (shadow === "morning") === sun.azimuth < 180);
  if (!hidden) return sun;
  const beam = sun.beam * THROUGH_TREES;
  return { ...sun, beam, horizontal: sun.horizontal - (sun.beam - beam) * Math.sin(sun.elevation * RAD) };
}

/** Electric power of one group of panels for every minute, in watts. `airC` is the outdoor temperature per minute. */
export function groupPower(group: Pick<PanelGroup, "peakKW" | "faces" | "tiltDeg" | "shadow">, day: SunMinute[], airC: ArrayLike<number>): number[] {
  const azimuth = compassDegrees(group.faces);
  return day.map((sun, minute) => {
    const light = onSurface(inShadow(sun, group.shadow), azimuth, group.tiltDeg);
    const panelC = airC[minute] + HEATING_BY_SUN * light;
    return group.peakKW * light * SOLAR_SYSTEM_YIELD * (1 - LOSS_PER_DEGREE * (panelC - 25));
  });
}

/** Electric power of all panels of the house for every minute, in watts. */
export function solarPower(panels: SolarPanels, day: SunMinute[], airC: ArrayLike<number>): number[] {
  const total = new Array<number>(day.length).fill(0);
  for (const group of panels.groups) {
    if (group.peakKW > 0) groupPower(group, day, airC).forEach((w, m) => (total[m] += w));
  }
  return total;
}

/** Heat through 1 m² of window per degree of difference (U-value, with frame), W/(m²·K). */
export const GLASS_U: Record<GlassType, number> = { single: 5, double_old: 2.8, double: 1.6, triple: 1.1 };
/** Share of the sun's heat that passes the glass. */
export const GLASS_SUN_SHARE: Record<GlassType, number> = { single: 0.85, double_old: 0.75, double: 0.62, triple: 0.5 };
/** Share of that heat that still gets in when the shade is closed. */
export const SHADE_SUN_SHARE: Record<ShadeType, number> = { none: 1, inside: 0.6, outside: 0.15 };
/** The rest of a window is frame. */
const GLASS_PART = 0.7;
/** Share of sunlight a wall or roof takes up, and the resistance of the air film outside, m²·K/W. */
const ABSORBED = 0.6;
const OUTER_FILM = 0.04;

export interface RoomSun {
  /** Heat through the windows with all shades open / closed, W per minute. */
  openW: number[];
  closedW: number[];
  /** Heat through walls and roof that the sun has warmed, W per minute. */
  shellW: number[];
}

/**
 * `solidLossWK[i]`: heat the solid part of each surface of the room passes on, in
 * W/K; `flatRoofLossWK`: the same for a flat roof above the room.
 */
export function sunOnRoom(room: Room, topFaces: Compass, day: SunMinute[], solidLossWK: number[], flatRoofLossWK: number): RoomSun {
  const top = compassDegrees(topFaces);
  const result: RoomSun = {
    openW: new Array<number>(day.length).fill(0),
    closedW: new Array<number>(day.length).fill(0),
    shellW: day.map((sun) => sun.horizontal * ABSORBED * OUTER_FILM * flatRoofLossWK),
  };
  for (const s of roomSurfaces(room)) {
    const wall = room.walls[s.index];
    if (!wall.outside) continue;
    const windowsM2 = wall.windows.reduce((sum, w) => sum + boxAreaM2(w), 0);
    const scale = windowsM2 > s.areaM2 ? s.areaM2 / windowsM2 : 1;
    for (const w of wall.windows) {
      const open = boxAreaM2(w) * scale * GLASS_PART * GLASS_SUN_SHARE[w.glass];
      const closed = open * SHADE_SUN_SHARE[w.shade];
      const azimuth = top + s.facing((w.fromLeftCm + w.widthCm / 2) / 100);
      day.forEach((sun, minute) => {
        const light = onSurface(sun, azimuth, s.tiltDeg);
        result.openW[minute] += light * open;
        result.closedW[minute] += light * closed;
      });
    }
    if (solidLossWK[s.index] <= 0) continue;
    for (const part of s.parts) {
      const share = (solidLossWK[s.index] * ABSORBED * OUTER_FILM * part.areaM2) / s.areaM2;
      day.forEach((sun, minute) => (result.shellW[minute] += onSurface(sun, top + part.facing, s.tiltDeg) * share));
    }
  }
  return result;
}

/** Shades are closed when it is hot outside or the room gets warmer than wanted. 0 = open, 1 = closed. */
export function shadeClosed(roomC: number, outsideC: number, targetC: number): number {
  const limit = (x: number) => Math.max(0, Math.min(1, x));
  return Math.max(limit(roomC - targetC), limit((outsideC - targetC + 2) / 2));
}
