import type { Compass, DoorKind, GlassType, InsulationLevel, Season, ShadeType, Shadow, ShadowMaker } from "../engine";

/** Names of the choices, as they are shown to the user. */

export const INSULATION_LABELS: Record<InsulationLevel, string> = { none: "None (tent)", low: "Low", medium: "Medium", high: "High" };

export const COMPASS_LABELS: Record<Compass, string> = {
  N: "North",
  NE: "North-east",
  E: "East",
  SE: "South-east",
  S: "South",
  SW: "South-west",
  W: "West",
  NW: "North-west",
};

export const SHADOW_LABELS: Record<Shadow, string> = {
  none: "Never",
  morning: "In the morning",
  afternoon: "In the afternoon and evening",
  most: "Most of the day",
};

export const MAKER_LABELS: Record<ShadowMaker, string> = {
  leafy: "Oak, maple, apple: lose their leaves",
  light: "Birch, willow: only a light shadow",
  evergreen: "Fir, pine, hedge: green all year",
  building: "House or other building",
};

export const SEASON_LABELS: Record<Season, string> = { winter: "Winter", spring: "Spring or autumn", summer: "Summer" };

export const GLASS_LABELS: Record<GlassType, string> = {
  single: "Single glass",
  double_old: "Old double glass",
  double: "Double glass",
  triple: "Triple glass",
};

export const SHADE_LABELS: Record<ShadeType, string> = {
  none: "None",
  inside: "Curtains or blinds inside",
  outside: "Shutters or blinds outside",
};

export const DOOR_LABELS: Record<DoorKind, string> = {
  inside: "To another room",
  front: "Front door",
  front_old: "Old or thin front door",
  garage: "Garage door, simple metal",
  garage_insulated: "Garage door, insulated",
};
