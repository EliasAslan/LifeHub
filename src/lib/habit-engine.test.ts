import { describe, expect, it } from "vitest";
import {
  addDays,
  buildWeekSummary,
  formatFriendlyDate,
  getWeekDates,
  shouldHabitOccurOnDate,
} from "./habit-engine";
import type { HabitOccurrenceRecord, HabitRecord } from "./repo/types";

function makeHabit(overrides: Partial<HabitRecord> = {}): HabitRecord {
  return {
    userId: "owner",
    id: "h1",
    goalId: null,
    title: "Stretch",
    timeOfDay: "morning",
    mode: "fixed",
    scheduleRuleJson: { icon: "stretch", goalLabel: "Routine" },
    reminderTime: "07:00",
    durationMinutes: 15,
    minRestDays: 0,
    externalMatchKey: null,
    paused: false,
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
    ...overrides,
  };
}

function makeOccurrence(
  overrides: Partial<HabitOccurrenceRecord> = {}
): HabitOccurrenceRecord {
  return {
    userId: "owner",
    id: "o1",
    habitId: "h1",
    logicalDate: "2026-12-09",
    scheduledTime: "07:00",
    status: "open",
    rescheduledTo: null,
    source: "manual",
    externalId: null,
    resolvedAt: null,
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
    ...overrides,
  };
}

describe("habit-engine", () => {
  it("computes Monday–Sunday week dates even when anchor is a Sunday", () => {
    // 2026-12-13 is a Sunday; Monday of that week is 2026-12-07
    expect(getWeekDates("2026-12-13")).toEqual([
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
      "2026-12-13",
    ]);
  });

  it("handles addDays across month and year boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("formats friendly display dates cleanly", () => {
    expect(formatFriendlyDate("2026-12-09")).toBe("Wed, Dec 9");
  });

  it("respects paused, deletedAt, and daysOfWeek schedule rules", () => {
    expect(shouldHabitOccurOnDate(makeHabit({ paused: true }), "2026-12-09")).toBe(
      false
    );
    expect(
      shouldHabitOccurOnDate(makeHabit({ deletedAt: 12345 }), "2026-12-09")
    ).toBe(false);

    // 2026-12-09 is Wednesday (jsDay = 3)
    const monWedFri = makeHabit({
      scheduleRuleJson: { daysOfWeek: [1, 3, 5] },
    });
    expect(shouldHabitOccurOnDate(monWedFri, "2026-12-09")).toBe(true);
    expect(shouldHabitOccurOnDate(monWedFri, "2026-12-10")).toBe(false);
  });

  it("builds week summary dots for done, partial, today, and none", () => {
    const habits = [
      makeHabit({ id: "h1" }),
      makeHabit({ id: "h2", title: "Read" }),
    ];
    const occs = [
      makeOccurrence({
        id: "m1",
        habitId: "h1",
        logicalDate: "2026-12-07",
        status: "completed",
      }),
      makeOccurrence({
        id: "m2",
        habitId: "h2",
        logicalDate: "2026-12-07",
        status: "completed",
      }),
      makeOccurrence({
        id: "t1",
        habitId: "h1",
        logicalDate: "2026-12-08",
        status: "completed",
      }),
    ];

    const summary = buildWeekSummary("2026-12-09", "2026-12-09", habits, occs);
    expect(summary[0]).toMatchObject({ date: "2026-12-07", status: "done" });
    expect(summary[1]).toMatchObject({ date: "2026-12-08", status: "partial" });
    expect(summary[2]).toMatchObject({ date: "2026-12-09", status: "today" });
    expect(summary[3]).toMatchObject({ date: "2026-12-10", status: "none" });
  });
});
