"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Bell,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Coffee,
  Dumbbell,
  GraduationCap,
  Moon,
  Plus,
  SkipForward,
  SlidersHorizontal,
  Sun,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import {
  AllClearPanel,
  AnimatedCheckCircle,
  DailyMomentumRing,
  HabitGlyph,
  type HabitIconKind,
  QuotaDots,
  RhythmCellStrip,
  type RhythmDay,
} from "@/components/BrandVisuals";
import { EndOfDaySheet } from "@/components/EndOfDaySheet";
import {
  type QuickAddPayload,
  QuickAddSheet,
} from "@/components/QuickAddSheet";
import { cn } from "@/lib/cn";
import { addDays, formatFriendlyDate } from "@/lib/habit-engine";
import type {
  HabitRecord,
  OccurrenceStatus,
  TaskRecord,
  TimeOfDay,
  TodayHabitItem,
  TodayPayload,
} from "@/lib/repo/types";
import { playClearChime, playCompleteTap, playUndoClick } from "@/lib/sfx";

interface TimelineItem {
  id: string;
  time: string;
  dur: string;
  title: string;
  sub: string;
  kind: "past" | "active" | "commitment" | "free" | "checkpoint";
  icon: "study" | "coffee" | "clock" | "book" | "dumbbell";
  elapsedPct?: number;
  slottedLabel?: string;
  linkedHabitId?: string;
}

const TIME_GROUPS: { key: TimeOfDay; label: string }[] = [
  { key: "morning", label: "Morning" },
  { key: "afternoon", label: "Afternoon" },
  { key: "evening", label: "Evening" },
  { key: "anytime", label: "Anytime" },
];

const INITIAL_TIMELINE: TimelineItem[] = [
  {
    id: "t1",
    time: "08:30",
    dur: "2h 30m",
    title: "University Lectures",
    sub: "Main Hall",
    kind: "past",
    icon: "study",
  },
  {
    id: "t2",
    time: "11:00",
    dur: "1h 30m",
    title: "Open window",
    sub: "Passed",
    kind: "past",
    icon: "clock",
  },
  {
    id: "t3",
    time: "13:00",
    dur: "1h 45m",
    title: "Study group — Lab B",
    sub: "Physics · 13:12 now",
    kind: "active",
    icon: "study",
    elapsedPct: 14,
  },
  {
    id: "t4",
    time: "15:00",
    dur: "1h 30m",
    title: "Protected downtime",
    sub: "Unscheduled rest",
    kind: "commitment",
    icon: "coffee",
  },
  {
    id: "t5",
    time: "17:00",
    dur: "2h free",
    title: "Open window",
    sub: "Tap to slot a habit or task",
    kind: "free",
    icon: "clock",
  },
  {
    id: "t-eod",
    time: "21:00",
    dur: "30s",
    title: "End-of-Day check-in",
    sub: "Review any unconfirmed items",
    kind: "checkpoint",
    icon: "clock",
  },
  {
    id: "t6",
    time: "21:30",
    dur: "20m",
    title: "Read 20 minutes",
    sub: "Evening habit",
    kind: "commitment",
    icon: "book",
    linkedHabitId: "habit-read",
  },
];

const TIMELINE_ICONS = {
  study: GraduationCap,
  coffee: Coffee,
  clock: Clock,
  book: BookOpen,
  dumbbell: Dumbbell,
};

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

  const [timeline, setTimeline] = useState<TimelineItem[]>(INITIAL_TIMELINE);
  const [completedOpen, setCompletedOpen] = useState(true);
  const [earlierOpen, setEarlierOpen] = useState(false);
  const [mobileMode, setMobileMode] = useState<"focus" | "timeline">("focus");
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [activeSlotId, setActiveSlotId] = useState<string | null>(null);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [eodOpen, setEodOpen] = useState(false);
  const [pushStatus, setPushStatus] = useState<{
    configured: boolean;
    publicKey: string | null;
    subscribed: boolean;
  }>({ configured: false, publicKey: null, subscribed: false });
  const [mobileSettingsOpen, setMobileSettingsOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLDivElement | null>(null);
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

  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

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
    setMounted(true);
    void fetchToday(requestedDate);
  }, [fetchToday, requestedDate]);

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
    window.addEventListener("lifehub:refresh", onRefresh);
    return () => {
      window.removeEventListener("lifehub:refresh", onRefresh);
      for (const t of timers) window.clearTimeout(t);
    };
  }, [fetchToday, requestedDate]);

  useEffect(() => {
    if (!mobileSettingsOpen) return;
    function onPointerDown(e: MouseEvent | TouchEvent) {
      if (
        mobileMenuRef.current &&
        !mobileMenuRef.current.contains(e.target as Node)
      ) {
        setMobileSettingsOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMobileSettingsOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileSettingsOpen]);

  const isDark = mounted && resolvedTheme === "dark";
  const sfxEnabled = data?.settings.sfxEnabled ?? true;
  const recoveryMode = Boolean(data?.settings.pausedUntil);
  const todayDate = data?.todayDate ?? "";
  const selectedDate = data?.selectedDate ?? todayDate;
  const isViewingToday = !todayDate || selectedDate === todayDate;

  const habitItems: TodayHabitItem[] = data?.habits ?? [];
  const tasks: TaskRecord[] = data?.tasks ?? [];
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

  const slottedHabit17 = habitItems.find(
    (item) => item.occurrence.scheduledTime === "17:00"
  );
  const slottedTask17 = tasks.find((tk) => tk.dueTime === "17:00");
  const baseT5 = INITIAL_TIMELINE.find((item) => item.id === "t5");
  const hydratedTimeline = timeline.map((item) => {
    if (item.id !== "t5") return item;
    if (slottedHabit17) {
      return {
        ...item,
        slottedLabel: slottedHabit17.habit.title,
        sub: `Slotted · ${slottedHabit17.habit.title}`,
        icon: "dumbbell" as const,
        linkedHabitId: slottedHabit17.habit.id,
      };
    }
    if (slottedTask17) {
      return {
        ...item,
        slottedLabel: slottedTask17.title,
        sub: `Slotted · ${slottedTask17.title}`,
        icon: "study" as const,
        linkedHabitId: undefined,
      };
    }
    return baseT5 ?? item;
  });

  const pastTimeline = isViewingToday
    ? hydratedTimeline.filter((t) => t.kind === "past")
    : [];
  const currentAndUpcoming = hydratedTimeline.filter((t) => t.kind !== "past");
  const hasSlotted17 = Boolean(slottedHabit17 || slottedTask17);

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

    playCompleteTap(sfxEnabled);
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
      setMobileSettingsOpen(false);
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
    } finally {
      setMobileSettingsOpen(false);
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
            reminderTime: payload.reminderTime,
            weeklyTarget: payload.weeklyTarget,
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
            dueDate: selectedDate || null,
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
    const trimmed = inlineTaskTitle.trim();
    if (!trimmed) return;
    setInlineTaskTitle("");
    playCompleteTap(sfxEnabled);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: trimmed,
          dueDate: selectedDate || null,
          pinnedDate: selectedDate || null,
          priority: "normal",
        }),
      });
      if (!res.ok) throw new Error("Failed");
      void fetchToday(selectedDate);
    } catch {
      toast.error("Could not add task.");
    }
  }

  function slotItemIntoFreeWindow(
    slotId: string,
    label: string,
    linkedId?: string
  ) {
    const prevSlot = hydratedTimeline.find((t) => t.id === slotId);
    if (!prevSlot) return;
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
    setTimeline((curr) =>
      curr.map((t) =>
        t.id === slotId
          ? {
              ...t,
              slottedLabel: label,
              sub: `Slotted · ${label}`,
              icon: matchedTask ? "study" : "dumbbell",
              linkedHabitId: matchedHabit?.habit.id,
            }
          : t
      )
    );
    setActiveSlotId(null);

    if (matchedHabit) {
      void persistReschedule(
        matchedHabit.habit.id,
        originDate,
        selectedDate,
        prevSlot.time
      );
    } else if (matchedTask) {
      void fetch(`/api/tasks/${encodeURIComponent(matchedTask.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dueTime: prevSlot.time }),
      }).then(() => void fetchToday(selectedDate));
    }

    toast(`Slotted "${label}" into ${prevSlot.time}`, {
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
          setTimeline((curr) =>
            curr.map((t) =>
              t.id === slotId
                ? {
                    ...t,
                    slottedLabel: undefined,
                    sub: INITIAL_TIMELINE.find((i) => i.id === slotId)?.sub ?? prevSlot.sub,
                    icon: INITIAL_TIMELINE.find((i) => i.id === slotId)?.icon ?? prevSlot.icon,
                    linkedHabitId: undefined,
                  }
                : t
            )
          );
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
      onQuickAdd={() => setQuickAddOpen(true)}
      onOpenCheckIn={() => setEodOpen(true)}
      pushSubscribed={pushStatus.subscribed}
      onEnableNotifications={() => void handleEnableNotifications()}
      commandBarDisabled={eodOpen || quickAddOpen}
    >
      <QuickAddSheet
        open={quickAddOpen}
        onOpenChange={setQuickAddOpen}
        onAdd={(payload) => void handleQuickAdd(payload)}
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

      <div className="mx-auto max-w-[1120px] px-5 pt-4 md:px-12 md:pt-8">
        {/* Compact Editorial Header */}
        <header className="flex flex-col gap-3 border-b border-hairline/70 pb-4 md:flex-row md:items-center md:justify-between md:pb-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <DailyMomentumRing
                progress={progress}
                completedCount={finishedCount}
                totalCount={totalItems}
                size={44}
              />
              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.03em] text-ink">
                    {isViewingToday
                      ? "Today"
                      : formatFriendlyDate(selectedDate)}
                  </h1>
                  {!isViewingToday ? (
                    <button
                      type="button"
                      onClick={() => setRequestedDate(undefined)}
                      className="rounded-md border border-hairline bg-surface px-2 py-0.5 text-xs font-medium text-ink-secondary spring-transition hover:text-ink"
                    >
                      Back to today
                    </button>
                  ) : null}
                </div>
                <p className="text-[13px] text-ink-muted">
                  {selectedDate ? formatFriendlyDate(selectedDate) : "Loading…"} ·{" "}
                  {habitsDoneCount}/{habitItems.length} habits
                  {isViewingToday ? (
                    <span className="hidden sm:inline">
                      {" "}
                      · {hasSlotted17 ? "17:00 slotted" : "2h open at 17:00"}
                    </span>
                  ) : null}
                </p>
              </div>
            </div>

            {/* Serene Mobile Controls */}
            <div
              ref={mobileMenuRef}
              className="relative flex shrink-0 items-center gap-2 md:hidden"
            >
              <div className="flex items-center gap-0.5 rounded-[10px] bg-subtle p-[3px]">
                {(["focus", "timeline"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setMobileMode(mode)}
                    className={cn(
                      "rounded-md px-2.5 py-1 text-xs font-medium capitalize spring-transition",
                      mobileMode === mode
                        ? "bg-surface text-ink"
                        : "text-ink-muted"
                    )}
                  >
                    {mode}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setMobileSettingsOpen((o) => !o)}
                aria-label="Preferences"
                className="rounded-[10px] border border-hairline bg-surface p-2 text-ink-secondary spring-transition hover:bg-subtle"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
              </button>

              {mobileSettingsOpen ? (
                <div className="absolute top-11 right-0 z-40 flex w-52 flex-col gap-1 rounded-[10px] border border-hairline bg-surface p-2 shadow-lg">
                  <button
                    type="button"
                    onClick={() => {
                      const nextTheme = isDark ? "light" : "dark";
                      setTheme(nextTheme);
                      void updateSettingsPatch({ theme: nextTheme });
                      setMobileSettingsOpen(false);
                    }}
                    className="flex items-center justify-between rounded-md px-2.5 py-2 text-[13px] text-ink-secondary hover:bg-subtle hover:text-ink"
                  >
                    <span>{isDark ? "Dark theme" : "Light theme"}</span>
                    {isDark ? (
                      <Moon className="h-3.5 w-3.5" />
                    ) : (
                      <Sun className="h-3.5 w-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const next = !sfxEnabled;
                      if (next) playCompleteTap(true);
                      void updateSettingsPatch({ sfxEnabled: next });
                    }}
                    className="flex items-center justify-between rounded-md px-2.5 py-2 text-[13px] text-ink-secondary hover:bg-subtle hover:text-ink"
                  >
                    <span>Sound effects</span>
                    {sfxEnabled ? (
                      <Volume2 className="h-3.5 w-3.5 text-sage" />
                    ) : (
                      <VolumeX className="h-3.5 w-3.5 text-ink-muted" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleEnableNotifications()}
                    className={cn(
                      "flex items-center justify-between rounded-md px-2.5 py-2 text-[13px] hover:bg-subtle",
                      pushStatus.subscribed ? "text-sage" : "text-ink-secondary"
                    )}
                  >
                    <span>Notifications</span>
                    <span className="flex items-center gap-1 font-mono text-xs">
                      <Bell className="h-3.5 w-3.5" />
                      {pushStatus.subscribed ? "On" : "Enable"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const nextPaused = recoveryMode
                        ? null
                        : todayDate || "paused";
                      playUndoClick(sfxEnabled);
                      void updateSettingsPatch({ pausedUntil: nextPaused });
                      setMobileSettingsOpen(false);
                      toast(
                        nextPaused
                          ? "Recovery mode enabled — schedules paused without penalties."
                          : "Recovery mode turned off."
                      );
                    }}
                    className={cn(
                      "flex items-center justify-between rounded-md px-2.5 py-2 text-[13px] hover:bg-subtle",
                      recoveryMode ? "text-amber" : "text-ink-secondary"
                    )}
                  >
                    <span>Recovery mode</span>
                    <span className="font-mono text-xs">
                      {recoveryMode ? "On" : "Off"}
                    </span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          {/* Single Shared Week Strip + Desktop Add */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 md:justify-end">
            <RhythmCellStrip
              days={weekDays}
              selectedDate={selectedDate}
              onSelectDay={(date) => setRequestedDate(date)}
              todayProgress={todayRealProgress}
            />
            <div className="flex items-center gap-2">
              {isViewingToday && (unconfirmedHabits.length > 0 || activeHabits.length > 0) ? (
                <button
                  type="button"
                  onClick={() => setEodOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-[10px] border border-hairline bg-surface px-2.5 py-2 text-xs font-medium text-ink-secondary spring-transition hover:border-sage/50 hover:text-ink"
                >
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      unconfirmedHabits.length > 0 ? "bg-amber" : "bg-ink-muted"
                    )}
                  />
                  <span>Check-in</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setQuickAddOpen(true)}
                className="hidden items-center gap-1.5 rounded-[10px] bg-sage px-3 py-2 text-[13px] font-medium text-sage-ink spring-transition hover:opacity-90 md:inline-flex"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
            </div>
          </div>
        </header>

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
          <section
            className={cn(
              "flex flex-col gap-6",
              mobileMode === "timeline" ? "hidden md:flex" : "flex"
            )}
          >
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
                      const showAdaptiveSuggestion =
                        habit.mode === "weekly_quota" &&
                        schedulingHint?.status !== "quota_met" &&
                        weeklyCompletedCount < weeklyTarget &&
                        occurrence.scheduledTime !== "17:00" &&
                        isViewingToday;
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

                          <div
                            onTouchStart={(e) =>
                              onTouchStartRow(
                                habit.id,
                                "habit",
                                e.touches[0].clientX,
                                e.touches[0].clientY
                              )
                            }
                            onTouchMove={(e) =>
                              onTouchMoveRow(
                                habit.id,
                                e.touches[0].clientX,
                                e.touches[0].clientY
                              )
                            }
                            onTouchEnd={() => onTouchEndRow(habit.id)}
                            onClick={() =>
                              setExpandedRowId((curr) =>
                                curr === habit.id ? null : habit.id
                              )
                            }
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setExpandedRowId((curr) =>
                                  curr === habit.id ? null : habit.id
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
                                    {getHabitGoalLabel(habit)}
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
                                <div className="mt-1 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-hairline bg-surface px-3 py-2 text-xs text-ink-secondary">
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
                                    {!showAdaptiveSuggestion && schedulingHint?.status !== "rest_day" ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          slotItemIntoFreeWindow(
                                            "t5",
                                            habit.title,
                                            habit.id
                                          )
                                        }
                                        className="flex items-center gap-1 rounded-md border border-hairline bg-subtle px-2 py-1 text-xs font-medium text-ink hover:border-sage hover:text-sage"
                                      >
                                        <Clock className="h-3 w-3" />
                                        Slot 17:00
                                      </button>
                                    ) : null}
                                  </div>
                                </div>
                              </div>
                            </div>

                            {showAdaptiveSuggestion && !isCompleting ? (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="pl-[55px]"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-hairline bg-surface px-3 py-2 text-xs text-ink-secondary">
                                  <span className="flex items-center gap-2">
                                    <Clock
                                      className={cn(
                                        "h-3.5 w-3.5 shrink-0",
                                        schedulingHint?.status === "rest_day"
                                          ? "text-amber"
                                          : "text-sage"
                                      )}
                                    />
                                    <span>
                                      {schedulingHint?.reason ??
                                        "17:00 fits your open window"}
                                    </span>
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    {schedulingHint?.status === "rest_day" ? (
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
                                    ) : (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            slotItemIntoFreeWindow(
                                              "t5",
                                              habit.title,
                                              habit.id
                                            )
                                          }
                                          className="rounded-md bg-sage px-2.5 py-1 text-xs font-medium text-sage-ink spring-transition hover:opacity-90"
                                        >
                                          Approve 17:00
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setMobileMode("timeline");
                                            setActiveSlotId("t5");
                                          }}
                                          className="rounded-md px-2 py-1 text-xs font-medium text-ink-secondary hover:bg-subtle hover:text-ink"
                                        >
                                          Pick slot
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>
                            ) : null}
                          </div>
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
                            <div className="mt-1 flex items-center justify-between gap-2 rounded-[10px] border border-hairline bg-surface px-3 py-2 text-xs text-ink-secondary">
                              <span>Personal task</span>
                              <button
                                type="button"
                                onClick={() =>
                                  slotItemIntoFreeWindow("t5", tk.title, tk.id)
                                }
                                className="flex items-center gap-1 rounded-md border border-hairline bg-subtle px-2 py-1 text-xs font-medium text-ink hover:border-sage hover:text-sage"
                              >
                                <Clock className="h-3 w-3" />
                                Slot 17:00
                              </button>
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
                  placeholder="Add a focus task…"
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
          <aside
            className={cn(
              "flex flex-col gap-3",
              mobileMode === "focus" ? "hidden md:flex" : "flex"
            )}
          >
            <div className="hidden items-center justify-between pb-1 md:flex">
              <span className="text-[13px] font-medium text-ink-muted">
                Timeline
              </span>
              <span className="font-mono text-xs tabular-nums text-ink-muted">
                07:00 – 23:00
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
                        const Icon = TIMELINE_ICONS[item.icon];
                        return (
                          <div
                            key={item.id}
                            className="relative flex items-start gap-3 py-1 opacity-65"
                          >
                            <span className="w-[44px] shrink-0 pt-2 font-mono text-xs tabular-nums text-ink-muted">
                              {item.time}
                            </span>
                            <span className="relative z-10 mt-3 h-[7px] w-[7px] shrink-0 rounded-full bg-hairline ring-4 ring-canvas" />
                            <div className="flex flex-1 items-center justify-between rounded-[10px] bg-subtle px-3 py-2">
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

            <div className="relative flex flex-col">
              <div
                aria-hidden="true"
                className="absolute top-4 bottom-4 left-[59px] w-px bg-hairline"
              />

              {currentAndUpcoming.map((item) => {
                const isActive = item.kind === "active" && isViewingToday;
                const isFree = item.kind === "free";
                const isCheckpoint = item.kind === "checkpoint";
                const isSlotted = Boolean(item.slottedLabel);
                const Icon = TIMELINE_ICONS[item.icon];
                const linkedItem = item.linkedHabitId
                  ? habitItems.find(
                      (h) => h.habit.id === item.linkedHabitId
                    )
                  : undefined;
                const isLinkedCompleted =
                  linkedItem?.occurrence.status === "completed";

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
                        isActive || isLinkedCompleted
                          ? "bg-sage"
                          : isFree
                            ? "bg-slate-accent"
                            : "bg-hairline"
                      )}
                    />

                    <div className="flex flex-1 flex-col gap-1.5">
                      <div
                        onClick={
                          isFree
                            ? () =>
                                setActiveSlotId((curr) =>
                                  curr === item.id ? null : item.id
                                )
                            : undefined
                        }
                        role={isFree ? "button" : undefined}
                        tabIndex={isFree ? 0 : undefined}
                        onKeyDown={
                          isFree
                            ? (e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  setActiveSlotId((curr) =>
                                    curr === item.id ? null : item.id
                                  );
                                }
                              }
                            : undefined
                        }
                        className={cn(
                          "relative flex flex-col items-start overflow-hidden rounded-[10px] px-3.5 py-2.5 spring-transition",
                          isActive && "border border-sage bg-surface",
                          isFree &&
                            !isSlotted &&
                            "cursor-pointer border border-dashed border-slate-accent/60 bg-slate-soft hover:border-slate-accent",
                          isFree &&
                            isSlotted &&
                            "cursor-pointer border border-sage/40 bg-sage-soft",
                          !isActive &&
                            !isFree &&
                            "border border-hairline/70 bg-surface",
                          isLinkedCompleted && "opacity-65"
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
                              isSlotted
                                ? "text-sage"
                                : isFree
                                  ? "text-slate-accent"
                                  : isLinkedCompleted
                                    ? "text-ink-secondary line-through"
                                    : "text-ink"
                            )}
                          >
                            {isLinkedCompleted ? (
                              <Check className="h-3.5 w-3.5 shrink-0 text-sage" />
                            ) : (
                              <Icon className="h-3.5 w-3.5 shrink-0 opacity-80" />
                            )}
                            <span>{item.slottedLabel ?? item.title}</span>
                          </span>
                          <span
                            className={cn(
                              "font-mono text-xs tabular-nums",
                              isFree && !isSlotted
                                ? "text-slate-accent"
                                : "text-ink-muted"
                            )}
                          >
                            {isLinkedCompleted ? "Done" : item.dur}
                          </span>
                        </div>
                        <p
                          className={cn(
                            "relative z-10 mt-1 pl-[22px] text-xs",
                            isActive ? "text-sage" : "text-ink-muted"
                          )}
                        >
                          {item.kind === "active" && !isViewingToday
                            ? "Scheduled session"
                            : item.sub}
                        </p>
                      </div>

                      {isFree && activeSlotId === item.id ? (
                        <div className="flex flex-col gap-1.5 rounded-[10px] border border-hairline bg-surface p-2.5">
                          <span className="text-xs font-medium text-ink-muted">
                            Slot into {item.time}
                          </span>
                          {slotCandidates.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {slotCandidates.map((cand) => (
                                <button
                                  key={cand.id}
                                  type="button"
                                  onClick={() =>
                                    slotItemIntoFreeWindow(
                                      item.id,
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
