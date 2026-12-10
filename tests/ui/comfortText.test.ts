import { describe, expect, it } from "vitest";
import type { RoomGains, RoomHeatResult } from "../../src/engine";
import { comfortText } from "../../src/ui/components/HeatResults";

const gains: RoomGains = { heatersW: [], appliancesW: [], peopleW: [], sunW: [], poolW: [], airingW: [] };

/** A room that has its lowest and its highest temperature in one minute each. */
const heat = (patch: Partial<RoomHeatResult>) => {
  const { targetTempC = 21, minC = targetTempC, maxC = targetTempC } = patch;
  const wanted = [targetTempC, targetTempC];
  const base = { heatingKWh: 0, heatingFuelKWh: 0, gains, neededHeatW: 800, availableHeatW: 1500, availableCoolW: 0 };
  return { heat: { ...base, ...patch, targetTempC, minC, maxC, tempC: [minC, maxC], wantedLowC: wanted, wantedHighC: wanted } };
};

describe("comfortText", () => {
  it("says why a room is not at its wanted temperature", () => {
    expect(comfortText(heat({}))).toEqual({ ok: true, text: "Stays at the wanted temperature" });
    expect(comfortText(heat({ minC: 12, availableHeatW: 0 })).text).toBe("No heating: drops to 12.0 °C");
    expect(comfortText(heat({ minC: 18, availableHeatW: 500 })).text).toBe("Heating too weak: drops to 18.0 °C");
    expect(comfortText(heat({ minC: 18 })).text).toBe("Heating is not on long enough: drops to 18.0 °C");
    expect(comfortText(heat({ maxC: 27 })).text).toBe("Gets too warm: up to 27.0 °C");
    expect(comfortText(heat({ maxC: 27, availableCoolW: 900 })).text).toContain("cooling is too weak");
    expect(comfortText(heat({ targetTempC: 7, minC: 19, maxC: 23.5 }))).toEqual({ ok: true, text: "Warmer than wanted: up to 23.5 °C" });
  });
});
