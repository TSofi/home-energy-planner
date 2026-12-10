import { describe, expect, it } from "vitest";
import { heatBalance, poolCapacity, poolFlows, simulateDay, vapourPressure, type Appliance, type Climate, type Pool, type Project } from "../../src/engine";
import { newAppliance } from "../../src/domain/factories";
import { appliance, climate, project, squareRoom } from "./helpers";

const SUMMER: Partial<Climate> = { coldestC: 15, warmestC: 25, season: "summer", sunshineHours: 9, groundC: 14 };

function pool(patch: Partial<Pool> = {}, more: Partial<Appliance> = {}): Appliance {
  const a = newAppliance("pool");
  return { ...a, powerW: 15000, schedule: [{ start: "00:00", end: "24:00" }], pool: { ...a.pool!, ...patch }, ...more };
}
const inGarden = (a: Appliance, weather: Partial<Climate> = SUMMER): Project => {
  const p = project([]);
  return { ...p, climate: climate(weather), house: { ...p.house, garden: [a] } };
};
const water = (p: Project) => simulateDay(p).appliances[0].waterC!;

describe("swimming pool", () => {
  it("knows how much water and vapour there is", () => {
    // 6 × 3 × 1.4 m = 25 m³: warming it by 1 °C takes about 29 kWh.
    expect(poolCapacity(pool().pool!) / 3_600_000).toBeCloseTo(29.3, 1);
    expect(vapourPressure(20)).toBeCloseTo(2.34, 2);
  });

  it("holds the wanted temperature with exactly the heat it loses", () => {
    const p = inGarden(pool({ waterC: 28, cover: false, pumpW: 0 }), { coldestC: 12, warmestC: 12, season: "summer", sunshineHours: 0 });
    const dark = { ...p, climate: { ...p.climate, season: "winter" as const } };
    const r = simulateDay(dark);
    expect(Math.min(...r.appliances[0].waterC!)).toBeGreaterThan(27.95);
    const f = poolFlows(r.appliances[0] && p.house.garden[0].pool!, 28, 12, 10, false, true, 0);
    const lossKWh = ((f.toAir + f.evaporation + f.toGround) * 24) / 1000;
    // Even a grey winter day brings a little light into the water.
    expect(r.totalKWh).toBeLessThan(lossKWh);
    expect(r.totalKWh).toBeGreaterThan(0.9 * lossKWh);
  });

  it("a cover saves most of the heating", () => {
    const kWh = (cover: boolean) => simulateDay(inGarden(pool({ cover, pumpW: 0 }))).totalKWh;
    expect(kWh(true)).toBeLessThan(0.4 * kWh(false));
  });

  it("without a heater the water follows the weather, slowly", () => {
    const t = water(inGarden(pool({}, { powerW: 0 })));
    expect(Math.max(...t) - Math.min(...t)).toBeLessThan(2);
    expect(Math.min(...t)).toBeGreaterThan(18);
    const cold = water(inGarden(pool({}, { powerW: 0 }), { coldestC: 0, warmestC: 8, season: "winter", sunshineHours: 2 }));
    expect(Math.max(...cold)).toBeLessThan(12);
  });

  it("the pump uses its power while it runs, heater or not", () => {
    const r = simulateDay(inGarden(pool({ pumpW: 300 }, { powerW: 0, schedule: [{ start: "08:00", end: "18:00" }] })));
    expect(r.totalKWh).toBeCloseTo(3, 8);
    expect(r.garden!.kWh).toBeCloseTo(3, 8);
  });

  it("can run on a heat pump", () => {
    const p = inGarden(pool({ pumpW: 0 }, { source: "heat_pump" }));
    const pump = simulateDay({ ...p, house: { ...p.house, heatSources: [{ kind: "heat_pump", pricePerUnit: 0, unit: "", efficiency: 5 }] } });
    expect(pump.totalKWh).toBeCloseTo(simulateDay(inGarden(pool({ pumpW: 0 }))).totalKWh / 5, 2);
  });

  it("in a room it exchanges heat with the air, and the balance of the room still closes", () => {
    const heater = { ...appliance(9000, [{ start: "00:00", end: "24:00" }]), type: "heater" as const, thermostat: true };
    const hall = squareRoom({ areaM2: 60, targetTempC: 22, appliances: [pool({ waterC: 28, cover: false }), heater] });
    const p = { ...project([hall]), climate: climate({ coldestC: 0, warmestC: 5 }) };
    const r = simulateDay(p);
    const { gains } = r.rooms[0].heat;
    // 18 m² of water that is 6 °C warmer than the air.
    expect(gains.poolW[600]).toBeCloseTo(18 * 8 * 6, -1);
    let total = 0;
    let incoming = 0;
    for (let m = 0; m < 1440; m++) {
      for (const i of heatBalance(p.house, r, p.climate.groundC, hall.id, m)) {
        total += i.watts;
        if (i.watts > 0) incoming += i.watts;
      }
    }
    expect(Math.abs(total) / incoming).toBeLessThan(0.005);
  });
});
