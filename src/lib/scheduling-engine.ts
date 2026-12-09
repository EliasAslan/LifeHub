import {
  addDays,
  formatFriendlyDate,
  getWeekDates,
} from "./habit-engine";
import type { HabitOccurrenceRecord, HabitRecord } from "./repo/types";

export interface WeeklyQuotaHint {
  status: "rest_day" | "quota_met" | "ready";
  completedThisWeek: number;
  weeklyTarget: number;
  nextValidDate: string | null;
  reason: string;
}

function toUtcEpochDays(logicalDate: string): number {
  const [y, m, d] = logicalDate.split("-").map(Number);
  return Math.floor(Date.UTC(y, (m || 1) - 1, d || 1) / 86_400_000);
}

/**
 * Signed whole-day difference (`toDate - fromDate`) immune to DST transitions.
 */
export function diffLogicalDays(fromDate: string, toDate: string): number {
  return toUtcEpochDays(toDate) - toUtcEpochDays(fromDate);
}

/**
 * Evaluates a weekly-quota habit for `logicalDate`, checking weekly target
 * completion and `minRestDays` recovery spacing without guessing.
 */
export function evaluateWeeklyQuotaHabit(
  habit: Pick<
    HabitRecord,
    "id" | "mode" | "minRestDays" | "scheduleRuleJson" | "reminderTime"
  >,
  logicalDate: string,
  occurrences: HabitOccurrenceRecord[]
): WeeklyQuotaHint {
  const rawTarget = habit.scheduleRuleJson?.weeklyTarget;
  const weeklyTarget =
    typeof rawTarget === "number" && rawTarget > 0 ? Math.round(rawTarget) : 3;

  const weekDates = getWeekDates(logicalDate);
  const weekSet = new Set(weekDates);

  const completedDates = Array.from(
    new Set(
      occurrences
        .filter(
          (o) =>
            o.deletedAt == null &&
            o.habitId === habit.id &&
            o.status === "completed"
        )
        .map((o) => o.logicalDate)
    )
  ).sort();

  const completedThisWeek = completedDates.filter((d) =>
    weekSet.has(d)
  ).length;

  if (completedThisWeek >= weeklyTarget) {
    const nextWeekStart = addDays(weekDates[weekDates.length - 1], 1);
    return {
      status: "quota_met",
      completedThisWeek,
      weeklyTarget,
      nextValidDate: nextWeekStart,
      reason: `Weekly target met (${completedThisWeek}/${weeklyTarget}) — next week opens ${formatFriendlyDate(nextWeekStart)}.`,
    };
  }

  const minRestDays = Math.max(0, habit.minRestDays || 0);
  if (minRestDays > 0) {
    const priorCompletions = completedDates.filter(
      (d) => diffLogicalDays(d, logicalDate) > 0
    );
    const lastCompleted = priorCompletions[priorCompletions.length - 1];
    if (lastCompleted) {
      const daysSince = diffLogicalDays(lastCompleted, logicalDate);
      if (daysSince <= minRestDays) {
        const nextValidDate = addDays(lastCompleted, minRestDays + 1);
        return {
          status: "rest_day",
          completedThisWeek,
          weeklyTarget,
          nextValidDate,
          reason: `Rest day respected after ${formatFriendlyDate(lastCompleted)} — next window ${formatFriendlyDate(nextValidDate)}.`,
        };
      }
    }
  }

  if (completedDates.includes(logicalDate)) {
    return {
      status: "ready",
      completedThisWeek,
      weeklyTarget,
      nextValidDate: logicalDate,
      reason: `Done today (${completedThisWeek}/${weeklyTarget} this week)`,
    };
  }

  const remaining = Math.max(0, weeklyTarget - completedThisWeek);
  const timeSuffix = habit.reminderTime
    ? ` · suggested at ${habit.reminderTime}`
    : "";
  return {
    status: "ready",
    completedThisWeek,
    weeklyTarget,
    nextValidDate: logicalDate,
    reason: `${completedThisWeek}/${weeklyTarget} completed (${remaining} left this week)${timeSuffix}`,
  };
}

/**
 * Unconfirmed habits gently clear off `Today` after `maxDays` (default 48h / 2 logical days)
 * while staying preserved as `unconfirmed` in history/mosaics.
 */
export function isUnconfirmedExpired(
  occurrenceDate: string,
  todayDate: string,
  maxDays = 2
): boolean {
  return diffLogicalDays(occurrenceDate, todayDate) >= maxDays;
}

/**
 * Returns true when local time `nowDate` is at least `graceMinutes` past `"HH:MM"` `reminderTime`
 * within the same logical day (accounting for post-midnight pre-cutoff hours).
 */
export function isPastReminderGrace(
  reminderTime: string | null | undefined,
  nowDate: Date,
  graceMinutes = 45,
  cutoffHour = 4
): boolean {
  if (!reminderTime) return false;
  const match = /^(\d{1,2}):(\d{2})$/.exec(reminderTime.trim());
  if (!match) return false;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return false;

  const reminderTotal = hours * 60 + minutes;
  let nowTotal = nowDate.getHours() * 60 + nowDate.getMinutes();

  // If it's after midnight but before logical cutoff, treat as continuation of logical day
  if (nowDate.getHours() < cutoffHour && hours >= cutoffHour) {
    nowTotal += 24 * 60;
  }

  return nowTotal - reminderTotal >= graceMinutes;
}
