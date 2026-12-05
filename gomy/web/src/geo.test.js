import { describe, expect, it } from "vitest";
import { DEMO_TRIPS, inKlangValley } from "./geo.js";

describe("inKlangValley", () => {
  it("accepts KL and the bounds edges", () => {
    expect(inKlangValley(3.139, 101.6869)).toBe(true);
    expect(inKlangValley(2.5, 101.2)).toBe(true);
    expect(inKlangValley(3.6, 102.0)).toBe(true);
  });
  it("rejects places outside", () => {
    expect(inKlangValley(1.3521, 103.8198)).toBe(false); // Singapore
    expect(inKlangValley(3.139, 100.5)).toBe(false);
    expect(inKlangValley(3.61, 101.6)).toBe(false);
    expect(inKlangValley(2.49, 101.6)).toBe(false);
    expect(inKlangValley(3.1, 102.01)).toBe(false);
  });
  it("rejects non-numbers", () => {
    expect(inKlangValley(NaN, 101.6)).toBe(false);
    expect(inKlangValley(undefined, 101.6)).toBe(false);
  });
});

describe("DEMO_TRIPS", () => {
  it("has the three trips, all inside the valley", () => {
    expect(DEMO_TRIPS.map((t) => t.label)).toEqual([
      "APU to KLCC",
      "KL Sentral to Bukit Bintang",
      "UM to Bukit Bintang",
    ]);
    for (const t of DEMO_TRIPS) {
      expect(inKlangValley(t.from.lat, t.from.lon)).toBe(true);
      expect(inKlangValley(t.to.lat, t.to.lon)).toBe(true);
    }
  });
});
