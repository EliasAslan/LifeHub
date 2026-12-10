import { describe, expect, it } from "vitest";
import {
  buildDayTimeline,
  computeAdaptiveSuggestion,
  computeFreeWindows,
  dateTimeToEpochMs,
  expandEventsForDate,
  getMonthGridDates,
} from "./calendar-engine";
import type { EventRecord, TodayHabitItem } from "./repo/types";

function makeEvent(
  overrides: Partial<EventRecord> & {
    id: string;
    title: string;
    date: string;
    startTime: string;
    endTime: string;
  }
): EventRecord {
  const { date, startTime, endTime, ...rest } = overrides;
  return {
    userId: "owner",
    recurrenceRule: "none",
    kind: "event",
    source: "manual",
    externalId: null,
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
    ...rest,
    startAt: dateTimeToEpochMs(date, startTime),
    endAt: dateTimeToEpochMs(date, endTime),
  };
}

describe("calendar-engine", () => {
  it("expands none, daily, and weekly recurring events accurately", () => {
    const events: EventRecord[] = [
      makeEvent({
        id: "ev-once",
        title: "One-off meeting",
        date: "2026-03-10",
        startTime: "10:00",
        endTime: "11:00",
        recurrenceRule: "none",
      }),
      makeEvent({
        id: "ev-daily",
        title: "Protected downtime",
        date: "2026-03-09",
        startTime: "15:00",
        endTime: "16:30",
        recurrenceRule: "daily",
        kind: "protected_downtime",
      }),
      makeEvent({
        id: "ev-weekly",
        title: "Weekly lecture",
        date: "2026-03-03", // Tuesday
        startTime: "08:30",
        endTime: "10:30",
        recurrenceRule: "weekly",
      }),
    ];

    // Tuesday 2026-03-10 matches all three
    const tuesday = expandEventsForDate(events, "2026-03-10");
    expect(tuesday.map((e) => e.event.id)).toEqual([
      "ev-weekly",
      "ev-once",
      "ev-daily",
    ]);

    // Wednesday 2026-03-11 matches only daily
    const wednesday = expandEventsForDate(events, "2026-03-11");
    expect(wednesday.map((e) => e.event.id)).toEqual(["ev-daily"]);

    // Monday 2026-03-02 (before origin) matches none
    const before = expandEventsForDate(events, "2026-03-02");
    expect(before).toHaveLength(0);
  });

  it("computes merged free-time windows between busy blocks", () => {
    const free = computeFreeWindows(
      [
        { startMin: 8 * 60 + 30, endMin: 11 * 60 },
        { startMin: 10 * 60 + 30, endMin: 12 * 60 }, // overlaps
        { startMin: 15 * 60, endMin: 16 * 60 + 30 },
      ],
      7 * 60,
      23 * 60,
      20
    );

    expect(free.map((w) => `${w.startTime}-${w.endTime}`)).toEqual([
      "07:00-08:30",
      "12:00-15:00",
      "16:30-23:00",
    ]);
  });

  it("builds a chronological day timeline with past, active, and free blocks", () => {
    const events: EventRecord[] = [
      makeEvent({
        id: "ev-1",
        title: "Morning Lecture",
        date: "2026-03-10",
        startTime: "08:30",
        endTime: "11:00",
      }),
      makeEvent({
        id: "ev-2",
        title: "Protected downtime",
        date: "2026-03-10",
        startTime: "15:00",
        endTime: "16:30",
        kind: "protected_downtime",
      }),
    ];

    const nowDate = new Date(2026, 2, 10, 15, 30, 0); // 15:30 local
    const timeline = buildDayTimeline({
      selectedDate: "2026-03-10",
      todayDate: "2026-03-10",
      nowDate,
      settings: {
        wakingStart: "07:00",
        wakingEnd: "23:00",
        eodCheckinTime: "21:00",
      },
      events,
      habits: [],
      tasks: [],
    });

    const lecture = timeline.items.find((i) => i.eventId === "ev-1");
    const downtime = timeline.items.find((i) => i.eventId === "ev-2");
    const checkpoint = timeline.items.find((i) => i.kind === "checkpoint");

    expect(lecture?.temporalState).toBe("past");
    expect(downtime?.temporalState).toBe("active");
    expect(downtime?.elapsedPct).toBeGreaterThan(20);
    expect(checkpoint?.time).toBe("21:00");
    expect(timeline.freeWindows.length).toBeGreaterThanOrEqual(3);
  });

  it("computes adaptive suggestion matching open window and respecting rest days", () => {
    const freeWindows = computeFreeWindows(
      [{ startMin: 13 * 60, endMin: 16 * 60 + 30 }],
      7 * 60,
      23 * 60,
      25
    );

    const workoutItem: TodayHabitItem = {
      habit: {
        userId: "owner",
        id: "habit-cali",
        goalId: null,
        title: "Calisthenics",
        timeOfDay: "afternoon",
        mode: "weekly_quota",
        scheduleRuleJson: { weeklyTarget: 3 },
        reminderTime: "17:15",
        durationMinutes: 45,
        minRestDays: 1,
        externalMatchKey: null,
        paused: false,
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
      },
      occurrence: {
        userId: "owner",
        id: "occ-1",
        habitId: "habit-cali",
        logicalDate: "2026-03-10",
        scheduledTime: "17:15",
        status: "open",
        rescheduledTo: null,
        source: "manual",
        externalId: null,
        resolvedAt: null,
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
      },
      weeklyCompletedCount: 1,
      schedulingHint: {
        status: "ready",
        completedThisWeek: 1,
        weeklyTarget: 3,
        nextValidDate: "2026-03-10",
        reason: "1/3 completed",
      },
    };

    const suggestion = computeAdaptiveSuggestion(workoutItem, freeWindows, {
      isViewingToday: true,
      nowMinutes: 14 * 60,
    });
    expect(suggestion?.type).toBe("slot_today");
    expect(suggestion?.suggestedTime).toBe("16:30");
    expect(suggestion?.reason).toContain("rest day met");

    const restSuggestion = computeAdaptiveSuggestion(
      {
        ...workoutItem,
        schedulingHint: {
          status: "rest_day",
          completedThisWeek: 1,
          weeklyTarget: 3,
          nextValidDate: "2026-03-11",
          reason: "Rest day respected",
        },
      },
      freeWindows,
      { isViewingToday: true, nowMinutes: 14 * 60 }
    );
    expect(restSuggestion?.type).toBe("rest_day");
    expect(restSuggestion?.nextValidDate).toBe("2026-03-11");
  });

  it("generates a Monday-first month grid", () => {
    const cells = getMonthGridDates(2026, 2); // March 2026 (starts on Sunday -> 6 leading days)
    expect(cells.length).toBe(42);
    expect(cells[6].date).toBe("2026-03-01");
    expect(cells[6].inMonth).toBe(true);
    expect(cells[0].inMonth).toBe(false);
  });
});
