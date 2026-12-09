"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Pencil,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import {
  AnimatedCheckCircle,
  HabitGlyph,
  InteractiveRhythmGrid,
} from "@/components/BrandVisuals";
import { GoalSheet } from "@/components/GoalSheet";
import { HabitDetailSheet } from "@/components/HabitDetailSheet";
import {
  type QuickAddPayload,
  QuickAddSheet,
} from "@/components/QuickAddSheet";
import { cn } from "@/lib/cn";
import { formatFriendlyDate } from "@/lib/habit-engine";
import type {
  GoalColorToken,
  GoalRecord,
  HabitMode,
  HabitRecord,
  HabitWithHistory,
  OccurrenceStatus,
  TimeOfDay,
  TodayPayload,
  UpdateHabitInput,
} from "@/lib/repo/types";
import { playCompleteTap, playUndoClick } from "@/lib/sfx";

const GOAL_DOT: Record<GoalColorToken, string> = {
  sage: "bg-sage",
  slate: "bg-slate-accent",
  amber: "bg-amber",
};

const GOAL_BAR: Record<GoalColorToken, string> = {
  sage: "bg-sage",
  slate: "bg-slate-accent",
  amber: "bg-amber",
};

const TIME_GROUPS: { key: TimeOfDay; label: string }[] = [
  { key: "morning", label: "Morning" },
  { key: "afternoon", label: "Afternoon" },
  { key: "evening", label: "Evening" },
  { key: "anytime", label: "Anytime" },
];

function getHabitExpectedTarget(habit: HabitRecord, windowDays: 7 | 14): number {
  if (habit.mode === "weekly_quota") {
    const weeklyTarget = habit.scheduleRuleJson?.weeklyTarget ?? 3;
    return Math.max(1, Math.round(weeklyTarget * (windowDays / 7)));
  }
  return windowDays;
}

function formatModeRule(habit: HabitRecord): string {
  if (habit.mode === "fixed") {
    return habit.reminderTime ? `Fixed · ${habit.reminderTime}` : "Fixed";
  }
  if (habit.mode === "weekly_quota") {
    const target = habit.scheduleRuleJson?.weeklyTarget ?? 3;
    const rest = habit.minRestDays > 0 ? ` · ${habit.minRestDays}d rest` : "";
    return `${target}×/wk${rest}`;
  }
  return "Reschedulable";
}

export function HabitsView() {
  const [items, setItems] = useState<HabitWithHistory[]>([]);
  const [goals, setGoals] = useState<GoalRecord[]>([]);
  const [todayMeta, setTodayMeta] = useState<TodayPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  const [windowDays, setWindowDays] = useState<7 | 14>(14);
  const [groupBy, setGroupBy] = useState<"goal" | "time">("goal");
  const [goalFilter, setGoalFilter] = useState<string>("all");
  const [pausedOpen, setPausedOpen] = useState(false);

  // Detail & Goal Sheets
  const [selectedHabitId, setSelectedHabitId] = useState<string | null>(null);
  const [goalSheetState, setGoalSheetState] = useState<{
    open: boolean;
    goal: GoalRecord | null;
  }>({ open: false, goal: null });

  const loadData = useCallback(async () => {
    try {
      const [habitsRes, goalsRes, todayRes] = await Promise.all([
        fetch("/api/habits?days=30", { cache: "no-store" }),
        fetch("/api/goals", { cache: "no-store" }),
        fetch("/api/today", { cache: "no-store" }),
      ]);
      if (!habitsRes.ok) throw new Error("Failed");
      const habitsJson = (await habitsRes.json()) as {
        habitsWithHistory: HabitWithHistory[];
      };
      setItems(habitsJson.habitsWithHistory ?? []);
      if (goalsRes.ok) {
        const goalsJson = (await goalsRes.json()) as { goals: GoalRecord[] };
        setGoals(goalsJson.goals ?? []);
      }
      if (todayRes.ok) {
        setTodayMeta((await todayRes.json()) as TodayPayload);
      }
    } catch {
      toast.error("Could not load habits.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
    function onRefresh() {
      void loadData();
    }
    window.addEventListener("lifehub:refresh", onRefresh);
    return () => window.removeEventListener("lifehub:refresh", onRefresh);
  }, [loadData]);

  const todayDate = todayMeta?.todayDate ?? "";
  const sfxEnabled = todayMeta?.settings.sfxEnabled ?? true;
  const recoveryMode = Boolean(todayMeta?.settings.pausedUntil);
  const openTaskCount = todayMeta?.totalOpenTaskCount;

  async function updateSettingsPatch(patch: {
    sfxEnabled?: boolean;
    pausedUntil?: string | null;
  }) {
    setTodayMeta((curr) =>
      curr ? { ...curr, settings: { ...curr.settings, ...patch } } : curr
    );
    try {
      await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
    } catch {
      void loadData();
    }
  }

  async function handleQuickAdd(payload: QuickAddPayload) {
    playCompleteTap(sfxEnabled);
    if (payload.kind !== "habit") {
      try {
        const res = await fetch("/api/tasks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: payload.title,
            goalId: payload.goalId,
            priority: payload.priority ?? "normal",
          }),
        });
        if (!res.ok) throw new Error("Failed");
        window.dispatchEvent(new CustomEvent("lifehub:refresh"));
        toast(`Added task "${payload.title}"`);
      } catch {
        toast.error("Could not create task.");
      }
      return;
    }

    try {
      const selectedGoal = goals.find((g) => g.id === payload.goalId);
      const res = await fetch("/api/habits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: payload.title,
          goalId: payload.goalId,
          goalLabel: selectedGoal?.title ?? "Personal",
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
    } catch {
      toast.error("Could not create habit.");
    }
  }

  async function setDayStatus(
    habit: HabitRecord,
    logicalDate: string,
    nextStatus: "completed" | "skipped" | "open",
    showToast = false
  ) {
    const entry = items.find((i) => i.habit.id === habit.id);
    const prevRaw =
      entry?.recentDays.find((d) => d.date === logicalDate)?.status ?? "open";
    const prevStatus: OccurrenceStatus =
      prevRaw === "none" ? "open" : (prevRaw as OccurrenceStatus);

    if (nextStatus === "completed") playCompleteTap(sfxEnabled);
    else playUndoClick(sfxEnabled);

    // Optimistic update on local items
    setItems((curr) =>
      curr.map((it) => {
        if (it.habit.id !== habit.id) return it;
        const nextRecent = it.recentDays.map((d) =>
          d.date === logicalDate ? { ...d, status: nextStatus } : d
        );
        return {
          ...it,
          recentDays: nextRecent,
          completed7d: nextRecent
            .slice(-7)
            .filter((d) => d.status === "completed").length,
          completed14d: nextRecent
            .slice(-14)
            .filter((d) => d.status === "completed").length,
          completed30d: nextRecent
            .slice(-30)
            .filter((d) => d.status === "completed").length,
        };
      })
    );

    try {
      const res = await fetch("/api/occurrences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          habitId: habit.id,
          logicalDate,
          status: nextStatus,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      window.dispatchEvent(new CustomEvent("lifehub:refresh"));

      if (showToast) {
        const label =
          nextStatus === "completed"
            ? "completed"
            : nextStatus === "skipped"
              ? "skipped"
              : "open";
        toast(
          `${habit.title} (${logicalDate === todayDate ? "today" : formatFriendlyDate(logicalDate)}) marked ${label}`,
          {
            action: {
              label: "Undo",
              onClick: () => {
                void setDayStatus(
                  habit,
                  logicalDate,
                  prevStatus === "completed" || prevStatus === "skipped"
                    ? prevStatus
                    : "open",
                  false
                );
              },
            },
          }
        );
      }
    } catch {
      void loadData();
      toast.error("Could not update habit day.");
    }
  }

  async function saveHabitDetails(habitId: string, patch: UpdateHabitInput) {
    playCompleteTap(sfxEnabled);
    try {
      const res = await fetch(`/api/habits/${encodeURIComponent(habitId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error("Failed");
      window.dispatchEvent(new CustomEvent("lifehub:refresh"));
      toast("Saved habit");
    } catch {
      toast.error("Could not save changes.");
      throw new Error("Save failed");
    }
  }

  async function togglePaused(habit: HabitRecord) {
    const nextPaused = !habit.paused;
    playUndoClick(sfxEnabled);
    setItems((curr) =>
      curr.map((entry) =>
        entry.habit.id === habit.id
          ? { ...entry, habit: { ...entry.habit, paused: nextPaused } }
          : entry
      )
    );
    try {
      const res = await fetch(`/api/habits/${encodeURIComponent(habit.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paused: nextPaused }),
      });
      if (!res.ok) throw new Error("Failed");
      window.dispatchEvent(new CustomEvent("lifehub:refresh"));
      toast(
        nextPaused ? `Paused "${habit.title}"` : `Resumed "${habit.title}"`
      );
    } catch {
      void loadData();
      toast.error("Could not update habit.");
    }
  }

  async function archiveHabit(habit: HabitRecord) {
    playUndoClick(sfxEnabled);
    setItems((curr) => curr.filter((entry) => entry.habit.id !== habit.id));
    try {
      const res = await fetch(`/api/habits/${encodeURIComponent(habit.id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed");
      window.dispatchEvent(new CustomEvent("lifehub:refresh"));
      toast(`Archived "${habit.title}"`, {
        action: {
          label: "Undo",
          onClick: async () => {
            playUndoClick(sfxEnabled);
            await fetch(
              `/api/habits/${encodeURIComponent(habit.id)}/restore`,
              { method: "POST" }
            );
            window.dispatchEvent(new CustomEvent("lifehub:refresh"));
          },
        },
      });
    } catch {
      void loadData();
      toast.error("Could not archive habit.");
    }
  }

  async function handleSaveGoal(payload: {
    id?: string;
    title: string;
    why: string;
    colorToken: GoalColorToken;
  }) {
    playCompleteTap(sfxEnabled);
    try {
      const res = payload.id
        ? await fetch(`/api/goals/${encodeURIComponent(payload.id)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: payload.title,
              why: payload.why,
              colorToken: payload.colorToken,
            }),
          })
        : await fetch("/api/goals", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: payload.title,
              why: payload.why,
              colorToken: payload.colorToken,
            }),
          });
      if (!res.ok) throw new Error("Failed");
      window.dispatchEvent(new CustomEvent("lifehub:refresh"));
      toast(payload.id ? "Goal updated" : `Created goal "${payload.title}"`);
    } catch {
      toast.error("Could not save goal.");
      throw new Error("Goal save failed");
    }
  }

  async function toggleGoalStatus(goal: GoalRecord) {
    const nextStatus = goal.status === "paused" ? "active" : "paused";
    playUndoClick(sfxEnabled);
    try {
      const res = await fetch(`/api/goals/${encodeURIComponent(goal.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) throw new Error("Failed");
      window.dispatchEvent(new CustomEvent("lifehub:refresh"));
      toast(
        nextStatus === "paused"
          ? `Paused "${goal.title}"`
          : `Resumed "${goal.title}"`
      );
    } catch {
      toast.error("Could not update goal.");
    }
  }

  async function deleteGoal(goal: GoalRecord) {
    playUndoClick(sfxEnabled);
    if (goalFilter === goal.id) setGoalFilter("all");
    try {
      const res = await fetch(`/api/goals/${encodeURIComponent(goal.id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed");
      window.dispatchEvent(new CustomEvent("lifehub:refresh"));
      toast(`Removed goal "${goal.title}"`);
    } catch {
      toast.error("Could not delete goal.");
    }
  }

  const goalMap = new Map(goals.map((g) => [g.id, g]));
  const activeItems = items.filter((entry) => !entry.habit.paused);
  const pausedItems = items.filter((entry) => entry.habit.paused);

  const filteredActive = activeItems.filter((entry) => {
    if (goalFilter === "all") return true;
    if (goalFilter === "personal") return !entry.habit.goalId;
    return entry.habit.goalId === goalFilter;
  });

  // Compute group sections
  const sections: {
    key: string;
    title: string;
    dotToken?: GoalColorToken;
    entries: HabitWithHistory[];
  }[] = (() => {
    if (groupBy === "time") {
      return TIME_GROUPS.map((grp) => ({
        key: grp.key,
        title: grp.label,
        entries: filteredActive.filter((e) => e.habit.timeOfDay === grp.key),
      })).filter((s) => s.entries.length > 0);
    }

    const goalBuckets = goals
      .filter((g) => g.status !== "archived")
      .map((goal) => ({
        key: goal.id,
        title: goal.title,
        dotToken: goal.colorToken,
        entries: filteredActive.filter((e) => e.habit.goalId === goal.id),
      }))
      .filter((b) => b.entries.length > 0);

    const unlinked = filteredActive.filter(
      (e) => !e.habit.goalId || !goalMap.has(e.habit.goalId)
    );
    if (unlinked.length > 0) {
      goalBuckets.push({
        key: "personal",
        title: "Personal",
        dotToken: "slate" as GoalColorToken,
        entries: unlinked,
      });
    }
    return goalBuckets;
  })();

  const selectedEntry = selectedHabitId
    ? items.find((i) => i.habit.id === selectedHabitId) ?? null
    : null;

  return (
    <AppShell
      goals={goals}
      recoveryMode={recoveryMode}
      onToggleRecovery={() => {
        const nextPaused = recoveryMode
          ? null
          : todayMeta?.todayDate || "paused";
        playUndoClick(sfxEnabled);
        void updateSettingsPatch({ pausedUntil: nextPaused });
      }}
      sfxEnabled={sfxEnabled}
      onToggleSfx={() => {
        const next = !sfxEnabled;
        if (next) playCompleteTap(true);
        void updateSettingsPatch({ sfxEnabled: next });
      }}
      openTaskCount={openTaskCount}
      onQuickAdd={() => setQuickAddOpen(true)}
      commandBarDisabled={
        quickAddOpen || Boolean(selectedEntry) || goalSheetState.open
      }
    >
      <QuickAddSheet
        open={quickAddOpen}
        onOpenChange={setQuickAddOpen}
        goals={goals}
        onAdd={(payload) => void handleQuickAdd(payload)}
      />

      <HabitDetailSheet
        entry={selectedEntry}
        goals={goals}
        todayDate={todayDate}
        onClose={() => setSelectedHabitId(null)}
        onSave={saveHabitDetails}
        onTogglePaused={togglePaused}
        onArchive={archiveHabit}
        onToggleDay={async (habit, date, nextStatus) => {
          await setDayStatus(habit, date, nextStatus, false);
        }}
      />

      <GoalSheet
        open={goalSheetState.open}
        goal={goalSheetState.goal}
        onOpenChange={(next) =>
          setGoalSheetState((curr) => ({ ...curr, open: next }))
        }
        onSave={handleSaveGoal}
        onTogglePaused={toggleGoalStatus}
        onDelete={deleteGoal}
      />

      <div className="mx-auto max-w-[940px] px-5 pt-6 md:px-12 md:pt-8">
        {/* Editorial Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline/70 pb-5">
          <div>
            <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.03em] text-ink">
              Habits &amp; Goals
            </h1>
            <p className="mt-0.5 text-[13px] text-ink-muted">
              {activeItems.length} active routines · tap any square to log or backfill
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-0.5 rounded-[10px] bg-subtle p-[3px]">
              {(
                [
                  { key: "goal", label: "By goal" },
                  { key: "time", label: "By time" },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.key}
                  type="button"
                  onClick={() => setGroupBy(mode.key)}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-xs font-medium spring-transition",
                    groupBy === mode.key
                      ? "bg-surface text-ink shadow-xs"
                      : "text-ink-muted hover:text-ink"
                  )}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-0.5 rounded-[10px] bg-subtle p-[3px]">
              {([7, 14] as const).map((win) => (
                <button
                  key={win}
                  type="button"
                  onClick={() => setWindowDays(win)}
                  className={cn(
                    "rounded-md px-2 py-1 font-mono text-xs spring-transition",
                    windowDays === win
                      ? "bg-surface font-medium text-ink shadow-xs"
                      : "text-ink-muted hover:text-ink"
                  )}
                >
                  {win}d
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setQuickAddOpen(true)}
              className="hidden items-center gap-1.5 rounded-[10px] bg-sage px-3 py-2 text-[13px] font-medium text-sage-ink spring-transition hover:opacity-90 md:inline-flex"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New habit</span>
            </button>
          </div>
        </header>

        {/* Interactive Goal Lens Strip */}
        <section aria-label="Goals filter" className="mt-5">
          <div className="flex items-center justify-between pb-2.5">
            <span className="text-xs font-medium text-ink-muted">
              Focus lens
            </span>
            <button
              type="button"
              onClick={() => setGoalSheetState({ open: true, goal: null })}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-sage spring-transition hover:bg-sage-soft"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New goal</span>
            </button>
          </div>

          <div className="flex gap-2.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setGoalFilter("all")}
              className={cn(
                "flex min-w-[110px] shrink-0 flex-col justify-between rounded-xl border px-3.5 py-2.5 text-left spring-transition",
                goalFilter === "all"
                  ? "border-sage/50 bg-sage-soft/60"
                  : "border-hairline bg-surface/70 hover:bg-surface"
              )}
            >
              <span className="text-xs font-medium text-ink">All habits</span>
              <span className="mt-2 font-mono text-xs tabular-nums text-ink-muted">
                {activeItems.length} active
              </span>
            </button>

            {goals
              .filter((g) => g.status !== "archived")
              .map((goal) => {
                const linkedActive = activeItems.filter(
                  (e) => e.habit.goalId === goal.id
                );
                const totalPossible = linkedActive.reduce(
                  (sum, e) => sum + getHabitExpectedTarget(e.habit, windowDays),
                  0
                );
                const totalDone = linkedActive.reduce(
                  (sum, e) =>
                    sum + (windowDays === 7 ? e.completed7d : e.completed14d),
                  0
                );
                const pct =
                  totalPossible > 0
                    ? Math.min(100, Math.round((totalDone / totalPossible) * 100))
                    : 0;
                const selected = goalFilter === goal.id;

                return (
                  <div
                    key={goal.id}
                    className={cn(
                      "group relative flex min-w-[185px] max-w-[230px] shrink-0 flex-col justify-between rounded-xl border px-3.5 py-2.5 spring-transition",
                      selected
                        ? "border-sage/50 bg-sage-soft/50"
                        : "border-hairline bg-surface/70 hover:bg-surface"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setGoalFilter((curr) =>
                            curr === goal.id ? "all" : goal.id
                          )
                        }
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              "h-2 w-2 shrink-0 rounded-full",
                              GOAL_DOT[goal.colorToken]
                            )}
                          />
                          <span className="truncate text-xs font-semibold text-ink">
                            {goal.title}
                          </span>
                        </div>
                        {goal.why ? (
                          <p className="mt-0.5 truncate text-[11px] text-ink-muted">
                            {goal.why}
                          </p>
                        ) : null}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setGoalSheetState({ open: true, goal })
                        }
                        aria-label={`Edit goal ${goal.title}`}
                        className="rounded p-1 text-ink-muted opacity-70 spring-transition hover:bg-subtle hover:text-ink md:opacity-0 md:group-hover:opacity-100"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setGoalFilter((curr) =>
                          curr === goal.id ? "all" : goal.id
                        )
                      }
                      className="mt-2.5 flex flex-col gap-1 text-left"
                    >
                      <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-ink-muted">
                        <span>
                          {linkedActive.length} habit
                          {linkedActive.length === 1 ? "" : "s"}
                        </span>
                        <span>
                          {totalPossible > 0 ? `${pct}%` : goal.status === "paused" ? "Paused" : "—"}
                        </span>
                      </div>
                      <div className="h-1 w-full overflow-hidden rounded-full bg-subtle">
                        <div
                          className={cn(
                            "h-full rounded-full spring-transition",
                            GOAL_BAR[goal.colorToken]
                          )}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </button>
                  </div>
                );
              })}
          </div>
        </section>

        {/* Containerless Interactive Habit Sections */}
        <div className="mt-7 flex flex-col gap-7">
          {loading ? (
            <div className="flex flex-col gap-2.5">
              <div className="h-14 animate-pulse rounded-[10px] bg-subtle" />
              <div className="h-14 animate-pulse rounded-[10px] bg-subtle" />
              <div className="h-14 animate-pulse rounded-[10px] bg-subtle" />
            </div>
          ) : null}

          {!loading && sections.length === 0 ? (
            <div className="rounded-xl border border-hairline/70 bg-surface/50 px-5 py-8 text-center">
              <p className="text-sm font-medium text-ink">
                No habits in this view
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Switch your lens or add a habit to start building a rhythm.
              </p>
            </div>
          ) : null}

          {sections.map((section) => (
            <section key={section.key} className="flex flex-col gap-1">
              <div className="flex items-center justify-between pb-1.5">
                <span className="inline-flex items-center gap-2 text-[13px] font-medium text-ink-muted">
                  {section.dotToken ? (
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        GOAL_DOT[section.dotToken]
                      )}
                    />
                  ) : null}
                  <span>{section.title}</span>
                </span>
                <span className="font-mono text-xs tabular-nums text-ink-muted">
                  {section.entries.length}
                </span>
              </div>

              {section.entries.map((entry, idx) => {
                const { habit, recentDays } = entry;
                const slicedDays = recentDays.slice(-windowDays);
                const completedCount =
                  windowDays === 7 ? entry.completed7d : entry.completed14d;
                const expected = getHabitExpectedTarget(habit, windowDays);
                const pct = Math.min(
                  100,
                  Math.round((completedCount / expected) * 100)
                );
                const todayCell = todayDate
                  ? recentDays.find((d) => d.date === todayDate)
                  : undefined;
                const isDoneToday = todayCell?.status === "completed";
                const linkedGoal = habit.goalId
                  ? goalMap.get(habit.goalId)
                  : undefined;

                return (
                  <div key={habit.id}>
                    <div
                      onClick={() => setSelectedHabitId(habit.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedHabitId(habit.id);
                        }
                      }}
                      className="group flex cursor-pointer flex-col gap-3 rounded-[10px] px-2 py-3 spring-transition hover:bg-surface/75 lg:flex-row lg:items-center lg:justify-between"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        {todayDate ? (
                          <AnimatedCheckCircle
                            checked={isDoneToday}
                            label={
                              isDoneToday
                                ? `Undo ${habit.title} for today`
                                : `Complete ${habit.title} for today`
                            }
                            onClick={() =>
                              void setDayStatus(
                                habit,
                                todayDate,
                                isDoneToday ? "open" : "completed",
                                true
                              )
                            }
                          />
                        ) : null}

                        <HabitGlyph
                          icon={habit.scheduleRuleJson?.icon ?? "stretch"}
                          className={cn(isDoneToday && "opacity-75")}
                        />

                        <div className="min-w-0">
                          <p
                            className={cn(
                              "truncate text-sm font-medium text-ink",
                              isDoneToday && "text-ink-secondary"
                            )}
                          >
                            {habit.title}
                          </p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                            {groupBy === "time" && linkedGoal ? (
                              <span className="inline-flex items-center gap-1 text-ink-secondary">
                                <span
                                  className={cn(
                                    "h-1.5 w-1.5 rounded-full",
                                    GOAL_DOT[linkedGoal.colorToken]
                                  )}
                                />
                                {linkedGoal.title}
                              </span>
                            ) : (
                              <span className="capitalize">
                                {habit.timeOfDay}
                              </span>
                            )}
                            <span>·</span>
                            <span className="font-mono text-[11px]">
                              {formatModeRule(habit)}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pl-7 lg:justify-end lg:pl-0">
                        <InteractiveRhythmGrid
                          days={slicedDays}
                          todayDate={todayDate}
                          habitTitle={habit.title}
                          showWeekdayLabels
                          onToggleDay={(date, nextStatus) =>
                            void setDayStatus(habit, date, nextStatus, true)
                          }
                        />

                        <div className="flex items-center gap-2">
                          <span className="whitespace-nowrap font-mono text-xs tabular-nums text-ink-muted">
                            {habit.mode === "weekly_quota"
                              ? `${completedCount}/${expected} (${pct}%)`
                              : `${completedCount}/${windowDays}d (${pct}%)`}
                          </span>
                          <ChevronRight className="h-3.5 w-3.5 text-ink-muted opacity-50 spring-transition group-hover:translate-x-0.5 group-hover:opacity-100" />
                        </div>
                      </div>
                    </div>

                    {idx < section.entries.length - 1 ? (
                      <div className="h-px w-full bg-hairline/55" />
                    ) : null}
                  </div>
                );
              })}
            </section>
          ))}

          {/* Quiet Collapsible Paused Habits */}
          {pausedItems.length > 0 ? (
            <section className="pt-1">
              <button
                type="button"
                onClick={() => setPausedOpen((o) => !o)}
                className="inline-flex items-center gap-2 rounded-md px-1.5 py-1 text-[13px] font-medium text-ink-muted spring-transition hover:text-ink"
              >
                <span>Paused ({pausedItems.length})</span>
                {pausedOpen ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </button>

              <div
                className="accordion-grid"
                data-open={pausedOpen ? "true" : "false"}
              >
                <div>
                  <div className="mt-1.5 flex flex-col">
                    {pausedItems.map(({ habit }, idx) => (
                      <div key={habit.id}>
                        <div
                          onClick={() => setSelectedHabitId(habit.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setSelectedHabitId(habit.id);
                            }
                          }}
                          className="flex cursor-pointer items-center justify-between gap-3 rounded-[10px] px-2 py-2.5 spring-transition hover:bg-surface/70"
                        >
                          <div className="flex min-w-0 items-center gap-3 opacity-75">
                            <HabitGlyph
                              icon={habit.scheduleRuleJson?.icon ?? "stretch"}
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-ink-secondary">
                                {habit.title}
                              </p>
                              <p className="text-xs text-ink-muted">
                                Paused · {formatModeRule(habit)}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void togglePaused(habit);
                            }}
                            className="rounded-md border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-secondary spring-transition hover:border-sage hover:text-sage"
                          >
                            Resume
                          </button>
                        </div>
                        {idx < pausedItems.length - 1 ? (
                          <div className="h-px w-full bg-hairline/55" />
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </AppShell>
  );
}
