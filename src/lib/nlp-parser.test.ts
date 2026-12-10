import { describe, expect, it } from "vitest";
import { parseQuickInput } from "./nlp-parser";

describe("nlp-parser", () => {
  it("parses tomorrow, 24h time, and !high priority cleanly", () => {
    const parsed = parseQuickInput(
      "Physics problem set tomorrow 17:00 !high",
      "2026-12-10"
    );

    expect(parsed.cleanTitle).toBe("Physics problem set");
    expect(parsed.date).toBe("2026-12-11");
    expect(parsed.dateLabel).toBe("Tomorrow");
    expect(parsed.time).toBe("17:00");
    expect(parsed.priority).toBe("high");
    expect(parsed.tokens.map((t) => t.kind)).toEqual([
      "priority",
      "date",
      "time",
    ]);
  });

  it("parses duration and weekday + 12h time", () => {
    const parsed = parseQuickInput(
      "Call dentist fri 2pm 20m",
      "2026-12-10" // Thursday
    );

    expect(parsed.cleanTitle).toBe("Call dentist");
    expect(parsed.date).toBe("2026-12-11");
    expect(parsed.time).toBe("14:00");
    expect(parsed.durationMinutes).toBe(20);
    expect(parsed.priority).toBe("normal");
  });

  it("handles plain titles without tokens", () => {
    const parsed = parseQuickInput("Morning stretching", "2026-12-10");
    expect(parsed.cleanTitle).toBe("Morning stretching");
    expect(parsed.tokens).toHaveLength(0);
    expect(parsed.date).toBeNull();
    expect(parsed.time).toBeNull();
  });
});
