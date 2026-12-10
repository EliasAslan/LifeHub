"use client";

import { useState } from "react";
import {
  ArrowRight,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Coffee,
  ListTodo,
  Moon,
  Plus,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useTheme } from "next-themes";
import {
  HabitGlyph,
  type HabitIconKind,
  QuotaDots,
  type RhythmDay,
} from "@/components/BrandVisuals";
import { LivingHorizon } from "@/components/LivingHorizon";
import {
  computeAdaptiveSuggestion,
  type DayTimelineResult,
  formatDuration,
  type TimelineBlock,
} from "@/lib/calendar-engine";
import { cn } from "@/lib/cn";
import { addDays, formatFriendlyDate } from "@/lib/habit-engine";
import { useHoldToSeal } from "@/lib/hooks/use-hold-to-seal";
import type {
  EventRecord,
  OccurrenceStatus,
  TaskRecord,
  TodayHabitItem,
} from "@/lib/repo/types";
import { playPentatonicSeal, playUndoClick, triggerHaptic } from "@/lib/sfx";

interface MobilePocketViewProps {
  nowDate: Date;
  todayDate: string;
  selectedDate: string;
  isViewingToday: boolean;
  progress: number;
  finishedCount: number;
  totalItems: number;
  habitsDoneCount: number;
  weekDays: RhythmDay[];
  habitItems: TodayHabitItem[];
  tasks: TaskRecord[];
  events: EventRecord[];
  dayTimeline: DayTimelineResult;
  recoveryMode: boolean;
  sfxEnabled: boolean;
  pushSubscribed: boolean;
  onSelectDate: (date: string) => void;
  onResetToToday: () => void;
  onSealHabit: (habitId: string, logicalDate?: string) => void;
  onSkipOrReopenHabit: (
    habitId: string,
    status: OccurrenceStatus,
    label: string,
    logicalDate?: string
  ) => void;
  onRescheduleHabit: (
    habitId: string,
    fromDate: string,
    toDate: string,
    scheduledTime?: string | null
  ) => void;
  onToggleTask: (taskId: string, nextStatus: "open" | "done") => void;
  onSlotIntoWindow: (
    targetTime: string,
    label: string,
    linkedId?: string
  ) => void;
  onOpenEvent: (ev: EventRecord) => void;
  onOpenNewEvent: (opts?: { startTime?: string; endTime?: string }) => void;
  onOpenEod: () => void;
  onToggleRecovery: () => void;
  onToggleSfx: () => void;
  onEnableNotifications: () => void;
}

function getBlockIcon(block: TimelineBlock) {
  if (block.kind === "downtime") return Coffee;
  if (block.kind === "event") return Calendar;
  if (block.kind === "habit") return CheckCircle2;
  if (block.kind === "task") return ListTodo;
  return Clock;
}

function HoldToSealHabitCapsule({
  item,
  completedCountSoFar,
  sfxEnabled,
  onSeal,
  onSkip,
  onMove,
  nextMoveDate,
}: {
  item: TodayHabitItem;
  completedCountSoFar: number;
  sfxEnabled: boolean;
  onSeal: () => void;
  onSkip: () => void;
  onMove: () => void;
  nextMoveDate: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const { habit, occurrence, weeklyCompletedCount, schedulingHint } = item;
  const weeklyTarget = habit.scheduleRuleJson?.weeklyTarget ?? 3;
  const isUnconfirmed = occurrence.status === "unconfirmed";

  const { progress, isHolding, justSealed, bind } = useHoldToSeal({
    onSeal: () => {
      playPentatonicSeal(sfxEnabled, completedCountSoFar);
      onSeal();
    },
    onQuickTap: () => setExpanded((e) => !e),
  });

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-[14px] border transition-colors",
        isUnconfirmed
          ? "border-amber/40 bg-amber-soft/45"
          : "paper-surface",
        justSealed && "animate-seal-stamp"
      )}
    >
      {/* Liquid sage hold fill */}
      {isHolding ? (
        <div
          aria-hidden="true"
          className="hold-seal-fill pointer-events-none absolute inset-0 bg-sage/20"
          style={{ transform: `scaleX(${progress})` }}
        />
      ) : null}

      <div
        {...bind}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter") setExpanded((curr) => !curr);
        }}
        className="relative z-10 flex cursor-pointer select-none items-center justify-between gap-3 px-3.5 py-3"
      >
        <div className="flex min-w-0 items-center gap-3">
          <HabitGlyph
            icon={(habit.scheduleRuleJson?.icon ?? "stretch") as HabitIconKind}
            tone={isUnconfirmed ? "amber" : "sage"}
          />
          <div className="min-w-0">
            <span className="block truncate text-[14px] font-medium text-ink">
              {habit.title}
            </span>
            <span className="block text-[11px] text-ink-muted">
              {isHolding
                ? "Keep holding to seal…"
                : isUnconfirmed
                  ? "Hold to seal · tap for options"
                  : "Hold to seal"}
            </span>
          </div>
        </div>

        <div className="shrink-0 text-right">
          {habit.mode === "weekly_quota" ? (
            <div className="flex items-center gap-1.5 font-mono text-xs tabular-nums text-ink-secondary">
              <QuotaDots completed={weeklyCompletedCount} target={weeklyTarget} />
              <span>
                {weeklyCompletedCount}/{weeklyTarget}
              </span>
            </div>
          ) : (
            <span className="font-mono text-xs tabular-nums text-ink-muted">
              {habit.reminderTime ?? habit.timeOfDay}
            </span>
          )}
        </div>
      </div>

      {expanded ? (
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-t border-hairline/60 bg-subtle/45 px-3.5 py-2 text-xs">
          <span className="text-ink-muted">
            {schedulingHint?.reason ?? habit.scheduleRuleJson?.goalLabel ?? "Habit"}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSkip}
              className="flex items-center gap-1 rounded-md px-2 py-1 font-medium text-ink-secondary hover:bg-surface"
            >
              <SkipForward className="h-3 w-3" />
              Skip
            </button>
            <button
              type="button"
              onClick={onMove}
              className="flex items-center gap-1 rounded-md px-2 py-1 font-medium text-ink-secondary hover:bg-surface"
            >
              <ArrowRight className="h-3 w-3" />
              {formatFriendlyDate(nextMoveDate)}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function HeroRightNowCard({
  heroHabit,
  heroBlock,
  heroTask,
  dayTimeline,
  completedCountSoFar,
  sfxEnabled,
  selectedDate,
  onSealHabit,
  onSkipHabit,
  onMoveHabit,
  onToggleTask,
}: {
  heroHabit: TodayHabitItem | null;
  heroBlock: TimelineBlock | null;
  heroTask: TaskRecord | null;
  dayTimeline: DayTimelineResult;
  completedCountSoFar: number;
  sfxEnabled: boolean;
  selectedDate: string;
  onSealHabit: (habitId: string, logicalDate: string) => void;
  onSkipHabit: (habitId: string, logicalDate: string) => void;
  onMoveHabit: (habitId: string, fromDate: string, toDate: string) => void;
  onToggleTask: (taskId: string) => void;
}) {
  const [showActions, setShowActions] = useState(false);

  const sealableHabit = heroHabit;
  const sealableTask = !sealableHabit ? heroTask : null;

  const { progress, isHolding, justSealed, bind } = useHoldToSeal({
    disabled: !sealableHabit && !sealableTask,
    onSeal: () => {
      playPentatonicSeal(sfxEnabled, completedCountSoFar);
      if (sealableHabit) {
        onSealHabit(sealableHabit.habit.id, sealableHabit.occurrence.logicalDate);
      } else if (sealableTask) {
        onToggleTask(sealableTask.id);
      }
    },
    onQuickTap: () => {
      if (sealableHabit || sealableTask) {
        setShowActions((s) => !s);
      }
    },
  });

  if (!sealableHabit && !sealableTask && !heroBlock) {
    return (
      <div className="paper-surface flex items-center justify-between rounded-[18px] px-4 py-4">
        <div>
          <span className="flex items-center gap-1.5 text-xs font-medium text-sage">
            <Sparkles className="h-3.5 w-3.5" />
            All calm
          </span>
          <p className="mt-0.5 text-[15px] font-semibold text-ink">
            Nothing pressing right now
          </p>
          <p className="text-xs text-ink-muted">
            {formatDuration(dayTimeline.totalFreeMinutes)} open across today
          </p>
        </div>
      </div>
    );
  }

  const label = sealableHabit
    ? sealableHabit.habit.title
    : sealableTask
      ? sealableTask.title
      : heroBlock!.title;

  const isActiveNow = heroBlock?.temporalState === "active";
  const remainingMins =
    isActiveNow && heroBlock
      ? Math.max(1, heroBlock.endMin - dayTimeline.nowMinutes)
      : null;

  const metaLeft = isActiveNow
    ? `Right now · ${remainingMins}m left`
    : sealableHabit
      ? sealableHabit.occurrence.status === "unconfirmed"
        ? "Needs check-in"
        : sealableHabit.occurrence.scheduledTime
          ? `Up at ${sealableHabit.occurrence.scheduledTime}`
          : "Up next"
      : heroBlock
        ? `Up at ${heroBlock.time}`
        : "Focus task";

  const nextMoveDate =
    sealableHabit?.schedulingHint?.status === "rest_day" &&
    sealableHabit.schedulingHint.nextValidDate
      ? sealableHabit.schedulingHint.nextValidDate
      : addDays(selectedDate, 1);

  return (
    <div
      className={cn(
        "paper-surface relative overflow-hidden rounded-[20px]",
        justSealed && "animate-seal-stamp"
      )}
    >
      {/* Liquid fill */}
      {isHolding ? (
        <div
          aria-hidden="true"
          className="hold-seal-fill pointer-events-none absolute inset-0 bg-sage/22"
          style={{ transform: `scaleX(${progress})` }}
        />
      ) : null}

      <div
        {...(sealableHabit || sealableTask ? bind : {})}
        className="relative z-10 flex cursor-pointer select-none flex-col gap-3 px-4 py-4"
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className={cn(
              "font-mono text-[11px] font-medium",
              isActiveNow ? "text-sage" : "text-ink-muted"
            )}
          >
            {metaLeft}
          </span>
          {sealableHabit ? (
            <span className="font-mono text-[11px] text-ink-muted">
              {sealableHabit.habit.durationMinutes}m
            </span>
          ) : null}
        </div>

        <h2 className="text-[18px] leading-snug font-semibold tracking-[-0.02em] text-ink">
          {label}
        </h2>

        {sealableHabit || sealableTask ? (
          <div className="flex items-center justify-between rounded-xl bg-subtle/75 px-3 py-2">
            <span className="text-xs font-medium text-ink-secondary">
              {isHolding ? "Keep holding…" : "Hold anywhere to seal"}
            </span>
            <span className="h-2 w-12 overflow-hidden rounded-full bg-hairline">
              <span
                className="block h-full rounded-full bg-sage transition-all duration-75"
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </span>
          </div>
        ) : (
          <p className="text-xs text-ink-muted">{heroBlock?.sub}</p>
        )}
      </div>

      {showActions && sealableHabit ? (
        <div className="relative z-10 flex items-center justify-end gap-2 border-t border-hairline/60 bg-subtle/40 px-4 py-2 text-xs">
          <button
            type="button"
            onClick={() =>
              onSkipHabit(
                sealableHabit.habit.id,
                sealableHabit.occurrence.logicalDate
              )
            }
            className="flex items-center gap-1 rounded-md px-2.5 py-1 font-medium text-ink-secondary hover:bg-surface"
          >
            <SkipForward className="h-3 w-3" />
            Skip
          </button>
          <button
            type="button"
            onClick={() =>
              onMoveHabit(
                sealableHabit.habit.id,
                sealableHabit.occurrence.logicalDate,
                nextMoveDate
              )
            }
            className="flex items-center gap-1 rounded-md px-2.5 py-1 font-medium text-ink-secondary hover:bg-surface"
          >
            <ArrowRight className="h-3 w-3" />
            Move {formatFriendlyDate(nextMoveDate)}
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function MobilePocketView({
  nowDate,
  todayDate,
  selectedDate,
  isViewingToday,
  progress,
  finishedCount,
  totalItems,
  weekDays,
  habitItems,
  tasks,
  events,
  dayTimeline,
  recoveryMode,
  sfxEnabled,
  pushSubscribed,
  onSelectDate,
  onResetToToday,
  onSealHabit,
  onSkipOrReopenHabit,
  onRescheduleHabit,
  onToggleTask,
  onSlotIntoWindow,
  onOpenEvent,
  onOpenNewEvent,
  onOpenEod,
  onToggleRecovery,
  onToggleSfx,
  onEnableNotifications,
}: MobilePocketViewProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  const [menuOpen, setMenuOpen] = useState(false);
  const [earlierOpen, setEarlierOpen] = useState(false);
  const [activeSlotId, setActiveSlotId] = useState<string | null>(null);
  const [anytimeOpen, setAnytimeOpen] = useState(true);
  const [sealedOpen, setSealedOpen] = useState(false);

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

  const pastRiver = isViewingToday
    ? dayTimeline.items.filter((t) => t.temporalState === "past")
    : [];
  const riverItems = isViewingToday
    ? dayTimeline.items.filter((t) => t.temporalState !== "past")
    : dayTimeline.items;

  // Choose Hero "Right Now / Up Next"
  const activeBlock =
    dayTimeline.items.find(
      (b) => b.temporalState === "active" && b.kind !== "free" && b.kind !== "checkpoint"
    ) ?? null;

  const activeHabitMatch = activeBlock?.linkedHabitId
    ? habitItems.find(
        (h) =>
          h.habit.id === activeBlock.linkedHabitId &&
          (h.occurrence.status === "open" ||
            h.occurrence.status === "unconfirmed")
      ) ?? null
    : null;

  const heroHabit =
    activeHabitMatch ??
    unconfirmedHabits[0] ??
    activeHabits[0] ??
    null;

  const heroTask = !heroHabit ? openTasks[0] ?? null : null;

  // Unscheduled / remaining habits not shown as hero or timed river blocks
  const riverHabitIds = new Set(
    dayTimeline.items.map((b) => b.linkedHabitId).filter(Boolean)
  );
  const anytimeHabits = [...unconfirmedHabits, ...activeHabits].filter(
    (item) =>
      item.habit.id !== heroHabit?.habit.id && !riverHabitIds.has(item.habit.id)
  );

  const slotCandidates = [
    ...activeHabits.map((item) => ({
      id: item.habit.id,
      label: item.habit.title,
    })),
    ...openTasks.map((t) => ({ id: t.id, label: t.title })),
  ];

  // Adaptive suggestion for first ready weekly-quota habit
  const adaptiveItem = activeHabits.find(
    (item) => item.habit.mode === "weekly_quota"
  );
  const adaptiveSuggestion = adaptiveItem
    ? computeAdaptiveSuggestion(adaptiveItem, dayTimeline.freeWindows, {
        isViewingToday,
        nowMinutes: dayTimeline.nowMinutes,
      })
    : null;

  return (
    <div className="flex flex-col gap-5 px-4 pt-3">
      {/* 1. Immersive Living Horizon (scrub horizontally across the week) */}
      <LivingHorizon
        variant="immersive"
        nowDate={nowDate}
        progress={progress}
        completedCount={finishedCount}
        totalCount={totalItems}
        selectedDate={selectedDate}
        todayDate={todayDate}
        recoveryMode={recoveryMode}
        weekDays={weekDays}
        onScrubDay={onSelectDate}
        titleSlot={
          <div className="flex items-center gap-2">
            <h1 className="text-[24px] leading-tight font-semibold tracking-[-0.03em] text-ink">
              {isViewingToday ? "Today" : formatFriendlyDate(selectedDate)}
            </h1>
            {!isViewingToday ? (
              <button
                type="button"
                onClick={onResetToToday}
                className="rounded-full bg-surface/80 px-2.5 py-0.5 text-[11px] font-medium text-ink-secondary"
              >
                Today
              </button>
            ) : null}
          </div>
        }
        subtitleSlot={
          <p className="text-xs text-ink-muted">
            {selectedDate ? formatFriendlyDate(selectedDate) : ""}
          </p>
        }
        rightSlot={
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="Pocket settings"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-surface/75 text-ink-secondary backdrop-blur-sm"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </button>

            {menuOpen ? (
              <div className="paper-surface absolute right-0 z-40 mt-2 flex w-52 flex-col gap-0.5 rounded-xl p-1.5 shadow-lg">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onToggleRecovery();
                  }}
                  className={cn(
                    "flex items-center justify-between rounded-lg px-2.5 py-2 text-xs",
                    recoveryMode ? "text-amber" : "text-ink-secondary"
                  )}
                >
                  <span>Recovery mode</span>
                  <span className="font-mono">
                    {recoveryMode ? "On" : "Off"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onToggleSfx();
                  }}
                  className="flex items-center justify-between rounded-lg px-2.5 py-2 text-xs text-ink-secondary"
                >
                  <span>Sound effects</span>
                  {sfxEnabled ? (
                    <Volume2 className="h-3.5 w-3.5 text-sage" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onEnableNotifications();
                  }}
                  className="flex items-center justify-between rounded-lg px-2.5 py-2 text-xs text-ink-secondary"
                >
                  <span>Reminders</span>
                  <span className="flex items-center gap-1 font-mono">
                    <Bell className="h-3.5 w-3.5" />
                    {pushSubscribed ? "On" : "Off"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setTheme(isDark ? "light" : "dark");
                  }}
                  className="flex items-center justify-between rounded-lg px-2.5 py-2 text-xs text-ink-secondary"
                >
                  <span>{isDark ? "Light theme" : "Dark theme"}</span>
                  {isDark ? (
                    <Sun className="h-3.5 w-3.5" />
                  ) : (
                    <Moon className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            ) : null}
          </div>
        }
      />

      {/* 2. Hero "Right Now / Up Next" Card */}
      <HeroRightNowCard
        heroHabit={heroHabit}
        heroBlock={activeBlock}
        heroTask={heroTask}
        dayTimeline={dayTimeline}
        completedCountSoFar={habitsDoneCountCount(habitItems)}
        sfxEnabled={sfxEnabled}
        selectedDate={selectedDate}
        onSealHabit={(id, date) => onSealHabit(id, date)}
        onSkipHabit={(id, date) =>
          onSkipOrReopenHabit(id, "skipped", "skipped", date)
        }
        onMoveHabit={(id, fromDate, toDate) =>
          onRescheduleHabit(id, fromDate, toDate)
        }
        onToggleTask={(id) => onToggleTask(id, "done")}
      />

      {/* Adaptive Inline Nudge (if a weekly-quota habit fits an open window) */}
      {adaptiveItem && adaptiveSuggestion?.type === "slot_today" && adaptiveSuggestion.suggestedTime ? (
        <div className="paper-surface flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-xs">
          <span className="text-ink-secondary">
            <strong className="font-medium text-ink">
              {adaptiveItem.habit.title}
            </strong>{" "}
            — {adaptiveSuggestion.reason}
          </span>
          <button
            type="button"
            onClick={() =>
              onSlotIntoWindow(
                adaptiveSuggestion.suggestedTime!,
                adaptiveItem.habit.title,
                adaptiveItem.habit.id
              )
            }
            className="shrink-0 rounded-full bg-sage px-3 py-1 font-medium text-sage-ink"
          >
            Slot {adaptiveSuggestion.suggestedTime}
          </button>
        </div>
      ) : null}

      {/* 3. Proportional Time River */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between px-0.5">
          <span className="text-xs font-medium text-ink-muted">
            Day river
          </span>
          <button
            type="button"
            onClick={() => onOpenNewEvent()}
            className="flex items-center gap-1 text-xs font-medium text-sage"
          >
            <Plus className="h-3.5 w-3.5" />
            Add block
          </button>
        </div>

        {pastRiver.length > 0 ? (
          <div>
            <button
              type="button"
              onClick={() => setEarlierOpen((o) => !o)}
              className="flex items-center gap-1 pb-1 text-xs text-ink-muted"
            >
              <span>Earlier ({pastRiver.length})</span>
              {earlierOpen ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
            </button>
            {earlierOpen ? (
              <div className="flex flex-col gap-1.5 pb-1 opacity-60">
                {pastRiver.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-xl bg-subtle px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-ink-secondary">
                      {item.time} {item.title}
                    </span>
                    <span className="font-mono text-ink-muted">{item.dur}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-col gap-2">
          {riverItems.map((item) => {
            const Icon = getBlockIcon(item);
            const isFree = item.kind === "free";
            const isDowntime = item.kind === "downtime";
            const isActive = item.temporalState === "active" && isViewingToday;
            const isCheckpoint = item.kind === "checkpoint";
            const isCompleted = Boolean(
              item.linkedHabitCompleted || item.linkedTaskDone
            );
            const linkedEvent = item.eventId
              ? events.find((e) => e.id === item.eventId)
              : undefined;
            const linkedHabitItem = item.linkedHabitId
              ? habitItems.find((h) => h.habit.id === item.linkedHabitId)
              : undefined;

            // Proportional physical scaling: 15m -> ~52px, 60m -> ~84px, 150m -> ~150px
            const scaledMinHeight = isCheckpoint
              ? 40
              : Math.max(50, Math.min(165, Math.round(36 + item.durationMinutes * 0.72)));

            if (isCheckpoint) {
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={onOpenEod}
                  className="flex items-center justify-between rounded-xl border border-hairline/60 bg-subtle/50 px-3.5 py-2.5 text-left text-xs text-ink-secondary"
                >
                  <span className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-amber" />
                    <span>{item.title}</span>
                  </span>
                  <span className="font-mono text-ink-muted">{item.time}</span>
                </button>
              );
            }

            const remaining = isActive
              ? Math.max(1, item.endMin - dayTimeline.nowMinutes)
              : null;

            return (
              <div key={item.id} className="flex flex-col gap-1.5">
                <div
                  data-free-slot-time={isFree ? item.time : undefined}
                  onClick={
                    isFree
                      ? () => {
                          triggerHaptic("tick");
                          setActiveSlotId((curr) =>
                            curr === item.id ? null : item.id
                          );
                        }
                      : linkedEvent
                        ? () => onOpenEvent(linkedEvent)
                        : linkedHabitItem && !isCompleted
                          ? () => {
                              playPentatonicSeal(
                                sfxEnabled,
                                habitsDoneCountCount(habitItems)
                              );
                              onSealHabit(
                                linkedHabitItem.habit.id,
                                linkedHabitItem.occurrence.logicalDate
                              );
                            }
                          : undefined
                  }
                  style={{ minHeight: `${scaledMinHeight}px` }}
                  className={cn(
                    "relative flex flex-col justify-between overflow-hidden rounded-2xl px-3.5 py-2.5 spring-transition",
                    isFree &&
                      "border border-dashed border-slate-accent/55 bg-slate-soft/65",
                    isDowntime && "border border-amber/30 bg-amber-soft/45",
                    isActive && !isFree && "border border-sage bg-surface",
                    !isFree &&
                      !isDowntime &&
                      !isActive &&
                      "paper-surface",
                    isCompleted && "opacity-60"
                  )}
                >
                  {isActive && item.elapsedPct ? (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 bg-sage/12"
                      style={{ height: `${item.elapsedPct}%` }}
                    />
                  ) : null}

                  <div className="relative z-10 flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        "flex min-w-0 items-center gap-2 text-[13px] font-medium",
                        isFree
                          ? "text-slate-accent"
                          : isDowntime
                            ? "text-amber"
                            : isCompleted
                              ? "text-ink-muted line-through"
                              : "text-ink"
                      )}
                    >
                      {isCompleted ? (
                        <Check className="h-3.5 w-3.5 shrink-0 text-sage" />
                      ) : (
                        <Icon className="h-3.5 w-3.5 shrink-0 opacity-80" />
                      )}
                      <span className="truncate">{item.title}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-ink-muted">
                      {item.time}
                    </span>
                  </div>

                  <div className="relative z-10 flex items-center justify-between pl-5.5 text-[11px]">
                    <span className={isActive ? "text-sage" : "text-ink-muted"}>
                      {remaining !== null
                        ? `${remaining}m remaining`
                        : item.sub}
                    </span>
                    <span className="font-mono text-ink-muted">{item.dur}</span>
                  </div>
                </div>

                {isFree && activeSlotId === item.id ? (
                  <div className="paper-surface flex flex-col gap-2 rounded-xl p-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-ink-muted">
                        Slot into {item.time}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSlotId(null);
                          onOpenNewEvent({
                            startTime: item.time,
                            endTime: item.endTime,
                          });
                        }}
                        className="font-medium text-sage"
                      >
                        + Event
                      </button>
                    </div>
                    {slotCandidates.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {slotCandidates.map((cand) => (
                          <button
                            key={cand.id}
                            type="button"
                            onClick={() => {
                              setActiveSlotId(null);
                              onSlotIntoWindow(item.time, cand.label, cand.id);
                            }}
                            className="rounded-lg border border-hairline bg-subtle px-2.5 py-1 text-xs font-medium text-ink"
                          >
                            + {cand.label}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Anytime Habits & Focus Tasks */}
      {anytimeHabits.length > 0 || openTasks.length > 0 ? (
        <section className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setAnytimeOpen((o) => !o)}
            className="flex items-center justify-between px-0.5 text-xs font-medium text-ink-muted"
          >
            <span>
              Remaining today ({anytimeHabits.length + openTasks.length})
            </span>
            {anytimeOpen ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>

          {anytimeOpen ? (
            <div className="flex flex-col gap-2">
              {anytimeHabits.map((item) => {
                const nextMoveDate =
                  item.schedulingHint?.status === "rest_day" &&
                  item.schedulingHint.nextValidDate
                    ? item.schedulingHint.nextValidDate
                    : addDays(selectedDate, 1);
                return (
                  <HoldToSealHabitCapsule
                    key={item.habit.id}
                    item={item}
                    completedCountSoFar={habitsDoneCountCount(habitItems)}
                    sfxEnabled={sfxEnabled}
                    onSeal={() =>
                      onSealHabit(item.habit.id, item.occurrence.logicalDate)
                    }
                    onSkip={() =>
                      onSkipOrReopenHabit(
                        item.habit.id,
                        "skipped",
                        "skipped",
                        item.occurrence.logicalDate
                      )
                    }
                    onMove={() =>
                      onRescheduleHabit(
                        item.habit.id,
                        item.occurrence.logicalDate,
                        nextMoveDate
                      )
                    }
                    nextMoveDate={nextMoveDate}
                  />
                );
              })}

              {openTasks.map((tk) => (
                <div
                  key={tk.id}
                  onClick={() => {
                    triggerHaptic("tick");
                    playPentatonicSeal(sfxEnabled, habitsDoneCountCount(habitItems));
                    onToggleTask(tk.id, "done");
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onToggleTask(tk.id, "done");
                    }
                  }}
                  className="paper-surface flex items-center justify-between gap-3 rounded-[14px] px-3.5 py-3"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="h-4 w-4 shrink-0 rounded-full border border-hairline" />
                    <span className="truncate text-[14px] font-medium text-ink">
                      {tk.title}
                    </span>
                  </span>
                  {tk.priority === "high" ? (
                    <span className="shrink-0 rounded-full bg-amber-soft px-2 py-0.5 text-[10px] font-medium text-amber">
                      High
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* 5. Folded Sealed Tray */}
      {completedHabits.length + doneTasks.length > 0 ? (
        <section className="flex flex-col gap-2 pb-4">
          <button
            type="button"
            onClick={() => setSealedOpen((o) => !o)}
            className="flex items-center gap-1.5 px-0.5 text-xs font-medium text-ink-muted"
          >
            <span>
              Sealed today ({completedHabits.length + doneTasks.length})
            </span>
            {sealedOpen ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>

          {sealedOpen ? (
            <div className="flex flex-col gap-1 opacity-75">
              {completedHabits.map(({ habit, occurrence }) => (
                <button
                  key={habit.id}
                  type="button"
                  onClick={() => {
                    playUndoClick(sfxEnabled);
                    onSkipOrReopenHabit(
                      habit.id,
                      "open",
                      "reopened",
                      occurrence.logicalDate
                    );
                  }}
                  className="flex items-center justify-between rounded-xl bg-subtle/60 px-3 py-2 text-left text-xs"
                >
                  <span className="flex items-center gap-2 text-ink-secondary line-through">
                    <Check className="h-3.5 w-3.5 text-sage" />
                    {habit.title}
                  </span>
                  <span className="text-ink-muted">Reopen</span>
                </button>
              ))}
              {doneTasks.map((tk) => (
                <button
                  key={tk.id}
                  type="button"
                  onClick={() => {
                    playUndoClick(sfxEnabled);
                    onToggleTask(tk.id, "open");
                  }}
                  className="flex items-center justify-between rounded-xl bg-subtle/60 px-3 py-2 text-left text-xs"
                >
                  <span className="flex items-center gap-2 text-ink-secondary line-through">
                    <Check className="h-3.5 w-3.5 text-sage" />
                    {tk.title}
                  </span>
                  <span className="text-ink-muted">Reopen</span>
                </button>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function habitsDoneCountCount(items: TodayHabitItem[]): number {
  return items.filter((i) => i.occurrence.status === "completed").length;
}
