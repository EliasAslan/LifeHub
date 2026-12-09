import { AppShell } from "@/components/AppShell";

export default function CalendarPage() {
  return (
    <AppShell>
      <div className="mx-auto max-w-[900px] px-5 pt-6 md:px-14 md:pt-10">
        <h1 className="text-[24px] font-semibold tracking-[-0.03em] md:text-[28px]">
          Calendar
        </h1>
        <p className="mt-2 text-[14px]" style={{ color: "var(--text-muted)" }}>
          Day rail, week agenda, month overview, and free-time calculation arrive in Phase 4.
        </p>
      </div>
    </AppShell>
  );
}
