import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/auth";
import { getRepo } from "@/lib/repo";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

export async function PATCH(request: Request) {
  const userId = await getCurrentUserId();
  const body = (await request.json()) as {
    habitId?: string;
    fromDate?: string;
    toDate?: string;
    scheduledTime?: string | null;
  };

  if (
    !body.habitId ||
    !body.fromDate ||
    !DATE_RE.test(body.fromDate) ||
    !body.toDate ||
    !DATE_RE.test(body.toDate) ||
    (body.scheduledTime != null && !TIME_RE.test(body.scheduledTime))
  ) {
    return NextResponse.json(
      {
        error:
          "habitId, fromDate (YYYY-MM-DD), toDate (YYYY-MM-DD), and optional scheduledTime (HH:MM) are required.",
      },
      { status: 400 }
    );
  }

  const occurrence = await getRepo().rescheduleOccurrence(
    userId,
    body.habitId,
    body.fromDate,
    body.toDate,
    body.scheduledTime
  );

  if (!occurrence) {
    return NextResponse.json({ error: "Habit not found." }, { status: 404 });
  }

  return NextResponse.json({ occurrence });
}
