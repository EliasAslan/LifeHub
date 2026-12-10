"use client";

import { useEffect, useState } from "react";
import { Calendar, Coffee, Repeat, Trash2, X } from "lucide-react";
import { Drawer } from "vaul";
import {
  dateTimeToEpochMs,
  epochMsToLogicalDate,
  epochMsToMinutes,
  formatMinutesToTime,
} from "@/lib/calendar-engine";
import { cn } from "@/lib/cn";
import { useBackLayer } from "@/lib/hooks/use-back-layer";
import type {
  EventKind,
  EventRecord,
  EventRecurrence,
} from "@/lib/repo/types";

export interface EventSheetSavePayload {
  id?: string;
  title: string;
  startAt: number;
  endAt: number;
  kind: EventKind;
  recurrenceRule: EventRecurrence;
}

interface EventSheetProps {
  open: boolean;
  event: EventRecord | null;
  defaultDate: string;
  defaultStartTime?: string;
  defaultEndTime?: string;
  defaultKind?: EventKind;
  onOpenChange: (open: boolean) => void;
  onSave: (payload: EventSheetSavePayload) => Promise<void>;
  onDelete?: (event: EventRecord) => Promise<void>;
}

function EventForm({
  event,
  defaultDate,
  defaultStartTime,
  defaultEndTime,
  defaultKind,
  onClose,
  onSave,
  onDelete,
}: {
  event: EventRecord | null;
  defaultDate: string;
  defaultStartTime?: string;
  defaultEndTime?: string;
  defaultKind?: EventKind;
  onClose: () => void;
  onSave: (payload: EventSheetSavePayload) => Promise<void>;
  onDelete?: (event: EventRecord) => Promise<void>;
}) {
  const [title, setTitle] = useState(event?.title ?? "");
  const [date, setDate] = useState(
    event ? epochMsToLogicalDate(event.startAt) : defaultDate
  );
  const [startTime, setStartTime] = useState(
    event
      ? formatMinutesToTime(epochMsToMinutes(event.startAt))
      : defaultStartTime ?? "10:00"
  );
  const [endTime, setEndTime] = useState(
    event
      ? formatMinutesToTime(epochMsToMinutes(event.endAt))
      : defaultEndTime ?? "11:00"
  );
  const [kind, setKind] = useState<EventKind>(
    event?.kind ?? defaultKind ?? "event"
  );
  const [recurrenceRule, setRecurrenceRule] = useState<EventRecurrence>(
    event?.recurrenceRule ?? "none"
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setTitle(event?.title ?? "");
    setDate(event ? epochMsToLogicalDate(event.startAt) : defaultDate);
    setStartTime(
      event
        ? formatMinutesToTime(epochMsToMinutes(event.startAt))
        : defaultStartTime ?? "10:00"
    );
    setEndTime(
      event
        ? formatMinutesToTime(epochMsToMinutes(event.endAt))
        : defaultEndTime ?? "11:00"
    );
    setKind(event?.kind ?? defaultKind ?? "event");
    setRecurrenceRule(event?.recurrenceRule ?? "none");
    setError(null);
  }, [event, defaultDate, defaultStartTime, defaultEndTime, defaultKind]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || saving) return;

    const startAt = dateTimeToEpochMs(date, startTime);
    const endAt = dateTimeToEpochMs(date, endTime);
    if (endAt <= startAt) {
      setError("End time must be after start time.");
      return;
    }

    setError(null);
    setSaving(true);
    try {
      await onSave({
        id: event?.id,
        title: trimmed,
        startAt,
        endAt,
        kind,
        recurrenceRule,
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
            {event ? "Edit time block" : "New time block"}
          </h2>
          <p className="text-xs text-ink-muted">
            Commitments and protected downtime shape your open free-time windows.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close time block dialog"
          className="rounded-lg p-1.5 text-ink-muted hover:bg-subtle hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Kind Toggle */}
      <div className="grid grid-cols-2 gap-1.5 rounded-[10px] border border-hairline bg-subtle p-1">
        <button
          type="button"
          onClick={() => setKind("event")}
          className={cn(
            "flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium spring-transition",
            kind === "event"
              ? "bg-surface text-ink shadow-xs"
              : "text-ink-muted hover:text-ink"
          )}
        >
          <Calendar className="h-3.5 w-3.5" />
          <span>Event</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setKind("protected_downtime");
            if (!title.trim()) setTitle("Protected downtime");
          }}
          className={cn(
            "flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium spring-transition",
            kind === "protected_downtime"
              ? "bg-surface text-ink shadow-xs"
              : "text-ink-muted hover:text-ink"
          )}
        >
          <Coffee className="h-3.5 w-3.5" />
          <span>Protected downtime</span>
        </button>
      </div>

      <input
        type="text"
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={
          kind === "protected_downtime"
            ? "e.g. Protected downtime, Evening wind-down"
            : "e.g. University Lectures, Study group"
        }
        className="w-full rounded-[10px] border border-hairline bg-subtle px-3.5 py-2.5 text-sm font-medium text-ink outline-none focus:border-sage"
      />

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-medium text-ink-muted">Date</span>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
            className="rounded-[10px] border border-hairline bg-subtle px-2.5 py-2 font-mono text-xs text-ink outline-none focus:border-sage"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-medium text-ink-muted">Start</span>
          <input
            type="time"
            value={startTime}
            onChange={(e) => setStartTime(e.target.value)}
            required
            className="rounded-[10px] border border-hairline bg-subtle px-2.5 py-2 font-mono text-xs text-ink outline-none focus:border-sage"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-medium text-ink-muted">End</span>
          <input
            type="time"
            value={endTime}
            onChange={(e) => setEndTime(e.target.value)}
            required
            className="rounded-[10px] border border-hairline bg-subtle px-2.5 py-2 font-mono text-xs text-ink outline-none focus:border-sage"
          />
        </label>
      </div>

      {/* Recurrence */}
      <div className="flex items-center justify-between rounded-[10px] border border-hairline bg-subtle/50 px-3 py-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-ink-secondary">
          <Repeat className="h-3.5 w-3.5 text-ink-muted" />
          Repeat
        </span>
        <div className="flex items-center gap-1">
          {(
            [
              { value: "none", label: "Once" },
              { value: "daily", label: "Daily" },
              { value: "weekly", label: "Weekly" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setRecurrenceRule(opt.value)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium spring-transition",
                recurrenceRule === opt.value
                  ? "bg-surface text-ink shadow-xs"
                  : "text-ink-muted hover:text-ink"
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <p className="text-xs font-medium text-amber">{error}</p>
      ) : null}

      <div className="flex items-center justify-between pt-1">
        {event && onDelete ? (
          <button
            type="button"
            onClick={async () => {
              await onDelete(event);
              onClose();
            }}
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:bg-subtle hover:text-amber"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Delete</span>
          </button>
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
            {event ? "Save changes" : "Add block"}
          </button>
        </div>
      </div>
    </form>
  );
}

export function EventSheet({
  open,
  event,
  defaultDate,
  defaultStartTime,
  defaultEndTime,
  defaultKind,
  onOpenChange,
  onSave,
  onDelete,
}: EventSheetProps) {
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
        aria-label={event ? "Edit time block" : "New time block"}
      >
        <div
          className="animate-sheet-in w-full max-w-[440px] rounded-2xl border border-hairline bg-surface p-5 shadow-xl"
          onClick={(e) => e.stopPropagation()}
        >
          <EventForm
            event={event}
            defaultDate={defaultDate}
            defaultStartTime={defaultStartTime}
            defaultEndTime={defaultEndTime}
            defaultKind={defaultKind}
            onClose={() => onOpenChange(false)}
            onSave={onSave}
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
            {event ? "Edit time block" : "New time block"}
          </Drawer.Title>
          <EventForm
            event={event}
            defaultDate={defaultDate}
            defaultStartTime={defaultStartTime}
            defaultEndTime={defaultEndTime}
            defaultKind={defaultKind}
            onClose={() => onOpenChange(false)}
            onSave={onSave}
            onDelete={onDelete}
          />
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
