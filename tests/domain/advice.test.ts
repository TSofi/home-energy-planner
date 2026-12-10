import { describe, expect, it } from "vitest";
import type { Project } from "../../src/engine";
import { simulateHouse } from "../../src/domain/simulateHouse";
import { ideasFor, judge, lossPerM2, solarAdvice, tryIdea, type Advice } from "../../src/domain/advice";
import { newPool, newSolarPanels } from "../../src/domain/defaults";
import { exampleProject } from "../../src/domain/exampleHouse";
import { newAppliance } from "../../src/domain/factories";
import { mapProjectRooms } from "../../src/domain/heating";
import { SCENARIOS, glampingSite, randomHouse } from "../../src/domain/testData";
import { validateProject } from "../../src/domain/validate";
import { projectFromJson } from "../../src/storage/jsonTransfer";
import v5 from "../fixtures/project-v5.json";

function adviceFor(project: Project): Advice[] {
  const result = simulateHouse(project);
  return ideasFor(project, result).flatMap((idea) => tryIdea(project, result, idea) ?? []);
}
const find = (list: Advice[], id: string) => list.find((a) => a.id === id);

describe("judgement", () => {
  it("tells good from bad insulation", () => {
    const grade = (insulation: "low" | "medium" | "high") => {
      const p = mapProjectRooms(exampleProject(), (r) => ({ ...r, insulation }));
      return judge(p, simulateHouse(p)).find((v) => v.topic === "heat")!.grade;
    };
    expect([grade("low"), grade("medium"), grade("high")]).toEqual(["poor", "fair", "good"]);
  });

  it("names the rooms that are too cold", () => {
    const p = mapProjectRooms(exampleProject(), (r) => (r.id === "r-kids" ? { ...r, appliances: [] } : r));
    const comfort = judge(p, simulateHouse(p)).find((v) => v.topic === "comfort")!;
    expect(comfort.text).toContain("too cold: Kids' room");
    expect(judge(exampleProject(), simulateHouse(exampleProject())).find((v) => v.topic === "comfort")!.grade).toBe("good");
  });

  it("an empty house has nothing to judge", () => {
    const p = { ...exampleProject(), house: { ...exampleProject().house, floors: [] } };
    expect(judge(p, simulateHouse(p))).toEqual([]);
    expect(lossPerM2(p)).toBeNull();
    expect(adviceFor(p)).toEqual([]);
  });
});

describe("improvements", () => {
  it("the promised saving is what the changed house really saves", () => {
    const p = exampleProject();
    const before = simulateHouse(p).monthlyCost;
    const list = adviceFor(p);
    expect(list.length).toBeGreaterThan(3);
    for (const a of list) expect(before - simulateHouse(a.project).monthlyCost).toBeCloseTo(a.savedPerMonth, 8);
    expect(find(list, "insulate-all")!.savedPerMonth).toBeGreaterThan(find(list, "insulate-one")!.savedPerMonth);
  });

  it("a cold room gets a heater that is strong enough", () => {
    const p = mapProjectRooms(exampleProject(), (r) => (r.id === "r-kids" ? { ...r, appliances: [] } : r));
    const radiator = find(adviceFor(p), "radiators")!;
    expect(radiator).toMatchObject({ forComfort: true, fixedRooms: ["Kids' room"] });
  });

  it("an open pool is told to get a cover", () => {
    const p = exampleProject();
    p.house.garden = [{ ...newAppliance("pool"), pool: { ...newPool(), cover: false } }];
    // In winter the heater is too weak for the open pool: the cover makes the water warmer.
    expect(find(adviceFor(p), "pool-cover")!.forComfort).toBe(true);
    // In summer it saves heating.
    p.climate = { ...p.climate, season: "summer", coldestC: 14, warmestC: 24, sunshineHours: 8 };
    expect(find(adviceFor(p), "pool-cover")!.savedPerMonth).toBeGreaterThan(50);
  });

  it("a perfect house in mild weather gets no advice that does not help", () => {
    for (const a of adviceFor(randomHouse("summer", 5))) expect(a.forComfort || a.savedPerMonth >= 1).toBe(true);
  });

  it("all suggested houses are valid, for any house", () => {
    const houses = [glampingSite(), ...SCENARIOS.flatMap((s) => [1, 2].map((seed) => randomHouse(s, seed)))];
    for (const p of houses) {
      for (const idea of ideasFor(p, simulateHouse(p))) {
        const check = validateProject(idea.change(p));
        expect(check.ok ? [] : [idea.id, ...check.errors]).toEqual([]);
      }
    }
  });
});

describe("a room that is too hot because of the fire", () => {
  const winter = (woodKg: number): Project => {
    const result = projectFromJson(JSON.stringify(v5));
    if (!result.ok) throw new Error(result.errors.join("\n"));
    const p = result.project;
    p.climate = { ...p.climate, coldestC: -12, warmestC: -4 };
    p.house.floors[0].rooms[1].appliances.find((a) => a.fire)!.fire!.woodKg = woodKg;
    return p;
  };

  it("is not cooled in winter: the advice is less wood", () => {
    const p = winter(10);
    const verdict = judge(p, simulateHouse(p)).find((v) => v.topic === "comfort")!;
    expect(verdict.text).toContain("Living room (39 °C, because of: Wood stove / fireplace)");
    const list = adviceFor(p);
    expect(find(list, "ac")).toBeUndefined();
    expect(find(list, "shutters")).toBeUndefined();
    const less = find(list, "less-wood-r-living")!;
    expect(less).toMatchObject({ fixedRooms: ["Living room"], now: "10 kg in 5 hours" });
    // Half a kilo more would already be too much.
    const kg = less.project.house.floors[0].rooms[1].appliances.find((a) => a.fire)!.fire!.woodKg;
    expect(simulateHouse(winter(kg)).rooms[1].heat.maxC).toBeLessThanOrEqual(26);
    expect(simulateHouse(winter(kg + 0.5)).rooms[1].heat.maxC).toBeGreaterThan(26);
  });

  it("can share its heat through an open door, or get a smart control", () => {
    const list = adviceFor(winter(10));
    expect(find(list, "open-door-r-living")!.forComfort).toBe(true);
    expect(find(list, "smart")!.savedPerMonth).toBeGreaterThan(1);
  });

  it("in a heatwave an air conditioner is still suggested", () => {
    expect(find(adviceFor(randomHouse("heatwave", 3)), "ac")).toBeDefined();
  });
});

describe("what it is like now", () => {
  it("names the insulation before and after", () => {
    const all = find(adviceFor(exampleProject()), "insulate-all")!;
    expect(all.title).toBe("Better insulation: High instead of Medium in Kitchen, Living room and Bathroom; Medium instead of Low in Garage");
    expect(all.now).toBe("Medium in Kitchen, Living room and Bathroom; High in Bedroom and Kids' room; Low in Garage");
  });
});

describe("left-over solar power", () => {
  const summer = (peakKW: number, sellPrice: number | null = null, grid = true): Project => {
    const p = exampleProject();
    p.climate = { ...p.climate, season: "summer", coldestC: 14, warmestC: 25, sunshineHours: 12 };
    p.house.electricity = { grid, solar: { ...newSolarPanels({ peakKW }), sellPrice } };
    return p;
  };
  const advice = (p: Project) => solarAdvice(p, simulateHouse(p));

  it("a small amount is stored, a big amount can be sold", () => {
    expect(advice(summer(2))).toBe("store");
    expect(advice(summer(10))).toBe("sell");
    expect(advice(summer(10, 0.08))).toBe("none"); // already sold
    expect(advice(summer(10, null, false))).not.toBe("sell"); // nobody to sell to
    expect(advice(exampleProject())).toBe("none");
  });

  it("the suggested battery really lowers the bill", () => {
    expect(find(adviceFor(summer(4)), "battery")!.savedPerMonth).toBeGreaterThan(20);
  });
});
