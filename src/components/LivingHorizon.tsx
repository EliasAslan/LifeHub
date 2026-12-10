"use client";

import { useRef, useState } from "react";
import { useTheme } from "next-themes";
import { Moon, Sparkles } from "lucide-react";
import type { RhythmDay } from "@/components/BrandVisuals";
import { cn } from "@/lib/cn";
import { formatFriendlyDate } from "@/lib/habit-engine";
import { triggerHaptic } from "@/lib/sfx";

interface HorizonPalette {
  phaseLabel: string;
  lightBg: string;
  darkBg: string;
  arcColor: string;
  haloColor: string;
}

function getCircadianPalette(
  hour: number,
  recoveryMode: boolean
): HorizonPalette {
  if (recoveryMode) {
    return {
      phaseLabel: "Recovery · schedules paused",
      lightBg:
        "linear-gradient(135deg, #ECEAE5 0%, #E5E8EE 55%, #FAF9F7 100%)",
      darkBg:
        "linear-gradient(135deg, #212228 0%, #1C2027 55%, #1A1917 100%)",
      arcColor: "var(--accent-slate)",
      haloColor: "rgba(124, 154, 184, 0.28)",
    };
  }

  if (hour >= 5 && hour < 9) {
    return {
      phaseLabel: "Dawn",
      lightBg:
        "linear-gradient(135deg, #F9ECE2 0%, #F4E6DA 48%, #FAF9F7 100%)",
      darkBg:
        "linear-gradient(135deg, #2C211D 0%, #241F24 52%, #1A1917 100%)",
      arcColor: "var(--accent-amber)",
      haloColor: "rgba(221, 160, 89, 0.34)",
    };
  }

  if (hour >= 9 && hour < 16) {
    return {
      phaseLabel: "Daylight",
      lightBg:
        "linear-gradient(135deg, #E8F1ED 0%, #EBF1F6 52%, #FAF9F7 100%)",
      darkBg:
        "linear-gradient(135deg, #1A2923 0%, #1C252E 52%, #1A1917 100%)",
      arcColor: "var(--accent-sage)",
      haloColor: "rgba(110, 208, 166, 0.32)",
    };
  }

  if (hour >= 16 && hour < 20) {
    return {
      phaseLabel: "Golden hour",
      lightBg:
        "linear-gradient(135deg, #F8EBDC 0%, #F2EDE4 50%, #FAF9F7 100%)",
      darkBg:
        "linear-gradient(135deg, #2E2419 0%, #25221E 52%, #1A1917 100%)",
      arcColor: "var(--accent-amber)",
      haloColor: "rgba(240, 180, 98, 0.35)",
    };
  }

  return {
    phaseLabel: "Night",
    lightBg:
      "linear-gradient(135deg, #EAEAF0 0%, #EFECE8 55%, #FAF9F7 100%)",
    darkBg:
      "linear-gradient(135deg, #191B26 0%, #1D1E26 55%, #1A1917 100%)",
    arcColor: "var(--accent-slate)",
    haloColor: "rgba(139, 184, 232, 0.28)",
  };
}

interface LivingHorizonProps {
  variant?: "compact" | "immersive";
  nowDate: Date;
  progress: number;
  completedCount: number;
  totalCount: number;
  selectedDate: string;
  todayDate: string;
  recoveryMode?: boolean;
  weekDays?: RhythmDay[];
  onScrubDay?: (date: string) => void;
  titleSlot?: React.ReactNode;
  subtitleSlot?: React.ReactNode;
  rightSlot?: React.ReactNode;
}

export function LivingHorizon({
  variant = "compact",
  nowDate,
  progress,
  completedCount,
  totalCount,
  selectedDate,
  todayDate,
  recoveryMode = false,
  weekDays = [],
  onScrubDay,
  titleSlot,
  subtitleSlot,
  rightSlot,
}: LivingHorizonProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const clamped = Math.max(0, Math.min(1, progress));
  const hour = nowDate.getHours();
  const palette = getCircadianPalette(hour, recoveryMode);

  // Sun/moon position along the horizon arc based on waking hour (06:00..23:00)
  const dayFraction = Math.max(
    0.06,
    Math.min(0.94, (hour + nowDate.getMinutes() / 60 - 6) / 17)
  );
  const orbAngle = Math.PI * (1 - dayFraction); // PI (left) -> 0 (right)
  const orbX = 110 + 92 * Math.cos(orbAngle);
  const orbY = 66 - 50 * Math.sin(orbAngle);

  // Horizontal scrub state (Mobile Immersive mode)
  const scrubRef = useRef<{
    startX: number;
    startY: number;
    axis: "pending" | "horizontal" | "vertical";
    startIndex: number;
    lastIndex: number;
  } | null>(null);
  const [scrubPreviewDate, setScrubPreviewDate] = useState<string | null>(null);

  const canScrub = Boolean(onScrubDay && weekDays.length > 0);

  function handleTouchStart(e: React.TouchEvent) {
    if (!canScrub) return;
    const t = e.touches[0];
    if (!t) return;
    const idx = weekDays.findIndex((d) => d.date === selectedDate);
    const startIndex = idx >= 0 ? idx : Math.floor(weekDays.length / 2);
    scrubRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      axis: "pending",
      startIndex,
      lastIndex: startIndex,
    };
  }

  function handleTouchMove(e: React.TouchEvent) {
    const s = scrubRef.current;
    if (!s || !canScrub) return;
    const t = e.touches[0];
    if (!t) return;
    const dx = t.clientX - s.startX;
    const dy = t.clientY - s.startY;
    if (s.axis === "pending") {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        s.axis = "vertical";
        return;
      }
      if (Math.abs(dx) > 10) {
        s.axis = "horizontal";
      } else {
        return;
      }
    }
    if (s.axis !== "horizontal") return;

    const stepPx = 36;
    const deltaSteps = Math.round(dx / stepPx);
    const nextIdx = Math.max(
      0,
      Math.min(weekDays.length - 1, s.startIndex + deltaSteps)
    );
    if (nextIdx !== s.lastIndex) {
      s.lastIndex = nextIdx;
      const targetDay = weekDays[nextIdx];
      if (targetDay) {
        triggerHaptic("detent");
        setScrubPreviewDate(targetDay.date);
        onScrubDay?.(targetDay.date);
      }
    }
  }

  function handleTouchEnd() {
    scrubRef.current = null;
    setScrubPreviewDate(null);
  }

  const allClear = totalCount > 0 && clamped >= 0.999;

  return (
    <section
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className={cn(
        "paper-surface relative overflow-hidden transition-all duration-500",
        variant === "immersive"
          ? "rounded-[22px] px-4 pt-4 pb-3.5"
          : "rounded-[18px] px-5 py-4"
      )}
      style={{
        backgroundImage: isDark ? palette.darkBg : palette.lightBg,
      }}
    >
      {/* Atmospheric Horizon Arc SVG */}
      <svg
        aria-hidden="true"
        viewBox="0 0 220 72"
        className={cn(
          "pointer-events-none absolute right-2 bottom-0 opacity-85 transition-opacity duration-500",
          variant === "immersive" ? "h-24 w-48" : "h-20 w-44"
        )}
      >
        <defs>
          <radialGradient id="horizonGlow" cx="50%" cy="50%" r="50%">
            <stop
              offset="0%"
              stopColor={palette.arcColor}
              stopOpacity={0.28 + clamped * 0.45}
            />
            <stop offset="100%" stopColor={palette.arcColor} stopOpacity="0" />
          </radialGradient>
        </defs>
        {/* Horizon curve */}
        <path
          d="M 18 66 A 92 50 0 0 1 202 66"
          fill="none"
          stroke="var(--border-hairline)"
          strokeWidth="1.2"
          strokeDasharray="3 4"
        />
        {/* Momentum arc bloom */}
        <path
          d="M 18 66 A 92 50 0 0 1 202 66"
          fill="none"
          stroke={palette.arcColor}
          strokeWidth={allClear ? "2.4" : "1.8"}
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray={100}
          strokeDashoffset={100 - Math.round(clamped * 100)}
          style={{ transition: "stroke-dashoffset 450ms cubic-bezier(0.22, 1, 0.36, 1)" }}
        />
        {/* Solar/lunar orb */}
        <circle cx={orbX} cy={orbY} r={14 + clamped * 8} fill="url(#horizonGlow)" />
        <circle
          cx={orbX}
          cy={orbY}
          r={4.2}
          fill={palette.arcColor}
          style={{
            filter: allClear ? `drop-shadow(0 0 6px ${palette.haloColor})` : undefined,
          }}
        />
      </svg>

      {/* Content */}
      <div className="relative z-10 flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs text-ink-muted">
            {recoveryMode ? (
              <Moon className="h-3 w-3 text-slate-accent" />
            ) : allClear ? (
              <Sparkles className="h-3 w-3 text-sage" />
            ) : null}
            <span>
              {allClear
                ? "Horizon clear"
                : palette.phaseLabel}
            </span>
            {totalCount > 0 ? (
              <span className="font-mono text-[11px] tabular-nums text-ink-secondary">
                {completedCount}/{totalCount}
              </span>
            ) : null}
          </div>

          <div className="mt-1">{titleSlot}</div>
          {subtitleSlot ? <div className="mt-1">{subtitleSlot}</div> : null}
        </div>

        {rightSlot ? <div className="shrink-0">{rightSlot}</div> : null}
      </div>

      {/* Scrubbing Day Dots / Indicator (Mobile) */}
      {canScrub ? (
        <div className="relative z-10 mt-3 flex items-center justify-between gap-2 border-t border-hairline/40 pt-2.5">
          <div className="flex items-center gap-1.5">
            {weekDays.map((day) => {
              const isSelected = day.date === selectedDate;
              const isToday = day.date === todayDate;
              return (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => {
                    triggerHaptic("tick");
                    onScrubDay?.(day.date);
                  }}
                  aria-label={formatFriendlyDate(day.date)}
                  className={cn(
                    "flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] spring-transition",
                    isSelected
                      ? "bg-surface font-semibold text-ink shadow-xs"
                      : "text-ink-muted hover:text-ink"
                  )}
                >
                  <span>{day.d}</span>
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      day.status === "done"
                        ? "bg-sage"
                        : day.status === "partial"
                          ? "bg-amber"
                          : isToday
                            ? "bg-sage/60"
                            : "bg-hairline"
                    )}
                  />
                </button>
              );
            })}
          </div>
          <span className="text-[10px] text-ink-muted">
            {scrubPreviewDate
              ? formatFriendlyDate(scrubPreviewDate)
              : "Scrub sky"}
          </span>
        </div>
      ) : null}
    </section>
  );
}
