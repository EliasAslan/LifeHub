import { describe, expect, it } from "vitest";
import type { HabitOccurrenceRecord, HabitRecord } from "./repo/types";
import {
  evaluateWeeklyQuotaHabit,
  isPastReminderGrace,
  isUnconfirmedExpired,
} from "./scheduling-engine";

function makeWeeklyHabit(overrides: Partial<HabitRecord> = {}): HabitRecord {
  return {
    userId: "owner",
    id: "h-cal",
    goalId: "g-fit",
    title: "Calisthenics session",
    timeOfDay: "afternoon",
    mode: "weekly_quota",
    scheduleRuleJson: {
      weeklyTarget: 3,
      icon: "dumbbell",
      goalLabel: "Fitness",
    },
    reminderTime: "16:30",
    durationMinutes: 45,
    minRestDays: 1,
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
    habitId: "h-cal",
    logicalDate: "2026-12-07",
    scheduledTime: "16:30",
    status: "completed",
    rescheduledTo: null,
    source: "manual",
    externalId: null,
    resolvedAt: 1,
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
    ...overrides,
  };
}

describe("scheduling-engine", () => {
  it("blocks consecutive training day with rest_day when minRestDays=1", () => {
    const habit = makeWeeklyHabit({ minRestDays: 1 });
    const occs = [makeOccurrence({ logicalDate: "2026-12-07", status: "completed" })];

    const hint = evaluateWeeklyQuotaHabit(habit, "2026-12-08", occs);
    expect(hint.status).toBe("rest_day");
    expect(hint.completedThisWeek).toBe(1);
    expect(hint.weeklyTarget).toBe(3);
    expect(hint.nextValidDate).toBe("2026-12-09");
    expect(hint.reason).toContain("Rest day respected");
  });

  it("allows session once minRestDays have elapsed", () => {
    const habit = makeWeeklyHabit({ minRestDays: 1 });
    const occs = [makeOccurrence({ logicalDate: "2026-12-07", status: "completed" })];

    const hint = evaluateWeeklyQuotaHabit(habit, "2026-12-09", occs);
    expect(hint.status).toBe("ready");
    expect(hint.completedThisWeek).toBe(1);
    expect(hint.nextValidDate).toBe("2026-12-09");
  });

  it("acknowledges same-day completion when weekly quota is not yet full", () => {
    const habit = makeWeeklyHabit({
      scheduleRuleJson: { weeklyTarget: 3 },
      minRestDays: 1,
    });
    const occs = [makeOccurrence({ logicalDate: "2026-12-09", status: "completed" })];

    const hint = evaluateWeeklyQuotaHabit(habit, "2026-12-09", occs);
    expect(hint.status).toBe("ready");
    expect(hint.completedThisWeek).toBe(1);
    expect(hint.reason).toBe("Done today (1/3 this week)");
  });

  it("reports quota_met once weekly target is reached", () => {
    const habit = makeWeeklyHabit({
      scheduleRuleJson: { weeklyTarget: 3 },
      minRestDays: 1,
    });
    const occs = [
      makeOccurrence({ id: "o1", logicalDate: "2026-12-07" }),
      makeOccurrence({ id: "o2", logicalDate: "2026-12-09" }),
      makeOccurrence({ id: "o3", logicalDate: "2026-12-11" }),
    ];

    const hint = evaluateWeeklyQuotaHabit(habit, "2026-12-12", occs);
    expect(hint.status).toBe("quota_met");
    expect(hint.completedThisWeek).toBe(3);
    expect(hint.nextValidDate).toBe("2026-12-14");
  });

  it("expires unconfirmed items only at 48h+ (2+ logical days)", () => {
    expect(isUnconfirmedExpired("2026-12-09", "2026-12-09")).toBe(false);
    expect(isUnconfirmedExpired("2026-12-08", "2026-12-09")).toBe(false);
    expect(isUnconfirmedExpired("2026-12-07", "2026-12-09")).toBe(true);
    expect(isUnconfirmedExpired("2026-12-06", "2026-12-09")).toBe(true);
  });

  it("detects when local time passes reminderTime + grace period", () => {
    expect(
      isPastReminderGrace("07:00", new Date(2026, 11, 9, 7, 30), 45)
    ).toBe(false);
    expect(
      isPastReminderGrace("07:00", new Date(2026, 11, 9, 7, 45), 45)
    ).toBe(true);
    expect(
      isPastReminderGrace("22:30", new Date(2026, 11, 10, 1, 0), 45, 4)
    ).toBe(true);
    expect(isPastReminderGrace(null, new Date(2026, 11, 9, 12, 0), 45)).toBe(
      false
    );
  });
});
