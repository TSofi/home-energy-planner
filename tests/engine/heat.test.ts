import { describe, expect, it } from "vitest";
import {
  INSULATION_LEVELS,
  MAX_FLOOR_ABOVE_ROOM_C,
  advance,
  buildThermalNetwork,
  heatDemandW,
  heatFlowInto,
  heatFlows,
  outdoorCurve,
  simulateCooling,
  simulateDay,
  simulateHouseDay,
  toFastNetwork,
  type Appliance,
  type House,
  type InsulationLevel,
  type Room,
  type ThermalNetwork,
} from "../../src/engine";
import { appliance, climate, houseOf, project, squareRoom, type SquareRoom } from "./helpers";

const ALL_DAY = [{ start: "00:00", end: "24:00" }];

const makeRoom = (patch: SquareRoom = {}, appliances: Appliance[] = []) => squareRoom({ areaM2: 16, appliances, ...patch });
function heater(powerW: number, patch: Partial<Appliance> = {}): Appliance {
  return { ...appliance(powerW, ALL_DAY), type: "heater", thermostat: true, ...patch };
}
const constant = (value: number) => new Array<number>(1440).fill(value);

/** One minute of a house with one room that gets `watts` of heat. */
function step(net: ThermalNetwork, temps: Float64Array, watts: number, outsideC: number, groundC: number) {
  const fast = toFastNetwork(net);
  const flows = new Float64Array(temps.length);
  heatFlows(fast, temps, outsideC, groundC, flows);
  advance(fast, temps, flows, [watts], 60);
}

/** Time constant of a house with one room, in hours: heat stored per degree / heat lost per degree. */
function tauHours(house: House): number {
  const [node] = buildThermalNetwork(house).nodes;
  return node.capacity / (node.toOutside + node.toGround) / 3600;
}

describe("cooling after the heating stops, against the exact exponential curve", () => {
  const OUTSIDE = -5;
  const START = 21;

  it.each(INSULATION_LEVELS)("%s insulation follows T_out + (T_start - T_out) * exp(-t / tau) for four days", (insulation) => {
    const r = makeRoom({ insulation, targetTempC: START });
    const house = houseOf([r]);
    const tau = tauHours(house);
    const temps = simulateCooling(house, { outsideC: OUTSIDE, groundC: OUTSIDE, hours: 96 }).get(r.id)!;
    for (let minute = 0; minute <= 96 * 60; minute += 10) {
      const exact = OUTSIDE + (START - OUTSIDE) * Math.exp(-minute / 60 / tau);
      expect(Math.abs(temps[minute] - exact)).toBeLessThan(insulation === "none" ? 0.06 : 0.02);
    }
  });

  it("a tent cools down within an hour or two, a house takes a day", () => {
    const hoursToHalf = (insulation: InsulationLevel) => {
      const r = makeRoom({ insulation, targetTempC: 20 });
      const t = simulateCooling(houseOf([r]), { outsideC: 0, groundC: 0, hours: 96 }).get(r.id)!;
      return t.findIndex((x) => x < 10) / 60;
    };
    expect(hoursToHalf("none")).toBeLessThan(1);
    expect(hoursToHalf("low")).toBeGreaterThan(4);
    expect(hoursToHalf("high")).toBeGreaterThan(15);
  });

  it("loses heat quickly at first, then slower and slower, by the same factor every hour", () => {
    const r = makeRoom({ insulation: "low", targetTempC: START });
    const house = houseOf([r]);
    const temps = simulateCooling(house, { outsideC: OUTSIDE, groundC: OUTSIDE, hours: 48 }).get(r.id)!;
    const drops = Array.from({ length: 48 }, (_, h) => temps[h * 60] - temps[(h + 1) * 60]);
    const factor = Math.exp(-1 / tauHours(house));
    for (let h = 1; h < drops.length; h++) {
      expect(drops[h]).toBeLessThan(drops[h - 1]);
      expect(drops[h] / drops[h - 1]).toBeCloseTo(factor, 3);
    }
    expect(drops[0]).toBeGreaterThan(3 * drops[24]);
    expect(temps.at(-1)!).toBeGreaterThan(OUTSIDE);
  });

  it("depends on the outdoor temperature: twice the difference loses heat twice as fast", () => {
    const r = makeRoom({ targetTempC: 20 });
    const firstHour = (outsideC: number) => {
      const t = simulateCooling(houseOf([r]), { outsideC, groundC: outsideC, hours: 1 }).get(r.id)!;
      return t[0] - t[60];
    };
    expect(firstHour(0) / firstHour(10)).toBeCloseTo(2, 6);
    expect(firstHour(20)).toBeCloseTo(0, 10);
    expect(firstHour(30)).toBeLessThan(0); // warmer outside: the room warms up
  });

  it("with a different ground temperature it settles between outdoors and ground", () => {
    const r = makeRoom({ insulation: "low" });
    const house = houseOf([r]);
    const [n] = buildThermalNetwork(house).nodes;
    const end = (n.toOutside * OUTSIDE + n.toGround * 10) / (n.toOutside + n.toGround);
    const temps = simulateCooling(house, { outsideC: OUTSIDE, groundC: 10, hours: 72 }).get(r.id)!;
    for (const h of [1, 6, 24, 72]) {
      expect(Math.abs(temps[h * 60] - (end + (21 - end) * Math.exp(-h / tauHours(house))))).toBeLessThan(0.02);
    }
  });

  it("two connected rooms match the exact two-exponential solution", () => {
    // Equal rooms: their average decays with tau, their difference decays faster.
    const a = makeRoom({ targetTempC: 24 });
    const b = makeRoom({ targetTempC: 10 });
    const house = houseOf([a, b]);
    const [n] = buildThermalNetwork(house).nodes;
    const loss = n.toOutside + n.toGround;
    const link = n.links[0].conductance;
    expect(link).toBeGreaterThan(0);
    const temps = simulateCooling(house, { outsideC: 0, groundC: 0, hours: 48 });
    for (const h of [0, 1, 5, 12, 24, 48]) {
      const mean = 17 * Math.exp((-h * 3600 * loss) / n.capacity);
      const half = 7 * Math.exp((-h * 3600 * (loss + 2 * link)) / n.capacity);
      expect(Math.abs(temps.get(a.id)![h * 60] - (mean + half))).toBeLessThan(0.02);
      expect(Math.abs(temps.get(b.id)![h * 60] - (mean - half))).toBeLessThan(0.02);
    }
  });

  it("a very small room stays stable", () => {
    const r = makeRoom({ areaM2: 0.2, ceilingHeightM: 20, insulation: "low", outsideWalls: 4 });
    const temps = simulateCooling(houseOf([r]), { outsideC: 0, groundC: 0, hours: 24 }).get(r.id)!;
    temps.forEach((t, i) => {
      if (i > 0) expect(t).toBeLessThanOrEqual(temps[i - 1]);
      expect(t).toBeGreaterThanOrEqual(0);
    });
  });
});

describe("warming up", () => {
  it("constant heating power approaches T_out + P / G exponentially", () => {
    const house = houseOf([makeRoom()]);
    const net = buildThermalNetwork(house);
    const loss = net.nodes[0].toOutside + net.nodes[0].toGround;
    const temps = Float64Array.from([5]);
    for (let minute = 1; minute <= 48 * 60; minute++) {
      step(net, temps, 1000, 5, 5);
      if (minute % 360 === 0) {
        const exact = 5 + (1000 / loss) * (1 - Math.exp(-minute / 60 / tauHours(house)));
        expect(Math.abs(temps[0] - exact)).toBeLessThan(0.02);
      }
    }
  });

  it("the same heater warms a highly insulated room faster", () => {
    const after6h = (insulation: InsulationLevel) => {
      const net = buildThermalNetwork(houseOf([makeRoom({ insulation })]));
      const temps = Float64Array.from([5]);
      for (let m = 0; m < 360; m++) step(net, temps, 1500, -5, 5);
      return temps[0];
    };
    expect(after6h("high")).toBeGreaterThan(after6h("medium"));
    expect(after6h("medium")).toBeGreaterThan(after6h("low"));
  });
});

describe("insulation levels", () => {
  it("high insulation stays warm on about 30% of the heat low insulation needs", () => {
    for (const areaM2 of [8, 14, 24, 40]) {
      for (const outsideWalls of [1, 2, 3]) {
        const need = (insulation: InsulationLevel) => {
          const glass = { none: "single", low: "double_old", medium: "double", high: "triple" } as const;
          const r = makeRoom({ areaM2, outsideWalls, insulation, glass: glass[insulation] });
          return heatDemandW(houseOf([r]), -5, 10).get(r.id)!;
        };
        expect(need("high") / need("low")).toBeGreaterThan(0.2);
        expect(need("high") / need("low")).toBeLessThan(0.35);
        expect(need("medium")).toBeLessThan(need("low"));
      }
    }
  });
});

describe("house size and floors", () => {
  it("a room above protects the ceiling, a room below protects the floor", () => {
    const lone = makeRoom();
    const alone = heatDemandW(houseOf([lone]), -5, 5).get(lone.id)!;
    const [bottom, top] = [makeRoom(), makeRoom()];
    const stacked = heatDemandW(houseOf([bottom], [top]), -5, 5);
    expect(stacked.get(bottom.id)!).toBeLessThan(alone);
    expect(stacked.get(top.id)!).toBeLessThan(alone);
  });

  it("a bigger room needs more heat, but less per m²", () => {
    const need = (areaM2: number) => {
      const r = makeRoom({ areaM2 });
      return heatDemandW(houseOf([r]), -5, 5).get(r.id)!;
    };
    expect(need(40)).toBeGreaterThan(need(10));
    expect(need(40) / 40).toBeLessThan(need(10) / 10);
  });

  it("heat leaving one room arrives in the other (links are symmetric)", () => {
    const house = houseOf([makeRoom({ areaM2: 9 }), makeRoom({ areaM2: 30 }, [heater(500, { type: "floor_heating" })])], [makeRoom({ areaM2: 20 }), makeRoom()]);
    const net = buildThermalNetwork(house);
    net.nodes.forEach((node, i) => {
      for (const l of node.links) {
        const back = net.nodes[l.node].links.filter((x) => x.node === i).reduce((s, x) => s + x.conductance, 0);
        expect(back).toBeCloseTo(l.conductance, 10);
      }
    });
  });

  it("a basement loses heat to the ground instead of the air", () => {
    const r = makeRoom();
    const house = houseOf([r]);
    house.floors[0].level = -1;
    const [n] = buildThermalNetwork(house).nodes;
    const [g] = buildThermalNetwork(houseOf([r])).nodes;
    expect(n.toGround).toBeGreaterThan(g.toGround);
    expect(n.toOutside).toBeLessThan(g.toOutside);
  });
});

describe("outdoor temperature", () => {
  it("is coldest at 05:00, warmest at 15:00 and smooth over midnight", () => {
    const curve = outdoorCurve(climate({ coldestC: -4, warmestC: 6 }));
    expect(curve[300]).toBeCloseTo(-4, 10);
    expect(curve[900]).toBeCloseTo(6, 10);
    expect(Math.min(...curve)).toBeCloseTo(-4, 10);
    expect(Math.max(...curve)).toBeCloseTo(6, 10);
    expect(Math.abs(curve[0] - curve[1439])).toBeLessThan(0.05);
  });
});

describe("heating appliances", () => {
  const simulate = (rooms: Room[], outside: number, ground = outside) =>
    simulateDay({ ...project(rooms), climate: climate({ coldestC: outside, warmestC: outside, groundC: ground }) });

  it("a thermostat heater holds the wanted temperature with exactly the heat that is lost", () => {
    const r = makeRoom({}, [heater(3000)]);
    const result = simulate([r], -5);
    expect(result.rooms[0].heat.minC).toBeCloseTo(21, 3);
    expect(result.rooms[0].heat.maxC).toBeCloseTo(21, 3);
    const need = heatDemandW(houseOf([r]), -5, -5).get(r.id)!;
    expect(result.totalKWh).toBeCloseTo((need * 24) / 1000, 3);
    expect(result.heatingKWh).toBeCloseTo(result.totalKWh, 10);
    expect(result.appliances[0].onMinutes).toBeCloseTo((1440 * need) / 3000, 1);
  });

  it("reports the higher peak of real on/off thermostats", () => {
    const result = simulate([makeRoom({}, [heater(3000)])], -5);
    expect(result.peakW).toBeLessThan(3000);
    expect(result.worstCasePeakW).toBe(3000);
  });

  it("a heater that is too weak runs all day and the room stays colder", () => {
    const r = makeRoom({ insulation: "low" }, [heater(500)]);
    const { heat } = simulate([r], -5).rooms[0];
    const [n] = buildThermalNetwork(houseOf([r])).nodes;
    expect(heat.availableHeatW).toBeLessThan(heat.neededHeatW);
    expect(Math.abs(heat.maxC - (-5 + 500 / (n.toOutside + n.toGround)))).toBeLessThan(0.05);
  });

  it("every heating type warms the room; the more efficient air conditioner uses a third", () => {
    const kWh = (patch: Partial<Appliance>) => simulate([makeRoom({}, [heater(2000, patch)])], 5).totalKWh;
    const radiator = kWh({ type: "heater" });
    expect(kWh({ type: "garage_heater" })).toBeCloseTo(radiator, 6);
    expect(kWh({ type: "ac", acMode: "heat" })).toBeCloseTo(radiator / 3, 6);
    // A warm floor also loses some extra heat into the ground.
    expect(kWh({ type: "floor_heating" })).toBeGreaterThan(radiator);
    expect(kWh({ type: "floor_heating" })).toBeLessThan(radiator * 1.25);
  });

  it("several heaters in one room are all counted", () => {
    const weak = () => heater(500);
    const one = simulate([makeRoom({ insulation: "low" }, [weak()])], -5).rooms[0].heat;
    const two = simulate([makeRoom({ insulation: "low" }, [weak(), weak()])], -5).rooms[0].heat;
    expect(two.availableHeatW).toBe(1000);
    expect(two.minC).toBeGreaterThan(one.minC + 5);
  });

  it("a heated garage saves heat in the room next to it", () => {
    const living = () => makeRoom({}, [heater(3000)]);
    const garage = (heaters: Appliance[]) => makeRoom({ insulation: "low", targetTempC: 10 }, heaters);
    const cold = simulate([living(), garage([])], -10);
    const warm = simulate([living(), garage([heater(3000, { type: "garage_heater" })])], -10);
    expect(warm.rooms[1].heat.minC).toBeCloseTo(10, 2);
    expect(cold.rooms[1].heat.maxC).toBeLessThan(10);
    expect(warm.rooms[0].heat.heatingKWh).toBeLessThan(cold.rooms[0].heat.heatingKWh);
  });

  it("floor heating holds the room, limits the floor temperature and keeps warming after it is off", () => {
    const floor = (schedule: Appliance["schedule"]) => heater(1600, { type: "floor_heating", schedule });
    const steady = makeRoom({ insulation: "high" }, [floor(ALL_DAY)]);
    const day = simulateHouseDay(houseOf([steady]), constant(0), 8);
    expect(Math.min(...day.tempC.get(steady.id)!)).toBeGreaterThan(20.8);
    expect(Math.max(...day.tempC.get(steady.id)!)).toBeLessThan(21.2);

    const morning = makeRoom({ insulation: "low" }, [floor([{ start: "04:00", end: "08:00" }])]);
    const d = simulateHouseDay(houseOf([morning]), constant(0), 8);
    const floorT = d.floorTempC.get(morning.id)!;
    const roomT = d.tempC.get(morning.id)!;
    expect(Math.max(...floorT)).toBeLessThanOrEqual(21 + MAX_FLOOR_ABOVE_ROOM_C + 1e-6);
    expect(floorT[8 * 60 + 30]).toBeGreaterThan(roomT[8 * 60 + 30]); // off for 30 min, still gives heat
  });

  it("cooling holds a hot room at the wanted temperature and never runs in a cold one", () => {
    const ac = () => heater(1500, { type: "ac", acMode: "cool" });
    const summer = simulate([makeRoom({ targetTempC: 24 }, [ac()])], 35, 24);
    expect(summer.rooms[0].heat.maxC).toBeCloseTo(24, 2);
    expect(summer.heatingKWh).toBeGreaterThan(0);
    expect(simulate([makeRoom({ targetTempC: 24 }, [ac()])], 0).heatingKWh).toBe(0);
  });

  it("without a thermostat it uses full power for its whole schedule, whatever the temperature", () => {
    const plain = heater(1000, { thermostat: false, schedule: [{ start: "06:00", end: "08:00" }] });
    expect(simulate([makeRoom({}, [plain])], 30).totalKWh).toBeCloseTo(2, 10);
  });

  it("lamps, TV and fridge warm the room too, so the heater needs less", () => {
    const tv = { ...appliance(200, ALL_DAY), type: "tv" as const };
    const without = simulate([makeRoom({}, [heater(3000)])], 0).heatingKWh;
    const withTv = simulate([makeRoom({}, [heater(3000), tv])], 0).heatingKWh;
    expect(without - withTv).toBeCloseTo(4.8, 3);
  });

  it("no heat is created or lost: over a settled day, heat given equals heat lost", () => {
    const rooms = [
      makeRoom({ insulation: "low" }, [heater(1500, { schedule: [{ start: "06:00", end: "22:00" }] })]),
      makeRoom({ areaM2: 30, insulation: "high" }, [heater(1200, { type: "floor_heating" })]),
      makeRoom({ targetTempC: 8 }, []),
    ];
    const house = houseOf(rooms);
    const outside = outdoorCurve(climate({ coldestC: -8, warmestC: 2 }));
    const day = simulateHouseDay(house, outside, 9);
    const net = buildThermalNetwork(house);
    let lost = 0;
    let given = 0;
    for (let m = 0; m < 1440; m++) {
      const before = (m + 1439) % 1440;
      net.nodes.forEach((n) => {
        const t = (n.part === "room" ? day.tempC : day.floorTempC).get(n.roomId)![before];
        lost += n.toOutside * (t - outside[m]) + n.toGround * (t - 9);
      });
      for (const r of rooms) for (const a of r.appliances) given += day.share.get(a.id)![m] * a.powerW;
    }
    expect(given).toBeGreaterThan(0);
    expect(Math.abs(given - lost) / lost).toBeLessThan(0.002);
  });

  it("starts and ends the day at the same temperature", () => {
    const r = makeRoom({ insulation: "high", outsideWalls: 1 }, [heater(800, { schedule: [{ start: "06:00", end: "12:00" }] })]);
    const t = simulateHouseDay(houseOf([r]), constant(0), 8).tempC.get(r.id)!;
    const net = buildThermalNetwork(houseOf([r]));
    const next = t[1439] + (heatFlowInto(net, [t[1439]], 0, 0, 8) * 60) / net.nodes[0].capacity;
    expect(Math.abs(next - t[0])).toBeLessThan(0.01);
  });
});
