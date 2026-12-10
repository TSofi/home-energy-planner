import { describe, expect, it } from "vitest";
import {
  daylightHours,
  heatBalance,
  onWall,
  outdoorCurve,
  shadeClosed,
  simulateDay,
  sunDay,
  sunPosition,
  wallAzimuth,
  wallCompass,
  type Climate,
  type Project,
  type Room,
  type RoomWindow,
} from "../../src/engine";
import { appliance, climate, project, squareRoom } from "./helpers";

const kWhPerDay = (watts: number[]) => watts.reduce((a, b) => a + b, 0) / 60_000;
const ALL_DAY = [{ start: "00:00", end: "24:00" }];

describe("sun position at 50° north", () => {
  it("stands 20°, 40° and 60° high in the south at noon in winter, spring and summer", () => {
    expect(sunPosition("winter", 12 * 60).elevation).toBeCloseTo(20, 6);
    expect(sunPosition("spring", 13 * 60).elevation).toBeCloseTo(40, 6);
    expect(sunPosition("summer", 13 * 60).elevation).toBeCloseTo(60, 6);
    for (const [season, noon] of [["winter", 720], ["spring", 780], ["summer", 780]] as const) {
      expect(sunPosition(season, noon).azimuth).toBeCloseTo(180, 6);
      expect(sunPosition(season, noon - 180).azimuth).toBeLessThan(180); // morning: east of south
      expect(sunPosition(season, noon + 180).azimuth).toBeGreaterThan(180); // afternoon: west of south
    }
  });

  it("day length matches sunrise and sunset, and is 12 hours in spring", () => {
    expect(daylightHours("spring")).toBeCloseTo(12, 6);
    for (const season of ["winter", "spring", "summer"] as const) {
      const up = Array.from({ length: 1440 }, (_, m) => sunPosition(season, m).elevation > 0).filter(Boolean).length / 60;
      expect(Math.abs(up - daylightHours(season))).toBeLessThan(0.05);
    }
  });
});

describe("sunlight", () => {
  const day = (patch: Partial<Climate>) => sunDay(climate(patch));

  it("a clear day brings typical amounts: about 8 kWh/m² in summer, 1-2 in winter", () => {
    const ground = (season: Climate["season"]) => kWhPerDay(day({ season, sunshineHours: 24 }).map((s) => s.horizontal));
    expect(ground("summer")).toBeGreaterThan(7);
    expect(ground("summer")).toBeLessThan(9);
    expect(ground("winter")).toBeGreaterThan(1);
    expect(ground("winter")).toBeLessThan(2.2);
  });

  it("no sunshine hours means only weak light, more hours mean more", () => {
    const total = (sunshineHours: number) => kWhPerDay(day({ season: "summer", sunshineHours }).map((s) => s.horizontal));
    expect(day({ season: "summer", sunshineHours: 0 }).every((s) => s.beam === 0)).toBe(true);
    expect(total(0) / total(24)).toBeCloseTo(0.25, 6);
    expect(total(9)).toBeGreaterThan(total(4));
    expect(total(20)).toBeCloseTo(total(24), 10); // the day has only 15.4 hours
  });

  it("a south wall gets the most in winter; east the morning, west the evening", () => {
    const winter = day({ season: "winter", sunshineHours: 8 });
    const wall = (azimuth: number, from = 0, to = 1440) => kWhPerDay(winter.slice(from, to).map((s) => onWall(s, azimuth)));
    expect(wall(180)).toBeGreaterThan(wall(90));
    expect(wall(90)).toBeGreaterThan(wall(0));
    expect(wall(90, 0, 720)).toBeGreaterThan(3 * wall(90, 720));
    expect(wall(270)).toBeCloseTo(wall(90), 1);
  });

  it("walls follow clockwise from the direction of the top wall", () => {
    expect([0, 1, 2, 3].map((i) => wallCompass("N", i))).toEqual(["N", "E", "S", "W"]);
    expect([0, 1, 2, 3].map((i) => wallCompass("SE", i))).toEqual(["SE", "SW", "NW", "NE"]);
    expect(wallAzimuth("W", 1)).toBe(0);
  });
});

/** A room whose only window is on one wall; all four walls are outside. */
function sunRoom(wall: number, window: Partial<RoomWindow> = {}, patch: Partial<Room> = {}): Room {
  const r = squareRoom({ areaM2: 20, outsideWalls: 4, targetTempC: 22, ...patch });
  const [w] = r.walls[wall].windows;
  return { ...r, walls: r.walls.map((x, i) => ({ ...x, windows: i === wall ? [{ ...w, widthCm: 200, heightCm: 130, ...window }] : [] })) };
}
const withWeather = (rooms: Room[], weather: Partial<Climate>, sun = true): Project => ({
  ...project(rooms),
  climate: climate(weather),
  options: { sun, people: true },
});
const HEATWAVE: Partial<Climate> = { coldestC: 25, warmestC: 40, warmHours: 9, sunshineHours: 14, season: "summer", groundC: 16 };

describe("+40 °C for 9 hours", () => {
  it("the outdoor temperature stays at the maximum for 9 hours around 15:00", () => {
    const curve = outdoorCurve(climate(HEATWAVE));
    expect(curve.filter((t) => t > 39.999).length).toBeGreaterThanOrEqual(540);
    expect(curve.filter((t) => t > 39.999).length).toBeLessThan(560);
    expect(curve[10 * 60 + 30]).toBeCloseTo(40, 6);
    expect(curve[19 * 60 + 30]).toBeCloseTo(40, 6);
    expect(Math.min(...curve)).toBeCloseTo(25, 6);
    expect(Math.max(...curve.map((t, i) => Math.abs(t - curve[(i + 1) % 1440])))).toBeLessThan(0.15);
  });

  const hottest = (room: Room, sun = true) => simulateDay(withWeather([room], HEATWAVE, sun)).rooms[0].heat.maxC;

  it("sunshine makes the room hotter, and shutters outside help more than curtains", () => {
    const none = hottest(sunRoom(2));
    const curtains = hottest(sunRoom(2, { shade: "inside" }));
    const shutters = hottest(sunRoom(2, { shade: "outside" }));
    const noSun = hottest(sunRoom(2), false);
    expect(none).toBeGreaterThan(curtains);
    expect(curtains).toBeGreaterThan(shutters);
    expect(shutters).toBeGreaterThan(noSun); // the sun still warms walls and roof
  });

  it("triple glass lets in less sun than single glass", () => {
    expect(hottest(sunRoom(2, { glass: "triple" }))).toBeLessThan(hottest(sunRoom(2, { glass: "single" })));
  });

  it("an air conditioner uses more electricity when the sun is counted", () => {
    const ac = { ...appliance(3000, ALL_DAY), type: "ac" as const, acMode: "cool" as const, thermostat: true };
    const kWh = (sun: boolean) => simulateDay(withWeather([sunRoom(2, {}, { appliances: [ac] })], HEATWAVE, sun)).heatingKWh;
    expect(kWh(true)).toBeGreaterThan(1.2 * kWh(false));
  });
});

describe("sun in winter", () => {
  it("a south window saves heating, a north window hardly any", () => {
    const heater = { ...appliance(4000, ALL_DAY), type: "heater" as const, thermostat: true };
    const weather: Partial<Climate> = { coldestC: -3, warmestC: 3, sunshineHours: 7, season: "winter" };
    const kWh = (wall: number, sun: boolean) => simulateDay(withWeather([sunRoom(wall, {}, { appliances: [heater] })], weather, sun)).heatingKWh;
    const savedSouth = kWh(2, false) - kWh(2, true);
    const savedNorth = kWh(0, false) - kWh(0, true);
    expect(savedNorth).toBeGreaterThan(0);
    expect(savedSouth).toBeGreaterThan(1.5 * savedNorth);
  });

  it("shades stay open in a cool room on a cold day and close when it gets warm", () => {
    expect(shadeClosed(21, 5, 21)).toBe(0);
    expect(shadeClosed(22.5, 5, 21)).toBe(1);
    expect(shadeClosed(21, 30, 21)).toBe(1);
    expect(shadeClosed(21.5, 5, 21)).toBeCloseTo(0.5, 10);
  });
});

describe("body heat", () => {
  const evening = [{ start: "17:00", end: "22:00" }];
  const heater = () => ({ ...appliance(4000, ALL_DAY), type: "heater" as const, thermostat: true });
  const family = (people: Room["people"]) => squareRoom({ areaM2: 30, people, appliances: [heater()] });

  it("saves exactly the heat the people give: 2 adults and 2 children for 5 hours = 1.4 kWh", () => {
    const kWh = (room: Room) => simulateDay(withWeather([room], { coldestC: 0, warmestC: 0 }, false)).heatingKWh;
    const saved = kWh(family({ adults: 0, children: 0, schedule: evening })) - kWh(family({ adults: 2, children: 2, schedule: evening }));
    expect(saved).toBeCloseTo(1.4, 2);
  });

  it("matters much more in a well-insulated room", () => {
    const share = (insulation: Room["insulation"]) => {
      const room = { ...family({ adults: 2, children: 2, schedule: evening }), insulation };
      return 280 / simulateDay(withWeather([room], { coldestC: 0, warmestC: 0 }, false)).rooms[0].heat.neededHeatW;
    };
    expect(share("high")).toBeGreaterThan(2 * share("low"));
  });

  it("can be switched off", () => {
    const p = withWeather([family({ adults: 3, children: 0, schedule: evening })], {}, false);
    const off = simulateDay({ ...p, options: { sun: false, people: false } });
    expect(off.rooms[0].heat.gains.peopleW.every((w) => w === 0)).toBe(true);
    expect(off.heatingKWh).toBeGreaterThan(simulateDay(p).heatingKWh);
  });
});

describe("heat balance of a room", () => {
  it("over a settled day everything that comes in goes out again", () => {
    const heater = { ...appliance(2500, [{ start: "05:00", end: "23:00" }]), type: "heater" as const, thermostat: true };
    const floor = { ...appliance(900, ALL_DAY), type: "floor_heating" as const, thermostat: true };
    const a = sunRoom(2, {}, { appliances: [heater, { ...appliance(100, ALL_DAY), type: "tv" }], people: { adults: 2, children: 1, schedule: [{ start: "18:00", end: "23:00" }] } });
    const b = sunRoom(3, { shade: "outside" }, { areaM2: 9, appliances: [floor] } as Partial<Room>);
    for (const r of [a, b]) r.walls[0].outside = false;
    const p = withWeather([a, b], { coldestC: -5, warmestC: 4, sunshineHours: 6 });
    const day = simulateDay(p);
    for (const r of [a, b]) {
      let sum = 0;
      let incoming = 0;
      for (let minute = 0; minute < 1440; minute++) {
        for (const item of heatBalance(p.house, day, p.climate.groundC, r.id, minute)) {
          sum += item.watts;
          if (item.watts > 0) incoming += item.watts;
        }
      }
      expect(incoming).toBeGreaterThan(0);
      expect(Math.abs(sum) / incoming).toBeLessThan(0.005);
    }
  });
});
