import {
  buildThermalNetwork,
  hasElectricity,
  isClimateAppliance,
  isCooling,
  roomArea,
  sourcesFor,
  type Appliance,
  type Compass,
  type SeasonPlan,
  currentPlan,
  type DayResult,
  type DoorKind,
  type GlassType,
  type HeatSourceKind,
  type InsulationLevel,
  type Project,
  type Room,
  type RoomResult,
  type SolarPanels,
} from "../engine";
import { SOURCE_LABELS } from "./catalog";
import { comfortLimit, comfortOf, discomfort, isComfortable, type Comfort } from "./comfort";
import { newHeatSource, newSolarPanels } from "./defaults";
import { newAppliance } from "./factories";
import { allRooms, mapProjectRooms, radiatorPowerW } from "./heating";
import { COMPASS_LABELS, DOOR_LABELS, GLASS_LABELS, INSULATION_LABELS } from "./labels";
import { simulateHouse } from "./simulateHouse";
import { inSeason, plainPlan, seasonOf, suggestedPlan } from "./seasons";
import { BEST, bestRoofPlace, distribute, placeShare, ratingOf, solarShare, spaceKW, totalKW } from "./solarPlaces";

/**
 * Looks at a simulated house, says what is good and what is not, and tries out
 * improvements. Every idea is a changed copy of the project that is simulated
 * like any other house, so its effect is calculated, not guessed.
 */

// ---------------------------------------------------------------------------
// Judgement
// ---------------------------------------------------------------------------

/** "info" is only worth knowing, neither good nor bad. */
export type Grade = "good" | "fair" | "poor" | "info";

export interface Verdict {
  topic: "comfort" | "heat" | "cost" | "solar" | "panels";
  grade: Grade;
  text: string;
}

const names = (list: { name: string }[]): string => {
  const shown = list.slice(0, 4).map((x) => x.name);
  const more = list.length - shown.length;
  if (more > 0) return `${shown.join(", ")} and ${more} more`;
  return shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}` : (shown[0] ?? "");
};

/** "Medium in Kitchen and Bathroom; Low in Garage", most common first. */
function grouped<T extends { name: string }>(list: T[], valueOf: (x: T) => string): string {
  const groups = new Map<string, T[]>();
  for (const x of list) groups.set(valueOf(x), [...(groups.get(valueOf(x)) ?? []), x]);
  return [...groups]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([value, members]) => `${value} in ${names(members)}`)
    .join("; ");
}

/** What makes a room too hot at its hottest time. */
interface HotReason {
  /** The object that gives the most heat then, when it gives a good part of all heat. */
  object: { id: string; name: string } | null;
  sun: boolean;
  /** It is so warm outside that the room cannot get rid of its heat. */
  weather: boolean;
  /** Not a really hot day, so a strong object in the room is named first. */
  mildDay: boolean;
}

/** On such a day it is hot in every house without cooling. */
const HOT_DAY_C = 30;

/** Looks at the three hours before the hottest moment. */
function hotReason(result: DayResult, room: RoomResult): HotReason {
  const { tempC, gains, targetTempC } = room.heat;
  const hottest = tempC.indexOf(Math.max(...tempC));
  const before = (values: number[]) => Array.from({ length: 180 }, (_, i) => values[(hottest - i + 1440) % 1440]).reduce((a, b) => a + b, 0) / 180;
  const objects = result.appliances
    .filter((a) => a.roomId === room.id && a.fullHeatW > 0)
    .map((a) => ({ id: a.id, name: a.name, watts: before(a.share) * a.fullHeatW }))
    .sort((a, b) => b.watts - a.watts);
  const sun = before(gains.sunW);
  const all = objects.reduce((sum, o) => sum + o.watts, 0) + sun + before(gains.peopleW);
  return {
    object: objects[0] && objects[0].watts > 0.4 * all ? objects[0] : null,
    sun: sun > 0.3 * all,
    weather: Math.max(...result.outsideC) >= targetTempC - 2,
    mildDay: Math.max(...result.outsideC) < HOT_DAY_C,
  };
}

/** Rooms people live in; a garage at 8 °C does not need to be well insulated. */
const isLivingRoom = (room: Room) => room.targetTempC >= 15;

/** Heat the living rooms lose per m² of floor and degree, W/(m²·K). */
export function lossPerM2(project: Project): number | null {
  const net = buildThermalNetwork(project.house);
  const rooms = allRooms(project).filter(isLivingRoom);
  if (rooms.length === 0) return null;
  const ids = new Set(rooms.map((r) => r.id));
  const loss = net.nodes.filter((n) => ids.has(n.roomId)).reduce((sum, n) => sum + n.toOutside + n.toGround, 0);
  return loss / rooms.reduce((sum, r) => sum + roomArea(r), 0);
}

const GOOD_LOSS = 1.3;
const POOR_LOSS = 2.6;

/** Hot rooms with their temperature and the reason, for example "Living room (39 °C, because of the Wood stove)". */
function hotNames(result: DayResult, hot: RoomResult[]): string {
  return names(
    hot.map((room) => {
      const { object, sun, weather, mildDay } = hotReason(result, room);
      const reason = object && (!weather || mildDay) ? `because of: ${object.name}` : sun ? "because of the sun" : weather ? "because of the weather" : "";
      return { name: `${room.name} (${Math.round(room.heat.maxC)} °C${reason && `, ${reason}`})` };
    }),
  );
}

const lowerCompass = (c: Compass) => COMPASS_LABELS[c].toLowerCase();

export function judge(project: Project, result: DayResult): Verdict[] {
  const verdicts: Verdict[] = [];

  if (result.rooms.length > 0) {
    const bad = result.rooms.filter((r) => !isComfortable(r));
    const cold = bad.filter((r) => comfortOf(r.heat) !== "hot");
    const hot = bad.filter((r) => comfortOf(r.heat) === "hot");
    const parts = [cold.length > 0 && `too cold: ${names(cold)}`, hot.length > 0 && `too hot: ${hotNames(result, hot)}`].filter(Boolean);
    verdicts.push({
      topic: "comfort",
      grade: bad.length === 0 ? "good" : bad.length <= result.rooms.length / 3 ? "fair" : "poor",
      text:
        bad.length === 0
          ? "All rooms have a comfortable temperature in this weather."
          : `${result.rooms.length - bad.length} of ${result.rooms.length} rooms are comfortable; ${parts.join("; ")}.`,
    });
  }

  const loss = lossPerM2(project);
  if (loss !== null) {
    const grade: Grade = loss <= GOOD_LOSS ? "good" : loss <= POOR_LOSS ? "fair" : "poor";
    verdicts.push({
      topic: "heat",
      grade,
      text: `${
        {
          good: "The house keeps its heat well.",
          fair: "The house loses heat at an average pace.",
          poor: "The house loses a lot of heat through walls, windows, roof and air.",
        }[grade as "good" | "fair" | "poor"]
      } Insulation now: ${grouped(allRooms(project), (x) => INSULATION_LABELS[x.insulation])}.`,
    });
  }

  const biggest = [...result.appliances].sort((a, b) => b.monthlyCost - a.monthlyCost)[0];
  const total = result.appliances.reduce((sum, a) => sum + a.monthlyCost, 0);
  if (biggest && biggest.monthlyCost > 1) {
    const share = biggest.monthlyCost / total;
    const place = result.rooms.find((r) => r.id === biggest.roomId)?.name ?? "outside";
    verdicts.push({
      topic: "cost",
      grade: "info",
      text: `The biggest cost is ${biggest.name} (${place}): ${Math.round(share * 100)}% of the energy bill.`,
    });
  }

  const { solar } = project.house.electricity;
  if (solar && result.solarKWh > 0) {
    const unused = result.solarUnusedKWh / result.solarKWh;
    verdicts.push({
      topic: "solar",
      grade: unused < 0.2 || solar.sellPrice !== null ? "good" : unused < 0.5 ? "fair" : "poor",
      text:
        unused < 0.02
          ? "The house uses all the power of its solar panels."
          : `${Math.round(unused * 100)}% of the solar power is ${solar.sellPrice !== null ? "sold" : "not used"}.`,
    });
  }
  if (solar && totalKW(solar) > 0) {
    const share = solarShare(solar);
    const rating = ratingOf(share);
    const shaded = solar.groups.filter((g) => g.peakKW > 0 && g.shadow !== "none");
    verdicts.push({
      topic: "panels",
      grade: rating === "very good" ? "good" : rating === "good" ? "fair" : "poor",
      text:
        rating === "very good"
          ? "The solar panels stand in very good places."
          : `The solar panels give ${Math.round(share * 100)}% of what they could in a perfect place (${lowerCompass(BEST.faces)}, ${BEST.tiltDeg}°, no shadow).${
              shaded.length > 0 ? ` There is shadow at: ${names(shaded)}.` : ""
            }`,
    });
  }
  return verdicts;
}

// ---------------------------------------------------------------------------
// Ideas
// ---------------------------------------------------------------------------

export interface Idea {
  id: string;
  title: string;
  why: string;
  /** How it is now, so that the change can be understood. */
  now?: string;
  change: (project: Project) => Project;
}

/** An idea that was tried out. */
export interface Advice {
  id: string;
  title: string;
  why: string;
  now?: string;
  /** The house with the change made. */
  project: Project;
  /** EUR per month if every day is like this one; negative = it costs more. */
  savedPerMonth: number;
  /** Rooms that become comfortable. */
  fixedRooms: string[];
  /** True when it mainly makes rooms more comfortable. */
  forComfort: boolean;
}

const BETTER: Partial<Record<InsulationLevel, InsulationLevel>> = { low: "medium", medium: "high" };
const CENTRAL: readonly HeatSourceKind[] = ["gas", "oil", "pellets", "district", "heat_pump"];

const changeAppliances = (project: Project, change: (a: Appliance, room: Room) => Appliance): Project =>
  mapProjectRooms(project, (room) => ({ ...room, appliances: room.appliances.map((a) => change(a, room)) }));

const isRadiator = (a: Appliance) => a.type === "heater" || a.type === "floor_heating";
/** Heaters that can simply be made stronger or left on longer. */
const isPlainHeater = (a: Appliance) => isClimateAppliance(a.type) && !isCooling(a) && a.type !== "wood_stove";
const ALL_DAY = [{ start: "00:00", end: "24:00" }];

/** How much a smart control lowers empty rooms. */
export const SMART_SETBACK_C = 3;

/** "2 windows: Double glass; 1 window: Single glass". */
function counted<T extends string>(list: T[], label: (x: T) => string, what: string): string {
  const counts = new Map<T, number>();
  for (const x of list) counts.set(x, (counts.get(x) ?? 0) + 1);
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([x, n]) => `${n} ${what}${n === 1 ? "" : "s"}: ${label(x)}`)
    .join("; ");
}

/** The room with its first closed inside door open to another room. */
function openFirstDoor(room: Room, leadsTo: string): Room {
  let done = false;
  return {
    ...room,
    walls: room.walls.map((w) => ({
      ...w,
      doors: w.doors.map((d) => {
        if (done || w.outside || d.open) return d;
        done = true;
        return { ...d, leadsTo, open: true };
      }),
    })),
  };
}

/** The most wood, in steps of half a kilo, that does not make the room too hot. Null when the fire is not the problem. */
function woodThatFits(project: Project, room: Room, stove: Appliance): number | null {
  const limit = comfortLimit(room.targetTempC);
  const stays = (woodKg: number) => {
    const tried = changeAppliances(project, (a) => (a.id === stove.id ? { ...a, fire: { ...a.fire!, woodKg } } : a));
    return simulateHouse(tried).rooms.find((r) => r.id === room.id)!.heat.maxC <= limit;
  };
  let [good, bad] = [0, Math.ceil(stove.fire!.woodKg * 2)];
  while (bad - good > 1) {
    const middle = Math.floor((good + bad) / 2);
    if (stays(middle / 2)) good = middle;
    else bad = middle;
  }
  return good > 0 ? good / 2 : null;
}

export function ideasFor(project: Project, result: DayResult): Idea[] {
  const { house } = project;
  const rooms = allRooms(project);
  const heatOf = new Map(result.rooms.map((r) => [r.id, r.heat]));
  const withComfort = (...kinds: Comfort[]) => rooms.filter((r) => kinds.includes(comfortOf(heatOf.get(r.id)!)));
  const only = (list: Room[]) => new Set(list.map((r) => r.id));
  const ideas: Idea[] = [];

  const plan = currentPlan(project);
  const withPlan = (patch: Partial<SeasonPlan>) => (p: Project): Project => {
    const { season } = p.climate;
    return { ...p, seasons: { ...p.seasons, [season]: { ...(p.seasons[season] ?? plainPlan(p.climate)), ...patch } } };
  };

  // --- Season --------------------------------------------------------------
  if (!plan && seasonOf(project.climate) === "summer") {
    ideas.push({
      id: "summer",
      title: "Use the house as people do in summer",
      why: "Heating off, stoves cold, windows open when it is cooler outside. You can change every point with the season buttons at the top.",
      now: "The house is used as in winter",
      change: (p) => inSeason(p, "summer", suggestedPlan(p, "summer", { ...p.climate, season: "summer" }), true),
    });
  }

  // --- Comfort -------------------------------------------------------------
  const cold = withComfort("noHeating", "weakHeating", "shortHeating");
  const source = house.heatSources.find((s) => CENTRAL.includes(s.kind))?.kind;
  const canHaveRadiator = source !== undefined || hasElectricity(house);
  if (cold.length > 0 && plan && !plan.heating) {
    ideas.push({
      id: "heating-on",
      title: "Turn the heating on",
      why: `It gets too cold without it: ${names(cold)}.`,
      now: "The heating is off in this season",
      change: withPlan({ heating: true }),
    });
  }
  const needRadiator = cold.filter((r) => !r.appliances.some(isPlainHeater));
  if (needRadiator.length > 0 && canHaveRadiator) {
    const ids = only(needRadiator);
    ideas.push({
      id: "radiators",
      title: `Put a radiator in ${names(needRadiator)}`,
      why: "There is no heater that can hold the wanted temperature.",
      change: (p) =>
        mapProjectRooms(p, (room) =>
          ids.has(room.id)
            ? { ...room, appliances: [...room.appliances, { ...newAppliance("heater"), powerW: radiatorPowerW(p, room.id), ...(source && { source }) }] }
            : room,
        ),
    });
  }
  const tooWeak = cold.filter((r) => r.appliances.some(isPlainHeater));
  if (tooWeak.length > 0) {
    const ids = only(tooWeak);
    ideas.push({
      id: "stronger",
      title: `Heat more in ${names(tooWeak)}`,
      why: "Stronger heaters that may work all day, with a thermostat that stops them in time.",
      change: (p) =>
        changeAppliances(p, (a, room) => {
          if (!ids.has(room.id) || !isPlainHeater(a)) return a;
          const heat = heatOf.get(room.id)!;
          const factor = Math.max(1, (1.3 * heat.neededHeatW) / Math.max(1, heat.availableHeatW));
          return { ...a, schedule: ALL_DAY, thermostat: true, powerW: Math.ceil((a.powerW * factor) / 50) * 50 };
        }),
    });
  }
  if (needRadiator.length > 0 && !canHaveRadiator) {
    const stoves = needRadiator.filter((r) => r.appliances.some((a) => a.type === "wood_stove"));
    if (stoves.length > 0) {
      const ids = only(stoves);
      ideas.push({
        id: "wood",
        title: `Let the fire burn twice as long in ${names(stoves)}`,
        why: "The fire is the only heating there.",
        change: (p) => changeAppliances(p, (a, room) => (ids.has(room.id) && a.fire ? { ...a, fire: { ...a.fire, hours: Math.min(24, a.fire.hours * 2), woodKg: a.fire.woodKg * (Math.min(24, a.fire.hours * 2) / a.fire.hours) } } : a)),
      });
    }
  }
  const hot = withComfort("hot").map((room) => ({ room, reason: hotReason(result, result.rooms.find((x) => x.id === room.id)!) }));

  // Too hot because of a fire: less wood, or let the heat into the next room.
  for (const { room, reason } of hot) {
    const stove = room.appliances.find((a) => a.id === reason.object?.id && a.fire);
    if (!stove?.fire) continue;
    const kg = woodThatFits(project, room, stove);
    if (kg !== null) {
      ideas.push({
        id: `less-wood-${room.id}`,
        title: `Burn only ${kg} kg of wood in ${room.name}`,
        why: `The fire makes the room ${Math.round(heatOf.get(room.id)!.maxC)} °C hot. With less wood it stays comfortable.`,
        now: `${stove.fire.woodKg} kg in ${stove.fire.hours} hours`,
        change: (p) => changeAppliances(p, (a) => (a.id === stove.id ? { ...a, fire: { ...a.fire!, woodKg: kg } } : a)),
      });
    }
    const floor = house.floors.find((f) => f.rooms.includes(room))!;
    const next = floor.rooms
      .filter((x) => x !== room && isLivingRoom(x))
      .sort((a, b) => heatOf.get(b.id)!.neededHeatW - heatOf.get(a.id)!.neededHeatW)[0];
    const closed = room.walls.some((w) => !w.outside && w.doors.some((d) => !d.open));
    if (next && closed) {
      ideas.push({
        id: `open-door-${room.id}`,
        title: `Leave the door between ${room.name} and ${next.name} open`,
        why: "If there is a door between them: the heat of the fire also warms the other room.",
        now: "The door is closed",
        change: (p) => mapProjectRooms(p, (x) => (x.id === room.id ? openFirstDoor(x, next.id) : x)),
      });
    }
  }

  const nightsCool = Math.min(...result.outsideC) < 24;
  if (hot.length > 0 && !plan?.airing && nightsCool) {
    ideas.push({
      id: "airing",
      title: "Open the windows when it is cooler outside",
      why: "In the evening and at night the cool air takes the heat of the day out of the rooms. It costs nothing.",
      now: "The windows stay closed",
      change: withPlan({ airing: true }),
    });
  }

  const sunny = hot.filter((h) => h.reason.sun).map((h) => h.room);
  const unshaded = sunny.filter((r) => r.walls.some((w) => w.windows.some((x) => x.shade !== "outside")));
  if (unshaded.length > 0 && project.options.sun) {
    const ids = only(unshaded);
    ideas.push({
      id: "shutters",
      title: `Put shutters or blinds outside the windows of ${names(unshaded)}`,
      why: "They stop the sun before its heat comes through the glass.",
      change: (p) =>
        mapProjectRooms(p, (room) =>
          ids.has(room.id)
            ? { ...room, walls: room.walls.map((w) => ({ ...w, windows: w.windows.map((x) => ({ ...x, shade: "outside" as const })) })) }
            : room,
        ),
    });
  }
  // Cooling makes sense only when it is warm outside. In winter the reason is in the room.
  const uncooled = hot.filter((h) => h.reason.weather && isLivingRoom(h.room) && !h.room.appliances.some(isCooling)).map((h) => h.room);
  if (uncooled.length > 0 && hasElectricity(house)) {
    const ids = only(uncooled);
    ideas.push({
      id: "ac",
      title: `Put an air conditioner in ${names(uncooled)}`,
      why: "It holds the wanted temperature also on the hottest days.",
      change: (p) =>
        mapProjectRooms(plan && plan.ac !== "asSet" ? withPlan({ ac: "cool" })(p) : p, (room) =>
          ids.has(room.id)
            ? {
                ...room,
                appliances: [
                  ...room.appliances,
                  { ...newAppliance("ac"), powerW: Math.max(700, Math.ceil((roomArea(room) * 50) / 100) * 100), schedule: ALL_DAY },
                ],
              }
            : room,
        ),
    });
  }

  // --- Saving --------------------------------------------------------------
  const canInsulate = rooms.filter((r) => BETTER[r.insulation]);
  const insulate = (list: Room[]) => {
    const ids = only(list);
    return (p: Project) => mapProjectRooms(p, (room) => (ids.has(room.id) ? { ...room, insulation: BETTER[room.insulation] ?? room.insulation } : room));
  };
  if (canInsulate.length > 0) {
    const worst = [...canInsulate].sort((a, b) => heatOf.get(b.id)!.neededHeatW - heatOf.get(a.id)!.neededHeatW)[0];
    if (canInsulate.length > 1) {
      ideas.push({
        id: "insulate-one",
        title: `Better insulation in ${worst.name}: ${INSULATION_LABELS[BETTER[worst.insulation]!]}`,
        why: "This room needs the most heat.",
        now: `${INSULATION_LABELS[worst.insulation]} insulation`,
        change: insulate([worst]),
      });
    }
    ideas.push({
      id: "insulate-all",
      title: `Better insulation: ${grouped(canInsulate, (x) => `${INSULATION_LABELS[BETTER[x.insulation]!]} instead of ${INSULATION_LABELS[x.insulation]}`)}`,
      why: "Walls, roof and floor lose less heat, and less cold air comes in.",
      now: grouped(rooms, (x) => INSULATION_LABELS[x.insulation]),
      change: insulate(canInsulate),
    });
  }
  if (rooms.some((r) => r.walls.some((w) => w.windows.some((x) => x.glass !== "triple")))) {
    ideas.push({
      id: "glass",
      title: "Replace the windows with triple glass",
      why: "Windows lose much more heat per square metre than walls.",
      now: counted(
        rooms.flatMap((x) => x.walls.flatMap((w) => w.windows.map((win) => win.glass))),
        (glass: GlassType) => GLASS_LABELS[glass],
        "window",
      ),
      change: (p) =>
        mapProjectRooms(p, (room) => ({
          ...room,
          walls: room.walls.map((w) => ({ ...w, windows: w.windows.map((x) => ({ ...x, glass: "triple" as const })) })),
        })),
    });
  }
  if (rooms.some((r) => r.walls.some((w) => w.doors.some((d) => d.kind === "garage" || d.kind === "front_old")))) {
    ideas.push({
      id: "doors",
      title: "Replace the old outside doors with insulated ones",
      why: "Thin doors, above all metal garage doors, let the heat out.",
      now: counted(
        rooms.flatMap((x) => x.walls.flatMap((w) => (w.outside ? w.doors.map((d) => d.kind) : []))),
        (kind: DoorKind) => DOOR_LABELS[kind],
        "door",
      ),
      change: (p) =>
        mapProjectRooms(p, (room) => ({
          ...room,
          walls: room.walls.map((w) => ({
            ...w,
            doors: w.doors.map((d) => ({ ...d, kind: d.kind === "garage" ? ("garage_insulated" as const) : d.kind === "front_old" ? ("front" as const) : d.kind })),
          })),
        })),
    });
  }
  // Savings of the heating only matter in a season in which it is on.
  const heatingOn = plan?.heating ?? true;
  const noThermostat = rooms.filter((r) => r.appliances.some((a) => isPlainHeater(a) && !a.thermostat));
  if (heatingOn && noThermostat.length > 0) {
    ideas.push({
      id: "thermostat",
      title: `Use a thermostat in ${names(noThermostat)}`,
      why: "The heater stops when the room is warm enough.",
      now: "It runs at full power for its whole time",
      change: (p) => changeAppliances(p, (a) => (isPlainHeater(a) ? { ...a, thermostat: true } : a)),
    });
  }
  const used = rooms.filter((r) => r.people.adults + r.people.children > 0 && r.appliances.some(isPlainHeater));
  if (heatingOn && !house.smartHeating && used.length > 0) {
    ideas.push({
      id: "smart",
      title: "Install a smart heating control",
      why: `It lowers a room by ${SMART_SETBACK_C} °C while nobody is there, warms it up in time, and stops every heater when the sun or a fire already warms the room.`,
      now: "Every room is kept warm all day, also when nobody is there",
      change: (p) => ({ ...p, house: { ...p.house, smartHeating: { setbackC: SMART_SETBACK_C } } }),
    });
  }
  if (heatingOn && rooms.some((r) => r.targetTempC >= 20 && r.appliances.some(isPlainHeater))) {
    ideas.push({
      id: "cooler",
      title: "Keep the warm rooms 1 °C cooler",
      why: "Costs nothing: every degree less saves heating.",
      now: grouped(rooms.filter((x) => x.targetTempC >= 20), (x) => `${x.targetTempC} °C`),
      change: (p) => mapProjectRooms(p, (room) => (room.targetTempC >= 20 ? { ...room, targetTempC: room.targetTempC - 1 } : room)),
    });
  }
  if (heatingOn && hasElectricity(house) && rooms.some((r) => r.appliances.some((a) => isRadiator(a) && a.source !== "heat_pump" && a.source !== "solar"))) {
    ideas.push({
      id: "heat-pump",
      title: "Heat with a heat pump",
      why: "It makes about 3 kWh of heat from 1 kWh of electricity.",
      now: counted(
        rooms.flatMap((x) => x.appliances.filter(isRadiator).map((a) => a.source ?? "electricity")),
        (x: string) => (x === "electricity" ? "Electricity" : SOURCE_LABELS[x as HeatSourceKind]),
        "heater",
      ),
      change: (p) => {
        const heatSources = p.house.heatSources.some((s) => s.kind === "heat_pump") ? p.house.heatSources : [...p.house.heatSources, newHeatSource("heat_pump")];
        return changeAppliances({ ...p, house: { ...p.house, heatSources } }, (a) =>
          isRadiator(a) && a.source !== "solar" && sourcesFor(a.type).includes("heat_pump") ? { ...a, source: "heat_pump" } : a,
        );
      },
    });
  }
  const openPool = (a: Appliance) => a.type === "pool" && a.pool?.cover === false;
  if (house.garden.some(openPool) || rooms.some((r) => r.appliances.some(openPool))) {
    const cover = (a: Appliance): Appliance => (openPool(a) ? { ...a, pool: { ...a.pool!, cover: true } } : a);
    ideas.push({
      id: "pool-cover",
      title: "Cover the pool when nobody swims",
      why: "Water loses most of its heat by evaporation; a cover stops that.",
      change: (p) => {
        const next = changeAppliances(p, cover);
        return { ...next, house: { ...next.house, garden: next.house.garden.map(cover) } };
      },
    });
  }
  const setSolar = (change: (solar: SolarPanels) => SolarPanels) => (p: Project): Project => ({
    ...p,
    house: { ...p.house, electricity: { ...p.house.electricity, solar: change(p.house.electricity.solar!) } },
  });
  if (house.electricity.grid && !house.electricity.solar && result.totalKWh > 3) {
    const place = bestRoofPlace(house);
    const peakKW = Math.min(5, Math.max(0.5, spaceKW(place) ?? 5));
    ideas.push({
      id: "solar",
      title: `Put ${peakKW} kW of solar panels on the sunniest side of your roof`,
      why: `The house uses their power first and buys less. The app counts with a roof side that looks ${lowerCompass(place.faces)}; tell it more about your roof in the House tab under “Solar panels”.`,
      now: "No solar panels",
      change: (p) => ({ ...p, house: { ...p.house, electricity: { ...p.house.electricity, solar: newSolarPanels({ ...place, peakKW }) } } }),
    });
  }
  const solar = house.electricity.solar;
  if (solar) {
    const power = totalKW(solar);
    const better = distribute(solar.groups, power);
    if (power > 0 && solarShare({ groups: better }) > solarShare(solar) + 0.05) {
      ideas.push({
        id: "move-panels",
        title: `Use the better places for your panels: ${names(better.filter((g) => g.peakKW > 0))}`,
        why: "The same panels give more there.",
        now: solar.groups.filter((g) => g.peakKW > 0).map((g) => `${g.peakKW} kW on ${g.name}`).join("; "),
        change: setSolar((x) => ({ ...x, groups: better })),
      });
    }
    const free = solar.groups
      .filter((g) => placeShare(g) >= 0.72)
      .map((g) => ({ ...g, free: Math.round(((spaceKW(g) ?? 0) - g.peakKW) * 10) / 10 }))
      .filter((g) => g.free >= 1);
    if (free.length > 0 && result.gridKWh > 3 && result.solarUnusedKWh < 0.3 * result.solarKWh) {
      const ids = new Map(free.map((g) => [g.id, g.free]));
      ideas.push({
        id: "more-panels",
        title: `Add more solar panels: ${free.map((g) => `${g.free} kW on ${g.name}`).join(", ")}`,
        why: "There is free space in good places, and the house still buys electricity.",
        now: `${power} kW`,
        change: setSolar((x) => ({ ...x, groups: x.groups.map((g) => ({ ...g, peakKW: g.peakKW + (ids.get(g.id) ?? 0) })) })),
      });
    }
    const turn = solar.groups.filter((g) => (g.place === "garden" || g.place === "flat") && g.peakKW > 0 && placeShare({ ...g, ...BEST }) > placeShare(g) + 0.05);
    if (turn.length > 0) {
      const ids = new Set(turn.map((g) => g.id));
      ideas.push({
        id: "turn-panels",
        title: `Turn the solar panels to ${lowerCompass(BEST.faces)}, ${BEST.tiltDeg}°: ${names(turn)}`,
        why: "On stands they can face any direction, and there they get the most sun over the year.",
        now: turn.map((g) => `${g.name}: ${lowerCompass(g.faces)}, ${g.tiltDeg}°`).join("; "),
        change: setSolar((x) => ({ ...x, groups: x.groups.map((g) => (ids.has(g.id) ? { ...g, faces: BEST.faces, tiltDeg: BEST.tiltDeg } : g)) })),
      });
    }
  }
  if (solar) {
    const extra = batteryFor(result);
    if (extra > 0) {
      const size = Math.ceil(solar.batteryKWh + extra);
      ideas.push({
        id: "battery",
        title: `Store the solar power: ${solar.batteryKWh > 0 ? "enlarge the battery to" : "add a battery of"} ${size} kWh`,
        why: "Power that is left over in the day is used in the evening and at night.",
        change: (p) => ({ ...p, house: { ...p.house, electricity: { ...p.house.electricity, solar: { ...p.house.electricity.solar!, batteryKWh: size } } } }),
      });
    }
  }
  return ideas;
}

/** Largest battery that still makes sense in a home, in kWh. */
const MAX_BATTERY = 15;

/** Battery that could store what is left over and still needed, in kWh; 0 when it is not worth it. */
function batteryFor(result: DayResult): number {
  // Without a grid every left-over kWh helps at night; with it, only what is bought today.
  const wanted = result.gridKWh > 0 ? Math.min(result.solarUnusedKWh, result.gridKWh) : result.shortMinutes > 0 ? result.solarUnusedKWh : 0;
  return wanted < 0.5 ? 0 : Math.min(MAX_BATTERY, Math.ceil(wanted * 1.1));
}

/** Rough price for sold solar power, EUR per kWh; the user changes it. */
export const DEFAULT_SELL_PRICE = 0.08;
/** More than this left over per day is "a lot": no home battery can store it all. */
const MUCH_SOLAR_KWH = 5;

/**
 * What to do with solar power nobody uses: a small amount is best stored; when
 * even a battery leaves a lot, it can be sold.
 */
export function solarAdvice(project: Project, result: DayResult): "none" | "store" | "sell" {
  const { solar, grid } = project.house.electricity;
  if (!solar || solar.sellPrice !== null || result.solarUnusedKWh < 0.5) return "none";
  const left = result.solarUnusedKWh - batteryFor(result);
  if (grid && left > MUCH_SOLAR_KWH) return "sell";
  return batteryFor(result) > 0 ? "store" : "none";
}

/** Rooms that are too cold or hot, and heated pools whose water is too cold, added up over the day. */
function totalDiscomfort(project: Project, result: DayResult): number {
  const pools = [...project.house.garden, ...allRooms(project).flatMap((r) => r.appliances)].filter((a) => a.pool && a.powerW > 0);
  const water = pools.reduce((sum, a) => {
    const temps = result.appliances.find((r) => r.id === a.id)?.waterC ?? [];
    return sum + temps.reduce((cold, t) => cold + Math.max(0, a.pool!.waterC - 1 - t), 0) / 60;
  }, 0);
  return water + result.rooms.reduce((sum, room) => sum + discomfort(room.heat), 0);
}

/** Simulates one idea. Null when it does not help. */
export function tryIdea(project: Project, result: DayResult, idea: Idea): Advice | null {
  const changed = idea.change(project);
  const after = simulateHouse(changed);
  const savedPerMonth = result.monthlyCost - after.monthlyCost;
  const [before, now] = [totalDiscomfort(project, result), totalDiscomfort(changed, after)];
  const fixedRooms = after.rooms.filter((r, i) => isComfortable(r) && !isComfortable(result.rooms[i])).map((r) => r.name);
  const forComfort = fixedRooms.length > 0 || (before > 5 && now < 0.8 * before);
  // A cheaper house that gets much colder or hotter is not an improvement.
  const worse = now > before * 1.1 + 2;
  if (worse || (!forComfort && savedPerMonth < 1)) return null;
  return { id: idea.id, title: idea.title, why: idea.why, now: idea.now, project: changed, savedPerMonth, fixedRooms, forComfort };
}

/** Comfort first, then the biggest savings. */
export const byBenefit = (a: Advice, b: Advice): number =>
  Number(b.forComfort) - Number(a.forComfort) || b.fixedRooms.length - a.fixedRooms.length || b.savedPerMonth - a.savedPerMonth;
