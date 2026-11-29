import { describe, expect, it } from "vitest";
import { placementKnownBands } from "../../src/shared/assessment";

const b = (band: "1" | "2" | "3" | "4" | "5" | "6" | "7-9", known: number, total = 6) => ({ band, known, total });

describe("bands a placement shows as known (play-test fix C3)", () => {
  it("counts up from HSK 1 while each band is at least 80% known", () => {
    expect(placementKnownBands([b("1", 1), b("2", 0.85), b("3", 0.5), b("4", 0.9)])).toEqual(["1", "2"]);
  });

  it("needs HSK 1 first, and skips bands that weren't asked", () => {
    expect(placementKnownBands([b("1", 0.7), b("2", 1)])).toEqual([]);
    expect(placementKnownBands([b("1", 1, 0), b("2", 1)])).toEqual([]);
    expect(placementKnownBands([])).toEqual([]);
  });
});
