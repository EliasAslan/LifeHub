import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/auth";
import { getRepo } from "@/lib/repo";
import type { UpdateEventInput } from "@/lib/repo/types";

const VALID_RECURRENCES = new Set(["none", "daily", "weekly"]);
const VALID_KINDS = new Set(["event", "protected_downtime"]);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const userId = await getCurrentUserId();
  const { id } = await context.params;
  const body = (await request.json()) as Partial<UpdateEventInput>;

  if (body.title !== undefined) {
    if (typeof body.title !== "string" || !body.title.trim()) {
      return NextResponse.json(
        { error: "Event title must be a non-empty string." },
        { status: 400 }
      );
    }
  }

  if (
    body.startAt !== undefined &&
    (typeof body.startAt !== "number" || !Number.isFinite(body.startAt))
  ) {
    return NextResponse.json(
      { error: "startAt must be a valid epoch timestamp." },
      { status: 400 }
    );
  }

  if (
    body.endAt !== undefined &&
    (typeof body.endAt !== "number" || !Number.isFinite(body.endAt))
  ) {
    return NextResponse.json(
      { error: "endAt must be a valid epoch timestamp." },
      { status: 400 }
    );
  }

  if (
    body.startAt !== undefined &&
    body.endAt !== undefined &&
    body.endAt <= body.startAt
  ) {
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

  const patch: UpdateEventInput = {
    ...(typeof body.title === "string" ? { title: body.title.trim() } : {}),
    ...(body.startAt !== undefined ? { startAt: body.startAt } : {}),
    ...(body.endAt !== undefined ? { endAt: body.endAt } : {}),
    ...(body.recurrenceRule !== undefined
      ? { recurrenceRule: body.recurrenceRule }
      : {}),
    ...(body.kind !== undefined ? { kind: body.kind } : {}),
  };

  const event = await getRepo().updateEvent(userId, id, patch);
  if (!event) {
    return NextResponse.json({ error: "Event not found." }, { status: 404 });
  }
  return NextResponse.json({ event });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const userId = await getCurrentUserId();
  const { id } = await context.params;
  const deleted = await getRepo().deleteEvent(userId, id);
  if (!deleted) {
    return NextResponse.json({ error: "Event not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
