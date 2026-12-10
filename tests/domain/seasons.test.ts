import { describe, expect, it } from "vitest";
import { SEASONS, heatBalance, openWindowsWK, simulateDay, type Project, type SeasonPlan } from "../../src/engine";
import { ideasFor, tryIdea } from "../../src/domain/advice";
import { comfortRange, isComfortable } from "../../src/domain/comfort";
import { exampleProject } from "../../src/domain/exampleHouse";
import { newAppliance } from "../../src/domain/factories";
import { mapProjectRooms } from "../../src/domain/heating";
import { compareSeasons } from "../../src/domain/seasonCompare";
import { inSeason, plainPlan, seasonOf, suggestedPlan, usualClimate, withTemperatures } from "../../src/domain/seasons";
import { simulateHouse } from "../../src/domain/simulateHouse";
import { randomHouse } from "../../src/domain/testData";
import { validateProject } from "../../src/domain/validate";
import { comfortText } from "../../src/ui/components/HeatResults";
import { projectReducer } from "../../src/ui/state/projectReducer";

const comfortable = (p: Project) => simulateHouse(p).rooms.filter(isComfortable).length;
const valid = (p: Project) => {
  const check = validateProject(p);
  return check.ok ? [] : check.errors;
};
const withStove = (): Project => {
  const p = exampleProject();
  p.house.heatSources.push({ kind: "wood", pricePerUnit: 0.25, unit: "kg", efficiency: 0.7 });
  p.house.floors[0].rooms[1].appliances.push({ ...newAppliance("wood_stove"), id: "fire", source: "wood" });
  return p;
};

describe("a house in summer", () => {
  it("used as in winter it is too hot everywhere, with the summer settings it is fine", () => {
    const winter = exampleProject();
    expect(comfortable(winter)).toBe(6);
    expect(comfortable({ ...winter, climate: usualClimate("summer") })).toBeLessThanOrEqual(1);
    expect(comfortable(inSeason(winter, "summer"))).toBe(6);
  });

  it("helps every kind of house", () => {
    for (const seed of [1, 2, 5, 7]) {
      const house = randomHouse("winter", seed);
      const before = comfortable({ ...house, climate: usualClimate("summer"), seasons: {} });
      const after = comfortable(inSeason(house, "summer"));
      expect(before).toBeLessThanOrEqual(1);
      expect(after).toBeGreaterThanOrEqual(0.7 * house.house.floors.flatMap((f) => f.rooms).length);
    }
  });

  it("heats nothing, lights no stove, and lets air conditioners cool", () => {
    const summer = inSeason(withStove(), "summer", { ...suggestedPlan(withStove(), "summer"), coolToC: 23 });
    const r = simulateHouse(summer);
    for (const a of r.appliances.filter((x) => ["heater", "floor_heating", "garage_heater", "wood_stove"].includes(x.type))) expect(a.onMinutes).toBe(0);
    expect(r.fuels.every((f) => f.kWh === 0)).toBe(true);
    const living = r.rooms.find((x) => x.id === "r-living")!.heat;
    expect(living.maxC).toBeLessThan(23.1);
    expect(Math.min(...living.gains.heatersW)).toBeLessThan(-100);
    // The hot water boiler is not heating of the house.
    expect(r.appliances.find((a) => a.type === "boiler")!.onMinutes).toBeGreaterThan(100);
  });
});

describe("open windows", () => {
  const summer = (patch: Partial<SeasonPlan>) => {
    const p = exampleProject();
    return inSeason(p, "summer", { ...suggestedPlan(p, "summer"), ac: "off", ...patch });
  };

  it("cool the rooms at night, and are never open when it is warmer outside", () => {
    const open = simulateHouse(summer({ airing: true }));
    const shut = simulateHouse(summer({ airing: false }));
    open.rooms.forEach((room, i) => {
      expect(room.heat.maxC).toBeLessThan(shut.rooms[i].heat.maxC);
      room.heat.gains.airingW.forEach((w, m) => {
        expect(w).toBeLessThanOrEqual(0);
        if (w < 0) expect(room.heat.tempC[(m + 1439) % 1440]).toBeGreaterThan(open.outsideC[m]);
      });
    });
    const bedroom = open.rooms.find((r) => r.id === "r-bedroom")!.heat.gains.airingW;
    expect(bedroom[23 * 60]).toBeLessThan(-50);
    expect(bedroom[14 * 60]).toBe(0);
  });

  it("do not make a room colder than wanted", () => {
    const r = simulateHouse(summer({ airing: true, climate: { ...usualClimate("summer"), coldestC: 8 } }));
    expect(r.rooms.find((x) => x.id === "r-living")!.heat.minC).toBeGreaterThan(18);
  });

  it("need windows, and the heat balance still closes", () => {
    const p = summer({ airing: true });
    const room = p.house.floors[0].rooms[0];
    expect(openWindowsWK(room)).toBeCloseTo(0.34 * 150 * 1.4 * 1.2, 8);
    expect(openWindowsWK({ ...room, walls: room.walls.map((w) => ({ ...w, windows: [] })) })).toBe(0);
    const day = simulateDay(p);
    let total = 0;
    let incoming = 0;
    for (let m = 0; m < 1440; m++) for (const i of heatBalance(p.house, day, p.climate.groundC, room.id, m)) {
      total += i.watts;
      incoming += Math.max(0, i.watts);
    }
    expect(Math.abs(total) / incoming).toBeLessThan(0.005);
  });
});

describe("changing the season", () => {
  it("and back gives exactly the same house and the same results", () => {
    const winter = withStove();
    const there = inSeason(winter, "summer");
    const back = inSeason(there, "winter");
    expect(back.house).toEqual(winter.house);
    expect(back.climate).toEqual(winter.climate);
    expect(simulateHouse(back).monthlyCost).toBeCloseTo(simulateHouse(winter).monthlyCost, 10);
    for (const p of [there, back]) expect(valid(p)).toEqual([]);
  });

  it("remembers the weather and the choices of every season", () => {
    let p = exampleProject();
    p = projectReducer(p, { type: "setSeason", season: "summer", plan: { ...suggestedPlan(p, "summer"), airing: false } });
    p = projectReducer(p, { type: "setClimate", patch: { warmestC: 31 } });
    p = projectReducer(p, { type: "setSeason", season: "winter" });
    expect(p.climate).toEqual(exampleProject().climate);
    p = projectReducer(p, { type: "setSeason", season: "summer" });
    expect(p.climate.warmestC).toBe(31);
    expect(p.seasons.summer!.airing).toBe(false);
  });

  it("summer temperatures typed in winter move to summer, and winter gets its own weather back", () => {
    let p = projectReducer(exampleProject(), { type: "setClimate", patch: { coldestC: 16, warmestC: 28 } });
    expect(seasonOf(p.climate)).toBe("summer");
    const climate = withTemperatures("summer", p.climate);
    expect(climate.sunshineHours).toBe(usualClimate("summer").sunshineHours);
    p = projectReducer(p, { type: "setSeason", season: "summer", plan: suggestedPlan(p, "summer", climate), weatherMoves: true });
    expect(p.climate).toMatchObject({ coldestC: 16, warmestC: 28, season: "summer" });
    expect(p.seasons.winter!.climate.warmestC).toBeLessThan(10);
  });

  it("only the weather: the house is used as before", () => {
    const p = exampleProject();
    const climate = usualClimate("spring");
    const plain = inSeason(p, "spring", plainPlan(climate));
    expect(simulateHouse(plain).monthlyCost).toBeCloseTo(simulateHouse({ ...p, climate }).monthlyCost, 10);
  });

  it("recognises the season of a temperature", () => {
    for (const season of SEASONS) expect(seasonOf(usualClimate(season))).toBe(season);
  });

  it("an outdoor pool rests in winter", () => {
    const p = exampleProject();
    p.house.garden = [newAppliance("pool")];
    expect(simulateHouse(inSeason({ ...p, climate: usualClimate("summer") }, "winter")).garden!.kWh).toBe(0);
    expect(simulateHouse(inSeason(p, "summer")).garden!.kWh).toBeGreaterThan(1);
  });
});

describe("advice and comparison", () => {
  it("tells to use the house as in summer when it is summer", () => {
    const p = { ...exampleProject(), climate: { ...usualClimate("summer"), season: "winter" as const } };
    const result = simulateHouse(p);
    const idea = ideasFor(p, result).find((i) => i.id === "summer")!;
    const advice = tryIdea(p, result, idea)!;
    expect(advice.forComfort).toBe(true);
    expect(comfortable(advice.project)).toBe(6);
    expect(advice.project.climate.season).toBe("summer");
    expect(valid(advice.project)).toEqual([]);
  });

  it("tells to open the windows when they stay shut, and to heat when it is too cold", () => {
    const p = exampleProject();
    const shut = inSeason(p, "summer", { ...suggestedPlan(p, "summer"), airing: false });
    expect(ideasFor(shut, simulateHouse(shut)).map((i) => i.id)).toContain("airing");
    const cold = inSeason(p, "spring", { ...suggestedPlan(p, "spring"), heating: false, climate: { ...usualClimate("spring"), coldestC: 0, warmestC: 8 } });
    expect(ideasFor(cold, simulateHouse(cold)).map((i) => i.id)).toContain("heating-on");
  });

  it("does not talk about saving heating while the heating is off", () => {
    const heatingIdeas = (p: Project) => ideasFor(p, simulateHouse(p)).filter((i) => ["cooler", "smart", "thermostat", "heat-pump"].includes(i.id)).length;
    expect(heatingIdeas(exampleProject())).toBeGreaterThan(0);
    expect(heatingIdeas(inSeason(exampleProject(), "summer"))).toBe(0);
  });

  it("shows a comfortable range in summer and one wanted temperature in winter", () => {
    const winter = simulateHouse(exampleProject()).rooms[0];
    expect(comfortRange(winter.heat)).toBeNull();
    const summer = simulateHouse(inSeason(exampleProject(), "summer")).rooms;
    for (const room of summer) {
      const range = comfortRange(room.heat)!;
      expect(range.low[0]).toBeLessThanOrEqual(18);
      expect(range.high[0]).toBeGreaterThanOrEqual(26);
      expect(comfortText(room).text).toMatch(/^Comfortable/);
    }
  });

  it("compares all seasons without changing the house", () => {
    const p = exampleProject();
    const snapshot = structuredClone(p);
    const list = compareSeasons(p);
    expect(p).toEqual(snapshot);
    expect(list.map((s) => [s.season, s.suggested])).toEqual([["winter", false], ["spring", true], ["summer", true]]);
    expect(list.every((s) => s.comfortable === 6)).toBe(true);
    expect(list[0].monthlyCost).toBeGreaterThan(list[2].monthlyCost);
  });

  it("a house without rooms can change its season too", () => {
    const p = mapProjectRooms(exampleProject(), (r) => r);
    const empty = { ...p, house: { ...p.house, floors: [] } };
    for (const s of SEASONS) expect(valid(inSeason(empty, s))).toEqual([]);
  });
});
