import { describe, expect, it } from "vitest";
import { applianceProfile, simulateDay, type Project } from "../../src/engine";
import { appliance, project, room, climate } from "./helpers";

describe("energy = power x time", () => {
  it("1000 W for one hour is 1 kWh", () => {
    const result = simulateDay(project([room([appliance(1000, [{ start: "06:00", end: "07:00" }])])]));
    expect(result.totalKWh).toBeCloseTo(1, 10);
    expect(result.appliances[0].kWh).toBeCloseTo(1, 10);
    expect(result.appliances[0].onMinutes).toBe(60);
  });

  it("2000 W for 90 minutes is 3 kWh (boiler 06:00-07:30)", () => {
    const result = simulateDay(project([room([appliance(2000, [{ start: "06:00", end: "07:30" }])])]));
    expect(result.totalKWh).toBeCloseTo(3, 10);
  });

  it("a load running all day: 100 W x 24 h = 2.4 kWh", () => {
    const result = simulateDay(project([room([appliance(100, [{ start: "00:00", end: "24:00" }])])]));
    expect(result.totalKWh).toBeCloseTo(2.4, 10);
  });

  it("produces a 1440-minute profile with the right values", () => {
    const profile = applianceProfile(appliance(1500, [{ start: "12:00", end: "12:10" }], 3));
    expect(profile).toHaveLength(1440);
    expect(profile[719]).toBe(3);
    expect(profile[720]).toBe(1500);
    expect(profile[729]).toBe(1500);
    expect(profile[730]).toBe(3);
  });
});

describe("schedules crossing midnight", () => {
  it("counts both parts of the range", () => {
    // 22:00-02:00 is 4 hours at 1500 W = 6 kWh
    const result = simulateDay(project([room([appliance(1500, [{ start: "22:00", end: "02:00" }])])]));
    expect(result.totalKWh).toBeCloseTo(6, 10);
    expect(result.totalW[1439]).toBe(1500);
    expect(result.totalW[0]).toBe(1500);
    expect(result.totalW[120]).toBe(0);
  });
});

describe("standby power", () => {
  it("draws standby outside the schedule", () => {
    // on 1 h at 100 W = 0.1 kWh, standby 23 h at 5 W = 0.115 kWh
    const result = simulateDay(project([room([appliance(100, [{ start: "20:00", end: "21:00" }], 5)])]));
    expect(result.totalKWh).toBeCloseTo(0.215, 10);
  });

  it("draws only standby when there is no schedule", () => {
    // 2 W x 24 h = 0.048 kWh
    const result = simulateDay(project([room([appliance(2000, [], 2)])]));
    expect(result.totalKWh).toBeCloseTo(0.048, 10);
    expect(result.peakW).toBe(2);
  });
});

describe("empty house", () => {
  it("a house without floors uses nothing and costs nothing", () => {
    const empty: Project = {
      schemaVersion: 3,
      house: { id: "h", name: "Empty", topFaces: "N", heatSources: [], floors: [] },
      tariff: { pricePerKWh: 0.3, currency: "EUR" },
      climate: climate(),
      options: { sun: true, people: true },
    };
    const result = simulateDay(empty);
    expect(result.totalKWh).toBe(0);
    expect(result.dailyCost).toBe(0);
    expect(result.monthlyCost).toBe(0);
    expect(result.peakW).toBe(0);
    expect(result.totalW).toHaveLength(1440);
    expect(result.totalW.every((w) => w === 0)).toBe(true);
    expect(result.appliances).toEqual([]);
    expect(result.rooms).toEqual([]);
  });

  it("a room without appliances is listed with 0 kWh", () => {
    const result = simulateDay(project([room([], "Hall")]));
    expect(result.rooms).toHaveLength(1);
    expect(result.rooms[0]).toMatchObject({ name: "Hall", kWh: 0, cost: 0 });
  });
});

describe("aggregation", () => {
  it("sums appliances into rooms and the house", () => {
    const kitchen = room(
      [
        appliance(2000, [{ start: "07:00", end: "07:06" }]), // 0.2 kWh
        appliance(1000, [{ start: "18:00", end: "19:00" }]), // 1 kWh
      ],
      "Kitchen",
    );
    const bath = room([appliance(2000, [{ start: "06:00", end: "07:30" }])], "Bathroom"); // 3 kWh
    const result = simulateDay(project([kitchen, bath]));

    expect(result.rooms.find((r) => r.name === "Kitchen")!.kWh).toBeCloseTo(1.2, 10);
    expect(result.rooms.find((r) => r.name === "Bathroom")!.kWh).toBeCloseTo(3, 10);
    expect(result.totalKWh).toBeCloseTo(4.2, 10);
  });

  it("the load curve is the sum of the appliance profiles, and finds the peak", () => {
    const result = simulateDay(
      project([
        room([
          appliance(1000, [{ start: "06:00", end: "08:00" }]),
          appliance(500, [{ start: "07:00", end: "09:00" }], 10),
        ]),
      ]),
    );
    expect(result.totalW[6 * 60]).toBe(1010);
    expect(result.totalW[7 * 60]).toBe(1500);
    expect(result.totalW[8 * 60]).toBe(500);
    expect(result.totalW[10 * 60]).toBe(10);
    expect(result.peakW).toBe(1500);
    expect(result.peakMinute).toBe(7 * 60);
  });
});

describe("cost", () => {
  it("multiplies energy by the flat price", () => {
    // 4 kWh x 0.25 EUR = 1 EUR per day, 30 EUR per month
    const result = simulateDay(project([room([appliance(2000, [{ start: "10:00", end: "12:00" }])])], 0.25));
    expect(result.dailyCost).toBeCloseTo(1, 10);
    expect(result.monthlyCost).toBeCloseTo(30, 10);
    expect(result.appliances[0].cost).toBeCloseTo(1, 10);
    expect(result.rooms[0].cost).toBeCloseTo(1, 10);
    expect(result.currency).toBe("EUR");
  });

  it("uses the given number of days per month", () => {
    const result = simulateDay(project([room([appliance(1000, [{ start: "10:00", end: "11:00" }])])], 0.5), {
      daysPerMonth: 31,
    });
    expect(result.monthlyCost).toBeCloseTo(15.5, 10);
  });

  it("a zero price gives zero cost but still counts energy", () => {
    const result = simulateDay(project([room([appliance(1000, [{ start: "10:00", end: "11:00" }])])], 0));
    expect(result.totalKWh).toBeCloseTo(1, 10);
    expect(result.dailyCost).toBe(0);
  });
});
