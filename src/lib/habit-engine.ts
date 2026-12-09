import type { RhythmDay } from "@/components/BrandVisuals";
import type { HabitOccurrenceRecord, HabitRecord } from "@/lib/repo/types";

const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"];
const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function parseLogicalDate(logicalDate: string): Date {
  const [y, m, d] = logicalDate.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
}

function formatIsoDate(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(logicalDate: string, delta: number): string {
  const dt = parseLogicalDate(logicalDate);
  dt.setDate(dt.getDate() + delta);
  return formatIsoDate(dt);
}

/**
 * Returns the 7 YYYY-MM-DD dates (Monday through Sunday) for the week
 * containing `logicalDate`.
 */
export function getWeekDates(logicalDate: string): string[] {
  const dt = parseLogicalDate(logicalDate);
  const jsDay = dt.getDay(); // 0=Sun .. 6=Sat
  const offsetFromMonday = jsDay === 0 ? -6 : 1 - jsDay;
  const monday = new Date(dt);
  monday.setDate(dt.getDate() + offsetFromMonday);

  return Array.from({ length: 7 }, (_, i) => {
    const cell = new Date(monday);
    cell.setDate(monday.getDate() + i);
    return formatIsoDate(cell);
  });
}

export function formatFriendlyDate(logicalDate: string): string {
  const dt = parseLogicalDate(logicalDate);
  return `${WEEKDAY_NAMES[dt.getDay()]}, ${MONTH_NAMES[dt.getMonth()]} ${dt.getDate()}`;
}

export function shouldHabitOccurOnDate(
  habit: Pick<HabitRecord, "paused" | "deletedAt" | "scheduleRuleJson">,
  logicalDate: string
): boolean {
  if (habit.deletedAt != null || habit.paused) return false;
  const days = habit.scheduleRuleJson?.daysOfWeek;
  if (Array.isArray(days) && days.length > 0) {
    const jsDay = parseLogicalDate(logicalDate).getDay();
    return days.includes(jsDay);
  }
  return true;
}

export function buildWeekSummary(
  selectedDate: string,
  todayDate: string,
  habits: HabitRecord[],
  occurrences: HabitOccurrenceRecord[]
): RhythmDay[] {
  const weekDates = getWeekDates(selectedDate);
  const occByDate = new Map<string, HabitOccurrenceRecord[]>();

  for (const occ of occurrences) {
    if (occ.deletedAt != null) continue;
    const list = occByDate.get(occ.logicalDate) ?? [];
    list.push(occ);
    occByDate.set(occ.logicalDate, list);
  }

  return weekDates.map((date) => {
    const dt = parseLogicalDate(date);
    const d = DAY_LETTERS[dt.getDay()];
    const n = String(dt.getDate());

    const activeForDay = habits.filter((h) => shouldHabitOccurOnDate(h, date));
    const dayOccs = occByDate.get(date) ?? [];
    const doneCount = dayOccs.filter((o) => o.status === "completed").length;

    let status: RhythmDay["status"] = "none";
    if (date === todayDate) {
      status = "today";
    } else if (activeForDay.length > 0 && doneCount >= activeForDay.length) {
      status = "done";
    } else if (doneCount > 0) {
      status = "partial";
    }

    return { date, d, n, status };
  });
}
