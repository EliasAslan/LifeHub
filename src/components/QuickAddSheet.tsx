"use client";

import { useEffect, useRef, useState } from "react";
import { Drawer } from "vaul";
import { X } from "lucide-react";
import { HabitGlyph, type HabitIconKind } from "@/components/BrandVisuals";
import { cn } from "@/lib/cn";
import { useBackLayer } from "@/lib/hooks/use-back-layer";
import { getLogicalDate } from "@/lib/logical-day";
import { parseQuickInput } from "@/lib/nlp-parser";
import type { GoalRecord } from "@/lib/repo/types";

export interface QuickAddPayload {
  kind: "habit" | "task";
  title: string;
  icon: HabitIconKind;
  timeOfDay: "morning" | "afternoon" | "evening" | "anytime";
  mode: "fixed" | "reschedulable" | "weekly_quota";
  reminderTime?: string | null;
  weeklyTarget?: number;
  priority?: "normal" | "high";
  goalId?: string | null;
  dueDate?: string | null;
  dueTime?: string | null;
  durationMinutes?: number;
}

const ICONS: { kind: HabitIconKind; label: string }[] = [
  { kind: "sunrise", label: "Morning" },
  { kind: "stretch", label: "Movement" },
  { kind: "dumbbell", label: "Training" },
  { kind: "book", label: "Reading" },
  { kind: "keyboard", label: "Practice" },
  { kind: "study", label: "Study" },
  { kind: "health", label: "Health" },
];

const TIMES: { key: QuickAddPayload["timeOfDay"]; label: string }[] = [
  { key: "morning", label: "Morning" },
  { key: "afternoon", label: "Afternoon" },
  { key: "evening", label: "Evening" },
  { key: "anytime", label: "Anytime" },
];

const MODES: { key: QuickAddPayload["mode"]; label: string }[] = [
  { key: "fixed", label: "Fixed" },
  { key: "reschedulable", label: "Reschedulable" },
  { key: "weekly_quota", label: "Weekly quota" },
];

const STARTERS: {
  title: string;
  icon: HabitIconKind;
  timeOfDay: QuickAddPayload["timeOfDay"];
  mode: QuickAddPayload["mode"];
}[] = [
  { title: "Stretch 10m", icon: "stretch", timeOfDay: "morning", mode: "fixed" },
  { title: "Read 20m", icon: "book", timeOfDay: "evening", mode: "reschedulable" },
  { title: "Walk 30m", icon: "health", timeOfDay: "afternoon", mode: "weekly_quota" },
];

function QuickAddForm({
  onSubmit,
  onClose,
  goals,
  initialTime,
}: {
  onSubmit: (payload: QuickAddPayload) => void;
  onClose: () => void;
  goals: GoalRecord[];
  initialTime?: string | null;
}) {
  const [kind, setKind] = useState<"habit" | "task">("habit");
  const [title, setTitle] = useState("");
  const [icon, setIcon] = useState<HabitIconKind>("stretch");
  const [timeOfDay, setTimeOfDay] =
    useState<QuickAddPayload["timeOfDay"]>("afternoon");
  const [mode, setMode] = useState<QuickAddPayload["mode"]>(
    initialTime ? "fixed" : "reschedulable"
  );
  const [reminderTime, setReminderTime] = useState(initialTime || "08:00");
  const [weeklyTarget, setWeeklyTarget] = useState(3);
  const [priority, setPriority] = useState<"normal" | "high">("normal");
  const [goalId, setGoalId] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const todayDate = getLogicalDate(new Date(), 4);
  const parsed = parseQuickInput(title, todayDate);

  useEffect(() => {
    if (initialTime) {
      setReminderTime(initialTime);
      setMode("fixed");
    }
  }, [initialTime]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(id);
  }, []);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = parsed.cleanTitle || title.trim();
    if (!trimmed) return;
    const resolvedTime = parsed.time ?? (initialTime || null);
    const resolvedMode = resolvedTime && mode === "reschedulable" ? "fixed" : mode;
    onSubmit({
      kind,
      title: trimmed,
      icon,
      timeOfDay,
      mode: resolvedMode,
      reminderTime:
        resolvedMode === "fixed" ? resolvedTime ?? reminderTime : resolvedTime,
      weeklyTarget: resolvedMode === "weekly_quota" ? weeklyTarget : undefined,
      priority:
        kind === "task"
          ? parsed.priority === "high"
            ? "high"
            : priority
          : undefined,
      goalId: goalId || null,
      dueDate: parsed.date ?? undefined,
      dueTime: resolvedTime ?? undefined,
      durationMinutes: parsed.durationMinutes ?? undefined,
    });
    setTitle("");
    onClose();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div className="inline-flex rounded-[10px] bg-subtle p-[3px]">
          {(["habit", "task"] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setKind(item)}
              className={cn(
                "rounded-md px-3 py-1 text-[13px] font-medium capitalize spring-transition",
                kind === item
                  ? "bg-surface text-ink"
                  : "text-ink-muted hover:text-ink"
              )}
            >
              {item}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close quick add"
          className="rounded-md p-1.5 text-ink-muted spring-transition hover:bg-subtle hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Input */}
      <div className="flex items-center gap-3">
        {kind === "habit" ? (
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-hairline bg-subtle">
            <HabitGlyph icon={icon} tone="sage" />
          </span>
        ) : null}
        <input
          ref={inputRef}
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={
            kind === "habit"
              ? "What habit do you want to invite in?"
              : "What needs your focus today?"
          }
          className="w-full rounded-[10px] border border-hairline bg-subtle px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted outline-none spring-transition focus:border-sage"
        />
      </div>

      {/* Live Inline NLP Token Pills */}
      {parsed.tokens.length > 0 || initialTime ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {initialTime && !parsed.time ? (
            <span className="rounded-full bg-slate-soft px-2.5 py-0.5 font-mono text-[11px] font-medium text-slate-accent">
              Slotting at {initialTime}
            </span>
          ) : null}
          {parsed.tokens.map((tok, i) => (
            <span
              key={`${tok.kind}-${i}`}
              className={cn(
                "rounded-full px-2.5 py-0.5 text-[11px] font-medium",
                tok.kind === "priority"
                  ? "bg-amber-soft text-amber"
                  : tok.kind === "time"
                    ? "bg-slate-soft font-mono text-slate-accent"
                    : "bg-sage-soft text-sage"
              )}
            >
              {tok.label}
            </span>
          ))}
        </div>
      ) : null}

      {/* Quiet 1-Tap Habit Starters when empty */}
      {kind === "habit" && !title.trim() ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {STARTERS.map((s) => (
            <button
              key={s.title}
              type="button"
              onClick={() => {
                setTitle(s.title);
                setIcon(s.icon);
                setTimeOfDay(s.timeOfDay);
                setMode(s.mode);
              }}
              className="rounded-md border border-hairline bg-subtle/60 px-2.5 py-1 text-xs text-ink-secondary spring-transition hover:border-sage hover:text-ink"
            >
              + {s.title}
            </button>
          ))}
        </div>
      ) : null}

      {kind === "habit" ? (
        <>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-ink-muted">Icon</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {ICONS.map((ic) => {
                const active = icon === ic.kind;
                return (
                  <button
                    key={ic.kind}
                    type="button"
                    onClick={() => setIcon(ic.kind)}
                    aria-label={ic.label}
                    title={ic.label}
                    className={cn(
                      "flex h-8 w-8 items-center justify-center rounded-[10px] border spring-transition",
                      active
                        ? "border-sage bg-sage-soft"
                        : "border-transparent bg-subtle hover:border-hairline"
                    )}
                  >
                    <HabitGlyph
                      icon={ic.kind}
                      tone={active ? "sage" : "muted"}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-ink-muted">
              Time of day
            </span>
            <div className="flex flex-wrap gap-1.5">
              {TIMES.map((t) => {
                const active = timeOfDay === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setTimeOfDay(t.key)}
                    className={cn(
                      "rounded-md border px-2.5 py-1 text-xs font-medium spring-transition",
                      active
                        ? "border-sage bg-sage-soft text-sage"
                        : "border-transparent bg-subtle text-ink-secondary hover:border-hairline"
                    )}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-ink-muted">
              Scheduling rule
            </span>
            <div className="flex flex-wrap gap-1.5">
              {MODES.map((m) => {
                const active = mode === m.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setMode(m.key)}
                    className={cn(
                      "rounded-md border px-2.5 py-1 text-xs font-medium spring-transition",
                      active
                        ? "border-sage bg-sage-soft text-sage"
                        : "border-transparent bg-subtle text-ink-secondary hover:border-hairline"
                    )}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          {mode === "fixed" ? (
            <div className="flex items-center justify-between rounded-[10px] border border-hairline bg-subtle/50 px-3 py-2">
              <span className="text-xs font-medium text-ink-secondary">
                Reminder time
              </span>
              <input
                type="time"
                value={reminderTime}
                onChange={(e) => setReminderTime(e.target.value)}
                className="rounded-md border border-hairline bg-surface px-2 py-1 font-mono text-xs text-ink outline-none focus:border-sage"
              />
            </div>
          ) : null}

          {mode === "weekly_quota" ? (
            <div className="flex items-center justify-between rounded-[10px] border border-hairline bg-subtle/50 px-3 py-2">
              <span className="text-xs font-medium text-ink-secondary">
                Weekly target
              </span>
              <div className="flex items-center gap-1">
                {[2, 3, 4, 5, 6].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setWeeklyTarget(n)}
                    className={cn(
                      "rounded-md border px-2 py-0.5 font-mono text-xs font-medium spring-transition",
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
          ) : null}
        </>
      ) : (
        <div className="flex items-center justify-between rounded-[10px] border border-hairline bg-subtle/50 px-3 py-2">
          <span className="text-xs font-medium text-ink-secondary">
            Priority
          </span>
          <div className="flex items-center gap-1.5">
            {(["normal", "high"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPriority(p)}
                className={cn(
                  "rounded-md border px-2.5 py-0.5 text-xs font-medium capitalize spring-transition",
                  priority === p
                    ? "border-sage bg-sage-soft text-sage"
                    : "border-transparent bg-surface text-ink-secondary"
                )}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
      )}

      {goals.length > 0 ? (
        <div className="flex items-center justify-between rounded-[10px] border border-hairline bg-subtle/50 px-3 py-2">
          <span className="text-xs font-medium text-ink-secondary">Goal</span>
          <select
            value={goalId}
            onChange={(e) => setGoalId(e.target.value)}
            aria-label="Link to goal"
            className="rounded-md border border-hairline bg-surface px-2.5 py-1 text-xs text-ink outline-none focus:border-sage"
          >
            <option value="">Personal (No goal)</option>
            {goals
              .filter((g) => g.status !== "archived")
              .map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
          </select>
        </div>
      ) : null}

      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onClose}
          className="rounded-[10px] px-3.5 py-2 text-[13px] font-medium text-ink-muted spring-transition hover:bg-subtle hover:text-ink"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={!title.trim()}
          className="rounded-[10px] bg-sage px-4 py-2 text-[13px] font-medium text-sage-ink spring-transition hover:opacity-90 disabled:opacity-45"
        >
          {kind === "habit" ? "Add habit" : "Add task"}
        </button>
      </div>
    </form>
  );
}

export function QuickAddSheet({
  open,
  onOpenChange,
  onAdd,
  goals: goalsProp,
  initialTime = null,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdd: (payload: QuickAddPayload) => void;
  goals?: GoalRecord[];
  initialTime?: string | null;
}) {
  const [isDesktop, setIsDesktop] = useState(false);
  const [fetchedGoals, setFetchedGoals] = useState<GoalRecord[]>([]);

  useBackLayer(open, () => onOpenChange(false));

  useEffect(() => {
    if (goalsProp || !open) return;
    let active = true;
    void fetch("/api/goals", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { goals?: GoalRecord[] } | null) => {
        if (active && Array.isArray(json?.goals)) {
          setFetchedGoals(json.goals);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [goalsProp, open]);

  const goals = goalsProp ?? fetchedGoals;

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
      if (e.key === "Escape") onOpenChange(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, isDesktop, onOpenChange]);

  if (isDesktop) {
    if (!open) return null;
    return (
      <div
        className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
        onClick={() => onOpenChange(false)}
        role="dialog"
        aria-modal="true"
        aria-label="Quick add"
      >
        <div
          className="animate-sheet-in w-full max-w-[440px] rounded-2xl border border-hairline bg-surface p-5 shadow-xl"
          onClick={(e) => e.stopPropagation()}
        >
          <QuickAddForm
            goals={goals}
            initialTime={initialTime}
            onSubmit={onAdd}
            onClose={() => onOpenChange(false)}
          />
        </div>
      </div>
    );
  }

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} shouldScaleBackground>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/50" />
        <Drawer.Content className="fixed inset-x-0 bottom-0 z-50 rounded-t-2xl border-t border-hairline bg-surface px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] outline-none">
          <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-hairline" />
          <Drawer.Title className="sr-only">Quick add</Drawer.Title>
          <QuickAddForm
            goals={goals}
            initialTime={initialTime}
            onSubmit={onAdd}
            onClose={() => onOpenChange(false)}
          />
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
