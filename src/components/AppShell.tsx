"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  Bell,
  Calendar,
  CheckCircle2,
  ListTodo,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Sun,
  Sunrise,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LifeHubLogoMark } from "@/components/BrandVisuals";
import { CommandBar } from "@/components/CommandBar";
import { cn } from "@/lib/cn";
import type { GoalColorToken, GoalRecord } from "@/lib/repo/types";
import { triggerHaptic } from "@/lib/sfx";

const GOAL_DOT_CLASS: Record<GoalColorToken, string> = {
  sage: "bg-sage",
  slate: "bg-slate-accent",
  amber: "bg-amber",
};

export function AppShell({
  children,
  onQuickAdd,
  onMagicDropSlot,
  onOpenCheckIn,
  recoveryMode = false,
  onToggleRecovery,
  sfxEnabled = true,
  onToggleSfx,
  pushSubscribed = false,
  onEnableNotifications,
  openTaskCount: openTaskCountProp,
  goals: goalsProp,
  commandBarDisabled = false,
}: {
  children: ReactNode;
  onQuickAdd?: () => void;
  onMagicDropSlot?: (slotTime: string) => void;
  onOpenCheckIn?: () => void;
  recoveryMode?: boolean;
  onToggleRecovery?: () => void;
  sfxEnabled?: boolean;
  onToggleSfx?: () => void;
  pushSubscribed?: boolean;
  onEnableNotifications?: () => void;
  openTaskCount?: number;
  goals?: GoalRecord[];
  commandBarDisabled?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [slimMode, setSlimMode] = useState(false);
  const [fetchedGoals, setFetchedGoals] = useState<GoalRecord[]>([]);
  const [fetchedOpenTaskCount, setFetchedOpenTaskCount] = useState<number>(0);

  // Pull-down-anywhere Quick Find state (Mobile)
  const pullStartRef = useRef<{ y: number; x: number; active: boolean } | null>(
    null
  );
  const [pullDistance, setPullDistance] = useState(0);

  // Draggable Magic Plus state (Mobile)
  const magicRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    dragging: boolean;
    lastSlot: string | null;
  } | null>(null);
  const [magicDrag, setMagicDrag] = useState<{
    x: number;
    y: number;
    hoveredSlot: string | null;
  } | null>(null);

  useEffect(() => {
    setMounted(true);
    try {
      if (window.localStorage.getItem("lifehub:slim-mode") === "1") {
        setSlimMode(true);
      }
    } catch {
      // Ignore storage failures
    }
  }, []);

  const toggleSlimMode = () => {
    setSlimMode((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("lifehub:slim-mode", next ? "1" : "0");
      } catch {
        // Ignore
      }
      return next;
    });
  };

  // Linear-style zero-lag chord shortcuts: G+T/H/K/C, N (Quick Add), F (Slim Mode)
  useEffect(() => {
    let chordPending = false;
    let chordTimer: number | null = null;

    function clearChord() {
      chordPending = false;
      if (chordTimer !== null) {
        window.clearTimeout(chordTimer);
        chordTimer = null;
      }
    }

    function onKeyDown(e: KeyboardEvent) {
      if (commandBarDisabled || commandOpen) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const isTyping = Boolean(
        target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable)
      );
      if (isTyping) return;

      const key = e.key.toLowerCase();

      if (chordPending) {
        clearChord();
        if (key === "t") {
          e.preventDefault();
          router.push("/");
        } else if (key === "h") {
          e.preventDefault();
          router.push("/habits");
        } else if (key === "k") {
          e.preventDefault();
          router.push("/tasks");
        } else if (key === "c") {
          e.preventDefault();
          router.push("/calendar");
        }
        return;
      }

      if (key === "g") {
        chordPending = true;
        chordTimer = window.setTimeout(clearChord, 700);
        return;
      }

      if (key === "n" && onQuickAdd) {
        e.preventDefault();
        onQuickAdd();
        return;
      }

      if (key === "f") {
        e.preventDefault();
        toggleSlimMode();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      clearChord();
    };
  }, [commandBarDisabled, commandOpen, onQuickAdd, router]);

  // Mobile Pull-Down-Anywhere Quick Find (when at top of scroll)
  useEffect(() => {
    function onTouchStart(e: TouchEvent) {
      if (window.innerWidth >= 768) return;
      if (commandBarDisabled || commandOpen) return;
      if (window.scrollY > 4) return;
      const t = e.touches[0];
      if (!t) return;
      pullStartRef.current = { x: t.clientX, y: t.clientY, active: true };
    }

    function onTouchMove(e: TouchEvent) {
      const p = pullStartRef.current;
      if (!p || !p.active) return;
      const t = e.touches[0];
      if (!t) return;
      const dy = t.clientY - p.y;
      const dx = Math.abs(t.clientX - p.x);
      if (dy < 0 || dx > Math.abs(dy) * 1.2) {
        p.active = false;
        setPullDistance(0);
        return;
      }
      if (dy > 16 && window.scrollY <= 4) {
        setPullDistance(Math.min(96, dy - 16));
      }
    }

    function onTouchEnd() {
      const p = pullStartRef.current;
      pullStartRef.current = null;
      if (p?.active && pullDistance >= 58) {
        triggerHaptic("tick");
        setCommandOpen(true);
      }
      setPullDistance(0);
    }

    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
    };
  }, [commandBarDisabled, commandOpen, pullDistance]);

  useEffect(() => {
    if (goalsProp && openTaskCountProp !== undefined) return;
    let active = true;
    async function loadSidebarMeta() {
      try {
        if (!goalsProp) {
          const res = await fetch("/api/goals", { cache: "no-store" });
          if (res.ok) {
            const json = (await res.json()) as { goals?: GoalRecord[] };
            if (active && Array.isArray(json.goals)) {
              setFetchedGoals(json.goals);
            }
          }
        }
        if (openTaskCountProp === undefined) {
          const res = await fetch("/api/tasks", { cache: "no-store" });
          if (res.ok) {
            const json = (await res.json()) as { tasks?: { status: string }[] };
            if (active && Array.isArray(json.tasks)) {
              setFetchedOpenTaskCount(
                json.tasks.filter((t) => t.status === "open").length
              );
            }
          }
        }
      } catch {
        // Ignore silent sidebar refresh failure
      }
    }
    void loadSidebarMeta();
    function onRefresh() {
      void loadSidebarMeta();
    }
    window.addEventListener("lifehub:refresh", onRefresh);
    return () => {
      active = false;
      window.removeEventListener("lifehub:refresh", onRefresh);
    };
  }, [goalsProp, openTaskCountProp]);

  const goals = (goalsProp ?? fetchedGoals).filter((g) => g.status !== "archived");
  const openTaskCount = openTaskCountProp ?? fetchedOpenTaskCount;

  const isDark = mounted && resolvedTheme === "dark";

  const navItems = [
    {
      href: "/",
      label: "Today",
      mobileLabel: "Today",
      chord: "G T",
      icon: Sunrise,
      badge: null,
    },
    {
      href: "/habits",
      label: "Habits & Goals",
      mobileLabel: "Habits",
      chord: "G H",
      icon: CheckCircle2,
      badge: null,
    },
    {
      href: "/tasks",
      label: "Tasks & Upcoming",
      mobileLabel: "Tasks",
      chord: "G K",
      icon: ListTodo,
      badge: openTaskCount > 0 ? String(openTaskCount) : null,
    },
    {
      href: "/calendar",
      label: "Calendar",
      mobileLabel: "Calendar",
      chord: "G C",
      icon: Calendar,
      badge: null,
    },
  ];

  function detectSlotUnderPoint(x: number, y: number): string | null {
    if (typeof document === "undefined") return null;
    // Probe slightly above the finger as well as directly under so opaque-finger drop works smoothly
    for (const probeY of [y - 44, y - 16, y]) {
      const els = document.elementsFromPoint(x, probeY);
      for (const el of els) {
        const slotEl = (el as HTMLElement).closest?.("[data-free-slot-time]");
        const time = slotEl?.getAttribute("data-free-slot-time");
        if (time) return time;
      }
    }
    return null;
  }

  function handleMagicPointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    magicRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      dragging: false,
      lastSlot: null,
    };
  }

  function handleMagicPointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    const m = magicRef.current;
    if (!m || m.pointerId !== e.pointerId) return;
    const dist = Math.hypot(e.clientX - m.startX, e.clientY - m.startY);
    if (!m.dragging && dist > 14) {
      m.dragging = true;
      triggerHaptic("tick");
    }
    if (m.dragging) {
      const hoveredSlot = detectSlotUnderPoint(e.clientX, e.clientY);
      if (hoveredSlot && hoveredSlot !== m.lastSlot) {
        triggerHaptic("detent");
      }
      m.lastSlot = hoveredSlot;
      setMagicDrag({ x: e.clientX, y: e.clientY, hoveredSlot });
    }
  }

  function handleMagicPointerUp(e: React.PointerEvent<HTMLButtonElement>) {
    const m = magicRef.current;
    magicRef.current = null;
    if (!m) return;

    if (m.dragging) {
      const droppedSlot =
        magicDrag?.hoveredSlot ?? detectSlotUnderPoint(e.clientX, e.clientY);
      setMagicDrag(null);
      if (droppedSlot) {
        triggerHaptic("seal");
        if (onMagicDropSlot) {
          onMagicDropSlot(droppedSlot);
        } else {
          window.dispatchEvent(
            new CustomEvent("lifehub:magic-slot", {
              detail: { time: droppedSlot },
            })
          );
          onQuickAdd?.();
        }
      } else {
        onQuickAdd?.();
      }
    } else {
      setMagicDrag(null);
      onQuickAdd?.();
    }
  }

  return (
    <div className="flex min-h-screen w-full bg-canvas text-ink">
      {/* Desktop Sticky Receding Sidebar (hidden when Slim Mode is active) */}
      {!slimMode ? (
        <aside className="hidden md:sticky md:top-0 md:flex md:h-screen md:w-[232px] md:shrink-0 md:flex-col md:overflow-y-auto border-r border-hairline bg-sidebar px-4 pt-5 pb-4">
          {/* Brand + ⌘K Keycap */}
          <div className="flex items-center justify-between px-2 pb-5">
            <Link href="/" className="flex items-center gap-2.5">
              <LifeHubLogoMark size={20} />
              <span className="text-[14px] font-semibold tracking-[-0.02em] text-ink">
                Life Hub
              </span>
            </Link>
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              title="Command bar (⌘K or /)"
              className="rounded-md border border-hairline bg-surface px-1.5 py-0.5 font-mono text-xs font-medium text-ink-muted shadow-[0_1px_0_var(--border-hairline)] spring-transition hover:bg-subtle hover:text-ink"
            >
              ⌘K
            </button>
          </div>

          {/* Primary Nav */}
          <nav aria-label="Primary" className="flex flex-col gap-0.5">
            {navItems.map((item) => {
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={`${item.label} (${item.chord})`}
                  className={cn(
                    "group flex items-center justify-between rounded-[10px] px-2.5 py-2 text-[13px] spring-transition",
                    active
                      ? "bg-subtle font-medium text-ink"
                      : "text-ink-secondary hover:bg-subtle/60 hover:text-ink"
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={cn(
                        "h-4 w-4",
                        active ? "text-ink" : "text-ink-muted"
                      )}
                    />
                    {item.label}
                  </span>
                  <span className="flex items-center gap-1.5">
                    {item.badge ? (
                      <span className="font-mono text-xs tabular-nums text-ink-muted">
                        {item.badge}
                      </span>
                    ) : null}
                  </span>
                </Link>
              );
            })}
          </nav>

          <div className="my-4 h-px w-full bg-hairline/70" />

          {/* Quiet Goals List */}
          <div className="flex flex-col gap-2 px-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-ink-muted">Goals</span>
              <Link
                href="/habits"
                className="text-[11px] text-ink-muted hover:text-ink"
              >
                Manage
              </Link>
            </div>
            {goals.length === 0 ? (
              <Link
                href="/habits"
                className="py-1 text-xs text-ink-muted hover:text-ink"
              >
                + Add a goal
              </Link>
            ) : (
              goals.slice(0, 5).map((goal) => (
                <Link
                  key={goal.id}
                  href="/habits"
                  className="flex items-center justify-between rounded-md py-1 text-[13px] text-ink-secondary spring-transition hover:text-ink"
                >
                  <span className="flex items-center gap-2 truncate">
                    <span
                      className={cn(
                        "h-1.5 w-1.5 shrink-0 rounded-full",
                        GOAL_DOT_CLASS[goal.colorToken] ?? "bg-sage"
                      )}
                    />
                    <span className="truncate">{goal.title}</span>
                  </span>
                  {goal.status === "paused" ? (
                    <span className="font-mono text-[11px] text-ink-muted">
                      Paused
                    </span>
                  ) : null}
                </Link>
              ))
            )}
          </div>

          <div className="flex-1" />

          {/* Footer Controls */}
          <div className="flex flex-col gap-1 border-t border-hairline/70 pt-3">
            {onToggleRecovery ? (
              <button
                type="button"
                onClick={onToggleRecovery}
                className={cn(
                  "flex items-center justify-between rounded-md px-2 py-1.5 text-[13px] spring-transition hover:bg-subtle",
                  recoveryMode ? "text-amber" : "text-ink-muted hover:text-ink"
                )}
              >
                <span>Recovery mode</span>
                <span
                  className={cn(
                    "relative inline-flex h-[16px] w-[30px] items-center rounded-full border spring-transition",
                    recoveryMode
                      ? "border-amber bg-amber-soft"
                      : "border-hairline bg-subtle"
                  )}
                >
                  <span
                    className={cn(
                      "inline-block h-[11px] w-[11px] rounded-full spring-transition",
                      recoveryMode
                        ? "translate-x-[15px] bg-amber"
                        : "translate-x-[2px] bg-ink-muted"
                    )}
                  />
                </span>
              </button>
            ) : null}

            {onToggleSfx ? (
              <button
                type="button"
                onClick={onToggleSfx}
                className="flex items-center justify-between rounded-md px-2 py-1.5 text-[13px] text-ink-muted spring-transition hover:bg-subtle hover:text-ink"
                aria-label="Toggle sound effects"
              >
                <span>Sound effects</span>
                {sfxEnabled ? (
                  <Volume2 className="h-3.5 w-3.5 text-sage" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" />
                )}
              </button>
            ) : null}

            {onEnableNotifications ? (
              <button
                type="button"
                onClick={onEnableNotifications}
                className={cn(
                  "flex items-center justify-between rounded-md px-2 py-1.5 text-[13px] spring-transition hover:bg-subtle",
                  pushSubscribed ? "text-sage" : "text-ink-muted hover:text-ink"
                )}
                aria-label="Enable push reminders"
              >
                <span>Reminders</span>
                <span className="flex items-center gap-1.5 font-mono text-xs">
                  <Bell className="h-3.5 w-3.5" />
                  {pushSubscribed ? "On" : "Off"}
                </span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => setTheme(isDark ? "light" : "dark")}
              className="flex items-center justify-between rounded-md px-2 py-1.5 text-[13px] text-ink-muted spring-transition hover:bg-subtle hover:text-ink"
              aria-label="Toggle color theme"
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
              onClick={toggleSlimMode}
              className="flex items-center justify-between rounded-md px-2 py-1.5 text-[13px] text-ink-muted spring-transition hover:bg-subtle hover:text-ink"
              title="Collapse sidebar into Slim Mode (F)"
            >
              <span className="flex items-center gap-1.5">
                <PanelLeftClose className="h-3.5 w-3.5" />
                <span>Slim mode</span>
              </span>
              <span className="font-mono text-[11px] text-ink-muted">F</span>
            </button>
          </div>
        </aside>
      ) : (
        <div className="fixed top-4 left-4 z-30 hidden items-center gap-1.5 rounded-full border border-hairline bg-surface/90 px-2.5 py-1.5 shadow-sm backdrop-blur-md md:flex">
          <button
            type="button"
            onClick={toggleSlimMode}
            title="Expand sidebar (F)"
            className="flex items-center gap-1.5 rounded-full px-1.5 py-0.5 text-xs font-medium text-ink-secondary hover:text-ink"
          >
            <PanelLeftOpen className="h-3.5 w-3.5" />
            <span>Sidebar</span>
          </button>
          <span className="h-3 w-px bg-hairline" />
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            title="Quick Find (⌘K or /)"
            className="rounded-full px-1.5 py-0.5 font-mono text-[11px] text-ink-muted hover:text-ink"
          >
            ⌘K
          </button>
        </div>
      )}

      <CommandBar
        open={commandOpen}
        onOpenChange={setCommandOpen}
        disabled={commandBarDisabled}
        onQuickAdd={onQuickAdd}
        onOpenCheckIn={onOpenCheckIn}
        recoveryMode={recoveryMode}
        onToggleRecovery={onToggleRecovery}
        sfxEnabled={sfxEnabled}
        onToggleSfx={onToggleSfx}
        pushSubscribed={pushSubscribed}
        onEnableNotifications={onEnableNotifications}
      />

      {/* Mobile Pull-Down Quick Find Pill */}
      {pullDistance > 6 ? (
        <div
          className="pointer-events-none fixed inset-x-0 top-3 z-40 flex justify-center md:hidden"
          style={{
            transform: `translateY(${Math.min(34, pullDistance * 0.45)}px)`,
            opacity: Math.min(1, pullDistance / 48),
          }}
        >
          <div className="glass-dock flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium text-ink">
            <Search
              className={cn(
                "h-3.5 w-3.5",
                pullDistance >= 58 ? "text-sage" : "text-ink-muted"
              )}
            />
            <span>
              {pullDistance >= 58
                ? "Release for Quick Find"
                : "Pull down for Quick Find"}
            </span>
          </div>
        </div>
      ) : null}

      {/* Main Content (centered companion strip when Slim Mode is active) */}
      <main
        className={cn(
          "flex-1 pb-28 md:pb-12",
          slimMode && "md:mx-auto md:max-w-[560px]"
        )}
      >
        {children}
      </main>

      {/* Opaque-finger-safe Dragging Magic + Floating Target Bubble (Mobile) */}
      {magicDrag ? (
        <div
          className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-full md:hidden"
          style={{
            left: magicDrag.x,
            top: Math.max(56, magicDrag.y - 44),
          }}
        >
          <div
            className={cn(
              "flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium shadow-lg spring-transition",
              magicDrag.hoveredSlot
                ? "bg-sage text-sage-ink"
                : "glass-dock text-ink"
            )}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>
              {magicDrag.hoveredSlot
                ? `Drop into ${magicDrag.hoveredSlot}`
                : "Drag onto an open window"}
            </span>
          </div>
        </div>
      ) : null}

      {/* Mobile Floating Glass Pill Dock + Draggable Magic + */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 flex items-center justify-center gap-2.5 px-4 md:hidden">
        <nav
          aria-label="Mobile Navigation"
          className="glass-dock pointer-events-auto flex items-center gap-1 rounded-full px-2 py-1.5"
        >
          {navItems.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-label={item.mobileLabel}
                className={cn(
                  "relative flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs spring-transition",
                  active
                    ? "bg-subtle font-medium text-ink"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                <Icon className={cn("h-4 w-4", active && "text-sage")} />
                {active ? <span>{item.mobileLabel}</span> : null}
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            aria-label="Quick Find"
            className="flex h-8 w-8 items-center justify-center rounded-full text-ink-muted spring-transition hover:bg-subtle hover:text-ink"
          >
            <Search className="h-4 w-4" />
          </button>
        </nav>

        {onQuickAdd ? (
          <button
            type="button"
            onPointerDown={handleMagicPointerDown}
            onPointerMove={handleMagicPointerMove}
            onPointerUp={handleMagicPointerUp}
            onPointerCancel={() => {
              magicRef.current = null;
              setMagicDrag(null);
            }}
            aria-label="Magic Add (tap to create, drag onto timeline to slot)"
            className={cn(
              "pointer-events-auto flex h-12 w-12 touch-none items-center justify-center rounded-full bg-sage text-sage-ink shadow-md spring-transition active:scale-95",
              magicDrag && "scale-110 opacity-85"
            )}
          >
            <Plus className="h-5 w-5" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
