"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CalendarClock,
  ChevronRight,
  Flag,
  Pin,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { AnimatedCheckCircle } from "@/components/BrandVisuals";
import {
  type QuickAddPayload,
  QuickAddSheet,
} from "@/components/QuickAddSheet";
import { TaskDetailSheet } from "@/components/TaskDetailSheet";
import { cn } from "@/lib/cn";
import { addDays, formatFriendlyDate } from "@/lib/habit-engine";
import type {
  GoalColorToken,
  GoalRecord,
  TaskRecord,
  TodayPayload,
  UpdateTaskInput,
} from "@/lib/repo/types";
import { playCompleteTap, playUndoClick } from "@/lib/sfx";

const GOAL_DOT: Record<GoalColorToken, string> = {
  sage: "bg-sage",
  slate: "bg-slate-accent",
  amber: "bg-amber",
};

type ViewTab = "upcoming" | "all" | "completed";
type DatePreset = "today" | "tomorrow" | "week" | "someday" | "custom";

export function TasksView() {
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [goals, setGoals] = useState<GoalRecord[]>([]);
  const [todayDate, setTodayDate] = useState("");
  const [todayMeta, setTodayMeta] = useState<TodayPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  const [viewTab, setViewTab] = useState<ViewTab>("upcoming");
  const [goalFilter, setGoalFilter] = useState<string>("all");

  // Focus-expanding capture state
  const [captureFocused, setCaptureFocused] = useState(false);
  const captureRef = useRef<HTMLFormElement | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [datePreset, setDatePreset] = useState<DatePreset>("today");
  const [customDate, setCustomDate] = useState("");
  const [newPriority, setNewPriority] = useState<"normal" | "high">("normal");
  const [newGoalId, setNewGoalId] = useState<string>("");

  // Tactile row animation state (matches TodayView)
  const [completingIds, setCompletingIds] = useState<string[]>([]);
  const [exitingIds, setExitingIds] = useState<string[]>([]);
  const timersRef = useRef<number[]>([]);

  // Detail drawer state
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [tasksRes, goalsRes, todayRes] = await Promise.all([
        fetch("/api/tasks", { cache: "no-store" }),
        fetch("/api/goals", { cache: "no-store" }),
        fetch("/api/today", { cache: "no-store" }),
      ]);
      if (!tasksRes.ok) throw new Error("Failed");
      const tasksJson = (await tasksRes.json()) as {
        tasks: TaskRecord[];
        todayDate: string;
      };
      setTasks(tasksJson.tasks ?? []);
      setTodayDate(tasksJson.todayDate ?? "");
      if (goalsRes.ok) {
        const goalsJson = (await goalsRes.json()) as { goals: GoalRecord[] };
        setGoals(goalsJson.goals ?? []);
      }
      if (todayRes.ok) {
        setTodayMeta((await todayRes.json()) as TodayPayload);
      }
    } catch {
      toast.error("Could not load tasks.");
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
    return () => {
      window.removeEventListener("lifehub:refresh", onRefresh);
      for (const id of timersRef.current) window.clearTimeout(id);
    };
  }, [loadData]);

  useEffect(() => {
    if (!captureFocused) return;
    function onOutside(e: MouseEvent) {
      if (
        captureRef.current &&
        !captureRef.current.contains(e.target as Node) &&
        !newTitle.trim()
      ) {
        setCaptureFocused(false);
      }
    }
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [captureFocused, newTitle]);

  function scheduleTimer(fn: () => void, ms: number) {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
  }

  const sfxEnabled = todayMeta?.settings.sfxEnabled ?? true;
  const recoveryMode = Boolean(todayMeta?.settings.pausedUntil);
  const openTasks = tasks.filter((t) => t.status === "open");
  const goalMap = new Map(goals.map((g) => [g.id, g]));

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

  async function handleQuickAddSheet(payload: QuickAddPayload) {
    playCompleteTap(sfxEnabled);
    try {
      if (payload.kind === "habit") {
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
      } else {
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
      }
      window.dispatchEvent(new CustomEvent("lifehub:refresh"));
      toast(`Added "${payload.title}"`);
    } catch {
      toast.error("Could not add item.");
    }
  }

  function resolveNewDates(): {
    dueDate: string | null;
    pinnedDate: string | null;
  } {
    if (!todayDate) return { dueDate: null, pinnedDate: null };
    if (datePreset === "today") {
      return { dueDate: todayDate, pinnedDate: todayDate };
    }
    if (datePreset === "tomorrow") {
      return { dueDate: addDays(todayDate, 1), pinnedDate: null };
    }
    if (datePreset === "week") {
      return { dueDate: addDays(todayDate, 7), pinnedDate: null };
    }
    if (datePreset === "custom" && customDate) {
      return {
        dueDate: customDate,
        pinnedDate: customDate === todayDate ? todayDate : null,
      };
    }
    return { dueDate: null, pinnedDate: null };
  }

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    const { dueDate, pinnedDate } = resolveNewDates();
    playCompleteTap(sfxEnabled);
    setNewTitle("");

    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          dueDate,
          pinnedDate,
          priority: newPriority,
          goalId: newGoalId || null,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      window.dispatchEvent(new CustomEvent("lifehub:refresh"));
      toast(`Added "${title}"`);
    } catch {
      toast.error("Could not add task.");
      setNewTitle(title);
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
      window.dispatchEvent(new CustomEvent("lifehub:refresh"));
    } catch {
      setTasks((curr) =>
        curr.map((t) => (t.id === taskId ? { ...t, status: prevStatus } : t))
      );
      toast.error("Failed to save task status.");
    }
  }

  function completeTaskAnimated(task: TaskRecord) {
    if (completingIds.includes(task.id) || exitingIds.includes(task.id)) return;

    if (task.status === "done") {
      playUndoClick(sfxEnabled);
      setTasks((curr) =>
        curr.map((t) => (t.id === task.id ? { ...t, status: "open" } : t))
      );
      void persistTaskStatus(task.id, "open", "done");
      toast(`Reopened "${task.title}"`);
      return;
    }

    playCompleteTap(sfxEnabled);
    setCompletingIds((curr) => [...curr, task.id]);

    scheduleTimer(() => {
      setExitingIds((curr) => [...curr, task.id]);
    }, 280);

    scheduleTimer(() => {
      setTasks((curr) =>
        curr.map((t) => (t.id === task.id ? { ...t, status: "done" } : t))
      );
      setCompletingIds((curr) => curr.filter((x) => x !== task.id));
      setExitingIds((curr) => curr.filter((x) => x !== task.id));

      void persistTaskStatus(task.id, "done", "open");

      toast(`"${task.title}" completed`, {
        action: {
          label: "Undo",
          onClick: () => {
            playUndoClick(sfxEnabled);
            setTasks((curr) =>
              curr.map((t) => (t.id === task.id ? { ...t, status: "open" } : t))
            );
            void persistTaskStatus(task.id, "open", "done");
          },
        },
      });
    }, 500);
  }

  async function rescheduleTask(
    task: TaskRecord,
    targetDate: string | null,
    label: string
  ) {
    const prevDue = task.dueDate;
    const prevPinned = task.pinnedDate;
    const nextPinned =
      targetDate && todayDate && targetDate === todayDate ? todayDate : null;

    playUndoClick(sfxEnabled);
    setTasks((curr) =>
      curr.map((t) =>
        t.id === task.id
          ? { ...t, dueDate: targetDate, pinnedDate: nextPinned }
          : t
      )
    );

    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dueDate: targetDate, pinnedDate: nextPinned }),
      });
      if (!res.ok) throw new Error("Failed");
      window.dispatchEvent(new CustomEvent("lifehub:refresh"));
      toast(`Moved "${task.title}" to ${label}`, {
        action: {
          label: "Undo",
          onClick: async () => {
            await fetch(`/api/tasks/${encodeURIComponent(task.id)}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ dueDate: prevDue, pinnedDate: prevPinned }),
            });
            window.dispatchEvent(new CustomEvent("lifehub:refresh"));
          },
        },
      });
    } catch {
      void loadData();
      toast.error("Could not reschedule task.");
    }
  }

  async function saveTaskDetails(taskId: string, patch: UpdateTaskInput) {
    playCompleteTap(sfxEnabled);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error("Failed");
      window.dispatchEvent(new CustomEvent("lifehub:refresh"));
      toast("Task updated");
    } catch {
      toast.error("Could not update task.");
      throw new Error("Save failed");
    }
  }

  async function deleteTask(task: TaskRecord) {
    playUndoClick(sfxEnabled);
    setTasks((curr) => curr.filter((t) => t.id !== task.id));
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed");
      window.dispatchEvent(new CustomEvent("lifehub:refresh"));
      toast(`Deleted "${task.title}"`, {
        action: {
          label: "Undo",
          onClick: async () => {
            playUndoClick(sfxEnabled);
            await fetch(`/api/tasks/${encodeURIComponent(task.id)}/restore`, {
              method: "POST",
            });
            window.dispatchEvent(new CustomEvent("lifehub:refresh"));
          },
        },
      });
    } catch {
      void loadData();
      toast.error("Could not delete task.");
    }
  }

  const filteredTasks = tasks.filter((t) =>
    goalFilter === "all" ? true : t.goalId === goalFilter
  );
  const filteredOpenCount = filteredTasks.filter((t) => t.status === "open").length;

  const horizonEnd = todayDate ? addDays(todayDate, 14) : "";
  const tomorrow = todayDate ? addDays(todayDate, 1) : "";

  const overdueTasks = filteredTasks.filter(
    (t) =>
      t.status === "open" &&
      Boolean(t.dueDate) &&
      Boolean(todayDate) &&
      t.dueDate! < todayDate
  );

  const todayTasks = filteredTasks.filter(
    (t) =>
      t.status === "open" &&
      !overdueTasks.some((o) => o.id === t.id) &&
      (t.dueDate === todayDate || t.pinnedDate === todayDate)
  );

  const next14Tasks = filteredTasks
    .filter(
      (t) =>
        t.status === "open" &&
        Boolean(t.dueDate) &&
        Boolean(todayDate) &&
        t.dueDate! > todayDate &&
        t.dueDate! <= horizonEnd &&
        t.pinnedDate !== todayDate
    )
    .sort((a, b) => (a.dueDate! < b.dueDate! ? -1 : 1));

  // Group next14Tasks by actual date for Things 3 Upcoming clarity
  const upcomingDateGroups: {
    key: string;
    title: string;
    tone?: "amber" | "sage" | "muted";
    entries: TaskRecord[];
  }[] = [];

  for (const t of next14Tasks) {
    const d = t.dueDate!;
    const last = upcomingDateGroups[upcomingDateGroups.length - 1];
    if (last && last.key === `day-${d}`) {
      last.entries.push(t);
    } else {
      upcomingDateGroups.push({
        key: `day-${d}`,
        title:
          d === tomorrow
            ? `Tomorrow · ${formatFriendlyDate(d)}`
            : formatFriendlyDate(d),
        entries: [t],
      });
    }
  }

  const laterOrSomedayTasks = filteredTasks.filter(
    (t) =>
      t.status === "open" &&
      !overdueTasks.some((o) => o.id === t.id) &&
      !todayTasks.some((o) => o.id === t.id) &&
      !next14Tasks.some((o) => o.id === t.id)
  );

  const completedTasks = filteredTasks.filter((t) => t.status === "done");

  const sections: {
    key: string;
    title: string;
    tone?: "amber" | "sage" | "muted";
    entries: TaskRecord[];
  }[] =
    viewTab === "completed"
      ? [{ key: "done", title: "Completed", tone: "muted", entries: completedTasks }]
      : viewTab === "all"
        ? [
            {
              key: "overdue",
              title: "Overdue",
              tone: "amber",
              entries: overdueTasks,
            },
            { key: "today", title: "Today", tone: "sage", entries: todayTasks },
            ...upcomingDateGroups,
            {
              key: "someday",
              title: "Later & Someday",
              tone: "muted",
              entries: laterOrSomedayTasks,
            },
          ]
        : [
            {
              key: "overdue",
              title: "Overdue",
              tone: "amber",
              entries: overdueTasks,
            },
            { key: "today", title: "Today", tone: "sage", entries: todayTasks },
            ...upcomingDateGroups,
          ];

  const selectedTask = selectedTaskId
    ? tasks.find((t) => t.id === selectedTaskId) ?? null
    : null;

  const captureExpanded = captureFocused || newTitle.trim().length > 0;

  return (
    <AppShell
      goals={goals}
      recoveryMode={recoveryMode}
      onToggleRecovery={() => {
        const nextPaused = recoveryMode ? null : todayDate || "paused";
        playUndoClick(sfxEnabled);
        void updateSettingsPatch({ pausedUntil: nextPaused });
      }}
      sfxEnabled={sfxEnabled}
      onToggleSfx={() => {
        const next = !sfxEnabled;
        if (next) playCompleteTap(true);
        void updateSettingsPatch({ sfxEnabled: next });
      }}
      openTaskCount={openTasks.length}
      onQuickAdd={() => setQuickAddOpen(true)}
      commandBarDisabled={quickAddOpen || Boolean(selectedTask)}
    >
      <QuickAddSheet
        open={quickAddOpen}
        onOpenChange={setQuickAddOpen}
        goals={goals}
        onAdd={(payload) => void handleQuickAddSheet(payload)}
      />

      <TaskDetailSheet
        task={selectedTask}
        goals={goals}
        todayDate={todayDate}
        onClose={() => setSelectedTaskId(null)}
        onSave={saveTaskDetails}
        onDelete={deleteTask}
      />

      <div className="mx-auto max-w-[860px] px-5 pt-6 md:px-12 md:pt-8">
        {/* Editorial Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline/70 pb-5">
          <div>
            <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.03em] text-ink">
              Tasks &amp; Upcoming
            </h1>
            <p className="mt-0.5 text-[13px] text-ink-muted">
              {filteredOpenCount} open · {overdueTasks.length} overdue · 14-day horizon
            </p>
          </div>

          <div className="flex items-center gap-0.5 rounded-[10px] bg-subtle p-[3px]">
            {(
              [
                { key: "upcoming", label: "Upcoming 14d" },
                { key: "all", label: "All open" },
                { key: "completed", label: "Completed" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setViewTab(tab.key)}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium spring-transition",
                  viewTab === tab.key
                    ? "bg-surface text-ink shadow-xs"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </header>

        {/* Quiet Focus-Expanding Capture Surface */}
        <form
          ref={captureRef}
          onSubmit={(e) => void handleCreateTask(e)}
          className={cn(
            "mt-5 rounded-xl border px-3.5 py-2.5 spring-transition",
            captureExpanded
              ? "border-sage/40 bg-surface"
              : "border-hairline/70 bg-surface/50 hover:bg-surface/80"
          )}
        >
          <div className="flex items-center gap-2.5">
            <Plus className="h-4 w-4 shrink-0 text-ink-muted" />
            <input
              type="text"
              value={newTitle}
              onFocus={() => setCaptureFocused(true)}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Capture an upcoming task, deadline, or thought…"
              className="w-full bg-transparent text-sm text-ink placeholder:text-ink-muted outline-none"
            />
            {newTitle.trim() ? (
              <button
                type="submit"
                className="shrink-0 rounded-lg bg-sage px-3 py-1 text-xs font-medium text-sage-ink spring-transition hover:opacity-90"
              >
                Add
              </button>
            ) : null}
          </div>

          <div
            className="accordion-grid"
            data-open={captureExpanded ? "true" : "false"}
          >
            <div>
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-hairline/55 pt-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { key: "today", label: "Today" },
                      { key: "tomorrow", label: "Tomorrow" },
                      { key: "week", label: "+7d" },
                      { key: "someday", label: "Someday" },
                    ] as const
                  ).map((preset) => (
                    <button
                      key={preset.key}
                      type="button"
                      onClick={() => setDatePreset(preset.key)}
                      className={cn(
                        "rounded-full border px-2.5 py-0.5 text-xs spring-transition",
                        datePreset === preset.key
                          ? "border-sage bg-sage-soft font-medium text-sage"
                          : "border-hairline bg-canvas text-ink-secondary hover:text-ink"
                      )}
                    >
                      {preset.label}
                    </button>
                  ))}

                  <label className="relative inline-flex cursor-pointer items-center gap-1 rounded-full border border-hairline bg-canvas px-2.5 py-0.5 text-xs text-ink-secondary hover:text-ink">
                    <CalendarClock className="h-3 w-3" />
                    <span className="font-mono text-[11px]">
                      {datePreset === "custom" && customDate
                        ? formatFriendlyDate(customDate)
                        : "Pick date"}
                    </span>
                    <input
                      type="date"
                      value={datePreset === "custom" ? customDate : ""}
                      onChange={(e) => {
                        setCustomDate(e.target.value);
                        setDatePreset(e.target.value ? "custom" : "someday");
                      }}
                      aria-label="Custom due date"
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setNewPriority((p) => (p === "high" ? "normal" : "high"))
                    }
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs spring-transition",
                      newPriority === "high"
                        ? "border-amber/40 bg-amber-soft font-medium text-amber"
                        : "border-hairline bg-canvas text-ink-secondary hover:text-ink"
                    )}
                  >
                    <Flag className="h-3 w-3" />
                    <span>{newPriority === "high" ? "Priority" : "Normal"}</span>
                  </button>

                  {goals
                    .filter((g) => g.status !== "archived")
                    .map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() =>
                          setNewGoalId((curr) => (curr === g.id ? "" : g.id))
                        }
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs spring-transition",
                          newGoalId === g.id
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
            </div>
          </div>
        </form>

        {/* Goal Filter Chips */}
        {goals.length > 0 ? (
          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setGoalFilter("all")}
              className={cn(
                "rounded-full border px-2.5 py-1 text-xs spring-transition",
                goalFilter === "all"
                  ? "border-sage bg-sage-soft font-medium text-sage"
                  : "border-hairline bg-surface/60 text-ink-secondary hover:text-ink"
              )}
            >
              All goals
            </button>
            {goals
              .filter((g) => g.status !== "archived")
              .map((goal) => (
                <button
                  key={goal.id}
                  type="button"
                  onClick={() =>
                    setGoalFilter((curr) =>
                      curr === goal.id ? "all" : goal.id
                    )
                  }
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs spring-transition",
                    goalFilter === goal.id
                      ? "border-sage bg-sage-soft font-medium text-sage"
                      : "border-hairline bg-surface/60 text-ink-secondary hover:text-ink"
                  )}
                >
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      GOAL_DOT[goal.colorToken]
                    )}
                  />
                  <span>{goal.title}</span>
                </button>
              ))}
          </div>
        ) : null}

        {/* Containerless Chronological Sections */}
        <div className="mt-6 flex flex-col gap-6">
          {loading ? (
            <div className="flex flex-col gap-2.5">
              <div className="h-12 animate-pulse rounded-[10px] bg-subtle" />
              <div className="h-12 animate-pulse rounded-[10px] bg-subtle" />
            </div>
          ) : null}

          {!loading && sections.every((s) => s.entries.length === 0) ? (
            <div className="rounded-xl border border-hairline/70 bg-surface/50 px-5 py-8 text-center">
              <p className="text-sm font-medium text-ink">
                {viewTab === "completed"
                  ? "No completed tasks yet"
                  : "Nothing upcoming in this view"}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Capture anything above or press ⌘K from anywhere.
              </p>
            </div>
          ) : null}

          {sections.map((section) => {
            if (section.entries.length === 0) return null;
            return (
              <section key={section.key} className="flex flex-col gap-1">
                <div className="flex items-center justify-between pb-1">
                  <h2
                    className={cn(
                      "text-[13px] font-medium",
                      section.tone === "amber"
                        ? "text-amber"
                        : section.tone === "sage"
                          ? "text-sage"
                          : "text-ink-muted"
                    )}
                  >
                    {section.title}
                  </h2>
                  <span className="font-mono text-xs tabular-nums text-ink-muted">
                    {section.entries.length}
                  </span>
                </div>

                {section.entries.map((task, idx) => {
                  const isCompleting = completingIds.includes(task.id);
                  const isExiting = exitingIds.includes(task.id);
                  const checkedVisual = task.status === "done" || isCompleting;
                  const linkedGoal = task.goalId
                    ? goalMap.get(task.goalId)
                    : undefined;
                  const isOverdue = section.key === "overdue";
                  const isPinnedToday =
                    Boolean(todayDate) && task.pinnedDate === todayDate;

                  return (
                    <div
                      key={task.id}
                      className={cn(isExiting && "animate-row-exit")}
                    >
                      <div
                        onClick={() => setSelectedTaskId(task.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedTaskId(task.id);
                          }
                        }}
                        className="group flex cursor-pointer flex-col gap-2 rounded-[10px] px-2 py-2.5 spring-transition hover:bg-surface/75 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <AnimatedCheckCircle
                            checked={checkedVisual}
                            square
                            label={
                              task.status === "done"
                                ? `Reopen ${task.title}`
                                : `Complete ${task.title}`
                            }
                            onClick={() => completeTaskAnimated(task)}
                          />

                          <div className="min-w-0">
                            <p
                              className={cn(
                                "truncate text-sm font-medium spring-transition",
                                checkedVisual
                                  ? "text-ink-muted line-through"
                                  : "text-ink"
                              )}
                            >
                              {task.title}
                            </p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                              {task.dueDate ? (
                                <span
                                  className={cn(
                                    "font-mono",
                                    isOverdue && "text-amber"
                                  )}
                                >
                                  {isOverdue
                                    ? `Due ${formatFriendlyDate(task.dueDate)}`
                                    : task.dueTime ?? formatFriendlyDate(task.dueDate)}
                                  {isOverdue && task.dueTime
                                    ? ` · ${task.dueTime}`
                                    : ""}
                                </span>
                              ) : (
                                <span>Someday</span>
                              )}

                              {task.priority === "high" ? (
                                <span className="rounded bg-amber-soft px-1.5 py-0.5 text-[11px] font-medium text-amber">
                                  Priority
                                </span>
                              ) : null}

                              {linkedGoal ? (
                                <span className="inline-flex items-center gap-1 text-ink-secondary">
                                  <span
                                    className={cn(
                                      "h-1.5 w-1.5 rounded-full",
                                      GOAL_DOT[linkedGoal.colorToken]
                                    )}
                                  />
                                  {linkedGoal.title}
                                </span>
                              ) : null}

                              {isPinnedToday && !isOverdue && task.dueDate !== todayDate ? (
                                <span className="inline-flex items-center gap-1 text-sage">
                                  <Pin className="h-2.5 w-2.5" />
                                  Today
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        {/* Calm 1-Tap Reschedule Pills + Details Chevron */}
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="flex shrink-0 items-center justify-end gap-1.5 pl-7 sm:pl-0"
                        >
                          {task.status === "open" && todayDate ? (
                            <div
                              className={cn(
                                "flex items-center gap-1 spring-transition",
                                isOverdue
                                  ? "opacity-100"
                                  : "md:opacity-0 md:group-hover:opacity-100"
                              )}
                            >
                              {task.dueDate !== todayDate ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void rescheduleTask(
                                      task,
                                      todayDate,
                                      "Today"
                                    )
                                  }
                                  className={cn(
                                    "rounded-md px-2 py-1 text-xs font-medium spring-transition",
                                    isOverdue
                                      ? "bg-amber-soft text-amber hover:opacity-90"
                                      : "border border-hairline bg-canvas text-ink-secondary hover:border-sage hover:text-sage"
                                  )}
                                >
                                  Today
                                </button>
                              ) : null}
                              {task.dueDate !== tomorrow ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void rescheduleTask(
                                      task,
                                      tomorrow,
                                      "Tomorrow"
                                    )
                                  }
                                  className="rounded-md border border-hairline bg-canvas px-2 py-1 text-xs font-medium text-ink-secondary spring-transition hover:border-sage hover:text-sage"
                                >
                                  Tomorrow
                                </button>
                              ) : null}
                            </div>
                          ) : null}

                          <ChevronRight className="h-3.5 w-3.5 text-ink-muted opacity-50 spring-transition group-hover:translate-x-0.5 group-hover:opacity-100" />
                        </div>
                      </div>

                      {idx < section.entries.length - 1 ? (
                        <div className="h-px w-full bg-hairline/55" />
                      ) : null}
                    </div>
                  );
                })}
              </section>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}
