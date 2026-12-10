"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Coffee,
  ListTodo,
  Plus,
  SkipForward,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import {
  AllClearPanel,
  AnimatedCheckCircle,
  HabitGlyph,
  type HabitIconKind,
  QuotaDots,
  RhythmCellStrip,
  type RhythmDay,
} from "@/components/BrandVisuals";
import { EndOfDaySheet } from "@/components/EndOfDaySheet";
import {
  EventSheet,
  type EventSheetSavePayload,
} from "@/components/EventSheet";
import { LivingHorizon } from "@/components/LivingHorizon";
import { MobilePocketView } from "@/components/MobilePocketView";
import {
  type QuickAddPayload,
  QuickAddSheet,
} from "@/components/QuickAddSheet";
import {
  buildDayTimeline,
  computeAdaptiveSuggestion,
  formatDuration,
  type TimelineBlock,
} from "@/lib/calendar-engine";
import { cn } from "@/lib/cn";
import { addDays, formatFriendlyDate } from "@/lib/habit-engine";
import { useHoldToSeal } from "@/lib/hooks/use-hold-to-seal";
import { parseQuickInput } from "@/lib/nlp-parser";
import type {
  EventRecord,
  HabitRecord,
  OccurrenceStatus,
  TaskRecord,
  TimeOfDay,
  TodayHabitItem,
  TodayPayload,
} from "@/lib/repo/types";
import {
  playClearChime,
  playCompleteTap,
  playPentatonicSeal,
  playUndoClick,
} from "@/lib/sfx";

const TIME_GROUPS: { key: TimeOfDay; label: string }[] = [
  { key: "morning", label: "Morning" },
  { key: "afternoon", label: "Afternoon" },
  { key: "evening", label: "Evening" },
  { key: "anytime", label: "Anytime" },
];

function getBlockIcon(block: TimelineBlock) {
  if (block.kind === "downtime") return Coffee;
  if (block.kind === "event") return Calendar;
  if (block.kind === "habit") return CheckCircle2;
  if (block.kind === "task") return ListTodo;
  return Clock;
}

function DesktopHoldHabitShell({
  habitTitle,
  isCompleting,
  onSeal,
  onQuickTap,
  onKeySpaceSeal,
  children,
}: {
  habitTitle: string;
  isCompleting: boolean;
  onSeal: () => void;
  onQuickTap: () => void;
  onKeySpaceSeal: () => void;
  children: (hold: { isHolding: boolean; progress: number }) => React.ReactNode;
}) {
  const { progress, isHolding, justSealed, bind } = useHoldToSeal({
    disabled: isCompleting,
    onSeal,
    onQuickTap,
  });

  return (
    <div
      {...bind}
      role="button"
      tabIndex={0}
      aria-label={`${habitTitle} — hold to seal or tap for details`}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onQuickTap();
        } else if (e.key === " " && !e.repeat) {
          e.preventDefault();
          onKeySpaceSeal();
        }
      }}
      className={cn(
        "group relative flex cursor-pointer select-none flex-col gap-2 overflow-hidden rounded-[12px] bg-canvas px-2.5 py-2.5 spring-transition hover:bg-surface/80",
        justSealed && "animate-seal-stamp"
      )}
    >
      {isHolding ? (
        <div
          aria-hidden="true"
          className="hold-seal-fill pointer-events-none absolute inset-0 bg-sage/16"
          style={{ transform: `scaleX(${progress})` }}
        />
      ) : null}
      <div className="relative z-10 flex flex-col gap-2">
        {children({ isHolding, progress })}
      </div>
    </div>
  );
}

function formatSourceLabel(source: string): string {
  if (source === "typewriter") return "Auto · Typewriter";
  if (source === "califorge") return "Auto · Califorge";
  if (source === "study_hub") return "Auto · StudyHub";
  return source.charAt(0).toUpperCase() + source.slice(1);
}

function formatModeLabel(habit: HabitRecord): string {
  if (habit.mode === "weekly_quota") {
    const target = habit.scheduleRuleJson?.weeklyTarget ?? 3;
    return `Weekly quota (${target}x/wk · min ${habit.minRestDays} rest day)`;
  }
  const base = habit.mode === "fixed" ? "Fixed" : "Reschedulable";
  return habit.reminderTime ? `${base} · ${habit.reminderTime}` : base;
}

function getHabitIcon(habit: HabitRecord): HabitIconKind {
  return habit.scheduleRuleJson?.icon ?? "stretch";
}

function getHabitGoalLabel(habit: HabitRecord): string {
  return habit.scheduleRuleJson?.goalLabel ?? "Personal";
}

export function TodayView() {
  const [data, setData] = useState<TodayPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [requestedDate, setRequestedDate] = useState<string | undefined>(
    undefined
  );
  const [todayRealProgress, setTodayRealProgress] = useState(0);

  const [nowDate, setNowDate] = useState<Date>(() => new Date());
  const [completedOpen, setCompletedOpen] = useState(true);
  const [earlierOpen, setEarlierOpen] = useState(false);
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [activeSlotId, setActiveSlotId] = useState<string | null>(null);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddInitialTime, setQuickAddInitialTime] = useState<string | null>(
    null
  );
  const [eodOpen, setEodOpen] = useState(false);
  const [eventSheetOpen, setEventSheetOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<EventRecord | null>(null);
  const [pushStatus, setPushStatus] = useState<{
    configured: boolean;
    publicKey: string | null;
    subscribed: boolean;
  }>({ configured: false, publicKey: null, subscribed: false });
  const [inlineTaskTitle, setInlineTaskTitle] = useState("");
  const [earnedQuotaId, setEarnedQuotaId] = useState<string | null>(null);

  const [completingIds, setCompletingIds] = useState<string[]>([]);
  const [exitingIds, setExitingIds] = useState<string[]>([]);
  const [completedPulse, setCompletedPulse] = useState(false);

  const swipeState = useRef<{
    id: string;
    kind: "habit" | "task";
    startX: number;
    startY: number;
    axis: "pending" | "horizontal" | "vertical";
    edgeSafe: boolean;
  } | null>(null);
  const [swipeOffset, setSwipeOffset] = useState<{ id: string; dx: number } | null>(
    null
  );
  const timersRef = useRef<number[]>([]);

  const fetchToday = useCallback(async (date?: string) => {
    try {
      const qs = date ? `?date=${encodeURIComponent(date)}` : "";
      const res = await fetch(`/api/today${qs}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load Today");
      const json = (await res.json()) as TodayPayload;
      setData(json);

      if (!date || json.selectedDate === json.todayDate) {
        const doneHabits = json.habits.filter(
          (i) =>
            i.occurrence.status === "completed" ||
            i.occurrence.status === "skipped"
        ).length;
        const doneTks = json.tasks.filter((t) => t.status === "done").length;
        const tot = json.habits.length + json.tasks.length;
        setTodayRealProgress(tot > 0 ? (doneHabits + doneTks) / tot : 0);
      }
    } catch {
      toast.error("Could not load today's data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchToday(requestedDate);
  }, [fetchToday, requestedDate]);

  useEffect(() => {
    const id = window.setInterval(() => setNowDate(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("checkin") === "1") {
      setEodOpen(true);
    }
    void fetch("/api/push/subscribe", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          info: {
            configured?: boolean;
            publicKey?: string | null;
            subscriptionCount?: number;
          } | null
        ) => {
          if (!info) return;
          setPushStatus({
            configured: Boolean(info.configured),
            publicKey: info.publicKey ?? null,
            subscribed:
              (info.subscriptionCount ?? 0) > 0 &&
              typeof Notification !== "undefined" &&
              Notification.permission === "granted",
          });
        }
      )
      .catch(() => {});
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    function onRefresh() {
      void fetchToday(requestedDate);
    }
    function onMagicSlot(e: Event) {
      const detail = (e as CustomEvent<{ time?: string }>).detail;
      if (detail?.time) {
        setQuickAddInitialTime(detail.time);
        setQuickAddOpen(true);
      }
    }
    window.addEventListener("lifehub:refresh", onRefresh);
    window.addEventListener("lifehub:magic-slot", onMagicSlot);
    return () => {
      window.removeEventListener("lifehub:refresh", onRefresh);
      window.removeEventListener("lifehub:magic-slot", onMagicSlot);
      for (const t of timers) window.clearTimeout(t);
    };
  }, [fetchToday, requestedDate]);

  const sfxEnabled = data?.settings.sfxEnabled ?? true;
  const recoveryMode = Boolean(data?.settings.pausedUntil);
  const todayDate = data?.todayDate ?? "";
  const selectedDate = data?.selectedDate ?? todayDate;
  const isViewingToday = !todayDate || selectedDate === todayDate;

  const habitItems: TodayHabitItem[] = data?.habits ?? [];
  const tasks: TaskRecord[] = data?.tasks ?? [];
  const events: EventRecord[] = data?.events ?? [];
  const weekDays: RhythmDay[] = data?.weekDays ?? [];

  const unconfirmedHabits = habitItems.filter(
    (item) => item.occurrence.status === "unconfirmed"
  );
  const activeHabits = habitItems.filter(
    (item) => item.occurrence.status === "open"
  );
  const completedHabits = habitItems.filter(
    (item) =>
      item.occurrence.status === "completed" ||
      item.occurrence.status === "skipped"
  );
  const openTasks = tasks.filter((t) => t.status === "open");
  const doneTasks = tasks.filter((t) => t.status === "done");

  const totalItems = habitItems.length + tasks.length;
  const finishedCount = completedHabits.length + doneTasks.length;
  const progress = totalItems > 0 ? finishedCount / totalItems : 0;
  const habitsDoneCount = habitItems.filter(
    (item) => item.occurrence.status === "completed"
  ).length;

  const dayTimeline = buildDayTimeline({
    selectedDate: selectedDate || todayDate,
    todayDate,
    nowDate,
    settings: data?.settings ?? {
      wakingStart: "07:00",
      wakingEnd: "23:00",
      eodCheckinTime: "21:00",
    },
    events,
    habits: habitItems,
    tasks,
  });

  const pastTimeline = isViewingToday
    ? dayTimeline.items.filter((t) => t.temporalState === "past")
    : [];
  const currentAndUpcoming = isViewingToday
    ? dayTimeline.items.filter((t) => t.temporalState !== "past")
    : dayTimeline.items;

  const nextOpenWindow = dayTimeline.freeWindows.find(
    (fw) => !isViewingToday || fw.endMin > dayTimeline.nowMinutes + 15
  );

  function scheduleTimer(fn: () => void, ms: number) {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
  }

  function triggerCompletedPulse() {
    setCompletedPulse(true);
    scheduleTimer(() => setCompletedPulse(false), 620);
  }

  async function persistOccurrenceStatus(
    habitId: string,
    status: OccurrenceStatus,
    prevStatus: OccurrenceStatus,
    logicalDateOverride?: string
  ) {
    const targetLogicalDate =
      logicalDateOverride ??
      habitItems.find((i) => i.habit.id === habitId)?.occurrence.logicalDate ??
      selectedDate;
    try {
      const res = await fetch("/api/occurrences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          habitId,
          logicalDate: targetLogicalDate,
          status,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      void fetchToday(selectedDate);
    } catch {
      setData((curr) =>
        curr
          ? {
              ...curr,
              habits: curr.habits.map((item) =>
                item.habit.id === habitId
                  ? {
                      ...item,
                      occurrence: { ...item.occurrence, status: prevStatus },
                    }
                  : item
              ),
            }
          : curr
      );
      toast.error("Failed to save habit status.");
    }
  }

  function applyLocalHabitStatus(habitId: string, status: OccurrenceStatus) {
    setData((curr) => {
      if (!curr) return curr;
      const nextHabits = curr.habits.map((item) =>
        item.habit.id === habitId
          ? {
              ...item,
              occurrence: { ...item.occurrence, status },
            }
          : item
      );
      if (isViewingToday) {
        const doneH = nextHabits.filter(
          (i) =>
            i.occurrence.status === "completed" ||
            i.occurrence.status === "skipped"
        ).length;
        const doneT = curr.tasks.filter((t) => t.status === "done").length;
        const tot = nextHabits.length + curr.tasks.length;
        setTodayRealProgress(tot > 0 ? (doneH + doneT) / tot : 0);
      }
      return { ...curr, habits: nextHabits };
    });
  }

  function completeHabitAnimated(habitId: string) {
    const target = habitItems.find((item) => item.habit.id === habitId);
    if (
      !target ||
      completingIds.includes(habitId) ||
      exitingIds.includes(habitId)
    ) {
      return;
    }

    const prevStatus = target.occurrence.status;
    const remainingAfter = activeHabits.filter(
      (item) => item.habit.id !== habitId
    ).length;

    playPentatonicSeal(sfxEnabled, habitsDoneCount);
    setExpandedRowId((curr) => (curr === habitId ? null : curr));
    setCompletingIds((curr) => [...curr, habitId]);
    if (target.habit.mode === "weekly_quota") {
      setEarnedQuotaId(habitId);
    }

    scheduleTimer(() => {
      setExitingIds((curr) => [...curr, habitId]);
    }, 340);

    scheduleTimer(() => {
      applyLocalHabitStatus(habitId, "completed");
      setCompletingIds((curr) => curr.filter((x) => x !== habitId));
      setExitingIds((curr) => curr.filter((x) => x !== habitId));
      setEarnedQuotaId(null);
      setCompletedOpen(true);
      triggerCompletedPulse();

      if (remainingAfter === 0 && unconfirmedHabits.length === 0) {
        playClearChime(sfxEnabled);
      }

      void persistOccurrenceStatus(habitId, "completed", prevStatus);

      toast(`${target.habit.title} completed`, {
        action: {
          label: "Undo",
          onClick: () => {
            playUndoClick(sfxEnabled);
            applyLocalHabitStatus(habitId, prevStatus);
            void persistOccurrenceStatus(habitId, prevStatus, "completed");
          },
        },
      });
    }, 560);
  }

  function skipOrReopenHabit(
    habitId: string,
    nextStatus: OccurrenceStatus,
    label: string,
    logicalDateOverride?: string
  ) {
    const target = habitItems.find((item) => item.habit.id === habitId);
    if (!target) return;
    const prevStatus = target.occurrence.status;
    const occDate = logicalDateOverride ?? target.occurrence.logicalDate;

    playUndoClick(sfxEnabled);
    setExpandedRowId(null);
    applyLocalHabitStatus(habitId, nextStatus);
    if (nextStatus === "skipped" || nextStatus === "completed") {
      triggerCompletedPulse();
    }

    void persistOccurrenceStatus(habitId, nextStatus, prevStatus, occDate);

    toast(`${target.habit.title} marked ${label}`, {
      action: {
        label: "Undo",
        onClick: () => {
          playUndoClick(sfxEnabled);
          applyLocalHabitStatus(habitId, prevStatus);
          void persistOccurrenceStatus(habitId, prevStatus, nextStatus, occDate);
        },
      },
    });
  }

  async function persistReschedule(
    habitId: string,
    fromDate: string,
    toDate: string,
    scheduledTime?: string | null
  ) {
    try {
      const res = await fetch("/api/occurrences/reschedule", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          habitId,
          fromDate,
          toDate,
          scheduledTime,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      void fetchToday(selectedDate);
    } catch {
      toast.error("Could not reschedule habit.");
    }
  }

  async function handleEnableNotifications() {
    if (typeof window === "undefined" || !("Notification" in window)) {
      toast("Notifications are not supported in this browser.");
      return;
    }

    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      toast("Notification permission was not granted.");
      return;
    }

    if (!pushStatus.configured || !pushStatus.publicKey || !("serviceWorker" in navigator)) {
      toast("Browser permission granted — add VAPID keys in env to enable Android Web Push.");
      return;
    }

    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      const sub =
        existing ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: pushStatus.publicKey,
        }));
      const json = sub.toJSON();
      if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
        await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            endpoint: json.endpoint,
            keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
          }),
        });
        setPushStatus((curr) => ({ ...curr, subscribed: true }));
        toast("Push reminders enabled on this device.");
      }
    } catch {
      toast.error("Could not complete Web Push subscription.");
    }
  }

  async function persistTaskStatus(
    taskId: string,
    status: "open" | "done",
    prevStatus: "open" | "done"
  ) {
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error("Failed");
      void fetchToday(selectedDate);
    } catch {
      setData((curr) =>
        curr
          ? {
              ...curr,
              tasks: curr.tasks.map((t) =>
                t.id === taskId ? { ...t, status: prevStatus } : t
              ),
            }
          : curr
      );
      toast.error("Failed to save task status.");
    }
  }

  function applyLocalTaskStatus(taskId: string, status: "open" | "done") {
    setData((curr) => {
      if (!curr) return curr;
      const nextTasks = curr.tasks.map((t) =>
        t.id === taskId ? { ...t, status } : t
      );
      if (isViewingToday) {
        const doneH = curr.habits.filter(
          (i) =>
            i.occurrence.status === "completed" ||
            i.occurrence.status === "skipped"
        ).length;
        const doneT = nextTasks.filter((t) => t.status === "done").length;
        const tot = curr.habits.length + nextTasks.length;
        setTodayRealProgress(tot > 0 ? (doneH + doneT) / tot : 0);
      }
      return { ...curr, tasks: nextTasks };
    });
  }

  function completeTaskAnimated(taskId: string) {
    const target = tasks.find((t) => t.id === taskId);
    if (!target || completingIds.includes(taskId) || exitingIds.includes(taskId))
      return;

    if (target.status === "done") {
      playUndoClick(sfxEnabled);
      applyLocalTaskStatus(taskId, "open");
      void persistTaskStatus(taskId, "open", "done");
      toast(`Reopened "${target.title}"`);
      return;
    }

    playCompleteTap(sfxEnabled);
    setExpandedRowId((curr) => (curr === taskId ? null : curr));
    setCompletingIds((curr) => [...curr, taskId]);

    scheduleTimer(() => {
      setExitingIds((curr) => [...curr, taskId]);
    }, 320);

    scheduleTimer(() => {
      applyLocalTaskStatus(taskId, "done");
      setCompletingIds((curr) => curr.filter((x) => x !== taskId));
      setExitingIds((curr) => curr.filter((x) => x !== taskId));
      setCompletedOpen(true);
      triggerCompletedPulse();

      void persistTaskStatus(taskId, "done", "open");

      toast(`"${target.title}" completed`, {
        action: {
          label: "Undo",
          onClick: () => {
            playUndoClick(sfxEnabled);
            applyLocalTaskStatus(taskId, "open");
            void persistTaskStatus(taskId, "open", "done");
          },
        },
      });
    }, 540);
  }

  async function updateSettingsPatch(patch: {
    sfxEnabled?: boolean;
    pausedUntil?: string | null;
    theme?: string;
  }) {
    setData((curr) =>
      curr ? { ...curr, settings: { ...curr.settings, ...patch } } : curr
    );
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error("Failed");
    } catch {
      toast.error("Could not update settings.");
      void fetchToday(selectedDate);
    }
  }

  async function handleQuickAdd(payload: QuickAddPayload) {
    playCompleteTap(sfxEnabled);
    if (payload.kind === "habit") {
      try {
        const res = await fetch("/api/habits", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: payload.title,
            goalId: payload.goalId,
            icon: payload.icon,
            timeOfDay: payload.timeOfDay,
            mode: payload.mode,
            reminderTime: payload.reminderTime ?? payload.dueTime ?? null,
            weeklyTarget: payload.weeklyTarget,
            durationMinutes: payload.durationMinutes,
          }),
        });
        if (!res.ok) throw new Error("Failed");
        window.dispatchEvent(new CustomEvent("lifehub:refresh"));
        toast(`Added habit "${payload.title}"`);
        void fetchToday(selectedDate);
      } catch {
        toast.error("Could not create habit.");
      }
    } else {
      try {
        const res = await fetch("/api/tasks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: payload.title,
            goalId: payload.goalId,
            dueDate: payload.dueDate ?? (selectedDate || null),
            dueTime: payload.dueTime ?? null,
            pinnedDate: selectedDate || null,
            priority: payload.priority ?? "normal",
          }),
        });
        if (!res.ok) throw new Error("Failed");
        window.dispatchEvent(new CustomEvent("lifehub:refresh"));
        toast(`Added task "${payload.title}"`);
        void fetchToday(selectedDate);
      } catch {
        toast.error("Could not create task.");
      }
    }
  }

  async function handleInlineTaskSubmit(e: React.FormEvent) {
    e.preventDefault();
    const raw = inlineTaskTitle.trim();
    if (!raw) return;
    const parsed = parseQuickInput(raw, todayDate || selectedDate);
    const title = parsed.cleanTitle || raw;
    setInlineTaskTitle("");
    playCompleteTap(sfxEnabled);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          dueDate: parsed.date ?? (selectedDate || null),
          dueTime: parsed.time ?? null,
          pinnedDate: selectedDate || null,
          priority: parsed.priority,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      void fetchToday(selectedDate);
    } catch {
      toast.error("Could not add task.");
    }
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
          : `Added "${payload.title}" to timeline`
      );
      void fetchToday(selectedDate);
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
      void fetchToday(selectedDate);
      toast(`Removed "${event.title}"`, {
        action: {
          label: "Undo",
          onClick: () => {
            void fetch(
              `/api/events/${encodeURIComponent(event.id)}/restore`,
              { method: "POST" }
            ).then(() => void fetchToday(selectedDate));
          },
        },
      });
    } catch {
      toast.error("Could not delete time block.");
    }
  }

  function slotItemIntoFreeWindow(
    targetTime: string,
    label: string,
    linkedId?: string
  ) {
    const matchedHabit = linkedId
      ? habitItems.find((item) => item.habit.id === linkedId)
      : undefined;
    const matchedTask =
      !matchedHabit && linkedId
        ? tasks.find((tk) => tk.id === linkedId)
        : undefined;
    const prevScheduledTime = matchedHabit?.occurrence.scheduledTime ?? null;
    const prevTaskDueTime = matchedTask?.dueTime ?? null;
    const originDate = matchedHabit?.occurrence.logicalDate ?? selectedDate;

    playCompleteTap(sfxEnabled);
    setActiveSlotId(null);

    if (matchedHabit) {
      void persistReschedule(
        matchedHabit.habit.id,
        originDate,
        selectedDate,
        targetTime
      );
    } else if (matchedTask) {
      void fetch(`/api/tasks/${encodeURIComponent(matchedTask.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dueTime: targetTime }),
      }).then(() => void fetchToday(selectedDate));
    }

    toast(`Slotted "${label}" into ${targetTime}`, {
      action: {
        label: "Undo",
        onClick: () => {
          playUndoClick(sfxEnabled);
          if (matchedHabit) {
            void persistReschedule(
              matchedHabit.habit.id,
              selectedDate,
              originDate,
              prevScheduledTime
            );
          } else if (matchedTask) {
            void fetch(`/api/tasks/${encodeURIComponent(matchedTask.id)}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ dueTime: prevTaskDueTime }),
            }).then(() => void fetchToday(selectedDate));
          }
        },
      },
    });
  }

  function onTouchStartRow(
    id: string,
    kind: "habit" | "task",
    clientX: number,
    clientY: number
  ) {
    const width = typeof window !== "undefined" ? window.innerWidth : 390;
    const edgeSafe = clientX > 24 && clientX < width - 24;
    swipeState.current = {
      id,
      kind,
      startX: clientX,
      startY: clientY,
      axis: "pending",
      edgeSafe,
    };
  }

  function onTouchMoveRow(id: string, clientX: number, clientY: number) {
    const s = swipeState.current;
    if (!s || !s.edgeSafe || s.id !== id) return;
    const rawDx = clientX - s.startX;
    const rawDy = clientY - s.startY;
    if (s.axis === "pending") {
      if (Math.abs(rawDx) < 8 && Math.abs(rawDy) < 8) return;
      s.axis =
        Math.abs(rawDx) > Math.abs(rawDy) * 1.3 ? "horizontal" : "vertical";
    }
    if (s.axis !== "horizontal") return;
    const dx = Math.max(-96, Math.min(96, rawDx));
    setSwipeOffset({ id, dx });
  }

  function onTouchEndRow(id: string) {
    const s = swipeState.current;
    const offset = swipeOffset?.id === id ? swipeOffset.dx : 0;
    swipeState.current = null;
    setSwipeOffset(null);

    if (!s || !s.edgeSafe) return;
    if (offset > 64) {
      if (s.kind === "habit") completeHabitAnimated(id);
      else completeTaskAnimated(id);
    } else if (offset < -64 && s.kind === "habit") {
      skipOrReopenHabit(id, "skipped", "skipped");
    }
  }

  const slotCandidates = [
    ...activeHabits.map((item) => ({
      id: item.habit.id,
      label: item.habit.title,
    })),
    ...openTasks.map((t) => ({ id: t.id, label: t.title })),
  ];

  const allHabitsClear =
    !loading && activeHabits.length === 0 && unconfirmedHabits.length === 0;

  return (
    <AppShell
      recoveryMode={recoveryMode}
      onToggleRecovery={() => {
        const nextPaused = recoveryMode ? null : todayDate || "paused";
        playUndoClick(sfxEnabled);
        void updateSettingsPatch({ pausedUntil: nextPaused });
        toast(
          nextPaused
            ? "Recovery mode enabled — schedules paused without penalties."
            : "Recovery mode turned off."
        );
      }}
      sfxEnabled={sfxEnabled}
      onToggleSfx={() => {
        const next = !sfxEnabled;
        if (next) playCompleteTap(true);
        void updateSettingsPatch({ sfxEnabled: next });
      }}
      openTaskCount={data?.totalOpenTaskCount ?? openTasks.length}
      onQuickAdd={() => {
        setQuickAddInitialTime(null);
        setQuickAddOpen(true);
      }}
      onMagicDropSlot={(slotTime) => {
        setQuickAddInitialTime(slotTime);
        setQuickAddOpen(true);
      }}
      onOpenCheckIn={() => setEodOpen(true)}
      pushSubscribed={pushStatus.subscribed}
      onEnableNotifications={() => void handleEnableNotifications()}
      commandBarDisabled={eodOpen || quickAddOpen || eventSheetOpen}
    >
      <QuickAddSheet
        open={quickAddOpen}
        initialTime={quickAddInitialTime}
        onOpenChange={(open) => {
          setQuickAddOpen(open);
          if (!open) setQuickAddInitialTime(null);
        }}
        onAdd={(payload) => void handleQuickAdd(payload)}
      />

      <EventSheet
        open={eventSheetOpen}
        event={editingEvent}
        defaultDate={selectedDate || todayDate}
        onOpenChange={(open) => {
          setEventSheetOpen(open);
          if (!open) setEditingEvent(null);
        }}
        onSave={handleSaveEvent}
        onDelete={handleDeleteEvent}
      />

      <EndOfDaySheet
        open={eodOpen}
        onOpenChange={setEodOpen}
        items={[...unconfirmedHabits, ...activeHabits]}
        todayDate={todayDate}
        sfxEnabled={sfxEnabled}
        onResolve={async (habitId, logicalDate, status) => {
          const prevStatus =
            habitItems.find((i) => i.habit.id === habitId)?.occurrence.status ??
            "open";
          applyLocalHabitStatus(habitId, status);
          await persistOccurrenceStatus(habitId, status, prevStatus, logicalDate);
        }}
        onMoveToTomorrow={async (habitId, fromDate, toDate) => {
          await persistReschedule(habitId, fromDate, toDate);
          toast(`Moved to ${formatFriendlyDate(toDate)}`);
        }}
      />

      {/* MOBILE POCKET SIDEKICK MODE */}
      <div className="md:hidden">
        <MobilePocketView
          nowDate={nowDate}
          todayDate={todayDate}
          selectedDate={selectedDate}
          isViewingToday={isViewingToday}
          progress={progress}
          finishedCount={finishedCount}
          totalItems={totalItems}
          habitsDoneCount={habitsDoneCount}
          weekDays={weekDays}
          habitItems={habitItems}
          tasks={tasks}
          events={events}
          dayTimeline={dayTimeline}
          recoveryMode={recoveryMode}
          sfxEnabled={sfxEnabled}
          pushSubscribed={pushStatus.subscribed}
          onSelectDate={(date) => setRequestedDate(date)}
          onResetToToday={() => setRequestedDate(undefined)}
          onSealHabit={(habitId) => completeHabitAnimated(habitId)}
          onSkipOrReopenHabit={skipOrReopenHabit}
          onRescheduleHabit={(habitId, fromDate, toDate, scheduledTime) =>
            void persistReschedule(habitId, fromDate, toDate, scheduledTime)
          }
          onToggleTask={(taskId) => completeTaskAnimated(taskId)}
          onSlotIntoWindow={slotItemIntoFreeWindow}
          onOpenEvent={(ev) => {
            setEditingEvent(ev);
            setEventSheetOpen(true);
          }}
          onOpenNewEvent={() => {
            setEditingEvent(null);
            setEventSheetOpen(true);
          }}
          onOpenEod={() => setEodOpen(true)}
          onToggleRecovery={() => {
            const nextPaused = recoveryMode ? null : todayDate || "paused";
            playUndoClick(sfxEnabled);
            void updateSettingsPatch({ pausedUntil: nextPaused });
          }}
          onToggleSfx={() => {
            const next = !sfxEnabled;
            if (next) playCompleteTap(true);
            void updateSettingsPatch({ sfxEnabled: next });
          }}
          onEnableNotifications={() => void handleEnableNotifications()}
        />
      </div>

      {/* DESKTOP CALM COMMAND DESK */}
      <div className="mx-auto hidden max-w-[1120px] px-10 pt-7 md:block">
        <LivingHorizon
          variant="compact"
          nowDate={nowDate}
          progress={progress}
          completedCount={finishedCount}
          totalCount={totalItems}
          selectedDate={selectedDate}
          todayDate={todayDate}
          recoveryMode={recoveryMode}
          titleSlot={
            <div className="flex items-center gap-3">
              <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.03em] text-ink">
                {isViewingToday ? "Today" : formatFriendlyDate(selectedDate)}
              </h1>
              {!isViewingToday ? (
                <button
                  type="button"
                  onClick={() => setRequestedDate(undefined)}
                  className="rounded-full border border-hairline bg-surface/80 px-2.5 py-0.5 text-xs font-medium text-ink-secondary spring-transition hover:text-ink"
                >
                  Back to today
                </button>
              ) : null}
            </div>
          }
          subtitleSlot={
            <div className="flex items-center gap-3 text-[13px] text-ink-muted">
              <span>
                {selectedDate ? formatFriendlyDate(selectedDate) : "Loading…"}
              </span>
              {nextOpenWindow ? (
                <span className="text-slate-accent">
                  {formatDuration(nextOpenWindow.durationMinutes)} open at{" "}
                  {nextOpenWindow.startTime}
                </span>
              ) : null}
            </div>
          }
          rightSlot={
            <div className="flex flex-col items-end gap-2.5">
              <div className="flex items-center gap-2">
                {isViewingToday &&
                (unconfirmedHabits.length > 0 || activeHabits.length > 0) ? (
                  <button
                    type="button"
                    onClick={() => setEodOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface/85 px-3 py-1.5 text-xs font-medium text-ink-secondary backdrop-blur-sm spring-transition hover:border-sage/50 hover:text-ink"
                  >
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        unconfirmedHabits.length > 0
                          ? "bg-amber"
                          : "bg-ink-muted"
                      )}
                    />
                    <span>Check-in</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    setQuickAddInitialTime(null);
                    setQuickAddOpen(true);
                  }}
                  title="Quick Add (N)"
                  className="inline-flex items-center gap-1.5 rounded-full bg-sage px-3.5 py-1.5 text-[13px] font-medium text-sage-ink shadow-xs spring-transition hover:opacity-90"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </button>
              </div>
              <RhythmCellStrip
                days={weekDays}
                selectedDate={selectedDate}
                onSelectDay={(date) => setRequestedDate(date)}
                todayProgress={todayRealProgress}
              />
            </div>
          }
        />

        {/* Recovery Banner */}
        {recoveryMode ? (
          <div className="mt-5 flex items-center justify-between rounded-[10px] bg-amber-soft px-4 py-2.5 text-[13px] text-amber">
            <span>
              Recovery mode active — daily streaks and reminders are paused without penalty.
            </span>
            <button
              type="button"
              onClick={() => void updateSettingsPatch({ pausedUntil: null })}
              className="rounded-md border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink"
            >
              Resume
            </button>
          </div>
        ) : null}

        {/* Two-column Desktop / Switched Mobile Body */}
        <div className="mt-6 grid grid-cols-1 gap-10 md:grid-cols-[1fr_336px] md:gap-14">
          {/* LEFT: Tactile Focus Stream */}
          <section className="flex flex-col gap-6">
            {loading ? (
              <div className="flex flex-col gap-3 py-2">
                <div className="h-11 animate-pulse rounded-[10px] bg-subtle" />
                <div className="h-11 animate-pulse rounded-[10px] bg-subtle" />
                <div className="h-11 animate-pulse rounded-[10px] bg-subtle" />
              </div>
            ) : null}

            {/* Unconfirmed Nudge */}
            {unconfirmedHabits.map(({ habit, occurrence }) => (
              <div
                key={habit.id}
                className="flex items-center justify-between gap-3 rounded-[10px] bg-amber-soft px-3.5 py-3"
              >
                <div className="flex items-center gap-3">
                  <HabitGlyph icon={getHabitIcon(habit)} tone="amber" />
                  <div>
                    <p className="text-sm font-medium text-ink">
                      {habit.title}
                    </p>
                    <p className="text-xs text-amber">
                      Unconfirmed
                      {occurrence.logicalDate !== selectedDate
                        ? ` (${formatFriendlyDate(occurrence.logicalDate)})`
                        : occurrence.scheduledTime || habit.reminderTime
                          ? ` from ${occurrence.scheduledTime ?? habit.reminderTime}`
                          : ""}{" "}
                      — not counted as missed
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      skipOrReopenHabit(
                        habit.id,
                        "completed",
                        "done",
                        occurrence.logicalDate
                      )
                    }
                    className="rounded-md bg-sage px-2.5 py-1 text-xs font-medium text-sage-ink spring-transition hover:opacity-90"
                  >
                    Done
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      skipOrReopenHabit(
                        habit.id,
                        "skipped",
                        "skipped",
                        occurrence.logicalDate
                      )
                    }
                    className="rounded-md border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-secondary spring-transition hover:text-ink"
                  >
                    Skip
                  </button>
                </div>
              </div>
            ))}

            {/* All-Clear Celebration Card */}
            {allHabitsClear ? (
              <AllClearPanel
                habitsCount={habitsDoneCount}
                tasksCount={doneTasks.length}
              />
            ) : null}

            {/* Smart Time-of-Day Habit Grouping */}
            {TIME_GROUPS.map((group) => {
              const groupItems = activeHabits.filter(
                (item) => item.habit.timeOfDay === group.key
              );
              if (groupItems.length === 0) return null;

              return (
                <div key={group.key} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between pb-1">
                    <span className="text-[13px] font-medium text-ink-muted">
                      {group.label}
                    </span>
                    <span className="font-mono text-xs tabular-nums text-ink-muted">
                      {groupItems.length} left
                    </span>
                  </div>

                  {groupItems.map(
                    ({ habit, occurrence, weeklyCompletedCount, schedulingHint }, idx) => {
                      const isCompleting = completingIds.includes(habit.id);
                      const isExiting = exitingIds.includes(habit.id);
                      const isExpanded = expandedRowId === habit.id;
                      const dx =
                        swipeOffset?.id === habit.id ? swipeOffset.dx : 0;
                      const weeklyTarget =
                        habit.scheduleRuleJson?.weeklyTarget ?? 3;
                      const adaptiveSuggestion = computeAdaptiveSuggestion(
                        { habit, occurrence, weeklyCompletedCount, schedulingHint },
                        dayTimeline.freeWindows,
                        {
                          isViewingToday,
                          nowMinutes: dayTimeline.nowMinutes,
                        }
                      );
                      const showAdaptiveSuggestion =
                        habit.mode === "weekly_quota" &&
                        schedulingHint?.status !== "quota_met" &&
                        weeklyCompletedCount < weeklyTarget &&
                        adaptiveSuggestion !== null &&
                        (adaptiveSuggestion.type === "rest_day" ||
                          occurrence.scheduledTime !==
                            adaptiveSuggestion.suggestedTime);
                      const nextMoveDate =
                        schedulingHint?.status === "rest_day" &&
                        schedulingHint.nextValidDate &&
                        schedulingHint.nextValidDate > selectedDate
                          ? schedulingHint.nextValidDate
                          : addDays(selectedDate, 1);
                    const earnedAnimateIdx =
                      earnedQuotaId === habit.id
                        ? weeklyCompletedCount
                        : undefined;
                    const displayedCompleted =
                      earnedQuotaId === habit.id
                        ? Math.min(weeklyTarget, weeklyCompletedCount + 1)
                        : weeklyCompletedCount;

                    return (
                      <div
                        key={habit.id}
                        className={cn(isExiting && "animate-row-exit")}
                      >
                        <div className="relative overflow-hidden rounded-[10px]">
                          {dx !== 0 ? (
                            <div
                              className={cn(
                                "absolute inset-0 flex items-center justify-between rounded-[10px] px-4 text-xs font-medium",
                                dx > 0
                                  ? "bg-sage-soft text-sage"
                                  : "bg-amber-soft text-amber"
                              )}
                            >
                              <span className="flex items-center gap-1.5">
                                <Check className="h-3.5 w-3.5" />
                                Done
                              </span>
                              <span className="flex items-center gap-1.5">
                                Skip
                                <SkipForward className="h-3.5 w-3.5" />
                              </span>
                            </div>
                          ) : null}

                          <DesktopHoldHabitShell
                            habitTitle={habit.title}
                            isCompleting={isCompleting}
                            onSeal={() => completeHabitAnimated(habit.id)}
                            onQuickTap={() =>
                              setExpandedRowId((curr) =>
                                curr === habit.id ? null : habit.id
                              )
                            }
                            onKeySpaceSeal={() => completeHabitAnimated(habit.id)}
                          >
                            {({ isHolding }) => (
                              <>
                                <div className="flex items-center justify-between gap-3">
                                  <div className="flex min-w-0 items-center gap-3">
                                    <AnimatedCheckCircle
                                      checked={isCompleting}
                                      label={`Complete ${habit.title}`}
                                      onClick={() => completeHabitAnimated(habit.id)}
                                    />
                                    <HabitGlyph
                                      icon={getHabitIcon(habit)}
                                      className={cn(isCompleting && "opacity-50")}
                                    />
                                    <div className="min-w-0">
                                      <span
                                        className={cn(
                                          "block truncate text-sm font-medium text-ink spring-transition",
                                          isCompleting &&
                                            "text-ink-muted line-through"
                                        )}
                                      >
                                        {habit.title}
                                      </span>
                                      <span className="block truncate text-xs text-ink-muted">
                                        {isHolding
                                          ? "Keep holding to seal…"
                                          : getHabitGoalLabel(habit)}
                                      </span>
                                    </div>
                                  </div>

                                  <div className="flex shrink-0 items-center gap-2">
                                    <div className="hidden items-center gap-1 opacity-0 spring-transition group-hover:opacity-100 md:flex">
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          skipOrReopenHabit(
                                            habit.id,
                                            "skipped",
                                            "skipped"
                                          );
                                        }}
                                        className="rounded-md px-2 py-0.5 text-xs text-ink-secondary hover:bg-subtle hover:text-ink"
                                      >
                                        Skip
                                      </button>
                                    </div>

                                    {habit.mode === "weekly_quota" ? (
                                      <span className="inline-flex items-center gap-2 font-mono text-xs tabular-nums text-ink-secondary">
                                        <QuotaDots
                                          completed={displayedCompleted}
                                          target={weeklyTarget}
                                          animateIndex={earnedAnimateIdx}
                                        />
                                        <span>
                                          {displayedCompleted}/{weeklyTarget} wk
                                        </span>
                                      </span>
                                    ) : (
                                      <span className="font-mono text-xs tabular-nums text-ink-muted">
                                        {habit.reminderTime ?? habit.timeOfDay}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div
                                  className="accordion-grid"
                                  data-open={isExpanded && !isCompleting ? "true" : "false"}
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="pl-[55px]">
                                    <div className="paper-surface mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-xs text-ink-secondary">
                                      <span>
                                        {schedulingHint
                                          ? schedulingHint.reason
                                          : formatModeLabel(habit)}
                                      </span>
                                      <div className="flex flex-wrap items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            skipOrReopenHabit(
                                              habit.id,
                                              "skipped",
                                              "skipped",
                                              occurrence.logicalDate
                                            )
                                          }
                                          className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-ink-secondary hover:bg-subtle hover:text-ink"
                                        >
                                          <SkipForward className="h-3 w-3" />
                                          Skip today
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setExpandedRowId(null);
                                            void persistReschedule(
                                              habit.id,
                                              occurrence.logicalDate,
                                              nextMoveDate
                                            );
                                            toast(
                                              `Moved "${habit.title}" to ${formatFriendlyDate(nextMoveDate)}`
                                            );
                                          }}
                                          className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-ink-secondary hover:bg-subtle hover:text-ink"
                                        >
                                          <ArrowRight className="h-3 w-3" />
                                          {nextMoveDate === addDays(selectedDate, 1)
                                            ? "Move tomorrow"
                                            : `Move ${formatFriendlyDate(nextMoveDate)}`}
                                        </button>
                                        {!showAdaptiveSuggestion &&
                                        adaptiveSuggestion?.type === "slot_today" &&
                                        adaptiveSuggestion.suggestedTime ? (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              slotItemIntoFreeWindow(
                                                adaptiveSuggestion.suggestedTime!,
                                                habit.title,
                                                habit.id
                                              )
                                            }
                                            className="flex items-center gap-1 rounded-md border border-hairline bg-subtle px-2 py-1 text-xs font-medium text-ink hover:border-sage hover:text-sage"
                                          >
                                            <Clock className="h-3 w-3" />
                                            Slot {adaptiveSuggestion.suggestedTime}
                                          </button>
                                        ) : null}
                                      </div>
                                    </div>
                                  </div>
                                </div>

                                {showAdaptiveSuggestion &&
                                adaptiveSuggestion &&
                                !isCompleting ? (
                                  <div
                                    onClick={(e) => e.stopPropagation()}
                                    className="pl-[55px]"
                                  >
                                    <div className="paper-surface flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs text-ink-secondary">
                                      <span className="flex items-center gap-2">
                                        <Clock
                                          className={cn(
                                            "h-3.5 w-3.5 shrink-0",
                                            adaptiveSuggestion.type === "rest_day"
                                              ? "text-amber"
                                              : "text-sage"
                                          )}
                                        />
                                        <span>{adaptiveSuggestion.reason}</span>
                                      </span>
                                      <div className="flex items-center gap-1.5">
                                        {adaptiveSuggestion.type === "rest_day" ? (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              void persistReschedule(
                                                habit.id,
                                                occurrence.logicalDate,
                                                nextMoveDate
                                              );
                                              toast(
                                                `Rescheduled to ${formatFriendlyDate(nextMoveDate)} (rest day respected)`
                                              );
                                            }}
                                            className="rounded-md bg-amber-soft px-2.5 py-1 text-xs font-medium text-amber spring-transition hover:opacity-90"
                                          >
                                            Move {formatFriendlyDate(nextMoveDate)}
                                          </button>
                                        ) : adaptiveSuggestion.suggestedTime ? (
                                          <>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                slotItemIntoFreeWindow(
                                                  adaptiveSuggestion.suggestedTime!,
                                                  habit.title,
                                                  habit.id
                                                )
                                              }
                                              className="rounded-md bg-sage px-2.5 py-1 text-xs font-medium text-sage-ink spring-transition hover:opacity-90"
                                            >
                                              Approve {adaptiveSuggestion.suggestedTime}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                if (adaptiveSuggestion.slotId) {
                                                  setActiveSlotId(
                                                    adaptiveSuggestion.slotId
                                                  );
                                                }
                                              }}
                                              className="rounded-md px-2 py-1 text-xs font-medium text-ink-secondary hover:bg-subtle hover:text-ink"
                                            >
                                              Pick slot
                                            </button>
                                          </>
                                        ) : null}
                                      </div>
                                    </div>
                                  </div>
                                ) : null}
                              </>
                            )}
                          </DesktopHoldHabitShell>
                        </div>

                        {idx < groupItems.length - 1 ? (
                          <div className="h-px w-full bg-hairline/55" />
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              );
            })}

            {/* Today's Focus Tasks + Frictionless Inline Capture */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between pb-1">
                <span className="text-[13px] font-medium text-ink-muted">
                  Focus tasks
                </span>
                <span className="font-mono text-xs tabular-nums text-ink-muted">
                  {openTasks.length} tasks
                </span>
              </div>

              {openTasks.map((tk, idx) => {
                const isCompleting = completingIds.includes(tk.id);
                const isExiting = exitingIds.includes(tk.id);
                const isExpanded = expandedRowId === tk.id;
                const dx = swipeOffset?.id === tk.id ? swipeOffset.dx : 0;

                return (
                  <div
                    key={tk.id}
                    className={cn(isExiting && "animate-row-exit")}
                  >
                    <div className="relative overflow-hidden rounded-[10px]">
                      {dx > 0 ? (
                        <div className="absolute inset-0 flex items-center rounded-[10px] bg-sage-soft px-4 text-xs font-medium text-sage">
                          <span className="flex items-center gap-1.5">
                            <Check className="h-3.5 w-3.5" />
                            Done
                          </span>
                        </div>
                      ) : null}

                      <div
                        onTouchStart={(e) =>
                          onTouchStartRow(
                            tk.id,
                            "task",
                            e.touches[0].clientX,
                            e.touches[0].clientY
                          )
                        }
                        onTouchMove={(e) =>
                          onTouchMoveRow(
                            tk.id,
                            e.touches[0].clientX,
                            e.touches[0].clientY
                          )
                        }
                        onTouchEnd={() => onTouchEndRow(tk.id)}
                        onClick={() =>
                          setExpandedRowId((curr) =>
                            curr === tk.id ? null : tk.id
                          )
                        }
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setExpandedRowId((curr) =>
                              curr === tk.id ? null : tk.id
                            );
                          }
                        }}
                        style={{
                          transform: dx ? `translateX(${dx}px)` : undefined,
                        }}
                        className="group relative flex cursor-pointer flex-col gap-2 rounded-[10px] bg-canvas px-2 py-2.5 spring-transition hover:bg-surface/70 active:scale-[0.996]"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <AnimatedCheckCircle
                              checked={isCompleting}
                              square
                              label={`Complete ${tk.title}`}
                              onClick={() => completeTaskAnimated(tk.id)}
                            />
                            <HabitGlyph
                              icon={tk.priority === "high" ? "study" : "health"}
                              className={cn(isCompleting && "opacity-50")}
                            />
                            <div className="min-w-0">
                              <span
                                className={cn(
                                  "block truncate text-sm text-ink spring-transition",
                                  isCompleting &&
                                    "text-ink-muted line-through"
                                )}
                              >
                                {tk.title}
                              </span>
                              <span className="block text-xs text-ink-muted">
                                {tk.priority === "high"
                                  ? "Priority"
                                  : "Personal"}
                              </span>
                            </div>
                          </div>

                          <span className="shrink-0 font-mono text-xs tabular-nums text-ink-muted">
                            {tk.dueTime ? "Due tonight" : "Today"}
                          </span>
                        </div>

                        <div
                          className="accordion-grid"
                          data-open={isExpanded && !isCompleting ? "true" : "false"}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="pl-[55px]">
                            <div className="paper-surface mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-xs text-ink-secondary">
                              <span>
                                {tk.dueDate
                                  ? `Due ${formatFriendlyDate(tk.dueDate)}`
                                  : "Focus task"}
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextPriority =
                                      tk.priority === "high" ? "normal" : "high";
                                    void fetch(
                                      `/api/tasks/${encodeURIComponent(tk.id)}`,
                                      {
                                        method: "PATCH",
                                        headers: { "Content-Type": "application/json" },
                                        body: JSON.stringify({ priority: nextPriority }),
                                      }
                                    ).then(() => void fetchToday(selectedDate));
                                  }}
                                  className="rounded-md px-2 py-1 text-xs font-medium text-ink-secondary hover:bg-subtle hover:text-ink"
                                >
                                  {tk.priority === "high"
                                    ? "Clear high"
                                    : "Mark high"}
                                </button>
                                {nextOpenWindow ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      slotItemIntoFreeWindow(
                                        nextOpenWindow.startTime,
                                        tk.title,
                                        tk.id
                                      )
                                    }
                                    className="flex items-center gap-1 rounded-md border border-hairline bg-subtle px-2 py-1 text-xs font-medium text-ink hover:border-sage hover:text-sage"
                                  >
                                    <Clock className="h-3 w-3" />
                                    Slot {nextOpenWindow.startTime}
                                  </button>
                                ) : null}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {idx < openTasks.length - 1 ? (
                      <div className="h-px w-full bg-hairline/55" />
                    ) : null}
                  </div>
                );
              })}

              {/* Zero-Modal Inline Task Input */}
              <form
                onSubmit={(e) => void handleInlineTaskSubmit(e)}
                className="flex items-center gap-3 px-2 py-2"
              >
                <Plus className="h-4 w-4 shrink-0 text-ink-muted" />
                <input
                  type="text"
                  value={inlineTaskTitle}
                  onChange={(e) => setInlineTaskTitle(e.target.value)}
                  placeholder="Add a focus task (e.g. 'Physics tomorrow 17:00 !high')…"
                  className="w-full bg-transparent text-sm text-ink placeholder:text-ink-muted outline-none"
                />
                {inlineTaskTitle.trim() ? (
                  <button
                    type="submit"
                    className="rounded-md bg-sage px-2.5 py-1 text-xs font-medium text-sage-ink"
                  >
                    Add
                  </button>
                ) : null}
              </form>
            </div>

            {/* Quiet Collapsible Completed Section */}
            {finishedCount > 0 ? (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setCompletedOpen((o) => !o)}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-md px-1.5 py-1 text-[13px] font-medium text-ink-muted spring-transition hover:text-ink",
                    completedPulse && "animate-badge-pulse"
                  )}
                >
                  <span>
                    {isViewingToday ? "Completed today" : "Completed"} (
                    {finishedCount})
                  </span>
                  {completedOpen ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>

                <div
                  className="accordion-grid"
                  data-open={completedOpen ? "true" : "false"}
                >
                  <div>
                    <div className="mt-1.5 flex flex-col gap-1">
                    {completedHabits.map(({ habit, occurrence }) => (
                      <button
                        key={habit.id}
                        type="button"
                        onClick={() =>
                          skipOrReopenHabit(
                            habit.id,
                            "open",
                            "open",
                            occurrence.logicalDate
                          )
                        }
                        title="Click to reopen"
                        className="group flex items-center justify-between rounded-md px-2 py-1.5 text-left spring-transition hover:bg-subtle/60"
                      >
                        <span className="flex items-center gap-3">
                          <span className="flex h-[15px] w-[15px] shrink-0 items-center justify-center rounded-full bg-sage text-sage-ink">
                            <Check className="h-2.5 w-2.5 stroke-[2.5]" />
                          </span>
                          <HabitGlyph icon={getHabitIcon(habit)} />
                          <span className="text-[13px] text-ink-secondary line-through">
                            {habit.title}
                          </span>
                        </span>
                        <span className="flex items-center gap-2">
                          <span className="hidden text-xs text-ink-muted group-hover:inline">
                            Reopen
                          </span>
                          <span className="font-mono text-xs tabular-nums text-ink-muted">
                            {occurrence.status === "skipped"
                              ? "Skipped"
                              : occurrence.source !== "manual"
                                ? formatSourceLabel(occurrence.source)
                                : habit.reminderTime ?? "Done"}
                          </span>
                        </span>
                      </button>
                    ))}
                    {doneTasks.map((tk) => (
                      <button
                        key={tk.id}
                        type="button"
                        onClick={() => completeTaskAnimated(tk.id)}
                        title="Click to reopen"
                        className="group flex items-center justify-between rounded-md px-2 py-1.5 text-left spring-transition hover:bg-subtle/60"
                      >
                        <span className="flex items-center gap-3">
                          <span className="flex h-[15px] w-[15px] shrink-0 items-center justify-center rounded-full bg-sage text-sage-ink">
                            <Check className="h-2.5 w-2.5 stroke-[2.5]" />
                          </span>
                          <HabitGlyph icon="study" />
                          <span className="text-[13px] text-ink-secondary line-through">
                            {tk.title}
                          </span>
                        </span>
                        <span className="flex items-center gap-2">
                          <span className="hidden text-xs text-ink-muted group-hover:inline">
                            Reopen
                          </span>
                          <span className="font-mono text-xs tabular-nums text-ink-muted">
                            Done
                          </span>
                        </span>
                      </button>
                    ))}
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </section>

          {/* RIGHT: Chronological, Dead-Center Living Timeline Rail */}
          <aside className="flex flex-col gap-3">
            <div className="flex items-center justify-between pb-1">
              <div className="flex items-center gap-2">
                <span className="text-[13px] font-medium text-ink-muted">
                  Timeline
                </span>
                <span className="font-mono text-xs tabular-nums text-ink-muted">
                  {dayTimeline.wakingStart} – {dayTimeline.wakingEnd}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingEvent(null);
                  setEventSheetOpen(true);
                }}
                className="flex items-center gap-1 rounded-md border border-hairline bg-surface px-2 py-1 text-xs font-medium text-ink-secondary spring-transition hover:border-sage hover:text-ink"
              >
                <Plus className="h-3 w-3" />
                <span>Block</span>
              </button>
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
                        const linkedEvent = item.eventId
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
                                linkedEvent
                                  ? () => {
                                      setEditingEvent(linkedEvent);
                                      setEventSheetOpen(true);
                                    }
                                  : undefined
                              }
                              className={cn(
                                "flex flex-1 items-center justify-between rounded-[10px] bg-subtle px-3 py-2",
                                linkedEvent && "cursor-pointer hover:bg-subtle/80"
                              )}
                            >
                              <span className="flex items-center gap-2 text-[13px] font-medium text-ink-secondary">
                                <Icon className="h-3.5 w-3.5 text-ink-muted" />
                                <span className="truncate">{item.title}</span>
                              </span>
                              <span className="shrink-0 font-mono text-xs tabular-nums text-ink-muted">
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

            {/* Live Now Indicator */}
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
                const linkedEvent = item.eventId
                  ? events.find((e) => e.id === item.eventId)
                  : undefined;

                if (isCheckpoint) {
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setEodOpen(true)}
                      className="group relative flex w-full items-center gap-3 rounded-lg py-2 text-left spring-transition hover:bg-subtle/60"
                    >
                      <span className="w-[44px] shrink-0 font-mono text-xs tabular-nums text-ink-muted group-hover:text-ink">
                        {item.time}
                      </span>
                      <span className="relative z-10 h-[7px] w-[7px] shrink-0 rounded-full bg-amber ring-4 ring-canvas" />
                      <div className="flex flex-1 items-center justify-between px-1 text-xs text-ink-muted group-hover:text-ink">
                        <span>{item.title}</span>
                        <span className="font-mono tabular-nums">{item.dur}</span>
                      </div>
                    </button>
                  );
                }

                const isInteractive = isFree || Boolean(linkedEvent);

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
                            : linkedEvent
                              ? () => {
                                  setEditingEvent(linkedEvent);
                                  setEventSheetOpen(true);
                                }
                              : undefined
                        }
                        role={isInteractive ? "button" : undefined}
                        tabIndex={isInteractive ? 0 : undefined}
                        onKeyDown={
                          isInteractive
                            ? (e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  if (isFree) {
                                    setActiveSlotId((curr) =>
                                      curr === item.id ? null : item.id
                                    );
                                  } else if (linkedEvent) {
                                    setEditingEvent(linkedEvent);
                                    setEventSheetOpen(true);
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
                          linkedEvent && !isDowntime && "cursor-pointer hover:border-sage/45",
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
                            {isCompleted ? "Done" : item.dur}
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
                        <div className="flex flex-col gap-1.5 rounded-[10px] border border-hairline bg-surface p-2.5">
                          <span className="text-xs font-medium text-ink-muted">
                            Slot into {item.time} – {item.endTime}
                          </span>
                          {slotCandidates.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {slotCandidates.map((cand) => (
                                <button
                                  key={cand.id}
                                  type="button"
                                  onClick={() =>
                                    slotItemIntoFreeWindow(
                                      item.time,
                                      cand.label,
                                      cand.id
                                    )
                                  }
                                  className="rounded-md border border-hairline bg-subtle px-2.5 py-1 text-xs font-medium text-ink spring-transition hover:border-sage hover:text-sage"
                                >
                                  + {cand.label}
                                </button>
                              ))}
                            </div>
                          ) : (
                            <span className="text-xs text-ink-muted">
                              Everything for today is already done.
                            </span>
                          )}
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>
        </div>
      </div>
    </AppShell>
  );
}
