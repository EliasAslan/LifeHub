"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import {
  Bell,
  Calendar,
  CheckCircle2,
  ListTodo,
  Moon,
  Plus,
  Sun,
  Sunrise,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { LifeHubLogoMark } from "@/components/BrandVisuals";
import { CommandBar } from "@/components/CommandBar";
import { cn } from "@/lib/cn";
import type { GoalColorToken, GoalRecord } from "@/lib/repo/types";

const GOAL_DOT_CLASS: Record<GoalColorToken, string> = {
  sage: "bg-sage",
  slate: "bg-slate-accent",
  amber: "bg-amber",
};

export function AppShell({
  children,
  onQuickAdd,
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
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [fetchedGoals, setFetchedGoals] = useState<GoalRecord[]>([]);
  const [fetchedOpenTaskCount, setFetchedOpenTaskCount] = useState<number>(0);

  useEffect(() => {
    setMounted(true);
  }, []);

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
    { href: "/", label: "Today", mobileLabel: "Today", icon: Sunrise, badge: null },
    {
      href: "/habits",
      label: "Habits & Goals",
      mobileLabel: "Habits",
      icon: CheckCircle2,
      badge: null,
    },
    {
      href: "/tasks",
      label: "Tasks & Upcoming",
      mobileLabel: "Tasks",
      icon: ListTodo,
      badge: openTaskCount > 0 ? String(openTaskCount) : null,
    },
    {
      href: "/calendar",
      label: "Calendar",
      mobileLabel: "Calendar",
      icon: Calendar,
      badge: null,
    },
  ];

  return (
    <div className="flex min-h-screen w-full bg-canvas text-ink">
      {/* Desktop Sticky Receding Sidebar */}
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
            title="Command bar (⌘K)"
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
                className={cn(
                  "flex items-center justify-between rounded-[10px] px-2.5 py-2 text-[13px] spring-transition",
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
                {item.badge ? (
                  <span className="font-mono text-xs tabular-nums text-ink-muted">
                    {item.badge}
                  </span>
                ) : null}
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

        {/* Always-Visible Footer Controls inside 900px viewport */}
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
        </div>
      </aside>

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

      {/* Main Content */}
      <main className="flex-1 pb-32 md:pb-12">{children}</main>

      {/* Mobile Thumb-Zone Quick Add Pill (high-contrast ink) */}
      {onQuickAdd ? (
        <button
          type="button"
          onClick={onQuickAdd}
          className="fixed right-5 bottom-20 z-30 flex items-center gap-1.5 rounded-full bg-sage px-4 py-2.5 text-[13px] font-medium text-sage-ink shadow-sm spring-transition active:scale-95 md:hidden"
          aria-label="Quick Add"
        >
          <Plus className="h-4 w-4" />
          <span>Add</span>
        </button>
      ) : null}

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-around border-t border-hairline bg-sidebar px-2 pt-2.5 pb-[max(0.9rem,env(safe-area-inset-bottom))] md:hidden"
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
              className={cn(
                "flex flex-col items-center gap-1 px-3 py-0.5 text-xs spring-transition",
                active ? "font-medium text-ink" : "text-ink-muted"
              )}
            >
              <Icon className="h-[19px] w-[19px]" />
              <span>{item.mobileLabel}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
