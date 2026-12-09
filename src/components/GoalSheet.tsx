"use client";

import { useEffect, useState } from "react";
import { Pause, Play, Trash2, X } from "lucide-react";
import { Drawer } from "vaul";
import { cn } from "@/lib/cn";
import { useBackLayer } from "@/lib/hooks/use-back-layer";
import type { GoalColorToken, GoalRecord } from "@/lib/repo/types";

const GOAL_DOT: Record<GoalColorToken, string> = {
  sage: "bg-sage",
  slate: "bg-slate-accent",
  amber: "bg-amber",
};

interface GoalSheetProps {
  open: boolean;
  goal: GoalRecord | null;
  onOpenChange: (open: boolean) => void;
  onSave: (payload: {
    id?: string;
    title: string;
    why: string;
    colorToken: GoalColorToken;
  }) => Promise<void>;
  onTogglePaused?: (goal: GoalRecord) => Promise<void>;
  onDelete?: (goal: GoalRecord) => Promise<void>;
}

function GoalForm({
  goal,
  onClose,
  onSave,
  onTogglePaused,
  onDelete,
}: {
  goal: GoalRecord | null;
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    title: string;
    why: string;
    colorToken: GoalColorToken;
  }) => Promise<void>;
  onTogglePaused?: (goal: GoalRecord) => Promise<void>;
  onDelete?: (goal: GoalRecord) => Promise<void>;
}) {
  const [title, setTitle] = useState(goal?.title ?? "");
  const [why, setWhy] = useState(goal?.why ?? "");
  const [colorToken, setColorToken] = useState<GoalColorToken>(
    goal?.colorToken ?? "sage"
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTitle(goal?.title ?? "");
    setWhy(goal?.why ?? "");
    setColorToken(goal?.colorToken ?? "sage");
  }, [goal]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      await onSave({
        id: goal?.id,
        title: trimmed,
        why: why.trim(),
        colorToken,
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
            {goal ? "Edit goal" : "New goal"}
          </h2>
          <p className="text-xs text-ink-muted">
            Connect daily habits and tasks to something meaningful.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close goal dialog"
          className="rounded-lg p-1.5 text-ink-muted hover:bg-subtle hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <input
        type="text"
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Goal name (e.g. Build calm mornings)"
        className="w-full rounded-[10px] border border-hairline bg-subtle px-3.5 py-2.5 text-sm font-medium text-ink outline-none focus:border-sage"
      />

      <input
        type="text"
        value={why}
        onChange={(e) => setWhy(e.target.value)}
        placeholder="Why it matters (optional)…"
        className="w-full rounded-[10px] border border-hairline bg-subtle px-3.5 py-2 text-xs text-ink outline-none focus:border-sage"
      />

      <div className="flex items-center justify-between rounded-[10px] border border-hairline bg-subtle/50 px-3 py-2">
        <span className="text-xs font-medium text-ink-secondary">Accent</span>
        <div className="flex items-center gap-2">
          {(["sage", "slate", "amber"] as const).map((token) => (
            <button
              key={token}
              type="button"
              onClick={() => setColorToken(token)}
              aria-label={`Color ${token}`}
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-full border spring-transition",
                colorToken === token
                  ? "border-ink bg-surface"
                  : "border-hairline bg-canvas"
              )}
            >
              <span
                className={cn("h-2.5 w-2.5 rounded-full", GOAL_DOT[token])}
              />
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline/70 pt-3">
        {goal ? (
          <div className="flex items-center gap-1.5">
            {onTogglePaused ? (
              <button
                type="button"
                onClick={() => {
                  void onTogglePaused(goal);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-canvas px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink"
              >
                {goal.status === "paused" ? (
                  <>
                    <Play className="h-3.5 w-3.5 text-sage" />
                    <span>Resume</span>
                  </>
                ) : (
                  <>
                    <Pause className="h-3.5 w-3.5" />
                    <span>Pause</span>
                  </>
                )}
              </button>
            ) : null}
            {onDelete ? (
              <button
                type="button"
                onClick={() => {
                  void onDelete(goal);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-canvas px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:text-amber"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </button>
            ) : null}
          </div>
        ) : (
          <span />
        )}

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
            {goal ? "Save goal" : "Create goal"}
          </button>
        </div>
      </div>
    </form>
  );
}

export function GoalSheet({
  open,
  goal,
  onOpenChange,
  onSave,
  onTogglePaused,
  onDelete,
}: GoalSheetProps) {
  const [isDesktop, setIsDesktop] = useState(false);

  useBackLayer(open, () => onOpenChange(false));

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
        aria-label={goal ? "Edit goal" : "New goal"}
      >
        <div
          className="animate-sheet-in w-full max-w-[420px] rounded-2xl border border-hairline bg-surface p-5 shadow-xl"
          onClick={(e) => e.stopPropagation()}
        >
          <GoalForm
            goal={goal}
            onClose={() => onOpenChange(false)}
            onSave={onSave}
            onTogglePaused={onTogglePaused}
            onDelete={onDelete}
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
          <Drawer.Title className="sr-only">
            {goal ? "Edit goal" : "New goal"}
          </Drawer.Title>
          <GoalForm
            goal={goal}
            onClose={() => onOpenChange(false)}
            onSave={onSave}
            onTogglePaused={onTogglePaused}
            onDelete={onDelete}
          />
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
