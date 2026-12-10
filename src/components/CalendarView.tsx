"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  ListTodo,
  Plus,
  Repeat,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import {
  EventSheet,
  type EventSheetSavePayload,
} from "@/components/EventSheet";
import {
  buildDayTimeline,
  computeFreeWindows,
  expandEventsForDate,
  formatDuration,
  getMonthGridDates,
  parseTimeToMinutes,
  type TimelineBlock,
} from "@/lib/calendar-engine";
import { cn } from "@/lib/cn";
import { addDays, formatFriendlyDate, getWeekDates } from "@/lib/habit-engine";
import type {
  EventKind,
  EventRecord,
  TaskRecord,
  TodayPayload,
} from "@/lib/repo/types";
import { playCompleteTap, playUndoClick, triggerHaptic } from "@/lib/sfx";

type CalendarMode = "day" | "week" | "month";

const MONTH_FULL_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function parseYmd(dateStr: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateStr.split("-").map(Number);
  return { year: y || 2026, month: (m || 1) - 1, day: d || 1 };
}

function getBlockIcon(block: TimelineBlock) {
  if (block.kind === "downtime") return Coffee;
  if (block.kind === "event") return CalendarIcon;
  if (block.kind === "habit") return CheckCircle2;
  if (block.kind === "task") return ListTodo;
  return Clock;
}

export function CalendarView() {
  const [mode, setMode] = useState<CalendarMode>("day");
  const [requestedDate, setRequestedDate] = useState<string | undefined>(
    undefined
  );
  const [data, setData] = useState<TodayPayload | null>(null);
  const [allTasks, setAllTasks] = useState<TaskRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [nowDate, setNowDate] = useState<Date>(() => new Date());
  const [earlierOpen, setEarlierOpen] = useState(false);
  const [activeSlotId, setActiveSlotId] = useState<string | null>(null);
  const pinchRef = useRef<{ initialDist: number; handled: boolean } | null>(
    null
  );

  const [eventSheetOpen, setEventSheetOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<EventRecord | null>(null);
  const [sheetDefaults, setSheetDefaults] = useState<{
    date?: string;
    startTime?: string;
    endTime?: string;
    kind?: EventKind;
  }>({});

  const fetchCalendarData = useCallback(async (date?: string) => {
    try {
      const qs = date ? `?date=${encodeURIComponent(date)}` : "";
      const [todayRes, tasksRes] = await Promise.all([
        fetch(`/api/today${qs}`, { cache: "no-store" }),
        fetch("/api/tasks", { cache: "no-store" }),
      ]);
      if (!todayRes.ok) throw new Error("Failed to load calendar");
      const todayJson = (await todayRes.json()) as TodayPayload;
      setData(todayJson);

      if (tasksRes.ok) {
        const tasksJson = (await tasksRes.json()) as { tasks?: TaskRecord[] };
        if (Array.isArray(tasksJson.tasks)) {
          setAllTasks(tasksJson.tasks);
        }
      }
    } catch {
      toast.error("Could not load calendar data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchCalendarData(requestedDate);
  }, [fetchCalendarData, requestedDate]);

  useEffect(() => {
    const id = window.setInterval(() => setNowDate(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    function onRefresh() {
      void fetchCalendarData(requestedDate);
    }
    window.addEventListener("lifehub:refresh", onRefresh);
    return () => window.removeEventListener("lifehub:refresh", onRefresh);
  }, [fetchCalendarData, requestedDate]);

  // Keyboard zoom shortcuts: 1=Day, 2=Week, 3=Month, - zoom out, + zoom in
  useEffect(() => {
    const order: CalendarMode[] = ["day", "week", "month"];
    function onKeyDown(e: KeyboardEvent) {
      if (eventSheetOpen || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const isTyping = Boolean(
        target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable)
      );
      if (isTyping) return;
      if (e.key === "1") setMode("day");
      else if (e.key === "2") setMode("week");
      else if (e.key === "3") setMode("month");
      else if (e.key === "-" || e.key === "_") {
        setMode((curr) => order[Math.min(2, order.indexOf(curr) + 1)]);
      } else if (e.key === "=" || e.key === "+") {
        setMode((curr) => order[Math.max(0, order.indexOf(curr) - 1)]);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [eventSheetOpen]);

  function handlePinchStart(e: React.TouchEvent) {
    if (e.touches.length !== 2) {
      pinchRef.current = null;
      return;
    }
    const dx = e.touches[0].clientX - e.touches[1].clientX;
    const dy = e.touches[0].clientY - e.touches[1].clientY;
    pinchRef.current = { initialDist: Math.hypot(dx, dy), handled: false };
  }

  function handlePinchMove(e: React.TouchEvent) {
    const p = pinchRef.current;
    if (!p || p.handled || e.touches.length !== 2) return;
    const dx = e.touches[0].clientX - e.touches[1].clientX;
    const dy = e.touches[0].clientY - e.touches[1].clientY;
    const dist = Math.hypot(dx, dy);
    const ratio = dist / Math.max(1, p.initialDist);
    const order: CalendarMode[] = ["day", "week", "month"];
    if (ratio < 0.78) {
      p.handled = true;
      triggerHaptic("detent");
      setMode((curr) => order[Math.min(2, order.indexOf(curr) + 1)]);
    } else if (ratio > 1.28) {
      p.handled = true;
      triggerHaptic("detent");
      setMode((curr) => order[Math.max(0, order.indexOf(curr) - 1)]);
    }
  }

  const todayDate = data?.todayDate ?? "";
  const selectedDate = data?.selectedDate ?? todayDate;
  const isViewingToday = Boolean(todayDate) && selectedDate === todayDate;
  const sfxEnabled = data?.settings.sfxEnabled ?? true;
  const events = data?.events ?? [];
  const habitItems = data?.habits ?? [];
  const dayTasks = data?.tasks ?? [];
  const settings = data?.settings ?? {
    wakingStart: "07:00",
    wakingEnd: "23:00",
    eodCheckinTime: "21:00",
  };

  const dayTimeline = buildDayTimeline({
    selectedDate: selectedDate || todayDate || "2026-01-01",
    todayDate,
    nowDate,
    settings,
    events,
    habits: habitItems,
    tasks: dayTasks,
  });

  const pastTimeline = isViewingToday
    ? dayTimeline.items.filter((t) => t.temporalState === "past")
    : [];
  const currentAndUpcoming = isViewingToday
    ? dayTimeline.items.filter((t) => t.temporalState !== "past")
    : dayTimeline.items;

  const slotCandidates = [
    ...habitItems
      .filter((item) => item.occurrence.status === "open")
      .map((item) => ({
        id: item.habit.id,
        kind: "habit" as const,
        label: item.habit.title,
        originDate: item.occurrence.logicalDate,
        prevTime: item.occurrence.scheduledTime,
      })),
    ...dayTasks
      .filter((t) => t.status === "open")
      .map((t) => ({
        id: t.id,
        kind: "task" as const,
        label: t.title,
        originDate: selectedDate,
        prevTime: t.dueTime,
      })),
  ];

  function openNewEventSheet(opts?: {
    date?: string;
    startTime?: string;
    endTime?: string;
    kind?: EventKind;
  }) {
    setEditingEvent(null);
    setSheetDefaults(opts ?? {});
    setEventSheetOpen(true);
  }

  function openEditEventSheet(ev: EventRecord) {
    setEditingEvent(ev);
    setSheetDefaults({});
    setEventSheetOpen(true);
  }

  async function handleSaveEvent(payload: EventSheetSavePayload) {
    try {
      const url = payload.id
        ? `/api/events/${encodeURIComponent(payload.id)}`
        : "/api/events";
      const res = await fetch(url, {
        method: payload.id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: payload.title,
          startAt: payload.startAt,
          endAt: payload.endAt,
          kind: payload.kind,
          recurrenceRule: payload.recurrenceRule,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      playCompleteTap(sfxEnabled);
      toast(
        payload.id
          ? `Updated "${payload.title}"`
          : `Added "${payload.title}" to calendar`
      );
      window.dispatchEvent(new Event("lifehub:refresh"));
      void fetchCalendarData(requestedDate);
    } catch {
      toast.error("Could not save time block.");
    }
  }

  async function handleDeleteEvent(event: EventRecord) {
    try {
      const res = await fetch(`/api/events/${encodeURIComponent(event.id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed");
      playUndoClick(sfxEnabled);
      window.dispatchEvent(new Event("lifehub:refresh"));
      void fetchCalendarData(requestedDate);
      toast(`Removed "${event.title}"`, {
        action: {
          label: "Undo",
          onClick: () => {
            void fetch(
              `/api/events/${encodeURIComponent(event.id)}/restore`,
              { method: "POST" }
            ).then(() => {
              window.dispatchEvent(new Event("lifehub:refresh"));
              void fetchCalendarData(requestedDate);
            });
          },
        },
      });
    } catch {
      toast.error("Could not delete time block.");
    }
  }

  async function handleSlotCandidate(
    targetTime: string,
    cand: (typeof slotCandidates)[number]
  ) {
    setActiveSlotId(null);
    playCompleteTap(sfxEnabled);
    try {
      if (cand.kind === "habit") {
        await fetch("/api/occurrences/reschedule", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            habitId: cand.id,
            fromDate: cand.originDate,
            toDate: selectedDate,
            scheduledTime: targetTime,
          }),
        });
      } else {
        await fetch(`/api/tasks/${encodeURIComponent(cand.id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dueTime: targetTime }),
        });
      }
      void fetchCalendarData(selectedDate);
      toast(`Slotted "${cand.label}" into ${targetTime}`, {
        action: {
          label: "Undo",
          onClick: () => {
            playUndoClick(sfxEnabled);
            if (cand.kind === "habit") {
              void fetch("/api/occurrences/reschedule", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  habitId: cand.id,
                  fromDate: selectedDate,
                  toDate: cand.originDate,
                  scheduledTime: cand.prevTime,
                }),
              }).then(() => void fetchCalendarData(selectedDate));
            } else {
              void fetch(`/api/tasks/${encodeURIComponent(cand.id)}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ dueTime: cand.prevTime }),
              }).then(() => void fetchCalendarData(selectedDate));
            }
          },
        },
      });
    } catch {
      toast.error("Could not slot item.");
    }
  }

  function stepRange(direction: -1 | 1) {
    const base = selectedDate || todayDate;
    if (!base) return;
    if (mode === "day") {
      setRequestedDate(addDays(base, direction));
    } else if (mode === "week") {
      setRequestedDate(addDays(base, direction * 7));
    } else {
      const { year, month } = parseYmd(base);
      const next = new Date(year, month + direction, 1, 12, 0, 0);
      const y = next.getFullYear();
      const m = String(next.getMonth() + 1).padStart(2, "0");
      setRequestedDate(`${y}-${m}-01`);
    }
  }

  const weekDates = selectedDate ? getWeekDates(selectedDate) : [];
  const { year: activeYear, month: activeMonth } = parseYmd(
    selectedDate || todayDate || "2026-01-01"
  );
  const monthCells = getMonthGridDates(activeYear, activeMonth);

  const wakingStartMin = parseTimeToMinutes(settings.wakingStart) ?? 7 * 60;
  const wakingEndMin = parseTimeToMinutes(settings.wakingEnd) ?? 23 * 60;

  function getDayFreeMinutes(dateStr: string): number {
    const expanded = expandEventsForDate(events, dateStr);
    const windows = computeFreeWindows(
      expanded.map((e) => ({ startMin: e.startMin, endMin: e.endMin })),
      wakingStartMin,
      wakingEndMin,
      25
    );
    return windows.reduce((sum, w) => sum + w.durationMinutes, 0);
  }

  const rangeSubtitle = (() => {
    if (!selectedDate) return "Loading…";
    if (mode === "day") return formatFriendlyDate(selectedDate);
    if (mode === "week" && weekDates.length === 7) {
      return `${formatFriendlyDate(weekDates[0])} – ${formatFriendlyDate(weekDates[6])}`;
    }
    return `${MONTH_FULL_NAMES[activeMonth]} ${activeYear}`;
  })();

  const selectedDayExpanded = selectedDate
    ? expandEventsForDate(events, selectedDate)
    : [];
  const selectedDayTasks = allTasks.filter(
    (t) => t.dueDate === selectedDate || t.pinnedDate === selectedDate
  );

  return (
    <AppShell
      openTaskCount={data?.totalOpenTaskCount}
      onQuickAdd={() => openNewEventSheet({ date: selectedDate || todayDate })}
      commandBarDisabled={eventSheetOpen}
    >
      <EventSheet
        open={eventSheetOpen}
        event={editingEvent}
        defaultDate={sheetDefaults.date ?? selectedDate ?? todayDate}
        defaultStartTime={sheetDefaults.startTime}
        defaultEndTime={sheetDefaults.endTime}
        defaultKind={sheetDefaults.kind}
        onOpenChange={(open) => {
          setEventSheetOpen(open);
          if (!open) setEditingEvent(null);
        }}
        onSave={handleSaveEvent}
        onDelete={handleDeleteEvent}
      />

      <div
        onTouchStart={handlePinchStart}
        onTouchMove={handlePinchMove}
        onTouchEnd={() => {
          pinchRef.current = null;
        }}
        className="mx-auto max-w-[1120px] px-5 pt-4 md:px-12 md:pt-8"
      >
        {/* Editorial Header */}
        <header className="flex flex-col gap-3 border-b border-hairline/70 pb-4 md:flex-row md:items-center md:justify-between md:pb-5">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.03em] text-ink">
                Calendar
              </h1>
              {selectedDate && selectedDate !== todayDate ? (
                <button
                  type="button"
                  onClick={() => setRequestedDate(undefined)}
                  className="rounded-md border border-hairline bg-surface px-2 py-0.5 text-xs font-medium text-ink-secondary spring-transition hover:text-ink"
                >
                  Today
                </button>
              ) : null}
            </div>
            <p className="mt-0.5 text-[13px] text-ink-muted">{rangeSubtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Prev / Next */}
            <div className="flex items-center rounded-[10px] border border-hairline bg-surface p-0.5">
              <button
                type="button"
                onClick={() => stepRange(-1)}
                aria-label="Previous"
                className="rounded-lg p-1.5 text-ink-muted spring-transition hover:bg-subtle hover:text-ink"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setRequestedDate(undefined)}
                className="rounded-lg px-2.5 py-1 text-xs font-medium text-ink-secondary spring-transition hover:bg-subtle hover:text-ink"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => stepRange(1)}
                aria-label="Next"
                className="rounded-lg p-1.5 text-ink-muted spring-transition hover:bg-subtle hover:text-ink"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Day | Week | Month Switcher */}
            <div className="inline-flex rounded-[10px] border border-hairline bg-subtle p-0.5">
              {(["day", "week", "month"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={cn(
                    "rounded-lg px-3 py-1 text-xs font-medium capitalize spring-transition",
                    mode === m
                      ? "bg-surface text-ink shadow-xs"
                      : "text-ink-muted hover:text-ink"
                  )}
                >
                  {m}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                openNewEventSheet({ date: selectedDate || todayDate })
              }
              className="hidden items-center gap-1.5 rounded-[10px] bg-sage px-3.5 py-1.5 text-xs font-medium text-sage-ink spring-transition hover:opacity-90 md:inline-flex"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add block</span>
            </button>
          </div>
        </header>

        {loading && !data ? (
          <div className="py-12 text-center text-sm text-ink-muted">
            Loading schedule…
          </div>
        ) : null}

        {/* DAY VIEW */}
        {data && mode === "day" ? (
          <div className="mt-6 grid grid-cols-1 gap-8 md:grid-cols-[minmax(0,1fr)_310px]">
            {/* Main Day Live Time Rail */}
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-ink-muted">
                  Day rail · {dayTimeline.wakingStart} – {dayTimeline.wakingEnd}
                </span>
                <span className="font-mono text-xs tabular-nums text-slate-accent">
                  {formatDuration(dayTimeline.totalFreeMinutes)} open
                </span>
              </div>

              {pastTimeline.length > 0 ? (
                <div>
                  <button
                    type="button"
                    onClick={() => setEarlierOpen((o) => !o)}
                    className="flex items-center gap-1.5 pb-1 text-xs font-medium text-ink-muted spring-transition hover:text-ink"
                  >
                    <span>Earlier today ({pastTimeline.length})</span>
                    {earlierOpen ? (
                      <ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <div
                    className="accordion-grid"
                    data-open={earlierOpen ? "true" : "false"}
                  >
                    <div>
                      <div className="relative flex flex-col pb-1">
                        <div
                          aria-hidden="true"
                          className="absolute top-3 bottom-3 left-[59px] w-px bg-hairline"
                        />
                        {pastTimeline.map((item) => {
                          const Icon = getBlockIcon(item);
                          const linkedEv = item.eventId
                            ? events.find((e) => e.id === item.eventId)
                            : undefined;
                          return (
                            <div
                              key={item.id}
                              className="relative flex items-start gap-3 py-1 opacity-60"
                            >
                              <span className="w-[44px] shrink-0 pt-2 font-mono text-xs tabular-nums text-ink-muted">
                                {item.time}
                              </span>
                              <span className="relative z-10 mt-3 h-[7px] w-[7px] shrink-0 rounded-full bg-hairline ring-4 ring-canvas" />
                              <div
                                onClick={
                                  linkedEv
                                    ? () => openEditEventSheet(linkedEv)
                                    : undefined
                                }
                                className={cn(
                                  "flex flex-1 items-center justify-between rounded-[10px] bg-subtle px-3 py-2",
                                  linkedEv && "cursor-pointer hover:bg-subtle/80"
                                )}
                              >
                                <span className="flex items-center gap-2 text-[13px] font-medium text-ink-secondary">
                                  <Icon className="h-3.5 w-3.5 text-ink-muted" />
                                  {item.title}
                                </span>
                                <span className="font-mono text-xs tabular-nums text-ink-muted">
                                  {item.dur}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}

              {isViewingToday ? (
                <div className="flex items-center gap-2.5 py-0.5">
                  <span className="w-[44px] shrink-0 font-mono text-xs font-semibold tabular-nums text-sage">
                    {dayTimeline.nowLabel}
                  </span>
                  <span className="h-2 w-2 shrink-0 rounded-full bg-sage ring-4 ring-sage-soft" />
                  <div className="h-px flex-1 bg-sage/50" />
                  <span className="font-mono text-[11px] font-medium text-sage">
                    Now
                  </span>
                </div>
              ) : null}

              <div className="relative flex flex-col">
                <div
                  aria-hidden="true"
                  className="absolute top-4 bottom-4 left-[59px] w-px bg-hairline"
                />

                {currentAndUpcoming.map((item) => {
                  const isActive =
                    item.temporalState === "active" && isViewingToday;
                  const isFree = item.kind === "free";
                  const isDowntime = item.kind === "downtime";
                  const isCheckpoint = item.kind === "checkpoint";
                  const isCompleted = Boolean(
                    item.linkedHabitCompleted || item.linkedTaskDone
                  );
                  const Icon = getBlockIcon(item);
                  const linkedEv = item.eventId
                    ? events.find((e) => e.id === item.eventId)
                    : undefined;

                  if (isCheckpoint) {
                    return (
                      <div
                        key={item.id}
                        className="relative flex items-center gap-3 py-2"
                      >
                        <span className="w-[44px] shrink-0 font-mono text-xs tabular-nums text-ink-muted">
                          {item.time}
                        </span>
                        <span className="relative z-10 h-[7px] w-[7px] shrink-0 rounded-full bg-amber ring-4 ring-canvas" />
                        <div className="flex flex-1 items-center justify-between px-1 text-xs text-ink-muted">
                          <span>{item.title}</span>
                          <span className="font-mono tabular-nums">
                            {item.dur}
                          </span>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={item.id}
                      className="relative flex items-start gap-3 py-1.5"
                    >
                      <span
                        className={cn(
                          "w-[44px] shrink-0 pt-2.5 font-mono text-xs font-medium tabular-nums",
                          isActive ? "text-sage" : "text-ink-muted"
                        )}
                      >
                        {item.time}
                      </span>

                      <span
                        className={cn(
                          "relative z-10 mt-3.5 h-[7px] w-[7px] shrink-0 rounded-full ring-4 ring-canvas",
                          isActive || isCompleted
                            ? "bg-sage"
                            : isFree
                              ? "bg-slate-accent"
                              : isDowntime
                                ? "bg-amber"
                                : "bg-hairline"
                        )}
                      />

                      <div className="flex flex-1 flex-col gap-1.5">
                        <div
                          data-free-slot-time={isFree ? item.time : undefined}
                          onClick={
                            isFree
                              ? () =>
                                  setActiveSlotId((curr) =>
                                    curr === item.id ? null : item.id
                                  )
                              : linkedEv
                                ? () => openEditEventSheet(linkedEv)
                                : undefined
                          }
                          role={isFree || linkedEv ? "button" : undefined}
                          tabIndex={isFree || linkedEv ? 0 : undefined}
                          onKeyDown={
                            isFree || linkedEv
                              ? (e) => {
                                  if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    if (isFree) {
                                      setActiveSlotId((curr) =>
                                        curr === item.id ? null : item.id
                                      );
                                    } else if (linkedEv) {
                                      openEditEventSheet(linkedEv);
                                    }
                                  }
                                }
                              : undefined
                          }
                          style={{
                            minHeight: `${Math.max(52, Math.min(168, Math.round(36 + item.durationMinutes * 0.72)))}px`,
                          }}
                          className={cn(
                            "relative flex flex-col items-start justify-between overflow-hidden rounded-[12px] px-3.5 py-2.5 spring-transition",
                            isActive && "border border-sage bg-surface",
                            isFree &&
                              !isActive &&
                              "cursor-pointer border border-dashed border-slate-accent/60 bg-slate-soft hover:border-slate-accent",
                            isFree &&
                              isActive &&
                              "cursor-pointer border border-dashed border-sage bg-sage-soft/50",
                            isDowntime &&
                              !isActive &&
                              "cursor-pointer border border-amber/30 bg-amber-soft/45 hover:border-amber/60",
                            !isActive &&
                              !isFree &&
                              !isDowntime &&
                              "paper-surface",
                            linkedEv && !isDowntime && "cursor-pointer hover:border-sage/50",
                            isCompleted && "opacity-65"
                          )}
                        >
                          {isActive && item.elapsedPct ? (
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-x-0 top-0 bg-sage/15"
                              style={{ height: `${item.elapsedPct}%` }}
                            />
                          ) : null}

                          <div className="relative z-10 flex w-full items-center justify-between gap-2">
                            <span
                              className={cn(
                                "flex items-center gap-2 text-[13px] font-medium",
                                isFree
                                  ? "text-slate-accent"
                                  : isDowntime
                                    ? "text-amber"
                                    : isCompleted
                                      ? "text-ink-secondary line-through"
                                      : "text-ink"
                              )}
                            >
                              {isCompleted ? (
                                <Check className="h-3.5 w-3.5 shrink-0 text-sage" />
                              ) : (
                                <Icon className="h-3.5 w-3.5 shrink-0 opacity-80" />
                              )}
                              <span>{item.title}</span>
                            </span>
                            <span
                              className={cn(
                                "shrink-0 font-mono text-xs tabular-nums",
                                isFree ? "text-slate-accent" : "text-ink-muted"
                              )}
                            >
                              {item.time} – {item.endTime} ({item.dur})
                            </span>
                          </div>
                          <p
                            className={cn(
                              "relative z-10 mt-1 pl-[22px] text-xs",
                              isActive ? "text-sage" : "text-ink-muted"
                            )}
                          >
                            {isActive
                              ? `${Math.max(1, item.endMin - dayTimeline.nowMinutes)}m remaining`
                              : item.sub}
                          </p>
                        </div>

                        {isFree && activeSlotId === item.id ? (
                          <div className="flex flex-col gap-2 rounded-[10px] border border-hairline bg-surface p-3">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-medium text-ink-muted">
                                Use {item.time} – {item.endTime}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveSlotId(null);
                                  openNewEventSheet({
                                    date: selectedDate,
                                    startTime: item.time,
                                    endTime: item.endTime,
                                  });
                                }}
                                className="text-xs font-medium text-sage hover:underline"
                              >
                                + Schedule event
                              </button>
                            </div>
                            {slotCandidates.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5">
                                {slotCandidates.map((cand) => (
                                  <button
                                    key={cand.id}
                                    type="button"
                                    onClick={() =>
                                      void handleSlotCandidate(item.time, cand)
                                    }
                                    className="rounded-md border border-hairline bg-subtle px-2.5 py-1 text-xs font-medium text-ink spring-transition hover:border-sage hover:text-sage"
                                  >
                                    + {cand.label}
                                  </button>
                                ))}
                              </div>
                            ) : (
                              <span className="text-xs text-ink-muted">
                                No open habits or tasks left to slot today.
                              </span>
                            )}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Right Sidebar: Day Summary & Quick Actions */}
            <aside className="flex flex-col gap-5">
              <div className="paper-surface rounded-2xl p-4">
                <h2 className="text-xs font-medium text-ink-muted">
                  Day balance
                </h2>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div className="rounded-lg bg-slate-soft/70 px-3 py-2.5">
                    <span className="block font-mono text-lg font-semibold tabular-nums text-slate-accent">
                      {formatDuration(dayTimeline.totalFreeMinutes)}
                    </span>
                    <span className="text-xs text-ink-muted">Open time</span>
                  </div>
                  <div className="rounded-lg bg-subtle px-3 py-2.5">
                    <span className="block font-mono text-lg font-semibold tabular-nums text-ink">
                      {formatDuration(dayTimeline.totalBusyMinutes)}
                    </span>
                    <span className="text-xs text-ink-muted">Committed</span>
                  </div>
                </div>

                <div className="mt-3 flex flex-col gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      openNewEventSheet({
                        date: selectedDate,
                        kind: "event",
                      })
                    }
                    className="flex items-center justify-between rounded-lg border border-hairline bg-canvas px-3 py-2 text-xs font-medium text-ink spring-transition hover:border-sage hover:text-sage"
                  >
                    <span className="flex items-center gap-2">
                      <CalendarIcon className="h-3.5 w-3.5" />
                      Add calendar event
                    </span>
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openNewEventSheet({
                        date: selectedDate,
                        kind: "protected_downtime",
                        startTime: "15:00",
                        endTime: "16:30",
                      })
                    }
                    className="flex items-center justify-between rounded-lg border border-hairline bg-canvas px-3 py-2 text-xs font-medium text-ink spring-transition hover:border-amber hover:text-amber"
                  >
                    <span className="flex items-center gap-2">
                      <Coffee className="h-3.5 w-3.5 text-amber" />
                      Protect downtime
                    </span>
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-xs font-medium text-ink-muted">
                  Commitments on {formatFriendlyDate(selectedDate)}
                </span>
                {selectedDayExpanded.length === 0 ? (
                  <p className="py-3 text-xs text-ink-muted">
                    Wide open day — no fixed calendar blocks yet.
                  </p>
                ) : (
                  <div className="flex flex-col divide-y divide-hairline/60">
                    {selectedDayExpanded.map((exp) => (
                      <button
                        key={exp.event.id}
                        type="button"
                        onClick={() => openEditEventSheet(exp.event)}
                        className="flex items-center justify-between gap-2 py-2.5 text-left spring-transition hover:opacity-80"
                      >
                        <div className="min-w-0">
                          <span className="flex items-center gap-1.5 truncate text-[13px] font-medium text-ink">
                            {exp.event.kind === "protected_downtime" ? (
                              <Coffee className="h-3.5 w-3.5 shrink-0 text-amber" />
                            ) : (
                              <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                            )}
                            <span className="truncate">{exp.event.title}</span>
                          </span>
                          {exp.event.recurrenceRule !== "none" ? (
                            <span className="mt-0.5 flex items-center gap-1 pl-5 text-[11px] text-ink-muted capitalize">
                              <Repeat className="h-2.5 w-2.5" />
                              {exp.event.recurrenceRule}
                            </span>
                          ) : null}
                        </div>
                        <span className="shrink-0 font-mono text-xs tabular-nums text-ink-muted">
                          {exp.startTime}–{exp.endTime}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </aside>
          </div>
        ) : null}

        {/* WEEK AGENDA VIEW */}
        {data && mode === "week" ? (
          <section className="mt-6 flex flex-col divide-y divide-hairline/70">
            {weekDates.map((dateStr) => {
              const expanded = expandEventsForDate(events, dateStr);
              const tasksForDay = allTasks.filter(
                (t) => t.dueDate === dateStr || t.pinnedDate === dateStr
              );
              const freeMins = getDayFreeMinutes(dateStr);
              const isToday = dateStr === todayDate;
              const isSelected = dateStr === selectedDate;

              return (
                <div
                  key={dateStr}
                  className={cn(
                    "grid grid-cols-1 gap-3 py-4 md:grid-cols-[200px_minmax(0,1fr)]",
                    isToday && "bg-sage-soft/20 -mx-3 px-3 rounded-xl"
                  )}
                >
                  <div className="flex items-center justify-between md:flex-col md:items-start md:justify-start md:gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setRequestedDate(dateStr);
                        setMode("day");
                      }}
                      className="flex items-center gap-2 text-left spring-transition hover:text-sage"
                    >
                      <span
                        className={cn(
                          "text-sm font-semibold",
                          isToday
                            ? "text-sage"
                            : isSelected
                              ? "text-ink"
                              : "text-ink-secondary"
                        )}
                      >
                        {formatFriendlyDate(dateStr)}
                      </span>
                      {isToday ? (
                        <span className="rounded-full bg-sage-soft px-2 py-0.5 font-mono text-[10px] font-medium text-sage">
                          Today
                        </span>
                      ) : null}
                    </button>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs tabular-nums text-slate-accent">
                        {formatDuration(freeMins)} open
                      </span>
                      <button
                        type="button"
                        onClick={() => openNewEventSheet({ date: dateStr })}
                        aria-label={`Add block on ${dateStr}`}
                        className="rounded-md p-1 text-ink-muted hover:bg-subtle hover:text-ink"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    {expanded.length === 0 && tasksForDay.length === 0 ? (
                      <span className="py-1 text-xs text-ink-muted">
                        Open day — no scheduled blocks
                      </span>
                    ) : (
                      <>
                        {expanded.map((exp) => {
                          const isDowntime =
                            exp.event.kind === "protected_downtime";
                          return (
                            <button
                              key={`${exp.event.id}-${dateStr}`}
                              type="button"
                              onClick={() => openEditEventSheet(exp.event)}
                              className={cn(
                                "flex items-center justify-between gap-3 rounded-[10px] border px-3 py-2 text-left spring-transition",
                                isDowntime
                                  ? "border-amber/30 bg-amber-soft/45 hover:border-amber/60"
                                  : "border-hairline/70 bg-surface hover:border-sage/50"
                              )}
                            >
                              <span className="flex min-w-0 items-center gap-2 text-[13px] font-medium">
                                {isDowntime ? (
                                  <Coffee className="h-3.5 w-3.5 shrink-0 text-amber" />
                                ) : (
                                  <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                                )}
                                <span
                                  className={cn(
                                    "truncate",
                                    isDowntime ? "text-amber" : "text-ink"
                                  )}
                                >
                                  {exp.event.title}
                                </span>
                                {exp.event.recurrenceRule !== "none" ? (
                                  <span className="hidden rounded bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-ink-muted capitalize sm:inline">
                                    {exp.event.recurrenceRule}
                                  </span>
                                ) : null}
                              </span>
                              <span className="shrink-0 font-mono text-xs tabular-nums text-ink-muted">
                                {exp.startTime} – {exp.endTime}
                              </span>
                            </button>
                          );
                        })}

                        {tasksForDay.map((tk) => (
                          <div
                            key={tk.id}
                            className="flex items-center justify-between gap-3 rounded-[10px] border border-hairline/50 bg-subtle/40 px-3 py-1.5 text-xs"
                          >
                            <span
                              className={cn(
                                "flex min-w-0 items-center gap-2",
                                tk.status === "done"
                                  ? "text-ink-muted line-through"
                                  : "text-ink-secondary"
                              )}
                            >
                              <ListTodo className="h-3.5 w-3.5 shrink-0 text-slate-accent" />
                              <span className="truncate">{tk.title}</span>
                            </span>
                            <span className="shrink-0 font-mono text-[11px] tabular-nums text-ink-muted">
                              {tk.dueTime && tk.dueTime !== "23:59"
                                ? tk.dueTime
                                : "Task"}
                            </span>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        ) : null}

        {/* MONTH OVERVIEW */}
        {data && mode === "month" ? (
          <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
            <section className="flex flex-col gap-2">
              <div className="grid grid-cols-7 gap-1 pb-1 text-center">
                {WEEKDAY_SHORT.map((label) => (
                  <span
                    key={label}
                    className="font-mono text-[11px] font-medium text-ink-muted"
                  >
                    {label}
                  </span>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {monthCells.map((cell) => {
                  const cellEvents = expandEventsForDate(events, cell.date);
                  const hasEvent = cellEvents.some(
                    (e) => e.event.kind === "event"
                  );
                  const hasDowntime = cellEvents.some(
                    (e) => e.event.kind === "protected_downtime"
                  );
                  const hasTask = allTasks.some(
                    (t) =>
                      t.status === "open" &&
                      (t.dueDate === cell.date || t.pinnedDate === cell.date)
                  );
                  const isToday = cell.date === todayDate;
                  const isSelected = cell.date === selectedDate;

                  return (
                    <button
                      key={cell.date}
                      type="button"
                      onClick={() => setRequestedDate(cell.date)}
                      onDoubleClick={() => {
                        setRequestedDate(cell.date);
                        setMode("day");
                      }}
                      className={cn(
                        "flex min-h-[68px] flex-col items-start justify-between rounded-[10px] border p-2 text-left spring-transition sm:min-h-[82px]",
                        isSelected
                          ? "border-sage bg-sage-soft/45"
                          : isToday
                            ? "border-sage/50 bg-surface"
                            : "border-hairline/60 bg-surface/70 hover:border-hairline hover:bg-surface",
                        !cell.inMonth && "opacity-40"
                      )}
                    >
                      <span
                        className={cn(
                          "font-mono text-xs tabular-nums",
                          isToday
                            ? "font-semibold text-sage"
                            : isSelected
                              ? "font-semibold text-ink"
                              : "text-ink-secondary"
                        )}
                      >
                        {cell.dayNumber}
                      </span>

                      <div className="flex flex-wrap items-center gap-1">
                        {hasEvent ? (
                          <span
                            className="h-1.5 w-1.5 rounded-full bg-sage"
                            title="Event"
                          />
                        ) : null}
                        {hasDowntime ? (
                          <span
                            className="h-1.5 w-1.5 rounded-full bg-amber"
                            title="Protected downtime"
                          />
                        ) : null}
                        {hasTask ? (
                          <span
                            className="h-1.5 w-1.5 rounded-full bg-slate-accent"
                            title="Task due"
                          />
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-ink-muted">
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-sage" />
                  Event
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber" />
                  Protected downtime
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-slate-accent" />
                  Task due
                </span>
              </div>
            </section>

            {/* Selected Day Agenda Panel */}
            <aside className="flex flex-col gap-4 rounded-xl border border-hairline bg-surface p-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-ink">
                    {selectedDate ? formatFriendlyDate(selectedDate) : ""}
                  </h2>
                  <p className="font-mono text-xs text-slate-accent">
                    {selectedDate
                      ? `${formatDuration(getDayFreeMinutes(selectedDate))} open`
                      : ""}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setMode("day")}
                    className="rounded-md border border-hairline bg-subtle px-2.5 py-1 text-xs font-medium text-ink-secondary hover:text-ink"
                  >
                    Day rail
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openNewEventSheet({ date: selectedDate || todayDate })
                    }
                    aria-label="Add block"
                    className="rounded-md bg-sage p-1.5 text-sage-ink hover:opacity-90"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                {selectedDayExpanded.length === 0 &&
                selectedDayTasks.length === 0 ? (
                  <p className="py-4 text-xs text-ink-muted">
                    No blocks or tasks scheduled for this date.
                  </p>
                ) : (
                  <>
                    {selectedDayExpanded.map((exp) => {
                      const isDowntime =
                        exp.event.kind === "protected_downtime";
                      return (
                        <button
                          key={exp.event.id}
                          type="button"
                          onClick={() => openEditEventSheet(exp.event)}
                          className={cn(
                            "flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs spring-transition",
                            isDowntime
                              ? "border-amber/30 bg-amber-soft/45"
                              : "border-hairline/70 bg-canvas hover:border-sage/50"
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2 font-medium text-ink">
                            {isDowntime ? (
                              <Coffee className="h-3.5 w-3.5 shrink-0 text-amber" />
                            ) : (
                              <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                            )}
                            <span className="truncate">{exp.event.title}</span>
                          </span>
                          <span className="shrink-0 font-mono text-[11px] text-ink-muted">
                            {exp.startTime}–{exp.endTime}
                          </span>
                        </button>
                      );
                    })}

                    {selectedDayTasks.map((tk) => (
                      <div
                        key={tk.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-hairline/50 bg-subtle/40 px-3 py-2 text-xs"
                      >
                        <span
                          className={cn(
                            "flex min-w-0 items-center gap-2",
                            tk.status === "done"
                              ? "text-ink-muted line-through"
                              : "text-ink-secondary"
                          )}
                        >
                          <ListTodo className="h-3.5 w-3.5 shrink-0 text-slate-accent" />
                          <span className="truncate">{tk.title}</span>
                        </span>
                        <span className="shrink-0 font-mono text-[11px] text-ink-muted">
                          {tk.dueTime && tk.dueTime !== "23:59"
                            ? tk.dueTime
                            : "Due"}
                        </span>
                      </div>
                    ))}
                  </>
                )}
              </div>
            </aside>
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}
