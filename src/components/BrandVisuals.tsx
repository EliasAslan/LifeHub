"use client";

import {
  Activity,
  BookOpen,
  Check,
  Dumbbell,
  GraduationCap,
  HeartPulse,
  Keyboard,
  Sunrise,
} from "lucide-react";
import { cn } from "@/lib/cn";

export type HabitIconKind =
  | "sunrise"
  | "stretch"
  | "keyboard"
  | "dumbbell"
  | "book"
  | "study"
  | "health";

const ICON_MAP = {
  sunrise: Sunrise,
  stretch: Activity,
  keyboard: Keyboard,
  dumbbell: Dumbbell,
  book: BookOpen,
  study: GraduationCap,
  health: HeartPulse,
};

export function LifeHubLogoMark({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="var(--border-hairline)"
        strokeWidth="2.2"
      />
      <path
        d="M12 3 A9 9 0 1 1 5.6 18.4"
        stroke="var(--accent-sage)"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
      <circle cx="12" cy="12" r="3" fill="var(--accent-sage)" />
    </svg>
  );
}

export function DailyMomentumRing({
  progress,
  completedCount,
  totalCount,
  size = 44,
}: {
  progress: number;
  completedCount?: number;
  totalCount?: number;
  size?: number;
}) {
  const radius = 17;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(1, progress));
  const offset = circumference * (1 - clamped);
  const pct = Math.round(clamped * 100);
  const isComplete = totalCount !== undefined && totalCount > 0 && clamped >= 0.999;

  return (
    <div
      className={cn(
        "relative flex shrink-0 items-center justify-center rounded-full",
        isComplete && "animate-ring-bloom"
      )}
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 44 44"
        fill="none"
        aria-label={`${pct}% completed today`}
      >
        <circle
          cx="22"
          cy="22"
          r={radius}
          stroke="var(--border-hairline)"
          strokeWidth="3"
        />
        <circle
          cx="22"
          cy="22"
          r={radius}
          stroke="var(--accent-sage)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform="rotate(-90 22 22)"
          className="spring-transition"
        />
      </svg>
      <span className="absolute flex items-center justify-center font-mono text-[10.5px] font-semibold tabular-nums text-ink">
        {isComplete ? (
          <Check className="h-3.5 w-3.5 stroke-[2.6] text-sage" />
        ) : completedCount !== undefined && totalCount !== undefined ? (
          `${completedCount}/${totalCount}`
        ) : (
          `${pct}%`
        )}
      </span>
    </div>
  );
}

export interface RhythmDay {
  date: string;
  d: string;
  n: string;
  status: "done" | "partial" | "today" | "none";
}

export function RhythmCellStrip({
  days,
  selectedDate,
  onSelectDay,
  todayProgress,
}: {
  days: RhythmDay[];
  selectedDate: string;
  onSelectDay: (date: string) => void;
  todayProgress: number;
}) {
  return (
    <div className="flex items-center gap-1">
      {days.map((day) => {
        const isSelected = selectedDate === day.date;
        const isToday = day.status === "today";
        const filled =
          day.status === "done" || (isToday && todayProgress >= 0.99);
        const partial =
          day.status === "partial" ||
          (isToday && todayProgress > 0 && todayProgress < 0.99);

        return (
          <button
            key={day.date}
            type="button"
            onClick={() => onSelectDay(day.date)}
            title={day.date}
            className={cn(
              "flex w-[34px] flex-col items-center justify-center gap-0.5 rounded-[10px] border py-1.5 spring-transition",
              isSelected
                ? "border-hairline bg-surface"
                : "border-transparent hover:bg-subtle"
            )}
          >
            <span className="font-mono text-[11px] font-medium text-ink-muted">
              {day.d}
            </span>
            <span
              className={cn(
                "text-[13px] tabular-nums",
                isSelected
                  ? "font-semibold text-ink"
                  : "font-normal text-ink-secondary"
              )}
            >
              {day.n}
            </span>
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full spring-transition",
                filled
                  ? "bg-sage"
                  : partial
                    ? "bg-amber"
                    : "bg-transparent"
              )}
            />
          </button>
        );
      })}
    </div>
  );
}

export function HabitGlyph({
  icon,
  tone = "muted",
  className,
}: {
  icon: HabitIconKind;
  tone?: "muted" | "amber" | "sage";
  className?: string;
}) {
  const Icon = ICON_MAP[icon];
  return (
    <Icon
      aria-hidden="true"
      className={cn(
        "h-4 w-4 shrink-0",
        tone === "amber"
          ? "text-amber"
          : tone === "sage"
            ? "text-sage"
            : "text-ink-muted",
        className
      )}
    />
  );
}

export function QuotaDots({
  completed,
  target,
  animateIndex,
}: {
  completed: number;
  target: number;
  animateIndex?: number;
}) {
  return (
    <span
      className="inline-flex items-center gap-1"
      aria-label={`${completed} of ${target} weekly sessions`}
    >
      {Array.from({ length: target }).map((_, idx) => (
        <span
          key={idx}
          className={cn(
            "h-1.5 w-1.5 rounded-full spring-transition",
            idx < completed ? "bg-sage" : "bg-hairline",
            animateIndex === idx && "animate-dot-earn"
          )}
        />
      ))}
    </span>
  );
}

export interface MosaicDay {
  date: string;
  status: string;
}

const WEEKDAY_SHORT = ["S", "M", "T", "W", "T", "F", "S"];

function weekdayInitial(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  return WEEKDAY_SHORT[dt.getUTCDay()] ?? "";
}

export function AnimatedCheckCircle({
  checked,
  label,
  square = false,
  stopPropagation = true,
  onClick,
}: {
  checked: boolean;
  label: string;
  square?: boolean;
  stopPropagation?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        if (stopPropagation) e.stopPropagation();
        onClick();
      }}
      aria-label={label}
      className={cn(
        "flex h-[19px] w-[19px] shrink-0 items-center justify-center border-[1.4px] spring-transition hover:scale-110 active:scale-95",
        square ? "rounded-md" : "rounded-full",
        checked
          ? "animate-check-pop border-sage bg-sage text-sage-ink"
          : "border-ink-muted bg-transparent hover:border-sage"
      )}
    >
      {checked ? (
        <svg
          width="11"
          height="11"
          viewBox="0 0 12 12"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M2.5 6.3L4.9 8.6L9.5 3.4"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="animate-check-draw"
          />
        </svg>
      ) : null}
    </button>
  );
}

export function InteractiveRhythmGrid({
  days,
  todayDate,
  habitTitle,
  showWeekdayLabels = true,
  columns,
  onToggleDay,
}: {
  days: MosaicDay[];
  todayDate?: string;
  habitTitle: string;
  showWeekdayLabels?: boolean;
  columns?: number;
  onToggleDay: (date: string, nextStatus: "completed" | "skipped" | "open") => void;
}) {
  return (
    <div
      className={cn(
        columns ? "grid gap-1.5" : "flex flex-wrap items-center gap-1"
      )}
      style={
        columns
          ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }
          : undefined
      }
      aria-label={`${days.length}-day interactive rhythm for ${habitTitle}`}
      onClick={(e) => e.stopPropagation()}
    >
      {days.map((day) => {
        const isDone = day.status === "completed";
        const isSkipped = day.status === "skipped";
        const isUnconfirmed = day.status === "unconfirmed";
        const isToday = Boolean(todayDate && day.date === todayDate);
        const dayLetter = weekdayInitial(day.date);

        return (
          <div key={day.date} className="flex flex-col items-center gap-0.5">
            {showWeekdayLabels ? (
              <span
                className={cn(
                  "font-mono text-[9px] leading-none",
                  isToday ? "font-semibold text-sage" : "text-ink-muted/75"
                )}
              >
                {dayLetter}
              </span>
            ) : null}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (e.shiftKey) {
                  onToggleDay(day.date, isSkipped ? "open" : "skipped");
                } else {
                  onToggleDay(day.date, isDone ? "open" : "completed");
                }
              }}
              title={`${day.date} · ${day.status === "none" ? "open" : day.status} (Click to toggle · Shift+Click to skip)`}
              aria-label={`${habitTitle} on ${day.date}: ${day.status === "none" ? "open" : day.status}`}
              aria-pressed={isDone}
              className={cn(
                "h-4 w-4 rounded-[4px] border spring-transition hover:scale-110 active:scale-95",
                isDone
                  ? "border-sage/50 bg-sage"
                  : isSkipped
                    ? "border-amber/45 bg-amber-soft"
                    : isUnconfirmed
                      ? "border-amber/40 bg-amber-soft/50"
                      : "border-hairline/70 bg-subtle hover:border-sage/60",
                isToday && "ring-1 ring-sage ring-offset-1 ring-offset-canvas"
              )}
            />
          </div>
        );
      })}
    </div>
  );
}

export function MomentumMosaic({
  days,
  compact = false,
}: {
  days: MosaicDay[];
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center",
        compact ? "max-w-[180px] gap-0.5" : "gap-1"
      )}
      aria-label={`${days.length}-day momentum mosaic`}
    >
      {days.map((day) => {
        const isDone = day.status === "completed";
        const isSkipped = day.status === "skipped";
        return (
          <span
            key={day.date}
            title={`${day.date} · ${day.status === "none" ? "open" : day.status}`}
            className={cn(
              "spring-transition border",
              compact ? "h-2.5 w-2.5 rounded-[3px]" : "h-3.5 w-3.5 rounded-[4px]",
              isDone
                ? "border-sage/40 bg-sage"
                : isSkipped
                  ? "border-amber/40 bg-amber-soft"
                  : "border-transparent bg-subtle"
            )}
          />
        );
      })}
    </div>
  );
}

export function AllClearPanel({
  habitsCount,
  tasksCount,
}: {
  habitsCount: number;
  tasksCount: number;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-[10px] border border-sage/30 bg-sage-soft px-4 py-4">
      <div className="flex items-center gap-3.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sage text-sage-ink">
          <Check className="h-4 w-4 stroke-[2.4]" />
        </span>
        <div>
          <p className="text-sm font-semibold text-ink">Day complete</p>
          <p className="text-[13px] text-ink-secondary">
            {habitsCount} habits · {tasksCount} focus tasks settled — enjoy your evening.
          </p>
        </div>
      </div>
    </div>
  );
}
