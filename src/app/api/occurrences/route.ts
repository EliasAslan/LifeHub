import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/auth";
import { getRepo } from "@/lib/repo";
import type { OccurrenceStatus } from "@/lib/repo/types";

const ALLOWED_STATUSES: OccurrenceStatus[] = [
  "open",
  "completed",
  "skipped",
  "missed",
  "unconfirmed",
];

export async function PATCH(request: Request) {
  const userId = await getCurrentUserId();
  const body = (await request.json()) as {
    habitId?: string;
    logicalDate?: string;
    status?: OccurrenceStatus;
  };

  if (
    !body.habitId ||
    !body.logicalDate ||
    !/^\d{4}-\d{2}-\d{2}$/.test(body.logicalDate) ||
    !body.status ||
    !ALLOWED_STATUSES.includes(body.status)
  ) {
    return NextResponse.json(
      { error: "habitId, logicalDate (YYYY-MM-DD), and valid status are required." },
      { status: 400 }
    );
  }

  const occurrence = await getRepo().setOccurrenceStatus(
    userId,
    body.habitId,
    body.logicalDate,
    body.status
  );

  if (!occurrence) {
    return NextResponse.json({ error: "Habit not found." }, { status: 404 });
  }

  return NextResponse.json({ occurrence });
}
