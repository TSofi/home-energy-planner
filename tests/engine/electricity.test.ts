import { describe, expect, it } from "vitest";
import { DAY_END, DAY_START, operation, outdoorCurve, simulateDay, simulateHouseDay, sunDay, type Appliance, type Project, type PanelGroup, type SolarPanels } from "../../src/engine";
import { glampingSite } from "../../src/domain/testData";
import { newPanelGroup } from "../../src/domain/defaults";
import { newAppliance } from "../../src/domain/factories";
import { validateProject } from "../../src/domain/validate";
import { appliance, climate, project, squareRoom } from "./helpers";

const ALL_DAY = [{ start: "00:00", end: "24:00" }];
const panels = (patch: Partial<PanelGroup> = {}, batteryKWh = 0): SolarPanels => ({ groups: [newPanelGroup({ peakKW: 4, ...patch })], batteryKWh, sellPrice: null });
const PANELS = panels();
const sum = (w: number[]) => w.reduce((a, b) => a + b, 0) / 60_000;

function house(appliances: Appliance[], grid: boolean, solar: SolarPanels | null, patch = {}): Project {
  const p = project([squareRoom({ areaM2: 16, appliances })], 0.3);
  return {
    ...p,
    climate: climate({ coldestC: 0, warmestC: 8, sunshineHours: 8, season: "spring", ...patch }),
    options: { sun: false, people: false },
    house: { ...p.house, electricity: { grid, solar } },
  };
}
const heater = (patch: Partial<Appliance> = {}): Appliance => ({ ...appliance(2000, ALL_DAY), type: "heater", thermostat: true, ...patch });

describe("solar panels", () => {
  it("give a typical amount: about 4-7 kWh per kW on a clear summer day, 1.5-4 in winter", () => {
    const perKW = (season: "summer" | "winter") =>
      simulateDay(house([], true, panels({ peakKW: 1 }), { season, sunshineHours: 24 })).solarKWh;
    expect(perKW("summer")).toBeGreaterThan(4);
    expect(perKW("summer")).toBeLessThan(7);
    expect(perKW("winter")).toBeGreaterThan(1.5);
    expect(perKW("winter")).toBeLessThan(4);
  });

  it("panels facing south give more than north", () => {
    const kWh = (faces: PanelGroup["faces"]) => simulateDay(house([], true, panels({ faces }))).solarKWh;
    expect(kWh("S")).toBeGreaterThan(1.5 * kWh("N"));
  });

  it.each([[true, 0], [true, 8], [false, 0], [false, 8]])("no electricity appears or is lost (grid %s, battery %s kWh)", (grid, batteryKWh) => {
    const fridge = { ...appliance(60, ALL_DAY), type: "fridge" as const };
    const lamp = appliance(200, [{ start: "18:00", end: "23:00" }], 3);
    const onlySolar = heater({ source: "solar" });
    const p = house([fridge, lamp, heater(), onlySolar], grid, { ...PANELS, batteryKWh });
    const day = simulateHouseDay(p.house, outdoorCurve(p.climate), 10, { light: sunDay(p.climate) });
    const used = [...day.electricW.values()].reduce((total, w) => total + sum(w), 0);
    const delivered = sum(day.gridW) + sum(day.solarW) - sum(day.solarUnusedW);
    expect(used).toBeGreaterThan(1);
    if (batteryKWh === 0) expect(used).toBeCloseTo(delivered, 8);
    else {
      // The battery loses about 5% on the way in and out; over a settled day it ends as it began.
      expect(used).toBeLessThan(delivered);
      expect(used).toBeGreaterThan(delivered - 0.11 * batteryKWh - 0.05);
      expect(Math.abs(day.batteryKWh[1439] - day.batteryKWh[0])).toBeLessThan(0.05 * batteryKWh);
    }
    for (const list of [day.gridW, day.solarUnusedW, day.batteryKWh]) expect(Math.min(...list)).toBeGreaterThanOrEqual(-1e-6);
    expect(Math.max(...day.batteryKWh)).toBeLessThanOrEqual(batteryKWh + 1e-6);
    if (!grid) expect(sum(day.gridW)).toBe(0);
  });

  it("the costs of all objects add up to the bill", () => {
    const r = simulateDay(house([heater(), appliance(500, [{ start: "08:00", end: "20:00" }]), heater({ source: "solar" })], true, { ...PANELS, batteryKWh: 3 }));
    expect(r.gridKWh).toBeGreaterThan(0);
    expect(r.electricityCost).toBeCloseTo(r.gridKWh * 0.3, 8);
    expect(r.appliances.reduce((total, a) => total + a.cost, 0)).toBeCloseTo(r.dailyCost, 6);
    expect(r.appliances[2].cost).toBe(0);
  });

  it("a room heated only by the sun is warm in the day and cools at night; a battery helps", () => {
    const room = (batteryKWh: number) => simulateDay(house([heater({ source: "solar" })], true, { ...PANELS, batteryKWh })).rooms[0].heat;
    const without = room(0);
    expect(without.maxC).toBeGreaterThan(20.5);
    expect(without.minC).toBeLessThan(19);
    expect(room(15).minC).toBeGreaterThan(without.minC + 1);
    // On the grid the same heater holds the room.
    expect(simulateDay(house([heater()], true, PANELS)).rooms[0].heat.minC).toBeGreaterThan(20.9);
  });

  it("next to a gas radiator the solar heater works first and gas gives the rest", () => {
    const gas = { kind: "gas" as const, pricePerUnit: 1, unit: "m³", efficiency: 1 };
    const run = (list: Appliance[]) => {
      const p = house(list, true, PANELS);
      return simulateDay({ ...p, house: { ...p.house, heatSources: [gas] } });
    };
    const both = run([heater({ source: "gas" }), heater({ source: "solar" })]);
    const only = run([heater({ source: "gas" })]);
    expect(both.rooms[0].heat.minC).toBeGreaterThan(20.9);
    expect(both.fuels[0].kWh).toBeLessThan(0.85 * only.fuels[0].kWh);
    expect(both.appliances[1].kWh + both.fuels[0].kWh).toBeCloseTo(only.fuels[0].kWh, 1);
  });
});

describe("a house without electricity", () => {
  it("electric objects do nothing; stoves still heat", () => {
    const p = house([heater(), appliance(60, ALL_DAY), { ...newAppliance("wood_stove"), source: "wood", fire: { start: "00:00", hours: 24, woodKg: 12, daysPerWeek: 7 } }], false, null);
    const r = simulateDay({ ...p, house: { ...p.house, heatSources: [{ kind: "wood", pricePerUnit: 90, unit: "stacked m³", efficiency: 0.7 }] } });
    expect(r.appliances.map((a) => a.noPower)).toEqual([true, true, false]);
    expect(r.totalKWh).toBe(0);
    expect(r.electricityCost).toBe(0);
    expect(r.rooms[0].heat.minC).toBeGreaterThan(15);
    expect(r.fuels[0].kWh).toBeCloseTo(12 * 4.1, 6);
  });

  it("a stove without its fuel stays cold", () => {
    const r = simulateDay(house([newAppliance("wood_stove")], true, null));
    expect(r.appliances[0]).toMatchObject({ noPower: true, kWh: 0, fuelKWh: 0 });
    expect(r.rooms[0].heat.availableHeatW).toBe(0);
  });

  it("the glamping example is valid, uses no electricity, and shows how warm the tents get", () => {
    const site = glampingSite();
    const check = validateProject(site);
    expect(check.ok ? [] : check.errors).toEqual([]);
    const r = simulateDay(site);
    expect(r.totalKWh).toBe(0);
    expect(r.dailyCost).toBeGreaterThan(0);
    const [tent, , hut] = r.rooms;
    expect(tent.heat.neededHeatW).toBeGreaterThan(5 * hut.heat.neededHeatW);
  });
});

describe("used some times a day", () => {
  const minutes = (a: Appliance) => operation(a).reduce((x, y) => x + y, 0);
  it("runs exactly as long as entered, in the daytime, in separate uses", () => {
    for (const [times, each] of [[1, 5], [4, 4], [3, 2.5], [10, 7], [2, 400], [0, 5], [3, 0]]) {
      const a = { ...appliance(2000, []), use: { times, minutes: each } };
      expect(minutes(a)).toBeCloseTo(times * each, 8);
      const on = operation(a);
      expect(on.every((x) => x >= 0 && x <= 1)).toBe(true);
      expect(on.slice(0, DAY_START).every((x) => x === 0)).toBe(true);
      expect(on.slice(DAY_END).every((x) => x === 0)).toBe(true);
    }
    const on = operation({ ...appliance(2000, []), use: { times: 4, minutes: 4 } });
    expect(on.filter((x, m) => x > 0 && on[m - 1] === 0)).toHaveLength(4);
  });

  it("a kettle with 2000 W used 4 times for 4 minutes needs 0.53 kWh", () => {
    expect(simulateDay(project([squareRoom({ appliances: [newAppliance("kettle")] })])).totalKWh).toBeCloseTo((2 * 16) / 60, 8);
  });

  it("never runs longer than a day", () => {
    expect(minutes({ ...appliance(100, []), use: { times: 50, minutes: 60 } })).toBeCloseTo(1440, 6);
  });
});
