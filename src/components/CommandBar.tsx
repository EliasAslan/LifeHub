"use client";

import { Command } from "cmdk";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import {
  Bell,
  Calendar,
  CheckCircle2,
  ListTodo,
  Moon,
  PauseCircle,
  Plus,
  Search,
  Sun,
  Sunrise,
  Volume2,
  VolumeX,
} from "lucide-react";
import { toast } from "sonner";
import { useBackLayer } from "@/lib/hooks/use-back-layer";
import { getLogicalDate } from "@/lib/logical-day";
import { parseQuickInput } from "@/lib/nlp-parser";
import { cn } from "@/lib/cn";

interface CommandBarProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  disabled?: boolean;
  onQuickAdd?: () => void;
  onOpenCheckIn?: () => void;
  recoveryMode?: boolean;
  onToggleRecovery?: () => void;
  sfxEnabled?: boolean;
  onToggleSfx?: () => void;
  pushSubscribed?: boolean;
  onEnableNotifications?: () => void;
}

export function CommandBar({
  open,
  onOpenChange,
  disabled = false,
  onQuickAdd,
  onOpenCheckIn,
  recoveryMode = false,
  onToggleRecovery,
  sfxEnabled = true,
  onToggleSfx,
  pushSubscribed = false,
  onEnableNotifications,
}: CommandBarProps) {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [search, setSearch] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const { dismissWithoutBack } = useBackLayer(open, () => onOpenChange(false));

  useEffect(() => {
    if (!open) {
      setSearch("");
    }
  }, [open]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (disabled) return;
      const target = e.target as HTMLElement | null;
      const isTyping = Boolean(
        target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable)
      );

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
        return;
      }
      if (!isTyping && !open && e.key === "/") {
        e.preventDefault();
        onOpenChange(true);
        return;
      }
      if (open && e.key === "Escape") {
        e.preventDefault();
        onOpenChange(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange, disabled]);

  const isDark = resolvedTheme === "dark";
  const trimmed = search.trim();
  const todayDate = getLogicalDate(new Date(), 4);
  const parsed = parseQuickInput(trimmed, todayDate);

  async function quickCreateTask(rawInput: string) {
    const info = parseQuickInput(rawInput, todayDate);
    const title = info.cleanTitle || rawInput.trim();
    if (!title || submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          dueDate: info.date ?? undefined,
          dueTime: info.time ?? undefined,
          pinnedDate: info.date === todayDate ? todayDate : undefined,
          priority: info.priority,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      window.dispatchEvent(new CustomEvent("lifehub:refresh"));
      toast(`Added task "${title}"`);
      dismissWithoutBack();
      onOpenChange(false);
    } catch {
      toast.error("Could not create task.");
    } finally {
      setSubmitting(false);
    }
  }

  function runAndClose(action: () => void) {
    dismissWithoutBack();
    onOpenChange(false);
    action();
  }

  const itemClass =
    "flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[13px] text-ink-secondary aria-selected:bg-sage-soft aria-selected:text-sage outline-none transition-colors";

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-[12vh] backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={() => onOpenChange(false)}
    >
      <div
        className="paper-surface w-full max-w-[480px] overflow-hidden rounded-2xl shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <Command label="Command palette" className="flex flex-col">
          <div className="flex items-center gap-2.5 border-b border-hairline px-3.5 py-3">
            <Search className="h-4 w-4 shrink-0 text-ink-muted" />
            <Command.Input
              autoFocus
              value={search}
              onValueChange={setSearch}
              placeholder="Jump to view, or type 'Physics tomorrow 17:00 !high'…"
              className="w-full bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
            />
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="rounded border border-hairline bg-subtle px-1.5 py-0.5 font-mono text-[11px] text-ink-muted hover:text-ink"
            >
              ESC
            </button>
          </div>

          {parsed.tokens.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 border-b border-hairline/60 bg-subtle/40 px-3.5 py-2">
              {parsed.tokens.map((tok, i) => (
                <span
                  key={`${tok.kind}-${i}`}
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[11px] font-medium",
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

          <Command.List className="max-h-[340px] overflow-y-auto p-2">
            <Command.Empty className="px-3 py-6 text-center text-xs text-ink-muted">
              No matching command — keep typing to add a quick task.
            </Command.Empty>

            {trimmed ? (
              <Command.Group
                heading={
                  <span className="px-2 py-1 text-[11px] font-medium text-ink-muted">
                    Quick Create
                  </span>
                }
              >
                <Command.Item
                  value={`add task ${trimmed}`}
                  onSelect={() => void quickCreateTask(trimmed)}
                  className={itemClass}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Plus className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      Add task{" "}
                      <strong className="font-medium">
                        &ldquo;{parsed.cleanTitle || trimmed}&rdquo;
                      </strong>
                    </span>
                  </span>
                  <span className="font-mono text-[11px] text-ink-muted">
                    Enter
                  </span>
                </Command.Item>

                {onQuickAdd ? (
                  <Command.Item
                    value={`new habit quick add ${trimmed}`}
                    onSelect={() => runAndClose(onQuickAdd)}
                    className={itemClass}
                  >
                    <span className="flex items-center gap-2.5">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span>Open Quick Add modal</span>
                    </span>
                  </Command.Item>
                ) : null}
              </Command.Group>
            ) : null}

            <Command.Group
              heading={
                <span className="px-2 py-1 text-[11px] font-medium text-ink-muted">
                  Navigate
                </span>
              }
            >
              <Command.Item
                value="Today focus daily overview"
                onSelect={() => runAndClose(() => router.push("/"))}
                className={itemClass}
              >
                <span className="flex items-center gap-2.5">
                  <Sunrise className="h-3.5 w-3.5 shrink-0" />
                  <span>Today</span>
                </span>
                <span className="font-mono text-[11px] opacity-65">/</span>
              </Command.Item>

              <Command.Item
                value="Habits Goals progress mosaic"
                onSelect={() => runAndClose(() => router.push("/habits"))}
                className={itemClass}
              >
                <span className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>Habits &amp; Goals</span>
                </span>
                <span className="font-mono text-[11px] opacity-65">/habits</span>
              </Command.Item>

              <Command.Item
                value="Tasks Upcoming overdue deadlines"
                onSelect={() => runAndClose(() => router.push("/tasks"))}
                className={itemClass}
              >
                <span className="flex items-center gap-2.5">
                  <ListTodo className="h-3.5 w-3.5 shrink-0" />
                  <span>Tasks &amp; Upcoming</span>
                </span>
                <span className="font-mono text-[11px] opacity-65">/tasks</span>
              </Command.Item>

              <Command.Item
                value="Calendar schedule"
                onSelect={() => runAndClose(() => router.push("/calendar"))}
                className={itemClass}
              >
                <span className="flex items-center gap-2.5">
                  <Calendar className="h-3.5 w-3.5 shrink-0" />
                  <span>Calendar</span>
                </span>
                <span className="font-mono text-[11px] opacity-65">
                  /calendar
                </span>
              </Command.Item>
            </Command.Group>

            <Command.Group
              heading={
                <span className="mt-1 px-2 py-1 text-[11px] font-medium text-ink-muted">
                  Actions
                </span>
              }
            >
              {onQuickAdd ? (
                <Command.Item
                  value="Create new habit or task quick add"
                  onSelect={() => runAndClose(onQuickAdd)}
                  className={itemClass}
                >
                  <span className="flex items-center gap-2.5">
                    <Plus className="h-3.5 w-3.5 shrink-0" />
                    <span>New habit or task…</span>
                  </span>
                </Command.Item>
              ) : null}

              {onOpenCheckIn ? (
                <Command.Item
                  value="End of day check-in review unconfirmed"
                  onSelect={() => runAndClose(onOpenCheckIn)}
                  className={itemClass}
                >
                  <span className="flex items-center gap-2.5">
                    <Moon className="h-3.5 w-3.5 shrink-0 text-amber" />
                    <span>Start End-of-Day check-in</span>
                  </span>
                </Command.Item>
              ) : null}

              {onToggleRecovery ? (
                <Command.Item
                  value="Toggle Recovery mode pause schedule"
                  onSelect={() => runAndClose(onToggleRecovery)}
                  className={itemClass}
                >
                  <span className="flex items-center gap-2.5">
                    <PauseCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {recoveryMode
                        ? "Turn off Recovery mode"
                        : "Enable Recovery mode"}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "font-mono text-[11px]",
                      recoveryMode && "text-amber"
                    )}
                  >
                    {recoveryMode ? "On" : "Off"}
                  </span>
                </Command.Item>
              ) : null}

              {onToggleSfx ? (
                <Command.Item
                  value="Toggle sound effects audio sfx"
                  onSelect={() => runAndClose(onToggleSfx)}
                  className={itemClass}
                >
                  <span className="flex items-center gap-2.5">
                    {sfxEnabled ? (
                      <Volume2 className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <VolumeX className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>
                      {sfxEnabled
                        ? "Mute sound effects"
                        : "Enable sound effects"}
                    </span>
                  </span>
                </Command.Item>
              ) : null}

              {onEnableNotifications ? (
                <Command.Item
                  value="Enable push notifications reminders"
                  onSelect={() => runAndClose(onEnableNotifications)}
                  className={itemClass}
                >
                  <span className="flex items-center gap-2.5">
                    <Bell className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {pushSubscribed
                        ? "Push reminders active"
                        : "Enable push reminders"}
                    </span>
                  </span>
                </Command.Item>
              ) : null}

              <Command.Item
                value="Switch dark light color theme"
                onSelect={() =>
                  runAndClose(() => setTheme(isDark ? "light" : "dark"))
                }
                className={itemClass}
              >
                <span className="flex items-center gap-2.5">
                  {isDark ? (
                    <Sun className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <Moon className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>Switch to {isDark ? "light" : "dark"} theme</span>
                </span>
              </Command.Item>
            </Command.Group>
          </Command.List>
        </Command>
      </div>
    </div>
  );
}
