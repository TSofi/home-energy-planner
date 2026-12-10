import { describe, expect, it } from "vitest";
import { formatTime, isValidTime, parseTime, scheduleMask, timeRangeProblem } from "../../src/engine";

const onCount = (mask: Uint8Array) => mask.reduce((sum, on) => sum + on, 0);

describe("parseTime / formatTime", () => {
  it("converts between HH:MM and minutes", () => {
    expect(parseTime("00:00")).toBe(0);
    expect(parseTime("06:30")).toBe(390);
    expect(parseTime("23:59")).toBe(1439);
    expect(parseTime("24:00")).toBe(1440);
    expect(formatTime(390)).toBe("06:30");
    expect(formatTime(1440)).toBe("24:00");
  });

  it("rejects malformed times", () => {
    for (const bad of ["6:30", "24:01", "25:00", "12:60", "", "noon"]) {
      expect(() => parseTime(bad)).toThrow();
    }
    expect(isValidTime("24:00")).toBe(false);
    expect(isValidTime("24:00", true)).toBe(true);
  });
});

describe("scheduleMask", () => {
  it("includes the start minute and excludes the end minute", () => {
    const mask = scheduleMask([{ start: "06:00", end: "07:30" }]);
    expect(onCount(mask)).toBe(90);
    expect(mask[359]).toBe(0);
    expect(mask[360]).toBe(1);
    expect(mask[449]).toBe(1);
    expect(mask[450]).toBe(0);
  });

  it("wraps ranges that cross midnight", () => {
    const mask = scheduleMask([{ start: "22:00", end: "02:00" }]);
    expect(onCount(mask)).toBe(240);
    expect(mask[1319]).toBe(0);
    expect(mask[1320]).toBe(1);
    expect(mask[1439]).toBe(1);
    expect(mask[0]).toBe(1);
    expect(mask[119]).toBe(1);
    expect(mask[120]).toBe(0);
  });

  it("treats 00:00-24:00 as the whole day", () => {
    expect(onCount(scheduleMask([{ start: "00:00", end: "24:00" }]))).toBe(1440);
  });

  it("handles a range ending at midnight written as 00:00", () => {
    const mask = scheduleMask([{ start: "23:00", end: "00:00" }]);
    expect(onCount(mask)).toBe(60);
    expect(mask[1439]).toBe(1);
    expect(mask[0]).toBe(0);
  });

  it("merges overlapping ranges instead of double counting", () => {
    const mask = scheduleMask([
      { start: "08:00", end: "10:00" },
      { start: "09:00", end: "11:00" },
    ]);
    expect(onCount(mask)).toBe(180);
  });

  it("ignores zero-length ranges and empty schedules", () => {
    expect(onCount(scheduleMask([{ start: "10:00", end: "10:00" }]))).toBe(0);
    expect(onCount(scheduleMask([]))).toBe(0);
  });
});

describe("timeRangeProblem", () => {
  it("accepts valid ranges and explains invalid ones", () => {
    expect(timeRangeProblem({ start: "22:00", end: "02:00" })).toBeNull();
    expect(timeRangeProblem({ start: "00:00", end: "24:00" })).toBeNull();
    expect(timeRangeProblem({ start: "10:00", end: "10:00" })).toMatch(/same/);
    expect(timeRangeProblem({ start: "24:00", end: "02:00" })).toMatch(/start/);
    expect(timeRangeProblem({ start: "01:00", end: "1:00" })).toMatch(/end/);
  });
});
