"use client";

import { useEffect, useState } from "react";
import { Flag, Pin, Trash2, X } from "lucide-react";
import { Drawer } from "vaul";
import { cn } from "@/lib/cn";
import { addDays, formatFriendlyDate } from "@/lib/habit-engine";
import { useBackLayer } from "@/lib/hooks/use-back-layer";
import type {
  GoalColorToken,
  GoalRecord,
  TaskRecord,
  UpdateTaskInput,
} from "@/lib/repo/types";

const GOAL_DOT: Record<GoalColorToken, string> = {
  sage: "bg-sage",
  slate: "bg-slate-accent",
  amber: "bg-amber",
};

interface TaskDetailSheetProps {
  task: TaskRecord | null;
  goals: GoalRecord[];
  todayDate: string;
  onClose: () => void;
  onSave: (taskId: string, patch: UpdateTaskInput) => Promise<void>;
  onDelete: (task: TaskRecord) => Promise<void>;
}

function TaskDetailForm({
  task,
  goals,
  todayDate,
  onClose,
  onSave,
  onDelete,
}: {
  task: TaskRecord;
  goals: GoalRecord[];
  todayDate: string;
  onClose: () => void;
  onSave: (taskId: string, patch: UpdateTaskInput) => Promise<void>;
  onDelete: (task: TaskRecord) => Promise<void>;
}) {
  const [title, setTitle] = useState(task.title);
  const [dueDate, setDueDate] = useState(task.dueDate ?? "");
  const [dueTime, setDueTime] = useState(task.dueTime ?? "");
  const [priority, setPriority] = useState<"normal" | "high">(task.priority);
  const [goalId, setGoalId] = useState(task.goalId ?? "");
  const [pinnedToday, setPinnedToday] = useState(
    Boolean(todayDate && task.pinnedDate === todayDate)
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTitle(task.title);
    setDueDate(task.dueDate ?? "");
    setDueTime(task.dueTime ?? "");
    setPriority(task.priority);
    setGoalId(task.goalId ?? "");
    setPinnedToday(Boolean(todayDate && task.pinnedDate === todayDate));
  }, [task, todayDate]);

  const tomorrow = todayDate ? addDays(todayDate, 1) : "";
  const plus7 = todayDate ? addDays(todayDate, 7) : "";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      await onSave(task.id, {
        title: trimmed,
        dueDate: dueDate || null,
        dueTime: dueTime || null,
        pinnedDate: pinnedToday && todayDate ? todayDate : null,
        priority,
        goalId: goalId || null,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-[15px] font-semibold tracking-tight text-ink">
            Task details
          </h2>
          <p className="text-xs text-ink-muted">
            {dueDate ? `Due ${formatFriendlyDate(dueDate)}` : "Someday / undated"}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close task details"
          className="rounded-lg p-1.5 text-ink-muted hover:bg-subtle hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <input
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Task title"
        className="w-full rounded-[10px] border border-hairline bg-subtle px-3.5 py-2.5 text-sm font-medium text-ink outline-none focus:border-sage"
      />

      {/* Quick Schedule Pills + Custom Date */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-medium text-ink-muted">Schedule</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {todayDate ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setDueDate(todayDate);
                  setPinnedToday(true);
                }}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-xs font-medium spring-transition",
                  dueDate === todayDate
                    ? "border-sage bg-sage-soft text-sage"
                    : "border-hairline bg-canvas text-ink-secondary hover:text-ink"
                )}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => {
                  setDueDate(tomorrow);
                  setPinnedToday(false);
                }}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-xs font-medium spring-transition",
                  dueDate === tomorrow
                    ? "border-sage bg-sage-soft text-sage"
                    : "border-hairline bg-canvas text-ink-secondary hover:text-ink"
                )}
              >
                Tomorrow
              </button>
              <button
                type="button"
                onClick={() => {
                  setDueDate(plus7);
                  setPinnedToday(false);
                }}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-xs font-medium spring-transition",
                  dueDate === plus7
                    ? "border-sage bg-sage-soft text-sage"
                    : "border-hairline bg-canvas text-ink-secondary hover:text-ink"
                )}
              >
                +7 days
              </button>
            </>
          ) : null}
          <button
            type="button"
            onClick={() => {
              setDueDate("");
              setPinnedToday(false);
            }}
            className={cn(
              "rounded-lg border px-2.5 py-1 text-xs font-medium spring-transition",
              dueDate === ""
                ? "border-sage bg-sage-soft text-sage"
                : "border-hairline bg-canvas text-ink-secondary hover:text-ink"
            )}
          >
            Someday
          </button>

          <input
            type="date"
            value={dueDate}
            onChange={(e) => {
              const next = e.target.value;
              setDueDate(next);
              if (todayDate && next !== todayDate && pinnedToday) {
                setPinnedToday(false);
              }
            }}
            aria-label="Custom due date"
            className="rounded-lg border border-hairline bg-subtle px-2 py-1 font-mono text-xs text-ink-secondary outline-none focus:border-sage"
          />
        </div>
      </div>

      {/* Time, Priority & Pin row */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-hairline bg-subtle/50 px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="text-xs text-ink-secondary">Time</span>
          <input
            type="time"
            value={dueTime}
            onChange={(e) => setDueTime(e.target.value)}
            aria-label="Due time"
            className="rounded-md border border-hairline bg-surface px-2 py-0.5 font-mono text-xs text-ink outline-none focus:border-sage"
          />
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              setPriority((p) => (p === "high" ? "normal" : "high"))
            }
            className={cn(
              "inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs spring-transition",
              priority === "high"
                ? "border-amber/40 bg-amber-soft font-medium text-amber"
                : "border-hairline bg-surface text-ink-secondary hover:text-ink"
            )}
          >
            <Flag className="h-3 w-3" />
            <span>{priority === "high" ? "Priority" : "Normal"}</span>
          </button>

          {todayDate ? (
            <button
              type="button"
              onClick={() => setPinnedToday((p) => !p)}
              className={cn(
                "inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs spring-transition",
                pinnedToday
                  ? "border-sage bg-sage-soft font-medium text-sage"
                  : "border-hairline bg-surface text-ink-secondary hover:text-ink"
              )}
            >
              <Pin className="h-3 w-3" />
              <span>{pinnedToday ? "Pinned Today" : "Pin Today"}</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Goal Pills */}
      {goals.length > 0 ? (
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
      ) : null}

      <div className="flex items-center justify-between border-t border-hairline/70 pt-3">
        <button
          type="button"
          onClick={() => {
            void onDelete(task);
            onClose();
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-canvas px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:text-amber"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>Delete</span>
        </button>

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

export function TaskDetailSheet({
  task,
  goals,
  todayDate,
  onClose,
  onSave,
  onDelete,
}: TaskDetailSheetProps) {
  const open = Boolean(task);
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
    if (!task) return null;
    return (
      <div
        className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label="Task details"
      >
        <div
          className="animate-sheet-in w-full max-w-[440px] rounded-2xl border border-hairline bg-surface p-5 shadow-xl"
          onClick={(e) => e.stopPropagation()}
        >
          <TaskDetailForm
            task={task}
            goals={goals}
            todayDate={todayDate}
            onClose={onClose}
            onSave={onSave}
            onDelete={onDelete}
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
        <Drawer.Content className="fixed inset-x-0 bottom-0 z-50 rounded-t-2xl border-t border-hairline bg-surface px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] outline-none">
          <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-hairline" />
          <Drawer.Title className="sr-only">Task details</Drawer.Title>
          {task ? (
            <TaskDetailForm
              task={task}
              goals={goals}
              todayDate={todayDate}
              onClose={onClose}
              onSave={onSave}
              onDelete={onDelete}
            />
          ) : null}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
