"use client";

import { useEffect, useRef, useState } from "react";
import { Drawer } from "vaul";
import { ArrowRight, Check, Moon, SkipForward, Sparkles, X } from "lucide-react";
import { HabitGlyph, type HabitIconKind } from "@/components/BrandVisuals";
import { cn } from "@/lib/cn";
import { addDays, formatFriendlyDate } from "@/lib/habit-engine";
import { useBackLayer } from "@/lib/hooks/use-back-layer";
import type { TodayHabitItem } from "@/lib/repo/types";
import { playClearChime, playCompleteTap, playUndoClick } from "@/lib/sfx";

interface EndOfDaySheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: TodayHabitItem[];
  todayDate: string;
  sfxEnabled: boolean;
  onResolve: (
    habitId: string,
    logicalDate: string,
    status: "completed" | "skipped"
  ) => Promise<void>;
  onMoveToTomorrow: (
    habitId: string,
    fromDate: string,
    toDate: string
  ) => Promise<void>;
}

function getHabitIcon(item: TodayHabitItem): HabitIconKind {
  return (item.habit.scheduleRuleJson?.icon as HabitIconKind) || "stretch";
}

function getRecommendedTargetDate(
  item: TodayHabitItem,
  todayDate: string
): string {
  const hint = item.schedulingHint;
  if (
    hint &&
    (hint.status === "rest_day" || hint.status === "quota_met") &&
    hint.nextValidDate &&
    hint.nextValidDate > todayDate
  ) {
    return hint.nextValidDate;
  }
  return addDays(todayDate, 1);
}

export function EndOfDaySheet({
  open,
  onOpenChange,
  items,
  todayDate,
  sfxEnabled,
  onResolve,
  onMoveToTomorrow,
}: EndOfDaySheetProps) {
  const prevCountRef = useRef<number>(items.length);

  // Sort unconfirmed items ahead of still-open items
  const queue = [...items].sort((a, b) => {
    if (a.occurrence.status === "unconfirmed" && b.occurrence.status !== "unconfirmed") {
      return -1;
    }
    if (a.occurrence.status !== "unconfirmed" && b.occurrence.status === "unconfirmed") {
      return 1;
    }
    return 0;
  });

  const current = queue[0];

  useEffect(() => {
    if (open && prevCountRef.current > 0 && queue.length === 0) {
      playClearChime(sfxEnabled);
    }
    prevCountRef.current = queue.length;
  }, [open, queue.length, sfxEnabled]);

  useEffect(() => {
    if (!open || !current) return;

    function onKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (isInput) return;

      if (e.key === "Escape") {
        onOpenChange(false);
        return;
      }

      if (e.key === "1") {
        e.preventDefault();
        playCompleteTap(sfxEnabled);
        void onResolve(
          current.habit.id,
          current.occurrence.logicalDate,
          "completed"
        );
      } else if (e.key === "2") {
        e.preventDefault();
        playUndoClick(sfxEnabled);
        void onResolve(
          current.habit.id,
          current.occurrence.logicalDate,
          "skipped"
        );
      } else if (e.key === "3") {
        e.preventDefault();
        playUndoClick(sfxEnabled);
        const targetDate = getRecommendedTargetDate(current, todayDate);
        void onMoveToTomorrow(
          current.habit.id,
          current.occurrence.logicalDate,
          targetDate
        );
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, current, todayDate, sfxEnabled, onResolve, onMoveToTomorrow, onOpenChange]);

  const [isDesktop, setIsDesktop] = useState(false);

  useBackLayer(open, () => onOpenChange(false));

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-amber-soft text-amber">
            <Moon className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-[15px] font-semibold tracking-tight text-ink">
              End-of-Day Check-In
            </h2>
            <p className="text-xs text-ink-muted">
              Calm 30-second wrap-up — nothing untouched is marked failed.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          aria-label="Close check-in"
          className="rounded-lg p-1.5 text-ink-muted hover:bg-subtle hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-5 flex max-h-[65vh] flex-col gap-3 overflow-y-auto">
        {queue.length === 0 ? (
          <div className="flex flex-col items-center gap-2.5 rounded-xl border border-hairline bg-subtle/60 px-5 py-7 text-center">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-sage-soft text-sage">
              <Sparkles className="h-5 w-5" />
            </span>
            <p className="text-sm font-medium text-ink">Evening settled</p>
            <p className="max-w-xs text-xs text-ink-secondary">
              Everything on today&apos;s slate has a clear answer. Rest well and
              pick up fresh tomorrow.
            </p>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="mt-2 rounded-[10px] bg-sage px-4 py-2 text-xs font-medium text-sage-ink spring-transition hover:opacity-90"
            >
              Done
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between text-xs text-ink-muted">
              <span>{queue.length} remaining to settle</span>
              <span className="hidden font-mono md:inline">
                Shortcuts: 1 Done · 2 Skip · 3 Move
              </span>
            </div>

            {queue.map((item, idx) => {
              const targetDate = getRecommendedTargetDate(item, todayDate);
              const targetLabel =
                targetDate === addDays(todayDate, 1)
                  ? "Tomorrow"
                  : formatFriendlyDate(targetDate);
              const isFocused = idx === 0;

              return (
                <div
                  key={item.habit.id}
                  className={cn(
                    "flex flex-col gap-3 rounded-xl border px-3.5 py-3 transition-colors",
                    isFocused
                      ? "border-sage/50 bg-canvas"
                      : "border-hairline bg-surface opacity-85"
                  )}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <HabitGlyph
                        icon={getHabitIcon(item)}
                        tone={
                          item.occurrence.status === "unconfirmed"
                            ? "amber"
                            : "muted"
                        }
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">
                          {item.habit.title}
                        </p>
                        <p className="truncate text-xs text-ink-muted">
                          {item.occurrence.status === "unconfirmed"
                            ? `Unconfirmed${item.occurrence.scheduledTime ? ` from ${item.occurrence.scheduledTime}` : ""}`
                            : item.occurrence.scheduledTime
                              ? `Planned at ${item.occurrence.scheduledTime}`
                              : `Planned for ${item.habit.timeOfDay}`}
                        </p>
                      </div>
                    </div>
                  </div>

                  {item.schedulingHint &&
                  item.schedulingHint.status === "rest_day" ? (
                    <p className="text-[11px] text-amber">
                      {item.schedulingHint.reason}
                    </p>
                  ) : null}

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        playCompleteTap(sfxEnabled);
                        void onResolve(
                          item.habit.id,
                          item.occurrence.logicalDate,
                          "completed"
                        );
                      }}
                      className="flex items-center justify-center gap-1.5 rounded-lg bg-sage px-2.5 py-2 text-xs font-medium text-sage-ink spring-transition hover:opacity-90"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Done</span>
                      {isFocused ? (
                        <kbd className="hidden rounded bg-black/15 px-1 font-mono text-[10px] md:inline">
                          1
                        </kbd>
                      ) : null}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        playUndoClick(sfxEnabled);
                        void onResolve(
                          item.habit.id,
                          item.occurrence.logicalDate,
                          "skipped"
                        );
                      }}
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-hairline bg-surface px-2.5 py-2 text-xs font-medium text-ink-secondary spring-transition hover:bg-subtle hover:text-ink"
                    >
                      <SkipForward className="h-3.5 w-3.5" />
                      <span>Skip</span>
                      {isFocused ? (
                        <kbd className="hidden rounded bg-subtle px-1 font-mono text-[10px] md:inline">
                          2
                        </kbd>
                      ) : null}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        playUndoClick(sfxEnabled);
                        void onMoveToTomorrow(
                          item.habit.id,
                          item.occurrence.logicalDate,
                          targetDate
                        );
                      }}
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-hairline bg-surface px-2.5 py-2 text-xs font-medium text-ink spring-transition hover:border-sage hover:text-sage"
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                      <span className="truncate">{targetLabel}</span>
                      {isFocused ? (
                        <kbd className="hidden rounded bg-subtle px-1 font-mono text-[10px] md:inline">
                          3
                        </kbd>
                      ) : null}
                    </button>
                  </div>
                </div>
              );
            })}
          </>
        )}
      </div>
    </>
  );

  if (isDesktop) {
    if (!open) return null;
    return (
      <div
        className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
        onClick={() => onOpenChange(false)}
        role="dialog"
        aria-modal="true"
        aria-label="End-of-Day Check-In"
      >
        <div
          className="animate-sheet-in w-full max-w-[460px] rounded-2xl border border-hairline bg-surface p-5 shadow-xl"
          onClick={(e) => e.stopPropagation()}
        >
          {body}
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
          <Drawer.Title className="sr-only">End-of-Day Check-In</Drawer.Title>
          {body}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
