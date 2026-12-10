import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/auth";
import { getLogicalDate } from "@/lib/logical-day";
import { getRepo } from "@/lib/repo";
import type { CreateEventInput } from "@/lib/repo/types";

const VALID_RECURRENCES = new Set(["none", "daily", "weekly"]);
const VALID_KINDS = new Set(["event", "protected_downtime"]);

export async function GET() {
  const userId = await getCurrentUserId();
  const repo = getRepo();
  const [events, settings] = await Promise.all([
    repo.listEvents(userId),
    repo.getSettings(userId),
  ]);
  const todayDate = getLogicalDate(new Date(), settings.dayCutoffHour);
  return NextResponse.json({ events, settings, todayDate });
}

export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  const body = (await request.json()) as Partial<CreateEventInput>;

  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title) {
    return NextResponse.json(
      { error: "Event title is required." },
      { status: 400 }
    );
  }

  if (
    typeof body.startAt !== "number" ||
    !Number.isFinite(body.startAt) ||
    typeof body.endAt !== "number" ||
    !Number.isFinite(body.endAt)
  ) {
    return NextResponse.json(
      { error: "startAt and endAt must be valid epoch timestamps." },
      { status: 400 }
    );
  }

  if (body.endAt <= body.startAt) {
    return NextResponse.json(
      { error: "endAt must be after startAt." },
      { status: 400 }
    );
  }

  if (
    body.recurrenceRule !== undefined &&
    !VALID_RECURRENCES.has(body.recurrenceRule)
  ) {
    return NextResponse.json(
      { error: "recurrenceRule must be 'none', 'daily', or 'weekly'." },
      { status: 400 }
    );
  }

  if (body.kind !== undefined && !VALID_KINDS.has(body.kind)) {
    return NextResponse.json(
      { error: "kind must be 'event' or 'protected_downtime'." },
      { status: 400 }
    );
  }

  const event = await getRepo().createEvent(userId, {
    title,
    startAt: body.startAt,
    endAt: body.endAt,
    recurrenceRule: body.recurrenceRule,
    kind: body.kind,
  });

  return NextResponse.json({ event }, { status: 201 });
}
