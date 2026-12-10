"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Lock } from "lucide-react";
import { LifeHubLogoMark } from "@/components/BrandVisuals";

export function UnlockView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [passcode, setPasscode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rawNext = searchParams.get("next") ?? "/";
  const safeNext =
    rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!passcode || submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode }),
      });

      if (!res.ok) {
        const json = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        setError(json?.error ?? "Incorrect passcode.");
        setSubmitting(false);
        return;
      }

      router.replace(safeNext);
      router.refresh();
    } catch {
      setError("Could not reach Life Hub. Try again.");
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-canvas px-5 py-10 text-ink">
      <div className="paper-surface w-full max-w-[360px] rounded-[22px] p-6">
        <div className="flex items-center gap-3">
          <LifeHubLogoMark size={28} />
          <div>
            <h1 className="text-[18px] font-semibold tracking-[-0.02em] text-ink">
              Life Hub
            </h1>
            <p className="text-xs text-ink-muted">
              Enter your personal passcode to continue.
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 flex flex-col gap-3">
          <label className="relative flex items-center">
            <Lock className="pointer-events-none absolute left-3.5 h-3.5 w-3.5 text-ink-muted" />
            <input
              type="password"
              autoFocus
              autoComplete="current-password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Passcode"
              aria-label="Passcode"
              className="w-full rounded-[12px] border border-hairline bg-subtle py-2.5 pr-3.5 pl-9 text-sm text-ink placeholder:text-ink-muted outline-none spring-transition focus:border-sage"
            />
          </label>

          {error ? (
            <p className="text-xs font-medium text-amber" role="alert">
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={!passcode || submitting}
            className="w-full rounded-[12px] bg-sage py-2.5 text-sm font-medium text-sage-ink spring-transition hover:opacity-90 disabled:opacity-45"
          >
            {submitting ? "Unlocking…" : "Unlock"}
          </button>
        </form>
      </div>
    </div>
  );
}
