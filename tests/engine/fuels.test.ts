import { describe, expect, it } from "vitest";
import { simulateDay, type Appliance, type HeatSource, type Project } from "../../src/engine";
import { appliance, climate, project, squareRoom } from "./helpers";

const ALL_DAY = [{ start: "00:00", end: "24:00" }];
const GAS: HeatSource = { kind: "gas", pricePerUnit: 1.2, unit: "m³", efficiency: 0.9 };
const PUMP: HeatSource = { kind: "heat_pump", pricePerUnit: 0, unit: "", efficiency: 4 };

function heated(source: HeatSource | undefined, patch: Partial<Appliance> = {}): Project {
  const heater: Appliance = { ...appliance(3000, ALL_DAY), type: "heater", thermostat: true, ...(source && { source: source.kind }), ...patch };
  const p = project([squareRoom({ areaM2: 20, appliances: [heater] })], 0.3);
  return { ...p, climate: climate({ coldestC: -5, warmestC: 2 }), house: { ...p.house, heatSources: source ? [source] : [] } };
}

describe("heat sources", () => {
  const electric = simulateDay(heated(undefined));

  it("a gas radiator keeps the room just as warm, without using electricity", () => {
    const gas = simulateDay(heated(GAS));
    expect(gas.rooms[0].heat.tempC).toEqual(electric.rooms[0].heat.tempC);
    expect(gas.totalKWh).toBe(0);
    expect(gas.peakW).toBe(0);
    expect(gas.worstCasePeakW).toBe(0);
  });

  it("gas use is heat / efficiency, and 10 kWh are 1 m³", () => {
    const gas = simulateDay(heated(GAS));
    const kWh = electric.totalKWh / 0.9;
    expect(gas.fuels).toEqual([{ kind: "gas", unit: "m³", kWh: expect.closeTo(kWh, 6), amount: expect.closeTo(kWh / 10, 6), cost: expect.closeTo((kWh / 10) * 1.2, 6) }]);
    expect(gas.electricityCost).toBe(0);
    expect(gas.dailyCost).toBeCloseTo((kWh / 10) * 1.2, 6);
    expect(gas.monthlyCost).toBeCloseTo(gas.dailyCost * 30, 6);
    expect(gas.appliances[0].cost).toBeCloseTo(gas.dailyCost, 10);
    expect(gas.rooms[0].cost).toBeCloseTo(gas.dailyCost, 10);
  });

  it("a price per kWh gives the same cost as the matching price per m³", () => {
    const perKWh = simulateDay(heated({ ...GAS, unit: "kWh", pricePerUnit: 0.12 }));
    expect(perKWh.dailyCost).toBeCloseTo(simulateDay(heated(GAS)).dailyCost, 8);
  });

  it("a heat pump uses electricity, divided by its efficiency", () => {
    const pump = simulateDay(heated(PUMP));
    expect(pump.totalKWh).toBeCloseTo(electric.totalKWh / 4, 8);
    expect(pump.fuels).toEqual([]);
    expect(pump.worstCasePeakW).toBeCloseTo(750, 8);
    expect(pump.dailyCost).toBeCloseTo(electric.dailyCost / 4, 8);
  });

  it("a water boiler can run on gas", () => {
    const p = heated(GAS, { type: "boiler", thermostat: undefined, schedule: [{ start: "06:00", end: "07:00" }] });
    expect(simulateDay(p).fuels[0].kWh).toBeCloseTo(3 / 0.9, 8);
  });

  it("appliances that cannot burn fuel ignore the source", () => {
    const p = heated(GAS, { type: "tv", thermostat: undefined });
    expect(simulateDay(p).totalKWh).toBeCloseTo(72, 8);
  });
});
