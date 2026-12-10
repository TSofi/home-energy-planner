import { describe, expect, it } from "vitest";
import { fireDays, fireHeatW, simulateDay, withFires, type Appliance, type Fire, type HeatSource, type Project } from "../../src/engine";
import { newSolarPanels } from "../../src/domain/defaults";
import { newAppliance } from "../../src/domain/factories";
import { appliance, climate, houseOf, project, squareRoom } from "./helpers";

const WOOD: HeatSource = { kind: "wood", pricePerUnit: 0.25, unit: "kg", efficiency: 0.7 };
const stove = (fire: Partial<Fire> = {}): Appliance => ({
  ...newAppliance("wood_stove"),
  source: "wood",
  fire: { start: "17:00", hours: 5, woodKg: 6, daysPerWeek: 7, ...fire },
});
function heated(list: Appliance[]): Project {
  const p = project([squareRoom({ areaM2: 24, appliances: list })], 0.3);
  return { ...p, climate: climate({ coldestC: -5, warmestC: 2 }), house: { ...p.house, heatSources: [WOOD] } };
}

describe("wood stove", () => {
  it("the heat follows from the kilos: 6 kg in 5 hours are about 3.4 kW", () => {
    expect(fireHeatW(stove().fire!, WOOD)).toBeCloseTo((6 * 4.1 * 0.7 * 1000) / 5, 6);
    expect(fireHeatW(stove().fire!, undefined)).toBe(0);
    expect(fireHeatW(stove().fire!, { kind: "pellets", efficiency: 0.85 })).toBeGreaterThan(fireHeatW(stove().fire!, WOOD));
  });

  it("burns exactly the wood that was put in, also past midnight and all day", () => {
    for (const fire of [{}, { start: "22:00", hours: 6.5 }, { start: "19:00", hours: 5 }, { hours: 24 }, { hours: 0.5, woodKg: 1 }]) {
      const s = stove(fire);
      const r = simulateDay(heated([s]));
      expect(r.fuels[0].amount).toBeCloseTo(s.fire!.woodKg, 6);
      expect(r.appliances[0].onMinutes).toBeCloseTo(s.fire!.hours * 60, 6);
    }
  });

  it("has no thermostat: a big fire makes a small room hot", () => {
    expect(simulateDay(heated([stove({ woodKg: 15 })])).rooms[0].heat.maxC).toBeGreaterThan(25);
  });

  it("lit on 3 days a week, the month counts 3 days with and 4 days without the fire", () => {
    const radiator: Appliance = { ...appliance(4000, [{ start: "00:00", end: "24:00" }]), type: "heater", thermostat: true };
    const cost = (daysPerWeek: number) => simulateDay(heated([stove({ daysPerWeek }), radiator]));
    const [always, never, some] = [cost(7), cost(0), cost(3)];
    expect(some.monthlyCost).toBeCloseTo((3 * always.monthlyCost + 4 * never.monthlyCost) / 7, 8);
    // The day that is shown is one with a fire.
    expect(some.dailyCost).toBeCloseTo(always.dailyCost, 8);
    expect(some.appliances[0].monthlyCost).toBeCloseTo((some.appliances[0].cost * 30 * 3) / 7, 8);
    expect(some.appliances.reduce((sum, a) => sum + a.monthlyCost, 0)).toBeCloseTo(some.monthlyCost, 6);
    expect(never.appliances[0].fuelKWh).toBe(0);
  });

  it("several stoves share their days", () => {
    const house = houseOf([squareRoom({ appliances: [stove({ daysPerWeek: 2 }), stove({ daysPerWeek: 5 })] })]);
    const kinds = fireDays(house).map((k) => [k.days, withFires(house, k.isLit).floors[0].rooms[0].appliances.filter((a) => a.schedule.length > 0).length]);
    expect(kinds).toEqual([[2, 2], [3, 1], [2, 0]]);
    expect(fireDays(houseOf()).map((k) => k.days)).toEqual([7]);
  });
});

describe("selling solar power", () => {
  const base = (sellPrice: number | null, grid = true): Project => {
    const p = heated([]);
    return { ...p, house: { ...p.house, electricity: { grid, solar: { ...newSolarPanels({ peakKW: 3 }), sellPrice } } }, climate: climate({ sunshineHours: 8 }) };
  };
  it("pays for exactly the unused part, and only with a grid", () => {
    const sold = simulateDay(base(0.1));
    expect(sold.solarUnusedKWh).toBeGreaterThan(2);
    expect(sold.soldIncome).toBeCloseTo(sold.solarUnusedKWh * 0.1, 10);
    expect(sold.dailyCost).toBeCloseTo(-sold.soldIncome, 10);
    expect(sold.monthlyCost).toBeCloseTo(-30 * sold.soldIncome, 8);
    expect(simulateDay(base(null)).soldIncome).toBe(0);
    expect(simulateDay(base(0.1, false)).soldIncome).toBe(0);
  });
});
