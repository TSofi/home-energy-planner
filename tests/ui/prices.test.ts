import { describe, expect, it } from "vitest";
import { newHeatSource } from "../../src/domain/defaults";
import { heatPrice } from "../../src/ui/pages/TariffPage";

describe("what 1 kWh of heat costs", () => {
  it("counts the energy in one unit and the losses", () => {
    expect(heatPrice(undefined, 0.3)).toBeCloseTo(0.3, 9);
    // 1 m³ of gas has 10 kWh.
    expect(heatPrice({ ...newHeatSource("gas"), pricePerUnit: 1.1, efficiency: 0.92 }, 0.3)).toBeCloseTo(0.11 / 0.92, 9);
    expect(heatPrice({ ...newHeatSource("heat_pump"), efficiency: 3 }, 0.3)).toBeCloseTo(0.1, 9);
  });

  it("does not depend on the unit it is sold in", () => {
    const wood = { ...newHeatSource("wood"), efficiency: 0.7 };
    expect(heatPrice({ ...wood, unit: "kg", pricePerUnit: 0.25 }, 0)).toBeCloseTo(heatPrice({ ...wood, unit: "stacked m³", pricePerUnit: (0.25 * 1700) / 4.1 }, 0), 9);
  });
});
