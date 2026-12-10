import { describe, expect, it } from "vitest";
import type { RoomGains, RoomHeatResult } from "../../src/engine";
import { comfortText } from "../../src/ui/components/HeatResults";

const gains: RoomGains = { heatersW: [], appliancesW: [], peopleW: [], sunW: [], poolW: [] };

const heat = (patch: Partial<RoomHeatResult>) => ({
  heat: { targetTempC: 21, tempC: [], minC: 21, maxC: 21, heatingKWh: 0, heatingFuelKWh: 0, gains, neededHeatW: 800, availableHeatW: 1500, availableCoolW: 0, ...patch },
});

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
