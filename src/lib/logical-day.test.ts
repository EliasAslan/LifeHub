import { describe, expect, it } from "vitest";
import { getLogicalDate } from "./logical-day";

describe("getLogicalDate", () => {
  it("maps pre-cutoff times (02:30) to the previous logical day", () => {
    const dt = new Date(2026, 11, 9, 2, 30, 0); // Dec 9, 02:30
    expect(getLogicalDate(dt, 4)).toBe("2026-12-08");
  });

  it("maps exact cutoff hour (04:00) to the current logical day", () => {
    const dt = new Date(2026, 11, 9, 4, 0, 0); // Dec 9, 04:00
    expect(getLogicalDate(dt, 4)).toBe("2026-12-09");
  });

  it("handles month rollover before cutoff", () => {
    const dt = new Date(2026, 2, 1, 1, 15, 0); // Mar 1, 01:15 (non-leap year)
    expect(getLogicalDate(dt, 4)).toBe("2026-02-28");
  });

  it("handles year rollover before cutoff", () => {
    const dt = new Date(2027, 0, 1, 3, 59, 0); // Jan 1, 2027 03:59
    expect(getLogicalDate(dt, 4)).toBe("2026-12-31");
  });
});
