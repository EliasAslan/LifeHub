"use client";

import { useEffect, useState } from "react";
import { Pause, Play, Trash2, X } from "lucide-react";
import { Drawer } from "vaul";
import {
  HabitGlyph,
  type HabitIconKind,
  InteractiveRhythmGrid,
} from "@/components/BrandVisuals";
import { cn } from "@/lib/cn";
import { useBackLayer } from "@/lib/hooks/use-back-layer";
import type {
  GoalColorToken,
  GoalRecord,
  HabitMode,
  HabitRecord,
  HabitWithHistory,
  TimeOfDay,
  UpdateHabitInput,
} from "@/lib/repo/types";

const GOAL_DOT: Record<GoalColorToken, string> = {
  sage: "bg-sage",
  slate: "bg-slate-accent",
  amber: "bg-amber",
};

const ICONS: HabitIconKind[] = [
  "sunrise",
  "stretch",
  "dumbbell",
  "book",
  "keyboard",
  "study",
  "health",
];

const TIMES: { key: TimeOfDay; label: string }[] = [
  { key: "morning", label: "Morning" },
  { key: "afternoon", label: "Afternoon" },
  { key: "evening", label: "Evening" },
  { key: "anytime", label: "Anytime" },
];

const MODES: { key: HabitMode; label: string }[] = [
  { key: "fixed", label: "Fixed" },
  { key: "reschedulable", label: "Reschedulable" },
  { key: "weekly_quota", label: "Weekly quota" },
];

interface HabitDetailSheetProps {
  entry: HabitWithHistory | null;
  goals: GoalRecord[];
  todayDate?: string;
  onClose: () => void;
  onSave: (habitId: string, patch: UpdateHabitInput) => Promise<void>;
  onTogglePaused: (habit: HabitRecord) => Promise<void>;
  onArchive: (habit: HabitRecord) => Promise<void>;
  onToggleDay: (
    habit: HabitRecord,
    date: string,
    nextStatus: "completed" | "skipped" | "open"
  ) => Promise<void>;
}

function HabitDetailForm({
  entry,
  goals,
  todayDate,
  onClose,
  onSave,
  onTogglePaused,
  onArchive,
  onToggleDay,
}: {
  entry: HabitWithHistory;
  goals: GoalRecord[];
  todayDate?: string;
  onClose: () => void;
  onSave: (habitId: string, patch: UpdateHabitInput) => Promise<void>;
  onTogglePaused: (habit: HabitRecord) => Promise<void>;
  onArchive: (habit: HabitRecord) => Promise<void>;
  onToggleDay: (
    habit: HabitRecord,
    date: string,
    nextStatus: "completed" | "skipped" | "open"
  ) => Promise<void>;
}) {
  const { habit, recentDays, completed30d } = entry;
  const [title, setTitle] = useState(habit.title);
  const [icon, setIcon] = useState<HabitIconKind>(
    habit.scheduleRuleJson?.icon ?? "stretch"
  );
  const [goalId, setGoalId] = useState<string>(habit.goalId ?? "");
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>(habit.timeOfDay);
  const [mode, setMode] = useState<HabitMode>(habit.mode);
  const [reminderTime, setReminderTime] = useState(
    habit.reminderTime ?? "08:00"
  );
  const [weeklyTarget, setWeeklyTarget] = useState(
    habit.scheduleRuleJson?.weeklyTarget ?? 3
  );
  const [minRestDays, setMinRestDays] = useState(habit.minRestDays ?? 1);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTitle(habit.title);
    setIcon(habit.scheduleRuleJson?.icon ?? "stretch");
    setGoalId(habit.goalId ?? "");
    setTimeOfDay(habit.timeOfDay);
    setMode(habit.mode);
    setReminderTime(habit.reminderTime ?? "08:00");
    setWeeklyTarget(habit.scheduleRuleJson?.weeklyTarget ?? 3);
    setMinRestDays(habit.minRestDays ?? 1);
  }, [habit]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || saving) return;
    const selectedGoal = goals.find((g) => g.id === goalId);
    setSaving(true);
    try {
      await onSave(habit.id, {
        title: trimmed,
        icon,
        goalId: goalId || null,
        goalLabel: selectedGoal?.title ?? "Personal",
        timeOfDay,
        mode,
        reminderTime: mode === "fixed" ? reminderTime : null,
        weeklyTarget: mode === "weekly_quota" ? weeklyTarget : undefined,
        minRestDays: mode === "weekly_quota" ? minRestDays : 0,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <HabitGlyph icon={icon} />
          <div>
            <h2 className="text-[15px] font-semibold tracking-tight text-ink">
              Habit details
            </h2>
            <p className="font-mono text-[11px] text-ink-muted">
              {completed30d}/30d logged · Click any day to adjust
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close habit details"
          className="rounded-lg p-1.5 text-ink-muted hover:bg-subtle hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* 30-Day Interactive Backfill Calendar */}
      <div className="rounded-xl border border-hairline bg-canvas p-3">
        <div className="mb-2 flex items-center justify-between text-[11px] text-ink-muted">
          <span>Last 30 days (tap to toggle · Shift+tap skip)</span>
          <span className="font-mono">{completed30d}/30</span>
        </div>
        <InteractiveRhythmGrid
          days={recentDays.slice(-30)}
          todayDate={todayDate}
          habitTitle={habit.title}
          showWeekdayLabels={false}
          columns={10}
          onToggleDay={(date, nextStatus) =>
            void onToggleDay(habit, date, nextStatus)
          }
        />
      </div>

      <input
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Habit name"
        className="w-full rounded-[10px] border border-hairline bg-subtle px-3.5 py-2.5 text-sm font-medium text-ink outline-none focus:border-sage"
      />

      {/* Icon Picker */}
      <div className="flex items-center gap-1.5 overflow-x-auto">
        {ICONS.map((ic) => (
          <button
            key={ic}
            type="button"
            onClick={() => setIcon(ic)}
            className={cn(
              "rounded-[9px] border p-2 spring-transition",
              icon === ic
                ? "border-sage bg-sage-soft text-sage"
                : "border-hairline bg-canvas text-ink-muted hover:text-ink"
            )}
          >
            <HabitGlyph icon={ic} tone={icon === ic ? "sage" : "muted"} />
          </button>
        ))}
      </div>

      {/* Goal Pills */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-medium text-ink-muted">Goal</span>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setGoalId("")}
            className={cn(
              "rounded-full border px-2.5 py-1 text-xs spring-transition",
              goalId === ""
                ? "border-sage bg-sage-soft font-medium text-sage"
                : "border-hairline bg-canvas text-ink-secondary hover:text-ink"
            )}
          >
            Personal
          </button>
          {goals
            .filter((g) => g.status !== "archived")
            .map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setGoalId(g.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs spring-transition",
                  goalId === g.id
                    ? "border-sage bg-sage-soft font-medium text-sage"
                    : "border-hairline bg-canvas text-ink-secondary hover:text-ink"
                )}
              >
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    GOAL_DOT[g.colorToken]
                  )}
                />
                <span>{g.title}</span>
              </button>
            ))}
        </div>
      </div>

      {/* Time of Day */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-medium text-ink-muted">
          Time of day
        </span>
        <div className="grid grid-cols-4 gap-1.5">
          {TIMES.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTimeOfDay(t.key)}
              className={cn(
                "rounded-lg border py-1.5 text-xs font-medium spring-transition",
                timeOfDay === t.key
                  ? "border-sage bg-sage-soft text-sage"
                  : "border-hairline bg-canvas text-ink-secondary hover:text-ink"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Mode */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-medium text-ink-muted">
          Scheduling behavior
        </span>
        <div className="grid grid-cols-3 gap-1.5">
          {MODES.map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => setMode(m.key)}
              className={cn(
                "rounded-lg border py-1.5 text-xs font-medium spring-transition",
                mode === m.key
                  ? "border-sage bg-sage-soft text-sage"
                  : "border-hairline bg-canvas text-ink-secondary hover:text-ink"
              )}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {mode === "fixed" ? (
        <div className="flex items-center justify-between rounded-[10px] border border-hairline bg-subtle/50 px-3 py-2">
          <span className="text-xs text-ink-secondary">Reminder time</span>
          <input
            type="time"
            value={reminderTime}
            onChange={(e) => setReminderTime(e.target.value)}
            className="rounded-md border border-hairline bg-surface px-2 py-1 font-mono text-xs text-ink outline-none focus:border-sage"
          />
        </div>
      ) : null}

      {mode === "weekly_quota" ? (
        <div className="flex flex-col gap-2 rounded-[10px] border border-hairline bg-subtle/50 px-3 py-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-ink-secondary">Weekly target</span>
            <div className="flex items-center gap-1">
              {[2, 3, 4, 5, 6].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setWeeklyTarget(n)}
                  className={cn(
                    "rounded-md border px-2 py-0.5 font-mono text-xs spring-transition",
                    weeklyTarget === n
                      ? "border-sage bg-sage-soft text-sage"
                      : "border-transparent bg-surface text-ink-secondary"
                  )}
                >
                  {n}x
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs text-ink-secondary">
              Minimum recovery spacing
            </span>
            <div className="flex items-center gap-1">
              {[0, 1, 2].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setMinRestDays(d)}
                  className={cn(
                    "rounded-md border px-2 py-0.5 font-mono text-xs spring-transition",
                    minRestDays === d
                      ? "border-sage bg-sage-soft text-sage"
                      : "border-transparent bg-surface text-ink-secondary"
                  )}
                >
                  {d === 0 ? "None" : `${d}d rest`}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline/70 pt-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              void onTogglePaused(habit);
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-canvas px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink"
          >
            {habit.paused ? (
              <>
                <Play className="h-3.5 w-3.5 text-sage" />
                <span>Resume</span>
              </>
            ) : (
              <>
                <Pause className="h-3.5 w-3.5" />
                <span>Pause</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              void onArchive(habit);
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-canvas px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:text-amber"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Archive</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-3 py-1.5 text-xs font-medium text-ink-muted hover:bg-subtle hover:text-ink"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!title.trim() || saving}
            className="rounded-lg bg-sage px-4 py-1.5 text-xs font-medium text-sage-ink spring-transition hover:opacity-90 disabled:opacity-45"
          >
            Save changes
          </button>
        </div>
      </div>
    </form>
  );
}

export function HabitDetailSheet({
  entry,
  goals,
  todayDate,
  onClose,
  onSave,
  onTogglePaused,
  onArchive,
  onToggleDay,
}: HabitDetailSheetProps) {
  const open = Boolean(entry);
  const [isDesktop, setIsDesktop] = useState(false);

  useBackLayer(open, onClose);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!open || !isDesktop) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, isDesktop, onClose]);

  if (isDesktop) {
    if (!entry) return null;
    return (
      <div
        className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label="Habit details"
      >
        <div
          className="animate-sheet-in max-h-[90vh] w-full max-w-[460px] overflow-y-auto rounded-2xl border border-hairline bg-surface p-5 shadow-xl"
          onClick={(e) => e.stopPropagation()}
        >
          <HabitDetailForm
            entry={entry}
            goals={goals}
            todayDate={todayDate}
            onClose={onClose}
            onSave={onSave}
            onTogglePaused={onTogglePaused}
            onArchive={onArchive}
            onToggleDay={onToggleDay}
          />
        </div>
      </div>
    );
  }

  return (
    <Drawer.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      shouldScaleBackground
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/50" />
        <Drawer.Content className="fixed inset-x-0 bottom-0 z-50 max-h-[88vh] overflow-y-auto rounded-t-2xl border-t border-hairline bg-surface px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] outline-none">
          <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-hairline" />
          <Drawer.Title className="sr-only">Habit details</Drawer.Title>
          {entry ? (
            <HabitDetailForm
              entry={entry}
              goals={goals}
              todayDate={todayDate}
              onClose={onClose}
              onSave={onSave}
              onTogglePaused={onTogglePaused}
              onArchive={onArchive}
              onToggleDay={onToggleDay}
            />
          ) : null}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
