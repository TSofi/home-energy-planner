import { describe, expect, it } from "vitest";
import { buildThermalNetwork, simulateDay, wantedLimits, type Appliance, type Project, type Room } from "../../src/engine";
import { newDoor } from "../../src/domain/defaults";
import { comfortOf } from "../../src/domain/comfort";
import { appliance, climate, houseOf, project, squareRoom } from "./helpers";

const ALL_DAY = [{ start: "00:00", end: "24:00" }];
const heater = (patch: Partial<Appliance> = {}): Appliance => ({ ...appliance(4000, ALL_DAY), type: "heater", thermostat: true, ...patch });

describe("smart heating control", () => {
  const evening = { adults: 2, children: 0, schedule: [{ start: "17:00", end: "22:00" }] };
  const run = (smart: boolean, patch: Partial<Room> = {}) => {
    const p = project([squareRoom({ areaM2: 20, insulation: "low", people: evening, appliances: [heater()], ...patch })]);
    const house = { ...p.house, smartHeating: smart ? { setbackC: 4 } : null };
    return simulateDay({ ...p, house, climate: climate({ coldestC: -3, warmestC: 3 }) });
  };

  it("the room is cooler while nobody is there, but warm when somebody comes", () => {
    const { heat } = run(true).rooms[0];
    for (let m = 17 * 60; m < 22 * 60; m++) expect(heat.tempC[m]).toBeGreaterThan(20.5);
    expect(Math.min(...heat.tempC)).toBeLessThan(18);
    expect(Math.min(...heat.tempC)).toBeGreaterThan(16.5);
    // Cool and empty is not uncomfortable.
    expect(["ok", "warm"]).toContain(comfortOf(heat));
  });

  it("saves energy", () => {
    expect(run(true).heatingKWh).toBeLessThan(0.93 * run(false).heatingKWh);
  });

  it("stops heaters without a thermostat, and keeps rooms without known people at their temperature", () => {
    const plain = { appliances: [heater({ thermostat: false })], people: { adults: 0, children: 0, schedule: [] } };
    expect(run(false, plain).rooms[0].heat.maxC).toBeGreaterThan(30);
    const smart = run(true, plain).rooms[0].heat;
    expect(smart.maxC).toBeLessThan(21.1);
    expect(smart.minC).toBeGreaterThan(20.9);
  });

  it("starts to heat 2 hours early, also over midnight", () => {
    const room = squareRoom({ people: { adults: 1, children: 0, schedule: [{ start: "01:00", end: "06:00" }] } });
    const { low, heatTo } = wantedLimits(room, { ...houseOf([room]), smartHeating: { setbackC: 3 } });
    expect([low[30], low[60], low[359], low[360]]).toEqual([18, 21, 21, 18]);
    expect([heatTo[22 * 60 + 59], heatTo[23 * 60], heatTo[359], heatTo[360]]).toEqual([18, 21, 21, 18]);
  });
});

describe("open doors between rooms", () => {
  const withDoor = (room: Room, door: { leadsTo?: string; open?: boolean }): Room => ({
    ...room,
    walls: room.walls.map((w, i) => (i === 3 ? { ...w, doors: [newDoor("inside", { ...door, widthCm: 80, heightCm: 200 })] } : w)),
  });
  const two = () => [squareRoom({ id: "a", areaM2: 20, appliances: [heater({ thermostat: false, powerW: 2500 })] }), squareRoom({ id: "b", areaM2: 15, appliances: [] })];
  const temps = (rooms: Room[]) => {
    const p: Project = { ...project(rooms), climate: climate({ coldestC: 0, warmestC: 0 }) };
    return simulateDay(p).rooms.map((r) => r.heat.maxC);
  };
  const between = (rooms: Room[]) => {
    const net = buildThermalNetwork(houseOf(rooms));
    return net.nodes[net.roomNode.get("a")!].links.filter((l) => l.node === net.roomNode.get("b")).reduce((sum, l) => sum + l.conductance, 0);
  };

  it("let heat into the other room: the warm one gets cooler, the cold one warmer", () => {
    const [a, b] = two();
    const [warm, cold] = temps([a, b]);
    const [warm2, cold2] = temps([withDoor(a, { leadsTo: "b", open: true }), b]);
    expect(warm2).toBeLessThan(warm - 1);
    expect(cold2).toBeGreaterThan(cold + 1);
    expect(warm2).toBeGreaterThan(cold2);
  });

  it("a closed door, or one that leads nowhere in particular, changes nothing", () => {
    const [a, b] = two();
    for (const door of [{}, { leadsTo: "b" }, { leadsTo: "b", open: false }, { leadsTo: "gone", open: true }, { leadsTo: "a", open: true }]) {
      expect(between([withDoor(a, door), b])).toBeCloseTo(between([a, b]), 10);
    }
  });

  it("the same door drawn in both rooms counts once", () => {
    const [a, b] = two();
    const one = between([withDoor(a, { leadsTo: "b", open: true }), b]);
    const both = between([withDoor(a, { leadsTo: "b", open: true }), withDoor(b, { leadsTo: "a", open: true })]);
    expect(both).toBeCloseTo(one, 10);
    expect(one - between([a, b])).toBeCloseTo(1.6 * 60, 8);
  });
});
