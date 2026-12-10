import type {
  EventKind,
  EventRecord,
  EventRecurrence,
  TaskRecord,
  TimeOfDay,
  TodayHabitItem,
  UserSettingsRecord,
} from "@/lib/repo/types";

export interface ExpandedEvent {
  event: EventRecord;
  date: string;
  startMin: number;
  endMin: number;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  durationLabel: string;
}

export interface FreeWindow {
  id: string;
  startMin: number;
  endMin: number;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  durationLabel: string;
}

export type TimelineBlockKind =
  | "event"
  | "downtime"
  | "habit"
  | "task"
  | "free"
  | "checkpoint";

export type TemporalState = "past" | "active" | "upcoming";

export interface TimelineBlock {
  id: string;
  kind: TimelineBlockKind;
  temporalState: TemporalState;
  startMin: number;
  endMin: number;
  time: string;
  endTime: string;
  durationMinutes: number;
  dur: string;
  title: string;
  sub: string;
  elapsedPct?: number;
  eventId?: string;
  eventKind?: EventKind;
  recurrenceRule?: EventRecurrence;
  linkedHabitId?: string;
  linkedHabitCompleted?: boolean;
  linkedTaskId?: string;
  linkedTaskDone?: boolean;
}

export interface DayTimelineResult {
  items: TimelineBlock[];
  freeWindows: FreeWindow[];
  expandedEvents: ExpandedEvent[];
  totalFreeMinutes: number;
  totalBusyMinutes: number;
  wakingStart: string;
  wakingEnd: string;
  nowMinutes: number;
  nowLabel: string;
}

export interface AdaptiveSuggestion {
  type: "slot_today" | "rest_day";
  slotId?: string;
  suggestedTime?: string;
  windowDurationLabel?: string;
  nextValidDate?: string | null;
  reason: string;
}

export interface MonthCell {
  date: string;
  dayNumber: number;
  inMonth: boolean;
}

export function parseTimeToMinutes(hhmm: string | null | undefined): number | null {
  if (!hhmm) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function formatMinutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60 - 1, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function formatDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function dateTimeToEpochMs(logicalDate: string, hhmm: string): number {
  const [y, m, d] = logicalDate.split("-").map(Number);
  const mins = parseTimeToMinutes(hhmm) ?? 0;
  const hh = Math.floor(mins / 60);
  const mm = mins % 60;
  return new Date(y, (m || 1) - 1, d || 1, hh, mm, 0, 0).getTime();
}

export function epochMsToLogicalDate(ms: number): string {
  const dt = new Date(ms);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function epochMsToMinutes(ms: number): number {
  const dt = new Date(ms);
  return dt.getHours() * 60 + dt.getMinutes();
}

function getWeekdayOfLogicalDate(logicalDate: string): number {
  const [y, m, d] = logicalDate.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0).getDay();
}

/**
 * Expands one-off (`none`), `daily`, and `weekly` recurring events onto `targetDate`.
 */
export function expandEventsForDate(
  events: EventRecord[],
  targetDate: string
): ExpandedEvent[] {
  const targetWeekday = getWeekdayOfLogicalDate(targetDate);
  const result: ExpandedEvent[] = [];

  for (const ev of events) {
    if (ev.deletedAt != null) continue;
    const originDate = epochMsToLogicalDate(ev.startAt);
    let matches = false;

    if (ev.recurrenceRule === "none") {
      matches = originDate === targetDate;
    } else if (ev.recurrenceRule === "daily") {
      matches = targetDate >= originDate;
    } else if (ev.recurrenceRule === "weekly") {
      matches =
        targetDate >= originDate &&
        getWeekdayOfLogicalDate(originDate) === targetWeekday;
    }

    if (!matches) continue;

    const startMin = epochMsToMinutes(ev.startAt);
    const rawDuration = Math.max(
      15,
      Math.round((ev.endAt - ev.startAt) / 60_000)
    );
    const endMin = Math.min(24 * 60, startMin + rawDuration);
    const durationMinutes = Math.max(15, endMin - startMin);

    result.push({
      event: ev,
      date: targetDate,
      startMin,
      endMin,
      startTime: formatMinutesToTime(startMin),
      endTime: formatMinutesToTime(endMin),
      durationMinutes,
      durationLabel: formatDuration(durationMinutes),
    });
  }

  result.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  return result;
}

/**
 * Merges busy intervals inside `[wakingStartMin, wakingEndMin]` and returns
 * open free-time windows of at least `minWindowMinutes`.
 */
export function computeFreeWindows(
  busyIntervals: { startMin: number; endMin: number }[],
  wakingStartMin: number,
  wakingEndMin: number,
  minWindowMinutes = 20
): FreeWindow[] {
  if (wakingEndMin <= wakingStartMin) return [];

  const clipped = busyIntervals
    .map((iv) => ({
      startMin: Math.max(wakingStartMin, iv.startMin),
      endMin: Math.min(wakingEndMin, iv.endMin),
    }))
    .filter((iv) => iv.endMin > iv.startMin)
    .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

  const merged: { startMin: number; endMin: number }[] = [];
  for (const iv of clipped) {
    const last = merged[merged.length - 1];
    if (!last || iv.startMin > last.endMin) {
      merged.push({ ...iv });
    } else {
      last.endMin = Math.max(last.endMin, iv.endMin);
    }
  }

  const windows: FreeWindow[] = [];
  let cursor = wakingStartMin;

  for (const block of merged) {
    if (block.startMin - cursor >= minWindowMinutes) {
      const dur = block.startMin - cursor;
      const startTime = formatMinutesToTime(cursor);
      const endTime = formatMinutesToTime(block.startMin);
      windows.push({
        id: `free-${startTime}-${endTime}`,
        startMin: cursor,
        endMin: block.startMin,
        startTime,
        endTime,
        durationMinutes: dur,
        durationLabel: `${formatDuration(dur)} free`,
      });
    }
    cursor = Math.max(cursor, block.endMin);
  }

  if (wakingEndMin - cursor >= minWindowMinutes) {
    const dur = wakingEndMin - cursor;
    const startTime = formatMinutesToTime(cursor);
    const endTime = formatMinutesToTime(wakingEndMin);
    windows.push({
      id: `free-${startTime}-${endTime}`,
      startMin: cursor,
      endMin: wakingEndMin,
      startTime,
      endTime,
      durationMinutes: dur,
      durationLabel: `${formatDuration(dur)} free`,
    });
  }

  return windows;
}

function getTemporalState(
  startMin: number,
  endMin: number,
  isViewingToday: boolean,
  isPastDay: boolean,
  nowMinutes: number
): { state: TemporalState; elapsedPct?: number } {
  if (isPastDay) return { state: "past" };
  if (!isViewingToday) return { state: "upcoming" };
  if (nowMinutes >= endMin) return { state: "past" };
  if (nowMinutes >= startMin && nowMinutes < endMin) {
    const span = Math.max(1, endMin - startMin);
    const pct = Math.min(98, Math.max(4, Math.round(((nowMinutes - startMin) / span) * 100)));
    return { state: "active", elapsedPct: pct };
  }
  return { state: "upcoming" };
}

/**
 * Builds the chronological Live Time Rail for `selectedDate`, combining
 * recurring/one-off events, protected downtime, scheduled habits, timed tasks,
 * dynamically computed free-time windows, and the EOD check-in checkpoint.
 */
export function buildDayTimeline(params: {
  selectedDate: string;
  todayDate: string;
  nowDate: Date;
  settings: Pick<UserSettingsRecord, "wakingStart" | "wakingEnd" | "eodCheckinTime">;
  events: EventRecord[];
  habits: TodayHabitItem[];
  tasks: TaskRecord[];
  minFreeWindowMinutes?: number;
}): DayTimelineResult {
  const {
    selectedDate,
    todayDate,
    nowDate,
    settings,
    events,
    habits,
    tasks,
    minFreeWindowMinutes = 25,
  } = params;

  const wakingStartMin = parseTimeToMinutes(settings.wakingStart) ?? 7 * 60;
  const wakingEndMin = parseTimeToMinutes(settings.wakingEnd) ?? 23 * 60;
  const eodMin = parseTimeToMinutes(settings.eodCheckinTime) ?? 21 * 60;
  const nowMinutes = nowDate.getHours() * 60 + nowDate.getMinutes();
  const nowLabel = formatMinutesToTime(nowMinutes);
  const isViewingToday = Boolean(todayDate) && selectedDate === todayDate;
  const isPastDay = Boolean(todayDate) && selectedDate < todayDate;

  const expandedEvents = expandEventsForDate(events, selectedDate);
  const busyIntervals: { startMin: number; endMin: number }[] = [];
  const blocks: TimelineBlock[] = [];

  for (const exp of expandedEvents) {
    busyIntervals.push({ startMin: exp.startMin, endMin: exp.endMin });
    const temporal = getTemporalState(
      exp.startMin,
      exp.endMin,
      isViewingToday,
      isPastDay,
      nowMinutes
    );
    const isDowntime = exp.event.kind === "protected_downtime";
    const recurrenceNote =
      exp.event.recurrenceRule === "daily"
        ? "Daily"
        : exp.event.recurrenceRule === "weekly"
          ? "Weekly"
          : null;

    let sub = isDowntime ? "Protected downtime" : "Calendar event";
    if (recurrenceNote) {
      sub = `${sub} · ${recurrenceNote}`;
    }
    if (temporal.state === "active") {
      sub = `${sub} · ${nowLabel} now`;
    }

    blocks.push({
      id: `ev-${exp.event.id}-${selectedDate}`,
      kind: isDowntime ? "downtime" : "event",
      temporalState: temporal.state,
      startMin: exp.startMin,
      endMin: exp.endMin,
      time: exp.startTime,
      endTime: exp.endTime,
      durationMinutes: exp.durationMinutes,
      dur: exp.durationLabel,
      title: exp.event.title,
      sub,
      elapsedPct: temporal.elapsedPct,
      eventId: exp.event.id,
      eventKind: exp.event.kind,
      recurrenceRule: exp.event.recurrenceRule,
    });
  }

  // Scheduled habits with a concrete time on selectedDate
  for (const item of habits) {
    const timeStr = item.occurrence.scheduledTime ?? item.habit.reminderTime;
    const startMin = parseTimeToMinutes(timeStr);
    if (startMin === null) continue;
    const dur = Math.max(5, item.habit.durationMinutes || 15);
    const endMin = Math.min(24 * 60, startMin + dur);

    // Only count active/scheduled habits as busy time on the rail
    if (item.occurrence.status !== "skipped") {
      busyIntervals.push({ startMin, endMin });
    }

    const temporal = getTemporalState(
      startMin,
      endMin,
      isViewingToday,
      isPastDay,
      nowMinutes
    );
    const isCompleted = item.occurrence.status === "completed";
    const isUnconfirmed = item.occurrence.status === "unconfirmed";

    blocks.push({
      id: `hab-${item.habit.id}-${selectedDate}`,
      kind: "habit",
      temporalState: temporal.state,
      startMin,
      endMin,
      time: formatMinutesToTime(startMin),
      endTime: formatMinutesToTime(endMin),
      durationMinutes: dur,
      dur: formatDuration(dur),
      title: item.habit.title,
      sub: isCompleted
        ? "Completed habit"
        : isUnconfirmed
          ? "Unconfirmed · tap to review"
          : item.habit.scheduleRuleJson?.goalLabel
            ? `Habit · ${item.habit.scheduleRuleJson.goalLabel}`
            : "Scheduled habit",
      elapsedPct: temporal.elapsedPct,
      linkedHabitId: item.habit.id,
      linkedHabitCompleted: isCompleted,
    });
  }

  // Timed tasks scheduled for this day (skip 23:59 end-of-day deadline markers)
  for (const task of tasks) {
    if (!task.dueTime || task.dueTime === "23:59") continue;
    const startMin = parseTimeToMinutes(task.dueTime);
    if (startMin === null) continue;
    const dur = 30;
    const endMin = Math.min(24 * 60, startMin + dur);
    if (task.status === "open") {
      busyIntervals.push({ startMin, endMin });
    }
    const temporal = getTemporalState(
      startMin,
      endMin,
      isViewingToday,
      isPastDay,
      nowMinutes
    );

    blocks.push({
      id: `task-${task.id}-${selectedDate}`,
      kind: "task",
      temporalState: temporal.state,
      startMin,
      endMin,
      time: formatMinutesToTime(startMin),
      endTime: formatMinutesToTime(endMin),
      durationMinutes: dur,
      dur: formatDuration(dur),
      title: task.title,
      sub: task.status === "done" ? "Completed task" : "Slotted focus task",
      elapsedPct: temporal.elapsedPct,
      linkedTaskId: task.id,
      linkedTaskDone: task.status === "done",
    });
  }

  const freeWindows = computeFreeWindows(
    busyIntervals,
    wakingStartMin,
    wakingEndMin,
    minFreeWindowMinutes
  );

  for (const fw of freeWindows) {
    const temporal = getTemporalState(
      fw.startMin,
      fw.endMin,
      isViewingToday,
      isPastDay,
      nowMinutes
    );
    blocks.push({
      id: fw.id,
      kind: "free",
      temporalState: temporal.state,
      startMin: fw.startMin,
      endMin: fw.endMin,
      time: fw.startTime,
      endTime: fw.endTime,
      durationMinutes: fw.durationMinutes,
      dur: fw.durationLabel,
      title: "Open window",
      sub:
        temporal.state === "past"
          ? "Passed"
          : temporal.state === "active"
            ? `Open right now · tap to slot`
            : "Tap to slot a habit or task",
      elapsedPct: temporal.elapsedPct,
    });
  }

  // End-of-day check-in checkpoint
  const eodTemporal = getTemporalState(
    eodMin,
    eodMin + 15,
    isViewingToday,
    isPastDay,
    nowMinutes
  );
  blocks.push({
    id: `checkpoint-eod-${selectedDate}`,
    kind: "checkpoint",
    temporalState: eodTemporal.state,
    startMin: eodMin,
    endMin: eodMin + 15,
    time: formatMinutesToTime(eodMin),
    endTime: formatMinutesToTime(eodMin + 15),
    durationMinutes: 1,
    dur: "30s",
    title: "End-of-Day check-in",
    sub: "Review any unconfirmed items",
  });

  blocks.sort((a, b) => {
    if (a.startMin !== b.startMin) return a.startMin - b.startMin;
    // Free windows appear after events/habits at the same boundary
    if (a.kind === "free" && b.kind !== "free") return 1;
    if (b.kind === "free" && a.kind !== "free") return -1;
    return a.endMin - b.endMin;
  });

  const totalFreeMinutes = freeWindows.reduce(
    (sum, fw) => sum + fw.durationMinutes,
    0
  );
  const wakingSpan = Math.max(0, wakingEndMin - wakingStartMin);
  const totalBusyMinutes = Math.max(0, wakingSpan - totalFreeMinutes);

  return {
    items: blocks,
    freeWindows,
    expandedEvents,
    totalFreeMinutes,
    totalBusyMinutes,
    wakingStart: formatMinutesToTime(wakingStartMin),
    wakingEnd: formatMinutesToTime(wakingEndMin),
    nowMinutes,
    nowLabel,
  };
}

function matchesTimeOfDayPreference(
  startMin: number,
  timeOfDay: TimeOfDay
): boolean {
  if (timeOfDay === "morning") return startMin < 12 * 60;
  if (timeOfDay === "afternoon") return startMin >= 12 * 60 && startMin < 18 * 60;
  if (timeOfDay === "evening") return startMin >= 18 * 60;
  return true;
}

function roundUpToQuarterHour(mins: number): number {
  return Math.ceil(mins / 15) * 15;
}

/**
 * Deterministic adaptive scheduling suggestion pairing a habit with the best
 * open free-time window on `selectedDate` (while respecting `minRestDays`).
 */
export function computeAdaptiveSuggestion(
  item: TodayHabitItem,
  freeWindows: FreeWindow[],
  options: {
    isViewingToday: boolean;
    nowMinutes: number;
  }
): AdaptiveSuggestion | null {
  const { habit, occurrence, schedulingHint } = item;

  if (occurrence.status === "completed" || occurrence.status === "skipped") {
    return null;
  }

  if (schedulingHint?.status === "quota_met") {
    return null;
  }

  if (schedulingHint?.status === "rest_day") {
    return {
      type: "rest_day",
      nextValidDate: schedulingHint.nextValidDate,
      reason: schedulingHint.reason,
    };
  }

  const neededMinutes = Math.max(15, habit.durationMinutes || 15);
  const { isViewingToday, nowMinutes } = options;

  const candidates = freeWindows
    .map((fw) => {
      const effectiveStart = isViewingToday
        ? Math.max(fw.startMin, roundUpToQuarterHour(nowMinutes))
        : fw.startMin;
      const usableMinutes = fw.endMin - effectiveStart;
      return { fw, effectiveStart, usableMinutes };
    })
    .filter((c) => c.usableMinutes >= neededMinutes);

  if (candidates.length === 0) return null;

  // Prefer a window matching habit's timeOfDay, otherwise earliest fitting window
  const preferred =
    candidates.find((c) =>
      matchesTimeOfDayPreference(c.effectiveStart, habit.timeOfDay)
    ) ?? candidates[0];

  const suggestedTime = formatMinutesToTime(preferred.effectiveStart);
  const windowLabel = formatDuration(preferred.usableMinutes);

  let reason: string;
  if (habit.mode === "weekly_quota" && schedulingHint) {
    const restClause =
      habit.minRestDays > 0 ? ", rest day met" : "";
    reason = `Fits ${suggestedTime} open window (${windowLabel} free${restClause})`;
  } else if (occurrence.status === "unconfirmed") {
    reason = `Earlier window passed · fits ${suggestedTime} open window (${windowLabel} free)`;
  } else {
    reason = `Fits ${suggestedTime} open window (${windowLabel} free)`;
  }

  return {
    type: "slot_today",
    slotId: preferred.fw.id,
    suggestedTime,
    windowDurationLabel: `${windowLabel} free`,
    reason,
  };
}

/**
 * Generates a Monday-first month grid (35 or 42 cells) for `year` and 0-indexed `monthIndex`.
 */
export function getMonthGridDates(year: number, monthIndex: number): MonthCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1, 12, 0, 0);
  const jsDay = firstOfMonth.getDay(); // 0=Sun..6=Sat
  const offsetFromMonday = jsDay === 0 ? 6 : jsDay - 1;
  const gridStart = new Date(year, monthIndex, 1 - offsetFromMonday, 12, 0, 0);

  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const totalCells = offsetFromMonday + daysInMonth > 35 ? 42 : 35;

  return Array.from({ length: totalCells }, (_, i) => {
    const cell = new Date(gridStart);
    cell.setDate(gridStart.getDate() + i);
    const y = cell.getFullYear();
    const m = String(cell.getMonth() + 1).padStart(2, "0");
    const d = String(cell.getDate()).padStart(2, "0");
    return {
      date: `${y}-${m}-${d}`,
      dayNumber: cell.getDate(),
      inMonth: cell.getMonth() === monthIndex,
    };
  });
}
